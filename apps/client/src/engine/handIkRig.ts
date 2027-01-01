import * as THREE from 'three';
import {
  REQUIRED_WEAPON_SOCKETS,
  type WeaponAnimationProfile,
  type WeaponSocketName,
} from './weaponAnimProfiles';

/**
 * Optional skinned bone bindings discovered non-destructively inside any loaded
 * hand GLB (Mixamo, UE5 Mannequin, or custom FPS viewmodel skeleton).
 * When the existing static-pose `fp_arms_fingerless.glb` (`hand_right` / `hand_left`)
 * is mounted, all optional bone refs stay null and the dual forearm/wrist IK pivots
 * drive every micro-detail without touching geometry, UVs, or base hierarchy.
 */
export interface OptionalHandBoneBindings {
  forearmTwist: THREE.Bone | null;
  wrist: THREE.Bone | null;
  indexChain: THREE.Bone[];
  thumbChain: THREE.Bone[];
  gripFingers: THREE.Bone[];
}

export interface HandIkSideRig {
  side: 'right' | 'left';
  /** Outer socket-tracking transform in gunBody space (blended via Quaternion SLERP) */
  ikRoot: THREE.Group;
  /** Receives 60% of axial wrist pronation/supination to prevent candy-wrapper pinching */
  forearmTwistPivot: THREE.Group;
  /** Receives 40% of wrist roll + grip compression + tremor + micro-readjustment */
  wristDetailPivot: THREE.Group;
  /** Exact existing hand GLB node mount — mesh/UV/base skeleton never mutated */
  handMeshSlot: THREE.Group;
  /** Optional discovered skinned bones (populated automatically when a skinned GLB is mounted) */
  bones: OptionalHandBoneBindings;
  /** Reusable temp math objects (zero per-frame GC allocations at 60 FPS) */
  tmpPosA: THREE.Vector3;
  tmpPosB: THREE.Vector3;
  tmpGoalPos: THREE.Vector3;
  tmpQuatA: THREE.Quaternion;
  tmpQuatB: THREE.Quaternion;
  tmpGoalQuat: THREE.Quaternion;
  tmpDeltaQuat: THREE.Quaternion;
  tmpEuler: THREE.Euler;
}

export interface HandMicroDetailInput {
  /** 0 = straight along receiver (Trigger Discipline), 0.42 = ready on trigger, 1.0 = fully pulled */
  triggerFingerCurl: number;
  /** 0..1 firing thumb flick impulse toward Safety_Target (equip / fire-mode / mag release) */
  thumbSafetyFlick: number;
  /** 0..1 grip compression tension (spikes to 1.0 on recoil / mag seat, relaxes 2-4% at rest) */
  gripTension: number;
  /** 1-2 deg post-action organic finger/palm readjustment (radians) */
  microReadjustRad: number;
  /** Axial wrist pronation/supination angle (radians), split 60% forearm / 40% wrist */
  pronationRad: number;
  /** High-frequency secondary vibration offset (meters) on handguard */
  tremorOffset: [number, number, number];
  /** Support thumb wrap angle around rail (C-Clamp vs Angled vs Pistol) */
  supportThumbWrapRad: number;
}

export interface WeaponSocketRig {
  sockets: Record<WeaponSocketName, THREE.Object3D>;
  rightHand: HandIkSideRig;
  leftHand: HandIkSideRig;
}

const BONE_PATTERNS = {
  forearmTwist: /(lowerarm|forearm).*(twist|roll)|twist.*(forearm|lowerarm)/i,
  wrist: /^(hand|wrist|mixamorig.*hand)/i,
  index: /index.*(0?[123]|proximal|intermediate|distal)/i,
  thumb: /thumb.*(0?[123]|proximal|intermediate|distal)/i,
  gripFingers: /(middle|ring|pinky|little).*(0?[123]|proximal|intermediate|distal)/i,
};

/**
 * Non-destructively scans a mounted hand scene graph for optional Mixamo / UE5 / custom
 * forearm-twist and finger phalanx bones without modifying the existing hierarchy.
 */
export function discoverOptionalHandBones(handRoot: THREE.Object3D): OptionalHandBoneBindings {
  const bindings: OptionalHandBoneBindings = {
    forearmTwist: null,
    wrist: null,
    indexChain: [],
    thumbChain: [],
    gripFingers: [],
  };

  handRoot.traverse((obj) => {
    if (!(obj instanceof THREE.Bone)) return;
    const name = obj.name || '';
    if (!bindings.forearmTwist && BONE_PATTERNS.forearmTwist.test(name)) {
      bindings.forearmTwist = obj;
    } else if (!bindings.wrist && BONE_PATTERNS.wrist.test(name)) {
      bindings.wrist = obj;
    } else if (BONE_PATTERNS.index.test(name)) {
      bindings.indexChain.push(obj);
    } else if (BONE_PATTERNS.thumb.test(name)) {
      bindings.thumbChain.push(obj);
    } else if (BONE_PATTERNS.gripFingers.test(name)) {
      bindings.gripFingers.push(obj);
    }
  });

  bindings.indexChain.sort((a, b) => a.name.localeCompare(b.name));
  bindings.thumbChain.sort((a, b) => a.name.localeCompare(b.name));
  bindings.gripFingers.sort((a, b) => a.name.localeCompare(b.name));
  return bindings;
}

