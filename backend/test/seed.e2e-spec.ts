import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types.js';
import {
  seedApplications,
  seedPositions,
} from '../src/database/seed/seed-data.js';
import { seedDatabase } from '../src/database/seed/seed.js';
import { createTestApp, resetDatabase } from './utils/test-app.js';

describe('Seed (e2e)', () => {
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

  it('loads every sample position and application', async () => {
    const result = await seedDatabase(app, { reset: false });

    expect(result).toEqual({
      status: 'seeded',
      positions: Object.keys(seedPositions).length,
      applications: seedApplications.length,
    });

    const positions = await request(app.getHttpServer())
      .get('/api/positions')
      .expect(200);
    expect(positions.body.total).toBe(Object.keys(seedPositions).length);

    const backend = positions.body.items.find((p: { title: string }) =>
      p.title.startsWith('Senior Backend'),
    );
    const candidates = await request(app.getHttpServer())
      .get(`/api/positions/${backend.id}/applications`)
      .expect(200);
    expect(candidates.body.total).toBe(
      seedApplications.filter((a) => a.position === 'backend').length,
    );
  });

  it('skips when data already exists, so a second run is harmless', async () => {
    await seedDatabase(app, { reset: false });

    const second = await seedDatabase(app, { reset: false });

    expect(second.status).toBe('skipped');
    const positions = await request(app.getHttpServer())
      .get('/api/positions')
      .expect(200);
    expect(positions.body.total).toBe(Object.keys(seedPositions).length);
  });

  it('replaces existing data with --reset', async () => {
    await seedDatabase(app, { reset: false });

    const again = await seedDatabase(app, { reset: true });

    expect(again.status).toBe('seeded');
    const positions = await request(app.getHttpServer())
      .get('/api/positions')
      .expect(200);
    expect(positions.body.total).toBe(Object.keys(seedPositions).length);
  });
});
