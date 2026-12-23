import type Anthropic from '@anthropic-ai/sdk';
import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AppConfigService } from '../config/env.schema.js';
import {
  ANTHROPIC_CLIENT_FACTORY,
  SERVER_SIDE_FALLBACK_BETA,
  type AnthropicClientFactory,
} from './llm.constants.js';
import {
  estimateCostUsd,
  toTokenUsage,
  type TokenUsage,
} from './llm.pricing.js';

type BetaMessage = Anthropic.Beta.Messages.BetaMessage;
type CreateParams = Anthropic.Beta.Messages.MessageCreateParamsNonStreaming;

/** A Messages API request; the model defaults to ANTHROPIC_MODEL. */
export type LlmRequest = Omit<CreateParams, 'model'> & { model?: string };

export interface LlmResult {
  message: BetaMessage;
  /** The model that produced the answer: differs from the requested one after a fallback. */
  model: string;
  usage: TokenUsage;
  /** Estimated USD, null if the model has no known price. */
  costUsd: number | null;
  durationMs: number;
}

/**
 * The only place the app calls Claude. Fills in the defaults from config
 * (model, effort, server-side fallbacks) and measures each call.
 */
@Injectable()
export class LlmService {
  private client?: Anthropic;

  constructor(
    @Inject(ConfigService) private readonly config: AppConfigService,
    @Inject(ANTHROPIC_CLIENT_FACTORY)
    private readonly createClient: AnthropicClientFactory,
  ) {}

  get defaultModel(): string {
    return this.config.get('ANTHROPIC_MODEL', { infer: true });
  }

  async createMessage(
    request: LlmRequest,
    options?: Anthropic.RequestOptions,
  ): Promise<LlmResult> {
    const params = this.withDefaults(request);
    this.client ??= this.createClient();

    const started = performance.now();
    const message = await this.client.beta.messages.create(params, options);
    const durationMs = Math.round(performance.now() - started);

    const usage = toTokenUsage(message.usage);
    return {
      message,
      model: message.model,
      usage,
      costUsd: estimateCostUsd(message.model, usage),
      durationMs,
    };
  }

  /** The request as sent: exposed for tests and for logging what was asked. */
  withDefaults(request: LlmRequest): CreateParams {
    const params: CreateParams = {
      ...request,
      model: request.model ?? this.defaultModel,
      // A caller's own effort (or other output_config fields) wins over the default.
      output_config: {
        effort: this.config.get('ANTHROPIC_EFFORT', { infer: true }),
        ...request.output_config,
      },
    };

    if (this.config.get('ANTHROPIC_FALLBACKS', { infer: true })) {
      // "default": the API picks the fallback model by refusal category.
      params.fallbacks = request.fallbacks ?? 'default';
      params.betas = [
        ...new Set([...(request.betas ?? []), SERVER_SIDE_FALLBACK_BETA]),
      ];
    }
    return params;
  }
}

/** All text blocks of a message, joined. Thinking and tool blocks are skipped. */
export function textOf(message: BetaMessage): string {
  return message.content
    .flatMap((block) => (block.type === 'text' ? [block.text] : []))
    .join('');
}
