import type Anthropic from '@anthropic-ai/sdk';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import {
  backendEngineerPosition,
  candidateApplication,
} from '../../../test/fixtures.js';
import {
  createFakeAnthropic,
  fakeMessage,
  fakeToolUse,
  type FakeAnthropic,
} from '../../../test/utils/fake-anthropic.js';
import { fakeEvaluationOutput } from '../../../test/utils/fake-evaluation.js';
import type { Application } from '../../applications/application.entity.js';
import { envSchema } from '../../config/env.schema.js';
import { ANTHROPIC_CLIENT_FACTORY } from '../../llm/llm.constants.js';
import { LlmService } from '../../llm/llm.service.js';
import type { Position } from '../../positions/position.entity.js';
import { EvaluationFailedError } from '../evaluator.js';
import { AGENT_TOOLS, AgentEvaluator } from './agent.evaluator.js';
import {
  AGENT_SYSTEM_PROMPT,
  LAST_TURN,
  NUDGE_SUBMIT,
} from './agent.prompt.js';

type BetaMessage = Anthropic.Beta.Messages.BetaMessage;
type Block = { type: string; [key: string]: unknown };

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

const search = (query: string | null, section = 'any') => ({
  name: 'search_cv',
  input: { query, section },
});
const submit = (output: unknown = fakeEvaluationOutput()) => ({
  name: 'submit_evaluation',
  input: output,
});

async function run(
  turns: Array<BetaMessage | Error>,
  env: Record<string, string> = {},
) {
  const fake: FakeAnthropic = createFakeAnthropic(turns);
  const config = envSchema.parse({
    DATABASE_URL: 'postgres://u:p@localhost:5432/db',
    ...env,
  });
  const moduleRef = await Test.createTestingModule({
    providers: [
      AgentEvaluator,
      LlmService,
      { provide: ConfigService, useValue: new ConfigService(config) },
      { provide: ANTHROPIC_CLIENT_FACTORY, useValue: () => fake.client },
    ],
  }).compile();
  const evaluator = moduleRef.get(AgentEvaluator);
  const result = evaluator.evaluate(
    position,
    application,
    new Date('2026-12-23'),
  );
  return { fake, result };
}

/** The blocks of the last user message in a request. */
const lastUserBlocks = (request: FakeAnthropic['requests'][number]) =>
  request.messages.at(-1)!.content as unknown as Block[];

