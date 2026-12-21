import type { TeamId } from '@wve/shared';

interface EmblemProps {
  className?: string;
  size?: number;
}

/**
 * Original license-safe Wolves crest (geometric wolf silhouette + triple claw slashes).
 * Color reads from CSS variable --team-wolves so color-blind and high-contrast modes adapt automatically.
 */
export function WolfCrestIcon({ className = '', size = 28 }: EmblemProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <polygon
        points="32,4 58,20 50,54 32,60 14,54 6,20"
        fill="var(--team-wolves-bg)"
        stroke="var(--team-wolves)"
        strokeWidth="3"
      />
      {/* Stylized Wolf Head + Fangs */}
      <path
        d="M16 18L24 10L28 21H36L40 10L48 18L44 37L32 50L20 37L16 18Z"
        fill="var(--team-wolves)"
      />
      {/* High-contrast inner triple claw cut */}
      <path
        d="M24 27L28 38M32 25V41M40 27L36 38"
        stroke="#07111C"
        strokeWidth="3"
        strokeLinecap="round"
      />
    </svg>
  );
}

/**
 * Original license-safe Eagles crest (geometric eagle wings + twin precision chevrons).
 * Color reads from CSS variable --team-eagles for color-blind & high-contrast adaptation.
 */
export function EagleCrestIcon({ className = '', size = 28 }: EmblemProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <polygon
        points="32,4 58,18 58,46 32,60 6,46 6,18"
        fill="var(--team-eagles-bg)"
        stroke="var(--team-eagles)"
        strokeWidth="3"
      />
      {/* Twin Wing Chevrons */}
      <path
        d="M12 22L32 34L52 22L48 31L32 41L16 31L12 22Z"
        fill="var(--team-eagles)"
      />
      <path
        d="M18 36L32 45L46 36L42 44L32 51L22 44L18 36Z"
        fill="var(--team-eagles-soft)"
      />
      {/* Apex Wing Crest */}
      <path d="M26 17L32 11L38 17L32 23L26 17Z" fill="#F8FBFF" />
    </svg>
  );
}

interface TeamBadgeProps {
  team: TeamId;
  compact?: boolean;
  className?: string;
}

/**
 * Icon-first team badge: always renders distinctive symbol + text code alongside team hue.
 */
export function TeamBadge({ team, compact = false, className = '' }: TeamBadgeProps) {
  const isWolves = team === 'wolves';
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-display text-xs font-bold uppercase tracking-wider ${className}`}
      style={{
        borderColor: isWolves ? 'var(--team-wolves)' : 'var(--team-eagles)',
        backgroundColor: isWolves ? 'var(--team-wolves-bg)' : 'var(--team-eagles-bg)',
        color: 'var(--text-primary)',
      }}
    >
      {isWolves ? <WolfCrestIcon size={18} /> : <EagleCrestIcon size={18} />}
      <span>{compact ? (isWolves ? 'TEAM A' : 'TEAM B') : isWolves ? 'Team A' : 'Team B'}</span>
    </span>
  );
}
