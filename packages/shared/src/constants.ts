export type TeamId = 'wolves' | 'eagles';

export interface TeamVisualSpec {
  id: TeamId;
  name: string;
  shortLabel: string;
  primaryHex: string;
  secondaryHex: string;
  highContrastHex: string;
  symbolName: 'wolf-claw' | 'eagle-chevron';
  patternLabel: string;
}

export const TEAMS: Record<TeamId, TeamVisualSpec> = {
  wolves: {
    id: 'wolves',
    name: 'Team A',
    shortLabel: 'TEAM A',
    primaryHex: '#FF4D1C',
    secondaryHex: '#FF944D',
    highContrastHex: '#FF6B2B',
    symbolName: 'wolf-claw',
    patternLabel: 'Crimson Slash',
  },
  eagles: {
    id: 'eagles',
    name: 'Team B',
    shortLabel: 'TEAM B',
    primaryHex: '#00C2FF',
    secondaryHex: '#3B82F6',
    highContrastHex: '#38E8FF',
    symbolName: 'eagle-chevron',
    patternLabel: 'Cobalt Chevron',
  },
};

export const SUPPORTED_TEAM_SIZES = [1, 2, 3, 4, 5, 6, 7, 8] as const;
export type TeamSizeOption = (typeof SUPPORTED_TEAM_SIZES)[number];

export const ARENA_MAP_PRESETS = [
  { id: 'outpost_ridge', name: 'Outpost Ridge', radiusMeters: 22, tagline: 'Open duel lanes with flank cover' },
  { id: 'neon_courtyard', name: 'Neon Courtyard', radiusMeters: 26, tagline: 'Balanced mid-range squad arena' },
  { id: 'orbital_deck', name: 'Orbital Deck', radiusMeters: 30, tagline: 'Wide tactical perimeter for 5v5–8v8' },
  { id: 'wilds_compound', name: 'Tactical Compound', radiusMeters: 34, tagline: 'Large multi-lane 8v8 team battleground' },
] as const;

export const ROOM_LIFECYCLE_STATES = [
  'WAITING_FOR_PLAYERS',
  'TEAM_SELECTION',
  'READY_CHECK',
  'CALIBRATION',
  'COUNTDOWN',
  'LIVE',
  'MATCH_COMPLETE',
  'RESULTS',
  'CLOSED',
] as const;

export type RoomLifecycleState = (typeof ROOM_LIFECYCLE_STATES)[number];

export type WeaponId =
  | 'sidearm'
  | 'arc_smg'
  | 'pulse_carbine'
  | 'scatter_pulse'
  | 'ak47'
  | 'scar_h'
  | 'plasma_marksman'
  | 'ranger_dmr'
  | 'energy_cannon';

/**
 * 8 Unique Base Weapons ordered strictly by progression class & power:
 * Starter Pistol (0 pts) -> SMG -> Assault Rifle -> Shotgun -> AK-47 -> SCAR-H -> Suppressed Marksman -> Sniper.
 * Duplicate / reskinned 3D models are grouped cleanly as Unlockable Skins (never duplicated as separate guns).
 */
export const ALL_WEAPON_IDS: readonly WeaponId[] = [
  'sidearm',
  'arc_smg',
  'pulse_carbine',
  'scatter_pulse',
  'ak47',
  'scar_h',
  'plasma_marksman',
  'ranger_dmr',
] as const;

export type WeaponSkinTier = 1 | 2 | 3 | 4;

export interface WeaponSkinSpec {
  id: string;
  weaponId: WeaponId;
  name: string;
  tier: WeaponSkinTier;
  tierLabel: 'Standard' | 'Tactical' | 'Carbon / Exotic' | 'Prestige';
  /** Point cost required to unlock this skin (0 = included free with Base Weapon unlock) */
  unlockPoints: number;
  /** Path under /models/weapons/ */
  modelUrl: string;
  /** Accent hex for Armory tier badge & skin preview swatch */
  swatchHex: string;
  finishNotes: string;
}

export type WeaponCategoryId =
  | 'assault_rifle'
  | 'smg'
  | 'shotgun'
  | 'marksman'
  | 'sniper'
  | 'heavy'
  | 'pistol';

export type WeaponRarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary';

export interface WeaponVfxSpec {
  beamColor: string;
  boltCount: number;
  muzzleScale: number;
  slideTravel: number;
  recoilPitch: number;
}

export interface WeaponReloadSfxSpec {
  start: string;
  action: string;
  complete: string;
}

export interface WeaponSpec {
  weaponId: WeaponId;
  id: WeaponId;
  name: string;
  slug: string;
  category: WeaponCategoryId;
  slot: 'primary' | 'secondary';
  role: string;
  damage: number;
  damagePerHit: number;
  maxDamageShortRange?: number;
  fireRate: number;
  fireIntervalMs: number;
  automatic: boolean;
  magazineSize: number;
  magazineCells: number;
  reserveAmmo: number;
  reloadTime: number;
  rechargeReloadMs: number;
  range: number;
  effectiveRangeMeters: number;
  spread: number;
  projectileSpeed: number;
  recoil: number;
  scopeMode: 'sniper_hold_release' | 'ads' | 'iron';
  rarity: WeaponRarity;
  fireSfx: readonly string[];
  fireTailSfx: string;
  reloadSfx: WeaponReloadSfxSpec;
  emptySfx: string;
  switchSfx: string;
  impactSfx: string;
  vfx: WeaponVfxSpec;
  audioProfile: 'rifle' | 'rifle_ak' | 'rifle_scar' | 'smg' | 'shotgun' | 'marksman' | 'sniper' | 'cannon' | 'sidearm';
  vfxProfile: 'pulse' | 'rapid_arc' | 'scatter' | 'precision_plasma' | 'void_sniper' | 'heavy_cannon' | 'compact';
  description: string;
}

