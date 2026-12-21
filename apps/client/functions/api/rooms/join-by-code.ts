import {
  checkRateLimit,
  getInviteEdge,
  getRoomByCodeEdge,
  INVALID_ROOM_LINK_MESSAGE,
  jsonResponse,
  readJsonBody,
  requireEdgeAuth,
  verifyPasscodeEdge,
  type PagesEnv,
} from '../../_lib/edge';

export const onRequestPost = async (context: { request: Request; env: PagesEnv }) => {
  const rl = await checkRateLimit(context.request, context.env, 'code_join', 35);
  if (rl) return rl;

  const auth = await requireEdgeAuth(context.request, context.env);
  if (!auth.ok) return auth.response;

  const body = await readJsonBody<{ visibleCode?: string; passcode?: string }>(context.request);
  if (!body.ok) return body.response;

  const visibleCode = (body.data.visibleCode ?? '').trim().replace(/\s+/g, '').toUpperCase();
  const passcode = (body.data.passcode ?? '').trim();
  if (!visibleCode || visibleCode.length < 4) {
    return jsonResponse(
      {
        error: 'CODE_REQUIRED',
        message: 'Enter a valid ShootAR room code.',
      },
      400,
    );
  }

  const room = await getRoomByCodeEdge(context.env, visibleCode);
  if (!room || room.state === 'closed') {
    return jsonResponse({ error: 'INVITE_INVALID', message: INVALID_ROOM_LINK_MESSAGE }, 404);
  }

  const alreadyMember =
    room.hostPlayerId === auth.profile.id ||
    room.players.some((p) => p.playerId === auth.profile.id);

  if (room.hasPasscode && !alreadyMember) {
    if (!passcode) {
      return jsonResponse(
        {
          error: 'PASSCODE_REQUIRED',
          message: 'This private room requires the host passcode.',
        },
        400,
      );
    }
    if (
      !room.passcodeHash ||
      !room.passcodeSalt ||
      !(await verifyPasscodeEdge(passcode, room.passcodeHash, room.passcodeSalt))
    ) {
      return jsonResponse({ error: 'INVALID_PASSCODE', message: 'Incorrect room passcode.' }, 403);
    }
  }

  if (room.players.length >= room.maxPlayers && !alreadyMember && !room.allowLateSpectator) {
    return jsonResponse({ error: 'ROOM_FULL', message: 'This room is full.' }, 409);
  }

  if (!room.activeInviteToken) {
    if (alreadyMember) {
      return jsonResponse({
        roomId: room.id,
        inviteToken: room.id,
        roomPath: `/room/${encodeURIComponent(room.id)}`,
      });
    }
    return jsonResponse({ error: 'INVITE_REVOKED', message: INVALID_ROOM_LINK_MESSAGE }, 404);
  }

  const inv = await getInviteEdge(context.env, room.activeInviteToken);
  if (!inv || inv.revokedAt !== null || Date.parse(inv.expiresAt) <= Date.now()) {
    if (alreadyMember) {
      return jsonResponse({
        roomId: room.id,
        inviteToken: room.id,
        roomPath: `/room/${encodeURIComponent(room.id)}`,
      });
    }
    return jsonResponse({ error: 'INVITE_EXPIRED', message: INVALID_ROOM_LINK_MESSAGE }, 410);
  }

  return jsonResponse({
    roomId: room.id,
    inviteToken: inv.token,
    roomPath: `/room/${encodeURIComponent(inv.token)}`,
  });
};
