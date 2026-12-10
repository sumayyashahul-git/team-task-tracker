# Team Task Tracker

A real-time project tracker with an AI assistant, built end to end on AWS. Teams plan work across projects on a drag-and-drop board, a sortable table or a calendar; every change appears instantly in every open browser; and Claude on Amazon Bedrock breaks tasks down and writes the daily standup.

**Live demo:** https://team-task-tracker-phi.vercel.app · the demo data resets every night, so change anything you like.

![Board](docs/screenshots/board.jpg)

## Features

**Plan work your way**
- **Projects** with their own colour and key, so task IDs read like `WEB-12`, plus an "All tasks" view across projects
- **Board**: drag and drop between and within columns (mouse, touch or keyboard), with optimistic updates that roll back if a save fails
- **Table**: sortable columns and inline status and priority editing
- **Calendar**: a month view of due dates; drag a task to another day to reschedule it, or drop it on "No due date"
- **Quick add** shortcuts: `Fix login bug #backend @Ahmed !high due:fri`

**AI assistant (Claude Haiku 4.5 on Amazon Bedrock)**
- **Suggest subtasks**: Claude proposes a checklist for a task and you pick which ones to add
- **Write with AI**: drafts a description with a goal and acceptance criteria
- **Daily standup**: a Slack-ready update (highlights, in progress, risks, focus for today) built from live board data. It falls back to a rule-based report when AI is off, so it always works.

**Collaboration**
- **Live updates**: changes from any user, any API container, or the Lambda appear instantly, and cards someone else changed are highlighted
- **Task detail** with checklist, comments, and a full activity timeline
- **Optimistic concurrency**: if two people edit the same task, the second save gets `409 Conflict` instead of silently overwriting
- Delete with **Undo**, filters kept in the URL, CSV export, `Ctrl/⌘ K` command palette, keyboard shortcuts, dark mode

**Insights**
- KPIs (open, overdue, completed, average cycle and lead time, on-time delivery), created vs completed per day, workload by person, open tasks over time, a live activity feed, overdue by priority and work by label, for one project or all of them

**About page**
- An architecture diagram and live system status read from the running API: AWS region, which Fargate task served the request, uptime, database round trip, AI model and last Lambda run

| Table | Calendar |
| --- | --- |
| ![Table view](docs/screenshots/table.jpg) | ![Calendar view](docs/screenshots/calendar.jpg) |
| **AI: suggest subtasks** | **AI: daily standup** |
| ![AI subtask suggestions](docs/screenshots/ai.jpg) | ![AI standup](docs/screenshots/standup.jpg) |
| **Insights** | **Dark mode** |
| ![Insights](docs/screenshots/insights.jpg) | ![Dark mode](docs/screenshots/dark.jpg) |

## Architecture

```mermaid
flowchart LR
  user([Browser]) -->|HTTPS| vercel[Vercel<br/>React SPA]
  vercel -->|/api/* rewrite| alb[Application<br/>Load Balancer]
  alb --> ecs[ECS Fargate<br/>Node.js / Express API]
  ecs -->|SQL + LISTEN/NOTIFY| rds[(Amazon RDS<br/>PostgreSQL)]
  ecs -.->|live updates SSE| user
  ecs -->|Converse API, task IAM role| bedrock[Amazon Bedrock<br/>Claude Haiku 4.5]
  ecs -.->|DATABASE_URL| sm[Secrets Manager]
  ecs -.->|JSON logs| cw[CloudWatch Logs]
  eb[EventBridge] -->|daily summary| lambda[Lambda]
  eb -->|nightly demo reset| lambda
  lambda --> rds
  gh[GitHub Actions] --> ecr[ECR] --> ecs
  gh -->|update code| lambda
```

![About page](docs/screenshots/about.jpg)

| Layer | Technology |
| --- | --- |
| Frontend | React 19, Vite, @dnd-kit, hand-built charts and diagram (no UI or chart library) |
| API | Node.js 20, Express 5, `pg`, AWS SDK v3 (Bedrock Runtime), Helmet, rate limiting |
| Database | PostgreSQL 16 on Amazon RDS: triggers, `LISTEN/NOTIFY`, GIN index on labels |
| Compute | ECS Fargate behind an ALB; AWS Lambda on EventBridge schedules |
| AI | Amazon Bedrock Converse API, EU cross-Region inference profile for Claude Haiku 4.5 |
| Delivery | Vercel (frontend); GitHub Actions → ECR → ECS (API) and Lambda |

### How live updates work

