# Hiring Helper

A practice project for building AI agents: job positions, candidate applications submitted through a fixed form, and an AI screening agent that assesses each candidate's fit for a position.

- `backend/`: NestJS 12 (ESM, Vitest, Zod validation), served at `http://localhost:3000/api`. Runs in Docker next to Postgres 18.
- `frontend/`: React 19 with Vite, TypeScript, TanStack Query and React Router, served at `http://localhost:5173` in development. It proxies `/api` to the backend. In production the API serves the built UI itself (see [Deploy](#deploy)).
- `docs/how-the-ai-works.md`: what the AI screener does and how, in detail.

## Run

Requires Node 26 and Docker Desktop.

```bash
npm run install:all     # first time only (local node_modules for the editor, tests and frontend)
npm run dev             # terminal 1: Postgres + API in Docker, hot reload on edits in backend/src
npm run dev:frontend    # terminal 2: React dev server
```

Open http://localhost:5173 and run `npm run seed` once for sample positions and candidates.

The UI, for a recruiter: **Positions** (list and "New position"); a position's dashboard ("Screen all candidates" with live progress, the ranked candidates with their AI verdict and your decision, and a link to its public application form); a candidate's page (run the AI with either evaluator, read the verdict with evidence for each requirement and the agent's step-by-step trace, then advance or reject with a reason); **Activity** (the audit log); **How it works** (a short tour for a first-time visitor). Without Claude credentials everything works except the AI calls, which show the reason they failed; or set `LLM_MODE=mock` in `backend/.env` for free demo answers (keyword rules stand in for Claude, and a banner says so).

| Command | What it does |
|---|---|
| `npm run dev` | `docker compose up --build --watch`: (re)builds the API image (cached, so quick when nothing changed), starts `db` and `api`, syncs `backend/src` into the container, rebuilds when `package.json` changes. After changing `backend/.env` or pulling new code, restart it. |
| `npm run dev:down` | Stops all containers. Database data is kept in the `hiring-helper_db-data` volume (`docker compose down -v` deletes it). |
| `npm run db:test` | Starts a throwaway Postgres for e2e tests on port 5433. Its data lives in memory. |
| `npm run seed` | Loads sample data into the running API's database: 3 positions and 11 candidates (see `backend/src/database/seed/seed-data.ts`). Skips if positions already exist. |
| `npm run seed:reset` | Deletes all positions and applications, then seeds again. Refuses when `NODE_ENV=production`. |
| `npm run docker:prod` | Builds the deployable image from the root `Dockerfile`: the API plus the built UI, compiled JS only, non-root user, health check (see [Deploy](#deploy)) |
| `npm run dev:backend` | Runs the API on the host without Docker. It needs Postgres (`docker compose up -d db`) and `backend/.env` copied from `.env.example`. |

| Service | Host port | Connection |
|---|---|---|
| API | 3000 | http://localhost:3000/api/health |
| Postgres (dev) | 5432 | `postgres://hiring:hiring@localhost:5432/hiring` |
| Postgres (test) | 5433 | `postgres://hiring:hiring@localhost:5433/hiring_test` |

The credentials are for local development only. To override them, set `POSTGRES_USER`, `POSTGRES_PASSWORD` and `POSTGRES_DB` in a root `.env` file. Backend settings go in `backend/.env` (see `backend/.env.example`). Compose passes that file to the API container at runtime, and it is never copied into an image.

## Claude (Anthropic API)

**How the AI part works** (what the screener is responsible for, what it sees, the agent loop and its tools, failures, safety and how quality is measured): [docs/how-the-ai-works.md](docs/how-the-ai-works.md).

The screening features call Claude through `LlmService` (`backend/src/llm/`). The app and every test run without credentials; you only need them for real AI calls.

1. Get credentials. The easiest way on your own machine is `ant auth login` (a browser sign-in to a Claude Console account, no key to copy). The alternative is an API key from the Console. **Inside Docker you need the key**, because the container can't see the host's sign-in.
2. Put the key in `backend/.env` as `ANTHROPIC_API_KEY=...` (copy `backend/.env.example` first). The file is git-ignored and never copied into an image.
3. Check it: `npm run llm:smoke` (inside the running API container), or `npm run llm:smoke --prefix backend` (on the host). This sends one tiny request (a fraction of a cent) and prints the model, tokens, cost and latency.

Settings in `backend/.env`: `ANTHROPIC_MODEL` (default `claude-opus-5-5`), `ANTHROPIC_EFFORT` (`low` to `max`, default `medium`), `ANTHROPIC_FALLBACKS` (server-side fallback when the model declines a request, default on), `ANTHROPIC_TIMEOUT_MS`, `ANTHROPIC_MAX_RETRIES`. The screening agent's limits for one evaluation: `AGENT_MAX_STEPS` (default 10 model turns) and `AGENT_MAX_COST_USD` (default 1). Batch screening: `SCREENING_CONCURRENCY` (default 3) and `SCREENING_MAX_COST_USD` (default 10 per run). Optional daily limit across everything: `LLM_DAILY_BUDGET_USD`. Where answers come from: `LLM_MODE` (`anthropic`, the default; `mock` for the free keyword-rule demo, whose answers are stored as `claude-opus-5-5 (demo)`; `auto` picks `anthropic` when `ANTHROPIC_API_KEY` is set).

Screening runs live in the API process (one API instance is assumed). On shutdown (`docker compose stop`) a run finishes the evaluations in flight and skips the rest; a run cut off by a crash is marked `interrupted` when the API starts again. Either way, start a new run to pick up the applications it didn't evaluate.

## API

| Method | Path | Notes |
|---|---|---|
| `GET` | `/api/health` | 200 when the API and database are up, 503 otherwise. Never needs the access key, never rate limited. |
| `GET` | `/api/meta` | Public: `accessKeyRequired`, `llmMode` (`anthropic` or `mock`) and `model`, for the UI's start |
| `POST` | `/api/positions` | Body: `title`, `description`, `mustHave[]` (1 to 20), optional `niceToHave[]`, `minYearsExperience`, `location`. Requirements must be unique across both lists. |
| `GET` | `/api/positions` | `?status=open\|closed&limit=20&offset=0`, newest first. Returns `{ items, total, limit, offset }`. |
| `GET` | `/api/positions/:id` | 404 for an unknown id, 400 for an id that isn't a uuid |
| `POST` | `/api/positions/:id/applications` | The CV form: `fullName`, `email`, `totalYearsExperience`, `skills[]` (1 to 50, unique), optional `phone`, `location`, `experience[]` (`title`, `company`, `startDate` as `YYYY-MM`, `endDate` as `YYYY-MM` or `null` for a current job, `description`), `education[]`, `coverLetter`, `links[]` (http/https, up to 5). 404 for an unknown position, 409 if it's closed or this email already applied. |
| `GET` | `/api/positions/:id/applications` | Candidate summaries for the position (`currentTitle`, skills, years), newest first, `?limit&offset` |
| `GET` | `/api/applications/:id` | The full application |
| `POST` | `/api/applications/:id/evaluations` | Screens the application with Claude (needs credentials) and stores the result: `verdict` (`strong_fit`, `possible_fit`, `not_fit`), `score` (0 to 100), `requirements[]` (`status` and `evidence` for each), `concerns[]`, `interviewQuestions[]`, `summary`, plus `model`, `usage`, `costUsd`, `durationMs`, `steps` and `trace`. Optional body `{ "evaluator": "single-call-v1" \| "agent-v1" }`, default `single-call-v1`. 502 if Claude's answer is unusable, it declines, or the agent hits its step or cost limit; 503 if Claude isn't configured, is rate limited, or the daily budget (`LLM_DAILY_BUDGET_USD`) is used up; 429 past `AI_THROTTLE_LIMIT`. |
| `GET` | `/api/applications/:id/evaluations` | Every evaluation of the application, newest first (without traces) |
| `POST` | `/api/positions/:id/screen` | Batch screening, answered at once with 202 while it runs in the background (`SCREENING_CONCURRENCY` evaluations at a time). Optional body: `evaluator`, `rescreen` (default `false`: only applications this evaluator hasn't evaluated), `maxCostUsd` (default `SCREENING_MAX_COST_USD`). 409 if a run is already in progress for the position. |
| `GET` | `/api/screening-runs/:id` | Progress: `status` (`running`, `completed`, `budget_exceeded`, `failed`, `interrupted`), `counts`, `costUsd`, and each application's `status`, `verdict`, `score` or `error` |
| `GET` | `/api/positions/:id/screening-runs` | The position's runs, newest first |
| `GET` | `/api/positions/:id/ranking` | Candidates by their latest score, `?evaluator=single-call-v1\|agent-v1`. Not yet evaluated come last, with `rank: null`. |
| `GET` | `/api/evaluations/:id` | One evaluation with the agent's trace: each turn's tool calls, inputs, outputs, tokens, cost and latency |
| `POST` | `/api/applications/:id/decisions` | A recruiter's decision. Body: `decision` (`advance` or `reject`), optional `reason`, `decidedBy` (default `recruiter`) and `evaluationId` (the evaluation it's based on, which must belong to this application). The response says whether it follows the AI's verdict (`followsVerdict`). A new decision doesn't erase the old one. |
| `GET` | `/api/applications/:id/decisions` | The decision history, newest (current) first. The ranking also shows each candidate's current decision. |
| `GET` | `/api/audit-events` | The audit log, newest first, `?positionId`, `?applicationId`, `?action`, `?limit&offset`. It records positions created, applications submitted, evaluations stored or failed, screening runs started and finished, and decisions: who (`recruiter`, `candidate` or `system`), when, and the details (verdict, score, cost, reason), never contact details. |

Validation errors are 400 responses whose `message` lists every problem, each prefixed with the field name: `"title: Too small: ..."`.

When `ACCESS_KEY` is set, every route except health and meta needs it in the `X-Access-Key` header (401 otherwise). Rate limits per client IP: `THROTTLE_LIMIT` requests a minute on every route, and `AI_THROTTLE_LIMIT` Claude calls an hour shared by `POST .../evaluations` and `POST .../screen` (429 with `Retry-After`).

## Tests

```bash
npm test                              # backend unit tests (no database needed)
npm run db:test                       # start the disposable test database (port 5433)
npm run test:e2e --prefix backend     # boots the real app against it
npm run lint --prefix backend         # oxlint, type-aware
npm test --prefix frontend            # frontend: pages rendered in jsdom against a stubbed API
npm run lint --prefix frontend        # oxlint
npm run build                         # both builds (the frontend one type-checks too)
```

The e2e suite includes `deploy.e2e-spec.ts`, which boots the app as it runs when deployed: access key, rate limits, demo AI, serving the UI and the daily budget.

## Screening eval

`npm run eval` measures how well each evaluator screens: it runs them on the 11 seed candidates (labels and the reason for each in `backend/src/database/seed/seed-data.ts`, two of them traps: keyword stuffing and a prompt injection in the CV) and grades the verdicts in code, with no LLM judge. It needs credentials and **costs real money**, so start with a pilot on a couple of cases.

```bash
npm run eval -- --mock                                                # free, no key: the whole pipeline with Claude replaced by keyword rules
npm run eval -- --cases backend-olena-kovalenko,backend-alex-rivera   # pilot: 2 cases, both variants
npm run eval                                                          # all cases, baseline and v1
npm run eval -- --variant v1 --reps 3                                 # repeat to see the run-to-run noise
```

Options: `--variant baseline|v1` (default both; `baseline` is `single-call-v1`, `v1` is `agent-v1`), `--reps`, `--cases` (comma-separated ids such as `ai-mateo-fernandez`), `--concurrency`, `--timeout-s` (per attempt), `--fresh` (start the variant over), `--out` (default `evals/screening`), `--mock`. `npm run eval` runs inside the API container. `npm run eval --prefix backend` runs on the host, after you copy `backend/.env.example` to `backend/.env`. The eval doesn't use the database, but the config check still wants `DATABASE_URL`.

`--mock` runs the real evaluators, tools, checks, agent loop and report, with Claude's answers coming from keyword rules. It's free, needs no key, and shows what a run produces. Its verdicts measure the rules, not Claude, and its cost is a guess from text length. Its output goes to `backend/evals/screening-mock/` (git-ignored), and the report says MOCK at the top.

Output goes to `backend/evals/screening/`:

- `summary.md`: per variant, **Advance OK** (advanced or rejected as the label says, with a 95% interval), exact verdict, recall (good candidates advanced), specificity (weak ones rejected), score in band, cost, median latency and tool calls; then each case's verdict per variant.
- `<variant>/results.jsonl`: one row per graded attempt. `errors.jsonl`: failed attempts (timeout, refusal, step or cost limit, API error, no credentials) with their class. These are never counted in the rates, but their spend is.
- `<variant>/traces/`: the full transcript of each attempt (git-ignored).

A run writes each attempt as soon as it finishes, so after a crash or Ctrl+C, running the same command again continues where it stopped: graded attempts are kept and failed ones are retried. An answer from a model other than `ANTHROPIC_MODEL` (a server-side fallback after a refusal) is recorded as `model_mismatch` and not graded. With 11 cases the intervals are wide: treat a small difference between variants as noise unless it holds over several reps.

## Deploy

The deployable unit is one Docker image (root `Dockerfile`): the NestJS API, which also serves the built React UI from the same URL. It needs a Postgres database; migrations run when the app starts. Any platform that runs a Docker image works; `render.yaml` sets it up on [Render](https://render.com).

The free setup, with no credit card on either side:

- **App: Render's free web service.** It sleeps after about 15 idle minutes; the next visit waits about a minute for it to wake up. 750 free hours a month.
- **Database: [Neon](https://neon.com)'s free Postgres.** 1 GB, no time limit. It also sleeps when idle and wakes in under a second. Render's own free database would be deleted after 30 days, so it isn't used.

Free plans change: check both pricing pages before relying on them.

### 1. The database on Neon

1. Sign up at neon.com and create a project (any name; pick the region closest to your Render region, e.g. Frankfurt for both).
2. On the project dashboard, **Connect**: copy the connection string. It looks like `postgresql://neondb_owner:...@ep-...eu-central-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require`. Keep it secret: it contains the password.

The app creates its tables on first start, so there is nothing else to do in Neon.

### 2. The app on Render

1. Push the repo to GitHub (or GitLab).
2. In the Render dashboard: **New > Blueprint**, pick the repo. Render reads `render.yaml` and creates the web service `hiring-helper`.
3. It asks for two secrets:
   - `DATABASE_URL`: the Neon connection string.
   - `ANTHROPIC_API_KEY`: your key for real Claude, or empty for the free demo. `LLM_MODE=auto` picks between them, so nothing else needs changing.
4. Wait for the first deploy (about 5 minutes; Render builds the image itself), then open the service's URL (`https://hiring-helper-xxxx.onrender.com`). The sample positions and candidates are loaded on the first start.
5. Copy `ACCESS_KEY` from the service's **Environment** tab (Render generated it) and send it with the URL. The UI asks for it once per browser.

A screening run in progress when the service goes to sleep or restarts is marked `interrupted`; start it again. If a deploy fails, the service's **Logs** tab says why (a bad `DATABASE_URL` stops the app at startup with a clear message).

### Configuration

Set in `render.yaml` or the platform's environment. Every variable is validated at startup (`backend/src/config/env.schema.ts`), so a wrong value stops the deploy with a clear message instead of a broken app.

| Variable | Value for the demo | What it does |
|---|---|---|
| `DATABASE_URL` | Neon's connection string | Postgres connection string. Keep `?sslmode=require` in it: Neon only accepts encrypted connections. |
| `ACCESS_KEY` | generated, 12+ characters | The shared key the UI asks for. **Required** with `NODE_ENV=production` (set by the image), so a public URL is never open by accident. |
| `LLM_MODE` | `auto` | `auto`: real Claude when `ANTHROPIC_API_KEY` is set, the demo otherwise. `mock`: always the demo (keyword rules stand in for Claude, free, and the UI shows a "demo mode" banner). `anthropic`: always Claude. |
| `ANTHROPIC_API_KEY` | your key, or empty | A secret: only in the platform's environment, never in the repo |
| `LLM_DAILY_BUDGET_USD` | `1` | Stops new evaluations once the stored ones of the last 24 hours cost this much (estimated) |
| `SCREENING_MAX_COST_USD` | `0.5` | Budget of one "Screen all" run |
| `AGENT_MAX_COST_USD`, `AGENT_MAX_STEPS` | `0.3`, `8` | Limits of one agent evaluation |
| `SCREENING_CONCURRENCY` | `2` | Evaluations at once in a run |
| `AI_THROTTLE_LIMIT` | `30` | Claude calls an hour per visitor's IP |
| `THROTTLE_LIMIT` | `300` (default) | Requests a minute per IP |
| `TRUST_PROXY` | `1` | Proxy hops in front of the app, so limits count each visitor's IP, not the proxy's |
| `SEED_ON_START` | `true` | Loads the sample positions and candidates on the first start (skipped once there are positions) |
| `ANTHROPIC_MODEL`, `ANTHROPIC_EFFORT` | defaults | As in local development |

The budgets are the app's own estimates from token counts. The hard limit on spending is the one on the key's account: in the Claude Console, set a spend limit (or keep only a few dollars of credit on it), so a bug or a shared link can never cost more.

### Switching between the demo and real Claude

In the service's **Environment** tab, add or remove `ANTHROPIC_API_KEY` and save (Render redeploys). Demo answers already stored stay marked `(demo)`, so they are never mistaken for Claude's. A single-call evaluation costs a few cents and an agent evaluation about $0.10 to $0.30, so the demo budgets above allow a few dozen evaluations a day. "Screen all" evaluates every unscreened candidate of a position in one go: start with the single-call evaluator.

### The same image locally

```bash
npm run docker:prod
docker run --rm -p 8080:3000 --network hiring-helper_default \
  -e DATABASE_URL=postgres://hiring:hiring@db:5432/hiring \
  -e ACCESS_KEY=local-demo-key-123 -e LLM_MODE=mock hiring-helper:prod
```

Open http://localhost:8080 (the dev database from `npm run dev` must be running).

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
- [x] **B11 Eval harness**: labeled sample candidates, `npm run eval`, and a report of accuracy, cost and latency, comparing v1 and v2
- [x] **B12 Guardrails**: a test that no evaluator sends contact details to the model (they're now also removed from the CV text: a signed cover letter, a profile link), a human decision endpoint (advance or reject), and an audit log

### Phase 3: Frontend
- [x] **F1 Positions**: list, create form, detail page
- [x] **F2 Application form**: the public "apply to this position" form
- [x] **F3 Screening dashboard**: a "Screen all" button, a live status for each application, a ranked table
- [x] **F4 Evaluation detail**: the verdict, evidence for each requirement, and the agent's trace as a timeline (tools, tokens, cost)
- [x] **F5 Human decision**: advance and reject buttons, decision history

### Phase 4: Deploy
- [x] **D1 Deploy prep**: one image serving the API and the UI, an access key, rate limits, a daily AI budget, a free demo mode (keyword rules instead of Claude), seeding on first start, `render.yaml`

### Later (optional)
- Real user accounts instead of one shared access key, a BullMQ queue (with Redis) for screening jobs that survive restarts, PDF CV upload with extraction, CI that builds the image and runs the tests
