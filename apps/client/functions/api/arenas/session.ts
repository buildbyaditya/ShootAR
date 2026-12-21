import {
  createInitialPlayerRuntime,
  generateDeterministicArenaMap,
  type ArenaMode,
  type ArenaSessionState,
  type AuthoritativeMatchMode,
} from '@wve/shared';
import {
  checkRateLimit,
  getRoomEdge,
  jsonResponse,
  readJsonBody,
  requireEdgeAuth,
  strongStateGet,
  strongStatePut,
  type EdgeStoredRoom,
  type PagesEnv,
} from '../../_lib/edge';

export async function getArenaSessionEdge(
  env: PagesEnv,
  mapId: string,
): Promise<ArenaSessionState | null> {
  const raw = await strongStateGet(env, `arena:${mapId}`);
  return raw ? (JSON.parse(raw) as ArenaSessionState) : null;
}

export async function saveArenaSessionEdge(
  env: PagesEnv,
  session: ArenaSessionState,
): Promise<void> {
  await strongStatePut(env, `arena:${session.arenaMap.id}`, JSON.stringify(session), 60 * 60 * 4);
}

/**
 * Synchronizes every human player currently enrolled in an authoritative Team Room (1v1 through 8v8)
 * into the ArenaSessionState, assigning non-overlapping team spawn slots and enforcing ZERO AI drones.
 */
export function syncRoomPlayersIntoArenaSession(
  session: ArenaSessionState,
  room: EdgeStoredRoom,
): boolean {
  let changed = false;
  const isFreeForAll = room.mode === 'free_for_all';
  const isPrivate1v1 = room.teamSize === 1 && room.mode === 'duel_1v1';
  const expectedMatchMode: AuthoritativeMatchMode = isFreeForAll
    ? 'FREE_FOR_ALL'
    : isPrivate1v1
      ? 'PRIVATE_1V1'
      : 'TEAM_PVP';

  if (
    session.matchMode !== expectedMatchMode ||
    session.missionType !== (room.missionType ?? 'eliminations') ||
    session.missionTarget !== room.scoreLimit ||
    session.hitZoneMode !== (room.hitZoneMode ?? 'head_and_body') ||
    session.aiEnabled !== false ||
    session.teamSize !== room.teamSize ||
    session.maxPlayers !== room.maxPlayers ||
    session.arenaMap.drones.length > 0 ||
    session.arenaMap.targets.length > 0
  ) {
    session.matchMode = expectedMatchMode;
    session.missionType = room.missionType ?? 'eliminations';
    session.missionTarget = room.scoreLimit;
    session.hitZoneMode = room.hitZoneMode ?? 'head_and_body';
    session.aiEnabled = false;
    session.teamSize = room.teamSize;
    session.maxPlayers = room.maxPlayers;
    session.playerCombat = true;
    session.arenaMap.matchMode = expectedMatchMode;
    session.arenaMap.aiEnabled = false;
    session.arenaMap.teamSize = room.teamSize;
    session.arenaMap.maxPlayers = room.maxPlayers;
    session.arenaMap.playerCombat = true;
    session.arenaMap.drones = [];
    session.arenaMap.targets = [];
    changed = true;
  }

  let teamASlot = 0;
  let teamBSlot = 0;

  for (let i = 0; i < room.players.length; i++) {
    const rp = room.players[i]!;
    const resolvedTeam: 'wolves' | 'eagles' =
      isPrivate1v1 && i === 1
        ? room.players[0]!.team === 'wolves'
          ? 'eagles'
          : 'wolves'
        : rp.team;

    const slotIndex = resolvedTeam === 'wolves' ? teamASlot++ : teamBSlot++;
    const existing = session.players[rp.playerId];
    if (!existing) {
      session.players[rp.playerId] = createInitialPlayerRuntime({
        playerId: rp.playerId,
        displayName: rp.displayName,
        team: resolvedTeam,
        map: session.arenaMap,
        slotIndex,
      });
      changed = true;
    } else if (existing.team !== resolvedTeam || existing.displayName !== rp.displayName) {
      existing.team = resolvedTeam;
      existing.displayName = rp.displayName;
      changed = true;
    }
  }

  if (changed) {
    session.arenaMap.revision += 1;
    session.arenaMap.updatedAt = new Date().toISOString();
  }
  return changed;
}

