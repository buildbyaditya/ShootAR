import {
  Camera,
  Crosshair,
  Flame,
  Gift,
  Link2,
  LogOut,
  Package,
  PlusCircle,
  Sliders,
  Trophy,
  Users,
  Zap,
} from 'lucide-react';
import { WEAPONS } from '@wve/shared';
import { useAuthStore } from '../store/useAuthStore';
import { useRoomStore } from '../store/useRoomStore';
import { BLASTER_SKINS, useProgressionStore } from '../store/useProgressionStore';
import { audioManager } from '../audio/AudioManager';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { NonPhotoAvatar } from '../components/icons/Avatars';
import { EagleCrestIcon, TeamBadge, WolfCrestIcon } from '../components/icons/TeamBadges';

interface HomeScreenProps {
  onNavigatePath: (path: string) => void;
}

export function HomeScreen({ onNavigatePath }: HomeScreenProps) {
  const { profile, signOut } = useAuthStore();
  const { lastCreatedRoom, lastCreatedInvite } = useRoomStore();
  const {
    xp,
    rank,
    level,
    bestWave,
    totalDronesDefeated,
    equippedWeapon,
    equippedSkinId,
    lootBoxes,
    lastDailyClaimDate,
    claimDailyReward,
  } = useProgressionStore();

  if (!profile) return null;

  const today = new Date().toISOString().slice(0, 10);
  const dailyAvailable = lastDailyClaimDate !== today;
  const totalBoxes =
    (lootBoxes.common ?? 0) +
    (lootBoxes.rare ?? 0) +
    (lootBoxes.epic ?? 0) +
    (lootBoxes.legendary ?? 0);
  const activeSkin = BLASTER_SKINS.find((s) => s.id === equippedSkinId) ?? BLASTER_SKINS[0]!;
  const xpPct = Math.min(100, ((xp % 500) / 500) * 100);

  const go = (path: string) => {
    void audioManager.unlockFromUserGesture();
    audioManager.playEvent('ui.click');
    onNavigatePath(path);
  };

  return (
    <div className="space-y-4">
      {/* Battle Royale Operator Banner & Rank Ribbon */}
      <Card accent="gold" className="!p-3.5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="relative">
              <NonPhotoAvatar avatarId={profile.avatarId} size={50} />
              <span className="absolute -bottom-1 -right-1 bg-amber-400 px-1.5 font-mono text-[10px] font-black text-slate-950">
                {level}
              </span>
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-hero text-2xl font-bold leading-none text-white">
                  {profile.displayName}
                </h1>
                <span
                  data-testid="home-rank-badge"
                  className="br-tag bg-amber-400/20 px-2 py-0.5 text-[11px] text-amber-300 border border-amber-400/50"
                >
                  <span>RANK #{rank}</span>
                </span>
                {profile.preferredTeam !== 'any' && (
                  <TeamBadge team={profile.preferredTeam} compact />
                )}
              </div>
              <div className="mt-1.5 flex items-center gap-2">
                <div className="h-1.5 w-28 overflow-hidden bg-slate-800">
                  <div
                    className="h-full bg-gradient-to-r from-amber-400 to-yellow-300"
                    style={{ width: `${xpPct}%` }}
                  />
                </div>
                <span className="font-mono text-[10px] font-bold text-slate-400">
                  {totalDronesDefeated} KILLS · W{bestWave || 1}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {dailyAvailable && (
              <Button
                variant="primary"
                onClick={() => {
                  void audioManager.unlockFromUserGesture();
                  if (claimDailyReward()) {
                    audioManager.playEvent('loot.rare_found');
                  }
                }}
                className="!min-h-[38px] !px-3 text-xs"
              >
                <Gift className="h-3.5 w-3.5" />
                <span>Drop</span>
              </Button>
            )}
            <button
              type="button"
              onClick={() => {
                signOut();
                onNavigatePath('/');
              }}
              aria-label="Sign Out"
              className="br-btn inline-flex h-9 w-9 items-center justify-center border border-slate-600/50 bg-slate-900/90 text-slate-300 hover:text-white"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </Card>

      {/* HERO BATTLE ROYALE DROP ZONE STAGE */}
      <Card accent="gold" className="relative overflow-hidden !p-0">
        {/* Top Diagonal Tactical Caution Bar */}
        <div className="br-hazard-bar flex items-center justify-between border-b border-amber-400/35 px-4 py-1.5">
          <span className="font-display text-[10px] font-bold uppercase tracking-[0.2em] text-amber-300">
            DROP ZONE · LIVE 360° AR
          </span>
          <span className="font-mono text-[10px] font-bold text-emerald-300">
            ● READY
          </span>
        </div>

        <div className="relative p-5">
          {/* Background Crest Watermark */}
          <div className="pointer-events-none absolute -right-4 top-2 flex -space-x-5 opacity-15">
            <WolfCrestIcon size={110} />
            <EagleCrestIcon size={110} />
          </div>

          <div className="relative z-10 flex flex-col gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="br-tag bg-orange-500/25 px-2.5 py-0.5 text-[10px] text-orange-300 border border-orange-400/40">
                  <span>SEASON 1</span>
                </span>
                <span className="br-tag bg-cyan-400/15 px-2.5 py-0.5 text-[10px] text-cyan-200 border border-cyan-400/40">
                  <span>{WEAPONS[equippedWeapon].name}</span>
                </span>
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{
                    backgroundColor: activeSkin.beamHex,
                    boxShadow: `0 0 10px ${activeSkin.beamHex}`,
                  }}
                />
              </div>

              <h2 className="mt-2 font-hero text-5xl font-bold leading-[0.9] tracking-wide text-white drop-shadow-[0_4px_16px_rgba(0,0,0,0.85)]">
                SOLO <span className="text-amber-400">BATTLE AR</span>
              </h2>
            </div>

            {/* Primary Giant Battle Royale Gold DEPLOY Trigger + No-Cam Sim */}
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <Button
                variant="primary"
                onClick={() => go('/arena/solo')}
                className="sm:col-span-2 !min-h-[56px] !text-lg tracking-widest"
              >
                <Zap className="h-5 w-5 fill-slate-950" />
                <span>DEPLOY · PLAY AR</span>
              </Button>
              <Button
                variant="secondary"
                onClick={() => go('/arena/solo?tabletop=1')}
                className="!min-h-[56px]"
              >
                <span>NO-CAM SIM</span>
              </Button>
            </div>
          </div>
        </div>
      </Card>

      {/* SQUAD PARTY & ARMORY TACTICAL CARDS */}
      <div className="grid grid-cols-2 gap-3">
        <Card accent="wolves" className="flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <div>
              <div className="font-mono text-[10px] font-bold uppercase text-orange-300">
                1v1 · 2v2 · 4v4 · 8v8
              </div>
              <h2 className="font-hero text-2xl font-bold leading-tight text-white">
                TEAM ARENA
              </h2>
            </div>
            <Users className="h-5 w-5 text-orange-400" />
          </div>
          <div className="space-y-1.5">
            <div className="grid grid-cols-2 gap-1.5">
              <Button variant="wolves" onClick={() => go('/create-room')} className="!min-h-[42px] !px-2 text-xs">
                <PlusCircle className="h-3.5 w-3.5" />
                <span>Host</span>
              </Button>
              <Button variant="secondary" onClick={() => go('/join')} className="!min-h-[42px] !px-2 text-xs">
                <Link2 className="h-3.5 w-3.5" />
                <span>Join</span>
              </Button>
            </div>
            <Button
              variant="secondary"
              fullWidth
              onClick={() => go('/manage-rooms')}
              className="!min-h-[36px] text-[11px]"
              data-testid="home-manage-rooms-btn"
            >
              <Sliders className="h-3.5 w-3.5 text-amber-300" />
              <span>Manage Rooms</span>
            </Button>
          </div>
        </Card>

        <Card accent="eagles" className="flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <div>
              <div className="font-mono text-[10px] font-bold uppercase text-cyan-300">
                SKINS & CRATES
              </div>
              <h2 className="font-hero text-2xl font-bold leading-tight text-white">ARMORY</h2>
            </div>
            {totalBoxes > 0 ? (
              <span className="br-tag bg-amber-400 px-2 py-0.5 text-[10px] text-slate-950">
                <span>{totalBoxes} NEW</span>
              </span>
            ) : (
              <Package className="h-5 w-5 text-cyan-300" />
            )}
          </div>
          <Button variant="eagles" fullWidth onClick={() => go('/loadout')} className="!min-h-[42px] text-xs">
            <Package className="h-3.5 w-3.5" />
            <span>Open Vault</span>
          </Button>
        </Card>
      </div>

      {/* ARENA DROP SELECTOR STRIP */}
      <div className="grid grid-cols-3 gap-2.5">
        <button
          type="button"
          onClick={() => go('/arena/shooting')}
          className="hud-panel group flex flex-col items-center justify-center gap-1.5 p-3.5 text-center transition hover:border-orange-400/80"
        >
          <Crosshair className="h-5 w-5 text-orange-400 transition group-hover:scale-110" />
          <span className="font-display text-xs font-bold uppercase tracking-wider text-white">
            Shooting
          </span>
        </button>

        <button
          type="button"
          onClick={() => go('/arena/battle-royale')}
          className="hud-panel group flex flex-col items-center justify-center gap-1.5 p-3.5 text-center transition hover:border-amber-400/80"
        >
          <Flame className="h-5 w-5 text-amber-400 transition group-hover:scale-110" />
          <span className="font-display text-xs font-bold uppercase tracking-wider text-white">
            Royale
          </span>
        </button>

        <button
          type="button"
          onClick={() => go('/arena/ar-camera')}
          className="hud-panel group flex flex-col items-center justify-center gap-1.5 p-3.5 text-center transition hover:border-cyan-400/80"
        >
          <Camera className="h-5 w-5 text-cyan-300 transition group-hover:scale-110" />
          <span className="font-display text-xs font-bold uppercase tracking-wider text-white">
            AR Cam
          </span>
        </button>
      </div>

      {lastCreatedRoom && (
        <Card accent="safe" className="flex flex-wrap items-center justify-between gap-2 !py-3">
          <div>
            <div className="font-mono text-[11px] font-bold text-emerald-300">
              ACTIVE ROOM · {lastCreatedRoom.code}
            </div>
            <div className="font-display text-sm font-bold uppercase text-white">
              {lastCreatedRoom.roomName}
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <Button
              variant="secondary"
              onClick={() => go('/manage-rooms')}
              className="!min-h-[40px] !px-3 text-xs"
            >
              Manage
            </Button>
            <Button
              variant="primary"
              onClick={() =>
                go(
                  `/room/${encodeURIComponent(
                    lastCreatedInvite?.token ?? lastCreatedRoom.id,
                  )}`,
                )
              }
              className="!min-h-[40px] !px-3 text-xs"
            >
              Lobby
            </Button>
          </div>
        </Card>
      )}

      {/* Ranks & Gear Footer Row */}
      <div className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={() => go('/leaderboards')}
          className="hud-panel flex items-center justify-center gap-2 p-3 font-display text-xs font-bold uppercase tracking-wider text-white hover:border-amber-400/75"
        >
          <Trophy className="h-4 w-4 text-amber-400" />
          <span>Leaderboard #{rank}</span>
        </button>

        <button
          type="button"
          onClick={() => go('/settings')}
          className="hud-panel flex items-center justify-center gap-2 p-3 font-display text-xs font-bold uppercase tracking-wider text-white hover:border-cyan-400/75"
        >
          <Sliders className="h-4 w-4 text-cyan-300" />
          <span>Settings</span>
        </button>
      </div>
    </div>
  );
}
