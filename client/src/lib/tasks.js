// Pure helpers for tasks: dates, overdue rules, quick-add parsing, ordering, CSV.

export const STATUSES = [
  { value: 'todo', label: 'To do' },
  { value: 'in_progress', label: 'In progress' },
  { value: 'done', label: 'Done' },
];
export const STATUS_LABEL = Object.fromEntries(STATUSES.map((s) => [s.value, s.label]));
export const PRIORITIES = ['high', 'medium', 'low'];

// Today's date in the browser's timezone, as 'YYYY-MM-DD'.
export const today = () => new Date().toLocaleDateString('en-CA');

function addDays(iso, n) {
  const d = new Date(`${iso}T00:00`);
  d.setDate(d.getDate() + n);
  return d.toLocaleDateString('en-CA');
}

// Whole days from a to b (both 'YYYY-MM-DD').
const dayDiff = (a, b) => Math.round((new Date(`${b}T00:00`) - new Date(`${a}T00:00`)) / 86400000);

export function isOverdue(task) {
  if (task.status === 'done') return false;
  return Boolean(task.is_overdue || (task.due_date && task.due_date < today()));
}

// '2026-11-10' -> '10 Nov'. Adding T00:00 makes the browser read it as
// local midnight instead of UTC, so the day never shifts.
export function formatDate(iso) {
  return new Date(`${iso}T00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

// Short, human due-date text for a card: "Due today", "Overdue · 3d", "Due in 4d", "12 Dec"
export function dueText(task) {
  if (!task.due_date) return '';
  const diff = dayDiff(today(), task.due_date);
  if (task.status === 'done') return formatDate(task.due_date);
  if (diff < 0) return `Overdue · ${-diff}d`;
  if (diff === 0) return 'Due today';
  if (diff === 1) return 'Due tomorrow';
  if (diff <= 6) return `Due in ${diff}d`;
  return formatDate(task.due_date);
}

export function dueTone(task) {
  if (!task.due_date || task.status === 'done') return '';
  const diff = dayDiff(today(), task.due_date);
  if (isOverdue(task)) return 'overdue';
  if (diff <= 1) return 'soon';
  return '';
}

// '2026-12-09T10:00:00Z' -> '3h ago' / '2d ago' / '9 Dec'
export function timeAgo(iso) {
  const seconds = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (seconds < 45) return 'just now';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

// 'Sumayya Shahul' -> 'SS'
export function initials(name) {
  if (!name) return '?';
  return name.trim().split(/\s+/).map((part) => part[0]).join('').slice(0, 2).toUpperCase();
}

// The same label always gets the same chip colour.
const LABEL_TONES = 6;
export function labelTone(label) {
  let hash = 0;
  for (const ch of label) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return hash % LABEL_TONES;
}

// Same person always gets the same avatar colour.
export const avatarTone = (name) => (name ? labelTone(name.toLowerCase()) : 'none');

const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

function parseDue(word) {
  const w = word.toLowerCase();
  if (w === 'today') return today();
  if (w === 'tomorrow' || w === 'tmr') return addDays(today(), 1);
  if (/^\d{4}-\d{2}-\d{2}$/.test(w)) return w;
  const wd = WEEKDAYS.indexOf(w.slice(0, 3));
  if (wd >= 0) {
    const now = new Date().getDay();
    return addDays(today(), ((wd - now + 7) % 7) || 7); // next occurrence, never today
  }
  return null;
}

// Quick add: "Fix login bug #backend @Ahmed !high due:fri"
//   -> { title: 'Fix login bug', labels: ['backend'], assignee: 'Ahmed', priority: 'high', due_date: '...' }
export function parseQuickAdd(text) {
  const result = { labels: [] };
  const words = [];
  for (const word of text.trim().split(/\s+/)) {
    let m;
    if ((m = word.match(/^#([\w-]{1,24})$/))) result.labels.push(m[1].toLowerCase());
    else if ((m = word.match(/^@([\p{L}\w.-]{1,100})$/u))) result.assignee = m[1];
    else if ((m = word.match(/^!(high|h|medium|med|m|low|l)$/i))) {
      result.priority = { h: 'high', m: 'medium', med: 'medium', l: 'low' }[m[1].toLowerCase()] || m[1].toLowerCase();
    } else if ((m = word.match(/^due:(\S+)$/i)) && parseDue(m[1])) result.due_date = parseDue(m[1]);
    else words.push(word);
  }
  result.title = words.join(' ');
  return result;
}

// Position for a card dropped at `index` in a column (between its neighbours).
// Positions are numbers with gaps, so a move updates only the moved card.
export function positionAt(neighbours, index) {
  const before = neighbours[index - 1]?.position;
  const after = neighbours[index + 1]?.position;
  if (before === undefined && after === undefined) return 1000;
  if (before === undefined) return after - 1000;
  if (after === undefined) return before + 1000;
  return (before + after) / 2;
}

export const byBoardOrder = (a, b) => a.position - b.position || a.id - b.id;

// ---- CSV export ----
function csvCell(value) {
  const s = Array.isArray(value) ? value.join(' ') : value == null ? '' : String(value);
  // Prefix cells that spreadsheets would run as formulas.
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function downloadCsv(tasks, filename = 'tasks.csv') {
  const columns = ['id', 'title', 'status', 'priority', 'assignee', 'labels', 'due_date', 'created_at', 'completed_at'];
  const lines = [columns.join(','), ...tasks.map((t) => columns.map((c) => csvCell(t[c])).join(','))];
  const blob = new Blob([`﻿${lines.join('\r\n')}`], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  a.click();
  URL.revokeObjectURL(url);
}
