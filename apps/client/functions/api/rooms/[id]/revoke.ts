import {
  getRoomEdge,
  jsonResponse,
  requireEdgeAuth,
  revokeRoomActiveInviteEdge,
  type PagesEnv,
} from '../../../_lib/edge';

export const onRequestPost = async (context: {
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
    return jsonResponse({ error: 'HOST_ONLY', message: 'Only the host can revoke invites.' }, 403);
  }

  await revokeRoomActiveInviteEdge(context.env, room);
  return jsonResponse({ revoked: true, roomId: room.id });
};
