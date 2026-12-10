import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { avatarTone, dueText, dueTone, initials, labelTone } from '../lib/tasks';

// The buttons each card shows, depending on which column it's in.
// Drag and drop does the same thing; buttons keep it usable on touch screens
// and for anyone who prefers not to drag.
const ACTIONS = {
  todo: [{ label: 'Start', to: 'in_progress', primary: true }],
  in_progress: [
    { label: 'Back', to: 'todo' },
    { label: 'Complete', to: 'done', primary: true },
  ],
  done: [{ label: 'Reopen', to: 'in_progress' }],
};

export function CardBody({ task, onMove, onOpen, onLabelClick, showProject }) {
  const due = dueText(task);
  const tone = dueTone(task);
  const progress = task.subtask_count ? Math.round((task.subtask_done / task.subtask_count) * 100) : null;
  // Stop clicks on inner controls from opening the drawer.
  const stop = (fn) => (e) => {
    e.stopPropagation();
    fn?.();
  };

  return (
    <>
      <div className="card-top">
        <span className="task-key" title={task.project_name}>
          {showProject && <span className="project-dot" style={{ background: task.project_color }} />}
          {task.project_key}-{task.id}
        </span>
        <span className={`priority priority-${task.priority}`}>{task.priority}</span>
      </div>
      <button type="button" className="card-title" onClick={stop(onOpen)}>
        {task.title}
      </button>

      {task.labels?.length > 0 && (
        <div className="labels">
          {task.labels.map((l) => (
            <button key={l} type="button" className={`label tone-${labelTone(l)}`} onClick={stop(() => onLabelClick?.(l))} title={`Show only #${l}`}>
              {l}
            </button>
          ))}
        </div>
      )}

      {progress !== null && (
        <div className="progress" title={`${task.subtask_done} of ${task.subtask_count} subtasks done`}>
          <div className="progress-track">
            <div className="progress-bar" style={{ width: `${progress}%` }} />
          </div>
          <span>
            {task.subtask_done}/{task.subtask_count}
          </span>
        </div>
      )}

      <div className="card-meta">
        <span className="assignee">
          <span className={`avatar tone-${avatarTone(task.assignee)}`}>{initials(task.assignee)}</span>
          <span className="assignee-name">{task.assignee || 'Unassigned'}</span>
        </span>
        <span className="card-meta-right">
          {task.comment_count > 0 && (
            <span className="meta-pill" title={`${task.comment_count} comments`}>
              <svg viewBox="0 0 16 16" aria-hidden="true">
                <path fill="currentColor" d="M2 3.5A1.5 1.5 0 0 1 3.5 2h9A1.5 1.5 0 0 1 14 3.5v6a1.5 1.5 0 0 1-1.5 1.5H6l-3 2.5V11h.5-1A.5.5 0 0 1 2 10.5z" />
              </svg>
              {task.comment_count}
            </span>
          )}
          {due && <span className={`due due-${tone}`}>{due}</span>}
        </span>
      </div>

      {onMove && (
        <div className="card-actions">
          {ACTIONS[task.status].map((action) => (
            <button
              key={action.to}
              type="button"
              className={`btn btn-sm ${action.primary ? 'btn-soft' : 'btn-ghost'}`}
              onClick={stop(() => onMove(task, action.to))}
            >
              {action.label}
            </button>
          ))}
          <button type="button" className="btn btn-sm btn-ghost card-open" onClick={stop(onOpen)}>
            Details
          </button>
        </div>
      )}
    </>
  );
}

export default function TaskCard({ task, onMove, onOpen, onLabelClick, flash, showProject }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: task.id,
    data: { status: task.status },
  });

  const style = { transform: CSS.Translate.toString(transform), transition };

  return (
    <article
      ref={(node) => {
        setNodeRef(node);
        setActivatorNodeRef(node);
      }}
      style={style}
      className={`card ${task.status === 'done' ? 'card-done' : ''} ${isDragging ? 'card-placeholder' : ''} ${flash ? 'card-flash' : ''}`}
      onClick={() => onOpen(task)}
      {...attributes}
      {...listeners}
      aria-roledescription="draggable task"
      aria-label={`${task.title}. Press space to pick up and move with arrow keys.`}
    >
      <CardBody task={task} onMove={onMove} onOpen={() => onOpen(task)} onLabelClick={onLabelClick} showProject={showProject} />
    </article>
  );
}
