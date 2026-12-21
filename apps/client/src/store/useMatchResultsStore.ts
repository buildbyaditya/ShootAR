import { create } from 'zustand';
import type { MatchResultsSummary } from '@wve/shared';
import type { LootBoxRarity } from './useProgressionStore';

export interface LightWarsMatchRewards {
  waveReached: number;
  dronesDefeated: number;
  bossDefeated: boolean;
  xpEarned: number;
  earnedLootBox: LootBoxRarity | null;
}

interface MatchResultsState {
  lastResults: MatchResultsSummary | null;
  lightWarsRewards: LightWarsMatchRewards | null;
  setLastResults: (results: MatchResultsSummary, rewards?: LightWarsMatchRewards | null) => void;
  clearResults: () => void;
}

export const useMatchResultsStore = create<MatchResultsState>((set) => ({
  lastResults: null,
  lightWarsRewards: null,
  setLastResults: (lastResults, lightWarsRewards = null) =>
    set({ lastResults, lightWarsRewards }),
  clearResults: () => set({ lastResults: null, lightWarsRewards: null }),
}));
