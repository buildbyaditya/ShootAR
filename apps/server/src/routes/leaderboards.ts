import type { FastifyInstance } from 'fastify';
import { LeaderboardScopeSchema, type LeaderboardEntry } from '@wve/shared';

const BASE = {
  losses: 2,
  matches: 10,
  deaths: 18,
  hits: 180,
  shotsFired: 360,
  damage: 4200,
  accuracy: 50,
  score: 8200,
};

const SEEDED_LEADERBOARDS: Record<'weekly' | 'all_time' | 'friends', LeaderboardEntry[]> = {
  weekly: [
    {
      ...BASE,
      rank: 1,
      playerId: 'seed-1',
      displayName: 'ApexStriker',
      avatarId: 'wolf-crest',
      favoriteTeam: 'wolves',
      wins: 9,
      eliminations: 68,
      assists: 24,
      objectiveScore: 1450,
      rating: 1840,
    },
    {
      ...BASE,
      rank: 2,
      playerId: 'seed-2',
      displayName: 'VortexAce',
      avatarId: 'eagle-crest',
      favoriteTeam: 'eagles',
      wins: 8,
      eliminations: 61,
      assists: 31,
      objectiveScore: 1520,
      rating: 1815,
    },
    {
      ...BASE,
      rank: 3,
      playerId: 'seed-3',
      displayName: 'AeroPulse',
      avatarId: 'aero-chevron',
      favoriteTeam: 'eagles',
      wins: 6,
      eliminations: 49,
      assists: 19,
      objectiveScore: 1120,
      rating: 1680,
    },
  ],
  all_time: [
    {
      ...BASE,
      rank: 1,
      playerId: 'seed-2',
      displayName: 'VortexAce',
      avatarId: 'eagle-crest',
      favoriteTeam: 'eagles',
      wins: 44,
      eliminations: 318,
      assists: 142,
      objectiveScore: 7850,
      rating: 2120,
    },
    {
      ...BASE,
      rank: 2,
      playerId: 'seed-1',
      displayName: 'ApexStriker',
      avatarId: 'wolf-crest',
      favoriteTeam: 'wolves',
      wins: 41,
      eliminations: 335,
      assists: 110,
      objectiveScore: 7420,
      rating: 2095,
    },
  ],
  friends: [
    {
      ...BASE,
      rank: 1,
      playerId: 'seed-1',
      displayName: 'ApexStriker',
      avatarId: 'wolf-crest',
      favoriteTeam: 'wolves',
      wins: 4,
      eliminations: 29,
      assists: 11,
      objectiveScore: 620,
      rating: 1640,
    },
    {
      ...BASE,
      rank: 2,
      playerId: 'seed-5',
      displayName: 'CobaltWing',
      avatarId: 'cobalt-spark',
      favoriteTeam: 'eagles',
      wins: 3,
      eliminations: 24,
      assists: 15,
      objectiveScore: 690,
      rating: 1610,
    },
  ],
};

export function registerLeaderboardRoutes(app: FastifyInstance): void {
  app.get<{ Querystring: { scope?: string } }>('/api/leaderboards', async (req, reply) => {
    const parsed = LeaderboardScopeSchema.safeParse(req.query.scope ?? 'weekly');
    const scope = parsed.success ? parsed.data : 'weekly';
    return reply.send({
      scope,
      entries: SEEDED_LEADERBOARDS[scope],
      updatedAt: new Date().toISOString(),
    });
  });
}