export const WEAPONS: Record<WeaponId, WeaponSpec> = {
  pulse_carbine: {
    weaponId: 'pulse_carbine',
    id: 'pulse_carbine',
    name: 'Pulse Rifle',
    slug: 'pulse-rifle',
    category: 'assault_rifle',
    slot: 'primary',
    role: 'Medium range · Automatic · Balanced damage',
    damage: 22,
    damagePerHit: 22,
    fireRate: 8.0,
    fireIntervalMs: 125,
    automatic: true,
    magazineSize: 30,
    magazineCells: 30,
    reserveAmmo: 120,
    reloadTime: 2.2,
    rechargeReloadMs: 2200,
    range: 38,
    effectiveRangeMeters: 38,
    spread: 0.015,
    projectileSpeed: 98,
    recoil: 0.085,
    scopeMode: 'ads',
    rarity: 'common',
    fireSfx: [
      '/audio/weapons/pulse-rifle/fire_01.mp3',
      '/audio/weapons/pulse-rifle/fire_02.mp3',
      '/audio/weapons/pulse-rifle/fire_03.mp3',
      '/audio/weapons/pulse-rifle/fire_04.mp3',
    ],
    fireTailSfx: '/audio/weapons/pulse-rifle/fire_tail.mp3',
    reloadSfx: {
      start: '/audio/weapons/pulse-rifle/reload_start.mp3',
      action: '/audio/weapons/pulse-rifle/reload_action.mp3',
      complete: '/audio/weapons/pulse-rifle/reload_complete.mp3',
    },
    emptySfx: '/audio/weapons/pulse-rifle/empty.mp3',
    switchSfx: '/audio/weapons/pulse-rifle/switch.mp3',
    impactSfx: '/audio/impacts/impact_surface.mp3',
    vfx: { beamColor: '#00E5FF', boltCount: 1, muzzleScale: 1.0, slideTravel: 0.055, recoilPitch: 1.3 },
    audioProfile: 'rifle',
    vfxProfile: 'pulse',
    description: 'Versatile mid-range automatic pulse rifle with controllable recoil.',
  },
  arc_smg: {
    weaponId: 'arc_smg',
    id: 'arc_smg',
    name: 'Photon SMG',
    slug: 'photon-smg',
    category: 'smg',
    slot: 'primary',
    role: 'Close range · High fire rate · Rapid mobility',
    damage: 15,
    damagePerHit: 15,
    fireRate: 11.76,
    fireIntervalMs: 85,
    automatic: true,
    magazineSize: 36,
    magazineCells: 36,
    reserveAmmo: 144,
    reloadTime: 2.0,
    rechargeReloadMs: 2000,
    range: 24,
    effectiveRangeMeters: 24,
    spread: 0.032,
    projectileSpeed: 90,
    recoil: 0.06,
    scopeMode: 'ads',
    rarity: 'common',
    fireSfx: [
      '/audio/weapons/photon-smg/fire_01.mp3',
      '/audio/weapons/photon-smg/fire_02.mp3',
      '/audio/weapons/photon-smg/fire_03.mp3',
      '/audio/weapons/photon-smg/fire_04.mp3',
    ],
    fireTailSfx: '/audio/weapons/photon-smg/fire_tail.mp3',
    reloadSfx: {
      start: '/audio/weapons/photon-smg/reload_start.mp3',
      action: '/audio/weapons/photon-smg/reload_action.mp3',
      complete: '/audio/weapons/photon-smg/reload_complete.mp3',
    },
    emptySfx: '/audio/weapons/photon-smg/empty.mp3',
    switchSfx: '/audio/weapons/photon-smg/switch.mp3',
    impactSfx: '/audio/impacts/impact_surface.mp3',
    vfx: { beamColor: '#38BDF8', boltCount: 2, muzzleScale: 0.9, slideTravel: 0.042, recoilPitch: 1.0 },
    audioProfile: 'smg',
    vfxProfile: 'rapid_arc',
    description: 'High-cadence close-quarters photon SMG built for aggressive flanks.',
  },
  scatter_pulse: {
    weaponId: 'scatter_pulse',
    id: 'scatter_pulse',
    name: 'Predator Shotgun',
    slug: 'arc-shotgun',
    category: 'shotgun',
    slot: 'primary',
    role: 'Close range · 12-Gauge heavy spread · Pump-action',
    damage: 60,
    damagePerHit: 60,
    maxDamageShortRange: 60,
    fireRate: 1.54,
    fireIntervalMs: 650,
    automatic: false,
    magazineSize: 8,
    magazineCells: 8,
    reserveAmmo: 32,
    reloadTime: 2.8,
    rechargeReloadMs: 2800,
    range: 14,
    effectiveRangeMeters: 14,
    spread: 0.09,
    projectileSpeed: 76,
    recoil: 0.165,
    scopeMode: 'iron',
    rarity: 'uncommon',
    fireSfx: [
      '/audio/weapons/arc-shotgun/fire_01.mp3',
      '/audio/weapons/arc-shotgun/fire_02.mp3',
      '/audio/weapons/arc-shotgun/fire_03.mp3',
      '/audio/weapons/arc-shotgun/fire_04.mp3',
    ],
    fireTailSfx: '/audio/weapons/arc-shotgun/fire_tail.mp3',
    reloadSfx: {
      start: '/audio/weapons/arc-shotgun/reload_start.mp3',
      action: '/audio/weapons/arc-shotgun/reload_action.mp3',
      complete: '/audio/weapons/arc-shotgun/reload_complete.mp3',
    },
    emptySfx: '/audio/weapons/arc-shotgun/empty.mp3',
    switchSfx: '/audio/weapons/arc-shotgun/switch.mp3',
    impactSfx: '/audio/impacts/impact_metal.mp3',
    vfx: { beamColor: '#FF6B2B', boltCount: 5, muzzleScale: 1.55, slideTravel: 0.095, recoilPitch: 1.8 },
    audioProfile: 'shotgun',
    vfxProfile: 'scatter',
    description: 'Deep concussive 12-gauge tactical shotgun with heavy pump-action chamber rack.',
  },
  ak47: {
    weaponId: 'ak47',
    id: 'ak47',
    name: 'AK-47 Rifle',
    slug: 'ak-47',
    category: 'assault_rifle',
    slot: 'primary',
    role: 'Medium range · 7.62×39mm · High stopping power',
    damage: 34,
    damagePerHit: 34,
    fireRate: 10.0,
    fireIntervalMs: 110,
    automatic: true,
    magazineSize: 30,
    magazineCells: 30,
    reserveAmmo: 120,
    reloadTime: 2.4,
    rechargeReloadMs: 2400,
    range: 42,
    effectiveRangeMeters: 42,
    spread: 0.022,
    projectileSpeed: 104,
    recoil: 0.115,
    scopeMode: 'ads',
    rarity: 'rare',
    fireSfx: [
      '/audio/weapons/pulse-rifle/fire_01.mp3',
      '/audio/weapons/pulse-rifle/fire_02.mp3',
      '/audio/weapons/pulse-rifle/fire_03.mp3',
      '/audio/weapons/pulse-rifle/fire_04.mp3',
    ],
    fireTailSfx: '/audio/weapons/pulse-rifle/fire_tail.mp3',
    reloadSfx: {
      start: '/audio/weapons/pulse-rifle/reload_start.mp3',
      action: '/audio/weapons/pulse-rifle/reload_action.mp3',
      complete: '/audio/weapons/pulse-rifle/reload_complete.mp3',
    },
    emptySfx: '/audio/weapons/pulse-rifle/empty.mp3',
    switchSfx: '/audio/weapons/pulse-rifle/switch.mp3',
    impactSfx: '/audio/impacts/impact_metal.mp3',
    vfx: { beamColor: '#F59E0B', boltCount: 1, muzzleScale: 1.18, slideTravel: 0.064, recoilPitch: 1.55 },
    audioProfile: 'rifle_ak',
    vfxProfile: 'pulse',
    description: 'Iconic 7.62×39mm assault rifle with deep punchy bark and unlockable prestige skins.',
  },
  scar_h: {
    weaponId: 'scar_h',
    id: 'scar_h',
    name: 'SCAR-H Rifle',
    slug: 'scar-h',
    category: 'heavy',
    slot: 'primary',
    role: 'Medium/long range · 7.62 NATO · Heavy battle rifle',
    damage: 38,
    damagePerHit: 38,
    fireRate: 9.1,
    fireIntervalMs: 120,
    automatic: true,
    magazineSize: 24,
    magazineCells: 24,
    reserveAmmo: 96,
    reloadTime: 2.35,
    rechargeReloadMs: 2350,
    range: 48,
    effectiveRangeMeters: 48,
    spread: 0.014,
    projectileSpeed: 116,
    recoil: 0.125,
    scopeMode: 'ads',
    rarity: 'epic',
    fireSfx: [
      '/audio/weapons/pulse-rifle/fire_01.mp3',
      '/audio/weapons/pulse-rifle/fire_02.mp3',
      '/audio/weapons/pulse-rifle/fire_03.mp3',
      '/audio/weapons/pulse-rifle/fire_04.mp3',
    ],
    fireTailSfx: '/audio/weapons/pulse-rifle/fire_tail.mp3',
    reloadSfx: {
      start: '/audio/weapons/pulse-rifle/reload_start.mp3',
      action: '/audio/weapons/pulse-rifle/reload_action.mp3',
      complete: '/audio/weapons/pulse-rifle/reload_complete.mp3',
    },
    emptySfx: '/audio/weapons/pulse-rifle/empty.mp3',
    switchSfx: '/audio/weapons/pulse-rifle/switch.mp3',
    impactSfx: '/audio/impacts/impact_metal.mp3',
    vfx: { beamColor: '#FB923C', boltCount: 1, muzzleScale: 1.24, slideTravel: 0.068, recoilPitch: 1.6 },
    audioProfile: 'rifle_scar',
    vfxProfile: 'pulse',
    description: 'Heavy 7.62 NATO battle rifle delivering crisp high-caliber impacts and bolt-catch reloads.',
  },
  plasma_marksman: {
    weaponId: 'plasma_marksman',
    id: 'plasma_marksman',
    name: 'Plasma Marksman',
    slug: 'plasma-marksman',
    category: 'marksman',
    slot: 'primary',
    role: 'Medium/long range · Semi-automatic · Precision focused',
    damage: 42,
    damagePerHit: 42,
    fireRate: 3.57,
    fireIntervalMs: 280,
    automatic: false,
    magazineSize: 14,
    magazineCells: 14,
    reserveAmmo: 56,
    reloadTime: 2.3,
    rechargeReloadMs: 2300,
    range: 48,
    effectiveRangeMeters: 48,
    spread: 0.006,
    projectileSpeed: 128,
    recoil: 0.115,
    scopeMode: 'ads',
    rarity: 'rare',
    fireSfx: [
      '/audio/weapons/plasma-marksman/fire_01.mp3',
      '/audio/weapons/plasma-marksman/fire_02.mp3',
      '/audio/weapons/plasma-marksman/fire_03.mp3',
      '/audio/weapons/plasma-marksman/fire_04.mp3',
    ],
    fireTailSfx: '/audio/weapons/plasma-marksman/fire_tail.mp3',
    reloadSfx: {
      start: '/audio/weapons/plasma-marksman/reload_start.mp3',
      action: '/audio/weapons/plasma-marksman/reload_action.mp3',
      complete: '/audio/weapons/plasma-marksman/reload_complete.mp3',
    },
    emptySfx: '/audio/weapons/plasma-marksman/empty.mp3',
    switchSfx: '/audio/weapons/plasma-marksman/switch.mp3',
    impactSfx: '/audio/impacts/impact_metal.mp3',
    vfx: { beamColor: '#10D990', boltCount: 1, muzzleScale: 1.15, slideTravel: 0.068, recoilPitch: 1.45 },
    audioProfile: 'marksman',
    vfxProfile: 'precision_plasma',
    description: 'High-velocity semi-automatic precision marksman rifle for rapid mid-long taps.',
  },
  ranger_dmr: {
    weaponId: 'ranger_dmr',
    id: 'ranger_dmr',
    name: 'Void Sniper',
    slug: 'void-sniper',
    category: 'sniper',
    slot: 'primary',
    role: 'Long range · High damage · Hold-scope / release-fire',
    damage: 55,
    damagePerHit: 55,
    fireRate: 2.38,
    fireIntervalMs: 420,
    automatic: false,
    magazineSize: 10,
    magazineCells: 10,
    reserveAmmo: 40,
    reloadTime: 2.5,
    rechargeReloadMs: 2500,
    range: 65,
    effectiveRangeMeters: 65,
    spread: 0.002,
    projectileSpeed: 165,
    recoil: 0.15,
    scopeMode: 'sniper_hold_release',
    rarity: 'epic',
    fireSfx: [
      '/audio/weapons/void-sniper/fire_01.mp3',
      '/audio/weapons/void-sniper/fire_02.mp3',
      '/audio/weapons/void-sniper/fire_03.mp3',
      '/audio/weapons/void-sniper/fire_04.mp3',
    ],
    fireTailSfx: '/audio/weapons/void-sniper/fire_tail.mp3',
    reloadSfx: {
      start: '/audio/weapons/void-sniper/reload_start.mp3',
      action: '/audio/weapons/void-sniper/reload_action.mp3',
      complete: '/audio/weapons/void-sniper/reload_complete.mp3',
    },
    emptySfx: '/audio/weapons/void-sniper/empty.mp3',
    switchSfx: '/audio/weapons/void-sniper/switch.mp3',
    impactSfx: '/audio/impacts/impact_metal.mp3',
    vfx: { beamColor: '#A855F7', boltCount: 1, muzzleScale: 1.35, slideTravel: 0.088, recoilPitch: 1.9 },
    audioProfile: 'sniper',
    vfxProfile: 'void_sniper',
    description: 'Hold FIRE to zoom 2.6x optical reticle, release to fire precision high-impact rounds.',
  },
  energy_cannon: {
    weaponId: 'energy_cannon',
    id: 'energy_cannon',
    name: 'Energy Cannon',
    slug: 'energy-cannon',
    category: 'heavy',
    slot: 'primary',
    role: 'Heavy weapon · Slow fire · Powerful plasma blast',
    damage: 82,
    damagePerHit: 82,
    fireRate: 1.11,
    fireIntervalMs: 900,
    automatic: false,
    magazineSize: 4,
    magazineCells: 4,
    reserveAmmo: 16,
    reloadTime: 3.1,
    rechargeReloadMs: 3100,
    range: 42,
    effectiveRangeMeters: 42,
    spread: 0.025,
    projectileSpeed: 64,
    recoil: 0.19,
    scopeMode: 'iron',
    rarity: 'legendary',
    fireSfx: [
      '/audio/weapons/energy-cannon/fire_01.mp3',
      '/audio/weapons/energy-cannon/fire_02.mp3',
      '/audio/weapons/energy-cannon/fire_03.mp3',
      '/audio/weapons/energy-cannon/fire_04.mp3',
    ],
    fireTailSfx: '/audio/weapons/energy-cannon/fire_tail.mp3',
    reloadSfx: {
      start: '/audio/weapons/energy-cannon/reload_start.mp3',
      action: '/audio/weapons/energy-cannon/reload_action.mp3',
      complete: '/audio/weapons/energy-cannon/reload_complete.mp3',
    },
    emptySfx: '/audio/weapons/energy-cannon/empty.mp3',
    switchSfx: '/audio/weapons/energy-cannon/switch.mp3',
    impactSfx: '/audio/impacts/impact_surface.mp3',
    vfx: { beamColor: '#FFB800', boltCount: 1, muzzleScale: 1.85, slideTravel: 0.11, recoilPitch: 2.1 },
    audioProfile: 'cannon',
    vfxProfile: 'heavy_cannon',
    description: 'Heavy twin-capacitor launcher delivering devastating high-impact plasma shells.',
  },
  sidearm: {
    weaponId: 'sidearm',
    id: 'sidearm',
    name: 'Arc Sidearm',
    slug: 'arc-sidearm',
    category: 'pistol',
    slot: 'secondary',
    role: 'Secondary · Fast draw · Compact emergency backup',
    damage: 26,
    damagePerHit: 26,
    fireRate: 4.76,
    fireIntervalMs: 210,
    automatic: false,
    magazineSize: 12,
    magazineCells: 12,
    reserveAmmo: 48,
    reloadTime: 1.6,
    rechargeReloadMs: 1600,
    range: 26,
    effectiveRangeMeters: 26,
    spread: 0.02,
    projectileSpeed: 86,
    recoil: 0.105,
    scopeMode: 'iron',
    rarity: 'common',
    fireSfx: [
      '/audio/weapons/arc-sidearm/fire_01.mp3',
      '/audio/weapons/arc-sidearm/fire_02.mp3',
      '/audio/weapons/arc-sidearm/fire_03.mp3',
      '/audio/weapons/arc-sidearm/fire_04.mp3',
    ],
    fireTailSfx: '/audio/weapons/arc-sidearm/fire_tail.mp3',
    reloadSfx: {
      start: '/audio/weapons/arc-sidearm/reload_start.mp3',
      action: '/audio/weapons/arc-sidearm/reload_action.mp3',
      complete: '/audio/weapons/arc-sidearm/reload_complete.mp3',
    },
    emptySfx: '/audio/weapons/arc-sidearm/empty.mp3',
    switchSfx: '/audio/weapons/arc-sidearm/switch.mp3',
    impactSfx: '/audio/impacts/impact_surface.mp3',
    vfx: { beamColor: '#38BDF8', boltCount: 1, muzzleScale: 0.85, slideTravel: 0.068, recoilPitch: 1.2 },
    audioProfile: 'sidearm',
    vfxProfile: 'compact',
    description: 'Crisp tactical sidearm with rapid draw and quick magazine swap.',
  },
};

