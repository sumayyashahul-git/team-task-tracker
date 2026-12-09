// Integration tests: the real Express app against a real Postgres database.
// Run with TEST_DATABASE_URL pointing at a throwaway database (CI starts one).
//   TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5432/tasks_test DB_SSL=false npm test
const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const { Pool } = require('pg');

const { createApp } = require('../src/app');
const { migrate } = require('../src/migrate');
const { validateTask } = require('../src/validation');

const url = process.env.TEST_DATABASE_URL;
const skip = url ? false : 'TEST_DATABASE_URL not set';

let pool;
let app;
const as = (name) => ({ 'X-Actor': encodeURIComponent(name) });

before(async () => {
  if (!url) return;
  pool = new Pool({ connectionString: url });
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await migrate(pool, { log: () => {} });
  app = createApp(pool, { log: () => {}, rateLimitPerMinute: 10000 });
});

after(async () => {
  if (app) await app.locals.events.stop();
  if (pool) await pool.end();
});

beforeEach(async () => {
  if (pool) await pool.query('TRUNCATE tasks, daily_summary RESTART IDENTITY CASCADE');
});

async function createTask(body = {}, actor = 'Sumayya') {
  const res = await request(app).post('/api/tasks').set(as(actor)).send({ title: 'Write tests', ...body });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body;
}

// ---------- Pure validation (no database needed) ----------

test('validation rejects bad input and accepts good input', () => {
  assert.deepEqual(validateTask({ title: 'ok', priority: 'high', labels: ['A'] }), []);
  assert.ok(validateTask({}).includes('title is required'));
  assert.ok(validateTask({ title: 'x', priority: 'urgent' }).length);
  assert.ok(validateTask({ title: 'x', due_date: '15/11/2026' }).length);
  assert.ok(validateTask({ title: 'x', labels: 'aws' }).length);
  assert.ok(validateTask({ title: 'x', labels: Array.from({ length: 9 }, (_, i) => `l${i}`) }).length);
  assert.deepEqual(validateTask({ status: 'done' }, true), []);
});

// ---------- API ----------

test('migrations are idempotent', { skip }, async () => {
  const ran = await migrate(pool, { log: () => {} });
  assert.deepEqual(ran, []);
});

test('creates a task with labels, normalised, at the top of its column', { skip }, async () => {
  const first = await createTask({ title: 'First' });
  const second = await createTask({ title: '  Second  ', labels: ['AWS', 'aws', 'Back End'] });
  assert.equal(second.title, 'Second');
  assert.deepEqual(second.labels, ['aws', 'back-end']);
  assert.ok(second.position < first.position);
  assert.equal(second.version, 1);
});

test('rejects invalid tasks with a 400 and a list of errors', { skip }, async () => {
  const res = await request(app).post('/api/tasks').send({ title: '', priority: 'urgent' });
  assert.equal(res.status, 400);
  assert.equal(res.body.errors.length, 2);
});

test('filters by status, label, priority, overdue and search text', { skip }, async () => {
  await createTask({ title: 'Lambda alarm', labels: ['aws'], priority: 'high', due_date: '2020-01-01' });
  await createTask({ title: 'Dark mode', labels: ['frontend'] });
  const t = await createTask({ title: 'Done thing', labels: ['aws'] });
  await request(app).patch(`/api/tasks/${t.id}`).send({ status: 'done' });

  const get = async (qs) => (await request(app).get(`/api/tasks?${qs}`)).body.map((x) => x.title);
  assert.deepEqual(await get('label=aws&status=todo'), ['Lambda alarm']);
  assert.deepEqual(await get('priority=high'), ['Lambda alarm']);
  assert.deepEqual(await get('overdue=true'), ['Lambda alarm']);
  assert.deepEqual(await get('q=dark'), ['Dark mode']);
  assert.equal((await request(app).get('/api/tasks?status=nope')).status, 400);
});

test('moving a task sets timestamps, bumps the version and logs activity', { skip }, async () => {
  const task = await createTask();
  const started = await request(app).patch(`/api/tasks/${task.id}`).set(as('Ahmed')).send({ status: 'in_progress', version: 1 });
  assert.equal(started.status, 200);
  assert.ok(started.body.started_at);
  assert.equal(started.body.completed_at, null);
  assert.equal(started.body.version, 2);

  const done = await request(app).patch(`/api/tasks/${task.id}`).send({ status: 'done', position: 42.5 });
  assert.ok(done.body.completed_at);
  assert.equal(done.body.position, 42.5);

  const detail = await request(app).get(`/api/tasks/${task.id}`);
  const moves = detail.body.activity.filter((a) => a.action === 'moved').map((a) => `${a.actor}:${a.to_value}`);
  assert.deepEqual(moves.sort(), ['Ahmed:in_progress', 'Guest:done']);
});

