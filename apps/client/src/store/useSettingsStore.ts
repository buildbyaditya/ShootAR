import { create } from 'zustand';
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware';
import {
  DEFAULT_PLAYER_SETTINGS,
  sanitizePlayerSettings,
  type PlayerSettings,
} from '@wve/shared';

export const SETTINGS_STORAGE_KEY = 'wve-settings-v2';

/**
 * Fault-tolerant storage wrapper: never crashes if localStorage is blocked,
 * quota-exceeded, or unavailable in private browsing/webviews.
 */
const memoryFallback = new Map<string, string>();

const safeLocalStorage: StateStorage = {
  getItem: (name: string): string | null => {
    try {
      return window.localStorage.getItem(name);
    } catch {
      return memoryFallback.get(name) ?? null;
    }
  },
  setItem: (name: string, value: string): void => {
    try {
      window.localStorage.setItem(name, value);
    } catch {
      memoryFallback.set(name, value);
    }
  },
  removeItem: (name: string): void => {
    try {
      window.localStorage.removeItem(name);
    } catch {
      memoryFallback.delete(name);
    }
  },
};

interface SettingsState {
  settings: PlayerSettings;
  syncStatus: 'idle' | 'saving' | 'saved' | 'offline';
  lastSavedAt: string | null;
  storageAvailable: boolean;
  patchSettings: (patch: Partial<PlayerSettings>) => void;
  replaceSettings: (settings: unknown) => void;
  resetSettings: () => void;
  markSavedLocal: () => void;
  setSyncStatus: (status: SettingsState['syncStatus']) => void;
}

function checkStorageAvailable(): boolean {
  try {
    const testKey = '__wve_storage_probe__';
    window.localStorage.setItem(testKey, '1');
    window.localStorage.removeItem(testKey);
    return true;
  } catch {
    return false;
  }
}

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      settings: { ...DEFAULT_PLAYER_SETTINGS },
      syncStatus: 'idle',
      lastSavedAt: null,
      storageAvailable: typeof window !== 'undefined' ? checkStorageAvailable() : true,
      patchSettings: (patch) =>
        set((state) => ({
          settings: sanitizePlayerSettings({ ...state.settings, ...patch }),
          syncStatus: 'saved',
          lastSavedAt: new Date().toISOString(),
        })),
      replaceSettings: (incoming) =>
        set({
          settings: sanitizePlayerSettings(incoming),
          syncStatus: 'saved',
          lastSavedAt: new Date().toISOString(),
        }),
      resetSettings: () =>
        set({
          settings: { ...DEFAULT_PLAYER_SETTINGS },
          syncStatus: 'saved',
          lastSavedAt: new Date().toISOString(),
        }),
      markSavedLocal: () =>
        set({
          syncStatus: 'saved',
          lastSavedAt: new Date().toISOString(),
        }),
      setSyncStatus: (syncStatus) => set({ syncStatus }),
    }),
    {
      name: SETTINGS_STORAGE_KEY,
      storage: createJSONStorage(() => safeLocalStorage),
      partialize: (state) => ({ settings: state.settings, lastSavedAt: state.lastSavedAt }),
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<SettingsState>;
        return {
          ...current,
          settings: sanitizePlayerSettings(p.settings),
          lastSavedAt: typeof p.lastSavedAt === 'string' ? p.lastSavedAt : null,
        };
      },
    },
  ),
);
