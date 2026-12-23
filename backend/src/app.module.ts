import { Module } from '@nestjs/common';
import { ApplicationsModule } from './applications/applications.module.js';
import { AppConfigModule } from './config/app-config.module.js';
import { DatabaseModule } from './database/database.module.js';
import { HealthController } from './health/health.controller.js';
import { LlmModule } from './llm/llm.module.js';
import { PositionsModule } from './positions/positions.module.js';

@Module({
  imports: [AppConfigModule, DatabaseModule, LlmModule, PositionsModule, ApplicationsModule],
  controllers: [HealthController],
  providers: [],
})
export class AppModule {}
