import { apiClient, ApiError } from './api';
import { useAuthStore } from '../store/useAuthStore';

export function isAuthExpiredError(err: unknown): boolean {
  return (
    err instanceof ApiError &&
    (err.status === 401 ||
      err.code === 'UNAUTHORIZED' ||
      err.code === 'INVALID_SESSION' ||
      err.code === 'SESSION_EXPIRED' ||
      err.code === 'SESSION_NOT_FOUND')
  );
}

/**
 * Transparently recovers from an expired or stale localStorage session token by
 * re-issuing a fresh server session with the player's existing non-photo profile.
 * Returns the fresh token on success, or null (signing out cleanly) if unavailable.
 */
export async function recoverExpiredSession(): Promise<string | null> {
  const state = useAuthStore.getState();
  const profile = state.profile;
  if (!profile) {
    state.signOut();
    return null;
  }
  try {
    const safeName =
      profile.displayName && profile.displayName.trim().length >= 2
        ? profile.displayName.trim().slice(0, 24)
        : `Agent${Math.floor(10 + Math.random() * 89)}`;
    const refreshed = await apiClient.createSession({
      displayName: safeName,
      avatarId: profile.avatarId || 'wolf-crest',
      preferredTeam: profile.preferredTeam || 'any',
      safetyBriefingAccepted: true,
      safetyVersion: profile.safetyVersion || '1.0.0',
    });
    state.setSession(refreshed.token, refreshed.expiresAt, refreshed.profile);
    return refreshed.token;
  } catch {
    state.signOut();
    return null;
  }
}

/**
 * Executes an authenticated API call and retries once with a transparently refreshed
 * session if the server returns 401 (expired/stale token).
 */
export async function withSessionRetry<T>(
  initialToken: string,
  fn: (token: string) => Promise<T>,
): Promise<{ result: T; token: string }> {
  try {
    const result = await fn(initialToken);
    return { result, token: initialToken };
  } catch (err) {
    if (!isAuthExpiredError(err)) throw err;
    const fresh = await recoverExpiredSession();
    if (!fresh) throw err;
    const result = await fn(fresh);
    return { result, token: fresh };
  }
}
