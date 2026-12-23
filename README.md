# Hiring Helper

A practice project for building AI agents: job positions, candidate applications submitted through a fixed form, and an AI screening agent that assesses each candidate's fit for a position.

- `backend/`: NestJS 12 (ESM, Vitest, Zod validation), served at `http://localhost:3000/api`. Runs in Docker next to Postgres 18.
- `frontend/`: React with Vite and TypeScript, served at `http://localhost:5173`. It proxies `/api` to the backend.

## Run

Requires Node 26 and Docker Desktop.

```bash
npm run install:all     # first time only (local node_modules for the editor, tests and frontend)
npm run dev             # terminal 1: Postgres + API in Docker, hot reload on edits in backend/src
npm run dev:frontend    # terminal 2: React dev server
```

Open http://localhost:5173. The page should say "Connected to hiring-helper-api".

| Command | What it does |
|---|---|
| `npm run dev` | `docker compose up --watch`: starts `db` and `api`, syncs `backend/src` into the container, rebuilds the image when `package.json` changes |
| `npm run dev:down` | Stops all containers. Database data is kept in the `hiring-helper_db-data` volume (`docker compose down -v` deletes it). |
| `npm run db:test` | Starts a throwaway Postgres for e2e tests on port 5433. Its data lives in memory. |
| `npm run seed` | Loads sample data into the running API's database: 3 positions and 11 candidates (see `backend/src/database/seed/seed-data.ts`). Skips if positions already exist. |
| `npm run seed:reset` | Deletes all positions and applications, then seeds again. Refuses when `NODE_ENV=production`. |
| `npm run docker:prod` | Builds the production image (compiled JS only, non-root user, health check) |
| `npm run dev:backend` | Runs the API on the host without Docker. It needs Postgres (`docker compose up -d db`) and `backend/.env` copied from `.env.example`. |

| Service | Host port | Connection |
|---|---|---|
| API | 3000 | http://localhost:3000/api/health |
| Postgres (dev) | 5432 | `postgres://hiring:hiring@localhost:5432/hiring` |
| Postgres (test) | 5433 | `postgres://hiring:hiring@localhost:5433/hiring_test` |

The credentials are for local development only. To override them, set `POSTGRES_USER`, `POSTGRES_PASSWORD` and `POSTGRES_DB` in a root `.env` file. Backend settings go in `backend/.env` (see `backend/.env.example`). Compose passes that file to the API container at runtime, and it is never copied into an image.

## Claude (Anthropic API)

The screening features call Claude through `LlmService` (`backend/src/llm/`). The app and every test run without credentials; you only need them for real AI calls.

1. Get credentials. The easiest way on your own machine is `ant auth login` (a browser sign-in to a Claude Console account, no key to copy). The alternative is an API key from the Console. **Inside Docker you need the key**, because the container can't see the host's sign-in.
2. Put the key in `backend/.env` as `ANTHROPIC_API_KEY=...` (copy `backend/.env.example` first). The file is git-ignored and never copied into an image.
3. Check it: `npm run llm:smoke` (inside the running API container), or `npm run llm:smoke --prefix backend` (on the host). This sends one tiny request (a fraction of a cent) and prints the model, tokens, cost and latency.

Settings in `backend/.env`: `ANTHROPIC_MODEL` (default `claude-opus-5-5`), `ANTHROPIC_EFFORT` (`low` to `max`, default `medium`), `ANTHROPIC_FALLBACKS` (server-side fallback when the model declines a request, default on), `ANTHROPIC_TIMEOUT_MS`, `ANTHROPIC_MAX_RETRIES`. The screening agent's limits for one evaluation: `AGENT_MAX_STEPS` (default 10 model turns) and `AGENT_MAX_COST_USD` (default 1). Batch screening: `SCREENING_CONCURRENCY` (default 3) and `SCREENING_MAX_COST_USD` (default 10 per run).

