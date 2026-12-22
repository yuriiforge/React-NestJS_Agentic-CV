import { defineConfig } from 'vitest/config';
import { e2eEnv } from './test/test-env.js';

// e2e tests boot the real app against the disposable test database
// (`npm run db:test` from the repo root starts it on port 5433).
export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    globalSetup: ['./test/global-setup.ts'],
    env: { ...e2eEnv },
    // All test files share one database: run them one after another.
    fileParallelism: false,
  },
});
