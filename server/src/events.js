const express = require('express');

const CHANNEL = 'task_events';
const HEARTBEAT_MS = 20000; // well under the ALB's 60-second idle timeout

// Holds one dedicated database connection that LISTENs for task_events
// (sent by the notify trigger in migration 002) and fans each event out to
// every browser connected to this container.
// Because the events come from Postgres, every container behind the load
// balancer sees every change, whichever container made it.
function createEventBroker(db, { log = console } = {}) {
  const clients = new Set();
  let listener = null;
  let connecting = null;
  let retryTimer = null;
  let stopped = false;

  function broadcast(event) {
    const frame = `event: task\ndata: ${JSON.stringify(event)}\n\n`;
    for (const res of clients) res.write(frame);
  }

  async function connect() {
    if (listener || connecting || stopped) return connecting;
    connecting = (async () => {
      try {
        const client = await db.connect();
        client.on('notification', (msg) => {
          try {
            broadcast(JSON.parse(msg.payload));
          } catch {
            /* ignore malformed payloads */
          }
        });
        client.on('error', (err) => {
          log.error(JSON.stringify({ level: 'error', msg: 'event listener lost', error: err.message }));
          client.release(err); // destroys the broken connection
          listener = null;
          scheduleReconnect();
        });
        await client.query(`LISTEN ${CHANNEL}`);
        listener = client;
      } catch (err) {
        log.error(JSON.stringify({ level: 'error', msg: 'event listener connect failed', error: err.message }));
        scheduleReconnect();
      } finally {
        connecting = null;
      }
    })();
    return connecting;
  }

  function scheduleReconnect() {
    if (stopped || retryTimer || clients.size === 0) return;
    retryTimer = setTimeout(() => {
      retryTimer = null;
      connect();
    }, 5000);
  }

  // Free the connection when nobody is watching, so an idle API holds no extra DB connection.
  function maybeDisconnect() {
    if (clients.size === 0 && listener) {
      const client = listener;
      listener = null;
      client.query(`UNLISTEN ${CHANNEL}`).catch(() => {}).finally(() => client.release());
    }
  }

  function router() {
    const r = express.Router();

    // GET /api/events : Server-Sent Events stream
    r.get('/', (req, res) => {
      res.set({
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no', // tell proxies not to buffer the stream
      });
      res.flushHeaders();
      res.write('retry: 5000\n\n'); // browser reconnect delay
      res.write(`event: ready\ndata: {}\n\n`);

      clients.add(res);
      connect();

      const heartbeat = setInterval(() => res.write(': ping\n\n'), HEARTBEAT_MS);
      req.on('close', () => {
        clearInterval(heartbeat);
        clients.delete(res);
        maybeDisconnect();
      });
    });

    return r;
  }

  async function stop() {
    stopped = true;
    clearTimeout(retryTimer);
    for (const res of clients) res.end();
    clients.clear();
    if (listener) {
      const client = listener;
      listener = null;
      await client.query(`UNLISTEN ${CHANNEL}`).catch(() => {});
      client.release();
    }
  }

  return { router, stop, get clientCount() { return clients.size; } };
}

module.exports = { createEventBroker };
