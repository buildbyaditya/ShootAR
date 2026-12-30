import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { getWeaponSkinById, WEAPONS, type WeaponId } from '@wve/shared';
import type { WildlandsTextureSuite } from './pbrTextures';
import { getWeaponAnimProfile } from './weaponAnimProfiles';
import {
  buildWeaponSocketRig,
  discoverOptionalHandBones,
  type WeaponSocketRig,
} from './handIkRig';
import {
  buildMuzzleDebugGizmo,
  calibrateWeaponMuzzleLocal,
} from '../weapons/MuzzleCalibration';

export interface DetailedBlasterRig {
  root: THREE.Group;
  gunBody: THREE.Group;
  slideAssembly: THREE.Group;
  energyCore: THREE.Mesh;
  energyCell: THREE.Group;
  triggerFinger: THREE.Group;
  leftHand: THREE.Group;
  leftHandRestPos: THREE.Vector3;
  leftHandRestRot: THREE.Euler;
  /** 7-Socket IK & Non-Destructive Hand Rig (RightHand_Grip, LeftHand_Foregrip, Trigger_Target, Mag_Grab, ChargingHandle_Grab, BoltRelease_Target, Safety_Target) */
  socketRig: WeaponSocketRig;
  muzzlePoint: THREE.Object3D;
  muzzleDebugGizmo: THREE.Group;
  muzzleFlashGroup: THREE.Group;
  muzzleLight: THREE.PointLight;
  ejectPort: THREE.Object3D;
  spreadBolts: number;
  recoilStrength: number;
  slideTravel: number;
  adsOffset: THREE.Vector3;
  /** True once the strict GLB weapon mesh has been mounted into gunBody */
  glbLoaded: boolean;
}

export type HandModelFamily = 'fp_arms_fingerless' | 'tactical_combat_gloves';

export interface WeaponGlbSpec {
  weaponUrl: string;
  handFamily: HandModelFamily;
  handUrl: string;
  /** Target physical length along forward -Z axis (meters in camera viewmodel space) */
  targetLength: number;
  /** Orientation mode mapping baked GLB world space -> ShootAR viewmodel space (barrel -Z, top +Y) */
  orientation: 'rot_y_pi' | 'identity' | 'rot_y_neg_half_pi' | 'rot_y_pos_half_pi';
  /** Offset of normalized gun center relative to gunBody grip pivot */
  bodyOffset: [number, number, number];
  /** Barrel height ratio from bottom (0) to top (1) of normalized gun bbox for exact muzzle alignment */
  muzzleHeightRatio: number;
  /** Right trigger-grip hand anchor (local to gunBody) */
  rightHandPos: [number, number, number];
  rightHandRot: [number, number, number];
  /** Left support foregrip hand anchor (local to gunBody) */
  leftHandPos: [number, number, number];
  leftHandRot: [number, number, number];
  /** Hand length along forearm-to-finger axis */
  handLength: number;
  /** ADS camera-space offset */
  adsOffset: [number, number, number];
  /** Optional subtle emissive tint override */
  emissiveTintHex?: number;
}

export const HAND_MODEL_URLS: Record<HandModelFamily, string> = {
  fp_arms_fingerless: '/models/hands/fp_arms_fingerless.glb',
  tactical_combat_gloves: '/models/hands/tactical_combat_gloves.glb',
};

/**
 * Strict 1-to-1 mapping of all 6 unique ShootAR weapons to the exact 6 unique gun
 * .glb models and both anatomically posed hand/glove .glb models from `/3d models/`.
 * Zero duplicate guns and zero procedural fallback gun/hand geometry.
 */
