import * as THREE from 'three';
import type { WeaponId } from '@wve/shared';
import type { DetailedBlasterRig } from '../engine/weaponModels';
import { getWeaponMuzzleOverride } from './MuzzleCalibration';
import type { HitResult } from '../vision/types';

export interface ActiveBulletProjectile {
  group: THREE.Group;
  bulletMesh: THREE.Mesh;
  tracerMesh: THREE.Mesh;
  position: THREE.Vector3;
  prevPosition: THREE.Vector3;
  direction: THREE.Vector3;
  speed: number;
  distanceTraveled: number;
  maxDistance: number;
  life: number;
  maxLife: number;
}

export interface NozzleMicroSpark {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
}

export interface BallisticShotParams {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  weaponMount: THREE.Object3D;
  rig: DetailedBlasterRig;
  weaponId: WeaponId;
  skinId?: string;
  beamColorHex: number;
  /** Viewport CSS dimensions */
  viewW: number;
  viewH: number;
  /** Exact crosshair pixel coordinates (defaults to viewport center) */
  aimScreenX?: number;
  aimScreenY?: number;
  /** Optional 3D world point already resolved from a Drone Raycast hit */
  droneHitWorldPoint?: THREE.Vector3 | null;
  /** Optional live camera human hit result from VisionTracker.checkHit() */
  humanHitResult?: HitResult | null;
  /** Current rapid-fire streak index (0 = pinpoint first shot!) */
  burstShotIndex?: number;
  /** Optional callback to spawn wispy smoke puff at nozzle world pos */
  onSpawnNozzleSmoke?: (worldPos: THREE.Vector3) => void;
}

export interface BallisticShotResult {
  muzzleWorldPos: THREE.Vector3;
  aimWorldPoint: THREE.Vector3;
  bulletDirection: THREE.Vector3;
  targetDistance: number;
}

const MAX_AUTO_BLOOM_RAD = 0.0038; // Strictly capped <= 0.004 rad so bullets ALWAYS stay inside tight crosshair!

// Shared GPU vertex buffers across all shots (eliminates per-shot BufferGeometry churn on full-auto!)
const SHARED_SPARK_GEO = new THREE.BoxGeometry(0.005, 0.005, 0.022);
const SHARED_BULLET_CORE_GEO = new THREE.CylinderGeometry(0.0045, 0.0045, 0.16, 6);
SHARED_BULLET_CORE_GEO.rotateX(Math.PI / 2);
const SHARED_TRACER_TAIL_GEO = new THREE.CylinderGeometry(0.003, 0.009, 1.0, 6);
SHARED_TRACER_TAIL_GEO.rotateX(Math.PI / 2);

/**
 * Pure 3D Strict Nozzle-to-Aimpoint Ballistics Engine.
 * Guarantees that EVERY shot:
 *  1. Force-syncs `camera.updateMatrixWorld(true)` & `weaponMount.updateMatrixWorld(true)`
 *     before reading live `rig.muzzlePoint.getWorldPosition()`.
 *  2. Casts a true Camera Aim Ray through the exact crosshair pixel `(aimScreenX, aimScreenY)`.
 *  3. Converges strictly along `normalize(aimWorldPoint - muzzleWorldPos)` with 0.0 first-shot
 *     spread and capped <= 0.0038 rad full-auto micro-bloom.
 *  4. Spawns crisp visible bullets + glowing tracers strictly at `muzzleWorldPos`, advancing
 *     at 160-220 u/s with swept segment termination right at `aimWorldPoint`.
 *  5. Drives nozzle-locked muzzle flash, warm dynamic PointLight, wispy barrel smoke,
 *     and 2-4 hot micro-sparks scaled proportionally to weapon caliber/suppressor.
 */
