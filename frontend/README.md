# Hiring Helper: frontend

The recruiter UI: React 19, Vite, TypeScript, TanStack Query and React Router. How to run the whole app is in the [main README](../README.md).

In development, `npm run dev` serves it at http://localhost:5173 and forwards `/api` to the backend on port 3000. In production the API serves the built files (`npm run build`, then `dist/`), so the browser always talks to one origin.

## Layout

| Path | What's in it |
|---|---|
| `src/api/` | `client.ts` (every request, errors, the access key), `hooks.ts` (queries and mutations), `types.ts` (API responses) |
| `src/pages/` | One component per route (`main.tsx` lists them) |
| `src/components/` | Layout, the access-key gate, the evaluation view with the agent trace, the audit timeline, form fields and small UI pieces |
| `src/format.ts` | Labels and number, date and money formatting |
| `src/index.css` | All styles, with light and dark themes |
| `src/test/` | Test setup, a fake API (`fakeApi`) and fixtures |

## Commands

```bash
npm run dev     # dev server with hot reload
npm test        # Vitest + Testing Library in jsdom
npm run lint    # oxlint
npm run build   # type-check, then build into dist/
```
