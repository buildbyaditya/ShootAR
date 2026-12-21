import { z } from 'zod';
import { ArenaSchema, CoverVolumeSchema, Vec3Schema } from './arena.js';
import { MatchStateSchema } from './room.js';

export const TeamIdSchema = z.enum(['wolves', 'eagles']);
export const WeaponIdSchema = z.enum([
  'sidearm',
  'arc_smg',
  'pulse_carbine',
  'scatter_pulse',
  'ak47',
  'scar_h',
  'plasma_marksman',
  'ranger_dmr',
  'energy_cannon',
]);

const BaseIntentSchema = z.object({
  seq: z.number().int().nonnegative(),
  clientTs: z.number().int().positive(),
});

/**
 * Core Client -> Server Intents (server validates auth, seq, rate limit, LOS, cover, ammo, cooldown)
 */
export const ClientIntentSchemas = {
  joinRoom: BaseIntentSchema.extend({
    inviteToken: z.string().min(16),
    passcode: z.string().optional(),
    preferredTeam: z.enum(['wolves', 'eagles', 'auto']).default('auto'),
  }),
  readyUp: BaseIntentSchema.extend({
    ready: z.boolean(),
    safetyConfirmed: z.boolean(),
  }),
  arenaLayoutUpdated: BaseIntentSchema.extend({
    calibrationMarkerId: z.string().min(4).max(64),
    boundaryPoints: z.array(z.object({ x: z.number(), z: z.number() })).min(3).max(32),
    coverVolumes: z.array(CoverVolumeSchema).max(48),
  }),
  calibrationComplete: BaseIntentSchema.extend({
    calibrationMarkerId: z.string().min(4).max(64),
    trackingMode: z.enum(['webxr_ar', 'camera_overlay', 'tabletop_sim']),
    driftEstimateMeters: z.number().min(0).max(5),
  }),
  markerSeen: BaseIntentSchema.extend({
    markerToken: z.string().min(8).max(128),
    confidence: z.number().min(0).max(1),
    estimatedPosition: Vec3Schema,
    bystanderSuppressionActive: z.boolean(),
  }),
  fireIntent: BaseIntentSchema.extend({
    weaponId: WeaponIdSchema,
    origin: Vec3Schema,
    direction: Vec3Schema,
    claimedTargetMarkerToken: z.string().min(8).max(128).optional(),
    markerConfidence: z.number().min(0).max(1).optional(),
  }),
  reloadIntent: BaseIntentSchema.extend({
    weaponId: WeaponIdSchema,
  }),
  swapWeaponIntent: BaseIntentSchema.extend({
    toWeaponId: WeaponIdSchema,
  }),
  pickupIntent: BaseIntentSchema.extend({
    lootId: z.string().min(1).max(64),
    holdDurationMs: z.number().int().min(0).max(5000),
    playerPosition: Vec3Schema,
  }),
  useMedkitIntent: BaseIntentSchema.extend({
    itemType: z.enum(['small_medkit', 'large_medkit', 'shield_cell']),
  }),
  objectiveInteractIntent: BaseIntentSchema.extend({
    objectiveId: z.string().min(1).max(64),
    action: z.enum(['capture_tick', 'pickup_intel', 'deliver_intel', 'reboot_ally']),
    playerPosition: Vec3Schema,
  }),
  pauseMatch: BaseIntentSchema.extend({
    reason: z.enum(['safety_pause', 'boundary_exit', 'host_pause', 'bystander_entered']),
  }),
  leaveMatch: BaseIntentSchema.extend({
    reason: z.enum(['user_exit', 'camera_stopped', 'disconnect']).default('user_exit'),
  }),
} as const;

export type ClientIntentName = keyof typeof ClientIntentSchemas;

export type ClientIntentPayload<K extends ClientIntentName> = z.infer<
  (typeof ClientIntentSchemas)[K]
>;

/**
 * Core Server -> Client Authoritative Events
 */