export class BallisticsEngine {
  private readonly bullets: ActiveBulletProjectile[] = [];
  private readonly sparks: NozzleMicroSpark[] = [];
  private readonly raycaster = new THREE.Raycaster();
  private readonly ndc = new THREE.Vector2();
  private muzzleFlashLife = 0;
  private muzzleFlashMaxLife = 0.048;
  private activeFlashRig: DetailedBlasterRig | null = null;
  private activeLightIntensity = 6.5;

  /**
   * Resolves exact `aimWorldPoint` along the true Camera Aim Ray through `(aimScreenX, aimScreenY)`,
   * placing live-camera human hits at natural depth proportional to their viewport height (`4m..22m`).
   */
  public resolveAimWorldPoint(
    camera: THREE.PerspectiveCamera,
    viewW: number,
    viewH: number,
    aimScreenX: number,
    aimScreenY: number,
    droneHitWorldPoint?: THREE.Vector3 | null,
    humanHitResult?: HitResult | null,
  ): THREE.Vector3 {
    camera.updateMatrixWorld(true);
    this.ndc.set(
      (aimScreenX / Math.max(1, viewW)) * 2 - 1,
      -(aimScreenY / Math.max(1, viewH)) * 2 + 1,
    );
    this.raycaster.setFromCamera(this.ndc, camera);

    if (droneHitWorldPoint) {
      return droneHitWorldPoint.clone();
    }

    if (humanHitResult?.hit && humanHitResult.target) {
      const heightFrac = Math.max(0.12, humanHitResult.target.fullBox.height / Math.max(1, viewH));
      const estimatedDepthM = Math.max(4.0, Math.min(22.0, 5.2 / heightFrac));
      return this.raycaster.ray.origin
        .clone()
        .addScaledVector(this.raycaster.ray.direction, estimatedDepthM);
    }

    return this.raycaster.ray.origin.clone().addScaledVector(this.raycaster.ray.direction, 120);
  }

