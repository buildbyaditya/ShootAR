import {
  getLeaderboardEntriesEdge,
  jsonResponse,
  type PagesEnv,
  type StoredLeaderboardRow,
} from '../_lib/edge';

const FALLBACK_SEEDED: Omit<StoredLeaderboardRow, 'updatedAt'>[] = [
  {
    playerId: 'seed-1',
    displayName: 'ApexStriker',
    avatarId: 'wolf-crest',
    favoriteTeam: 'wolves',
    wins: 9,
    losses: 2,
    matches: 11,
    eliminations: 68,
    deaths: 18,
    assists: 24,
    hits: 215,
    shotsFired: 410,
    damage: 4820,
    accuracy: 52,
    objectiveScore: 1450,
    score: 9420,
    rating: 1740,
  },
  {
    playerId: 'seed-2',
    displayName: 'VortexAce',
    avatarId: 'eagle-crest',
    favoriteTeam: 'eagles',
    wins: 8,
    losses: 3,
    matches: 11,
    eliminations: 61,
    deaths: 21,
    assists: 31,
    hits: 192,
    shotsFired: 390,
    damage: 4290,
    accuracy: 49,
    objectiveScore: 1520,
    score: 8810,
    rating: 1715,
  },
];

export const onRequestGet = async (context: { request: Request; env: PagesEnv }) => {
  const url = new URL(context.request.url);
  const rawScope = url.searchParams.get('scope');
  const scope = rawScope === 'all_time' || rawScope === 'friends' ? rawScope : 'weekly';

  const recorded = await getLeaderboardEntriesEdge(context.env);
  const combined =
    recorded.length > 0
      ? recorded
      : FALLBACK_SEEDED.map((row) => ({ ...row, updatedAt: new Date().toISOString() }));

  const entries = combined.slice(0, 50).map((row, idx) => ({
    rank: idx + 1,
    playerId: row.playerId,
    displayName: row.displayName,
    avatarId: row.avatarId,
    favoriteTeam: row.favoriteTeam,
    wins: row.wins,
    losses: row.losses,
    matches: row.matches,
    eliminations: row.eliminations,
    deaths: row.deaths,
    assists: row.assists,
    hits: row.hits,
    shotsFired: row.shotsFired,
    damage: row.damage,
    accuracy: row.accuracy,
    objectiveScore: row.objectiveScore,
    score: row.score,
    rating: row.rating,
  }));

  return jsonResponse({
    scope,
    entries,
    authoritative: true,
    updatedAt: new Date().toISOString(),
  });
};

// Reject any browser attempt to forge leaderboard scores directly!
export const onRequestPost = async () =>
  jsonResponse(
    {
      error: 'FORBIDDEN_CLIENT_SCORE',
      message: 'Leaderboard scores are updated exclusively from server-authoritative match completions.',
    },
    403,
  );
