import Anthropic from '@anthropic-ai/sdk';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import {
  createFakeAnthropic,
  fakeMessage,
  type FakeAnthropic,
} from '../../test/utils/fake-anthropic.js';
import { envSchema } from '../config/env.schema.js';
import {
  ANTHROPIC_CLIENT_FACTORY,
  SERVER_SIDE_FALLBACK_BETA,
} from './llm.constants.js';
import { LlmService, textOf } from './llm.service.js';

const baseEnv = { DATABASE_URL: 'postgres://u:p@localhost:5432/db' };

async function createService(
  fake: FakeAnthropic,
  env: Record<string, string> = {},
) {
  const parsed = envSchema.parse({ ...baseEnv, ...env });
  const moduleRef = await Test.createTestingModule({
    providers: [
      LlmService,
      { provide: ConfigService, useValue: new ConfigService(parsed) },
      { provide: ANTHROPIC_CLIENT_FACTORY, useValue: () => fake.client },
    ],
  }).compile();
  return moduleRef.get(LlmService);
}

const ask = {
  max_tokens: 1000,
  messages: [{ role: 'user' as const, content: 'ping' }],
};

describe('LlmService', () => {
  it('fills in model, effort and server-side fallbacks from config', async () => {
    const fake = createFakeAnthropic([fakeMessage({ text: 'pong' })]);
    const llm = await createService(fake);

    await llm.createMessage(ask);

    expect(fake.requests[0]).toMatchObject({
      model: 'claude-opus-5-5',
      max_tokens: 1000,
      output_config: { effort: 'medium' },
      fallbacks: 'default',
      betas: [SERVER_SIDE_FALLBACK_BETA],
    });
  });

  it("keeps the caller's model, effort and extra betas", async () => {
    const fake = createFakeAnthropic([fakeMessage()]);
    const llm = await createService(fake);

    await llm.createMessage({
      ...ask,
      model: 'claude-sonnet-5-5',
      output_config: { effort: 'low' },
      betas: ['structured-outputs-2025-11-13'],
    });

    expect(fake.requests[0]).toMatchObject({
      model: 'claude-sonnet-5-5',
      output_config: { effort: 'low' },
      betas: ['structured-outputs-2025-11-13', SERVER_SIDE_FALLBACK_BETA],
    });
  });

  it('leaves fallbacks out when ANTHROPIC_FALLBACKS=false', async () => {
    const fake = createFakeAnthropic([fakeMessage()]);
    const llm = await createService(fake, {
      ANTHROPIC_FALLBACKS: 'false',
      ANTHROPIC_EFFORT: 'high',
    });

    await llm.createMessage(ask);

    expect(fake.requests[0]).not.toHaveProperty('fallbacks');
    expect(fake.requests[0]).not.toHaveProperty('betas');
    expect(fake.requests[0]?.output_config).toEqual({ effort: 'high' });
  });

  it('reports usage, estimated cost and duration', async () => {
    const fake = createFakeAnthropic([
      fakeMessage({ inputTokens: 1000, outputTokens: 500 }),
    ]);
    const llm = await createService(fake);

    const result = await llm.createMessage(ask);

    expect(result.usage).toEqual({
      inputTokens: 1000,
      outputTokens: 500,
      cacheReadInputTokens: 0,
      cacheCreationInputTokens: 0,
    });
    // 1000 x $4/M + 500 x $20/M
    expect(result.costUsd).toBeCloseTo(0.014, 6);
    expect(result.durationMs).toBeGreaterThanOrEqual(0);
  });

  it('prices the model that actually answered (after a fallback)', async () => {
    const fake = createFakeAnthropic([
      fakeMessage({
        model: 'claude-opus-4-8',
        inputTokens: 1000,
        outputTokens: 0,
      }),
    ]);
    const llm = await createService(fake);

    const result = await llm.createMessage(ask);

    expect(result.model).toBe('claude-opus-4-8');
    expect(result.costUsd).toBeCloseTo(0.005, 6); // 1000 x $5/M
  });

  it('passes API errors through unchanged', async () => {
    const rateLimited = new Anthropic.RateLimitError(
      429,
      undefined,
      'rate limited',
      new Headers(),
    );
    const fake = createFakeAnthropic([rateLimited]);
    const llm = await createService(fake);

    await expect(llm.createMessage(ask)).rejects.toBeInstanceOf(
      Anthropic.RateLimitError,
    );
  });

  it('creates the client only when first used', async () => {
    const fake = createFakeAnthropic([fakeMessage(), fakeMessage()]);
    const factory = vi.fn(() => fake.client);
    const parsed = envSchema.parse(baseEnv);
    const moduleRef = await Test.createTestingModule({
      providers: [
        LlmService,
        { provide: ConfigService, useValue: new ConfigService(parsed) },
        { provide: ANTHROPIC_CLIENT_FACTORY, useValue: factory },
      ],
    }).compile();
    const llm = moduleRef.get(LlmService);

    expect(factory).not.toHaveBeenCalled();
    await llm.createMessage(ask);
    await llm.createMessage(ask);
    expect(factory).toHaveBeenCalledTimes(1);
  });
});

describe('textOf', () => {
  it('joins text blocks and skips other blocks', () => {
    const message = fakeMessage({
      content: [
        { type: 'thinking', thinking: '', signature: 'sig' },
        { type: 'text', text: 'Hello, ', citations: null },
        { type: 'text', text: 'world', citations: null },
      ] as never,
    });
    expect(textOf(message)).toBe('Hello, world');
  });
});
