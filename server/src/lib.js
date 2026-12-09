// Small shared helpers used by the route files.

// Throw one of these from a route and the central error handler turns it into
// a proper JSON error response (see app.js).
class HttpError extends Error {
  constructor(status, message, errors) {
    super(message);
    this.status = status;
    this.errors = errors;
  }
}

const badRequest = (errors) => new HttpError(400, 'Validation failed', [].concat(errors));
const notFound = (what = 'Task') => new HttpError(404, `${what} not found`);

// Runs fn inside a database transaction (BEGIN ... COMMIT, or ROLLBACK on error).
// It also records who is making the change in the app.actor setting, which the
// notify trigger copies into the live event ("Updated by Ahmed").
async function withTx(db, actor, fn) {
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    await client.query(`SELECT set_config('app.actor', $1, true)`, [actor || '']);
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

// Parses a route parameter like /tasks/:id into a positive integer.
function parseId(value, what = 'id') {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) throw badRequest(`invalid ${what}`);
  return id;
}

// There's no login yet, so the browser tells us who is acting in an X-Actor
// header (the name the user picks in the app). Cognito can replace this later;
// only this function would need to change.
function actorMiddleware(req, res, next) {
  let name = '';
  try {
    name = decodeURIComponent(req.get('x-actor') || '');
  } catch {
    name = '';
  }
  name = name.replace(/[\u0000-\u001f]/g, '').trim().slice(0, 100);
  req.actor = name || 'Guest';
  next();
}

module.exports = { HttpError, badRequest, notFound, withTx, parseId, actorMiddleware };
