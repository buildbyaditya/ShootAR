import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { ALL_WEAPON_IDS } from '@wve/shared';
import {
  COMBAT_CONFIG,
  MEDIAPIPE_ASSETS,
  VISION_CONFIG,
  resolveKillStreakTier,
} from '../vision/types';
import {
  computeCoverProjection,
  mapFacePixelBoxToScreen,
  mapNormalizedLandmarkToScreen,
} from '../vision/CoordinateMapper';
import { VisionTracker } from '../vision/VisionTracker';
import { TargetCombatManager } from '../vision/TargetCombatManager';
import {
  calibrateWeaponMuzzleLocal,
  getWeaponMuzzleOverride,
  WEAPON_MUZZLE_OFFSETS,
} from '../weapons/MuzzleCalibration';
import { BallisticsEngine } from '../weapons/BallisticsEngine';
import { buildDetailedBlasterRig } from '../engine/weaponModels';
import { BloodVfxSystem } from '../vfx/BloodVfxSystem';
import {
  computeImmunityAlpha,
  ImmunityShineRenderer,
} from '../vfx/ImmunityShineRenderer';
import { KillAnnouncerAudio, ANNOUNCER_CLIP_URLS } from '../audio/KillAnnouncerAudio';

function makeStandingPose(centerX = 0.5, headY = 0.2, shoulderY = 0.34, hipY = 0.58) {
  const lms = Array.from({ length: 33 }, () => ({ x: centerX, y: hipY, visibility: 0.1 }));
  lms[0] = { x: centerX, y: headY, visibility: 0.96 }; // nose
  lms[7] = { x: centerX - 0.03, y: headY, visibility: 0.94 }; // left ear
  lms[8] = { x: centerX + 0.03, y: headY, visibility: 0.94 }; // right ear
  lms[11] = { x: centerX - 0.08, y: shoulderY, visibility: 0.97 }; // left shoulder
  lms[12] = { x: centerX + 0.08, y: shoulderY, visibility: 0.97 }; // right shoulder
  lms[13] = { x: centerX - 0.14, y: shoulderY + 0.12, visibility: 0.92 }; // left elbow
  lms[14] = { x: centerX + 0.14, y: shoulderY + 0.12, visibility: 0.92 }; // right elbow
  lms[15] = { x: centerX - 0.17, y: shoulderY + 0.24, visibility: 0.9 }; // left wrist
  lms[16] = { x: centerX + 0.17, y: shoulderY + 0.24, visibility: 0.9 }; // right wrist
  lms[23] = { x: centerX - 0.06, y: hipY, visibility: 0.95 }; // left hip
  lms[24] = { x: centerX + 0.06, y: hipY, visibility: 0.95 }; // right hip
  lms[25] = { x: centerX - 0.06, y: hipY + 0.18, visibility: 0.91 }; // left knee
  lms[26] = { x: centerX + 0.06, y: hipY + 0.18, visibility: 0.91 }; // right knee
  lms[27] = { x: centerX - 0.06, y: hipY + 0.34, visibility: 0.88 }; // left ankle
  lms[28] = { x: centerX + 0.06, y: hipY + 0.34, visibility: 0.88 }; // right ankle
  return { landmarks: lms };
}

