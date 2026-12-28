import { Module } from '@nestjs/common';
import { ApplicationsModule } from './applications/applications.module.js';
import { AuditModule } from './audit/audit.module.js';
import { AppConfigModule } from './config/app-config.module.js';
import { DatabaseModule } from './database/database.module.js';
import { DecisionsModule } from './decisions/decisions.module.js';
import { EvaluationsModule } from './evaluations/evaluations.module.js';
import { HealthController } from './health/health.controller.js';
import { LlmModule } from './llm/llm.module.js';
import { PositionsModule } from './positions/positions.module.js';
import { ScreeningModule } from './screening/screening.module.js';

@Module({
  imports: [
    AppConfigModule,
    DatabaseModule,
    LlmModule,
    AuditModule,
    PositionsModule,
    ApplicationsModule,
    EvaluationsModule,
    ScreeningModule,
    DecisionsModule,
  ],
  controllers: [HealthController],
  providers: [],
})
export class AppModule {}
