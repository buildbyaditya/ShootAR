import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  CreateRoomRequestSchema,
  HostRoomActionRequestSchema,
  INVALID_ROOM_LINK_MESSAGE,
  JoinRoomRequestSchema,
  ResolveInviteRequestSchema,
  type RoomPlayer,
  type RoomSummary,
  type SignedInvite,
} from '@wve/shared';
import type { AppConfig } from '../config.js';
import type { DataStore, StoredInvite, StoredRoom } from '../store/types.js';
import { requireAuth } from '../security/authGuard.js';
import {
  generateNonce,
  generateOpaqueInviteToken,
  generateVisibleRoomCode,
  hashPasscode,
  signHmac,
  verifyHmac,
  verifyPasscode,
} from '../security/tokens.js';

function toPublicRoomSummary(room: StoredRoom): RoomSummary {
  return {
    id: room.id,
    code: room.code,
    roomName: room.roomName,
    hostPlayerId: room.hostPlayerId,
    hostDisplayName: room.hostDisplayName,
    mode: room.mode,
    teamSize: room.teamSize,
    maxPlayers: room.maxPlayers,
    mapId: room.mapId ?? 'outpost_ridge',
    autoBalance: Boolean(room.autoBalance),
    playerCount: room.players.length,
    teamsLocked: room.teamsLocked,
    allowLateSpectator: room.allowLateSpectator,
    matchDurationSec: room.matchDurationSec,
    scoreLimit: room.scoreLimit,
    lootDensity: room.lootDensity,
    missionType: room.missionType,
    hitZoneMode: room.hitZoneMode ?? "head_and_body",
    coverMode: room.coverMode,
    arenaSafeRadiusMeters: room.arenaSafeRadiusMeters,
    hasPasscode: room.hasPasscode,
    state: room.state,
    lifecycleState: room.lifecycleState ?? 'WAITING_FOR_PLAYERS',
    createdAt: room.createdAt,
  };
}

function formatSignedInvite(
  room: StoredRoom,
  invite: StoredInvite,
  config: AppConfig,
): SignedInvite {
  return {
    inviteId: invite.id,
    token: invite.token,
    inviteUrl: `${config.resolvedBaseUrl}/room/${encodeURIComponent(invite.token)}`,
    visibleCode: room.code,
    expiresAt: invite.expiresAt,
    hasPasscode: room.hasPasscode,
  };
}

function inviteSignaturePayload(roomId: string, token: string, nonce: string, expiresAt: string): string {
  return `${roomId}.${token}.${nonce}.${expiresAt}`;
}

async function issueRoomInvite(
  room: StoredRoom,
  issuedByPlayerId: string,
  ttlMinutes: number,
  config: AppConfig,
  store: DataStore,
): Promise<SignedInvite> {
  const token = generateOpaqueInviteToken(); // 128 bits entropy, opaque base64url
  const nonce = generateNonce(12);
  const expiresAt = new Date(Date.now() + ttlMinutes * 60_000).toISOString();
  const tokenSignature = signHmac(
    inviteSignaturePayload(room.id, token, nonce, expiresAt),
    config.INVITE_SIGNING_SECRET,
  );

  const stored = await store.createInvite({
    roomId: room.id,
    issuedByPlayerId,
    token,
    tokenSignature,
    nonce,
    expiresAt,
  });

  return formatSignedInvite(room, stored, config);
}

function chooseTeam(
  room: StoredRoom,
  preferred: 'wolves' | 'eagles' | 'auto',
): 'wolves' | 'eagles' {
  const wolvesCount = room.players.filter((p) => p.team === 'wolves').length;
  const eaglesCount = room.players.filter((p) => p.team === 'eagles').length;
  if (preferred === 'wolves' && wolvesCount < room.teamSize) return 'wolves';
  if (preferred === 'eagles' && eaglesCount < room.teamSize) return 'eagles';
  return wolvesCount <= eaglesCount ? 'wolves' : 'eagles';
}

