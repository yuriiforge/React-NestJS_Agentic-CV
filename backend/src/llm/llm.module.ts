import Anthropic from '@anthropic-ai/sdk';
import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AppConfigService } from '../config/env.schema.js';
import {
  ANTHROPIC_CLIENT_FACTORY,
  type AnthropicClientFactory,
} from './llm.constants.js';
import { LlmService } from './llm.service.js';

@Global()
@Module({
  providers: [
    {
      provide: ANTHROPIC_CLIENT_FACTORY,
      inject: [ConfigService],
      useFactory:
        (config: AppConfigService): AnthropicClientFactory =>
        () => {
          const apiKey = config.get('ANTHROPIC_API_KEY', { infer: true });
          return new Anthropic({
            // Only pass a key when one is configured, so the SDK can otherwise
            // resolve its own credentials (e.g. an `ant auth login` profile).
            ...(apiKey ? { apiKey } : {}),
            timeout: config.get('ANTHROPIC_TIMEOUT_MS', { infer: true }),
            maxRetries: config.get('ANTHROPIC_MAX_RETRIES', { infer: true }),
          });
        },
    },
    LlmService,
  ],
  exports: [LlmService],
})
export class LlmModule {}
