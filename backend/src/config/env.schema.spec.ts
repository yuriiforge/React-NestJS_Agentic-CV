import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { envSchema, type AppConfigService } from './env.schema.js';

describe('envSchema', () => {
  it('applies defaults when variables are missing', () => {
    expect(envSchema.parse({})).toEqual({ NODE_ENV: 'development', PORT: 3000 });
  });

  it('coerces PORT from a string', () => {
    expect(envSchema.parse({ PORT: '4000' }).PORT).toBe(4000);
  });

  it.each(['abc', '0', '70000', '3000.5', ''])('rejects PORT=%j', (port) => {
    expect(envSchema.safeParse({ PORT: port }).success).toBe(false);
  });

  it('rejects an unknown NODE_ENV', () => {
    expect(envSchema.safeParse({ NODE_ENV: 'staging' }).success).toBe(false);
  });
});

describe('AppModule config', () => {
  const originalPort = process.env.PORT;

  afterEach(() => {
    if (originalPort === undefined) delete process.env.PORT;
    else process.env.PORT = originalPort;
    vi.resetModules();
  });

  it('serves validated, typed values through ConfigService', async () => {
    process.env.PORT = '4321';
    const { AppModule } = await import('../app.module.js');
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();

    const config = moduleRef.get<AppConfigService>(ConfigService);
    expect(config.get('PORT', { infer: true })).toBe(4321);
    await moduleRef.close();
  });

  it('fails at startup on an invalid variable', async () => {
    process.env.PORT = 'not-a-port';
    const { AppModule } = await import('../app.module.js');

    await expect(
      Test.createTestingModule({ imports: [AppModule] }).compile(),
    ).rejects.toThrow(/PORT/);
  });
});
