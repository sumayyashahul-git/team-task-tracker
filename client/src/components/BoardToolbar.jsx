const STATUS_OPTIONS = [
  { value: 'all', label: 'All' },
  { value: 'todo', label: 'To do' },
  { value: 'in_progress', label: 'In progress' },
  { value: 'done', label: 'Done' },
];

// Presentational only: the parent (App) owns the filter state and
// passes values down, and this component reports changes back up.
export default function BoardToolbar({ filters, onChange, counts, searchRef, onExport, onClear, filtersActive }) {
  return (
    <>
      <div className="toolbar">
        <div className="search">
          <svg className="search-icon" viewBox="0 0 20 20" aria-hidden="true">
            <path
              fill="currentColor"
              d="M8.5 3a5.5 5.5 0 0 1 4.38 8.83l3.65 3.64a.75.75 0 1 1-1.06 1.06l-3.64-3.65A5.5 5.5 0 1 1 8.5 3Zm0 1.5a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z"
            />
          </svg>
          <input
            ref={searchRef}
            type="search"
            placeholder="Search tasks, people, labels"
            value={filters.q}
            onChange={(e) => onChange({ q: e.target.value })}
            aria-label="Search tasks"
          />
          <kbd className="search-kbd" aria-hidden="true">
            /
          </kbd>
        </div>

        {/* Segmented control: one option active at a time.
            aria-pressed tells screen readers which one is selected. */}
        <div className="segmented" role="group" aria-label="Filter by status">
          {STATUS_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              className={`segment ${filters.status === opt.value ? 'active' : ''}`}
              aria-pressed={filters.status === opt.value}
              onClick={() => onChange({ status: opt.value })}
            >
              {opt.label}
              <span className="segment-count">{counts[opt.value]}</span>
            </button>
          ))}
        </div>

        <select
          className="select-compact"
          value={filters.priority}
          onChange={(e) => onChange({ priority: e.target.value })}
          aria-label="Filter by priority"
        >
          <option value="">Any priority</option>
          <option value="high">High</option>
          <option value="medium">Medium</option>
          <option value="low">Low</option>
        </select>

        {/* Toggle switch: role="switch" + aria-checked is the accessible pattern. */}
        <label className="switch">
          <button
            type="button"
            role="switch"
            aria-checked={Boolean(filters.overdue)}
            className={`switch-track ${filters.overdue ? 'on' : ''}`}
            onClick={() => onChange({ overdue: filters.overdue ? '' : '1' })}
          >
            <span className="switch-thumb" />
          </button>
          Overdue only
        </label>

        <button type="button" className="btn btn-sm btn-secondary" onClick={onExport} title="Download the visible tasks as CSV">
          Export CSV
        </button>
      </div>

      {(filters.label || filters.assignee || filtersActive) && (
        <div className="active-filters">
          {filters.label && (
            <button type="button" className="filter-chip" onClick={() => onChange({ label: '' })}>
              Label: {filters.label} <span aria-hidden="true">×</span>
            </button>
          )}
          {filters.assignee && (
            <button type="button" className="filter-chip" onClick={() => onChange({ assignee: '' })}>
              Assignee: {filters.assignee} <span aria-hidden="true">×</span>
            </button>
          )}
          {filtersActive && (
            <button type="button" className="link-btn" onClick={onClear}>
              Clear all filters
            </button>
          )}
        </div>
      )}
    </>
  );
}
