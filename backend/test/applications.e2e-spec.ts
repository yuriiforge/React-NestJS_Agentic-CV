import { INestApplication } from '@nestjs/common';
import { getDataSourceToken } from '@nestjs/typeorm';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { backendEngineerPosition, candidateApplication } from './fixtures.js';
import { createTestApp, resetDatabase } from './utils/test-app.js';

const UNKNOWN_ID = '00000000-0000-4000-8000-000000000000';

describe('Applications (e2e)', () => {
  let app: INestApplication<App>;
  let positionId: string;

  beforeAll(async () => {
    app = await createTestApp();
  });

  beforeEach(async () => {
    await resetDatabase(app);
    const res = await request(app.getHttpServer())
      .post('/api/positions')
      .send(backendEngineerPosition)
      .expect(201);
    positionId = res.body.id;
  });

  afterAll(async () => {
    await app.close();
  });

  const apply = (body: object, toPosition = positionId) =>
    request(app.getHttpServer())
      .post(`/api/positions/${toPosition}/applications`)
      .send(body);

  describe('POST /api/positions/:positionId/applications', () => {
    it('stores the full CV and returns it', async () => {
      const res = await apply(candidateApplication).expect(201);

      expect(res.body).toMatchObject({ ...candidateApplication, positionId });
      expect(res.body.id).toMatch(/^[0-9a-f-]{36}$/);
      expect(Date.parse(res.body.submittedAt)).not.toBeNaN();
    });

    it('accepts a minimal form', async () => {
      const res = await apply({
        fullName: 'Taras Shevchuk',
        email: 'taras@example.com',
        totalYearsExperience: 1,
        skills: ['TypeScript'],
      }).expect(201);

      expect(res.body).toMatchObject({
        experience: [],
        education: [],
        phone: null,
        links: [],
      });
    });

    it('answers 404 for an unknown position', async () => {
      await apply(candidateApplication, UNKNOWN_ID).expect(404);
    });

    it('answers 409 when the position is closed', async () => {
      const dataSource = app.get<DataSource>(getDataSourceToken());
      await dataSource.query(
        `UPDATE positions SET status = 'closed' WHERE id = $1`,
        [positionId],
      );

      const res = await apply(candidateApplication).expect(409);
      expect(res.body.message).toMatch(/closed/);
    });

    it('answers 409 for a second application with the same email (any case)', async () => {
      await apply(candidateApplication).expect(201);

      await apply({
        ...candidateApplication,
        email: 'OLENA.Kovalenko@Example.com',
      }).expect(409);
    });

    it('allows the same candidate to apply to a different position', async () => {
      const other = await request(app.getHttpServer())
        .post('/api/positions')
        .send({ ...backendEngineerPosition, title: 'Staff Engineer' })
        .expect(201);

      await apply(candidateApplication).expect(201);
      await apply(candidateApplication, other.body.id).expect(201);
    });

    it('points validation errors at the exact field', async () => {
      const res = await apply({
        ...candidateApplication,
        experience: [
          { ...candidateApplication.experience[1], endDate: '2018-01' },
        ],
      }).expect(400);

      expect(res.body.message).toEqual([
        expect.stringMatching(
          /^experience\.0\.endDate: endDate cannot be before startDate/,
        ),
      ]);
    });
  });

  describe('GET /api/positions/:positionId/applications', () => {
    it("lists only that position's candidates as summaries, newest first", async () => {
      await apply(candidateApplication).expect(201);
      await apply({
        ...candidateApplication,
        fullName: 'Second',
        email: 'second@example.com',
      }).expect(201);
      const other = await request(app.getHttpServer())
        .post('/api/positions')
        .send({ ...backendEngineerPosition, title: 'Other' })
        .expect(201);
      await apply(candidateApplication, other.body.id).expect(201);

      const res = await request(app.getHttpServer())
        .get(`/api/positions/${positionId}/applications`)
        .expect(200);

      expect(res.body.total).toBe(2);
      expect(
        res.body.items.map((a: { fullName: string }) => a.fullName),
      ).toEqual(['Second', 'Olena Kovalenko']);
      expect(res.body.items[1]).toMatchObject({
        currentTitle: 'Backend Engineer at Fintech Co',
        totalYearsExperience: 6,
      });
      // Summaries leave out the long parts of the CV.
      expect(res.body.items[1]).not.toHaveProperty('coverLetter');
      expect(res.body.items[1]).not.toHaveProperty('experience');
    });

    it('answers 404 for an unknown position', async () => {
      await request(app.getHttpServer())
        .get(`/api/positions/${UNKNOWN_ID}/applications`)
        .expect(404);
    });
  });

  describe('GET /api/applications/:id', () => {
    it('returns the full application', async () => {
      const { body: created } = await apply(candidateApplication).expect(201);

      const res = await request(app.getHttpServer())
        .get(`/api/applications/${created.id}`)
        .expect(200);

      expect(res.body).toEqual(created);
    });

    it('answers 404 for an unknown id and 400 for a non-uuid', async () => {
      await request(app.getHttpServer())
        .get(`/api/applications/${UNKNOWN_ID}`)
        .expect(404);
      await request(app.getHttpServer())
        .get('/api/applications/abc')
        .expect(400);
    });
  });
});
