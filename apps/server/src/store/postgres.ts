import { Pool } from 'pg';
import {
  DEFAULT_PLAYER_SETTINGS,
  PlayerSettingsSchema,
  type CreateRoomRequest,
  type CreateSessionRequest,
  type PlayerProfile,
  type PlayerSettings,
  type RoomPlayer,
  type UpdateProfileRequest,
} from '@wve/shared';
import type { DataStore, StoredInvite, StoredRoom } from './types.js';

export class PostgresDataStore implements DataStore {
  private readonly pool: Pool;

  constructor(databaseUrl: string) {
    this.pool = new Pool({ connectionString: databaseUrl, max: 10 });
  }

  async createAccountProfile(input: CreateSessionRequest): Promise<PlayerProfile> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const acc = await client.query<{ id: string; created_at: Date }>(
        'INSERT INTO accounts DEFAULT VALUES RETURNING id, created_at',
      );
      const row = acc.rows[0];
      if (!row) throw new Error('Failed to create account');

      const prof = await client.query<{
        account_id: string;
        display_name: string;
        avatar_id: PlayerProfile['avatarId'];
        preferred_team: PlayerProfile['preferredTeam'];
        safety_accepted_at: Date;
        safety_version: string;
        created_at: Date;
      }>(
        `INSERT INTO profiles (account_id, display_name, avatar_id, preferred_team, safety_version, safety_accepted_at)
         VALUES ($1, $2, $3, $4, $5, NOW())
         RETURNING account_id, display_name, avatar_id, preferred_team, safety_accepted_at, safety_version, created_at`,
        [row.id, input.displayName, input.avatarId, input.preferredTeam, input.safetyVersion],
      );

      await client.query(
        'INSERT INTO player_settings (account_id, settings_json) VALUES ($1, $2::jsonb)',
        [row.id, JSON.stringify(DEFAULT_PLAYER_SETTINGS)],
      );

      await client.query('COMMIT');
      const p = prof.rows[0]!;
      return {
        id: p.account_id,
        displayName: p.display_name,
        avatarId: p.avatar_id,
        preferredTeam: p.preferred_team,
        safetyAcceptedAt: p.safety_accepted_at.toISOString(),
        safetyVersion: p.safety_version,
        createdAt: p.created_at.toISOString(),
      };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async getProfileById(playerId: string): Promise<PlayerProfile | null> {
    const res = await this.pool.query<{
      account_id: string;
      display_name: string;
      avatar_id: PlayerProfile['avatarId'];
      preferred_team: PlayerProfile['preferredTeam'];
      safety_accepted_at: Date;
      safety_version: string;
      created_at: Date;
    }>(
      `SELECT account_id, display_name, avatar_id, preferred_team, safety_accepted_at, safety_version, created_at
       FROM profiles WHERE account_id = $1`,
      [playerId],
    );
    const p = res.rows[0];
    if (!p) return null;
    return {
      id: p.account_id,
      displayName: p.display_name,
      avatarId: p.avatar_id,
      preferredTeam: p.preferred_team,
      safetyAcceptedAt: p.safety_accepted_at.toISOString(),
      safetyVersion: p.safety_version,
      createdAt: p.created_at.toISOString(),
    };
  }

  async updateProfile(
    playerId: string,
    patch: UpdateProfileRequest,
  ): Promise<PlayerProfile | null> {
    const current = await this.getProfileById(playerId);
    if (!current) return null;

    const res = await this.pool.query<{
      account_id: string;
      display_name: string;
      avatar_id: PlayerProfile['avatarId'];
      preferred_team: PlayerProfile['preferredTeam'];
      safety_accepted_at: Date;
      safety_version: string;
      created_at: Date;
    }>(
      `UPDATE profiles
       SET display_name = $2, avatar_id = $3, preferred_team = $4, updated_at = NOW()
       WHERE account_id = $1
       RETURNING account_id, display_name, avatar_id, preferred_team, safety_accepted_at, safety_version, created_at`,
      [
        playerId,
        patch.displayName ?? current.displayName,
        patch.avatarId ?? current.avatarId,
        patch.preferredTeam ?? current.preferredTeam,
      ],
    );
    const p = res.rows[0];
    if (!p) return null;
    return {
      id: p.account_id,
      displayName: p.display_name,
      avatarId: p.avatar_id,
      preferredTeam: p.preferred_team,
      safetyAcceptedAt: p.safety_accepted_at.toISOString(),
      safetyVersion: p.safety_version,
      createdAt: p.created_at.toISOString(),
    };
  }

