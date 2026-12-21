import {
  checkRateLimit,
  generateVisibleCode,
  hashPasscodeEdge,
  issueRoomInviteEdge,
  jsonResponse,
  readJsonBody,
  requireEdgeAuth,
  sanitizeRoomSummary,
  saveRoomEdge,
  type EdgeStoredRoom,
  type PagesEnv,
} from '../../_lib/edge';

export const onRequestPost = async (context: { request: Request; env: PagesEnv }) => {
  const rl = await checkRateLimit(context.request, context.env, 'room_create', 15);
  if (rl) return rl;

  const auth = await requireEdgeAuth(context.request, context.env);
  if (!auth.ok) return auth.response;

  const body = await readJsonBody<{
    roomName?: string;
    mode?: EdgeStoredRoom['mode'];
    teamSize?: number;
    mapId?: string;
    autoBalance?: boolean;
    matchDurationSec?: number;
    scoreLimit?: number;
    lootDensity?: EdgeStoredRoom['lootDensity'];
    missionType?: string;
    hitZoneMode?: 'head_and_body' | 'body_only';
    coverMode?: EdgeStoredRoom['coverMode'];
    arenaSafeRadiusMeters?: number;
    allowLateSpectator?: boolean;
    requirePasscode?: boolean;
    passcode?: string;
    inviteTtlMinutes?: number;
    hostConfirmedSafeVenue?: boolean;
  }>(context.request);
  if (!body.ok) return body.response;

  const d = body.data;
  const roomName = (d.roomName ?? '').trim();
  if (roomName.length < 3 || roomName.length > 40) {
    return jsonResponse({ error: 'VALIDATION_ERROR', message: 'Room name must be 3–40 characters.' }, 400);
  }
  if (d.hostConfirmedSafeVenue !== true) {
    return jsonResponse(
      { error: 'VALIDATION_ERROR', message: 'Host must confirm a private, hazard-free safe venue.' },
      400,
    );
  }

  const mode = d.mode ?? 'duel_1v1';
  const teamSize = Math.max(1, Math.min(8, Math.round(Number(d.teamSize ?? 1))));
  if (mode === 'duel_1v1' && teamSize !== 1) {
    return jsonResponse({ error: 'VALIDATION_ERROR', message: 'Duel 1v1 requires team size 1.' }, 400);
  }
  if (teamSize < 1 || teamSize > 8) {
    return jsonResponse(
      { error: 'VALIDATION_ERROR', message: 'Team size must be between 1v1 and 8v8.' },
      400,
    );
  }

  let passcodeHash: string | null = null;
  let passcodeSalt: string | null = null;
  if (d.requirePasscode) {
    const code = (d.passcode ?? '').trim();
    if (!/^[A-Z0-9]{4,12}$/i.test(code)) {
      return jsonResponse(
        { error: 'VALIDATION_ERROR', message: 'Passcode must be 4–12 letters or digits.' },
        400,
      );
    }
    const hashed = await hashPasscodeEdge(code);
    passcodeHash = hashed.hash;
    passcodeSalt = hashed.salt;
  }

  const now = new Date().toISOString();
  const hostTeam = auth.profile.preferredTeam === 'eagles' ? 'eagles' : 'wolves';
  const room: EdgeStoredRoom = {
    id: crypto.randomUUID(),
    code: generateVisibleCode(),
    roomName,
    hostPlayerId: auth.profile.id,
    hostDisplayName: auth.profile.displayName,
    mode,
    teamSize,
    maxPlayers: teamSize * 2,
    mapId: (d.mapId ?? 'outpost_ridge').trim().slice(0, 40) || 'outpost_ridge',
    autoBalance: Boolean(d.autoBalance),
    playerCount: 1,
    teamsLocked: false,
    allowLateSpectator: Boolean(d.allowLateSpectator),
    matchDurationSec: Math.max(120, Math.min(1200, Number(d.matchDurationSec ?? 300))),
    scoreLimit: Math.max(1, Math.min(5000, Number(d.scoreLimit ?? (teamSize === 1 ? 7 : teamSize * 5)))),
    lootDensity: d.lootDensity ?? 'standard',
    missionType: d.missionType ?? 'eliminations',
    hitZoneMode: d.hitZoneMode === 'body_only' ? 'body_only' : 'head_and_body',
    coverMode: d.coverMode ?? 'manual_anchors',
    arenaSafeRadiusMeters: Math.max(6, Math.min(60, Number(d.arenaSafeRadiusMeters ?? 22))),
    hasPasscode: Boolean(passcodeHash),
    passcodeHash,
    passcodeSalt,
    state: 'lobby',
    lifecycleState: 'WAITING_FOR_PLAYERS',
    createdAt: now,
    players: [
      {
        playerId: auth.profile.id,
        displayName: auth.profile.displayName,
        avatarId: auth.profile.avatarId,
        team: hostTeam,
        ready: true,
        isHost: true,
        joinedAt: now,
      },
    ],
    activeInviteToken: null,
  };

  await saveRoomEdge(context.env, room);
  const ttlMinutes = Math.max(5, Math.min(1440, Number(d.inviteTtlMinutes ?? 120)));
  const invite = await issueRoomInviteEdge(context.request, context.env, room, auth.profile.id, ttlMinutes);

  return jsonResponse({ room: sanitizeRoomSummary(room), invite, players: room.players }, 201);
};