export const WEAPON_GLB_CONFIG: Record<WeaponId, WeaponGlbSpec> = {
  pulse_carbine: {
    // 1. AR-15 Assault Rifle
    weaponUrl: '/models/weapons/ar15_pulse_rifle.glb',
    handFamily: 'fp_arms_fingerless',
    handUrl: HAND_MODEL_URLS.fp_arms_fingerless,
    targetLength: 0.78,
    orientation: 'rot_y_pi',
    bodyOffset: [0, 0.04, -0.22],
    muzzleHeightRatio: 0.67,
    rightHandPos: [0.048, -0.082, 0.015],
    rightHandRot: [-0.22, 0.06, -0.08],
    leftHandPos: [-0.02, -0.044, -0.35],
    leftHandRot: [0.08, -0.44, 0.04],
    handLength: 0.55,
    adsOffset: [0, -0.115, -0.34],
  },
  arc_smg: {
    // 2. HK MP5 SMG
    weaponUrl: '/models/weapons/hk_mp5_smg.glb',
    handFamily: 'fp_arms_fingerless',
    handUrl: HAND_MODEL_URLS.fp_arms_fingerless,
    targetLength: 0.64,
    orientation: 'identity',
    bodyOffset: [0, 0.035, -0.24],
    muzzleHeightRatio: 0.68,
    rightHandPos: [0.046, -0.078, -0.035],
    rightHandRot: [-0.2, 0.06, -0.08],
    leftHandPos: [-0.018, -0.038, -0.34],
    leftHandRot: [0.08, -0.46, 0.04],
    handLength: 0.53,
    adsOffset: [0, -0.105, -0.31],
  },
  scatter_pulse: {
    // 3. Predator Tactical 12-Gauge Shotgun (weapon_-_gun.glb — barrel +X -> rot_y_pos_half_pi -> -Z!)
    weaponUrl: '/models/weapons/predator_shotgun.glb',
    handFamily: 'fp_arms_fingerless',
    handUrl: HAND_MODEL_URLS.fp_arms_fingerless,
    targetLength: 0.74,
    orientation: 'rot_y_pos_half_pi',
    bodyOffset: [0, 0.035, -0.24],
    muzzleHeightRatio: 0.64,
    rightHandPos: [0.052, -0.084, -0.02],
    rightHandRot: [-0.2, 0.06, -0.08],
    leftHandPos: [-0.026, -0.052, -0.32],
    leftHandRot: [0.1, -0.42, 0.04],
    handLength: 0.55,
    adsOffset: [0, -0.125, -0.35],
  },
  ak47: {
    // 4. AK-47 7.62×39mm Assault Rifle (Classic AKM base + 4 unlockable skins!)
    weaponUrl: '/models/weapons/ak47_classic.glb',
    handFamily: 'fp_arms_fingerless',
    handUrl: HAND_MODEL_URLS.fp_arms_fingerless,
    targetLength: 0.8,
    orientation: 'rot_y_pi',
    bodyOffset: [0, 0.038, -0.24],
    muzzleHeightRatio: 0.65,
    rightHandPos: [0.048, -0.082, 0.01],
    rightHandRot: [-0.21, 0.06, -0.08],
    leftHandPos: [-0.022, -0.046, -0.34],
    leftHandRot: [0.08, -0.44, 0.04],
    handLength: 0.55,
    adsOffset: [0, -0.115, -0.34],
  },
  scar_h: {
    // 5. SCAR-H 7.62 NATO Heavy Battle Rifle (Desert Tan base + KingKong & Drop The Bass skins!)
    weaponUrl: '/models/weapons/scar_h_stock.glb',
    handFamily: 'fp_arms_fingerless',
    handUrl: HAND_MODEL_URLS.fp_arms_fingerless,
    targetLength: 0.82,
    orientation: 'rot_y_pi',
    bodyOffset: [0, 0.04, -0.24],
    muzzleHeightRatio: 0.66,
    rightHandPos: [0.05, -0.084, 0.012],
    rightHandRot: [-0.21, 0.06, -0.08],
    leftHandPos: [-0.022, -0.046, -0.35],
    leftHandRot: [0.08, -0.44, 0.04],
    handLength: 0.55,
    adsOffset: [0, -0.118, -0.34],
  },
  plasma_marksman: {
    // 4. Sci-Fi Precision Plasma Rifle — consistent green fingerless arms
    weaponUrl: '/models/weapons/plasma_rifle_scifi.glb',
    handFamily: 'fp_arms_fingerless',
    handUrl: HAND_MODEL_URLS.fp_arms_fingerless,
    targetLength: 0.66,
    orientation: 'rot_y_neg_half_pi',
    bodyOffset: [0, 0.035, -0.23],
    muzzleHeightRatio: 0.64,
    rightHandPos: [0.048, -0.078, -0.015],
    rightHandRot: [-0.18, 0.06, -0.08],
    leftHandPos: [-0.022, -0.044, -0.3],
    leftHandRot: [0.08, -0.42, 0.04],
    handLength: 0.54,
    adsOffset: [0, -0.11, -0.34],
  },
  ranger_dmr: {
    // 5. AWP Black Sniper Rifle (baked static from true CS2 skinned bind pose: barrel +Z -> rot_y_pi -> -Z!)
    weaponUrl: '/models/weapons/awp_black_sniper.glb',
    handFamily: 'fp_arms_fingerless',
    handUrl: HAND_MODEL_URLS.fp_arms_fingerless,
    targetLength: 0.94,
    orientation: 'rot_y_pi',
    bodyOffset: [0, 0.025, -0.28],
    muzzleHeightRatio: 0.6,
    rightHandPos: [0.048, -0.08, 0.005],
    rightHandRot: [-0.2, 0.06, -0.08],
    leftHandPos: [-0.02, -0.044, -0.38],
    leftHandRot: [0.08, -0.44, 0.04],
    handLength: 0.55,
    adsOffset: [0, -0.085, -0.3],
  },
  sidearm: {
    // 6. Stylized 9mm Tactical PDW / Sidearm (AR-PM1)
    weaponUrl: '/models/weapons/ar_pm1_sidearm.glb',
    handFamily: 'fp_arms_fingerless',
    handUrl: HAND_MODEL_URLS.fp_arms_fingerless,
    targetLength: 0.54,
    orientation: 'rot_y_pi',
    bodyOffset: [0, 0.035, -0.21],
    muzzleHeightRatio: 0.66,
    rightHandPos: [0.044, -0.078, -0.005],
    rightHandRot: [-0.18, 0.06, -0.08],
    leftHandPos: [-0.018, -0.048, -0.24],
    leftHandRot: [0.1, -0.48, 0.04],
    handLength: 0.51,
    adsOffset: [0, -0.1, -0.32],
  },
  // Legacy alias kept only for backwards-compatible saved session replay (excluded from ALL_WEAPON_IDS)
  energy_cannon: {
    weaponUrl: '/models/weapons/plasma_rifle_doom.glb',
    handFamily: 'fp_arms_fingerless',
    handUrl: HAND_MODEL_URLS.fp_arms_fingerless,
    targetLength: 0.72,
    orientation: 'rot_y_pi',
    bodyOffset: [0, 0.035, -0.24],
    muzzleHeightRatio: 0.56,
    rightHandPos: [0.052, -0.084, -0.02],
    rightHandRot: [-0.2, 0.06, -0.08],
    leftHandPos: [-0.026, -0.052, -0.32],
    leftHandRot: [0.1, -0.42, 0.04],
    handLength: 0.55,
    adsOffset: [0, -0.135, -0.36],
  },
};

