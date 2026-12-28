# Hiring Helper: backend

The NestJS 12 API (ESM, Zod validation, TypeORM on Postgres 18, Vitest). How to run, configure, test and deploy the whole app is in the [main README](../README.md); how the AI screening works is in [docs/how-the-ai-works.md](../docs/how-the-ai-works.md).

## Layout

| Folder | What's in it |
|---|---|
| `src/positions`, `src/applications` | Job positions and the fixed CV form |
| `src/evaluations` | The two evaluators (single call, agent with tools), the prompt, contact-detail redaction |
| `src/screening` | Batch "Screen all" runs and the ranking |
| `src/decisions`, `src/audit` | A recruiter's advance/reject decisions, and the audit log |
| `src/llm` | The Claude client (`LlmService`), prices, the demo-mode switch |
| `src/security` | The access key and rate limits of a deployment |
| `src/evals` | `npm run eval`: the labeled cases, grading, report, and the keyword-rule mock |
| `src/config` | Every environment variable, validated at startup (`env.schema.ts`) |
| `src/database` | TypeORM options, migrations, seed data |
| `test/` | e2e tests against the disposable test database |

## Commands

Run from this folder, or from the repo root with `--prefix backend`.

```bash
npm run start:dev      # watch mode on the host (needs .env and Postgres)
npm test               # unit tests
npm run test:e2e       # e2e tests (start the test database first: npm run db:test in the root)
npm run lint           # oxlint, type-aware
npm run build          # compile to dist/
npm run seed           # sample positions and candidates
npm run llm:smoke      # one tiny real Claude request (needs a key)
npm run eval           # measure the evaluators (costs money; add -- --mock for free)
```

Migrations: see "Database migrations" in the main README.

Project conventions for coding agents are in [AGENTS.md](AGENTS.md).
