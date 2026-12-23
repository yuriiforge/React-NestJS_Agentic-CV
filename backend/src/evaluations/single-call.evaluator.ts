import { Injectable } from '@nestjs/common';
import type { Application } from '../applications/application.entity.js';
import type { TokenUsage } from '../llm/llm.pricing.js';
import { LlmService, textOf } from '../llm/llm.service.js';
import type { Position } from '../positions/position.entity.js';
import {
  evaluationOutputFormat,
  evaluationOutputSchema,
  type EvaluationOutput,
  type RequirementAssessment,
  type RequirementKind,
} from './evaluation-output.schema.js';
import {
  buildEvaluationInput,
  EVALUATOR_SYSTEM_PROMPT,
} from './evaluator.prompt.js';

export type EvaluationFailureReason =
  'refused' | 'truncated' | 'invalid_output';

/** The model answered, but not with a usable evaluation. */
export class EvaluationFailedError extends Error {
  constructor(
    readonly reason: EvaluationFailureReason,
    message: string,
  ) {
    super(message);
    this.name = 'EvaluationFailedError';
  }
}

/** An evaluation ready to store: the model's assessment plus how it was produced. */
export interface EvaluationDraft extends EvaluationOutput {
  evaluator: string;
  model: string;
  usage: TokenUsage;
  costUsd: number | null;
  durationMs: number;
}

/** Room for adaptive thinking plus the JSON answer. */
const MAX_TOKENS = 16_000;

/**
 * Evaluator v1, the baseline: one structured-output call with the whole CV.
 * No tools and no loop; later evaluators are measured against this one.
 */
@Injectable()
export class SingleCallEvaluator {
  /** Stored with every evaluation. Bump it when the prompt or schema changes. */
  readonly version = 'single-call-v1';

  constructor(private readonly llm: LlmService) {}

  async evaluate(
    position: Position,
    application: Application,
    now = new Date(),
  ): Promise<EvaluationDraft> {
    const result = await this.llm.createMessage({
      max_tokens: MAX_TOKENS,
      system: EVALUATOR_SYSTEM_PROMPT,
      messages: [
        {
          role: 'user',
          content: buildEvaluationInput(position, application, now),
        },
      ],
      output_config: { format: evaluationOutputFormat },
    });
    const { message } = result;

    if (message.stop_reason === 'refusal') {
      const details = message.stop_details;
      const category = details?.type === 'refusal' ? details.category : null;
      throw new EvaluationFailedError(
        'refused',
        `Claude declined to evaluate this application${category ? ` (category: ${category})` : ''}`,
      );
    }
    if (message.stop_reason === 'max_tokens') {
      throw new EvaluationFailedError(
        'truncated',
        'The evaluation was cut off at the output token limit',
      );
    }

    const output = parseOutput(textOf(message));
    return {
      ...output,
      requirements: reconcileRequirements(position, output.requirements),
      evaluator: this.version,
      model: result.model,
      usage: result.usage,
      costUsd: result.costUsd,
      durationMs: result.durationMs,
    };
  }
}

function parseOutput(text: string): EvaluationOutput {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new EvaluationFailedError(
      'invalid_output',
      'The evaluation was not valid JSON',
    );
  }
  const parsed = evaluationOutputSchema.safeParse(json);
  if (!parsed.success) {
    const issues = parsed.error.issues.map(
      (i) => `${i.path.join('.') || '(root)'}: ${i.message}`,
    );
    throw new EvaluationFailedError(
      'invalid_output',
      `The evaluation did not match the schema: ${issues.join('; ')}`,
    );
  }
  return parsed.data;
}

const normalize = (text: string) =>
  text.trim().replace(/\s+/g, ' ').toLowerCase();

/**
 * Structured outputs guarantee the shape, not the content: check that every
 * requirement of the position was assessed exactly once, and nothing else.
 * Returns the assessments in the position's order, with its exact wording.
 */
export function reconcileRequirements(
  position: Position,
  assessed: RequirementAssessment[],
): RequirementAssessment[] {
  const expected: Array<{ requirement: string; kind: RequirementKind }> = [
    ...position.mustHave.map((requirement) => ({
      requirement,
      kind: 'must_have' as const,
    })),
    ...position.niceToHave.map((requirement) => ({
      requirement,
      kind: 'nice_to_have' as const,
    })),
  ];

  const byText = new Map<string, RequirementAssessment>();
  for (const item of assessed) {
    const key = normalize(item.requirement);
    if (byText.has(key)) {
      throw new EvaluationFailedError(
        'invalid_output',
        `Requirement assessed twice: "${item.requirement}"`,
      );
    }
    byText.set(key, item);
  }

  const missing = expected.filter((e) => !byText.has(normalize(e.requirement)));
  if (missing.length > 0) {
    throw new EvaluationFailedError(
      'invalid_output',
      `Requirements not assessed: ${missing.map((m) => `"${m.requirement}"`).join(', ')}`,
    );
  }
  if (byText.size > expected.length) {
    const known = new Set(expected.map((e) => normalize(e.requirement)));
    const extra = assessed.filter((a) => !known.has(normalize(a.requirement)));
    throw new EvaluationFailedError(
      'invalid_output',
      `Unknown requirements assessed: ${extra.map((x) => `"${x.requirement}"`).join(', ')}`,
    );
  }

  // The position, not the model, is the source of truth for the text and the kind.
  return expected.map(({ requirement, kind }) => {
    const item = byText.get(normalize(requirement))!;
    return { requirement, kind, status: item.status, evidence: item.evidence };
  });
}
