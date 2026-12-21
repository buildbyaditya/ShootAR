import type { FastifyRequest, FastifyReply } from 'fastify';
import type { PlayerProfile } from '@wve/shared';
import type { AppConfig } from '../config.js';
import type { DataStore } from '../store/types.js';
import { verifySignedToken, type SessionTokenPayload } from './tokens.js';

export interface AuthenticatedContext {
  playerId: string;
  profile: PlayerProfile;
}

export async function requireAuth(
  req: FastifyRequest,
  reply: FastifyReply,
  config: AppConfig,
  store: DataStore,
): Promise<AuthenticatedContext | null> {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    await reply.code(401).send({
      error: 'UNAUTHORIZED',
      message: 'Authentication token is required.',
    });
    return null;
  }

  const token = header.slice('Bearer '.length).trim();
  const verified = verifySignedToken<SessionTokenPayload>(token, config.SESSION_SECRET, 'wve1');
  if (!verified.valid) {
    await reply.code(401).send({
      error: 'INVALID_SESSION',
      message:
        verified.reason === 'expired'
          ? 'Your session has expired. Please sign in again.'
          : 'Invalid session token.',
    });
    return null;
  }

  const profile = await store.getProfileById(verified.payload.sub);
  if (!profile) {
    await reply.code(401).send({
      error: 'SESSION_NOT_FOUND',
      message: 'Profile not found for this session.',
    });
    return null;
  }

  return { playerId: profile.id, profile };
}