const RegenerateBodySchema = z.object({
  inviteTtlMinutes: z.number().int().min(5).max(60).default(15),
});

const JoinByCodeBodySchema = z.object({
  visibleCode: z.string().trim().min(4).max(24),
  passcode: z.string().trim().min(4).max(16),
});

export function registerRoomRoutes(
  app: FastifyInstance,
  config: AppConfig,
  store: DataStore,
): void {
  // POST /api/rooms — create private online room + 128-bit opaque signed invite URL
  app.post('/api/rooms', async (req, reply) => {
    const auth = await requireAuth(req, reply, config, store);
    if (!auth) return;

    const parsed = CreateRoomRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: 'VALIDATION_ERROR',
        issues: parsed.error.issues,
      });
    }

    const passcodeSecrets =
      parsed.data.requirePasscode && parsed.data.passcode
        ? hashPasscode(parsed.data.passcode)
        : { hash: null, salt: null };

    const room = await store.createRoom(auth.profile, parsed.data, {
      passcodeHash: passcodeSecrets.hash,
      passcodeSalt: passcodeSecrets.salt,
      code: generateVisibleRoomCode(),
      lootSeed: generateNonce(16),
    });

    const invite = await issueRoomInvite(
      room,
      auth.playerId,
      parsed.data.inviteTtlMinutes,
      config,
      store,
    );

    return reply.code(201).send({
      room: toPublicRoomSummary(room),
      invite,
      players: room.players,
    });
  });

  app.get('/api/rooms/mine', async (req, reply) => {
    const auth = await requireAuth(req, reply, config, store);
    if (!auth) return;
    const rooms = await store.listRoomsByHost(auth.playerId);
    return reply.send({ rooms: rooms.map(toPublicRoomSummary) });
  });

  // POST /api/rooms/resolve — validate opaque /room/:inviteToken without leaking roster to uninvited users
  async function handleResolveInvite(
    token: string,
    passcode: string | undefined,
    requesterId: string | null,
  ) {
    const storedInvite = await store.getInviteByToken(token);
    if (!storedInvite || storedInvite.revokedAt !== null) {
      return { status: 404 as const, body: { error: 'INVITE_INVALID', message: INVALID_ROOM_LINK_MESSAGE } };
    }
    if (Date.parse(storedInvite.expiresAt) <= Date.now()) {
      return { status: 410 as const, body: { error: 'INVITE_EXPIRED', message: INVALID_ROOM_LINK_MESSAGE } };
    }
    const sigOk = verifyHmac(
      inviteSignaturePayload(
        storedInvite.roomId,
        storedInvite.token,
        storedInvite.nonce,
        storedInvite.expiresAt,
      ),
      storedInvite.tokenSignature,
      config.INVITE_SIGNING_SECRET,
    );
    if (!sigOk) {
      return { status: 400 as const, body: { error: 'INVITE_INVALID', message: INVALID_ROOM_LINK_MESSAGE } };
    }

    const room = await store.getRoomById(storedInvite.roomId);
    if (!room || room.state === 'closed') {
      return { status: 404 as const, body: { error: 'ROOM_CLOSED', message: INVALID_ROOM_LINK_MESSAGE } };
    }

    const isExistingMember = requesterId
      ? room.players.some((p) => p.playerId === requesterId)
      : false;
    const isFull = room.players.length >= room.maxPlayers && !isExistingMember;
    if (isFull && !room.allowLateSpectator) {
      return { status: 409 as const, body: { error: 'ROOM_FULL', message: INVALID_ROOM_LINK_MESSAGE } };
    }

    if (room.hasPasscode && !isExistingMember) {
      if (!passcode) {
        return {
          status: 200 as const,
          body: {
            valid: true,
            requiresPasscode: true,
            passcodeVerified: false,
            expiresAt: storedInvite.expiresAt,
            roomId: room.id,
            roomName: room.roomName,
            mode: room.mode,
            teamSize: room.teamSize,
            maxPlayers: room.maxPlayers,
            playerCount: room.players.length,
            state: room.state,
            allowLateSpectator: room.allowLateSpectator,
          },
        };
      }
      if (
        !room.passcodeHash ||
        !room.passcodeSalt ||
        !verifyPasscode(passcode, room.passcodeHash, room.passcodeSalt)
      ) {
        return {
          status: 403 as const,
          body: { error: 'INVALID_PASSCODE', message: 'Incorrect room passcode.' },
        };
      }
    }

    return {
      status: 200 as const,
      body: {
        valid: true,
        requiresPasscode: room.hasPasscode,
        passcodeVerified: true,
        expiresAt: storedInvite.expiresAt,
        roomId: room.id,
        roomName: room.roomName,
        mode: room.mode,
        teamSize: room.teamSize,
        maxPlayers: room.maxPlayers,
        playerCount: room.players.length,
        state: room.state,
        allowLateSpectator: room.allowLateSpectator,
        room: toPublicRoomSummary(room),
        players: isExistingMember ? room.players : undefined,
      },
    };
  }

  app.post('/api/rooms/resolve', async (req, reply) => {
    const parsed = ResolveInviteRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'INVITE_INVALID', message: INVALID_ROOM_LINK_MESSAGE });
    }
    const result = await handleResolveInvite(parsed.data.token, parsed.data.passcode, null);
    return reply.code(result.status).send(result.body);
  });

  // Backwards-compatible Checkpoint 1 alias
  app.post('/api/rooms/resolve-invite', async (req, reply) => {
    const auth = await requireAuth(req, reply, config, store);
    if (!auth) return;
    const parsed = ResolveInviteRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'INVITE_INVALID', message: INVALID_ROOM_LINK_MESSAGE });
    }
    const result = await handleResolveInvite(parsed.data.token, parsed.data.passcode, auth.playerId);
    return reply.code(result.status).send(result.body);
  });

  // POST /api/rooms/join-by-code — NEVER exposes room state from visible code alone; requires passcode!
  app.post('/api/rooms/join-by-code', async (req, reply) => {
    const auth = await requireAuth(req, reply, config, store);
    if (!auth) return;

    const parsed = JoinByCodeBodySchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: 'PASSCODE_REQUIRED',
        message: 'Manual room code join requires both the visible room code and the host passcode.',
      });
    }

    const room = await store.getRoomByCode(parsed.data.visibleCode);
    if (!room || room.state === 'closed' || !room.hasPasscode || !room.passcodeHash || !room.passcodeSalt) {
      return reply.code(404).send({
        error: 'INVITE_INVALID',
        message: INVALID_ROOM_LINK_MESSAGE,
      });
    }

    if (!verifyPasscode(parsed.data.passcode, room.passcodeHash, room.passcodeSalt)) {
      return reply.code(403).send({
        error: 'INVALID_PASSCODE',
        message: INVALID_ROOM_LINK_MESSAGE,
      });
    }

    const activeInvite = await store.getActiveInviteForRoom(room.id);
    if (!activeInvite) {
      return reply.code(410).send({
        error: 'INVITE_EXPIRED',
        message: INVALID_ROOM_LINK_MESSAGE,
      });
    }

    return reply.send({
      roomId: room.id,
      inviteToken: activeInvite.token,
      roomPath: `/room/${encodeURIComponent(activeInvite.token)}`,
    });
  });

  // POST /api/rooms/:id/join — server-authoritative join, team assignment & readiness update
  app.post<{ Params: { id: string } }>('/api/rooms/:id/join', async (req, reply) => {
    const auth = await requireAuth(req, reply, config, store);
    if (!auth) return;

    const parsed = JoinRoomRequestSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return reply.code(400).send({ error: 'VALIDATION_ERROR', issues: parsed.error.issues });
    }

    const room = await store.getRoomById(req.params.id);
    if (!room || room.state === 'closed') {
      return reply.code(404).send({ error: 'ROOM_NOT_FOUND', message: INVALID_ROOM_LINK_MESSAGE });
    }

    const existingIdx = room.players.findIndex((p) => p.playerId === auth.playerId);
    const isHost = room.hostPlayerId === auth.playerId;

    // Non-members must present a valid, non-expired, non-revoked invite token (+ passcode if set)
    if (existingIdx === -1 && !isHost) {
      if (!parsed.data.inviteToken) {
        return reply.code(403).send({ error: 'INVITE_REQUIRED', message: INVALID_ROOM_LINK_MESSAGE });
      }
      const inv = await store.getInviteByToken(parsed.data.inviteToken);
      if (
        !inv ||
        inv.roomId !== room.id ||
        inv.revokedAt !== null ||
        Date.parse(inv.expiresAt) <= Date.now()
      ) {
        return reply.code(403).send({ error: 'INVITE_INVALID', message: INVALID_ROOM_LINK_MESSAGE });
      }
      if (room.hasPasscode) {
        if (
          !parsed.data.passcode ||
          !room.passcodeHash ||
          !room.passcodeSalt ||
          !verifyPasscode(parsed.data.passcode, room.passcodeHash, room.passcodeSalt)
        ) {
          return reply.code(403).send({ error: 'INVALID_PASSCODE', message: 'Incorrect room passcode.' });
        }
      }

      if (room.state !== 'lobby' && room.players.length >= room.maxPlayers) {
        if (room.allowLateSpectator) {
          return reply.send({
            room: toPublicRoomSummary(room),
            players: room.players,
            invite: null,
            role: 'spectator',
            matchInProgress: true,
          });
        }
        return reply.code(409).send({
          error: 'MATCH_IN_PROGRESS',
          message: 'Match is already in progress in this private room.',
        });
      }

      if (room.players.length >= room.maxPlayers) {
        return reply.code(409).send({ error: 'ROOM_FULL', message: INVALID_ROOM_LINK_MESSAGE });
      }

      const assignedTeam =
        room.mode === 'duel_1v1' && room.players.length === 1
          ? room.players[0]!.team === 'wolves'
            ? 'eagles'
            : 'wolves'
          : chooseTeam(room, parsed.data.team);
      const nextPlayer: RoomPlayer = {
        playerId: auth.playerId,
        displayName: auth.profile.displayName,
        avatarId: auth.profile.avatarId,
        team: assignedTeam,
        ready: Boolean(parsed.data.ready),
        isHost: false,
        joinedAt: new Date().toISOString(),
      };
      room.players = [...room.players, nextPlayer];
      await store.saveRoom(room);
    } else if (existingIdx >= 0) {
      // Existing member updates team (if unlocked) or ready toggle
      const current = room.players[existingIdx]!;
      let nextTeam = current.team;
      if (!room.teamsLocked && parsed.data.team !== 'auto' && parsed.data.team !== current.team) {
        const targetCount = room.players.filter((p) => p.team === parsed.data.team).length;
        if (targetCount < room.teamSize) {
          nextTeam = parsed.data.team;
        }
      }
      room.players[existingIdx] = {
        ...current,
        team: nextTeam,
        ready: parsed.data.ready ?? current.ready,
      };
      await store.saveRoom(room);
    }

    const activeInvite = isHost ? await store.getActiveInviteForRoom(room.id) : null;
    return reply.send({
      room: toPublicRoomSummary(room),
      players: room.players,
      invite: activeInvite ? formatSignedInvite(room, activeInvite, config) : null,
      role: isHost ? 'host' : 'player',
      matchInProgress: room.state !== 'lobby',
    });
  });

  // POST /api/rooms/:id/revoke — host-only immediate invite revocation
  app.post<{ Params: { id: string } }>('/api/rooms/:id/revoke', async (req, reply) => {
    const auth = await requireAuth(req, reply, config, store);
    if (!auth) return;

    const room = await store.getRoomById(req.params.id);
    if (!room) {
      return reply.code(404).send({ error: 'ROOM_NOT_FOUND', message: 'Private room not found.' });
    }
    if (room.hostPlayerId !== auth.playerId) {
      return reply.code(403).send({
        error: 'HOST_ONLY',
        message: 'Only the host can revoke private room invite links.',
      });
    }

    await store.revokeRoomInvites(room.id);
    return reply.send({ revoked: true, roomId: room.id });
  });

  // POST /api/rooms/:id/regenerate — host-only revoke + issue fresh 128-bit invite token
  async function handleRegenerate(
    roomId: string,
    playerId: string,
    body: unknown,
    reply: import('fastify').FastifyReply,
  ) {
    const room = await store.getRoomById(roomId);
    if (!room) {
      return reply.code(404).send({ error: 'ROOM_NOT_FOUND', message: 'Private room not found.' });
    }
    if (room.hostPlayerId !== playerId) {
      return reply.code(403).send({
        error: 'HOST_ONLY',
        message: 'Only the host can regenerate private room invite links.',
      });
    }
    const parsed = RegenerateBodySchema.safeParse(body ?? {});
    if (!parsed.success) {
      return reply.code(400).send({ error: 'VALIDATION_ERROR', issues: parsed.error.issues });
    }
    await store.revokeRoomInvites(room.id);
    const invite = await issueRoomInvite(room, playerId, parsed.data.inviteTtlMinutes, config, store);
    return reply.code(201).send({ invite });
  }

  app.post<{ Params: { id: string } }>('/api/rooms/:id/regenerate', async (req, reply) => {
    const auth = await requireAuth(req, reply, config, store);
    if (!auth) return;
    return handleRegenerate(req.params.id, auth.playerId, req.body, reply);
  });

  // Backwards-compatible alias
  app.post<{ Params: { roomId: string } }>('/api/rooms/:roomId/invite', async (req, reply) => {
    const auth = await requireAuth(req, reply, config, store);
    if (!auth) return;
    return handleRegenerate(req.params.roomId, auth.playerId, req.body, reply);
  });

  // POST /api/rooms/:id/host-action — lock teams, kick player, start/end match
  app.post<{ Params: { id: string } }>('/api/rooms/:id/host-action', async (req, reply) => {
    const auth = await requireAuth(req, reply, config, store);
    if (!auth) return;

    const room = await store.getRoomById(req.params.id);
    if (!room) {
      return reply.code(404).send({ error: 'ROOM_NOT_FOUND', message: 'Private room not found.' });
    }
    if (room.hostPlayerId !== auth.playerId) {
      return reply.code(403).send({ error: 'HOST_ONLY', message: 'Host permission required.' });
    }

    const parsed = HostRoomActionRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'VALIDATION_ERROR', issues: parsed.error.issues });
    }

    switch (parsed.data.action) {
      case 'lock_teams':
        room.teamsLocked = true;
        break;
      case 'unlock_teams':
        room.teamsLocked = false;
        break;
      case 'kick_player':
        if (parsed.data.targetPlayerId && parsed.data.targetPlayerId !== room.hostPlayerId) {
          room.players = room.players.filter((p) => p.playerId !== parsed.data.targetPlayerId);
        }
        break;
      case 'start_match':
        room.teamsLocked = true;
        room.state = 'active';
        break;
      case 'end_match':
        room.state = 'results';
        break;
    }

    await store.saveRoom(room);
    const activeInvite = await store.getActiveInviteForRoom(room.id);
    return reply.send({
      room: toPublicRoomSummary(room),
      players: room.players,
      invite: activeInvite ? formatSignedInvite(room, activeInvite, config) : null,
      role: 'host',
      matchInProgress: room.state !== 'lobby',
    });
  });
}
