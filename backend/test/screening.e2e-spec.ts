import Anthropic from '@anthropic-ai/sdk';
import { INestApplication } from '@nestjs/common';
import { getDataSourceToken } from '@nestjs/typeorm';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { ScreeningService } from '../src/screening/screening.service.js';
import { backendEngineerPosition, candidateApplication } from './fixtures.js';
import {
  createFakeAnthropic,
  fakeMessage,
  type FakeHandler,
} from './utils/fake-anthropic.js';
import {
  fakeEvaluationMessage,
  fakeEvaluationOutput,
} from './utils/fake-evaluation.js';
import { createTestApp, resetDatabase } from './utils/test-app.js';

const UNKNOWN_ID = '00000000-0000-4000-8000-000000000000';

/** Each test candidate has one marker skill (SkillAlphaX...), so the fake can tell requests apart. */
const SCORES: Record<string, number> = {
  Alpha: 60,
  Beta: 90,
  Gamma: 30,
  Delta: 70,
  Epsilon: 50,
};
const markerOf = (params: Parameters<FakeHandler>[0]) =>
  Object.keys(SCORES).find((m) =>
    JSON.stringify(params.messages[0]!.content).includes(m),
  )!;
const verdictFor = (score: number) =>
  score >= 75 ? 'strong_fit' : score >= 45 ? 'possible_fit' : 'not_fit';

