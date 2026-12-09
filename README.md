# Team Task Tracker

A real-time Kanban board for small teams, built end to end on AWS: drag-and-drop planning, task detail with checklists and comments, a full audit trail, and a live analytics dashboard. Every change appears instantly for everyone viewing the board.

**Live demo:** https://team-task-tracker-phi.vercel.app

![Board](docs/screenshots/board.jpg)

## Features

**Board**
- Drag and drop cards between and within columns (mouse, touch and keyboard), with optimistic updates that roll back if the save fails
- Quick add with inline shortcuts: `Fix login bug #backend @Ahmed !high due:fri`
- Labels, priorities, due dates ("Due tomorrow", "Overdue · 3d"), checklist progress and comment counts on every card
- Search, status, priority, label, assignee and overdue filters, all kept in the URL so any view can be shared
- Delete with **Undo** (soft delete), CSV export, and a "WIP high" warning on the in-progress column

**Task detail**
- Inline editing of every field, a free-text description, a checklist, and comments
- An **activity timeline** of who changed what and when
- **Optimistic concurrency**: if two people edit the same task, the second save gets `409 Conflict` instead of silently overwriting

**Real time**
- Changes from any user, any API container, or the Lambda job are pushed to every open browser over **Server-Sent Events**
- Cards someone else changed are highlighted briefly; the status pill shows **Live**
- Falls back to polling automatically if the stream is unavailable

