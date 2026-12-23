import type { DataSourceOptions } from 'typeorm';
import type { Env } from '../config/env.schema.js';
import { migrations } from './migrations/index.js';

export type PostgresConnectionOptions = Extract<
  DataSourceOptions,
  { type: 'postgres' }
>;

/**
 * Options shared by the Nest app (database.module.ts) and the TypeORM CLI
 * (data-source.ts), so both always talk to the database the same way.
 */
export function baseDataSourceOptions(
  env: Pick<Env, 'DATABASE_URL' | 'DB_LOGGING'>,
): PostgresConnectionOptions {
  return {
    type: 'postgres',
    url: env.DATABASE_URL,
    // Never let TypeORM alter the schema on its own: it can drop columns and data.
    // Every schema change is a reviewed migration.
    synchronize: false,
    migrations,
    migrationsTableName: 'migrations',
    // uuid primary keys default to gen_random_uuid(), built into Postgres 13+,
    // instead of uuid_generate_v4() from the uuid-ossp extension.
    uuidExtension: 'pgcrypto',
    // Never CREATE EXTENSION at startup (needs superuser); migrations do it if ever needed.
    installExtensions: false,
    logging: env.DB_LOGGING,
  };
}
