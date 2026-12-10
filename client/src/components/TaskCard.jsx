import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { avatarTone, dueText, dueTone, initials, labelTone } from '../lib/tasks';
import { ArrowRightIcon, CheckIcon, ChecklistIcon, ClockIcon, CommentIcon, PriorityIcon, RefreshIcon } from './Icons';

// One quick action per column, shown on hover or keyboard focus.
// Dragging and the task panel do the same; this is the one-click shortcut.
const NEXT = {
  todo: { to: 'in_progress', label: 'Start', Icon: ArrowRightIcon },
  in_progress: { to: 'done', label: 'Mark done', Icon: CheckIcon },
  done: { to: 'in_progress', label: 'Reopen', Icon: RefreshIcon },
};

export function CardBody({ task, onMove, onOpen, onLabelClick, showProject }) {
  const due = dueText(task);
  const tone = dueTone(task);
  const next = NEXT[task.status];
  const stop = (fn) => (e) => {
    e.stopPropagation();
    fn?.();
  };

  return (
    <>
      <div className="card-top">
        <span className={`prio-wrap prio-wrap-${task.priority}`} title={`${task.priority[0].toUpperCase() + task.priority.slice(1)} priority`}>
          <PriorityIcon priority={task.priority} />
        </span>
        <span className="task-key" title={task.project_name}>
          {showProject && <span className="project-dot" style={{ background: task.project_color }} />}
          {task.project_key}-{task.id}
        </span>
        {onMove && (
          <button type="button" className="card-quick" onClick={stop(() => onMove(task, next.to))} title={next.label} aria-label={`${next.label}: ${task.title}`}>
            <next.Icon width={13} height={13} />
          </button>
        )}
      </div>

      <button type="button" className="card-title" onClick={stop(onOpen)}>
        {task.title}
      </button>

      {task.labels?.length > 0 && (
        <div className="labels">
          {task.labels.slice(0, 4).map((l) => (
            <button key={l} type="button" className={`label tone-${labelTone(l)}`} onClick={stop(() => onLabelClick?.(l))} title={`Show only #${l}`}>
              {l}
            </button>
          ))}
          {task.labels.length > 4 && <span className="label-more">+{task.labels.length - 4}</span>}
        </div>
      )}

      <div className="card-foot">
        <div className="card-meta-left">
          {due && (
            <span className={`meta-chip due-${tone}`} title={task.due_date}>
              <ClockIcon width={12} height={12} />
              {due}
            </span>
          )}
          {task.subtask_count > 0 && (
            <span className={`meta-chip ${task.subtask_done === task.subtask_count ? 'meta-done' : ''}`} title={`${task.subtask_done} of ${task.subtask_count} subtasks done`}>
              <ChecklistIcon width={12} height={12} />
              {task.subtask_done}/{task.subtask_count}
            </span>
          )}
          {task.comment_count > 0 && (
            <span className="meta-chip" title={`${task.comment_count} comments`}>
              <CommentIcon width={12} height={12} />
              {task.comment_count}
            </span>
          )}
        </div>
        <span className={`avatar tone-${avatarTone(task.assignee)}`} title={task.assignee || 'Unassigned'}>
          {initials(task.assignee)}
        </span>
      </div>
    </>
  );
}

export default function TaskCard({ task, onMove, onOpen, onLabelClick, flash, showProject }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: task.id,
    data: { status: task.status },
  });

  return (
    <article
      ref={(node) => {
        setNodeRef(node);
        setActivatorNodeRef(node);
      }}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={`card ${task.status === 'done' ? 'card-done' : ''} ${isDragging ? 'card-placeholder' : ''} ${flash ? 'card-flash' : ''}`}
      onClick={() => onOpen(task)}
      {...attributes}
      {...listeners}
      onKeyDown={(e) => {
        // Enter opens the task; Space (handled by dnd-kit) picks it up to move.
        if (e.key === 'Enter' && e.target === e.currentTarget) {
          e.preventDefault();
          onOpen(task);
          return;
        }
        listeners?.onKeyDown?.(e);
      }}
      aria-roledescription="draggable task"
      aria-label={`${task.project_key}-${task.id}: ${task.title}. Enter to open, Space to move.`}
    >
      <CardBody task={task} onMove={onMove} onOpen={() => onOpen(task)} onLabelClick={onLabelClick} showProject={showProject} />
    </article>
  );
}
