import type { FastifyInstance } from 'fastify';
import { PlayerSettingsSchema } from '@wve/shared';
import type { AppConfig } from '../config.js';
import type { DataStore } from '../store/types.js';
import { requireAuth } from '../security/authGuard.js';

export function registerSettingsRoutes(
  app: FastifyInstance,
  config: AppConfig,
  store: DataStore,
): void {
  app.get('/api/settings', async (req, reply) => {
    const auth = await requireAuth(req, reply, config, store);
    if (!auth) return;
    const settings = await store.getSettings(auth.playerId);
    return reply.send({ settings });
  });

  app.put('/api/settings', async (req, reply) => {
    const auth = await requireAuth(req, reply, config, store);
    if (!auth) return;

    const parsed = PlayerSettingsSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: 'VALIDATION_ERROR',
        issues: parsed.error.issues,
      });
    }

    const saved = await store.saveSettings(auth.playerId, parsed.data);
    return reply.send({ settings: saved });
  });
}
