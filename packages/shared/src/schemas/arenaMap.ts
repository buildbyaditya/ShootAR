import { z } from 'zod';
import { CoverVolumeSchema, Vec2Schema, Vec3Schema } from './arena.js';
import { TeamIdSchema, WeaponIdSchema } from './events.js';

export const ArenaModeSchema = z.enum(['shooting', 'battle_royale', 'ar_camera', 'solo']);
export type ArenaMode = z.infer<typeof ArenaModeSchema>;

export const AuthoritativeMatchModeSchema = z.enum([
  'SOLO_TRAINING',
  'PRIVATE_1V1',
  'PRIVATE_SQUAD',
  'TEAM_PVP',
  'FREE_FOR_ALL',
  'BATTLE_ROYALE',
]);
export type AuthoritativeMatchMode = z.infer<typeof AuthoritativeMatchModeSchema>;

export const PlayerConnectionStateSchema = z.enum([
  'CONNECTED',
  'DISCONNECTED',
  'RECONNECT_GRACE',
  'RECONNECTED',
]);
export type PlayerConnectionState = z.infer<typeof PlayerConnectionStateSchema>;

export const ArenaLootCategorySchema = z.enum([
  'ammo_cells',
  'weapon_pod',
  'small_medkit',
  'large_medkit',
  'shield_cell',
  'intel_core',
]);

export const ArenaLootRaritySchema = z.enum(['common', 'uncommon', 'rare', 'objective']);

export const ArenaSpawnPointSchema = z.object({
  id: z.string(),
  team: z.enum(['wolves', 'eagles', 'solo']),
  label: z.string(),
  position: Vec3Schema,
  headingDeg: z.number(),
});

export const ArenaTeamBaseSchema = z.object({
  id: z.string(),
  team: TeamIdSchema,
  label: z.string(),
  position: Vec3Schema,
  radiusMeters: z.number().positive(),
});

export const ArenaLootZoneSchema = z.object({
  id: z.string(),
  label: z.string(),
  position: Vec3Schema,
  radiusMeters: z.number().positive(),
  symmetryGroup: z.enum(['wolves_side', 'eagles_side', 'neutral_center']),
  safetyApproved: z.literal(true),
});

export const ArenaLootItemSchema = z.object({
  id: z.string(),
  zoneId: z.string(),
  category: ArenaLootCategorySchema,
  label: z.string(),
  weaponId: WeaponIdSchema.optional(),
  rarity: ArenaLootRaritySchema,
  position: Vec3Schema,
  coverAdjacent: z.boolean(),
  ownerPlayerId: z.string().nullable(),
  collectedAtTs: z.number().int().nullable(),
  respawnAtTs: z.number().int().nullable(),
});

export const ArenaCheckpointSchema = z.object({
  id: z.string(),
  label: z.string(),
  position: Vec3Schema,
  radiusMeters: z.number().positive(),
  controllingTeam: TeamIdSchema.nullable(),
  captureProgress: z.number().min(0).max(1),
  contested: z.boolean(),
});

export const ArenaObjectiveSchema = z.object({
  id: z.string(),
  kind: z.enum(['uplink', 'capture_zone', 'intel_delivery']),
  label: z.string(),
  position: Vec3Schema,
  radiusMeters: z.number().positive(),
  controllingTeam: TeamIdSchema.nullable(),
  progress: z.number().min(0).max(1),
  completed: z.boolean(),
});

export const ArenaRespawnBeaconSchema = z.object({
  id: z.string(),
  team: TeamIdSchema,
  label: z.string(),
  position: Vec3Schema,
  active: z.boolean(),
});

export const ArenaTargetSchema = z.object({
  id: z.string(),
  kind: z.enum(['training_dummy', 'holo_opponent']),
  team: TeamIdSchema,
  displayName: z.string(),
  markerToken: z.string(),
  position: Vec3Schema,
  hp: z.number().int().min(0).max(200),
  maxHp: z.number().int().positive(),
  shield: z.number().int().min(0).max(50),
  maxShield: z.number().int().nonnegative(),
  eliminatedUntilTs: z.number().int().nullable(),
});

