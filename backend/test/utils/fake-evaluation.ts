import type { EvaluationOutput } from '../../src/evaluations/evaluation-output.schema.js';
import { backendEngineerPosition } from '../fixtures.js';
import { fakeMessage, type FakeMessageOptions } from './fake-anthropic.js';

/** A valid evaluation of the fixture candidate against backendEngineerPosition. */
export function fakeEvaluationOutput(
  overrides: Partial<EvaluationOutput> = {},
): EvaluationOutput {
  return {
    requirements: [
      ...backendEngineerPosition.mustHave.map((requirement) => ({
        requirement,
        kind: 'must_have' as const,
        status: 'met' as const,
        evidence: `Used ${requirement} at Fintech Co`,
      })),
      ...backendEngineerPosition.niceToHave.map((requirement) => ({
        requirement,
        kind: 'nice_to_have' as const,
        status: 'not_met' as const,
        evidence: `No ${requirement} in the CV`,
      })),
    ],
    concerns: [],
    interviewQuestions: [
      'How did you run Postgres migrations with zero downtime?',
    ],
    summary: 'Strong NestJS and Postgres background.',
    verdict: 'strong_fit',
    score: 85,
    ...overrides,
  };
}

/** The API response carrying an evaluation as structured output. */
export function fakeEvaluationMessage(
  output: unknown = fakeEvaluationOutput(),
  options: FakeMessageOptions = {},
) {
  return fakeMessage({ text: JSON.stringify(output), ...options });
}
