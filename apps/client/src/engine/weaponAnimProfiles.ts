import type { WeaponId } from '@wve/shared';

export type GripStylePreset =
  | 'C_Clamp'
  | 'Vertical_Foregrip'
  | 'Angled_Grip'
  | 'Pistol_TwoHand_ThumbsForward';

export type ReloadArchetype =
  | 'DropFree_BoltCatch'
  | 'RockAndLock_ChargingHandle'
  | 'Pistol_SlideRelease'
  | 'Pump_ShellByShell'
  | 'BoltAction_Mag';

export type WeaponSocketName =
  | 'RightHand_Grip'
  | 'LeftHand_Foregrip'
  | 'Trigger_Target'
  | 'Mag_Grab'
  | 'ChargingHandle_Grab'
  | 'BoltRelease_Target'
  | 'Safety_Target';

export const REQUIRED_WEAPON_SOCKETS: readonly WeaponSocketName[] = [
  'RightHand_Grip',
  'LeftHand_Foregrip',
  'Trigger_Target',
  'Mag_Grab',
  'ChargingHandle_Grab',
  'BoltRelease_Target',
  'Safety_Target',
] as const;

export interface SocketTransform {
  /** Local position in gunBody space (meters; -Z barrel forward, +Y up, +X right) */
  pos: [number, number, number];
  /** Local Euler XYZ rotation in radians */
  rot: [number, number, number];
}

export interface RecoilCurveProfile {
  /** Instant rearward kick into wrist/shoulder (meters) */
  kickBack: number;
  /** Upward muzzle pitch climb per shot (radians) */
  pitchClimb: number;
  /** Randomized horizontal roll torque amplitude (radians) */
  rollTorque: number;
  /** Subtle horizontal yaw jitter amplitude (radians) */
  yawJitter: number;
  /** Spring stiffness (rad/s^2 equivalent) driving crisp recovery */
  recoveryStiffness: number;
  /** Spring damping ratio (< 1.0 yields subtle 1-2 frame downward overshoot before lock-in) */
  damping: number;
  /** Brief downward recovery overshoot multiplier (0.04 - 0.14) */
  overshootFactor: number;
  /** High-frequency secondary vibration into support handguard grip (meters/rad) */
  supportHandTremorAmp: number;
  supportHandTremorHz: number;
  /** Mechanical blowback travel (meters) and trigger reset window (seconds) */
  boltBlowbackTravel: number;
  triggerResetSec: number;
  /** Subtle camera micro-kick ratio (0..1) */
  cameraKickScale: number;
}

export interface ReloadPhaseSpec {
  /** Phase 1: Anticipation & weapon cant (0.15 - 0.25s) */
  anticipationCantSec: number;
  /** Clockwise/inward cant angle exposing magwell (radians; ~25-35 deg) */
  cantRollRad: number;
  cantPitchRad: number;
  /** Phase 2: Magazine release & extraction (0.30 - 0.45s) */
  magExtractSec: number;
  /** Upward mass-loss bounce when empty magazine drops free (radians) */
  magDropLightenBounceRad: number;
  /** Phase 3: Fresh magazine alignment & hard mechanical insertion (0.45 - 0.65s) */
  magInsertSec: number;
  /** 2-3 frame (33-50ms) micro-hesitation alignment slide at magwell lip (0..1 window inside Phase 3) */
  lipHesitationStart: number;
  lipHesitationEnd: number;
  /** Hard upward seating jolt on mag lock-in (radians) */
  magSeatJoltPitchRad: number;
  /** Phase 4 (EMPTY RELOAD ONLY): Chambering / bolt catch / charging handle (0.35 - 0.50s) */
  chamberingSec: number;
  /** Horizontal receiver shudder on bolt slam (radians) */
  boltSlamShudderRollRad: number;
  /** Phase 5: Re-grip slap onto foregrip & damped overshoot settle (0.20 - 0.30s) */
  regripSettleSec: number;
}

