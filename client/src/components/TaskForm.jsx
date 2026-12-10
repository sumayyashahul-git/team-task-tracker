import { useState } from 'react';
import { formatDate, labelTone, parseQuickAdd } from '../lib/tasks';

const EMPTY = { title: '', assignee: '', priority: 'medium', due_date: '' };

// Quick add understands shortcuts in the title:
// "Fix login bug #backend @Ahmed !high due:fri"
export default function TaskForm({ onCreate, titleRef, assignees, projects, currentProject }) {
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);
  const [projectId, setProjectId] = useState('');
  // Inside a project, new tasks go there; on "All tasks" the user picks one.
  const targetProject = currentProject?.id ?? (Number(projectId) || projects[0]?.id);

  // Returns a change handler for one field, e.g. update('title')
  const update = (field) => (e) => setForm({ ...form, [field]: e.target.value });

  const parsed = parseQuickAdd(form.title);
  const hasTokens = parsed.labels.length || parsed.assignee || parsed.priority || parsed.due_date;

  async function handleSubmit(e) {
    e.preventDefault(); // stop the browser reloading the page
    if (!parsed.title) return;
    setSaving(true);
    try {
      // Words typed in the title win over the separate fields.
      await onCreate({
        title: parsed.title,
        labels: parsed.labels,
        assignee: parsed.assignee || form.assignee,
        priority: parsed.priority || form.priority,
        due_date: parsed.due_date || form.due_date,
        project_id: targetProject,
      });
      setForm(EMPTY); // clear only if it saved
    } catch {
      // App shows the error message; keep what the user typed
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className={`task-form ${currentProject ? '' : 'task-form-with-project'}`} onSubmit={handleSubmit}>
      <div className="task-form-title">
        <input
          ref={titleRef}
          placeholder="What needs doing?  Try: Fix login #backend @Ahmed !high due:fri"
          value={form.title}
          onChange={update('title')}
          maxLength={300}
          required
          aria-label="Task title"
          aria-describedby="quick-add-preview"
        />
        {hasTokens ? (
          <div id="quick-add-preview" className="quick-preview" aria-live="polite">
            {parsed.labels.map((l) => (
              <span key={l} className={`label tone-${labelTone(l)}`}>
                {l}
              </span>
            ))}
            {parsed.assignee && <span className="quick-chip">@{parsed.assignee}</span>}
            {parsed.priority && <span className={`priority priority-${parsed.priority}`}>{parsed.priority}</span>}
            {parsed.due_date && <span className="quick-chip">Due {formatDate(parsed.due_date)}</span>}
          </div>
        ) : null}
      </div>
      {!currentProject && (
        <select value={targetProject || ''} onChange={(e) => setProjectId(e.target.value)} aria-label="Project">
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      )}
      <input placeholder="Assignee" value={form.assignee} onChange={update('assignee')} list="form-assignees" aria-label="Assignee" />
      <datalist id="form-assignees">
        {assignees.map((a) => (
          <option key={a} value={a} />
        ))}
      </datalist>
      <select value={form.priority} onChange={update('priority')} aria-label="Priority">
        <option value="low">Low</option>
        <option value="medium">Medium</option>
        <option value="high">High</option>
      </select>
      <input type="date" value={form.due_date} onChange={update('due_date')} aria-label="Due date" />
      <button type="submit" className="btn btn-primary" disabled={saving || !parsed.title}>
        {saving ? 'Adding…' : 'Add task'}
      </button>
    </form>
  );
}
