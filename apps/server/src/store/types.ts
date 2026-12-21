import type {
  CreateRoomRequest,
  CreateSessionRequest,
  PlayerProfile,
  PlayerSettings,
  RoomPlayer,
  RoomSummary,
  UpdateProfileRequest,
} from '@wve/shared';

export interface StoredRoom extends RoomSummary {
  passcodeHash: string | null;
  passcodeSalt: string | null;
  lootSeed: string;
  players: RoomPlayer[];
}

export interface StoredInvite {
  id: string;
  roomId: string;
  issuedByPlayerId: string;
  token: string;
  tokenSignature: string;
  nonce: string;
  expiresAt: string;
  revokedAt: string | null;
  createdAt: string;
}

export interface DataStore {
  createAccountProfile(input: CreateSessionRequest): Promise<PlayerProfile>;
  getProfileById(playerId: string): Promise<PlayerProfile | null>;
  updateProfile(playerId: string, patch: UpdateProfileRequest): Promise<PlayerProfile | null>;

  getSettings(playerId: string): Promise<PlayerSettings>;
  saveSettings(playerId: string, settings: PlayerSettings): Promise<PlayerSettings>;

  createRoom(
    host: PlayerProfile,
    input: CreateRoomRequest,
    secrets: { passcodeHash: string | null; passcodeSalt: string | null; code: string; lootSeed: string },
  ): Promise<StoredRoom>;
  getRoomById(roomId: string): Promise<StoredRoom | null>;
  getRoomByCode(visibleCode: string): Promise<StoredRoom | null>;
  saveRoom(room: StoredRoom): Promise<StoredRoom>;
  listRoomsByHost(hostPlayerId: string): Promise<StoredRoom[]>;

  createInvite(input: {
    roomId: string;
    issuedByPlayerId: string;
    token: string;
    tokenSignature: string;
    nonce: string;
    expiresAt: string;
  }): Promise<StoredInvite>;
  getInviteById(inviteId: string): Promise<StoredInvite | null>;
  getInviteByToken(token: string): Promise<StoredInvite | null>;
  getActiveInviteForRoom(roomId: string): Promise<StoredInvite | null>;
  revokeRoomInvites(roomId: string): Promise<void>;

  close(): Promise<void>;
}
