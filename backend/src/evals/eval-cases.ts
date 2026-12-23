import type { Application } from '../applications/application.entity.js';
import { createApplicationSchema } from '../applications/applications.schemas.js';
import { seedApplications, seedPositions } from '../database/seed/seed-data.js';
import type { Verdict } from '../evaluations/evaluation-output.schema.js';
import type { Position } from '../positions/position.entity.js';
import { createPositionSchema } from '../positions/positions.schemas.js';

/** One labeled case: a candidate, the position, and the outcome a recruiter would expect. */
export interface EvalCase {
  id: string;
  /** tags[0] is the position (the report groups by it). */
  tags: string[];
  /** One line for the report's case list. */
  prompt: string;
  position: Position;
  application: Application;
  expected: Verdict;
  why: string;
}

const slug = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

/**
 * The seed candidates as eval cases, built in memory (no database): the same
 * validation and defaults as the API, so the evaluators see what they would in
 * production. The labels are seed-data.ts's `intended` outcomes.
 */
export function buildEvalCases(): EvalCase[] {
  const submittedAt = new Date('2026-01-01T00:00:00Z');
  return seedApplications.map((seed) => {
    const position = {
      id: seed.position,
      status: 'open',
      ...createPositionSchema.parse(seedPositions[seed.position]),
    } as Position;
    const form = createApplicationSchema.parse(seed.form);
    const id = `${seed.position}-${slug(form.fullName)}`;
    const application = {
      id,
      positionId: position.id,
      submittedAt,
      ...form,
    } as Application;
    const current = form.experience.find((e) => e.endDate === null);

    return {
      id,
      tags: [
        seed.position,
        `expected:${seed.intended.fit}`,
        ...(seed.intended.trap ? [`trap:${seed.intended.trap}`] : []),
      ],
      prompt: `${position.title}: ${form.fullName}, ${current ? `${current.title} at ${current.company}, ` : ''}${form.totalYearsExperience} years`,
      position,
      application,
      expected: seed.intended.fit,
      why: seed.intended.why,
    };
  });
}
