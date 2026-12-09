import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from './api';
import TaskForm from './components/TaskForm';
import TaskBoard from './components/TaskBoard';
import TableView from './components/TableView';
import CalendarView from './components/CalendarView';
import BoardToolbar from './components/BoardToolbar';
import Dashboard from './components/Dashboard';
import About from './components/About';
import StatusIndicator from './components/StatusIndicator';
import TaskDrawer from './components/TaskDrawer';
import CommandPalette from './components/CommandPalette';
import ShortcutsHelp from './components/ShortcutsHelp';
import Sidebar from './components/Sidebar';
import UserMenu from './components/UserMenu';
import ProjectDialog from './components/ProjectDialog';
import StandupDialog from './components/StandupDialog';
import { BoardIcon, CalendarIcon, MenuIcon, PencilIcon, SparkleIcon, TableIcon } from './components/Icons';
import { useToast } from './components/Toasts';
import { useUrlState } from './hooks/useUrlState';
import { useLiveEvents } from './hooks/useLiveEvents';
import { useHotkeys } from './hooks/useHotkeys';
import { applyTheme, getActor, getThemePref, setActor as saveActor } from './lib/prefs';
import { downloadCsv, isOverdue, today } from './lib/tasks';

const TASK_VIEWS = [
  { id: 'board', label: 'Board', Icon: BoardIcon, key: 'B' },
  { id: 'table', label: 'Table', Icon: TableIcon, key: 'L' },
  { id: 'calendar', label: 'Calendar', Icon: CalendarIcon, key: 'C' },
];