function createSideIkRig(
  side: 'right' | 'left',
  restSocket: THREE.Object3D,
): HandIkSideRig {
  const ikRoot = new THREE.Group();
  ikRoot.name = `IK_${side === 'right' ? 'Right' : 'Left'}Hand_Root`;
  ikRoot.position.copy(restSocket.position);
  ikRoot.quaternion.copy(restSocket.quaternion);

  const forearmTwistPivot = new THREE.Group();
  forearmTwistPivot.name = `IK_${side === 'right' ? 'Right' : 'Left'}Forearm_Twist60`;
  ikRoot.add(forearmTwistPivot);

  const wristDetailPivot = new THREE.Group();
  wristDetailPivot.name = `IK_${side === 'right' ? 'Right' : 'Left'}Wrist_Detail40`;
  forearmTwistPivot.add(wristDetailPivot);

  const handMeshSlot = new THREE.Group();
  handMeshSlot.name = `ExistingHandMeshSlot_${side}`;
  wristDetailPivot.add(handMeshSlot);

  return {
    side,
    ikRoot,
    forearmTwistPivot,
    wristDetailPivot,
    handMeshSlot,
    bones: {
      forearmTwist: null,
      wrist: null,
      indexChain: [],
      thumbChain: [],
      gripFingers: [],
    },
    tmpPosA: new THREE.Vector3(),
    tmpPosB: new THREE.Vector3(),
    tmpGoalPos: new THREE.Vector3(),
    tmpQuatA: new THREE.Quaternion(),
    tmpQuatB: new THREE.Quaternion(),
    tmpGoalQuat: new THREE.Quaternion(),
    tmpDeltaQuat: new THREE.Quaternion(),
    tmpEuler: new THREE.Euler(),
  };
}

/**
 * Attaches all 7 canonical sockets (`RightHand_Grip`, `LeftHand_Foregrip`, `Trigger_Target`,
 * `Mag_Grab`, `ChargingHandle_Grab`, `BoltRelease_Target`, `Safety_Target`) to `gunBody`
 * and constructs gimbal-free Quaternion-SLERP IK mounts for both hands.
 */
export function buildWeaponSocketRig(
  gunBody: THREE.Group,
  profile: WeaponAnimationProfile,
): WeaponSocketRig {
  const sockets = {} as Record<WeaponSocketName, THREE.Object3D>;
  for (const socketName of REQUIRED_WEAPON_SOCKETS) {
    const spec = profile.sockets[socketName];
    const node = new THREE.Object3D();
    node.name = socketName;
    node.position.set(spec.pos[0], spec.pos[1], spec.pos[2]);
    node.rotation.set(spec.rot[0], spec.rot[1], spec.rot[2]);
    gunBody.add(node);
    sockets[socketName] = node;
  }

  const rightHand = createSideIkRig('right', sockets.RightHand_Grip);
  const leftHand = createSideIkRig('left', sockets.LeftHand_Foregrip);
  gunBody.add(rightHand.ikRoot, leftHand.ikRoot);

  return { sockets, rightHand, leftHand };
}

/**
 * Blends a hand IK mount smoothly between two weapon sockets (plus an optional local
 * animation offset) using Quaternion SLERP — guaranteed zero wrist flipping or gimbal lock
 * across IK weights 0.0 -> 1.0 during reloads, bolt pulls, and grip transitions.
 */
