import type { WeaponId } from '@wve/shared';
import {
  getWeaponAnimProfile,
  type WeaponAnimationProfile,
  type WeaponSocketName,
} from './weaponAnimProfiles';
import type { HandMicroDetailInput } from './handIkRig';

export type ReloadKind = 'tactical' | 'empty';

export type ReloadPhaseName =
  | 'none'
  | 'anticipation_cant'
  | 'mag_extract'
  | 'mag_insert'
  | 'chambering'
  | 'regrip_settle';

export type AnimAudioCue =
  | 'safety_click'
  | 'mag_release'
  | 'mag_out'
  | 'mag_in'
  | 'bolt_slap'
  | 'charging_pull'
  | 'charging_release'
  | 'hand_slap';

export interface AnimStepInput {
  /** Frame delta in seconds (clamped cleanly for 60 FPS stability) */
  dt: number;
  /** Elapsed time in seconds */
  elapsedSec: number;
  /** Camera angular velocity (rad/s) for look lag + wrist banking */
  lookYawVel: number;
  lookPitchVel: number;
  /** Real-world or simulated horizontal move speed (m/s) */
  moveSpeedMps: number;
  /** True when sprinting rapidly */
  isSprinting: boolean;
  /** True when aiming down sights or holding sniper scope */
  isAds: boolean;
  /** True when actively firing or ready to fire */
  readyToFire: boolean;
  /** True when reduced-motion accessibility option is enabled */
  reducedMotion: boolean;
}

export interface HandSocketGoal {
  from: WeaponSocketName;
  to: WeaponSocketName;
  weight: number;
  offset: [number, number, number];
  euler: [number, number, number];
}

export interface AnimPoseOutput {
  /** Weapon root additive position offset (meters) */
  weaponPos: [number, number, number];
  /** Weapon root additive rotation (Euler XYZ radians) */
  weaponRot: [number, number, number];
  /** Gun body reload/chamber cant & bounce (Euler XYZ radians) */
  gunBodyRot: [number, number, number];
  /** Magazine vertical/forward slide offset along magwell (meters) */
  magOffset: [number, number, number];
  /** Mechanical blowback bolt/slide rearward travel (meters) */
  slideTravelZ: number;
  /** Trigger pull angle (0..1) */
  triggerPull01: number;
  /** Left & Right Hand IK socket blend goals (0.0 -> 1.0, gimbal-free SLERP) */
  rightHandGoal: HandSocketGoal;
  leftHandGoal: HandSocketGoal;
  /** Hand & finger micro-detailing telemetry */
  rightHandMicro: HandMicroDetailInput;
  leftHandMicro: HandMicroDetailInput;
  /** Subtle camera micro-bump / kick impulse (radians) */
  cameraImpulse: { pitch: number; yaw: number; roll: number };
  /** Exact frame-synced audio cues triggered on this tick */
  audioCues: AnimAudioCue[];
  /** Current reload phase (or 'none') & reload kind */
  reloadPhase: ReloadPhaseName;
  reloadKind: ReloadKind | null;
  /** True on the exact frame a spent magazine should eject physically */
  ejectSpentCellNow: boolean;
}

// ---- Non-linear crisp AAA curve helpers (NO floaty linear easing!) ----
function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function easeOutCubic(t: number): number {
  const u = 1 - clamp01(t);
  return 1 - u * u * u;
}

function easeInCubic(t: number): number {
  const x = clamp01(t);
  return x * x * x;
}

function easeOutQuart(t: number): number {
  const u = 1 - clamp01(t);
  return 1 - u * u * u * u;
}

/** Fast acceleration -> slight 2-frame overshoot -> crisp hard mechanical settle */
function easeOutBackSnap(t: number, overshoot = 1.45): number {
  const x = clamp01(t) - 1;
  return 1 + (overshoot + 1) * x * x * x + overshoot * x * x;
}

/** Smooth bell pulse peaking sharply at `peakAt` with short ease-out */
function sharpImpulseBell(t: number, peakAt = 0.25): number {
  const x = clamp01(t);
  if (x <= peakAt) {
    return easeOutCubic(x / Math.max(0.001, peakAt));
  }
  return 1 - easeOutQuart((x - peakAt) / Math.max(0.001, 1 - peakAt));
}

/**
 * Unified 60 FPS AAA First-Person Hand, Weapon, Micro-Detail, 4-Phase Recoil &
 * 5-Phase Tactical/Empty Reload State Machine.
 */
export class FirstPersonAnimController {
  private profile: WeaponAnimationProfile;

  // Equip / Swap state
  private equipTimer = 0;
  private equipActive = true;
  private swapOutBlend = 0;
  private equipHandSlapFired = false;
  private equipSafetyFired = false;