/** Per-skin orientation & scale overrides for every grouped 3D weapon variant */
export const SKIN_GLB_OVERRIDES: Record<
  string,
  Partial<Pick<WeaponGlbSpec, 'weaponUrl' | 'orientation' | 'targetLength' | 'muzzleHeightRatio'>>
> = {
  ar15_stock: { weaponUrl: '/models/weapons/ar15_pulse_rifle.glb', orientation: 'rot_y_pi' },
  ar15_urgi_khaki: { weaponUrl: '/models/weapons/urgi_ar15_custom.glb', orientation: 'rot_y_pi' },
  shotgun_predator: {
    weaponUrl: '/models/weapons/predator_shotgun.glb',
    orientation: 'rot_y_pos_half_pi',
    targetLength: 0.74,
    muzzleHeightRatio: 0.64,
  },
  shotgun_doom_breach: {
    weaponUrl: '/models/weapons/plasma_rifle_doom.glb',
    orientation: 'rot_y_pi',
    targetLength: 0.72,
    muzzleHeightRatio: 0.56,
  },
  ak47_classic: { weaponUrl: '/models/weapons/ak47_classic.glb', orientation: 'rot_y_pi' },
  ak47_spider: { weaponUrl: '/models/weapons/ak47_spider.glb', orientation: 'rot_y_pos_half_pi' },
  ak47_jormungandr: { weaponUrl: '/models/weapons/ak47_jormungandr.glb', orientation: 'rot_y_pi' },
  ak47_dragon: { weaponUrl: '/models/weapons/ak47_dragon.glb', orientation: 'rot_y_pos_half_pi' },
  ak47_gold: { weaponUrl: '/models/weapons/ak47_gold.glb', orientation: 'identity' },
  scar_h_stock: { weaponUrl: '/models/weapons/scar_h_stock.glb', orientation: 'rot_y_pi' },
  scar_kingkong: { weaponUrl: '/models/weapons/scar_kingkong.glb', orientation: 'rot_y_pos_half_pi' },
  scar_drop_the_bass: { weaponUrl: '/models/weapons/scar_drop_the_bass.glb', orientation: 'rot_y_pos_half_pi' },
};

