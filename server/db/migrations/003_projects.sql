-- 003_projects.sql : group tasks into projects

CREATE TABLE IF NOT EXISTS projects (
  id          SERIAL PRIMARY KEY,
  name        VARCHAR(60)  NOT NULL,
  -- Short code shown in task ids, e.g. WEB-12
  key         VARCHAR(5)   NOT NULL UNIQUE CHECK (key ~ '^[A-Z][A-Z0-9]{1,4}$'),
  color       VARCHAR(7)   NOT NULL DEFAULT '#4f46e5' CHECK (color ~ '^#[0-9a-fA-F]{6}$'),
  description TEXT         NOT NULL DEFAULT '',
  position    DOUBLE PRECISION NOT NULL DEFAULT 0,
  archived_at TIMESTAMPTZ,
  created_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- Existing tasks move into a "General" project.
INSERT INTO projects (name, key, color, description, position)
SELECT 'General', 'GEN', '#4f46e5', 'Everything that isn''t part of another project yet.', 1000
WHERE NOT EXISTS (SELECT 1 FROM projects);

ALTER TABLE tasks ADD COLUMN IF NOT EXISTS project_id INT REFERENCES projects (id);
UPDATE tasks SET project_id = (SELECT MIN(id) FROM projects) WHERE project_id IS NULL;
ALTER TABLE tasks ALTER COLUMN project_id SET NOT NULL;

CREATE INDEX IF NOT EXISTS idx_tasks_project ON tasks (project_id, status, position) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_tasks_due ON tasks (due_date) WHERE deleted_at IS NULL;

-- The notify trigger now also reports the project, and works for the projects
-- table too. to_jsonb(row) reads columns by name, so one function serves
-- every table whether or not it has task_id / project_id.
CREATE OR REPLACE FUNCTION notify_task_event() RETURNS trigger AS $$
DECLARE
  rec  RECORD;
  data JSONB;
BEGIN
  IF TG_OP = 'DELETE' THEN rec := OLD; ELSE rec := NEW; END IF;
  data := to_jsonb(rec);

  PERFORM pg_notify('task_events', json_build_object(
    'table',     TG_TABLE_NAME,
    'op',        TG_OP,
    'taskId',    CASE WHEN TG_TABLE_NAME = 'tasks' THEN (data->>'id')::int ELSE (data->>'task_id')::int END,
    'projectId', CASE WHEN TG_TABLE_NAME = 'projects' THEN (data->>'id')::int ELSE (data->>'project_id')::int END,
    'actor',     NULLIF(current_setting('app.actor', true), '')
  )::text);
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS projects_notify ON projects;
CREATE TRIGGER projects_notify AFTER INSERT OR UPDATE OR DELETE ON projects
  FOR EACH ROW EXECUTE FUNCTION notify_task_event();
