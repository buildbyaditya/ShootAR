import { create } from 'zustand';
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware';
import {
  COMBAT_RULES,
  getDefaultSkinForWeapon,
  getUnlockedWeaponsForPoints,
  WEAPON_SKINS,
  WEAPON_UNLOCK_POINTS,
  type WeaponId,
} from '@wve/shared';

export type TacticalPowerUpId = 'cooldown_device' | 'flashbang' | 'shield_pulse' | 'nano_heal';
export type LootBoxRarity = 'common' | 'rare' | 'epic' | 'legendary';

export interface TacticalPowerUpSpec {
  id: TacticalPowerUpId;
  name: string;
  shortLabel: string;
  cooldownSec: number;
  description: string;
  accentHex: string;
}

export const TACTICAL_POWERUPS: Record<TacticalPowerUpId, TacticalPowerUpSpec> = {
  cooldown_device: {
    id: 'cooldown_device',
    name: 'Cooldown Device',
    shortLabel: 'COOL',
    cooldownSec: 12,
    description: 'Instantly drops blaster heat to 0% and prevents overheating for 4 seconds.',
    accentHex: '#00E5FF',
  },
  flashbang: {
    id: 'flashbang',
    name: 'Holo Flashbang',
    shortLabel: 'FLASH',
    cooldownSec: 15,
    description: 'Launches a dazzling light burst that stuns nearby AR drones & disrupts opponent visors.',
    accentHex: '#FACC15',
  },
  shield_pulse: {
    id: 'shield_pulse',
    name: 'Shield Boost',
    shortLabel: 'SHIELD',
    cooldownSec: 16,
    description: 'Overcharges your laser-tag vest shield by +50 immediately.',
    accentHex: '#38BDF8',
  },
  nano_heal: {
    id: 'nano_heal',
    name: 'Nano Repair',
    shortLabel: 'HEAL',
    cooldownSec: 18,
    description: 'Restores +60 vest integrity HP during intense drone waves or PvP.',
    accentHex: '#10D990',
  },
};

export interface BlasterSkin {
  id: string;
  name: string;
  rarity: LootBoxRarity;
  beamHex: string;
  accentHex: string;
}

export const BLASTER_SKINS: readonly BlasterSkin[] = [
  { id: 'cyber-cyan', name: 'Neon Pulse', rarity: 'common', beamHex: '#00E5FF', accentHex: '#38BDF8' },
  { id: 'ember-wolf', name: 'Ember Fang', rarity: 'common', beamHex: '#FF4D1C', accentHex: '#FF8A3D' },
  { id: 'volt-violet', name: 'Hyper Arc', rarity: 'rare', beamHex: '#A855F7', accentHex: '#C084FC' },
  { id: 'jade-prism', name: 'Wildlands Jade', rarity: 'rare', beamHex: '#10D990', accentHex: '#34D399' },
  { id: 'solar-gold', name: 'Solar Nova', rarity: 'epic', beamHex: '#FACC15', accentHex: '#FDE047' },
  { id: 'crimson-boss', name: 'Omega Overdrive', rarity: 'legendary', beamHex: '#FB7185', accentHex: '#F43F5E' },
] as const;

export interface LootBoxReward {
  rarity: LootBoxRarity;
  xpEarned: number;
  unlockedSkin?: BlasterSkin;
  bonusLabel: string;
}

const memFallback = new Map<string, string>();
const safeStorage: StateStorage = {
  getItem: (k) => {
    try {
      return window.localStorage.getItem(k);
    } catch {
      return memFallback.get(k) ?? null;
    }
  },
  setItem: (k, v) => {
    try {
      window.localStorage.setItem(k, v);
    } catch {
      memFallback.set(k, v);
    }
  },
  removeItem: (k) => {
    try {
      window.localStorage.removeItem(k);
    } catch {
      memFallback.delete(k);
    }
  },
};

interface ProgressionState {
  xp: number;
  points: number;
  totalKills: number;
  totalHeadshots: number;
  level: number;
  rank: number;
  bestWave: number;
  totalDronesDefeated: number;
  equippedWeapon: WeaponId;
  /** Per-weapon selected 3D skin ID (persisted cleanly in localStorage) */
  equippedWeaponSkins: Partial<Record<WeaponId, string>>;
  /** Explicitly unlocked paid/tiered skin IDs (in addition to free Tier-1 default skins) */
  unlockedWeaponSkinIds: string[];
  equippedPowerUps: [TacticalPowerUpId, TacticalPowerUpId];
  equippedSkinId: string;
  unlockedSkinIds: string[];
  lootBoxes: Record<LootBoxRarity, number>;
  lastDailyClaimDate: string | null;
  setEquippedWeapon: (w: WeaponId) => void;
  setWeaponSkin: (weaponId: WeaponId, skinId: string) => boolean;
  unlockAndEquipWeaponSkin: (weaponId: WeaponId, skinId: string) => boolean;
  getEquippedWeaponSkinId: (weaponId: WeaponId) => string;
  isWeaponSkinUnlocked: (weaponId: WeaponId, skinId: string) => boolean;
  setPowerUpSlot: (slot: 0 | 1, id: TacticalPowerUpId) => void;
  setEquippedSkin: (skinId: string) => void;
  getUnlockedWeapons: () => WeaponId[];
  isWeaponUnlocked: (weaponId: WeaponId) => boolean;
  awardKillPoints: (params: {
    isSniperHeadshot: boolean;
    customPoints?: number;
  }) => {
    pointsAwarded: number;
    totalPoints: number;
    newlyUnlockedWeapons: WeaponId[];
  };
  awardMatchProgress: (params: {
    dronesDefeated: number;
    waveReached: number;
    bossDefeated: boolean;
  }) => LootBoxRarity | null;
  claimDailyReward: () => boolean;
  openLootBox: (rarity: LootBoxRarity) => LootBoxReward | null;
}

function todayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

export const useProgressionStore = create<ProgressionState>()(
  persist(
    (set, get) => ({
      xp: 250,
      points: 0,
      totalKills: 0,
      totalHeadshots: 0,
      level: 1,
      rank: 142,
      bestWave: 0,
      totalDronesDefeated: 0,
      equippedWeapon: 'sidearm',
      equippedWeaponSkins: {},
      unlockedWeaponSkinIds: [],
      equippedPowerUps: ['cooldown_device', 'flashbang'],
      equippedSkinId: 'cyber-cyan',
      unlockedSkinIds: ['cyber-cyan', 'ember-wolf'],
      lootBoxes: {
        common: 1,
        rare: 1,
        epic: 0,
        legendary: 0,
      },
      lastDailyClaimDate: null,

      setEquippedWeapon: (equippedWeapon) => set({ equippedWeapon }),

      getEquippedWeaponSkinId: (weaponId) => {
        const stored = get().equippedWeaponSkins?.[weaponId];
        if (stored && WEAPON_SKINS.some((s) => s.id === stored && s.weaponId === weaponId)) {
          return stored;
        }
        return getDefaultSkinForWeapon(weaponId).id;
      },

      isWeaponSkinUnlocked: (weaponId, skinId) => {
        const skin = WEAPON_SKINS.find((s) => s.id === skinId && s.weaponId === weaponId);
        if (!skin) return false;
        const baseReq = WEAPON_UNLOCK_POINTS[weaponId] ?? 0;
        const totalPts = get().points;
        if (skin.unlockPoints === 0) return totalPts >= baseReq;
        return (
          get().unlockedWeaponSkinIds.includes(skinId) ||
          totalPts >= baseReq + skin.unlockPoints
        );
      },

      setWeaponSkin: (weaponId, skinId) => {
        if (!get().isWeaponSkinUnlocked(weaponId, skinId)) return false;
        set((state) => ({
          equippedWeaponSkins: { ...state.equippedWeaponSkins, [weaponId]: skinId },
        }));
        return true;
      },

      unlockAndEquipWeaponSkin: (weaponId, skinId) => {
        const skin = WEAPON_SKINS.find((s) => s.id === skinId && s.weaponId === weaponId);
        if (!skin) return false;
        const state = get();
        const baseReq = WEAPON_UNLOCK_POINTS[weaponId] ?? 0;
        if (state.points < baseReq) return false;
        const alreadyUnlocked =
          skin.unlockPoints === 0 ||
          state.unlockedWeaponSkinIds.includes(skinId) ||
          state.points >= baseReq + skin.unlockPoints;
        if (!alreadyUnlocked) return false;

        set((prev) => ({
          unlockedWeaponSkinIds: prev.unlockedWeaponSkinIds.includes(skinId)
            ? prev.unlockedWeaponSkinIds
            : [...prev.unlockedWeaponSkinIds, skinId],
          equippedWeaponSkins: { ...prev.equippedWeaponSkins, [weaponId]: skinId },
          equippedWeapon: weaponId,
        }));
        return true;
      },

      getUnlockedWeapons: () => getUnlockedWeaponsForPoints(get().points),

      isWeaponUnlocked: (weaponId) => get().points >= (WEAPON_UNLOCK_POINTS[weaponId] ?? 0),

      awardKillPoints: ({ isSniperHeadshot, customPoints }) => {
        const pointsAwarded =
          customPoints !== undefined && customPoints > 0
            ? Math.round(customPoints)
            : isSniperHeadshot
              ? Math.round(
                  COMBAT_RULES.BASE_KILL_POINTS * COMBAT_RULES.HEADSHOT_BONUS_MULTIPLIER,
                )
              : COMBAT_RULES.BASE_KILL_POINTS;

        const prevPoints = get().points;
        const nextPoints = prevPoints + pointsAwarded;
        const prevUnlocked = new Set(getUnlockedWeaponsForPoints(prevPoints));
        const nextUnlocked = getUnlockedWeaponsForPoints(nextPoints);
        const newlyUnlockedWeapons = nextUnlocked.filter((w) => !prevUnlocked.has(w));

        set((state) => {
          const nextXp = state.xp + pointsAwarded;
          return {
            points: nextPoints,
            totalKills: state.totalKills + 1,
            totalHeadshots: state.totalHeadshots + (isSniperHeadshot ? 1 : 0),
            xp: nextXp,
            level: Math.max(1, Math.floor(nextXp / 500) + 1),
            rank: Math.max(1, state.rank - Math.floor(pointsAwarded / 65)),
          };
        });

        return {
          pointsAwarded,
          totalPoints: nextPoints,
          newlyUnlockedWeapons,
        };
      },

      setPowerUpSlot: (slot, id) =>
        set((state) => {
          const next: [TacticalPowerUpId, TacticalPowerUpId] = [...state.equippedPowerUps];
          const otherSlot: 0 | 1 = slot === 0 ? 1 : 0;
          if (next[otherSlot] === id) {
            // Swap slots cleanly if user selects the other slot's power-up
            next[otherSlot] = next[slot];
          }
          next[slot] = id;
          return { equippedPowerUps: next };
        }),

      setEquippedSkin: (skinId) =>
        set((state) =>
          state.unlockedSkinIds.includes(skinId) ? { equippedSkinId: skinId } : state,
        ),

      awardMatchProgress: ({ dronesDefeated, waveReached, bossDefeated }) => {
        const earnedXp = dronesDefeated * 35 + waveReached * 80 + (bossDefeated ? 350 : 0);
        const boxRarity: LootBoxRarity | null = bossDefeated
          ? 'legendary'
          : waveReached >= 3
            ? 'epic'
            : dronesDefeated >= 4
              ? 'rare'
              : dronesDefeated >= 1
                ? 'common'
                : null;

        set((state) => {
          const nextXp = state.xp + earnedXp;
          const nextLevel = Math.max(1, Math.floor(nextXp / 500) + 1);
          const nextRank = Math.max(1, state.rank - Math.floor(earnedXp / 65));
          const nextBoxes = { ...state.lootBoxes };
          if (boxRarity) {
            nextBoxes[boxRarity] = (nextBoxes[boxRarity] ?? 0) + 1;
          }
          return {
            xp: nextXp,
            level: nextLevel,
            rank: nextRank,
            bestWave: Math.max(state.bestWave, waveReached),
            totalDronesDefeated: state.totalDronesDefeated + dronesDefeated,
            lootBoxes: nextBoxes,
          };
        });

        return boxRarity;
      },

      claimDailyReward: () => {
        const today = todayKey();
        if (get().lastDailyClaimDate === today) return false;
        set((state) => ({
          lastDailyClaimDate: today,
          xp: state.xp + 200,
          level: Math.max(1, Math.floor((state.xp + 200) / 500) + 1),
          lootBoxes: {
            ...state.lootBoxes,
            rare: state.lootBoxes.rare + 1,
          },
        }));
        return true;
      },

      openLootBox: (rarity) => {
        const state = get();
        if ((state.lootBoxes[rarity] ?? 0) <= 0) return null;

        const xpTable: Record<LootBoxRarity, number> = {
          common: 120,
          rare: 260,
          epic: 480,
          legendary: 900,
        };
        const xpEarned = xpTable[rarity];

        // Unlock a locked skin matching rarity or next available tier
        const lockedSame = BLASTER_SKINS.filter(
          (s) => s.rarity === rarity && !state.unlockedSkinIds.includes(s.id),
        );
        const lockedAny = BLASTER_SKINS.filter((s) => !state.unlockedSkinIds.includes(s.id));
        const unlockedSkin = lockedSame[0] ?? lockedAny[0];

        set((prev) => {
          const nextXp = prev.xp + xpEarned;
          return {
            xp: nextXp,
            level: Math.max(1, Math.floor(nextXp / 500) + 1),
            rank: Math.max(1, prev.rank - Math.floor(xpEarned / 90)),
            lootBoxes: {
              ...prev.lootBoxes,
              [rarity]: Math.max(0, prev.lootBoxes[rarity] - 1),
            },
            unlockedSkinIds: unlockedSkin
              ? [...prev.unlockedSkinIds, unlockedSkin.id]
              : prev.unlockedSkinIds,
            equippedSkinId: unlockedSkin ? unlockedSkin.id : prev.equippedSkinId,
          };
        });

        return {
          rarity,
          xpEarned,
          unlockedSkin,
          bonusLabel: unlockedSkin
            ? `Unlocked ${unlockedSkin.name} Laser Skin + ${xpEarned} XP`
            : `+${xpEarned} Rank XP & Thermal Capacitor Boost`,
        };
      },
    }),
    {
      name: 'wve-lightwars-progression-v1',
      storage: createJSONStorage(() => safeStorage),
    },
  ),
);