/**
 * Progressive point-based base weapon unlock costs:
 * Starter Pistol (0) -> MP5 SMG (250) -> AR-15 Rifle (500) -> Predator Shotgun (850)
 * -> AK-47 Rifle (1,200) -> SCAR-H Battle Rifle (1,600) -> Suppressed Marksman (2,000) -> AWP Sniper (2,500)
 */
export const WEAPON_UNLOCK_POINTS: Record<WeaponId, number> = {
  sidearm: 0,
  arc_smg: 250,
  pulse_carbine: 500,
  scatter_pulse: 850,
  ak47: 1200,
  scar_h: 1600,
  plasma_marksman: 2000,
  ranger_dmr: 2500,
  energy_cannon: 850,
};

/**
 * Automatic Skin Grouping & Visual Tiering Registry:
 * Every duplicate / reskinned 3D model is grouped under ONE Base Weapon with progressively
 * higher point unlock costs (Tier 1 Stock -> Tier 2 Tactical -> Tier 3 Carbon/Exotic -> Tier 4 Prestige).
 */
export const WEAPON_SKINS: readonly WeaponSkinSpec[] = [
  // Starter Sidearm (9mm)
  {
    id: 'sidearm_stock',
    weaponId: 'sidearm',
    name: 'Matte Tactical 9mm',
    tier: 1,
    tierLabel: 'Standard',
    unlockPoints: 0,
    modelUrl: '/models/weapons/ar_pm1_sidearm.glb',
    swatchHex: '#64748B',
    finishNotes: 'Factory matte tactical finish included with Sidearm.',
  },
  // HK MP5 SMG (9mm)
  {
    id: 'arc_smg_stock',
    weaponId: 'arc_smg',
    name: 'Spec-Ops Matte Black',
    tier: 1,
    tierLabel: 'Standard',
    unlockPoints: 0,
    modelUrl: '/models/weapons/hk_mp5_smg.glb',
    swatchHex: '#475569',
    finishNotes: 'Standard polymer & gunmetal MP5 furniture.',
  },
  // AR-15 Assault Rifle (5.56mm) — 2 grouped models
  {
    id: 'ar15_stock',
    weaponId: 'pulse_carbine',
    name: 'Standard Matte AR-15',
    tier: 1,
    tierLabel: 'Standard',
    unlockPoints: 0,
    modelUrl: '/models/weapons/ar15_pulse_rifle.glb',
    swatchHex: '#64748B',
    finishNotes: 'Factory black anodized AR-15 receiver.',
  },
  {
    id: 'ar15_urgi_khaki',
    weaponId: 'pulse_carbine',
    name: 'URGI Tactical FDE / Khaki',
    tier: 2,
    tierLabel: 'Tactical',
    unlockPoints: 350,
    modelUrl: '/models/weapons/urgi_ar15_custom.glb',
    swatchHex: '#B49464',
    finishNotes: 'Custom URGI desert-khaki tactical rail & furniture reskin.',
  },
  // Predator Tactical Shotgun (12G) — 2 grouped models
  {
    id: 'shotgun_predator',
    weaponId: 'scatter_pulse',
    name: 'Predator Gunmetal Stock',
    tier: 1,
    tierLabel: 'Standard',
    unlockPoints: 0,
    modelUrl: '/models/weapons/predator_shotgun.glb',
    swatchHex: '#991B1B',
    finishNotes: 'Matte dark steel & crimson accent Predator bullpup frame.',
  },
  {
    id: 'shotgun_doom_breach',
    weaponId: 'scatter_pulse',
    name: 'Breach Heavy Exo',
    tier: 3,
    tierLabel: 'Carbon / Exotic',
    unlockPoints: 650,
    modelUrl: '/models/weapons/plasma_rifle_doom.glb',
    swatchHex: '#F97316',
    finishNotes: 'Heavy armored breach chassis with emissive core channels.',
  },
  // AK-47 Rifle (7.62×39mm) — 5 grouped AK-47 models!
  {
    id: 'ak47_classic',
    weaponId: 'ak47',
    name: 'Classic AKM Wood',
    tier: 1,
    tierLabel: 'Standard',
    unlockPoints: 0,
    modelUrl: '/models/weapons/ak47_classic.glb',
    swatchHex: '#92400E',
    finishNotes: 'Stock steel receiver & classic wood AKM handguard.',
  },
  {
    id: 'ak47_spider',
    weaponId: 'ak47',
    name: 'Crimson Spider Web',
    tier: 2,
    tierLabel: 'Tactical',
    unlockPoints: 450,
    modelUrl: '/models/weapons/ak47_spider.glb',
    swatchHex: '#DC2626',
    finishNotes: 'Brushed gunmetal steel with crimson arachnid web etching.',
  },
  {
    id: 'ak47_jormungandr',
    weaponId: 'ak47',
    name: 'Jormungandr Nordic',
    tier: 3,
    tierLabel: 'Carbon / Exotic',
    unlockPoints: 900,
    modelUrl: '/models/weapons/ak47_jormungandr.glb',
    swatchHex: '#D97706',
    finishNotes: 'Engraved Celtic knotwork gold inlay & glowing Ragnarok runes.',
  },
  {
    id: 'ak47_dragon',
    weaponId: 'ak47',
    name: 'Imperial Dragon Relief',
    tier: 4,
    tierLabel: 'Prestige',
    unlockPoints: 1500,
    modelUrl: '/models/weapons/ak47_dragon.glb',
    swatchHex: '#F59E0B',
    finishNotes: 'Sculpted bronze-gold 3D dragon chassis with crimson lacquer stock.',
  },
  {
    id: 'ak47_gold',
    weaponId: 'ak47',
    name: '24K Solid Gold',
    tier: 4,
    tierLabel: 'Prestige',
    unlockPoints: 2200,
    modelUrl: '/models/weapons/ak47_gold.glb',
    swatchHex: '#FACC15',
    finishNotes: 'Mirror-polished 24K gold receiver with dark walnut furniture.',
  },
  // SCAR-H Battle Rifle (7.62 NATO) — 3 grouped SCAR models!
  {
    id: 'scar_h_stock',
    weaponId: 'scar_h',
    name: 'Desert Tan SCAR-H',
    tier: 1,
    tierLabel: 'Standard',
    unlockPoints: 0,
    modelUrl: '/models/weapons/scar_h_stock.glb',
    swatchHex: '#C28B4E',
    finishNotes: 'Factory desert tan & matte black SCAR-H chassis.',
  },
  {
    id: 'scar_kingkong',
    weaponId: 'scar_h',
    name: 'KingKong Armored Titanium',
    tier: 3,
    tierLabel: 'Carbon / Exotic',
    unlockPoints: 950,
    modelUrl: '/models/weapons/scar_kingkong.glb',
    swatchHex: '#A18A5E',
    finishNotes: 'Heavy brushed bronze-olive titanium armor plating.',
  },
  {
    id: 'scar_drop_the_bass',
    weaponId: 'scar_h',
    name: 'Drop The Bass Neon Exotic',
    tier: 4,
    tierLabel: 'Prestige',
    unlockPoints: 1850,
    modelUrl: '/models/weapons/scar_drop_the_bass.glb',
    swatchHex: '#C026D3',
    finishNotes: 'Vibrant neon violet, electric lime & magenta exotic finish.',
  },
  // Suppressed Precision Marksman
  {
    id: 'marksman_carbon',
    weaponId: 'plasma_marksman',
    name: 'Stealth Carbon Marksman',
    tier: 1,
    tierLabel: 'Standard',
    unlockPoints: 0,
    modelUrl: '/models/weapons/plasma_rifle_scifi.glb',
    swatchHex: '#10B981',
    finishNotes: 'Suppressed carbon precision marksman platform.',
  },
  // AWP Bolt-Action Sniper (.338 Lapua)
  {
    id: 'awp_obsidian',
    weaponId: 'ranger_dmr',
    name: 'Obsidian Matte AWP',
    tier: 1,
    tierLabel: 'Standard',
    unlockPoints: 0,
    modelUrl: '/models/weapons/awp_black_sniper.glb',
    swatchHex: '#8B5CF6',
    finishNotes: 'Factory matte black .338 Lapua bolt-action precision sniper.',
  },
] as const;

