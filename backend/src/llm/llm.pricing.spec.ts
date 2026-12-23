import { addCost, addUsage, estimateCostUsd, NO_USAGE } from './llm.pricing.js';

const usage = (
  input: number,
  output: number,
  cacheRead = 0,
  cacheWrite = 0,
) => ({
  inputTokens: input,
  outputTokens: output,
  cacheReadInputTokens: cacheRead,
  cacheCreationInputTokens: cacheWrite,
});

describe('estimateCostUsd', () => {
  it('prices input and output per million tokens', () => {
    expect(estimateCostUsd('claude-opus-5-5', usage(1_000_000, 0))).toBe(4);
    expect(estimateCostUsd('claude-opus-5-5', usage(0, 1_000_000))).toBe(20);
  });

  it('prices cache reads and writes', () => {
    expect(estimateCostUsd('claude-opus-5-5', usage(0, 0, 1_000_000))).toBe(
      0.2,
    );
    expect(estimateCostUsd('claude-opus-5-5', usage(0, 0, 0, 1_000_000))).toBe(
      5,
    );
  });

  it('returns null for an unknown model rather than guessing', () => {
    expect(estimateCostUsd('some-future-model', usage(1000, 1000))).toBeNull();
  });
});

describe('addUsage / addCost', () => {
  it('sums every token count', () => {
    expect(addUsage(usage(1, 2, 3, 4), usage(10, 20, 30, 40))).toEqual(
      usage(11, 22, 33, 44),
    );
    expect(addUsage(NO_USAGE, usage(5, 6))).toEqual(usage(5, 6));
  });

  it('sums costs without float noise, and stays unknown once a part is unknown', () => {
    expect(addCost(0.1, 0.2)).toBe(0.3);
    expect(addCost(0.1, null)).toBeNull();
    expect(addCost(null, 0.1)).toBeNull();
  });
});