export function resolveWeaponGlbSpec(weaponId: WeaponId, skinId?: string): WeaponGlbSpec {
  const base = WEAPON_GLB_CONFIG[weaponId];
  const skinSpec = getWeaponSkinById(skinId, weaponId);
  const override = SKIN_GLB_OVERRIDES[skinSpec.id];
  return {
    ...base,
    weaponUrl: override?.weaponUrl ?? skinSpec.modelUrl ?? base.weaponUrl,
    orientation: override?.orientation ?? base.orientation,
    targetLength: override?.targetLength ?? base.targetLength,
    muzzleHeightRatio: override?.muzzleHeightRatio ?? base.muzzleHeightRatio,
  };
}

const sharedGltfLoader = new GLTFLoader();
const gltfCache = new Map<string, Promise<GLTF>>();
const MODEL_ASSET_REV = '?v=3';

function loadCachedGltf(url: string): Promise<GLTF> {
  let pending = gltfCache.get(url);
  if (!pending) {
    pending = new Promise<GLTF>((resolve, reject) => {
      sharedGltfLoader.load(`${url}${MODEL_ASSET_REV}`, resolve, undefined, reject);
    });
    pending.catch(() => {
      gltfCache.delete(url);
    });
    gltfCache.set(url, pending);
  }
  return pending;
}

function applyOrientation(obj: THREE.Object3D, mode: WeaponGlbSpec['orientation']): void {
  if (mode === 'rot_y_pi') {
    obj.rotation.set(0, Math.PI, 0);
  } else if (mode === 'rot_y_neg_half_pi') {
    obj.rotation.set(0, -Math.PI / 2, 0);
  } else if (mode === 'rot_y_pos_half_pi') {
    obj.rotation.set(0, Math.PI / 2, 0);
  }
}

