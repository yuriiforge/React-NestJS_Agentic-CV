import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { envSchema, type AppConfigService } from './env.schema.js';

const DATABASE_URL = 'postgres://hiring:hiring@localhost:5432/hiring';

describe('envSchema', () => {
  it('applies defaults when optional variables are missing', () => {
    expect(envSchema.parse({ DATABASE_URL })).toEqual({
      NODE_ENV: 'development',
      PORT: 3000,
      DATABASE_URL,
      DB_RUN_MIGRATIONS: true,
      DB_LOGGING: false,
      ANTHROPIC_MODEL: 'claude-opus-5-5',
      ANTHROPIC_EFFORT: 'medium',
      ANTHROPIC_FALLBACKS: true,
      ANTHROPIC_TIMEOUT_MS: 120_000,
      ANTHROPIC_MAX_RETRIES: 2,
      AGENT_MAX_STEPS: 10,
      AGENT_MAX_COST_USD: 1,
      SCREENING_CONCURRENCY: 3,
      SCREENING_MAX_COST_USD: 10,
    });
  });

  it('treats ANTHROPIC_API_KEY as optional; empty means not set', () => {
    expect(envSchema.parse({ DATABASE_URL }).ANTHROPIC_API_KEY).toBeUndefined();
    expect(
      envSchema.parse({ DATABASE_URL, ANTHROPIC_API_KEY: '  ' })
        .ANTHROPIC_API_KEY,
    ).toBeUndefined();
    expect(
      envSchema.parse({ DATABASE_URL, ANTHROPIC_API_KEY: ' sk-ant-x ' })
        .ANTHROPIC_API_KEY,
    ).toBe('sk-ant-x');
  });

  it('rejects an unknown ANTHROPIC_EFFORT', () => {
    expect(
      envSchema.safeParse({ DATABASE_URL, ANTHROPIC_EFFORT: 'extreme' })
        .success,
    ).toBe(false);
  });

  it('coerces PORT from a string', () => {
    expect(envSchema.parse({ DATABASE_URL, PORT: '4000' }).PORT).toBe(4000);
  });

  it.each(['abc', '0', '70000', '3000.5', ''])('rejects PORT=%j', (port) => {
    expect(envSchema.safeParse({ DATABASE_URL, PORT: port }).success).toBe(
      false,
    );
  });

  it('rejects an unknown NODE_ENV', () => {
    expect(
      envSchema.safeParse({ DATABASE_URL, NODE_ENV: 'staging' }).success,
    ).toBe(false);
  });

  it('requires DATABASE_URL', () => {
    expect(envSchema.safeParse({}).success).toBe(false);
  });

  it.each(['postgresql://u:p@db:5432/x', 'postgres://localhost/x'])(
    'accepts DATABASE_URL=%s',
    (url) => {
      expect(envSchema.safeParse({ DATABASE_URL: url }).success).toBe(true);
    },
  );

  it.each(['mysql://u:p@db/x', 'not a url'])(
    'rejects DATABASE_URL=%s',
    (url) => {
      expect(envSchema.safeParse({ DATABASE_URL: url }).success).toBe(false);
    },
  );

  it.each([
    ['false', false],
    ['0', false],
    ['true', true],
  ])('parses DB_RUN_MIGRATIONS=%s', (value, expected) => {
    expect(
      envSchema.parse({ DATABASE_URL, DB_RUN_MIGRATIONS: value })
        .DB_RUN_MIGRATIONS,
    ).toBe(expected);
  });
});

describe('AppConfigModule', () => {
  const saved = {
    PORT: process.env.PORT,
    DATABASE_URL: process.env.DATABASE_URL,
  };

  afterEach(() => {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    vi.resetModules();
  });

  it('serves validated, typed values through ConfigService', async () => {
    process.env.PORT = '4321';
    process.env.DATABASE_URL = DATABASE_URL;
    const { AppConfigModule } = await import('./app-config.module.js');
    const moduleRef = await Test.createTestingModule({
      imports: [AppConfigModule],
    }).compile();

    const config = moduleRef.get<AppConfigService>(ConfigService);
    expect(config.get('PORT', { infer: true })).toBe(4321);
    expect(config.get('DB_RUN_MIGRATIONS', { infer: true })).toBe(true);
    await moduleRef.close();
  });

  it('fails at startup on an invalid variable', async () => {
    process.env.PORT = 'not-a-port';
    process.env.DATABASE_URL = DATABASE_URL;
    const { AppConfigModule } = await import('./app-config.module.js');

    await expect(
      Test.createTestingModule({ imports: [AppConfigModule] }).compile(),
    ).rejects.toThrow(/PORT/);
  });
});
