/**
 * `npm run seed` (and `npm run seed -- --reset`). Runs the compiled file:
 * node dist/database/seed/seed.cli.js [--reset]
 */
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../../app.module.js';
import { seedDatabase } from './seed.js';

async function main(): Promise<void> {
  const reset = process.argv.includes('--reset');
  if (reset && process.env.NODE_ENV === 'production') {
    throw new Error('Refusing to --reset a production database.');
  }

  // An application context: modules, config and the database, but no HTTP server.
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });
  try {
    const result = await seedDatabase(app, { reset });
    if (result.status === 'skipped') {
      console.log(`Seed skipped. ${result.reason}`);
    } else {
      console.log(
        `Seeded ${result.positions} positions and ${result.applications} applications.`,
      );
    }
  } finally {
    await app.close();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
