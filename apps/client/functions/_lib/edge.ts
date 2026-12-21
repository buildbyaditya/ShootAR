/**
 * Cloudflare Pages Functions edge runtime core for Wolves vs Eagles: Wildlands AR.
 * Uses Web Crypto API (HMAC-SHA256, PBKDF2-SHA256, 128-bit CSPRNG invite tokens),
 * KV (ROOMS_KV) + optional D1 (DB) persistence, strict rate limiting, and zero secret exposure.
 */

export interface KVNamespaceLike {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
  delete(key: string): Promise<void>;
}

export interface D1DatabaseLike {
  prepare(query: string): {
    bind(...values: unknown[]): {
      run(): Promise<unknown>;
      first<T = unknown>(): Promise<T | null>;
      all<T = unknown>(): Promise<{ results: T[] }>;
    };
  };
}

export interface PagesEnv {
  APP_BASE_URL?: string;
  SESSION_SECRET?: string;
  INVITE_SIGNING_SECRET?: string;
  ROOMS_KV?: KVNamespaceLike;
  DB?: D1DatabaseLike;
}

export interface EdgePlayerProfile {
  id: string;
  displayName: string;
  avatarId: string;
  preferredTeam: 'wolves' | 'eagles' | 'any';
  safetyAcceptedAt: string;
  safetyVersion: string;
  createdAt: string;
}

export interface EdgeRoomPlayer {
  playerId: string;
  displayName: string;
  avatarId: string;
  team: 'wolves' | 'eagles';
  ready: boolean;
  isHost: boolean;
  joinedAt: string;
}

export interface EdgeStoredRoom {
  id: string;
  code: string;
  roomName: string;
  hostPlayerId: string;
  hostDisplayName: string;
  mode: 'duel_1v1' | 'free_for_all' | 'squad_clash' | 'cover_control' | 'intel_run' | 'custom_nvn';
  teamSize: number;
  maxPlayers: number;
  mapId?: string;
  autoBalance?: boolean;
  playerCount: number;
  teamsLocked: boolean;
  allowLateSpectator: boolean;
  matchDurationSec: number;
  scoreLimit: number;
  lootDensity: 'low' | 'standard' | 'high';
  missionType: string;
  hitZoneMode?: 'head_and_body' | 'body_only';
  coverMode: 'manual_anchors' | 'enhanced_ar_assisted';
  arenaSafeRadiusMeters: number;
  hasPasscode: boolean;
  passcodeHash: string | null;
  passcodeSalt: string | null;
  state: string;
  lifecycleState?:
    | 'WAITING_FOR_PLAYERS'
    | 'TEAM_SELECTION'
    | 'READY_CHECK'
    | 'CALIBRATION'
    | 'COUNTDOWN'
    | 'LIVE'
    | 'MATCH_COMPLETE'
    | 'RESULTS'
    | 'CLOSED';
  createdAt: string;
  players: EdgeRoomPlayer[];
  activeInviteToken: string | null;
}

export interface StoredLeaderboardRow {
  playerId: string;
  displayName: string;
  avatarId: string;
  favoriteTeam: 'wolves' | 'eagles';
  wins: number;
  losses: number;
  matches: number;
  eliminations: number;
  deaths: number;
  assists: number;
  hits: number;
  shotsFired: number;
  damage: number;
  accuracy: number;
  objectiveScore: number;
  score: number;
  rating: number;
  updatedAt: string;
}

