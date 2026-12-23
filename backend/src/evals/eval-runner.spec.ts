import Anthropic from '@anthropic-ai/sdk';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fakeEvaluationOutput } from '../../test/utils/fake-evaluation.js';
import type { Verdict } from '../evaluations/evaluation-output.schema.js';
import {
  EvaluationFailedError,
  type AgentStep,
  type EvaluationDraft,
  type Evaluator,
} from '../evaluations/evaluator.js';
import { buildEvalCases, type EvalCase } from './eval-cases.js';
import {
  lineWriter,
  readErrors,
  readResults,
  runEval,
  type RunOptions,
} from './eval-runner.js';
import { buildSummary } from './eval-summary.js';

const MODEL = 'claude-opus-5-5';
const cases = buildEvalCases();
const byId = (id: string) => cases.find((c) => c.id === id)!;
const SCORE: Record<Verdict, number> = {
  strong_fit: 85,
  possible_fit: 60,
  not_fit: 20,
};

const step = (n: number): AgentStep => ({
  step: n,
  model: MODEL,
  stopReason: 'tool_use',
  text: '',
  toolCalls: [
    {
      name: 'search_cv',
      input: { query: 'x', section: 'any' },
      output: '1 passage(s)',
      isError: false,
    },
  ],
  usage: {
    inputTokens: 1000,
    outputTokens: 100,
    cacheReadInputTokens: 0,
    cacheCreationInputTokens: 0,
  },
  costUsd: 0.006,
  durationMs: 5,
});

function draft(
  verdict: Verdict,
  overrides: Partial<EvaluationDraft> = {},
): EvaluationDraft {
  return {
    ...fakeEvaluationOutput({ verdict, score: SCORE[verdict] }),
    evaluator: 'stub',
    model: MODEL,
    usage: {
      inputTokens: 2000,
      outputTokens: 500,
      cacheReadInputTokens: 0,
      cacheCreationInputTokens: 0,
    },
    costUsd: 0.018,
    durationMs: 10,
    trace: null,
    ...overrides,
  };
}

/** An evaluator that answers each case with a scripted verdict (default: the label). */
function stub(
  answer: (c: EvalCase) => EvaluationDraft | Error | Promise<never> = (c) =>
    draft(c.expected),
): Evaluator {
  return {
    version: 'stub',
    evaluate: vi.fn(async (_position, application) => {
      const result = answer(byId(application.id));
      if (result instanceof Error) throw result;
      return result;
    }),
  };
}

