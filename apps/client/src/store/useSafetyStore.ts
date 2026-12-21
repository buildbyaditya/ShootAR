import { create } from 'zustand';

interface SafetyControlState {
  matchPaused: boolean;
  labelsHidden: boolean;
  cameraStopped: boolean;
  lastSafetyNotice: string | null;
  triggerSafetyPause: () => void;
  resumeFromSafetyPause: () => void;
  toggleHideLabels: () => void;
  stopCameraImmediate: () => void;
  endMatchSafetyReset: () => void;
  clearNotice: () => void;
}

export const useSafetyStore = create<SafetyControlState>((set) => ({
  matchPaused: false,
  labelsHidden: false,
  cameraStopped: true, // Camera is off by default until AR checkpoints (CP2+)
  lastSafetyNotice: null,
  triggerSafetyPause: () =>
    set({
      matchPaused: true,
      lastSafetyNotice:
        'Safety Pause active — pulse blasters, labels, and objectives are disabled.',
    }),
  resumeFromSafetyPause: () =>
    set({
      matchPaused: false,
      lastSafetyNotice: 'Safety Pause cleared.',
    }),
  toggleHideLabels: () =>
    set((state) => ({
      labelsHidden: !state.labelsHidden,
      lastSafetyNotice: !state.labelsHidden
        ? 'Player labels hidden.'
        : 'Player labels visible for verified enrolled players only.',
    })),
  stopCameraImmediate: () =>
    set({
      cameraStopped: true,
      matchPaused: true,
      lastSafetyNotice: 'Camera stream stopped and cleared from device memory.',
    }),
  endMatchSafetyReset: () =>
    set({
      matchPaused: false,
      cameraStopped: true,
      lastSafetyNotice: 'Match session ended safely.',
    }),
  clearNotice: () => set({ lastSafetyNotice: null }),
}));
