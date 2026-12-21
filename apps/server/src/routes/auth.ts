import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import {
  CreateSessionRequestSchema,
  UpdateProfileRequestSchema,
} from '@wve/shared';
import type { AppConfig } from '../config.js';
import type { DataStore } from '../store/types.js';
import type { PresenceAdapter } from '../store/redis.js';
import { createSignedToken, type SessionTokenPayload } from '../security/tokens.js';
import { requireAuth } from '../security/authGuard.js';

const SESSION_TTL_SECONDS = 60 * 60 * 12; // 12 hours

export function registerAuthRoutes(
  app: FastifyInstance,
  config: AppConfig,
  store: DataStore,
  presence: PresenceAdapter,
): void {
  app.post('/api/auth/session', async (req, reply) => {
    const parsed = CreateSessionRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: 'VALIDATION_ERROR',
        issues: parsed.error.issues,
      });
    }

    const profile = await store.createAccountProfile(parsed.data);
    await presence.markOnline(profile.id);

    const nowSec = Math.floor(Date.now() / 1000);
    const exp = nowSec + SESSION_TTL_SECONDS;
    const payload: SessionTokenPayload = {
      sub: profile.id,
      iat: nowSec,
      exp,
      jti: randomUUID(),
    };
    const token = createSignedToken(payload, config.SESSION_SECRET, 'wve1');

    return reply.code(201).send({
      token,
      expiresAt: new Date(exp * 1000).toISOString(),
      profile,
    });
  });

  app.get('/api/auth/me', async (req, reply) => {
    const auth = await requireAuth(req, reply, config, store);
    if (!auth) return;
    await presence.markOnline(auth.playerId);
    return reply.send({ profile: auth.profile });
  });

  app.patch('/api/auth/profile', async (req, reply) => {
    const auth = await requireAuth(req, reply, config, store);
    if (!auth) return;

    const parsed = UpdateProfileRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: 'VALIDATION_ERROR',
        issues: parsed.error.issues,
      });
    }

    const updated = await store.updateProfile(auth.playerId, parsed.data);
    if (!updated) {
      return reply.code(404).send({ error: 'NOT_FOUND', message: 'Profile not found.' });
    }
    return reply.send({ profile: updated });
  });
}
