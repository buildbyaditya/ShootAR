import { z } from 'zod';

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(8443),
  HOST: z.string().default('0.0.0.0'),
  APP_BASE_URL: z.string().url().optional(),
  PUBLIC_APP_ORIGIN: z.string().url().default('http://localhost:5173'),
  REQUIRE_HTTPS: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  SESSION_SECRET: z
    .string()
    .min(32)
    .default('dev-only-replace-with-64-hex-session-secret-wolves-eagles-ar'),
  INVITE_SIGNING_SECRET: z
    .string()
    .min(32)
    .default('dev-only-replace-with-64-hex-invite-secret-wolves-eagles-ar'),
  STORE_DRIVER: z.enum(['memory', 'postgres']).default('memory'),
  DATABASE_URL: z.string().optional(),
  REDIS_URL: z.string().optional(),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1000).default(60_000),
  RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().min(10).default(120),
});

export type AppConfig = z.infer<typeof EnvSchema> & { resolvedBaseUrl: string };

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = EnvSchema.parse(env);
  if (parsed.NODE_ENV === 'production') {
    if (
      parsed.SESSION_SECRET.startsWith('dev-only-') ||
      parsed.INVITE_SIGNING_SECRET.startsWith('dev-only-')
    ) {
      throw new Error('Production deployment requires unique SESSION_SECRET and INVITE_SIGNING_SECRET.');
    }
    if (!parsed.REQUIRE_HTTPS) {
      throw new Error('Production deployment must set REQUIRE_HTTPS=true.');
    }
  }
  const resolvedBaseUrl = (parsed.APP_BASE_URL ?? parsed.PUBLIC_APP_ORIGIN).replace(/\/$/, '');
  return { ...parsed, resolvedBaseUrl };
}
