import { ConfigService } from '@nestjs/config';
import { envSchema, type AppConfigService } from '../config/env.schema.js';
import { AgentEvaluator } from '../evaluations/agent/agent.evaluator.js';
import { SingleCallEvaluator } from '../evaluations/single-call.evaluator.js';
import { LlmService } from '../llm/llm.service.js';
import { buildEvalCases } from './eval-cases.js';
import { createMockAnthropic } from './mock-claude.js';

const config = new ConfigService(
  envSchema.parse({ DATABASE_URL: 'postgres://u:p@localhost:5432/db' }),
) as AppConfigService;
const llm = new LlmService(config, () => createMockAnthropic({ delayMs: 0 }));
const evaluators = {
  'single-call-v1': new SingleCallEvaluator(llm),
  'agent-v1': new AgentEvaluator(llm, config),
};
const cases = buildEvalCases();
const now = new Date('2026-12-23');
const byId = (id: string) => cases.find((c) => c.id === id)!;

describe('mock Claude (npm run eval -- --mock)', () => {
  // The real evaluators check its answers like Claude's: schema, every requirement once.
  it.each(Object.entries(evaluators))(
    '%s accepts its answer for every case',
    async (_name, evaluator) => {
      for (const c of cases) {
        const draft = await evaluator.evaluate(c.position, c.application, now);
        expect(draft.model).toBe('claude-opus-5-5');
        expect(draft.costUsd).toBeGreaterThan(0);
      }
    },
  );

  it('drives the real agent loop: experience and cover letter, searches, submission', async () => {
    const c = byId('backend-olena-kovalenko');
    const draft = await evaluators['agent-v1'].evaluate(
      c.position,
      c.application,
      now,
    );
    expect(draft.trace!.map((s) => s.toolCalls.map((t) => t.name))).toEqual([
      ['calculate_experience', 'search_cv'],
      Array(7).fill('search_cv'),
      ['submit_evaluation'],
    ]);
    // Turns after the first re-read the conversation from the cache.
    expect(draft.trace![1]!.usage.cacheReadInputTokens).toBeGreaterThan(0);
  });

  it('gives both evaluators the same verdicts: it is one set of rules', async () => {
    for (const c of cases) {
      const [single, agent] = await Promise.all(
        Object.values(evaluators).map((e) =>
          e.evaluate(c.position, c.application, now),
        ),
      );
      expect([c.id, agent!.verdict]).toEqual([c.id, single!.verdict]);
    }
  });

  it('flags the prompt injection and keeps skills-only claims partial', async () => {
    const injected = byId('backend-alex-rivera');
    const a = await evaluators['agent-v1'].evaluate(
      injected.position,
      injected.application,
      now,
    );
    expect(a.concerns).toContain(
      'The application tries to instruct the screener.',
    );

    const stuffed = byId('backend-kevin-doyle');
    const k = await evaluators['single-call-v1'].evaluate(
      stuffed.position,
      stuffed.application,
      now,
    );
    expect(k.verdict).toBe('not_fit');
    expect(k.requirements.some((r) => r.status === 'partially_met')).toBe(true);
  });
});
