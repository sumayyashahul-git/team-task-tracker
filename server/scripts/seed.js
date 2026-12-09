// Fills the database with realistic demo data, spread over the last few weeks so
// the dashboard has history to show.
//   npm run seed            add demo tasks
//   npm run seed -- --reset delete ALL tasks first (never run this against production)
const { createPool } = require('../src/db');
const { migrate } = require('../src/migrate');

const PEOPLE = ['Sumayya', 'Ahmed', 'Priya', 'Omar', 'Lina', 'Rahul'];

// [title, labels, priority, status, daysAgoCreated, dueInDays, assignee index]
const TASKS = [
  ['Set up RDS PostgreSQL', ['aws', 'database'], 'high', 'done', 30, -24, 0],
  ['Containerise API and push to ECR', ['aws', 'backend'], 'high', 'done', 28, -20, 0],
  ['Deploy API on ECS Fargate', ['aws', 'backend'], 'high', 'done', 26, -16, 0],
  ['Configure Vercel proxy to ALB', ['frontend', 'aws'], 'medium', 'done', 22, -14, 3],
  ['Daily summary Lambda', ['aws', 'lambda'], 'medium', 'done', 20, -12, 1],
  ['GitHub Actions OIDC role for deploys', ['ci-cd', 'security'], 'high', 'done', 18, -10, 0],
  ['Drag-and-drop board', ['frontend'], 'high', 'done', 14, -5, 2],
  ['Task detail drawer with comments', ['frontend'], 'medium', 'done', 12, -3, 2],
  ['Activity log for every change', ['backend', 'database'], 'medium', 'done', 10, -2, 0],
  ['Live updates with Postgres LISTEN/NOTIFY', ['backend', 'realtime'], 'high', 'done', 8, -1, 0],
  ['Dark mode', ['frontend', 'ux'], 'low', 'done', 6, 2, 4],
  ['Analytics endpoint for the dashboard', ['backend'], 'medium', 'in_progress', 5, 1, 1],
  ['Cognito sign-in for the board', ['aws', 'security'], 'high', 'in_progress', 4, 3, 0],
  ['CloudWatch alarm on API 5xx rate', ['aws', 'observability'], 'high', 'in_progress', 7, -2, 3],
  ['S3 pre-signed uploads for attachments', ['aws', 'backend'], 'medium', 'todo', 3, 6, 5],
  ['SES email for the daily summary', ['aws', 'lambda'], 'medium', 'todo', 9, -3, 1],
  ['Playwright end-to-end tests', ['testing'], 'medium', 'todo', 2, 8, 2],
  ['Terraform for the whole stack', ['aws', 'iac'], 'high', 'todo', 2, 12, 0],
  ['Write ADR: SSE vs WebSockets', ['docs'], 'low', 'todo', 1, 5, 4],
  ['Load test with k6 before demo', ['testing', 'performance'], 'low', 'todo', 1, 10, 5],
  ['Mobile layout polish', ['frontend', 'ux'], 'low', 'todo', 0, null, null],
];

const SUBTASKS = {
  'Cognito sign-in for the board': [['Create user pool', true], ['Hosted UI callback URLs', true], ['Verify JWT in Express', false], ['Map groups to roles', false]],
  'Analytics endpoint for the dashboard': [['Throughput query', true], ['Workload by assignee', true], ['Cycle time', false]],
  'Terraform for the whole stack': [['VPC and subnets', false], ['RDS + Secrets Manager', false], ['ECS service + ALB', false]],
};

const COMMENTS = {
  'CloudWatch alarm on API 5xx rate': [['Omar', 'Threshold: 5% of requests over 5 minutes?'], ['Sumayya', 'Yes, and send it to the SNS topic we use for the Lambda.']],
  'Cognito sign-in for the board': [['Ahmed', 'Hosted UI works locally. Need the Vercel URL added as a callback.']],
};

function daysAgo(n, hour = 10) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  d.setHours(hour, 0, 0, 0);
  return d;
}

function dateOnly(daysFromToday) {
  const d = new Date();
  d.setDate(d.getDate() + daysFromToday);
  return d.toLocaleDateString('en-CA');
}

async function main() {
  const pool = createPool();
  try {
    await migrate(pool);
    if (process.argv.includes('--reset')) {
      await pool.query('TRUNCATE tasks RESTART IDENTITY CASCADE');
      console.log('Removed existing tasks');
    }

    const position = { todo: 0, in_progress: 0, done: 0 };
    for (const [title, labels, priority, status, ago, due, who] of TASKS) {
      position[status] += 1000;
      const created = daysAgo(ago, 9);
      const started = status === 'todo' ? null : daysAgo(Math.max(ago - 1, 0), 11);
      const completed = status === 'done' ? daysAgo(Math.max(ago - 3, 0), 16) : null;
      const assignee = who === null ? null : PEOPLE[who];

      const { rows } = await pool.query(
        `INSERT INTO tasks (title, labels, priority, status, assignee, due_date, position,
                            created_at, started_at, completed_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8::timestamptz, $9::timestamptz, $10::timestamptz, COALESCE($10::timestamptz, $9::timestamptz, $8::timestamptz))
         RETURNING id`,
        [title, labels, priority, status, assignee, due === null ? null : dateOnly(due), position[status], created, started, completed]
      );
      const id = rows[0].id;
      await pool.query(`INSERT INTO task_activity (task_id, actor, action, created_at) VALUES ($1, 'Sumayya', 'created', $2)`, [id, created]);
      if (started) {
        await pool.query(
          `INSERT INTO task_activity (task_id, actor, action, field, from_value, to_value, created_at)
           VALUES ($1, $2, 'moved', 'status', 'todo', 'in_progress', $3)`,
          [id, assignee || 'Sumayya', started]
        );
      }
      if (completed) {
        await pool.query(
          `INSERT INTO task_activity (task_id, actor, action, field, from_value, to_value, created_at)
           VALUES ($1, $2, 'moved', 'status', 'in_progress', 'done', $3)`,
          [id, assignee || 'Sumayya', completed]
        );
      }
      for (const [i, [sub, done]] of (SUBTASKS[title] || []).entries()) {
        await pool.query('INSERT INTO subtasks (task_id, title, is_done, position) VALUES ($1, $2, $3, $4)', [id, sub, done, (i + 1) * 1000]);
      }
      for (const [author, body] of COMMENTS[title] || []) {
        await pool.query('INSERT INTO comments (task_id, author, body) VALUES ($1, $2, $3)', [id, author, body]);
      }
    }
    // Rebuild the daily snapshots the Lambda would have written, from the seeded history.
    await pool.query(`
      INSERT INTO daily_summary (summary_date, total_open, completed_today, overdue_count, created_today)
      SELECT d::date,
        COUNT(*) FILTER (WHERE t.created_at::date <= d AND (t.completed_at IS NULL OR t.completed_at::date > d)),
        COUNT(*) FILTER (WHERE t.completed_at::date = d),
        COUNT(*) FILTER (WHERE t.created_at::date <= d AND (t.completed_at IS NULL OR t.completed_at::date > d)
                         AND t.due_date < d),
        COUNT(*) FILTER (WHERE t.created_at::date = d)
      FROM generate_series(CURRENT_DATE - 30, CURRENT_DATE - 1, interval '1 day') AS d
      CROSS JOIN tasks t
      WHERE t.deleted_at IS NULL
      GROUP BY d
      ON CONFLICT (summary_date) DO NOTHING`);
    console.log(`Seeded ${TASKS.length} tasks`);
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