export function getSkinsForWeapon(weaponId: WeaponId): WeaponSkinSpec[] {
  return WEAPON_SKINS.filter((s) => s.weaponId === weaponId);
}

export function getDefaultSkinForWeapon(weaponId: WeaponId): WeaponSkinSpec {
  const list = getSkinsForWeapon(weaponId);
  return list.find((s) => s.unlockPoints === 0) ?? list[0] ?? WEAPON_SKINS[0]!;
}

export function getWeaponSkinById(skinId: string | undefined, weaponId: WeaponId): WeaponSkinSpec {
  if (skinId) {
    const exact = WEAPON_SKINS.find((s) => s.id === skinId && s.weaponId === weaponId);
    if (exact) return exact;
  }
  return getDefaultSkinForWeapon(weaponId);
}

export function getUnlockedWeaponsForPoints(points: number): WeaponId[] {
  const safePts = Math.max(0, points);
  return ALL_WEAPON_IDS.filter((id) => safePts >= WEAPON_UNLOCK_POINTS[id]);
}

export const COMBAT_RULES = {
  BASE_HP: 200,
  STARTING_SHIELD: 0,
  MAX_SHIELD: 50,
  HIT_REGION: 'body_and_head' as const,
  ALLOW_HEAD_TARGETING: true as const,
  BASE_KILL_POINTS: 100,
  HEADSHOT_BONUS_MULTIPLIER: 1.3,
  RESPAWN_DELAY_MS: 5000,
  SPAWN_PROTECTION_MS: 3000,
  PICKUP_HOLD_MS: 700,
  MIN_MARKER_CONFIDENCE: 0.72,
  MAX_AIM_ASSIST_SLOWDOWN: 0,
} as const;

