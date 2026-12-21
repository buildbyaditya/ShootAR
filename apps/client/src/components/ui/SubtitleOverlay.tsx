import { useEffect } from 'react';
import { ShieldAlert, Volume2 } from 'lucide-react';
import { useAudioCueStore } from '../../store/useAudioCueStore';
import { useSettingsStore } from '../../store/useSettingsStore';

/**
 * Accessible live caption & visual cue overlay for announcer lines,
 * safety alerts, and critical gameplay audio. Works even when muted.
 */
export function SubtitleOverlay() {
  const cues = useAudioCueStore((s) => s.cues);
  const pruneExpired = useAudioCueStore((s) => s.pruneExpired);
  const subtitlesEnabled = useSettingsStore((s) => s.settings.audioSubtitlesEnabled);

  useEffect(() => {
    if (cues.length === 0) return;
    const timer = setInterval(() => pruneExpired(), 350);
    return () => clearInterval(timer);
  }, [cues.length, pruneExpired]);

  const visible = cues.filter((c) => subtitlesEnabled || c.priority <= 2);
  if (visible.length === 0) return null;

  return (
    <div
      aria-live="polite"
      aria-label="Audio subtitles and visual alerts"
      className="pointer-events-none fixed inset-x-0 bottom-20 z-40 mx-auto flex max-w-xl flex-col items-center gap-1.5 px-4"
    >
      {visible.map((cue) => {
        const isSafety = cue.priority === 1;
        return (
          <div
            key={cue.uid}
            role={isSafety ? 'alert' : 'status'}
            className={`flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold shadow-lg backdrop-blur-md ${
              isSafety
                ? 'border-amber-300 bg-amber-400/95 text-slate-950'
                : 'border-cyan-300/45 bg-slate-950/90 text-slate-50'
            }`}
          >
            {isSafety ? (
              <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <Volume2 className="h-3.5 w-3.5 shrink-0 text-cyan-300" aria-hidden="true" />
            )}
            <span>{cue.text}</span>
          </div>
        );
      })}
    </div>
  );
}