function buildFreshRoomArenaSession(
  room: EdgeStoredRoom,
  mode: ArenaMode,
): ArenaSessionState {
  const mapId = `room-${room.id}`;
  const isFreeForAll = room.mode === 'free_for_all';
  const isPrivate1v1 = room.teamSize === 1 && room.mode === 'duel_1v1';
  const matchMode: AuthoritativeMatchMode = isFreeForAll
    ? 'FREE_FOR_ALL'
    : isPrivate1v1
      ? 'PRIVATE_1V1'
      : 'TEAM_PVP';

  const arenaMap = generateDeterministicArenaMap({
    id: mapId,
    mode,
    seed: `seed-${room.id}`,
    roomId: room.id,
    matchMode,
    aiEnabled: false,
    teamSize: room.teamSize,
    maxPlayers: room.maxPlayers,
    mapPresetId: room.mapId ?? 'outpost_ridge',
    radiusMeters: Math.max(room.arenaSafeRadiusMeters, 18 + room.teamSize * 2),
  });
  const now = Date.now();
  const session: ArenaSessionState = {
    arenaMap,
    matchMode,
    missionType: room.missionType ?? 'eliminations',
    missionTarget: room.scoreLimit,
    hitZoneMode: room.hitZoneMode ?? 'head_and_body',
    aiEnabled: false,
    teamSize: room.teamSize,
    maxPlayers: room.maxPlayers,
    playerCombat: true,
    scores: { wolves: 0, eagles: 0, scoreLimit: room.scoreLimit },
    teamStats: {
      wolves: { kills: 0, headshots: 0, damage: 0, objectives: 0, score: 0 },
      eagles: { kills: 0, headshots: 0, damage: 0, objectives: 0, score: 0 },
    },
    winnerTeam: null,
    winnerPlayerId: null,
    winnerDisplayName: null,
    leaderboardRecorded: false,
    matchState: 'active',
    startedAtTs: now,
    endsAtTs: now + room.matchDurationSec * 1000,
    players: {},
    lastCombatEvent: null,
  };
  syncRoomPlayersIntoArenaSession(session, room);
  return session;
}

export async function ensureRoomArenaSessionEdge(
  env: PagesEnv,
  room: EdgeStoredRoom,
  mode: ArenaMode = 'ar_camera',
): Promise<ArenaSessionState> {
  const mapId = `room-${room.id}`;
  let session = await getArenaSessionEdge(env, mapId);
  if (!session || session.teamSize !== room.teamSize || session.arenaMap.mapPresetId !== (room.mapId ?? 'outpost_ridge')) {
    session = buildFreshRoomArenaSession(room, mode);
  } else {
    syncRoomPlayersIntoArenaSession(session, room);
  }
  await saveArenaSessionEdge(env, session);
  return session;
}

export async function resetRoomArenaSessionEdge(
  env: PagesEnv,
  room: EdgeStoredRoom,
  mode: ArenaMode = 'ar_camera',
): Promise<ArenaSessionState> {
  const session = buildFreshRoomArenaSession(room, mode);
  await saveArenaSessionEdge(env, session);
  return session;
}

