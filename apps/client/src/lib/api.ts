import type {
  ArenaIntentRequest,
  ArenaMode,
  ArenaSessionState,
  CreateRoomRequest,
  CreateRoomResponse,
  CreateSessionRequest,
  HostRoomActionRequest,
  JoinRoomRequest,
  LeaderboardEntry,
  LeaderboardScope,
  ManagedRoomEntry,
  PlayerProfile,
  PlayerSettings,
  ResolveInviteRequest,
  ResolveInviteResponse,
  RoomLobbyResponse,
  RoomSummary,
  SessionResponse,
  SignedInvite,
  UpdateProfileRequest,
} from '@wve/shared';

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? '';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

async function requestJson<T>(
  path: string,
  options: {
    method?: string;
    token?: string | null;
    body?: unknown;
  } = {},
): Promise<T> {
  const headers: Record<string, string> = {};
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }

  const res = await fetch(`${API_BASE}${path}`, {
    method: options.method ?? 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const code = typeof data.error === 'string' ? data.error : 'REQUEST_FAILED';
    const message =
      typeof data.message === 'string'
        ? data.message
        : Array.isArray(data.issues) && data.issues[0]?.message
          ? String(data.issues[0].message)
          : `Request failed (${res.status})`;
    throw new ApiError(res.status, code, message);
  }
  return data as T;
}

export const apiClient = {
  createSession(payload: CreateSessionRequest): Promise<SessionResponse> {
    return requestJson<SessionResponse>('/api/auth/session', {
      method: 'POST',
      body: payload,
    });
  },

  getMe(token: string): Promise<{ profile: PlayerProfile }> {
    return requestJson<{ profile: PlayerProfile }>('/api/auth/me', { token });
  },

  updateProfile(token: string, patch: UpdateProfileRequest): Promise<{ profile: PlayerProfile }> {
    return requestJson<{ profile: PlayerProfile }>('/api/auth/profile', {
      method: 'PATCH',
      token,
      body: patch,
    });
  },

  getSettings(token: string): Promise<{ settings: PlayerSettings }> {
    return requestJson<{ settings: PlayerSettings }>('/api/settings', { token });
  },

  saveSettings(token: string, settings: PlayerSettings): Promise<{ settings: PlayerSettings }> {
    return requestJson<{ settings: PlayerSettings }>('/api/settings', {
      method: 'PUT',
      token,
      body: settings,
    });
  },

  createRoom(token: string, payload: CreateRoomRequest): Promise<CreateRoomResponse> {
    return requestJson<CreateRoomResponse>('/api/rooms', {
      method: 'POST',
      token,
      body: payload,
    });
  },

  listMyRooms(token: string): Promise<{ rooms: RoomSummary[]; managed?: ManagedRoomEntry[] }> {
    return requestJson<{ rooms: RoomSummary[]; managed?: ManagedRoomEntry[] }>('/api/rooms/mine', {
      token,
    });
  },

  getRoomLobby(token: string, roomId: string): Promise<RoomLobbyResponse> {
    return requestJson<RoomLobbyResponse>(`/api/rooms/${encodeURIComponent(roomId)}`, {
      token,
    });
  },

  deleteRoom(token: string, roomId: string): Promise<{ deleted: boolean; roomId: string }> {
    return requestJson<{ deleted: boolean; roomId: string }>(
      `/api/rooms/${encodeURIComponent(roomId)}`,
      {
        method: 'DELETE',
        token,
      },
    );
  },

  resolveRoomInvite(
    payload: ResolveInviteRequest,
    token?: string | null,
  ): Promise<ResolveInviteResponse> {
    return requestJson<ResolveInviteResponse>('/api/rooms/resolve', {
      method: 'POST',
      token: token ?? undefined,
      body: payload,
    });
  },

  joinByVisibleCode(
    token: string,
    payload: { visibleCode: string; passcode?: string },
  ): Promise<{ roomId: string; inviteToken: string; roomPath: string }> {
    return requestJson('/api/rooms/join-by-code', {
      method: 'POST',
      token,
      body: payload,
    });
  },

  joinRoom(token: string, roomId: string, payload: JoinRoomRequest): Promise<RoomLobbyResponse> {
    return requestJson<RoomLobbyResponse>(`/api/rooms/${encodeURIComponent(roomId)}/join`, {
      method: 'POST',
      token,
      body: payload,
    });
  },

  revokeRoomInvite(token: string, roomId: string): Promise<{ revoked: boolean; roomId: string }> {
    return requestJson(`/api/rooms/${encodeURIComponent(roomId)}/revoke`, {
      method: 'POST',
      token,
      body: {},
    });
  },

  regenerateRoomInvite(
    token: string,
    roomId: string,
    inviteTtlMinutes = 120,
  ): Promise<{ invite: SignedInvite }> {
    return requestJson<{ invite: SignedInvite }>(
      `/api/rooms/${encodeURIComponent(roomId)}/regenerate`,
      {
        method: 'POST',
        token,
        body: { inviteTtlMinutes },
      },
    );
  },

  hostRoomAction(
    token: string,
    roomId: string,
    payload: HostRoomActionRequest,
  ): Promise<RoomLobbyResponse> {
    return requestJson<RoomLobbyResponse>(
      `/api/rooms/${encodeURIComponent(roomId)}/host-action`,
      {
        method: 'POST',
        token,
        body: payload,
      },
    );
  },

  getLeaderboards(
    scope: LeaderboardScope,
  ): Promise<{ scope: LeaderboardScope; entries: LeaderboardEntry[]; updatedAt: string }> {
    return requestJson(`/api/leaderboards?scope=${encodeURIComponent(scope)}`);
  },

  createOrJoinArenaSession(
    token: string,
    payload: { mode: ArenaMode; roomId?: string; seed?: string; team?: 'wolves' | 'eagles' },
  ): Promise<{ session: ArenaSessionState; playerId: string }> {
    return requestJson('/api/arenas/session', {
      method: 'POST',
      token,
      body: payload,
    });
  },

  getArenaSession(
    token: string,
    mapId: string,
  ): Promise<{ session: ArenaSessionState; playerId: string }> {
    return requestJson(`/api/arenas/${encodeURIComponent(mapId)}`, { token });
  },

  sendArenaIntent(
    token: string,
    mapId: string,
    intent: ArenaIntentRequest,
  ): Promise<{
    ok: boolean;
    event: string;
    message: string;
    details?: Record<string, unknown>;
    session: ArenaSessionState;
    playerId: string;
  }> {
    return requestJson(`/api/arenas/${encodeURIComponent(mapId)}/intent`, {
      method: 'POST',
      token,
      body: intent,
    });
  },
};
