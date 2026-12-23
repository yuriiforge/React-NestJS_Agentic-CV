import type Anthropic from '@anthropic-ai/sdk';
import type { Application } from '../applications/application.entity.js';
import type { TokenUsage } from '../llm/llm.pricing.js';
import type { Position } from '../positions/position.entity.js';
import {
  evaluationOutputSchema,
  type EvaluationOutput,
  type RequirementAssessment,
  type RequirementKind,
} from './evaluation-output.schema.js';

/** What every evaluator does: one application against its position. */
export interface Evaluator {
  /** Stored with every evaluation. Bump it when the prompt, tools or schema change. */
  readonly version: string;
  evaluate(
    position: Position,
    application: Application,
    now?: Date,
  ): Promise<EvaluationDraft>;
}

/** One model turn of the agent: what it called and what it got back. */
export interface AgentStep {
  step: number;
  model: string;
  stopReason: string | null;
  /** Text the model wrote besides tool calls (thinking is not returned by the API). */
  text: string;
  toolCalls: Array<{
    name: string;
    input: unknown;
    output: string;
    isError: boolean;
  }>;
  usage: TokenUsage;
  costUsd: number | null;
  durationMs: number;
}

/** An evaluation ready to store: the model's assessment plus how it was produced. */
export interface EvaluationDraft extends EvaluationOutput {
  evaluator: string;
  model: string;
  usage: TokenUsage;
  costUsd: number | null;
  durationMs: number;
  /** The agent's steps; null for evaluators without a loop. */
  trace: AgentStep[] | null;
}

export type EvaluationFailureReason =
  'refused' | 'truncated' | 'invalid_output' | 'step_limit' | 'budget_exceeded';

/** The model answered, but no usable evaluation came out of it. */
export class EvaluationFailedError extends Error {
  constructor(
    readonly reason: EvaluationFailureReason,
    message: string,
    /** For an agent: the steps taken before it failed, for the logs. */
    readonly trace: AgentStep[] | null = null,
  ) {
    super(message);
    this.name = 'EvaluationFailedError';
  }
}

/** Why a message can't be used, if it can't: a refusal or a cut-off answer. */
export function unusableStop(
  message: Anthropic.Beta.Messages.BetaMessage,
): EvaluationFailedError | null {
  if (message.stop_reason === 'refusal') {
    const details = message.stop_details;
    const category = details?.type === 'refusal' ? details.category : null;
    return new EvaluationFailedError(
      'refused',
      `Claude declined to evaluate this application${category ? ` (category: ${category})` : ''}`,
    );
  }
  if (message.stop_reason === 'max_tokens') {
    return new EvaluationFailedError(
      'truncated',
      'The evaluation was cut off at the output token limit',
    );
  }
  return null;
}

/**
 * Turns the model's answer into an evaluation, or explains what's wrong with it
 * (as an invalid_output error, whose message is fit to show the model).
 */
export function checkEvaluation(
  position: Position,
  answer: unknown,
): EvaluationOutput {
  const parsed = evaluationOutputSchema.safeParse(answer);
  if (!parsed.success) {
    const issues = parsed.error.issues.map(
      (i) => `${i.path.join('.') || '(root)'}: ${i.message}`,
    );
    throw new EvaluationFailedError(
      'invalid_output',
      `The evaluation did not match the schema: ${issues.join('; ')}`,
    );
  }
  return {
    ...parsed.data,
    requirements: reconcileRequirements(position, parsed.data.requirements),
  };
}

const normalize = (text: string) =>
  text.trim().replace(/\s+/g, ' ').toLowerCase();

/**
 * Schemas guarantee the shape, not the content: check that every requirement
 * of the position was assessed exactly once, and nothing else. Returns the
 * assessments in the position's order, with its exact wording.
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
