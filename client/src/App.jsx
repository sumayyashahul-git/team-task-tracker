import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from './api';
import TaskForm from './components/TaskForm';
import TaskBoard from './components/TaskBoard';
import BoardToolbar from './components/BoardToolbar';
import Dashboard from './components/Dashboard';
import StatusIndicator from './components/StatusIndicator';
import TaskDrawer from './components/TaskDrawer';
import CommandPalette from './components/CommandPalette';
import ShortcutsHelp from './components/ShortcutsHelp';
import UserMenu from './components/UserMenu';
import { useToast } from './components/Toasts';
import { useUrlState } from './hooks/useUrlState';
import { useLiveEvents } from './hooks/useLiveEvents';
import { useHotkeys } from './hooks/useHotkeys';
import { applyTheme, getActor, getThemePref, setActor as saveActor } from './lib/prefs';
import { downloadCsv, isOverdue, today } from './lib/tasks';

export default function App() {
  const toast = useToast();
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [filters, setFilters, clearFilters] = useUrlState();
  const [actor, setActorState] = useState(getActor);
  const [theme, setTheme] = useState(getThemePref);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [flashIds, setFlashIds] = useState(() => new Set());
  const [drawerKey, setDrawerKey] = useState(0);
  const [dashKey, setDashKey] = useState(0);

  const titleRef = useRef(null);
  const searchRef = useRef(null);
  const view = filters.view === 'dashboard' ? 'dashboard' : 'board';
  const openTaskId = Number(filters.task) || null;

  // ---------- Data ----------
  const refresh = useCallback(async () => {
    try {
      setTasks(await api.getTasks());
      setLoadError('');
    } catch (err) {
      setLoadError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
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
    if (!byOther) return;
    if (event.taskId === openTaskId) setDrawerKey((k) => k + 1);
    // Briefly highlight cards someone else changed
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

  // ---------- Mutations (optimistic: update the screen first, undo on failure) ----------
  const replaceTask = (updated) => setTasks((prev) => prev.map((t) => (t.id === updated.id ? { ...t, ...updated } : t)));

  async function handleCreate(form) {
    try {
      const created = await api.createTask(form);
      setTasks((prev) => [created, ...prev]);
      toast.success(`Added “${created.title}”`);
    } catch (err) {
      toast.error(err.message);
      throw err;
    }
  }

  async function saveMove(task, changes) {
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
    const top = Math.min(0, ...tasks.filter((t) => t.status === status).map((t) => t.position)) - 1000;
    saveMove(task, { status, position: top });
  }

  function handleReorder(task, status, position) {
    saveMove(task, status === task.status ? { position } : { status, position });
  }

  const closeTask = useCallback(() => setFilters({ task: '' }), [setFilters]);
  const openTask = useCallback((task) => setFilters({ task: String(task.id) }), [setFilters]);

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
      else scheduleRefresh(); // checklist/comment counts changed
    },
    [scheduleRefresh]
  );

  function changeActor(name) {
    saveActor(name);
    setActorState(name);
    toast(`Hi ${name}! Your comments and changes will show your name.`);
  }

  // ---------- Filtering (derived on every render, nothing extra stored) ----------
  const term = filters.q.trim().toLowerCase();
  const filtered = tasks.filter(
    (t) =>
      (!filters.assignee || t.assignee === filters.assignee) &&
      (!filters.priority || t.priority === filters.priority) &&
      (!filters.label || t.labels.includes(filters.label)) &&
      (!filters.overdue || isOverdue(t)) &&
      (!term ||
        t.title.toLowerCase().includes(term) ||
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
  const overdueCount = tasks.filter(isOverdue).length;
  const dueToday = tasks.filter((t) => t.status !== 'done' && t.due_date === today()).length;
  const assignees = useMemo(() => [...new Set(tasks.map((t) => t.assignee).filter(Boolean))].sort(), [tasks]);
  const labels = useMemo(() => [...new Set(tasks.flatMap((t) => t.labels))].sort(), [tasks]);

  const goBoard = () => setFilters({ view: 'board' });
  const goDashboard = () => setFilters({ view: 'dashboard', task: '' });
  const newTask = () => {
    goBoard();
    setTimeout(() => titleRef.current?.focus(), 0);
  };
  const exportCsv = () => {
    downloadCsv(visible, `tasks-${today()}.csv`);
    toast(`Exported ${visible.length} tasks`);
  };

  // ---------- Keyboard ----------
  useHotkeys({
    'mod+k': () => setPaletteOpen((o) => !o),
    n: newTask,
    '/': () => {
      goBoard();
      setTimeout(() => searchRef.current?.focus(), 0);
    },
    b: goBoard,
    d: goDashboard,
    t: toggleTheme,
    '?': () => setHelpOpen(true),
  });

  const commands = [
    { id: 'new', label: 'Create a new task', shortcut: 'N', keywords: 'add', run: newTask },
    { id: 'board', label: 'Go to board', shortcut: 'B', run: goBoard },
    { id: 'dash', label: 'Go to dashboard', shortcut: 'D', keywords: 'analytics charts', run: goDashboard },
    { id: 'mine', label: 'Show my tasks', keywords: 'assigned me', run: () => setFilters({ view: 'board', assignee: actor }) },
    { id: 'overdue', label: 'Show overdue tasks', keywords: 'late', run: () => setFilters({ view: 'board', overdue: '1', status: 'all' }) },
    { id: 'clear', label: 'Clear all filters', keywords: 'reset', run: clearFilters },
    { id: 'csv', label: 'Export visible tasks to CSV', keywords: 'download excel', run: exportCsv },
    { id: 'theme', label: 'Toggle dark mode', shortcut: 'T', keywords: 'theme light', run: toggleTheme },
    { id: 'help', label: 'Keyboard shortcuts', shortcut: '?', keywords: 'help keys', run: () => setHelpOpen(true) },
  ].filter((c) => c.id !== 'mine' || actor);

  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand">
            <span className="brand-mark">T</span>
            <span className="brand-name">Team Task Tracker</span>
          </div>
          <nav className="nav">
            <button className={`nav-link ${view === 'board' ? 'active' : ''}`} onClick={goBoard} aria-current={view === 'board' ? 'page' : undefined}>
              Board
            </button>
            <button className={`nav-link ${view === 'dashboard' ? 'active' : ''}`} onClick={goDashboard} aria-current={view === 'dashboard' ? 'page' : undefined}>
              Dashboard
            </button>
          </nav>
          <div className="topbar-right">
            <button type="button" className="palette-trigger" onClick={() => setPaletteOpen(true)}>
              <span>Search or run a command</span>
              <kbd>Ctrl K</kbd>
            </button>
            <StatusIndicator live={live} />
            <UserMenu actor={actor} onActorChange={changeActor} theme={theme} onThemeChange={setTheme} onShowShortcuts={() => setHelpOpen(true)} />
          </div>
        </div>
      </header>

      <main className="page" id="main">
        {view === 'dashboard' ? (
          <>
            <div className="page-header">
              <div>
                <h1>Dashboard</h1>
                <p className="subtitle">How the team is doing, live from the database</p>
              </div>
            </div>
            <Dashboard refreshKey={dashKey} onFilter={(f) => setFilters({ ...f, view: 'board' })} />
          </>
        ) : (
          <>
            <div className="page-header">
              <div>
                <h1>Board</h1>
                <p className="subtitle">
                  {filtersActive ? `${visible.length} of ${tasks.length}` : tasks.length} {tasks.length === 1 ? 'task' : 'tasks'} ·{' '}
                  <span className={overdueCount ? 'text-danger' : ''}>{overdueCount} overdue</span>
                  {dueToday > 0 && <> · {dueToday} due today</>}
                </p>
              </div>
              <label className="filter">
                Assignee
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

            <TaskForm onCreate={handleCreate} titleRef={titleRef} assignees={assignees} />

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
            ) : (
              <TaskBoard
                tasks={visible}
                statusFilter={statusFilter}
                onMove={handleMove}
                onReorder={handleReorder}
                onOpen={openTask}
                onLabelClick={(label) => setFilters({ label })}
                flashIds={flashIds}
              />
            )}
          </>
        )}
      </main>

      <footer className="footer">
        <span>
          Team Task Tracker · v2.0 · press <kbd>?</kbd> for shortcuts
        </span>
        <span>React on Vercel · Node.js on AWS ECS Fargate · PostgreSQL on Amazon RDS · Lambda + EventBridge</span>
      </footer>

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
        />
      )}
      {paletteOpen && <CommandPalette commands={commands} tasks={tasks} onOpenTask={openTask} onClose={() => setPaletteOpen(false)} />}
      {helpOpen && <ShortcutsHelp onClose={() => setHelpOpen(false)} />}
    </>
  );
}