test('returns 409 when the task changed since the client loaded it', { skip }, async () => {
  const task = await createTask();
  await request(app).patch(`/api/tasks/${task.id}`).send({ title: 'Renamed', version: 1 });
  const stale = await request(app).patch(`/api/tasks/${task.id}`).send({ title: 'Mine', version: 1 });
  assert.equal(stale.status, 409);
});

test('delete is soft and can be undone', { skip }, async () => {
  const task = await createTask();
  assert.equal((await request(app).delete(`/api/tasks/${task.id}`)).status, 204);
  assert.equal((await request(app).get('/api/tasks')).body.length, 0);
  assert.equal((await request(app).get(`/api/tasks/${task.id}`)).status, 404);

  const restored = await request(app).post(`/api/tasks/${task.id}/restore`);
  assert.equal(restored.status, 200);
  assert.equal((await request(app).get('/api/tasks')).body.length, 1);
});

test('checklist and comments', { skip }, async () => {
  const task = await createTask();
  const sub = await request(app).post(`/api/tasks/${task.id}/subtasks`).send({ title: 'Step 1' });
  assert.equal(sub.status, 201);
  await request(app).post(`/api/tasks/${task.id}/subtasks`).send({ title: 'Step 2' });
  await request(app).patch(`/api/tasks/${task.id}/subtasks/${sub.body.id}`).send({ is_done: true });

  const comment = await request(app).post(`/api/tasks/${task.id}/comments`).set(as('Priya')).send({ body: 'Looks good' });
  assert.equal(comment.body.author, 'Priya');

  const [card] = (await request(app).get('/api/tasks')).body;
  assert.equal(card.subtask_count, 2);
  assert.equal(card.subtask_done, 1);
  assert.equal(card.comment_count, 1);

  // Only the author can delete a comment
  assert.equal((await request(app).delete(`/api/tasks/${task.id}/comments/${comment.body.id}`).set(as('Omar'))).status, 403);
  assert.equal((await request(app).delete(`/api/tasks/${task.id}/comments/${comment.body.id}`).set(as('Priya'))).status, 204);
});

test('analytics returns KPIs, a full day series and workload', { skip }, async () => {
  const a = await createTask({ assignee: 'Ahmed', labels: ['aws'] });
  await createTask({ assignee: 'Ahmed', due_date: '2020-01-01', priority: 'high' });
  await request(app).patch(`/api/tasks/${a.id}`).send({ status: 'done' });

  const res = await request(app).get('/api/analytics?days=7');
  assert.equal(res.status, 200);
  assert.equal(res.body.throughput.length, 7);
  assert.equal(res.body.kpis.completed, 1);
  assert.equal(res.body.kpis.overdue, 1);
  assert.equal(res.body.overdueByPriority.high, 1);
  assert.deepEqual(res.body.workload[0], { assignee: 'Ahmed', todo: 1, in_progress: 0, done: 1, overdue: 1 });
});

test('live events stream task changes with the actor', { skip }, async () => {
  const server = app.listen(0);
  const { port } = server.address();
  const controller = new AbortController();
  try {
    const res = await fetch(`http://localhost:${port}/api/events`, { signal: controller.signal });
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let text = '';
    while (!text.includes('event: ready')) text += decoder.decode((await reader.read()).value);
    await new Promise((r) => setTimeout(r, 200)); // let LISTEN register

    await createTask({ title: 'Live' }, 'Lina');
    while (!text.includes('event: task')) text += decoder.decode((await reader.read()).value);
    const data = JSON.parse(text.split('event: task\ndata: ')[1].split('\n')[0]);
    assert.equal(data.actor, 'Lina');
    assert.equal(data.table, 'tasks');
  } finally {
    controller.abort();
    await new Promise((r) => server.close(r));
  }
});

test('unknown routes and bad JSON get problem-details errors', { skip }, async () => {
  const missing = await request(app).get('/api/nope');
  assert.equal(missing.status, 404);
  const bad = await request(app).post('/api/tasks').set('Content-Type', 'application/json').send('{oops');
  assert.equal(bad.status, 400);
  assert.equal(bad.body.error, 'Request body is not valid JSON');
});
