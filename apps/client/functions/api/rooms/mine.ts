import {
  formatActiveInviteEdge,
  getHostRoomIdsEdge,
  getRoomEdge,
  jsonResponse,
  requireEdgeAuth,
  sanitizeRoomSummary,
  unregisterHostRoomIdEdge,
  type PagesEnv,
} from '../../_lib/edge';

export const onRequestGet = async (context: { request: Request; env: PagesEnv }) => {
  const auth = await requireEdgeAuth(context.request, context.env);
  if (!auth.ok) return auth.response;

  const ids = await getHostRoomIdsEdge(context.env, auth.profile.id);
  const managedRooms = [];

  for (const roomId of ids) {
    const room = await getRoomEdge(context.env, roomId);
    if (!room || room.state === 'closed' || room.hostPlayerId !== auth.profile.id) {
      await unregisterHostRoomIdEdge(context.env, auth.profile.id, roomId);
      continue;
    }
    const { invite, inviteStatus } = await formatActiveInviteEdge(context.request, context.env, room);
    managedRooms.push({
      room: sanitizeRoomSummary(room),
      players: room.players,
      invite,
      inviteStatus,
      matchInProgress: room.state === 'active',
    });
  }

  managedRooms.sort((a, b) => Date.parse(b.room.createdAt) - Date.parse(a.room.createdAt));

  return jsonResponse({
    rooms: managedRooms.map((m) => m.room),
    managed: managedRooms,
  });
};
