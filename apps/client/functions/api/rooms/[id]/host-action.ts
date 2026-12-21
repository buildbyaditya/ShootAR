import {
  computeRoomLifecycleState,
  deleteRoomEdge,
  formatActiveInviteEdge,
  getRoomEdge,
  hashPasscodeEdge,
  jsonResponse,
  readJsonBody,
  requireEdgeAuth,
  revokeRoomActiveInviteEdge,
  sanitizeRoomSummary,
  saveRoomEdge,
  unregisterHostRoomIdEdge,
  type EdgeStoredRoom,
  type PagesEnv,
} from '../../../_lib/edge';
import { ensureRoomArenaSessionEdge, resetRoomArenaSessionEdge } from '../../arenas/session';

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
  // STRICT SERVER-SIDE HOST AUTHORIZATION — never rely on frontend button hiding!
  if (room.hostPlayerId !== auth.profile.id) {
    return jsonResponse(
      { error: 'HOST_ONLY', message: 'Only the room host can modify settings or start the match.' },
      403,
    );
  }

  const body = await readJsonBody<{
    action?:
      | 'lock_teams'
      | 'unlock_teams'
      | 'kick_player'
      | 'start_match'
      | 'end_match'
      | 'restart_match'
      | 'close_room'
      | 'delete_room'
      | 'auto_balance'
      | 'update_settings';
    targetPlayerId?: string;
    settings?: {
      roomName?: string;
      teamSize?: number;
      mode?: EdgeStoredRoom['mode'];
      mapId?: string;
      scoreLimit?: number;
      matchDurationSec?: number;
      lootDensity?: EdgeStoredRoom['lootDensity'];
      missionType?: string;
      hitZoneMode?: 'head_and_body' | 'body_only';
      allowLateSpectator?: boolean;
      autoBalance?: boolean;
      requirePasscode?: boolean;
      passcode?: string;
    };
  }>(context.request);
  if (!body.ok) return body.response;

  switch (body.data.action) {
    case 'lock_teams':
      room.teamsLocked = true;
      break;

    case 'unlock_teams':
      room.teamsLocked = false;
      break;

    case 'kick_player':
      if (body.data.targetPlayerId && body.data.targetPlayerId !== room.hostPlayerId) {
        room.players = room.players.filter((p) => p.playerId !== body.data.targetPlayerId);
        room.lifecycleState = computeRoomLifecycleState(room);
      }
      break;

    case 'auto_balance': {
      room.players = room.players.map((p, idx) => ({
        ...p,
        team: idx % 2 === 0 ? 'wolves' : 'eagles',
      }));
      room.lifecycleState = computeRoomLifecycleState(room);
      break;
    }

    case 'update_settings': {
      const s = body.data.settings;
      if (!s) {
        return jsonResponse({ error: 'VALIDATION_ERROR', message: 'Missing settings payload.' }, 400);
      }

      if (typeof s.roomName === 'string') {
        const cleaned = s.roomName.trim();
        if (cleaned.length < 3 || cleaned.length > 40) {
          return jsonResponse(
            { error: 'VALIDATION_ERROR', message: 'Room name must be 3–40 characters.' },
            400,
          );
        }
        room.roomName = cleaned;
      }

      // Apply mode first if specified so teamSize logic respects the target mode (FFA vs VS)
      if (s.mode) {
        room.mode = s.mode;
        if (s.mode === 'duel_1v1' && typeof s.teamSize !== 'number') {
          if (room.players.length > 2) {
            return jsonResponse(
              {
                error: 'TOO_MANY_PLAYERS',
                message: 'Kick extra players before switching to 1v1 Duel (max 2 players).',
              },
              409,
            );
          }
          room.teamSize = 1;
          room.maxPlayers = 2;
        }
      }

      if (typeof s.teamSize === 'number') {
        const nextSize = Math.max(1, Math.min(8, Math.round(s.teamSize)));
        const nextMax = nextSize * 2;
        if (room.players.length > nextMax) {
          return jsonResponse(
            {
              error: 'TOO_MANY_PLAYERS',
              message: `Room currently has ${room.players.length} players. Remove players before shrinking max capacity to ${nextMax}.`,
            },
            409,
          );
        }
        room.teamSize = nextSize;
        room.maxPlayers = nextMax;
        if (room.mode !== 'free_for_all') {
          if (nextSize === 1 && room.mode !== 'duel_1v1') {
            room.mode = 'duel_1v1';
          } else if (nextSize > 1 && room.mode === 'duel_1v1') {
            room.mode = 'squad_clash';
          }
        }
      }

      // Ensure VS team counts never exceed teamSize after mode/size edit
      if (room.mode !== 'free_for_all') {
        const wolvesN = room.players.filter((p) => p.team === 'wolves').length;
        const eaglesN = room.players.filter((p) => p.team === 'eagles').length;
        if (wolvesN > room.teamSize || eaglesN > room.teamSize) {
          room.players = room.players.map((p, idx) => ({
            ...p,
            team: idx % 2 === 0 ? 'wolves' : 'eagles',
          }));
        }
      }

      if (typeof s.mapId === 'string' && s.mapId.trim().length >= 2) {
        room.mapId = s.mapId.trim().slice(0, 40);
      }
      if (typeof s.scoreLimit === 'number') {
        room.scoreLimit = Math.max(1, Math.min(5000, Math.round(s.scoreLimit)));
      }
      if (typeof s.matchDurationSec === 'number') {
        room.matchDurationSec = Math.max(120, Math.min(1200, Math.round(s.matchDurationSec)));
      }
      if (s.lootDensity) room.lootDensity = s.lootDensity;
      if (s.missionType) room.missionType = s.missionType;
      if (s.hitZoneMode === 'head_and_body' || s.hitZoneMode === 'body_only') {
        room.hitZoneMode = s.hitZoneMode;
      }
      if (typeof s.allowLateSpectator === 'boolean') room.allowLateSpectator = s.allowLateSpectator;
      if (typeof s.autoBalance === 'boolean') {
        room.autoBalance = room.mode === 'free_for_all' ? false : s.autoBalance;
      }

      // Passcode enable / rotate / remove
      if (s.requirePasscode === false) {
        room.hasPasscode = false;
        room.passcodeHash = null;
        room.passcodeSalt = null;
      } else if (s.requirePasscode === true || (typeof s.passcode === 'string' && s.passcode.trim().length > 0)) {
        const code = (s.passcode ?? '').trim();
        if (code.length > 0) {
          if (!/^[A-Z0-9]{4,12}$/i.test(code)) {
            return jsonResponse(
              { error: 'VALIDATION_ERROR', message: 'Passcode must be 4–12 letters or digits.' },
              400,
            );
          }
          const hashed = await hashPasscodeEdge(code);
          room.hasPasscode = true;
          room.passcodeHash = hashed.hash;
          room.passcodeSalt = hashed.salt;
        } else if (!room.hasPasscode) {
          return jsonResponse(
            { error: 'VALIDATION_ERROR', message: 'Provide a 4–12 character passcode to enable passcode lock.' },
            400,
          );
        }
      }

      room.lifecycleState = computeRoomLifecycleState(room);
      break;
    }

    case 'start_match': {
      if (room.state === 'closed') {
        return jsonResponse({ error: 'ROOM_CLOSED', message: 'Cannot start a closed room.' }, 409);
      }
      if (room.mode !== 'free_for_all') {
        const wolvesN = room.players.filter((p) => p.team === 'wolves').length;
        const eaglesN = room.players.filter((p) => p.team === 'eagles').length;
        if (room.players.length >= 2 && (wolvesN === 0 || eaglesN === 0)) {
          room.players = room.players.map((p, idx) => ({
            ...p,
            team: idx % 2 === 0 ? 'wolves' : 'eagles',
          }));
        }
        room.teamsLocked = true;
      }
      room.state = 'active';
      room.lifecycleState = 'LIVE';
      await ensureRoomArenaSessionEdge(context.env, room, 'ar_camera');
      break;
    }

    case 'restart_match': {
      if (room.mode !== 'free_for_all') {
        room.teamsLocked = true;
      }
      room.state = 'active';
      room.lifecycleState = 'LIVE';
      await resetRoomArenaSessionEdge(context.env, room, 'ar_camera');
      break;
    }

    case 'end_match':
      room.state = 'results';
      room.lifecycleState = 'RESULTS';
      break;

    case 'close_room':
      room.state = 'closed';
      room.lifecycleState = 'CLOSED';
      await revokeRoomActiveInviteEdge(context.env, room);
      await unregisterHostRoomIdEdge(context.env, room.hostPlayerId, room.id);
      break;

    case 'delete_room': {
      const deletedSummary = {
        ...sanitizeRoomSummary(room),
        state: 'closed' as const,
        lifecycleState: 'CLOSED' as const,
      };
      await deleteRoomEdge(context.env, room);
      return jsonResponse({
        deleted: true,
        room: deletedSummary,
        players: [],
        invite: null,
        role: 'host',
        matchInProgress: false,
      });
    }

    default:
      return jsonResponse({ error: 'INVALID_ACTION', message: 'Unsupported host action.' }, 400);
  }

  await saveRoomEdge(context.env, room);

  const inviteInfo =
    room.state !== 'closed'
      ? await formatActiveInviteEdge(context.request, context.env, room)
      : { invite: null, inviteStatus: 'revoked' as const };

  return jsonResponse({
    room: sanitizeRoomSummary(room),
    players: room.players,
    invite: inviteInfo.invite,
    role: 'host',
    matchInProgress: room.state === 'active',
  });
};
