import type { ConfigService } from '@nestjs/config';
import { z } from 'zod';

/**
 * Every environment variable the backend reads is declared here.
 * ConfigModule validates process.env (and .env) against this schema at startup,
 * so a missing or malformed value stops the app before it serves a request.
 *
 * Later milestones add their variables here (Anthropic API, ...).
 */
export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),

  /** e.g. postgres://hiring:hiring@localhost:5432/hiring */
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  /** Apply pending migrations when the app starts. Turn off in production if migrations run as a release step. */
  DB_RUN_MIGRATIONS: z.stringbool().default(true),
  /** Log every SQL query (noisy; useful when debugging). */
  DB_LOGGING: z.stringbool().default(false),
});

export type Env = z.infer<typeof envSchema>;

/**
 * Typed ConfigService: `config.get('PORT', { infer: true })` returns a number.
 * The `true` flag means every key is known to be validated (never undefined).
 */
export type AppConfigService = ConfigService<Env, true>;
