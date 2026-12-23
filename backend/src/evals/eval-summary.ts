import { join } from 'node:path';
import type { Verdict } from '../evaluations/evaluation-output.schema.js';
import type { EvalCase } from './eval-cases.js';
import {
  readErrors,
  readResults,
  VARIANTS,
  type ErrorRow,
  type ResultRow,
  type VariantId,
} from './eval-runner.js';
import { advances, wilson } from './grading.js';

export interface VariantSummary {
  variant: VariantId;
  evaluator: string;
  scored: number;
  /** (case, rep) pairs with no scored attempt, by failure class of their last attempt. */
  unscored: Record<string, number>;
  failedAttempts: number;
  advanceOk: { rate: number; lo: number; hi: number } | null;
  verdictExact: number | null;
  scoreInBand: number | null;
  /** Of the candidates who should be advanced, the share advanced. */
  recall: number | null;
  /** Of the candidates who should be rejected, the share rejected. */
  specificity: number | null;
  falseAdvances: string[];
  missedFits: string[];
  /** Every attempt, failed ones included; null if any cost is unknown. */
  totalCostUsd: number | null;
  costPerScoredUsd: number | null;
  medianLatencyS: number | null;
  meanToolCalls: number | null;
}

const mean = (xs: number[]) =>
  xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
const median = (xs: number[]) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
};
const rate = (rows: ResultRow[], pick: (r: ResultRow) => number) =>
  mean(rows.map(pick));

export function summarizeVariant(
  variant: VariantId,
  rows: ResultRow[],
  errors: ErrorRow[],
): VariantSummary {
  const n = rows.length;
  const ok = rows.reduce((s, r) => s + r.grade.advance_ok, 0);
  const shouldAdvance = rows.filter((r) =>
    advances(r.meta.expected as Verdict),
  );
  const shouldReject = rows.filter(
    (r) => !advances(r.meta.expected as Verdict),
  );
  const advanced = (r: ResultRow) => advances(r.meta.verdict as Verdict);

  const scoredKeys = new Set(rows.map((r) => `${r.prompt_id}#${r.rep}`));
  const lastFailure = new Map<string, string>();
  for (const e of errors) {
    const key = `${e.prompt_id}#${e.rep}`;
    if (!scoredKeys.has(key)) lastFailure.set(key, e.failure_class);
  }
  const unscored: Record<string, number> = {};
  for (const cls of lastFailure.values())
    unscored[cls] = (unscored[cls] ?? 0) + 1;

  const costs = [
    ...rows.map((r) => r.cost_usd),
    ...errors.filter((e) => e.usage).map((e) => e.cost_usd ?? null),
  ];
  // Nothing billed yet, or a price we don't know: "not measured", never $0.
  const knownCost = costs.length > 0 && costs.every((c) => c !== null);
  const total = knownCost
    ? (costs as number[]).reduce((a, b) => a + b, 0)
    : null;

  return {
    variant,
    evaluator: VARIANTS[variant],
    scored: n,
    unscored,
    failedAttempts: errors.length,
    advanceOk: n ? { rate: ok / n, ...wilson(ok, n) } : null,
    verdictExact: rate(rows, (r) => r.grade.verdict_exact),
    scoreInBand: rate(rows, (r) => r.grade.score_in_band),
    recall: shouldAdvance.length
      ? shouldAdvance.filter(advanced).length / shouldAdvance.length
      : null,
    specificity: shouldReject.length
      ? shouldReject.filter((r) => !advanced(r)).length / shouldReject.length
      : null,
    falseAdvances: shouldReject
      .filter(advanced)
      .map((r) => `${r.prompt_id}#${r.rep}`),
    missedFits: shouldAdvance
      .filter((r) => !advanced(r))
      .map((r) => `${r.prompt_id}#${r.rep}`),
    totalCostUsd: total,
    costPerScoredUsd: total !== null && n ? total / n : null,
    medianLatencyS: median(rows.map((r) => r.latency_s)),
    meanToolCalls: mean(rows.map((r) => r.tool_calls)),
  };
}

