import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { backendEngineerPosition, candidateApplication } from './fixtures.js';
import { createFakeAnthropic } from './utils/fake-anthropic.js';
import { fakeEvaluationMessage } from './utils/fake-evaluation.js';
import type { TestAppOptions } from './utils/test-app.js';

const ACCESS_KEY = 'demo-access-key-for-tests';

async function createLikeMain(): Promise<INestApplication<App>> {
  const { NestFactory } = await import('@nestjs/core');
  const { AppModule } = await import('../src/app.module.js');
  const { configureApp } = await import('../src/app.config.js');
  const app = await NestFactory.create<INestApplication<App>>(AppModule, {
    logger: false,
  });
  configureApp(app);
  await app.init();
  return app;
}

/**
 * Boots the app with extra environment variables. Configuration is read when
 * the app's modules are first imported, so they are imported afresh here.
 */
async function bootWith(
  env: Record<string, string>,
  options: TestAppOptions = {},
): Promise<{ app: INestApplication<App>; restore: () => Promise<void> }> {
  const saved = Object.fromEntries(
    Object.keys(env).map((key) => [key, process.env[key]]),
  );
  Object.assign(process.env, env);
  vi.resetModules();
  const { createTestApp, resetDatabase } = await import('./utils/test-app.js');
  // Without a provider to override, boot exactly like main.ts: a testing
  // module builds its providers before the HTTP server exists, and
  // ServeStaticModule then serves nothing.
  const app = options.anthropic
    ? await createTestApp(options)
    : await createLikeMain();
  await resetDatabase(app);
  return {
    app,
    restore: async () => {
      await app.close();
      for (const [key, value] of Object.entries(saved)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    },
  };
}

describe('Demo deployment: access key, rate limits, demo AI, the UI (e2e)', () => {
  let app: INestApplication<App>;
  let restore: () => Promise<void>;
  let staticDir: string;
  const server = () => app.getHttpServer();
  const withKey = (req: request.Test) => req.set('X-Access-Key', ACCESS_KEY);

  beforeAll(async () => {
    // A stand-in for the built frontend.
    staticDir = mkdtempSync(join(tmpdir(), 'hiring-helper-ui-'));
    mkdirSync(join(staticDir, 'assets'));
    writeFileSync(
      join(staticDir, 'index.html'),
      '<!doctype html><title>Hiring Helper UI</title>',
    );
    writeFileSync(join(staticDir, 'assets', 'app.js'), 'console.log(1)');

    ({ app, restore } = await bootWith({
      ACCESS_KEY,
      // auto without a key: the demo stand-in.
      LLM_MODE: 'auto',
      ANTHROPIC_API_KEY: '',
      STATIC_DIR: staticDir,
      THROTTLE_LIMIT: '40',
      AI_THROTTLE_LIMIT: '2',
    }));
  });

  afterAll(async () => {
    await restore();
    rmSync(staticDir, { recursive: true, force: true });
  });

  it('tells the UI that a key is needed and that the AI is a demo, without a key', async () => {
    const res = await request(server()).get('/api/meta').expect(200);
    expect(res.body).toEqual({
      accessKeyRequired: true,
      llmMode: 'mock',
      model: 'claude-opus-5-5',
    });
  });

  it('keeps the health check open', async () => {
    await request(server()).get('/api/health').expect(200);
  });

  it('refuses API calls without the right key', async () => {
    const missing = await request(server()).get('/api/positions').expect(401);
    expect(missing.body.message).toBe('An access key is required');
    const wrong = await request(server())
      .get('/api/positions')
      .set('X-Access-Key', 'not-the-key')
      .expect(401);
    expect(wrong.body.message).toBe('Wrong access key');
    await withKey(request(server()).get('/api/positions')).expect(200);
  });

  it('serves the UI without a key, with the SPA fallback, but not for /api', async () => {
    const index = await request(server()).get('/').expect(200);
    expect(index.text).toContain('Hiring Helper UI');
    // A client-side route (react-router) gets index.html too.
    const deepLink = await request(server())
      .get('/positions/some-id/apply')
      .expect(200);
    expect(deepLink.text).toContain('Hiring Helper UI');
    const asset = await request(server()).get('/assets/app.js').expect(200);
    expect(asset.text).toBe('console.log(1)');
    // Unknown API paths stay JSON 404s (with the key) instead of the UI.
    const api = await withKey(request(server()).get('/api/nope')).expect(404);
    expect(api.body.statusCode).toBe(404);
  });

  it('evaluates with the demo AI and limits AI calls per hour', async () => {
    const position = await withKey(
      request(server()).post('/api/positions').send(backendEngineerPosition),
    ).expect(201);
    const application = await withKey(
      request(server())
        .post(`/api/positions/${position.body.id}/applications`)
        .send(candidateApplication),
    ).expect(201);
    const evaluate = () =>
      withKey(
        request(server())
          .post(`/api/applications/${application.body.id}/evaluations`)
          .send({ evaluator: 'single-call-v1' }),
      );

    const first = await evaluate().expect(201);
    expect(first.body.verdict).toMatch(/fit/);
    // Marked as a demo answer, and priced as Claude would have cost.
    expect(first.body.model).toBe('claude-opus-5-5 (demo)');
    expect(first.body.costUsd).toBeGreaterThan(0);
    expect(first.body.requirements.length).toBeGreaterThan(0);
    await evaluate().expect(201);

    const limited = await evaluate().expect(429);
    expect(limited.body.message).toBe(
      'Too many AI evaluations from this address: at most 2 an hour. Try again later.',
    );
    expect(limited.headers['retry-after-ai']).toBeDefined();
    // Batch screening counts against the same budget of AI calls.
    await withKey(
      request(server())
        .post(`/api/positions/${position.body.id}/screen`)
        .send({}),
    ).expect(429);
    // Reading is still fine.
    await withKey(
      request(server()).get(
        `/api/applications/${application.body.id}/evaluations`,
      ),
    ).expect(200);
  });

  it('limits requests per minute on every route except health', async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 45; i++) {
      statuses.push((await request(server()).get('/api/meta')).status);
    }
    // The first test already called /api/meta once this minute.
    expect(statuses.slice(0, 39).every((s) => s === 200)).toBe(true);
    expect(statuses.at(-1)).toBe(429);
    const limited = await request(server()).get('/api/meta').expect(429);
    expect(limited.body.message).toBe(
      'Too many requests. Wait a minute and try again.',
    );
    expect(Number(limited.headers['retry-after'])).toBeGreaterThan(0);

    for (let i = 0; i < 45; i++) {
      await request(server()).get('/api/health').expect(200);
    }
  });
});

