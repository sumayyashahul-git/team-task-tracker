import { useEffect, useRef } from 'react';

const SHORTCUTS = [
  ['Ctrl / ⌘ + K', 'Command palette and task search'],
  ['N', 'New task'],
  ['/', 'Search tasks'],
  ['B · L · C', 'Board, table (list) or calendar view'],
  ['I', 'Insights dashboard'],
  ['S', 'Generate the daily standup'],
  ['?', 'Show this help'],
  ['Esc', 'Close a panel'],
  ['Space, then arrows', 'Move a focused card (keyboard drag and drop)'],
];

const QUICK_ADD = [
  ['#backend', 'add a label'],
  ['@Ahmed', 'assign'],
  ['!high', 'set priority (!h, !m, !l)'],
  ['due:fri', 'due date (today, tomorrow, mon–sun, 2026-12-31)'],
];

export default function ShortcutsHelp({ onClose }) {
  const ref = useRef(null);
  useEffect(() => {
    ref.current?.focus();
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="shortcuts-title" tabIndex={-1} ref={ref}>
        <header className="modal-header">
          <h2 id="shortcuts-title">Keyboard shortcuts</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            ×
          </button>
        </header>
        <dl className="shortcut-list">
          {SHORTCUTS.map(([key, text]) => (
            <div key={key}>
              <dt>
                <kbd>{key}</kbd>
              </dt>
              <dd>{text}</dd>
            </div>
          ))}
        </dl>
        <h3 className="modal-subtitle">Quick add</h3>
        <p className="muted">
          Type in the new-task box, e.g. <code>Fix login bug #backend @Ahmed !high due:fri</code>
        </p>
        <dl className="shortcut-list">
          {QUICK_ADD.map(([key, text]) => (
            <div key={key}>
              <dt>
                <code>{key}</code>
              </dt>
              <dd>{text}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}
