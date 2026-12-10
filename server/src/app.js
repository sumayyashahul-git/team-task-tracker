const crypto = require('crypto');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');

const tasksRouter = require('./routes/tasks');
const summaryRouter = require('./routes/summary');
const analyticsRouter = require('./routes/analytics');
const projectsRouter = require('./routes/projects');
const aiRouter = require('./routes/ai');
const metaRouter = require('./routes/meta');
const { createAi } = require('./ai');
const { createEventBroker } = require('./events');
const { actorMiddleware } = require('./lib');

// One JSON object per line: CloudWatch Logs Insights can filter and chart these
// fields directly (e.g. `filter status >= 500 | stats avg(ms) by path`).
function requestLogger(log) {
  return (req, res, next) => {
    const start = process.hrtime.bigint();
    req.id = (req.get('x-request-id') || crypto.randomUUID()).slice(0, 64);
    res.set('X-Request-Id', req.id);
    res.on('finish', () => {
      if (req.path === '/health') return; // the load balancer calls this constantly
      log(JSON.stringify({
        level: res.statusCode >= 500 ? 'error' : 'info',
        msg: 'request',
        requestId: req.id,
        method: req.method,
        path: req.originalUrl.split('?')[0],
        status: res.statusCode,
        ms: Number((process.hrtime.bigint() - start) / 1000000n),
        actor: req.actor,
      }));
    });
    next();
  };
}

// The app is built in a function that takes the database.
// That lets tests pass in their own database.
function createApp(db, { log = console.log, rateLimitPerMinute = 300, ai = createAi() } = {}) {
  const app = express();
  const events = createEventBroker(db);
  app.locals.events = events;

  // Requests arrive through Vercel and then the ALB. Trusting those hops makes
  // req.ip the real visitor, which the rate limiter needs.
  app.set('trust proxy', Number(process.env.TRUST_PROXY_HOPS || 2));
  app.disable('x-powered-by');

  app.use(helmet());
  // Vercel forwards /api on the same origin, so browsers don't need CORS.
  // Set CORS_ORIGIN (comma-separated) if another site must call the API directly.
  app.use(cors({ origin: process.env.CORS_ORIGIN ? process.env.CORS_ORIGIN.split(',') : true }));
  app.use(express.json({ limit: '100kb' }));
  app.use(actorMiddleware);
  app.use(requestLogger(log));

  // The AWS load balancer calls this every few seconds.
  // It deliberately doesn't touch the database, so a slow DB
  // doesn't make AWS think the container is dead and restart it.
  app.get('/health', (req, res) => {
    // APP_VERSION is set by the CI pipeline to the Git commit ID,
    // so you can always see exactly which code is running.
    res.json({ status: 'ok', version: process.env.APP_VERSION || 'dev' });
  });

  // Checks the database too, with timing. Drives the status pill in the UI.
  app.get('/api/health/db', async (req, res) => {
    const start = Date.now();
    try {
      await db.query('SELECT 1');
      res.json({
        database: 'ok',
        latencyMs: Date.now() - start,
        version: process.env.APP_VERSION || 'dev',
        liveClients: events.clientCount,
      });
    } catch (err) {
      res.status(503).json({ database: 'unreachable', error: err.message });
    }
  });

  // Live updates are long-lived connections, so they sit outside the rate limit.
  app.use('/api/events', events.router());

  app.use(
    '/api',
    rateLimit({
      windowMs: 60 * 1000,
      limit: rateLimitPerMinute,
      standardHeaders: 'draft-7',
      legacyHeaders: false,
      message: { title: 'Too many requests', status: 429, error: 'Too many requests, slow down a little.' },
    })
  );

  app.use('/api/tasks', tasksRouter(db));
  app.use('/api/summary', summaryRouter(db));
  app.use('/api/analytics', analyticsRouter(db));
  app.use('/api/projects', projectsRouter(db));
  app.use('/api/ai', aiRouter(db, ai));
  app.use('/api', metaRouter(db, { ai, events }));

  // GET /api/labels : every label in use, most used first (for autocomplete)
  app.get('/api/labels', async (req, res) => {
    const { rows } = await db.query(
      `SELECT label, COUNT(*)::int AS count
       FROM tasks, unnest(labels) AS label
       WHERE deleted_at IS NULL
       GROUP BY label ORDER BY count DESC, label`
    );
    res.json(rows);
  });

  // Any URL that didn't match a route
  app.use((req, res) => res.status(404).json({ title: 'Not found', status: 404, error: 'Not found' }));

  // Central error handler (Express knows it's one because it takes 4 arguments).
  // Express 5 sends errors thrown in async routes here automatically.
  // The shape follows RFC 7807 "problem details", plus `error`/`errors` for the client.
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    let status = err.status || err.statusCode || 500;
    if (err.type === 'entity.parse.failed') status = 400;

    // Postgres check-constraint / bad input errors are the client's fault, not ours.
    if (err.code === '23514' || err.code === '22P02' || err.code === '22007') status = 400;

    if (status >= 500) {
      log(JSON.stringify({ level: 'error', msg: err.message, stack: err.stack, requestId: req.id }));
    }
    const message =
      status >= 500 ? 'Internal server error' : err.type === 'entity.parse.failed' ? 'Request body is not valid JSON' : err.message;

    res.status(status).json({
      title: message,
      status,
      error: message,
      ...(err.errors ? { errors: err.errors } : {}),
      requestId: req.id,
    });
  });

  return app;
}

module.exports = { createApp };
