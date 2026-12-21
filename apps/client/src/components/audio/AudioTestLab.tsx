import { useState } from 'react';
import { Music, Play, ShieldAlert, Square, Volume2 } from 'lucide-react';
import { ALL_WEAPON_IDS, WEAPONS, type WeaponId } from '@wve/shared';
import { audioManager } from '../../audio/AudioManager';
import { useAudioCueStore } from '../../store/useAudioCueStore';
import { Card } from '../ui/Card';

const WEAPON_LAB: Array<{ id: WeaponId; label: string }> = ALL_WEAPON_IDS.map((id) => ({
  id,
  label: WEAPONS[id].name,
}));

export function AudioTestLab() {
  const unlocked = useAudioCueStore((s) => s.unlocked);
  const activeMusic = useAudioCueStore((s) => s.activeMusicState);
  const [selectedWeapon, setSelectedWeapon] = useState<WeaponId>('pulse_carbine');

  const ensureAudio = async () => {
    await audioManager.unlockFromUserGesture();
    await audioManager.loadManifest();
  };

  const trigger = async (fn: () => void) => {
    await ensureAudio();
    fn();
  };

  return (
    <Card className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-base font-bold text-cyan-200">
            Interactive Sci-Fi Audio Lab (174 Assets)
          </h2>
          <p className="text-xs text-slate-300">
            Audition weapon personalities, reload stages, motifs, announcer voice, adaptive music, and Safety Pause ducking.
          </p>
        </div>
        <span
          className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${
            unlocked
              ? 'border border-emerald-400/50 bg-emerald-500/15 text-emerald-200'
              : 'border border-amber-300/50 bg-amber-400/15 text-amber-200'
          }`}
        >
          {unlocked ? 'Web Audio Ready' : 'Tap any cue to unlock'}
        </span>
      </div>

      {/* Weapon Selector */}
      <div>
        <div className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
          Weapon Sound Families
        </div>
        <div className="flex flex-wrap gap-1.5">
          {WEAPON_LAB.map((w) => (
            <button
              key={w.id}
              type="button"
              onClick={() => {
                setSelectedWeapon(w.id);
                void trigger(() => audioManager.playLocalWeaponFire(w.id));
              }}
              className={`min-h-[38px] rounded-lg border px-2.5 text-xs font-bold transition ${
                selectedWeapon === w.id
                  ? 'border-cyan-300 bg-cyan-400/20 text-white'
                  : 'border-sky-300/25 bg-slate-950/70 text-slate-300'
              }`}
            >
              {w.label}
            </button>
          ))}
        </div>

        <div className="mt-2 grid grid-cols-2 gap-1.5 sm:grid-cols-4">
          <button
            type="button"
            onClick={() => void trigger(() => audioManager.playLocalWeaponFire(selectedWeapon))}
            className="min-h-[40px] rounded-xl border border-sky-300/30 bg-slate-900 px-2.5 text-xs font-semibold text-white hover:border-cyan-300"
          >
            Fire (Local)
          </button>
          <button
            type="button"
            onClick={() =>
              void trigger(() => {
                audioManager.playEvent('weapon.reload_start', { weaponId: selectedWeapon });
                setTimeout(() => audioManager.playEvent('weapon.reload_eject'), 260);
                setTimeout(() => audioManager.playEvent('weapon.reload_insert'), 520);
                setTimeout(() => audioManager.playEvent('weapon.reload_charge'), 760);
                setTimeout(
                  () =>
                    audioManager.playEvent('weapon.reload_complete', {
                      weaponId: selectedWeapon,
                    }),
                  1400,
                );
              })
            }
            className="min-h-[40px] rounded-xl border border-sky-300/30 bg-slate-900 px-2.5 text-xs font-semibold text-white hover:border-cyan-300"
          >
            Full Reload Cycle
          </button>
          <button
            type="button"
            onClick={() =>
              void trigger(() => audioManager.playEvent('weapon.empty', { weaponId: selectedWeapon }))
            }
            className="min-h-[40px] rounded-xl border border-sky-300/30 bg-slate-900 px-2.5 text-xs font-semibold text-white hover:border-cyan-300"
          >
            Empty Cell
          </button>
          <button
            type="button"
            onClick={() =>
              void trigger(() =>
                audioManager.playServerConfirmed('weapon.hit_confirm.ranger_dmr'),
              )
            }
            className="min-h-[40px] rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-2.5 text-xs font-semibold text-emerald-100"
          >
            Hit Confirm (Server)
          </button>
        </div>
      </div>

      {/* Abilities, Status, Loot, Motifs & Announcer */}
      <div>
        <div className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
          Abilities, Status, Motifs & Announcer
        </div>
        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
          <button
            type="button"
            onClick={() =>
              void trigger(() => {
                audioManager.playEvent('ability.proximity_pulse');
                setTimeout(
                  () => audioManager.playServerConfirmed('ability.proximity_pulse_hit'),
                  280,
                );
              })
            }
            className="min-h-[40px] rounded-xl border border-sky-300/25 bg-slate-950/75 px-2.5 text-xs font-semibold text-slate-100"
          >
            Proximity Pulse Tag
          </button>
          <button
            type="button"
            onClick={() =>
              void trigger(() => {
                audioManager.playEvent('heal.start');
                setTimeout(() => audioManager.playEvent('heal.complete'), 420);
              })
            }
            className="min-h-[40px] rounded-xl border border-sky-300/25 bg-slate-950/75 px-2.5 text-xs font-semibold text-slate-100"
          >
            Medkit Heal
          </button>
          <button
            type="button"
            onClick={() => void trigger(() => audioManager.playEvent('shield.break'))}
            className="min-h-[40px] rounded-xl border border-sky-300/25 bg-slate-950/75 px-2.5 text-xs font-semibold text-slate-100"
          >
            Shield Break
          </button>
          <button
            type="button"
            onClick={() =>
              void trigger(() => audioManager.playServerConfirmed('checkpoint.captured.wolves'))
            }
            className="min-h-[40px] rounded-xl border border-[var(--team-wolves)] bg-[var(--team-wolves-bg)] px-2.5 text-xs font-bold text-white"
          >
            Wolves Motif
          </button>
          <button
            type="button"
            onClick={() =>
              void trigger(() => audioManager.playServerConfirmed('checkpoint.captured.eagles'))
            }
            className="min-h-[40px] rounded-xl border border-[var(--team-eagles)] bg-[var(--team-eagles-bg)] px-2.5 text-xs font-bold text-white"
          >
            Eagles Motif
          </button>
          <button
            type="button"
            onClick={() => void trigger(() => audioManager.playEvent('loot.rare_found'))}
            className="min-h-[40px] rounded-xl border border-sky-300/25 bg-slate-950/75 px-2.5 text-xs font-semibold text-slate-100"
          >
            Rare Loot Shimmer
          </button>
          <button
            type="button"
            onClick={() =>
              void trigger(() => audioManager.playServerConfirmed('vo.wolves_lead'))
            }
            className="inline-flex min-h-[40px] items-center justify-center gap-1 rounded-xl border border-cyan-300/35 bg-cyan-400/10 px-2.5 text-xs font-semibold text-cyan-100"
          >
            <Volume2 className="h-3.5 w-3.5" /> VO: Wolves Lead
          </button>
          <button
            type="button"
            onClick={() =>
              void trigger(() => audioManager.playServerConfirmed('vo.opponent_deactivated'))
            }
            className="inline-flex min-h-[40px] items-center justify-center gap-1 rounded-xl border border-cyan-300/35 bg-cyan-400/10 px-2.5 text-xs font-semibold text-cyan-100"
          >
            <Volume2 className="h-3.5 w-3.5" /> VO: Deactivated
          </button>
          <button
            type="button"
            onClick={() =>
              void trigger(() => audioManager.playEvent('system.boundary_warning'))
            }
            className="inline-flex min-h-[40px] items-center justify-center gap-1 rounded-xl border border-amber-300/60 bg-amber-400/15 px-2.5 text-xs font-bold text-amber-200"
          >
            <ShieldAlert className="h-3.5 w-3.5" /> Boundary Alert
          </button>
        </div>
      </div>

      {/* Adaptive Music State Tester */}
      <div>
        <div className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
          <Music className="h-3.5 w-3.5 text-cyan-300" /> Adaptive Music Loop State
        </div>
        <div className="flex flex-wrap gap-1.5">
          {(['lobby', 'calibration', 'match_active', 'contested', 'overtime'] as const).map(
            (st) => (
              <button
                key={st}
                type="button"
                onClick={() => void trigger(() => audioManager.setMusicState(st))}
                className={`inline-flex min-h-[38px] items-center gap-1 rounded-lg border px-2.5 text-xs font-semibold ${
                  activeMusic === st
                    ? 'border-cyan-300 bg-cyan-400/20 text-white'
                    : 'border-sky-300/25 bg-slate-950/70 text-slate-300'
                }`}
              >
                <Play className="h-3 w-3" /> {st.replace('_', ' ')}
              </button>
            ),
          )}
          <button
            type="button"
            onClick={() => audioManager.setMusicState('none')}
            className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-slate-500/60 bg-slate-900 px-2.5 text-xs font-semibold text-slate-200"
          >
            <Square className="h-3 w-3" /> Stop Music
          </button>
        </div>
      </div>
    </Card>
  );
}