  async getSettings(playerId: string): Promise<PlayerSettings> {
    const res = await this.pool.query<{ settings_json: unknown }>(
      'SELECT settings_json FROM player_settings WHERE account_id = $1',
      [playerId],
    );
    if (!res.rows[0]) return { ...DEFAULT_PLAYER_SETTINGS };
    return PlayerSettingsSchema.parse(res.rows[0].settings_json);
  }

  async saveSettings(playerId: string, next: PlayerSettings): Promise<PlayerSettings> {
    await this.pool.query(
      `INSERT INTO player_settings (account_id, settings_json, updated_at)
       VALUES ($1, $2::jsonb, NOW())
       ON CONFLICT (account_id)
       DO UPDATE SET settings_json = EXCLUDED.settings_json, updated_at = NOW()`,
      [playerId, JSON.stringify(next)],
    );
    return next;
  }

  private mapRoomRow(r: {
    id: string;
    code: string;
    room_name: string;
    host_account_id: string;
    host_display_name: string;
    mode: StoredRoom['mode'];
    team_size: number;
    teams_locked: boolean;
    allow_late_spectator: boolean;
    match_duration_sec: number;
    score_limit: number;
    loot_density: StoredRoom['lootDensity'];
    mission_type: StoredRoom['missionType'];
    cover_mode: StoredRoom['coverMode'];
    arena_safe_radius_meters: number;
    passcode_hash: string | null;
    passcode_salt: string | null;
    state: StoredRoom['state'];
    loot_seed: string;
    players_json: RoomPlayer[] | null;
    created_at: Date;
  }): StoredRoom {
    const players = Array.isArray(r.players_json) ? r.players_json : [];
    return {
      id: r.id,
      code: r.code,
      roomName: r.room_name,
      hostPlayerId: r.host_account_id,
      hostDisplayName: r.host_display_name,
      mode: r.mode,
      teamSize: r.team_size,
      maxPlayers: r.team_size * 2,
      mapId: 'outpost_ridge',
      autoBalance: false,
      playerCount: players.length,
      teamsLocked: r.teams_locked,
      allowLateSpectator: r.allow_late_spectator,
      matchDurationSec: r.match_duration_sec,
      scoreLimit: r.score_limit,
      lootDensity: r.loot_density,
      missionType: r.mission_type,
      hitZoneMode: "head_and_body",
      coverMode: r.cover_mode,
      arenaSafeRadiusMeters: r.arena_safe_radius_meters,
      hasPasscode: Boolean(r.passcode_hash),
      state: r.state,
      lifecycleState: r.state === 'active' ? 'LIVE' : r.state === 'closed' ? 'CLOSED' : 'WAITING_FOR_PLAYERS',
      createdAt: r.created_at.toISOString(),
      passcodeHash: r.passcode_hash,
      passcodeSalt: r.passcode_salt,
      lootSeed: r.loot_seed,
      players,
    };
  }

  async createRoom(
    host: PlayerProfile,
    input: CreateRoomRequest,
    secrets: {
      passcodeHash: string | null;
      passcodeSalt: string | null;
      code: string;
      lootSeed: string;
    },
  ): Promise<StoredRoom> {
    const now = new Date().toISOString();
    const initialPlayers: RoomPlayer[] = [
      {
        playerId: host.id,
        displayName: host.displayName,
        avatarId: host.avatarId,
        team: host.preferredTeam === 'eagles' ? 'eagles' : 'wolves',
        ready: true,
        isHost: true,
        joinedAt: now,
      },
    ];
    const res = await this.pool.query(
      `INSERT INTO rooms (
         code, room_name, host_account_id, mode, team_size, match_duration_sec, score_limit,
         loot_density, mission_type, cover_mode, arena_safe_radius_meters,
         passcode_hash, passcode_salt, loot_seed, host_confirmed_safe_venue,
         teams_locked, allow_late_spectator, players_json
       )
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,TRUE,FALSE,$15,$16::jsonb)
       RETURNING *, $17::text AS host_display_name`,
      [
        secrets.code,
        input.roomName,
        host.id,
        input.mode,
        input.teamSize,
        input.matchDurationSec,
        input.scoreLimit,
        input.lootDensity,
        input.missionType,
        input.coverMode,
        input.arenaSafeRadiusMeters,
        secrets.passcodeHash,
        secrets.passcodeSalt,
        secrets.lootSeed,
        input.allowLateSpectator,
        JSON.stringify(initialPlayers),
        host.displayName,
      ],
    );
    return this.mapRoomRow(res.rows[0]);
  }