describe('Pillar 1 — MediaPipe Official Assets, object-fit: cover Projection & Multi-Target Fusion', () => {
  it('uses exact official Google MediaPipe CDN WASM, PoseLandmarker Full/Lite, BlazeFace Short-Range & EfficientDet Person URLs', () => {
    expect(MEDIAPIPE_ASSETS.WASM_PATH).toBe(
      'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision/wasm',
    );
    expect(MEDIAPIPE_ASSETS.POSE_FULL_MODEL_URL).toBe(
      'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task',
    );
    expect(MEDIAPIPE_ASSETS.POSE_MODEL_URL).toBe(
      'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task',
    );
    expect(MEDIAPIPE_ASSETS.FACE_MODEL_URL).toBe(
      'https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite',
    );
    expect(MEDIAPIPE_ASSETS.OBJECT_MODEL_URL).toBe(
      'https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/float16/1/efficientdet_lite0.tflite',
    );
  });

  it('adds distant/back-turned humans via ObjectDetector fallback without duplicating Pose targets, lifts cranial head anchor, and adapts smoothing by speed', () => {
    const tracker = new VisionTracker();
    const pose = makeStandingPose(0.5, 0.24, 0.36, 0.62);
    // Add eye & mouth landmarks so cranial anchor lifts cleanly above mouth/nose bias
    pose.landmarks[1] = { x: 0.49, y: 0.21, visibility: 0.95 };
    pose.landmarks[2] = { x: 0.51, y: 0.21, visibility: 0.95 };
    pose.landmarks[9] = { x: 0.492, y: 0.28, visibility: 0.95 };
    pose.landmarks[10] = { x: 0.508, y: 0.28, visibility: 0.95 };

    const targets = tracker.processRawDetections(
      [pose],
      [],
      1000,
      600,
      1000,
      600,
      'environment',
      1000,
      [
        // Overlapping Pose person -> MUST be suppressed (no duplicate target!)
        { originX: 400, originY: 100, width: 200, height: 420, score: 0.92 },
        // Distinct distant/back-turned person on far left -> MUST synthesize tight object_fallback target!
        { originX: 80, originY: 180, width: 90, height: 220, score: 0.85 },
      ],
    );

    expect(targets).toHaveLength(2);
    const poseT = targets.find((t) => t.headSource === 'pose_fallback')!;
    const objT = targets.find((t) => t.headSource === 'object_fallback')!;
    expect(poseT).toBeDefined();
    expect(objT).toBeDefined();

    // Cranial lift keeps head center well above mouth Y (0.28 * 600 = 168px)
    expect(poseT.headBox.centerY).toBeLessThan(140);

    // ObjectDetector headbox stays tight & conservative (<= 34% of body width)
    expect(objT.headBox.width).toBeLessThanOrEqual(90 * 0.34 + 0.5);
    expect(objT.bodyBox.height).toBeGreaterThan(objT.headBox.height);

    // Adaptive smoothing: fast jump tracks much closer to target than tiny jitter
    const steadyTracker = new VisionTracker();
    steadyTracker.processRawDetections([makeStandingPose(0.5)], [], 1000, 600, 1000, 600, 'environment', 1000);
    const steadyAfter = steadyTracker.processRawDetections(
      [makeStandingPose(0.502)],
      [],
      1000,
      600,
      1000,
      600,
      'environment',
      1100,
    )[0]!;
    const fastTracker = new VisionTracker();
    fastTracker.processRawDetections([makeStandingPose(0.5)], [], 1000, 600, 1000, 600, 'environment', 1000);
    const fastAfter = fastTracker.processRawDetections(
      [makeStandingPose(0.62)],
      [],
      1000,
      600,
      1000,
      600,
      'environment',
      1100,
    )[0]!;
    // Fraction moved toward new body center is strictly higher for fast strafe than tiny jitter!
    const steadyFrac = (steadyAfter.bodyBox.centerX - 500) / 2;
    const fastFrac = (fastAfter.bodyBox.centerX - 500) / 120;
    expect(fastFrac).toBeGreaterThan(steadyFrac + 0.15);
  });

  it('maps normalized landmarks & FaceDetector pixel boxes accurately across object-fit: cover crops and front-camera mirroring', () => {
    // 16:9 landscape video (1280x720) rendered in 390x844 portrait phone viewport
    const rearProj = computeCoverProjection(1280, 720, 390, 844, 'environment');
    expect(rearProj.isMirrored).toBe(false);
    expect(rearProj.offsetX).toBeLessThan(0); // Cropped horizontally!
    const center = mapNormalizedLandmarkToScreen(0.5, 0.5, rearProj);
    expect(center.x).toBeCloseTo(195, 1);
    expect(center.y).toBeCloseTo(422, 1);

    // Front ("user") camera mirrors X identically for landmarks and FaceDetector raw boxes
    const frontProj = computeCoverProjection(1280, 720, 1280, 720, 'user');
    expect(frontProj.isMirrored).toBe(true);
    const lmLeft = mapNormalizedLandmarkToScreen(0.25, 0.4, frontProj);
    expect(lmLeft.x).toBeCloseTo(960, 1); // 1 - 0.25 = 0.75 * 1280 = 960
    const faceBox = mapFacePixelBoxToScreen(200, 100, 100, 120, frontProj);
    expect(faceBox).not.toBeNull();
    // Raw x in [200..300] mirrored inside 1280 -> [980..1080]
    expect(faceBox!.x).toBeCloseTo(980, 1);
    expect(faceBox!.width).toBeCloseTo(100, 1);
  });

  it('fuses FaceDetector + PoseLandmarker, synthesizes close-up face-only targets, tracks velocity/posture & prioritizes headshots in checkHit()', () => {
    const tracker = new VisionTracker();

    // Frame 1: Full person with matched FaceDetector box (face_detector primary!) + a 2nd close-up face-only person
    const targets1 = tracker.processRawDetections(
      [makeStandingPose(0.5, 0.22, 0.36, 0.62)],
      [
        { originX: 460, originY: 110, width: 80, height: 95, score: 0.95 }, // matches pose 1
        { originX: 140, originY: 160, width: 90, height: 105, score: 0.92 }, // close-up face-only person!
      ],
      1000,
      600,
      1000,
      600,
      'environment',
      1000,
    );

    expect(targets1).toHaveLength(2);
    const poseTarget = targets1.find((t) => t.headBox.centerX > 400)!;
    const faceOnlyTarget = targets1.find((t) => t.headBox.centerX < 300)!;
    expect(poseTarget.headSource).toBe('face_detector');
    expect(poseTarget.hp).toBe(200);
    expect(poseTarget.limbBoxes.length).toBeGreaterThanOrEqual(4);
    expect(faceOnlyTarget.headSource).toBe('face_detector');
    expect(faceOnlyTarget.bodyBox.height).toBeGreaterThan(faceOnlyTarget.headBox.height);

    // checkHit strictly prioritizes headshot -> body -> limb -> miss
    const headHit = tracker.checkHit(poseTarget.headBox.centerX, poseTarget.headBox.centerY);
    expect(headHit.hit).toBe(true);
    expect(headHit.zone).toBe('headshot');
    expect(headHit.targetId).toBe(poseTarget.id);

    const bodyHit = tracker.checkHit(poseTarget.bodyBox.centerX, poseTarget.bodyBox.centerY);
    expect(bodyHit.hit).toBe(true);
    expect(bodyHit.zone).toBe('body');

    const miss = tracker.checkHit(960, 560);
    expect(miss.hit).toBe(false);
    expect(miss.zone).toBe('miss');

    // Frame 2 (+100ms): Pose target moves right and crouches -> preserves ID, detects direction='right' & posture='crouching'
    const targets2 = tracker.processRawDetections(
      [makeStandingPose(0.56, 0.38, 0.5, 0.62)],
      [{ originX: 520, originY: 200, width: 80, height: 95, score: 0.95 }],
      1000,
      600,
      1000,
      600,
      'environment',
      1100,
    );
    const moved = targets2.find((t) => t.id === poseTarget.id)!;
    expect(moved).toBeDefined();
    expect(moved.direction).toBe('right');
    expect(moved.velocity.vx).toBeGreaterThan(VISION_CONFIG.stillSpeedThresholdPxPerSec);
    expect(moved.posture).toBe('crouching');

    // Frame 3 (+120ms, zero raw detections): 250ms occlusion grace keeps target alive without flickering!
    const targets3 = tracker.processRawDetections([], [], 1000, 600, 1000, 600, 'environment', 1220);
    expect(targets3.some((t) => t.id === poseTarget.id)).toBe(true);
  });
});