export const onRequestPost = async (context: { request: Request; env: PagesEnv }) => {
  const rl = await checkRateLimit(context.request, context.env, 'arena_session', 90);
  if (rl) return rl;

  const auth = await requireEdgeAuth(context.request, context.env);
  if (!auth.ok) return auth.response;

  const body = await readJsonBody<{
    mode?: ArenaMode;
    roomId?: string;
    seed?: string;
    team?: 'wolves' | 'eagles';
  }>(context.request);
  if (!body.ok) return body.response;

  const mode: ArenaMode =
    body.data.mode === 'battle_royale' ||
    body.data.mode === 'ar_camera' ||
    body.data.mode === 'solo'
      ? body.data.mode
      : 'shooting';

  // ---- SCALABLE TEAM PVP ROOM PATH (1v1 .. 8v8, ZERO AI DRONES!) ----
  if (body.data.roomId) {
    const room = await getRoomEdge(context.env, body.data.roomId);
    if (!room || room.state === 'closed') {
      return jsonResponse(
        { error: 'ROOM_NOT_FOUND', message: 'Private room no longer exists or is closed.' },
        404,
      );
    }
    const member = room.players.find((p) => p.playerId === auth.profile.id);
    if (!member && room.hostPlayerId !== auth.profile.id) {
      return jsonResponse(
        { error: 'NOT_ENROLLED', message: 'You must join this private room before loading its arena.' },
        403,
      );
    }

    const session = await ensureRoomArenaSessionEdge(context.env, room, mode);
    const me = session.players[auth.profile.id];
    if (me) {
      me.connected = true;
      me.connectionState = 'CONNECTED';
      me.lastSeenAtTs = Date.now();
      me.disconnectGraceUntilTs = null;
      await saveArenaSessionEdge(context.env, session);
    }

    return jsonResponse({
      session,
      playerId: auth.profile.id,
    });
  }

  // ---- SOLO TRAINING & BATTLE ROYALE PATHS ----
  const mapId = body.data.seed
    ? `seed-${mode}-${body.data.seed.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24)}`
    : mode === 'solo'
      ? 'public-free-roam-shootar'
      : `solo-${mode}-${auth.profile.id.slice(0, 8)}`;
  const seed =
    (body.data.seed ?? '').trim() ||
    (mode === 'solo' ? 'shootar-free-roam-v1' : `shootar-${mode}-${auth.profile.id.slice(0, 8)}`);
  let team: 'wolves' | 'eagles' =
    body.data.team ?? (auth.profile.preferredTeam === 'eagles' ? 'eagles' : 'wolves');
  const radiusMeters = mode === 'battle_royale' || mode === 'solo' ? 28 : 20;
  const durationSec = mode === 'battle_royale' || mode === 'solo' ? 600 : 300;
  const scoreLimit = mode === 'battle_royale' || mode === 'solo' ? 25 : 7;
  const matchMode: AuthoritativeMatchMode =
    mode === 'battle_royale' ? 'BATTLE_ROYALE' : 'SOLO_TRAINING';

  let session = await getArenaSessionEdge(context.env, mapId);
  if (!session) {
    const arenaMap = generateDeterministicArenaMap({
      id: mapId,
      mode,
      seed,
      roomId: null,
      matchMode,
      aiEnabled: true,
      teamSize: 4,
      maxPlayers: 16,
      radiusMeters,
    });
    const now = Date.now();
    session = {
      arenaMap,
      matchMode,
      missionType: 'eliminations',
      missionTarget: scoreLimit,
      aiEnabled: true,
      teamSize: 4,
      maxPlayers: 16,
      playerCombat: true,
      scores: { wolves: 0, eagles: 0, scoreLimit },
      teamStats: {
        wolves: { kills: 0, headshots: 0, damage: 0, objectives: 0, score: 0 },
        eagles: { kills: 0, headshots: 0, damage: 0, objectives: 0, score: 0 },
      },
      winnerTeam: null,
      winnerPlayerId: null,
      winnerDisplayName: null,
      leaderboardRecorded: false,
      matchState: mode === 'ar_camera' ? 'calibrating' : 'active',
      startedAtTs: now,
      endsAtTs: now + durationSec * 1000,
      players: {},
      lastCombatEvent: null,
    };
  }

  if (!session.players[auth.profile.id]) {
    if (mode === 'solo' && !body.data.team) {
      const existingPlayers = Object.values(session.players);
      const wolvesN = existingPlayers.filter((p) => p.team === 'wolves').length;
      const eaglesN = existingPlayers.filter((p) => p.team === 'eagles').length;
      team = wolvesN <= eaglesN ? 'wolves' : 'eagles';
    }
    const existingSameTeam = Object.values(session.players).filter((p) => p.team === team).length;
    session.players[auth.profile.id] = createInitialPlayerRuntime({
      playerId: auth.profile.id,
      displayName: auth.profile.displayName,
      team,
      map: session.arenaMap,
      slotIndex: existingSameTeam,
    });
  } else {
    session.players[auth.profile.id]!.connected = true;
    session.players[auth.profile.id]!.connectionState = 'CONNECTED';
    session.players[auth.profile.id]!.lastSeenAtTs = Date.now();
  }

  await saveArenaSessionEdge(context.env, session);
  return jsonResponse({
    session,
    playerId: auth.profile.id,
  });
};