export interface EdgeStoredInvite {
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

export const INVALID_ROOM_LINK_MESSAGE =
  'This private room link is invalid, expired, full, or has been revoked.';

// Fallback isolate memory store when running local tests without D1/KV attached
const memoryStore = new Map<string, string>();
const rateBuckets = new Map<string, { count: number; resetAt: number }>();
let liveStateTableEnsured = false;

async function ensureLiveStateTable(db: D1DatabaseLike): Promise<void> {
  if (liveStateTableEnsured) return;
  try {
    await db
      .prepare(
        `CREATE TABLE IF NOT EXISTS live_state (
          state_key TEXT PRIMARY KEY,
          value_json TEXT NOT NULL,
          expires_at_ms INTEGER NOT NULL,
          updated_at_ms INTEGER NOT NULL
        )`,
      )
      .bind()
      .run();
    liveStateTableEnsured = true;
  } catch {
    // Fallback gracefully to KV if D1 schema is locked or mocked
  }
}

export async function strongStateGet(env: PagesEnv, key: string): Promise<string | null> {
  if (env.DB) {
    try {
      await ensureLiveStateTable(env.DB);
      const row = await env.DB.prepare(
        `SELECT value_json, expires_at_ms FROM live_state WHERE state_key = ?`,
      )
        .bind(key)
        .first<{ value_json: string; expires_at_ms: number }>();
      if (row) {
        if (row.expires_at_ms > Date.now()) {
          return row.value_json;
        }
        return null;
      }
      return null;
    } catch {
      // Fall through gracefully
    }
  }
  if (env.ROOMS_KV) {
    try {
      return await env.ROOMS_KV.get(key);
    } catch {
      // Fall through to isolate memory
    }
  }
  return memoryStore.get(key) ?? null;
}

export async function strongStatePut(
  env: PagesEnv,
  key: string,
  value: string,
  ttlSec = 60 * 60 * 4,
): Promise<void> {
  const now = Date.now();
  const expiresAt = now + Math.max(60, ttlSec) * 1000;
  if (env.DB) {
    try {
      await ensureLiveStateTable(env.DB);
      await env.DB.prepare(
        `INSERT OR REPLACE INTO live_state (state_key, value_json, expires_at_ms, updated_at_ms)
         VALUES (?, ?, ?, ?)`,
      )
        .bind(key, value, expiresAt, now)
        .run();
      return;
    } catch {
      // Fall through gracefully
    }
  }
  if (env.ROOMS_KV) {
    try {
      await env.ROOMS_KV.put(key, value, { expirationTtl: Math.max(60, ttlSec) });
      return;
    } catch {
      // Prevent KV daily write quota errors from ever crashing live matches
    }
  }
  memoryStore.set(key, value);
}

export async function strongStateDelete(env: PagesEnv, key: string): Promise<void> {
  if (env.DB) {
    try {
      await ensureLiveStateTable(env.DB);
      await env.DB.prepare(`DELETE FROM live_state WHERE state_key = ?`).bind(key).run();
    } catch {
      // Fall through gracefully
    }
  }
  if (env.ROOMS_KV) {
    try {
      await env.ROOMS_KV.delete(key);
    } catch {
      // Ignore delete error
    }
  }
  memoryStore.delete(key);
}

async function kvGet(env: PagesEnv, key: string): Promise<string | null> {
  return strongStateGet(env, key);
}

async function kvPut(
  env: PagesEnv,
  key: string,
  value: string,
  ttlSec?: number,
): Promise<void> {
  await strongStatePut(env, key, value, ttlSec ?? 60 * 60 * 24);
}

async function kvDelete(env: PagesEnv, key: string): Promise<void> {
  await strongStateDelete(env, key);
}

const enc = new TextEncoder();

function toBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]!);
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(str: string): Uint8Array<ArrayBuffer> {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const bin = atob(padded + '='.repeat(padLen));
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

function timingSafeEqualStr(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function hmacSign(data: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(data));
  return toBase64Url(new Uint8Array(sig));
}

export async function hmacVerify(data: string, signature: string, secret: string): Promise<boolean> {
  const expected = await hmacSign(data, secret);
  return timingSafeEqualStr(expected, signature);
}

export async function hashPasscodeEdge(passcode: string): Promise<{ hash: string; salt: string }> {
  const saltBytes = crypto.getRandomValues(new Uint8Array(16));
  const salt = toBase64Url(saltBytes);
  const baseKey = await crypto.subtle.importKey(
    'raw',
    enc.encode(passcode.trim().toUpperCase()),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: saltBytes, iterations: 100_000, hash: 'SHA-256' },
    baseKey,
    256,
  );
  return { hash: toBase64Url(new Uint8Array(bits)), salt };
}

export async function verifyPasscodeEdge(
  passcode: string,
  expectedHash: string,
  salt: string,
): Promise<boolean> {
  const saltBytes = fromBase64Url(salt);
  const baseKey = await crypto.subtle.importKey(
    'raw',
    enc.encode(passcode.trim().toUpperCase()),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: saltBytes, iterations: 100_000, hash: 'SHA-256' },
    baseKey,
    256,
  );
  const derived = toBase64Url(new Uint8Array(bits));
  return timingSafeEqualStr(derived, expectedHash);
}

