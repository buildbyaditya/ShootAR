import type { AvatarId } from '@wve/shared';

interface AvatarIconProps {
  avatarId: AvatarId;
  size?: number;
  className?: string;
}

/**
 * Original non-photo vector sport avatars.
 * Privacy invariant: no user photos, no camera snapshots, no face embeddings.
 */
export function NonPhotoAvatar({ avatarId, size = 48, className = '' }: AvatarIconProps) {
  const isWolfFamily =
    avatarId === 'wolf-crest' ||
    avatarId === 'ember-hound' ||
    avatarId === 'claw-visor' ||
    avatarId === 'cinder-prism';

  const primary = isWolfFamily ? 'var(--team-wolves)' : 'var(--team-eagles)';
  const secondary = isWolfFamily ? 'var(--team-wolves-soft)' : 'var(--team-eagles-soft)';
  const bg = isWolfFamily ? 'var(--team-wolves-bg)' : 'var(--team-eagles-bg)';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <rect x="2" y="2" width="60" height="60" rx="16" fill="#0B192B" stroke={primary} strokeWidth="2.5" />
      <rect x="6" y="6" width="52" height="52" rx="12" fill={bg} />

      {avatarId === 'wolf-crest' && (
        <>
          <path d="M16 20L24 12L28 22H36L40 12L48 20L43 40L32 50L21 40L16 20Z" fill={primary} />
          <path d="M24 30L32 37L40 30" stroke="#07111C" strokeWidth="3.5" strokeLinecap="round" />
        </>
      )}

      {avatarId === 'ember-hound' && (
        <>
          <polygon points="32,12 50,32 32,52 14,32" fill={primary} />
          <path d="M23 26L32 20L41 26L32 44L23 26Z" fill="#07111C" />
          <circle cx="32" cy="29" r="4" fill={secondary} />
        </>
      )}

      {avatarId === 'claw-visor' && (
        <>
          <rect x="14" y="22" width="36" height="20" rx="10" fill={primary} />
          <path d="M22 18L26 46M32 16V48M42 18L38 46" stroke="#07111C" strokeWidth="3.5" strokeLinecap="round" />
        </>
      )}

      {avatarId === 'cinder-prism' && (
        <>
          <polygon points="32,10 52,46 12,46" fill={primary} />
          <polygon points="32,22 42,42 22,42" fill="#07111C" />
          <circle cx="32" cy="36" r="3.5" fill="#F8FBFF" />
        </>
      )}

      {avatarId === 'eagle-crest' && (
        <>
          <path d="M12 24L32 36L52 24L46 38L32 48L18 38L12 24Z" fill={primary} />
          <polygon points="32,12 40,22 32,28 24,22" fill="#F8FBFF" />
        </>
      )}

      {avatarId === 'aero-chevron' && (
        <>
          <path d="M14 26L32 14L50 26L46 33L32 23L18 33L14 26Z" fill={primary} />
          <path d="M14 40L32 28L50 40L46 47L32 37L18 47L14 40Z" fill={secondary} />
        </>
      )}

      {avatarId === 'glider-visor' && (
        <>
          <path d="M12 28C12 20 20 16 32 16C44 16 52 20 52 28L46 44H18L12 28Z" fill={primary} />
          <rect x="20" y="26" width="24" height="8" rx="4" fill="#07111C" />
          <circle cx="27" cy="30" r="2.2" fill="#F8FBFF" />
          <circle cx="37" cy="30" r="2.2" fill="#F8FBFF" />
        </>
      )}

      {avatarId === 'cobalt-spark' && (
        <>
          <polygon points="32,10 38,26 54,32 38,38 32,54 26,38 10,32 26,26" fill={primary} />
          <circle cx="32" cy="32" r="6" fill="#07111C" />
          <circle cx="32" cy="32" r="2.5" fill="#F8FBFF" />
        </>
      )}
    </svg>
  );
}