export const ArenaDroneSchema = z.object({
  id: z.string(),
  kind: z.enum(['scout', 'interceptor', 'boss']),
  name: z.string(),
  position: Vec3Schema,
  orbitAngle: z.number(),
  orbitRadius: z.number().positive(),
  orbitSpeed: z.number(),
  heightY: z.number(),
  hp: z.number().int().min(0),
  maxHp: z.number().int().positive(),
  shield: z.number().int().min(0),
  maxShield: z.number().int().nonnegative(),
  movementState: z.enum(['patrol', 'investigate', 'pursue', 'retreat', 'engage', 'evade', 'stunned', 'despawned']),
  targetPlayerId: z.string().nullable(),
  spawnTimeTs: z.number().int(),
  respawnAtTs: z.number().int().nullable(),
  rewardScore: z.number().int().positive(),
});

export const ArenaOriginSchema = z.object({
  position: z.tuple([z.number(), z.number(), z.number()]).default([0, 0, 0]),
  rotationY: z.number().default(0),
  scale: z.number().positive().default(1),
});

export const ArenaBoundarySchema = z.object({
  radiusMeters: z.number().positive(),
  safeZoneCurrentRadiusMeters: z.number().positive(),
  polygon: z.array(Vec2Schema).min(3),
  verifiedByHost: z.boolean(),
});

export const ArenaMapSchema = z.object({
  version: z.number().int().positive().default(1),
  id: z.string(),
  mode: ArenaModeSchema,
  matchMode: AuthoritativeMatchModeSchema.default('SOLO_TRAINING'),
  aiEnabled: z.boolean().default(true),
  teamSize: z.number().int().min(1).max(8).default(1),
  maxPlayers: z.number().int().positive().default(16),
  playerCombat: z.boolean().default(true),
  mapPresetId: z.string().default('outpost_ridge'),
  roomId: z.string().nullable(),
  calibrationMarkerId: z.string(),
  origin: ArenaOriginSchema.default({ position: [0, 0, 0], rotationY: 0, scale: 1 }),
  boundary: ArenaBoundarySchema,
  spawnPoints: z.array(ArenaSpawnPointSchema).min(1),
  teamBases: z.array(ArenaTeamBaseSchema),
  coverVolumes: z.array(CoverVolumeSchema),
  lootZones: z.array(ArenaLootZoneSchema),
  lootItems: z.array(ArenaLootItemSchema),
  checkpoints: z.array(ArenaCheckpointSchema),
  objectives: z.array(ArenaObjectiveSchema),
  respawnBeacons: z.array(ArenaRespawnBeaconSchema),
  targets: z.array(ArenaTargetSchema),
  drones: z.array(ArenaDroneSchema).default([]),
  seed: z.string(),
  revision: z.number().int().nonnegative(),
  updatedAt: z.string().datetime(),
});

