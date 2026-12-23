import Anthropic from '@anthropic-ai/sdk';
import { appendFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  AGENT_SYSTEM_PROMPT,
  buildAgentInput,
} from '../evaluations/agent/agent.prompt.js';
import {
  buildEvaluationInput,
  EVALUATOR_SYSTEM_PROMPT,
} from '../evaluations/evaluator.prompt.js';
import {
  EvaluationFailedError,
  type AgentStep,
  type EvaluationDraft,
  type Evaluator,
} from '../evaluations/evaluator.js';
import {
  addCost,
  addUsage,
  NO_USAGE,
  type TokenUsage,
} from '../llm/llm.pricing.js';
import type { EvalCase } from './eval-cases.js';
import { grade, METRICS } from './grading.js';

/**
 * Variant directories as the eval report builder expects them: the baseline,
 * then v1, v2, ... Each maps to one evaluator.
 */
export const VARIANTS = {
  baseline: 'single-call-v1',
  v1: 'agent-v1',
} as const;
export type VariantId = keyof typeof VARIANTS;

export interface RunOptions {
  outDir: string;
  variants: VariantId[];
  evaluators: Record<VariantId, Evaluator>;
  cases: EvalCase[];
  reps: number;
  concurrency: number;
  /** Wall-clock ceiling per attempt. The call may go on in the background; its slot is freed. */
  timeoutMs: number;
  /** The model the evaluators are configured for; an answer from another one isn't scored. */
  expectedModel: string;
  /** Delete earlier results of these variants first (otherwise finished attempts are skipped). */
  fresh?: boolean;
  now?: Date;
  log?: (line: string) => void;
}

export interface RunStats {
  /** Attempts already on disk from an earlier run. */
  skipped: number;
  scored: number;
  failed: number;
}

/** One line of results.jsonl: a scored attempt. */
export interface ResultRow {
  prompt_id: string;
  rep: number;
  prompt: string;
  tags: string[];
  status: 'ok';
  grade: ReturnType<typeof grade>;
  model: string;
  usage: {
    input_tokens: number;
    output_tokens: number;
    cache_read_input_tokens: number;
    cache_creation_input_tokens: number;
  };
  cost_usd: number | null;
  latency_s: number;
  tool_calls: number;
  in_tokens: number;
  out_tokens: number;
  meta: {
    evaluator: string;
    expected: string;
    why: string;
    verdict: string;
    score: number;
    steps: number | null;
    concerns: string[];
  };
}

/** One line of errors.jsonl: an attempt that produced no scorable evaluation. */
export interface ErrorRow {
  prompt_id: string;
  rep: number;
  failure_class: string;
  message: string;
  model?: string;
  usage?: ResultRow['usage'];
  cost_usd?: number | null;
  latency_s: number;
}

class TimeoutError extends Error {}

const wireUsage = (u: TokenUsage): ResultRow['usage'] => ({
  input_tokens: u.inputTokens,
  output_tokens: u.outputTokens,
  cache_read_input_tokens: u.cacheReadInputTokens,
  cache_creation_input_tokens: u.cacheCreationInputTokens,
});

/** What a failed attempt was: plumbing (api_error, timeout) or the evaluator's own failure. */
function failureClass(error: unknown): string {
  if (error instanceof TimeoutError) return 'timeout';
  if (error instanceof EvaluationFailedError) {
    return error.reason === 'refused' ? 'refusal' : error.reason;
  }
  if (error instanceof Anthropic.CredentialsError) return 'no_credentials';
  if (
    error instanceof Anthropic.APIError ||
    error instanceof Anthropic.AnthropicError
  )
    return 'api_error';
  return 'harness_error';
}

async function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const ceiling = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new TimeoutError(`No result within ${ms / 1000} s`)),
      ms,
    );
  });
  try {
    return await Promise.race([work, ceiling]);
  } finally {
    clearTimeout(timer);
  }
}

/** The conversation as the report shows it: system, user, then the evaluator's turns. */
export function traceTurns(
  variant: VariantId,
  c: EvalCase,
  now: Date,
  draft: EvaluationDraft | null,
  steps: AgentStep[] | null,
) {
  const turns: Array<{ role: string; content: string; name?: string }> =
    variant === 'baseline'
      ? [
          { role: 'system', content: EVALUATOR_SYSTEM_PROMPT },
          {
            role: 'user',
            content: buildEvaluationInput(c.position, c.application, now),
          },
        ]
      : [
          { role: 'system', content: AGENT_SYSTEM_PROMPT },
          {
            role: 'user',
            content: buildAgentInput(c.position, c.application, now),
          },
        ];

  for (const step of steps ?? []) {
    if (step.text) turns.push({ role: 'assistant', content: step.text });
    for (const call of step.toolCalls) {
      turns.push({
        role: 'tool_call',
        name: call.name,
        content: JSON.stringify(call.input, null, 2),
      });
      turns.push({
        role: 'tool_result',
        name: call.name,
        content: call.output,
      });
    }
  }
  if (draft && !steps) {
    const {
      verdict,
      score,
      summary,
      requirements,
      concerns,
      interviewQuestions,
    } = draft;
    turns.push({
      role: 'assistant',
      content: JSON.stringify(
        { requirements, concerns, interviewQuestions, summary, verdict, score },
        null,
        2,
      ),
    });
  }
  return turns;
}

