import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { createTestApp, resetDatabase } from './utils/test-app.js';

const backendEngineer = {
  title: 'Senior Backend Engineer',
  description: 'Design and run NestJS services backed by PostgreSQL.',
  mustHave: ['TypeScript', 'NestJS', 'PostgreSQL'],
  niceToHave: ['Docker', 'LLM integrations'],
  minYearsExperience: 4,
  location: 'Kyiv / Remote',
};

describe('Positions (e2e)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    app = await createTestApp();
  });

  beforeEach(async () => {
    await resetDatabase(app);
  });

  afterAll(async () => {
    await app.close();
  });

  const create = (body: object) => request(app.getHttpServer()).post('/api/positions').send(body);

  describe('POST /api/positions', () => {
    it('creates a position and returns it', async () => {
      const res = await create(backendEngineer).expect(201);

      expect(res.body).toMatchObject({ ...backendEngineer, status: 'open' });
      expect(res.body.id).toMatch(/^[0-9a-f-]{36}$/);
      expect(Date.parse(res.body.createdAt)).not.toBeNaN();
    });

    it('applies defaults for optional fields', async () => {
      const res = await create({
        title: 'Junior Frontend Developer',
        description: 'React and TypeScript.',
        mustHave: ['React'],
      }).expect(201);

      expect(res.body).toMatchObject({ niceToHave: [], minYearsExperience: 0, location: 'Remote' });
    });

    it('rejects an invalid body with every problem listed', async () => {
      const res = await create({ title: '', mustHave: [] }).expect(400);

      const messages: string[] = res.body.message;
      expect(messages.some((m) => m.startsWith('title'))).toBe(true);
      expect(messages.some((m) => m.startsWith('description'))).toBe(true);
      expect(messages.some((m) => m.startsWith('mustHave'))).toBe(true);
    });

    it('rejects fields the API does not know', async () => {
      await create({ ...backendEngineer, status: 'closed' }).expect(400);
    });
  });

  describe('GET /api/positions/:id', () => {
    it('returns the position', async () => {
      const { body: created } = await create(backendEngineer).expect(201);

      const res = await request(app.getHttpServer())
        .get(`/api/positions/${created.id}`)
        .expect(200);

      expect(res.body).toEqual(created);
    });

    it('answers 404 for an unknown id', async () => {
      await request(app.getHttpServer())
        .get('/api/positions/00000000-0000-4000-8000-000000000000')
        .expect(404);
    });

    it('answers 400 for an id that is not a uuid', async () => {
      await request(app.getHttpServer()).get('/api/positions/123').expect(400);
    });
  });

  describe('GET /api/positions', () => {
    it('lists newest first with paging info', async () => {
      await create({ ...backendEngineer, title: 'First' }).expect(201);
      await create({ ...backendEngineer, title: 'Second' }).expect(201);
      await create({ ...backendEngineer, title: 'Third' }).expect(201);

      const res = await request(app.getHttpServer())
        .get('/api/positions?limit=2')
        .expect(200);

      expect(res.body.total).toBe(3);
      expect(res.body.limit).toBe(2);
      expect(res.body.offset).toBe(0);
      expect(res.body.items.map((p: { title: string }) => p.title)).toEqual(['Third', 'Second']);

      const next = await request(app.getHttpServer())
        .get('/api/positions?limit=2&offset=2')
        .expect(200);
      expect(next.body.items.map((p: { title: string }) => p.title)).toEqual(['First']);
    });

    it('filters by status', async () => {
      await create(backendEngineer).expect(201);

      const open = await request(app.getHttpServer()).get('/api/positions?status=open').expect(200);
      const closed = await request(app.getHttpServer())
        .get('/api/positions?status=closed')
        .expect(200);

      expect(open.body.total).toBe(1);
      expect(closed.body.total).toBe(0);
    });

    it('rejects invalid paging', async () => {
      await request(app.getHttpServer()).get('/api/positions?limit=500').expect(400);
    });
  });
});
