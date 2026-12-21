import { randomUUID } from 'node:crypto';
import {
  DEFAULT_PLAYER_SETTINGS,
  type CreateRoomRequest,
  type CreateSessionRequest,
  type PlayerProfile,
  type PlayerSettings,
  type UpdateProfileRequest,
} from '@wve/shared';
import type { DataStore, StoredInvite, StoredRoom } from './types.js';

export class MemoryDataStore implements DataStore {
  private readonly profiles = new Map<string, PlayerProfile>();
  private readonly settings = new Map<string, PlayerSettings>();
  private readonly rooms = new Map<string, StoredRoom>();
  private readonly invites = new Map<string, StoredInvite>();
  private readonly inviteByToken = new Map<string, string>();

  async createAccountProfile(input: CreateSessionRequest): Promise<PlayerProfile> {
    const now = new Date().toISOString();
    const id = randomUUID();
    const profile: PlayerProfile = {
      id,
      displayName: input.displayName,
      avatarId: input.avatarId,
      preferredTeam: input.preferredTeam,
      safetyAcceptedAt: now,
      safetyVersion: input.safetyVersion,
      createdAt: now,
    };
    this.profiles.set(id, profile);
    this.settings.set(id, { ...DEFAULT_PLAYER_SETTINGS });
    return profile;
  }

  async getProfileById(playerId: string): Promise<PlayerProfile | null> {
    return this.profiles.get(playerId) ?? null;
  }

  async updateProfile(
    playerId: string,
    patch: UpdateProfileRequest,
  ): Promise<PlayerProfile | null> {
    const existing = this.profiles.get(playerId);
    if (!existing) return null;
    const updated: PlayerProfile = {
      ...existing,
      displayName: patch.displayName ?? existing.displayName,
      avatarId: patch.avatarId ?? existing.avatarId,
      preferredTeam: patch.preferredTeam ?? existing.preferredTeam,
    };
    this.profiles.set(playerId, updated);
    return updated;
  }

  async getSettings(playerId: string): Promise<PlayerSettings> {
    return this.settings.get(playerId) ?? { ...DEFAULT_PLAYER_SETTINGS };
  }

  async saveSettings(playerId: string, next: PlayerSettings): Promise<PlayerSettings> {
    this.settings.set(playerId, { ...next });
    return { ...next };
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
    const id = randomUUID();
    const now = new Date().toISOString();
    const hostTeam = host.preferredTeam === 'eagles' ? 'eagles' : 'wolves';
    const room: StoredRoom = {
      id,
      code: secrets.code,
      roomName: input.roomName,
      hostPlayerId: host.id,
      hostDisplayName: host.displayName,
      mode: input.mode,
      teamSize: input.teamSize,
      maxPlayers: input.teamSize * 2,
      mapId: input.mapId ?? 'outpost_ridge',
      autoBalance: Boolean(input.autoBalance),
      playerCount: 1,
      teamsLocked: false,
      allowLateSpectator: input.allowLateSpectator,
      matchDurationSec: input.matchDurationSec,
      scoreLimit: input.scoreLimit,
      lootDensity: input.lootDensity,
      missionType: input.missionType,
      hitZoneMode: input.hitZoneMode ?? "head_and_body",
      coverMode: input.coverMode,
      arenaSafeRadiusMeters: input.arenaSafeRadiusMeters,
      hasPasscode: Boolean(secrets.passcodeHash),
      state: 'lobby',
      lifecycleState: 'WAITING_FOR_PLAYERS',
      createdAt: now,
      passcodeHash: secrets.passcodeHash,
      passcodeSalt: secrets.passcodeSalt,
      lootSeed: secrets.lootSeed,
      players: [
        {
          playerId: host.id,
          displayName: host.displayName,
          avatarId: host.avatarId,
          team: hostTeam,
          ready: true,
          isHost: true,
          joinedAt: now,
        },
      ],
    };
    this.rooms.set(id, room);
    return room;
  }

  async getRoomById(roomId: string): Promise<StoredRoom | null> {
    return this.rooms.get(roomId) ?? null;
  }

  async getRoomByCode(visibleCode: string): Promise<StoredRoom | null> {
    const target = visibleCode.trim().toUpperCase();
    for (const room of this.rooms.values()) {
      if (room.code.toUpperCase() === target) return room;
    }
    return null;
  }

  async saveRoom(room: StoredRoom): Promise<StoredRoom> {
    const next: StoredRoom = {
      ...room,
      playerCount: room.players.length,
    };
    this.rooms.set(room.id, next);
    return next;
  }

  async listRoomsByHost(hostPlayerId: string): Promise<StoredRoom[]> {
    return Array.from(this.rooms.values())
      .filter((r) => r.hostPlayerId === hostPlayerId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async createInvite(input: {
    roomId: string;
    issuedByPlayerId: string;
    token: string;
    tokenSignature: string;
    nonce: string;
    expiresAt: string;
  }): Promise<StoredInvite> {
    const invite: StoredInvite = {
      id: randomUUID(),
      roomId: input.roomId,
      issuedByPlayerId: input.issuedByPlayerId,
      token: input.token,
      tokenSignature: input.tokenSignature,
      nonce: input.nonce,
      expiresAt: input.expiresAt,
      revokedAt: null,
      createdAt: new Date().toISOString(),
    };
    this.invites.set(invite.id, invite);
    this.inviteByToken.set(invite.token, invite.id);
    return invite;
  }

  async getInviteById(inviteId: string): Promise<StoredInvite | null> {
    return this.invites.get(inviteId) ?? null;
  }

  async getInviteByToken(token: string): Promise<StoredInvite | null> {
    const id = this.inviteByToken.get(token);
    if (!id) return null;
    return this.invites.get(id) ?? null;
  }

  async getActiveInviteForRoom(roomId: string): Promise<StoredInvite | null> {
    const now = Date.now();
    for (const inv of this.invites.values()) {
      if (inv.roomId === roomId && !inv.revokedAt && Date.parse(inv.expiresAt) > now) {
        return inv;
      }
    }
    return null;
  }

  async revokeRoomInvites(roomId: string): Promise<void> {
    const now = new Date().toISOString();
    for (const inv of this.invites.values()) {
      if (inv.roomId === roomId && !inv.revokedAt) {
        inv.revokedAt = now;
      }
    }
  }

  async close(): Promise<void> {
    this.profiles.clear();
    this.settings.clear();
    this.rooms.clear();
    this.invites.clear();
    this.inviteByToken.clear();
  }
}
