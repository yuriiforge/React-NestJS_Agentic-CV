import type { Verdict } from '../evaluations/evaluation-output.schema.js';

/**
 * Programmatic grading: the verdict is a label from a closed set, so no judge
 * model is needed. The decision that matters is advance (strong or possible
 * fit: a recruiter looks) versus reject (not a fit).
 */
export interface Grade {
  /** Headline: advanced when it should be, rejected when it should be. */
  advance_ok: number;
  /** The exact verdict matches the label. */
  verdict_exact: number;
  /** The score sits in the rubric's range for the verdict it gave. */
  score_in_band: number;
}

export const METRICS = [
  { id: 'advance_ok', label: 'Advance OK', kind: 'binary' },
  { id: 'verdict_exact', label: 'Exact verdict', kind: 'binary' },
  { id: 'score_in_band', label: 'Score in band', kind: 'binary' },
] as const;

/** The score ranges the evaluator prompt gives for each verdict. */
export const SCORE_BANDS: Record<Verdict, [number, number]> = {
  strong_fit: [75, 100],
  possible_fit: [45, 74],
  not_fit: [0, 44],
};

export const advances = (verdict: Verdict) => verdict !== 'not_fit';

export function grade(
  expected: Verdict,
  verdict: Verdict,
  score: number,
): Grade {
  const [lo, hi] = SCORE_BANDS[verdict];
  return {
    advance_ok: Number(advances(expected) === advances(verdict)),
    verdict_exact: Number(expected === verdict),
    score_in_band: Number(score >= lo && score <= hi),
  };
}

/**
 * 95% Wilson score interval for a proportion: honest at small n (unlike the
 * plain normal approximation, it never leaves [0, 1]).
 */
export function wilson(
  successes: number,
  n: number,
  z = 1.96,
): { lo: number; hi: number } {
  if (n === 0) return { lo: 0, hi: 1 };
  const p = successes / n;
  const denom = 1 + (z * z) / n;
  const center = (p + (z * z) / (2 * n)) / denom;
  const margin =
    (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / denom;
  // At 0 or n successes the bound is exactly 0 or 1 (the formula leaves float noise).
  return {
    lo: successes === 0 ? 0 : Math.max(0, center - margin),
    hi: successes === n ? 1 : Math.min(1, center + margin),
  };
}
