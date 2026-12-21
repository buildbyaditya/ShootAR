import { useState } from 'react';
import { Check, ChevronDown, ChevronUp, Gift, Lock, Package, Play, Sparkles, Trophy, Zap } from 'lucide-react';
import {
  ALL_WEAPON_IDS,
  getSkinsForWeapon,
  WEAPONS,
  WEAPON_UNLOCK_POINTS,
  type WeaponId,
  type WeaponSkinTier,
} from '@wve/shared';
import {
  BLASTER_SKINS,
  useProgressionStore,
  type LootBoxRarity,
  type LootBoxReward,
} from '../store/useProgressionStore';
import { audioManager } from '../audio/AudioManager';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';

interface LoadoutLootScreenProps {
  onNavigatePath: (path: string) => void;
}

const RARITY_STYLES: Record<
  LootBoxRarity,
  { label: string; border: string; badge: string; glow: string }
> = {
  common: {
    label: 'Common',
    border: 'border-slate-500/60',
    badge: 'bg-slate-600/35 text-slate-200',
    glow: 'rgba(148,163,184,0.2)',
  },
  rare: {
    label: 'Rare',
    border: 'border-cyan-400/70',
    badge: 'bg-cyan-400/20 text-cyan-200',
    glow: 'rgba(0,229,255,0.28)',
  },
  epic: {
    label: 'Epic',
    border: 'border-purple-400/75',
    badge: 'bg-purple-500/25 text-purple-200',
    glow: 'rgba(168,85,247,0.34)',
  },
  legendary: {
    label: 'Legendary',
    border: 'border-amber-400/85',
    badge: 'bg-amber-400/25 text-amber-200',
    glow: 'rgba(255,184,0,0.4)',
  },
};

const ALL_WEAPONS = ALL_WEAPON_IDS;

const SKIN_TIER_BADGE: Record<WeaponSkinTier, string> = {
  1: 'border-slate-500/60 bg-slate-700/40 text-slate-200',
  2: 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200',
  3: 'border-cyan-400/70 bg-cyan-500/20 text-cyan-200',
  4: 'border-amber-400/85 bg-amber-400/25 text-amber-200',
};