  // Look lag & delayed wrist roll spring state
  private lagYaw = 0;
  private lagPitch = 0;
  private lagRoll = 0;
  private smoothLookYawVel = 0;
  private smoothLookPitchVel = 0;
  private smoothMoveSpeedMps = 0;
  private walkCycle = 0;
  private sprintBlend = 0;
  private adsBlend = 0;

  // 4-Phase Recoil & Spring-Damper Recovery state
  private recoilZ = 0;
  private recoilVelZ = 0;
  private recoilPitch = 0;
  private recoilPitchVel = 0;
  private recoilRoll = 0;
  private recoilYaw = 0;
  private slideTravelZ = 0;
  private triggerTimer = 0;
  private tremorEnergy = 0;
  private recoilGripSpike = 0;
  private postActionReadjustTimer = 0;
  private postActionReadjustSign = 1;
  private shotIndex = 0;

  // Camera micro-bump impulse spring (for mag_in, bolt_slap, hand_slap, firing)
  private camBumpPitch = 0;
  private camBumpYaw = 0;
  private camBumpRoll = 0;

  // 5-Phase Tactical / Empty Reload State Machine
  private reloadActive = false;
  private reloadKind: ReloadKind = 'tactical';
  private reloadPhase: ReloadPhaseName = 'none';
  private reloadPhaseTime = 0;
  private cueFlags = new Set<string>();
  private magLightenBounce = 0;
  private magSeatJolt = 0;
  private boltSlamShudder = 0;
  private regripSlap = 0;
  private thumbFlickEnergy = 0;

  constructor(weaponId: WeaponId) {
    this.profile = getWeaponAnimProfile(weaponId);
    this.triggerEquip(weaponId);
  }

  public getProfile(): WeaponAnimationProfile {
    return this.profile;
  }

  public getReloadPhase(): ReloadPhaseName {
    return this.reloadPhase;
  }

  public isReloading(): boolean {
    return this.reloadActive;
  }

  /** Computes exact total reload duration (shorter on tactical reload since chambering is skipped) */
  public getTotalReloadDurationSec(kind: ReloadKind): number {
    const r = this.profile.reload;
    return (
      r.anticipationCantSec +
      r.magExtractSec +
      r.magInsertSec +
      (kind === 'empty' ? r.chamberingSec : 0) +
      r.regripSettleSec
    );
  }

  public triggerEquip(weaponId: WeaponId): void {
    this.profile = getWeaponAnimProfile(weaponId);
    this.reloadActive = false;
    this.reloadPhase = 'none';
    this.reloadPhaseTime = 0;
    this.cueFlags.clear();
    this.equipActive = true;
    this.equipTimer = 0;
    this.equipHandSlapFired = false;
    this.equipSafetyFired = false;
    this.swapOutBlend = 0;
  }

  public setSwappingOut(active: boolean): void {
    this.swapOutBlend = active ? 1 : 0;
  }

  /**
   * Triggers Phase 1 (Ignition & Impulse) of the 4-phase shooting sequence:
   * instant rearward kick, muzzle climb, randomized horizontal roll torque,
   * synchronized bolt/slide blowback, trigger pull, support-hand tremor, and grip squeeze.
   */
  public triggerFire(reducedMotion = false): void {
    const r = this.profile.recoil;
    const motionScale = reducedMotion ? 0.28 : 1.0;
    this.shotIndex += 1;

    // Deterministic alternating micro-randomization so consecutive shots never feel identical
    const sign = this.shotIndex % 2 === 0 ? 1 : -1;
    const jitter = 0.78 + ((this.shotIndex * 37) % 100) / 220;

    // Phase 1: Ignition & Impulse (Frames 1-2)
    this.recoilVelZ += r.kickBack * 17.5 * motionScale;
    this.recoilZ = Math.min(0.14, this.recoilZ + r.kickBack * 0.45 * motionScale);
    this.recoilPitchVel += r.pitchClimb * 13.5 * motionScale;
    this.recoilPitch = Math.min(0.28, this.recoilPitch + r.pitchClimb * 0.35 * motionScale);
    this.recoilRoll += sign * r.rollTorque * jitter * motionScale;
    this.recoilYaw += -sign * r.yawJitter * jitter * motionScale;

    // Phase 2: Mechanical sync (bolt blowback + trigger pull)
    this.slideTravelZ = r.boltBlowbackTravel;
    this.triggerTimer = r.triggerResetSec;

    // Phase 3: Support-hand secondary vibration + firing-hand grip compression
    this.tremorEnergy = 1.0;
    this.recoilGripSpike = 1.0;

    // Post-shot 1-2 deg organic finger readjustment scheduled right after settle
    this.postActionReadjustTimer = 0.28;
    this.postActionReadjustSign = sign;

    // Camera micro-kick
    this.camBumpPitch += r.pitchClimb * r.cameraKickScale * motionScale;
    this.camBumpRoll += sign * r.rollTorque * 0.25 * r.cameraKickScale * motionScale;
  }

