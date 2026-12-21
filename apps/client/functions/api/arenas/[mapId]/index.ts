import { getRoomEdge, jsonResponse, requireEdgeAuth, type PagesEnv } from '../../../_lib/edge';
import {
  getArenaSessionEdge,
  saveArenaSessionEdge,
  syncRoomPlayersIntoArenaSession,
} from '../session';

export const onRequestGet = async (context: {
  request: Request;
  env: PagesEnv;
  params: { mapId: string };
}) => {
  const auth = await requireEdgeAuth(context.request, context.env);
  if (!auth.ok) return auth.response;

  const session = await getArenaSessionEdge(context.env, context.params.mapId);
  if (!session) {
    return jsonResponse({ error: 'ARENA_NOT_FOUND', message: 'Arena session not found.' }, 404);
  }

  let dirty = false;
  if (session.arenaMap.roomId) {
    const room = await getRoomEdge(context.env, session.arenaMap.roomId);
    if (room) {
      dirty = syncRoomPlayersIntoArenaSession(session, room) || dirty;
    }
  }

  const me = session.players[auth.profile.id];
  const now = Date.now();
  if (me && (!me.connected || now - (me.lastSeenAtTs ?? 0) > 4000)) {
    me.connected = true;
    me.connectionState = me.connectionState === 'RECONNECT_GRACE' ? 'RECONNECTED' : 'CONNECTED';
    me.lastSeenAtTs = now;
    me.disconnectGraceUntilTs = null;
    dirty = true;
  }

  if (dirty) {
    await saveArenaSessionEdge(context.env, session);
  }

  return jsonResponse({ session, playerId: auth.profile.id });
};
