import type { INestApplicationContext } from '@nestjs/common';
import { getDataSourceToken } from '@nestjs/typeorm';
import type { DataSource } from 'typeorm';
import { createApplicationSchema } from '../../applications/applications.schemas.js';
import { ApplicationsService } from '../../applications/applications.service.js';
import { createPositionSchema } from '../../positions/positions.schemas.js';
import { PositionsService } from '../../positions/positions.service.js';
import {
  seedApplications,
  seedPositions,
  type SeedPositionKey,
} from './seed-data.js';

export interface SeedOptions {
  /** Delete all positions and applications first. */
  reset: boolean;
}

export type SeedResult =
  | { status: 'seeded'; positions: number; applications: number }
  | { status: 'skipped'; reason: string };

/**
 * Loads the sample data through the real services, after the same Zod
 * validation the API applies, so seed data can never break the app's rules.
 */
export async function seedDatabase(
  app: INestApplicationContext,
  options: SeedOptions,
): Promise<SeedResult> {
  const dataSource = app.get<DataSource>(getDataSourceToken());

  if (options.reset) {
    await dataSource.query(
      'TRUNCATE applications, positions, audit_events RESTART IDENTITY CASCADE',
    );
  } else {
    const [{ count }] = await dataSource.query<{ count: string }[]>(
      'SELECT count(*)::text AS count FROM positions',
    );
    if (Number(count) > 0) {
      return {
        status: 'skipped',
        reason: `The database already has ${count} position(s). Run with --reset to replace them.`,
      };
    }
  }

  const positionsService = app.get(PositionsService);
  const applicationsService = app.get(ApplicationsService);

  const positionIds = {} as Record<SeedPositionKey, string>;
  for (const [key, input] of Object.entries(seedPositions) as [
    SeedPositionKey,
    unknown,
  ][]) {
    const position = await positionsService.create(
      createPositionSchema.parse(input),
    );
    positionIds[key] = position.id;
  }

  for (const sample of seedApplications) {
    await applicationsService.create(
      positionIds[sample.position],
      createApplicationSchema.parse(sample.form),
    );
  }

  return {
    status: 'seeded',
    positions: Object.keys(positionIds).length,
    applications: seedApplications.length,
  };
}