async function readText(path: string): Promise<string | null> {
  try {
    return await readFile(path, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
}

async function readJsonl<T>(path: string): Promise<T[]> {
  const text = await readText(path);
  if (text === null) return [];
  const lines = text.split('\n');
  // A last line without its newline is a write cut short (Ctrl+C, crash): not a row yet.
  if (!text.endsWith('\n')) lines.pop();
  return lines.flatMap((line, i) => {
    if (!line.trim()) return [];
    try {
      return [JSON.parse(line) as T];
    } catch {
      throw new Error(
        `${path}:${i + 1} is not valid JSON: ${line.slice(0, 80)}`,
      );
    }
  });
}

/** Cuts a write that was cut short, so the next append starts on a fresh line. */
async function dropPartialLine(path: string): Promise<void> {
  const text = await readText(path);
  if (text && !text.endsWith('\n')) {
    await writeFile(path, text.slice(0, text.lastIndexOf('\n') + 1));
  }
}

export const readResults = (dir: string) =>
  readJsonl<ResultRow>(join(dir, 'results.jsonl'));
export const readErrors = (dir: string) =>
  readJsonl<ErrorRow>(join(dir, 'errors.jsonl'));

/** Files the report builder reads besides the results; written once, never overwritten. */
async function writeFlowFiles(outDir: string): Promise<void> {
  const files: Record<string, string> = {
    '_state.json': JSON.stringify(
      {
        metrics: METRICS,
        perf_fields: [
          { id: 'cost_usd', label: 'Cost', unit: '$' },
          { id: 'latency_s', label: 'Latency', unit: 's' },
          { id: 'tool_calls', label: 'Tool calls' },
          { id: 'in_tokens', label: 'In tokens' },
          { id: 'out_tokens', label: 'Out tokens' },
        ],
      },
      null,
      2,
    ),
    'v1/change.md':
      'Agent loop (agent-v1) instead of one structured-output call\n\nThe model starts from a CV outline and gathers evidence with search_cv and calculate_experience, then calls submit_evaluation. Same rubric as the baseline.\n',
  };
  for (const [name, content] of Object.entries(files)) {
    const path = join(outDir, name);
    await mkdir(join(path, '..'), { recursive: true });
    await writeFile(path, `${content.trimEnd()}\n`, { flag: 'wx' }).catch(
      (e: NodeJS.ErrnoException) => {
        if (e.code !== 'EEXIST') throw e;
      },
    );
  }
}

/**
 * Appends lines to a file one write at a time. Concurrent `appendFile` calls
 * are not safe on every filesystem: on a Docker Desktop bind mount two
 * simultaneous appends overwrote each other and left a broken JSONL line.
 */
export function lineWriter(): (path: string, row: unknown) => Promise<void> {
  const queues = new Map<string, Promise<void>>();
  return (path, row) => {
    const next = (queues.get(path) ?? Promise.resolve()).then(() =>
      appendFile(path, `${JSON.stringify(row)}\n`),
    );
    // Keep the chain alive after a failed write; the caller still sees the error.
    queues.set(
      path,
      next.catch(() => {}),
    );
    return next;
  };
}

/**
 * Runs every (variant, case, rep) not already on disk and writes each attempt
 * as soon as it finishes: a crash or Ctrl+C loses only the attempts in flight,
 * and running again picks up where it stopped.
 */
export async function runEval(options: RunOptions): Promise<RunStats> {
  const now = options.now ?? new Date();
  const log = options.log ?? (() => {});
  const appendLine = lineWriter();
  await writeFlowFiles(options.outDir);

  const jobs: Array<{ variant: VariantId; c: EvalCase; rep: number }> = [];
  let skipped = 0;
  for (const variant of options.variants) {
    const dir = join(options.outDir, variant);
    if (options.fresh) {
      await rm(join(dir, 'results.jsonl'), { force: true });
      await rm(join(dir, 'errors.jsonl'), { force: true });
      await rm(join(dir, 'traces'), { recursive: true, force: true });
    }
    await mkdir(join(dir, 'traces'), { recursive: true });
    await dropPartialLine(join(dir, 'results.jsonl'));
    await dropPartialLine(join(dir, 'errors.jsonl'));
    // Resume: a (case, rep) with a scored row is done. Failed attempts are retried.
    const done = new Set(
      (await readResults(dir)).map((r) => `${r.prompt_id}#${r.rep}`),
    );
    for (const c of options.cases) {
      for (let rep = 0; rep < options.reps; rep++) {
        if (done.has(`${c.id}#${rep}`)) skipped++;
        else jobs.push({ variant, c, rep });
      }
    }
  }

  const stats: RunStats = { skipped, scored: 0, failed: 0 };
  const total = jobs.length;
  let finished = 0;

  const runJob = async ({ variant, c, rep }: (typeof jobs)[number]) => {
    const dir = join(options.outDir, variant);
    const started = performance.now();
    const seconds = () => Math.round((performance.now() - started) / 100) / 10;
    const fail = async (
      failure: string,
      message: string,
      usage: TokenUsage | null,
      extra: Partial<ErrorRow> = {},
    ) => {
      const row: ErrorRow = {
        prompt_id: c.id,
        rep,
        failure_class: failure,
        message,
        ...extra,
        ...(usage ? { usage: wireUsage(usage) } : {}),
        latency_s: seconds(),
      };
      await appendLine(join(dir, 'errors.jsonl'), row);
      stats.failed++;
      log(
        `[${++finished}/${total}] ${variant} ${c.id}#${rep}: FAILED (${failure}) ${message}`,
      );
    };
    const writeTrace = (
      draft: EvaluationDraft | null,
      steps: AgentStep[] | null,
    ) =>
      writeFile(
        join(dir, 'traces', `${c.id}_rep${rep}.json`),
        `${JSON.stringify(traceTurns(variant, c, now, draft, steps), null, 2)}\n`,
      );

    let draft: EvaluationDraft;
    try {
      draft = await withTimeout(
        options.evaluators[variant].evaluate(c.position, c.application, now),
        options.timeoutMs,
      );
    } catch (error) {
      // Billed-but-failed spend still counts: keep the usage of the steps taken.
      const steps = error instanceof EvaluationFailedError ? error.trace : null;
      const usage = steps
        ? steps.reduce((u, s) => addUsage(u, s.usage), NO_USAGE)
        : null;
      const cost = steps
        ? steps.reduce<number | null>((sum, s) => addCost(sum, s.costUsd), 0)
        : undefined;
      await fail(
        failureClass(error),
        error instanceof Error ? error.message : String(error),
        usage,
        cost === undefined ? {} : { cost_usd: cost },
      );
      await writeTrace(null, steps);
      return;
    }

    if (draft.model !== options.expectedModel) {
      // A fallback (or any substitution) answered: not comparable, so not scored.
      await fail(
        'model_mismatch',
        `Answered by ${draft.model}, expected ${options.expectedModel}`,
        draft.usage,
        {
          model: draft.model,
          cost_usd: draft.costUsd,
        },
      );
      await writeTrace(draft, draft.trace);
      return;
    }

    const row: ResultRow = {
      prompt_id: c.id,
      rep,
      prompt: c.prompt,
      tags: c.tags,
      status: 'ok',
      grade: grade(c.expected, draft.verdict, draft.score),
      model: draft.model,
      usage: wireUsage(draft.usage),
      cost_usd: draft.costUsd,
      latency_s: seconds(),
      tool_calls: draft.trace?.reduce((n, s) => n + s.toolCalls.length, 0) ?? 0,
      in_tokens:
        draft.usage.inputTokens +
        draft.usage.cacheReadInputTokens +
        draft.usage.cacheCreationInputTokens,
      out_tokens: draft.usage.outputTokens,
      meta: {
        evaluator: draft.evaluator,
        expected: c.expected,
        why: c.why,
        verdict: draft.verdict,
        score: draft.score,
        steps: draft.trace?.length ?? null,
        concerns: draft.concerns,
      },
    };
    await appendLine(join(dir, 'results.jsonl'), row);
    stats.scored++;
    log(
      `[${++finished}/${total}] ${variant} ${c.id}#${rep}: ${draft.verdict} (${draft.score}), expected ${c.expected}`,
    );
    await writeTrace(draft, draft.trace);
  };

  const queue = [...jobs];
  const worker = async () => {
    for (let job = queue.shift(); job; job = queue.shift()) await runJob(job);
  };
  await Promise.all(
    Array.from({ length: Math.min(options.concurrency, queue.length) }, worker),
  );
  return stats;
}
