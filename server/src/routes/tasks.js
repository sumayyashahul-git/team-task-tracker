const express = require('express');
const { validateTask, normaliseLabels, STATUSES, PRIORITIES } = require('../validation');
const { HttpError, badRequest, notFound, withTx, parseId } = require('../lib');

// Columns returned for a task, plus checklist and comment counts for the card.
const TASK_SELECT = `
  SELECT t.id, t.title, t.description, t.assignee, t.priority, t.status, t.labels,
         t.due_date, t.is_overdue, t.position, t.version,
         t.created_at, t.started_at, t.completed_at, t.updated_at,
         t.project_id, p.key AS project_key, p.name AS project_name, p.color AS project_color,
         (SELECT COUNT(*)::int FROM subtasks s WHERE s.task_id = t.id)                AS subtask_count,
         (SELECT COUNT(*)::int FROM subtasks s WHERE s.task_id = t.id AND s.is_done)  AS subtask_done,
         (SELECT COUNT(*)::int FROM comments c WHERE c.task_id = t.id)                AS comment_count
  FROM tasks t
  JOIN projects p ON p.id = t.project_id`;

// Fields a PATCH may change. Names come from this fixed list, never from the
// user, so building "SET field = $n" from them is safe from SQL injection.
const EDITABLE = ['title', 'description', 'assignee', 'priority', 'status', 'due_date', 'labels', 'project_id'];

async function loadTask(db, id) {
  const { rows } = await db.query(`${TASK_SELECT} WHERE t.id = $1 AND t.deleted_at IS NULL`, [id]);
  return rows[0];
}

