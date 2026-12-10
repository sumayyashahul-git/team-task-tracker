import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api';
import { useToast } from './Toasts';
import { PRIORITIES, STATUSES, STATUS_LABEL, avatarTone, initials, labelTone, timeAgo } from '../lib/tasks';
import { getActor } from '../lib/prefs';
import { SparkleIcon } from './Icons';

const FIELD_NAMES = { title: 'title', description: 'description', assignee: 'assignee', priority: 'priority', due_date: 'due date', labels: 'labels' };

// "Ahmed moved this from To do to In progress"
function describe(a) {
  switch (a.action) {
    case 'created':
      return 'created this task';
    case 'deleted':
      return 'deleted this task';
    case 'restored':
      return 'restored this task';
    case 'commented':
      return 'commented';
    case 'moved':
      return `moved this from ${STATUS_LABEL[a.from_value] || a.from_value} to ${STATUS_LABEL[a.to_value] || a.to_value}`;
    case 'subtask_added':
      return `added subtask “${a.to_value}”`;
    case 'subtask_done':
      return `completed “${a.to_value}”`;
    case 'subtask_reopened':
      return `reopened “${a.to_value}”`;
    case 'updated': {
      if (a.field === 'project') return `moved this from ${a.from_value} to ${a.to_value}`;
      const field = FIELD_NAMES[a.field] || a.field;
      if (a.field === 'description') return 'edited the description';
      if (!a.to_value) return `cleared the ${field}`;
      return `changed the ${field} to “${a.to_value}”`;
    }
    default:
      return a.action;
  }
}

