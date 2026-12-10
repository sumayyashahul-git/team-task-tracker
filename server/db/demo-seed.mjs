// Demo data for the public site. One source of truth (server/db/demo-seed.mjs), used by:
//   - the API on first start in DEMO_MODE, when only the default "General" project exists
//   - the nightly Lambda reset (index.mjs, event { "action": "reset-demo" })
//   - `npm run seed` in server/ for local development
// Dates are relative to "now", so the board always looks current.

const PEOPLE = ['Sumayya', 'Ahmed', 'Priya', 'Omar', 'Lina', 'Rahul'];

const PROJECTS = [
  { key: 'PLAT', name: 'Cloud Platform', color: '#0ea5e9', description: 'AWS infrastructure, CI/CD and observability for every service.' },
  { key: 'WEB', name: 'Web App', color: '#8b5cf6', description: 'The customer-facing React app: features, performance and accessibility.' },
  { key: 'MOB', name: 'Mobile App', color: '#f97316', description: 'iOS and Android app built with React Native.' },
  { key: 'GTM', name: 'Q1 Launch', color: '#10b981', description: 'Everything needed to launch to the first 50 customers in Q1.' },
];

// [project, title, labels, priority, status, createdDaysAgo, dueInDays | null, person | null, description]
const TASKS = [
  ['PLAT', 'Provision RDS PostgreSQL with Multi-AZ', ['aws', 'database'], 'high', 'done', 34, -26, 0, 'Goal: a managed Postgres instance for all services.\n\nAcceptance criteria:\n- Private subnets only\n- Automated backups, 7-day retention\n- Credentials in Secrets Manager'],
  ['PLAT', 'Containerise the API and push to ECR', ['aws', 'docker'], 'high', 'done', 32, -22, 0, ''],
  ['PLAT', 'Run the API on ECS Fargate behind an ALB', ['aws', 'ecs'], 'high', 'done', 30, -18, 0, 'Two tasks across two AZs, health check on /health, rolling deploys.'],
  ['PLAT', 'GitHub Actions pipeline: test, build, deploy', ['ci-cd'], 'high', 'done', 27, -15, 3, ''],
  ['PLAT', 'Nightly summary job with EventBridge + Lambda', ['aws', 'lambda'], 'medium', 'done', 24, -12, 1, ''],
  ['PLAT', 'Live updates with Postgres LISTEN/NOTIFY', ['realtime', 'backend'], 'high', 'done', 16, -6, 0, 'Stream task changes to browsers over Server-Sent Events, across all API containers.'],
  ['PLAT', 'CloudWatch alarm on API 5xx rate', ['aws', 'observability'], 'high', 'in_progress', 9, -2, 3, 'Alarm when 5xx responses exceed 5% for 5 minutes and notify the on-call SNS topic.'],
  ['PLAT', 'Move infrastructure to Terraform', ['aws', 'iac'], 'high', 'in_progress', 6, 9, 0, ''],
  ['PLAT', 'Amazon Bedrock access for the AI assistant', ['aws', 'ai'], 'medium', 'done', 5, -1, 0, ''],
  ['PLAT', 'Load test the API with k6 (500 rps)', ['performance', 'testing'], 'medium', 'todo', 3, 6, 5, ''],
  ['PLAT', 'Enable WAF rate-based rules on the ALB', ['security', 'aws'], 'low', 'todo', 2, 14, null, ''],

  ['WEB', 'Drag-and-drop Kanban board', ['frontend', 'ux'], 'high', 'done', 21, -9, 2, ''],
  ['WEB', 'Task detail drawer with comments', ['frontend'], 'medium', 'done', 19, -7, 2, ''],
  ['WEB', 'Dashboard: cycle time and throughput charts', ['frontend', 'analytics'], 'medium', 'done', 14, -4, 4, ''],
  ['WEB', 'Dark mode', ['frontend', 'ux'], 'low', 'done', 12, -3, 4, ''],
  ['WEB', 'Calendar view with drag to reschedule', ['frontend', 'ux'], 'medium', 'in_progress', 5, 1, 2, ''],
  ['WEB', 'Command palette (Ctrl+K)', ['frontend', 'ux'], 'low', 'done', 8, -2, 4, ''],
  ['WEB', 'Accessibility audit (WCAG 2.2 AA)', ['a11y', 'frontend'], 'high', 'todo', 4, 3, 4, 'Run axe and a manual keyboard pass on every page; fix all serious issues.'],
  ['WEB', 'Cognito sign-in with Google', ['auth', 'aws'], 'high', 'in_progress', 7, 2, 1, ''],
  ['WEB', 'Lighthouse performance score above 90', ['performance', 'frontend'], 'medium', 'todo', 2, 10, 2, ''],
  ['WEB', 'Fix: due dates shift by a day in UTC-5', ['bug', 'frontend'], 'high', 'todo', 1, 0, 2, 'Reported by a customer in New York. Dates are parsed as UTC midnight.'],

  ['MOB', 'React Native project setup with Expo', ['mobile'], 'medium', 'done', 22, -14, 5, ''],
  ['MOB', 'Push notifications for task assignments', ['mobile', 'aws'], 'medium', 'in_progress', 10, 4, 5, 'Use Amazon SNS mobile push; respect quiet hours.'],
  ['MOB', 'Offline mode: queue changes and sync', ['mobile', 'sync'], 'high', 'todo', 6, 12, 5, ''],
  ['MOB', 'App Store screenshots and listing', ['release'], 'low', 'todo', 3, 18, 4, ''],
  ['MOB', 'Crash: board freezes when a task has 50+ comments', ['bug', 'mobile'], 'high', 'todo', 2, -1, 5, ''],

  ['GTM', 'Pricing page copy and FAQ', ['marketing'], 'medium', 'done', 15, -5, 4, ''],
  ['GTM', 'Onboarding email sequence (3 emails)', ['marketing', 'email'], 'medium', 'in_progress', 8, 3, 4, ''],
  ['GTM', 'Security questionnaire for first enterprise customer', ['security', 'sales'], 'high', 'in_progress', 6, -1, 3, ''],
  ['GTM', 'Status page and incident runbook', ['ops', 'docs'], 'medium', 'todo', 4, 7, 3, ''],
  ['GTM', 'Demo video (2 minutes)', ['marketing'], 'low', 'todo', 2, 11, 1, ''],
  ['GTM', 'Data processing agreement reviewed by legal', ['legal'], 'high', 'todo', 5, 5, null, ''],
];