async function logActivity(db, taskId, actor, action, field = null, from = null, to = null) {
  await db.query(
    `INSERT INTO task_activity (task_id, actor, action, field, from_value, to_value)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [taskId, actor, action, field, from === null ? null : String(from), to === null ? null : String(to)]
  );
}

// New cards go to the top of their column (within their project).
async function topPosition(db, projectId, status) {
  const { rows } = await db.query(
    'SELECT MIN(position) AS min FROM tasks WHERE project_id = $1 AND status = $2 AND deleted_at IS NULL',
    [projectId, status]
  );
  return rows[0].min === null ? 1000 : rows[0].min - 1000;
}

// Returns the project's key (e.g. WEB), or throws 400 if it doesn't exist.
async function requireProject(db, projectId) {
  const { rows } = await db.query('SELECT key FROM projects WHERE id = $1 AND archived_at IS NULL', [projectId]);
  if (!rows.length) throw badRequest('project not found');
  return rows[0].key;
}

async function defaultProjectId(db) {
  const { rows } = await db.query('SELECT id FROM projects WHERE archived_at IS NULL ORDER BY position, id LIMIT 1');
  if (!rows.length) throw badRequest('create a project first');
  return rows[0].id;
}

// Turns a request body value into what we store.
function clean(field, value) {
  if (field === 'labels') return normaliseLabels(value);
  if (typeof value === 'string') value = value.trim();
  if ((field === 'assignee' || field === 'due_date') && !value) return null;
  return value;
}

const sameValue = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

module.exports = function tasksRouter(db) {
  const router = express.Router();

  // GET /api/tasks?status=todo&assignee=Sumayya&priority=high&label=backend&overdue=true&q=lambda
  router.get('/', async (req, res) => {
    const where = ['t.deleted_at IS NULL', 'p.archived_at IS NULL'];
    const params = [];
    const add = (sql, value) => {
      params.push(value);
      where.push(sql.replace('?', `$${params.length}`));
    };

    if (req.query.project) add('t.project_id = ?', parseId(req.query.project, 'project'));
    if (req.query.status) {
      if (!STATUSES.includes(req.query.status)) throw badRequest('unknown status');
      add('t.status = ?', req.query.status);
    }
    if (req.query.priority) {
      if (!PRIORITIES.includes(req.query.priority)) throw badRequest('unknown priority');
      add('t.priority = ?', req.query.priority);
    }
    if (req.query.assignee) add('t.assignee = ?', String(req.query.assignee));
    if (req.query.label) add('? = ANY (t.labels)', String(req.query.label).toLowerCase());
    if (req.query.overdue === 'true') {
      where.push(`t.status <> 'done' AND (t.is_overdue OR t.due_date < CURRENT_DATE)`);
    }
    if (req.query.q) {
      const term = `%${String(req.query.q).replace(/[%_\\]/g, '\\$&')}%`;
      params.push(term);
      const p = `$${params.length}`;
      where.push(`(t.title ILIKE ${p} OR t.assignee ILIKE ${p} OR t.description ILIKE ${p})`);
    }

    const { rows } = await db.query(
      `${TASK_SELECT} WHERE ${where.join(' AND ')}
       ORDER BY CASE t.status WHEN 'todo' THEN 1 WHEN 'in_progress' THEN 2 ELSE 3 END, t.position, t.id
       LIMIT 1000`,
      params
    );
    res.json(rows);
  });

  // GET /api/tasks/5 : the task with its checklist, comments and history
  router.get('/:id', async (req, res) => {
    const id = parseId(req.params.id);
    const task = await loadTask(db, id);
    if (!task) throw notFound();

    const [subtasks, comments, activity] = await Promise.all([
      db.query('SELECT id, title, is_done, position FROM subtasks WHERE task_id = $1 ORDER BY position, id', [id]),
      db.query('SELECT id, author, body, created_at FROM comments WHERE task_id = $1 ORDER BY created_at, id', [id]),
      db.query(
        `SELECT id, actor, action, field, from_value, to_value, created_at
         FROM task_activity WHERE task_id = $1 ORDER BY created_at DESC, id DESC LIMIT 50`,
        [id]
      ),
    ]);
    res.json({ ...task, subtasks: subtasks.rows, comments: comments.rows, activity: activity.rows });
  });

  // POST /api/tasks
  router.post('/', async (req, res) => {
    const errors = validateTask(req.body);
    if (errors.length) throw badRequest(errors);

    const body = req.body;
    const status = body.status || 'todo';
    const id = await withTx(db, req.actor, async (tx) => {
      const projectId = body.project_id ?? (await defaultProjectId(tx));
      await requireProject(tx, projectId);
      const position = await topPosition(tx, projectId, status);
      const { rows } = await tx.query(
        `INSERT INTO tasks (title, description, assignee, priority, status, due_date, labels, position,
                            started_at, completed_at, project_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8,
                 CASE WHEN $9 THEN NOW() END,
                 CASE WHEN $10 THEN NOW() END,
                 $11)
         RETURNING id`,
        [
          clean('title', body.title),
          clean('description', body.description ?? ''),
          clean('assignee', body.assignee ?? null),
          body.priority || 'medium',
          status,
          clean('due_date', body.due_date ?? null),
          clean('labels', body.labels ?? []),
          position,
          status !== 'todo',
          status === 'done',
          projectId,
        ]
      );
      await logActivity(tx, rows[0].id, req.actor, 'created');
      return rows[0].id;
    });
    res.status(201).json(await loadTask(db, id));
  });

  // PATCH /api/tasks/5   body: { "status": "done", "position": 1500, "version": 3 }
  router.patch('/:id', async (req, res) => {
    const id = parseId(req.params.id);
    const errors = validateTask(req.body, true);
    if (errors.length) throw badRequest(errors);

    const body = req.body;
    const fields = EDITABLE.filter((f) => body[f] !== undefined);
    if (!fields.length && body.position === undefined) throw badRequest('nothing to update');

    await withTx(db, req.actor, async (tx) => {
      // FOR UPDATE locks the row until COMMIT, so two simultaneous moves queue up.
      const { rows } = await tx.query('SELECT * FROM tasks WHERE id = $1 AND deleted_at IS NULL FOR UPDATE', [id]);
      const current = rows[0];
      if (!current) throw notFound();

      // Optimistic concurrency: the client says which version it edited.
      if (body.version !== undefined && body.version !== current.version) {
        throw new HttpError(409, 'This task was changed by someone else. Reload it and try again.');
      }

      const sets = [];
      const params = [];
      const set = (sql, value) => {
        params.push(value);
        sets.push(`${sql} = $${params.length}`);
      };
      const changes = [];

      for (const field of fields) {
        const value = clean(field, body[field]);
        if (sameValue(value, current[field])) continue;
        set(field, value);
        changes.push({ field, from: current[field], to: value });
      }

      // Moving to another project: log project keys (WEB -> MOB), not ids.
      const projectChange = changes.find((c) => c.field === 'project_id');
      if (projectChange) {
        projectChange.to = await requireProject(tx, projectChange.to);
        projectChange.from = (await tx.query('SELECT key FROM projects WHERE id = $1', [projectChange.from])).rows[0]?.key;
        projectChange.field = 'project';
      }

      const statusChange = changes.find((c) => c.field === 'status');
      if (statusChange) {
        if (body.status !== 'todo') sets.push('started_at = COALESCE(started_at, NOW())');
        if (body.status === 'done') sets.push('completed_at = NOW()');
        else sets.push('completed_at = NULL');
      }
      // Finishing a task or changing its due date clears the Lambda's overdue flag.
      if (body.status === 'done' || changes.some((c) => c.field === 'due_date')) {
        sets.push('is_overdue = FALSE');
      }

      if (body.position !== undefined) set('position', body.position);
      else if (statusChange || projectChange) {
        set('position', await topPosition(tx, body.project_id ?? current.project_id, body.status ?? current.status));
      }

      if (!sets.length) return; // nothing actually changed

      sets.push('version = version + 1', 'updated_at = NOW()');
      params.push(id);
      await tx.query(`UPDATE tasks SET ${sets.join(', ')} WHERE id = $${params.length}`, params);

      for (const c of changes) {
        const fmt = (v) => (Array.isArray(v) ? v.join(', ') : v);
        const action = c.field === 'status' ? 'moved' : 'updated';
        await logActivity(tx, id, req.actor, action, c.field, fmt(c.from), fmt(c.to));
      }
    });

    res.json(await loadTask(db, id));
  });

  // DELETE /api/tasks/5 : soft delete, so the UI can offer "Undo"
  router.delete('/:id', async (req, res) => {
    const id = parseId(req.params.id);
    await withTx(db, req.actor, async (tx) => {
      const { rowCount } = await tx.query(
        'UPDATE tasks SET deleted_at = NOW(), version = version + 1 WHERE id = $1 AND deleted_at IS NULL',
        [id]
      );
      if (!rowCount) throw notFound();
      await logActivity(tx, id, req.actor, 'deleted');
    });
    res.status(204).end();
  });

  // POST /api/tasks/5/restore : undo a delete
  router.post('/:id/restore', async (req, res) => {
    const id = parseId(req.params.id);
    await withTx(db, req.actor, async (tx) => {
      const { rowCount } = await tx.query(
        'UPDATE tasks SET deleted_at = NULL, version = version + 1 WHERE id = $1 AND deleted_at IS NOT NULL',
        [id]
      );
      if (!rowCount) throw notFound('Deleted task');
      await logActivity(tx, id, req.actor, 'restored');
    });
    res.json(await loadTask(db, id));
  });

  // ---------- Checklist ----------

  async function requireTask(tx, id) {
    const { rowCount } = await tx.query('SELECT 1 FROM tasks WHERE id = $1 AND deleted_at IS NULL', [id]);
    if (!rowCount) throw notFound();
  }

  function validateSubtaskTitle(title) {
    if (typeof title !== 'string' || !title.trim()) throw badRequest('title is required');
    if (title.trim().length > 200) throw badRequest('title must be 200 characters or fewer');
    return title.trim();
  }

  // POST /api/tasks/5/subtasks   body: { "title": "Write tests" }
  router.post('/:id/subtasks', async (req, res) => {
    const id = parseId(req.params.id);
    const title = validateSubtaskTitle(req.body?.title);
    const subtask = await withTx(db, req.actor, async (tx) => {
      await requireTask(tx, id);
      const { rows } = await tx.query(
        `INSERT INTO subtasks (task_id, title, position)
         VALUES ($1, $2, COALESCE((SELECT MAX(position) FROM subtasks WHERE task_id = $1), 0) + 1000)
         RETURNING id, title, is_done, position`,
        [id, title]
      );
      await logActivity(tx, id, req.actor, 'subtask_added', null, null, title);
      return rows[0];
    });
    res.status(201).json(subtask);
  });

  // PATCH /api/tasks/5/subtasks/9   body: { "is_done": true } or { "title": "..." }
  router.patch('/:id/subtasks/:subtaskId', async (req, res) => {
    const id = parseId(req.params.id);
    const subtaskId = parseId(req.params.subtaskId, 'subtask id');
    const body = req.body || {};
    if (body.is_done !== undefined && typeof body.is_done !== 'boolean') throw badRequest('is_done must be true or false');
    const title = body.title !== undefined ? validateSubtaskTitle(body.title) : undefined;
    if (title === undefined && body.is_done === undefined) throw badRequest('nothing to update');

    const subtask = await withTx(db, req.actor, async (tx) => {
      const { rows } = await tx.query(
        `UPDATE subtasks SET title = COALESCE($3, title), is_done = COALESCE($4, is_done)
         WHERE id = $2 AND task_id = $1
         RETURNING id, title, is_done, position`,
        [id, subtaskId, title ?? null, body.is_done ?? null]
      );
      if (!rows.length) throw notFound('Subtask');
      if (body.is_done !== undefined) {
        await logActivity(tx, id, req.actor, body.is_done ? 'subtask_done' : 'subtask_reopened', null, null, rows[0].title);
      }
      return rows[0];
    });
    res.json(subtask);
  });

  // DELETE /api/tasks/5/subtasks/9
  router.delete('/:id/subtasks/:subtaskId', async (req, res) => {
    const id = parseId(req.params.id);
    const subtaskId = parseId(req.params.subtaskId, 'subtask id');
    await withTx(db, req.actor, async (tx) => {
      const { rowCount } = await tx.query('DELETE FROM subtasks WHERE id = $2 AND task_id = $1', [id, subtaskId]);
      if (!rowCount) throw notFound('Subtask');
    });
    res.status(204).end();
  });

  // ---------- Comments ----------

  // POST /api/tasks/5/comments   body: { "body": "Blocked on the VPC endpoint" }
  router.post('/:id/comments', async (req, res) => {
    const id = parseId(req.params.id);
    const text = typeof req.body?.body === 'string' ? req.body.body.trim() : '';
    if (!text) throw badRequest('comment text is required');
    if (text.length > 2000) throw badRequest('comments must be 2000 characters or fewer');

    const comment = await withTx(db, req.actor, async (tx) => {
      await requireTask(tx, id);
      const { rows } = await tx.query(
        'INSERT INTO comments (task_id, author, body) VALUES ($1, $2, $3) RETURNING id, author, body, created_at',
        [id, req.actor, text]
      );
      await logActivity(tx, id, req.actor, 'commented');
      return rows[0];
    });
    res.status(201).json(comment);
  });

  // DELETE /api/tasks/5/comments/3 : only the author can delete their comment
  router.delete('/:id/comments/:commentId', async (req, res) => {
    const id = parseId(req.params.id);
    const commentId = parseId(req.params.commentId, 'comment id');
    await withTx(db, req.actor, async (tx) => {
      const { rows } = await tx.query('SELECT author FROM comments WHERE id = $2 AND task_id = $1', [id, commentId]);
      if (!rows.length) throw notFound('Comment');
      if (rows[0].author !== req.actor) throw new HttpError(403, 'You can only delete your own comments');
      await tx.query('DELETE FROM comments WHERE id = $1', [commentId]);
    });
    res.status(204).end();
  });

  return router;
};
