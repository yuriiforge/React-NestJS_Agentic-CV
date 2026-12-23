import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import {
  backendEngineerPosition,
  candidateApplication,
} from '../../test/fixtures.js';
import {
  createFakeAnthropic,
  fakeMessage,
  type FakeAnthropic,
} from '../../test/utils/fake-anthropic.js';
import {
  fakeEvaluationMessage,
  fakeEvaluationOutput,
} from '../../test/utils/fake-evaluation.js';
import type { Application } from '../applications/application.entity.js';
import { envSchema } from '../config/env.schema.js';
import { ANTHROPIC_CLIENT_FACTORY } from '../llm/llm.constants.js';
import { LlmService } from '../llm/llm.service.js';
import type { Position } from '../positions/position.entity.js';
import { evaluationOutputFormat } from './evaluation-output.schema.js';
import { EVALUATOR_SYSTEM_PROMPT } from './evaluator.prompt.js';
import {
  EvaluationFailedError,
  SingleCallEvaluator,
} from './single-call.evaluator.js';

const position = {
  id: 'p1',
  status: 'open',
  ...backendEngineerPosition,
} as unknown as Position;
const application = {
  id: 'a1',
  positionId: 'p1',
  ...candidateApplication,
} as unknown as Application;

async function createEvaluator(fake: FakeAnthropic) {
  const env = envSchema.parse({
    DATABASE_URL: 'postgres://u:p@localhost:5432/db',
  });
  const moduleRef = await Test.createTestingModule({
    providers: [
      SingleCallEvaluator,
      LlmService,
      { provide: ConfigService, useValue: new ConfigService(env) },
      { provide: ANTHROPIC_CLIENT_FACTORY, useValue: () => fake.client },
    ],
  }).compile();
  return moduleRef.get(SingleCallEvaluator);
}

async function evaluateWith(response: Parameters<FakeAnthropic['enqueue']>[0]) {
  const fake = createFakeAnthropic([response]);
  const evaluator = await createEvaluator(fake);
  return {
    fake,
    run: () =>
      evaluator.evaluate(position, application, new Date('2026-12-23')),
  };
}

describe('SingleCallEvaluator', () => {
  it('sends one structured-output request with the fixed system prompt', async () => {
    const { fake, run } = await evaluateWith(fakeEvaluationMessage());

    await run();

    expect(fake.requests).toHaveLength(1);
    const request = fake.requests[0]!;
    expect(request.system).toBe(EVALUATOR_SYSTEM_PROMPT);
    expect(request.output_config).toEqual({
      effort: 'medium',
      format: JSON.parse(JSON.stringify(evaluationOutputFormat)),
    });
    expect(request.tools).toBeUndefined();
    expect(request.messages[0]?.content).toContain('Current month: 2026-12');
  });

  it("never sends the candidate's contact details", async () => {
    const { fake, run } = await evaluateWith(fakeEvaluationMessage());

    await run();

    const sent = JSON.stringify(fake.requests[0]);
    for (const detail of [
      candidateApplication.fullName,
      candidateApplication.email,
      candidateApplication.phone,
      candidateApplication.location,
    ]) {
      expect(sent).not.toContain(detail);
    }
    expect(sent).toContain('Built payment APIs in NestJS'); // the CV itself is there
  });

  it('returns the evaluation with model, usage, cost and evaluator version', async () => {
    const { run } = await evaluateWith(
      fakeEvaluationMessage(fakeEvaluationOutput(), {
        inputTokens: 2000,
        outputTokens: 1000,
      }),
    );

    const draft = await run();

    expect(draft).toMatchObject({
      verdict: 'strong_fit',
      score: 85,
      evaluator: 'single-call-v1',
      model: 'claude-opus-5-5',
      usage: { inputTokens: 2000, outputTokens: 1000 },
      costUsd: 0.028, // 2000 x $4/M + 1000 x $20/M
    });
    expect(draft.requirements.map((r) => r.requirement)).toEqual([
      ...backendEngineerPosition.mustHave,
      ...backendEngineerPosition.niceToHave,
    ]);
  });

  it("puts requirements in the position's order and wording, whatever the model wrote", async () => {
    const output = fakeEvaluationOutput();
    const shuffled = [...output.requirements]
      .reverse()
      .map((r, i) =>
        i === 0
          ? {
              ...r,
              requirement: `  ${r.requirement.toUpperCase()} `,
              kind: 'must_have' as const,
            }
          : r,
      );
    const { run } = await evaluateWith(
      fakeEvaluationMessage({ ...output, requirements: shuffled }),
    );

    const draft = await run();

    expect(draft.requirements.map((r) => [r.requirement, r.kind])).toEqual([
      ['TypeScript', 'must_have'],
      ['NestJS', 'must_have'],
      ['PostgreSQL', 'must_have'],
      ['Docker', 'nice_to_have'],
      ['LLM integrations', 'nice_to_have'],
    ]);
  });

  describe('fails with EvaluationFailedError', () => {
    const failsWith = async (
      response: Parameters<FakeAnthropic['enqueue']>[0],
      reason: string,
      message: RegExp,
    ) => {
      const { run } = await evaluateWith(response);
      const error = await run().catch((e: unknown) => e);
      expect(error).toBeInstanceOf(EvaluationFailedError);
      expect(error).toMatchObject({
        reason,
        message: expect.stringMatching(message),
      });
    };

    it('when Claude declines', async () => {
      const refusal = fakeMessage({ text: '', stopReason: 'refusal' });
      (refusal as { stop_details: unknown }).stop_details = {
        type: 'refusal',
        category: 'cyber',
      };
      await failsWith(refusal, 'refused', /declined.*cyber/);
    });

    it('when the answer is cut off', async () => {
      await failsWith(
        fakeMessage({ text: '{"requ', stopReason: 'max_tokens' }),
        'truncated',
        /cut off/,
      );
    });

    it('when the answer is not JSON', async () => {
      await failsWith(
        fakeMessage({ text: 'Looks good to me!' }),
        'invalid_output',
        /not valid JSON/,
      );
    });

    it('when the answer breaks the schema', async () => {
      await failsWith(
        fakeEvaluationMessage({ ...fakeEvaluationOutput(), score: 140 }),
        'invalid_output',
        /score/,
      );
    });

    it('when a requirement is skipped', async () => {
      const output = fakeEvaluationOutput();
      await failsWith(
        fakeEvaluationMessage({
          ...output,
          requirements: output.requirements.filter(
            (r) => r.requirement !== 'NestJS',
          ),
        }),
        'invalid_output',
        /not assessed: "NestJS"/,
      );
    });

    it('when a requirement is assessed twice', async () => {
      const output = fakeEvaluationOutput();
      await failsWith(
        fakeEvaluationMessage({
          ...output,
          requirements: [...output.requirements, output.requirements[0]!],
        }),
        'invalid_output',
        /assessed twice: "TypeScript"/,
      );
    });

    it('when an unknown requirement is assessed', async () => {
      const output = fakeEvaluationOutput();
      await failsWith(
        fakeEvaluationMessage({
          ...output,
          requirements: [
            ...output.requirements,
            {
              requirement: 'Kubernetes',
              kind: 'nice_to_have',
              status: 'met',
              evidence: 'x',
            },
          ],
        }),
        'invalid_output',
        /Unknown requirements assessed: "Kubernetes"/,
      );
    });
  });
});