describe('Screening (e2e)', () => {
  const fake = createFakeAnthropic();
  let app: INestApplication<App>;
  let screening: ScreeningService;
  let positionId: string;
  const applicationIds: Record<string, string> = {};

  beforeAll(async () => {
    app = await createTestApp({ anthropic: fake.client });
    screening = app.get(ScreeningService);
  });

  beforeEach(async () => {
    fake.reset();
    // By default: a valid evaluation with the candidate's score.
    fake.respondWith((params) => {
      const score = SCORES[markerOf(params)]!;
      return fakeEvaluationMessage(
        fakeEvaluationOutput({ score, verdict: verdictFor(score) }),
      );
    });
    await resetDatabase(app);
    positionId = (
      await request(app.getHttpServer())
        .post('/api/positions')
        .send(backendEngineerPosition)
        .expect(201)
    ).body.id;
  });

  afterAll(async () => {
    await app.close();
  });

  const server = () => app.getHttpServer();

  async function apply(...markers: string[]) {
    for (const marker of markers) {
      const res = await request(server())
        .post(`/api/positions/${positionId}/applications`)
        .send({
          ...candidateApplication,
          fullName: `Candidate ${marker}`,
          email: `${marker.toLowerCase()}@example.com`,
          // Not the bare marker: it is part of the name, and names are redacted before Claude sees the CV.
          skills: [...candidateApplication.skills, `Skill${marker}X`],
        })
        .expect(201);
      applicationIds[marker] = res.body.id;
    }
  }

  /** Starts a run and waits until the background work is done; returns the final run. */
  async function screen(body: object = {}) {
    const started = await request(server())
      .post(`/api/positions/${positionId}/screen`)
      .send(body)
      .expect(202);
    await screening.waitFor(started.body.id);
    const final = await request(server())
      .get(`/api/screening-runs/${started.body.id}`)
      .expect(200);
    return { started: started.body, run: final.body };
  }

  it('evaluates every application in the background, then ranks them by score', async () => {
    await apply('Alpha', 'Beta', 'Gamma');

    const { started, run } = await screen();

    expect(started).toMatchObject({
      status: 'running',
      evaluator: 'single-call-v1',
      counts: { total: 3, pending: 3 },
    });
    expect(run).toMatchObject({
      status: 'completed',
      counts: { total: 3, succeeded: 3, failed: 0, skipped: 0, pending: 0 },
      maxCostUsd: 10,
    });
    expect(run.costUsd).toBeGreaterThan(0);
    expect(run.finishedAt).not.toBeNull();
    // Items keep submission order and show the outcome.
    expect(
      run.items.map((i: { fullName: string; score: number }) => [
        i.fullName,
        i.score,
      ]),
    ).toEqual([
      ['Candidate Alpha', 60],
      ['Candidate Beta', 90],
      ['Candidate Gamma', 30],
    ]);
    expect(fake.requests).toHaveLength(3);

    const ranking = await request(server())
      .get(`/api/positions/${positionId}/ranking`)
      .expect(200);
    expect(
      ranking.body.items.map(
        (e: {
          rank: number;
          application: { fullName: string };
          evaluation: { verdict: string };
        }) => [e.rank, e.application.fullName, e.evaluation.verdict],
      ),
    ).toEqual([
      [1, 'Candidate Beta', 'strong_fit'],
      [2, 'Candidate Alpha', 'possible_fit'],
      [3, 'Candidate Gamma', 'not_fit'],
    ]);
  });

  it('only screens applications this evaluator has not evaluated, unless asked to rescreen', async () => {
    await apply('Alpha', 'Beta');
    await screen();
    await apply('Gamma');
    fake.requests.length = 0;

    const { run } = await screen();
    expect(run.items.map((i: { fullName: string }) => i.fullName)).toEqual([
      'Candidate Gamma',
    ]);

    const again = await screen({ rescreen: true });
    expect(again.run.counts).toMatchObject({ total: 3, succeeded: 3 });

    // Nothing left: the run is finished at once, without calling Claude.
    fake.requests.length = 0;
    const empty = await request(server())
      .post(`/api/positions/${positionId}/screen`)
      .send({})
      .expect(202);
    expect(empty.body).toMatchObject({
      status: 'completed',
      counts: { total: 0 },
    });
    expect(fake.requests).toHaveLength(0);
  });

  it('ranks unevaluated applications last, and per evaluator', async () => {
    await apply('Alpha', 'Beta');
    await request(server())
      .post(`/api/applications/${applicationIds.Beta}/evaluations`)
      .expect(201);

    const ranking = await request(server())
      .get(`/api/positions/${positionId}/ranking`)
      .expect(200);
    expect(
      ranking.body.items.map(
        (e: { rank: number | null; evaluation: unknown }) => [
          e.rank,
          e.evaluation === null,
        ],
      ),
    ).toEqual([
      [1, false],
      [null, true],
    ]);

    const agentRanking = await request(server())
      .get(`/api/positions/${positionId}/ranking?evaluator=agent-v1`)
      .expect(200);
    expect(
      agentRanking.body.items.every((e: { rank: unknown }) => e.rank === null),
    ).toBe(true);
  });

  it('allows one running run per position (409 for a second)', async () => {
    await apply('Alpha');
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    fake.respondWith(async () => {
      await gate;
      return fakeEvaluationMessage();
    });

    const first = await request(server())
      .post(`/api/positions/${positionId}/screen`)
      .send({})
      .expect(202);
    const second = await request(server())
      .post(`/api/positions/${positionId}/screen`)
      .send({})
      .expect(409);
    expect(second.body.message).toMatch(/already in progress/);

    release();
    await screening.waitFor(first.body.id);
    // Once finished, a new run may start.
    await request(server())
      .post(`/api/positions/${positionId}/screen`)
      .send({ rescreen: true })
      .expect(202);
    await screening.waitFor(
      (
        await request(server()).get(
          `/api/positions/${positionId}/screening-runs`,
        )
      ).body.items[0].id,
    );
  });

  it('records a failed evaluation and carries on with the others', async () => {
    await apply('Alpha', 'Beta', 'Gamma');
    fake.respondWith((params) =>
      markerOf(params) === 'Beta'
        ? fakeMessage({ text: 'not json' })
        : fakeEvaluationMessage(),
    );

    const { run } = await screen();

    expect(run).toMatchObject({
      status: 'completed',
      counts: { succeeded: 2, failed: 1 },
    });
    expect(run.items[1]).toMatchObject({
      fullName: 'Candidate Beta',
      status: 'failed',
      evaluationId: null,
      error: 'The evaluation was not valid JSON',
    });
  });

  it('stops the run when Claude cannot be used, skipping the rest', async () => {
    await apply('Alpha', 'Beta', 'Gamma', 'Delta', 'Epsilon');
    fake.respondWith(() => new Anthropic.CredentialsError('no credentials'));

    const { run } = await screen();

    // 3 were in flight at once (SCREENING_CONCURRENCY); the other 2 never started.
    expect(run).toMatchObject({
      status: 'failed',
      counts: { failed: 3, skipped: 2 },
    });
    expect(run.items.at(-1).error).toMatch(
      /^Stopped: Claude is not configured/,
    );
    expect(fake.requests).toHaveLength(3);
  });

  it('starts no new evaluation once the run budget is spent', async () => {
    await apply('Alpha', 'Beta', 'Gamma', 'Delta', 'Epsilon');

    // Each fake evaluation costs $0.0014 (100 input + 50 output tokens).
    const { run } = await screen({ maxCostUsd: 0.001 });

    expect(run).toMatchObject({
      status: 'budget_exceeded',
      maxCostUsd: 0.001,
      counts: { succeeded: 3, skipped: 2 },
    });
    expect(run.items.at(-1).error).toMatch(/budget of \$0.001 was spent/);
  });

  it('marks runs left running by a previous process as interrupted', async () => {
    await apply('Alpha', 'Beta');
    const dataSource = app.get<DataSource>(getDataSourceToken());
    // What a crash leaves behind: a running run with a running and a pending item.
    const [{ id: runId }] = await dataSource.query(
      `INSERT INTO screening_runs (position_id, evaluator, max_cost_usd) VALUES ($1, 'single-call-v1', 10) RETURNING id`,
      [positionId],
    );
    await dataSource.query(
      `INSERT INTO screening_items (run_id, application_id, ordinal, status) VALUES ($1, $2, 0, 'running'), ($1, $3, 1, 'pending')`,
      [runId, applicationIds.Alpha, applicationIds.Beta],
    );

    expect(await screening.recoverInterruptedRuns()).toBe(1);

    const run = (
      await request(server()).get(`/api/screening-runs/${runId}`).expect(200)
    ).body;
    expect(run).toMatchObject({
      status: 'interrupted',
      counts: { skipped: 2 },
    });
    expect(run.items[0].error).toMatch(/interrupted by a restart/);
  });

  it('on shutdown, finishes the evaluations in flight and skips the rest', async () => {
    await apply('Alpha', 'Beta', 'Gamma', 'Delta', 'Epsilon');
    // A second app instance on the same database, to shut down mid-run.
    const other = createFakeAnthropic();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    other.respondWith(async () => {
      await gate;
      return fakeEvaluationMessage();
    });
    const doomed = await createTestApp({ anthropic: other.client });

    const started = await request(doomed.getHttpServer())
      .post(`/api/positions/${positionId}/screen`)
      .send({})
      .expect(202);
    await vi.waitFor(() => expect(other.requests).toHaveLength(3)); // 3 in flight
    const closing = doomed.close();
    release();
    await closing;

    const run = (
      await request(server())
        .get(`/api/screening-runs/${started.body.id}`)
        .expect(200)
    ).body;
    expect(run).toMatchObject({
      status: 'interrupted',
      counts: { succeeded: 3, skipped: 2 },
    });
    expect(run.items.at(-1).error).toMatch(/shut down/);
  });

  it('validates input', async () => {
    await request(server())
      .post(`/api/positions/${UNKNOWN_ID}/screen`)
      .send({})
      .expect(404);
    await request(server())
      .post(`/api/positions/${positionId}/screen`)
      .send({ evaluator: 'x' })
      .expect(400);
    await request(server())
      .post(`/api/positions/${positionId}/screen`)
      .send({ maxCostUsd: -1 })
      .expect(400);
    await request(server())
      .get(`/api/screening-runs/${UNKNOWN_ID}`)
      .expect(404);
    await request(server())
      .get(`/api/positions/${UNKNOWN_ID}/ranking`)
      .expect(404);
    await request(server())
      .get(`/api/positions/${positionId}/ranking?evaluator=x`)
      .expect(400);
    expect(fake.requests).toHaveLength(0);
  });
});
