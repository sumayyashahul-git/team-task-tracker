import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { api } from '../api';
import { STATUS_LABEL, avatarTone, initials, timeAgo } from '../lib/tasks';
import { ArrowUpRightIcon } from './Icons';

const RANGES = [7, 14, 30];

// '2026-11-07' -> 'Sat 7'
const formatDay = (iso) => new Date(`${iso}T00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric' });
const formatLong = (iso) => new Date(`${iso}T00:00`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short' });

function formatDuration(hours) {
  if (hours === null || hours === undefined) return '–';
  if (hours < 24) return `${hours} h`;
  return `${(hours / 24).toFixed(1)} d`;
}

// A "nice" axis maximum: 7 -> 8, 13 -> 15, 0 -> 4
function niceMax(value) {
  if (value <= 4) return 4;
  const step = 10 ** Math.floor(Math.log10(value));
  for (const m of [1, 2, 4, 5, 6, 8, 10]) if (m * step >= value) return m * step;
  return value;
}

function useWidth() {
  const ref = useRef(null);
  const [width, setWidth] = useState(600);
  useLayoutEffect(() => {
    if (!ref.current) return undefined;
    const ro = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, width];
}

function Tooltip({ tip }) {
  if (!tip) return null;
  return (
    <div className="chart-tooltip" style={{ left: tip.x, top: tip.y }} role="presentation">
      <div className="chart-tooltip-title">{tip.title}</div>
      {tip.rows.map((r) => (
        <div key={r.label} className="chart-tooltip-row">
          {r.swatch && <span className={`swatch swatch-${r.swatch}`} />}
          <span>{r.label}</span>
          <strong>{r.value}</strong>
        </div>
      ))}
    </div>
  );
}

function Legend({ items }) {
  return (
    <div className="legend">
      {items.map((i) => (
        <span key={i.label} className="legend-item">
          <span className={`swatch swatch-${i.swatch}`} />
          {i.label}
        </span>
      ))}
    </div>
  );
}

// Created vs completed per day: grouped bars, one shared axis.
function ThroughputChart({ data }) {
  const [tip, setTip] = useState(null);
  const max = niceMax(Math.max(0, ...data.flatMap((d) => [d.created, d.completed])));
  const labelEvery = data.length > 14 ? 5 : data.length > 7 ? 2 : 1;

  return (
    <div className="chart-wrap" onMouseLeave={() => setTip(null)}>
      <div className="bars" style={{ '--max': max }}>
        <div className="y-axis" aria-hidden="true">
          <span>{max}</span>
          <span>{max / 2}</span>
          <span>0</span>
        </div>
        <div className="bars-plot">
          {data.map((d, i) => (
            <div
              key={d.day}
              className="bar-group"
              onMouseEnter={(e) => {
                const host = e.currentTarget.closest('.chart-wrap').getBoundingClientRect();
                const r = e.currentTarget.getBoundingClientRect();
                setTip({
                  x: Math.min(Math.max(r.left - host.left + r.width / 2, 80), host.width - 80),
                  y: 64,
                  title: formatLong(d.day),
                  rows: [
                    { label: 'Created', value: d.created, swatch: 'progress' },
                    { label: 'Completed', value: d.completed, swatch: 'done' },
                  ],
                });
              }}
            >
              <div className="bar-pair">
                <div className="bar bar-progress" style={{ height: `${(d.created / max) * 100}%` }} />
                <div className="bar bar-done" style={{ height: `${(d.completed / max) * 100}%` }} />
              </div>
              <span className="bar-label">{(i % labelEvery === 0 && data.length - 1 - i >= labelEvery / 2) || i === data.length - 1 ? formatDay(d.day) : ''}</span>
            </div>
          ))}
        </div>
      </div>
      <Tooltip tip={tip} />
    </div>
  );
}

// Open tasks per day, from the Lambda's daily snapshots.
function OpenTrendChart({ data }) {
  const [ref, width] = useWidth();
  const [hover, setHover] = useState(null);
  const height = 160;
  const pad = { top: 10, right: 12, bottom: 22, left: 30 };
  const max = niceMax(Math.max(0, ...data.map((d) => d.total_open)));
  const innerW = Math.max(width - pad.left - pad.right, 10);
  const innerH = height - pad.top - pad.bottom;
  const x = (i) => pad.left + (data.length === 1 ? innerW / 2 : (i / (data.length - 1)) * innerW);
  const y = (v) => pad.top + innerH - (v / max) * innerH;
  const path = data.map((d, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(d.total_open).toFixed(1)}`).join(' ');
  const labelEvery = Math.ceil(data.length / 6);

  function onMove(e) {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const i = Math.round(((px - pad.left) / innerW) * (data.length - 1));
    setHover(Math.min(Math.max(i, 0), data.length - 1));
  }

  const h = hover !== null ? data[hover] : null;

  return (
    <div className="chart-wrap" ref={ref}>
      <svg width={width} height={height} onMouseMove={onMove} onMouseLeave={() => setHover(null)} role="img" aria-label="Open tasks per day">
        {[0, 0.5, 1].map((f) => (
          <g key={f}>
            <line className="grid" x1={pad.left} x2={width - pad.right} y1={y(max * f)} y2={y(max * f)} />
            <text className="axis-text" x={pad.left - 8} y={y(max * f) + 4} textAnchor="end">
              {max * f}
            </text>
          </g>
        ))}
        {data.map((d, i) =>
          (i % labelEvery === 0 && data.length - 1 - i >= labelEvery / 2) || i === data.length - 1 ? (
            <text
              key={d.day}
              className="axis-text"
              x={x(i)}
              y={height - 4}
              textAnchor={i === 0 ? 'start' : i === data.length - 1 ? 'end' : 'middle'}
            >
              {formatDay(d.day)}
            </text>
          ) : null
        )}
        <path className="line line-progress" d={path} />
        {h && (
          <>
            <line className="crosshair" x1={x(hover)} x2={x(hover)} y1={pad.top} y2={pad.top + innerH} />
            <circle className="line-dot line-dot-progress" cx={x(hover)} cy={y(h.total_open)} r={4.5} />
          </>
        )}
      </svg>
      {h && (
        <Tooltip
          tip={{
            x: Math.min(Math.max(x(hover), 70), width - 70),
            y: 40,
            title: formatLong(h.day),
            rows: [
              { label: 'Open', value: h.total_open },
              { label: 'Overdue', value: h.overdue_count },
            ],
          }}
        />
      )}
    </div>
  );
}