function tuneMaterialsForArVisibility(
  root: THREE.Object3D,
  emissiveTintHex?: number,
  tex?: WildlandsTextureSuite,
  options?: { isHand?: boolean; maxAnisotropy?: number; weaponId?: WeaponId },
): void {
  const anisotropy = Math.max(1, Math.min(8, options?.maxAnisotropy ?? 4));
  const isHand = Boolean(options?.isHand);
  const isScar = options?.weaponId === 'scar_h';

  root.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    child.frustumCulled = false;
    child.castShadow = !isHand;
    child.receiveShadow = true;

    const mats = Array.isArray(child.material) ? child.material : [child.material];
    for (const mat of mats) {
      if (!(mat instanceof THREE.MeshStandardMaterial)) continue;

      // Upgrade anisotropic filtering across every PBR texture slot for razor-sharp rails, markings & weaves
      for (const slot of [
        mat.map,
        mat.normalMap,
        mat.bumpMap,
        mat.roughnessMap,
        mat.metalnessMap,
        mat.emissiveMap,
      ]) {
        if (slot) {
          slot.anisotropy = Math.max(slot.anisotropy ?? 1, anisotropy);
          slot.needsUpdate = true;
        }
      }

      if (isHand) {
        // Tactile leather/fabric glove & skin micro-response (never flat chalky roughness=1.0!)
        mat.envMapIntensity = 1.08;
        mat.roughness = Math.min(0.76, Math.max(0.58, mat.roughness));
        mat.metalness = 0.05;
        if (tex && !mat.normalMap && !mat.bumpMap) {
          mat.bumpMap = tex.agentGlove.bumpMap;
          mat.bumpScale = 0.0045;
        }
        mat.needsUpdate = true;
        continue;
      }

      // Synthesize rich procedural PBR surface detail for untextured GLBs (e.g. scar_h_stock.glb has 0 embedded images!)
      if (tex && !mat.map) {
        const lum = mat.color.r * 0.299 + mat.color.g * 0.587 + mat.color.b * 0.114;
        const looksWarmTan = isScar && lum > 0.26 && mat.color.r >= mat.color.b * 1.15;
        const looksRubber = mat.metalness < 0.25 && lum < 0.16;
        const suite = looksWarmTan
          ? tex.desertTan
          : looksRubber
            ? tex.knurledGrip
            : mat.metalness >= 0.5
              ? tex.gunmetal
              : tex.carbonFiber;
        mat.map = suite.map;
        if (!mat.normalMap && !mat.bumpMap) {
          mat.bumpMap = suite.bumpMap;
          mat.bumpScale = looksRubber ? 0.009 : 0.0065;
        }
        if (!mat.roughnessMap) {
          mat.roughnessMap = suite.roughnessMap;
        }
        if (looksWarmTan) {
          mat.color.setHex(0xd6be94);
          mat.metalness = Math.max(mat.metalness, 0.22);
          mat.roughness = 0.58;
        } else if (mat.metalness >= 0.5) {
          mat.color.offsetHSL(0, 0, 0.08);
          mat.roughness = Math.min(0.42, Math.max(0.22, mat.roughness));
        } else {
          mat.roughness = Math.min(0.68, Math.max(0.42, mat.roughness));
        }
      } else if (tex && !mat.normalMap && !mat.bumpMap) {
        // Partial GLBs with diffuse map only (e.g. ak47_classic.glb) get machined/tactile micro-relief!
        mat.bumpMap = mat.metalness >= 0.35 ? tex.gunmetal.bumpMap : tex.knurledGrip.bumpMap;
        mat.bumpScale = 0.0045;
      }

      if (mat.metalness > 0.45) {
        mat.envMapIntensity = 1.75;
        mat.roughness = Math.min(0.6, Math.max(0.18, mat.roughness));
      } else {
        mat.envMapIntensity = Math.max(mat.envMapIntensity ?? 1, 1.32);
        mat.roughness = Math.min(0.76, Math.max(0.32, mat.roughness));
      }

      if (emissiveTintHex && mat.emissiveMap) {
        mat.emissive.setHex(emissiveTintHex);
        mat.emissiveIntensity = Math.max(mat.emissiveIntensity, 2.0);
      }
      mat.needsUpdate = true;
    }
  });
}

/**
 * Extracts either `hand_right` (posed pistol trigger grip) or `hand_left` (posed cupped foregrip)
 * from the optimized hand/glove GLB, aligns forearm to +Z / curled fingers to -Z, scales cleanly,
 * and caps wrist-only tactical combat gloves with a seamless matte tactical forearm sleeve so
 * there is NEVER a floating hollow wrist cuff in camera view.
 */
