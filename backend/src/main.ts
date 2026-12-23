import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { AppModule } from './app.module.js';
import { configureApp } from './app.config.js';
import type { AppConfigService } from './config/env.schema.js';
import { ScreeningService } from './screening/screening.service.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  configureApp(app);
  // On SIGTERM (docker stop), let screening runs finish their in-flight evaluations.
  app.enableShutdownHooks();

  // Runs a previous process left unfinished can't continue: mark them interrupted.
  await app.get(ScreeningService).recoverInterruptedRuns();

  const config = app.get<AppConfigService>(ConfigService);
  await app.listen(config.get('PORT', { infer: true }));
}
await bootstrap();