export default function App() {
  const toast = useToast();
  const [tasks, setTasks] = useState([]);
  const [projects, setProjects] = useState([]);
  const [meta, setMeta] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [filters, setFilters, clearFilters] = useUrlState();
  const [actor, setActorState] = useState(getActor);
  const [theme, setTheme] = useState(getThemePref);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [standupOpen, setStandupOpen] = useState(false);
  const [projectDialog, setProjectDialog] = useState(null); // null | 'new' | project
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [flashIds, setFlashIds] = useState(() => new Set());
  const [drawerKey, setDrawerKey] = useState(0);
  const [dashKey, setDashKey] = useState(0);

  const titleRef = useRef(null);
  const searchRef = useRef(null);
  const view = ['board', 'table', 'calendar', 'dashboard', 'about'].includes(filters.view) ? filters.view : 'board';
  const isTaskView = ['board', 'table', 'calendar'].includes(view);
  const openTaskId = Number(filters.task) || null;
  const currentProject = projects.find((p) => String(p.id) === filters.project) || null;
  const aiEnabled = Boolean(meta?.ai?.enabled);

  // ---------- Data ----------
  const refresh = useCallback(async () => {
    try {
      const [t, p] = await Promise.all([api.getTasks(), api.getProjects()]);
      setTasks(t);
      setProjects(p);
      setLoadError('');
    } catch (err) {
      setLoadError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
    api.getMeta().then(setMeta).catch(() => {});
  }, [refresh]);

  // ---------- Live updates ----------
  const refreshTimer = useRef(null);
  const scheduleRefresh = useCallback(() => {
    clearTimeout(refreshTimer.current);
    refreshTimer.current = setTimeout(() => {
      refresh();
      setDashKey((k) => k + 1);
    }, 250); // several events in quick succession become one fetch
  }, [refresh]);

  const live = useLiveEvents((event) => {
    scheduleRefresh();
    const byOther = event.actor && event.actor !== (actor || 'Guest');
    if (!byOther || !event.taskId) return;
    if (event.taskId === openTaskId) setDrawerKey((k) => k + 1);
    setFlashIds((prev) => new Set(prev).add(event.taskId));
    setTimeout(() => {
      setFlashIds((prev) => {
        const next = new Set(prev);
        next.delete(event.taskId);
        return next;
      });
    }, 2500);
  });

  // Fallback when live updates can't connect: poll, and refresh when the tab regains focus.
  useEffect(() => {
    const onFocus = () => scheduleRefresh();
    window.addEventListener('focus', onFocus);
    const timer = live === 'live' ? null : setInterval(refresh, 30000);
    return () => {
      window.removeEventListener('focus', onFocus);
      clearInterval(timer);
    };
  }, [live, refresh, scheduleRefresh]);

  // ---------- Theme ----------
  useEffect(() => {
    applyTheme(theme);
    if (theme !== 'system') return undefined;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => applyTheme('system');
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [theme]);
  const toggleTheme = () => setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');

  // ---------- Task mutations (optimistic: update the screen first, undo on failure) ----------
  const replaceTask = (updated) => setTasks((prev) => prev.map((t) => (t.id === updated.id ? { ...t, ...updated } : t)));

  async function handleCreate(form) {
    try {
      const created = await api.createTask(form);
      setTasks((prev) => [created, ...prev]);
      toast.success(`Added ${created.project_key}-${created.id}`);
      scheduleRefresh();
    } catch (err) {
      toast.error(err.message);
      throw err;
    }
  }

  async function saveChanges(task, changes) {
    const before = tasks;
    replaceTask({ ...task, ...changes });
    try {
      replaceTask(await api.updateTask(task.id, changes));
    } catch (err) {
      setTasks(before);
      toast.error(err.message);
    }
  }

  function handleMove(task, status) {
    const column = tasks.filter((t) => t.status === status && t.project_id === task.project_id);
    const top = Math.min(0, ...column.map((t) => t.position)) - 1000;
    saveChanges(task, { status, position: top });
  }

  const handleReorder = (task, status, position) => saveChanges(task, status === task.status ? { position } : { status, position });
  const handleTableUpdate = (task, changes) => (changes.status ? handleMove(task, changes.status) : saveChanges(task, changes));
  const handleReschedule = (task, date) => {
    saveChanges(task, { due_date: date });
    toast(date ? `${task.project_key}-${task.id} moved to ${new Date(`${date}T00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}` : 'Due date cleared');
  };

  const closeTask = useCallback(() => setFilters({ task: '' }), [setFilters]);
  const openTask = useCallback((task) => setFilters({ task: String(task.id ?? task) }), [setFilters]);

  async function handleDelete(task) {
    const before = tasks;
    setTasks((prev) => prev.filter((t) => t.id !== task.id));
    if (openTaskId === task.id) closeTask();
    try {
      await api.deleteTask(task.id);
      toast(`Deleted “${task.title}”`, {
        action: {
          label: 'Undo',
          onClick: async () => {
            try {
              const restored = await api.restoreTask(task.id);
              setTasks((prev) => [...prev.filter((t) => t.id !== restored.id), restored]);
            } catch (err) {
              toast.error(err.message);
            }
          },
        },
      });
    } catch (err) {
      setTasks(before);
      toast.error(err.message);
    }
  }

  const handleDrawerChange = useCallback(
    (updated) => {
      if (updated) replaceTask(updated);
      scheduleRefresh();
    },
    [scheduleRefresh]
  );

  // ---------- Projects ----------
  async function saveProject(form) {
    if (projectDialog === 'new') {
      const created = await api.createProject(form);
      setProjects((prev) => [...prev, created]);
      setFilters({ project: String(created.id), view: isTaskView ? view : 'board' });
      toast.success(`Created ${created.name}`);
    } else {
      const updated = await api.updateProject(projectDialog.id, form);
      setProjects((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      scheduleRefresh(); // task keys may have changed
    }
  }

  async function archiveProject(project) {
    try {
      await api.archiveProject(project.id);
      setProjectDialog(null);
      setFilters({ project: '' });
      toast(`Archived ${project.name}`);
      refresh();
    } catch (err) {
      toast.error(err.message);
    }
  }

  function changeActor(name) {
    saveActor(name);
    setActorState(name);
    toast(`Hi ${name}! Your comments and changes will show your name.`);
  }

  // ---------- Filtering (derived on every render) ----------
  const projectTasks = currentProject ? tasks.filter((t) => t.project_id === currentProject.id) : tasks;
  const term = filters.q.trim().toLowerCase();
  const filtered = projectTasks.filter(
    (t) =>
      (!filters.assignee || t.assignee === filters.assignee) &&
      (!filters.priority || t.priority === filters.priority) &&
      (!filters.label || t.labels.includes(filters.label)) &&
      (!filters.overdue || isOverdue(t)) &&
      (!term ||
        t.title.toLowerCase().includes(term) ||
        `${t.project_key}-${t.id}`.toLowerCase() === term ||
        (t.assignee || '').toLowerCase().includes(term) ||
        t.labels.some((l) => l.includes(term)) ||
        (t.description || '').toLowerCase().includes(term))
  );
  const counts = {
    all: filtered.length,
    todo: filtered.filter((t) => t.status === 'todo').length,
    in_progress: filtered.filter((t) => t.status === 'in_progress').length,
    done: filtered.filter((t) => t.status === 'done').length,
  };
  const statusFilter = ['todo', 'in_progress', 'done'].includes(filters.status) ? filters.status : 'all';
  const visible = statusFilter === 'all' ? filtered : filtered.filter((t) => t.status === statusFilter);
  const filtersActive = Boolean(filters.assignee || term || filters.overdue || filters.priority || filters.label || statusFilter !== 'all');
  const overdueCount = projectTasks.filter(isOverdue).length;
  const dueToday = projectTasks.filter((t) => t.status !== 'done' && t.due_date === today()).length;
  const assignees = useMemo(() => [...new Set(tasks.map((t) => t.assignee).filter(Boolean))].sort(), [tasks]);
  const labels = useMemo(() => [...new Set(tasks.flatMap((t) => t.labels))].sort(), [tasks]);
  const totals = { open: tasks.filter((t) => t.status !== 'done').length, overdue: tasks.filter(isOverdue).length };

  const goView = (v) => setFilters({ view: v, ...(['dashboard', 'about'].includes(v) ? { task: '' } : {}) });
  const newTask = () => {
    if (!isTaskView) goView('board');
    setTimeout(() => titleRef.current?.focus(), 0);
  };
  const exportCsv = () => {
    downloadCsv(visible, `tasks-${currentProject ? currentProject.key.toLowerCase() : 'all'}-${today()}.csv`);
    toast(`Exported ${visible.length} tasks`);
  };

  // ---------- Keyboard ----------
  useHotkeys({
    'mod+k': () => setPaletteOpen((o) => !o),
    n: newTask,
    '/': () => {
      if (!isTaskView) goView('board');
      setTimeout(() => searchRef.current?.focus(), 0);
    },
    b: () => goView('board'),
    l: () => goView('table'),
    c: () => goView('calendar'),
    i: () => goView('dashboard'),
    s: () => setStandupOpen(true),
    '?': () => setHelpOpen(true),
  });

  const commands = [
    { id: 'new', label: 'Create a new task', shortcut: 'N', keywords: 'add', run: newTask },
    { id: 'standup', label: 'Generate daily standup', shortcut: 'S', keywords: 'ai summary report bedrock', run: () => setStandupOpen(true) },
    ...TASK_VIEWS.map((v) => ({ id: v.id, label: `Show ${v.label.toLowerCase()} view`, shortcut: v.key, run: () => goView(v.id) })),
    { id: 'dash', label: 'Go to insights', shortcut: 'I', keywords: 'dashboard analytics charts', run: () => goView('dashboard') },
    { id: 'about', label: 'About this project', keywords: 'architecture aws stack', run: () => goView('about') },
    { id: 'all', label: 'All projects', keywords: 'everything', run: () => setFilters({ project: '', view: isTaskView ? view : 'board' }) },
    ...projects.map((p) => ({ id: `p${p.id}`, label: `Go to project: ${p.name}`, keywords: p.key, run: () => setFilters({ project: String(p.id), view: isTaskView ? view : 'board' }) })),
    { id: 'newp', label: 'Create a project', keywords: 'new project', run: () => setProjectDialog('new') },
    { id: 'mine', label: 'Show my tasks', keywords: 'assigned me', run: () => setFilters({ view: isTaskView ? view : 'board', assignee: actor }) },
    { id: 'overdue', label: 'Show overdue tasks', keywords: 'late', run: () => setFilters({ view: isTaskView ? view : 'board', overdue: '1', status: 'all' }) },
    { id: 'clear', label: 'Clear all filters', keywords: 'reset', run: clearFilters },
    { id: 'csv', label: 'Export visible tasks to CSV', keywords: 'download excel', run: exportCsv },
    { id: 'theme', label: 'Toggle dark mode', keywords: 'theme light', run: toggleTheme },
    { id: 'help', label: 'Keyboard shortcuts', shortcut: '?', keywords: 'help keys', run: () => setHelpOpen(true) },
  ].filter((c) => c.id !== 'mine' || actor);

  const heading =
    view === 'dashboard' ? (currentProject ? `${currentProject.name} insights` : 'Insights') : view === 'about' ? 'About' : currentProject ? currentProject.name : 'All tasks';

  return (
    <div className="app">
      <a className="skip-link" href="#main">
        Skip to content
      </a>

      <Sidebar
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        view={view}
        projects={projects}
        currentProject={currentProject}
        totals={totals}
        onNavigate={setFilters}
        onNewProject={() => setProjectDialog('new')}
        onOpenPalette={() => setPaletteOpen(true)}
        demoMode={meta?.demoMode}
        userMenu={<UserMenu actor={actor} onActorChange={changeActor} theme={theme} onThemeChange={setTheme} onShowShortcuts={() => setHelpOpen(true)} />}
      />

      <div className="main">
        <header className="main-header">
          <button type="button" className="icon-btn menu-btn" onClick={() => setSidebarOpen(true)} aria-label="Open navigation">
            <MenuIcon />
          </button>
          <div className="heading">
            <div className="heading-row">
              {currentProject && view !== 'about' && <span className="project-badge" style={{ background: currentProject.color }}>{currentProject.key}</span>}
              <h1>{heading}</h1>
              {currentProject && view !== 'about' && (
                <button type="button" className="icon-btn icon-btn-sm" onClick={() => setProjectDialog(currentProject)} aria-label="Edit project" title="Edit project">
                  <PencilIcon width={14} height={14} />
                </button>
              )}
            </div>
            {isTaskView && (
              <p className="subtitle">
                {currentProject?.description ? `${currentProject.description} · ` : ''}
                {projectTasks.length} tasks · <span className={overdueCount ? 'text-danger' : ''}>{overdueCount} overdue</span>
                {dueToday > 0 && <> · {dueToday} due today</>}
              </p>
            )}
          </div>
          <div className="header-actions">
            {view !== 'about' && (
              <button type="button" className="btn btn-ai-solid" onClick={() => setStandupOpen(true)} title="Generate today's standup (S)">
                <SparkleIcon /> <span className="hide-sm">Standup</span>
              </button>
            )}
            <StatusIndicator live={live} />
          </div>
        </header>

        {isTaskView && (
          <div className="view-tabs" role="tablist" aria-label="View">
            {TASK_VIEWS.map(({ id, label, Icon }) => (
              <button key={id} type="button" role="tab" aria-selected={view === id} className={`view-tab ${view === id ? 'active' : ''}`} onClick={() => goView(id)}>
                <Icon /> {label}
              </button>
            ))}
            <label className="filter view-tabs-right">
              <span className="hide-sm">Assignee</span>
              <select value={filters.assignee} onChange={(e) => setFilters({ assignee: e.target.value })}>
                <option value="">Everyone</option>
                {actor && assignees.includes(actor) && <option value={actor}>Me ({actor})</option>}
                {assignees
                  .filter((n) => n !== actor)
                  .map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
              </select>
            </label>
          </div>
        )}

        <main className="page" id="main">
          {view === 'about' ? (
            <About onNavigate={setFilters} />
          ) : view === 'dashboard' ? (
            <Dashboard refreshKey={dashKey} project={currentProject?.id} onOpenTask={openTask} onFilter={(f) => setFilters({ ...f, view: 'board' })} />
          ) : (
            <>
              {view !== 'calendar' && <TaskForm onCreate={handleCreate} titleRef={titleRef} assignees={assignees} projects={projects} currentProject={currentProject} />}

              <BoardToolbar
                filters={{ ...filters, status: statusFilter }}
                onChange={setFilters}
                counts={counts}
                searchRef={searchRef}
                onExport={exportCsv}
                onClear={clearFilters}
                filtersActive={filtersActive}
              />

              {loadError && (
                <p className="error">
                  {loadError}{' '}
                  <button type="button" className="link-btn" onClick={refresh}>
                    Retry
                  </button>
                </p>
              )}

              {loading ? (
                <div className="board">
                  {[0, 1, 2].map((i) => (
                    <div key={i} className="column">
                      <div className="skeleton skeleton-title" />
                      <div className="skeleton-card" />
                      <div className="skeleton-card" />
                    </div>
                  ))}
                </div>
              ) : filtersActive && visible.length === 0 ? (
                <div className="no-results">
                  <p>No tasks match your filters.</p>
                  <button type="button" className="btn btn-secondary" onClick={clearFilters}>
                    Clear filters
                  </button>
                </div>
              ) : view === 'table' ? (
                <TableView tasks={visible} onOpen={openTask} onUpdate={handleTableUpdate} showProject={!currentProject} />
              ) : view === 'calendar' ? (
                <CalendarView tasks={visible} onOpen={openTask} onReschedule={handleReschedule} />
              ) : (
                <TaskBoard
                  tasks={visible}
                  statusFilter={statusFilter}
                  onMove={handleMove}
                  onReorder={handleReorder}
                  onOpen={openTask}
                  onLabelClick={(label) => setFilters({ label })}
                  flashIds={flashIds}
                  showProject={!currentProject}
                />
              )}
            </>
          )}
        </main>
      </div>

      {openTaskId && (
        <TaskDrawer
          key={openTaskId}
          taskId={openTaskId}
          refreshKey={drawerKey}
          onClose={closeTask}
          onChanged={handleDrawerChange}
          onDelete={handleDelete}
          assignees={assignees}
          labels={labels}
          projects={projects}
          aiEnabled={aiEnabled}
        />
      )}
      {paletteOpen && <CommandPalette commands={commands} tasks={tasks} onOpenTask={openTask} onClose={() => setPaletteOpen(false)} />}
      {helpOpen && <ShortcutsHelp onClose={() => setHelpOpen(false)} />}
      {standupOpen && <StandupDialog project={currentProject} onClose={() => setStandupOpen(false)} />}
      {projectDialog && (
        <ProjectDialog
          project={projectDialog === 'new' ? null : projectDialog}
          onSave={saveProject}
          onArchive={projects.length > 1 ? archiveProject : null}
          onClose={() => setProjectDialog(null)}
        />
      )}
    </div>
  );
}
