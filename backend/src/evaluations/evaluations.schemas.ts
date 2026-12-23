import { z } from 'zod';
import type { TokenUsage } from '../llm/llm.pricing.js';
import type {
  RequirementAssessment,
  Verdict,
} from './evaluation-output.schema.js';
import type { Evaluation } from './evaluation.entity.js';
import type { AgentStep } from './evaluator.js';

export const EVALUATOR_VERSIONS = ['single-call-v1', 'agent-v1'] as const;
export type EvaluatorVersion = (typeof EVALUATOR_VERSIONS)[number];

/** The baseline stays the default until the eval harness (B11) shows the agent is better. */
export const DEFAULT_EVALUATOR: EvaluatorVersion = 'single-call-v1';

/** Optional body of POST /applications/:id/evaluations. */
export const runEvaluationSchema = z
  .strictObject({
    evaluator: z.enum(EVALUATOR_VERSIONS).default(DEFAULT_EVALUATOR),
  })
  .prefault({});
export type RunEvaluationInput = z.infer<typeof runEvaluationSchema>;

export interface EvaluationResponse {
  id: string;
  applicationId: string;
  evaluator: string;
  model: string;
  verdict: Verdict;
  score: number;
  summary: string;
  requirements: RequirementAssessment[];
  concerns: string[];
  interviewQuestions: string[];
  usage: TokenUsage;
  costUsd: number | null;
  durationMs: number;
  /** Agent turns taken; null for evaluators without a loop. */
  steps: number | null;
  createdAt: string;
}

/** One evaluation with the agent's full trace. */
export interface EvaluationDetailResponse extends EvaluationResponse {
  trace: AgentStep[] | null;
}

export interface EvaluationListResponse {
  items: EvaluationResponse[];
}

export function toEvaluationResponse(e: Evaluation): EvaluationResponse {
  return {
    id: e.id,
    applicationId: e.applicationId,
    evaluator: e.evaluator,
    model: e.model,
    verdict: e.verdict,
    score: e.score,
    summary: e.summary,
    requirements: e.requirements,
    concerns: e.concerns,
    interviewQuestions: e.interviewQuestions,
    usage: e.usage,
    costUsd: e.costUsd,
    durationMs: e.durationMs,
    steps: e.trace?.length ?? null,
    createdAt: e.createdAt.toISOString(),
  };
}

export function toEvaluationDetail(e: Evaluation): EvaluationDetailResponse {
  return { ...toEvaluationResponse(e), trace: e.trace };
}
