import type { Redis } from 'ioredis';

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAtMs: number;
}

export interface RateLimiter {
  consume(key: string): Promise<RateLimitResult>;
  close(): Promise<void>;
}

export class MemoryRateLimiter implements RateLimiter {
  private readonly buckets = new Map<string, { count: number; resetAtMs: number }>();

  constructor(
    private readonly windowMs: number,
    private readonly maxRequests: number,
  ) {}

  async consume(key: string): Promise<RateLimitResult> {
    const now = Date.now();
    const existing = this.buckets.get(key);
    if (!existing || existing.resetAtMs <= now) {
      const resetAtMs = now + this.windowMs;
      this.buckets.set(key, { count: 1, resetAtMs });
      return {
        allowed: true,
        remaining: Math.max(0, this.maxRequests - 1),
        resetAtMs,
      };
    }

    existing.count += 1;
    const allowed = existing.count <= this.maxRequests;
    return {
      allowed,
      remaining: Math.max(0, this.maxRequests - existing.count),
      resetAtMs: existing.resetAtMs,
    };
  }

  async close(): Promise<void> {
    this.buckets.clear();
  }
}

export class RedisRateLimiter implements RateLimiter {
  constructor(
    private readonly redis: Redis,
    private readonly windowMs: number,
    private readonly maxRequests: number,
  ) {}

  async consume(key: string): Promise<RateLimitResult> {
    const redisKey = `wve:rl:${key}`;
    const count = await this.redis.incr(redisKey);
    let ttlMs = await this.redis.pttl(redisKey);
    if (count === 1 || ttlMs < 0) {
      await this.redis.pexpire(redisKey, this.windowMs);
      ttlMs = this.windowMs;
    }
    return {
      allowed: count <= this.maxRequests,
      remaining: Math.max(0, this.maxRequests - count),
      resetAtMs: Date.now() + ttlMs,
    };
  }

  async close(): Promise<void> {
    // Redis client lifecycle managed by caller
  }
}
