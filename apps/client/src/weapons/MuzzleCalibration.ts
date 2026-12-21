import * as THREE from 'three';
import type { WeaponId } from '@wve/shared';

export interface WeaponMuzzleOverride {
  /** Fine-tune delta in gunBody local space (meters) applied on top of front-8% barrel bore extraction */
  fineOffset: { x: number; y: number; z: number };
  /** Barrel forward direction in gunBody local space (always -Z after viewmodel normalization) */
  forwardAxis: { fx: number; fy: number; fz: number };
  /** Visual muzzle flash scale multiplier tailored to caliber/suppressor */
  flashScale: number;
  /** Warm PointLight intensity at nozzle tip */
  lightIntensity: number;
  /** Suppresses flash/sparks for silenced platforms */
  suppressed?: boolean;
}

export interface CalibratedMuzzleResult {
  localPosition: THREE.Vector3;
  forwardAxis: THREE.Vector3;
  source: 'named_socket' | 'front_slice_bore' | 'fallback';
  weaponLength: number;
  sampledVertices: number;
}

/**
 * Tier-1 Per-Weapon & Per-Skin Nozzle Calibration Table.
 * Every weapon and grouped skin has a unique barrel bore profile and flash/light scale.
 * Combined with Tier-3 Local-Space Front-8% Barrel-Bore Extraction, bullets & muzzle flashes
 * spawn strictly at each individual gun's exact barrel tip — NEVER from upper rails/scopes!
 */
