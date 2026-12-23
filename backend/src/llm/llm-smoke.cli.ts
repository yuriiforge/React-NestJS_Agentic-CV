/**
 * One tiny real request to the Anthropic API, to check credentials and config.
 *   npm run llm:smoke              (host; reads backend/.env)
 *   npm run llm:smoke  (root)      (inside the API container)
 *
 * Costs a fraction of a cent. Prints the model that answered, tokens, cost and latency.
 */
import 'reflect-metadata';
import Anthropic from '@anthropic-ai/sdk';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppConfigModule } from '../config/app-config.module.js';
import { LlmModule } from './llm.module.js';
import { LlmService, textOf } from './llm.service.js';

/** Only config and the LLM client: no database, no HTTP server. */
@Module({ imports: [AppConfigModule, LlmModule] })
class LlmSmokeModule {}

async function main(): Promise<void> {
  const app = await NestFactory.createApplicationContext(LlmSmokeModule, {
    logger: ['error', 'warn'],
  });
  try {
    const llm = app.get(LlmService);
    const result = await llm.createMessage({
      max_tokens: 2000,
      output_config: { effort: 'low' },
      messages: [
        { role: 'user', content: 'Reply with exactly one word: pong' },
      ],
    });

    const { message } = result;
    if (message.stop_reason === 'refusal') {
      const details = message.stop_details;
      const category = details?.type === 'refusal' ? details.category : null;
      console.log(`Refused (${category ?? 'no category'}).`);
      process.exitCode = 1;
      return;
    }
    console.log(`Reply:       ${textOf(message).trim()}`);
    console.log(`Requested:   ${llm.defaultModel}`);
    console.log(`Answered by: ${result.model}`);
    console.log(`Stop reason: ${message.stop_reason}`);
    console.log(
      `Tokens:      ${result.usage.inputTokens} in / ${result.usage.outputTokens} out`,
    );
    console.log(
      `Cost:        ${result.costUsd === null ? 'unknown model price' : `$${result.costUsd.toFixed(6)}`}`,
    );
    console.log(`Latency:     ${result.durationMs} ms`);
  } finally {
    await app.close();
  }
}

main().catch((error: unknown) => {
  if (error instanceof Anthropic.CredentialsError) {
    console.error(
      'No Anthropic credentials found: run `ant auth login`, or set ANTHROPIC_API_KEY in backend/.env.',
    );
  } else if (error instanceof Anthropic.AuthenticationError) {
    console.error(
      'Authentication failed: the API key was rejected. Check ANTHROPIC_API_KEY in backend/.env.',
    );
  } else if (error instanceof Anthropic.PermissionDeniedError) {
    console.error(`Permission denied: ${error.message}`);
  } else if (error instanceof Anthropic.NotFoundError) {
    console.error(`Not found (check ANTHROPIC_MODEL): ${error.message}`);
  } else if (error instanceof Anthropic.RateLimitError) {
    console.error('Rate limited: wait a moment and retry.');
  } else if (error instanceof Anthropic.APIError) {
    console.error(`API error ${error.status ?? ''}: ${error.message}`);
  } else {
    console.error(error);
  }
  process.exitCode = 1;
});
