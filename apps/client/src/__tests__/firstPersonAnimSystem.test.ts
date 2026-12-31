import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { ALL_WEAPON_IDS } from '@wve/shared';
import {
  getWeaponAnimProfile,
  REQUIRED_WEAPON_SOCKETS,
} from '../engine/weaponAnimProfiles';
import {
  applyHandMicroDetails,
  buildWeaponSocketRig,
  discoverOptionalHandBones,
  solveHandSocketIkBlend,
} from '../engine/handIkRig';
import {
  FirstPersonAnimController,
  type AnimAudioCue,
  type ReloadPhaseName,
} from '../engine/firstPersonAnimController';
import { buildDetailedBlasterRig } from '../engine/weaponModels';
import { WildlandsAudioManager } from '../audio/AudioManager';

const DT_60 = 1 / 60;

describe('AAA First-Person Hand IK, Micro-Motion, 4-Phase Recoil & 5-Phase Reload System', () => {
  it('mounts all 7 required weapon sockets on every weapon rig without mutating existing hand slots', () => {
    for (const weaponId of ALL_WEAPON_IDS) {
      const rig = buildDetailedBlasterRig(weaponId, 0x00e5ff);
      expect(rig.socketRig).toBeDefined();
      for (const socketName of REQUIRED_WEAPON_SOCKETS) {
        const node = rig.socketRig.sockets[socketName];
        expect(node, `Missing socket ${socketName} on ${weaponId}`).toBeDefined();
        expect(node.name).toBe(socketName);
        expect(node.parent).toBe(rig.gunBody);
      }
      expect(rig.socketRig.rightHand.handMeshSlot.name).toBe('ExistingHandMeshSlot_right');
      expect(rig.socketRig.leftHand.handMeshSlot.name).toBe('ExistingHandMeshSlot_left');
    }
  });

  it('blends hand IK smoothly from 0.0 to 1.0 using shortest-arc Quaternion SLERP with zero wrist flip or NaN', () => {
    const gun = new THREE.Group();
    const profile = getWeaponAnimProfile('pulse_carbine');
    const socketRig = buildWeaponSocketRig(gun, profile);

    const prevQ = new THREE.Quaternion();
    for (let i = 0; i <= 20; i++) {
      const w = i / 20;
      solveHandSocketIkBlend(
        socketRig.leftHand,
        socketRig.sockets.LeftHand_Foregrip,
        socketRig.sockets.Mag_Grab,
        w,
      );
      const q = socketRig.leftHand.ikRoot.quaternion;
      expect(Number.isFinite(q.x)).toBe(true);
      expect(Number.isFinite(q.y)).toBe(true);
      expect(Number.isFinite(q.z)).toBe(true);
      expect(Number.isFinite(q.w)).toBe(true);
      expect(Math.abs(q.length() - 1)).toBeLessThan(1e-5);
      if (i > 0) {
        // Shortest-arc monotonic step: dot product between adjacent 5% steps stays close to 1
        expect(Math.abs(prevQ.dot(q))).toBeGreaterThan(0.98);
      }
      prevQ.copy(q);
    }
  });

  it('distributes wrist pronation 60% forearm / 40% wrist and auto-binds optional skinned bones cleanly', () => {
    const gun = new THREE.Group();
    const profile = getWeaponAnimProfile('pulse_carbine');
    const socketRig = buildWeaponSocketRig(gun, profile);

    // 1. Existing static hand mesh (fp_arms_fingerless.glb): 60% forearmTwistPivot / 40% wristDetailPivot
    applyHandMicroDetails(socketRig.leftHand, {
      triggerFingerCurl: 0,
      thumbSafetyFlick: 0,
      gripTension: 0.72,
      microReadjustRad: 0,
      pronationRad: 1.0,
      tremorOffset: [0, 0, 0],
      supportThumbWrapRad: 0,
    });
    expect(socketRig.leftHand.forearmTwistPivot.rotation.z).toBeCloseTo(0.6, 5);
    expect(socketRig.leftHand.wristDetailPivot.rotation.z).toBeCloseTo(0.4, 5);

    // 2. Optional skinned rig (Mixamo/UE5/custom bone names): auto-discovered and driven non-destructively!
    const fakeSkinnedRoot = new THREE.Group();
    const twistBone = new THREE.Bone();
    twistBone.name = 'lowerarm_twist_01_r';
    const index01 = new THREE.Bone();
    index01.name = 'index_01_r';
    const index02 = new THREE.Bone();
    index02.name = 'index_02_r';
    const thumb01 = new THREE.Bone();
    thumb01.name = 'thumb_01_r';
    const middle01 = new THREE.Bone();
    middle01.name = 'middle_01_r';
    fakeSkinnedRoot.add(twistBone, index01, index02, thumb01, middle01);

    socketRig.rightHand.bones = discoverOptionalHandBones(fakeSkinnedRoot);
    expect(socketRig.rightHand.bones.forearmTwist).toBe(twistBone);
    expect(socketRig.rightHand.bones.indexChain).toHaveLength(2);
    expect(socketRig.rightHand.bones.thumbChain).toHaveLength(1);
    expect(socketRig.rightHand.bones.gripFingers).toHaveLength(1);

    applyHandMicroDetails(socketRig.rightHand, {
      triggerFingerCurl: 0.9,
      thumbSafetyFlick: 0.8,
      gripTension: 0.95,
      microReadjustRad: 0,
      pronationRad: 0.5,
      tremorOffset: [0, 0, 0],
      supportThumbWrapRad: 0.4,
    });
    expect(twistBone.rotation.z).toBeCloseTo(0.3, 5); // 60% of 0.5
    expect(index01.rotation.x).toBeGreaterThan(0.4);
    expect(thumb01.rotation.y).toBeGreaterThan(0.35);
    expect(middle01.rotation.x).toBeGreaterThan(0.5);
  });

  it('enforces Trigger Discipline during equip/sprint/reload and smooth curl only when ready or firing', () => {
    const ctrl = new FirstPersonAnimController('pulse_carbine');
    const discipline = ctrl.getProfile().fingerPose.triggerDisciplineCurl;

    // During Equip -> index strictly straight (Trigger Discipline)
    const equipPose = ctrl.step({
      dt: DT_60,
      elapsedSec: 0.1,
      lookYawVel: 0,
      lookPitchVel: 0,
      moveSpeedMps: 0,
      isSprinting: false,
      isAds: false,
      readyToFire: true,
      reducedMotion: false,
    });
    expect(equipPose.rightHandMicro.triggerFingerCurl).toBeCloseTo(discipline, 4);

    // Finish equip (~0.5s) -> readyToFire=true curls finger cleanly onto trigger shoe
    let elapsed = 0.1;
    let readyPose = equipPose;
    for (let i = 0; i < 36; i++) {
      elapsed += DT_60;
      readyPose = ctrl.step({
        dt: DT_60,
        elapsedSec: elapsed,
        lookYawVel: 0,
        lookPitchVel: 0,
        moveSpeedMps: 0,
        isSprinting: false,
        isAds: false,
        readyToFire: true,
        reducedMotion: false,
      });
    }
    expect(readyPose.rightHandMicro.triggerFingerCurl).toBeCloseTo(
      ctrl.getProfile().fingerPose.triggerReadyCurl,
      3,
    );

    // Sprinting -> snaps immediately back to straight Trigger Discipline!
    const sprintPose = ctrl.step({
      dt: DT_60,
      elapsedSec: elapsed + DT_60,
      lookYawVel: 0,
      lookPitchVel: 0,
      moveSpeedMps: 4.5,
      isSprinting: true,
      isAds: false,
      readyToFire: true,
      reducedMotion: false,
    });
    expect(sprintPose.rightHandMicro.triggerFingerCurl).toBeCloseTo(discipline, 4);
  });

  it('executes 4-phase shooting recoil: impulse kick, mechanical blowback, support-hand tremor & downward recovery overshoot', () => {
    const ctrl = new FirstPersonAnimController('ranger_dmr');
    // Finish equip first
    let t = 0;
    for (let i = 0; i < 45; i++) {
      t += DT_60;
      ctrl.step({
        dt: DT_60,
        elapsedSec: t,
        lookYawVel: 0,
        lookPitchVel: 0,
        moveSpeedMps: 0,
        isSprinting: false,
        isAds: false,
        readyToFire: true,
        reducedMotion: false,
      });
    }

    ctrl.triggerFire(false);
    let maxKickZ = 0;
    let maxClimbPitch = 0;
    let maxSlideZ = 0;
    let maxTremor = 0;
    let minRecoveryPitch = 0;
    let maxCamKick = 0;

    for (let f = 0; f < 60; f++) {
      t += DT_60;
      const pose = ctrl.step({
        dt: DT_60,
        elapsedSec: t,
        lookYawVel: 0,
        lookPitchVel: 0,
        moveSpeedMps: 0,
        isSprinting: false,
        isAds: false,
        readyToFire: true,
        reducedMotion: false,
      });
      maxKickZ = Math.max(maxKickZ, pose.weaponPos[2]);
      maxClimbPitch = Math.max(maxClimbPitch, pose.weaponRot[0]);
      maxSlideZ = Math.max(maxSlideZ, pose.slideTravelZ);
      maxTremor = Math.max(maxTremor, Math.hypot(...pose.leftHandMicro.tremorOffset));
      minRecoveryPitch = Math.min(minRecoveryPitch, pose.weaponRot[0]);
      maxCamKick = Math.max(maxCamKick, pose.cameraImpulse.pitch);
    }

    expect(maxKickZ).toBeGreaterThan(0.03);
    expect(maxClimbPitch).toBeGreaterThan(0.05);
    expect(maxSlideZ).toBeGreaterThan(0.04);
    expect(maxTremor).toBeGreaterThan(0.002);
    expect(minRecoveryPitch).toBeLessThan(0); // Authentic 1-2 frame downward overshoot before lock-in!
    expect(maxCamKick).toBeGreaterThan(0.01);
  });

  it('runs exact 5-phase Empty Reload (with chambering + cues) and skips Phase 4 chambering on Tactical Reload', () => {
    const ctrl = new FirstPersonAnimController('pulse_carbine');
    let t = 0;
    // Settle equip
    for (let i = 0; i < 40; i++) {
      t += DT_60;
      ctrl.step({
        dt: DT_60,
        elapsedSec: t,
        lookYawVel: 0,
        lookPitchVel: 0,
        moveSpeedMps: 0,
        isSprinting: false,
        isAds: false,
        readyToFire: true,
        reducedMotion: false,
      });
    }

    // 1. TACTICAL RELOAD (chamber stays loaded -> skips Phase 4 chambering!)
    ctrl.triggerReload('tactical');
    const tacPhases = new Set<ReloadPhaseName>();
    const tacCues: AnimAudioCue[] = [];
    for (let i = 0; i < 160; i++) {
      t += DT_60;
      const pose = ctrl.step({
        dt: DT_60,
        elapsedSec: t,
        lookYawVel: 0,
        lookPitchVel: 0,
        moveSpeedMps: 0,
        isSprinting: false,
        isAds: false,
        readyToFire: false,
        reducedMotion: false,
      });
      if (pose.reloadPhase !== 'none') tacPhases.add(pose.reloadPhase);
      tacCues.push(...pose.audioCues);
      if (!ctrl.isReloading()) break;
    }

    expect(tacPhases.has('anticipation_cant')).toBe(true);
    expect(tacPhases.has('mag_extract')).toBe(true);
    expect(tacPhases.has('mag_insert')).toBe(true);
    expect(tacPhases.has('chambering')).toBe(false); // Strictly skipped on tactical reload!
    expect(tacPhases.has('regrip_settle')).toBe(true);
    expect(tacCues).toEqual(['mag_release', 'mag_out', 'mag_in', 'hand_slap']);

    // 2. EMPTY RELOAD (runs all 5 phases including DropFree_BoltCatch slap + mag drop bounce!)
    ctrl.triggerReload('empty');
    const emptyPhases = new Set<ReloadPhaseName>();
    const emptyCues: AnimAudioCue[] = [];
    let ejectedCount = 0;
    let sawCamBump = false;
    for (let i = 0; i < 200; i++) {
      t += DT_60;
      const pose = ctrl.step({
        dt: DT_60,
        elapsedSec: t,
        lookYawVel: 0,
        lookPitchVel: 0,
        moveSpeedMps: 0,
        isSprinting: false,
        isAds: false,
        readyToFire: false,
        reducedMotion: false,
      });
      if (pose.reloadPhase !== 'none') emptyPhases.add(pose.reloadPhase);
      emptyCues.push(...pose.audioCues);
      if (pose.ejectSpentCellNow) ejectedCount += 1;
      if (Math.abs(pose.cameraImpulse.pitch) > 0.01 || Math.abs(pose.cameraImpulse.roll) > 0.01) {
        sawCamBump = true;
      }
      if (!ctrl.isReloading()) break;
    }

    expect(emptyPhases.has('anticipation_cant')).toBe(true);
    expect(emptyPhases.has('mag_extract')).toBe(true);
    expect(emptyPhases.has('mag_insert')).toBe(true);
    expect(emptyPhases.has('chambering')).toBe(true);
    expect(emptyPhases.has('regrip_settle')).toBe(true);
    expect(emptyCues).toEqual(['mag_release', 'mag_out', 'mag_in', 'bolt_slap', 'hand_slap']);
    expect(ejectedCount).toBe(1);
    expect(sawCamBump).toBe(true);
  });

  it('scales cleanly across all 8 ShootAR weapons & plays distinct per-gun ballistic + 4-stage reload + entity VFX audio cues', async () => {
    const expectedChamberCue: Record<string, AnimAudioCue> = {
      sidearm: 'bolt_slap',
      arc_smg: 'charging_release',
      pulse_carbine: 'bolt_slap',
      scatter_pulse: 'charging_release',
      ak47: 'charging_release',
      scar_h: 'bolt_slap',
      plasma_marksman: 'bolt_slap',
      ranger_dmr: 'charging_release',
    };

    for (const weaponId of ALL_WEAPON_IDS) {
      const ctrl = new FirstPersonAnimController(weaponId);
      ctrl.triggerReload('empty');
      const cues: AnimAudioCue[] = [];
      let t = 0;
      for (let i = 0; i < 240; i++) {
        t += DT_60;
        const pose = ctrl.step({
          dt: DT_60,
          elapsedSec: t,
          lookYawVel: 0.4,
          lookPitchVel: -0.2,
          moveSpeedMps: 1.2,
          isSprinting: false,
          isAds: false,
          readyToFire: false,
          reducedMotion: false,
        });
        cues.push(...pose.audioCues);
        if (!ctrl.isReloading()) break;
      }
      expect(ctrl.isReloading(), `${weaponId} reload did not finish`).toBe(false);
      expect(cues).toContain('mag_release');
      expect(cues).toContain('mag_out');
      expect(cues).toContain('mag_in');
      expect(cues).toContain(expectedChamberCue[weaponId]);
      expect(cues).toContain('hand_slap');
    }

    // Verify AudioManager synthesizes all 8 mechanical handling cues, all 8 distinct ballistic weapon firing sounds,
    // and strict entity-specific hit/explosion cues (drone sparks + fiery explosion vs human flesh impact) cleanly!
    const audio = new WildlandsAudioManager();
    await audio.unlockFromUserGesture();
    for (const weaponId of ALL_WEAPON_IDS) {
      const fireRes = audio.playLocalWeaponFire(weaponId);
      expect(fireRes.played, `Ballistic fire sound failed for ${weaponId}`).toBe(true);
    }
    for (const cue of [
      'safety_click',
      'mag_release',
      'mag_out',
      'mag_in',
      'bolt_slap',
      'charging_pull',
      'charging_release',
      'hand_slap',
    ] as const) {
      const res = audio.playEvent(`weapon.anim.${cue}`, { bypassThrottle: true });
      expect(res.played, `Audio cue weapon.anim.${cue} failed to play`).toBe(true);
    }
    for (const entityEvent of [
      'combat.drone_spark_hit',
      'combat.drone_explosion',
      'combat.human_impact',
    ] as const) {
      const res = audio.playEvent(entityEvent, { bypassThrottle: true });
      expect(res.played, `Entity audio cue ${entityEvent} failed to play`).toBe(true);
    }
  });

  it('smoothly damps sudden gyroscope/touch look-velocity spikes without snapping the weapon', () => {
    const ctrl = new FirstPersonAnimController('ak47');
    // Finish equip draw cleanly
    for (let i = 0; i < 40; i++) {
      ctrl.step({
        dt: DT_60,
        elapsedSec: i * DT_60,
        lookYawVel: 0,
        lookPitchVel: 0,
        moveSpeedMps: 0,
        isSprinting: false,
        isAds: false,
        readyToFire: true,
        reducedMotion: false,
      });
    }
    const basePose = ctrl.step({
      dt: DT_60,
      elapsedSec: 1.0,
      lookYawVel: 0,
      lookPitchVel: 0,
      moveSpeedMps: 0,
      isSprinting: false,
      isAds: false,
      readyToFire: true,
      reducedMotion: false,
    });
    // Single huge noisy sensor spike (12 rad/s) should produce a gentle damped step (< 0.015 rad yaw!)
    const spikePose = ctrl.step({
      dt: DT_60,
      elapsedSec: 1.0 + DT_60,
      lookYawVel: 12.0,
      lookPitchVel: 9.0,
      moveSpeedMps: 0,
      isSprinting: false,
      isAds: false,
      readyToFire: true,
      reducedMotion: false,
    });
    expect(Math.abs(spikePose.weaponRot[1] - basePose.weaponRot[1])).toBeLessThan(0.015);
    expect(Math.abs(spikePose.weaponRot[0] - basePose.weaponRot[0])).toBeLessThan(0.015);
  });
});