// Stacked bar per person: to do / in progress / done (in range).
function WorkloadChart({ rows }) {
  const [tip, setTip] = useState(null);
  const max = Math.max(1, ...rows.map((r) => r.todo + r.in_progress + r.done));
  const parts = [
    { key: 'todo', label: 'To do', swatch: 'todo' },
    { key: 'in_progress', label: 'In progress', swatch: 'progress' },
    { key: 'done', label: 'Done', swatch: 'done' },
  ];

  return (
    <div className="chart-wrap" onMouseLeave={() => setTip(null)}>
      <Legend items={parts} />
      <ul className="workload">
        {rows.map((r) => {
          const total = r.todo + r.in_progress + r.done;
          return (
            <li
              key={r.assignee}
              onMouseEnter={(e) => {
                const host = e.currentTarget.closest('.chart-wrap').getBoundingClientRect();
                const rect = e.currentTarget.getBoundingClientRect();
                setTip({
                  x: Math.min(rect.left - host.left + 220, host.width - 90),
                  y: rect.top - host.top - 4,
                  title: r.assignee,
                  rows: [
                    ...parts.map((p) => ({ label: p.label, value: r[p.key], swatch: p.swatch })),
                    { label: 'Overdue', value: r.overdue },
                  ],
                });
              }}
            >
              <span className="workload-name">{r.assignee}</span>
              <span className="workload-track">
                <span className="workload-bar" style={{ width: `${(total / max) * 100}%` }}>
                  {parts.map((p) =>
                    r[p.key] ? <span key={p.key} className={`seg seg-${p.swatch}`} style={{ flexGrow: r[p.key] }} /> : null
                  )}
                </span>
              </span>
              <span className="workload-nums">
                {r.todo} · {r.in_progress} · {r.done}
                {r.overdue > 0 && <span className="overdue-badge">{r.overdue} overdue</span>}
              </span>
            </li>
          );
        })}
      </ul>
      <Tooltip tip={tip} />
    </div>
  );
}

// What changed recently, across the team.
function ActivityFeed({ project, refreshKey, onOpenTask }) {
  const [items, setItems] = useState(null);
  useEffect(() => {
    let cancelled = false;
    api
      .getActivity(project, 12)
      .then((rows) => !cancelled && setItems(rows))
      .catch(() => !cancelled && setItems([]));
    return () => {
      cancelled = true;
    };
  }, [project, refreshKey]);

  const verb = (a) => {
    if (a.action === 'moved') return `moved to ${STATUS_LABEL[a.to_value] || a.to_value}`;
    if (a.action === 'updated' && a.field === 'project') return `moved to ${a.to_value}`;
    if (a.action === 'updated') return `updated the ${a.field === 'due_date' ? 'due date' : a.field}`;
    if (a.action === 'subtask_done') return 'ticked off a subtask on';
    if (a.action === 'subtask_added') return 'added a subtask to';
    return a.action;
  };

  if (!items) return <div className="skeleton" />;
  if (!items.length) return <div className="empty">No activity yet.</div>;
  return (
    <ul className="feed">
      {items.map((a) => (
        <li key={a.id}>
          <span className={`avatar tone-${avatarTone(a.actor)}`}>{initials(a.actor)}</span>
          <span className="feed-text">
            <strong>{a.actor}</strong> {verb(a)}{' '}
            <button type="button" className="link-btn feed-task" onClick={() => onOpenTask(a.task_id)}>
              {a.task_title}
            </button>
          </span>
          <span className="feed-time">{timeAgo(a.created_at)}</span>
        </li>
      ))}
    </ul>
  );
}