**Dashboard**
- KPIs: open, overdue, completed, average **cycle time** and **lead time**, and on-time delivery rate
- Created vs completed per day, workload by person, open tasks over time (from the Lambda's daily snapshots), overdue by priority and open work by label
- 7, 14 or 30-day ranges; every tile and label links back to a filtered board

**Experience**
- Command palette (`Ctrl/⌘ K`), keyboard shortcuts (`?`), dark mode, skeleton loading states, toasts, a responsive layout, and accessible drag and drop

| Task drawer | Dashboard |
| --- | --- |
| ![Task drawer](docs/screenshots/drawer.jpg) | ![Dashboard](docs/screenshots/dashboard.jpg) |
| **Command palette** | **Dark mode** |
| ![Command palette](docs/screenshots/palette.jpg) | ![Dark mode](docs/screenshots/dark.jpg) |

## Architecture

```mermaid
flowchart LR
  user([Browser]) -->|HTTPS| vercel[Vercel<br/>React SPA]
  vercel -->|/api/* rewrite| alb[Application<br/>Load Balancer]
  alb --> ecs[ECS Fargate<br/>Node.js / Express API]
  ecs -->|SQL + LISTEN/NOTIFY| rds[(Amazon RDS<br/>PostgreSQL)]
  ecs -.->|DATABASE_URL| sm[Secrets Manager]
  ecs -.->|JSON logs| cw[CloudWatch Logs]
  eb[EventBridge<br/>daily schedule] --> lambda[Lambda<br/>daily summary]
  lambda --> rds
  gh[GitHub Actions] -->|OIDC role| ecr[ECR]
  gh -->|deploy| ecs
  gh -->|update code| lambda
```

| Layer | Technology |
| --- | --- |
| Frontend | React 19, Vite, @dnd-kit, hand-built charts (no chart library) |
| API | Node.js 20, Express 5, `pg`, Helmet, rate limiting |
| Database | PostgreSQL 16 on Amazon RDS: triggers, `LISTEN/NOTIFY`, GIN index on labels |
| Compute | ECS Fargate behind an ALB; AWS Lambda for the scheduled job |
| Delivery | Vercel (frontend); GitHub Actions with OIDC → ECR → ECS (API) and Lambda |

### How live updates work

1. A trigger on `tasks`, `subtasks` and `comments` calls `pg_notify('task_events', …)` with the task id and who made the change. The API sets `app.actor` inside each transaction.
2. Each API container holds one connection that `LISTEN`s on that channel and forwards events to its browsers over `GET /api/events` (SSE, with a heartbeat every 20 seconds so the ALB doesn't close idle connections).
3. Browsers refetch what changed.

Because the events come from the database, every container behind the load balancer sees every change, so the API can scale horizontally without Redis or a message broker. Changes made by the Lambda or by a manual SQL fix show up live too.

### Design decisions

- **SSE instead of WebSockets.** Updates only flow from server to browser. SSE is plain HTTP, so it works through Vercel and the ALB, reconnects by itself, and needs no extra AWS service such as API Gateway WebSockets.
- **Fractional positions for ordering.** Cards have numeric positions with gaps, and a drop between two cards takes the midpoint. Reordering updates one row, not the whole column.
- **Soft delete.** A `deleted_at` timestamp makes Undo trivial and keeps the audit trail intact.
- **Migrations on startup with an advisory lock.** A new container applies pending migrations before it takes traffic, and `pg_advisory_lock` stops two containers migrating at once during a rolling deploy. If a migration fails, the container exits and ECS keeps the old version running.
- **No login yet.** Each user picks a display name, sent in an `X-Actor` header. Amazon Cognito is the planned replacement; only `actorMiddleware` in `server/src/lib.js` would change.

## API

| Method | Path | Description |
| --- | --- | --- |
| GET | `/api/tasks?status=&priority=&assignee=&label=&overdue=true&q=` | List tasks in board order |
| POST | `/api/tasks` | Create a task |
| GET | `/api/tasks/:id` | Task with checklist, comments and activity |
| PATCH | `/api/tasks/:id` | Update fields or move (`status`, `position`); send `version` for a conflict check |
| DELETE | `/api/tasks/:id` | Soft delete |
| POST | `/api/tasks/:id/restore` | Undo a delete |
| POST / PATCH / DELETE | `/api/tasks/:id/subtasks[/:subtaskId]` | Checklist items |
| POST / DELETE | `/api/tasks/:id/comments[/:commentId]` | Comments (authors can delete their own) |
| GET | `/api/analytics?days=14` | Dashboard metrics, aggregated in SQL |
| GET | `/api/labels` | Labels in use |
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
npm run migrate                           # apply db/migrations
npm run seed                              # optional demo data
npm run dev                               # API on http://localhost:8080

cd ../client
npm install
npm run dev                               # http://localhost:5173 (proxies /api to :8080)
```

Tests run against a real PostgreSQL database (`tasks_test`, created by docker compose):

```bash
cd server && npm test
```

## CI/CD

- **Pull requests** (`ci.yml`): API integration tests against PostgreSQL, frontend lint and build, and a Lambda syntax check.
- **Push to `main`** (`deploy-api.yml`): tests → Docker build → container smoke test → push to ECR tagged with the commit SHA → new ECS task definition → rolling deploy that waits for the service to become healthy.
- **Lambda** (`deploy-lambda.yml`): package and update the function code.
- Both deploy workflows authenticate to AWS through **GitHub OIDC**, so no access keys are stored in GitHub.

## Project structure

```
client/                 React app (Vercel)
  src/components/       Board, card, drawer, dashboard, palette, toasts
  src/hooks/            URL state, live events, hotkeys
  src/lib/              Date rules, quick-add parser, CSV, preferences
server/                 Express API (ECS Fargate)
  db/migrations/        Versioned SQL migrations
  src/routes/           tasks, analytics, summary
  src/events.js         LISTEN/NOTIFY → Server-Sent Events broker
  src/migrate.js        Migration runner with advisory lock
  test/                 Integration tests
lambda/                 Daily summary job (EventBridge → Lambda)
infra/                  IAM policies, ECS task definition, network config
```

## Roadmap

- Amazon Cognito sign-in, with roles from user-pool groups
- File attachments through S3 pre-signed URLs
- Daily summary email through Amazon SES
- Infrastructure as code (Terraform or CDK) for the whole stack
- Playwright end-to-end tests and CloudWatch alarms on the API's 5xx rate
