import { Controller, Get, Inject } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AppConfigService } from '../config/env.schema.js';
import { resolveLlmMode, type ResolvedLlmMode } from '../llm/llm-mode.js';
import { Public } from '../security/security.decorators.js';

export interface MetaResponse {
  /** The UI asks for the access key before anything else. */
  accessKeyRequired: boolean;
  /** `mock`: the UI says AI answers come from keyword rules, not Claude. */
  llmMode: ResolvedLlmMode;
  model: string;
}

/** What the UI needs to know before its first request. No secrets. */
@Public()
@Controller('meta')
export class MetaController {
  constructor(
    @Inject(ConfigService) private readonly config: AppConfigService,
  ) {}

  @Get()
  get(): MetaResponse {
    const { config } = this;
    return {
      accessKeyRequired: Boolean(config.get('ACCESS_KEY', { infer: true })),
      llmMode: resolveLlmMode(config),
      model: config.get('ANTHROPIC_MODEL', { infer: true }),
    };
  }
}