export type LootType =
  | 'small_medkit'
  | 'large_medkit'
  | 'shield_cell'
  | 'energy_cells'
  | 'weapon_pod'
  | 'scan_pulse'
  | 'intel_core';

export interface LootSpec {
  type: LootType;
  name: string;
  healHp?: number;
  restoreShield?: number;
  energyPercent?: number;
  description: string;
}

export const LOOT_SPECS: Record<LootType, LootSpec> = {
  small_medkit: {
    type: 'small_medkit',
    name: 'Small Med Kit',
    healHp: 40,
    description: 'Restores 40 HP via teal recharge ring; cancels on incoming damage.',
  },
  large_medkit: {
    type: 'large_medkit',
    name: 'Large Med Kit',
    healHp: 90,
    description: 'Restores 90 HP via teal recharge ring; cancels on incoming damage.',
  },
  shield_cell: {
    type: 'shield_cell',
    name: 'Shield Cell',
    restoreShield: 25,
    description: 'Restores 25 temporary holographic shield (max 50).',
  },
  energy_cells: {
    type: 'energy_cells',
    name: 'Energy Cells',
    energyPercent: 100,
    description: 'Replenishes reserve pulse blaster energy cells.',
  },
  weapon_pod: {
    type: 'weapon_pod',
    name: 'Weapon Pod',
    description: 'Grants a temporary alternate pulse blaster.',
  },
  scan_pulse: {
    type: 'scan_pulse',
    name: 'Scan Pulse',
    description: 'Briefly pings the approximate direction of verified enrolled opponents only.',
  },
  intel_core: {
    type: 'intel_core',
    name: 'Intel Core',
    description: 'Objective energy core returned to team base in Intel Run.',
  },
};

