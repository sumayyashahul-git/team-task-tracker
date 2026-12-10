const { createApp } = require('./app');
const { createPool } = require('./db');
const path = require('path');
const { pathToFileURL } = require('url');
const { migrate } = require('./migrate');

// On the public demo, load the demo dataset the first time the API starts,
// i.e. while the database only has the default "General" project from
// migration 003. Once the demo projects exist this never runs again; after
// that the Lambda's nightly reset keeps the data fresh.
async function seedDemoIfEmpty(pool) {
  const { rows } = await pool.query(
    `SELECT COUNT(*)::int AS projects, BOOL_AND(key = 'GEN') AS only_general FROM projects`
  );
  if (rows[0].projects > 1 || !rows[0].only_general) return;
  const { seedDemo } = await import(pathToFileURL(path.join(__dirname, '..', 'db', 'demo-seed.mjs')).href);
  const client = await pool.connect();
  try {
    const result = await seedDemo(client);
    console.log(JSON.stringify({ level: 'info', msg: 'demo data loaded', ...result }));
  } finally {
    client.release();
  }
}

const port = Number(process.env.PORT) || 8080;
const pool = createPool();

async function start() {
  // Bring the schema up to date before taking traffic. During a rolling deploy
  // the new container migrates first; an advisory lock stops two containers
  // migrating at once. If a migration fails the container exits, the ALB health
  // check never passes, and ECS keeps the old version running.
  if (process.env.RUN_MIGRATIONS !== 'false') {
    await migrate(pool);
  }
  if (process.env.DEMO_MODE === 'true') await seedDemoIfEmpty(pool);

  const app = createApp(pool);
  const server = app.listen(port, () => {
    console.log(JSON.stringify({ level: 'info', msg: `API listening on http://localhost:${port}` }));
  });

  // Keep idle connections open longer than the ALB's idle timeout (60s),
  // otherwise Node can close a socket the ALB is about to reuse (random 502s).
  server.keepAliveTimeout = 65000;
  server.headersTimeout = 66000;

  // During a deploy, ECS sends SIGTERM before stopping the old container.
  // Closing cleanly lets in-flight requests finish and releases DB connections.
  process.on('SIGTERM', async () => {
    await app.locals.events.stop(); // end live streams so server.close() can finish
    server.close(() => pool.end().then(() => process.exit(0)));
  });
}

start().catch((err) => {
  console.error(JSON.stringify({ level: 'error', msg: 'startup failed', error: err.message }));
  process.exit(1);
});
