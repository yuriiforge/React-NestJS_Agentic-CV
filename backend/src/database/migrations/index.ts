import type { MigrationInterface } from 'typeorm';
import { CreatePositions1797949111427 } from './1797949111427-CreatePositions.js';
import { CreateApplications1797949567512 } from './1797949567512-CreateApplications.js';
import { CreateEvaluations1798015780917 } from './1798015780917-CreateEvaluations.js';
import { AddEvaluationTrace1798017109337 } from './1798017109337-AddEvaluationTrace.js';
import { CreateScreeningRuns1798018675506 } from './1798018675506-CreateScreeningRuns.js';
import { AddDecisionsAndAuditLog1798464758382 } from './1798464758382-AddDecisionsAndAuditLog.js';

/**
 * Every migration, in order. Both the Nest app and the TypeORM CLI read this list.
 *
 * After `npm run migration:generate -- src/database/migrations/<Name>`, import the
 * new class here and append it. migrations.spec.ts fails if a file is missing.
 *
 * (An explicit list instead of a glob: globs make TypeORM import files itself,
 * which breaks under Vitest and with .ts sources.)
 */
export const migrations: Array<new () => MigrationInterface> = [
  CreatePositions1797949111427,
  CreateApplications1797949567512,
  CreateEvaluations1798015780917,
  AddEvaluationTrace1798017109337,
  CreateScreeningRuns1798018675506,
  AddDecisionsAndAuditLog1798464758382,
];
