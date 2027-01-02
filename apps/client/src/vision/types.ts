import type { WeaponId } from '@wve/shared';

/**
 * Official Google MediaPipe Web Tasks CDN endpoints (100% client-side, zero API keys).
 * Local cached fallbacks under `/cv/mediapipe` are kept only as an offline resiliency layer
 * if a restricted network blocks CDN downloads.
 */
export const MEDIAPIPE_ASSETS = {
  WASM_PATH: 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision/wasm',
  POSE_FULL_MODEL_URL:
    'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task',
  POSE_MODEL_URL:
    'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task',
  FACE_MODEL_URL:
    'https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite',
  OBJECT_MODEL_URL:
    'https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/float16/1/efficientdet_lite0.tflite',
  LOCAL_WASM_PATH: '/cv/mediapipe',
  LOCAL_POSE_FULL_MODEL_URL: '/cv/mediapipe/pose_landmarker_full.task',
  LOCAL_POSE_MODEL_URL: '/cv/mediapipe/pose_landmarker_lite.task',
  LOCAL_FACE_MODEL_URL: '/cv/mediapipe/blaze_face_short_range.tflite',
  LOCAL_OBJECT_MODEL_URL: '/cv/mediapipe/efficientdet_lite0.tflite',
} as const;

export const VISION_CONFIG = {
  maxTargets: 3,
  minPoseDetectionConfidence: 0.42,
  minPosePresenceConfidence: 0.42,
  minTrackingConfidence: 0.4,
  minFaceDetectionConfidence: 0.45,
  faceMinSuppressionThreshold: 0.3,
  landmarkVisibilityThreshold: 0.35,

  // Adaptive One-Euro-style smoothing (rock-steady when still, snappy when strafing/sprinting)
  boxSmoothingAlpha: 0.45,
  headSmoothingAlpha: 0.5,
  minSmoothingAlpha: 0.28,
  maxSmoothingAlpha: 0.72,
  smoothingSpeedRefPxPerSec: 220,
  velocitySmoothingAlpha: 0.35,

  // Person ObjectDetector fallback cadence & confidence (catches distant/back-turned humans when Pose misses)
  objectMinScore: 0.48,
  objectDetectIntervalFrames: 6,

  // Target identity association & grace retention
  maxMatchDistanceRatio: 0.3, // Max centroid jump as fraction of viewport diagonal
  minMatchIoU: 0.1, // Minimum IoU to bias same-ID retention
  occlusionGraceMs: 320, // Keep target alive briefly during fast motion blur
  immuneOcclusionGraceMs: 500, // Extended occlusion grace so golden shine stays locked during 5s immunity

  // Hitbox ergonomic padding — HEAD IS INTENTIONALLY SMALL so headshots demand precise aim
  headFaceBoxPaddingX: 0.0, // BlazeFace box used as-is horizontally (no extra width)
  headFaceBoxPaddingY: 0.08, // Tiny vertical extension to cover forehead/chin only
  headFallbackPaddingX: 0.08, // Tight padding around pose landmarks 0..10 when face missed
  headFallbackPaddingY: 0.28,
  headMaxShoulderRatio: 0.38, // Head width can never exceed 38% of shoulder span (anatomically tight)
  headCoreScale: 0.72, // Precision ellipse = inner 72% of the head box
  headPrecisionRadiusPx: 2, // Only ~2px aim tolerance on the head ellipse
  torsoPaddingX: 0.2, // Generous horizontal chest expansion beyond shoulders/hips
  torsoPaddingY: 0.12, // Vertical torso expansion
  limbRadiusPx: 26, // Capsule half-width for arm/leg limb boxes

  // Movement & posture thresholds
  stillSpeedThresholdPxPerSec: 45, // Below this horizontal speed => "still"
  crouchTorsoRatioThreshold: 0.76, // Compressed shoulder-to-hip ratio => "crouching"
  crouchShoulderDropRatio: 0.14, // Relative downward drop from standing baseline

  // Hit detection forgiveness radius (pixels around crosshair/aim point) — BODY/LIMB ONLY
  hitCheckRadiusPx: 26, // Generous reliable body hit forgiveness on live moving camera humans
  headshotPriorityBoostPx: 0, // NO extra head forgiveness: headshots require precise aim
} as const;

