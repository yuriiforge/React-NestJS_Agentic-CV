import { z } from 'zod';
import { DEFAULT_ACTOR } from '../audit/audit.service.js';
import type { Verdict } from '../evaluations/evaluation-output.schema.js';
import {
  DECISIONS,
  type Decision,
  type DecisionKind,
} from './decision.entity.js';

/** Body of POST /applications/:id/decisions. */
export const recordDecisionSchema = z.strictObject({
  decision: z.enum(DECISIONS),
  /** Why: shown in the history, and the place to explain overriding the AI. */
  reason: z.string().trim().max(2000).default(''),
  /** There are no user accounts yet: who decided, as they want it shown. */
  decidedBy: z.string().trim().min(1).max(100).default(DEFAULT_ACTOR),
  /** The evaluation the decision is based on; it must belong to this application. */
  evaluationId: z.uuid().nullable().default(null),
});
export type RecordDecisionInput = z.infer<typeof recordDecisionSchema>;

/** Whether the decision goes the way the AI's verdict pointed. */
export function followsVerdict(
  decision: DecisionKind,
  verdict: Verdict,
): boolean {
  return decision === 'advance' ? verdict !== 'not_fit' : verdict === 'not_fit';
}

export interface DecisionResponse {
  id: string;
  applicationId: string;
  decision: DecisionKind;
  reason: string;
  decidedBy: string;
  evaluationId: string | null;
  /** The AI's verdict in that evaluation, and whether the decision agrees with it. */
  evaluationVerdict: Verdict | null;
  followsVerdict: boolean | null;
  createdAt: string;
}

export interface DecisionListResponse {
  items: DecisionResponse[];
}

/** A decision with its evaluation loaded (or null). */
export function toDecisionResponse(d: Decision): DecisionResponse {
  const verdict = d.evaluation?.verdict ?? null;
  return {
    id: d.id,
    applicationId: d.applicationId,
    decision: d.decision,
    reason: d.reason,
    decidedBy: d.decidedBy,
    evaluationId: d.evaluationId,
    evaluationVerdict: verdict,
    followsVerdict: verdict ? followsVerdict(d.decision, verdict) : null,
    createdAt: d.createdAt.toISOString(),
  };
}
