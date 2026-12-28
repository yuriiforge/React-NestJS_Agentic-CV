import type Anthropic from '@anthropic-ai/sdk';

/**
 * Injection token for a function that builds the Anthropic client.
 * A factory (not the client itself) so the client is created on first use:
 * the app and its tests start without credentials, and tests swap in a fake.
 */
export const ANTHROPIC_CLIENT_FACTORY = Symbol('ANTHROPIC_CLIENT_FACTORY');
export type AnthropicClientFactory = () => Anthropic;

/** Beta flag for server-side fallbacks (`fallbacks` request parameter). */
export const SERVER_SIDE_FALLBACK_BETA = 'server-side-fallback-2026-07-01';

/**
 * Appended to the model name of answers from the demo stand-in (LLM_MODE=mock),
 * so stored evaluations never pass for real Claude answers.
 */
export const DEMO_MODEL_SUFFIX = ' (demo)';
