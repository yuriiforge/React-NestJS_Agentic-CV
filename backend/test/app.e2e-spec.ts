import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { getDataSourceToken } from '@nestjs/typeorm';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { AppModule } from './../src/app.module.js';
import { configureApp } from './../src/app.config.js';

describe('App (e2e)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();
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

  it('connects to the test database and runs migrations at startup', async () => {
    const dataSource = app.get<DataSource>(getDataSourceToken());

    const [{ db }] = await dataSource.query<{ db: string }[]>('SELECT current_database() AS db');
    expect(db).toBe('hiring_test');

    // TypeORM creates its bookkeeping table on the first migration run.
    const [{ table }] = await dataSource.query<{ table: string | null }[]>(
      `SELECT to_regclass('public.migrations')::text AS "table"`,
    );
    expect(table).toBe('migrations');
  });
});