describe('Pillar 2 — Strict Per-Gun Local-Space Nozzle Calibration & Aim-Point Ballistics Convergence', () => {
  it('resolves barrel bore strictly in gunBody local space (immune to camera Y=+1.6m elevation and tall upper scopes)', () => {
    // Mount camera at player eye height Y=+1.6m with weaponMount offset (exact real game hierarchy!)
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(68, 16 / 9, 0.05, 220);
    camera.position.set(3.2, 1.6, -4.5);
    scene.add(camera);

    const weaponMount = new THREE.Group();
    weaponMount.position.set(0.21, -0.22, -0.46);
    camera.add(weaponMount);

    const gunBody = new THREE.Group();
    weaponMount.add(gunBody);

    // Build synthetic rifle with a tall top-mounted scope (y = +0.28) AND a narrow front barrel at y = +0.02, z = -0.75
    const modelRoot = new THREE.Group();
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.12, 0.5));
    receiver.position.set(0, 0, -0.25);
    const tallScope = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.24, 0.22));
    tallScope.name = 'top_optic_scope';
    tallScope.position.set(0, 0.22, -0.22); // Way above the barrel!
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.36, 8));
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0.005, 0.02, -0.58); // Front tip reaches z = -0.76 strictly at y = +0.02!
    modelRoot.add(receiver, tallScope, barrel);
    gunBody.add(modelRoot);

    const cal = calibrateWeaponMuzzleLocal(gunBody, modelRoot, 'scar_h', 'scar_h_stock');
    expect(cal.source).toBe('front_slice_bore');
    // MUST stay at local barrel bore y (~0.02m), NEVER at +1.6m world Y or +0.22m scope Y!
    expect(Math.abs(cal.localPosition.y - 0.02)).toBeLessThan(0.02);
    expect(cal.localPosition.z).toBeLessThan(-0.74);
    expect(Math.abs(cal.localPosition.x - 0.005)).toBeLessThan(0.01);

    // Every weapon ID in ALL_WEAPON_IDS has an explicit calibrated nozzle profile
    for (const wId of ALL_WEAPON_IDS) {
      expect(WEAPON_MUZZLE_OFFSETS[wId]).toBeDefined();
      expect(getWeaponMuzzleOverride(wId).forwardAxis.fz).toBe(-1);
    }
  });

  it('spawns bullets strictly from muzzleWorldPos converging cleanly to exact crosshair aimWorldPoint and stops on arrival', () => {
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(68, 16 / 9, 0.05, 220);
    camera.position.set(0, 1.6, 0);
    scene.add(camera);

    const weaponMount = new THREE.Group();
    weaponMount.position.set(0.21, -0.22, -0.46);
    camera.add(weaponMount);

    const rig = buildDetailedBlasterRig('ak47', 0xf59e0b);
    weaponMount.add(rig.root);

    const ballistics = new BallisticsEngine();
    const dronePoint = new THREE.Vector3(0, 1.6, -12);

    const shot = ballistics.fireShot({
      scene,
      camera,
      weaponMount,
      rig,
      weaponId: 'ak47',
      skinId: 'ak47_classic',
      beamColorHex: 0xf59e0b,
      viewW: 1280,
      viewH: 720,
      droneHitWorldPoint: dronePoint,
      burstShotIndex: 0, // Pinpoint first shot (0.0 deviation!)
    });

    const expectedMuzzle = new THREE.Vector3();
    rig.muzzlePoint.getWorldPosition(expectedMuzzle);
    expect(shot.muzzleWorldPos.distanceTo(expectedMuzzle)).toBeLessThan(1e-5);
    expect(shot.aimWorldPoint.distanceTo(dronePoint)).toBeLessThan(1e-5);

    const expectedDir = dronePoint.clone().sub(expectedMuzzle).normalize();
    expect(shot.bulletDirection.dot(expectedDir)).toBeGreaterThan(0.99999);
    expect(ballistics.getActiveBulletCount()).toBe(1);

    // Advance simulation until bullet cleanly reaches aimWorldPoint and terminates
    for (let i = 0; i < 25; i++) {
      ballistics.step(scene, 0.016);
    }
    expect(ballistics.getActiveBulletCount()).toBe(0);
    ballistics.dispose(scene);
  });
});