export type VisionConfig = {
  [K in keyof typeof VISION_CONFIG]: number;
};

export const COMBAT_CONFIG = {
  humanMaxHp: 200, // STRICT: 200 total damage to kill/eliminate human
  headshotInstantEliminate: true, // Headshot immediately deals 200 damage & eliminates
  headshotDamage: 200, // Full 200 HP damage on headshot
  defaultBodyDamage: 45, // Fallback if weapon config omits damage
  limbDamageMultiplier: 0.75, // Limb shots deal 75% of body damage
  eliminatedRespawnCooldownMs: 5000, // EXACT 5-second respawn immortality window after elimination

  // Point Gain Rewards
  pointsPerBodyKill: 100,
  pointsPerHeadshotKill: 150, // 100 base kill + 50 headshot bonus
  streakWindowMs: 15000, // Generous 15s window (covers 5s respawn immunity + re-aiming!)
  streakBonusByKillCount: {
    1: 0,
    2: 50, // Double Kill bonus
    3: 100, // Triple Kill bonus
    4: 150, // Quadra Kill / Unstoppable bonus
    5: 250, // Master on Fire bonus
    6: 325, // Monster Kill bonus
    7: 400, // Dominating / Rampage bonus
    8: 475, // Mega Kill bonus
    9: 540, // Legendary bonus
    10: 600, // Godlike bonus
  } as Record<number, number>,
} as const;

/**
 * Calibrated per-weapon body damage against 200-HP live camera human targets:
 * - Pistol: 40 dmg (5 body hits = 200 HP)
 * - SMG: 34 dmg (6 body hits = 200 HP)
 * - AR-15 / AK-47 / SCAR-H: 50 dmg (4 body hits = 200 HP)
 * - Shotgun: 100 dmg full close blast (2 body hits = 200 HP)
 * - Marksman: 68 dmg (3 body hits = 200 HP)
 * - Sniper: 135 dmg (2 body hits = 200 HP; 1 headshot = 200 instant kill)
 */
export const WEAPON_HUMAN_BODY_DAMAGE: Record<WeaponId, number> = {
  sidearm: 40,
  arc_smg: 34,
  pulse_carbine: 50,
  ak47: 50,
  scar_h: 50,
  scatter_pulse: 100,
  plasma_marksman: 68,
  ranger_dmr: 135,
  energy_cannon: 100,
};

export const STREAK_CONFIG = {
  windowMs: COMBAT_CONFIG.streakWindowMs,
  bannerDurationMs: 2100,
  headshotBannerDurationMs: 1600,
  killFeedMaxEntries: 4,
  killFeedEntryDurationMs: 4500,
} as const;

export const BLOOD_VFX_CONFIG = {
  particlePoolSize: 400,
  ringPoolSize: 24,
  floatTextPoolSize: 20,
  sparkPoolSize: 64,
  bodyDropletCountMin: 16,
  bodyDropletCountMax: 26,
  bodyMistCountMin: 3,
  bodyMistCountMax: 5,
  bodyMicroSpecksMin: 6,
  bodyMicroSpecksMax: 10,
  headshotParticleCountMin: 55,
  headshotParticleCountMax: 85,
  headshotMistCountMin: 10,
  headshotMistCountMax: 14,
  bodyGravityPxSec2: 980,
  headshotGravityPxSec2: 1150,
  vignetteDurationMs: 180,
  hpBarVisibleAfterDamageMs: 4000,
} as const;

export interface BoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
  centerX: number;
  centerY: number;
}

export type HitZone = 'headshot' | 'body' | 'limb' | 'miss';
export type TargetPosture = 'standing' | 'crouching';
export type MoveDirection = 'left' | 'right' | 'still';
export type CameraFacingMode = 'user' | 'environment';
export type TargetLifeState = 'alive' | 'immune_respawn';

export interface PoseScreenPoint {
  x: number;
  y: number;
  visibility: number;
}

export interface TargetVelocity {
  vx: number; // Pixels per second (X)
  vy: number; // Pixels per second (Y)
  speed: number; // Magnitude in pixels per second
}

