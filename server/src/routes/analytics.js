const express = require('express');
const { parseId } = require('../lib');

const TZ = process.env.REPORT_TIMEZONE || 'Asia/Dubai';

// GET /api/analytics?days=14
// Everything is aggregated in SQL so the browser receives a few small arrays,
// not every task.
module.exports = function analyticsRouter(db) {
  const router = express.Router();

  router.get('/', async (req, res) => {
    const days = Math.min(Math.max(parseInt(req.query.days, 10) || 14, 7), 90);
    const project = req.query.project ? parseId(req.query.project, 'project') : null;
    // Same filter in every query: live tasks, optionally one project ($3).
    const scope = `deleted_at IS NULL AND ($3::int IS NULL OR project_id = $3)`;

    // "Today" in the team's timezone, and the first day of the range.
    const range = `(NOW() AT TIME ZONE $1)::date - ($2::int - 1)`;

    const [kpis, throughput, workload, overdue, labels, snapshots] = await Promise.all([
      db.query(
        `SELECT
           COUNT(*) FILTER (WHERE status = 'todo')::int                         AS todo,
           COUNT(*) FILTER (WHERE status = 'in_progress')::int                  AS in_progress,
           COUNT(*) FILTER (WHERE status <> 'done'
                            AND (is_overdue OR due_date < (NOW() AT TIME ZONE $1)::date))::int AS overdue,
           COUNT(*) FILTER (WHERE status = 'done'
                            AND (completed_at AT TIME ZONE $1)::date >= ${range})::int AS completed,
           COUNT(*) FILTER (WHERE (created_at AT TIME ZONE $1)::date >= ${range})::int AS created,
           -- Cycle time: started -> done. Lead time: created -> done. In hours.
           ROUND(AVG(EXTRACT(EPOCH FROM completed_at - started_at) / 3600)
                 FILTER (WHERE status = 'done' AND started_at IS NOT NULL
                         AND (completed_at AT TIME ZONE $1)::date >= ${range}))::int AS avg_cycle_hours,
           ROUND(AVG(EXTRACT(EPOCH FROM completed_at - created_at) / 3600)
                 FILTER (WHERE status = 'done'
                         AND (completed_at AT TIME ZONE $1)::date >= ${range}))::int AS avg_lead_hours,
           COUNT(*) FILTER (WHERE status = 'done' AND due_date IS NOT NULL
                            AND (completed_at AT TIME ZONE $1)::date >= ${range})::int AS completed_with_due,
           COUNT(*) FILTER (WHERE status = 'done' AND due_date IS NOT NULL
                            AND (completed_at AT TIME ZONE $1)::date <= due_date
                            AND (completed_at AT TIME ZONE $1)::date >= ${range})::int AS completed_on_time
         FROM tasks WHERE ${scope}`,
        [TZ, days, project]
      ),
      // One row per day, including days with nothing (generate_series fills the gaps).
      db.query(
        `SELECT d::date::text AS day,
                (SELECT COUNT(*) FROM tasks t WHERE t.deleted_at IS NULL AND ($3::int IS NULL OR t.project_id = $3)
                   AND (t.created_at AT TIME ZONE $1)::date = d::date)::int AS created,
                (SELECT COUNT(*) FROM tasks t WHERE t.deleted_at IS NULL AND ($3::int IS NULL OR t.project_id = $3) AND t.status = 'done'
                   AND (t.completed_at AT TIME ZONE $1)::date = d::date)::int AS completed
         FROM generate_series(${range}, (NOW() AT TIME ZONE $1)::date, interval '1 day') AS d
         ORDER BY d`,
        [TZ, days, project]
      ),
      db.query(
        `SELECT COALESCE(assignee, 'Unassigned') AS assignee,
                COUNT(*) FILTER (WHERE status = 'todo')::int        AS todo,
                COUNT(*) FILTER (WHERE status = 'in_progress')::int AS in_progress,
                COUNT(*) FILTER (WHERE status = 'done'
                                 AND (completed_at AT TIME ZONE $1)::date >= ${range})::int AS done,
                COUNT(*) FILTER (WHERE status <> 'done'
                                 AND (is_overdue OR due_date < (NOW() AT TIME ZONE $1)::date))::int AS overdue
         FROM tasks WHERE ${scope}
         GROUP BY 1
         HAVING COUNT(*) FILTER (WHERE status <> 'done'
                                 OR (completed_at AT TIME ZONE $1)::date >= ${range}) > 0
         ORDER BY COUNT(*) FILTER (WHERE status <> 'done') DESC, 1`,
        [TZ, days, project]
      ),
      db.query(
        `SELECT priority, COUNT(*)::int AS count
         FROM tasks
         WHERE ${scope} AND status <> 'done'
           AND (is_overdue OR due_date < (NOW() AT TIME ZONE $1)::date)
           AND $2::int > 0
         GROUP BY priority`,
        [TZ, days, project]
      ),
      db.query(
        `SELECT label, COUNT(*)::int AS open
         FROM tasks, unnest(labels) AS label
         WHERE ${scope} AND status <> 'done' AND $1::text IS NOT NULL AND $2::int > 0
         GROUP BY label ORDER BY open DESC, label LIMIT 8`,
        [TZ, days, project]
      ),
      // Daily snapshots written by the Lambda job
      db.query(
        `SELECT summary_date::text AS day, total_open, overdue_count
         FROM daily_summary
         WHERE summary_date >= (NOW() AT TIME ZONE $1)::date - $2::int
         ORDER BY summary_date`,
        [TZ, days]
      ),
    ]);

    const byPriority = { high: 0, medium: 0, low: 0 };
    for (const row of overdue.rows) byPriority[row.priority] = row.count;

    res.json({
      days,
      project,
      timezone: TZ,
      kpis: kpis.rows[0],
      throughput: throughput.rows,
      workload: workload.rows,
      overdueByPriority: byPriority,
      labels: labels.rows,
      snapshots: snapshots.rows,
    });
  });

  return router;
};
