import { INestApplication } from '@nestjs/common';
import { getDataSourceToken } from '@nestjs/typeorm';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { createTestApp } from './utils/test-app.js';

describe('App (e2e)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    app = await createTestApp();
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /api/health reports the database as up', () => {
    return request(app.getHttpServer())
      .get('/api/health')
      .expect(200)
      .expect((res) => {
        expect(res.body).toMatchObject({ status: 'ok', database: 'up' });
      });
  });

  it('connects to the test database and applies all migrations at startup', async () => {
    const dataSource = app.get<DataSource>(getDataSourceToken());

    const [{ db }] = await dataSource.query<{ db: string }[]>(
      'SELECT current_database() AS db',
    );
    expect(db).toBe('hiring_test');

    expect(await dataSource.showMigrations()).toBe(false); // false = nothing pending
    const [{ table }] = await dataSource.query<{ table: string | null }[]>(
      `SELECT to_regclass('public.positions')::text AS "table"`,
    );
    expect(table).toBe('positions');
  });
});
