import { create } from 'zustand';
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware';

export const HUD_LAYOUT_STORAGE_KEY = 'wve-hud-layout-v1';

export type CustomizableControlId = 'fire' | 'reload' | 'weaponSwitch';

export interface HudControlPlacement {
  /** Horizontal anchor in % of viewport width (8..92) */
  xPct: number;
  /** Vertical anchor in % of viewport height (20..92) */
  yPct: number;
  /** Individual control scale multiplier (0.75..1.45) */
  scale: number;
}

export interface HudLayoutConfig {
  version: 1;
  handedness: 'right' | 'left';
  hudScale: number; // 0.75..1.4
  opacity: number; // 0.35..1.0
  buttonSpacing: number; // 4..24 px
  controls: Record<CustomizableControlId, HudControlPlacement>;
}

export function createDefaultHudLayout(handedness: 'right' | 'left' = 'right'): HudLayoutConfig {
  const isLeft = handedness === 'left';
  return {
    version: 1,
    handedness,
    hudScale: 1.0,
    opacity: 0.88,
    buttonSpacing: 12,
    controls: {
      fire: { xPct: isLeft ? 16 : 84, yPct: 80, scale: 1.05 },
      reload: { xPct: isLeft ? 32 : 68, yPct: 83, scale: 1.0 },
      weaponSwitch: { xPct: isLeft ? 32 : 68, yPct: 68, scale: 1.0 },
    },
  };
}

function clamp(v: number, min: number, max: number): number {
  return Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : min;
}

export function sanitizeHudLayout(raw: unknown): HudLayoutConfig {
  const base = createDefaultHudLayout('right');
  if (!raw || typeof raw !== 'object') return base;
  const r = raw as Partial<HudLayoutConfig>;
  const handedness = r.handedness === 'left' ? 'left' : 'right';
  const def = createDefaultHudLayout(handedness);

  const sanitizeCtrl = (id: CustomizableControlId): HudControlPlacement => {
    const c = r.controls?.[id];
    if (!c || typeof c !== 'object') return def.controls[id];
    return {
      xPct: clamp(Number(c.xPct), 8, 92),
      yPct: clamp(Number(c.yPct), 20, 92),
      scale: clamp(Number(c.scale), 0.75, 1.45),
    };
  };

  return {
    version: 1,
    handedness,
    hudScale: clamp(Number(r.hudScale ?? def.hudScale), 0.75, 1.4),
    opacity: clamp(Number(r.opacity ?? def.opacity), 0.35, 1.0),
    buttonSpacing: clamp(Number(r.buttonSpacing ?? def.buttonSpacing), 4, 24),
    controls: {
      fire: sanitizeCtrl('fire'),
      reload: sanitizeCtrl('reload'),
      weaponSwitch: sanitizeCtrl('weaponSwitch'),
    },
  };
}

const memFallback = new Map<string, string>();
let hudStorageAvailable = true;

const safeHudStorage: StateStorage = {
  getItem: (name) => {
    try {
      return window.localStorage.getItem(name);
    } catch {
      hudStorageAvailable = false;
      return memFallback.get(name) ?? null;
    }
  },
  setItem: (name, value) => {
    try {
      window.localStorage.setItem(name, value);
    } catch {
      hudStorageAvailable = false;
      memFallback.set(name, value);
    }
  },
  removeItem: (name) => {
    try {
      window.localStorage.removeItem(name);
    } catch {
      hudStorageAvailable = false;
      memFallback.delete(name);
    }
  },
};

interface HudLayoutStore {
  layout: HudLayoutConfig;
  lastSavedAt: string | null;
  storageAvailable: boolean;
  updateControl: (id: CustomizableControlId, patch: Partial<HudControlPlacement>) => void;
  patchLayout: (patch: Partial<Omit<HudLayoutConfig, 'controls'>>) => void;
  setHandedness: (handedness: 'right' | 'left') => void;
  saveLayout: () => void;
  resetLayout: () => void;
  applyDefaultLayout: () => void;
}

export const useHudLayoutStore = create<HudLayoutStore>()(
  persist(
    (set, get) => ({
      layout: createDefaultHudLayout('right'),
      lastSavedAt: null,
      storageAvailable: hudStorageAvailable,

      updateControl: (id, patch) =>
        set((state) => {
          const cur = state.layout.controls[id];
          return {
            layout: sanitizeHudLayout({
              ...state.layout,
              controls: {
                ...state.layout.controls,
                [id]: { ...cur, ...patch },
              },
            }),
          };
        }),

      patchLayout: (patch) =>
        set((state) => ({
          layout: sanitizeHudLayout({ ...state.layout, ...patch }),
        })),

      setHandedness: (handedness) =>
        set((state) => {
          if (state.layout.handedness === handedness) return state;
          const mirrored = createDefaultHudLayout(handedness);
          return {
            layout: sanitizeHudLayout({
              ...state.layout,
              handedness,
              controls: mirrored.controls,
            }),
          };
        }),

      saveLayout: () => {
        const clean = sanitizeHudLayout(get().layout);
        set({
          layout: clean,
          lastSavedAt: new Date().toISOString(),
          storageAvailable: hudStorageAvailable,
        });
      },

      resetLayout: () =>
        set({
          layout: createDefaultHudLayout('right'),
          lastSavedAt: new Date().toISOString(),
        }),

      applyDefaultLayout: () =>
        set((state) => ({
          layout: createDefaultHudLayout(state.layout.handedness),
        })),
    }),
    {
      name: HUD_LAYOUT_STORAGE_KEY,
      storage: createJSONStorage(() => safeHudStorage),
      merge: (persisted, current) => {
        const p = persisted as Partial<HudLayoutStore> | undefined;
        return {
          ...current,
          ...(p ?? {}),
          layout: sanitizeHudLayout(p?.layout),
        };
      },
    },
  ),
);
