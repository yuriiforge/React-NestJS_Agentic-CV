import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Server } from 'node:http';
import { AppModule } from './app.module.js';
import { configureApp } from './app.config.js';
import type { AppConfigService } from './config/env.schema.js';
import { seedDatabase } from './database/seed/seed.js';
import { resolveLlmMode } from './llm/llm-mode.js';
import { ScreeningService } from './screening/screening.service.js';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  const config = app.get<AppConfigService>(ConfigService);
  const logger = new Logger('Bootstrap');

  configureApp(app);
  // Behind a proxy (Render, a load balancer): read the client's IP from
  // X-Forwarded-For, or every client shares the proxy's rate-limit counter.
  const trustProxy = config.get('TRUST_PROXY', { infer: true });
  if (trustProxy > 0) app.set('trust proxy', trustProxy);
  // On SIGTERM (docker stop, a redeploy), let screening runs finish their in-flight evaluations.
  app.enableShutdownHooks();

  // Runs a previous process left unfinished can't continue: mark them interrupted.
  await app.get(ScreeningService).recoverInterruptedRuns();

  if (config.get('SEED_ON_START', { infer: true })) {
    const result = await seedDatabase(app, { reset: false });
    logger.log(
      result.status === 'seeded'
        ? `Seeded ${result.positions} positions and ${result.applications} applications`
        : `Seed skipped: ${result.reason}`,
    );
  }

  // Keep idle connections open longer than the proxy in front does, or it
  // sometimes reuses one Node has just closed and answers 502.
  const server = app.getHttpServer() as Server;
  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 66_000;

  await app.listen(config.get('PORT', { infer: true }), '0.0.0.0');
  logger.log(
    `Listening on port ${config.get('PORT', { infer: true })}; ` +
      `AI: ${resolveLlmMode(config) === 'mock' ? 'demo mode (keyword rules, no Claude)' : config.get('ANTHROPIC_MODEL', { infer: true })}; ` +
      `access key ${config.get('ACCESS_KEY', { infer: true }) ? 'required' : 'not required'}; ` +
      `UI ${config.get('STATIC_DIR', { infer: true }) ? 'served from ' + config.get('STATIC_DIR', { infer: true }) : 'not served (dev: Vite)'}`,
  );
}
await bootstrap();
