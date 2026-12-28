import Anthropic from '@anthropic-ai/sdk';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { ScreeningService } from '../src/screening/screening.service.js';
import { backendEngineerPosition, candidateApplication } from './fixtures.js';
import { createFakeAnthropic } from './utils/fake-anthropic.js';
import {
  fakeEvaluationMessage,
  fakeEvaluationOutput,
} from './utils/fake-evaluation.js';
import { createTestApp, resetDatabase } from './utils/test-app.js';

const UNKNOWN_ID = '00000000-0000-4000-8000-000000000000';

describe('Decisions and the audit log (e2e)', () => {
  const fake = createFakeAnthropic();
  let app: INestApplication<App>;
  let positionId: string;
  let applicationId: string;
  const server = () => app.getHttpServer();

  beforeAll(async () => {
    app = await createTestApp({ anthropic: fake.client });
  });

  beforeEach(async () => {
    fake.reset();
    await resetDatabase(app);
    positionId = (
      await request(server())
        .post('/api/positions')
        .send(backendEngineerPosition)
        .expect(201)
    ).body.id;
    applicationId = (
      await request(server())
        .post(`/api/positions/${positionId}/applications`)
        .send(candidateApplication)
        .expect(201)
    ).body.id;
  });

  afterAll(async () => {
    await app.close();
  });

  const decide = (body: object, id = applicationId) =>
    request(server()).post(`/api/applications/${id}/decisions`).send(body);
  const evaluate = async (verdict: 'strong_fit' | 'not_fit' = 'strong_fit') => {
    fake.enqueue(
      fakeEvaluationMessage(
        fakeEvaluationOutput({
          verdict,
          score: verdict === 'not_fit' ? 20 : 85,
        }),
      ),
    );
    return (
      await request(server())
        .post(`/api/applications/${applicationId}/evaluations`)
        .expect(201)
    ).body as { id: string };
  };
  const auditFor = async (query: string) =>
    (await request(server()).get(`/api/audit-events?${query}`).expect(200))
      .body as {
      items: Array<{
        action: string;
        actor: string;
        subjectId: string | null;
        details: Record<string, unknown>;
      }>;
      total: number;
    };

  describe('POST /api/applications/:id/decisions', () => {
    it('records a decision without an evaluation', async () => {
      const res = await decide({ decision: 'reject' }).expect(201);
      expect(res.body).toMatchObject({
        applicationId,
        decision: 'reject',
        reason: '',
        decidedBy: 'recruiter',
        evaluationId: null,
        evaluationVerdict: null,
        followsVerdict: null,
      });
    });

    it('says whether the decision follows the AI verdict it was based on', async () => {
      const evaluation = await evaluate('strong_fit');

      const follows = await decide({
        decision: 'advance',
        evaluationId: evaluation.id,
        decidedBy: 'Yurii',
      }).expect(201);
      expect(follows.body).toMatchObject({
        evaluationVerdict: 'strong_fit',
        followsVerdict: true,
        decidedBy: 'Yurii',
      });

      const overrides = await decide({
        decision: 'reject',
        evaluationId: evaluation.id,
        reason: 'Salary expectations far above the budget',
      }).expect(201);
      expect(overrides.body.followsVerdict).toBe(false);
    });

    it('keeps the history, newest (current) first', async () => {
      await decide({ decision: 'advance' }).expect(201);
      await decide({ decision: 'reject', reason: 'Changed my mind' }).expect(
        201,
      );

      const res = await request(server())
        .get(`/api/applications/${applicationId}/decisions`)
        .expect(200);
      expect(
        res.body.items.map((d: { decision: string }) => d.decision),
      ).toEqual(['reject', 'advance']);
    });

    it('rejects an evaluation of another application', async () => {
      const evaluation = await evaluate();
      const other = await request(server())
        .post(`/api/positions/${positionId}/applications`)
        .send({ ...candidateApplication, email: 'someone.else@example.com' })
        .expect(201);

      const res = await decide(
        { decision: 'advance', evaluationId: evaluation.id },
        other.body.id,
      ).expect(400);
      expect(res.body.message).toContain('another application');
    });

    it('validates the request', async () => {
      await decide({ decision: 'maybe' }).expect(400);
      await decide({ decision: 'advance', extra: 1 }).expect(400);
      await decide({ decision: 'advance', evaluationId: UNKNOWN_ID }).expect(
        404,
      );
      await decide({ decision: 'advance' }, UNKNOWN_ID).expect(404);
    });

    it('shows the current decision in the ranking', async () => {
      await evaluate();
      await decide({ decision: 'advance', decidedBy: 'Yurii' }).expect(201);

      const ranking = await request(server())
        .get(`/api/positions/${positionId}/ranking`)
        .expect(200);
      expect(ranking.body.items[0]).toMatchObject({
        rank: 1,
        decision: { decision: 'advance', decidedBy: 'Yurii' },
      });
    });
  });

  describe('GET /api/audit-events', () => {
    it('records what happened to an application, newest first, without contact details', async () => {
      const evaluation = await evaluate();
      await decide({ decision: 'advance', evaluationId: evaluation.id }).expect(
        201,
      );

      const log = await auditFor(`applicationId=${applicationId}`);
      expect(log.items.map((e) => [e.action, e.actor])).toEqual([
        ['decision.recorded', 'recruiter'],
        ['evaluation.created', 'recruiter'],
        ['application.submitted', 'candidate'],
      ]);
      expect(log.items[0]!.details).toMatchObject({
        decision: 'advance',
        verdict: 'strong_fit',
        followsVerdict: true,
      });
      expect(log.items[1]).toMatchObject({
        subjectId: evaluation.id,
        details: {
          evaluator: 'single-call-v1',
          verdict: 'strong_fit',
          score: 85,
        },
      });
      const text = JSON.stringify(log).toLowerCase();
      expect(text).not.toContain(candidateApplication.email);
      expect(text).not.toContain('olena');
    });

    it('records a failed evaluation with the reason', async () => {
      fake.enqueue(new Anthropic.CredentialsError('no key'));
      await request(server())
        .post(`/api/applications/${applicationId}/evaluations`)
        .expect(503);

      const log = await auditFor(
        `applicationId=${applicationId}&action=evaluation.failed`,
      );
      expect(log.total).toBe(1);
      expect(log.items[0]!.details.error).toContain('Claude is not configured');
    });

    it('records a screening run, its evaluations as the system', async () => {
      fake.respondWith(() => fakeEvaluationMessage(fakeEvaluationOutput()));
      const run = await request(server())
        .post(`/api/positions/${positionId}/screen`)
        .expect(202);
      await app.get(ScreeningService).waitFor(run.body.id);

      const log = await auditFor(`positionId=${positionId}`);
      expect(log.items.map((e) => [e.action, e.actor])).toEqual([
        ['screening.finished', 'system'],
        ['evaluation.created', 'system'],
        ['screening.started', 'recruiter'],
        ['application.submitted', 'candidate'],
        ['position.created', 'recruiter'],
      ]);
      expect(log.items[0]!.details).toMatchObject({ status: 'completed' });
      expect(log.items[1]!.details.screeningRunId).toBe(run.body.id);
    });

    it('validates the filters', async () => {
      await request(server())
        .get('/api/audit-events?positionId=nope')
        .expect(400);
      await request(server())
        .get('/api/audit-events?action=deleted')
        .expect(400);
    });
  });
});
