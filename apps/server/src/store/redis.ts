import { Redis } from 'ioredis';

export interface PresenceAdapter {
  markOnline(playerId: string, ttlSec?: number): Promise<void>;
  isOnline(playerId: string): Promise<boolean>;
  close(): Promise<void>;
}

export class MemoryPresenceAdapter implements PresenceAdapter {
  private readonly seen = new Map<string, number>();

  async markOnline(playerId: string, ttlSec = 120): Promise<void> {
    this.seen.set(playerId, Date.now() + ttlSec * 1000);
  }

  async isOnline(playerId: string): Promise<boolean> {
    const exp = this.seen.get(playerId);
    return typeof exp === 'number' && exp > Date.now();
  }

  async close(): Promise<void> {
    this.seen.clear();
  }
}

export class RedisPresenceAdapter implements PresenceAdapter {
  constructor(private readonly redis: Redis) {}

  async markOnline(playerId: string, ttlSec = 120): Promise<void> {
    await this.redis.set(`wve:presence:${playerId}`, '1', 'EX', ttlSec);
  }

  async isOnline(playerId: string): Promise<boolean> {
    const val = await this.redis.get(`wve:presence:${playerId}`);
    return val === '1';
  }

  async close(): Promise<void> {
    // Redis client lifecycle managed by server bootstrap
  }
}

export function createRedisClient(redisUrl: string): Redis {
  return new Redis(redisUrl, {
    maxRetriesPerRequest: 2,
    enableReadyCheck: true,
    lazyConnect: true,
  });
}