export const ArenaPlayerRuntimeSchema = z.object({
  playerId: z.string(),
  displayName: z.string(),
  team: TeamIdSchema,
  hp: z.number().int().min(0).max(200),
  shield: z.number().int().min(0).max(50),
  activeWeapon: WeaponIdSchema,
  loadout: z.array(WeaponIdSchema).min(1),
  ammoInMag: z.number().int().min(0),
  reserveAmmo: z.number().int().min(0),
  smallMedkits: z.number().int().nonnegative(),
  largeMedkits: z.number().int().nonnegative(),
  shieldCells: z.number().int().nonnegative(),
  intelCores: z.number().int().nonnegative(),
  eliminations: z.number().int().nonnegative(),
  headshots: z.number().int().nonnegative().default(0),
  points: z.number().int().nonnegative().default(0),
  deaths: z.number().int().nonnegative().default(0),
  assists: z.number().int().nonnegative(),
  shotsFired: z.number().int().nonnegative().default(0),
  hits: z.number().int().nonnegative().default(0),
  damageDealt: z.number().int().nonnegative().default(0),
  score: z.number().int().nonnegative().default(0),
  healingDone: z.number().int().nonnegative(),
  objectiveScore: z.number().int().nonnegative(),
  ready: z.boolean(),
  calibrated: z.boolean(),
  cameraActive: z.boolean(),
  position: Vec3Schema,
  velocity: Vec3Schema.default({ x: 0, y: 0, z: 0 }),
  headingYawRad: z.number().default(0),
  animState: z.enum(['idle', 'walk', 'run', 'strafe', 'move', 'aim', 'fire', 'reload', 'swap', 'hit', 'deactivate', 'respawn']).default('idle'),
  lastAckSeq: z.number().int().nonnegative().default(0),
  lastFireAtTs: z.number().int().nonnegative().default(0),
  connected: z.boolean().default(true),
  connectionState: PlayerConnectionStateSchema.default('CONNECTED'),
  lastSeenAtTs: z.number().int().nonnegative().default(0),
  disconnectGraceUntilTs: z.number().int().nullable().default(null),
  lastDamagedByPlayerId: z.string().nullable().default(null),
  lastDamagedAtTs: z.number().int().nullable().default(null),
  lastDamageAmount: z.number().int().nonnegative().default(0),
  lastHitCritical: z.boolean().default(false),
});

export const ArenaCombatEventSchema = z.object({
  seq: z.number().int().nonnegative(),
  type: z.enum(['fire', 'hit', 'shield_break', 'elimination', 'heal', 'reload', 'disconnect', 'reconnect']),
  actorId: z.string(),
  targetId: z.string().nullable(),
  weaponId: WeaponIdSchema.optional(),
  origin: Vec3Schema.optional(),
  targetType: z.enum(['DRONE', 'HUMAN_PVP']).optional(),
  hitZone: z.enum(['head', 'body', 'limbs']).optional(),
  headshot: z.boolean().default(false),
  pointsAwarded: z.number().int().nonnegative().default(0),
  impactScreen: z.object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1) }).optional(),
  amount: z.number().int().nonnegative().default(0),
  critical: z.boolean().default(false),
  ts: z.number().int(),
});

export const TeamStatsSchema = z.object({
  kills: z.number().int().nonnegative().default(0),
  headshots: z.number().int().nonnegative().default(0),
  damage: z.number().int().nonnegative().default(0),
  objectives: z.number().int().nonnegative().default(0),
  score: z.number().int().nonnegative().default(0),
});

export const CvCameraTargetRuntimeSchema = z.object({
  id: z.string(),
  hp: z.number().int().min(0).max(200),
  maxHp: z.number().int().positive().default(200),
  eliminatedCount: z.number().int().nonnegative().default(0),
});

export const ArenaSessionStateSchema = z.object({
  arenaMap: ArenaMapSchema,
  matchMode: AuthoritativeMatchModeSchema.default('SOLO_TRAINING'),
  missionType: z.string().default('eliminations'),
  missionTarget: z.number().int().positive().optional(),
  /** Room hit-zone rule: precise headshots + body (long range) or body-only (small spaces) */
  hitZoneMode: z.enum(['head_and_body', 'body_only']).default('head_and_body').optional(),
  aiEnabled: z.boolean().default(true),
  teamSize: z.number().int().min(1).max(8).default(1),
  maxPlayers: z.number().int().positive().default(16),
  playerCombat: z.boolean().default(true),
  scores: z.object({
    wolves: z.number().int().nonnegative(),
    eagles: z.number().int().nonnegative(),
    scoreLimit: z.number().int().positive(),
  }),
  teamStats: z
    .object({
      wolves: TeamStatsSchema,
      eagles: TeamStatsSchema,
    })
    .default({
      wolves: { kills: 0, headshots: 0, damage: 0, objectives: 0, score: 0 },
      eagles: { kills: 0, headshots: 0, damage: 0, objectives: 0, score: 0 },
    }),
  winnerTeam: z.enum(['wolves', 'eagles', 'draw']).nullable().default(null),
  winnerPlayerId: z.string().nullable().optional(),
  winnerDisplayName: z.string().nullable().optional(),
  leaderboardRecorded: z.boolean().default(false),
  matchState: z.enum(['loading', 'calibrating', 'active', 'paused', 'results']),
  startedAtTs: z.number().int(),
  endsAtTs: z.number().int(),
  players: z.record(z.string(), ArenaPlayerRuntimeSchema),
  cvTargets: z.record(z.string(), CvCameraTargetRuntimeSchema).optional(),
  lastCombatEvent: ArenaCombatEventSchema.nullable().default(null),
});