const SUBTASKS = {
  'Move infrastructure to Terraform': [['VPC, subnets and security groups', true], ['RDS and Secrets Manager', true], ['ECS service, ALB and target groups', false], ['Lambda and EventBridge rules', false], ['Remote state in S3 with locking', false]],
  'CloudWatch alarm on API 5xx rate': [['Metric filter on structured logs', true], ['Alarm + SNS topic', false], ['Test by forcing 500s in staging', false]],
  'Cognito sign-in with Google': [['User pool and app client', true], ['Google identity provider', true], ['Verify JWTs in Express', false], ['Map groups to roles', false]],
  'Calendar view with drag to reschedule': [['Month grid', true], ['Drag a task to a new day', true], ['Unscheduled tasks list', false]],
  'Push notifications for task assignments': [['SNS platform applications', true], ['Device token registration', false], ['Quiet hours setting', false]],
  'Onboarding email sequence (3 emails)': [['Welcome email', true], ['Day 3: invite your team', false], ['Day 7: connect your calendar', false]],
  'Security questionnaire for first enterprise customer': [['Encryption at rest and in transit', true], ['Access control and audit logs', true], ['Incident response process', false], ['Sub-processor list', false]],
  'Accessibility audit (WCAG 2.2 AA)': [['Automated axe scan', false], ['Keyboard-only walkthrough', false], ['Screen reader pass (NVDA)', false]],
};

// [title, author, body, hoursAgo]
const COMMENTS = [
  ['CloudWatch alarm on API 5xx rate', 'Omar', 'Threshold of 5% over 5 minutes, or should we use p99 latency as well?', 30],
  ['CloudWatch alarm on API 5xx rate', 'Sumayya', 'Both. Latency alarm on p99 > 1.5s, and send both to the same SNS topic.', 26],
  ['Cognito sign-in with Google', 'Ahmed', 'Waiting on the Google OAuth client to be approved for the production domain.', 20],
  ['Security questionnaire for first enterprise customer', 'Omar', 'Blocked on the pen-test report. Asked the vendor for an ETA.', 9],
  ['Move infrastructure to Terraform', 'Sumayya', 'Importing the existing ALB without downtime: plan looks clean in staging.', 5],
  ['Fix: due dates shift by a day in UTC-5', 'Priya', 'Reproduced. Fix is to parse YYYY-MM-DD as local midnight.', 3],
  ['Crash: board freezes when a task has 50+ comments', 'Rahul', 'Profiling shows the comment list re-renders on every keystroke. Virtualising it.', 2],
  ['Calendar view with drag to reschedule', 'Lina', 'Looks great. Can weekends be greyed out?', 6],
];