  /** Starts the 5-phase modular reload sequence (`tactical` skips Phase 4 chambering; `empty` runs full chambering) */
  public triggerReload(kind: ReloadKind): void {
    if (this.reloadActive && this.reloadPhase !== 'regrip_settle') return;
    this.reloadActive = true;
    this.reloadKind = kind;
    this.reloadPhase = 'anticipation_cant';
    this.reloadPhaseTime = 0;
    this.cueFlags.clear();
    this.equipActive = false;
  }

  public cancelReload(): void {
    this.reloadActive = false;
    this.reloadPhase = 'none';
    this.reloadPhaseTime = 0;
    this.cueFlags.clear();
  }

  public step(input: AnimStepInput): AnimPoseOutput {
    const dt = Math.max(0.001, Math.min(0.05, input.dt));
    const p = this.profile;
    const motionScale = input.reducedMotion ? 0.28 : 1.0;
    const cues: AnimAudioCue[] = [];
    let ejectSpentCellNow = false;

    const emitOnce = (key: string, cue: AnimAudioCue) => {
      if (!this.cueFlags.has(key)) {
        this.cueFlags.add(key);
        cues.push(cue);
      }
    };

    // Smooth ADS & Sprint state blends (frame-rate-independent exponential damping)
    const adsTarget = input.isAds && !this.reloadActive ? 1 : 0;
    this.adsBlend += (adsTarget - this.adsBlend) * (1 - Math.exp(-14 * dt));
    const sprintTarget = input.isSprinting && !this.reloadActive && !input.isAds ? 1 : 0;
    this.sprintBlend += (sprintTarget - this.sprintBlend) * (1 - Math.exp(-10 * dt));

    // Low-pass filter noisy phone gyroscope/touch angular velocity & stride speed
    // so sudden sensor spikes never jerk or twitch the weapon/hands!
    const velAlpha = 1 - Math.exp(-14 * dt);
    this.smoothLookYawVel += (input.lookYawVel - this.smoothLookYawVel) * velAlpha;
    this.smoothLookPitchVel += (input.lookPitchVel - this.smoothLookPitchVel) * velAlpha;
    this.smoothMoveSpeedMps += (input.moveSpeedMps - this.smoothMoveSpeedMps) * (1 - Math.exp(-9 * dt));

    // ---- LAYER 1: Organic Asymmetrical Breathing Sway (Figure-8 Lissajous, NOT robotic sine) ----
    const breathScale = p.breathingAmp * (1 - this.adsBlend * 0.68) * motionScale;
    const t = input.elapsedSec;
    const breathX = (Math.sin(t * 0.83) * 0.72 + Math.sin(t * 1.91 + 0.6) * 0.28) * breathScale;
    // Asymmetric inhale/exhale shoulder lift (slightly longer exhale settle)
    const inhaleRaw = Math.sin(t * 1.29);
    const breathY =
      (inhaleRaw * 0.68 + Math.sin(t * 2.58 - 0.9) * 0.32) * breathScale * 0.88;
    const breathRoll = Math.sin(t * 0.83 + 0.4) * breathScale * 1.4;

    // ---- LAYER 2: Look-Velocity Lag & Delayed Wrist Banking (Roll) ----
    const lagMult = p.lookLagScale * (1 - this.adsBlend * 0.55) * motionScale;
    const clampedYawVel = Math.max(-5.5, Math.min(5.5, this.smoothLookYawVel));
    const clampedPitchVel = Math.max(-4.5, Math.min(4.5, this.smoothLookPitchVel));
    const targetLagYaw = Math.max(-0.068, Math.min(0.068, -clampedYawVel * 0.014 * lagMult));
    const targetLagPitch = Math.max(-0.052, Math.min(0.052, -clampedPitchVel * 0.012 * lagMult));
    const targetLagRoll = Math.max(-0.1, Math.min(0.1, -clampedYawVel * p.lookRollBank * 0.21 * lagMult));

    const lagLerp = 1 - Math.exp((-10.5 / Math.max(0.6, p.weightInertia)) * dt);
    const rollLerp = 1 - Math.exp((-7.2 / Math.max(0.6, p.weightInertia)) * dt); // Silky delayed wrist banking
    this.lagYaw += (targetLagYaw - this.lagYaw) * lagLerp;
    this.lagPitch += (targetLagPitch - this.lagPitch) * lagLerp;
    this.lagRoll += (targetLagRoll - this.lagRoll) * rollLerp;

    // ---- LAYER 3: Walk / Tactical Sprint Weight Transfer & Footstep Bob ----
    const walkStrength = clamp01(this.smoothMoveSpeedMps / 2.2) * (1 - this.adsBlend * 0.65) * motionScale;
    const strideFreq = input.isSprinting ? 10.5 : 7.2;
    this.walkCycle += dt * strideFreq * (0.2 + walkStrength * 0.8);
    const stepX = Math.cos(this.walkCycle) * p.walkBobAmp * walkStrength;
    // Sharp heel-strike drop, smooth push-off rise
    const stepY = -Math.abs(Math.sin(this.walkCycle)) * p.walkBobAmp * 1.25 * walkStrength;
    const stepRoll = Math.sin(this.walkCycle) * 0.024 * walkStrength;

    const sprintCantRoll = this.sprintBlend * p.sprintCantRollRad;
    const sprintPitch = this.sprintBlend * p.sprintPitchRad;
    const sprintPosY = -this.sprintBlend * 0.045;
    const sprintPosX = -this.sprintBlend * 0.032;

    // ---- LAYER 4: Crisp Equip / Draw + 2-3 Frame Overshoot Catch Bounce ----
    let equipDropY = 0;
    let equipPitch = 0;
    let equipRoll = 0;
    let equipLeftSlapWeight = 1;
    if (this.equipActive) {
      this.equipTimer += dt;
      const u = clamp01(this.equipTimer / p.equipDurationSec);
      const drawProgress = easeOutBackSnap(u, 1.35);
      equipDropY = (1 - drawProgress) * -0.24;
      equipPitch = (1 - drawProgress) * -0.78;
      // 2-3 frame overshoot bounce as support hand slaps onto handguard (~72% through draw)
      if (u >= 0.72 && !this.equipHandSlapFired) {
        this.equipHandSlapFired = true;
        cues.push('hand_slap');
        this.camBumpRoll += 0.012 * motionScale;
      }
      // Firing thumb flicks safety off (~85% through draw)
      if (u >= 0.85 && !this.equipSafetyFired) {
        this.equipSafetyFired = true;
        cues.push('safety_click');
        this.thumbFlickEnergy = 1.0;
      }
      equipLeftSlapWeight = easeOutCubic(clamp01((u - 0.35) / 0.42));
      equipRoll = u > 0.72 ? Math.sin((u - 0.72) * Math.PI * 3.5) * p.equipOvershootRad * (1 - u) : 0;
      if (u >= 1) {
        this.equipActive = false;
      }
    }

    // ---- LAYER 5: 4-Phase Shooting & Underdamped Overshoot Recovery ----
    const r = p.recoil;
    const omega = Math.sqrt(r.recoveryStiffness);
    const c = 2 * r.damping * omega;

    // Rearward kick spring-damper
    const accZ = -r.recoveryStiffness * this.recoilZ - c * this.recoilVelZ;
    this.recoilVelZ += accZ * dt;
    this.recoilZ = Math.max(-0.018, Math.min(0.15, this.recoilZ + this.recoilVelZ * dt));

    // Pitch climb spring-damper (underdamped damping < 0.82 creates authentic 1-2 frame downward overshoot!)
    const accP = -r.recoveryStiffness * 0.82 * this.recoilPitch - c * 0.82 * this.recoilPitchVel;
    this.recoilPitchVel += accP * dt;
    this.recoilPitch = Math.max(
      -r.pitchClimb * r.overshootFactor * 2.2,
      Math.min(0.32, this.recoilPitch + this.recoilPitchVel * dt),
    );

    this.recoilRoll *= Math.pow(0.008, dt);
    this.recoilYaw *= Math.pow(0.01, dt);
    this.slideTravelZ *= Math.pow(0.0012, dt);
    this.triggerTimer = Math.max(0, this.triggerTimer - dt);
    this.tremorEnergy *= Math.pow(0.004, dt);
    this.recoilGripSpike *= Math.pow(0.012, dt);
    this.thumbFlickEnergy *= Math.pow(0.005, dt);

    // Subtle 1-2 deg post-action finger/palm readjustment after firing or magazine seating
    let microReadjustRad = 0;
    if (this.postActionReadjustTimer > 0) {
      this.postActionReadjustTimer = Math.max(0, this.postActionReadjustTimer - dt);
      const u = 1 - this.postActionReadjustTimer / 0.28;
      // ~0.9 degree gentle organic settle twitch (smooth, never jittery)
      microReadjustRad = Math.sin(u * Math.PI) * 0.016 * this.postActionReadjustSign * motionScale;
    }

    // ---- LAYER 6: 5-Phase Modular Reload Choreography (Tactical + Empty) ----
    let gunBodyPitch = 0;
    let gunBodyRoll = 0;
    let gunBodyYaw = 0;
    let magOffsetY = 0;
    let magOffsetZ = 0;
    let rightGoal: HandSocketGoal = {
      from: 'RightHand_Grip',
      to: 'RightHand_Grip',
      weight: 0,
      offset: [0, 0, 0],
      euler: [0, 0, 0],
    };
    let leftGoal: HandSocketGoal = {
      from: 'LeftHand_Foregrip',
      to: 'LeftHand_Foregrip',
      weight: 0,
      offset: equipLeftSlapWeight < 1 ? [-0.04 * (1 - equipLeftSlapWeight), -0.06 * (1 - equipLeftSlapWeight), 0.04 * (1 - equipLeftSlapWeight)] : [0, 0, 0],
      euler: [0, 0, 0],
    };
    let leftPronation = 0;
    let rightPronation = 0;

    // Decay transient reload mechanical jolts
    this.magLightenBounce *= Math.pow(0.005, dt);
    this.magSeatJolt *= Math.pow(0.004, dt);
    this.boltSlamShudder *= Math.pow(0.003, dt);
    this.regripSlap *= Math.pow(0.005, dt);

    if (this.reloadActive) {
      const rp = p.reload;
      this.reloadPhaseTime += dt;

      if (this.reloadPhase === 'anticipation_cant') {
        // Phase 1: Anticipation & Cant (0.15-0.25s) — index snaps straight, weapon cants 25-35 deg
        const u = clamp01(this.reloadPhaseTime / rp.anticipationCantSec);
        const cEase = easeOutCubic(u);
        gunBodyRoll = cEase * rp.cantRollRad;
        gunBodyPitch = cEase * rp.cantPitchRad;
        leftPronation = cEase * 0.22;
        rightPronation = cEase * 0.16;

        // Pre-reach support hand slightly off foregrip toward magwell
        leftGoal = {
          from: 'LeftHand_Foregrip',
          to: 'Mag_Grab',
          weight: easeInCubic(u) * 0.28,
          offset: [0, 0, 0],
          euler: [0, 0, 0],
        };

        if (u >= 1) {
          this.reloadPhase = 'mag_extract';
          this.reloadPhaseTime = 0;
        }
      } else if (this.reloadPhase === 'mag_extract') {
        // Phase 2: Magazine Release & Extraction (0.30-0.45s)
        const u = clamp01(this.reloadPhaseTime / rp.magExtractSec);
        gunBodyRoll = rp.cantRollRad;
        gunBodyPitch = rp.cantPitchRad;

        if (u >= 0.14) {
          emitOnce('mag_release', 'mag_release');
          this.thumbFlickEnergy = Math.max(this.thumbFlickEnergy, sharpImpulseBell((u - 0.14) / 0.28));
        }

        if (u < 0.35) {
          // Support hand locks onto Mag_Grab (or rocks latch for AK/MP5)
          const reach = easeOutCubic(u / 0.35);
          leftGoal = {
            from: 'LeftHand_Foregrip',
            to: 'Mag_Grab',
            weight: 0.28 + reach * 0.72,
            offset: [0, 0, 0],
            euler: [0, 0, 0],
          };
          leftPronation = 0.22 + reach * 0.24;
        } else {
          // Pull magazine cleanly down along magwell angle (tactical retains; empty fast drop + lighten bounce!)
          const pull = easeInCubic((u - 0.35) / 0.65);
          emitOnce('mag_out', 'mag_out');
          if (this.reloadKind === 'empty' && !this.cueFlags.has('mag_drop_bounce')) {
            this.cueFlags.add('mag_drop_bounce');
            this.magLightenBounce = rp.magDropLightenBounceRad;
            this.camBumpPitch += 0.008 * motionScale;
            ejectSpentCellNow = true;
          }
          const dropMult = this.reloadKind === 'empty' ? 0.22 : 0.17;
          magOffsetY = -pull * dropMult;
          magOffsetZ = pull * 0.025;
          leftGoal = {
            from: 'Mag_Grab',
            to: 'Mag_Grab',
            weight: 1,
            offset: [0, -pull * 0.16, pull * 0.03],
            euler: [pull * 0.18, 0, pull * 0.14],
          };
          leftPronation = 0.46;
        }

        if (u >= 1) {
          this.reloadPhase = 'mag_insert';
          this.reloadPhaseTime = 0;
        }
      } else if (this.reloadPhase === 'mag_insert') {
        // Phase 3: Fresh Mag Alignment (2-3 frame lip hesitation) & Hard Mechanical Seating Stop (0.45-0.65s)
        const u = clamp01(this.reloadPhaseTime / rp.magInsertSec);
        gunBodyRoll = rp.cantRollRad * (1 - clamp01((u - 0.84) / 0.16) * 0.2);
        gunBodyPitch = rp.cantPitchRad;

        let seatProgress = 0;
        if (u < rp.lipHesitationStart) {
          // Bring heavy fresh mag up to magwell lip
          seatProgress = easeOutCubic(u / rp.lipHesitationStart) * 0.72;
        } else if (u < rp.lipHesitationEnd) {
          // 2-3 frame (33-50ms) micro-hesitation alignment slide at magwell lip!
          const h = (u - rp.lipHesitationStart) / Math.max(0.001, rp.lipHesitationEnd - rp.lipHesitationStart);
          seatProgress = 0.72 + h * 0.06;
        } else {
          // Drive straight into hard mechanical stop!
          const drive = easeOutQuart((u - rp.lipHesitationEnd) / Math.max(0.001, 1 - rp.lipHesitationEnd));
          seatProgress = 0.78 + drive * 0.22;
          if (drive >= 0.55) {
            emitOnce('mag_in', 'mag_in');
            if (!this.cueFlags.has('mag_seat_jolt')) {
              this.cueFlags.add('mag_seat_jolt');
              this.magSeatJolt = rp.magSeatJoltPitchRad;
              this.recoilGripSpike = 0.9;
              this.camBumpPitch += 0.018 * motionScale;
              this.camBumpRoll -= 0.012 * motionScale;
              this.postActionReadjustTimer = 0.25;
            }
          }
        }

        const remainingDrop = (1 - seatProgress) * 0.18;
        const lipMicroX =
          u >= rp.lipHesitationStart && u <= rp.lipHesitationEnd
            ? Math.sin((u - rp.lipHesitationStart) * 45) * 0.004
            : 0;
        magOffsetY = -remainingDrop;
        leftGoal = {
          from: 'Mag_Grab',
          to: 'Mag_Grab',
          weight: 1,
          offset: [lipMicroX, -remainingDrop, remainingDrop * 0.15],
          euler: [remainingDrop * 0.6, 0, 0],
        };
        leftPronation = 0.42 * (1 - seatProgress * 0.35);

        if (u >= 1) {
          // EMPTY RELOAD -> Phase 4 Chambering; TACTICAL RELOAD -> Skip directly to Phase 5 Re-Grip!
          this.reloadPhase = this.reloadKind === 'empty' ? 'chambering' : 'regrip_settle';
          this.reloadPhaseTime = 0;
        }
      } else if (this.reloadPhase === 'chambering') {
        // Phase 4: Chambering — EMPTY RELOAD ONLY (0.35-0.50s), Archetype-Specific!
        const u = clamp01(this.reloadPhaseTime / rp.chamberingSec);
        gunBodyRoll = rp.cantRollRad * (0.8 - u * 0.45);
        gunBodyPitch = rp.cantPitchRad * (1 - u * 0.4);

        if (p.reloadArchetype === 'DropFree_BoltCatch') {
          // SCAR / AR Platform: Crisp palm slap on BoltRelease_Target -> horizontal receiver shudder!
          const reach = easeOutCubic(clamp01(u / 0.48));
          const slap = u >= 0.48 ? sharpImpulseBell((u - 0.48) / 0.52, 0.22) : 0;
          leftGoal = {
            from: 'Mag_Grab',
            to: 'BoltRelease_Target',
            weight: reach,
            offset: [slap * 0.022, 0, 0],
            euler: [0, 0, slap * 0.18],
          };
          leftPronation = 0.35;
          if (u >= 0.56) {
            emitOnce('bolt_slap', 'bolt_slap');
            if (!this.cueFlags.has('bolt_slam_jolt')) {
              this.cueFlags.add('bolt_slam_jolt');
              this.boltSlamShudder = rp.boltSlamShudderRollRad;
              this.slideTravelZ = p.recoil.boltBlowbackTravel * 0.85;
              this.camBumpRoll += 0.02 * motionScale;
              this.camBumpYaw += 0.008 * motionScale;
            }
          }
        } else if (
          p.reloadArchetype === 'RockAndLock_ChargingHandle' ||
          p.reloadArchetype === 'Pump_ShellByShell'
        ) {
          // MP5 / AK / Pump Shotgun: Hook charging handle -> pull back with spring tension -> snap release!
          const reach = easeOutCubic(clamp01(u / 0.32));
          if (u < 0.32) {
            leftGoal = {
              from: 'Mag_Grab',
              to: 'ChargingHandle_Grab',
              weight: reach,
              offset: [0, 0, 0],
              euler: [0, 0, 0],
            };
          } else if (u < 0.76) {
            // Visible spring resistance slowdown at full pull
            emitOnce('charging_pull', 'charging_pull');
            const pullU = (u - 0.32) / 0.44;
            const springResist = Math.pow(clamp01(pullU), 0.72);
            const pullDist = springResist * p.recoil.boltBlowbackTravel * 1.35;
            this.slideTravelZ = pullDist;
            gunBodyYaw = -springResist * 0.055;
            leftGoal = {
              from: 'ChargingHandle_Grab',
              to: 'ChargingHandle_Grab',
              weight: 1,
              offset: [0, 0, pullDist],
              euler: [0, 0, springResist * 0.14],
            };
          } else {
            // Crisp forward snap release!
            emitOnce('charging_release', 'charging_release');
            if (!this.cueFlags.has('bolt_slam_jolt')) {
              this.cueFlags.add('bolt_slam_jolt');
              this.boltSlamShudder = rp.boltSlamShudderRollRad;
              this.camBumpPitch -= 0.012 * motionScale;
              this.camBumpRoll += 0.016 * motionScale;
            }
            const rel = easeOutQuart((u - 0.76) / 0.24);
            this.slideTravelZ = (1 - rel) * p.recoil.boltBlowbackTravel;
            leftGoal = {
              from: 'ChargingHandle_Grab',
              to: 'LeftHand_Foregrip',
              weight: rel * 0.35,
              offset: [0, 0, 0],
              euler: [0, 0, 0],
            };
          }
          leftPronation = 0.28;
        } else if (p.reloadArchetype === 'Pistol_SlideRelease') {
          // Pistol: Support hand pinches slide serrations / thumb hits slide stop!
          const reach = easeOutCubic(clamp01(u / 0.45));
          const rack = u >= 0.45 ? sharpImpulseBell((u - 0.45) / 0.55, 0.35) : 0;
          this.slideTravelZ = rack * p.recoil.boltBlowbackTravel * 1.1;
          leftGoal = {
            from: 'Mag_Grab',
            to: 'ChargingHandle_Grab',
            weight: reach,
            offset: [0, 0, rack * 0.035],
            euler: [0, 0, 0],
          };
          if (u >= 0.55) {
            emitOnce('bolt_slap', 'bolt_slap');
            if (!this.cueFlags.has('bolt_slam_jolt')) {
              this.cueFlags.add('bolt_slam_jolt');
              this.boltSlamShudder = rp.boltSlamShudderRollRad;
              this.camBumpPitch -= 0.01 * motionScale;
            }
          }
        } else {
          // BoltAction_Mag (Void Sniper / AWP): Right hand leaves grip to lift & cycle bolt handle while Left hand holds foregrip!
          leftGoal = {
            from: 'Mag_Grab',
            to: 'LeftHand_Foregrip',
            weight: easeOutCubic(clamp01(u / 0.3)),
            offset: [0, 0, 0],
            euler: [0, 0, 0],
          };
          if (u < 0.25) {
            const reach = easeOutCubic(u / 0.25);
            rightGoal = {
              from: 'RightHand_Grip',
              to: 'ChargingHandle_Grab',
              weight: reach,
              offset: [0, 0, 0],
              euler: [0, 0, 0],
            };
          } else if (u < 0.65) {
            emitOnce('charging_pull', 'charging_pull');
            const pull = Math.pow((u - 0.25) / 0.4, 0.78);
            const boltZ = pull * 0.068;
            this.slideTravelZ = boltZ;
            gunBodyRoll -= pull * 0.14;
            rightGoal = {
              from: 'ChargingHandle_Grab',
              to: 'ChargingHandle_Grab',
              weight: 1,
              offset: [0.014 * Math.sin(pull * Math.PI), 0.024, boltZ],
              euler: [0, 0, -0.25],
            };
            rightPronation = -0.35;
          } else {
            emitOnce('charging_release', 'charging_release');
            if (!this.cueFlags.has('bolt_slam_jolt')) {
              this.cueFlags.add('bolt_slam_jolt');
              this.boltSlamShudder = rp.boltSlamShudderRollRad;
              this.camBumpRoll -= 0.018 * motionScale;
            }
            const ret = easeOutCubic((u - 0.65) / 0.35);
            this.slideTravelZ = (1 - ret) * 0.05;
            rightGoal = {
              from: 'ChargingHandle_Grab',
              to: 'RightHand_Grip',
              weight: ret,
              offset: [0, 0, 0],
              euler: [0, 0, 0],
            };
            rightPronation = -0.35 * (1 - ret);
          }
        }

        if (u >= 1) {
          this.reloadPhase = 'regrip_settle';
          this.reloadPhaseTime = 0;
        }
      } else if (this.reloadPhase === 'regrip_settle') {
        // Phase 5: Re-Grip & Settle (0.20-0.30s) — Palm impact slap + 2-frame damped overshoot level-out!
        const u = clamp01(this.reloadPhaseTime / rp.regripSettleSec);
        const snap = easeOutBackSnap(u, 1.55); // Crisp 2-frame damped overshoot!
        const fromSocket: WeaponSocketName =
          this.reloadKind === 'empty' && p.reloadArchetype === 'DropFree_BoltCatch'
            ? 'BoltRelease_Target'
            : this.reloadKind === 'empty' && p.reloadArchetype !== 'BoltAction_Mag'
              ? 'ChargingHandle_Grab'
              : 'Mag_Grab';

        leftGoal = {
          from: p.reloadArchetype === 'BoltAction_Mag' && this.reloadKind === 'empty' ? 'LeftHand_Foregrip' : fromSocket,
          to: 'LeftHand_Foregrip',
          weight: clamp01(snap),
          offset: [0, (1 - clamp01(snap)) * -0.02, 0],
          euler: [0, 0, 0],
        };

        const startCant = this.reloadKind === 'empty' ? rp.cantRollRad * 0.35 : rp.cantRollRad * 0.8;
        gunBodyRoll = startCant * (1 - snap);
        gunBodyPitch = rp.cantPitchRad * 0.6 * (1 - snap);
        leftPronation = 0.25 * (1 - clamp01(u));

        if (u >= 0.58) {
          emitOnce('hand_slap', 'hand_slap');
          if (!this.cueFlags.has('regrip_slap')) {
            this.cueFlags.add('regrip_slap');
            this.regripSlap = 0.022;
            this.recoilGripSpike = 0.65;
            this.camBumpRoll -= 0.008 * motionScale;
            this.postActionReadjustTimer = 0.22;
          }
        }

        if (u >= 1) {
          this.reloadActive = false;
          this.reloadPhase = 'none';
          this.reloadPhaseTime = 0;
          this.cueFlags.clear();
        }
      }
    }

    // Combine transient mechanical impulses into gunBody rotations
    const boltOsc = Math.sin(input.elapsedSec * 46) * this.boltSlamShudder;
    gunBodyPitch += this.magLightenBounce + this.magSeatJolt - this.regripSlap;
    gunBodyRoll += boltOsc;

    // ---- TRIGGER DISCIPLINE & GRIP TENSION MICRO-DETAILING ----
    const enforceDiscipline =
      this.reloadActive || this.equipActive || input.isSprinting || !input.readyToFire;
    const triggerPull01 =
      this.triggerTimer > 0
        ? sharpImpulseBell(1 - this.triggerTimer / Math.max(0.01, r.triggerResetSec), 0.3)
        : 0;
    const triggerFingerCurl = enforceDiscipline
      ? p.fingerPose.triggerDisciplineCurl
      : p.fingerPose.triggerReadyCurl +
        triggerPull01 * (p.fingerPose.triggerFireCurl - p.fingerPose.triggerReadyCurl);

    // Subtle 2-4% organic breathing grip relaxation at rest, tightening to 1.0 on recoil / mag seating
    const restRelax = Math.sin(input.elapsedSec * 1.45) * 0.03;
    const gripTension = clamp01(
      p.fingerPose.restGripTension + restRelax + this.recoilGripSpike * (1 - p.fingerPose.restGripTension),
    );

    // High-frequency secondary vibration tremor in support hand on handguard
    const tremorPhase = input.elapsedSec * r.supportHandTremorHz * Math.PI * 2;
    const tremorScale = this.tremorEnergy * r.supportHandTremorAmp * motionScale;
    const supportTremor: [number, number, number] = [
      Math.sin(tremorPhase) * tremorScale,
      Math.cos(tremorPhase * 1.17) * tremorScale * 0.85,
      Math.sin(tremorPhase * 0.73) * tremorScale * 0.45,
    ];

    // Decay subtle camera-shake impulse smoothly
    const outCam = {
      pitch: this.camBumpPitch,
      yaw: this.camBumpYaw,
      roll: this.camBumpRoll,
    };
    this.camBumpPitch *= Math.pow(0.002, dt);
    this.camBumpYaw *= Math.pow(0.002, dt);
    this.camBumpRoll *= Math.pow(0.002, dt);

    return {
      weaponPos: [
        breathX + stepX + sprintPosX + this.lagYaw * 0.12,
        breathY + stepY + sprintPosY + equipDropY - this.swapOutBlend * 0.22 + this.lagPitch * 0.1,
        this.recoilZ,
      ],
      weaponRot: [
        this.recoilPitch + equipPitch + sprintPitch + this.lagPitch - this.swapOutBlend * 0.45,
        this.recoilYaw + this.lagYaw,
        this.recoilRoll + breathRoll + stepRoll + equipRoll + sprintCantRoll + this.lagRoll,
      ],
      gunBodyRot: [gunBodyPitch, gunBodyYaw, gunBodyRoll],
      magOffset: [0, magOffsetY, magOffsetZ],
      slideTravelZ: this.slideTravelZ,
      triggerPull01,
      rightHandGoal: rightGoal,
      leftHandGoal: leftGoal,
      rightHandMicro: {
        triggerFingerCurl,
        thumbSafetyFlick: this.thumbFlickEnergy,
        gripTension,
        microReadjustRad,
        pronationRad: rightPronation + this.lagRoll * 0.65,
        tremorOffset: supportTremor,
        supportThumbWrapRad: p.fingerPose.supportThumbWrapRad,
      },
      leftHandMicro: {
        triggerFingerCurl: 0,
        thumbSafetyFlick: 0,
        gripTension: clamp01(gripTension * 0.96),
        microReadjustRad: -microReadjustRad * 0.7,
        pronationRad: leftPronation - this.lagRoll * 0.55,
        tremorOffset: supportTremor,
        supportThumbWrapRad: p.fingerPose.supportThumbWrapRad,
      },
      cameraImpulse: outCam,
      audioCues: cues,
      reloadPhase: this.reloadPhase,
      reloadKind: this.reloadActive ? this.reloadKind : null,
      ejectSpentCellNow,
    };
  }
}
