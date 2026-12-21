import { useEffect, useState } from 'react';
import { Flame, Skull, Crosshair } from 'lucide-react';
import {
  STREAK_CONFIG,
  type ActiveHeadshotBanner,
  type ActiveStreakBanner,
  type KillFeedEntry,
} from '../vision/types';

export interface KillFeedAndStreakHUDProps {
  headshotBanner: ActiveHeadshotBanner | null;
  streakBanner: ActiveStreakBanner | null;
  killFeed: KillFeedEntry[];
}

/**
 * Low-Frequency, GPU-Accelerated Combat Notification HUD.
 * Updates ONLY on discrete kill / headshot / streak events (ZERO 60-FPS React re-renders).
 *
 * Displays:
 *  - Center-Top stacked HEADSHOT! (+150 PTS) badge + Dynamic Color-Coded Streak Banner
 *    ("ONE KILL!", "TWO KILLS! DOUBLE KILL!", "TRIPLE KILL!", "QUADRA KILL!",
 *     "MASTER ON FIRE!" with glowing animated flame aura & countdown bar, "DOMINATING!", "GODLIKE!")
 *  - Top-Right compact Kill Feed (max 4 entries, auto-fading cleanly)
 */
export function KillFeedAndStreakHUD({
  headshotBanner,
  streakBanner,
  killFeed,
}: KillFeedAndStreakHUDProps) {
  const [remainingPct, setRemainingPct] = useState(100);

  // Smooth low-frequency (~12 Hz) streak countdown bar ONLY while a streak banner is visible
  useEffect(() => {
    if (!streakBanner) {
      setRemainingPct(0);
      return;
    }
    const update = () => {
      const now = performance.now();
      const left = Math.max(0, streakBanner.streakExpiresAt - now);
      setRemainingPct(Math.max(0, Math.min(100, (left / STREAK_CONFIG.windowMs) * 100)));
    };
    update();
    const timer = window.setInterval(update, 85);
    return () => window.clearInterval(timer);
  }, [streakBanner]);

  const isOnFire = Boolean(streakBanner?.tier.isOnFire && remainingPct > 0);

  return (
    <>
      {/* Glowing Top-Edge Flame Aura during "MASTER ON FIRE!" / "DOMINATING!" / "GODLIKE!" */}
      {isOnFire && (
        <div
          data-testid="master-on-fire-aura"
          className="pointer-events-none fixed inset-x-0 top-0 z-20 h-20 animate-pulse"
          style={{
            background:
              'linear-gradient(180deg, rgba(239, 68, 68, 0.36) 0%, rgba(249, 115, 22, 0.14) 55%, rgba(0,0,0,0) 100%)',
          }}
        />
      )}

      {/* Center-Top Stacked HEADSHOT + STREAK Banner Container (never overlaps or collides!) */}
      <div
        className="pointer-events-none fixed inset-x-0 top-14 z-25 flex flex-col items-center gap-2 px-4"
        style={{ paddingTop: 'env(safe-area-inset-top)' }}
      >
        {headshotBanner && (
          <div
            key={headshotBanner.id}
            data-testid="headshot-banner"
            className="flex items-center gap-2 rounded-full border-2 border-amber-300/90 bg-gradient-to-r from-red-700/95 via-rose-600/95 to-red-700/95 px-4 py-1.5 shadow-[0_0_28px_rgba(239,68,68,0.85)]"
          >
            <Crosshair className="h-4 w-4 text-amber-200" />
            <span className="font-hero text-base font-extrabold tracking-widest text-white">
              HEADSHOT!
            </span>
            <span className="rounded-full bg-black/45 px-2 py-0.5 font-mono text-xs font-bold text-amber-300">
              +{headshotBanner.pointsAwarded} PTS
            </span>
          </div>
        )}

        {streakBanner && (
          <div
            key={streakBanner.id}
            data-testid="streak-banner"
            data-streak-tier={streakBanner.tier.id}
            className="w-full max-w-xs overflow-hidden rounded-2xl border-2 bg-slate-950/90 px-4 py-2 text-center backdrop-blur-md"
            style={{
              borderColor: streakBanner.tier.accentColor,
              boxShadow: streakBanner.tier.isOnFire
                ? `0 0 34px ${streakBanner.tier.accentColor}CC, inset 0 0 18px rgba(251, 146, 60, 0.35)`
                : `0 0 22px ${streakBanner.tier.accentColor}88`,
            }}
          >
            <div className="flex items-center justify-center gap-1.5">
              {streakBanner.tier.isOnFire && (
                <Flame className="h-5 w-5 animate-bounce text-amber-400" />
              )}
              <span
                className="font-hero text-xl font-extrabold leading-none tracking-wider"
                style={{ color: streakBanner.tier.accentColor }}
              >
                {streakBanner.tier.title}
              </span>
              {streakBanner.tier.isOnFire && (
                <Flame className="h-5 w-5 animate-bounce text-amber-400" />
              )}
            </div>
            <div className="mt-0.5 flex items-center justify-center gap-2 font-mono text-[10px] font-bold uppercase tracking-wider text-slate-200">
              <span>{streakBanner.tier.subtitle}</span>
              <span className="text-amber-300">+{streakBanner.pointsAwarded} PTS</span>
            </div>
            {/* Streak Window Countdown Bar */}
            <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full transition-[width] duration-75"
                style={{
                  width: `${remainingPct}%`,
                  background: streakBanner.tier.isOnFire
                    ? 'linear-gradient(90deg, #EF4444, #F59E0B, #FDE047)'
                    : streakBanner.tier.accentColor,
                }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Top-Right Compact Kill Feed (max 4 entries, auto-fade) */}
      {killFeed.length > 0 && (
        <div
          data-testid="kill-feed-list"
          className="pointer-events-none fixed right-3 top-16 z-20 flex flex-col items-end gap-1.5"
          style={{
            paddingTop: 'env(safe-area-inset-top)',
            paddingRight: 'env(safe-area-inset-right)',
          }}
        >
          {killFeed.slice(0, STREAK_CONFIG.killFeedMaxEntries).map((entry) => (
            <div
              key={entry.id}
              data-testid="kill-feed-entry"
              className="flex items-center gap-1.5 rounded-lg border border-white/15 bg-slate-950/82 px-2.5 py-1 font-mono text-[10.5px] font-bold text-slate-100 shadow-lg backdrop-blur-sm"
            >
              <span className="text-cyan-300">{entry.weaponName}</span>
              <span className="text-slate-500">→</span>
              {entry.isHeadshot && <Skull className="h-3.5 w-3.5 text-red-400" />}
              <span className={entry.isHeadshot ? 'text-red-300' : 'text-white'}>
                Target #{entry.targetId}
              </span>
              <span className="rounded bg-amber-400/20 px-1.5 py-0.2 text-amber-300">
                +{entry.pointsAwarded} PTS
              </span>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
