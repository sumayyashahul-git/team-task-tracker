import { useEffect, useState } from 'react';
import { api } from '../api';
import { ArrowUpRightIcon, GithubIcon, SparkleIcon } from './Icons';

const REPO = 'https://github.com/sumayyashahul-git/team-task-tracker';

function formatUptime(s) {
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`;
  return `${Math.floor(s / 86400)}d ${Math.floor((s % 86400) / 3600)}h`;
}

// ---- Architecture diagram (plain SVG, themed by CSS variables) ----
const NODES = {
  browser: { x: 20, y: 60, title: 'Browser', sub: 'React SPA' },
  vercel: { x: 210, y: 60, title: 'Vercel', sub: 'CDN + /api rewrite' },
  alb: { x: 400, y: 60, title: 'Load Balancer', sub: 'AWS ALB', aws: true },
  ecs: { x: 590, y: 60, title: 'ECS Fargate', sub: 'Node.js API ×N', aws: true },
  rds: { x: 780, y: 60, title: 'RDS PostgreSQL', sub: 'LISTEN / NOTIFY', aws: true },
  bedrock: { x: 590, y: 180, title: 'Amazon Bedrock', sub: 'Claude Haiku 4.5', aws: true, ai: true },
  lambda: { x: 780, y: 180, title: 'AWS Lambda', sub: 'summary + demo reset', aws: true },
  github: { x: 20, y: 300, title: 'GitHub Actions', sub: 'test → build → deploy' },
  ecr: { x: 210, y: 300, title: 'Amazon ECR', sub: 'image per commit', aws: true },
  logs: { x: 590, y: 300, title: 'CloudWatch', sub: 'JSON logs + metrics', aws: true },
  events: { x: 780, y: 300, title: 'EventBridge', sub: 'nightly schedules', aws: true },
};
const W = 160;
const H = 58;

function Node({ id }) {
  const n = NODES[id];
  return (
    <g className={`arch-node ${n.aws ? 'arch-aws' : ''} ${n.ai ? 'arch-ai' : ''}`}>
      <rect x={n.x} y={n.y} width={W} height={H} rx="10" />
      <circle cx={n.x + 16} cy={n.y + 20} r="4" className="arch-dot" />
      <text x={n.x + 28} y={n.y + 25} className="arch-title">
        {n.title}
      </text>
      <text x={n.x + 16} y={n.y + 44} className="arch-sub">
        {n.sub}
      </text>
    </g>
  );
}

const right = (id) => [NODES[id].x + W, NODES[id].y + H / 2];
const left = (id) => [NODES[id].x, NODES[id].y + H / 2];
const top = (id, dx = W / 2) => [NODES[id].x + dx, NODES[id].y];
const bottom = (id, dx = W / 2) => [NODES[id].x + dx, NODES[id].y + H];

const CYCLE = 3.6; // seconds for one full round of traffic through the diagram
const reducedMotion = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

// A connection: the static line, a flowing dashed overlay, and a "packet"
// that travels along it once per cycle, starting `delay` seconds in.
// Delays are chained so a request visibly moves browser → Vercel → ALB → ECS → RDS.
function Arrow({ points, label, dashed, labelAt, delay = 0, travel = 0.7, tone }) {
  const d = points.map(([x, y], i) => `${i ? 'L' : 'M'}${x},${y}`).join(' ');
  const [lx, ly] = labelAt || [(points[0][0] + points[1][0]) / 2, (points[0][1] + points[1][1]) / 2 - 7];
  const start = delay / CYCLE;
  const end = Math.min((delay + travel) / CYCLE, 0.97);
  return (
    <g className={`arch-edge ${dashed ? 'arch-dashed' : ''} ${tone ? `arch-${tone}` : ''}`}>
      <path d={d} markerEnd="url(#arrow)" />
      <path d={d} className="arch-flow" />
      {!reducedMotion && (
        <circle r="5" className="arch-packet" opacity="0">
          <animateMotion dur={`${CYCLE}s`} repeatCount="indefinite" path={d} keyPoints="0;0;1;1" keyTimes={`0;${start};${end};1`} calcMode="linear" />
          <animate
            attributeName="opacity"
            dur={`${CYCLE}s`}
            repeatCount="indefinite"
            values="0;0;1;1;0;0"
            keyTimes={`0;${start};${start + 0.01};${end};${end + 0.01};1`}
          />
        </circle>
      )}
      {label && (
        <text x={lx} y={ly} textAnchor="middle" className="arch-label">
          {label}
        </text>
      )}
    </g>
  );
}

function ArchitectureDiagram() {
  const [ex, ey] = top('ecs', 40);
  const [bx, by] = top('browser', 80);
  return (
    <svg viewBox="0 0 960 380" className="arch" role="img" aria-label="Architecture: browser to Vercel to an AWS load balancer, ECS Fargate API and RDS PostgreSQL; Bedrock for AI; Lambda on an EventBridge schedule; GitHub Actions deploys through ECR.">
      <defs>
        <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M0,0 L10,5 L0,10 z" className="arch-arrowhead" />
        </marker>
      </defs>
      <path d="M380,36 H950 V386 H195 V284 H380 Z" className="arch-cloud" />
      <text x="396" y="28" className="arch-cloud-label">AWS · eu-north-1 (Stockholm)</text>

      <Arrow points={[right('browser'), left('vercel')]} delay={0} />
      <Arrow points={[right('vercel'), left('alb')]} delay={0.45} />
      <Arrow points={[right('alb'), left('ecs')]} delay={0.9} />
      <Arrow points={[right('ecs'), left('rds')]} delay={1.35} />
      <Arrow points={[[ex, ey], [ex, 14], [bx, 14], [bx, by]]} label="live updates · Server-Sent Events" labelAt={[(ex + bx) / 2, 9]} dashed delay={1.9} travel={1.3} tone="live" />
      <Arrow points={[bottom('ecs', 50), top('bedrock', 50)]} label="prompts" labelAt={[NODES.ecs.x + 78, 154]} dashed delay={1.4} tone="ai" />
      <Arrow points={[top('lambda'), bottom('rds')]} label="SQL" labelAt={[NODES.rds.x + W / 2 + 18, 154]} delay={2.5} />
      <Arrow points={[top('events'), bottom('lambda')]} label="cron" labelAt={[NODES.events.x + W / 2 + 20, 274]} delay={2.0} />
      <Arrow points={[[NODES.lambda.x, 225], [765, 225], [765, 329], [NODES.logs.x + W + 2, 329]]} delay={2.6} />
      <Arrow points={[right('github'), left('ecr')]} delay={0.2} tone="ship" />
      <Arrow points={[top('ecr'), [NODES.ecr.x + W / 2, 150], [NODES.ecs.x + 20, 150], bottom('ecs', 20)]} label="rolling deploy" labelAt={[450, 143]} delay={0.8} travel={1.1} tone="ship" />

      {Object.keys(NODES).map((id) => (
        <Node key={id} id={id} />
      ))}
    </svg>
  );
}

const HIGHLIGHTS = [
  ['Real-time across containers', 'A Postgres trigger NOTIFYs on every change; each Fargate task LISTENs and streams it over SSE. Scales out with no Redis or message broker.'],
  ['Safe concurrent editing', 'Every task has a version. A stale save gets 409 Conflict instead of silently overwriting someone else’s change.'],
  ['AI with guardrails', 'Claude on Amazon Bedrock via the task’s IAM role: no API keys, user text passed as data, per-visitor rate limit, and a rule-based fallback.'],
  ['Zero-downtime deploys', 'Migrations run at startup under an advisory lock; ECS rolls new tasks in only after the ALB health check passes.'],
  ['Audit trail', 'Every create, move, edit and comment is logged with who and when, and soft delete makes Undo possible.'],
  ['Tested on real Postgres', 'Integration tests run against PostgreSQL in CI on every pull request; main only deploys when they pass.'],
];

const STACK = ['React 19', 'Vite', 'dnd-kit', 'Node.js 20', 'Express 5', 'PostgreSQL 16', 'ECS Fargate', 'ALB', 'RDS', 'Lambda', 'EventBridge', 'Bedrock', 'Secrets Manager', 'CloudWatch', 'ECR', 'GitHub Actions', 'Vercel', 'Docker'];

const TRY = [
  ['Drag a card', 'between columns, or onto another day in the Calendar view.'],
  ['Open the site in two tabs', 'and make a change: the other tab updates instantly.'],
  ['Open any task and click Suggest subtasks', 'to have Claude break it down.'],
  ['Click Standup', 'for an AI-written daily update you can paste into Slack.'],
  ['Press Ctrl+K', 'to search tasks and run commands from the keyboard.'],
];

export default function About({ onNavigate }) {
  const [meta, setMeta] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    const load = () =>
      api
        .getMeta()
        .then((m) => !cancelled && (setMeta(m), setError('')))
        .catch((err) => !cancelled && setError(err.message));
    load();
    const timer = setInterval(load, 10000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, []);

  const stats = meta
    ? [
        ['Region', meta.region],
        ['Serving container', meta.container.slice(0, 18), 'Refresh to see the load balancer pick a task'],
        ['Uptime', formatUptime(meta.uptimeSeconds)],
        ['Database', `${meta.database.engine} ${meta.database.version}`],
        ['DB round trip', `${meta.database.latencyMs} ms`],
        ['Changes in 24h', meta.counts.changes24h],
        ['Watching live', `${meta.liveClients} ${meta.liveClients === 1 ? 'browser' : 'browsers'}`],
        ['AI model', meta.ai.enabled ? meta.ai.model.replace(/^(eu|us|global)\.anthropic\./, '').replace(/-\d{8}-v\d:\d$/, '') : 'Not enabled'],
        ['Release', String(meta.version).slice(0, 7)],
        ['Last Lambda run', meta.lastLambdaRun ? new Date(meta.lastLambdaRun).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '–'],
      ]
    : [];

  return (
    <div className="about">
      <section className="about-hero">
        <span className="eyebrow">Portfolio project · Sumayya Shahul</span>
        <h1>A real-time project tracker, built to production standards on AWS.</h1>
        <p>
          Team Task Tracker is a full-stack Kanban, calendar and analytics app with an AI assistant. It runs on ECS Fargate behind a load balancer, keeps every
          open browser in sync in real time, and deploys automatically from GitHub with tests on real PostgreSQL.
        </p>
        <div className="about-actions">
          <button type="button" className="btn btn-primary" onClick={() => onNavigate({ view: 'board', project: '' })}>
            Open the board
          </button>
          <a className="btn btn-secondary" href={REPO} target="_blank" rel="noreferrer">
            <GithubIcon /> Source on GitHub
          </a>
        </div>
      </section>

      <section className="panel">
        <header className="panel-header">
          <h2>Live system status</h2>
          <span className="subtitle">
            <span className="pulse-dot" /> Read from the running API every 10 seconds
          </span>
        </header>
        {error && <p className="form-error">{error}</p>}
        <div className="live-stats">
          {meta
            ? stats.map(([label, value, hint]) => (
                <div key={label} className="live-stat" title={hint}>
                  <span>{label}</span>
                  <strong>{value}</strong>
                </div>
              ))
            : Array.from({ length: 10 }, (_, i) => <div key={i} className="live-stat skeleton-stat" />)}
        </div>
      </section>

      <section className="panel">
        <header className="panel-header">
          <h2>Architecture</h2>
          <span className="subtitle">Everything below is running right now</span>
        </header>
        <div className="arch-scroll">
          <ArchitectureDiagram />
        </div>
      </section>

      <section>
        <h2 className="section-title">Engineering highlights</h2>
        <div className="highlights">
          {HIGHLIGHTS.map(([title, text]) => (
            <article key={title} className="highlight">
              <ArrowUpRightIcon className="corner-arrow" />
              <h3>{title}</h3>
              <p>{text}</p>
            </article>
          ))}
        </div>
      </section>

      <div className="about-split">
        <section className="panel">
          <header className="panel-header">
            <h2 className="title-with-icon">
              <SparkleIcon className="ai-icon" /> Things to try
            </h2>
          </header>
          <ol className="try-list">
            {TRY.map(([strong, rest]) => (
              <li key={strong}>
                <strong>{strong}</strong> {rest}
              </li>
            ))}
          </ol>
        </section>
        <section className="panel">
          <header className="panel-header">
            <h2>Tech stack</h2>
          </header>
          <div className="stack">
            {STACK.map((s) => (
              <span key={s} className="stack-chip">
                {s}
              </span>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
