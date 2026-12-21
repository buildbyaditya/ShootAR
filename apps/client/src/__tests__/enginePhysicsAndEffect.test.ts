import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { runTimedEffect } from '../lib/effectPipeline';
import { computeDroneNavFlight, stepRigidDebrisBody } from '../engine/physicsAndNav';

describe('Effect-TS Pipeline, Rigid-Body Debris Physics & Cover-Avoidance Drone Navigation', () => {
  it('resolves timed promises via Effect-TS runtime and rejects cleanly on timeout', async () => {
    const ok = await runTimedEffect(() => Promise.resolve('ready'), 1000, 'Unit test');
    expect(ok).toBe('ready');

    await expect(
      runTimedEffect(
        () => new Promise((resolve) => setTimeout(() => resolve('late'), 500)),
        30,
        'Timeout guard',
      ),
    ).rejects.toThrow(/timed out/i);
  });

  it('simulates gravity, rotational spin, and floor bounce restitution for shattered drone debris', () => {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.1, 0.1, 0.1),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 1 }),
    );
    mesh.position.set(0, 0.2, 0);

    const body = {
      mesh,
      vel: new THREE.Vector3(1.5, -4.0, 0),
      angVel: new THREE.Vector3(5, 3, -2),
      life: 1.0,
      maxLife: 1.0,
      restitution: 0.5,
      gravityScale: 1.0,
      floorY: 0.05,
    };

    const alive = stepRigidDebrisBody(body, 0.1);
    expect(alive).toBe(true);
    expect(body.mesh.position.y).toBeGreaterThanOrEqual(0.05);
    // Velocity should bounce upward after hitting the floor plane
    expect(body.vel.y).toBeGreaterThan(0);
    expect(body.mesh.rotation.x).not.toBe(0);
  });

  it('steers flying drones cleanly above mapped cover volumes and computes realistic bank roll', () => {
    const nav = computeDroneNavFlight({
      playerPos: { x: 0, z: 0 },
      orbitAngle: 0,
      orbitRadius: 6,
      orbitSpeed: 0.5,
      baseHeightY: 1.0,
      elapsed: 1.0,
      coverVolumes: [
        {
          id: 'cov-1',
          type: 'box',
          position: { x: 0, y: 1.0, z: -6 },
          rotation: { x: 0, y: 0, z: 0 },
          dimensions: { width: 3, height: 2.2, depth: 3 },
          source: 'manual_host',
          safetyApproved: true,
        },
      ],
      isBoss: false,
    });

    // Drone should climb above the cover volume (topY = 1.0 + 1.1 + 0.65 = 2.75)
    expect(nav.position.y).toBeGreaterThan(2.5);
    expect(nav.bankRoll).toBeLessThan(0);
  });
});
