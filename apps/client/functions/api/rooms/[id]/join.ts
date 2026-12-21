import {
  checkRateLimit,
  computeRoomLifecycleState,
  formatActiveInviteEdge,
  getInviteEdge,
  getRoomEdge,
  INVALID_ROOM_LINK_MESSAGE,
  jsonResponse,
  readJsonBody,
  requireEdgeAuth,
  sanitizeRoomSummary,
  saveRoomEdge,
  verifyPasscodeEdge,
  type PagesEnv,
} from '../../../_lib/edge';
import {
  getArenaSessionEdge,
  saveArenaSessionEdge,
  syncRoomPlayersIntoArenaSession,
} from '../../arenas/session';

export const onRequestPost = async (context: {
  request: Request;
  env: PagesEnv;
  params: { id: string };
}) => {
  const rl = await checkRateLimit(context.request, context.env, 'room_join', 240);
  if (rl) return rl;

  const auth = await requireEdgeAuth(context.request, context.env);
  if (!auth.ok) return auth.response;

  const body = await readJsonBody<{
    inviteToken?: string;
    passcode?: string;
    team?: 'wolves' | 'eagles' | 'auto';
    ready?: boolean;
    leave?: boolean;
  }>(context.request);
  if (!body.ok) return body.response;

  const room = await getRoomEdge(context.env, context.params.id);
  if (!room || room.state === 'closed') {
    return jsonResponse({ error: 'ROOM_NOT_FOUND', message: INVALID_ROOM_LINK_MESSAGE }, 404);
  }

  const existingIdx = room.players.findIndex((p) => p.playerId === auth.profile.id);
  const isHost = room.hostPlayerId === auth.profile.id;
  const isFfaRoom = room.mode === 'free_for_all';

  // Handle explicit player leave
  if (body.data.leave && existingIdx >= 0 && !isHost) {
    room.players = room.players.filter((p) => p.playerId !== auth.profile.id);
    room.lifecycleState = computeRoomLifecycleState(room);
    await saveRoomEdge(context.env, room);
    return jsonResponse({
      left: true,
      room: sanitizeRoomSummary(room),
      players: room.players,
      invite: null,
      role: 'player',
      matchInProgress: room.state === 'active',
    });
  }

  if (existingIdx === -1 && !isHost) {
    const token = (body.data.inviteToken ?? '').trim();
    let inv = token ? await getInviteEdge(context.env, token) : null;
    // Allow matching active room code if user pasted code into URL
    if (!inv && token.toUpperCase() === room.code.toUpperCase() && room.activeInviteToken) {
      inv = await getInviteEdge(context.env, room.activeInviteToken);
    }
    if (!inv || inv.roomId !== room.id || inv.revokedAt !== null || Date.parse(inv.expiresAt) <= Date.now()) {
      return jsonResponse({ error: 'INVITE_INVALID', message: INVALID_ROOM_LINK_MESSAGE }, 403);
    }

    if (room.hasPasscode) {
      const code = body.data.passcode ?? '';
      if (
        !room.passcodeHash ||
        !room.passcodeSalt ||
        !(await verifyPasscodeEdge(code, room.passcodeHash, room.passcodeSalt))
      ) {
        return jsonResponse({ error: 'INVALID_PASSCODE', message: 'Incorrect room passcode.' }, 403);
      }
    }

    if (room.state === 'active' && room.players.length >= room.maxPlayers) {
      if (room.allowLateSpectator) {
        return jsonResponse({
          room: sanitizeRoomSummary(room),
          players: room.players,
          invite: null,
          role: 'spectator',
          matchInProgress: true,
        });
      }
      return jsonResponse(
        { error: 'MATCH_IN_PROGRESS', message: 'Match is already in progress in this private room.' },
        409,
      );
    }

    if (room.players.length >= room.maxPlayers) {
      return jsonResponse({ error: 'ROOM_FULL', message: INVALID_ROOM_LINK_MESSAGE }, 409);
    }

    const wolvesCount = room.players.filter((p) => p.team === 'wolves').length;
    const eaglesCount = room.players.filter((p) => p.team === 'eagles').length;
    const pref = body.data.team ?? 'auto';

    // Strict server-side capacity check for VS Squad rooms (never allow uneven overflow like 5v3 in 4v4)
    if (!isFfaRoom && pref === 'wolves' && wolvesCount >= room.teamSize) {
      return jsonResponse(
        {
          error: 'TEAM_FULL',
          message: `Team A is full (${wolvesCount}/${room.teamSize}). Select Team B instead.`,
        },
        409,
      );
    }
    if (!isFfaRoom && pref === 'eagles' && eaglesCount >= room.teamSize) {
      return jsonResponse(
        {
          error: 'TEAM_FULL',
          message: `Team B is full (${eaglesCount}/${room.teamSize}). Select Team A instead.`,
        },
        409,
      );
    }

    // In 1v1 VS, always put the 2nd player on the opposing team; in FFA, alternate cleanly up to maxPlayers
    let assignedTeam: 'wolves' | 'eagles';
    if (isFfaRoom) {
      assignedTeam = wolvesCount <= eaglesCount ? 'wolves' : 'eagles';
    } else if (room.mode === 'duel_1v1' && room.players.length === 1 && pref === 'auto') {
      assignedTeam = room.players[0]!.team === 'wolves' ? 'eagles' : 'wolves';
    } else if (pref === 'wolves') {
      assignedTeam = 'wolves';
    } else if (pref === 'eagles') {
      assignedTeam = 'eagles';
    } else if (wolvesCount <= eaglesCount && wolvesCount < room.teamSize) {
      assignedTeam = 'wolves';
    } else if (eaglesCount < room.teamSize) {
      assignedTeam = 'eagles';
    } else {
      assignedTeam = 'wolves';
    }

    room.players.push({
      playerId: auth.profile.id,
      displayName: auth.profile.displayName,
      avatarId: auth.profile.avatarId,
      team: assignedTeam,
      ready: Boolean(body.data.ready),
      isHost: false,
      joinedAt: new Date().toISOString(),
    });
    room.lifecycleState = computeRoomLifecycleState(room);
    await saveRoomEdge(context.env, room);

    const existingArena = await getArenaSessionEdge(context.env, `room-${room.id}`);
    if (existingArena) {
      syncRoomPlayersIntoArenaSession(existingArena, room);
      await saveArenaSessionEdge(context.env, existingArena);
    }
  } else if (existingIdx >= 0) {
    const cur = room.players[existingIdx]!;
    let nextTeam = cur.team;
    const pref = body.data.team ?? 'auto';
    if (!isFfaRoom && pref !== 'auto' && pref !== cur.team) {
      if (room.teamsLocked) {
        return jsonResponse(
          { error: 'TEAMS_LOCKED', message: 'Host has locked team selection.' },
          409,
        );
      }
      const targetCount = room.players.filter((p) => p.team === pref).length;
      if (targetCount >= room.teamSize) {
        return jsonResponse(
          {
            error: 'TEAM_FULL',
            message: `${pref === 'wolves' ? 'Team A' : 'Team B'} is already full (${targetCount}/${room.teamSize}).`,
          },
          409,
        );
      }
      nextTeam = pref;
    }

    const nextReady = typeof body.data.ready === 'boolean' ? body.data.ready : cur.ready;
    const mutated =
      nextTeam !== cur.team ||
      nextReady !== cur.ready ||
      cur.displayName !== auth.profile.displayName ||
      cur.avatarId !== auth.profile.avatarId;

    // CRITICAL: NEVER write saveRoomEdge on no-op polls — prevents overwriting concurrently joining friends!
    if (mutated) {
      room.players[existingIdx] = {
        ...cur,
        displayName: auth.profile.displayName,
        avatarId: auth.profile.avatarId,
        team: nextTeam,
        ready: nextReady,
      };
      room.lifecycleState = computeRoomLifecycleState(room);
      await saveRoomEdge(context.env, room);

      const existingArena = await getArenaSessionEdge(context.env, `room-${room.id}`);
      if (existingArena) {
        syncRoomPlayersIntoArenaSession(existingArena, room);
        await saveArenaSessionEdge(context.env, existingArena);
      }
    }
  }

  const inviteInfo = isHost
    ? await formatActiveInviteEdge(context.request, context.env, room)
    : { invite: null, inviteStatus: 'none' as const };

  return jsonResponse({
    room: sanitizeRoomSummary(room),
    players: room.players,
    invite: inviteInfo.invite,
    role: isHost ? 'host' : 'player',
    matchInProgress: room.state === 'active',
  });
};
