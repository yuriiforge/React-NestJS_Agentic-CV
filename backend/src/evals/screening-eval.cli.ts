import 'reflect-metadata';
import { Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { AppConfigModule } from '../config/app-config.module.js';
import type { AppConfigService } from '../config/env.schema.js';
import { AgentEvaluator } from '../evaluations/agent/agent.evaluator.js';
import { SingleCallEvaluator } from '../evaluations/single-call.evaluator.js';
import { LlmModule } from '../llm/llm.module.js';
import { LlmService } from '../llm/llm.service.js';
import { buildEvalCases } from './eval-cases.js';
import { runEval, VARIANTS, type VariantId } from './eval-runner.js';
import { buildSummary } from './eval-summary.js';
import { createMockAnthropic, MOCK_NOTICE } from './mock-claude.js';

/** Only what the evaluators need: config and the Claude client. No database, no HTTP. */
@Module({
  imports: [AppConfigModule, LlmModule],
  providers: [SingleCallEvaluator, AgentEvaluator],
})
class EvalModule {}

const USAGE = `Screening eval: runs the evaluators on the labeled seed candidates and grades their verdicts.

  npm run eval -- [options]

  --variant baseline|v1|all   baseline = single-call-v1, v1 = agent-v1 (default: all)
  --reps N                    attempts per case (default 1; 3 shows run-to-run variance)
  --cases id,id               only these cases (ids as in summary.md), e.g. for a cheap pilot
  --concurrency N             attempts in flight (default 3)
  --timeout-s N               wall-clock ceiling per attempt (default 300)
  --fresh                     delete earlier results of the chosen variants first
  --out DIR                   default: evals/screening (evals/screening-mock with --mock)
  --mock                      no Claude: keyword rules answer instead (free, no key needed)

Finished attempts are skipped when you run it again: an interrupted run resumes.
Without --mock, every attempt is a real, billed Claude call.`;

async function main() {
  const { values } = parseArgs({
    options: {
      variant: { type: 'string', default: 'all' },
      reps: { type: 'string', default: '1' },
      cases: { type: 'string' },
      concurrency: { type: 'string', default: '3' },
      'timeout-s': { type: 'string', default: '300' },
      fresh: { type: 'boolean', default: false },
      out: { type: 'string' },
      mock: { type: 'boolean', default: false },
      help: { type: 'boolean', default: false },
    },
  });
  if (values.help) {
    console.log(USAGE);
    return;
  }

  const allVariants = Object.keys(VARIANTS) as VariantId[];
  const variants =
    values.variant === 'all' ? allVariants : [values.variant as VariantId];
  if (!variants.every((v) => allVariants.includes(v)))
    throw new Error(`Unknown --variant ${values.variant}`);
  const positiveInt = (name: string, raw: string) => {
    const n = Number(raw);
    if (!Number.isInteger(n) || n < 1)
      throw new Error(`--${name} must be a positive integer`);
    return n;
  };

  let cases = buildEvalCases();
  if (values.cases) {
    const wanted = values.cases.split(',').map((s) => s.trim());
    const unknown = wanted.filter((id) => !cases.some((c) => c.id === id));
    if (unknown.length)
      throw new Error(
        `Unknown case ids: ${unknown.join(', ')}. Known: ${cases.map((c) => c.id).join(', ')}`,
      );
    cases = cases.filter((c) => wanted.includes(c.id));
  }
  const reps = positiveInt('reps', values.reps);
  const outDir = resolve(
    values.out ?? join('evals', values.mock ? 'screening-mock' : 'screening'),
  );

  const app = await NestFactory.createApplicationContext(EvalModule, {
    logger: ['error', 'warn'],
  });
  try {
    const config = app.get<AppConfigService>(ConfigService);
    const model = config.get('ANTHROPIC_MODEL', { infer: true });
    // --mock: the same evaluators, with the Claude client swapped for the rules.
    const llm = values.mock
      ? new LlmService(config, () => createMockAnthropic())
      : null;
    const evaluators = llm
      ? {
          baseline: new SingleCallEvaluator(llm),
          v1: new AgentEvaluator(llm, config),
        }
      : { baseline: app.get(SingleCallEvaluator), v1: app.get(AgentEvaluator) };
    if (values.mock) console.log(`${MOCK_NOTICE}\n`);
    console.log(
      `Plan: ${cases.length} cases x ${reps} rep(s) x ${variants.length} variant(s) on ${model} ` +
        `(effort ${config.get('ANTHROPIC_EFFORT', { infer: true })}), writing to ${outDir}`,
    );

    const stats = await runEval({
      outDir,
      variants,
      evaluators,
      cases,
      reps,
      concurrency: positiveInt('concurrency', values.concurrency),
      timeoutMs: positiveInt('timeout-s', values['timeout-s']) * 1000,
      expectedModel: model,
      fresh: values.fresh,
      log: (line) => console.log(line),
    });
    console.log(
      `Done: ${stats.scored} scored, ${stats.failed} failed, ${stats.skipped} already on disk.\n`,
    );

    // The summary covers everything on disk for these cases, not only this run.
    const summary = await buildSummary(outDir, allVariants, buildEvalCases());
    const markdown = values.mock
      ? summary.markdown.replace(/\n/, `\n\n> **${MOCK_NOTICE}**\n`)
      : summary.markdown;
    await writeFile(join(outDir, 'summary.md'), markdown);
    console.log(markdown);
    console.log(
      `Written: ${join(outDir, 'summary.md')} (per-attempt rows in <variant>/results.jsonl, transcripts in <variant>/traces/)`,
    );
  } finally {
    await app.close();
  }
}

main().catch((error: unknown) => {
  new Logger('Eval').error(
    error instanceof Error ? error.message : String(error),
  );
  process.exitCode = 1;
});