export const ArenaIntentTypeSchema = z.enum([
  'readyUp',
  'startCamera',
  'calibrationComplete',
  'moveIntent',
  'aimIntent',
  'fireIntent',
  'reloadIntent',
  'swapWeaponIntent',
  'weaponSwitchIntent',
  'pickupIntent',
  'healIntent',
  'objectiveInteractIntent',
  'safetyPause',
  'heartbeat',
  'disconnectIntent',
  'reconnectIntent',
  'leaveMatch',
]);

export const ArenaIntentRequestSchema = z.object({
  type: ArenaIntentTypeSchema,
  seq: z.number().int().nonnegative().default(0),
  clientTs: z.number().int().positive().default(() => Date.now()),
  weaponId: WeaponIdSchema.optional(),
  origin: Vec3Schema.optional(),
  direction: Vec3Schema.optional(),
  targetId: z.string().optional(),
  cvTargetId: z.string().optional(),
  hitZone: z.enum(['head', 'body', 'limbs']).optional(),
  impactScreen: z.object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1) }).optional(),
  scoped: z.boolean().optional(),
  lootId: z.string().optional(),
  objectiveId: z.string().optional(),
  checkpointId: z.string().optional(),
  healItem: z.enum(['small_medkit', 'large_medkit', 'shield_cell']).optional(),
  playerPosition: Vec3Schema.optional(),
  headingYawRad: z.number().optional(),
  paused: z.boolean().optional(),
  trackingMode: z.enum(['webxr', 'camera_overlay', 'tabletop']).optional(),
});

export const MatchResultsSummarySchema = z.object({
  mapId: z.string(),
  mode: ArenaModeSchema,
  matchMode: AuthoritativeMatchModeSchema.optional(),
  missionType: z.string().optional(),
  missionTarget: z.number().int().positive().optional(),
  winningTeam: z.enum(['wolves', 'eagles', 'draw']),
  winnerPlayerId: z.string().nullable().optional(),
  winnerDisplayName: z.string().nullable().optional(),
  wolvesScore: z.number().int(),
  eaglesScore: z.number().int(),
  endedReason: z.enum(['score_limit', 'mission_completed', 'timer_expired', 'player_exited']),
  players: z.array(ArenaPlayerRuntimeSchema),
  finishedAt: z.string().datetime(),
});

export type ArenaLootItem = z.infer<typeof ArenaLootItemSchema>;
export type ArenaCheckpoint = z.infer<typeof ArenaCheckpointSchema>;
export type ArenaObjective = z.infer<typeof ArenaObjectiveSchema>;
export type ArenaTarget = z.infer<typeof ArenaTargetSchema>;
export type ArenaDrone = z.infer<typeof ArenaDroneSchema>;
export type ArenaOrigin = z.infer<typeof ArenaOriginSchema>;
export type ArenaMap = z.infer<typeof ArenaMapSchema>;
export type ArenaPlayerRuntime = z.infer<typeof ArenaPlayerRuntimeSchema>;
export type ArenaSessionState = z.infer<typeof ArenaSessionStateSchema>;
export type ArenaIntentRequest = z.infer<typeof ArenaIntentRequestSchema>;
export type MatchResultsSummary = z.infer<typeof MatchResultsSummarySchema>;
