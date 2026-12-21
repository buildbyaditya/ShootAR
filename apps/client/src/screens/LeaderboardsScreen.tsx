import { useEffect, useState } from 'react';
import { Trophy } from 'lucide-react';
import type { LeaderboardEntry, LeaderboardScope } from '@wve/shared';
import { apiClient } from '../lib/api';
import { Card } from '../components/ui/Card';
import { NonPhotoAvatar } from '../components/icons/Avatars';
import { TeamBadge } from '../components/icons/TeamBadges';
import { audioManager } from '../audio/AudioManager';

export function LeaderboardsScreen() {
  const [scope, setScope] = useState<LeaderboardScope>('weekly');
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    void apiClient
      .getLeaderboards(scope)
      .then((res) => {
        if (active) setEntries(res.entries);
      })
      .catch(() => {
        if (active) setEntries([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [scope]);

  return (
    <div className="space-y-5">
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <Trophy className="h-6 w-6 text-amber-300" />
            <div>
              <h1 className="font-hero text-3xl font-bold leading-none text-white">LEADERBOARDS</h1>
            </div>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-3 gap-2">
          {(
            [
              ['weekly', 'Weekly'],
              ['all_time', 'All-Time'],
              ['friends', 'Friends Group'],
            ] as [LeaderboardScope, string][]
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={scope === id}
              onClick={() => {
                setScope(id);
                audioManager.playEvent('ui.tab_change');
              }}
              className={`min-h-[44px] rounded-xl border text-xs font-bold transition ${
                scope === id
                  ? 'border-cyan-300 bg-cyan-400/20 text-white'
                  : 'border-sky-300/20 bg-slate-950/60 text-slate-300'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </Card>

      <Card>
        {loading ? (
          <div className="py-8 text-center text-xs text-slate-400">Loading rankings...</div>
        ) : entries.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-400">
            No completed matches recorded in this bracket yet.
          </div>
        ) : (
          <div className="space-y-2.5">
            {entries.map((row) => (
              <div
                key={row.playerId}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-sky-300/20 bg-slate-950/75 p-3"
              >
                <div className="flex items-center gap-3">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 font-display text-sm font-bold text-amber-300 border border-amber-300/30">
                    #{row.rank}
                  </span>
                  <NonPhotoAvatar avatarId={row.avatarId} size={40} />
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-display text-sm font-bold text-white">
                        {row.displayName}
                      </span>
                      <TeamBadge team={row.favoriteTeam} compact />
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-300">
                      {row.wins}W-{row.losses ?? 0}L · {row.eliminations} Kills · {row.damage ?? 0} Dmg · {row.accuracy ?? 0}% Acc
                    </div>
                  </div>
                </div>
                <div className="text-right">
                  <div className="font-display text-base font-bold text-cyan-200 tabular-nums">
                    {row.rating}
                  </div>
                  <div className="text-[10px] font-semibold uppercase text-slate-400">Rating</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
