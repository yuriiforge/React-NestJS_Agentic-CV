import type { ConfigService } from '@nestjs/config';
import { z } from 'zod';

/**
 * Every environment variable the backend reads is declared here.
 * ConfigModule validates process.env (and .env) against this schema at startup,
 * so a missing or malformed value stops the app before it serves a request.
 */
export const envSchema = z.object({
  NODE_ENV: z
    .enum(['development', 'test', 'production'])
    .default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),

  /** e.g. postgres://hiring:hiring@localhost:5432/hiring */
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  /** Apply pending migrations when the app starts. Turn off in production if migrations run as a release step. */
  DB_RUN_MIGRATIONS: z.stringbool().default(true),
  /** Log every SQL query (noisy; useful when debugging). */
  DB_LOGGING: z.stringbool().default(false),

  // ---- Claude (Anthropic API) ----
  /**
   * Optional: without it the SDK falls back to other credentials, such as an
   * `ant auth login` profile on this machine. Inside Docker, set it in backend/.env.
   */
  // An empty value (`ANTHROPIC_API_KEY=` from .env.example) means "not set".
  ANTHROPIC_API_KEY: z
    .string()
    .trim()
    .optional()
    .transform((key) => key || undefined),
  ANTHROPIC_MODEL: z.string().trim().min(1).default('claude-opus-5-5'),
  /** How hard the model thinks: more effort = better on hard cases, more tokens. */
  ANTHROPIC_EFFORT: z
    .enum(['low', 'medium', 'high', 'xhigh', 'max'])
    .default('medium'),
  /** Server-side fallback: if the model declines a request, the API retries it on a fallback model. */
  ANTHROPIC_FALLBACKS: z.stringbool().default(true),
  ANTHROPIC_TIMEOUT_MS: z.coerce
    .number()
    .int()
    .min(1000)
    .max(600_000)
    .default(120_000),
  /** The SDK retries 429/5xx/connection errors with backoff. */
  ANTHROPIC_MAX_RETRIES: z.coerce.number().int().min(0).max(10).default(2),

  // ---- Screening agent (evaluator v2) ----
  /** Most model turns one agent evaluation may take. */
  AGENT_MAX_STEPS: z.coerce.number().int().min(1).max(50).default(10),
  /** Most estimated USD one agent evaluation may spend; it stops once the total goes over. */
  AGENT_MAX_COST_USD: z.coerce.number().positive().max(100).default(1),

  // ---- Batch screening ----
  /** Evaluations of one screening run in flight at once. Keep it low to stay under rate limits. */
  SCREENING_CONCURRENCY: z.coerce.number().int().min(1).max(20).default(3),
  /** Default budget of one screening run in estimated USD; no new evaluation starts once it is spent. */
  SCREENING_MAX_COST_USD: z.coerce.number().positive().max(1000).default(10),
});

export type Env = z.infer<typeof envSchema>;

/**
 * Typed ConfigService: `config.get('PORT', { infer: true })` returns a number.
 * The `true` flag means every key is known to be validated (never undefined).
 */
export type AppConfigService = ConfigService<Env, true>;
