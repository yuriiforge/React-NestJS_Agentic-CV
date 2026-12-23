import type Anthropic from '@anthropic-ai/sdk';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getDataSourceToken } from '@nestjs/typeorm';
import { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { configureApp } from '../../src/app.config.js';
import { AppModule } from '../../src/app.module.js';
import { ANTHROPIC_CLIENT_FACTORY } from '../../src/llm/llm.constants.js';

export interface TestAppOptions {
  /** Replaces the real Anthropic client, so no test calls the real API. */
  anthropic?: Anthropic;
}

/** Boots the real app (same prefix and validation as main.ts) on the test database. */
export async function createTestApp(
  options: TestAppOptions = {},
): Promise<INestApplication<App>> {
  const builder = Test.createTestingModule({ imports: [AppModule] });
  const { anthropic } = options;
  if (anthropic) {
    builder
      .overrideProvider(ANTHROPIC_CLIENT_FACTORY)
      .useValue(() => anthropic);
  }
  const moduleRef = await builder.compile();
  const app = moduleRef.createNestApplication<INestApplication<App>>();
  configureApp(app);
  await app.init();
  return app;
}

/** Empties every entity table (keeps the migrations bookkeeping). Call in beforeEach. */
export async function resetDatabase(app: INestApplication): Promise<void> {
  const dataSource = app.get<DataSource>(getDataSourceToken());
  const tables = dataSource.entityMetadatas.map(
    (meta) => `"${meta.tableName}"`,
  );
  if (tables.length > 0) {
    await dataSource.query(
      `TRUNCATE ${tables.join(', ')} RESTART IDENTITY CASCADE`,
    );
  }
}