export interface FingerMicroPose {
  /** Resting index straight-along-receiver curl (0 = completely straight discipline) */
  triggerDisciplineCurl: number;
  /** Ready-to-fire index curl touching trigger shoe (0..1) */
  triggerReadyCurl: number;
  /** Pulled trigger curl at ignition peak (0..1) */
  triggerFireCurl: number;
  /** Support thumb wrap angle around rail (radians; depends on C-Clamp vs Angled vs Pistol) */
  supportThumbWrapRad: number;
  /** Resting grip tension (0..1; tightens to 1.0 on recoil/seat, relaxes 2-4% at rest) */
  restGripTension: number;
}

export interface WeaponAnimationProfile {
  weaponId: WeaponId;
  archetypeLabel: string;
  /** Relative physical mass multiplier (0.62 pistol .. 1.38 heavy rifle/sniper) */
  weightInertia: number;
  gripStyle: GripStylePreset;
  reloadArchetype: ReloadArchetype;
  /** All 7 canonical weapon sockets for IK hand & finger attachment */
  sockets: Record<WeaponSocketName, SocketTransform>;
  recoil: RecoilCurveProfile;
  reload: ReloadPhaseSpec;
  fingerPose: FingerMicroPose;
  /** Organic asymmetrical breathing sway amplitude (meters) */
  breathingAmp: number;
  /** Look-velocity lag scale (higher on heavier platforms) */
  lookLagScale: number;
  /** Delayed wrist banking roll per rad/s yaw turn */
  lookRollBank: number;
  /** Walk bob stride amplitude & sprint inward cant */
  walkBobAmp: number;
  sprintCantRollRad: number;
  sprintPitchRad: number;
  /** Equip draw duration & 2-3 frame overshoot catch bounce */
  equipDurationSec: number;
  equipOvershootRad: number;
}

/**
 * Data-driven AAA First-Person Weapon Animation Profiles for all ShootAR platforms.
 * Plugging in a new firearm only requires adding one profile entry with its 7 sockets,
 * weight inertia, grip preset, reload archetype, and recoil curve.
 */
