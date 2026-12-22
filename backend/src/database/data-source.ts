/**
 * DataSource for the TypeORM CLI (migrations). Not used by the Nest app.
 *
 * The CLI runs the compiled file (dist/database/data-source.js), so entities
 * keep their decorator metadata. See the migration:* scripts in package.json.
 */
import 'reflect-metadata';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { DataSource } from 'typeorm';
import { envSchema } from '../config/env.schema.js';
import { baseDataSourceOptions } from './database.options.js';

// Same .env the app reads; variables already set (e.g. by Docker) win.
if (existsSync('.env')) process.loadEnvFile('.env');

const env = envSchema.parse(process.env);

export default new DataSource({
  ...baseDataSourceOptions(env),
  entities: [join(import.meta.dirname, '..', '**', '*.entity.js')],
});
