import { getActor } from './lib/prefs';

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

async function request(path, options = {}) {
  let res;
  try {
    res = await fetch(`/api${path}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        // Who is making the change: shown in the activity log and on live updates.
        'X-Actor': encodeURIComponent(getActor()),
        ...options.headers,
      },
    });
  } catch {
    throw new ApiError('Could not reach the server. Check your connection.', 0);
  }

  if (res.status === 204) return null;

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message = data.errors ? data.errors.join(', ') : data.error;
    throw new ApiError(message || `Request failed (${res.status})`, res.status);
  }
  return data;
}

const json = (method, body) => ({ method, body: JSON.stringify(body) });

export const api = {
  getTasks: () => request('/tasks'),
  getTask: (id) => request(`/tasks/${id}`),
  createTask: (task) => request('/tasks', json('POST', task)),
  updateTask: (id, changes) => request(`/tasks/${id}`, json('PATCH', changes)),
  deleteTask: (id) => request(`/tasks/${id}`, { method: 'DELETE' }),
  restoreTask: (id) => request(`/tasks/${id}/restore`, { method: 'POST' }),

  addSubtask: (taskId, title) => request(`/tasks/${taskId}/subtasks`, json('POST', { title })),
  updateSubtask: (taskId, id, changes) => request(`/tasks/${taskId}/subtasks/${id}`, json('PATCH', changes)),
  deleteSubtask: (taskId, id) => request(`/tasks/${taskId}/subtasks/${id}`, { method: 'DELETE' }),

  addComment: (taskId, body) => request(`/tasks/${taskId}/comments`, json('POST', { body })),
  deleteComment: (taskId, id) => request(`/tasks/${taskId}/comments/${id}`, { method: 'DELETE' }),

  getLabels: () => request('/labels'),
  getAnalytics: (days = 14) => request(`/analytics?days=${days}`),
  getHealth: () => request('/health/db'),
};