export function solveHandSocketIkBlend(
  hand: HandIkSideRig,
  fromSocket: THREE.Object3D,
  toSocket: THREE.Object3D,
  weight01: number,
  extraLocalOffset?: [number, number, number],
  extraLocalEuler?: [number, number, number],
  smoothAlpha = 1,
): void {
  const w = Math.max(0, Math.min(1, weight01));
  const s = Math.max(0.01, Math.min(1, smoothAlpha));

  hand.tmpPosA.copy(fromSocket.position);
  hand.tmpPosB.copy(toSocket.position);
  hand.tmpGoalPos.lerpVectors(hand.tmpPosA, hand.tmpPosB, w);

  hand.tmpQuatA.copy(fromSocket.quaternion);
  hand.tmpQuatB.copy(toSocket.quaternion);
  // Ensure shortest-arc quaternion interpolation (prevents 360° wrist flips!)
  if (hand.tmpQuatA.dot(hand.tmpQuatB) < 0) {
    hand.tmpQuatB.set(
      -hand.tmpQuatB.x,
      -hand.tmpQuatB.y,
      -hand.tmpQuatB.z,
      -hand.tmpQuatB.w,
    );
  }
  hand.tmpGoalQuat.copy(hand.tmpQuatA).slerp(hand.tmpQuatB, w);

  if (extraLocalOffset) {
    hand.tmpGoalPos.x += extraLocalOffset[0];
    hand.tmpGoalPos.y += extraLocalOffset[1];
    hand.tmpGoalPos.z += extraLocalOffset[2];
  }
  if (extraLocalEuler) {
    hand.tmpEuler.set(extraLocalEuler[0], extraLocalEuler[1], extraLocalEuler[2], 'YXZ');
    hand.tmpDeltaQuat.setFromEuler(hand.tmpEuler);
    hand.tmpGoalQuat.multiply(hand.tmpDeltaQuat);
  }

  if (s >= 0.999) {
    hand.ikRoot.position.copy(hand.tmpGoalPos);
    hand.ikRoot.quaternion.copy(hand.tmpGoalQuat);
  } else {
    hand.ikRoot.position.lerp(hand.tmpGoalPos, s);
    if (hand.ikRoot.quaternion.dot(hand.tmpGoalQuat) < 0) {
      hand.tmpGoalQuat.set(
        -hand.tmpGoalQuat.x,
        -hand.tmpGoalQuat.y,
        -hand.tmpGoalQuat.z,
        -hand.tmpGoalQuat.w,
      );
    }
    hand.ikRoot.quaternion.slerp(hand.tmpGoalQuat, s);
  }
}

/**
 * Applies AAA hand & finger micro-detailing rules without altering mesh/UVs:
 *  - 60% forearm twist / 40% wrist roll pronation distribution (prevents mesh pinching)
 *  - Trigger discipline & firing curl (bones when skinned; subtle palm/index pivot when static)
 *  - Thumb safety selector flick & support rail wrap
 *  - Grip tension compression on recoil/magazine seating + 1-2° organic post-action readjustment
 *  - Support-hand high-frequency vibration tremor
 */
export function applyHandMicroDetails(
  hand: HandIkSideRig,
  input: HandMicroDetailInput,
): void {
  const forearmShare = input.pronationRad * 0.6;
  const wristShare = input.pronationRad * 0.4;

  // 60% / 40% pronation distribution
  if (hand.bones.forearmTwist) {
    hand.bones.forearmTwist.rotation.z = forearmShare;
    hand.forearmTwistPivot.rotation.set(0, 0, 0);
  } else {
    hand.forearmTwistPivot.rotation.set(0, 0, forearmShare);
  }

  // Grip pad compression & micro-readjustment + high-frequency handguard tremor
  const squeezeDelta = Math.max(0, input.gripTension - 0.72) * 0.045;
  const scaleCompression = 1 - squeezeDelta;
  hand.wristDetailPivot.scale.set(scaleCompression, 1 + squeezeDelta * 0.35, 1);

  if (hand.side === 'right') {
    // Firing hand: subtle trigger-squeeze torque + thumb-safety flick roll + micro-readjustment
    const triggerTorquePitch = -input.triggerFingerCurl * 0.024;
    const safetyFlickYaw = input.thumbSafetyFlick * 0.055;
    hand.wristDetailPivot.rotation.set(
      triggerTorquePitch + input.microReadjustRad * 0.6,
      safetyFlickYaw,
      wristShare + input.microReadjustRad,
    );
    hand.wristDetailPivot.position.set(
      input.tremorOffset[0] * 0.35,
      input.tremorOffset[1] * 0.35,
      squeezeDelta * 0.06,
    );
  } else {
    // Support hand: handguard tremor + rail wrap pronation + micro grip adjustment
    hand.wristDetailPivot.rotation.set(
      input.microReadjustRad * 0.55,
      0,
      wristShare + input.supportThumbWrapRad * 0.08 + input.microReadjustRad,
    );
    hand.wristDetailPivot.position.set(
      input.tremorOffset[0],
      input.tremorOffset[1],
      input.tremorOffset[2],
    );
  }

  // Drive real skinned finger phalanges automatically whenever a skinned skeleton is present
  if (hand.bones.indexChain.length > 0 && hand.side === 'right') {
    const perJointCurl = input.triggerFingerCurl * 0.62;
    for (let i = 0; i < hand.bones.indexChain.length; i++) {
      hand.bones.indexChain[i]!.rotation.x = perJointCurl * (i === 0 ? 0.75 : 1.0);
    }
  }
  if (hand.bones.thumbChain.length > 0) {
    const thumbAngle =
      hand.side === 'right'
        ? input.thumbSafetyFlick * 0.52
        : input.supportThumbWrapRad;
    hand.bones.thumbChain[0]!.rotation.y = thumbAngle;
  }
  if (hand.bones.gripFingers.length > 0) {
    const fingerCurl = 0.75 + input.gripTension * 0.25 + input.microReadjustRad * 1.4;
    for (const bone of hand.bones.gripFingers) {
      bone.rotation.x = fingerCurl * 0.55;
    }
  }
}
