import { Home, RotateCcw, Trophy } from 'lucide-react';
import { useMatchResultsStore } from '../store/useMatchResultsStore';
import { useProgressionStore } from '../store/useProgressionStore';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { TeamBadge } from '../components/icons/TeamBadges';

interface ResultsScreenProps {
  onNavigatePath: (path: string) => void;
}

export function ResultsScreen({ onNavigatePath }: ResultsScreenProps) {
  const { lastResults, lightWarsRewards } = useMatchResultsStore();
  const { rank, level } = useProgressionStore();

  if (!lastResults) {
    return (
      <Card className="space-y-4 py-8 text-center">
        <Trophy className="mx-auto h-10 w-10 text-amber-400" />
        <h1 className="font-hero text-4xl font-bold leading-none text-white">NO RECENT MATCH</h1>
        <div className="flex justify-center gap-2">
          <Button variant="primary" onClick={() => onNavigatePath('/create-room')}>
            Host Team Match
          </Button>
          <Button variant="secondary" onClick={() => onNavigatePath('/')}>
            Home
          </Button>
        </div>
      </Card>
    );
  }

  const rematchPath =
    lastResults.mode === 'battle_royale'
      ? '/arena/battle-royale'
      : lastResults.mode === 'ar_camera'
        ? '/arena/ar-camera'
        : lastResults.mode === 'solo'
          ? '/arena/solo'
          : '/arena/shooting';

  const isFfa = lastResults.matchMode === 'FREE_FOR_ALL';
  const sortedPlayers = [...lastResults.players].sort(
    (a, b) =>
      (b.points ?? 0) - (a.points ?? 0) ||
      b.eliminations - a.eliminations ||
      (b.damageDealt ?? 0) - (a.damageDealt ?? 0) ||
      (b.score ?? 0) - (a.score ?? 0),
  );
  const ffaWinnerName =
    lastResults.winnerDisplayName ?? sortedPlayers[0]?.displayName ?? 'CHAMPION';
  const missionLabel =
    lastResults.missionType === 'points_target'
      ? `MISSION COMPLETE · ${lastResults.missionTarget ?? ''} PTS`
      : lastResults.missionType === 'headshot_bounty'
        ? `MISSION COMPLETE · ${lastResults.missionTarget ?? ''} HEADSHOTS`
        : lastResults.endedReason === 'mission_completed'
          ? `MILESTONE COMPLETED · ${lastResults.missionTarget ?? ''} KILLS`
          : 'SHOOTAR · MATCH COMPLETE';

  return (
    <div className="space-y-4">
      <Card accent="gold" className="overflow-hidden !p-0 text-center">
        <div className="br-hazard-bar py-1.5 font-display text-[10px] font-bold uppercase tracking-[0.22em] text-amber-300">
          {missionLabel}
        </div>
        <div className="p-5">
          <h1 className="font-hero text-5xl font-bold leading-none text-white" data-testid="results-winner-heading">
            {isFfa ? (
              <span className="text-amber-400">{ffaWinnerName} WINS</span>
            ) : lightWarsRewards?.bossDefeated ? (
              <span className="text-amber-400">VICTORY ROYALE</span>
            ) : lastResults.winningTeam === 'wolves' ? (
              <span className="text-orange-400">SQUAD A WINS</span>
            ) : lastResults.winningTeam === 'eagles' ? (
              <span className="text-cyan-300">SQUAD B WINS</span>
            ) : (
              'MATCH DRAW'
            )}
          </h1>
          {!isFfa && (
            <div className="mt-3 flex items-center justify-center gap-4">
              <div className="flex items-center gap-2">
                <TeamBadge team="wolves" compact />
                <span className="font-hero text-4xl font-bold text-white" data-testid="results-team-a-score">
                  {lastResults.wolvesScore}
                </span>
              </div>
              <span className="font-display text-xs font-bold text-slate-500">VS</span>
              <div className="flex items-center gap-2">
                <span className="font-hero text-4xl font-bold text-white" data-testid="results-team-b-score">
                  {lastResults.eaglesScore}
                </span>
                <TeamBadge team="eagles" compact />
              </div>
            </div>
          )}
        </div>
      </Card>

      {lightWarsRewards && (
        <Card accent="eagles" className="space-y-3" data-testid="results-rewards-card">
          <div className="flex items-center justify-between">
            <h2 className="font-hero text-2xl font-bold leading-none text-white">XP & RANK</h2>
            <span className="br-tag border border-amber-400/50 bg-amber-400/20 px-2 py-0.5 text-[11px] text-amber-300">
              <span>
                RANK #{rank} · LVL {level}
              </span>
            </span>
          </div>
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="border border-white/10 bg-black/50 p-2.5">
              <div className="font-mono text-[10px] text-slate-400">XP</div>
              <div className="font-hero text-3xl font-bold leading-none text-amber-300">
                +{lightWarsRewards.xpEarned}
              </div>
            </div>
            <div className="border border-white/10 bg-black/50 p-2.5">
              <div className="font-mono text-[10px] text-slate-400">PLAYERS</div>
              <div className="font-hero text-3xl font-bold leading-none text-cyan-300">
                {lastResults.players.length}
              </div>
            </div>
            <div className="border border-white/10 bg-black/50 p-2.5">
              <div className="font-mono text-[10px] text-slate-400">LEADERBOARD</div>
              <div className="font-display text-xs font-bold uppercase text-emerald-300 pt-1">
                SYNCED
              </div>
            </div>
          </div>
        </Card>
      )}

      {/* AUTHORITATIVE PER-PLAYER SCOREBOARD (Kills, Deaths, Hits, Damage, Accuracy, Score) */}
      <Card>
        <h2 className="font-hero text-2xl font-bold leading-none text-white">PLAYER STATS</h2>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-white/10 font-mono text-[10px] uppercase text-slate-400">
                <th className="py-2 pr-2">Player</th>
                {!isFfa && <th className="px-2 py-2">Squad</th>}
                <th className="px-2 py-2 text-right">Kills</th>
                <th className="px-2 py-2 text-right">HS</th>
                <th className="px-2 py-2 text-right">Deaths</th>
                <th className="px-2 py-2 text-right">Damage</th>
                <th className="py-2 pl-2 text-right">Points</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5 font-mono">
              {sortedPlayers.map((p) => (
                <tr key={p.playerId} className="text-slate-100">
                  <td className="py-2 pr-2 font-sans font-bold text-white">{p.displayName}</td>
                  {!isFfa && (
                    <td className="px-2 py-2">
                      <TeamBadge team={p.team} compact />
                    </td>
                  )}
                  <td className="px-2 py-2 text-right font-bold text-emerald-300">
                    {p.eliminations}
                  </td>
                  <td className="px-2 py-2 text-right font-bold text-rose-400">
                    {p.headshots ?? 0}
                  </td>
                  <td className="px-2 py-2 text-right text-slate-300">{p.deaths ?? 0}</td>
                  <td className="px-2 py-2 text-right text-amber-200">{p.damageDealt ?? 0}</td>
                  <td className="py-2 pl-2 text-right font-bold text-amber-300">
                    {p.points ?? p.score ?? p.eliminations * 100}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="grid grid-cols-3 gap-2">
        <Button variant="primary" onClick={() => onNavigatePath('/leaderboards')}>
          <Trophy className="h-4 w-4" />
          <span>Leaderboard</span>
        </Button>
        <Button variant="secondary" onClick={() => onNavigatePath(rematchPath)}>
          <RotateCcw className="h-4 w-4" />
          <span>Play Again</span>
        </Button>
        <Button variant="ghost" onClick={() => onNavigatePath('/')}>
          <Home className="h-4 w-4" />
          <span>Exit</span>
        </Button>
      </div>
    </div>
  );
}
