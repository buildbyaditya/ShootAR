import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

export interface SessionTokenPayload {
  sub: string; // accountId
  iat: number; // unix sec
  exp: number; // unix sec
  jti: string;
}

export interface InviteTokenPayload {
  iid: string; // inviteId
  rid: string; // roomId
  nonce: string;
  iat: number;
  exp: number;
}

function base64UrlEncode(input: Buffer | string): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function base64UrlDecode(input: string): Buffer {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + '='.repeat(padLen), 'base64');
}

export function signHmac(data: string, secret: string): string {
  return base64UrlEncode(createHmac('sha256', secret).update(data).digest());
}

export function verifyHmac(data: string, signature: string, secret: string): boolean {
  const expected = signHmac(data, secret);
  const sigBuf = Buffer.from(signature, 'utf8');
  const expBuf = Buffer.from(expected, 'utf8');
  if (sigBuf.length !== expBuf.length) {
    return false;
  }
  return timingSafeEqual(sigBuf, expBuf);
}

export function createSignedToken<T extends { exp: number }>(
  payload: T,
  secret: string,
  prefix: 'wve1' | 'inv1',
): string {
  const body = base64UrlEncode(JSON.stringify(payload));
  const unsigned = `${prefix}.${body}`;
  const sig = signHmac(unsigned, secret);
  return `${unsigned}.${sig}`;
}

export function verifySignedToken<T extends { exp: number }>(
  token: string,
  secret: string,
  expectedPrefix: 'wve1' | 'inv1',
  nowEpochSec = Math.floor(Date.now() / 1000),
): { valid: true; payload: T } | { valid: false; reason: 'malformed' | 'invalid_signature' | 'expired' } {
  const parts = token.split('.');
  if (parts.length !== 3) {
    return { valid: false, reason: 'malformed' };
  }
  const [prefix, body, sig] = parts;
  if (!prefix || !body || !sig || prefix !== expectedPrefix) {
    return { valid: false, reason: 'malformed' };
  }
  if (!verifyHmac(`${prefix}.${body}`, sig, secret)) {
    return { valid: false, reason: 'invalid_signature' };
  }
  try {
    const parsed = JSON.parse(base64UrlDecode(body).toString('utf8')) as T;
    if (typeof parsed.exp !== 'number' || parsed.exp <= nowEpochSec) {
      return { valid: false, reason: 'expired' };
    }
    return { valid: true, payload: parsed };
  } catch {
    return { valid: false, reason: 'malformed' };
  }
}

export function hashPasscode(passcode: string): { hash: string; salt: string } {
  const normalized = passcode.trim().toUpperCase();
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(normalized, salt, 32).toString('hex');
  return { hash, salt };
}

export function verifyPasscode(passcode: string, hash: string, salt: string): boolean {
  const normalized = passcode.trim().toUpperCase();
  const derived = scryptSync(normalized, salt, 32);
  const expected = Buffer.from(hash, 'hex');
  if (derived.length !== expected.length) {
    return false;
  }
  return timingSafeEqual(derived, expected);
}

/**
 * Generates a 128-bit (>= 96 bits required) opaque, unguessable URL invite token
 * e.g. "5mQp8KxV7rT2nY4aZcL1Dw" (22 base64url chars, zero sequential or predictable data).
 */
export function generateOpaqueInviteToken(): string {
  return base64UrlEncode(randomBytes(16));
}

/**
 * Generates a human-friendly visible room code such as "WOLF-7K9P-EAGLE".
 */
export function generateVisibleRoomCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = randomBytes(4);
  let middle = '';
  for (let i = 0; i < 4; i++) {
    middle += alphabet[(bytes[i] ?? 0) % alphabet.length];
  }
  return `WOLF-${middle}-EAGLE`;
}

export function generateNonce(bytesLen = 16): string {
  return randomBytes(bytesLen).toString('hex');
}
