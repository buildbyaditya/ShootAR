import * as THREE from 'three';
import type { CoverVolume } from '@wve/shared';

/**
 * JoltPhysics-inspired lightweight rigid body for real-time 3D debris chunks,
 * ejected spent energy cells, and impact sparks (runs at 60fps on mobile WebGL
 * without blocking startup on a multi-megabyte C++ WASM binary).
 */
export interface RigidDebrisBody {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  angVel: THREE.Vector3;
  life: number;
  maxLife: number;
  restitution: number;
  gravityScale: number;
  floorY: number;
}

const GRAVITY = -14.8;

export function stepRigidDebrisBody(body: RigidDebrisBody, dt: number): boolean {
  body.vel.y += GRAVITY * body.gravityScale * dt;
  body.mesh.position.addScaledVector(body.vel, dt);

  body.mesh.rotation.x += body.angVel.x * dt;
  body.mesh.rotation.y += body.angVel.y * dt;
  body.mesh.rotation.z += body.angVel.z * dt;

  // Floor collision with bounce restitution and sliding friction
  if (body.mesh.position.y < body.floorY) {
    body.mesh.position.y = body.floorY;
    if (Math.abs(body.vel.y) > 0.6) {
      body.vel.y = -body.vel.y * body.restitution;
      body.vel.x *= 0.72;
      body.vel.z *= 0.72;
      body.angVel.multiplyScalar(0.76);
    } else {
      body.vel.y = 0;
      body.vel.x *= 0.85;
      body.vel.z *= 0.85;
      body.angVel.multiplyScalar(0.8);
    }
  }

  body.life -= dt;
  const fade = Math.max(0, Math.min(1, body.life / Math.max(0.15, body.maxLife * 0.35)));
  const mat = body.mesh.material as THREE.Material & { opacity?: number; transparent?: boolean };
  if ('opacity' in mat && typeof mat.opacity === 'number' && mat.transparent) {
    mat.opacity = fade;
  }
  return body.life > 0;
}

/**
 * RecastNavigation-inspired 3D obstacle avoidance steering for flying AR Drones.
 * Computes smooth flanking height/radial clearance around mapped CoverVolume obstacles
 * and returns realistic pitch/roll banking angles matching the drone's 3D flight velocity.
 */
export function computeDroneNavFlight(params: {
  playerPos: { x: number; z: number };
  orbitAngle: number;
  orbitRadius: number;
  orbitSpeed: number;
  baseHeightY: number;
  elapsed: number;
  coverVolumes: CoverVolume[];
  isBoss: boolean;
}): {
  position: THREE.Vector3;
  bankRoll: number;
  pitchTilt: number;
} {
  const { playerPos, orbitAngle, orbitRadius, orbitSpeed, baseHeightY, elapsed, coverVolumes, isBoss } =
    params;

  let x = playerPos.x + Math.sin(orbitAngle) * orbitRadius;
  let z = playerPos.z - Math.cos(orbitAngle) * orbitRadius;
  let y =
    baseHeightY +
    Math.sin(elapsed * (isBoss ? 1.25 : 2.4) + orbitAngle * 1.7) * (isBoss ? 0.22 : 0.34);

  // Steer smoothly over or around mapped cover volumes so drones never clip inside walls/pillars
  for (const cov of coverVolumes) {
    const dx = x - cov.position.x;
    const dz = z - cov.position.z;
    const halfW = cov.dimensions.width * 0.5 + (isBoss ? 1.4 : 0.75);
    const halfD = cov.dimensions.depth * 0.5 + (isBoss ? 1.4 : 0.75);
    const topY = cov.position.y + cov.dimensions.height * 0.5 + (isBoss ? 1.2 : 0.65);

    if (Math.abs(dx) < halfW && Math.abs(dz) < halfD) {
      if (y < topY) {
        y = topY + 0.35;
      } else {
        const pushAngle = Math.atan2(dz, dx);
        x += Math.cos(pushAngle) * 0.6;
        z += Math.sin(pushAngle) * 0.6;
      }
    }
  }

  // Authentic quadcopter flight attitude: leans into orbital strafe + subtle forward hunting pitch
  const bankRoll = Math.max(-0.34, Math.min(0.34, -orbitSpeed * (isBoss ? 0.22 : 0.42)));
  const pitchTilt = 0.08 + Math.sin(elapsed * 2.0 + orbitAngle) * 0.06;

  return {
    position: new THREE.Vector3(x, y, z),
    bankRoll,
    pitchTilt,
  };
}