const day = (daysFromNow, hour = 10) => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + daysFromNow);
  d.setUTCHours(hour - 4, (daysFromNow * 37) % 60, 0, 0); // ~Dubai working hours
  return d;
};
const dateOnly = (daysFromNow) => day(daysFromNow, 12).toISOString().slice(0, 10);

export async function seedDemo(client) {
  await client.query('BEGIN');
  try {
    await client.query('TRUNCATE projects, tasks, subtasks, comments, task_activity, daily_summary RESTART IDENTITY CASCADE');

    const projectIds = {};
    for (const [i, p] of PROJECTS.entries()) {
      const { rows } = await client.query(
        'INSERT INTO projects (name, key, color, description, position, created_at) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id',
        [p.name, p.key, p.color, p.description, (i + 1) * 1000, day(-40)]
      );
      projectIds[p.key] = rows[0].id;
    }

    const taskIds = {};
    const position = {};
    for (const [key, title, labels, priority, status, ago, due, who, description] of TASKS) {
      const slot = `${key}:${status}`;
      position[slot] = (position[slot] || 0) + 1000;
      const created = day(-ago, 9);
      const started = status === 'todo' ? null : day(-Math.max(ago - 2, 0), 11);
      const completed = status === 'done' ? day(-Math.max(ago - 5, 0), 16) : null;
      const assignee = who === null ? null : PEOPLE[who];
      const { rows } = await client.query(
        `INSERT INTO tasks (project_id, title, description, labels, priority, status, assignee, due_date, position,
                            created_at, started_at, completed_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::timestamptz, $11::timestamptz, $12::timestamptz,
                 COALESCE($12::timestamptz, $11::timestamptz, $10::timestamptz))
         RETURNING id`,
        [projectIds[key], title, description, labels, priority, status, assignee, due === null ? null : dateOnly(due),
         position[slot], created, started, completed]
      );
      const id = rows[0].id;
      taskIds[title] = id;

      const log = (actor, action, at, from = null, to = null) =>
        client.query(
          `INSERT INTO task_activity (task_id, actor, action, field, from_value, to_value, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [id, actor, action, action === 'moved' ? 'status' : null, from, to, at]
        );
      await log('Sumayya', 'created', created);
      if (started) await log(assignee || 'Sumayya', 'moved', started, 'todo', 'in_progress');
      if (completed) await log(assignee || 'Sumayya', 'moved', completed, 'in_progress', 'done');

      for (const [i, [sub, done]] of (SUBTASKS[title] || []).entries()) {
        await client.query('INSERT INTO subtasks (task_id, title, is_done, position) VALUES ($1, $2, $3, $4)', [id, sub, done, (i + 1) * 1000]);
      }
    }

    for (const [title, author, body, hoursAgo] of COMMENTS) {
      const at = new Date(Date.now() - hoursAgo * 3600 * 1000);
      await client.query('INSERT INTO comments (task_id, author, body, created_at) VALUES ($1, $2, $3, $4)', [taskIds[title], author, body, at]);
      await client.query(
        `INSERT INTO task_activity (task_id, actor, action, created_at) VALUES ($1, $2, 'commented', $3)`,
        [taskIds[title], author, at]
      );
    }

    // Rebuild the daily snapshots the Lambda would have written over the last 30 days.
    await client.query(`
      INSERT INTO daily_summary (summary_date, total_open, completed_today, overdue_count, created_today)
      SELECT d::date,
        COUNT(t.id) FILTER (WHERE t.created_at::date <= d AND (t.completed_at IS NULL OR t.completed_at::date > d)),
        COUNT(t.id) FILTER (WHERE t.completed_at::date = d),
        COUNT(t.id) FILTER (WHERE t.created_at::date <= d AND (t.completed_at IS NULL OR t.completed_at::date > d) AND t.due_date < d),
        COUNT(t.id) FILTER (WHERE t.created_at::date = d)
      FROM generate_series(CURRENT_DATE - 30, CURRENT_DATE - 1, interval '1 day') AS d
      LEFT JOIN tasks t ON TRUE
      GROUP BY d`);

    await client.query('COMMIT');
    return { projects: PROJECTS.length, tasks: TASKS.length, comments: COMMENTS.length };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  }
}
