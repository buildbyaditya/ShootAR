import * as THREE from 'three';
import type { WildlandsTextureSuite } from './pbrTextures';

export interface PhotorealDroneBundle {
  root: THREE.Group;
  chassisTiltGroup: THREE.Group;
  rotorDiscs: THREE.Object3D[];
  rotorBlades: THREE.Object3D[];
  eyeMat: THREE.MeshStandardMaterial;
  navLedMat: THREE.MeshBasicMaterial;
  shieldDome: THREE.Mesh;
  thrusterCones: THREE.Mesh[];
  gimbalTurret: THREE.Group;
  kind: 'scout' | 'interceptor' | 'boss';
}

/**
 * High-detail realistic 3D mechanical Quadcopter & Hexacopter Boss Drone models
 * using brushed aircraft-composite PBR hull, woven carbon boom arms, brushless motors,
 * translucent spinning motion-blur rotor discs, optical gimbal camera turret, and aviation LEDs.
 */
export function buildPhotorealDrone(
  kind: 'scout' | 'interceptor' | 'boss',
  tex: WildlandsTextureSuite,
): PhotorealDroneBundle {
  const root = new THREE.Group();
  const chassisTiltGroup = new THREE.Group();
  root.add(chassisTiltGroup);

  const isBoss = kind === 'boss';
  const scale = isBoss ? 1.95 : kind === 'interceptor' ? 1.18 : 0.96;
  const accentHex = isBoss ? 0xff2a55 : kind === 'interceptor' ? 0xa855f7 : 0x00e5ff;

  const hullMat = new THREE.MeshStandardMaterial({
    map: tex.droneHull.map,
    bumpMap: tex.droneHull.bumpMap,
    bumpScale: 0.015,
    roughnessMap: tex.droneHull.roughnessMap,
    color: isBoss ? 0x6b2838 : kind === 'interceptor' ? 0x454a78 : 0x94a3b8,
    metalness: 0.72,
    roughness: 0.34,
  });

  const carbonMat = new THREE.MeshStandardMaterial({
    map: tex.carbonFiber.map,
    bumpMap: tex.carbonFiber.bumpMap,
    bumpScale: 0.01,
    roughnessMap: tex.carbonFiber.roughnessMap,
    metalness: 0.48,
    roughness: 0.34,
  });

  const motorMetalMat = new THREE.MeshStandardMaterial({
    map: tex.gunmetal.map,
    bumpMap: tex.gunmetal.bumpMap,
    bumpScale: 0.008,
    metalness: 0.92,
    roughness: 0.2,
  });

  const lensGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0x050a14,
    metalness: 0.2,
    roughness: 0.05,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
  });

  const eyeMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    emissive: accentHex,
    emissiveIntensity: 2.2,
    roughness: 0.15,
  });

  const navLedMat = new THREE.MeshBasicMaterial({
    color: isBoss ? 0xff2a55 : 0x10d990,
  });

  // Layered armored central avionics fuselage (beveled canopy + recessed intake vents + lower battery bay)
  const upperCanopy = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24 * scale, 0.34 * scale, 0.14 * scale, 8),
    hullMat,
  );
  upperCanopy.position.y = 0.08 * scale;
  upperCanopy.castShadow = true;
  const canopyRidge = new THREE.Mesh(
    new THREE.BoxGeometry(0.22 * scale, 0.055 * scale, 0.44 * scale),
    motorMetalMat,
  );
  canopyRidge.position.set(0, 0.155 * scale, -0.02 * scale);
  const midCore = new THREE.Mesh(
    new THREE.BoxGeometry(0.46 * scale, 0.12 * scale, 0.56 * scale),
    carbonMat,
  );
  midCore.castShadow = true;
  const batteryPack = new THREE.Mesh(
    new THREE.BoxGeometry(0.32 * scale, 0.09 * scale, 0.38 * scale),
    motorMetalMat,
  );
  batteryPack.position.y = -0.09 * scale;
  // Side cooling louver heat-sink fins
  for (const side of [-1, 1]) {
    const finStrip = new THREE.Mesh(
      new THREE.BoxGeometry(0.03 * scale, 0.075 * scale, 0.32 * scale),
      motorMetalMat,
    );
    finStrip.position.set(side * 0.24 * scale, 0.01 * scale, -0.02 * scale);
    chassisTiltGroup.add(finStrip);
  }
  chassisTiltGroup.add(upperCanopy, canopyRidge, midCore, batteryPack);

  // Subtle forward armored chin plate + optical brow visor
  const chinBumper = new THREE.Mesh(
    new THREE.BoxGeometry(0.28 * scale, 0.036 * scale, 0.12 * scale),
    hullMat,
  );
  chinBumper.position.set(0, -0.05 * scale, 0.3 * scale);
  const browVisor = new THREE.Mesh(
    new THREE.BoxGeometry(0.3 * scale, 0.026 * scale, 0.1 * scale),
    motorMetalMat,
  );
  browVisor.position.set(0, 0.068 * scale, 0.28 * scale);
  chassisTiltGroup.add(chinBumper, browVisor);

  // Dual telemetry antennas on rear dorsal spine
  for (const xOff of [-0.11 * scale, 0.11 * scale]) {
    const ant = new THREE.Mesh(
      new THREE.CylinderGeometry(0.007 * scale, 0.01 * scale, 0.24 * scale, 6),
      carbonMat,
    );
    ant.position.set(xOff, 0.22 * scale, -0.18 * scale);
    ant.rotation.x = -0.25;
    chassisTiltGroup.add(ant);
  }

  // Articulated underside Optical Gimbal Sensor Turret + glowing laser rangefinder iris
  const gimbalTurret = new THREE.Group();
  gimbalTurret.position.set(0, -0.15 * scale, 0.18 * scale);
  const gimbalYoke = new THREE.Mesh(
    new THREE.BoxGeometry(0.18 * scale, 0.08 * scale, 0.12 * scale),
    motorMetalMat,
  );
  const lensHousing = new THREE.Mesh(
    new THREE.CylinderGeometry(0.085 * scale, 0.095 * scale, 0.14 * scale, 16),
    carbonMat,
  );
  lensHousing.rotation.x = Math.PI / 2;
  const lensGlass = new THREE.Mesh(new THREE.SphereGeometry(0.072 * scale, 14, 12), lensGlassMat);
  lensGlass.position.z = 0.055 * scale;
  const scannerRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.068 * scale, 0.012 * scale, 8, 20),
    eyeMat,
  );
  scannerRing.position.z = 0.078 * scale;
  const eyeCore = new THREE.Mesh(new THREE.SphereGeometry(0.032 * scale, 10, 10), eyeMat);
  eyeCore.position.z = 0.088 * scale;
  gimbalTurret.add(gimbalYoke, lensHousing, lensGlass, scannerRing, eyeCore);
  chassisTiltGroup.add(gimbalTurret);

  // Landing skids underneath fuselage for unmistakable real-world quadcopter silhouette
  for (const side of [-1, 1]) {
    const skidRail = new THREE.Mesh(
      new THREE.CylinderGeometry(0.014 * scale, 0.014 * scale, 0.44 * scale, 8),
      carbonMat,
    );
    skidRail.rotation.x = Math.PI / 2;
    skidRail.position.set(side * 0.24 * scale, -0.26 * scale, 0);
    const legF = new THREE.Mesh(
      new THREE.CylinderGeometry(0.012 * scale, 0.012 * scale, 0.20 * scale, 8),
      carbonMat,
    );
    legF.position.set(side * 0.20 * scale, -0.17 * scale, 0.12 * scale);
    legF.rotation.z = side * 0.35;
    const legB = legF.clone();
    legB.position.z = -0.12 * scale;
    chassisTiltGroup.add(skidRail, legF, legB);
  }

  // Swept Carbon Boom Arms + Brushless Motors + Translucent Motion-Blur Rotor Discs!
  const armAngles = isBoss
    ? [0, Math.PI / 3, (2 * Math.PI) / 3, Math.PI, (4 * Math.PI) / 3, (5 * Math.PI) / 3]
    : [Math.PI * 0.22, Math.PI * 0.78, Math.PI * 1.22, Math.PI * 1.78];

  const rotorDiscs: THREE.Object3D[] = [];
  const rotorBlades: THREE.Object3D[] = [];

  const blurDiscMat = new THREE.MeshBasicMaterial({
    map: tex.rotorBlur,
    transparent: true,
    opacity: 0.78,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  for (let idx = 0; idx < armAngles.length; idx++) {
    const ang = armAngles[idx]!;
    const armLen = (isBoss ? 0.86 : 0.64) * scale;
    const tipX = Math.cos(ang) * armLen;
    const tipZ = Math.sin(ang) * armLen;

    // Tubular carbon-fiber boom arm
    const arm = new THREE.Mesh(
      new THREE.CylinderGeometry(0.022 * scale, 0.032 * scale, armLen, 10),
      carbonMat,
    );
    arm.position.set(tipX * 0.5, 0.04 * scale, tipZ * 0.5);
    arm.rotation.z = Math.PI / 2;
    arm.rotation.y = -ang;
    chassisTiltGroup.add(arm);

    // Brushless aluminum motor bell at arm tip
    const motorPod = new THREE.Group();
    motorPod.position.set(tipX, 0.08 * scale, tipZ);

    const motorBell = new THREE.Mesh(
      new THREE.CylinderGeometry(0.068 * scale, 0.062 * scale, 0.095 * scale, 16),
      motorMetalMat,
    );
    // Visible copper stator winding band inside brushless motor bell
    const copperCoil = new THREE.Mesh(
      new THREE.CylinderGeometry(0.064 * scale, 0.064 * scale, 0.022 * scale, 16),
      new THREE.MeshStandardMaterial({
        color: 0xc26c2d,
        metalness: 0.9,
        roughness: 0.28,
      }),
    );
    copperCoil.position.y = -0.015 * scale;
    const spinnerCap = new THREE.Mesh(
      new THREE.ConeGeometry(0.032 * scale, 0.045 * scale, 12),
      motorMetalMat,
    );
    spinnerCap.position.y = 0.078 * scale;
    const shroud = new THREE.Mesh(
      new THREE.TorusGeometry(0.24 * scale, 0.022 * scale, 10, 24),
      carbonMat,
    );
    shroud.rotation.x = Math.PI / 2;
    shroud.position.y = 0.055 * scale;

    // Aviation LED navigation light mounted on each motor arm tip
    const led = new THREE.Mesh(
      new THREE.SphereGeometry(0.024 * scale, 8, 8),
      idx < 2 ? eyeMat : navLedMat,
    );
    led.position.set(0, -0.055 * scale, 0);

    // Translucent spinning propeller motion-blur disc + crisp carbon twin blades
    const disc = new THREE.Mesh(new THREE.CircleGeometry(0.22 * scale, 22), blurDiscMat);
    disc.rotation.x = -Math.PI / 2;
    disc.position.y = 0.06 * scale;

    const bladeGroup = new THREE.Group();
    bladeGroup.position.y = 0.064 * scale;
    const blade = new THREE.Mesh(
      new THREE.BoxGeometry(0.41 * scale, 0.008 * scale, 0.036 * scale),
      carbonMat,
    );
    bladeGroup.add(blade);

    motorPod.add(motorBell, copperCoil, spinnerCap, shroud, led, disc, bladeGroup);
    chassisTiltGroup.add(motorPod);
    rotorDiscs.push(disc);
    rotorBlades.push(bladeGroup);
  }

  // Boss twin armored side plasma pods + Interceptor rear ion thruster exhaust cones
  const thrusterCones: THREE.Mesh[] = [];
  if (isBoss || kind === 'interceptor') {
    const thrustMat = new THREE.MeshBasicMaterial({
      color: accentHex,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    for (const side of [-1, 1]) {
      const pod = new THREE.Mesh(
        new THREE.BoxGeometry(0.16 * scale, 0.12 * scale, 0.36 * scale),
        hullMat,
      );
      pod.position.set(side * 0.36 * scale, -0.04 * scale, 0.08 * scale);
      chassisTiltGroup.add(pod);

      const exhaust = new THREE.Mesh(
        new THREE.ConeGeometry(0.055 * scale, 0.28 * scale, 10),
        thrustMat,
      );
      exhaust.rotation.x = -Math.PI / 2;
      exhaust.position.set(side * 0.36 * scale, -0.04 * scale, -0.24 * scale);
      chassisTiltGroup.add(exhaust);
      thrusterCones.push(exhaust);
    }
  }

  // Reactive translucent geodesic energy bubble (visible only while shield > 0; never flips edge-on!)
  const shieldDome = new THREE.Mesh(
    new THREE.IcosahedronGeometry((isBoss ? 1.15 : 0.84) * scale, 1),
    new THREE.MeshBasicMaterial({
      color: isBoss ? 0xfbbf24 : 0x38bdf8,
      wireframe: true,
      transparent: true,
      opacity: isBoss ? 0.3 : 0.22,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  chassisTiltGroup.add(shieldDome);

  return {
    root,
    chassisTiltGroup,
    rotorDiscs,
    rotorBlades,
    eyeMat,
    navLedMat,
    shieldDome,
    thrusterCones,
    gimbalTurret,
    kind,
  };
}
