/**
 * Environment for e2e tests, shared by vitest.config.e2e.ts (test workers)
 * and global-setup.ts (Vitest's main process, which doesn't get `test.env`).
 *
 * The test database is the disposable `db-test` service from compose.yaml
 * (`npm run db:test` from the repo root, port 5433).
 */
export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ??
  'postgres://hiring:hiring@localhost:5433/hiring_test';

export const e2eEnv = {
  NODE_ENV: 'test',
  DATABASE_URL: TEST_DATABASE_URL,
  DB_RUN_MIGRATIONS: 'true',
  DB_LOGGING: 'false',
  // Suites send many requests from one address; deploy.e2e-spec.ts tests the limits.
  THROTTLE_LIMIT: '1000000',
  AI_THROTTLE_LIMIT: '1000000',
} as const;