export function LoadoutLootScreen({ onNavigatePath }: LoadoutLootScreenProps) {
  const {
    xp,
    points,
    totalKills,
    totalHeadshots,
    level,
    rank,
    equippedWeapon,
    equippedSkinId,
    unlockedSkinIds,
    lootBoxes,
    lastDailyClaimDate,
    setEquippedWeapon,
    getEquippedWeaponSkinId,
    isWeaponSkinUnlocked,
    unlockAndEquipWeaponSkin,
    setEquippedSkin,
    claimDailyReward,
    openLootBox,
  } = useProgressionStore();

  const [lastReward, setLastReward] = useState<LootBoxReward | null>(null);
  const [dailyNotice, setDailyNotice] = useState<string | null>(null);
  const [expandedWeapon, setExpandedWeapon] = useState<WeaponId | null>('ak47');

  const today = new Date().toISOString().slice(0, 10);
  const dailyAvailable = lastDailyClaimDate !== today;
  const xpProgressPct = Math.min(100, ((xp % 500) / 500) * 100);

  const handleDailyClaim = () => {
    void audioManager.unlockFromUserGesture();
    if (claimDailyReward()) {
      audioManager.playEvent('loot.rare_found');
      setDailyNotice('+200 XP · 1 RARE CRATE');
    }
  };

  const handleOpenBox = (rarity: LootBoxRarity) => {
    void audioManager.unlockFromUserGesture();
    const reward = openLootBox(rarity);
    if (reward) {
      audioManager.playEvent(rarity === 'common' ? 'loot.pickup' : 'loot.rare_found');
      setLastReward(reward);
    }
  };

  return (
    <div className="space-y-4" data-testid="loadout-screen">
      {/* Armory Header */}
      <Card accent="gold" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="br-tag bg-amber-400/20 px-2 py-0.5 text-[11px] text-amber-300 border border-amber-400/50">
                <span>RANK #{rank}</span>
              </span>
              <span className="br-tag bg-cyan-400/15 px-2 py-0.5 text-[11px] text-cyan-200 border border-cyan-400/40">
                <span>LVL {level}</span>
              </span>
            </div>
            <h1 className="mt-1.5 font-hero text-4xl font-bold leading-none text-white">
              ARMORY <span className="text-amber-400">&amp; CRATES</span>
            </h1>
            <div className="mt-1 font-mono text-[11px] text-amber-300" data-testid="armory-points-summary">
              {points} PTS · {totalKills} KILLS · {totalHeadshots} HEADSHOTS · {xp} XP
            </div>
          </div>

          <div className="flex gap-2">
            <Button
              variant={dailyAvailable ? 'primary' : 'secondary'}
              disabled={!dailyAvailable}
              onClick={handleDailyClaim}
              data-testid="claim-daily-reward-btn"
              className="!min-h-[42px] text-xs"
            >
              <Gift className="h-4 w-4" />
              <span>{dailyAvailable ? 'Daily Drop' : 'Claimed'}</span>
            </Button>
            <Button
              variant="wolves"
              onClick={() => onNavigatePath('/arena/solo')}
              className="!min-h-[42px] text-xs"
            >
              <Play className="h-4 w-4" />
              <span>Deploy</span>
            </Button>
          </div>
        </div>

        <div className="h-1.5 w-full overflow-hidden bg-slate-800">
          <div
            className="h-full bg-gradient-to-r from-amber-400 to-yellow-300 transition-all"
            style={{ width: `${xpProgressPct}%` }}
          />
        </div>

        {dailyNotice && (
          <div
            role="status"
            className="border-l-2 border-emerald-400 bg-emerald-500/15 px-3 py-1.5 font-mono text-xs font-bold text-emerald-200"
          >
            {dailyNotice}
          </div>
        )}
      </Card>

      {/* 4-Tier Supply Crates */}
      <Card className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-hero text-2xl font-bold leading-none text-white">
            SUPPLY <span className="text-amber-400">CRATES</span>
          </h2>
          <Package className="h-5 w-5 text-amber-400" />
        </div>

        {lastReward && (
          <div
            role="status"
            data-testid="lootbox-reward-banner"
            className="flex items-center justify-between gap-2 border border-amber-400/75 bg-amber-400/15 px-3.5 py-2.5"
          >
            <div className="flex items-center gap-2.5">
              <Trophy className="h-5 w-5 shrink-0 text-amber-300" />
              <div>
                <div className="font-mono text-[10px] font-bold uppercase text-amber-300">
                  {lastReward.rarity} UNLOCKED
                </div>
                <div className="font-display text-sm font-bold text-white">
                  {lastReward.bonusLabel}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setLastReward(null)}
              className="font-display text-xs font-bold uppercase text-amber-300"
            >
              OK
            </button>
          </div>
        )}

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {(['common', 'rare', 'epic', 'legendary'] as LootBoxRarity[]).map((rarity) => {
            const count = lootBoxes[rarity] ?? 0;
            const style = RARITY_STYLES[rarity];
            return (
              <div
                key={rarity}
                style={{ boxShadow: count > 0 ? `0 0 18px ${style.glow}` : undefined }}
                className={`flex flex-col justify-between border bg-black/55 p-3 ${style.border}`}
              >
                <div>
                  <span className={`br-tag px-2 py-0.5 text-[10px] ${style.badge}`}>
                    <span>{style.label}</span>
                  </span>
                  <div className="mt-2 font-hero text-3xl font-bold leading-none text-white">
                    ×{count}
                  </div>
                </div>
                <Button
                  variant={count > 0 ? 'primary' : 'ghost'}
                  fullWidth
                  disabled={count <= 0}
                  onClick={() => handleOpenBox(rarity)}
                  data-testid={`open-lootbox-${rarity}`}
                  className="mt-3 !min-h-[36px] !py-1 text-xs"
                >
                  {count > 0 ? 'Open' : 'Empty'}
                </Button>
              </div>
            );
          })}
        </div>
      </Card>

      {/* Points-Based Weapon Unlock Progression + Grouped Tier 1-4 Skin Selector */}
      <Card className="space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-hero text-2xl font-bold leading-none text-white">
              ARSENAL <span className="text-cyan-300">&amp; WEAPON SKINS</span>
            </h2>
            <p className="mt-0.5 font-mono text-[10px] text-slate-400">
              Starter Pistol 0 PTS → SMG → AR-15 → Shotgun → AK-47 → SCAR-H → Marksman → Sniper · Duplicate models grouped as Tier 1–4 Skins
            </p>
          </div>
          <Zap className="h-5 w-5 text-cyan-300" />
        </div>

        <div className="space-y-2.5">
          {ALL_WEAPONS.map((wId) => {
            const spec = WEAPONS[wId];
            const requiredPts = WEAPON_UNLOCK_POINTS[wId] ?? 0;
            const unlocked = points >= requiredPts;
            const active = unlocked && equippedWeapon === wId;
            const pct = requiredPts > 0 ? Math.min(100, Math.round((points / requiredPts) * 100)) : 100;
            const skins = getSkinsForWeapon(wId);
            const activeSkinId = getEquippedWeaponSkinId(wId);
            const activeSkinObj = skins.find((s) => s.id === activeSkinId) ?? skins[0];
            const hasMultipleSkins = skins.length > 1;
            const isExpanded = expandedWeapon === wId;

            return (
              <div
                key={wId}
                className={`border transition ${
                  active
                    ? 'border-amber-400 bg-amber-400/10'
                    : unlocked
                      ? 'border-slate-700/80 bg-black/50'
                      : 'border-slate-800/80 bg-black/30 opacity-80'
                }`}
              >
                <div className="flex items-center justify-between gap-2 p-3">
                  <button
                    type="button"
                    disabled={!unlocked}
                    onClick={() => {
                      if (!unlocked) return;
                      audioManager.playEvent('ui.click');
                      setEquippedWeapon(wId);
                    }}
                    data-testid={`equip-weapon-${wId}`}
                    className="flex flex-1 items-center justify-between text-left"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-display text-sm font-bold uppercase text-white">
                          {spec.name}
                        </span>
                        {activeSkinObj && (
                          <span
                            className={`rounded border px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase ${SKIN_TIER_BADGE[activeSkinObj.tier]}`}
                          >
                            T{activeSkinObj.tier} · {activeSkinObj.name}
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 font-mono text-[11px] text-slate-400">
                        DMG {spec.damagePerHit} · MAG {spec.magazineCells}
                        {spec.scopeMode === 'sniper_hold_release' ? ' · 1-SHOT HEADSHOT' : ''}
                      </div>
                    </div>

                    <div className="ml-2 flex items-center gap-2">
                      {active ? (
                        <span className="inline-flex h-6 w-6 items-center justify-center bg-amber-400 text-slate-950">
                          <Check className="h-4 w-4" />
                        </span>
                      ) : !unlocked ? (
                        <span className="inline-flex items-center gap-1 rounded bg-slate-800 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-300">
                          <Lock className="h-3 w-3" />
                          {requiredPts} PTS
                        </span>
                      ) : (
                        <span className="font-mono text-[10px] font-bold uppercase text-emerald-300">
                          EQUIP
                        </span>
                      )}
                    </div>
                  </button>

                  {hasMultipleSkins && (
                    <button
                      type="button"
                      onClick={() => {
                        audioManager.playEvent('ui.click');
                        setExpandedWeapon(isExpanded ? null : wId);
                      }}
                      data-testid={`toggle-skins-${wId}`}
                      className="inline-flex items-center gap-1 rounded border border-cyan-400/40 bg-cyan-500/15 px-2.5 py-1.5 font-mono text-[10px] font-bold uppercase text-cyan-200 hover:bg-cyan-500/25"
                    >
                      <Sparkles className="h-3 w-3" />
                      <span>{skins.length} Skins</span>
                      {isExpanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                    </button>
                  )}
                </div>

                {!unlocked && (
                  <div className="px-3 pb-2.5">
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                      <div
                        className="h-full bg-amber-400 transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                )}

                {/* Expandable Grouped Skin Selector (Tier 1 Stock -> Tier 4 Prestige) */}
                {hasMultipleSkins && isExpanded && (
                  <div
                    data-testid={`skin-drawer-${wId}`}
                    className="grid grid-cols-1 gap-2 border-t border-white/10 bg-slate-950/75 p-3 sm:grid-cols-2"
                  >
                    {skins.map((sk) => {
                      const skinUnlocked = isWeaponSkinUnlocked(wId, sk.id);
                      const skinEquipped = activeSkinId === sk.id;
                      const totalSkinThreshold = requiredPts + sk.unlockPoints;
                      return (
                        <button
                          key={sk.id}
                          type="button"
                          disabled={!skinUnlocked}
                          onClick={() => {
                            if (!skinUnlocked) return;
                            audioManager.playEvent('ui.click');
                            unlockAndEquipWeaponSkin(wId, sk.id);
                          }}
                          data-testid={`weapon-skin-${sk.id}`}
                          className={`flex items-center justify-between gap-2 rounded-lg border p-2.5 text-left transition ${
                            skinEquipped
                              ? 'border-amber-400 bg-amber-400/15'
                              : skinUnlocked
                                ? 'border-slate-700 bg-black/55 hover:border-cyan-400/60'
                                : 'border-slate-800 bg-black/35 opacity-60'
                          }`}
                        >
                          <div className="flex items-center gap-2.5">
                            <span
                              className="h-7 w-7 shrink-0 rounded-md border border-white/25"
                              style={{
                                background: `linear-gradient(135deg, ${sk.swatchHex}, #0f172a)`,
                                boxShadow: sk.tier >= 3 ? `0 0 12px ${sk.swatchHex}66` : undefined,
                              }}
                            />
                            <div>
                              <div className="flex items-center gap-1.5">
                                <span className="font-display text-xs font-bold uppercase text-white">
                                  {sk.name}
                                </span>
                                <span
                                  className={`rounded border px-1 py-0.2 font-mono text-[8px] font-bold uppercase ${SKIN_TIER_BADGE[sk.tier]}`}
                                >
                                  TIER {sk.tier} · {sk.tierLabel}
                                </span>
                              </div>
                              <div className="font-mono text-[10px] text-slate-400">
                                {sk.finishNotes}
                              </div>
                            </div>
                          </div>
                          <div className="shrink-0 text-right font-mono text-[10px] font-bold">
                            {skinEquipped ? (
                              <span className="text-amber-300">ACTIVE</span>
                            ) : skinUnlocked ? (
                              <span className="text-emerald-300">EQUIP</span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-amber-200">
                                <Lock className="h-3 w-3" />
                                {totalSkinThreshold} PTS
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </Card>

      {/* Plasma Beam Finishes */}
      <Card className="space-y-3">
        <h2 className="font-hero text-2xl font-bold leading-none text-white">
          WEAPON <span className="text-amber-400">FINISHES</span>
        </h2>

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          {BLASTER_SKINS.map((skin) => {
            const unlocked = unlockedSkinIds.includes(skin.id);
            const active = equippedSkinId === skin.id;
            return (
              <button
                key={skin.id}
                type="button"
                disabled={!unlocked}
                onClick={() => {
                  audioManager.playEvent('ui.click');
                  setEquippedSkin(skin.id);
                }}
                data-testid={`skin-${skin.id}`}
                style={{ borderColor: active ? skin.beamHex : undefined }}
                className={`flex flex-col justify-between border-2 p-3 text-left transition ${
                  active
                    ? 'bg-slate-900/95'
                    : unlocked
                      ? 'border-slate-700/80 bg-black/50 hover:border-slate-500'
                      : 'border-slate-800/80 bg-black/35 opacity-55'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span
                    className="h-3.5 w-3.5"
                    style={{
                      backgroundColor: skin.beamHex,
                      boxShadow: `0 0 12px ${skin.beamHex}`,
                    }}
                  />
                  {!unlocked ? (
                    <Lock className="h-3.5 w-3.5 text-slate-500" />
                  ) : active ? (
                    <span className="font-mono text-[10px] font-bold uppercase text-amber-300">
                      ACTIVE
                    </span>
                  ) : null}
                </div>
                <div className="mt-2">
                  <div className="font-display text-xs font-bold uppercase text-white">
                    {skin.name}
                  </div>
                  <div className="font-mono text-[10px] uppercase text-slate-400">
                    {skin.rarity}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </Card>
    </div>
  );
}
