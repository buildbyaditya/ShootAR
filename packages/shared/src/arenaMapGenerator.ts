import { ALL_WEAPON_IDS, COMBAT_RULES, WEAPONS, type WeaponId } from './constants.js';
import type { CoverVolume, Vec3 } from './schemas/arena.js';
import type {
  ArenaDrone,
  ArenaIntentRequest,
  ArenaLootItem,
  ArenaMap,
  ArenaMode,
  ArenaPlayerRuntime,
  ArenaSessionState,
  AuthoritativeMatchMode,
} from './schemas/arenaMap.js';

/**
 * Deterministic 32-bit FNV-1a hash + Mulberry32 PRNG so every client and server
 * derives identical ArenaMap object IDs, coordinates, rarities, and symmetry from one seed.
 */
function hashSeed(seed: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function createPrng(seed: string): () => number {
  let a = hashSeed(seed) || 1;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeOctagonBoundary(radius: number) {
  const pts: Array<{ x: number; z: number }> = [];
  for (let i = 0; i < 8; i++) {
    const angle = (Math.PI * 2 * i) / 8 + Math.PI / 8;
    pts.push({
      x: Number((Math.cos(angle) * radius).toFixed(2)),
      z: Number((Math.sin(angle) * radius).toFixed(2)),
    });
  }
  return pts;
}

export function generateDeterministicArenaMap(params: {
  id: string;
  mode: ArenaMode;
  seed: string;
  roomId?: string | null;
  matchMode?: AuthoritativeMatchMode;
  aiEnabled?: boolean;
  teamSize?: number;
  maxPlayers?: number;
  mapPresetId?: string;
  radiusMeters?: number;
  calibrationMarkerId?: string;
}): ArenaMap {
  const rng = createPrng(`${params.seed}:${params.mode}`);
  const teamSize = Math.max(1, Math.min(8, Math.round(params.teamSize ?? 1)));
  const resolvedMatchMode: AuthoritativeMatchMode =
    params.matchMode ??
    (params.roomId
      ? teamSize === 1
        ? 'PRIVATE_1V1'
        : 'TEAM_PVP'
      : params.mode === 'battle_royale'
        ? 'BATTLE_ROYALE'
        : 'SOLO_TRAINING');
  const isPrivatePvp =
    resolvedMatchMode === 'PRIVATE_1V1' ||
    resolvedMatchMode === 'PRIVATE_SQUAD' ||
    resolvedMatchMode === 'TEAM_PVP';
  const aiEnabled =
    typeof params.aiEnabled === 'boolean'
      ? isPrivatePvp
        ? false
        : params.aiEnabled
      : !isPrivatePvp;
  const maxPlayers = params.maxPlayers ?? (isPrivatePvp ? teamSize * 2 : 16);
  const mapPresetId = params.mapPresetId ?? 'outpost_ridge';

  const radius =
    params.radiusMeters ??
    (isPrivatePvp
      ? Math.max(20, 18 + teamSize * 2)
      : params.mode === 'battle_royale' || params.mode === 'solo'
        ? 28
        : 20);
  const calibrationMarkerId =
    params.calibrationMarkerId ?? `SHOOTAR-ORIGIN-${params.seed.slice(0, 6).toUpperCase()}`;

  // Scalable Team A (wolves) vs Team B (eagles) formation spawns supporting 1v1 up to 8v8 (16 players)!
  // Opposing formations face each other directly along Z so every player immediately sees opponents cleanly.
  const spawnCountPerTeam = isPrivatePvp ? Math.max(2, teamSize) : 4;
  const spawnZ = isPrivatePvp ? (teamSize <= 2 ? 4.8 : teamSize <= 4 ? 7.5 : 10.5) : radius * 0.55;
  const spawnSpacingX = teamSize <= 2 ? 2.4 : teamSize <= 4 ? 2.2 : 2.0;

  const spawnPoints: ArenaMap['spawnPoints'] = [];
  for (let i = 0; i < spawnCountPerTeam; i++) {
    const offsetX = Number(((i - (spawnCountPerTeam - 1) / 2) * spawnSpacingX).toFixed(2));
    const rowJitterZ = (i % 2) * (teamSize > 4 ? 1.8 : 0.4);
    spawnPoints.push({
      id: `spawn-wolves-${i + 1}`,
      team: 'wolves' as const,
      label: `Team A Spawn ${i + 1}`,
      position: { x: offsetX, y: 0, z: Number((spawnZ + rowJitterZ).toFixed(2)) },
      headingDeg: 0,
    });
  }
  for (let i = 0; i < spawnCountPerTeam; i++) {
    const offsetX = Number(((i - (spawnCountPerTeam - 1) / 2) * spawnSpacingX).toFixed(2));
    const rowJitterZ = (i % 2) * (teamSize > 4 ? 1.8 : 0.4);
    spawnPoints.push({
      id: `spawn-eagles-${i + 1}`,
      team: 'eagles' as const,
      label: `Team B Spawn ${i + 1}`,
      position: { x: offsetX, y: 0, z: Number((-spawnZ - rowJitterZ).toFixed(2)) },
      headingDeg: 180,
    });
  }

  const teamBases = [
    {
      id: 'base-wolves',
      team: 'wolves' as const,
      label: 'Team A Base',
      position: { x: 0, y: 0, z: Number((spawnZ + 2.5).toFixed(2)) },
      radiusMeters: 3.5,
    },
    {
      id: 'base-eagles',
      team: 'eagles' as const,
      label: 'Team B Base',
      position: { x: 0, y: 0, z: Number((-spawnZ - 2.5).toFixed(2)) },
      radiusMeters: 3.5,
    },
  ];

  // Symmetric safe-approved manual cover volumes positioned on flanks in team PvP so central duel sightlines stay clean!
  const flankX = Math.max(5.4, Math.min(12, spawnCountPerTeam * 1.15 + 3.6));
  const coverVolumes: CoverVolume[] = isPrivatePvp
    ? [
        {
          id: 'cover-left-barrier',
          type: 'barrier',
          label: 'West Tactical Barrier',
          position: { x: -flankX, y: 0.75, z: 0 },
          rotation: { x: 0, y: 0.25, z: 0 },
          dimensions: { width: 2.8, height: 1.4, depth: 0.6 },
          source: 'manual_host',
          safetyApproved: true,
        },
        {
          id: 'cover-right-barrier',
          type: 'barrier',
          label: 'East Tactical Barrier',
          position: { x: flankX, y: 0.75, z: 0 },
          rotation: { x: 0, y: -0.25, z: 0 },
          dimensions: { width: 2.8, height: 1.4, depth: 0.6 },
          source: 'manual_host',
          safetyApproved: true,
        },
        {
          id: 'cover-north-pillar',
          type: 'cylinder',
          label: 'North Flank Pillar',
          position: { x: -(flankX * 0.85), y: 1.0, z: -(spawnZ * 0.55) },
          rotation: { x: 0, y: 0, z: 0 },
          dimensions: { width: 1.3, height: 2.0, depth: 1.3 },
          source: 'manual_host',
          safetyApproved: true,
        },
        {
          id: 'cover-south-pillar',
          type: 'cylinder',
          label: 'South Flank Pillar',
          position: { x: flankX * 0.85, y: 1.0, z: spawnZ * 0.55 },
          rotation: { x: 0, y: 0, z: 0 },
          dimensions: { width: 1.3, height: 2.0, depth: 1.3 },
          source: 'manual_host',
          safetyApproved: true,
        },
      ]
    : [
        {
          id: 'cover-center-barrier',
          type: 'barrier',
          label: 'Central Holo Barrier',
          position: { x: 0, y: 0.75, z: 0 },
          rotation: { x: 0, y: 0.4, z: 0 },
          dimensions: { width: 4.2, height: 1.5, depth: 0.6 },
          source: 'manual_host',
          safetyApproved: true,
        },
        {
          id: 'cover-wolves-crate',
          type: 'box',
          label: 'Team A Flank Crate',
          position: { x: -radius * 0.34, y: 0.65, z: radius * 0.22 },
          rotation: { x: 0, y: 0, z: 0 },
          dimensions: { width: 2.2, height: 1.3, depth: 1.4 },
          source: 'manual_host',
          safetyApproved: true,
        },
        {
          id: 'cover-eagles-crate',
          type: 'box',
          label: 'Team B Flank Crate',
          position: { x: radius * 0.34, y: 0.65, z: -radius * 0.22 },
          rotation: { x: 0, y: 0, z: 0 },
          dimensions: { width: 2.2, height: 1.3, depth: 1.4 },
          source: 'manual_host',
          safetyApproved: true,
        },
        {
          id: 'cover-north-pillar',
          type: 'cylinder',
          label: 'North Holo Pillar',
          position: { x: -radius * 0.25, y: 1.0, z: -radius * 0.36 },
          rotation: { x: 0, y: 0, z: 0 },
          dimensions: { width: 1.4, height: 2.0, depth: 1.4 },
          source: 'manual_host',
          safetyApproved: true,
        },
        {
          id: 'cover-south-pillar',
          type: 'cylinder',
          label: 'South Holo Pillar',
          position: { x: radius * 0.25, y: 1.0, z: radius * 0.36 },
          rotation: { x: 0, y: 0, z: 0 },
          dimensions: { width: 1.4, height: 2.0, depth: 1.4 },
          source: 'manual_host',
          safetyApproved: true,
        },
      ];

  // Symmetric approved loot zones adjacent to cover (never inside obstacles!)
  const lootZones = [
    {
      id: 'lz-wolves-supply',
      label: 'Wolves Cover Supply',
      position: { x: -radius * 0.42, y: 0, z: radius * 0.36 },
      radiusMeters: 2.4,
      symmetryGroup: 'wolves_side' as const,
      safetyApproved: true as const,
    },
    {
      id: 'lz-eagles-supply',
      label: 'Eagles Cover Supply',
      position: { x: radius * 0.42, y: 0, z: -radius * 0.36 },
      radiusMeters: 2.4,
      symmetryGroup: 'eagles_side' as const,
      safetyApproved: true as const,
    },
    {
      id: 'lz-north-cache',
      label: 'North Pillar Cache',
      position: { x: -radius * 0.16, y: 0, z: -radius * 0.44 },
      radiusMeters: 2.2,
      symmetryGroup: 'neutral_center' as const,
      safetyApproved: true as const,
    },
    {
      id: 'lz-south-cache',
      label: 'South Pillar Cache',
      position: { x: radius * 0.16, y: 0, z: radius * 0.44 },
      radiusMeters: 2.2,
      symmetryGroup: 'neutral_center' as const,
      safetyApproved: true as const,
    },
    {
      id: 'lz-center-vault',
      label: 'Central Holo Vault',
      position: { x: 0, y: 0, z: -2.4 },
      radiusMeters: 2.6,
      symmetryGroup: 'neutral_center' as const,
      safetyApproved: true as const,
    },
  ];

  const podWeapons: WeaponId[] = ['arc_smg', 'plasma_marksman', 'ranger_dmr', 'scatter_pulse', 'sidearm'];
  const wolvesPodWeapon = podWeapons[Math.floor(rng() * podWeapons.length)] ?? 'arc_smg';
  const eaglesPodWeapon = wolvesPodWeapon; // Symmetric starting weapon pod parity!
  const centerPodWeapon = podWeapons[(Math.floor(rng() * podWeapons.length) + 1) % podWeapons.length] ?? 'ranger_dmr';

  const jitter = () => Number(((rng() - 0.5) * 0.9).toFixed(2));

  // Complete mapped loot categories: ammo_cells, weapon_pod, small_medkit, large_medkit, shield_cell, intel_core
  const lootItems: ArenaLootItem[] = [
    // Symmetric Wolves starting side (cover-adjacent)
    {
      id: 'loot-wolves-ammo-1',
      zoneId: 'lz-wolves-supply',
      category: 'ammo_cells',
      label: 'Energy Cells (Wolves)',
      rarity: 'common',
      position: { x: -radius * 0.44 + jitter(), y: 0.45, z: radius * 0.34 },
      coverAdjacent: true,
      ownerPlayerId: null,
      collectedAtTs: null,
      respawnAtTs: null,
    },
    {
      id: 'loot-wolves-med-small',
      zoneId: 'lz-wolves-supply',
      category: 'small_medkit',
      label: 'Small Medkit (+40 HP)',
      rarity: 'common',
      position: { x: -radius * 0.39, y: 0.45, z: radius * 0.41 + jitter() },
      coverAdjacent: true,
      ownerPlayerId: null,
      collectedAtTs: null,
      respawnAtTs: null,
    },
    {
      id: 'loot-wolves-shield',
      zoneId: 'lz-wolves-supply',
      category: 'shield_cell',
      label: 'Shield Cell (+25)',
      rarity: 'uncommon',
      position: { x: -radius * 0.48, y: 0.45, z: radius * 0.28 },
      coverAdjacent: true,
      ownerPlayerId: null,
      collectedAtTs: null,
      respawnAtTs: null,
    },
    {
      id: 'loot-wolves-weapon',
      zoneId: 'lz-wolves-supply',
      category: 'weapon_pod',
      label: `Weapon Pod: ${WEAPONS[wolvesPodWeapon].name}`,
      weaponId: wolvesPodWeapon,
      rarity: 'uncommon',
      position: { x: -radius * 0.35, y: 0.55, z: radius * 0.46 },
      coverAdjacent: true,
      ownerPlayerId: null,
      collectedAtTs: null,
      respawnAtTs: null,
    },

    // Symmetric Eagles starting side (exact mirrored value!)
    {
      id: 'loot-eagles-ammo-1',
      zoneId: 'lz-eagles-supply',
      category: 'ammo_cells',
      label: 'Energy Cells (Eagles)',
      rarity: 'common',
      position: { x: radius * 0.44 - jitter(), y: 0.45, z: -radius * 0.34 },
      coverAdjacent: true,
      ownerPlayerId: null,
      collectedAtTs: null,
      respawnAtTs: null,
    },
    {
      id: 'loot-eagles-med-small',
      zoneId: 'lz-eagles-supply',
      category: 'small_medkit',
      label: 'Small Medkit (+40 HP)',
      rarity: 'common',
      position: { x: radius * 0.39, y: 0.45, z: -radius * 0.41 - jitter() },
      coverAdjacent: true,
      ownerPlayerId: null,
      collectedAtTs: null,
      respawnAtTs: null,
    },
    {
      id: 'loot-eagles-shield',
      zoneId: 'lz-eagles-supply',
      category: 'shield_cell',
      label: 'Shield Cell (+25)',
      rarity: 'uncommon',
      position: { x: radius * 0.48, y: 0.45, z: -radius * 0.28 },
      coverAdjacent: true,
      ownerPlayerId: null,
      collectedAtTs: null,
      respawnAtTs: null,
    },
    {
      id: 'loot-eagles-weapon',
      zoneId: 'lz-eagles-supply',
      category: 'weapon_pod',
      label: `Weapon Pod: ${WEAPONS[eaglesPodWeapon].name}`,
      weaponId: eaglesPodWeapon,
      rarity: 'uncommon',
      position: { x: radius * 0.35, y: 0.55, z: -radius * 0.46 },
      coverAdjacent: true,
      ownerPlayerId: null,
      collectedAtTs: null,
      respawnAtTs: null,
    },

    // High-value neutral caches near cover pillars & center
    {
      id: 'loot-north-med-large',
      zoneId: 'lz-north-cache',
      category: 'large_medkit',
      label: 'Large Medkit (+90 HP)',
      rarity: 'rare',
      position: { x: -radius * 0.14, y: 0.5, z: -radius * 0.46 },
      coverAdjacent: true,
      ownerPlayerId: null,
      collectedAtTs: null,
      respawnAtTs: null,
    },
    {
      id: 'loot-south-med-large',
      zoneId: 'lz-south-cache',
      category: 'large_medkit',
      label: 'Large Medkit (+90 HP)',
      rarity: 'rare',
      position: { x: radius * 0.14, y: 0.5, z: radius * 0.46 },
      coverAdjacent: true,
      ownerPlayerId: null,
      collectedAtTs: null,
      respawnAtTs: null,
    },
    {
      id: 'loot-center-weapon-rare',
      zoneId: 'lz-center-vault',
      category: 'weapon_pod',
      label: `Rare Pod: ${WEAPONS[centerPodWeapon].name}`,
      weaponId: centerPodWeapon,
      rarity: 'rare',
      position: { x: 1.6, y: 0.6, z: -2.4 },
      coverAdjacent: true,
      ownerPlayerId: null,
      collectedAtTs: null,
      respawnAtTs: null,
    },
    {
      id: 'loot-center-intel-core',
      zoneId: 'lz-center-vault',
      category: 'intel_core',
      label: 'Holographic Intel Core',
      rarity: 'objective',
      position: { x: -1.6, y: 0.65, z: -2.4 },
      coverAdjacent: true,
      ownerPlayerId: null,
      collectedAtTs: null,
      respawnAtTs: null,
    },
  ];

  const checkpoints = [
    {
      id: 'cp-alpha',
      label: 'Checkpoint Alpha (North Ridge)',
      position: { x: -radius * 0.3, y: 0, z: -radius * 0.3 },
      radiusMeters: 3.0,
      controllingTeam: null,
      captureProgress: 0,
      contested: false,
    },
    {
      id: 'cp-bravo',
      label: 'Checkpoint Bravo (Wildlands Core)',
      position: { x: 0, y: 0, z: 3.2 },
      radiusMeters: 3.2,
      controllingTeam: null,
      captureProgress: 0,
      contested: false,
    },
    {
      id: 'cp-charlie',
      label: 'Checkpoint Charlie (South Glade)',
      position: { x: radius * 0.3, y: 0, z: radius * 0.3 },
      radiusMeters: 3.0,
      controllingTeam: null,
      captureProgress: 0,
      contested: false,
    },
  ];

  const objectives = [
    {
      id: 'obj-uplink-central',
      kind: 'uplink' as const,
      label: 'Central Holo Uplink',
      position: { x: 0, y: 0, z: -4.2 },
      radiusMeters: 3.2,
      controllingTeam: null,
      progress: 0,
      completed: false,
    },
    {
      id: 'obj-capture-supply',
      kind: 'capture_zone' as const,
      label: 'Supply Control Zone',
      position: { x: radius * 0.18, y: 0, z: 4.5 },
      radiusMeters: 3.5,
      controllingTeam: null,
      progress: 0,
      completed: false,
    },
    {
      id: 'obj-intel-delivery',
      kind: 'intel_delivery' as const,
      label: 'Intel Core Relay',
      position: { x: -radius * 0.18, y: 0, z: 4.5 },
      radiusMeters: 3.0,
      controllingTeam: null,
      progress: 0,
      completed: false,
    },
  ];

  const respawnBeacons = [
    {
      id: 'beacon-wolves',
      team: 'wolves' as const,
      label: 'Wolves Safe Respawn Beacon',
      position: { x: -radius * 0.62, y: 0, z: radius * 0.48 },
      active: true,
    },
    {
      id: 'beacon-eagles',
      team: 'eagles' as const,
      label: 'Eagles Safe Respawn Beacon',
      position: { x: radius * 0.62, y: 0, z: -radius * 0.48 },
      active: true,
    },
  ];

  // STRICT SERVER RULE: AI bots and drones are NEVER generated in PRIVATE_1V1 or PRIVATE_SQUAD!
  // AR virtual boxed dolls / holo_opponent dummies REMOVED: real players are recognized live via on-device Pose CV!
  const targets: ArenaMap['targets'] = [];

  const nowTs = Date.now();
  const droneCount = !aiEnabled ? 0 : params.mode === 'battle_royale' ? 5 : 4;
  const drones: ArenaDrone[] = [];
  for (let i = 0; i < droneCount; i++) {
    const isBoss = i === droneCount - 1 && (params.mode === 'battle_royale' || params.mode === 'solo');
    const isInterceptor = !isBoss && i % 2 === 1;
    const angle = i === 0 ? 0.08 : Number(((i / droneCount) * Math.PI * 2 + rng() * 0.25).toFixed(3));
    const orbitRadius = isBoss ? 9.4 : isInterceptor ? 7.4 : Number((5.6 + (i % 3) * 0.9).toFixed(2));
    const heightY = isBoss ? 2.5 : Number((1.85 + (i % 3) * 0.35).toFixed(2));
    const maxHp = isBoss ? 260 : isInterceptor ? 110 : 75;
    const maxShield = isBoss ? 100 : isInterceptor ? 45 : 0;
    drones.push({
      id: `drone-${params.seed.slice(0, 6)}-${i + 1}`,
      kind: isBoss ? 'boss' : isInterceptor ? 'interceptor' : 'scout',
      name: isBoss ? 'Warden Boss Drone' : isInterceptor ? `Bulwark Drone ${i + 1}` : `Scout Drone ${i + 1}`,
      position: {
        x: Number((Math.sin(angle) * orbitRadius).toFixed(2)),
        y: heightY,
        z: Number((-Math.cos(angle) * orbitRadius).toFixed(2)),
      },
      orbitAngle: angle,
      orbitRadius,
      orbitSpeed: isBoss ? 0.26 : (i % 2 === 0 ? 1 : -1) * (isInterceptor ? 0.48 : 0.36),
      heightY,
      hp: maxHp,
      maxHp,
      shield: maxShield,
      maxShield,
      movementState: 'patrol',
      targetPlayerId: null,
      spawnTimeTs: nowTs,
      respawnAtTs: null,
      rewardScore: isBoss ? 5 : isInterceptor ? 2 : 1,
    });
  }

  return {
    version: 1,
    id: params.id,
    mode: params.mode,
    matchMode: resolvedMatchMode,
    aiEnabled,
    teamSize,
    maxPlayers,
    playerCombat: true,
    mapPresetId,
    roomId: params.roomId ?? null,
    calibrationMarkerId,
    origin: { position: [0, 0, 0], rotationY: 0, scale: 1 },
    boundary: {
      radiusMeters: radius,
      safeZoneCurrentRadiusMeters: radius,
      polygon: makeOctagonBoundary(radius),
      verifiedByHost: true,
    },
    spawnPoints,
    teamBases,
    coverVolumes,
    lootZones,
    lootItems,
    checkpoints,
    objectives,
    respawnBeacons,
    targets,
    drones,
    seed: params.seed,
    revision: 1,
    updatedAt: new Date().toISOString(),
  };
}

export function createInitialPlayerRuntime(params: {
  playerId: string;
  displayName: string;
  team: 'wolves' | 'eagles';
  map: ArenaMap;
  slotIndex?: number;
}): ArenaPlayerRuntime {
  const teamSpawns = params.map.spawnPoints.filter((s) => s.team === params.team);
  const spawn =
    teamSpawns[(params.slotIndex ?? 0) % Math.max(1, teamSpawns.length)] ??
    params.map.spawnPoints[0]!;
  const defaultLoadout: WeaponId[] = [...ALL_WEAPON_IDS];
  const initialYawRad = Number(((spawn.headingDeg * Math.PI) / 180).toFixed(3));
  const nowTs = Date.now();

  return {
    playerId: params.playerId,
    displayName: params.displayName,
    team: params.team,
    hp: COMBAT_RULES.BASE_HP,
    shield: COMBAT_RULES.STARTING_SHIELD,
    activeWeapon: 'pulse_carbine',
    loadout: defaultLoadout,
    ammoInMag: WEAPONS.pulse_carbine.magazineCells,
    reserveAmmo: WEAPONS.pulse_carbine.magazineCells * 4,
    smallMedkits: 2,
    largeMedkits: 1,
    shieldCells: 2,
    intelCores: 0,
    eliminations: 0,
    headshots: 0,
    points: 0,
    deaths: 0,
    assists: 0,
    shotsFired: 0,
    hits: 0,
    damageDealt: 0,
    score: 0,
    healingDone: 0,
    objectiveScore: 0,
    ready: true,
    calibrated: false,
    cameraActive: false,
    position: { ...spawn.position },
    velocity: { x: 0, y: 0, z: 0 },
    headingYawRad: initialYawRad,
    animState: 'idle',
    lastAckSeq: 0,
    lastFireAtTs: 0,
    connected: true,
    connectionState: 'CONNECTED',
    lastSeenAtTs: nowTs,
    disconnectGraceUntilTs: null,
    lastDamagedByPlayerId: null,
    lastDamagedAtTs: null,
    lastDamageAmount: 0,
    lastHitCritical: false,
  };
}

/**
 * Simple AABB ray intersection for server-authoritative cover blocking check.
 */
function rayHitsCoverBeforeTarget(
  origin: Vec3,
  targetPos: Vec3,
  coverVolumes: CoverVolume[],
): CoverVolume | null {
  const dx = targetPos.x - origin.x;
  const dy = targetPos.y - origin.y;
  const dz = targetPos.z - origin.z;
  const targetDist = Math.hypot(dx, dy, dz);
  if (targetDist < 0.01) return null;

  const dirX = dx / targetDist;
  const dirY = dy / targetDist;
  const dirZ = dz / targetDist;

  for (const cov of coverVolumes) {
    const halfW = cov.dimensions.width / 2;
    const halfH = cov.dimensions.height / 2;
    const halfD = cov.dimensions.depth / 2;
    const minX = cov.position.x - halfW;
    const maxX = cov.position.x + halfW;
    const minY = cov.position.y - halfH;
    const maxY = cov.position.y + halfH;
    const minZ = cov.position.z - halfD;
    const maxZ = cov.position.z + halfD;

    let tmin = 0;
    let tmax = targetDist;

    const axes: Array<[number, number, number, number]> = [
      [origin.x, dirX, minX, maxX],
      [origin.y, dirY, minY, maxY],
      [origin.z, dirZ, minZ, maxZ],
    ];
    let hit = true;
    for (const [o, d, minB, maxB] of axes) {
      if (Math.abs(d) < 1e-6) {
        if (o < minB || o > maxB) {
          hit = false;
          break;
        }
      } else {
        let t1 = (minB - o) / d;
        let t2 = (maxB - o) / d;
        if (t1 > t2) [t1, t2] = [t2, t1];
        tmin = Math.max(tmin, t1);
        tmax = Math.min(tmax, t2);
        if (tmin > tmax) {
          hit = false;
          break;
        }
      }
    }
    if (hit && tmin > 0.2 && tmin < targetDist - 0.2) {
      return cov;
    }
  }
  return null;
}

export interface ArenaIntentOutcome {
  ok: boolean;
  status: number;
  event: string;
  message: string;
  details?: Record<string, unknown>;
}

/**
 * Server-authoritative reducer for all Arena intents (fire, reload, swap, pickup lock,
 * heal, checkpoint/objective capture, calibration, camera start, leave).
 */
export function applyArenaIntent(
  session: ArenaSessionState,
  playerId: string,
  rawIntent: ArenaIntentRequest,
): ArenaIntentOutcome {
  // Room hit-zone rule: in BODY_ONLY rooms (small indoor spaces) head hits are strictly downgraded to body hits server-side
  const intent: ArenaIntentRequest =
    session.hitZoneMode === 'body_only' && rawIntent.hitZone === 'head'
      ? { ...rawIntent, hitZone: 'body' }
      : rawIntent;
  const player = session.players[playerId];
  if (!player) {
    return { ok: false, status: 403, event: 'error', message: 'Player is not enrolled in this arena.' };
  }

  const now = Date.now();
  // Ensure teamStats is always initialized on older/migrated snapshots
  if (!session.teamStats) {
    session.teamStats = {
      wolves: { kills: 0, headshots: 0, damage: 0, objectives: 0, score: session.scores.wolves },
      eagles: { kills: 0, headshots: 0, damage: 0, objectives: 0, score: session.scores.eagles },
    };
  }
  // STRICT SERVER INVARIANT: All PvP modes (FFA + 1v1..8v8 Squad) NEVER spawn or retain AI drones!
  const isFreeForAll =
    session.matchMode === 'FREE_FOR_ALL' || session.arenaMap.matchMode === 'FREE_FOR_ALL';
  const isPrivatePvp =
    isFreeForAll ||
    session.matchMode === 'PRIVATE_1V1' ||
    session.matchMode === 'PRIVATE_SQUAD' ||
    session.matchMode === 'TEAM_PVP' ||
    session.arenaMap.matchMode === 'PRIVATE_1V1' ||
    session.arenaMap.matchMode === 'PRIVATE_SQUAD' ||
    session.arenaMap.matchMode === 'TEAM_PVP' ||
    session.aiEnabled === false ||
    session.arenaMap.aiEnabled === false;

  if (!session.teamStats) {
    session.teamStats = {
      wolves: { kills: 0, headshots: 0, damage: 0, objectives: 0, score: 0 },
      eagles: { kills: 0, headshots: 0, damage: 0, objectives: 0, score: 0 },
    };
  }
  const missionType = session.missionType ?? 'eliminations';
  const missionTarget = session.missionTarget ?? session.scores.scoreLimit;

  const evaluateMissionWin = (actor: ArenaPlayerRuntime): boolean => {
    if (isFreeForAll) {
      const progress =
        missionType === 'points_target'
          ? actor.points
          : missionType === 'headshot_bounty'
            ? actor.headshots
            : actor.eliminations;
      if (progress >= missionTarget) {
        session.matchState = 'results';
        session.winnerPlayerId = actor.playerId;
        session.winnerDisplayName = actor.displayName;
        session.winnerTeam = actor.team;
        return true;
      }
      return false;
    }
    const ts = session.teamStats[actor.team];
    const teamProgress =
      missionType === 'points_target'
        ? ts.score
        : missionType === 'headshot_bounty'
          ? (ts.headshots ?? 0)
          : session.scores[actor.team];
    if (teamProgress >= missionTarget) {
      session.matchState = 'results';
      session.winnerTeam = actor.team;
      session.winnerPlayerId = actor.playerId;
      session.winnerDisplayName = actor.displayName;
      return true;
    }
    return false;
  };

  if (isPrivatePvp) {
    session.aiEnabled = false;
    session.arenaMap.aiEnabled = false;
    session.arenaMap.drones = [];
    session.arenaMap.targets = [];
  } else {
    // Respawn expired targets and server-owned virtual drones automatically in AI-enabled modes
    for (const tgt of session.arenaMap.targets) {
      if (tgt.eliminatedUntilTs && tgt.eliminatedUntilTs <= now) {
        tgt.hp = tgt.maxHp;
        tgt.shield = tgt.maxShield;
        tgt.eliminatedUntilTs = null;
      }
    }
    if (!Array.isArray(session.arenaMap.drones)) {
      session.arenaMap.drones = [];
    }
    for (const d of session.arenaMap.drones) {
      if (d.respawnAtTs && d.respawnAtTs <= now) {
        d.hp = d.maxHp;
        d.shield = d.maxShield;
        d.movementState = 'patrol';
        d.respawnAtTs = null;
        d.spawnTimeTs = now;
      }
    }
  }

  // Handle explicit disconnect/reconnect lifecycle BEFORE marking player seen
  if (intent.type === 'disconnectIntent') {
    player.connected = false;
    player.connectionState = 'RECONNECT_GRACE';
    player.disconnectGraceUntilTs = now + 45_000;
    session.lastCombatEvent = {
      seq: session.arenaMap.revision + 1,
      type: 'disconnect',
      actorId: playerId,
      targetId: null,
      headshot: false,
      pointsAwarded: 0,
      amount: 0,
      critical: false,
      ts: now,
    };
    session.arenaMap.revision += 1;
    session.arenaMap.updatedAt = new Date().toISOString();
    return {
      ok: true,
      status: 200,
      event: 'player.disconnected',
      message: `${player.displayName} disconnected (reconnect grace active, no AI replacement).`,
    };
  }

  if (intent.type === 'reconnectIntent') {
    player.connected = true;
    player.connectionState = 'RECONNECTED';
    player.lastSeenAtTs = now;
    player.disconnectGraceUntilTs = null;
    session.lastCombatEvent = {
      seq: session.arenaMap.revision + 1,
      type: 'reconnect',
      actorId: playerId,
      targetId: null,
      headshot: false,
      pointsAwarded: 0,
      amount: 0,
      critical: false,
      ts: now,
    };
    session.arenaMap.revision += 1;
    session.arenaMap.updatedAt = new Date().toISOString();
    return {
      ok: true,
      status: 200,
      event: 'player.reconnected',
      message: `${player.displayName} reconnected with authoritative state preserved.`,
    };
  }

  // Keep player presence fresh (and auto-recover from grace state on activity)
  if (!player.connected && player.connectionState === 'RECONNECT_GRACE') {
    player.connected = true;
    player.connectionState = 'RECONNECTED';
    player.disconnectGraceUntilTs = null;
  } else {
    player.connected = true;
    player.connectionState = 'CONNECTED';
  }
  player.lastSeenAtTs = now;

  // Evaluate silent disconnect grace on peer players (never delete or replace with AI!)
  for (const peer of Object.values(session.players)) {
    if (peer.playerId === playerId) continue;
    if (peer.connected && peer.lastSeenAtTs > 0 && now - peer.lastSeenAtTs > 15_000) {
      peer.connected = false;
      peer.connectionState = 'RECONNECT_GRACE';
      peer.disconnectGraceUntilTs = now + 45_000;
    }
  }

  if (intent.type === 'heartbeat') {
    return { ok: true, status: 200, event: 'heartbeat', message: 'Connected.' };
  }

  // Gently contract Battle Royale safe-zone boundary within approved arena limits
  if (session.arenaMap.mode === 'battle_royale' && session.matchState === 'active') {
    const elapsedRatio = Math.min(
      1,
      Math.max(0, (now - session.startedAtTs) / Math.max(1, session.endsAtTs - session.startedAtTs)),
    );
    const minSafe = Math.max(6, session.arenaMap.boundary.radiusMeters * 0.35);
    session.arenaMap.boundary.safeZoneCurrentRadiusMeters = Number(
      (
        session.arenaMap.boundary.radiusMeters -
        (session.arenaMap.boundary.radiusMeters - minSafe) * elapsedRatio * 0.65
      ).toFixed(2),
    );
  }

  if (intent.seq > (player.lastAckSeq ?? 0)) {
    player.lastAckSeq = intent.seq;
  }

  if (intent.playerPosition) {
    // Speed-limit anti-teleport guard (clamps max step per sync tick to 8m)
    const dx = intent.playerPosition.x - player.position.x;
    const dz = intent.playerPosition.z - player.position.z;
    const step = Math.hypot(dx, dz);
    const maxStep = 8.0;
    const clampedX = step > maxStep ? player.position.x + (dx / step) * maxStep : intent.playerPosition.x;
    const clampedZ = step > maxStep ? player.position.z + (dz / step) * maxStep : intent.playerPosition.z;
    player.velocity = {
      x: Number((clampedX - player.position.x).toFixed(2)),
      y: 0,
      z: Number((clampedZ - player.position.z).toFixed(2)),
    };
    player.position = {
      x: Number(clampedX.toFixed(2)),
      y: 0,
      z: Number(clampedZ.toFixed(2)),
    };
  }
  if (typeof intent.headingYawRad === 'number' && Number.isFinite(intent.headingYawRad)) {
    player.headingYawRad = Number(intent.headingYawRad.toFixed(3));
  }

  // Server-authoritative drone AI state evaluation (patrol -> investigate -> pursue -> retreat)
  for (const d of session.arenaMap.drones) {
    if (d.movementState === 'despawned' || d.respawnAtTs) continue;
    const distToPlayer = Math.hypot(d.position.x - player.position.x, d.position.z - player.position.z);
    if (d.hp / d.maxHp < 0.3) {
      d.movementState = 'retreat';
    } else if (distToPlayer < 8.5) {
      d.movementState = 'pursue';
      d.targetPlayerId = playerId;
    } else if (distToPlayer < 14) {
      d.movementState = 'investigate';
      d.targetPlayerId = playerId;
    } else {
      d.movementState = 'patrol';
      d.targetPlayerId = null;
    }
  }

  switch (intent.type) {
    case 'aimIntent': {
      player.animState = 'aim';
      session.arenaMap.revision += 1;
      session.arenaMap.updatedAt = new Date().toISOString();
      return { ok: true, status: 200, event: 'playerStateUpdated', message: 'Aim updated.' };
    }

    case 'safetyPause': {
      const nextPaused = intent.paused ?? session.matchState !== 'paused';
      session.matchState = nextPaused ? 'paused' : 'active';
      session.arenaMap.revision += 1;
      session.arenaMap.updatedAt = new Date().toISOString();
      return {
        ok: true,
        status: 200,
        event: 'system.safety_pause',
        message: nextPaused ? 'Match paused safely.' : 'Match resumed.',
      };
    }

    case 'moveIntent': {
      player.animState = 'move';
      const distFromOrigin = Math.hypot(player.position.x, player.position.z);
      const outsideSafeZone = distFromOrigin > session.arenaMap.boundary.safeZoneCurrentRadiusMeters;
      session.arenaMap.revision += 1;
      session.arenaMap.updatedAt = new Date().toISOString();
      return {
        ok: true,
        status: 200,
        event: outsideSafeZone ? 'system.boundary_warning' : 'playerStateUpdated',
        message: outsideSafeZone ? 'RETURN TO PLAY AREA' : 'Position updated.',
        details: { outsideSafeZone, distanceFromOrigin: Number(distFromOrigin.toFixed(2)) },
      };
    }

    case 'readyUp':
      player.ready = true;
      if (session.matchState === 'loading') session.matchState = 'active';
      break;

    case 'startCamera':
      player.cameraActive = true;
      break;

    case 'calibrationComplete':
      player.calibrated = true;
      if (session.matchState === 'calibrating' || session.matchState === 'loading') {
        session.matchState = 'active';
      }
      break;

    case 'swapWeaponIntent':
    case 'weaponSwitchIntent': {
      const nextWeapon = intent.weaponId;
      if (!nextWeapon || !player.loadout.includes(nextWeapon)) {
        return { ok: false, status: 400, event: 'ui.error', message: 'Weapon not in player loadout.' };
      }
      player.activeWeapon = nextWeapon;
      player.ammoInMag = WEAPONS[nextWeapon].magazineCells;
      player.animState = 'swap';
      session.arenaMap.revision += 1;
      session.arenaMap.updatedAt = new Date().toISOString();
      return { ok: true, status: 200, event: 'weapon.swap', message: `Swapped to ${WEAPONS[nextWeapon].name}.` };
    }

    case 'reloadIntent': {
      const spec = WEAPONS[player.activeWeapon];
      const needed = spec.magazineCells - player.ammoInMag;
      if (needed <= 0) {
        return { ok: true, status: 200, event: 'weapon.reload_complete', message: 'Magazine already full.' };
      }
      const refill = Math.min(needed, Math.max(player.reserveAmmo, spec.magazineCells));
      player.ammoInMag = Math.min(spec.magazineCells, player.ammoInMag + refill);
      player.reserveAmmo = Math.max(0, player.reserveAmmo - refill);
      session.arenaMap.revision += 1;
      session.arenaMap.updatedAt = new Date().toISOString();
      return { ok: true, status: 200, event: 'weapon.reload_complete', message: `${spec.name} recharged.` };
    }

    case 'fireIntent': {
      if (session.matchState === 'paused') {
        return { ok: false, status: 409, event: 'system.safety_pause', message: 'Match is paused.' };
      }
      const spec = WEAPONS[player.activeWeapon];
      // Anti-cheat fire-rate cadence guard (rejects impossible rapid-fire packets)
      const minCadenceMs = Math.floor(spec.fireIntervalMs * 0.55);
      if (player.lastFireAtTs > 0 && now - player.lastFireAtTs < minCadenceMs) {
        return { ok: false, status: 429, event: 'rateLimited', message: 'Fire rate limit exceeded.' };
      }
      if (player.ammoInMag <= 0) {
        return { ok: false, status: 409, event: 'weapon.empty', message: 'Energy cells depleted. Reload required.' };
      }
      player.lastFireAtTs = now;
      player.ammoInMag -= 1;
      player.shotsFired = (player.shotsFired ?? 0) + 1;

      const isSniperHeadshot =
        spec.category === 'sniper' && intent.hitZone === 'head';

      if (intent.targetId) {
        // 1. Server-authoritative virtual AR Drone hit validation (ONLY when AI is enabled AND strict center crosshair hit!)
        const targetDrone = !isPrivatePvp
          ? session.arenaMap.drones.find((d) => d.id === intent.targetId)
          : undefined;
        if (targetDrone && targetDrone.movementState !== 'despawned' && !targetDrone.respawnAtTs) {
          const hadShield = targetDrone.shield > 0;
          const isCritical = spec.scopeMode === 'sniper_hold_release' && Boolean(intent.scoped);
          const rawDmg = isCritical
            ? Math.round(spec.damagePerHit * 1.28)
            : spec.damagePerHit;
          let dmg = rawDmg;
          const shieldAbsorb = Math.min(targetDrone.shield, dmg);
          targetDrone.shield -= shieldAbsorb;
          dmg -= shieldAbsorb;
          targetDrone.hp = Math.max(0, targetDrone.hp - dmg);
          const shieldBroken = hadShield && targetDrone.shield === 0;

          player.hits = (player.hits ?? 0) + 1;
          player.damageDealt = (player.damageDealt ?? 0) + rawDmg;
          session.teamStats[player.team].damage += rawDmg;

          let eliminated = false;
          let pointsAwarded = 0;
          if (targetDrone.hp === 0) {
            eliminated = true;
            targetDrone.movementState = 'despawned';
            targetDrone.respawnAtTs = now + 12_000;
            player.eliminations += 1;
            pointsAwarded = COMBAT_RULES.BASE_KILL_POINTS;
            player.points = (player.points ?? 0) + pointsAwarded;
            player.score = (player.score ?? 0) + pointsAwarded;
            session.scores[player.team] += targetDrone.rewardScore;
            session.teamStats[player.team].kills += 1;
            session.teamStats[player.team].score += pointsAwarded;
          } else {
            targetDrone.movementState = 'engage';
            targetDrone.targetPlayerId = playerId;
          }

          player.animState = 'fire';
          session.arenaMap.revision += 1;
          session.arenaMap.updatedAt = new Date().toISOString();
          return {
            ok: true,
            status: 200,
            event: eliminated
              ? 'player.eliminated'
              : shieldBroken
                ? 'shield.break'
                : 'hitConfirmed',
            message: eliminated
              ? `${targetDrone.name} destroyed (+${pointsAwarded} pts)`
              : `Drone spark hit (-${rawDmg}).`,
            details: {
              targetId: targetDrone.id,
              targetType: 'DRONE',
              targetKind: targetDrone.kind,
              hitZone: intent.hitZone ?? 'body',
              headshot: false,
              pointsAwarded,
              damageApplied: rawDmg,
              critical: isCritical,
              shieldAbsorbed: shieldAbsorb,
              shieldBroken,
              remainingHp: targetDrone.hp,
              remainingShield: targetDrone.shield,
              rewardScore: eliminated ? targetDrone.rewardScore : 0,
              eliminated,
            },
          };
        }

        // 2. Real Human Multiplayer Opponent (Free-for-All OR Squad vs. Squad!)
        const targetPeer = intent.targetId !== playerId ? session.players[intent.targetId] : undefined;
        const targetBot =
          !targetPeer && !isPrivatePvp
            ? session.arenaMap.targets.find((t) => t.id === intent.targetId)
            : undefined;

        const isValidEnemyPeer =
          Boolean(targetPeer) &&
          targetPeer!.hp > 0 &&
          (isFreeForAll || targetPeer!.team !== player.team);

        if (targetPeer && isValidEnemyPeer) {
          if (!targetPeer.connected && targetPeer.connectionState === 'RECONNECT_GRACE') {
            return {
              ok: false,
              status: 409,
              event: 'opponent.reconnecting',
              message: `${targetPeer.displayName} is reconnecting — combat paused briefly.`,
            };
          }

          const hadShield = targetPeer.shield > 0;
          const isHeadHit = intent.hitZone === 'head';
          const isLimbHit = intent.hitZone === 'limbs';
          const isCritical =
            isSniperHeadshot ||
            isHeadHit ||
            (spec.scopeMode === 'sniper_hold_release' && Boolean(intent.scoped));
          // Sniper Headshot = instant one-shot elimination regardless of remaining HP!
          // Non-sniper head = 1.5x critical; torso = 1.0x; limbs = 0.65x.
          const totalDamage = isSniperHeadshot
            ? targetPeer.hp + targetPeer.shield
            : isHeadHit
              ? Math.round(spec.damagePerHit * 1.5)
              : isLimbHit
                ? Math.max(1, Math.round(spec.damagePerHit * 0.65))
                : isCritical
                  ? Math.round(spec.damagePerHit * 1.28)
                  : spec.damagePerHit;
          let dmg = totalDamage;
          const shieldAbsorb = Math.min(targetPeer.shield, dmg);
          targetPeer.shield -= shieldAbsorb;
          dmg -= shieldAbsorb;
          targetPeer.hp = Math.max(0, targetPeer.hp - dmg);
          const shieldBroken = hadShield && targetPeer.shield === 0;

          targetPeer.lastDamagedByPlayerId = playerId;
          targetPeer.lastDamagedAtTs = now;
          targetPeer.lastDamageAmount = totalDamage;
          targetPeer.lastHitCritical = isCritical;
          targetPeer.animState = 'hit';

          player.hits = (player.hits ?? 0) + 1;
          player.damageDealt = (player.damageDealt ?? 0) + totalDamage;
          session.teamStats[player.team].damage += totalDamage;

          let eliminated = false;
          let matchEnded = false;
          let pointsAwarded = 0;
          if (targetPeer.hp === 0) {
            eliminated = true;
            player.eliminations += 1;
            if (isSniperHeadshot) {
              player.headshots = (player.headshots ?? 0) + 1;
              session.teamStats[player.team].headshots = (session.teamStats[player.team].headshots ?? 0) + 1;
            }
            pointsAwarded = isSniperHeadshot
              ? Math.round(COMBAT_RULES.BASE_KILL_POINTS * COMBAT_RULES.HEADSHOT_BONUS_MULTIPLIER)
              : COMBAT_RULES.BASE_KILL_POINTS;
            player.points = (player.points ?? 0) + pointsAwarded;
            player.score = (player.score ?? 0) + pointsAwarded;
            targetPeer.deaths = (targetPeer.deaths ?? 0) + 1;
            session.scores[player.team] += 1;
            session.teamStats[player.team].kills += 1;
            session.teamStats[player.team].score += pointsAwarded;

            if (evaluateMissionWin(player)) {
              matchEnded = true;
              targetPeer.animState = 'deactivate';
            } else {
              // Respawn eliminated opponent at pure 200 HP
              const peerTeamSpawns = session.arenaMap.spawnPoints.filter((s) => s.team === targetPeer.team);
              const peerSpawn =
                peerTeamSpawns[targetPeer.deaths % Math.max(1, peerTeamSpawns.length)] ??
                session.arenaMap.spawnPoints[0]!;
              targetPeer.hp = COMBAT_RULES.BASE_HP;
              targetPeer.shield = COMBAT_RULES.STARTING_SHIELD;
              targetPeer.position = { ...peerSpawn.position };
              targetPeer.animState = 'respawn';
            }
          }

          player.animState = 'fire';
          session.lastCombatEvent = {
            seq: session.arenaMap.revision + 1,
            type: eliminated ? 'elimination' : shieldBroken ? 'shield_break' : 'hit',
            actorId: playerId,
            targetId: targetPeer.playerId,
            weaponId: player.activeWeapon,
            origin: intent.origin ?? { ...player.position, y: 1.5 },
            targetType: 'HUMAN_PVP',
            hitZone: intent.hitZone ?? 'body',
            headshot: isSniperHeadshot,
            pointsAwarded,
            impactScreen: intent.impactScreen,
            amount: totalDamage,
            critical: isCritical,
            ts: now,
          };
          session.arenaMap.revision += 1;
          session.arenaMap.updatedAt = new Date().toISOString();
          return {
            ok: true,
            status: 200,
            event: eliminated
              ? 'player.eliminated'
              : shieldBroken
                ? 'shield.break'
                : 'hitConfirmed',
            message: isSniperHeadshot
              ? `HEADSHOT! ${targetPeer.displayName} eliminated (+${pointsAwarded} pts)`
              : eliminated
                ? `${targetPeer.displayName} eliminated (+${pointsAwarded} pts)!`
                : `Hit ${targetPeer.displayName} (-${totalDamage} HP).`,
            details: {
              targetId: targetPeer.playerId,
              targetType: 'HUMAN_PVP',
              targetKind: 'player',
              hitZone: intent.hitZone ?? 'body',
              headshot: isSniperHeadshot,
              pointsAwarded,
              damageApplied: totalDamage,
              critical: isCritical,
              shieldAbsorbed: shieldAbsorb,
              shieldBroken,
              remainingHp: targetPeer.hp,
              remainingShield: targetPeer.shield,
              eliminated,
              matchEnded,
            },
          };
        }

        if (targetBot && !targetBot.eliminatedUntilTs) {
          const rawDmg = isSniperHeadshot ? targetBot.hp + targetBot.shield : spec.damagePerHit;
          let dmg = rawDmg;
          const shieldAbsorb = Math.min(targetBot.shield, dmg);
          targetBot.shield -= shieldAbsorb;
          dmg -= shieldAbsorb;
          targetBot.hp = Math.max(0, targetBot.hp - dmg);

          let eliminated = false;
          let pointsAwarded = 0;
          if (targetBot.hp === 0) {
            eliminated = true;
            targetBot.eliminatedUntilTs = now + COMBAT_RULES.RESPAWN_DELAY_MS;
            player.eliminations += 1;
            if (isSniperHeadshot) player.headshots = (player.headshots ?? 0) + 1;
            pointsAwarded = isSniperHeadshot
              ? Math.round(COMBAT_RULES.BASE_KILL_POINTS * COMBAT_RULES.HEADSHOT_BONUS_MULTIPLIER)
              : COMBAT_RULES.BASE_KILL_POINTS;
            player.points = (player.points ?? 0) + pointsAwarded;
            player.score = (player.score ?? 0) + pointsAwarded;
            session.scores[player.team] += 1;
          }

          session.arenaMap.revision += 1;
          session.arenaMap.updatedAt = new Date().toISOString();
          return {
            ok: true,
            status: 200,
            event: eliminated ? 'player.eliminated' : 'hitConfirmed',
            message: eliminated
              ? `${targetBot.displayName} eliminated!`
              : `Hit confirmed (${rawDmg} dmg).`,
            details: {
              targetId: targetBot.id,
              hitZone: intent.hitZone ?? 'body',
              headshot: isSniperHeadshot,
              pointsAwarded,
              damageApplied: rawDmg,
              shieldAbsorbed: shieldAbsorb,
              remainingHp: targetBot.hp,
              remainingShield: targetBot.shield,
              eliminated,
            },
          };
        }
      }

      // 3. On-Device OpenCV Live Camera Human Target (200 HP per detected person + Sniper 1-shot Headshot!)
      if (intent.cvTargetId) {
        if (!session.cvTargets) session.cvTargets = {};
        let cvTarget = session.cvTargets[intent.cvTargetId];
        if (!cvTarget) {
          cvTarget = {
            id: intent.cvTargetId,
            hp: COMBAT_RULES.BASE_HP,
            maxHp: COMBAT_RULES.BASE_HP,
            eliminatedCount: 0,
          };
          session.cvTargets[intent.cvTargetId] = cvTarget;
        }
        const isHeadHit = intent.hitZone === 'head';
        const isLimbHit = intent.hitZone === 'limbs';
        const totalDamage = isSniperHeadshot
          ? cvTarget.hp
          : isHeadHit
            ? Math.round(spec.damagePerHit * 1.5)
            : isLimbHit
              ? Math.max(1, Math.round(spec.damagePerHit * 0.65))
              : spec.damagePerHit;
        cvTarget.hp = Math.max(0, cvTarget.hp - totalDamage);
        player.hits = (player.hits ?? 0) + 1;
        player.damageDealt = (player.damageDealt ?? 0) + totalDamage;
        session.teamStats[player.team].damage += totalDamage;

        let eliminated = false;
        let matchEnded = false;
        let pointsAwarded = 0;
        if (cvTarget.hp === 0) {
          eliminated = true;
          cvTarget.eliminatedCount += 1;
          cvTarget.hp = COMBAT_RULES.BASE_HP;
          player.eliminations += 1;
          if (isSniperHeadshot) {
            player.headshots = (player.headshots ?? 0) + 1;
            session.teamStats[player.team].headshots = (session.teamStats[player.team].headshots ?? 0) + 1;
          }
          pointsAwarded = isSniperHeadshot
            ? Math.round(COMBAT_RULES.BASE_KILL_POINTS * COMBAT_RULES.HEADSHOT_BONUS_MULTIPLIER)
            : COMBAT_RULES.BASE_KILL_POINTS;
          player.points = (player.points ?? 0) + pointsAwarded;
          player.score = (player.score ?? 0) + pointsAwarded;
          session.scores[player.team] += 1;
          session.teamStats[player.team].kills += 1;
          session.teamStats[player.team].score += pointsAwarded;
          matchEnded = evaluateMissionWin(player);
        }

        session.lastCombatEvent = {
          seq: session.arenaMap.revision + 1,
          type: eliminated ? 'elimination' : 'hit',
          actorId: playerId,
          targetId: intent.cvTargetId,
          weaponId: player.activeWeapon,
          origin: intent.origin ?? { ...player.position, y: 1.5 },
          targetType: 'HUMAN_PVP',
          hitZone: intent.hitZone ?? 'body',
          headshot: isSniperHeadshot,
          pointsAwarded,
          impactScreen: intent.impactScreen,
          amount: totalDamage,
          critical: isSniperHeadshot,
          ts: now,
        };
        session.arenaMap.revision += 1;
        session.arenaMap.updatedAt = new Date().toISOString();
        return {
          ok: true,
          status: 200,
          event: eliminated ? 'player.eliminated' : 'hitConfirmed',
          message: isSniperHeadshot
            ? `HEADSHOT! (+${pointsAwarded} pts)`
            : eliminated
              ? `Eliminated (+${pointsAwarded} pts)`
              : `-${totalDamage} HP`,
          details: {
            targetId: intent.cvTargetId,
            targetType: 'HUMAN_PVP',
            targetKind: 'cv_human',
            hitZone: intent.hitZone ?? 'body',
            headshot: isSniperHeadshot,
            pointsAwarded,
            damageApplied: totalDamage,
            critical: isSniperHeadshot,
            remainingHp: cvTarget.hp,
            eliminated,
            matchEnded,
          },
        };
      }

      // Broadcast server-validated fire event (MISS: 0 damage) so remote players hear spatialized gunfire
      session.lastCombatEvent = {
        seq: session.arenaMap.revision + 1,
        type: 'fire',
        actorId: playerId,
        targetId: null,
        weaponId: player.activeWeapon,
        origin: intent.origin ?? { ...player.position, y: 1.5 },
        headshot: false,
        pointsAwarded: 0,
        amount: 0,
        critical: false,
        ts: now,
      };
      session.arenaMap.revision += 1;
      return { ok: true, status: 200, event: 'weapon.fire', message: 'Shot discharged.' };
    }

    case 'pickupIntent': {
      const loot = session.arenaMap.lootItems.find((item) => item.id === intent.lootId);
      if (!loot) {
        return { ok: false, status: 404, event: 'loot.denied', message: 'Loot object not found.' };
      }
      // Server ownership lock: a pickup can NEVER be collected twice!
      if (loot.ownerPlayerId !== null || loot.collectedAtTs !== null) {
        return {
          ok: false,
          status: 409,
          event: 'loot.denied',
          message: 'Loot already acquired by another player.',
        };
      }

      loot.ownerPlayerId = playerId;
      loot.collectedAtTs = now;
      loot.respawnAtTs = now + 45_000;

      switch (loot.category) {
        case 'ammo_cells':
          player.reserveAmmo += WEAPONS[player.activeWeapon].magazineCells * 2;
          break;
        case 'small_medkit':
          player.smallMedkits += 1;
          break;
        case 'large_medkit':
          player.largeMedkits += 1;
          break;
        case 'shield_cell':
          player.shieldCells += 1;
          break;
        case 'weapon_pod':
          if (loot.weaponId) {
            if (!player.loadout.includes(loot.weaponId)) {
              player.loadout.push(loot.weaponId);
            }
            player.activeWeapon = loot.weaponId;
            player.ammoInMag = WEAPONS[loot.weaponId].magazineCells;
          }
          break;
        case 'intel_core':
          player.intelCores += 1;
          player.objectiveScore += 100;
          break;
      }

      session.arenaMap.revision += 1;
      session.arenaMap.updatedAt = new Date().toISOString();
      return {
        ok: true,
        status: 200,
        event: loot.rarity === 'rare' ? 'loot.rare_found' : 'loot.pickup',
        message: `Collected ${loot.label}.`,
        details: { lootId: loot.id, category: loot.category },
      };
    }

    case 'healIntent': {
      const kind = intent.healItem ?? 'small_medkit';
      if (kind === 'small_medkit') {
        if (player.smallMedkits <= 0) {
          return { ok: false, status: 409, event: 'heal.denied', message: 'No small medkits available.' };
        }
        player.smallMedkits -= 1;
        const before = player.hp;
        player.hp = Math.min(COMBAT_RULES.BASE_HP, player.hp + 40);
        player.healingDone += Math.max(0, player.hp - before);
      } else if (kind === 'large_medkit') {
        if (player.largeMedkits <= 0) {
          return { ok: false, status: 409, event: 'heal.denied', message: 'No large medkits available.' };
        }
        player.largeMedkits -= 1;
        const before = player.hp;
        player.hp = Math.min(COMBAT_RULES.BASE_HP, player.hp + 90);
        player.healingDone += Math.max(0, player.hp - before);
      } else {
        if (player.shieldCells <= 0) {
          return { ok: false, status: 409, event: 'heal.denied', message: 'No shield cells available.' };
        }
        player.shieldCells -= 1;
        player.shield = Math.min(COMBAT_RULES.MAX_SHIELD, player.shield + 25);
      }
      session.arenaMap.revision += 1;
      session.arenaMap.updatedAt = new Date().toISOString();
      return {
        ok: true,
        status: 200,
        event: kind === 'shield_cell' ? 'shield.restore' : 'heal.complete',
        message: kind === 'shield_cell' ? 'Shield restored (+25).' : 'Health restored.',
      };
    }

    case 'objectiveInteractIntent': {
      if (intent.checkpointId) {
        const cp = session.arenaMap.checkpoints.find((c) => c.id === intent.checkpointId);
        if (!cp) {
          return { ok: false, status: 404, event: 'ui.error', message: 'Checkpoint not found.' };
        }
        cp.captureProgress = Math.min(1, Number((cp.captureProgress + 0.5).toFixed(2)));
        cp.contested = cp.captureProgress < 1;
        if (cp.captureProgress >= 1) {
          cp.controllingTeam = player.team;
          cp.contested = false;
          player.objectiveScore += 150;
          player.score = (player.score ?? 0) + 150;
          session.scores[player.team] += 2;
          session.teamStats[player.team].objectives += 1;
          session.teamStats[player.team].score = session.scores[player.team];
        }
        session.arenaMap.revision += 1;
        session.arenaMap.updatedAt = new Date().toISOString();
        return {
          ok: true,
          status: 200,
          event:
            cp.captureProgress >= 1
              ? player.team === 'wolves'
                ? 'checkpoint.captured.wolves'
                : 'checkpoint.captured.eagles'
              : 'checkpoint.entered',
          message:
            cp.captureProgress >= 1
              ? `${cp.label} captured by ${player.team === 'wolves' ? 'Wolves' : 'Eagles'}!`
              : `Capturing ${cp.label} (${Math.round(cp.captureProgress * 100)}%).`,
        };
      }

      if (intent.objectiveId) {
        const obj = session.arenaMap.objectives.find((o) => o.id === intent.objectiveId);
        if (!obj) {
          return { ok: false, status: 404, event: 'ui.error', message: 'Objective not found.' };
        }
        obj.progress = Math.min(1, Number((obj.progress + 0.5).toFixed(2)));
        if (obj.progress >= 1 && !obj.completed) {
          obj.completed = true;
          obj.controllingTeam = player.team;
          player.objectiveScore += 200;
          player.score = (player.score ?? 0) + 200;
          session.scores[player.team] += 3;
          session.teamStats[player.team].objectives += 1;
          session.teamStats[player.team].score = session.scores[player.team];
        }
        session.arenaMap.revision += 1;
        session.arenaMap.updatedAt = new Date().toISOString();
        return {
          ok: true,
          status: 200,
          event: obj.completed ? 'objective.secured' : 'objective.uplink_progress',
          message: obj.completed
            ? `${obj.label} secured!`
            : `Advancing ${obj.label} (${Math.round(obj.progress * 100)}%).`,
        };
      }
      return { ok: false, status: 400, event: 'ui.error', message: 'Specify checkpointId or objectiveId.' };
    }

    case 'leaveMatch':
      session.matchState = 'results';
      session.arenaMap.revision += 1;
      session.arenaMap.updatedAt = new Date().toISOString();
      return { ok: true, status: 200, event: 'matchEnded', message: 'Match ended safely.' };
  }

  session.arenaMap.revision += 1;
  session.arenaMap.updatedAt = new Date().toISOString();
  return { ok: true, status: 200, event: 'ok', message: 'State updated.' };
}