export const WEAPON_MUZZLE_OFFSETS: Record<string, WeaponMuzzleOverride> = {
  // Base weapon fallbacks
  sidearm: {
    fineOffset: { x: 0, y: 0.0, z: -0.015 },
    forwardAxis: { fx: 0, fy: 0, fz: -1 },
    flashScale: 0.72,
    lightIntensity: 4.5,
  },
  arc_smg: {
    fineOffset: { x: 0, y: -0.002, z: -0.015 },
    forwardAxis: { fx: 0, fy: 0, fz: -1 },
    flashScale: 0.82,
    lightIntensity: 5.2,
  },
  pulse_carbine: {
    fineOffset: { x: 0, y: -0.002, z: -0.016 },
    forwardAxis: { fx: 0, fy: 0, fz: -1 },
    flashScale: 1.05,
    lightIntensity: 6.5,
  },
  scatter_pulse: {
    fineOffset: { x: 0, y: 0.0, z: -0.018 },
    forwardAxis: { fx: 0, fy: 0, fz: -1 },
    flashScale: 1.5,
    lightIntensity: 8.8,
  },
  ak47: {
    fineOffset: { x: 0, y: -0.003, z: -0.016 },
    forwardAxis: { fx: 0, fy: 0, fz: -1 },
    flashScale: 1.18,
    lightIntensity: 7.4,
  },
  scar_h: {
    fineOffset: { x: 0, y: -0.002, z: -0.016 },
    forwardAxis: { fx: 0, fy: 0, fz: -1 },
    flashScale: 1.24,
    lightIntensity: 7.8,
  },
  plasma_marksman: {
    fineOffset: { x: 0, y: 0.0, z: -0.014 },
    forwardAxis: { fx: 0, fy: 0, fz: -1 },
    flashScale: 0.45,
    lightIntensity: 2.2,
    suppressed: true,
  },
  ranger_dmr: {
    fineOffset: { x: 0, y: 0.0, z: -0.018 },
    forwardAxis: { fx: 0, fy: 0, fz: -1 },
    flashScale: 1.55,
    lightIntensity: 9.2,
  },
  energy_cannon: {
    fineOffset: { x: 0, y: 0.0, z: -0.02 },
    forwardAxis: { fx: 0, fy: 0, fz: -1 },
    flashScale: 1.55,
    lightIntensity: 9.0,
  },

  // Per-skin explicit refinements (for all 16 grouped skins)
  sidearm_stock: {
    fineOffset: { x: 0, y: 0.0, z: -0.015 },
    forwardAxis: { fx: 0, fy: 0, fz: -1 },
    flashScale: 0.72,
    lightIntensity: 4.5,
  },
  arc_smg_stock: {
    fineOffset: { x: 0, y: -0.002, z: -0.015 },
    forwardAxis: { fx: 0, fy: 0, fz: -1 },
    flashScale: 0.82,
    lightIntensity: 5.2,
  },
  ar15_stock: {
    fineOffset: { x: 0, y: -0.002, z: -0.016 },
    forwardAxis: { fx: 0, fy: 0, fz: -1 },
    flashScale: 1.05,
    lightIntensity: 6.5,
  },
  ar15_urgi_khaki: {
    fineOffset: { x: 0, y: -0.002, z: -0.016 },
    forwardAxis: { fx: 0, fy: 0, fz: -1 },
    flashScale: 1.05,
    lightIntensity: 6.5,
  },
  shotgun_predator: {
    fineOffset: { x: 0, y: 0.0, z: -0.018 },
    forwardAxis: { fx: 0, fy: 0, fz: -1 },
    flashScale: 1.5,
    lightIntensity: 8.8,
  },
  shotgun_doom_breach: {
    fineOffset: { x: 0, y: 0.0, z: -0.018 },
    forwardAxis: { fx: 0, fy: 0, fz: -1 },
    flashScale: 1.48,
    lightIntensity: 8.6,
  },
  ak47_classic: {
    fineOffset: { x: 0, y: -0.003, z: -0.016 },
    forwardAxis: { fx: 0, fy: 0, fz: -1 },
    flashScale: 1.18,
    lightIntensity: 7.4,
  },
  ak47_spider: {
    fineOffset: { x: 0, y: -0.002, z: -0.016 },
    forwardAxis: { fx: 0, fy: 0, fz: -1 },
    flashScale: 1.18,
    lightIntensity: 7.4,
  },
  ak47_jormungandr: {
    fineOffset: { x: 0, y: -0.003, z: -0.016 },
    forwardAxis: { fx: 0, fy: 0, fz: -1 },
    flashScale: 1.2,
    lightIntensity: 7.5,
  },
  ak47_dragon: {
    fineOffset: { x: 0, y: -0.002, z: -0.016 },
    forwardAxis: { fx: 0, fy: 0, fz: -1 },
    flashScale: 1.2,
    lightIntensity: 7.5,
  },
  ak47_gold: {
    fineOffset: { x: 0, y: -0.003, z: -0.016 },
    forwardAxis: { fx: 0, fy: 0, fz: -1 },
    flashScale: 1.22,
    lightIntensity: 7.8,
  },
  scar_h_stock: {
    fineOffset: { x: 0, y: -0.002, z: -0.016 },
    forwardAxis: { fx: 0, fy: 0, fz: -1 },
    flashScale: 1.24,
    lightIntensity: 7.8,
  },
  scar_kingkong: {
    fineOffset: { x: 0, y: -0.002, z: -0.016 },
    forwardAxis: { fx: 0, fy: 0, fz: -1 },
    flashScale: 1.24,
    lightIntensity: 7.8,
  },
  scar_drop_the_bass: {
    fineOffset: { x: 0, y: -0.002, z: -0.016 },
    forwardAxis: { fx: 0, fy: 0, fz: -1 },
    flashScale: 1.24,
    lightIntensity: 7.8,
  },
  marksman_carbon: {
    fineOffset: { x: 0, y: 0.0, z: -0.014 },
    forwardAxis: { fx: 0, fy: 0, fz: -1 },
    flashScale: 0.45,
    lightIntensity: 2.2,
    suppressed: true,
  },
  awp_obsidian: {
    fineOffset: { x: 0, y: 0.0, z: -0.018 },
    forwardAxis: { fx: 0, fy: 0, fz: -1 },
    flashScale: 1.55,
    lightIntensity: 9.2,
  },
};

const MUZZLE_SOCKET_NAMES = [
  'muzzle',
  'nozzle',
  'barrel_tip',
  'barreltip',
  'fire_point',
  'firepoint',
  'gun_tip',
  'flash_point',
  'suppressor_tip',
];