export type GameModeId =
  | 'training'
  | 'duel_1v1'
  | 'free_for_all'
  | 'squad_clash'
  | 'cover_control'
  | 'intel_run'
  | 'custom_nvn'
  | 'last_pack_standing';

export type MissionType =
  | 'eliminations'
  | 'points_target'
  | 'headshot_bounty'
  | 'uplink_capture'
  | 'intel_run'
  | 'supply_control'
  | 'reboot_ally'
  | 'sudden_death';

export type CoverMode = 'manual_anchors' | 'enhanced_ar_assisted';

export type LootDensity = 'low' | 'standard' | 'high';

export interface GameModeSpec {
  id: GameModeId;
  name: string;
  tagline: string;
  minTeamSize: number;
  maxTeamSize: number;
  defaultTeamSize: number;
  defaultMatchDurationSec: number;
  defaultScoreLimit: number;
  defaultMission: MissionType;
  respawnsEnabled: boolean;
  futureMode?: boolean;
}

export const GAME_MODES: Record<GameModeId, GameModeSpec> = {
  training: {
    id: 'training',
    name: 'Training',
    tagline: 'Solo calibration, cover check, and holographic target practice.',
    minTeamSize: 1,
    maxTeamSize: 1,
    defaultTeamSize: 1,
    defaultMatchDurationSec: 300,
    defaultScoreLimit: 10,
    defaultMission: 'eliminations',
    respawnsEnabled: true,
  },
  duel_1v1: {
    id: 'duel_1v1',
    name: 'Private 1v1',
    tagline: 'Head-to-head human duel in a private room — zero AI drones. First to 7 or 5 min.',
    minTeamSize: 1,
    maxTeamSize: 1,
    defaultTeamSize: 1,
    defaultMatchDurationSec: 300,
    defaultScoreLimit: 7,
    defaultMission: 'eliminations',
    respawnsEnabled: true,
  },
  free_for_all: {
    id: 'free_for_all',
    name: 'Free-for-All',
    tagline: 'Every player for themselves! Eliminate any opponent to earn points and hit the room milestone first.',
    minTeamSize: 1,
    maxTeamSize: 8,
    defaultTeamSize: 4,
    defaultMatchDurationSec: 420,
    defaultScoreLimit: 10,
    defaultMission: 'eliminations',
    respawnsEnabled: true,
  },
  squad_clash: {
    id: 'squad_clash',
    name: 'Squad vs. Squad',
    tagline: 'Team-based 1v1 through 8v8 combat with friendly/enemy distinction and shared squad mission goals.',
    minTeamSize: 1,
    maxTeamSize: 8,
    defaultTeamSize: 4,
    defaultMatchDurationSec: 480,
    defaultScoreLimit: 20,
    defaultMission: 'eliminations',
    respawnsEnabled: true,
  },
  cover_control: {
    id: 'cover_control',
    name: 'Cover Control',
    tagline: 'Capture and defend holographic uplinks positioned around mapped cover.',
    minTeamSize: 1,
    maxTeamSize: 8,
    defaultTeamSize: 2,
    defaultMatchDurationSec: 480,
    defaultScoreLimit: 100,
    defaultMission: 'uplink_capture',
    respawnsEnabled: true,
  },
  intel_run: {
    id: 'intel_run',
    name: 'Intel Run',
    tagline: 'Retrieve holographic Intel Cores from cover zones and return them to base.',
    minTeamSize: 1,
    maxTeamSize: 8,
    defaultTeamSize: 2,
    defaultMatchDurationSec: 480,
    defaultScoreLimit: 5,
    defaultMission: 'intel_run',
    respawnsEnabled: true,
  },
  custom_nvn: {
    id: 'custom_nvn',
    name: 'Custom Room',
    tagline: 'Host controls team sizes (1v1–8v8), timer, score limit, map, and mission.',
    minTeamSize: 1,
    maxTeamSize: 8,
    defaultTeamSize: 2,
    defaultMatchDurationSec: 420,
    defaultScoreLimit: 15,
    defaultMission: 'eliminations',
    respawnsEnabled: true,
  },
  last_pack_standing: {
    id: 'last_pack_standing',
    name: 'Last Pack Standing',
    tagline: 'Future mode: no respawns, strictly limited to a pre-approved bounded arena.',
    minTeamSize: 1,
    maxTeamSize: 4,
    defaultTeamSize: 2,
    defaultMatchDurationSec: 360,
    defaultScoreLimit: 1,
    defaultMission: 'sudden_death',
    respawnsEnabled: false,
    futureMode: true,
  },
};

