import { Bug, X } from 'lucide-react';
import { useDebugStore } from '../../store/useDebugStore';

export function DeveloperDebugPanel() {
  const dbg = useDebugStore();

  if (!dbg.panelOpen) return null;

  const rows: Array<[string, string]> = [
    ['Route status', dbg.routeStatus],
    ['Room status', dbg.roomStatus],
    ['Camera permission', dbg.cameraPermission],
    ['Camera stream state', dbg.cameraStreamState],
    ['WebXR support', dbg.webxrSupport],
    ['AR calibration', dbg.arCalibrationStatus],
    ['Tracking quality', dbg.trackingQuality],
    ['Arena map status', dbg.arenaMapStatus],
    ['Object count', dbg.objectCount],
    ['Loot/objective count', dbg.lootObjectiveCount],
    ['Drone count', dbg.droneCount],
    ['WebSocket state', dbg.wsConnectionState],
    ['Ping', dbg.pingMs],
    ['Player state', dbg.playerState],
    ['Last error', dbg.lastError ?? 'none'],
  ];

  return (
    <aside
      aria-label="Developer Debug Panel"
      data-testid="developer-debug-panel"
      className="liquid-glass mb-3 max-h-[55vh] overflow-y-auto rounded-2xl p-3 font-mono text-xs text-slate-100 shadow-2xl"
    >
      <div className="mb-2 flex items-center justify-between border-b border-white/15 pb-1.5">
        <div className="flex items-center gap-2 font-bold text-cyan-300">
          <Bug className="h-4 w-4" />
          <span>Developer Debug Panel</span>
        </div>
        <button
          type="button"
          onClick={dbg.togglePanel}
          aria-label="Close debug panel"
          className="rounded-md p-1 text-slate-300 hover:bg-white/10 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <dl className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
        {rows.map(([label, value]) => (
          <div
            key={label}
            className="flex flex-col rounded-lg border border-white/10 bg-black/50 px-2.5 py-1.5"
          >
            <dt className="text-[10px] uppercase tracking-wider text-slate-400">{label}</dt>
            <dd
              className={`mt-0.5 break-words text-[11px] font-semibold ${
                label === 'Last error' && value !== 'none' ? 'text-rose-300' : 'text-cyan-100'
              }`}
            >
              {value}
            </dd>
          </div>
        ))}
      </dl>
    </aside>
  );
}
