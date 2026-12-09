import { useEffect, useRef, useState } from 'react';

const COLORS = ['#4f46e5', '#0ea5e9', '#8b5cf6', '#ec4899', '#f97316', '#eab308', '#10b981', '#64748b'];

// Same rule as the server: "Mobile App" -> "MA", "Platform" -> "PLAT"
function suggestKey(name) {
  const words = name.toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').split(/\s+/).filter(Boolean);
  let key = words.length > 1 ? words.map((w) => w[0]).join('') : (words[0] || '').slice(0, 4);
  if (key && !/^[A-Z]/.test(key)) key = `P${key}`;
  return key.slice(0, 5);
}

// Create or edit a project. project = null means "new".
export default function ProjectDialog({ project, onSave, onArchive, onClose }) {
  const [form, setForm] = useState({
    name: project?.name || '',
    key: project?.key || '',
    color: project?.color || COLORS[0],
    description: project?.description || '',
  });
  const [keyTouched, setKeyTouched] = useState(Boolean(project));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const ref = useRef(null);

  useEffect(() => {
    ref.current?.querySelector('input')?.focus();
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const key = keyTouched ? form.key : suggestKey(form.name);

  async function submit(e) {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await onSave({ ...form, name: form.name.trim(), key: key || undefined });
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form className="modal" role="dialog" aria-modal="true" aria-labelledby="project-title" ref={ref} onSubmit={submit}>
        <header className="modal-header">
          <h2 id="project-title">{project ? 'Edit project' : 'New project'}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            ×
          </button>
        </header>

        <div className="form-grid">
          <label className="field">
            <span>Name</span>
            <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} maxLength={60} required placeholder="e.g. Mobile App" />
          </label>
          <label className="field field-key">
            <span>Key</span>
            <input
              value={key}
              onChange={(e) => {
                setKeyTouched(true);
                setForm({ ...form, key: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5) });
              }}
              placeholder="MOB"
              aria-describedby="key-hint"
            />
          </label>
        </div>
        <p id="key-hint" className="field-hint">
          Task IDs use the key, like <code>{key || 'KEY'}-42</code>.
        </p>

        <div className="field">
          <span>Colour</span>
          <div className="swatches" role="radiogroup" aria-label="Project colour">
            {COLORS.map((c) => (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={form.color === c}
                aria-label={c}
                className={`swatch-btn ${form.color === c ? 'selected' : ''}`}
                style={{ background: c }}
                onClick={() => setForm({ ...form, color: c })}
              />
            ))}
          </div>
        </div>

        <label className="field">
          <span>Description</span>
          <textarea rows={3} value={form.description} maxLength={500} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="What is this project about?" />
        </label>

        {error && <p className="form-error">{error}</p>}

        <footer className="modal-footer">
          {project && onArchive ? (
            <button type="button" className="btn btn-sm btn-danger-ghost" onClick={() => onArchive(project)}>
              Archive project
            </button>
          ) : (
            <span />
          )}
          <div className="modal-actions">
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving || !form.name.trim()}>
              {saving ? 'Saving…' : project ? 'Save changes' : 'Create project'}
            </button>
          </div>
        </footer>
      </form>
    </div>
  );
}