export interface TrackedTarget {
  id: number;
  fullBox: BoundingBox;
  headBox: BoundingBox;
  bodyBox: BoundingBox;
  limbBoxes: BoundingBox[]; // Arms (13-16) and Legs (25-28)
  /** Mapped screen-space 33 MediaPipe pose landmarks for organic golden silhouette outline */
  poseScreenPoints: PoseScreenPoint[];
  velocity: TargetVelocity;
  direction: MoveDirection;
  posture: TargetPosture;
  confidence: number;
  headSource: 'face_detector' | 'pose_fallback' | 'object_fallback';
  lastSeenTimestamp: number;
  // Combat & 5-second respawn immunity state mirrored cleanly for 60-FPS canvas rendering (ZERO React state)
  hp: number;
  maxHp: number;
  trailingHp?: number;
  lifeState: TargetLifeState;
  immuneStartedAt: number; // performance.now() timestamp when eliminated
  immuneUntil: number; // immuneStartedAt + 5000
  eliminatedUntil: number; // Alias of immuneUntil for compatibility
  lastDamagedAt: number;
}

export interface HitResult {
  hit: boolean;
  zone: HitZone;
  targetId: number | null;
  hitX: number;
  hitY: number;
  target: TrackedTarget | null;
}

export type KillStreakTierId =
  | 'one_kill'
  | 'double_kill'
  | 'triple_kill'
  | 'quadra_kill'
  | 'master_on_fire'
  | 'monster_kill'
  | 'dominating'
  | 'mega_kill'
  | 'legendary'
  | 'godlike';

export interface KillStreakTier {
  kills: number;
  id: KillStreakTierId;
  title: string; // e.g. "MASTER ON FIRE!"
  subtitle: string; // e.g. "5 CONTINUOUS KILLS • +250 STREAK BONUS"
  spokenDialog: string; // Exact announcer dialog line
  accentColor: string; // HUD banner hex color
  isOnFire: boolean; // Triggers flaming HUD glow
  bonusPoints: number;
}

export interface DamageOutcome {
  hit: boolean;
  wasBlockedByImmunity?: boolean;
  zone: HitZone;
  targetId: number | null;
  damageApplied: number;
  remainingHp: number;
  maxHp: number;
  isHeadshot: boolean;
  isEliminated: boolean;
  isFirstBlood: boolean;
  pointsAwarded: number;
  headshotBonusPoints: number;
  streakBonusPoints: number;
  continuousKillCount: number;
  streakTier: KillStreakTier | null;
  hitX: number;
  hitY: number;
  effectCenterX: number;
  effectCenterY: number;
  headSizePx: number;
}

export interface VisionMetrics {
  fps: number;
  inferenceMs: number;
  activeDelegate: 'GPU' | 'CPU' | 'UNINITIALIZED';
  activeModels?: string;
  targetCount: number;
}

export interface KillFeedEntry {
  id: number;
  weaponName: string;
  targetId: number;
  isHeadshot: boolean;
  pointsAwarded: number;
  streakTitle: string | null;
  createdAt: number;
}

export interface ActiveStreakBanner {
  id: number;
  tier: KillStreakTier;
  isHeadshot: boolean;
  pointsAwarded: number;
  streakExpiresAt: number;
  createdAt: number;
}

export interface ActiveHeadshotBanner {
  id: number;
  pointsAwarded: number;
  createdAt: number;
}

export interface WeaponCombatProfile {
  weaponId: WeaponId;
  weaponName: string;
  bodyDamage?: number;
  headshotDamage?: number;
  isShotgun?: boolean;
  pelletCount?: number;
}

