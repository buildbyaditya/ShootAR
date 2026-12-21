import { create } from 'zustand';

export interface DebugTelemetryState {
  panelOpen: boolean;
  routeStatus: string;
  roomStatus: string;
  cameraPermission: string;
  cameraStreamState: string;
  webxrSupport: string;
  arCalibrationStatus: string;
  trackingQuality: string;
  arenaMapStatus: string;
  objectCount: string;
  lootObjectiveCount: string;
  droneCount: string;
  wsConnectionState: string;
  pingMs: string;
  playerState: string;
  lastError: string | null;
  togglePanel: () => void;
  setDebug: (patch: Partial<Omit<DebugTelemetryState, 'togglePanel' | 'setDebug'>>) => void;
}

export const useDebugStore = create<DebugTelemetryState>((set) => ({
  panelOpen: false,
  routeStatus: 'ready (/)',
  roomStatus: 'none (standalone)',
  cameraPermission: 'not_requested',
  cameraStreamState: 'stopped',
  webxrSupport: 'checking',
  arCalibrationStatus: 'not_started',
  trackingQuality: 'uncalibrated',
  arenaMapStatus: 'unloaded',
  objectCount: '0',
  lootObjectiveCount: '0 loot / 0 checkpoints / 0 objectives',
  droneCount: '0 active',
  wsConnectionState: 'idle',
  pingMs: '-- ms',
  playerState: 'idle',
  lastError: null,
  togglePanel: () => set((s) => ({ panelOpen: !s.panelOpen })),
  setDebug: (patch) => set((s) => ({ ...s, ...patch })),
}));
