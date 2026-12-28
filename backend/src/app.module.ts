import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ServeStaticModule } from '@nestjs/serve-static';
import { ApplicationsModule } from './applications/applications.module.js';
import { AuditModule } from './audit/audit.module.js';
import { AppConfigModule } from './config/app-config.module.js';
import type { AppConfigService } from './config/env.schema.js';
import { DatabaseModule } from './database/database.module.js';
import { DecisionsModule } from './decisions/decisions.module.js';
import { EvaluationsModule } from './evaluations/evaluations.module.js';
import { HealthController } from './health/health.controller.js';
import { LlmModule } from './llm/llm.module.js';
import { MetaController } from './meta/meta.controller.js';
import { PositionsModule } from './positions/positions.module.js';
import { ScreeningModule } from './screening/screening.module.js';
import { SecurityModule } from './security/security.module.js';

@Module({
  imports: [
    AppConfigModule,
    // First, so its global guards (rate limits, access key) run before any other.
    SecurityModule,
    // In the production image the API also serves the built UI (STATIC_DIR):
    // one origin, and any non-/api path falls back to index.html for the router.
    ServeStaticModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: AppConfigService) => {
        const rootPath = config.get('STATIC_DIR', { infer: true });
        return rootPath ? [{ rootPath, exclude: /^\/api(\/|$)/ }] : [];
      },
    }),
    DatabaseModule,
    LlmModule,
    AuditModule,
    PositionsModule,
    ApplicationsModule,
    EvaluationsModule,
    ScreeningModule,
    DecisionsModule,
  ],
  controllers: [HealthController, MetaController],
  providers: [],
})
export class AppModule {}
