import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import type { AppConfigService } from '../config/env.schema.js';
import { baseDataSourceOptions } from './database.options.js';

@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: AppConfigService) => ({
        ...baseDataSourceOptions({
          DATABASE_URL: config.get('DATABASE_URL', { infer: true }),
          DB_LOGGING: config.get('DB_LOGGING', { infer: true }),
        }),
        // Entities registered with TypeOrmModule.forFeature() in feature modules.
        autoLoadEntities: true,
        migrationsRun: config.get('DB_RUN_MIGRATIONS', { infer: true }),
        // Wait for Postgres while it starts; fail fast in tests.
        retryAttempts:
          config.get('NODE_ENV', { infer: true }) === 'test' ? 0 : 5,
        retryDelay: 2000,
      }),
    }),
  ],
})
export class DatabaseModule {}
