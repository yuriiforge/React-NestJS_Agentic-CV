import { estimateCostUsd } from './llm.pricing.js';

const usage = (input: number, output: number, cacheRead = 0, cacheWrite = 0) => ({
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
    expect(estimateCostUsd('claude-opus-5-5', usage(0, 0, 1_000_000))).toBe(0.2);
    expect(estimateCostUsd('claude-opus-5-5', usage(0, 0, 0, 1_000_000))).toBe(5);
  });

  it('returns null for an unknown model rather than guessing', () => {
    expect(estimateCostUsd('some-future-model', usage(1000, 1000))).toBeNull();
  });
});