describe('Pillars 3, 4 & 5 — 200-HP Human Combat, Instant Headshots, Bloody Blast VFX & Escalating Streak Audio', () => {
  it('enforces 200-HP body elimination, instant 200-HP headshot elimination, anti-double-kill cooldown & full streak ladder up to Godlike', () => {
    const tracker = new VisionTracker();
    const awardedLog: number[] = [];
    const manager = new TargetCombatManager({
      onPointsAwarded: ({ pointsAwarded }) => awardedLog.push(pointsAwarded),
    });

    const [t1] = tracker.processRawDetections(
      [makeStandingPose(0.5, 0.2, 0.35, 0.6)],
      [{ originX: 460, originY: 85, width: 80, height: 95, score: 0.96 }],
      1000,
      600,
      1000,
      600,
      'environment',
      1000,
    );
    expect(t1).toBeDefined();

    const rifle = { weaponId: 'ak47' as const, weaponName: 'AK-47 Rifle' }; // 50 body dmg -> 4 hits = 200 HP

    // 3 body hits -> 150 total damage -> still alive at 50 HP
    for (let i = 0; i < 3; i++) {
      const hit = tracker.checkHit(t1!.bodyBox.centerX, t1!.bodyBox.centerY);
      const res = manager.applyHit(hit, rifle, 1100 + i * 100);
      expect(res.hit).toBe(true);
      expect(res.damageApplied).toBe(50);
      expect(res.isEliminated).toBe(false);
    }
    expect(t1!.hp).toBe(50);

    // 4th body hit -> reaches 200 total damage -> ELIMINATED! Transitions to exact 5.0-second 'immune_respawn'!
    expect(COMBAT_CONFIG.eliminatedRespawnCooldownMs).toBe(5000);
    const kill1 = manager.applyHit(
      tracker.checkHit(t1!.bodyBox.centerX, t1!.bodyBox.centerY),
      rifle,
      1500,
    );
    expect(kill1.isEliminated).toBe(true);
    expect(kill1.remainingHp).toBe(0);
    expect(kill1.pointsAwarded).toBe(100);
    expect(kill1.streakTier?.title).toBe('FIRST BLOOD!');
    expect(t1!.lifeState).toBe('immune_respawn');
    expect(t1!.immuneStartedAt).toBe(1500);
    expect(t1!.immuneUntil).toBe(6500); // Exact 5000ms!
    expect(t1!.poseScreenPoints.length).toBe(33);

    // During 5-second immunity (at +150ms and +4999ms):
    // ZERO damage, ZERO blood, ZERO duplicate kills/points!
    const ignoredSpray = manager.applyHit(
      { hit: true, zone: 'body', targetId: t1!.id, hitX: 500, hitY: 250, target: t1! },
      rifle,
      1650,
    );
    expect(ignoredSpray.hit).toBe(false);
    expect(ignoredSpray.wasBlockedByImmunity).toBe(true);
    expect(ignoredSpray.damageApplied).toBe(0);
    expect(ignoredSpray.pointsAwarded).toBe(0);
    expect(ignoredSpray.isEliminated).toBe(false);

    // At 4999ms into immunity, target is STILL immortal!
    manager.syncTargets([t1!], 6499, 0.016);
    expect(t1!.lifeState).toBe('immune_respawn');
    expect(t1!.hp).toBe(0);

    // Default checkHit skips immune target, while includeImmune=true locates it solely for golden deflect ripple!
    expect(tracker.checkHit(t1!.bodyBox.centerX, t1!.bodyBox.centerY).hit).toBe(false);
    const blockedProbe = tracker.checkHit(t1!.bodyBox.centerX, t1!.bodyBox.centerY, undefined, true);
    expect(blockedProbe.hit).toBe(true);
    expect(blockedProbe.target?.lifeState).toBe('immune_respawn');

    // Extended 450ms occlusion grace preserves golden immune target across a 380ms blur gap!
    const keptImmune = tracker.processRawDetections([], [], 1000, 600, 1000, 600, 'environment', 1380);
    expect(keptImmune.some((t) => t.id === t1!.id && t.lifeState === 'immune_respawn')).toBe(true);

    // At exact 5.0 seconds (now >= 6500), target automatically respawns back to 200 HP & 'alive'!
    const liveTargets = tracker.getTargets();
    manager.syncTargets(liveTargets, 6500, 0.016);
    const revived = liveTargets[0]!;
    expect(revived.lifeState).toBe('alive');
    expect(revived.hp).toBe(200);
    expect(revived.immuneStartedAt).toBe(0);
    expect(revived.immuneUntil).toBe(0);

    // Headshot immediately deals 200 damage & eliminates -> 2nd continuous kill = TWO KILLS! DOUBLE KILL! (+100 base + 50 HS + 50 streak = 200 PTS)
    const hsHit = tracker.checkHit(revived.headBox.centerX, revived.headBox.centerY);
    expect(hsHit.zone).toBe('headshot');
    const kill2 = manager.applyHit(hsHit, rifle, 6600);
    expect(kill2.isHeadshot).toBe(true);
    expect(kill2.damageApplied).toBe(200);
    expect(kill2.isEliminated).toBe(true);
    expect(kill2.pointsAwarded).toBe(200);
    expect(kill2.streakTier?.id).toBe('double_kill');
    expect(kill2.streakTier?.title).toBe('TWO KILLS! DOUBLE KILL!');
    expect(revived.lifeState).toBe('immune_respawn');
    expect(revived.immuneUntil).toBe(11600);
    expect(awardedLog).toEqual([100, 200]);

    // Verify 60-FPS Golden/Yellow Immunity Shine alpha curve & blocked-shot ripple (ZERO ugly polygon!)
    expect(computeImmunityAlpha(6700, 6600, 11600)).toBeGreaterThan(0.75); // Entrance flash
    expect(computeImmunityAlpha(8500, 6600, 11600)).toBeGreaterThan(0.5); // Active pulse
    expect(computeImmunityAlpha(11550, 6600, 11600)).toBeLessThan(0.25); // Final 350ms smooth fade-out
    expect(computeImmunityAlpha(11600, 6600, 11600)).toBe(0); // Completely gone at 5.0s!

    const shine = new ImmunityShineRenderer();
    expect(shine.hasActiveEffects([], 6600)).toBe(false);
    shine.triggerBlockedShotRipple(revived.id, 500, 260);
    expect(shine.hasActiveEffects([], 6600)).toBe(true);
    expect(shine.getActiveRippleCount()).toBe(1);
    expect(shine.getActiveSparkleCount()).toBe(4);

    // Verify full performance escalation ladder including Eliminated, Double, Triple, Unstoppable, Monster, Master on Fire, Dominating, Mega, Legendary & Godlike!
    expect(resolveKillStreakTier(1, false).spokenDialog).toBe('Eliminated! One kill!');
    expect(resolveKillStreakTier(1, true).spokenDialog).toBe('First blood! Eliminated!');
    expect(resolveKillStreakTier(2, false).spokenDialog).toBe('Two kills! Double kill!');
    expect(resolveKillStreakTier(3, false).spokenDialog).toBe('Triple kill!');
    expect(resolveKillStreakTier(4, false).spokenDialog).toBe('Quadra kill! Unstoppable!');
    const fireTier = resolveKillStreakTier(5, false);
    expect(fireTier.title).toBe('MASTER ON FIRE!');
    expect(fireTier.isOnFire).toBe(true);
    expect(fireTier.bonusPoints).toBe(250);
    const monsterTier = resolveKillStreakTier(6, false);
    expect(monsterTier.title).toBe('MONSTER KILL!');
    expect(monsterTier.spokenDialog).toBe('Monster kill!');
    expect(monsterTier.bonusPoints).toBe(325);
    expect(resolveKillStreakTier(7, false).title).toBe('DOMINATING! RAMPAGE!');
    expect(resolveKillStreakTier(8, false).title).toBe('MEGA KILL!');
    expect(resolveKillStreakTier(9, false).title).toBe('LEGENDARY!');
    expect(resolveKillStreakTier(10, false).title).toBe('GODLIKE! UNTOUCHABLE MASTER!');

    // Verify kills spaced beyond 15s (e.g. 25s apart) STILL increment kill count & escalate performance spree until resetSpree()!
    const spreeMgr = new TargetCombatManager();
    const dummy = { ...revived, id: 99, lifeState: 'alive' as const, hp: 200, maxHp: 200, immuneStartedAt: 0, immuneUntil: 0, eliminatedUntil: 0 };
    const seenIds: string[] = [];
    for (let i = 0; i < 6; i++) {
      const tMs = 20_000 + i * 25_000;
      spreeMgr.syncTargets([dummy], tMs, 0.016);
      const out = spreeMgr.applyHit(
        { hit: true, zone: 'headshot', targetId: dummy.id, hitX: 500, hitY: 120, target: dummy },
        rifle,
        tMs,
      );
      expect(out.isEliminated).toBe(true);
      seenIds.push(out.streakTier!.id);
    }
    expect(spreeMgr.getStats().totalMatchKills).toBe(6);
    expect(seenIds).toEqual([
      'one_kill',
      'double_kill',
      'triple_kill',
      'quadra_kill',
      'master_on_fire',
      'monster_kill',
    ]);
    spreeMgr.resetSpree();
    expect(spreeMgr.getStats().spreeKillCount).toBe(0);
    expect(spreeMgr.getStats().totalMatchKills).toBe(6);
  });

  it('spawns crisp floating damage numbers, keeps Drones sparks-only, and speaks synchronous Eliminated & Headshot announcements', () => {
    const vfx = new BloodVfxSystem();

    // Drone hit -> sparks + amber damage number ONLY, ZERO blood particles!
    vfx.spawnDroneSparks(400, 300, true);
    vfx.spawnDamageNumber(400, 290, 50, false, '#FDE047');
    expect(vfx.getActiveSparkCount()).toBeGreaterThanOrEqual(24);
    expect(vfx.getActiveDamageNumberCount()).toBe(1);
    expect(vfx.getActiveParticleCount()).toBe(0);

    // Human body hit -> directional blood droplets + mist + specks + damage number
    vfx.spawnBodyBlood(500, 320, 1.0);
    vfx.spawnDamageNumber(500, 310, 50, false);
    expect(vfx.getActiveParticleCount()).toBeGreaterThanOrEqual(25);
    expect(vfx.getActiveDamageNumberCount()).toBe(2);

    // Human headshot -> dramatic Bloody Blast (55-85 blast + 10-14 mist clouds) + -200 damage number
    const blastVfx = new BloodVfxSystem();
    blastVfx.spawnHeadshotBloodyBlast(500, 180, 64);
    blastVfx.spawnDamageNumber(500, 170, 200, true);
    expect(blastVfx.getActiveParticleCount()).toBeGreaterThanOrEqual(65);
    expect(blastVfx.getActiveParticleCount()).toBeLessThanOrEqual(110);
    expect(blastVfx.getActiveDamageNumberCount()).toBe(1);

    // Procedural audio + synchronous user-gesture speech announcement (NO setTimeout delay!)
    const speakSpy = vi.fn();
    const cancelSpy = vi.fn();
    class FakeUtterance {
      text: string;
      lang = '';
      rate = 1;
      pitch = 1;
      volume = 1;
      constructor(t: string) {
        this.text = t;
      }
    }
    Object.defineProperty(window, 'SpeechSynthesisUtterance', {
      configurable: true,
      value: FakeUtterance,
    });
    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      value: {
        speaking: false,
        pending: false,
        paused: false,
        speak: speakSpy,
        cancel: cancelSpy,
        getVoices: () => [],
      },
    });
    const audio = new KillAnnouncerAudio();
    const elimRes = audio.announceEliminated();
    expect(elimRes.spokenText).toBe('Eliminated!');
    expect(elimRes.played).toBe(true);
    expect(speakSpy).toHaveBeenCalledTimes(1);

    const fireTier = resolveKillStreakTier(5, false);
    const announced = audio.announceKill({ isHeadshot: true, streakTier: fireTier });
    expect(announced.spokenText).toBe('Headshot! Master on fire!');
    expect(announced.played).toBe(true);
    expect(speakSpy).toHaveBeenCalledTimes(2);

    // Recover cleanly when a mobile browser leaves speechSynthesis.speaking stuck true without firing onend
    Object.defineProperty(window.speechSynthesis, 'speaking', {
      configurable: true,
      value: true,
    });
    const monsterTier = resolveKillStreakTier(6, false);
    const monsterAnnounced = audio.announceKill({ isHeadshot: false, streakTier: monsterTier });
    expect(monsterAnnounced.spokenText).toBe('Monster kill!');
    expect(cancelSpy).toHaveBeenCalled();
    expect(speakSpy).toHaveBeenCalledTimes(3);

    // Verify all 13 bundled studio MP3 announcer URLs and clip sequence resolution
    expect(Object.keys(ANNOUNCER_CLIP_URLS)).toHaveLength(13);
    for (const url of Object.values(ANNOUNCER_CLIP_URLS)) {
      expect(url.startsWith('/audio/announcer/')).toBe(true);
      expect(url.endsWith('.mp3')).toBe(true);
    }
    expect(audio.resolveClipSequence({ isHeadshot: false, streakTier: null })).toEqual([
      ANNOUNCER_CLIP_URLS.eliminated,
    ]);
    expect(
      audio.resolveClipSequence({
        isHeadshot: false,
        streakTier: resolveKillStreakTier(1, true),
      }),
    ).toEqual([ANNOUNCER_CLIP_URLS.first_blood]);
    expect(
      audio.resolveClipSequence({
        isHeadshot: true,
        streakTier: resolveKillStreakTier(1, true),
      }),
    ).toEqual([ANNOUNCER_CLIP_URLS.headshot]);
    expect(
      audio.resolveClipSequence({
        isHeadshot: true,
        streakTier: resolveKillStreakTier(5, false),
      }),
    ).toEqual([ANNOUNCER_CLIP_URLS.headshot_prefix, ANNOUNCER_CLIP_URLS.master_on_fire]);
    expect(
      audio.resolveClipSequence({
        isHeadshot: false,
        streakTier: resolveKillStreakTier(10, false),
      }),
    ).toEqual([ANNOUNCER_CLIP_URLS.godlike]);
  });
});
