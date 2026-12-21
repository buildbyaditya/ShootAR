import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { PlayerProfile } from '@wve/shared';

interface AuthState {
  token: string | null;
  expiresAt: string | null;
  profile: PlayerProfile | null;
  safetyAcceptedLocally: boolean;
  setSafetyAcceptedLocally: (accepted: boolean) => void;
  setSession: (token: string, expiresAt: string, profile: PlayerProfile) => void;
  updateProfileLocal: (profile: PlayerProfile) => void;
  signOut: () => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      token: null,
      expiresAt: null,
      profile: null,
      safetyAcceptedLocally: false,
      setSafetyAcceptedLocally: (accepted) => set({ safetyAcceptedLocally: accepted }),
      setSession: (token, expiresAt, profile) =>
        set({ token, expiresAt, profile, safetyAcceptedLocally: true }),
      updateProfileLocal: (profile) => set({ profile }),
      signOut: () =>
        set({
          token: null,
          expiresAt: null,
          profile: null,
        }),
    }),
    {
      name: 'wve-auth-v1',
    },
  ),
);
