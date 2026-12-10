import { useEffect, useRef, useState } from 'react';
import { PRIORITIES, STATUSES, formatDate, labelTone, parseQuickAdd } from '../lib/tasks';
import { CloseIcon, PriorityIcon } from './Icons';

// "Create task" dialog, like Jira's or Linear's. The title still understands the
// quick-add shortcuts (#label @person !high due:fri), which override the fields.
export default function NewTaskDialog({ projects, defaults, assignees, knownLabels, onCreate, onClose }) {
  const [form, setForm] = useState({
    title: '',
    description: '',
    project_id: defaults.projectId || projects[0]?.id,
    status: defaults.status || 'todo',
    priority: 'medium',
    assignee: '',
    due_date: '',
    labels: [],
  });
  const [labelDraft, setLabelDraft] = useState('');
  const [another, setAnother] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const titleRef = useRef(null);

  useEffect(() => {
    titleRef.current?.focus();
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const set = (field) => (e) => setForm({ ...form, [field]: e.target.value });
  const parsed = parseQuickAdd(form.title);
  const project = projects.find((p) => p.id === Number(form.project_id));

  function addLabel() {
    const label = labelDraft.trim().toLowerCase().replace(/^#/, '').replace(/\s+/g, '-');
    setLabelDraft('');
    if (label && !form.labels.includes(label) && form.labels.length < 8) setForm({ ...form, labels: [...form.labels, label] });
  }

  async function submit(e) {
    e.preventDefault();
    if (!parsed.title) return;
    setSaving(true);
    setError('');
    try {
      await onCreate({
        title: parsed.title,
        description: form.description,
        project_id: Number(form.project_id),
        status: form.status,
        priority: parsed.priority || form.priority,
        assignee: parsed.assignee || form.assignee,
        due_date: parsed.due_date || form.due_date || null,
        labels: [...new Set([...form.labels, ...parsed.labels])],
      });
      if (another) {
        setForm((f) => ({ ...f, title: '', description: '', labels: [] }));
        titleRef.current?.focus();
      } else onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form
        className="modal modal-create"
        role="dialog"
        aria-modal="true"
        aria-label="Create task"
        onSubmit={submit}
        onKeyDown={(e) => e.key === 'Enter' && (e.ctrlKey || e.metaKey) && submit(e)}
      >
        <header className="create-head">
          <span className="create-crumb">
            <span className="project-dot" style={{ background: project?.color }} />
            <select className="crumb-select" value={form.project_id} onChange={set('project_id')} aria-label="Project">
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.key} · {p.name}
                </option>
              ))}
            </select>
            <span className="crumb-sep">›</span>
            <span>New task</span>
          </span>
          <button type="button" className="icon-btn icon-btn-sm" onClick={onClose} aria-label="Close">
            <CloseIcon width={14} height={14} />
          </button>
        </header>

        <input
          ref={titleRef}
          className="create-title"
          value={form.title}
          onChange={set('title')}
          placeholder="Task title"
          maxLength={300}
          aria-label="Title"
          required
        />
        <p className="create-hint">
          Tip: type <code>#label</code> <code>@person</code> <code>!high</code> <code>due:fri</code> in the title.
        </p>
        <textarea className="create-desc" value={form.description} onChange={set('description')} placeholder="Add a description, acceptance criteria, links…" rows={4} maxLength={5000} aria-label="Description" />

        <div className="create-props">
          <label className="prop">
            <span className={`status-dot status-dot-${form.status}`} />
            <select value={form.status} onChange={set('status')} aria-label="Status">
              {STATUSES.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
          <label className="prop">
            <PriorityIcon priority={parsed.priority || form.priority} />
            <select value={parsed.priority || form.priority} onChange={set('priority')} aria-label="Priority" disabled={Boolean(parsed.priority)}>
              {PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {p[0].toUpperCase() + p.slice(1)} priority
                </option>
              ))}
            </select>
          </label>
          <label className="prop">
            <span className="prop-icon">@</span>
            <input list="create-assignees" value={parsed.assignee || form.assignee} onChange={set('assignee')} placeholder="Assignee" aria-label="Assignee" disabled={Boolean(parsed.assignee)} />
            <datalist id="create-assignees">
              {assignees.map((a) => (
                <option key={a} value={a} />
              ))}
            </datalist>
          </label>
          <label className="prop">
            <span className="prop-icon">Due</span>
            <input type="date" value={parsed.due_date || form.due_date} onChange={set('due_date')} aria-label="Due date" disabled={Boolean(parsed.due_date)} />
          </label>
        </div>

        <div className="create-labels">
          {[...new Set([...form.labels, ...parsed.labels])].map((l) => (
            <span key={l} className={`label tone-${labelTone(l)}`}>
              {l}
              {form.labels.includes(l) && (
                <button type="button" aria-label={`Remove ${l}`} onClick={() => setForm({ ...form, labels: form.labels.filter((x) => x !== l) })}>
                  ×
                </button>
              )}
            </span>
          ))}
          <input
            className="label-input"
            list="create-labels"
            value={labelDraft}
            placeholder="+ Add label"
            maxLength={24}
            onChange={(e) => setLabelDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ',') {
                e.preventDefault();
                addLabel();
              }
            }}
            onBlur={addLabel}
            aria-label="Add label"
          />
          <datalist id="create-labels">
            {knownLabels.map((l) => (
              <option key={l} value={l} />
            ))}
          </datalist>
          {parsed.due_date && <span className="quick-chip">Due {formatDate(parsed.due_date)}</span>}
        </div>

        {error && <p className="form-error">{error}</p>}

        <footer className="modal-footer">
          <label className="check-inline">
            <input type="checkbox" checked={another} onChange={(e) => setAnother(e.target.checked)} /> Create another
          </label>
          <div className="modal-actions">
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving || !parsed.title}>
              {saving ? 'Creating…' : 'Create task'} <kbd className="kbd-on-primary">Ctrl ↵</kbd>
            </button>
          </div>
        </footer>
      </form>
    </div>
  );
}
