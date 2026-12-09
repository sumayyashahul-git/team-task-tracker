import { useEffect, useMemo, useRef, useState } from 'react';
import { STATUS_LABEL } from '../lib/tasks';

// Ctrl+K / ⌘K: run an action or jump to any task by typing.
export default function CommandPalette({ commands, tasks, onOpenTask, onClose }) {
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  const inputRef = useRef(null);
  const listRef = useRef(null);

  useEffect(() => inputRef.current?.focus(), []);

  const items = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matches = (text) => !q || text.toLowerCase().includes(q);
    const actions = commands
      .filter((c) => matches(`${c.label} ${c.keywords || ''}`))
      .map((c) => ({ ...c, kind: 'action' }));
    const found = q
      ? tasks
          .filter((t) => matches(`${t.title} ${t.assignee || ''} ${t.labels.join(' ')} ${t.project_key}-${t.id}`))
          .slice(0, 8)
          .map((t) => ({
            id: `task-${t.id}`,
            kind: 'task',
            label: t.title,
            hint: `${t.project_key}-${t.id} · ${STATUS_LABEL[t.status]}${t.assignee ? ` · ${t.assignee}` : ''}`,
            run: () => onOpenTask(t),
          }))
      : [];
    return [...found, ...actions];
  }, [query, commands, tasks, onOpenTask]);

  useEffect(() => {
    listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [index]);

  function choose(item) {
    onClose();
    item?.run();
  }

  function onKeyDown(e) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setIndex((i) => Math.min(i + 1, items.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setIndex((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      choose(items[index]);
    } else if (e.key === 'Escape') {
      onClose();
    }
  }

  return (
    <div className="modal-backdrop palette-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="palette" role="dialog" aria-modal="true" aria-label="Command palette">
        <input
          ref={inputRef}
          className="palette-input"
          placeholder="Type a command or search tasks…"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setIndex(0);
          }}
          onKeyDown={onKeyDown}
          role="combobox"
          aria-expanded="true"
          aria-controls="palette-list"
          aria-activedescendant={items[index] ? `palette-${items[index].id}` : undefined}
        />
        <ul id="palette-list" className="palette-list" role="listbox" ref={listRef}>
          {items.length === 0 && <li className="palette-empty">No matches</li>}
          {items.map((item, i) => (
            <li
              key={item.id}
              id={`palette-${item.id}`}
              role="option"
              aria-selected={i === index}
              className={`palette-item ${i === index ? 'active' : ''}`}
              onMouseEnter={() => setIndex(i)}
              onMouseDown={(e) => {
                e.preventDefault();
                choose(item);
              }}
            >
              <span className={`palette-kind palette-kind-${item.kind}`}>{item.kind === 'task' ? 'Task' : '⌘'}</span>
              <span className="palette-label">{item.label}</span>
              {item.hint && <span className="palette-hint">{item.hint}</span>}
              {item.shortcut && <kbd>{item.shortcut}</kbd>}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