export const WEAPON_ANIM_PROFILES: Record<WeaponId, WeaponAnimationProfile> = {
  pulse_carbine: {
    // Archetype 1: Modern AR-15 / SCAR-S Tactical Rifle (DropFree_BoltCatch + C-Clamp)
    weaponId: 'pulse_carbine',
    archetypeLabel: 'AR-15 / SCAR-S Tactical Rifle',
    weightInertia: 1.0,
    gripStyle: 'C_Clamp',
    reloadArchetype: 'DropFree_BoltCatch',
    sockets: {
      RightHand_Grip: { pos: [0.048, -0.082, 0.015], rot: [-0.22, 0.06, -0.08] },
      LeftHand_Foregrip: { pos: [-0.02, -0.044, -0.35], rot: [0.08, -0.44, 0.04] },
      Trigger_Target: { pos: [0.008, -0.032, -0.042], rot: [-0.15, 0, 0] },
      Mag_Grab: { pos: [-0.012, -0.145, -0.175], rot: [0.22, -0.32, 0.24] },
      ChargingHandle_Grab: { pos: [-0.018, 0.055, -0.045], rot: [0.15, -0.22, 0.12] },
      BoltRelease_Target: { pos: [-0.042, 0.018, -0.155], rot: [0.05, -0.58, 0.36] },
      Safety_Target: { pos: [-0.024, 0.004, -0.025], rot: [-0.1, 0.12, 0] },
    },
    recoil: {
      kickBack: 0.032,
      pitchClimb: 0.048,
      rollTorque: 0.028,
      yawJitter: 0.012,
      recoveryStiffness: 235,
      damping: 0.78,
      overshootFactor: 0.09,
      supportHandTremorAmp: 0.0038,
      supportHandTremorHz: 36,
      boltBlowbackTravel: 0.048,
      triggerResetSec: 0.075,
      cameraKickScale: 0.26,
    },
    reload: {
      anticipationCantSec: 0.18,
      cantRollRad: 0.52, // ~30 deg inward cant exposing magwell
      cantPitchRad: 0.12,
      magExtractSec: 0.34,
      magDropLightenBounceRad: 0.032, // ~1.8 deg upward mass-loss pop
      magInsertSec: 0.52,
      lipHesitationStart: 0.56,
      lipHesitationEnd: 0.68,
      magSeatJoltPitchRad: 0.048, // ~2.7 deg crisp seating jolt
      chamberingSec: 0.38,
      boltSlamShudderRollRad: 0.044,
      regripSettleSec: 0.24,
    },
    fingerPose: {
      triggerDisciplineCurl: 0.04,
      triggerReadyCurl: 0.42,
      triggerFireCurl: 0.94,
      supportThumbWrapRad: 0.46, // High C-Clamp thumb-over-bore wrap
      restGripTension: 0.72,
    },
    breathingAmp: 0.0048,
    lookLagScale: 1.0,
    lookRollBank: 0.068,
    walkBobAmp: 0.012,
    sprintCantRollRad: 0.48,
    sprintPitchRad: -0.28,
    equipDurationSec: 0.42,
    equipOvershootRad: 0.055,
  },

  arc_smg: {
    // Archetype 2: HK MP5 Submachine Gun (RockAndLock_ChargingHandle + Angled_Grip)
    weaponId: 'arc_smg',
    archetypeLabel: 'HK MP5 Compact SMG',
    weightInertia: 0.82,
    gripStyle: 'Angled_Grip',
    reloadArchetype: 'RockAndLock_ChargingHandle',
    sockets: {
      RightHand_Grip: { pos: [0.046, -0.078, -0.035], rot: [-0.2, 0.06, -0.08] },
      LeftHand_Foregrip: { pos: [-0.018, -0.038, -0.34], rot: [0.08, -0.46, 0.04] },
      Trigger_Target: { pos: [0.008, -0.028, -0.075], rot: [-0.12, 0, 0] },
      Mag_Grab: { pos: [-0.01, -0.15, -0.205], rot: [0.28, -0.36, 0.22] },
      ChargingHandle_Grab: { pos: [-0.046, 0.048, -0.31], rot: [0.12, -0.52, 0.42] },
      BoltRelease_Target: { pos: [-0.046, 0.048, -0.31], rot: [0.12, -0.52, 0.42] },
      Safety_Target: { pos: [-0.022, 0.002, -0.055], rot: [-0.08, 0.14, 0] },
    },
    recoil: {
      kickBack: 0.021,
      pitchClimb: 0.032,
      rollTorque: 0.034,
      yawJitter: 0.016,
      recoveryStiffness: 275,
      damping: 0.81,
      overshootFactor: 0.07,
      supportHandTremorAmp: 0.0044,
      supportHandTremorHz: 42,
      boltBlowbackTravel: 0.036,
      triggerResetSec: 0.055,
      cameraKickScale: 0.19,
    },
    reload: {
      anticipationCantSec: 0.16,
      cantRollRad: 0.48,
      cantPitchRad: 0.1,
      magExtractSec: 0.36,
      magDropLightenBounceRad: 0.026,
      magInsertSec: 0.5,
      lipHesitationStart: 0.54,
      lipHesitationEnd: 0.66,
      magSeatJoltPitchRad: 0.042,
      chamberingSec: 0.44, // Iconic HK MP5 slap / charging pull + release
      boltSlamShudderRollRad: 0.052,
      regripSettleSec: 0.22,
    },
    fingerPose: {
      triggerDisciplineCurl: 0.04,
      triggerReadyCurl: 0.44,
      triggerFireCurl: 0.92,
      supportThumbWrapRad: 0.28, // Angled thumb forward along handguard
      restGripTension: 0.74,
    },
    breathingAmp: 0.004,
    lookLagScale: 0.82,
    lookRollBank: 0.058,
    walkBobAmp: 0.01,
    sprintCantRollRad: 0.44,
    sprintPitchRad: -0.24,
    equipDurationSec: 0.34,
    equipOvershootRad: 0.048,
  },

  scatter_pulse: {
    // Archetype 3: Heavy Scatter Shotgun / Plasma Breach (Pump_ShellByShell + Vertical_Foregrip)
    weaponId: 'scatter_pulse',
    archetypeLabel: 'Heavy Breach Scatter Shotgun',
    weightInertia: 1.24,
    gripStyle: 'Vertical_Foregrip',
    reloadArchetype: 'Pump_ShellByShell',
    sockets: {
      RightHand_Grip: { pos: [0.052, -0.084, -0.02], rot: [-0.2, 0.06, -0.08] },
      LeftHand_Foregrip: { pos: [-0.026, -0.052, -0.32], rot: [0.1, -0.42, 0.04] },
      Trigger_Target: { pos: [0.008, -0.034, -0.055], rot: [-0.14, 0, 0] },
      Mag_Grab: { pos: [-0.018, -0.125, -0.185], rot: [0.34, -0.28, 0.32] },
      ChargingHandle_Grab: { pos: [-0.026, -0.052, -0.24], rot: [0.1, -0.42, 0.04] },
      BoltRelease_Target: { pos: [-0.036, -0.01, -0.15], rot: [0.12, -0.46, 0.26] },
      Safety_Target: { pos: [-0.026, 0.008, -0.035], rot: [-0.1, 0.1, 0] },
    },
    recoil: {
      kickBack: 0.062,
      pitchClimb: 0.115,
      rollTorque: 0.052,
      yawJitter: 0.022,
      recoveryStiffness: 175,
      damping: 0.72,
      overshootFactor: 0.13,
      supportHandTremorAmp: 0.0065,
      supportHandTremorHz: 29,
      boltBlowbackTravel: 0.068,
      triggerResetSec: 0.14,
      cameraKickScale: 0.42,
    },
    reload: {
      anticipationCantSec: 0.22,
      cantRollRad: 0.61, // ~35 deg deep cant exposing loading port
      cantPitchRad: 0.18,
      magExtractSec: 0.38,
      magDropLightenBounceRad: 0.022,
      magInsertSec: 0.58,
      lipHesitationStart: 0.52,
      lipHesitationEnd: 0.64,
      magSeatJoltPitchRad: 0.054,
      chamberingSec: 0.46, // Heavy rack/pump stroke back & lock forward
      boltSlamShudderRollRad: 0.058,
      regripSettleSec: 0.28,
    },
    fingerPose: {
      triggerDisciplineCurl: 0.05,
      triggerReadyCurl: 0.4,
      triggerFireCurl: 0.96,
      supportThumbWrapRad: 0.34,
      restGripTension: 0.78,
    },
    breathingAmp: 0.0056,
    lookLagScale: 1.24,
    lookRollBank: 0.082,
    walkBobAmp: 0.014,
    sprintCantRollRad: 0.54,
    sprintPitchRad: -0.32,
    equipDurationSec: 0.5,
    equipOvershootRad: 0.068,
  },

  ak47: {
    // Archetype 3B: AK-47 7.62×39mm Heavy Assault Rifle (RockAndLock_ChargingHandle + Angled_Grip)
    weaponId: 'ak47',
    archetypeLabel: 'AK-47 7.62×39mm Rifle',
    weightInertia: 1.12,
    gripStyle: 'Angled_Grip',
    reloadArchetype: 'RockAndLock_ChargingHandle',
    sockets: {
      RightHand_Grip: { pos: [0.048, -0.082, 0.01], rot: [-0.21, 0.06, -0.08] },
      LeftHand_Foregrip: { pos: [-0.022, -0.046, -0.34], rot: [0.08, -0.44, 0.04] },
      Trigger_Target: { pos: [0.008, -0.032, -0.044], rot: [-0.14, 0, 0] },
      Mag_Grab: { pos: [-0.012, -0.152, -0.185], rot: [0.3, -0.34, 0.26] },
      ChargingHandle_Grab: { pos: [0.048, 0.024, -0.135], rot: [0.1, -0.22, 0.24] },
      BoltRelease_Target: { pos: [0.048, 0.024, -0.135], rot: [0.1, -0.22, 0.24] },
      Safety_Target: { pos: [0.036, 0.01, -0.055], rot: [-0.1, 0.14, 0] },
    },
    recoil: {
      kickBack: 0.044,
      pitchClimb: 0.072,
      rollTorque: 0.038,
      yawJitter: 0.018,
      recoveryStiffness: 205,
      damping: 0.75,
      overshootFactor: 0.11,
      supportHandTremorAmp: 0.0048,
      supportHandTremorHz: 33,
      boltBlowbackTravel: 0.058,
      triggerResetSec: 0.085,
      cameraKickScale: 0.34,
    },
    reload: {
      anticipationCantSec: 0.2,
      cantRollRad: 0.56,
      cantPitchRad: 0.14,
      magExtractSec: 0.38, // Rock-and-lock curved mag extraction
      magDropLightenBounceRad: 0.036,
      magInsertSec: 0.56, // Front-lip hook hesitation + crisp rock-in lock
      lipHesitationStart: 0.52,
      lipHesitationEnd: 0.66,
      magSeatJoltPitchRad: 0.052,
      chamberingSec: 0.44, // Underhand/overhand AK charging handle pull + steel spring slam
      boltSlamShudderRollRad: 0.052,
      regripSettleSec: 0.25,
    },
    fingerPose: {
      triggerDisciplineCurl: 0.04,
      triggerReadyCurl: 0.42,
      triggerFireCurl: 0.95,
      supportThumbWrapRad: 0.32,
      restGripTension: 0.75,
    },
    breathingAmp: 0.0052,
    lookLagScale: 1.12,
    lookRollBank: 0.074,
    walkBobAmp: 0.013,
    sprintCantRollRad: 0.5,
    sprintPitchRad: -0.3,
    equipDurationSec: 0.46,
    equipOvershootRad: 0.06,
  },

  scar_h: {
    // Archetype 3C: SCAR-H 7.62 NATO Heavy Battle Rifle (DropFree_BoltCatch + C_Clamp)
    weaponId: 'scar_h',
    archetypeLabel: 'SCAR-H 7.62 NATO Battle Rifle',
    weightInertia: 1.18,
    gripStyle: 'C_Clamp',
    reloadArchetype: 'DropFree_BoltCatch',
    sockets: {
      RightHand_Grip: { pos: [0.05, -0.084, 0.012], rot: [-0.21, 0.06, -0.08] },
      LeftHand_Foregrip: { pos: [-0.022, -0.046, -0.35], rot: [0.08, -0.44, 0.04] },
      Trigger_Target: { pos: [0.008, -0.032, -0.042], rot: [-0.15, 0, 0] },
      Mag_Grab: { pos: [-0.012, -0.148, -0.18], rot: [0.24, -0.32, 0.24] },
      ChargingHandle_Grab: { pos: [-0.044, 0.032, -0.18], rot: [0.12, -0.35, 0.28] },
      BoltRelease_Target: { pos: [-0.044, 0.018, -0.155], rot: [0.05, -0.58, 0.36] },
      Safety_Target: { pos: [-0.024, 0.004, -0.025], rot: [-0.1, 0.12, 0] },
    },
    recoil: {
      kickBack: 0.048,
      pitchClimb: 0.078,
      rollTorque: 0.034,
      yawJitter: 0.014,
      recoveryStiffness: 198,
      damping: 0.74,
      overshootFactor: 0.11,
      supportHandTremorAmp: 0.0052,
      supportHandTremorHz: 32,
      boltBlowbackTravel: 0.062,
      triggerResetSec: 0.09,
      cameraKickScale: 0.36,
    },
    reload: {
      anticipationCantSec: 0.19,
      cantRollRad: 0.54,
      cantPitchRad: 0.13,
      magExtractSec: 0.35,
      magDropLightenBounceRad: 0.038,
      magInsertSec: 0.54,
      lipHesitationStart: 0.55,
      lipHesitationEnd: 0.67,
      magSeatJoltPitchRad: 0.054,
      chamberingSec: 0.39, // Crisp SCAR palm slap on ping-pong paddle bolt catch
      boltSlamShudderRollRad: 0.05,
      regripSettleSec: 0.25,
    },
    fingerPose: {
      triggerDisciplineCurl: 0.04,
      triggerReadyCurl: 0.42,
      triggerFireCurl: 0.95,
      supportThumbWrapRad: 0.46,
      restGripTension: 0.76,
    },
    breathingAmp: 0.0054,
    lookLagScale: 1.18,
    lookRollBank: 0.078,
    walkBobAmp: 0.0135,
    sprintCantRollRad: 0.52,
    sprintPitchRad: -0.3,
    equipDurationSec: 0.48,
    equipOvershootRad: 0.062,
  },

  plasma_marksman: {
    // Archetype 4: Precision Marksman Rifle (DropFree_BoltCatch + C_Clamp)
    weaponId: 'plasma_marksman',
    archetypeLabel: 'Precision Marksman DMR',
    weightInertia: 1.08,
    gripStyle: 'C_Clamp',
    reloadArchetype: 'DropFree_BoltCatch',
    sockets: {
      RightHand_Grip: { pos: [0.048, -0.078, -0.015], rot: [-0.18, 0.06, -0.08] },
      LeftHand_Foregrip: { pos: [-0.022, -0.044, -0.3], rot: [0.08, -0.42, 0.04] },
      Trigger_Target: { pos: [0.008, -0.03, -0.052], rot: [-0.12, 0, 0] },
      Mag_Grab: { pos: [-0.014, -0.14, -0.175], rot: [0.24, -0.32, 0.25] },
      ChargingHandle_Grab: { pos: [-0.022, 0.048, -0.06], rot: [0.14, -0.25, 0.15] },
      BoltRelease_Target: { pos: [-0.04, 0.016, -0.15], rot: [0.06, -0.55, 0.32] },
      Safety_Target: { pos: [-0.024, 0.004, -0.03], rot: [-0.08, 0.12, 0] },
    },
    recoil: {
      kickBack: 0.042,
      pitchClimb: 0.068,
      rollTorque: 0.032,
      yawJitter: 0.01,
      recoveryStiffness: 215,
      damping: 0.76,
      overshootFactor: 0.1,
      supportHandTremorAmp: 0.0042,
      supportHandTremorHz: 34,
      boltBlowbackTravel: 0.054,
      triggerResetSec: 0.095,
      cameraKickScale: 0.31,
    },
    reload: {
      anticipationCantSec: 0.2,
      cantRollRad: 0.54,
      cantPitchRad: 0.13,
      magExtractSec: 0.38,
      magDropLightenBounceRad: 0.035,
      magInsertSec: 0.55,
      lipHesitationStart: 0.56,
      lipHesitationEnd: 0.68,
      magSeatJoltPitchRad: 0.05,
      chamberingSec: 0.4,
      boltSlamShudderRollRad: 0.046,
      regripSettleSec: 0.25,
    },
    fingerPose: {
      triggerDisciplineCurl: 0.04,
      triggerReadyCurl: 0.41,
      triggerFireCurl: 0.95,
      supportThumbWrapRad: 0.44,
      restGripTension: 0.74,
    },
    breathingAmp: 0.0044,
    lookLagScale: 1.08,
    lookRollBank: 0.072,
    walkBobAmp: 0.0125,
    sprintCantRollRad: 0.5,
    sprintPitchRad: -0.29,
    equipDurationSec: 0.45,
    equipOvershootRad: 0.058,
  },

  ranger_dmr: {
    // Archetype 5: Heavy Bolt-Action Void Sniper / AWP (BoltAction_Mag + Angled_Grip)
    weaponId: 'ranger_dmr',
    archetypeLabel: 'AWP Bolt-Action Sniper',
    weightInertia: 1.38,
    gripStyle: 'Angled_Grip',
    reloadArchetype: 'BoltAction_Mag',
    sockets: {
      RightHand_Grip: { pos: [0.048, -0.08, 0.005], rot: [-0.2, 0.06, -0.08] },
      LeftHand_Foregrip: { pos: [-0.02, -0.044, -0.38], rot: [0.08, -0.44, 0.04] },
      Trigger_Target: { pos: [0.008, -0.032, -0.048], rot: [-0.12, 0, 0] },
      Mag_Grab: { pos: [-0.014, -0.145, -0.21], rot: [0.24, -0.34, 0.22] },
      ChargingHandle_Grab: { pos: [0.058, 0.022, -0.085], rot: [-0.25, 0.26, -0.35] }, // Right-side bolt knob!
      BoltRelease_Target: { pos: [0.058, 0.022, -0.085], rot: [-0.25, 0.26, -0.35] },
      Safety_Target: { pos: [-0.022, 0.006, -0.022], rot: [-0.08, 0.12, 0] },
    },
    recoil: {
      kickBack: 0.072,
      pitchClimb: 0.135,
      rollTorque: 0.044,
      yawJitter: 0.014,
      recoveryStiffness: 160,
      damping: 0.71,
      overshootFactor: 0.14,
      supportHandTremorAmp: 0.0058,
      supportHandTremorHz: 28,
      boltBlowbackTravel: 0.078,
      triggerResetSec: 0.16,
      cameraKickScale: 0.48,
    },
    reload: {
      anticipationCantSec: 0.24,
      cantRollRad: 0.56,
      cantPitchRad: 0.15,
      magExtractSec: 0.42,
      magDropLightenBounceRad: 0.038,
      magInsertSec: 0.62,
      lipHesitationStart: 0.55,
      lipHesitationEnd: 0.68,
      magSeatJoltPitchRad: 0.052,
      chamberingSec: 0.48, // Deliberate bolt lift -> rear pull under spring tension -> push & lock down
      boltSlamShudderRollRad: 0.054,
      regripSettleSec: 0.29,
    },
    fingerPose: {
      triggerDisciplineCurl: 0.03,
      triggerReadyCurl: 0.38,
      triggerFireCurl: 0.96,
      supportThumbWrapRad: 0.24,
      restGripTension: 0.76,
    },
    breathingAmp: 0.0062,
    lookLagScale: 1.38,
    lookRollBank: 0.09,
    walkBobAmp: 0.015,
    sprintCantRollRad: 0.56,
    sprintPitchRad: -0.34,
    equipDurationSec: 0.55,
    equipOvershootRad: 0.072,
  },

  sidearm: {
    // Archetype 6: Tactical Sidearm / Compact 9mm PDW (Pistol_SlideRelease + Pistol_TwoHand_ThumbsForward)
    weaponId: 'sidearm',
    archetypeLabel: 'Tactical 9mm Sidearm',
    weightInertia: 0.64,
    gripStyle: 'Pistol_TwoHand_ThumbsForward',
    reloadArchetype: 'Pistol_SlideRelease',
    sockets: {
      RightHand_Grip: { pos: [0.044, -0.078, -0.005], rot: [-0.18, 0.06, -0.08] },
      LeftHand_Foregrip: { pos: [-0.018, -0.048, -0.24], rot: [0.1, -0.48, 0.04] },
      Trigger_Target: { pos: [0.006, -0.026, -0.046], rot: [-0.1, 0, 0] },
      Mag_Grab: { pos: [0.012, -0.155, -0.018], rot: [0.35, -0.22, 0.18] },
      ChargingHandle_Grab: { pos: [-0.016, 0.038, -0.095], rot: [0.08, -0.35, 0.3] }, // Slide serrations pinch
      BoltRelease_Target: { pos: [-0.024, 0.018, -0.055], rot: [-0.04, -0.24, 0.16] }, // Slide stop lever
      Safety_Target: { pos: [-0.02, 0.012, -0.018], rot: [-0.06, 0.1, 0] },
    },
    recoil: {
      kickBack: 0.026,
      pitchClimb: 0.064,
      rollTorque: 0.03,
      yawJitter: 0.015,
      recoveryStiffness: 310,
      damping: 0.82,
      overshootFactor: 0.08,
      supportHandTremorAmp: 0.0032,
      supportHandTremorHz: 40,
      boltBlowbackTravel: 0.044,
      triggerResetSec: 0.065,
      cameraKickScale: 0.16,
    },
    reload: {
      anticipationCantSec: 0.15,
      cantRollRad: 0.45, // ~26 deg snappy pistol cant
      cantPitchRad: 0.14,
      magExtractSec: 0.3,
      magDropLightenBounceRad: 0.034, // Crisp empty mag drop pop
      magInsertSec: 0.46,
      lipHesitationStart: 0.55,
      lipHesitationEnd: 0.66,
      magSeatJoltPitchRad: 0.046,
      chamberingSec: 0.35, // Crisp thumb slide-release / pinch overhand rack
      boltSlamShudderRollRad: 0.036,
      regripSettleSec: 0.2,
    },
    fingerPose: {
      triggerDisciplineCurl: 0.03,
      triggerReadyCurl: 0.44,
      triggerFireCurl: 0.94,
      supportThumbWrapRad: 0.14, // Thumbs-forward locked along dust cover
      restGripTension: 0.7,
    },
    breathingAmp: 0.0034,
    lookLagScale: 0.64,
    lookRollBank: 0.046,
    walkBobAmp: 0.0085,
    sprintCantRollRad: 0.38,
    sprintPitchRad: -0.2,
    equipDurationSec: 0.28,
    equipOvershootRad: 0.042,
  },

  energy_cannon: {
    weaponId: 'energy_cannon',
    archetypeLabel: 'Heavy Energy Cannon',
    weightInertia: 1.32,
    gripStyle: 'Vertical_Foregrip',
    reloadArchetype: 'Pump_ShellByShell',
    sockets: {
      RightHand_Grip: { pos: [0.052, -0.084, -0.02], rot: [-0.2, 0.06, -0.08] },
      LeftHand_Foregrip: { pos: [-0.026, -0.052, -0.32], rot: [0.1, -0.42, 0.04] },
      Trigger_Target: { pos: [0.008, -0.034, -0.055], rot: [-0.14, 0, 0] },
      Mag_Grab: { pos: [-0.018, -0.125, -0.185], rot: [0.34, -0.28, 0.32] },
      ChargingHandle_Grab: { pos: [-0.026, -0.052, -0.24], rot: [0.1, -0.42, 0.04] },
      BoltRelease_Target: { pos: [-0.036, -0.01, -0.15], rot: [0.12, -0.46, 0.26] },
      Safety_Target: { pos: [-0.026, 0.008, -0.035], rot: [-0.1, 0.1, 0] },
    },
    recoil: {
      kickBack: 0.066,
      pitchClimb: 0.12,
      rollTorque: 0.054,
      yawJitter: 0.02,
      recoveryStiffness: 170,
      damping: 0.72,
      overshootFactor: 0.13,
      supportHandTremorAmp: 0.0068,
      supportHandTremorHz: 28,
      boltBlowbackTravel: 0.072,
      triggerResetSec: 0.15,
      cameraKickScale: 0.44,
    },
    reload: {
      anticipationCantSec: 0.22,
      cantRollRad: 0.58,
      cantPitchRad: 0.16,
      magExtractSec: 0.4,
      magDropLightenBounceRad: 0.026,
      magInsertSec: 0.58,
      lipHesitationStart: 0.54,
      lipHesitationEnd: 0.66,
      magSeatJoltPitchRad: 0.056,
      chamberingSec: 0.45,
      boltSlamShudderRollRad: 0.06,
      regripSettleSec: 0.28,
    },
    fingerPose: {
      triggerDisciplineCurl: 0.05,
      triggerReadyCurl: 0.4,
      triggerFireCurl: 0.96,
      supportThumbWrapRad: 0.34,
      restGripTension: 0.78,
    },
    breathingAmp: 0.0058,
    lookLagScale: 1.32,
    lookRollBank: 0.085,
    walkBobAmp: 0.0145,
    sprintCantRollRad: 0.55,
    sprintPitchRad: -0.33,
    equipDurationSec: 0.52,
    equipOvershootRad: 0.07,
  },
};

export function getWeaponAnimProfile(weaponId: WeaponId): WeaponAnimationProfile {
  return WEAPON_ANIM_PROFILES[weaponId] ?? WEAPON_ANIM_PROFILES.pulse_carbine;
}
