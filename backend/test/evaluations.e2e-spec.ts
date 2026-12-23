import Anthropic from '@anthropic-ai/sdk';
import { INestApplication } from '@nestjs/common';
import { getDataSourceToken } from '@nestjs/typeorm';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { backendEngineerPosition, candidateApplication } from './fixtures.js';
import {
  createFakeAnthropic,
  fakeMessage,
  fakeToolUse,
} from './utils/fake-anthropic.js';
import {
  fakeEvaluationMessage,
  fakeEvaluationOutput,
} from './utils/fake-evaluation.js';
import { createTestApp, resetDatabase } from './utils/test-app.js';

const UNKNOWN_ID = '00000000-0000-4000-8000-000000000000';

describe('Evaluations (e2e)', () => {
  const fake = createFakeAnthropic();
  let app: INestApplication<App>;
  let applicationId: string;

  beforeAll(async () => {
    app = await createTestApp({ anthropic: fake.client });
  });

  beforeEach(async () => {
    fake.reset();
    await resetDatabase(app);
    const position = await request(app.getHttpServer())
      .post('/api/positions')
      .send(backendEngineerPosition)
      .expect(201);
    const application = await request(app.getHttpServer())
      .post(`/api/positions/${position.body.id}/applications`)
      .send(candidateApplication)
      .expect(201);
    applicationId = application.body.id;
  });

  afterAll(async () => {
    await app.close();
  });

  const evaluate = (id = applicationId) =>
    request(app.getHttpServer()).post(`/api/applications/${id}/evaluations`);
  const list = (id = applicationId) =>
    request(app.getHttpServer()).get(`/api/applications/${id}/evaluations`);

  describe('POST /api/applications/:id/evaluations', () => {
    it('evaluates with Claude, stores the result and returns it', async () => {
      fake.enqueue(
        fakeEvaluationMessage(fakeEvaluationOutput(), {
          inputTokens: 2000,
          outputTokens: 1000,
        }),
      );

      const res = await evaluate().expect(201);

      expect(res.body).toMatchObject({
        applicationId,
        evaluator: 'single-call-v1',
        model: 'claude-opus-5-5',
        verdict: 'strong_fit',
        score: 85,
        summary: 'Strong NestJS and Postgres background.',
        concerns: [],
        interviewQuestions: [
          'How did you run Postgres migrations with zero downtime?',
        ],
        usage: { inputTokens: 2000, outputTokens: 1000 },
        costUsd: 0.028,
      });
      expect(res.body.requirements).toHaveLength(5);
      expect(res.body.requirements[0]).toEqual({
        requirement: 'TypeScript',
        kind: 'must_have',
        status: 'met',
        evidence: 'Used TypeScript at Fintech Co',
      });
      expect(fake.requests).toHaveLength(1);
    });

    it('keeps every run, newest first', async () => {
      fake.enqueue(
        fakeEvaluationMessage(
          fakeEvaluationOutput({ verdict: 'possible_fit', score: 60 }),
        ),
        fakeEvaluationMessage(
          fakeEvaluationOutput({ verdict: 'strong_fit', score: 80 }),
        ),
      );
      await evaluate().expect(201);
      await evaluate().expect(201);

      const res = await list().expect(200);

      expect(res.body.items.map((e: { score: number }) => e.score)).toEqual([
        80, 60,
      ]);
      // Numeric cost comes back as a number, not Postgres's string.
      expect(typeof res.body.items[0].costUsd).toBe('number');
    });

    it('answers 404 for an unknown application without calling Claude', async () => {
      await evaluate(UNKNOWN_ID).expect(404);
      await evaluate('abc').expect(400);
      expect(fake.requests).toHaveLength(0);
    });

    it('answers 502 and stores nothing when the answer is unusable', async () => {
      const output = fakeEvaluationOutput();
      fake.enqueue(
        fakeEvaluationMessage({
          ...output,
          requirements: output.requirements.slice(1),
        }),
      );

      const res = await evaluate().expect(502);

      expect(res.body.message).toMatch(/not assessed: "TypeScript"/);
      expect((await list().expect(200)).body.items).toEqual([]);
    });

    it('answers 502 when Claude declines', async () => {
      fake.enqueue(fakeMessage({ text: '', stopReason: 'refusal' }));

      const res = await evaluate().expect(502);
      expect(res.body.message).toMatch(/declined/);
    });

    it('answers 503 when Claude is not configured', async () => {
      fake.enqueue(new Anthropic.CredentialsError('no credentials'));

      const res = await evaluate().expect(503);
      expect(res.body.message).toMatch(/ANTHROPIC_API_KEY/);
    });

    it('answers 503 when rate limited', async () => {
      fake.enqueue(
        new Anthropic.RateLimitError(
          429,
          undefined,
          'rate limited',
          new Headers(),
        ),
      );

      await evaluate().expect(503);
    });
  });

  describe('choosing the evaluator', () => {
    it('uses the single-call baseline by default (no trace)', async () => {
      fake.enqueue(fakeEvaluationMessage());

      const res = await evaluate().expect(201);

      expect(res.body).toMatchObject({
        evaluator: 'single-call-v1',
        steps: null,
        trace: null,
      });
    });

    it('runs the agent on request and stores its trace', async () => {
      fake.enqueue(
        fakeToolUse([
          {
            name: 'search_cv',
            input: { query: 'NestJS', section: 'experience' },
          },
        ]),
        fakeToolUse([
          { name: 'submit_evaluation', input: fakeEvaluationOutput() },
        ]),
      );

      const res = await evaluate().send({ evaluator: 'agent-v1' }).expect(201);

      expect(res.body).toMatchObject({
        evaluator: 'agent-v1',
        verdict: 'strong_fit',
        steps: 2,
      });
      expect(res.body.trace[0].toolCalls[0]).toMatchObject({
        name: 'search_cv',
        input: { query: 'NestJS', section: 'experience' },
        isError: false,
      });
      expect(fake.requests).toHaveLength(2);

      // The list leaves traces out; the detail endpoint has it.
      const listed = (await list().expect(200)).body.items[0];
      expect(listed).toMatchObject({ id: res.body.id, steps: 2 });
      expect(listed).not.toHaveProperty('trace');
      const detail = await request(app.getHttpServer())
        .get(`/api/evaluations/${res.body.id}`)
        .expect(200);
      expect(detail.body).toEqual(res.body);
    });

    it('answers 400 for an unknown evaluator without calling Claude', async () => {
      const res = await evaluate().send({ evaluator: 'gpt-judge' }).expect(400);

      expect(res.body.message).toEqual([expect.stringMatching(/^evaluator: /)]);
      expect(fake.requests).toHaveLength(0);
    });

    it('answers 502 when the agent stops without an evaluation', async () => {
      fake.enqueue(fakeMessage({ text: '', stopReason: 'refusal' }));

      await evaluate().send({ evaluator: 'agent-v1' }).expect(502);
      expect((await list().expect(200)).body.items).toEqual([]);
    });
  });

  describe('GET /api/evaluations/:id', () => {
    it('answers 404 for an unknown id', async () => {
      await request(app.getHttpServer())
        .get(`/api/evaluations/${UNKNOWN_ID}`)
        .expect(404);
    });
  });

  describe('GET /api/applications/:id/evaluations', () => {
    it('is empty before the first evaluation and 404 for an unknown application', async () => {
      expect((await list().expect(200)).body).toEqual({ items: [] });
      await list(UNKNOWN_ID).expect(404);
    });
  });

  it('deleting an application deletes its evaluations', async () => {
    fake.enqueue(fakeEvaluationMessage());
    await evaluate().expect(201);
    const dataSource = app.get<DataSource>(getDataSourceToken());

    await dataSource.query('DELETE FROM applications WHERE id = $1', [
      applicationId,
    ]);

    const [{ count }] = await dataSource.query(
      'SELECT count(*)::int AS count FROM evaluations',
    );
    expect(count).toBe(0);
  });
});
