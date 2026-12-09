import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api';
import { CopyIcon, RefreshIcon, SparkleIcon } from './Icons';
import { useToast } from './Toasts';

// Renders the small Markdown subset the report uses: "## " headings and "- " bullets.
// React escapes all text, so model output can't inject HTML.
export function MiniMarkdown({ text }) {
  const blocks = [];
  let list = null;
  text.split('\n').forEach((raw, i) => {
    const line = raw.trim();
    if (line.startsWith('- ') || line.startsWith('* ')) {
      if (!list) blocks.push((list = { type: 'ul', items: [], key: i }));
      list.items.push(line.slice(2).replace(/\*\*/g, ''));
      return;
    }
    list = null;
    if (!line) return;
    if (line.startsWith('#')) blocks.push({ type: 'h', text: line.replace(/^#+\s*/, '').replace(/\*\*/g, ''), key: i });
    else blocks.push({ type: 'p', text: line.replace(/\*\*/g, ''), key: i });
  });
  return (
    <div className="mini-md">
      {blocks.map((b) =>
        b.type === 'ul' ? (
          <ul key={b.key}>
            {b.items.map((item, j) => (
              <li key={j}>{item}</li>
            ))}
          </ul>
        ) : b.type === 'h' ? (
          <h3 key={b.key}>{b.text}</h3>
        ) : (
          <p key={b.key}>{b.text}</p>
        )
      )}
    </div>
  );
}

export default function StandupDialog({ project, onClose }) {
  const toast = useToast();
  const [state, setState] = useState({ loading: true });
  const ref = useRef(null);

  const generate = useCallback(async () => {
    setState({ loading: true });
    try {
      setState({ loading: false, ...(await api.aiStandup(project?.id)) });
    } catch (err) {
      setState({ loading: false, error: err.message });
    }
  }, [project]);

  useEffect(() => {
    generate();
  }, [generate]);

  useEffect(() => {
    ref.current?.focus();
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(state.summary);
      toast.success('Standup copied: paste it into Slack or Teams');
    } catch {
      toast.error('Could not copy. Select the text and copy it instead.');
    }
  }

  const s = state.stats;

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal modal-wide" role="dialog" aria-modal="true" aria-labelledby="standup-title" tabIndex={-1} ref={ref}>
        <header className="modal-header">
          <div>
            <h2 id="standup-title" className="title-with-icon">
              <SparkleIcon className="ai-icon" /> Daily standup
            </h2>
            <p className="subtitle">{project ? project.name : 'All projects'} · last 24 hours</p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            ×
          </button>
        </header>

        {state.loading ? (
          <div className="ai-loading" aria-busy="true">
            <span className="ai-shimmer">Reading the board and writing your update…</span>
            <div className="skeleton" />
            <div className="skeleton" style={{ width: '80%' }} />
            <div className="skeleton" style={{ width: '65%' }} />
          </div>
        ) : state.error ? (
          <p className="form-error">{state.error}</p>
        ) : (
          <>
            {s && (
              <div className="standup-stats">
                <span>
                  <strong>{s.done}</strong> done
                </span>
                <span>
                  <strong>{s.inProgress}</strong> in progress
                </span>
                <span className={s.overdue ? 'text-danger' : ''}>
                  <strong>{s.overdue}</strong> overdue
                </span>
                <span className={s.blockers ? 'text-warning' : ''}>
                  <strong>{s.blockers}</strong> possible blockers
                </span>
              </div>
            )}
            <MiniMarkdown text={state.summary} />
            <p className="ai-source">
              {state.source === 'ai' ? (
                <>
                  <SparkleIcon width={12} height={12} /> Written by Claude on Amazon Bedrock from live board data. Check before sharing.
                </>
              ) : (
                state.notice || 'Rule-based report generated from live board data.'
              )}
            </p>
          </>
        )}

        <footer className="modal-footer">
          <button type="button" className="btn btn-sm btn-ghost" onClick={generate} disabled={state.loading}>
            <RefreshIcon width={14} height={14} /> Regenerate
          </button>
          <button type="button" className="btn btn-sm btn-primary" onClick={copy} disabled={state.loading || !state.summary}>
            <CopyIcon width={14} height={14} /> Copy for Slack
          </button>
        </footer>
      </div>
    </div>
  );
}
