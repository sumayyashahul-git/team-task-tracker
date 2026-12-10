import { SearchIcon } from "./Icons";

const STATUS_OPTIONS = [
  { value: "all", label: "All" },
  { value: "todo", label: "To do" },
  { value: "in_progress", label: "In progress" },
  { value: "done", label: "Done" },
];

// One filter bar for every task view. The parent (App) owns the state,
// which lives in the URL, so any filtered view can be shared as a link.
export default function BoardToolbar({
  filters,
  onChange,
  counts,
  searchRef,
  onClear,
  filtersActive,
  assignees,
  labels,
  actor,
  showStatus = true,
}) {
  return (
    <div className="filterbar">
      <div className="toolbar">
        <div className="search">
          <SearchIcon className="search-icon" />
          <input
            ref={searchRef}
            type="search"
            placeholder="Search tasks, IDs, people, labels"
            value={filters.q}
            onChange={(e) => onChange({ q: e.target.value })}
            aria-label="Search tasks"
          />
          <kbd className="search-kbd" aria-hidden="true">
            /
          </kbd>
        </div>

        {showStatus && (
          <div className="segmented" role="group" aria-label="Filter by status">
            {STATUS_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                className={`segment ${filters.status === opt.value ? "active" : ""}`}
                aria-pressed={filters.status === opt.value}
                onClick={() => onChange({ status: opt.value })}
              >
                {opt.label}
                <span className="segment-count">{counts[opt.value]}</span>
              </button>
            ))}
          </div>
        )}

        <div className="filter-selects">
          <select
            className={`select-compact ${filters.assignee ? "select-active" : ""}`}
            value={filters.assignee}
            onChange={(e) => onChange({ assignee: e.target.value })}
            aria-label="Filter by assignee"
          >
            <option value="">Assignee: anyone</option>
            {actor && assignees.includes(actor) && (
              <option value={actor}>Me ({actor})</option>
            )}
            {assignees
              .filter((n) => n !== actor)
              .map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
          </select>
          <select
            className={`select-compact ${filters.priority ? "select-active" : ""}`}
            value={filters.priority}
            onChange={(e) => onChange({ priority: e.target.value })}
            aria-label="Filter by priority"
          >
            <option value="">Priority: any</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>
          <select
            className={`select-compact ${filters.label ? "select-active" : ""}`}
            value={filters.label}
            onChange={(e) => onChange({ label: e.target.value })}
            aria-label="Filter by label"
          >
            <option value="">Label: any</option>
            {labels.map((l) => (
              <option key={l} value={l}>
                {l}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          className={`chip-toggle ${filters.overdue ? "on" : ""}`}
          aria-pressed={Boolean(filters.overdue)}
          onClick={() => onChange({ overdue: filters.overdue ? "" : "1" })}
        >
          <span className="chip-dot" /> Overdue
        </button>

        <div className="toolbar-end">
          {filtersActive && (
            <button
              type="button"
              className="btn btn-xs btn-ghost"
              onClick={onClear}
            >
              Clear filters
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
