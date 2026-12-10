const os = require('os');
const express = require('express');
const { parseId } = require('../lib');

const startedAt = new Date();

// GET /api/meta   : what's running, where, and how healthy (drives the About page)
// GET /api/activity : recent changes across the team (activity feed)
module.exports = function metaRouter(db, { ai, events }) {
  const router = express.Router();

  router.get('/meta', async (req, res) => {
    const t0 = Date.now();
    const { rows } = await db.query(`
      SELECT current_setting('server_version') AS pg_version,
             pg_database_size(current_database()) AS db_bytes,
             (SELECT COUNT(*)::int FROM projects WHERE archived_at IS NULL) AS projects,
             (SELECT COUNT(*)::int FROM tasks WHERE deleted_at IS NULL) AS tasks,
             (SELECT COUNT(*)::int FROM comments) AS comments,
             (SELECT COUNT(*)::int FROM task_activity) AS activity,
             (SELECT COUNT(*)::int FROM task_activity WHERE created_at >= NOW() - interval '24 hours') AS changes_24h,
             (SELECT MAX(name) FROM schema_migrations) AS schema_version,
             (SELECT MAX(generated_at) FROM daily_summary) AS last_lambda_run`);
    const dbMs = Date.now() - t0;
    const r = rows[0];

    res.json({
      version: process.env.APP_VERSION || 'dev',
      startedAt: startedAt.toISOString(),
      uptimeSeconds: Math.round(process.uptime()),
      node: process.version,
      region: process.env.AWS_REGION || 'local',
      // On Fargate the hostname identifies the task, so refreshing shows the ALB spreading load.
      container: os.hostname(),
      memoryMb: Math.round(process.memoryUsage().rss / 1048576),
      demoMode: process.env.DEMO_MODE === 'true',
      ai: { enabled: ai.enabled, model: ai.model },
      liveClients: events.clientCount,
      database: {
        engine: 'PostgreSQL',
        version: String(r.pg_version).split(' ')[0],
        sizeMb: Math.round((Number(r.db_bytes) / 1048576) * 10) / 10,
        latencyMs: dbMs,
        schema: r.schema_version,
      },
      counts: { projects: r.projects, tasks: r.tasks, comments: r.comments, activity: r.activity, changes24h: r.changes_24h },
      lastLambdaRun: r.last_lambda_run,
    });
  });

  router.get('/activity', async (req, res) => {
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 50);
    const project = req.query.project ? parseId(req.query.project, 'project') : null;
    const { rows } = await db.query(
      `SELECT a.id, a.actor, a.action, a.field, a.from_value, a.to_value, a.created_at,
              t.id AS task_id, t.title AS task_title, p.key AS project_key, p.color AS project_color
       FROM task_activity a
       JOIN tasks t ON t.id = a.task_id
       JOIN projects p ON p.id = t.project_id
       WHERE ($1::int IS NULL OR t.project_id = $1) AND p.archived_at IS NULL
       ORDER BY a.created_at DESC, a.id DESC
       LIMIT $2`,
      [project, limit]
    );
    res.json(rows);
  });

  return router;
};
