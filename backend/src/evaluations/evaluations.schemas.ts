import type { TokenUsage } from '../llm/llm.pricing.js';
import type {
  RequirementAssessment,
  Verdict,
} from './evaluation-output.schema.js';
import type { Evaluation } from './evaluation.entity.js';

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
  createdAt: string;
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
    createdAt: e.createdAt.toISOString(),
  };
}