describe('Daily AI budget (e2e)', () => {
  const fake = createFakeAnthropic();
  let app: INestApplication<App>;
  let restore: () => Promise<void>;
  const server = () => app.getHttpServer();

  beforeAll(async () => {
    // One fake evaluation costs about $0.0014, so the first one uses the budget up.
    ({ app, restore } = await bootWith(
      { LLM_DAILY_BUDGET_USD: '0.001' },
      { anthropic: fake.client },
    ));
  });

  afterAll(async () => {
    await restore();
  });

  it('refuses new evaluations once the last 24 hours cost the budget', async () => {
    const position = await request(server())
      .post('/api/positions')
      .send(backendEngineerPosition)
      .expect(201);
    const application = await request(server())
      .post(`/api/positions/${position.body.id}/applications`)
      .send(candidateApplication)
      .expect(201);
    const evaluate = () =>
      request(server())
        .post(`/api/applications/${application.body.id}/evaluations`)
        .send({});

    fake.enqueue(fakeEvaluationMessage());
    await evaluate().expect(201);

    fake.enqueue(fakeEvaluationMessage());
    const refused = await evaluate().expect(503);
    expect(refused.body.message).toMatch(
      /^The daily AI budget is used up \(\$0\.00 of \$0\.00 in the last 24 hours\)/,
    );
    // Claude was not called for the refused one.
    expect(fake.requests).toHaveLength(1);
  });
});
