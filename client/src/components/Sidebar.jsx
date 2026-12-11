import { ChartIcon, InfoIcon, LayersIcon, PlusIcon, SearchIcon } from './Icons';

// Left navigation: workspace views on top, projects below, profile at the bottom.
export default function Sidebar({
  open,
  onClose,
  view,
  projects,
  currentProject,
  totals,
  onNavigate,
  onNewProject,
  onOpenPalette,
  demoMode,
  userMenu,
}) {
  const taskView = ['board', 'table', 'calendar'].includes(view);
  const go = (patch) => {
    onNavigate(patch);
    onClose();
  };

  return (
    <>
      {open && <div className="sidebar-scrim" onClick={onClose} aria-hidden="true" />}
      <aside className={`sidebar ${open ? 'sidebar-open' : ''}`} aria-label="Main navigation">
        <div className="sidebar-brand">
          <span className="brand-mark">T</span>
          <span className="brand-name">Team Task Tracker</span>
        </div>

        <button type="button" className="sidebar-search" onClick={onOpenPalette}>
          <SearchIcon />
          <span>Search</span>
          <kbd>Ctrl K</kbd>
        </button>

        <nav className="sidebar-nav">
          <button
            type="button"
            className={`side-link ${taskView && !currentProject ? 'active' : ''}`}
            onClick={() => go({ view: taskView ? view : 'board', project: '' })}
          >
            <LayersIcon />
            <span>All tasks</span>
            <span className="side-count">{totals.open}</span>
          </button>
          <button type="button" className={`side-link ${view === 'dashboard' ? 'active' : ''}`} onClick={() => go({ view: 'dashboard', task: '' })}>
            <ChartIcon />
            <span>Insights</span>
            {totals.overdue > 0 && <span className="side-count side-count-danger">{totals.overdue}</span>}
          </button>
          <button type="button" className={`side-link ${view === 'about' ? 'active' : ''}`} onClick={() => go({ view: 'about', task: '' })}>
            <InfoIcon />
            <span>About this project</span>
          </button>
        </nav>

        <div className="sidebar-section">
          <span>
            <span className="crumb-dot" /> Projects
          </span>
          <button type="button" className="icon-btn icon-btn-sm" onClick={onNewProject} aria-label="New project" title="New project">
            <PlusIcon />
          </button>
        </div>
        <nav className="sidebar-nav sidebar-projects" aria-label="Projects">
          {projects.map((p) => (
            <button
              key={p.id}
              type="button"
              className={`side-link ${taskView && currentProject?.id === p.id ? 'active' : ''}`}
              onClick={() => go({ view: taskView ? view : 'board', project: String(p.id) })}
              title={p.description || p.name}
            >
              <span className="project-dot" style={{ background: p.color }} />
              <span className="side-label">{p.name}</span>
              <span className="side-count">{p.open_count}</span>
            </button>
          ))}
        </nav>

        <div className="sidebar-footer">
          {demoMode && (
            <div className="demo-note">
              <strong>Live demo</strong>
              <span>Make any change you like: the data resets every night.</span>
            </div>
          )}
          {userMenu}
        </div>
      </aside>
    </>
  );
}

