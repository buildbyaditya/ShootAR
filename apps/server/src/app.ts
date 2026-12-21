import Fastify, { type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import type { Redis } from 'ioredis';
import { loadConfig, type AppConfig } from './config.js';
import type { DataStore } from './store/types.js';
import { MemoryDataStore } from './store/memory.js';
import { PostgresDataStore } from './store/postgres.js';
import {
  createRedisClient,
  MemoryPresenceAdapter,
  RedisPresenceAdapter,
  type PresenceAdapter,
} from './store/redis.js';
import {
  MemoryRateLimiter,
  RedisRateLimiter,
  type RateLimiter,
} from './security/rateLimit.js';
import { registerHealthRoutes } from './routes/health.js';
import { registerAuthRoutes } from './routes/auth.js';
import { registerSettingsRoutes } from './routes/settings.js';
import { registerRoomRoutes } from './routes/rooms.js';
import { registerLeaderboardRoutes } from './routes/leaderboards.js';
import { registerArenaRoutes } from './routes/arenas.js';

export interface BuildAppOptions {
  config?: AppConfig;
  store?: DataStore;
  rateLimiter?: RateLimiter;
  presence?: PresenceAdapter;
}

export async function buildApp(options: BuildAppOptions = {}): Promise<FastifyInstance> {
  const config = options.config ?? loadConfig();

  let redisClient: Redis | null = null;
  if (config.REDIS_URL && !options.rateLimiter && !options.presence) {
    redisClient = createRedisClient(config.REDIS_URL);
    await redisClient.connect();
  }

  const store: DataStore =
    options.store ??
    (config.STORE_DRIVER === 'postgres'
      ? (() => {
          if (!config.DATABASE_URL) {
            throw new Error('DATABASE_URL is required when STORE_DRIVER=postgres');
          }
          return new PostgresDataStore(config.DATABASE_URL);
        })()
      : new MemoryDataStore());

  const rateLimiter: RateLimiter =
    options.rateLimiter ??
    (redisClient
      ? new RedisRateLimiter(
          redisClient,
          config.RATE_LIMIT_WINDOW_MS,
          config.RATE_LIMIT_MAX_REQUESTS,
        )
      : new MemoryRateLimiter(config.RATE_LIMIT_WINDOW_MS, config.RATE_LIMIT_MAX_REQUESTS));

  const presence: PresenceAdapter =
    options.presence ??
    (redisClient ? new RedisPresenceAdapter(redisClient) : new MemoryPresenceAdapter());

  const app = Fastify({
    logger: config.NODE_ENV === 'test' ? false : { level: 'info' },
    // Hard cap body at 64 KB so raw camera frames/images can never be ingested
    bodyLimit: 65_536,
    trustProxy: true,
  });

  await app.register(cors, {
    origin: [config.PUBLIC_APP_ORIGIN, 'http://localhost:5173', 'https://localhost:5173'],
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  });

  // Security headers + HTTPS-only guard
  app.addHook('onRequest', async (req, reply) => {
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('X-Frame-Options', 'DENY');
    reply.header('Referrer-Policy', 'no-referrer');
    reply.header('Permissions-Policy', 'camera=(self), microphone=(), geolocation=()');

    if (config.REQUIRE_HTTPS) {
      const forwardedProto = req.headers['x-forwarded-proto'];
      const isHttps = req.protocol === 'https' || forwardedProto === 'https';
      if (!isHttps) {
        return reply.code(426).send({
          error: 'HTTPS_REQUIRED',
          message: 'Wolves vs Eagles: Wildlands AR requires HTTPS/WSS transport.',
        });
      }
      reply.header('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }

    const routeKey = req.routeOptions?.url ?? req.url.split('?')[0];
    const rl = await rateLimiter.consume(`${req.ip}:${routeKey}`);
    reply.header('X-RateLimit-Remaining', String(rl.remaining));
    if (!rl.allowed) {
      return reply.code(429).send({
        error: 'RATE_LIMITED',
        message: 'Too many requests. Please slow down.',
      });
    }
  });

  registerHealthRoutes(app, config);
  registerAuthRoutes(app, config, store, presence);
  registerSettingsRoutes(app, config, store);
  registerRoomRoutes(app, config, store);
  registerLeaderboardRoutes(app);
  registerArenaRoutes(app, config, store);

  app.addHook('onClose', async () => {
    await store.close();
    await rateLimiter.close();
    await presence.close();
    if (redisClient) {
      await redisClient.quit();
    }
  });

  return app;
}
