import { z } from 'zod';
import { AvatarIdSchema } from './auth.js';

export const LeaderboardScopeSchema = z.enum(['weekly', 'all_time', 'friends']);

export const LeaderboardEntrySchema = z.object({
  rank: z.number().int().positive(),
  playerId: z.string(),
  displayName: z.string(),
  avatarId: AvatarIdSchema,
  favoriteTeam: z.enum(['wolves', 'eagles']),
  wins: z.number().int().nonnegative(),
  losses: z.number().int().nonnegative().default(0),
  matches: z.number().int().nonnegative().default(0),
  eliminations: z.number().int().nonnegative(),
  deaths: z.number().int().nonnegative().default(0),
  assists: z.number().int().nonnegative(),
  hits: z.number().int().nonnegative().default(0),
  shotsFired: z.number().int().nonnegative().default(0),
  damage: z.number().int().nonnegative().default(0),
  accuracy: z.number().min(0).max(100).default(0),
  objectiveScore: z.number().int().nonnegative(),
  score: z.number().int().nonnegative().default(0),
  rating: z.number().int().nonnegative(),
});

export type LeaderboardScope = z.infer<typeof LeaderboardScopeSchema>;
export type LeaderboardEntry = z.infer<typeof LeaderboardEntrySchema>;
