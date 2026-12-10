const express = require('express');
const { HttpError, badRequest, notFound, withTx, parseId } = require('../lib');

const PROJECT_SELECT = `
  SELECT p.id, p.name, p.key, p.color, p.description, p.position, p.created_at,
         COUNT(t.id) FILTER (WHERE t.status <> 'done')::int                     AS open_count,
         COUNT(t.id) FILTER (WHERE t.status = 'done')::int                      AS done_count,
         COUNT(t.id) FILTER (WHERE t.status <> 'done'
                             AND (t.is_overdue OR t.due_date < CURRENT_DATE))::int AS overdue_count
  FROM projects p
  LEFT JOIN tasks t ON t.project_id = p.id AND t.deleted_at IS NULL`;

// "Mobile App" -> "MA", "Platform" -> "PLAT"
function suggestKey(name) {
  const words = name.toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').split(/\s+/).filter(Boolean);
  let key = words.length > 1 ? words.map((w) => w[0]).join('') : (words[0] || 'PRJ').slice(0, 4);
  if (!/^[A-Z]/.test(key)) key = `P${key}`;
  return key.slice(0, 5).padEnd(2, 'X');
}

function validate(body, partial) {
  const errors = [];
  if (!body || typeof body !== 'object') return ['request body must be a JSON object'];
  if (!partial || body.name !== undefined) {
    if (typeof body.name !== 'string' || !body.name.trim()) errors.push('name is required');
    else if (body.name.trim().length > 60) errors.push('name must be 60 characters or fewer');
  }
  if (body.key !== undefined && (typeof body.key !== 'string' || !/^[A-Z][A-Z0-9]{1,4}$/.test(body.key.trim().toUpperCase()))) {
    errors.push('key must be 2–5 letters or digits, starting with a letter');
  }
  if (body.color !== undefined && (typeof body.color !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(body.color))) {
    errors.push('color must be a hex colour like #4f46e5');
  }
  if (body.description !== undefined && (typeof body.description !== 'string' || body.description.length > 500)) {
    errors.push('description must be text of 500 characters or fewer');
  }
  return errors;
}

module.exports = function projectsRouter(db) {
  const router = express.Router();

  router.get('/', async (req, res) => {
    const { rows } = await db.query(
      `${PROJECT_SELECT} WHERE p.archived_at IS NULL GROUP BY p.id ORDER BY p.position, p.id`
    );
    res.json(rows);
  });

  router.post('/', async (req, res) => {
    const errors = validate(req.body, false);
    if (errors.length) throw badRequest(errors);
    const name = req.body.name.trim();
    const key = (req.body.key || suggestKey(name)).trim().toUpperCase();

    const id = await withTx(db, req.actor, async (tx) => {
      const taken = await tx.query('SELECT 1 FROM projects WHERE key = $1', [key]);
      if (taken.rowCount) throw new HttpError(409, `The key ${key} is already used by another project`);
      const { rows } = await tx.query(
        `INSERT INTO projects (name, key, color, description, position)
         VALUES ($1, $2, $3, $4, COALESCE((SELECT MAX(position) FROM projects), 0) + 1000)
         RETURNING id`,
        [name, key, req.body.color || '#4f46e5', (req.body.description || '').trim()]
      );
      return rows[0].id;
    });
    const { rows } = await db.query(`${PROJECT_SELECT} WHERE p.id = $1 GROUP BY p.id`, [id]);
    res.status(201).json(rows[0]);
  });

  router.patch('/:id', async (req, res) => {
    const id = parseId(req.params.id);
    const errors = validate(req.body, true);
    if (errors.length) throw badRequest(errors);
    const b = req.body;

    await withTx(db, req.actor, async (tx) => {
      const key = b.key?.trim().toUpperCase();
      if (key) {
        const taken = await tx.query('SELECT 1 FROM projects WHERE key = $1 AND id <> $2', [key, id]);
        if (taken.rowCount) throw new HttpError(409, `The key ${key} is already used by another project`);
      }
      const { rowCount } = await tx.query(
        `UPDATE projects SET name = COALESCE($2, name), key = COALESCE($3, key),
                             color = COALESCE($4, color), description = COALESCE($5, description)
         WHERE id = $1 AND archived_at IS NULL`,
        [id, b.name?.trim() ?? null, key ?? null, b.color ?? null, b.description?.trim() ?? null]
      );
      if (!rowCount) throw notFound('Project');
    });
    const { rows } = await db.query(`${PROJECT_SELECT} WHERE p.id = $1 GROUP BY p.id`, [id]);
    res.json(rows[0]);
  });

  // DELETE archives the project (its tasks are kept but hidden).
  router.delete('/:id', async (req, res) => {
    const id = parseId(req.params.id);
    await withTx(db, req.actor, async (tx) => {
      const { rows } = await tx.query('SELECT COUNT(*)::int AS n FROM projects WHERE archived_at IS NULL');
      if (rows[0].n <= 1) throw badRequest('You need at least one project');
      const { rowCount } = await tx.query(
        'UPDATE projects SET archived_at = NOW() WHERE id = $1 AND archived_at IS NULL',
        [id]
      );
      if (!rowCount) throw notFound('Project');
    });
    res.status(204).end();
  });

  return router;
};

module.exports.suggestKey = suggestKey;