export default function Dashboard({ onFilter, refreshKey, project, onOpenTask }) {
  const [days, setDays] = useState(14);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    api
      .getAnalytics(days, project)
      .then((d) => !cancelled && (setData(d), setError('')))
      .catch((err) => !cancelled && setError(err.message));
    return () => {
      cancelled = true;
    };
  }, [days, refreshKey, project]);

  if (error) return <p className="error">{error}</p>;
  if (!data) {
    return (
      <div className="stats">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="stat skeleton-stat" />
        ))}
      </div>
    );
  }

  const { kpis, throughput, workload, overdueByPriority, labels, snapshots } = data;
  const onTime = kpis.completed_with_due ? Math.round((kpis.completed_on_time / kpis.completed_with_due) * 100) : null;
  const maxLabel = Math.max(1, ...labels.map((l) => l.open));

  const stats = [
    { label: 'Open tasks', value: kpis.todo + kpis.in_progress, sub: `${kpis.in_progress} in progress` },
    { label: 'Overdue', value: kpis.overdue, danger: kpis.overdue > 0, sub: 'View on board →', onClick: () => onFilter({ overdue: '1', status: 'all' }) },
    { label: `Completed (${days}d)`, value: kpis.completed, sub: `${kpis.created} created` },
    { label: 'Avg cycle time', value: formatDuration(kpis.avg_cycle_hours), sub: 'Started → done' },
    { label: 'Avg lead time', value: formatDuration(kpis.avg_lead_hours), sub: 'Created → done' },
    { label: 'On-time delivery', value: onTime === null ? '–' : `${onTime}%`, sub: `${kpis.completed_on_time}/${kpis.completed_with_due} with due dates` },
  ];

  return (
    <>
      <div className="dash-controls">
        <div className="segmented" role="group" aria-label="Date range">
          {RANGES.map((r) => (
            <button key={r} type="button" className={`segment ${days === r ? 'active' : ''}`} aria-pressed={days === r} onClick={() => setDays(r)}>
              Last {r} days
            </button>
          ))}
        </div>
        <span className="subtitle">Times in {data.timezone}</span>
      </div>

      <div className="stats">
        {stats.map((s) => {
          const Tag = s.onClick ? 'button' : 'div';
          return (
            <Tag key={s.label} type={s.onClick ? 'button' : undefined} className={`stat ${s.onClick ? 'stat-link' : ''}`} onClick={s.onClick}>
              <span className="stat-label">{s.label}</span>
              <span className={`stat-value ${s.danger ? 'stat-danger' : ''}`}>{s.value}</span>
              <span className="stat-sub">{s.sub}</span>
              {s.onClick && <ArrowUpRightIcon className="corner-arrow" />}
            </Tag>
          );
        })}
      </div>

      <div className="dash-grid">
        <section className="panel panel-wide">
          <header className="panel-header">
            <h2>Created vs completed</h2>
            <Legend
              items={[
                { label: 'Created', swatch: 'progress' },
                { label: 'Completed', swatch: 'done' },
              ]}
            />
          </header>
          <ThroughputChart data={throughput} />
        </section>

        <section className="panel">
          <header className="panel-header">
            <h2>Workload by person</h2>
            <span className="subtitle">Open now, plus done in range</span>
          </header>
          {workload.length === 0 ? <div className="empty">Nothing assigned yet.</div> : <WorkloadChart rows={workload} />}
        </section>

        <section className="panel">
          <header className="panel-header">
            <h2>Open tasks per day</h2>
            <span className="subtitle">{project ? 'All projects · ' : ''}Daily snapshot by the AWS Lambda job</span>
          </header>
          {snapshots.length < 2 ? (
            <div className="empty">The daily Lambda job adds one snapshot per day. Check back tomorrow.</div>
          ) : (
            <OpenTrendChart data={snapshots} />
          )}
        </section>

        <section className="panel panel-tall">
          <header className="panel-header">
            <h2>Recent activity</h2>
            <span className="subtitle">Updates live</span>
          </header>
          <ActivityFeed project={project} refreshKey={refreshKey} onOpenTask={onOpenTask} />
        </section>

        <section className="panel">
          <header className="panel-header">
            <h2>Overdue by priority</h2>
          </header>
          <div className="priority-tiles">
            {['high', 'medium', 'low'].map((p) => (
              <button key={p} type="button" className="priority-tile" onClick={() => onFilter({ overdue: '1', priority: p, status: 'all' })}>
                <span className={`priority priority-${p}`}>{p}</span>
                <strong>{overdueByPriority[p]}</strong>
                <ArrowUpRightIcon className="corner-arrow" />
              </button>
            ))}
          </div>
        </section>

        <section className="panel">
          <header className="panel-header">
            <h2>Open work by label</h2>
          </header>
          {labels.length === 0 ? (
            <div className="empty">No labels on open tasks.</div>
          ) : (
            <ul className="label-bars">
              {labels.map((l) => (
                <li key={l.label}>
                  <button type="button" className="link-btn" onClick={() => onFilter({ label: l.label, status: 'all' })}>
                    {l.label}
                  </button>
                  <span className="label-bar-track">
                    <span className="label-bar" style={{ width: `${(l.open / maxLabel) * 100}%` }} />
                  </span>
                  <span className="label-bar-num">{l.open}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}