Screening runs live in the API process (one API instance is assumed). On shutdown (`docker compose stop`) a run finishes the evaluations in flight and skips the rest; a run cut off by a crash is marked `interrupted` when the API starts again. Either way, start a new run to pick up the applications it didn't evaluate.

## API

| Method | Path | Notes |
|---|---|---|
| `GET` | `/api/health` | 200 when the API and database are up, 503 otherwise |
| `POST` | `/api/positions` | Body: `title`, `description`, `mustHave[]` (1 to 20), optional `niceToHave[]`, `minYearsExperience`, `location`. Requirements must be unique across both lists. |
| `GET` | `/api/positions` | `?status=open\|closed&limit=20&offset=0`, newest first. Returns `{ items, total, limit, offset }`. |
| `GET` | `/api/positions/:id` | 404 for an unknown id, 400 for an id that isn't a uuid |
| `POST` | `/api/positions/:id/applications` | The CV form: `fullName`, `email`, `totalYearsExperience`, `skills[]` (1 to 50, unique), optional `phone`, `location`, `experience[]` (`title`, `company`, `startDate` as `YYYY-MM`, `endDate` as `YYYY-MM` or `null` for a current job, `description`), `education[]`, `coverLetter`, `links[]` (http/https, up to 5). 404 for an unknown position, 409 if it's closed or this email already applied. |
| `GET` | `/api/positions/:id/applications` | Candidate summaries for the position (`currentTitle`, skills, years), newest first, `?limit&offset` |
| `GET` | `/api/applications/:id` | The full application |
| `POST` | `/api/applications/:id/evaluations` | Screens the application with Claude (needs credentials) and stores the result: `verdict` (`strong_fit`, `possible_fit`, `not_fit`), `score` (0 to 100), `requirements[]` (`status` and `evidence` for each), `concerns[]`, `interviewQuestions[]`, `summary`, plus `model`, `usage`, `costUsd`, `durationMs`, `steps` and `trace`. Optional body `{ "evaluator": "single-call-v1" \| "agent-v1" }`, default `single-call-v1`. 502 if Claude's answer is unusable, it declines, or the agent hits its step or cost limit; 503 if Claude isn't configured or is rate limited. |
| `GET` | `/api/applications/:id/evaluations` | Every evaluation of the application, newest first (without traces) |
| `POST` | `/api/positions/:id/screen` | Batch screening, answered at once with 202 while it runs in the background (`SCREENING_CONCURRENCY` evaluations at a time). Optional body: `evaluator`, `rescreen` (default `false`: only applications this evaluator hasn't evaluated), `maxCostUsd` (default `SCREENING_MAX_COST_USD`). 409 if a run is already in progress for the position. |
| `GET` | `/api/screening-runs/:id` | Progress: `status` (`running`, `completed`, `budget_exceeded`, `failed`, `interrupted`), `counts`, `costUsd`, and each application's `status`, `verdict`, `score` or `error` |
| `GET` | `/api/positions/:id/screening-runs` | The position's runs, newest first |
| `GET` | `/api/positions/:id/ranking` | Candidates by their latest score, `?evaluator=single-call-v1\|agent-v1`. Not yet evaluated come last, with `rank: null`. |
| `GET` | `/api/evaluations/:id` | One evaluation with the agent's trace: each turn's tool calls, inputs, outputs, tokens, cost and latency |

Validation errors are 400 responses whose `message` lists every problem, each prefixed with the field name: `"title: Too small: ..."`.

## Tests

```bash
npm test                              # backend unit tests (no database needed)
npm run db:test                       # start the disposable test database (port 5433)
npm run test:e2e --prefix backend     # boots the real app against it
```

## Database migrations

TypeORM with `synchronize` off: every schema change is a migration that you review and commit. By default, pending migrations run when the app starts (`DB_RUN_MIGRATIONS=true`).

Run these from `backend/`. On the host, they use `DATABASE_URL` from `backend/.env`.

| Command | What it does |
|---|---|
| `npm run migration:generate -- src/database/migrations/AddPositions` | Builds, compares the entities with the database, and writes the SQL diff as a new migration |
| `npm run migration:create -- src/database/migrations/Backfill` | Creates an empty migration to fill in by hand |
| `npm run migration:run` / `migration:revert` / `migration:show` | Applies pending migrations, undoes the last one, lists their status |

After you generate or create a migration, **register it in `src/database/migrations/index.ts`**. A unit test fails if you forget. Read the generated SQL before you commit it.

Inside the running API container, `dist/` is already kept up to date by watch mode, so skip the build: `docker compose exec api npm run typeorm -- migration:show`.

## Roadmap (one commit per milestone)

Each milestone is small enough for one commit and ends with passing tests.

### Phase 0: Setup
- [x] **M0 Init app**: backend and frontend skeletons, health endpoint, dev proxy

### Phase 1: Backend foundation (no AI yet)
- [x] **B1 Config**: `@nestjs/config`, `.env.example`, env validated with Zod at startup (the app fails fast on bad config)
- [x] **B2 Docker**: Compose with Postgres 18 and the API (dev target with hot reload through Compose watch), a disposable test database, a multi-stage production image
- [x] **B3 TypeORM**: `@nestjs/typeorm` connected through `DATABASE_URL` (validated in the env schema), migrations only (`synchronize` off), npm scripts for migrations, e2e tests against the test database
- [x] **B4 Positions API**: `POST/GET /api/positions`, `GET /api/positions/:id` (title, description, must-have and nice-to-have requirements, minimum years), with unit and e2e tests
- [x] **B5 Applications API**: the predefined CV form schema (skills, experience entries, education, cover letter), `POST /api/positions/:id/applications`, list and detail endpoints, validation tests
- [x] **B6 Seed data**: `npm run seed` loads 2 to 3 positions and about 10 sample applications, so later milestones have data to work with

### Phase 2: AI screening (backend)
- [x] **B7 Claude client**: an `LlmModule` wrapping the Anthropic SDK (model, effort and API key from config), a smoke-test script, and a mock for tests
- [x] **B8 Evaluator v1 (baseline)**: one structured-output call that returns a verdict (`strong_fit`, `possible_fit` or `not_fit`), a score, an assessment of each requirement with evidence, concerns and interview questions. `POST /api/applications/:id/evaluations`; every run is stored. The model never sees contact details (name, email, phone, location).
- [x] **B9 Evaluator v2 (agent)**: a hand-written tool-use loop with `search_cv`, `calculate_experience` and `submit_evaluation`, a step limit and a cost budget (`AGENT_MAX_STEPS`, `AGENT_MAX_COST_USD`). Each step is saved as a trace. Run it with `{ "evaluator": "agent-v1" }`.
- [x] **B10 Batch screening**: `POST /api/positions/:id/screen` runs the evaluator in a loop over pending applications (limited concurrency, a status for each application, a cost budget, one run per position at a time). `GET /api/positions/:id/ranking` returns candidates ranked by score.
- [ ] **B11 Eval harness**: labeled sample candidates, `npm run eval`, and a report of accuracy, cost and latency, comparing v1 and v2
- [ ] **B12 Guardrails**: a test that no evaluator sends contact details to the model, a human decision endpoint (advance or reject), and an audit log

### Phase 3: Frontend
- [ ] **F1 Positions**: list, create form, detail page
- [ ] **F2 Application form**: the public "apply to this position" form
- [ ] **F3 Screening dashboard**: a "Screen all" button, a live status for each application, a ranked table
- [ ] **F4 Evaluation detail**: the verdict, evidence for each requirement, and the agent's trace as a timeline (tools, tokens, cost)
- [ ] **F5 Human decision**: advance and reject buttons, decision history

### Later (optional)
- Frontend in Docker, a BullMQ queue (with Redis) for screening jobs, PDF CV upload with extraction, authentication, CI that builds the image and runs the tests