describe('runEval', () => {
  let outDir: string;
  beforeEach(async () => {
    outDir = await mkdtemp(join(tmpdir(), 'screening-eval-'));
  });
  afterEach(async () => {
    await rm(outDir, { recursive: true, force: true });
  });

  const run = (overrides: Partial<RunOptions>) =>
    runEval({
      outDir,
      variants: ['baseline'],
      evaluators: { baseline: stub(), v1: stub() },
      cases,
      reps: 1,
      concurrency: 3,
      timeoutMs: 1000,
      expectedModel: MODEL,
      now: new Date('2026-12-23'),
      ...overrides,
    });

  it('an oracle scores 100%, a constant answer scores only its own class', async () => {
    await run({
      variants: ['baseline', 'v1'],
      evaluators: { baseline: stub(), v1: stub(() => draft('strong_fit')) },
    });

    const { summaries } = await buildSummary(outDir, ['baseline', 'v1'], cases);
    const [oracle, constant] = summaries;
    expect(oracle).toMatchObject({
      scored: 11,
      verdictExact: 1,
      recall: 1,
      specificity: 1,
      falseAdvances: [],
    });
    expect(oracle!.advanceOk!.rate).toBe(1);
    // "Advance everyone": every fit advanced, every non-fit advanced too.
    expect(constant).toMatchObject({ recall: 1, specificity: 0 });
    expect(constant!.falseAdvances).toHaveLength(4); // the 4 not_fit cases
    expect(constant!.advanceOk!.rate).toBeCloseTo(7 / 11, 5);
  });

  it('writes one row per attempt with grade, usage, cost and a transcript', async () => {
    await run({ cases: [byId('backend-olena-kovalenko')] });

    const [row] = await readResults(join(outDir, 'baseline'));
    expect(row).toMatchObject({
      prompt_id: 'backend-olena-kovalenko',
      rep: 0,
      tags: ['backend', 'expected:strong_fit'],
      status: 'ok',
      grade: { advance_ok: 1, verdict_exact: 1, score_in_band: 1 },
      model: MODEL,
      usage: { input_tokens: 2000, output_tokens: 500 },
      cost_usd: 0.018,
      meta: { expected: 'strong_fit', verdict: 'strong_fit', score: 85 },
    });
    const trace = JSON.parse(
      await readFile(
        join(outDir, 'baseline', 'traces', 'backend-olena-kovalenko_rep0.json'),
        'utf8',
      ),
    );
    expect(trace.map((t: { role: string }) => t.role)).toEqual([
      'system',
      'user',
      'assistant',
    ]);
    expect(trace[1].content).toContain('<application>');
    expect(
      JSON.parse(await readFile(join(outDir, '_state.json'), 'utf8')).metrics[0]
        .id,
    ).toBe('advance_ok');
  });

  it('writes agent steps as tool_call / tool_result turns', async () => {
    const agent = stub((c) => draft(c.expected, { trace: [step(1), step(2)] }));
    await run({
      variants: ['v1'],
      evaluators: { baseline: stub(), v1: agent },
      cases: [byId('backend-olena-kovalenko')],
    });

    const [row] = await readResults(join(outDir, 'v1'));
    expect(row).toMatchObject({ tool_calls: 2, meta: { steps: 2 } });
    const trace = JSON.parse(
      await readFile(
        join(outDir, 'v1', 'traces', 'backend-olena-kovalenko_rep0.json'),
        'utf8',
      ),
    );
    expect(trace.map((t: { role: string }) => t.role)).toEqual([
      'system',
      'user',
      'tool_call',
      'tool_result',
      'tool_call',
      'tool_result',
    ]);
  });

  it('records failures with a class, outside the results, with their spend', async () => {
    const failing = stub((c) => {
      if (c.id === 'backend-olena-kovalenko')
        return new EvaluationFailedError('step_limit', 'no submission', [
          step(1),
          step(2),
        ]);
      if (c.id === 'backend-daniel-mensah')
        return new Anthropic.APIConnectionError({ message: 'down' });
      if (c.id === 'frontend-sofia-rossi')
        return new Anthropic.CredentialsError('no key');
      if (c.id === 'backend-mariia-bondar')
        return draft('possible_fit', { model: 'claude-opus-4-8' });
      if (c.id === 'backend-hiroshi-tanaka')
        return new Promise<never>(() => {}); // hangs
      return draft(c.expected);
    });

    const stats = await run({
      evaluators: { baseline: failing, v1: stub() },
      timeoutMs: 50,
    });

    expect(stats).toEqual({ skipped: 0, scored: 6, failed: 5 });
    const errors = await readErrors(join(outDir, 'baseline'));
    const byCase = Object.fromEntries(errors.map((e) => [e.prompt_id, e]));
    expect(byCase['backend-olena-kovalenko']).toMatchObject({
      failure_class: 'step_limit',
      usage: { input_tokens: 2000, output_tokens: 200 },
      cost_usd: 0.012,
    });
    expect(byCase['backend-daniel-mensah']!.failure_class).toBe('api_error');
    expect(byCase['frontend-sofia-rossi']!.failure_class).toBe(
      'no_credentials',
    );
    expect(byCase['backend-mariia-bondar']).toMatchObject({
      failure_class: 'model_mismatch',
      model: 'claude-opus-4-8',
    });
    expect(byCase['backend-hiroshi-tanaka']!.failure_class).toBe('timeout');

    const { summaries, markdown } = await buildSummary(
      outDir,
      ['baseline'],
      cases,
    );
    expect(summaries[0]).toMatchObject({
      scored: 6,
      unscored: {
        step_limit: 1,
        api_error: 1,
        no_credentials: 1,
        model_mismatch: 1,
        timeout: 1,
      },
    });
    // Spend counts failed attempts too: 6 x 0.018 + 0.012 (step_limit) + 0.018 (mismatch).
    expect(summaries[0]!.totalCostUsd).toBeCloseTo(0.138, 6);
    expect(markdown).toContain('failed: timeout');
  });

  it('resumes: skips scored attempts, retries failed ones, adds new reps', async () => {
    let failOnce = true;
    const flaky = stub((c) => {
      if (c.id === 'ai-priya-raman' && failOnce) {
        failOnce = false;
        return new Anthropic.APIConnectionError({ message: 'blip' });
      }
      return draft(c.expected);
    });
    await run({ evaluators: { baseline: flaky, v1: stub() } });

    const second = await run({
      evaluators: { baseline: flaky, v1: stub() },
      reps: 2,
    });

    expect(second).toEqual({ skipped: 10, scored: 12, failed: 0 }); // 1 retried + 11 second reps
    const rows = await readResults(join(outDir, 'baseline'));
    expect(rows).toHaveLength(22);
    const { summaries } = await buildSummary(outDir, ['baseline'], cases);
    expect(summaries[0]).toMatchObject({
      scored: 22,
      unscored: {},
      failedAttempts: 1,
    });
  });

  it('--fresh starts the chosen variant over', async () => {
    await run({});
    await run({ fresh: true, cases: [byId('ai-priya-raman')] });

    expect(await readResults(join(outDir, 'baseline'))).toHaveLength(1);
    expect(await readdir(join(outDir, 'baseline', 'traces'))).toEqual([
      'ai-priya-raman_rep0.json',
    ]);
  });

  it('a write cut short is dropped and its attempt run again', async () => {
    await run({});
    const path = join(outDir, 'baseline', 'results.jsonl');
    const text = await readFile(path, 'utf8');
    // Simulate Ctrl+C in the middle of the last append.
    await writeFile(path, text.slice(0, text.length - 20));

    expect(await readResults(join(outDir, 'baseline'))).toHaveLength(10);
    expect(await run({})).toEqual({ skipped: 10, scored: 1, failed: 0 });
    expect(await readResults(join(outDir, 'baseline'))).toHaveLength(11);
  });

  it('names the file and line of a corrupt row', async () => {
    await run({});
    const path = join(outDir, 'baseline', 'results.jsonl');
    await writeFile(path, `:0}\n${await readFile(path, 'utf8')}`);

    await expect(readResults(join(outDir, 'baseline'))).rejects.toThrow(
      /results\.jsonl:1 is not valid JSON/,
    );
  });
});

describe('lineWriter', () => {
  it('keeps concurrent appends to one file whole and in order', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'line-writer-'));
    const path = join(dir, 'rows.jsonl');
    const append = lineWriter();
    await Promise.all(
      Array.from({ length: 50 }, (_, i) =>
        append(path, { i, pad: 'x'.repeat(i) }),
      ),
    );
    const rows = (await readFile(path, 'utf8'))
      .trimEnd()
      .split('\n')
      .map((l) => JSON.parse(l) as { i: number });
    expect(rows.map((r) => r.i)).toEqual(
      Array.from({ length: 50 }, (_, i) => i),
    );
    await rm(dir, { recursive: true, force: true });
  });
});
