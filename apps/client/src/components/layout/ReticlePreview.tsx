import type { PlayerSettings } from '@wve/shared';
import { TeamBadge } from '../icons/TeamBadges';

interface ReticlePreviewProps {
  settings: PlayerSettings;
}

/**
 * Live outdoor-contrast preview of reticle style, size, color-blind palette,
 * high contrast, and icon-first Wolves/Eagles team tags + unknown bystander zone.
 */
export function ReticlePreview({ settings }: ReticlePreviewProps) {
  const scale = settings.reticleSize;

  return (
    <div className="relative overflow-hidden rounded-2xl border border-sky-300/35 bg-gradient-to-b from-sky-500/30 via-emerald-700/25 to-slate-900 p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <span className="rounded-md bg-slate-950/80 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-slate-200">
          Outdoor Daylight HUD Preview
        </span>
        <div className="flex items-center gap-1.5">
          <TeamBadge team="wolves" compact />
          <TeamBadge team="eagles" compact />
          <span className="rounded-full border border-slate-400/70 bg-slate-800/90 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-200">
            Bystander: Do Not Target
          </span>
        </div>
      </div>

      <div className="relative flex h-36 items-center justify-center rounded-xl border border-white/15 bg-slate-950/45">
        {/* Subtle holographic cover silhouette */}
        <div
          aria-hidden="true"
          className="absolute bottom-3 left-4 h-12 w-20 rounded-md border border-dashed border-cyan-300/50 bg-cyan-400/10"
        />
        <span className="absolute bottom-4 left-5 text-[10px] font-semibold uppercase text-cyan-200/90">
          Cover Box
        </span>

        {/* Unknown bystander grey suppression badge */}
        <div className="absolute right-3 top-3 rounded-lg border border-slate-300/60 bg-slate-700/80 px-2 py-1 text-[10px] font-semibold text-slate-100">
          Unknown Person · Grey Zone
        </div>

        {/* Live Reticle SVG */}
        <svg
          width="96"
          height="96"
          viewBox="0 0 96 96"
          fill="none"
          aria-label="Reticle preview"
          style={{ transform: `scale(${scale})` }}
          className="transition-transform"
        >
          {settings.reticleStyle === 'dot_ring' && (
            <>
              <circle
                cx="48"
                cy="48"
                r="22"
                stroke="#02060B"
                strokeWidth="5"
                strokeOpacity="0.85"
              />
              <circle cx="48" cy="48" r="22" stroke="#F8FBFF" strokeWidth="2.5" />
              <circle cx="48" cy="48" r="4" fill="var(--team-eagles)" />
            </>
          )}

          {settings.reticleStyle === 'cross_brackets' && (
            <>
              {/* Dark outdoor readability halo */}
              <path
                d="M26 36V26H36M60 26H70V36M70 60V70H60M36 70H26V60"
                stroke="#02060B"
                strokeWidth="5.5"
                strokeLinecap="round"
              />
              <path
                d="M26 36V26H36M60 26H70V36M70 60V70H60M36 70H26V60"
                stroke="#F8FBFF"
                strokeWidth="2.5"
                strokeLinecap="round"
              />
              <path d="M48 34V41M48 55V62M34 48H41M55 48H62" stroke="#F8FBFF" strokeWidth="2.5" />
              <circle cx="48" cy="48" r="3" fill="var(--team-wolves)" />
            </>
          )}

          {settings.reticleStyle === 'chevron_pulse' && (
            <>
              <path
                d="M32 54L48 38L64 54"
                stroke="#02060B"
                strokeWidth="6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d="M32 54L48 38L64 54"
                stroke="var(--team-eagles)"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <circle cx="48" cy="48" r="3" fill="#F8FBFF" />
            </>
          )}
        </svg>
      </div>
    </div>
  );
}
