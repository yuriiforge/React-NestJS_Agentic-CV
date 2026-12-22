import type { DataSourceOptions } from 'typeorm';
import type { Env } from '../config/env.schema.js';
import { migrations } from './migrations/index.js';

export type PostgresConnectionOptions = Extract<DataSourceOptions, { type: 'postgres' }>;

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
    logging: env.DB_LOGGING,
  };
}