export const ServerEventSchemas = {
  roomUpdated: z.object({
    roomId: z.string().uuid(),
    state: MatchStateSchema,
    players: z.array(
      z.object({
        playerId: z.string().uuid(),
        displayName: z.string(),
        avatarId: z.string(),
        team: TeamIdSchema,
        ready: z.boolean(),
        calibrated: z.boolean(),
        connected: z.boolean(),
        matchMarkerToken: z.string().optional(),
      }),
    ),
    serverTs: z.number().int(),
  }),
  teamsLocked: z.object({
    roomId: z.string().uuid(),
    wolves: z.array(z.string().uuid()),
    eagles: z.array(z.string().uuid()),
    serverTs: z.number().int(),
  }),
  arenaSynced: z.object({
    arena: ArenaSchema,
    serverTs: z.number().int(),
  }),
  matchStarted: z.object({
    roomId: z.string().uuid(),
    matchId: z.string().uuid(),
    lootSeed: z.string(),
    endsAtTs: z.number().int(),
    serverTs: z.number().int(),
  }),
  playerStateUpdated: z.object({
    playerId: z.string().uuid(),
    hp: z.number().int().min(0).max(200),
    shield: z.number().int().min(0).max(50),
    activeWeapon: WeaponIdSchema,
    ammoInMag: z.number().int().min(0),
    reserveAmmo: z.number().int().min(0),
    spawnProtectedUntilTs: z.number().int().nullable(),
    respawnAtTs: z.number().int().nullable(),
    inSafeBoundary: z.boolean(),
    serverTs: z.number().int(),
  }),
  lootSpawned: z.object({
    lootId: z.string(),
    lootType: z.enum([
      'small_medkit',
      'large_medkit',
      'shield_cell',
      'energy_cells',
      'weapon_pod',
      'scan_pulse',
      'intel_core',
    ]),
    position: Vec3Schema,
    lockedByPlayerId: z.string().uuid().nullable(),
    serverTs: z.number().int(),
  }),
  reloadStarted: z.object({
    playerId: z.string().uuid(),
    weaponId: WeaponIdSchema,
    completesAtTs: z.number().int(),
    serverTs: z.number().int(),
  }),
  reloadCompleted: z.object({
    playerId: z.string().uuid(),
    weaponId: WeaponIdSchema,
    ammoInMag: z.number().int().min(0),
    reserveAmmo: z.number().int().min(0),
    serverTs: z.number().int(),
  }),
  hitConfirmed: z.object({
    attackerId: z.string().uuid(),
    targetId: z.string().uuid(),
    weaponId: WeaponIdSchema,
    damageApplied: z.number().int().positive(),
    shieldAbsorbed: z.number().int().nonnegative(),
    remainingHp: z.number().int().min(0),
    remainingShield: z.number().int().min(0),
    serverTs: z.number().int(),
  }),
  coverBlocked: z.object({
    shooterId: z.string().uuid(),
    coverId: z.string(),
    impactPoint: Vec3Schema,
    serverTs: z.number().int(),
  }),
  damageApplied: z.object({
    targetId: z.string().uuid(),
    attackerTeam: TeamIdSchema,
    directionDeg: z.number().min(0).max(360),
    hpDelta: z.number().int(),
    shieldDelta: z.number().int(),
    hpAfter: z.number().int().min(0),
    shieldAfter: z.number().int().min(0),
    healCancelled: z.boolean(),
    serverTs: z.number().int(),
  }),
  playerEliminated: z.object({
    targetId: z.string().uuid(),
    attackerId: z.string().uuid(),
    assistPlayerIds: z.array(z.string().uuid()),
    respawnAtTs: z.number().int().nullable(),
    serverTs: z.number().int(),
  }),
  playerRespawned: z.object({
    playerId: z.string().uuid(),
    spawnPointId: z.string(),
    hp: z.number().int(),
    spawnProtectedUntilTs: z.number().int(),
    serverTs: z.number().int(),
  }),
  objectiveUpdated: z.object({
    objectiveId: z.string(),
    kind: z.enum(['uplink', 'intel_spawn', 'wolves_base', 'eagles_base', 'supply_zone']),
    controllingTeam: TeamIdSchema.nullable(),
    progress: z.number().min(0).max(1),
    carrierPlayerId: z.string().uuid().nullable(),
    serverTs: z.number().int(),
  }),
  scoreUpdated: z.object({
    wolvesScore: z.number().int().nonnegative(),
    eaglesScore: z.number().int().nonnegative(),
    scoreLimit: z.number().int().positive(),
    serverTs: z.number().int(),
  }),
  matchPaused: z.object({
    pausedByPlayerId: z.string().uuid(),
    reason: z.enum(['safety_pause', 'boundary_exit', 'host_pause', 'bystander_entered']),
    serverTs: z.number().int(),
  }),
  matchEnded: z.object({
    matchId: z.string().uuid(),
    winningTeam: z.enum(['wolves', 'eagles', 'draw']),
    wolvesScore: z.number().int(),
    eaglesScore: z.number().int(),
    reason: z.enum(['score_limit', 'timer_expired', 'host_ended', 'forfeit']),
    serverTs: z.number().int(),
  }),
} as const;

export type ServerEventName = keyof typeof ServerEventSchemas;

export type ServerEventPayload<K extends ServerEventName> = z.infer<
  (typeof ServerEventSchemas)[K]
>;
