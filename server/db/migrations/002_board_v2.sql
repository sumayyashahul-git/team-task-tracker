-- 002_board_v2.sql : richer tasks, subtasks, comments, activity log, live change events

-- ---------- Tasks: new columns ----------
ALTER TABLE tasks
  ADD COLUMN IF NOT EXISTS description TEXT             NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS labels      TEXT[]           NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS position    DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS started_at  TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS updated_at  TIMESTAMPTZ      NOT NULL DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS deleted_at  TIMESTAMPTZ,
  -- Incremented on every update. The client sends the version it last saw,
  -- so two people editing the same task can't silently overwrite each other.
  ADD COLUMN IF NOT EXISTS version     INT              NOT NULL DEFAULT 1;

-- Give existing tasks an order inside their column (gaps of 1000 leave room
-- to drop a card between two others without renumbering the column).
UPDATE tasks t
SET position = s.rn * 1000
FROM (
  SELECT id, ROW_NUMBER() OVER (PARTITION BY status ORDER BY due_date NULLS LAST, created_at) AS rn
  FROM tasks
) s
WHERE t.id = s.id AND t.position IS NULL;

ALTER TABLE tasks ALTER COLUMN position SET DEFAULT 0;
ALTER TABLE tasks ALTER COLUMN position SET NOT NULL;

-- Best guess for tasks that were already started before this column existed.
UPDATE tasks SET started_at = created_at WHERE status <> 'todo' AND started_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_tasks_board  ON tasks (status, position) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_tasks_labels ON tasks USING GIN (labels);

-- ---------- Subtasks (checklist) ----------
CREATE TABLE IF NOT EXISTS subtasks (
  id         SERIAL PRIMARY KEY,
  task_id    INT          NOT NULL REFERENCES tasks (id) ON DELETE CASCADE,
  title      VARCHAR(200) NOT NULL,
  is_done    BOOLEAN      NOT NULL DEFAULT FALSE,
  position   DOUBLE PRECISION NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_subtasks_task ON subtasks (task_id, position);

-- ---------- Comments ----------
CREATE TABLE IF NOT EXISTS comments (
  id         SERIAL PRIMARY KEY,
  task_id    INT          NOT NULL REFERENCES tasks (id) ON DELETE CASCADE,
  author     VARCHAR(100) NOT NULL,
  body       TEXT         NOT NULL CHECK (char_length(body) BETWEEN 1 AND 2000),
  created_at TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_comments_task ON comments (task_id, created_at);

-- ---------- Activity log (audit trail) ----------
CREATE TABLE IF NOT EXISTS task_activity (
  id         BIGSERIAL PRIMARY KEY,
  task_id    INT          NOT NULL REFERENCES tasks (id) ON DELETE CASCADE,
  actor      VARCHAR(100) NOT NULL,
  action     VARCHAR(30)  NOT NULL,   -- created, updated, moved, deleted, restored, commented, ...
  field      VARCHAR(30),
  from_value TEXT,
  to_value   TEXT,
  created_at TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_activity_task ON task_activity (task_id, created_at DESC);

-- ---------- Live change events ----------
-- Every change to a task (from the API, the Lambda or a manual SQL fix) sends a
-- Postgres NOTIFY. Each API container LISTENs and streams it to browsers over
-- Server-Sent Events, so all instances behind the load balancer stay in sync
-- without Redis or another message broker.
-- The API sets app.actor inside its transactions so the event says who did it.
CREATE OR REPLACE FUNCTION notify_task_event() RETURNS trigger AS $$
DECLARE
  rec     RECORD;
  task_id INT;
BEGIN
  IF TG_OP = 'DELETE' THEN rec := OLD; ELSE rec := NEW; END IF;
  IF TG_TABLE_NAME = 'tasks' THEN task_id := rec.id; ELSE task_id := rec.task_id; END IF;

  PERFORM pg_notify('task_events', json_build_object(
    'table',  TG_TABLE_NAME,
    'op',     TG_OP,
    'taskId', task_id,
    'actor',  NULLIF(current_setting('app.actor', true), '')
  )::text);
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS tasks_notify ON tasks;
CREATE TRIGGER tasks_notify AFTER INSERT OR UPDATE OR DELETE ON tasks
  FOR EACH ROW EXECUTE FUNCTION notify_task_event();

DROP TRIGGER IF EXISTS subtasks_notify ON subtasks;
CREATE TRIGGER subtasks_notify AFTER INSERT OR UPDATE OR DELETE ON subtasks
  FOR EACH ROW EXECUTE FUNCTION notify_task_event();

DROP TRIGGER IF EXISTS comments_notify ON comments;
CREATE TRIGGER comments_notify AFTER INSERT OR UPDATE OR DELETE ON comments
  FOR EACH ROW EXECUTE FUNCTION notify_task_event();