/** 128-bit (>= 96 bits) opaque random base64url invite token */
export function generateOpaqueToken(): string {
  return toBase64Url(crypto.getRandomValues(new Uint8Array(16)));
}

export function generateVisibleCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(4));
  let mid = '';
  for (let i = 0; i < 4; i++) {
    mid += alphabet[(bytes[i] ?? 0) % alphabet.length];
  }
  return `SHAR-${mid}-DUEL`;
}

export function getSecrets(env: PagesEnv): { sessionSecret: string; inviteSecret: string } {
  return {
    sessionSecret:
      env.SESSION_SECRET ?? 'pages-preview-set-SESSION_SECRET-via-cloudflare-secrets',
    inviteSecret:
      env.INVITE_SIGNING_SECRET ?? 'pages-preview-set-INVITE_SIGNING_SECRET-via-cloudflare-secrets',
  };
}

export function getBaseUrl(request: Request, env: PagesEnv): string {
  try {
    const reqUrl = new URL(request.url);
    const host = reqUrl.hostname.toLowerCase();
    // Preserve exact origin for live preview/localhost deployments while honoring APP_BASE_URL when configured for canonical domains
    if (env.APP_BASE_URL) {
      const configured = new URL(env.APP_BASE_URL);
      if (host === configured.hostname.toLowerCase() || host === 'shootar.pages.dev') {
        return env.APP_BASE_URL.replace(/\/$/, '');
      }
      if (host.endsWith('.shootar.pages.dev') || host === 'localhost' || host === '127.0.0.1') {
        return reqUrl.origin.replace(/\/$/, '');
      }
      return env.APP_BASE_URL.replace(/\/$/, '');
    }
    return reqUrl.origin.replace(/\/$/, '');
  } catch {
    return (env.APP_BASE_URL ?? 'https://shootar.pages.dev').replace(/\/$/, '');
  }
}

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'no-referrer',
      'Permissions-Policy': 'camera=(self), microphone=(), geolocation=()',
    },
  });
}

export async function readJsonBody<T = Record<string, unknown>>(
  request: Request,
): Promise<{ ok: true; data: T } | { ok: false; response: Response }> {
  const text = await request.text();
  if (text.length > 65_536) {
    return {
      ok: false,
      response: jsonResponse(
        { error: 'PAYLOAD_TOO_LARGE', message: 'Payload exceeds 64 KB safety limit.' },
        413,
      ),
    };
  }
  if (!text.trim()) {
    return { ok: true, data: {} as T };
  }
  try {
    return { ok: true, data: JSON.parse(text) as T };
  } catch {
    return {
      ok: false,
      response: jsonResponse({ error: 'INVALID_JSON', message: 'Invalid JSON request body.' }, 400),
    };
  }
}

export async function checkRateLimit(
  request: Request,
  _env: PagesEnv,
  bucketName: string,
  maxPerMinute: number,
): Promise<Response | null> {
  const ip =
    request.headers.get('CF-Connecting-IP') ??
    request.headers.get('X-Forwarded-For')?.split(',')[0]?.trim() ??
    'local';
  const minuteSlot = Math.floor(Date.now() / 60_000);
  const key = `rl:${bucketName}:${ip}:${minuteSlot}`;

  // Use zero-cost edge isolate rate limiter (avoids burning Cloudflare KV's 1,000/day free put() quota!)
  const now = Date.now();
  const existing = rateBuckets.get(key);
  if (!existing || existing.resetAt < now) {
    rateBuckets.set(key, { count: 1, resetAt: now + 60_000 });
    return null;
  }
  existing.count += 1;
  if (existing.count > maxPerMinute) {
    return jsonResponse({ error: 'RATE_LIMITED', message: 'Too many requests. Please wait a moment.' }, 429);
  }
  return null;
}

// ---- Session Token Helpers ----

