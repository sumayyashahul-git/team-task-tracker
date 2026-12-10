import { useMemo, useState } from 'react';
import { DndContext, DragOverlay, PointerSensor, KeyboardSensor, useDraggable, useDroppable, useSensor, useSensors } from '@dnd-kit/core';
import { ChevronLeft, ChevronRight } from './Icons';
import { isOverdue, today } from '../lib/tasks';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MAX_PER_DAY = 3;
const iso = (d) => d.toLocaleDateString('en-CA');

// All days shown for a month: whole weeks, Monday first.
function monthGrid(month) {
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const start = new Date(first);
  start.setDate(first.getDate() - ((first.getDay() + 6) % 7));
  const last = new Date(month.getFullYear(), month.getMonth() + 1, 0);
  const days = [];
  for (const d = new Date(start); d <= last || days.length % 7; d.setDate(d.getDate() + 1)) days.push(new Date(d));
  return days;
}

function Chip({ task, onOpen, overlay }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: task.id, disabled: overlay });
  return (
    <button
      ref={setNodeRef}
      type="button"
      className={`cal-chip priority-edge-${task.priority} ${task.status === 'done' ? 'cal-chip-done' : ''} ${isOverdue(task) ? 'cal-chip-overdue' : ''} ${isDragging ? 'cal-chip-ghost' : ''}`}
      style={{ '--project': task.project_color }}
      onClick={() => onOpen?.(task)}
      title={`${task.project_key}-${task.id} · ${task.title}${task.assignee ? ` · ${task.assignee}` : ''}`}
      {...attributes}
      {...listeners}
    >
      <span className="cal-chip-dot" />
      <span className="cal-chip-title">{task.title}</span>
    </button>
  );
}

function Day({ date, inMonth, tasks, expanded, onExpand, onOpen }) {
  const key = iso(date);
  const { setNodeRef, isOver } = useDroppable({ id: `day:${key}` });
  const isToday = key === today();
  const weekend = date.getDay() === 0 || date.getDay() === 6;
  const shown = expanded ? tasks : tasks.slice(0, MAX_PER_DAY);

  return (
    <div
      ref={setNodeRef}
      className={`cal-day ${inMonth ? '' : 'cal-out'} ${weekend ? 'cal-weekend' : ''} ${isToday ? 'cal-today' : ''} ${isOver ? 'cal-over' : ''}`}
      aria-label={date.toDateString()}
    >
      <span className="cal-date">{date.getDate() === 1 ? date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : date.getDate()}</span>
      <div className="cal-chips">
        {shown.map((t) => (
          <Chip key={t.id} task={t} onOpen={onOpen} />
        ))}
        {tasks.length > MAX_PER_DAY && (
          <button type="button" className="cal-more" onClick={() => onExpand(expanded ? null : key)}>
            {expanded ? 'Show less' : `+${tasks.length - MAX_PER_DAY} more`}
          </button>
        )}
      </div>
    </div>
  );
}

function Unscheduled({ tasks, onOpen }) {
  const { setNodeRef, isOver } = useDroppable({ id: 'day:none' });
  return (
    <aside ref={setNodeRef} className={`cal-side ${isOver ? 'cal-over' : ''}`} aria-label="Tasks without a due date">
      <h3>
        No due date <span className="count">{tasks.length}</span>
      </h3>
      <p className="muted">Drag onto a day to schedule. Drop here to clear a date.</p>
      <div className="cal-chips">
        {tasks.length === 0 && <div className="empty">Everything is scheduled.</div>}
        {tasks.map((t) => (
          <Chip key={t.id} task={t} onOpen={onOpen} />
        ))}
      </div>
    </aside>
  );
}

// Month calendar of due dates. Drag a task to another day to reschedule it.
export default function CalendarView({ tasks, onOpen, onReschedule }) {
  const [month, setMonth] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const [expanded, setExpanded] = useState(null);
  const [activeId, setActiveId] = useState(null);

  const days = useMemo(() => monthGrid(month), [month]);
  const byDay = useMemo(() => {
    const map = new Map();
    const order = { high: 0, medium: 1, low: 2 };
    for (const t of [...tasks].sort((a, b) => (a.status === 'done') - (b.status === 'done') || order[a.priority] - order[b.priority])) {
      if (!t.due_date) continue;
      if (!map.has(t.due_date)) map.set(t.due_date, []);
      map.get(t.due_date).push(t);
    }
    return map;
  }, [tasks]);
  const unscheduled = tasks.filter((t) => !t.due_date && t.status !== 'done');
  const active = tasks.find((t) => t.id === activeId);

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }), useSensor(KeyboardSensor));
  const shift = (n) => setMonth((m) => new Date(m.getFullYear(), m.getMonth() + n, 1));
  const monthTasks = days.filter((d) => d.getMonth() === month.getMonth()).reduce((n, d) => n + (byDay.get(iso(d))?.length || 0), 0);

  return (
    <DndContext
      sensors={sensors}
      onDragStart={({ active: a }) => setActiveId(a.id)}
      onDragCancel={() => setActiveId(null)}
      onDragEnd={({ active: a, over }) => {
        setActiveId(null);
        if (!over) return;
        const task = tasks.find((t) => t.id === a.id);
        const date = over.id === 'day:none' ? null : String(over.id).slice(4);
        if (task && (task.due_date || null) !== date) onReschedule(task, date);
      }}
    >
      <div className="calendar">
        <div className="cal-main">
          <div className="cal-toolbar">
            <h2>{month.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</h2>
            <span className="muted">{monthTasks} due this month</span>
            <div className="cal-nav">
              <button type="button" className="btn btn-sm btn-secondary" onClick={() => setMonth(new Date(new Date().getFullYear(), new Date().getMonth(), 1))}>
                Today
              </button>
              <button type="button" className="icon-btn" onClick={() => shift(-1)} aria-label="Previous month">
                <ChevronLeft />
              </button>
              <button type="button" className="icon-btn" onClick={() => shift(1)} aria-label="Next month">
                <ChevronRight />
              </button>
            </div>
          </div>
          <div className="cal-grid" role="grid">
            {WEEKDAYS.map((d) => (
              <div key={d} className="cal-weekday" role="columnheader">
                {d}
              </div>
            ))}
            {days.map((d) => (
              <Day
                key={iso(d)}
                date={d}
                inMonth={d.getMonth() === month.getMonth()}
                tasks={byDay.get(iso(d)) || []}
                expanded={expanded === iso(d)}
                onExpand={setExpanded}
                onOpen={onOpen}
              />
            ))}
          </div>
        </div>
        <Unscheduled tasks={unscheduled} onOpen={onOpen} />
      </div>
      <DragOverlay dropAnimation={null}>{active ? <Chip task={active} overlay /> : null}</DragOverlay>
    </DndContext>
  );
}
