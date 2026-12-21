import {
  checkRateLimit,
  getInviteEdge,
  getRoomByCodeEdge,
  getRoomEdge,
  getSecrets,
  hmacVerify,
  INVALID_ROOM_LINK_MESSAGE,
  jsonResponse,
  optionalEdgeAuth,
  readJsonBody,
  sanitizeRoomSummary,
  verifyPasscodeEdge,
  type EdgeStoredRoom,
  type PagesEnv,
} from '../../_lib/edge';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const onRequestPost = async (context: { request: Request; env: PagesEnv }) => {
  const rl = await checkRateLimit(context.request, context.env, 'invite_resolve', 60);
  if (rl) return rl;

  const body = await readJsonBody<{ token?: string; passcode?: string }>(context.request);
  if (!body.ok) return body.response;

  const rawToken = (body.data.token ?? '').trim();
  if (rawToken.length < 4) {
    return jsonResponse({ error: 'INVITE_INVALID', message: INVALID_ROOM_LINK_MESSAGE }, 400);
  }

  // Optional authentication so hosts and already-enrolled players are NEVER locked out by ROOM_FULL or passcode re-prompts
  const requester = await optionalEdgeAuth(context.request, context.env);

  let room: EdgeStoredRoom | null = null;
  let expiresAt = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();

  // Path 1: Authenticated host/member opening their room directly by roomId (works even if invite was revoked!)
  if (UUID_RE.test(rawToken) && requester) {
    const directRoom = await getRoomEdge(context.env, rawToken);
    if (
      directRoom &&
      directRoom.state !== 'closed' &&
      (directRoom.hostPlayerId === requester.id ||
        directRoom.players.some((p) => p.playerId === requester.id))
    ) {
      room = directRoom;
      if (directRoom.activeInviteToken) {
        const activeInv = await getInviteEdge(context.env, directRoom.activeInviteToken);
        if (activeInv) expiresAt = activeInv.expiresAt;
      }
    }
  }

  // Path 2: Standard signed invite token resolution
  if (!room) {
    let invite = await getInviteEdge(context.env, rawToken);

    // Fallback: if user pasted a visible room code directly into /room/<CODE>
    if (!invite && rawToken.toUpperCase().startsWith('SHAR-')) {
      const byCode = await getRoomByCodeEdge(context.env, rawToken);
      if (byCode && byCode.state !== 'closed' && byCode.activeInviteToken) {
        invite = await getInviteEdge(context.env, byCode.activeInviteToken);
      }
    }

    if (!invite) {
      return jsonResponse({ error: 'INVITE_INVALID', message: INVALID_ROOM_LINK_MESSAGE }, rawToken.length < 16 ? 400 : 404);
    }

    if (invite.revokedAt !== null) {
      // If the requester is the host of this room, still allow them to re-enter via their own revoked URL cleanly
      const maybeRoom = requester ? await getRoomEdge(context.env, invite.roomId) : null;
      if (maybeRoom && maybeRoom.state !== 'closed' && maybeRoom.hostPlayerId === requester?.id) {
        room = maybeRoom;
        expiresAt = invite.expiresAt;
      } else {
        return jsonResponse(
          { error: 'INVITE_REVOKED', message: INVALID_ROOM_LINK_MESSAGE },
          404,
        );
      }
    } else if (Date.parse(invite.expiresAt) <= Date.now()) {
      const maybeRoom = requester ? await getRoomEdge(context.env, invite.roomId) : null;
      if (maybeRoom && maybeRoom.state !== 'closed' && maybeRoom.hostPlayerId === requester?.id) {
        room = maybeRoom;
        expiresAt = invite.expiresAt;
      } else {
        return jsonResponse(
          { error: 'INVITE_EXPIRED', message: INVALID_ROOM_LINK_MESSAGE },
          404,
        );
      }
    } else {
      const { inviteSecret } = getSecrets(context.env);
      const sigOk = await hmacVerify(
        `${invite.roomId}.${invite.token}.${invite.nonce}.${invite.expiresAt}`,
        invite.tokenSignature,
        inviteSecret,
      );
      if (!sigOk) {
        return jsonResponse({ error: 'INVITE_INVALID', message: INVALID_ROOM_LINK_MESSAGE }, 400);
      }

      const loadedRoom = await getRoomEdge(context.env, invite.roomId);
      if (!loadedRoom || loadedRoom.state === 'closed') {
        return jsonResponse({ error: 'ROOM_CLOSED', message: INVALID_ROOM_LINK_MESSAGE }, 404);
      }
      room = loadedRoom;
      expiresAt = invite.expiresAt;
    }
  }

  const isExistingMember = requester
    ? room.hostPlayerId === requester.id ||
      room.players.some((p) => p.playerId === requester.id)
    : false;

  if (room.players.length >= room.maxPlayers && !isExistingMember && !room.allowLateSpectator) {
    return jsonResponse({ error: 'ROOM_FULL', message: INVALID_ROOM_LINK_MESSAGE }, 409);
  }

  if (room.hasPasscode && !isExistingMember) {
    if (!body.data.passcode) {
      return jsonResponse({
        valid: true,
        requiresPasscode: true,
        passcodeVerified: false,
        expiresAt,
        roomId: room.id,
        roomName: room.roomName,
        mode: room.mode,
        teamSize: room.teamSize,
        maxPlayers: room.maxPlayers,
        playerCount: room.players.length,
        state: room.state,
        allowLateSpectator: room.allowLateSpectator,
      });
    }
    if (
      !room.passcodeHash ||
      !room.passcodeSalt ||
      !(await verifyPasscodeEdge(body.data.passcode, room.passcodeHash, room.passcodeSalt))
    ) {
      return jsonResponse({ error: 'INVALID_PASSCODE', message: 'Incorrect room passcode.' }, 403);
    }
  }

  return jsonResponse({
    valid: true,
    requiresPasscode: room.hasPasscode,
    passcodeVerified: true,
    expiresAt,
    roomId: room.id,
    roomName: room.roomName,
    mode: room.mode,
    teamSize: room.teamSize,
    maxPlayers: room.maxPlayers,
    playerCount: room.players.length,
    state: room.state,
    allowLateSpectator: room.allowLateSpectator,
    room: sanitizeRoomSummary(room),
    players: isExistingMember ? room.players : undefined,
  });
};
