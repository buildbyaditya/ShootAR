import {
  getRoomEdge,
  issueRoomInviteEdge,
  jsonResponse,
  readJsonBody,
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
    return jsonResponse(
      { error: 'HOST_ONLY', message: 'Only the host can regenerate invites.' },
      403,
    );
  }

  const body = await readJsonBody<{ inviteTtlMinutes?: number }>(context.request);
  if (!body.ok) return body.response;

  await revokeRoomActiveInviteEdge(context.env, room);
  const ttl = Math.max(5, Math.min(1440, Number(body.data.inviteTtlMinutes ?? 120)));
  const invite = await issueRoomInviteEdge(context.request, context.env, room, auth.profile.id, ttl);
  return jsonResponse({ invite }, 201);
};