export async function issueSessionToken(
  profileId: string,
  env: PagesEnv,
): Promise<{ token: string; expiresAt: string }> {
  const { sessionSecret } = getSecrets(env);
  const nowSec = Math.floor(Date.now() / 1000);
  // 7-day session TTL matching profile retention so returning friends never get hit with sudden 12h expiry crashes
  const exp = nowSec + 60 * 60 * 24 * 7;
  const payload = toBase64Url(
    enc.encode(JSON.stringify({ sub: profileId, iat: nowSec, exp, jti: crypto.randomUUID() })),
  );
  const unsigned = `wve1.${payload}`;
  const sig = await hmacSign(unsigned, sessionSecret);
  return { token: `${unsigned}.${sig}`, expiresAt: new Date(exp * 1000).toISOString() };
}

export async function optionalEdgeAuth(
  request: Request,
  env: PagesEnv,
): Promise<EdgePlayerProfile | null> {
  const auth = request.headers.get('Authorization');
  if (!auth?.startsWith('Bearer ')) return null;
  const checked = await requireEdgeAuth(request, env);
  return checked.ok ? checked.profile : null;
}

export async function requireEdgeAuth(
  request: Request,
  env: PagesEnv,
): Promise<{ ok: true; profile: EdgePlayerProfile } | { ok: false; response: Response }> {
  const auth = request.headers.get('Authorization');
  if (!auth?.startsWith('Bearer ')) {
    return {
      ok: false,
      response: jsonResponse({ error: 'UNAUTHORIZED', message: 'Authentication required.' }, 401),
    };
  }
  const token = auth.slice('Bearer '.length).trim();
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== 'wve1') {
    return {
      ok: false,
      response: jsonResponse({ error: 'INVALID_SESSION', message: 'Invalid session token.' }, 401),
    };
  }
  const { sessionSecret } = getSecrets(env);
  const validSig = await hmacVerify(`${parts[0]}.${parts[1]}`, parts[2]!, sessionSecret);
  if (!validSig) {
    return {
      ok: false,
      response: jsonResponse({ error: 'INVALID_SESSION', message: 'Invalid session token.' }, 401),
    };
  }
  let parsed: { sub: string; exp: number };
  try {
    parsed = JSON.parse(new TextDecoder().decode(fromBase64Url(parts[1]!))) as {
      sub: string;
      exp: number;
    };
  } catch {
    return {
      ok: false,
      response: jsonResponse({ error: 'INVALID_SESSION', message: 'Malformed session token.' }, 401),
    };
  }
  if (parsed.exp <= Math.floor(Date.now() / 1000)) {
    return {
      ok: false,
      response: jsonResponse({ error: 'SESSION_EXPIRED', message: 'Session expired.' }, 401),
    };
  }
  const raw = await kvGet(env, `profile:${parsed.sub}`);
  if (!raw) {
    return {
      ok: false,
      response: jsonResponse({ error: 'SESSION_NOT_FOUND', message: 'Profile not found.' }, 401),
    };
  }
  return { ok: true, profile: JSON.parse(raw) as EdgePlayerProfile };
}

// ---- Storage Helpers ----

