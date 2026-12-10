const STATUSES = ['todo', 'in_progress', 'done'];
const PRIORITIES = ['low', 'medium', 'high'];

const MAX_LABELS = 8;
const MAX_LABEL_LENGTH = 24;

// '  Backend ', 'backend', 'UI' -> ['backend', 'ui']
function normaliseLabels(labels) {
  return [...new Set(labels.map((l) => String(l).trim().toLowerCase().replace(/\s+/g, '-')).filter(Boolean))];
}

function isValidDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  return !Number.isNaN(Date.parse(`${value}T00:00:00Z`));
}

// Returns a list of error messages. Empty list = valid.
// partial = true for PATCH, where every field is optional.
function validateTask(body, partial = false) {
  const errors = [];
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    return ['request body must be a JSON object'];
  }

  if (!partial || body.title !== undefined) {
    if (typeof body.title !== 'string' || !body.title.trim()) errors.push('title is required');
    else if (body.title.trim().length > 200) errors.push('title must be 200 characters or fewer');
  }
  if (body.assignee !== undefined && body.assignee !== null) {
    if (typeof body.assignee !== 'string') errors.push('assignee must be text');
    else if (body.assignee.length > 100) errors.push('assignee must be 100 characters or fewer');
  }
  if (body.description !== undefined) {
    if (typeof body.description !== 'string') errors.push('description must be text');
    else if (body.description.length > 5000) errors.push('description must be 5000 characters or fewer');
  }
  if (body.status !== undefined && !STATUSES.includes(body.status)) {
    errors.push(`status must be one of: ${STATUSES.join(', ')}`);
  }
  if (body.priority !== undefined && !PRIORITIES.includes(body.priority)) {
    errors.push(`priority must be one of: ${PRIORITIES.join(', ')}`);
  }
  if (body.due_date !== undefined && body.due_date !== null && body.due_date !== '' && !isValidDate(body.due_date)) {
    errors.push('due_date must be a date like 2026-11-15');
  }
  if (body.labels !== undefined) {
    if (!Array.isArray(body.labels) || body.labels.some((l) => typeof l !== 'string')) {
      errors.push('labels must be a list of text values');
    } else {
      const labels = normaliseLabels(body.labels);
      if (labels.length > MAX_LABELS) errors.push(`a task can have at most ${MAX_LABELS} labels`);
      if (labels.some((l) => l.length > MAX_LABEL_LENGTH)) {
        errors.push(`labels must be ${MAX_LABEL_LENGTH} characters or fewer`);
      }
    }
  }
  if (body.position !== undefined && !Number.isFinite(body.position)) {
    errors.push('position must be a number');
  }
  if (body.project_id !== undefined && (!Number.isInteger(body.project_id) || body.project_id <= 0)) {
    errors.push('project_id must be a project id');
  }
  if (body.version !== undefined && !Number.isInteger(body.version)) {
    errors.push('version must be a whole number');
  }
  return errors;
}

module.exports = { STATUSES, PRIORITIES, validateTask, normaliseLabels, isValidDate };
