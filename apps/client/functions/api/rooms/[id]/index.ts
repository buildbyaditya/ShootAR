import {
  deleteRoomEdge,
  formatActiveInviteEdge,
  getRoomEdge,
  INVALID_ROOM_LINK_MESSAGE,
  jsonResponse,
  requireEdgeAuth,
  sanitizeRoomSummary,
  type PagesEnv,
} from '../../../_lib/edge';

/**
 * GET /api/rooms/:id — Read-only lobby state fetch for enrolled players & host.
 * Eliminates write races during 1.2s polling so concurrently joining friends are never overwritten.
 */
export const onRequestGet = async (context: {
  request: Request;
  env: PagesEnv;
  params: { id: string };
}) => {
  const auth = await requireEdgeAuth(context.request, context.env);
  if (!auth.ok) return auth.response;

  const room = await getRoomEdge(context.env, context.params.id);
  if (!room || room.state === 'closed') {
    return jsonResponse({ error: 'ROOM_NOT_FOUND', message: INVALID_ROOM_LINK_MESSAGE }, 404);
  }

  const isHost = room.hostPlayerId === auth.profile.id;
  const isMember = isHost || room.players.some((p) => p.playerId === auth.profile.id);
  if (!isMember) {
    return jsonResponse({ error: 'NOT_ENROLLED', message: INVALID_ROOM_LINK_MESSAGE }, 403);
  }

  const inviteInfo = isHost
    ? await formatActiveInviteEdge(context.request, context.env, room)
    : { invite: null, inviteStatus: 'none' as const };

  return jsonResponse({
    room: sanitizeRoomSummary(room),
    players: room.players,
    invite: inviteInfo.invite,
    inviteStatus: inviteInfo.inviteStatus,
    role: isHost ? 'host' : 'player',
    matchInProgress: room.state === 'active',
  });
};

/**
 * DELETE /api/rooms/:id — Host-only permanent room deletion + invite revocation + arena cleanup.
 */
export const onRequestDelete = async (context: {
  request: Request;
  env: PagesEnv;
  params: { id: string };
}) => {
  const auth = await requireEdgeAuth(context.request, context.env);
  if (!auth.ok) return auth.response;

  const room = await getRoomEdge(context.env, context.params.id);
  if (!room) {
    return jsonResponse({ error: 'ROOM_NOT_FOUND', message: 'Private room not found.' }, 404);
  }
  if (room.hostPlayerId !== auth.profile.id) {
    return jsonResponse(
      { error: 'HOST_ONLY', message: 'Only the room host can delete this room.' },
      403,
    );
  }

  await deleteRoomEdge(context.env, room);
  return jsonResponse({ deleted: true, roomId: room.id });
};
