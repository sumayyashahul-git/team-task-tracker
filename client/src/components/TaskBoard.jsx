import { useMemo, useState } from 'react';
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCorners,
  useDroppable,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import { SortableContext, arrayMove, sortableKeyboardCoordinates, verticalListSortingStrategy } from '@dnd-kit/sortable';
import TaskCard, { CardBody } from './TaskCard';
import { STATUSES, byBoardOrder, positionAt } from '../lib/tasks';
import { PlusIcon } from './Icons';

const DONE_PREVIEW = 6;

const COLUMN_ID = (status) => `col:${status}`;
const isColumnId = (id) => typeof id === 'string' && id.startsWith('col:');

function Column({ status, title, ids, tasksById, children, isTarget, onAdd, dragging }) {
  // Lets a card be dropped on an empty column (there's no card to drop on).
  const { setNodeRef } = useDroppable({ id: COLUMN_ID(status) });
  const [showAll, setShowAll] = useState(false);
  // Done piles up over time: show the most recent few unless asked (or while dragging).
  const limit = status === 'done' && !showAll && !dragging ? DONE_PREVIEW : Infinity;
  const shown = ids.slice(0, limit);
  return (
    <section className={`column ${isTarget ? 'column-target' : ''}`} aria-label={title}>
      <header className="column-header">
        <span className={`status-dot status-dot-${status}`} />
        <h2>{title}</h2>
        <span className="count">{ids.length}</span>
        {status === 'in_progress' && ids.length > 4 && (
          <span className="wip" title="More than 4 tasks in progress: consider finishing some before starting more">
            WIP limit
          </span>
        )}
        <button type="button" className="icon-btn icon-btn-sm column-add" onClick={() => onAdd(status)} aria-label={`Add a task to ${title}`} title={`Add to ${title}`}>
          <PlusIcon width={14} height={14} />
        </button>
      </header>
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        <div ref={setNodeRef} className="column-body">
          {ids.length === 0 ? (
            <button type="button" className="empty empty-add" onClick={() => onAdd(status)}>
              <PlusIcon width={14} height={14} /> Add a task or drop one here
            </button>
          ) : (
            shown.map((id) => children(tasksById.get(id)))
          )}
          {ids.length > shown.length && (
            <button type="button" className="show-more" onClick={() => setShowAll(true)}>
              Show {ids.length - shown.length} more
            </button>
          )}
        </div>
      </SortableContext>
    </section>
  );
}

export default function TaskBoard({ tasks, statusFilter = 'all', onMove, onReorder, onOpen, onLabelClick, flashIds, showProject, onAdd }) {
  const tasksById = useMemo(() => new Map(tasks.map((t) => [t.id, t])), [tasks]);

  // Card ids per column, in board order.
  const baseColumns = useMemo(() => {
    const cols = Object.fromEntries(STATUSES.map((s) => [s.value, []]));
    for (const t of [...tasks].sort(byBoardOrder)) cols[t.status].push(t.id);
    return cols;
  }, [tasks]);

  // While dragging we keep our own copy so cards can jump between columns
  // as the pointer moves, before anything is saved.
  const [dragColumns, setDragColumns] = useState(null);
  const [activeId, setActiveId] = useState(null);
  const columns = dragColumns ?? baseColumns;

  const sensors = useSensors(
    // Small threshold so a normal click still opens the task.
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 6 } }),
    // Space picks a card up; Enter is left free to open it.
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
      keyboardCodes: { start: ['Space'], cancel: ['Escape'], end: ['Space', 'Enter'] },
    })
  );

  const findColumn = (id, cols = columns) => {
    if (isColumnId(id)) return id.slice(4);
    return Object.keys(cols).find((status) => cols[status].includes(id));
  };

  function handleDragStart({ active }) {
    setActiveId(active.id);
    setDragColumns(baseColumns);
  }

  function handleDragOver({ active, over }) {
    if (!over) return;
    setDragColumns((prev) => {
      const cols = prev ?? baseColumns;
      const from = findColumn(active.id, cols);
      const to = findColumn(over.id, cols);
      if (!from || !to || from === to) return prev;
      const target = cols[to].filter((id) => id !== active.id);
      const overIndex = isColumnId(over.id) ? target.length : target.indexOf(over.id);
      target.splice(overIndex < 0 ? target.length : overIndex, 0, active.id);
      return { ...cols, [from]: cols[from].filter((id) => id !== active.id), [to]: target };
    });
  }

  function handleDragEnd({ active, over }) {
    const cols = dragColumns ?? baseColumns;
    setActiveId(null);
    setDragColumns(null);
    if (!over) return;

    const task = tasksById.get(active.id);
    const to = findColumn(over.id, cols);
    if (!task || !to) return;

    let ids = cols[to];
    const oldIndex = ids.indexOf(active.id);
    const overIndex = isColumnId(over.id) ? ids.length - 1 : ids.indexOf(over.id);
    if (overIndex >= 0 && oldIndex !== overIndex) ids = arrayMove(ids, oldIndex, overIndex);

    const index = ids.indexOf(active.id);
    const unchanged = to === task.status && baseColumns[to].indexOf(active.id) === index;
    if (unchanged) return;

    const neighbours = ids.map((id) => tasksById.get(id));
    onReorder(task, to, positionAt(neighbours, index));
  }

  const visible = statusFilter === 'all' ? STATUSES : STATUSES.filter((s) => s.value === statusFilter);
  const activeTask = activeId ? tasksById.get(activeId) : null;
  const targetColumn = activeId ? findColumn(activeId) : null;

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCorners}
      onDragStart={handleDragStart}
      onDragOver={handleDragOver}
      onDragEnd={handleDragEnd}
      onDragCancel={() => {
        setActiveId(null);
        setDragColumns(null);
      }}
      accessibility={{
        announcements: {
          onDragStart: ({ active }) => `Picked up ${tasksById.get(active.id)?.title}.`,
          onDragOver: ({ over }) => (over ? `Over ${findColumn(over.id)?.replace('_', ' ')}.` : ''),
          onDragEnd: ({ over }) => (over ? `Dropped in ${findColumn(over.id)?.replace('_', ' ')}.` : 'Dropped.'),
          onDragCancel: () => 'Move cancelled.',
        },
      }}
    >
      <div className={`board ${visible.length === 1 ? 'board-single' : ''}`}>
        {visible.map((col) => (
          <Column
            key={col.value}
            status={col.value}
            title={col.label}
            ids={columns[col.value]}
            tasksById={tasksById}
            isTarget={targetColumn === col.value && activeTask?.status !== col.value}
            onAdd={onAdd}
            dragging={Boolean(activeId)}
          >
            {(task) => (
              <TaskCard
                key={task.id}
                task={task}
                onMove={onMove}
                onOpen={onOpen}
                onLabelClick={onLabelClick}
                flash={flashIds.has(task.id)}
                showProject={showProject}
              />
            )}
          </Column>
        ))}
      </div>

      {/* The floating copy that follows the pointer */}
      <DragOverlay dropAnimation={{ duration: 180, easing: 'ease-out' }}>
        {activeTask ? (
          <article className="card card-overlay">
            <CardBody task={activeTask} showProject={showProject} />
          </article>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}
