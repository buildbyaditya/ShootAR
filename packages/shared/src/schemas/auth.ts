import { z } from 'zod';
import { NON_PHOTO_AVATARS } from '../constants.js';

export const AvatarIdSchema = z.enum(
  NON_PHOTO_AVATARS.map((a) => a.id) as [
    (typeof NON_PHOTO_AVATARS)[number]['id'],
    ...(typeof NON_PHOTO_AVATARS)[number]['id'][],
  ],
);

export const TeamPreferenceSchema = z.enum(['wolves', 'eagles', 'any']);

export const DisplayNameSchema = z
  .string()
  .trim()
  .min(2, 'Display name must be at least 2 characters')
  .max(24, 'Display name must be 24 characters or fewer')
  .regex(
    /^[a-zA-Z0-9 _-]+$/,
    'Use letters, numbers, spaces, underscores, or hyphens only',
  );

export const CreateSessionRequestSchema = z.object({
  displayName: DisplayNameSchema,
  avatarId: AvatarIdSchema,
  preferredTeam: TeamPreferenceSchema.default('any'),
  safetyBriefingAccepted: z.literal(true, {
    errorMap: () => ({
      message: 'You must complete the safety & privacy briefing before signing in.',
    }),
  }),
  safetyVersion: z.string().min(1).max(32).default('1.0.0'),
});

export const UpdateProfileRequestSchema = z.object({
  displayName: DisplayNameSchema.optional(),
  avatarId: AvatarIdSchema.optional(),
  preferredTeam: TeamPreferenceSchema.optional(),
});

export const PlayerProfileSchema = z.object({
  id: z.string().uuid(),
  displayName: DisplayNameSchema,
  avatarId: AvatarIdSchema,
  preferredTeam: TeamPreferenceSchema,
  safetyAcceptedAt: z.string().datetime(),
  safetyVersion: z.string(),
  createdAt: z.string().datetime(),
});

export const SessionResponseSchema = z.object({
  token: z.string().min(16),
  expiresAt: z.string().datetime(),
  profile: PlayerProfileSchema,
});

export type CreateSessionRequest = z.infer<typeof CreateSessionRequestSchema>;
export type UpdateProfileRequest = z.infer<typeof UpdateProfileRequestSchema>;
export type PlayerProfile = z.infer<typeof PlayerProfileSchema>;
export type SessionResponse = z.infer<typeof SessionResponseSchema>;