export const WEAPON_STATES = [
  'unequipped',
  'equip',
  'idle',
  'fire',
  'empty',
  'reload',
  'swap',
] as const;

export type WeaponState = (typeof WEAPON_STATES)[number];

export const MATCH_STATES = [
  'lobby',
  'safety_check',
  'arena_setup',
  'calibration',
  'countdown',
  'active',
  'paused',
  'results',
  'closed',
] as const;

export type MatchState = (typeof MATCH_STATES)[number];

export const NON_PHOTO_AVATARS = [
  { id: 'wolf-crest', label: 'Alpha Strike', family: 'wolves' },
  { id: 'ember-hound', label: 'Ember Pulse', family: 'wolves' },
  { id: 'claw-visor', label: 'Crimson Visor', family: 'wolves' },
  { id: 'cinder-prism', label: 'Cinder Prism', family: 'wolves' },
  { id: 'eagle-crest', label: 'Bravo Wing', family: 'eagles' },
  { id: 'aero-chevron', label: 'Aero Chevron', family: 'eagles' },
  { id: 'glider-visor', label: 'Cobalt Visor', family: 'eagles' },
  { id: 'cobalt-spark', label: 'Cobalt Spark', family: 'eagles' },
] as const;

export type AvatarId = (typeof NON_PHOTO_AVATARS)[number]['id'];

export interface SafetyChecklistItem {
  id: string;
  title: string;
  detail: string;
}

export const SAFETY_CHECKLIST_ITEMS: readonly SafetyChecklistItem[] = [
  {
    id: 'safe_physical_area',
    title: 'Designated Safe Play Area',
    detail:
      'I am playing in an approved private indoor or outdoor space away from roads, moving vehicles, traffic, stairs, water, construction, and crowds.',
  },
  {
    id: 'safe_cover_conduct',
    title: 'Safe Cover & Obstacle Conduct',
    detail:
      'I will only use stationary, safe obstacles for cover and will never climb on, enter, crawl under, or touch vehicles or hazardous objects.',
  },
  {
    id: 'local_camera_bystanders',
    title: 'On-Device Privacy & Bystander Exclusion',
    detail:
      'I understand raw camera frames stay strictly on-device, unknown bystanders are never labeled or targetable, and only consenting players with match markers join gameplay.',
  },
  {
    id: 'immediate_pause_control',
    title: 'Safety Pause Commitment',
    detail:
      'I will respect Safety Pause, Boundary Alerts, and Stop Camera immediately whenever a bystander enters or conditions change.',
  },
] as const;
