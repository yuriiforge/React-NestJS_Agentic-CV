import pg from 'pg';
import { TEST_DATABASE_URL } from './test-env.js';

/**
 * Runs once before the e2e suite: fail with a clear message, instead of a
 * wall of connection errors, when the test database isn't running.
 */
export default async function globalSetup(): Promise<void> {
  const url = TEST_DATABASE_URL;
  const client = new pg.Client({
    connectionString: url,
    connectionTimeoutMillis: 3000,
  });
  try {
    await client.connect();
    await client.query('SELECT 1');
  } catch (error) {
    // A refused connection is an AggregateError with an empty message; use its code.
    const code = (error as { code?: string }).code;
    const reason =
      (error instanceof Error && error.message) || code || String(error);
    throw new Error(
      `Test database not reachable at ${url.replace(/:[^:@/]+@/, ':***@')} (${reason}).\n` +
        'Start it from the repo root with: npm run db:test',
    );
  } finally {
    await client.end().catch(() => undefined);
  }
}