function AutoTextarea(props) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight + 2}px`;
  }, [props.value]);
  return <textarea ref={ref} rows={2} {...props} />;
}

export default function TaskDrawer({ taskId, refreshKey, onClose, onChanged, onDelete, assignees, labels, projects, aiEnabled }) {
  const toast = useToast();
  const [task, setTask] = useState(null);
  const [draft, setDraft] = useState({});
  const [newSubtask, setNewSubtask] = useState('');
  const [newLabel, setNewLabel] = useState('');
  const [comment, setComment] = useState('');
  const [tab, setTab] = useState('comments');
  const [aiBusy, setAiBusy] = useState(null); // 'subtasks' | 'description' | null
  const [suggestions, setSuggestions] = useState(null);
  const [picked, setPicked] = useState(() => new Set());
  const panelRef = useRef(null);
  const me = getActor() || 'Guest';

  const load = useCallback(async () => {
    try {
      const data = await api.getTask(taskId);
      setTask(data);
      // Don't overwrite what the user is typing when a live update arrives.
      const el = document.activeElement;
      const typing = panelRef.current?.contains(el) && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA');
      if (!typing) setDraft({ title: data.title, description: data.description, assignee: data.assignee || '' });
    } catch (err) {
      if (err.status === 404) {
        toast.error('That task no longer exists.');
        onClose();
      } else toast.error(err.message);
    }
  }, [taskId, toast, onClose]);

  useEffect(() => {
    load();
  }, [load, refreshKey]);

  // Focus the panel when it opens; Escape closes it.
  useEffect(() => {
    panelRef.current?.focus();
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  async function save(changes) {
    try {
      const updated = await api.updateTask(task.id, { ...changes, version: task.version });
      setTask((prev) => ({ ...prev, ...updated }));
      onChanged(updated);
      // Refresh the activity list in the background
      api.getTask(task.id).then((d) => setTask((prev) => ({ ...prev, activity: d.activity }))).catch(() => {});
    } catch (err) {
      if (err.status === 409) {
        toast.error('Someone else just changed this task. Showing the latest version.');
        load();
      } else {
        toast.error(err.message);
        setDraft({ title: task.title, description: task.description, assignee: task.assignee || '' });
      }
    }
  }

  // Save a text field when the user leaves it, only if it changed.
  const saveText = (field) => () => {
    const value = (draft[field] ?? '').trim();
    const current = task[field] ?? '';
    if (field === 'title' && !value) {
      setDraft((d) => ({ ...d, title: task.title }));
      return;
    }
    if (value !== current) save({ [field]: value });
  };

  async function run(fn) {
    try {
      await fn();
      await load();
      onChanged();
    } catch (err) {
      toast.error(err.message);
    }
  }

  // ---- AI assistant (Amazon Bedrock) ----
  async function suggestSubtasks() {
    setAiBusy('subtasks');
    try {
      const { suggestions: list } = await api.aiSubtasks(task.id);
      setSuggestions(list);
      setPicked(new Set(list));
    } catch (err) {
      toast.error(err.message);
    } finally {
      setAiBusy(null);
    }
  }

  async function addSuggestions() {
    const chosen = suggestions.filter((s) => picked.has(s));
    setSuggestions(null);
    await run(async () => {
      for (const title of chosen) await api.addSubtask(task.id, title);
    });
    if (chosen.length) toast.success(`Added ${chosen.length} subtask${chosen.length === 1 ? '' : 's'}`);
  }

  async function writeDescription() {
    setAiBusy('description');
    try {
      const { description } = await api.aiDescription(task.id);
      setDraft((d) => ({ ...d, description }));
      await save({ description });
    } catch (err) {
      toast.error(err.message);
    } finally {
      setAiBusy(null);
    }
  }

  function addLabel(e) {
    e.preventDefault();
    const label = newLabel.trim().toLowerCase().replace(/\s+/g, '-').replace(/^#/, '');
    setNewLabel('');
    if (!label || task.labels.includes(label)) return;
    save({ labels: [...task.labels, label] });
  }

  if (!task) {
    return (
      <div className="drawer-backdrop" onClick={onClose}>
        <aside className="drawer" aria-busy="true" onClick={(e) => e.stopPropagation()}>
          <div className="skeleton skeleton-title" />
          <div className="skeleton" />
          <div className="skeleton" />
        </aside>
      </div>
    );
  }

  const done = task.subtasks.filter((s) => s.is_done).length;

  return (
    <div className="drawer-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <aside
        className="drawer"
        role="dialog"
        aria-modal="true"
        aria-label={`Task: ${task.title}`}
        tabIndex={-1}
        ref={panelRef}
      >
        <header className="drawer-header">
          <span className="drawer-id">
            <span className="project-dot" style={{ background: task.project_color }} />
            {task.project_key}-{task.id}
          </span>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            ×
          </button>
        </header>

        <input
          className="drawer-title"
          value={draft.title}
          maxLength={200}
          aria-label="Title"
          onChange={(e) => setDraft({ ...draft, title: e.target.value })}
          onBlur={saveText('title')}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        />

        <dl className="fields">
          <dt>Project</dt>
          <dd>
            <select value={task.project_id} onChange={(e) => save({ project_id: Number(e.target.value) })} aria-label="Project">
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </dd>

          <dt>Status</dt>
          <dd>
            <select value={task.status} onChange={(e) => save({ status: e.target.value })} aria-label="Status">
              {STATUSES.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </dd>

          <dt>Priority</dt>
          <dd>
            <select value={task.priority} onChange={(e) => save({ priority: e.target.value })} aria-label="Priority">
              {PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {p[0].toUpperCase() + p.slice(1)}
                </option>
              ))}
            </select>
          </dd>

          <dt>Assignee</dt>
          <dd className="field-assignee">
            <span className={`avatar tone-${avatarTone(task.assignee)}`}>{initials(task.assignee)}</span>
            <input
              list="drawer-assignees"
              value={draft.assignee}
              placeholder="Unassigned"
              aria-label="Assignee"
              onChange={(e) => setDraft({ ...draft, assignee: e.target.value })}
              onBlur={saveText('assignee')}
              onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
            />
            <datalist id="drawer-assignees">
              {assignees.map((a) => (
                <option key={a} value={a} />
              ))}
            </datalist>
          </dd>

          <dt>Due date</dt>
          <dd>
            <input type="date" value={task.due_date || ''} onChange={(e) => save({ due_date: e.target.value || null })} aria-label="Due date" />
          </dd>

          <dt>Labels</dt>
          <dd>
            <div className="labels labels-edit">
              {task.labels.map((l) => (
                <span key={l} className={`label tone-${labelTone(l)}`}>
                  {l}
                  <button type="button" aria-label={`Remove label ${l}`} onClick={() => save({ labels: task.labels.filter((x) => x !== l) })}>
                    ×
                  </button>
                </span>
              ))}
              <form onSubmit={addLabel}>
                <input
                  className="label-input"
                  list="drawer-labels"
                  value={newLabel}
                  placeholder="+ label"
                  aria-label="Add label"
                  maxLength={24}
                  onChange={(e) => setNewLabel(e.target.value)}
                />
                <datalist id="drawer-labels">
                  {labels.filter((l) => !task.labels.includes(l)).map((l) => (
                    <option key={l} value={l} />
                  ))}
                </datalist>
              </form>
            </div>
          </dd>
        </dl>

        <section className="drawer-section">
          <div className="section-head">
            <h3>Description</h3>
            {aiEnabled && (
              <button type="button" className="btn btn-xs btn-ai" onClick={writeDescription} disabled={Boolean(aiBusy)}>
                <SparkleIcon width={13} height={13} /> {aiBusy === 'description' ? 'Writing…' : task.description ? 'Improve with AI' : 'Write with AI'}
              </button>
            )}
          </div>
          <AutoTextarea
            className="description"
            value={draft.description}
            placeholder="Add more detail: acceptance criteria, links, notes…"
            maxLength={5000}
            onChange={(e) => setDraft({ ...draft, description: e.target.value })}
            onBlur={saveText('description')}
          />
        </section>

        <section className="drawer-section">
          <div className="section-head">
            <h3>
              Checklist
              {task.subtasks.length > 0 && (
                <span className="muted">
                  {' '}
                  {done}/{task.subtasks.length}
                </span>
              )}
            </h3>
            {aiEnabled && (
              <button type="button" className="btn btn-xs btn-ai" onClick={suggestSubtasks} disabled={Boolean(aiBusy)}>
                <SparkleIcon width={13} height={13} /> {aiBusy === 'subtasks' ? 'Thinking…' : 'Suggest subtasks'}
              </button>
            )}
          </div>
          {aiBusy === 'subtasks' && <div className="ai-shimmer ai-inline">Claude is breaking this task down…</div>}
          {suggestions && (
            <div className="ai-suggestions">
              <div className="ai-suggestions-head">
                <SparkleIcon width={13} height={13} /> Suggested by AI: pick the ones to add
              </div>
              <ul>
                {suggestions.map((s) => (
                  <li key={s}>
                    <label>
                      <input
                        type="checkbox"
                        checked={picked.has(s)}
                        onChange={() =>
                          setPicked((prev) => {
                            const next = new Set(prev);
                            if (next.has(s)) next.delete(s);
                            else next.add(s);
                            return next;
                          })
                        }
                      />
                      <span>{s}</span>
                    </label>
                  </li>
                ))}
              </ul>
              <div className="ai-suggestions-actions">
                <button type="button" className="btn btn-xs btn-ghost" onClick={() => setSuggestions(null)}>
                  Dismiss
                </button>
                <button type="button" className="btn btn-xs btn-primary" onClick={addSuggestions} disabled={!picked.size}>
                  Add {picked.size} subtask{picked.size === 1 ? '' : 's'}
                </button>
              </div>
            </div>
          )}
          {task.subtasks.length > 0 && (
            <div className="progress progress-lg">
              <div className="progress-track">
                <div className="progress-bar" style={{ width: `${(done / task.subtasks.length) * 100}%` }} />
              </div>
            </div>
          )}
          <ul className="checklist">
            {task.subtasks.map((s) => (
              <li key={s.id} className={s.is_done ? 'checked' : ''}>
                <label>
                  <input
                    type="checkbox"
                    checked={s.is_done}
                    onChange={(e) => run(() => api.updateSubtask(task.id, s.id, { is_done: e.target.checked }))}
                  />
                  <span>{s.title}</span>
                </label>
                <button type="button" className="icon-btn icon-btn-sm" aria-label={`Delete ${s.title}`} onClick={() => run(() => api.deleteSubtask(task.id, s.id))}>
                  ×
                </button>
              </li>
            ))}
          </ul>
          <form
            className="inline-form"
            onSubmit={(e) => {
              e.preventDefault();
              const title = newSubtask.trim();
              if (!title) return;
              setNewSubtask('');
              run(() => api.addSubtask(task.id, title));
            }}
          >
            <input value={newSubtask} onChange={(e) => setNewSubtask(e.target.value)} placeholder="Add a subtask" maxLength={200} />
            <button type="submit" className="btn btn-sm btn-soft" disabled={!newSubtask.trim()}>
              Add
            </button>
          </form>
        </section>

        <section className="drawer-section">
          <div className="tabs" role="tablist">
            <button type="button" role="tab" aria-selected={tab === 'comments'} className={tab === 'comments' ? 'active' : ''} onClick={() => setTab('comments')}>
              Comments <span className="muted">{task.comments.length}</span>
            </button>
            <button type="button" role="tab" aria-selected={tab === 'activity'} className={tab === 'activity' ? 'active' : ''} onClick={() => setTab('activity')}>
              Activity
            </button>
          </div>

          {tab === 'comments' ? (
            <>
              <ul className="comments">
                {task.comments.length === 0 && <li className="muted">No comments yet.</li>}
                {task.comments.map((c) => (
                  <li key={c.id}>
                    <span className={`avatar tone-${avatarTone(c.author)}`}>{initials(c.author)}</span>
                    <div className="comment-body">
                      <div className="comment-head">
                        <strong>{c.author}</strong>
                        <span className="muted" title={new Date(c.created_at).toLocaleString()}>
                          {timeAgo(c.created_at)}
                        </span>
                        {c.author === me && (
                          <button type="button" className="link-btn" onClick={() => run(() => api.deleteComment(task.id, c.id))}>
                            Delete
                          </button>
                        )}
                      </div>
                      <p>{c.body}</p>
                    </div>
                  </li>
                ))}
              </ul>
              <form
                className="comment-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  const body = comment.trim();
                  if (!body) return;
                  setComment('');
                  run(() => api.addComment(task.id, body));
                }}
              >
                <AutoTextarea
                  value={comment}
                  placeholder={`Comment as ${me}…  (Ctrl+Enter to post)`}
                  maxLength={2000}
                  onChange={(e) => setComment(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) e.currentTarget.form.requestSubmit();
                  }}
                />
                <button type="submit" className="btn btn-sm btn-primary" disabled={!comment.trim()}>
                  Post
                </button>
              </form>
            </>
          ) : (
            <ol className="timeline">
              {task.activity.map((a) => (
                <li key={a.id}>
                  <span className="timeline-dot" />
                  <span>
                    <strong>{a.actor}</strong> {describe(a)}
                  </span>
                  <span className="muted" title={new Date(a.created_at).toLocaleString()}>
                    {timeAgo(a.created_at)}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </section>

        <footer className="drawer-footer">
          <span className="muted">
            Created {timeAgo(task.created_at)} · Updated {timeAgo(task.updated_at)}
          </span>
          <button type="button" className="btn btn-sm btn-danger-ghost" onClick={() => onDelete(task)}>
            Delete task
          </button>
        </footer>
      </aside>
    </div>
  );
}