export function resolveKillStreakTier(
  continuousKillCount: number,
  isFirstBlood: boolean,
): KillStreakTier {
  const k = Math.max(1, Math.floor(continuousKillCount));
  if (k >= 10) {
    return {
      kills: k,
      id: 'godlike',
      title: 'GODLIKE! UNTOUCHABLE MASTER!',
      subtitle: `${k} KILLS • +600 STREAK BONUS`,
      spokenDialog: 'Godlike! Untouchable master on fire!',
      accentColor: '#A855F7',
      isOnFire: true,
      bonusPoints: COMBAT_CONFIG.streakBonusByKillCount[10] ?? 600,
    };
  }
  if (k === 9) {
    return {
      kills: 9,
      id: 'legendary',
      title: 'LEGENDARY!',
      subtitle: '9 KILLS • +540 STREAK BONUS',
      spokenDialog: 'Legendary!',
      accentColor: '#C084FC',
      isOnFire: true,
      bonusPoints: COMBAT_CONFIG.streakBonusByKillCount[9] ?? 540,
    };
  }
  if (k === 8) {
    return {
      kills: 8,
      id: 'mega_kill',
      title: 'MEGA KILL!',
      subtitle: '8 KILLS • +475 STREAK BONUS',
      spokenDialog: 'Mega kill! Unstoppable!',
      accentColor: '#F43F5E',
      isOnFire: true,
      bonusPoints: COMBAT_CONFIG.streakBonusByKillCount[8] ?? 475,
    };
  }
  if (k === 7) {
    return {
      kills: 7,
      id: 'dominating',
      title: 'DOMINATING! RAMPAGE!',
      subtitle: '7 KILLS • +400 STREAK BONUS',
      spokenDialog: 'Dominating! Absolute rampage!',
      accentColor: '#DC2626',
      isOnFire: true,
      bonusPoints: COMBAT_CONFIG.streakBonusByKillCount[7] ?? 400,
    };
  }
  if (k === 6) {
    return {
      kills: 6,
      id: 'monster_kill',
      title: 'MONSTER KILL!',
      subtitle: '6 KILLS • +325 STREAK BONUS',
      spokenDialog: 'Monster kill!',
      accentColor: '#FB7185',
      isOnFire: true,
      bonusPoints: COMBAT_CONFIG.streakBonusByKillCount[6] ?? 325,
    };
  }
  if (k === 5) {
    return {
      kills: 5,
      id: 'master_on_fire',
      title: 'MASTER ON FIRE!',
      subtitle: '5 KILLS • +250 STREAK BONUS',
      spokenDialog: 'Master on fire!',
      accentColor: '#EF4444',
      isOnFire: true,
      bonusPoints: COMBAT_CONFIG.streakBonusByKillCount[5] ?? 250,
    };
  }
  if (k === 4) {
    return {
      kills: 4,
      id: 'quadra_kill',
      title: 'QUADRA KILL! UNSTOPPABLE!',
      subtitle: '4 CONTINUOUS KILLS • +150 STREAK BONUS',
      spokenDialog: 'Quadra kill! Unstoppable!',
      accentColor: '#F97316',
      isOnFire: false,
      bonusPoints: COMBAT_CONFIG.streakBonusByKillCount[4] ?? 150,
    };
  }
  if (k === 3) {
    return {
      kills: 3,
      id: 'triple_kill',
      title: 'TRIPLE KILL!',
      subtitle: '3 CONTINUOUS KILLS • +100 STREAK BONUS',
      spokenDialog: 'Triple kill!',
      accentColor: '#F59E0B',
      isOnFire: false,
      bonusPoints: COMBAT_CONFIG.streakBonusByKillCount[3] ?? 100,
    };
  }
  if (k === 2) {
    return {
      kills: 2,
      id: 'double_kill',
      title: 'TWO KILLS! DOUBLE KILL!',
      subtitle: '2 CONTINUOUS KILLS • +50 STREAK BONUS',
      spokenDialog: 'Two kills! Double kill!',
      accentColor: '#22C55E',
      isOnFire: false,
      bonusPoints: COMBAT_CONFIG.streakBonusByKillCount[2] ?? 50,
    };
  }
  return {
    kills: 1,
    id: 'one_kill',
    title: isFirstBlood ? 'FIRST BLOOD!' : 'ELIMINATED!',
    subtitle: 'TARGET ELIMINATED',
    spokenDialog: isFirstBlood ? 'First blood! Eliminated!' : 'Eliminated! One kill!',
    accentColor: '#38BDF8',
    isOnFire: false,
    bonusPoints: COMBAT_CONFIG.streakBonusByKillCount[1] ?? 0,
  };
}