function buildNormalizedHandFromGlb(
  gltf: GLTF,
  family: HandModelFamily,
  side: 'right' | 'left',
  targetLength: number,
  tex?: WildlandsTextureSuite,
  maxAnisotropy?: number,
): THREE.Group {
  const clone = SkeletonUtils.clone(gltf.scene);
  const keepName = side === 'right' ? 'hand_right' : 'hand_left';

  const toRemove: THREE.Object3D[] = [];
  clone.traverse((child) => {
    if ((child.name === 'hand_right' || child.name === 'hand_left') && child.name !== keepName) {
      toRemove.push(child);
    }
  });
  for (const r of toRemove) r.parent?.remove(r);

  tuneMaterialsForArVisibility(clone, undefined, tex, { isHand: true, maxAnisotropy });

  const orientWrap = new THREE.Group();
  orientWrap.add(clone);

  if (family === 'fp_arms_fingerless') {
    // Baked world pose: +Y = curled fingers, -Y = forearm sleeve, -X = palm, +Z (right) / -Z (left) = thumb.
    // Rotate -90 deg X -> curled fingers point -Z, forearm extends +Z!
    if (side === 'right') {
      orientWrap.rotation.order = 'ZYX';
      orientWrap.rotation.set(-Math.PI / 2, 0, 0.06);
    } else {
      // Left arm: roll palm flat UP cradling the underside of the handguard cleanly
      orientWrap.rotation.order = 'ZYX';
      orientWrap.rotation.set(-Math.PI / 2, 0, -Math.PI * 0.58);
    }
  } else {
    // Baked tactical_combat_gloves world pose: -Y = curled fingers, +Y = wrist cuff, -X = palm.
    // Rotate +90 deg X -> curled fingers point -Z, cuff extends +Z!
    if (side === 'right') {
      orientWrap.rotation.order = 'ZYX';
      orientWrap.rotation.set(Math.PI / 2, 0, 0.06);
    } else {
      // Left tactical glove: fingers forward (-Z), roll palm UP cradling handguard
      orientWrap.rotation.order = 'ZYX';
      orientWrap.rotation.set(Math.PI / 2, 0, -Math.PI * 0.56);
    }
  }

  orientWrap.updateMatrixWorld(true);
  const rawBox = new THREE.Box3().setFromObject(orientWrap);
  const rawSize = new THREE.Vector3();
  const rawCenter = new THREE.Vector3();
  rawBox.getSize(rawSize);
  rawBox.getCenter(rawCenter);

  const longest = Math.max(rawSize.x, rawSize.y, rawSize.z, 0.001);
  const scale = targetLength / longest;

  const wrapper = new THREE.Group();
  orientWrap.scale.setScalar(scale);

  // Align the curled palm pocket precisely at local (0, 0, 0) so mounting at the gun's
  // grip coordinates places the curled fingers right around the pistol grip / foregrip!
  const palmForwardBias = family === 'fp_arms_fingerless' ? 0.29 : 0.06;
  orientWrap.position.set(
    -rawCenter.x * scale,
    -rawCenter.y * scale,
    (-rawCenter.z + rawSize.z * palmForwardBias) * scale,
  );
  wrapper.add(orientWrap);

  // Seamlessly continue tactical_combat_gloves wrist cuff into a textured tactical forearm sleeve
  // extending back toward the player's shoulder (+Z) so the glove never appears detached/hollow!
  if (family === 'tactical_combat_gloves') {
    wrapper.updateMatrixWorld(true);
    const gloveBox = new THREE.Box3().setFromObject(orientWrap);
    const cuffCenter = new THREE.Vector3();
    gloveBox.getCenter(cuffCenter);
    const sleeveMat = new THREE.MeshStandardMaterial({
      map: tex?.suitSleeve.map ?? null,
      bumpMap: tex?.suitSleeve.bumpMap ?? null,
      bumpScale: 0.008,
      color: 0x262c34,
      roughness: 0.88,
      metalness: 0.06,
    });
    const sleeveLen = 0.42;
    const sleeve = new THREE.Mesh(
      new THREE.CylinderGeometry(0.04, 0.052, sleeveLen, 16),
      sleeveMat,
    );
    sleeve.rotation.x = Math.PI / 2;
    sleeve.position.set(cuffCenter.x, cuffCenter.y - 0.004, gloveBox.max.z - 0.025 + sleeveLen * 0.5);
    wrapper.add(sleeve);
  }

  return wrapper;
}