  /**
   * Fires a ballistic round strictly from the gun's calibrated barrel nozzle toward the exact crosshair point.
   */
  public fireShot(params: BallisticShotParams): BallisticShotResult {
    const {
      scene,
      camera,
      weaponMount,
      rig,
      weaponId,
      skinId,
      beamColorHex,
      viewW,
      viewH,
      aimScreenX = viewW * 0.5,
      aimScreenY = viewH * 0.5,
      droneHitWorldPoint = null,
      humanHitResult = null,
      burstShotIndex = 0,
      onSpawnNozzleSmoke,
    } = params;

    // STEP 1: Force-sync ALL world transforms BEFORE reading nozzle world position!
    camera.updateMatrixWorld(true);
    weaponMount.updateMatrixWorld(true);
    rig.root.updateMatrixWorld(true);
    rig.muzzlePoint.updateMatrixWorld(true);

    const muzzleWorldPos = new THREE.Vector3();
    rig.muzzlePoint.getWorldPosition(muzzleWorldPos);

    // STEP 2: Compute exact crosshair aimWorldPoint
    const aimWorldPoint = this.resolveAimWorldPoint(
      camera,
      viewW,
      viewH,
      aimScreenX,
      aimScreenY,
      droneHitWorldPoint,
      humanHitResult,
    );

    const toTarget = aimWorldPoint.clone().sub(muzzleWorldPos);
    const targetDistance = Math.max(1.2, toTarget.length());
    const baseDir = toTarget.normalize();

    const override = getWeaponMuzzleOverride(weaponId, skinId);

    // STEP 3: Trigger nozzle-locked muzzle flash + dynamic PointLight + barrel smoke + micro-sparks
    this.activeFlashRig = rig;
    this.muzzleFlashMaxLife = override.suppressed ? 0.032 : 0.048;
    this.muzzleFlashLife = this.muzzleFlashMaxLife;
    this.activeLightIntensity = override.lightIntensity;

    rig.muzzleFlashGroup.rotation.z = Math.random() * Math.PI * 2;
    rig.muzzleFlashGroup.scale.setScalar(
      override.flashScale * (0.88 + Math.random() * 0.24),
    );
    const flashColor = override.suppressed ? 0xcbd5e1 : 0xffd27d;
    rig.muzzleLight.color.setHex(override.suppressed ? 0x94a3b8 : 0xffb347);
    rig.muzzleLight.intensity = override.lightIntensity;

    for (const child of rig.muzzleFlashGroup.children) {
      if (child instanceof THREE.Mesh) {
        const mat = child.material as THREE.MeshBasicMaterial;
        mat.color.setHex(child === rig.muzzleFlashGroup.children[0] ? 0xffffff : flashColor);
        mat.opacity = override.suppressed ? 0.42 : 0.96;
      }
    }

    onSpawnNozzleSmoke?.(muzzleWorldPos);

    // 2-4 hot micro-sparks drifting cleanly out of the exact nozzle tip
    if (!override.suppressed) {
      const sparkCount = 2 + Math.floor(Math.random() * 3);
      for (let s = 0; s < sparkCount; s++) {
        if (this.sparks.length >= 32) break;
        const sparkMesh = new THREE.Mesh(
          SHARED_SPARK_GEO,
          new THREE.MeshBasicMaterial({
            color: s === 0 ? 0xfff3c4 : 0xffa62b,
            transparent: true,
            opacity: 0.95,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          }),
        );
        sparkMesh.position.copy(muzzleWorldPos);
        const vel = baseDir
          .clone()
          .multiplyScalar(3.5 + Math.random() * 4.5)
          .add(
            new THREE.Vector3(
              (Math.random() - 0.5) * 1.4,
              (Math.random() - 0.3) * 1.1,
              (Math.random() - 0.5) * 1.4,
            ),
          );
        sparkMesh.lookAt(muzzleWorldPos.clone().add(vel));
        scene.add(sparkMesh);
        this.sparks.push({
          mesh: sparkMesh,
          vel,
          life: 0.12 + Math.random() * 0.08,
          maxLife: 0.18,
        });
      }
    }

    // STEP 4: Spawn visible fast bullet + glowing tracer streak strictly from muzzleWorldPos -> aimWorldPoint
    const pelletCount = Math.max(1, rig.spreadBolts);
    const bulletSpeed = weaponId === 'ranger_dmr' ? 220 : weaponId === 'scatter_pulse' ? 155 : 185;
    // Pinpoint first shot (0.0 deviation); tightly capped <= 0.0038 rad on rapid full-auto!
    const bloomRad =
      pelletCount > 1
        ? 0.026
        : burstShotIndex <= 0
          ? 0
          : Math.min(MAX_AUTO_BLOOM_RAD, burstShotIndex * 0.0009);

    for (let i = 0; i < pelletCount; i++) {
      const dir = baseDir.clone();
      if (bloomRad > 0 && (i > 0 || burstShotIndex > 0)) {
        dir.x += (Math.random() - 0.5) * bloomRad * 2;
        dir.y += (Math.random() - 0.5) * bloomRad * 2;
        dir.normalize();
      }

      const group = new THREE.Group();
      group.position.copy(muzzleWorldPos);
      group.lookAt(muzzleWorldPos.clone().add(dir));

      // Crisp incandescent bullet core aligned along local +Z (shared pre-rotated unit geometry)
      const bulletMesh = new THREE.Mesh(
        SHARED_BULLET_CORE_GEO,
        new THREE.MeshBasicMaterial({
          color: 0xffffff,
          transparent: true,
          opacity: 0.98,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      bulletMesh.position.z = 0.08;

      // Glowing ballistic tracer tail streaming strictly behind the bullet
      const tracerLen = Math.min(2.6, Math.max(0.85, targetDistance * 0.16));
      const tracerMesh = new THREE.Mesh(
        SHARED_TRACER_TAIL_GEO,
        new THREE.MeshBasicMaterial({
          color: override.suppressed ? 0xbae6fd : beamColorHex || 0xffd166,
          transparent: true,
          opacity: 0.85,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      tracerMesh.scale.z = tracerLen;
      tracerMesh.position.z = -tracerLen * 0.5;

      group.add(bulletMesh, tracerMesh);
      scene.add(group);

      const maxLife = Math.min(0.45, Math.max(0.055, targetDistance / bulletSpeed + 0.02));
      this.bullets.push({
        group,
        bulletMesh,
        tracerMesh,
        position: muzzleWorldPos.clone(),
        prevPosition: muzzleWorldPos.clone(),
        direction: dir,
        speed: bulletSpeed,
        distanceTraveled: 0,
        maxDistance: targetDistance,
        life: maxLife,
        maxLife,
      });
    }

    return {
      muzzleWorldPos,
      aimWorldPoint,
      bulletDirection: baseDir,
      targetDistance,
    };
  }

  /**
   * Advances all active bullets, swept-arrival checks, nozzle sparks, and muzzle flash decay.
   */
  public step(scene: THREE.Scene, dt: number): void {
    // 1. Crisp 35-55ms muzzle flash & PointLight decay
    if (this.muzzleFlashLife > 0 && this.activeFlashRig) {
      this.muzzleFlashLife = Math.max(0, this.muzzleFlashLife - dt);
      const ratio = this.muzzleFlashLife / Math.max(0.001, this.muzzleFlashMaxLife);
      const curved = ratio * ratio;
      this.activeFlashRig.muzzleLight.intensity = curved * this.activeLightIntensity;
      for (const child of this.activeFlashRig.muzzleFlashGroup.children) {
        if (child instanceof THREE.Mesh) {
          (child.material as THREE.MeshBasicMaterial).opacity = curved;
        }
      }
    }

    // 2. Advance bullets strictly along bulletDir & terminate cleanly upon reaching aimWorldPoint
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i]!;
      b.life -= dt;
      b.prevPosition.copy(b.position);

      const stepDist = b.speed * dt;
      const remaining = b.maxDistance - b.distanceTraveled;
      const move = Math.min(stepDist, Math.max(0, remaining));
      b.position.addScaledVector(b.direction, move);
      b.distanceTraveled += move;
      b.group.position.copy(b.position);

      const fade = Math.max(0, Math.min(1, b.life / b.maxLife));
      (b.bulletMesh.material as THREE.MeshBasicMaterial).opacity = fade;
      (b.tracerMesh.material as THREE.MeshBasicMaterial).opacity = fade * 0.85;

      // Clean arrival termination so bullets NEVER fly past a hit human or drone!
      if (b.distanceTraveled >= b.maxDistance - 0.05 || b.life <= 0) {
        scene.remove(b.group);
        (b.bulletMesh.material as THREE.Material).dispose();
        (b.tracerMesh.material as THREE.Material).dispose();
        this.bullets.splice(i, 1);
      }
    }

    // 3. Advance nozzle micro-sparks
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const sp = this.sparks[i]!;
      sp.life -= dt;
      sp.vel.y -= 5.8 * dt;
      sp.mesh.position.addScaledVector(sp.vel, dt);
      (sp.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, sp.life / sp.maxLife);
      if (sp.life <= 0) {
        scene.remove(sp.mesh);
        (sp.mesh.material as THREE.Material).dispose();
        this.sparks.splice(i, 1);
      }
    }
  }

  public getActiveBulletCount(): number {
    return this.bullets.length;
  }

  public dispose(scene: THREE.Scene): void {
    for (const b of this.bullets) {
      scene.remove(b.group);
      (b.bulletMesh.material as THREE.Material).dispose();
      (b.tracerMesh.material as THREE.Material).dispose();
    }
    this.bullets.length = 0;

    for (const sp of this.sparks) {
      scene.remove(sp.mesh);
      (sp.mesh.material as THREE.Material).dispose();
    }
    this.sparks.length = 0;
  }
}
