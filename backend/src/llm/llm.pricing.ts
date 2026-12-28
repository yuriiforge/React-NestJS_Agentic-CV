import { DEMO_MODEL_SUFFIX } from './llm.constants.js';
import type Anthropic from '@anthropic-ai/sdk';

/** USD per million tokens. Anthropic first-party API list prices. */
interface ModelPrice {
  input: number;
  output: number;
  cacheRead: number;
  /** 5-minute cache writes cost 1.25x the input price. */
  cacheWrite: number;
}

const price = (
  input: number,
  output: number,
  cacheRead: number,
): ModelPrice => ({
  input,
  output,
  cacheRead,
  cacheWrite: input * 1.25,
});

/**
 * Prices for the models this app may run on, including fallback models.
 * Check https://platform.claude.com/docs/en/about-claude/pricing when updating.
 */
const PRICES: Record<string, ModelPrice> = {
  'claude-opus-5-5': price(4, 20, 0.2),
  'claude-opus-5': price(5, 25, 0.5),
  'claude-opus-4-8': price(5, 25, 0.5),
  'claude-sonnet-5-5': price(2, 10, 0.1),
  'claude-sonnet-5': price(2, 10, 0.2),
  'claude-haiku-5-5': price(0.1, 0.5, 0.01),
  'claude-fable-5-2': price(8, 40, 0.2),
};

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
  cacheReadInputTokens: number;
  cacheCreationInputTokens: number;
}

export function toTokenUsage(
  usage: Anthropic.Beta.Messages.BetaUsage,
): TokenUsage {
  return {
    inputTokens: usage.input_tokens,
    outputTokens: usage.output_tokens,
    cacheReadInputTokens: usage.cache_read_input_tokens ?? 0,
    cacheCreationInputTokens: usage.cache_creation_input_tokens ?? 0,
  };
}

export const NO_USAGE: TokenUsage = {
  inputTokens: 0,
  outputTokens: 0,
  cacheReadInputTokens: 0,
  cacheCreationInputTokens: 0,
};

/** Totals over several calls, such as the steps of an agent loop. */
export function addUsage(a: TokenUsage, b: TokenUsage): TokenUsage {
  return {
    inputTokens: a.inputTokens + b.inputTokens,
    outputTokens: a.outputTokens + b.outputTokens,
    cacheReadInputTokens: a.cacheReadInputTokens + b.cacheReadInputTokens,
    cacheCreationInputTokens:
      a.cacheCreationInputTokens + b.cacheCreationInputTokens,
  };
}

/** A sum of estimates: unknown (null) if any part is unknown. */
export function addCost(a: number | null, b: number | null): number | null {
  return a === null || b === null ? null : Math.round((a + b) * 1e6) / 1e6;
}

/**
 * Estimated cost of one call in USD, or null for a model without a known price.
 * An estimate: it ignores special billing such as fallback credits.
 */
export function estimateCostUsd(
  model: string,
  usage: TokenUsage,
): number | null {
  // Demo answers are priced as what the real model would have cost.
  const p =
    PRICES[
      model.endsWith(DEMO_MODEL_SUFFIX)
        ? model.slice(0, -DEMO_MODEL_SUFFIX.length)
        : model
    ];
  if (!p) return null;
  const usd =
    (usage.inputTokens * p.input +
      usage.outputTokens * p.output +
      usage.cacheReadInputTokens * p.cacheRead +
      usage.cacheCreationInputTokens * p.cacheWrite) /
    1_000_000;
  return Math.round(usd * 1e6) / 1e6; // to a millionth of a dollar
}
