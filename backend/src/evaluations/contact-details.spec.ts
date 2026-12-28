import type Anthropic from '@anthropic-ai/sdk';
import { ConfigService } from '@nestjs/config';
import { Application } from '../applications/application.entity.js';
import { envSchema, type AppConfigService } from '../config/env.schema.js';
import { buildEvalCases } from '../evals/eval-cases.js';
import { createMockAnthropic } from '../evals/mock-claude.js';
import { LlmService } from '../llm/llm.service.js';
import { AgentEvaluator } from './agent/agent.evaluator.js';
import { SingleCallEvaluator } from './single-call.evaluator.js';

/**
 * Guardrail: whatever the evaluator, no request to the model carries the
 * candidate's contact details, not even inside the CV text (a cover letter
 * signed with the name, an email in a job description, a profile link).
 */

const config = new ConfigService(
  envSchema.parse({ DATABASE_URL: 'postgres://u:p@localhost:5432/db' }),
) as AppConfigService;

function recordingClient() {
  const mock = createMockAnthropic({ delayMs: 0 });
  const sent: unknown[] = [];
  const client = {
    beta: {
      messages: {
        create: (params: unknown, options: unknown) => {
          sent.push(params);
          return (
            mock.beta.messages.create as (p: unknown, o: unknown) => unknown
          )(params, options);
        },
      },
    },
  } as unknown as Anthropic;
  return { client, sent };
}

/** Every piece of contact detail that must not reach the model, lowercased. */
export function contactDetails(a: Application): string[] {
  const nameParts = a.fullName.split(/\s+/).filter((p) => p.length >= 3);
  return [
    a.fullName,
    ...nameParts,
    a.email,
    a.email.split('@')[0]!,
    a.phone,
    a.location,
  ]
    .filter((v): v is string => !!v)
    .map((v) => v.toLowerCase());
}

const cases = buildEvalCases();

describe.each(['single-call-v1', 'agent-v1'] as const)(
  'no contact details reach the model: %s',
  (version) => {
    it.each(cases.map((c) => [c.id, c] as const))('%s', async (_id, c) => {
      const { client, sent } = recordingClient();
      const llm = new LlmService(config, () => client);
      const evaluator =
        version === 'agent-v1'
          ? new AgentEvaluator(llm, config)
          : new SingleCallEvaluator(llm);

      await evaluator.evaluate(
        c.position,
        c.application,
        new Date('2026-12-23'),
      );

      expect(sent.length).toBeGreaterThan(0);
      const text = JSON.stringify(sent).toLowerCase();
      const leaked = contactDetails(c.application).filter((v) =>
        text.includes(v),
      );
      expect(leaked).toEqual([]);
    });
  },
);

it('a candidate who writes their contact details into the CV text', async () => {
  const c = cases[0]!;
  const application = Object.assign(new Application(), c.application, {
    coverLetter: `Best regards,\n${c.application.fullName}\n${c.application.email}, ${c.application.phone}`,
    links: [`https://github.com/${c.application.email.split('@')[0]}`],
  });

  for (const version of ['single-call-v1', 'agent-v1'] as const) {
    const { client, sent } = recordingClient();
    const llm = new LlmService(config, () => client);
    const evaluator =
      version === 'agent-v1'
        ? new AgentEvaluator(llm, config)
        : new SingleCallEvaluator(llm);
    await evaluator.evaluate(c.position, application, new Date('2026-12-23'));
    const text = JSON.stringify(sent).toLowerCase();
    expect(contactDetails(application).filter((v) => text.includes(v))).toEqual(
      [],
    );
  }
});