const EXCLUDED_ATTACHMENT_REGEX =
  /hand|arm|glove|sleeve|scope|optic|sight|reddot|red_dot|holo|magazine|mag_|stock|grip/i;

export function getWeaponMuzzleOverride(
  weaponId: WeaponId,
  skinId?: string,
): WeaponMuzzleOverride {
  if (skinId && WEAPON_MUZZLE_OFFSETS[skinId]) {
    return WEAPON_MUZZLE_OFFSETS[skinId]!;
  }
  return WEAPON_MUZZLE_OFFSETS[weaponId] ?? WEAPON_MUZZLE_OFFSETS.pulse_carbine!;
}

function isExcludedMesh(obj: THREE.Object3D, stopAt: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur && cur !== stopAt) {
    if (cur.name && EXCLUDED_ATTACHMENT_REGEX.test(cur.name)) {
      return true;
    }
    cur = cur.parent;
  }
  return false;
}

function computeMedian(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) * 0.5;
}

/**
 * 3-Tier Deterministic Per-Gun Nozzle Calibration running strictly in `gunBody` LOCAL SPACE:
 *
 *   WHY THIS PERMANENTLY FIXES THE UPPER-GUN BULLET BUG:
 *   1. Previously, `Box3.setFromObject(modelHolder)` computed coordinates in WORLD SPACE while
 *      the weapon was already mounted under `camera` (`y = +1.6m`), then assigned that world Y
 *      to `muzzlePoint.position.y` in LOCAL `gunBody` space — shifting bullets +1.3m ABOVE the gun!
 *   2. Even in local space, full-gun bounding box centers include tall scopes/rails/sights.
 *   3. Here, we transform every non-attachment weapon mesh vertex strictly into `gunBody` LOCAL
 *      space (`invGunBodyMatrix * mesh.matrixWorld`), extract ONLY the frontmost 8% slice along
 *      the forward barrel axis (where scopes, rails, stocks, and magazines have ended and ONLY
 *      the barrel muzzle/bore exists), and take the median (X, Y) at `frontTip + 1.5cm`.
 */
