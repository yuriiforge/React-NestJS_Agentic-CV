# Hiring Helper

A practice project for building AI agents: job positions, candidate applications submitted through a fixed form, and an AI screening agent that assesses each candidate's fit for a position.

- `backend/`: NestJS 12 (ESM, Vitest, Zod validation), served at `http://localhost:3000/api`
- `frontend/`: React with Vite and TypeScript, served at `http://localhost:5173`. It proxies `/api` to the backend.

## Run

```bash
npm run install:all     # first time only
npm run dev:backend     # terminal 1
npm run dev:frontend    # terminal 2
```

Open http://localhost:5173. The page should say "Connected to hiring-helper-api".

Tests: `npm test` (backend unit tests), `npm run test:e2e --prefix backend`.

## Roadmap (one commit per feature)

1. [x] **Init app**: backend and frontend skeletons, health endpoint, dev proxy
2. [ ] **Positions**: create and list job positions (must-have and nice-to-have requirements, minimum years)
3. [ ] **Applications**: a predefined CV form (skills, experience, education, cover letter) and storage
4. [ ] **Screening agent**: a hand-written Claude tool-use loop that evaluates one application against its position and returns a structured verdict with evidence
5. [ ] **Batch screening**: run the agent in a loop over all applications for a position and show results in a ranked table
6. [ ] **Agent trace view**: show each step, tool call, token usage and cost in the UI
7. [ ] **Eval harness**: labeled sample candidates, `npm run eval`, accuracy, cost and latency per run
8. [ ] **Fairness guardrails**: hide name, email and location from the agent, keep a human decision step, write an audit log