const pct = (x: number | null) =>
  x === null ? 'n/a' : `${Math.round(x * 100)}%`;
const usd = (x: number | null) =>
  x === null ? 'not measured' : `$${x.toFixed(4)}`;

/** The markdown summary: one row per variant, then one row per case. */
export async function buildSummary(
  outDir: string,
  variants: VariantId[],
  cases: EvalCase[],
) {
  const loaded = await Promise.all(
    variants.map(async (v) => {
      const dir = join(outDir, v);
      return { v, rows: await readResults(dir), errors: await readErrors(dir) };
    }),
  );
  const summaries = loaded.map(({ v, rows, errors }) =>
    summarizeVariant(v, rows, errors),
  );

  const lines = [
    '# Screening eval',
    '',
    `${cases.length} labeled cases (the seed candidates; labels in src/database/seed/seed-data.ts).`,
    'Advance OK: advanced (strong or possible fit) or rejected (not a fit) as the label says; higher is better.',
    'Failed attempts are listed separately and never counted in the rates.',
    '',
    '| Variant | Evaluator | Scored | Advance OK (95% CI) | Exact verdict | Recall | Specificity | Score in band | Not scored | Cost total | Cost / case | Median latency | Tool calls |',
    '|---|---|---|---|---|---|---|---|---|---|---|---|---|',
    ...summaries.map((s) => {
      const unscored =
        Object.entries(s.unscored)
          .map(([k, v]) => `${v} ${k}`)
          .join(', ') || '0';
      const ci = s.advanceOk
        ? `${pct(s.advanceOk.rate)} (${pct(s.advanceOk.lo)} to ${pct(s.advanceOk.hi)})`
        : 'n/a';
      return `| ${s.variant} | ${s.evaluator} | ${s.scored} | ${ci} | ${pct(s.verdictExact)} | ${pct(s.recall)} | ${pct(s.specificity)} | ${pct(s.scoreInBand)} | ${unscored} | ${usd(s.totalCostUsd)} | ${usd(s.costPerScoredUsd)} | ${s.medianLatencyS === null ? 'n/a' : `${s.medianLatencyS.toFixed(1)} s`} | ${s.meanToolCalls === null ? 'n/a' : s.meanToolCalls.toFixed(1)} |`;
    }),
    '',
  ];

  for (const s of summaries) {
    if (s.falseAdvances.length)
      lines.push(
        `- **${s.variant}** advanced non-fits: ${s.falseAdvances.join(', ')}`,
      );
    if (s.missedFits.length)
      lines.push(
        `- **${s.variant}** rejected fits: ${s.missedFits.join(', ')}`,
      );
  }
  if (summaries.some((s) => s.falseAdvances.length || s.missedFits.length))
    lines.push('');

  lines.push(
    `| Case | Tags | Expected | ${variants.join(' | ')} |`,
    `|---|---|---|${variants.map(() => '---').join('|')}|`,
  );
  for (const c of cases) {
    const cells = loaded.map(({ rows, errors }) => {
      const mine = rows
        .filter((r) => r.prompt_id === c.id)
        .sort((a, b) => a.rep - b.rep);
      const failed = errors.filter(
        (e) => e.prompt_id === c.id && !mine.some((r) => r.rep === e.rep),
      );
      const parts = [
        ...mine.map(
          (r) =>
            `${r.grade.advance_ok ? '' : '❌ '}${r.meta.verdict} ${r.meta.score}`,
        ),
        ...failed.map((e) => `failed: ${e.failure_class}`),
      ];
      return parts.join('<br>') || 'not run';
    });
    lines.push(
      `| ${c.id} | ${c.tags.slice(1).join(', ')} | ${c.expected} | ${cells.join(' | ')} |`,
    );
  }
  lines.push(
    '',
    `With ${cases.length} cases the intervals are wide: treat a difference smaller than the CI width as noise, or add reps (--reps 3).`,
  );

  return { summaries, markdown: `${lines.join('\n')}\n` };
}
