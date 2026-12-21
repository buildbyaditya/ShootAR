import type { FastifyInstance } from 'fastify';
import {
  applyArenaIntent,
  ArenaIntentRequestSchema,
  ArenaModeSchema,
  createInitialPlayerRuntime,
  generateDeterministicArenaMap,
  type ArenaSessionState,
  type AuthoritativeMatchMode,
} from '@wve/shared';
import type { AppConfig } from '../config.js';
import type { DataStore, StoredRoom } from '../store/types.js';
import { requireAuth } from '../security/authGuard.js';

const arenaSessions = new Map<string, ArenaSessionState>();

function syncRoomPlayersNode(session: ArenaSessionState, room: StoredRoom): void {
  const isPrivate1v1 = room.teamSize === 1 && room.mode === 'duel_1v1';
  const expectedMode: AuthoritativeMatchMode = isPrivate1v1 ? 'PRIVATE_1V1' : 'TEAM_PVP';

  session.matchMode = expectedMode;
  session.aiEnabled = false;
  session.teamSize = room.teamSize;
  session.maxPlayers = room.maxPlayers;
  session.playerCombat = true;
  session.arenaMap.matchMode = expectedMode;
  session.arenaMap.aiEnabled = false;
  session.arenaMap.teamSize = room.teamSize;
  session.arenaMap.maxPlayers = room.maxPlayers;
  session.arenaMap.playerCombat = true;
  session.arenaMap.drones = [];
  session.arenaMap.targets = [];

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
    } else {
      existing.team = resolvedTeam;
      existing.displayName = rp.displayName;
    }
  }
}

export function registerArenaRoutes(
  app: FastifyInstance,
  config: AppConfig,
  store: DataStore,
): void {
  app.post('/api/arenas/session', async (req, reply) => {
    const auth = await requireAuth(req, reply, config, store);
    if (!auth) return;

    const body = (req.body ?? {}) as {
      mode?: string;
      roomId?: string;
      seed?: string;
      team?: 'wolves' | 'eagles';
    };
    const parsedMode = ArenaModeSchema.safeParse(body.mode ?? 'shooting');
    const mode = parsedMode.success ? parsedMode.data : 'shooting';

    if (body.roomId) {
      const room = await store.getRoomById(body.roomId);
      if (!room || room.state === 'closed') {
        return reply.code(404).send({ error: 'ROOM_NOT_FOUND', message: 'Private room not found.' });
      }
      const member = room.players.find((p) => p.playerId === auth.playerId);
      if (!member && room.hostPlayerId !== auth.playerId) {
        return reply.code(403).send({ error: 'NOT_ENROLLED', message: 'Join room first.' });
      }
      const mapId = `room-${room.id}`;
      const isFfa = room.mode === 'free_for_all';
      const isPrivate1v1 = room.teamSize === 1 && room.mode === 'duel_1v1';
      const matchMode: AuthoritativeMatchMode = isFfa
        ? 'FREE_FOR_ALL'
        : isPrivate1v1
          ? 'PRIVATE_1V1'
          : 'TEAM_PVP';

      let session = arenaSessions.get(mapId);
      if (!session) {
        const arenaMap = generateDeterministicArenaMap({
          id: mapId,
          mode,
          seed: `seed-${room.id}`,
          roomId: room.id,
          matchMode,
          aiEnabled: false,
          teamSize: room.teamSize,
          maxPlayers: room.maxPlayers,
          radiusMeters: room.arenaSafeRadiusMeters,
        });
        const now = Date.now();
        session = {
          arenaMap,
          matchMode,
          missionType: room.missionType ?? 'eliminations',
          missionTarget: room.scoreLimit,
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
          cvTargets: {},
          lastCombatEvent: null,
        };
        arenaSessions.set(mapId, session);
      }

      syncRoomPlayersNode(session, room);
      const me = session.players[auth.playerId];
      if (me) {
        me.connected = true;
        me.connectionState = 'CONNECTED';
        me.lastSeenAtTs = Date.now();
        me.disconnectGraceUntilTs = null;
      }
      return reply.send({ session, playerId: auth.playerId });
    }

    const mapId = body.seed
      ? `seed-${mode}-${body.seed.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24)}`
      : mode === 'solo'
        ? 'public-free-roam-shootar'
        : `solo-${mode}-${auth.playerId.slice(0, 8)}`;
    const seed =
      (body.seed ?? '').trim() ||
      (mode === 'solo' ? 'shootar-free-roam-v1' : `shootar-${mode}-${auth.playerId.slice(0, 8)}`);
    let team: 'wolves' | 'eagles' =
      body.team ?? (auth.profile.preferredTeam === 'eagles' ? 'eagles' : 'wolves');
    const radiusMeters = mode === 'battle_royale' || mode === 'solo' ? 28 : 20;
    const durationSec = mode === 'battle_royale' || mode === 'solo' ? 600 : 300;
    const scoreLimit = mode === 'battle_royale' || mode === 'solo' ? 25 : 7;
    const matchMode: AuthoritativeMatchMode =
      mode === 'battle_royale' ? 'BATTLE_ROYALE' : 'SOLO_TRAINING';

    let session = arenaSessions.get(mapId);
    if (!session) {
      const arenaMap = generateDeterministicArenaMap({
        id: mapId,
        mode,
        seed,
        roomId: null,
        matchMode,
        aiEnabled: true,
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
          cvTargets: {},
          lastCombatEvent: null,
        };
      arenaSessions.set(mapId, session);
    }

    if (!session.players[auth.playerId]) {
      if (mode === 'solo' && !body.team) {
        const existingPlayers = Object.values(session.players);
        const wolvesN = existingPlayers.filter((p) => p.team === 'wolves').length;
        const eaglesN = existingPlayers.filter((p) => p.team === 'eagles').length;
        team = wolvesN <= eaglesN ? 'wolves' : 'eagles';
      }
      session.players[auth.playerId] = createInitialPlayerRuntime({
        playerId: auth.playerId,
        displayName: auth.profile.displayName,
        team,
        map: session.arenaMap,
      });
    }

    return reply.send({ session, playerId: auth.playerId });
  });

  app.get<{ Params: { mapId: string } }>('/api/arenas/:mapId', async (req, reply) => {
    const auth = await requireAuth(req, reply, config, store);
    if (!auth) return;

    const session = arenaSessions.get(req.params.mapId);
    if (!session) {
      return reply.code(404).send({ error: 'ARENA_NOT_FOUND', message: 'Arena session not found.' });
    }
    if (session.arenaMap.roomId) {
      const room = await store.getRoomById(session.arenaMap.roomId);
      if (room) syncRoomPlayersNode(session, room);
    }
    return reply.send({ session, playerId: auth.playerId });
  });

  app.post<{ Params: { mapId: string } }>('/api/arenas/:mapId/intent', async (req, reply) => {
    const auth = await requireAuth(req, reply, config, store);
    if (!auth) return;

    const parsed = ArenaIntentRequestSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return reply.code(400).send({ error: 'VALIDATION_ERROR', issues: parsed.error.issues });
    }

    const session = arenaSessions.get(req.params.mapId);
    if (!session) {
      return reply.code(404).send({ error: 'ARENA_NOT_FOUND', message: 'Arena session not found.' });
    }

    const outcome = applyArenaIntent(session, auth.playerId, parsed.data);
    return reply.code(outcome.status).send({
      ok: outcome.ok,
      event: outcome.event,
      message: outcome.message,
      details: outcome.details,
      session,
      playerId: auth.playerId,
    });
  });
}
