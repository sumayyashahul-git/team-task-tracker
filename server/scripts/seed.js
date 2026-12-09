// Replaces ALL data with the demo dataset (projects, tasks, comments, history).
// Never run this against a database whose data you want to keep.
//   npm run seed
// The same dataset is restored nightly on the public demo by the Lambda
// (lambda/demo-seed.mjs is the single source of truth).
const path = require('path');
const { pathToFileURL } = require('url');
const { createPool } = require('../src/db');
const { migrate } = require('../src/migrate');

async function main() {
  const pool = createPool();
  const client = await pool.connect();
  try {
    await migrate(pool);
    const { seedDemo } = await import(pathToFileURL(path.join(__dirname, '..', '..', 'lambda', 'demo-seed.mjs')).href);
    const result = await seedDemo(client);
    console.log(`Seeded ${result.projects} projects, ${result.tasks} tasks, ${result.comments} comments`);
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
