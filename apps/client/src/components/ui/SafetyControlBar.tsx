import { CameraOff, Eye, EyeOff, PauseCircle, PlayCircle, ShieldAlert, Square } from 'lucide-react';
import { useSafetyStore } from '../../store/useSafetyStore';
import { audioManager } from '../../audio/AudioManager';

interface SafetyControlBarProps {
  open: boolean;
  onClose: () => void;
}

/**
 * Non-negotiable global safety controls drawer:
 * Pause Match (Safety Pause), Hide Labels, Stop Camera, End Match.
 */
export function SafetyControlBar({ open, onClose }: SafetyControlBarProps) {
  const {
    matchPaused,
    labelsHidden,
    cameraStopped,
    lastSafetyNotice,
    triggerSafetyPause,
    resumeFromSafetyPause,
    toggleHideLabels,
    stopCameraImmediate,
    endMatchSafetyReset,
    clearNotice,
  } = useSafetyStore();

  if (!open) return null;

  return (
    <div
      role="region"
      aria-label="Global Safety Controls"
      className="hud-panel mb-4 rounded-2xl border-amber-400/70 p-4"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldAlert className="h-5 w-5 text-amber-300" aria-hidden="true" />
          <h2 className="font-display text-sm font-bold uppercase tracking-wider text-amber-200">
            Immediate Safety Controls
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg px-2.5 py-1 text-xs font-semibold text-slate-300 hover:bg-slate-800 hover:text-white"
        >
          Close
        </button>
      </div>

      <p className="mt-1.5 text-xs text-slate-300">
        Always accessible during setup and live AR matches. Camera processing stays strictly on-device.
      </p>

      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <button
          type="button"
          onClick={() => {
            void audioManager.unlockFromUserGesture();
            if (matchPaused) {
              resumeFromSafetyPause();
              audioManager.setSafetyPause(false);
            } else {
              triggerSafetyPause();
              audioManager.setSafetyPause(true);
            }
          }}
          className={`flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition ${
            matchPaused
              ? 'border-emerald-300 bg-emerald-400 text-slate-950'
              : 'border-amber-300 bg-amber-400 text-slate-950'
          }`}
        >
          {matchPaused ? <PlayCircle className="h-4 w-4" /> : <PauseCircle className="h-4 w-4" />}
          <span>{matchPaused ? 'Resume Match' : 'Pause Match'}</span>
        </button>

        <button
          type="button"
          onClick={toggleHideLabels}
          className="flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl border border-sky-300/40 bg-slate-900/90 px-3 text-xs font-semibold text-slate-100 hover:border-sky-300"
        >
          {labelsHidden ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
          <span>{labelsHidden ? 'Show Labels' : 'Hide Labels'}</span>
        </button>

        <button
          type="button"
          onClick={stopCameraImmediate}
          className="flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl border border-rose-300/60 bg-rose-500/20 px-3 text-xs font-semibold text-rose-100 hover:bg-rose-500/30"
        >
          <CameraOff className="h-4 w-4" />
          <span>{cameraStopped ? 'Camera Stopped' : 'Stop Camera'}</span>
        </button>

        <button
          type="button"
          onClick={endMatchSafetyReset}
          className="flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl border border-slate-400/50 bg-slate-800/90 px-3 text-xs font-semibold text-slate-100 hover:bg-slate-700"
        >
          <Square className="h-4 w-4" />
          <span>End Match</span>
        </button>
      </div>

      {lastSafetyNotice && (
        <div
          role="status"
          className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-cyan-300/30 bg-slate-950/80 px-3 py-2 text-xs text-cyan-100"
        >
          <span>{lastSafetyNotice}</span>
          <button
            type="button"
            onClick={clearNotice}
            className="text-slate-400 hover:text-white"
            aria-label="Dismiss safety notice"
          >
            ✕
          </button>
        </div>
      )}
    </div>
  );
}
