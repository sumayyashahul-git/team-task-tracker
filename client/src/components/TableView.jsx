import { useMemo, useState } from 'react';
import { PRIORITIES, STATUSES, avatarTone, dueText, dueTone, initials, labelTone, timeAgo } from '../lib/tasks';
import { CloseIcon, PriorityIcon, SortIcon, TrashIcon } from './Icons';

const PRIORITY_RANK = { high: 0, medium: 1, low: 2 };
const STATUS_RANK = { todo: 0, in_progress: 1, done: 2 };

const COLUMNS = [
  { key: 'id', label: 'ID', sort: (t) => t.id },
  { key: 'title', label: 'Title', sort: (t) => t.title.toLowerCase() },
  { key: 'status', label: 'Status', sort: (t) => STATUS_RANK[t.status] },
  { key: 'priority', label: 'Priority', sort: (t) => PRIORITY_RANK[t.priority] },
  { key: 'assignee', label: 'Assignee', sort: (t) => (t.assignee || '~').toLowerCase() },
  { key: 'due_date', label: 'Due', sort: (t) => t.due_date || '9999' },
  { key: 'updated_at', label: 'Updated', sort: (t) => -new Date(t.updated_at).getTime() },
];

// A sortable, spreadsheet-style list of the same tasks the board shows.
export default function TableView({ tasks, onOpen, onUpdate, onBulkUpdate, onBulkDelete, showProject, assignees }) {
  const [sort, setSort] = useState({ key: 'due_date', dir: 1 });
  const [selected, setSelected] = useState(() => new Set());
  // Forget selections for rows that are no longer visible (filtered out or deleted).
  const visibleSelected = tasks.filter((t) => selected.has(t.id));
  const allChecked = tasks.length > 0 && visibleSelected.length === tasks.length;
  const toggleRow = (id) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const bulk = (changes) => {
    onBulkUpdate(visibleSelected, changes);
  };

  const rows = useMemo(() => {
    const col = COLUMNS.find((c) => c.key === sort.key);
    return [...tasks].sort((a, b) => {
      const x = col.sort(a);
      const y = col.sort(b);
      return (x < y ? -1 : x > y ? 1 : a.id - b.id) * sort.dir;
    });
  }, [tasks, sort]);

  const toggle = (key) => setSort((s) => ({ key, dir: s.key === key ? -s.dir : 1 }));

  return (
    <div className="table-wrap">
      {visibleSelected.length > 0 && (
        <div className="bulk-bar" role="toolbar" aria-label="Bulk actions">
          <strong>{visibleSelected.length} selected</strong>
          <select value="" onChange={(e) => e.target.value && bulk({ status: e.target.value })} aria-label="Set status">
            <option value="">Set status…</option>
            {STATUSES.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
          <select value="" onChange={(e) => e.target.value && bulk({ priority: e.target.value })} aria-label="Set priority">
            <option value="">Set priority…</option>
            {PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {p[0].toUpperCase() + p.slice(1)}
              </option>
            ))}
          </select>
          <select value="" onChange={(e) => e.target.value && bulk({ assignee: e.target.value === '-' ? '' : e.target.value })} aria-label="Assign to">
            <option value="">Assign to…</option>
            {assignees.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
            <option value="-">Unassigned</option>
          </select>
          <button
            type="button"
            className="btn btn-xs btn-danger-ghost"
            onClick={() => {
              onBulkDelete(visibleSelected);
              setSelected(new Set());
            }}
          >
            <TrashIcon width={13} height={13} /> Delete
          </button>
          <button type="button" className="icon-btn icon-btn-sm bulk-close" onClick={() => setSelected(new Set())} aria-label="Clear selection">
            <CloseIcon width={14} height={14} />
          </button>
        </div>
      )}
      <table className="task-table">
        <thead>
          <tr>
            <th className="col-check">
              <input
                type="checkbox"
                checked={allChecked}
                ref={(el) => el && (el.indeterminate = visibleSelected.length > 0 && !allChecked)}
                onChange={() => setSelected(allChecked ? new Set() : new Set(tasks.map((t) => t.id)))}
                aria-label="Select all tasks"
              />
            </th>
            {COLUMNS.map((c) => (
              <th key={c.key} aria-sort={sort.key === c.key ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'} className={`col-${c.key}`}>
                <button type="button" onClick={() => toggle(c.key)}>
                  {c.label}
                  <SortIcon className={`sort-icon ${sort.key === c.key ? 'sort-active' : ''}`} width={12} height={12} />
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((t) => (
            <tr key={t.id} onClick={() => onOpen(t)} className={`${t.status === 'done' ? 'row-done' : ''} ${selected.has(t.id) ? 'row-selected' : ''}`}>
              <td className="col-check" onClick={(e) => e.stopPropagation()}>
                <input type="checkbox" checked={selected.has(t.id)} onChange={() => toggleRow(t.id)} aria-label={`Select ${t.title}`} />
              </td>
              <td className="col-id">
                <span className="task-key">
                  {showProject && <span className="project-dot" style={{ background: t.project_color }} />}
                  {t.project_key}-{t.id}
                </span>
              </td>
              <td className="col-title">
                <button type="button" className="cell-title" onClick={(e) => (e.stopPropagation(), onOpen(t))}>
                  {t.title}
                </button>
                {t.labels.length > 0 && (
                  <span className="labels labels-inline">
                    {t.labels.slice(0, 3).map((l) => (
                      <span key={l} className={`label tone-${labelTone(l)}`}>
                        {l}
                      </span>
                    ))}
                  </span>
                )}
              </td>
              <td onClick={(e) => e.stopPropagation()}>
                <select className={`cell-select status-select status-${t.status}`} value={t.status} onChange={(e) => onUpdate(t, { status: e.target.value })} aria-label={`Status of ${t.title}`}>
                  {STATUSES.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </td>
              <td onClick={(e) => e.stopPropagation()}>
                <span className="cell-prio">
                  <PriorityIcon priority={t.priority} />
                  <select className={`cell-select priority-select priority-text-${t.priority}`} value={t.priority} onChange={(e) => onUpdate(t, { priority: e.target.value })} aria-label={`Priority of ${t.title}`}>
                    {PRIORITIES.map((p) => (
                      <option key={p} value={p}>
                        {p[0].toUpperCase() + p.slice(1)}
                      </option>
                    ))}
                  </select>
                </span>
              </td>
              <td>
                <span className="assignee">
                  <span className={`avatar tone-${avatarTone(t.assignee)}`}>{initials(t.assignee)}</span>
                  <span className="assignee-name">{t.assignee || 'Unassigned'}</span>
                </span>
              </td>
              <td className={`due due-${dueTone(t)}`}>{dueText(t) || <span className="muted">–</span>}</td>
              <td className="muted">{timeAgo(t.updated_at)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
