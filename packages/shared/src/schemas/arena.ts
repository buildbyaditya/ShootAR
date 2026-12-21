import { z } from 'zod';

export const Vec2Schema = z.object({
  x: z.number().finite(),
  z: z.number().finite(),
});

export const Vec3Schema = z.object({
  x: z.number().finite(),
  y: z.number().finite(),
  z: z.number().finite(),
});

export const CoverTypeSchema = z.enum(['box', 'cylinder', 'barrier']);

export const CoverDimensionsSchema = z.object({
  width: z.number().positive().max(30),
  height: z.number().positive().max(10),
  depth: z.number().positive().max(30),
});

export const CoverVolumeSchema = z.object({
  id: z.string().min(1).max(64),
  type: CoverTypeSchema,
  label: z.string().max(48).optional(),
  position: Vec3Schema,
  rotation: Vec3Schema,
  dimensions: CoverDimensionsSchema,
  source: z.enum(['manual_host', 'ar_suggested_confirmed']).default('manual_host'),
  safetyApproved: z.literal(true),
});

export const BoundaryPolygonSchema = z.object({
  points: z.array(Vec2Schema).min(3).max(32),
  maxRadiusMeters: z.number().min(4).max(100),
  verifiedByHost: z.boolean(),
});

export const SpawnPointSchema = z.object({
  id: z.string().min(1).max(64),
  team: z.enum(['wolves', 'eagles']),
  position: Vec3Schema,
  headingDeg: z.number().min(0).max(360),
});

export const LootZoneSchema = z.object({
  id: z.string().min(1).max(64),
  position: Vec3Schema,
  radiusMeters: z.number().min(0.5).max(8),
  symmetryGroup: z.enum(['wolves_side', 'eagles_side', 'neutral_center']),
  safetyApproved: z.literal(true),
});

export const ObjectiveZoneSchema = z.object({
  id: z.string().min(1).max(64),
  kind: z.enum(['uplink', 'intel_spawn', 'wolves_base', 'eagles_base', 'supply_zone']),
  position: Vec3Schema,
  radiusMeters: z.number().min(1).max(10),
  safetyApproved: z.literal(true),
});

export const ArenaSchema = z.object({
  id: z.string().uuid(),
  roomId: z.string().uuid(),
  calibrationMarkerId: z.string().min(4).max(64),
  boundaryPolygon: BoundaryPolygonSchema,
  coverVolumes: z.array(CoverVolumeSchema).max(48),
  spawnPoints: z.array(SpawnPointSchema).max(16),
  lootZones: z.array(LootZoneSchema).max(32),
  objectiveZones: z.array(ObjectiveZoneSchema).max(12),
  updatedAt: z.string().datetime(),
});

export type Vec2 = z.infer<typeof Vec2Schema>;
export type Vec3 = z.infer<typeof Vec3Schema>;
export type CoverVolume = z.infer<typeof CoverVolumeSchema>;
export type BoundaryPolygon = z.infer<typeof BoundaryPolygonSchema>;
export type Arena = z.infer<typeof ArenaSchema>;