describe('AgentEvaluator', () => {
  it('gathers evidence with tools, then returns the submitted evaluation with a trace', async () => {
    const { fake, result } = await run([
      fakeToolUse(
        [
          search('NestJS'),
          { name: 'calculate_experience', input: { mentions: null } },
        ],
        {
          inputTokens: 1000,
          outputTokens: 100,
        },
      ),
      fakeToolUse([submit()], { inputTokens: 2000, outputTokens: 500 }),
    ]);

    const draft = await result;

    expect(draft).toMatchObject({
      evaluator: 'agent-v1',
      verdict: 'strong_fit',
      score: 85,
      model: 'claude-opus-5-5',
      usage: { inputTokens: 3000, outputTokens: 600 },
      costUsd: 0.024, // 3000 x $4/M + 600 x $20/M
    });
    expect(draft.trace).toHaveLength(2);
    expect(draft.trace![0]!.toolCalls.map((c) => [c.name, c.isError])).toEqual([
      ['search_cv', false],
      ['calculate_experience', false],
    ]);
    expect(draft.trace![0]!.toolCalls[0]!.output).toContain(
      '[experience 0: Backend Engineer at Fintech Co',
    );
    expect(JSON.parse(draft.trace![0]!.toolCalls[1]!.output)).toMatchObject({
      months: 96,
    });
    expect(draft.trace![1]!.toolCalls[0]).toMatchObject({
      name: 'submit_evaluation',
      output: 'Evaluation accepted.',
    });
    expect(fake.requests).toHaveLength(2);
  });

  it('sends the system prompt, strict tools, cache control, and the CV outline only', async () => {
    const { fake, result } = await run([fakeToolUse([submit()])]);
    await result;

    const request = fake.requests[0]!;
    expect(request.system).toBe(AGENT_SYSTEM_PROMPT);
    expect(request.tools?.map((t) => (t as { name: string }).name)).toEqual([
      'search_cv',
      'calculate_experience',
      'submit_evaluation',
    ]);
    expect(AGENT_TOOLS.every((t) => t.strict)).toBe(true);
    expect(request.cache_control).toEqual({ type: 'ephemeral' });
    expect(request.tool_choice).toBeUndefined(); // forced tool_choice is a 400 on Claude Opus 5.5

    const sent = JSON.stringify(request.messages);
    expect(sent).toContain('Backend Engineer');
    expect(sent).not.toContain('Built payment APIs'); // descriptions come through search_cv
    expect(sent).not.toContain(candidateApplication.fullName);
    expect(sent).not.toContain(candidateApplication.email);
  });

  it('sends earlier turns back unchanged (thinking included) with one result per tool call', async () => {
    const first = fakeToolUse([search('Docker'), search('Postgres')]);
    const { fake, result } = await run([first, fakeToolUse([submit()])]);
    await result;

    const second = fake.requests[1]!;
    expect(second.messages).toHaveLength(3);
    expect(second.messages[1]).toEqual({
      role: 'assistant',
      content: first.content,
    });
    const ids = (first.content as unknown as Block[])
      .filter((b) => b.type === 'tool_use')
      .map((b) => b.id);
    expect(lastUserBlocks(second).map((b) => [b.type, b.tool_use_id])).toEqual([
      ['tool_result', ids[0]],
      ['tool_result', ids[1]],
    ]);
  });

  it('returns a rejected submission to the model to fix', async () => {
    const output = fakeEvaluationOutput();
    const incomplete = {
      ...output,
      requirements: output.requirements.slice(1),
    };
    const { fake, result } = await run([
      fakeToolUse([submit(incomplete)]),
      fakeToolUse([submit()]),
    ]);

    const draft = await result;

    const [rejection] = lastUserBlocks(fake.requests[1]!);
    expect(rejection).toMatchObject({
      type: 'tool_result',
      is_error: true,
      content: expect.stringMatching(
        /^Rejected: Requirements not assessed: "TypeScript"/,
      ),
    });
    expect(draft.trace![0]!.toolCalls[0]!.isError).toBe(true);
    expect(draft.requirements).toHaveLength(5);
  });

  it('reports bad tool input and unknown tools as tool errors, not failures', async () => {
    const { fake, result } = await run([
      fakeToolUse([
        { name: 'search_cv', input: { query: 'x', section: 'hobbies' } },
        { name: 'delete_cv', input: {} },
      ]),
      fakeToolUse([submit()]),
    ]);
    await result;

    const [badInput, unknown] = lastUserBlocks(fake.requests[1]!);
    expect(badInput).toMatchObject({
      is_error: true,
      content: expect.stringMatching(/^Rejected: Invalid input: section/),
    });
    expect(unknown).toMatchObject({
      is_error: true,
      content: 'Unknown tool "delete_cv"',
    });
  });

  it('nudges the model when it answers in text instead of submitting', async () => {
    const { fake, result } = await run([
      fakeMessage({ text: 'Looks like a strong fit.' }),
      fakeToolUse([submit()]),
    ]);

    const draft = await result;

    expect(lastUserBlocks(fake.requests[1]!)).toEqual([
      { type: 'text', text: NUDGE_SUBMIT },
    ]);
    expect(draft.trace![0]!.text).toBe('Looks like a strong fit.');
  });

  it('warns before the last turn and fails at the step limit', async () => {
    const { fake, result } = await run(
      [
        fakeToolUse([search('a')]),
        fakeToolUse([search('b')]),
        fakeToolUse([search('c')]),
      ],
      { AGENT_MAX_STEPS: '3' },
    );

    const error = await result.catch((e: unknown) => e);

    expect(error).toBeInstanceOf(EvaluationFailedError);
    expect(error).toMatchObject({
      reason: 'step_limit',
      message: expect.stringMatching(/within 3 turns/),
    });
    expect((error as EvaluationFailedError).trace).toHaveLength(3);
    expect(fake.requests).toHaveLength(3);
    expect(
      lastUserBlocks(fake.requests[1]!).some((b) => b.text === LAST_TURN),
    ).toBe(false);
    expect(lastUserBlocks(fake.requests[2]!).at(-1)).toEqual({
      type: 'text',
      text: LAST_TURN,
    });
  });

  it('stops once the cost budget is spent', async () => {
    const { fake, result } = await run(
      [
        fakeToolUse([search('a')], { inputTokens: 30_000 }),
        fakeToolUse([search('b')], { inputTokens: 30_000 }),
      ],
      { AGENT_MAX_COST_USD: '0.2' }, // each turn costs about $0.12
    );

    const error = await result.catch((e: unknown) => e);

    expect(error).toMatchObject({
      reason: 'budget_exceeded',
      message: expect.stringMatching(/budget \$0\.2/),
    });
    expect(fake.requests).toHaveLength(2);
  });

  it('fails on a refusal and keeps the trace', async () => {
    const refusal = fakeMessage({ text: '', stopReason: 'refusal' });
    const { result } = await run([fakeToolUse([search('a')]), refusal]);

    const error = await result.catch((e: unknown) => e);

    expect(error).toMatchObject({ reason: 'refused' });
    expect((error as EvaluationFailedError).trace).toHaveLength(2);
  });
});
