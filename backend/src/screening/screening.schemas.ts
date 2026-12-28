import { z } from 'zod';
import {
  toApplicationSummary,
  type ApplicationSummary,
} from '../applications/applications.schemas.js';
import type { Application } from '../applications/application.entity.js';
import type { Decision, DecisionKind } from '../decisions/decision.entity.js';
import type { Verdict } from '../evaluations/evaluation-output.schema.js';
import type { Evaluation } from '../evaluations/evaluation.entity.js';
import {
  DEFAULT_EVALUATOR,
  EVALUATOR_VERSIONS,
} from '../evaluations/evaluations.schemas.js';
import { ITEM_STATUSES, type ItemStatus } from './screening-item.entity.js';
import type { RunStatus, ScreeningRun } from './screening-run.entity.js';

/** Optional body of POST /positions/:id/screen. */
export const startScreeningSchema = z
  .strictObject({
    evaluator: z.enum(EVALUATOR_VERSIONS).default(DEFAULT_EVALUATOR),
    /** false (default): only applications this evaluator hasn't evaluated yet. true: all of them again. */
    rescreen: z.boolean().default(false),
    /** Overrides SCREENING_MAX_COST_USD for this run. */
    maxCostUsd: z.number().positive().max(1000).optional(),
  })
  .prefault({});
export type StartScreeningInput = z.infer<typeof startScreeningSchema>;

export const rankingQuerySchema = z.object({
  evaluator: z.enum(EVALUATOR_VERSIONS).default(DEFAULT_EVALUATOR),
});
export type RankingQuery = z.infer<typeof rankingQuerySchema>;

// ---- Responses ----------------------------------------------------------

export interface ScreeningItemResponse {
  applicationId: string;
  fullName: string;
  status: ItemStatus;
  evaluationId: string | null;
  verdict: Verdict | null;
  score: number | null;
  error: string | null;
  startedAt: string | null;
  finishedAt: string | null;
}

export interface ScreeningRunResponse {
  id: string;
  positionId: string;
  evaluator: string;
  status: RunStatus;
  maxCostUsd: number;
  /** Estimated USD of the stored evaluations (failed attempts aren't counted). */
  costUsd: number;
  counts: Record<ItemStatus, number> & { total: number };
  items: ScreeningItemResponse[];
  createdAt: string;
  finishedAt: string | null;
}

/** A run with its items loaded with their application and evaluation. */
export function toScreeningRunResponse(
  run: ScreeningRun,
): ScreeningRunResponse {
  const items = [...run.items].sort((a, b) => a.ordinal - b.ordinal);
  const counts = Object.fromEntries(ITEM_STATUSES.map((s) => [s, 0])) as Record<
    ItemStatus,
    number
  >;
  for (const item of items) counts[item.status]++;
  const costUsd = items.reduce(
    (sum, i) => sum + (i.evaluation?.costUsd ?? 0),
    0,
  );

  return {
    id: run.id,
    positionId: run.positionId,
    evaluator: run.evaluator,
    status: run.status,
    maxCostUsd: run.maxCostUsd,
    costUsd: Math.round(costUsd * 1e6) / 1e6,
    counts: { ...counts, total: items.length },
    items: items.map((i) => ({
      applicationId: i.applicationId,
      fullName: i.application.fullName,
      status: i.status,
      evaluationId: i.evaluationId,
      verdict: i.evaluation?.verdict ?? null,
      score: i.evaluation?.score ?? null,
      error: i.error,
      startedAt: i.startedAt?.toISOString() ?? null,
      finishedAt: i.finishedAt?.toISOString() ?? null,
    })),
    createdAt: run.createdAt.toISOString(),
    finishedAt: run.finishedAt?.toISOString() ?? null,
  };
}

export interface RankingEntry {
  /** 1 for the best score; null for applications not evaluated yet. */
  rank: number | null;
  application: ApplicationSummary;
  evaluation: {
    id: string;
    verdict: Verdict;
    score: number;
    summary: string;
    createdAt: string;
  } | null;
  /** The recruiter's current decision, if there is one. */
  decision: {
    decision: DecisionKind;
    decidedBy: string;
    createdAt: string;
  } | null;
}

export interface RankingResponse {
  positionId: string;
  evaluator: string;
  items: RankingEntry[];
}

/**
 * Highest score first (ties: earlier application first); applications without
 * an evaluation by this evaluator come last, unranked.
 */
export function rankApplications(
  applications: Application[],
  latest: Map<string, Evaluation>,
  decisions: Map<string, Decision> = new Map(),
): RankingEntry[] {
  const decisionOf = (a: Application) => {
    const d = decisions.get(a.id);
    return d
      ? {
          decision: d.decision,
          decidedBy: d.decidedBy,
          createdAt: d.createdAt.toISOString(),
        }
      : null;
  };
  const evaluated = applications
    .filter((a) => latest.has(a.id))
    .sort((a, b) => latest.get(b.id)!.score - latest.get(a.id)!.score); // stable: keeps submission order on ties
  const notEvaluated = applications.filter((a) => !latest.has(a.id));

  return [
    ...evaluated.map((a, i) => {
      const e = latest.get(a.id)!;
      return {
        rank: i + 1,
        application: toApplicationSummary(a),
        evaluation: {
          id: e.id,
          verdict: e.verdict,
          score: e.score,
          summary: e.summary,
          createdAt: e.createdAt.toISOString(),
        },
        decision: decisionOf(a),
      };
    }),
    ...notEvaluated.map((a) => ({
      rank: null,
      application: toApplicationSummary(a),
      evaluation: null,
      decision: decisionOf(a),
    })),
  ];
}
