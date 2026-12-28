import type { AppConfigService } from '../config/env.schema.js';

/** Where AI answers come from: Claude, or the free keyword-rule stand-in. */
export type ResolvedLlmMode = 'anthropic' | 'mock';

/** LLM_MODE=auto means Claude when ANTHROPIC_API_KEY is set, the demo otherwise. */
export function resolveLlmMode(config: AppConfigService): ResolvedLlmMode {
  const mode = config.get('LLM_MODE', { infer: true });
  if (mode !== 'auto') return mode;
  return config.get('ANTHROPIC_API_KEY', { infer: true })
    ? 'anthropic'
    : 'mock';
}
