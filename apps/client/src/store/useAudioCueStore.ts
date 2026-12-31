import { create } from 'zustand';

export interface ActiveAudioCue {
  uid: string;
  event: string;
  text: string;
  priority: number;
  bus: string;
  createdAt: number;
  expiresAt: number;
}

interface AudioCueState {
  cues: ActiveAudioCue[];
  unlocked: boolean;
  safetyPaused: boolean;
  activeMusicState: string | null;
  pushCue: (cue: Omit<ActiveAudioCue, 'uid' | 'createdAt' | 'expiresAt'>, ttlMs?: number) => void;
  pruneExpired: (now?: number) => void;
  setUnlocked: (unlocked: boolean) => void;
  setSafetyPaused: (paused: boolean) => void;
  setActiveMusicState: (state: string | null) => void;
  clearCues: () => void;
}

let cueCounter = 0;

export const useAudioCueStore = create<AudioCueState>((set) => ({
  cues: [],
  unlocked: false,
  safetyPaused: false,
  activeMusicState: null,
  pushCue: (cue, ttlMs = 3400) => {
    const now = Date.now();
    cueCounter += 1;
    const next: ActiveAudioCue = {
      ...cue,
      uid: `cue-${now}-${cueCounter}`,
      createdAt: now,
      expiresAt: now + ttlMs,
    };
    // Never stack notification pills: always keep at most the single latest cue
    set({
      cues: [next],
    });
  },
  pruneExpired: (now = Date.now()) =>
    set((state) => ({
      cues: state.cues.filter((c) => c.expiresAt > now),
    })),
  setUnlocked: (unlocked) => set({ unlocked }),
  setSafetyPaused: (safetyPaused) => set({ safetyPaused }),
  setActiveMusicState: (activeMusicState) => set({ activeMusicState }),
  clearCues: () => set({ cues: [] }),
}));
