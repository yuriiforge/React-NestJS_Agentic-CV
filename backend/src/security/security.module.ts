import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import type { AppConfigService } from '../config/env.schema.js';
import { AccessKeyGuard } from './access-key.guard.js';
import { IS_AI_ROUTE } from './security.decorators.js';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/**
 * Rate limits per client IP, then the access key. The throttler runs first,
 * so wrong-key guesses are counted too. Counts live in memory: one instance.
 */
@Module({
  imports: [
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: AppConfigService) => ({
        throttlers: [
          {
            name: 'default',
            ttl: MINUTE,
            limit: config.get('THROTTLE_LIMIT', { infer: true }),
          },
          {
            // Only routes that start Claude calls; every other route skips it.
            name: 'ai',
            ttl: HOUR,
            limit: config.get('AI_THROTTLE_LIMIT', { infer: true }),
            // One counter per client for all such routes, not one per route.
            generateKey: (_context, tracker, name) => `${name}:${tracker}`,
            skipIf: (context) =>
              Reflect.getMetadata(IS_AI_ROUTE, context.getHandler()) !== true,
          },
        ],
        errorMessage: (_context, detail) =>
          detail.ttl >= HOUR
            ? `Too many AI evaluations from this address: at most ${detail.limit} an hour. Try again later.`
            : 'Too many requests. Wait a minute and try again.',
      }),
    }),
  ],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: AccessKeyGuard },
  ],
})
export class SecurityModule {}