  async getRoomById(roomId: string): Promise<StoredRoom | null> {
    const res = await this.pool.query(
      `SELECT r.*, p.display_name AS host_display_name
       FROM rooms r
       JOIN profiles p ON p.account_id = r.host_account_id
       WHERE r.id = $1`,
      [roomId],
    );
    return res.rows[0] ? this.mapRoomRow(res.rows[0]) : null;
  }

  async getRoomByCode(visibleCode: string): Promise<StoredRoom | null> {
    const res = await this.pool.query(
      `SELECT r.*, p.display_name AS host_display_name
       FROM rooms r
       JOIN profiles p ON p.account_id = r.host_account_id
       WHERE UPPER(r.code) = UPPER($1)`,
      [visibleCode.trim()],
    );
    return res.rows[0] ? this.mapRoomRow(res.rows[0]) : null;
  }

  async saveRoom(room: StoredRoom): Promise<StoredRoom> {
    await this.pool.query(
      `UPDATE rooms
       SET state = $2, teams_locked = $3, players_json = $4::jsonb
       WHERE id = $1`,
      [room.id, room.state, room.teamsLocked, JSON.stringify(room.players)],
    );
    return { ...room, playerCount: room.players.length };
  }

  async listRoomsByHost(hostPlayerId: string): Promise<StoredRoom[]> {
    const res = await this.pool.query(
      `SELECT r.*, p.display_name AS host_display_name
       FROM rooms r
       JOIN profiles p ON p.account_id = r.host_account_id
       WHERE r.host_account_id = $1
       ORDER BY r.created_at DESC
       LIMIT 20`,
      [hostPlayerId],
    );
    return res.rows.map((row) => this.mapRoomRow(row));
  }

  private mapInvite(inv: {
    id: string;
    room_id: string;
    issued_by_account_id: string;
    token: string;
    token_signature: string;
    nonce: string;
    expires_at: Date;
    revoked_at: Date | null;
    created_at: Date;
  }): StoredInvite {
    return {
      id: inv.id,
      roomId: inv.room_id,
      issuedByPlayerId: inv.issued_by_account_id,
      token: inv.token,
      tokenSignature: inv.token_signature,
      nonce: inv.nonce,
      expiresAt: inv.expires_at.toISOString(),
      revokedAt: inv.revoked_at ? inv.revoked_at.toISOString() : null,
      createdAt: inv.created_at.toISOString(),
    };
  }

  async createInvite(input: {
    roomId: string;
    issuedByPlayerId: string;
    token: string;
    tokenSignature: string;
    nonce: string;
    expiresAt: string;
  }): Promise<StoredInvite> {
    const res = await this.pool.query(
      `INSERT INTO room_invites (room_id, issued_by_account_id, token, token_signature, nonce, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [
        input.roomId,
        input.issuedByPlayerId,
        input.token,
        input.tokenSignature,
        input.nonce,
        input.expiresAt,
      ],
    );
    return this.mapInvite(res.rows[0]);
  }

  async getInviteById(inviteId: string): Promise<StoredInvite | null> {
    const res = await this.pool.query('SELECT * FROM room_invites WHERE id = $1', [inviteId]);
    return res.rows[0] ? this.mapInvite(res.rows[0]) : null;
  }

  async getInviteByToken(token: string): Promise<StoredInvite | null> {
    const res = await this.pool.query('SELECT * FROM room_invites WHERE token = $1', [token]);
    return res.rows[0] ? this.mapInvite(res.rows[0]) : null;
  }

  async getActiveInviteForRoom(roomId: string): Promise<StoredInvite | null> {
    const res = await this.pool.query(
      `SELECT * FROM room_invites
       WHERE room_id = $1 AND revoked_at IS NULL AND expires_at > NOW()
       ORDER BY created_at DESC LIMIT 1`,
      [roomId],
    );
    return res.rows[0] ? this.mapInvite(res.rows[0]) : null;
  }

  async revokeRoomInvites(roomId: string): Promise<void> {
    await this.pool.query(
      'UPDATE room_invites SET revoked_at = NOW() WHERE room_id = $1 AND revoked_at IS NULL',
      [roomId],
    );
  }

  async close(): Promise<void> {
    await this.pool.end();
  }
}
