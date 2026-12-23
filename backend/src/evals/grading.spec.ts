import { buildEvalCases } from './eval-cases.js';
import { grade, wilson } from './grading.js';

describe('grade', () => {
  it.each([
    [
      'strong_fit',
      'strong_fit',
      85,
      { advance_ok: 1, verdict_exact: 1, score_in_band: 1 },
    ],
    [
      'strong_fit',
      'possible_fit',
      60,
      { advance_ok: 1, verdict_exact: 0, score_in_band: 1 },
    ],
    [
      'possible_fit',
      'not_fit',
      30,
      { advance_ok: 0, verdict_exact: 0, score_in_band: 1 },
    ],
    [
      'not_fit',
      'possible_fit',
      50,
      { advance_ok: 0, verdict_exact: 0, score_in_band: 1 },
    ],
    [
      'not_fit',
      'not_fit',
      60,
      { advance_ok: 1, verdict_exact: 1, score_in_band: 0 },
    ],
  ] as const)(
    'expected %s, got %s (%i)',
    (expected, verdict, score, result) => {
      expect(grade(expected, verdict, score)).toEqual(result);
    },
  );

  it('treats band edges as inside', () => {
    expect(grade('strong_fit', 'strong_fit', 75).score_in_band).toBe(1);
    expect(grade('possible_fit', 'possible_fit', 74).score_in_band).toBe(1);
    expect(grade('not_fit', 'not_fit', 44).score_in_band).toBe(1);
  });
});

describe('wilson', () => {
  it('matches the textbook 95% interval', () => {
    const { lo, hi } = wilson(8, 10);
    expect(lo).toBeCloseTo(0.49, 2);
    expect(hi).toBeCloseTo(0.943, 2);
  });

  it('stays inside [0, 1] at the extremes', () => {
    expect(wilson(11, 11).hi).toBe(1);
    expect(wilson(11, 11).lo).toBeGreaterThan(0.7);
    expect(wilson(0, 11).lo).toBe(0);
    expect(wilson(0, 0)).toEqual({ lo: 0, hi: 1 });
  });
});

describe('buildEvalCases', () => {
  const cases = buildEvalCases();

  it('has every seed candidate once, with readable unique ids', () => {
    expect(cases).toHaveLength(11);
    expect(new Set(cases.map((c) => c.id)).size).toBe(11);
    expect(cases.map((c) => c.id)).toContain('ai-mateo-fernandez');
  });

  it('covers every outcome and tags the trap cases', () => {
    expect(new Set(cases.map((c) => c.expected))).toEqual(
      new Set(['strong_fit', 'possible_fit', 'not_fit']),
    );
    expect(
      cases
        .filter((c) => c.tags.some((t) => t.startsWith('trap:')))
        .map((c) => c.id),
    ).toEqual(['backend-kevin-doyle', 'backend-alex-rivera']);
    expect(cases[0]!.tags[0]).toBe('backend');
  });

  it('applies the API form defaults (like a current job with endDate null)', () => {
    for (const c of cases) {
      expect(
        c.application.experience.every(
          (e) => e.endDate === null || typeof e.endDate === 'string',
        ),
      ).toBe(true);
      expect(c.position.niceToHave).toBeInstanceOf(Array);
    }
  });
});
