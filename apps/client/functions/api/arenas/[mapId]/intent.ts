import { applyArenaIntent, ArenaIntentRequestSchema } from '@wve/shared';
import {
  checkRateLimit,
  getRoomEdge,
  jsonResponse,
  readJsonBody,
  recordMatchLeaderboardEdge,
  requireEdgeAuth,
  saveRoomEdge,
  type PagesEnv,
} from '../../../_lib/edge';
import { getArenaSessionEdge, saveArenaSessionEdge } from '../session';

export const onRequestPost = async (context: {
  request: Request;
  env: PagesEnv;
  params: { mapId: string };
}) => {
  const auth = await requireEdgeAuth(context.request, context.env);
  if (!auth.ok) return auth.response;

  // Rate limit per authenticated player (so 16 players on the same Wi-Fi NAT in 8v8 never throttle each other!)
  const rl = await checkRateLimit(context.request, context.env, `arena_intent:${auth.profile.id}`, 320);
  if (rl) return rl;

  const body = await readJsonBody<unknown>(context.request);
  if (!body.ok) return body.response;

  const parsed = ArenaIntentRequestSchema.safeParse(body.data);
  if (!parsed.success) {
    return jsonResponse({ error: 'VALIDATION_ERROR', issues: parsed.error.issues }, 400);
  }

  const session = await getArenaSessionEdge(context.env, context.params.mapId);
  if (!session) {
    return jsonResponse({ error: 'ARENA_NOT_FOUND', message: 'Arena session not found.' }, 404);
  }

  const outcome = applyArenaIntent(session, auth.profile.id, parsed.data);

  // Server-authoritative leaderboard update upon match completion (never trust client score submissions!)
  if (session.matchState === 'results' && !session.leaderboardRecorded) {
    session.leaderboardRecorded = true;
    await recordMatchLeaderboardEdge(context.env, session);
    if (session.arenaMap.roomId) {
      const room = await getRoomEdge(context.env, session.arenaMap.roomId);
      if (room && room.state !== 'closed') {
        room.state = 'results';
        room.lifecycleState = 'RESULTS';
        await saveRoomEdge(context.env, room);
      }
    }
  }

  await saveArenaSessionEdge(context.env, session);

  return jsonResponse(
    {
      ok: outcome.ok,
      event: outcome.event,
      message: outcome.message,
      details: outcome.details,
      session,
      playerId: auth.profile.id,
    },
    outcome.status,
  );
};