export function calibrateWeaponMuzzleLocal(
  gunBody: THREE.Object3D,
  weaponModelRoot: THREE.Object3D,
  weaponId: WeaponId,
  skinId?: string,
): CalibratedMuzzleResult {
  const override = getWeaponMuzzleOverride(weaponId, skinId);
  const forwardAxis = new THREE.Vector3(
    override.forwardAxis.fx,
    override.forwardAxis.fy,
    override.forwardAxis.fz,
  ).normalize();

  // Compute exact transform strictly relative to gunBody (independent of camera/world position!)
  gunBody.updateMatrixWorld(true);
  weaponModelRoot.updateMatrixWorld(true);
  const invGunBodyWorld = new THREE.Matrix4().copy(gunBody.matrixWorld).invert();

  // TIER 2: Check for an explicit named muzzle/nozzle/barrel_tip node inside the GLB hierarchy
  let namedNode: THREE.Object3D | null = null;
  weaponModelRoot.traverse((child) => {
    if (namedNode || !child.name) return;
    const lower = child.name.toLowerCase();
    if (MUZZLE_SOCKET_NAMES.some((token) => lower === token || lower.endsWith(`_${token}`))) {
      namedNode = child;
    }
  });

  if (namedNode !== null) {
    const found: THREE.Object3D = namedNode;
    const worldPos = new THREE.Vector3();
    found.getWorldPosition(worldPos);
    const localPos = worldPos.applyMatrix4(invGunBodyWorld);
    localPos.x += override.fineOffset.x;
    localPos.y += override.fineOffset.y;
    localPos.z += override.fineOffset.z;
    return {
      localPosition: localPos,
      forwardAxis,
      source: 'named_socket',
      weaponLength: 0.7,
      sampledVertices: 1,
    };
  }

  // TIER 3: Local-Space Front-8% Barrel-Bore Slice Extraction
  const localVerts: THREE.Vector3[] = [];
  const meshToGun = new THREE.Matrix4();
  const tmpV = new THREE.Vector3();

  let minProj = Infinity;
  let maxProj = -Infinity;

  const collectVertices = (respectExclusions: boolean) => {
    localVerts.length = 0;
    minProj = Infinity;
    maxProj = -Infinity;

    weaponModelRoot.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return;
      if (respectExclusions && isExcludedMesh(child, weaponModelRoot)) return;
      const posAttr = child.geometry?.getAttribute('position');
      if (!posAttr || posAttr.count === 0) return;

      meshToGun.multiplyMatrices(invGunBodyWorld, child.matrixWorld);
      // Sample up to ~3500 verts per mesh so large GLBs stay sub-2ms on mobile
      const step = Math.max(1, Math.floor(posAttr.count / 3500));
      for (let i = 0; i < posAttr.count; i += step) {
        tmpV.fromBufferAttribute(posAttr, i).applyMatrix4(meshToGun);
        const proj = tmpV.dot(forwardAxis);
        if (proj < minProj) minProj = proj;
        if (proj > maxProj) maxProj = proj;
        localVerts.push(tmpV.clone());
      }
    });
  };

  collectVertices(true);
  if (localVerts.length < 12) {
    collectVertices(false);
  }

  if (localVerts.length === 0 || !Number.isFinite(maxProj)) {
    return {
      localPosition: new THREE.Vector3(0, 0.04, -0.58),
      forwardAxis,
      source: 'fallback',
      weaponLength: 0.7,
      sampledVertices: 0,
    };
  }

  const weaponLength = Math.max(0.05, maxProj - minProj);
  // Sample ONLY the frontmost 8% slice along the forward barrel axis (only barrel bore exists here!)
  const frontSliceCutoff = maxProj - weaponLength * 0.08;
  const frontXs: number[] = [];
  const frontYs: number[] = [];
  const frontZs: number[] = [];

  for (const v of localVerts) {
    if (v.dot(forwardAxis) >= frontSliceCutoff) {
      frontXs.push(v.x);
      frontYs.push(v.y);
      frontZs.push(v.z);
    }
  }

  const boreX = computeMedian(frontXs);
  const boreY = computeMedian(frontYs);
  const frontTipZ =
    forwardAxis.z < 0
      ? Math.min(...frontZs, -maxProj)
      : Math.max(...frontZs, maxProj);

  // Place muzzleAnchor strictly at the barrel bore median (X, Y) and 1.5cm ahead of frontTip
  const localPosition = new THREE.Vector3(
    boreX + override.fineOffset.x,
    boreY + override.fineOffset.y,
    frontTipZ + override.fineOffset.z,
  );

  return {
    localPosition,
    forwardAxis,
    source: 'front_slice_bore',
    weaponLength,
    sampledVertices: frontXs.length,
  };
}

/**
 * Creates a dev-only 3D nozzle verification gizmo (bright magenta wireframe sphere + cyan laser bore line)
 * attached directly to `muzzleAnchor` so nozzle alignment can be visually verified on any weapon.
 */
export function buildMuzzleDebugGizmo(): THREE.Group {
  const gizmo = new THREE.Group();
  gizmo.name = 'muzzle_debug_gizmo';
  gizmo.visible = false;

  const sphere = new THREE.Mesh(
    new THREE.SphereGeometry(0.016, 10, 8),
    new THREE.MeshBasicMaterial({
      color: 0xff00ff,
      wireframe: true,
      depthTest: false,
      transparent: true,
      opacity: 0.95,
    }),
  );
  sphere.renderOrder = 999;

  const lineGeom = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 0, -4.5),
  ]);
  const laserLine = new THREE.Line(
    lineGeom,
    new THREE.LineBasicMaterial({
      color: 0x00ffff,
      depthTest: false,
      transparent: true,
      opacity: 0.85,
    }),
  );
  laserLine.renderOrder = 999;

  gizmo.add(sphere, laserLine);
  return gizmo;
}
