import { useEffect, useRef, useState } from 'react';
import { avatarTone, initials } from '../lib/tasks';

// Profile button in the sidebar footer. Sets the display name used for
// comments and the activity log (Cognito sign-in would replace this), and the theme.
export default function UserMenu({ actor, onActorChange, theme, onThemeChange, onShowShortcuts }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(actor);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => !ref.current?.contains(e.target) && setOpen(false);
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div className="user-menu" ref={ref}>
      <button
        type="button"
        className="user-btn"
        onClick={() => {
          setName(actor);
          setOpen(!open);
        }}
        aria-expanded={open}
      >
        <span className={`avatar avatar-lg tone-${avatarTone(actor || 'Guest')}`}>{initials(actor || 'Guest')}</span>
        <span className="user-text">
          <strong>{actor || 'Guest'}</strong>
          <span>{actor ? 'Settings and theme' : 'Set your name'}</span>
        </span>
      </button>
      {open && (
        <div className="popover popover-up" role="dialog" aria-label="Profile and settings">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!name.trim()) return;
              onActorChange(name.trim());
              setOpen(false);
            }}
          >
            <label className="popover-label" htmlFor="actor-name">
              Your name
            </label>
            <div className="inline-form">
              <input id="actor-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Sumayya" maxLength={100} autoFocus />
              <button type="submit" className="btn btn-sm btn-primary" disabled={!name.trim()}>
                Save
              </button>
            </div>
            <p className="popover-hint">Shown on your comments and in each task’s activity.</p>
          </form>

          <div className="popover-label">Theme</div>
          <div className="segmented segmented-full" role="group" aria-label="Theme">
            {['light', 'dark', 'system'].map((t) => (
              <button key={t} type="button" className={`segment ${theme === t ? 'active' : ''}`} aria-pressed={theme === t} onClick={() => onThemeChange(t)}>
                {t[0].toUpperCase() + t.slice(1)}
              </button>
            ))}
          </div>

          <button
            type="button"
            className="link-btn popover-link"
            onClick={() => {
              setOpen(false);
              onShowShortcuts();
            }}
          >
            Keyboard shortcuts <kbd>?</kbd>
          </button>
        </div>
      )}
    </div>
  );
}