function buildMuzzleFlashVfx(
  _accentHex: number,
  scale: number,
  tex?: WildlandsTextureSuite,
): THREE.Group {
  const group = new THREE.Group();
  const flashCoreMat = new THREE.MeshBasicMaterial({
    color: 0xfffaf0,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const coreSphere = new THREE.Mesh(new THREE.SphereGeometry(0.032 * scale, 12, 12), flashCoreMat);
  group.add(coreSphere);

  // Crossed fiery starburst cards using warm exponential-falloff muzzleStar texture (zero blocky quads!)
  const starTex = tex?.muzzleStar ?? null;
  if (starTex) {
    const starMat = new THREE.MeshBasicMaterial({
      map: starTex,
      color: 0xffd28a,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    const frontStar = new THREE.Mesh(
      new THREE.PlaneGeometry(0.24 * scale, 0.24 * scale),
      starMat,
    );
    frontStar.position.z = -0.025 * scale;
    const tiltStar = new THREE.Mesh(
      new THREE.PlaneGeometry(0.2 * scale, 0.2 * scale),
      starMat,
    );
    tiltStar.rotation.z = Math.PI / 4;
    tiltStar.position.z = -0.045 * scale;
    group.add(frontStar, tiltStar);
  }

  // Forward ballistic gas-jet cone
  const coneMat = new THREE.MeshBasicMaterial({
    color: 0xff9d3b,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const cone = new THREE.Mesh(
    new THREE.ConeGeometry(0.032 * scale, 0.19 * scale, 10, 1, true),
    coneMat,
  );
  cone.rotation.x = -Math.PI / 2;
  cone.position.z = -0.095 * scale;
  group.add(cone);

  return group;
}

export function buildDetailedBlasterRig(
  weaponId: WeaponId,
  accentHex: number,
  tex?: WildlandsTextureSuite,
  skinId?: string,
  maxAnisotropy?: number,
): DetailedBlasterRig {
  const weaponSpec = WEAPONS[weaponId];
  const glbSpec = resolveWeaponGlbSpec(weaponId, skinId);

  const root = new THREE.Group();
  root.name = `shootar_rig_${weaponId}`;

  const gunBody = new THREE.Group();
  gunBody.name = `shootar_gun_${weaponId}`;
  root.add(gunBody);

  const slideAssembly = new THREE.Group();
  gunBody.add(slideAssembly);

  const energyCell = new THREE.Group();
  gunBody.add(energyCell);

  const energyCore = new THREE.Mesh(
    new THREE.BufferGeometry(),
    new THREE.MeshStandardMaterial({
      color: accentHex,
      emissive: accentHex,
      emissiveIntensity: 1.5,
      visible: false,
    }),
  );
  energyCore.visible = false;
  gunBody.add(energyCore);

  // Build the 7-socket weapon anchor hierarchy + gimbal-free Quaternion-SLERP hand IK rig
  // strictly preserving the existing green fingerless hand mesh, UVs, and node hierarchy.
  const animProfile = getWeaponAnimProfile(weaponId);
  const socketRig = buildWeaponSocketRig(gunBody, animProfile);
  const rightHandAnchor = socketRig.rightHand.handMeshSlot;
  const leftHand = socketRig.leftHand.ikRoot;

  const triggerFinger = new THREE.Group();
  socketRig.rightHand.wristDetailPivot.add(triggerFinger);

  const leftHandRestPos = socketRig.sockets.LeftHand_Foregrip.position.clone();
  const leftHandRestRot = socketRig.sockets.LeftHand_Foregrip.rotation.clone();

  const muzzleZFallback = glbSpec.bodyOffset[2] - glbSpec.targetLength * 0.5;
  const muzzlePoint = new THREE.Object3D();
  muzzlePoint.name = 'MuzzleAnchor';
  muzzlePoint.position.set(0, glbSpec.bodyOffset[1] + 0.04, muzzleZFallback);
  gunBody.add(muzzlePoint);

  const muzzleDebugGizmo = buildMuzzleDebugGizmo();
  muzzlePoint.add(muzzleDebugGizmo);

  const muzzleFlashGroup = buildMuzzleFlashVfx(accentHex, weaponSpec.vfx.muzzleScale, tex);
  muzzleFlashGroup.position.copy(muzzlePoint.position);
  gunBody.add(muzzleFlashGroup);

  const muzzleLight = new THREE.PointLight(accentHex, 0, 4.5);
  muzzleLight.position.copy(muzzlePoint.position).add(new THREE.Vector3(0, 0.012, -0.04));
  gunBody.add(muzzleLight);

  const ejectPort = new THREE.Object3D();
  ejectPort.position.set(0.05, glbSpec.bodyOffset[1] + 0.03, glbSpec.bodyOffset[2] + 0.06);
  gunBody.add(ejectPort);

  const rig: DetailedBlasterRig = {
    root,
    gunBody,
    slideAssembly,
    energyCore,
    energyCell,
    triggerFinger,
    leftHand,
    leftHandRestPos,
    leftHandRestRot,
    socketRig,
    muzzlePoint,
    muzzleDebugGizmo,
    muzzleFlashGroup,
    muzzleLight,
    ejectPort,
    spreadBolts: weaponSpec.vfx.boltCount,
    recoilStrength: weaponSpec.recoil,
    slideTravel: weaponSpec.vfx.slideTravel,
    adsOffset: new THREE.Vector3(...glbSpec.adsOffset),
    glbLoaded: false,
  };

  if (typeof window !== 'undefined' && typeof fetch === 'function') {
    void loadCachedGltf(glbSpec.weaponUrl)
      .then((gltf) => {
        const cloned = SkeletonUtils.clone(gltf.scene);
        // Strip the Halloween/scarecrow 'prop' node bundled inside ak47_classic.glb so the base
        // AK-47 renders as the clean steel-and-wood AKM rifle + magazine!
        if (glbSpec.weaponUrl.endsWith('/ak47_classic.glb')) {
          const propsToStrip: THREE.Object3D[] = [];
          cloned.traverse((child) => {
            if (child.name === 'prop' || child.name === 'prop_prop_0') {
              propsToStrip.push(child);
            }
          });
          for (const node of propsToStrip) {
            node.parent?.remove(node);
          }
        }
        tuneMaterialsForArVisibility(cloned, glbSpec.emissiveTintHex, tex, {
          maxAnisotropy,
          weaponId,
        });

        const oriented = new THREE.Group();
        oriented.add(cloned);
        applyOrientation(oriented, glbSpec.orientation);
        oriented.updateMatrixWorld(true);

        const bbox = new THREE.Box3().setFromObject(oriented);
        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        bbox.getSize(size);
        bbox.getCenter(center);

        const lenZ = Math.max(size.z, 0.001);
        const scale = glbSpec.targetLength / lenZ;

        const modelHolder = new THREE.Group();
        modelHolder.name = `glb_weapon_mesh_${weaponId}`;
        oriented.scale.setScalar(scale);
        oriented.position.set(
          -center.x * scale + glbSpec.bodyOffset[0],
          -center.y * scale + glbSpec.bodyOffset[1],
          -center.z * scale + glbSpec.bodyOffset[2],
        );
        modelHolder.add(oriented);
        gunBody.add(modelHolder);

        // STRICT LOCAL-SPACE FRONT-8% BARREL-BORE CALIBRATION:
        // Computes exact barrel nozzle strictly inside `gunBody` local coordinates (completely
        // immune to camera Y=1.6m world elevation & top-mounted scopes/optics/rails!).
        const calibrated = calibrateWeaponMuzzleLocal(gunBody, modelHolder, weaponId, skinId);
        muzzlePoint.position.copy(calibrated.localPosition);
        muzzleFlashGroup.position.copy(calibrated.localPosition);
        muzzleLight.position
          .copy(calibrated.localPosition)
          .add(new THREE.Vector3(0, 0.012, -0.04));
        ejectPort.position.set(
          Math.max(0.035, Math.abs(calibrated.localPosition.x) + 0.042),
          calibrated.localPosition.y - 0.015,
          glbSpec.bodyOffset[2] + 0.05,
        );

        rig.glbLoaded = true;
      })
      .catch(() => {});

    void loadCachedGltf(glbSpec.handUrl)
      .then((handGltf) => {
        const rightMesh = buildNormalizedHandFromGlb(
          handGltf,
          glbSpec.handFamily,
          'right',
          glbSpec.handLength,
          tex,
          maxAnisotropy,
        );
        rightMesh.name = `glb_hand_right_${weaponId}`;
        rightHandAnchor.add(rightMesh);
        socketRig.rightHand.bones = discoverOptionalHandBones(rightMesh);

        const leftMesh = buildNormalizedHandFromGlb(
          handGltf,
          glbSpec.handFamily,
          'left',
          glbSpec.handLength,
          tex,
          maxAnisotropy,
        );
        leftMesh.name = `glb_hand_left_${weaponId}`;
        socketRig.leftHand.handMeshSlot.add(leftMesh);
        socketRig.leftHand.bones = discoverOptionalHandBones(leftMesh);
      })
      .catch(() => {});
  }

  return rig;
}

export function preloadWeaponAndHandGlbs(weaponId: WeaponId, skinId?: string): void {
  if (typeof window === 'undefined' || typeof fetch === 'function') {
    if (typeof window === 'undefined') return;
    const spec = resolveWeaponGlbSpec(weaponId, skinId);
    void loadCachedGltf(spec.weaponUrl).catch(() => {});
    void loadCachedGltf(spec.handUrl).catch(() => {});
  }
}