1. A trigger on `tasks`, `subtasks`, `comments` and `projects` calls `pg_notify('task_events', …)` with the task, the project and who made the change. The API sets `app.actor` inside each transaction.
2. Each API container holds one connection that `LISTEN`s on that channel and forwards events over `GET /api/events` (Server-Sent Events, with a heartbeat every 20 seconds so the ALB doesn't close idle connections).
3. Browsers refetch what changed.

Because the events come from the database, every container behind the load balancer sees every change. The API scales horizontally without Redis, and changes made by the Lambda also show up live.

### Design decisions

- **AI behind the API, never in the browser.** The API calls Bedrock through the ECS task's IAM role, so there are no keys to leak. Task text is wrapped in tags and treated as data, each visitor gets a rate limit, and the model's output is parsed defensively (JSON array extraction, de-duplication, length limits). Standup falls back to a deterministic report.
- **SSE instead of WebSockets.** Updates only flow from server to browser. SSE is plain HTTP, works through Vercel and the ALB, reconnects by itself, and needs no extra AWS service.
- **Fractional positions.** A dropped card takes the midpoint of its neighbours, so reordering updates one row.
- **Soft delete and an activity log** make Undo trivial and keep a full audit trail.
- **Migrations on startup under an advisory lock.** A new container migrates before taking traffic. If a migration fails, the container exits and ECS keeps the old version running.
- **One demo dataset** (`server/db/demo-seed.mjs`), loaded automatically the first time the API starts in demo mode, by `npm run seed`, and by the Lambda's nightly reset. The reset only runs if `DEMO_RESET=true` is set on the function.
- **No login yet.** Users pick a display name, sent in an `X-Actor` header. Amazon Cognito is the planned replacement; only `actorMiddleware` would change.

## API

| Method | Path | Description |
| --- | --- | --- |
| GET | `/api/tasks?project=&status=&priority=&assignee=&label=&overdue=true&q=` | List tasks in board order |
| POST · GET · PATCH · DELETE | `/api/tasks[/:id]` | Create, read (with checklist, comments, activity), update or move (`version` for conflict checks), soft delete |
| POST | `/api/tasks/:id/restore` | Undo a delete |
| POST · PATCH · DELETE | `/api/tasks/:id/subtasks[/:subtaskId]`, `/api/tasks/:id/comments[/:commentId]` | Checklist and comments |
| GET · POST · PATCH · DELETE | `/api/projects[/:id]` | Projects with open, done and overdue counts; DELETE archives |
| GET | `/api/ai/status` | Whether AI is enabled, and which model |
| POST | `/api/ai/subtasks` · `/api/ai/description` · `/api/ai/standup` | AI assistant (rate limited) |
| GET | `/api/analytics?days=14&project=` | Dashboard metrics, aggregated in SQL |
| GET | `/api/activity?project=&limit=` | Recent changes across the team |
| GET | `/api/meta` | Version, region, container, uptime, database and AI status |
| GET | `/api/events` | Live change stream (Server-Sent Events) |
| GET | `/health` · `/api/health/db` | Load balancer check · database check |

Errors use the RFC 7807 problem-details shape (`title`, `status`, `errors[]`), and every response carries an `X-Request-Id` that also appears in the structured logs.

## Run locally

You need Node.js 22 and Docker.

```bash
docker compose up -d                      # PostgreSQL on localhost:5432

cd server
cp .env.example .env
npm install
npm run seed                              # migrate + load the demo projects and tasks
npm run dev                               # API on http://localhost:8080

cd ../client
npm install
npm run dev                               # http://localhost:5173 (proxies /api to :8080)
```

To try the AI features locally, sign in to AWS (`aws configure` or SSO) and add `BEDROCK_MODEL_ID=eu.anthropic.claude-haiku-4-5-20251001-v1:0` and `AWS_REGION=eu-north-1` to `server/.env`.

Tests run against a real PostgreSQL database (`tasks_test`, created by docker compose), with Bedrock replaced by a stub:

```bash
cd server && npm test
```

## Deploy

- **Pull requests** (`ci.yml`): API integration tests against PostgreSQL, frontend lint and build, Lambda syntax checks.
- **Push to `main`** (`deploy-api.yml`): tests → Docker build → container smoke test → push to ECR tagged with the commit SHA → new ECS task definition → rolling deploy that waits until the service is healthy.
- **Lambda** (`deploy-lambda.yml`): package and update the function code.
- **Turning on Bedrock and the nightly demo reset:** follow [docs/SETUP-AI-AND-DEMO.md](docs/SETUP-AI-AND-DEMO.md).

## Project structure

```
client/                 React app (Vercel)
  src/components/       Sidebar, board, table, calendar, drawer, insights, about, standup
  src/hooks/            URL state, live events, hotkeys
  src/lib/              Date rules, quick-add parser, CSV, preferences
server/                 Express API (ECS Fargate)
  db/migrations/        Versioned SQL migrations
  src/routes/           tasks, projects, ai, analytics, meta
  src/ai.js             Bedrock Converse wrapper
  src/events.js         LISTEN/NOTIFY → Server-Sent Events broker
  src/migrate.js        Migration runner with advisory lock
  test/                 Integration tests
lambda/                 Daily summary + demo reset (EventBridge → Lambda), shared demo dataset
infra/                  IAM policies, ECS task definition, network config
docs/                   Setup guide and screenshots
```

## Roadmap

- Amazon Cognito sign-in, with roles from user-pool groups
- File attachments through S3 pre-signed URLs
- Terraform for the whole stack
- Playwright end-to-end tests and CloudWatch alarms
