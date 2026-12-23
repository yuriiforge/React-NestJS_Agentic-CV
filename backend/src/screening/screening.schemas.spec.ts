import type { Application } from '../applications/application.entity.js';
import type { Evaluation } from '../evaluations/evaluation.entity.js';
import { rankApplications, startScreeningSchema } from './screening.schemas.js';

const app = (id: string) =>
  ({
    id,
    positionId: 'p',
    fullName: id,
    email: `${id}@example.com`,
    totalYearsExperience: 1,
    skills: [],
    experience: [],
    submittedAt: new Date(),
  }) as unknown as Application;
const evaluation = (applicationId: string, score: number) =>
  ({
    id: `e-${applicationId}`,
    applicationId,
    score,
    verdict: 'possible_fit',
    summary: '',
    createdAt: new Date(),
  }) as unknown as Evaluation;

describe('rankApplications', () => {
  it('ranks by score, keeps submission order on ties, puts unevaluated last', () => {
    const apps = [app('a'), app('b'), app('c'), app('d')];
    const latest = new Map([
      ['a', evaluation('a', 50)],
      ['c', evaluation('c', 80)],
      ['d', evaluation('d', 50)],
    ]);

    const ranking = rankApplications(apps, latest);

    expect(
      ranking.map((r) => [
        r.rank,
        r.application.id,
        r.evaluation?.score ?? null,
      ]),
    ).toEqual([
      [1, 'c', 80],
      [2, 'a', 50],
      [3, 'd', 50],
      [null, 'b', null],
    ]);
  });
});

describe('startScreeningSchema', () => {
  it('defaults to the baseline evaluator, pending applications only', () => {
    expect(startScreeningSchema.parse(undefined)).toEqual({
      evaluator: 'single-call-v1',
      rescreen: false,
    });
  });

  it('rejects unknown fields and a non-positive budget', () => {
    expect(startScreeningSchema.safeParse({ force: true }).success).toBe(false);
    expect(startScreeningSchema.safeParse({ maxCostUsd: 0 }).success).toBe(
      false,
    );
  });
});