export async function saveProfile(env: PagesEnv, profile: EdgePlayerProfile): Promise<void> {
  await kvPut(env, `profile:${profile.id}`, JSON.stringify(profile), 60 * 60 * 24 * 7);
  if (env.DB) {
    await env.DB.prepare(
      `INSERT OR REPLACE INTO profiles (id, display_name, avatar_id, preferred_team, safety_version, safety_accepted_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
      .bind(
        profile.id,
        profile.displayName,
        profile.avatarId,
        profile.preferredTeam,
        profile.safetyVersion,
        profile.safetyAcceptedAt,
        profile.createdAt,
      )
      .run();
  }
}

export async function getPlayerSettings(env: PagesEnv, playerId: string): Promise<Record<string, unknown> | null> {
  const raw = await kvGet(env, `settings:${playerId}`);
  return raw ? (JSON.parse(raw) as Record<string, unknown>) : null;
}

export async function savePlayerSettings(
  env: PagesEnv,
  playerId: string,
  settings: Record<string, unknown>,
): Promise<void> {
  await kvPut(env, `settings:${playerId}`, JSON.stringify(settings), 60 * 60 * 24 * 30);
}

export async function saveRoomEdge(env: PagesEnv, room: EdgeStoredRoom): Promise<void> {
  room.playerCount = room.players.length;
  await kvPut(env, `room:${room.id}`, JSON.stringify(room), 60 * 60 * 24);
  if (room.state !== 'closed') {
    await kvPut(env, `room_code:${room.code.toUpperCase()}`, room.id, 60 * 60 * 24);
    await registerHostRoomIdEdge(env, room.hostPlayerId, room.id);
  }
}

export async function getHostRoomIdsEdge(env: PagesEnv, hostPlayerId: string): Promise<string[]> {
  const raw = await kvGet(env, `host_rooms:${hostPlayerId}`);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export async function registerHostRoomIdEdge(
  env: PagesEnv,
  hostPlayerId: string,
  roomId: string,
): Promise<void> {
  const existing = await getHostRoomIdsEdge(env, hostPlayerId);
  if (existing.includes(roomId)) return;
  const next = [roomId, ...existing].slice(0, 40);
  await kvPut(env, `host_rooms:${hostPlayerId}`, JSON.stringify(next), 60 * 60 * 24 * 7);
}

export async function unregisterHostRoomIdEdge(
  env: PagesEnv,
  hostPlayerId: string,
  roomId: string,
): Promise<void> {
  const existing = await getHostRoomIdsEdge(env, hostPlayerId);
  const next = existing.filter((id) => id !== roomId);
  await kvPut(env, `host_rooms:${hostPlayerId}`, JSON.stringify(next), 60 * 60 * 24 * 7);
}

export async function deleteRoomEdge(env: PagesEnv, room: EdgeStoredRoom): Promise<void> {
  if (room.activeInviteToken) {
    const inv = await getInviteEdge(env, room.activeInviteToken);
    if (inv && !inv.revokedAt) {
      inv.revokedAt = new Date().toISOString();
      await saveInviteEdge(env, inv, 3600);
    }
  }
  await kvDelete(env, `room_code:${room.code.toUpperCase()}`);
  await kvDelete(env, `arena:room-${room.id}`);
  await kvDelete(env, `room:${room.id}`);
  await unregisterHostRoomIdEdge(env, room.hostPlayerId, room.id);
}

export async function getRoomEdge(env: PagesEnv, roomId: string): Promise<EdgeStoredRoom | null> {
  const raw = await kvGet(env, `room:${roomId}`);
  return raw ? (JSON.parse(raw) as EdgeStoredRoom) : null;
}

export async function getRoomByCodeEdge(env: PagesEnv, code: string): Promise<EdgeStoredRoom | null> {
  const normalized = code.trim().toUpperCase();
  const roomId = await kvGet(env, `room_code:${normalized}`);
  if (!roomId) return null;
  return getRoomEdge(env, roomId);
}

export async function formatActiveInviteEdge(
  request: Request,
  env: PagesEnv,
  room: EdgeStoredRoom,
): Promise<{
  invite: {
    inviteId: string;
    token: string;
    inviteUrl: string;
    visibleCode: string;
    expiresAt: string;
    hasPasscode: boolean;
  } | null;
  inviteStatus: 'active' | 'revoked' | 'expired' | 'none';
}> {
  if (!room.activeInviteToken) {
    return { invite: null, inviteStatus: 'revoked' };
  }
  const inv = await getInviteEdge(env, room.activeInviteToken);
  if (!inv) {
    return { invite: null, inviteStatus: 'none' };
  }
  if (inv.revokedAt !== null) {
    return { invite: null, inviteStatus: 'revoked' };
  }
  if (Date.parse(inv.expiresAt) <= Date.now()) {
    return { invite: null, inviteStatus: 'expired' };
  }
  return {
    invite: {
      inviteId: inv.id,
      token: inv.token,
      inviteUrl: `${getBaseUrl(request, env)}/room/${encodeURIComponent(inv.token)}`,
      visibleCode: room.code,
      expiresAt: inv.expiresAt,
      hasPasscode: room.hasPasscode,
    },
    inviteStatus: 'active',
  };
}

export async function saveInviteEdge(env: PagesEnv, invite: EdgeStoredInvite, ttlSec: number): Promise<void> {
  await kvPut(env, `invite:${invite.token}`, JSON.stringify(invite), Math.max(300, ttlSec + 300));
}

export async function getInviteEdge(env: PagesEnv, token: string): Promise<EdgeStoredInvite | null> {
  const raw = await kvGet(env, `invite:${token}`);
  return raw ? (JSON.parse(raw) as EdgeStoredInvite) : null;
}

export async function revokeRoomActiveInviteEdge(env: PagesEnv, room: EdgeStoredRoom): Promise<void> {
  if (!room.activeInviteToken) return;
  const inv = await getInviteEdge(env, room.activeInviteToken);
  if (inv && !inv.revokedAt) {
    inv.revokedAt = new Date().toISOString();
    await saveInviteEdge(env, inv, 3600);
  }
  room.activeInviteToken = null;
  await saveRoomEdge(env, room);
}

export async function issueRoomInviteEdge(
  request: Request,
  env: PagesEnv,
  room: EdgeStoredRoom,
  issuedByPlayerId: string,
  ttlMinutes: number,
) {
  const { inviteSecret } = getSecrets(env);
  const token = generateOpaqueToken();
  const nonce = generateOpaqueToken();
  const ttlSec = ttlMinutes * 60;
  const expiresAt = new Date(Date.now() + ttlSec * 1000).toISOString();
  const sig = await hmacSign(`${room.id}.${token}.${nonce}.${expiresAt}`, inviteSecret);

  const invite: EdgeStoredInvite = {
    id: crypto.randomUUID(),
    roomId: room.id,
    issuedByPlayerId,
    token,
    tokenSignature: sig,
    nonce,
    expiresAt,
    revokedAt: null,
    createdAt: new Date().toISOString(),
  };

  await saveInviteEdge(env, invite, ttlSec);
  room.activeInviteToken = token;
  await saveRoomEdge(env, room);

  return {
    inviteId: invite.id,
    token: invite.token,
    inviteUrl: `${getBaseUrl(request, env)}/room/${encodeURIComponent(invite.token)}`,
    visibleCode: room.code,
    expiresAt: invite.expiresAt,
    hasPasscode: room.hasPasscode,
  };
}

export function computeRoomLifecycleState(
  room: EdgeStoredRoom,
): NonNullable<EdgeStoredRoom['lifecycleState']> {
  if (room.state === 'closed') return 'CLOSED';
  if (room.state === 'results') return 'RESULTS';
  if (room.state === 'active') return 'LIVE';
  if (room.state === 'calibration') return 'CALIBRATION';
  if (room.state === 'countdown') return 'COUNTDOWN';
  if (room.mode === 'free_for_all') {
    if (room.players.length < 2) return 'WAITING_FOR_PLAYERS';
    if (room.players.every((p) => p.ready)) return 'READY_CHECK';
    return 'TEAM_SELECTION';
  }
  const wolvesN = room.players.filter((p) => p.team === 'wolves').length;
  const eaglesN = room.players.filter((p) => p.team === 'eagles').length;
  if (wolvesN === 0 || eaglesN === 0) return 'WAITING_FOR_PLAYERS';
  if (room.players.every((p) => p.ready)) return 'READY_CHECK';
  return 'TEAM_SELECTION';
}

export function sanitizeRoomSummary(room: EdgeStoredRoom) {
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
    hitZoneMode: room.hitZoneMode ?? 'head_and_body',
    coverMode: room.coverMode,
    arenaSafeRadiusMeters: room.arenaSafeRadiusMeters,
    hasPasscode: room.hasPasscode,
    state: room.state,
    lifecycleState: room.lifecycleState ?? computeRoomLifecycleState(room),
    createdAt: room.createdAt,
  };
}

export async function recordMatchLeaderboardEdge(
  env: PagesEnv,
  session: {
    matchMode?: string;
    winnerTeam?: 'wolves' | 'eagles' | 'draw' | null;
    winnerPlayerId?: string | null;
    scores: { wolves: number; eagles: number };
    players: Record<
      string,
      {
        playerId: string;
        displayName: string;
        team: 'wolves' | 'eagles';
        eliminations: number;
        headshots?: number;
        points?: number;
        deaths?: number;
        assists: number;
        shotsFired?: number;
        hits?: number;
        damageDealt?: number;
        score?: number;
        objectiveScore: number;
      }
    >;
  },
): Promise<void> {
  const isFfa = session.matchMode === 'FREE_FOR_ALL';
  const winningTeam =
    session.winnerTeam ??
    (session.scores.wolves > session.scores.eagles
      ? 'wolves'
      : session.scores.eagles > session.scores.wolves
        ? 'eagles'
        : 'draw');

  const raw = await strongStateGet(env, 'leaderboard:global');
  const map: Record<string, StoredLeaderboardRow> = raw
    ? (JSON.parse(raw) as Record<string, StoredLeaderboardRow>)
    : {};
  const nowIso = new Date().toISOString();

  for (const p of Object.values(session.players)) {
    const prev = map[p.playerId] ?? {
      playerId: p.playerId,
      displayName: p.displayName,
      avatarId: p.team === 'wolves' ? 'wolf-crest' : 'eagle-crest',
      favoriteTeam: p.team,
      wins: 0,
      losses: 0,
      matches: 0,
      eliminations: 0,
      deaths: 0,
      assists: 0,
      hits: 0,
      shotsFired: 0,
      damage: 0,
      accuracy: 0,
      objectiveScore: 0,
      score: 0,
      rating: 1500,
      updatedAt: nowIso,
    };

    const won = isFfa
      ? Boolean(session.winnerPlayerId && session.winnerPlayerId === p.playerId)
      : winningTeam !== 'draw' && winningTeam === p.team;
    const lost = isFfa
      ? Boolean(session.winnerPlayerId && session.winnerPlayerId !== p.playerId)
      : winningTeam !== 'draw' && winningTeam !== p.team;
    const nextShots = prev.shotsFired + (p.shotsFired ?? 0);
    const nextHits = prev.hits + (p.hits ?? 0);
    const accuracy = nextShots > 0 ? Math.min(100, Math.round((nextHits / nextShots) * 100)) : prev.accuracy;
    const matchScore = Math.max(p.points ?? 0, (p.score ?? 0) + p.eliminations * 100 + p.objectiveScore);
    const ratingDelta = (won ? 28 : lost ? -12 : 6) + p.eliminations * 6 + Math.floor((p.damageDealt ?? 0) / 100);

    const updated: StoredLeaderboardRow = {
      ...prev,
      displayName: p.displayName,
      favoriteTeam: p.team,
      wins: prev.wins + (won ? 1 : 0),
      losses: prev.losses + (lost ? 1 : 0),
      matches: prev.matches + 1,
      eliminations: prev.eliminations + p.eliminations,
      deaths: prev.deaths + (p.deaths ?? 0),
      assists: prev.assists + p.assists,
      hits: nextHits,
      shotsFired: nextShots,
      damage: prev.damage + (p.damageDealt ?? 0),
      accuracy,
      objectiveScore: prev.objectiveScore + p.objectiveScore,
      score: prev.score + matchScore,
      rating: Math.max(1000, prev.rating + ratingDelta),
      updatedAt: nowIso,
    };
    map[p.playerId] = updated;

    if (env.DB) {
      try {
        await env.DB.prepare(
          `INSERT OR REPLACE INTO leaderboard_scores
           (player_id, display_name, avatar_id, favorite_team, wins, eliminations, assists, objective_score, rating, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
          .bind(
            updated.playerId,
            updated.displayName,
            updated.avatarId,
            updated.favoriteTeam,
            updated.wins,
            updated.eliminations,
            updated.assists,
            updated.objectiveScore,
            updated.rating,
            updated.updatedAt,
          )
          .run();
      } catch {
        // live_state remains authoritative even if legacy table write fails
      }
    }
  }

  await strongStatePut(env, 'leaderboard:global', JSON.stringify(map), 60 * 60 * 24 * 30);
}

export async function getLeaderboardEntriesEdge(
  env: PagesEnv,
): Promise<StoredLeaderboardRow[]> {
  const raw = await strongStateGet(env, 'leaderboard:global');
  if (!raw) return [];
  const map = JSON.parse(raw) as Record<string, StoredLeaderboardRow>;
  return Object.values(map).sort(
    (a, b) => b.rating - a.rating || b.wins - a.wins || b.eliminations - a.eliminations,
  );
}
