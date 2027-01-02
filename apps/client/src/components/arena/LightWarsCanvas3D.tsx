import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  WEAPONS,
  type ArenaMap,
  type ArenaPlayerRuntime,
  type PlayerSettings,
  type WeaponId,
  type WeaponState,
} from '@wve/shared';
import { createProceduralEnvMap, getWildlandsTextureSuite } from '../../engine/pbrTextures';
import { buildDetailedBlasterRig, type DetailedBlasterRig } from '../../engine/weaponModels';
import { applyHandMicroDetails, solveHandSocketIkBlend } from '../../engine/handIkRig';
import { FirstPersonAnimController, type ReloadKind } from '../../engine/firstPersonAnimController';
import { audioManager } from '../../audio/AudioManager';
import { buildPhotorealDrone, type PhotorealDroneBundle } from '../../engine/droneModels';
import {
  computeDroneNavFlight,
  stepRigidDebrisBody,
  type RigidDebrisBody,
} from '../../engine/physicsAndNav';
import { BallisticsEngine } from '../../weapons/BallisticsEngine';
import type { HitResult } from '../../vision/types';

export interface ActiveArDrone {
  id: string;
  kind: 'scout' | 'interceptor' | 'boss';
  name: string;
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  orbitAngle: number;
  orbitRadius: number;
  orbitSpeed: number;
  heightY: number;
  attackCharge: number; // 0..1 telegraph before firing laser bolt
  stunnedUntilTs: number;
  eliminated: boolean;
}

export interface AimedTargetReadout {
  id: string;
  kind: 'drone' | 'boss' | 'peer';
  hitZone: 'head' | 'body' | 'limbs';
  displayName: string;
  team: 'wolves' | 'eagles' | 'drone';
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  distanceMeters: number;
  hitWorldPos?: { x: number; y: number; z: number };
}

export interface OffscreenArrow {
  id: string;
  edge: 'left' | 'right' | 'behind';
  isBoss: boolean;
  label: string;
}

interface LightWarsCanvas3DProps {
  map: ArenaMap;
  player: ArenaPlayerRuntime;
  peerPlayers: ArenaPlayerRuntime[];
  drones: ActiveArDrone[];
  settings: PlayerSettings;
  renderMode: 'webxr' | 'camera_overlay' | 'tabletop';
  yawRad: number;
  pitchRad: number;
  imuQuaternionRef?: React.MutableRefObject<THREE.Quaternion | null>;
  parallaxPosRef?: React.MutableRefObject<THREE.Vector3>;
  isAiming: boolean;
  sniperScoped?: boolean;
  heatRatio: number; // 0..1 blaster thermal heat
  overheated: boolean;
  beamHex: string;
  activeWeaponSkinId?: string;
  weaponState: WeaponState;
  fireFlashTick: number;
  fireAimContextRef?: React.MutableRefObject<{ humanHit: HitResult | null; burstIndex: number }>;
  nozzleDebugMode?: boolean;
  reloadTriggerTick?: number;
  reloadKind?: ReloadKind;
  hitImpactEvent?: {
    id: string;
    tick: number;
    position: { x: number; y: number; z: number };
    color: number;
  } | null;
  explosionEvent: {
    id: string;
    tick: number;
    position: { x: number; y: number; z: number };
    color: number;
  } | null;
  labelsHidden: boolean;
  onAimChange?: (aimed: AimedTargetReadout | null, arrows: OffscreenArrow[]) => void;
}

interface ActiveShockRing {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
  growSpeed: number;
}

interface ActiveSmokePuff {
  sprite: THREE.Sprite;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  growSpeed: number;
}

interface ActiveFireball {
  core: THREE.Mesh;
  outer: THREE.Mesh;
  light: THREE.PointLight;
  life: number;
  maxLife: number;
  maxScale: number;
}

interface ActiveElectricArc {
  mesh: THREE.Mesh;
  light: THREE.PointLight;
  life: number;
  maxLife: number;
}

export function LightWarsCanvas3D({
  map,
  player,
  peerPlayers,
  drones,
  settings,
  renderMode,
  yawRad,
  pitchRad,
  imuQuaternionRef,
  parallaxPosRef,
  isAiming,
  sniperScoped = false,
  heatRatio,
  overheated,
  beamHex,
  activeWeaponSkinId,
  weaponState,
  fireFlashTick,
  fireAimContextRef,
  nozzleDebugMode = false,
  reloadTriggerTick = 0,
  reloadKind = 'tactical',
  hitImpactEvent = null,
  explosionEvent,
  labelsHidden,
  onAimChange,
}: LightWarsCanvas3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [webglReady, setWebglReady] = useState(true);

  const stateRef = useRef({
    map,
    player,
    peerPlayers,
    drones,
    settings,
    renderMode,
    yawRad,
    pitchRad,
    imuQuaternionRef,
    parallaxPosRef,
    isAiming,
    sniperScoped,
    heatRatio,
    overheated,
    beamHex,
    activeWeaponSkinId,
    weaponState,
    fireFlashTick,
    fireAimContextRef,
    nozzleDebugMode,
    reloadTriggerTick,
    reloadKind,
    hitImpactEvent,
    explosionEvent,
    labelsHidden,
    onAimChange,
  });
  stateRef.current = {
    map,
    player,
    peerPlayers,
    drones,
    settings,
    renderMode,
    yawRad,
    pitchRad,
    imuQuaternionRef,
    parallaxPosRef,
    isAiming,
    sniperScoped,
    heatRatio,
    overheated,
    beamHex,
    activeWeaponSkinId,
    weaponState,
    fireFlashTick,
    fireAimContextRef,
    nozzleDebugMode,
    reloadTriggerTick,
    reloadKind,
    hitImpactEvent,
    explosionEvent,
    labelsHidden,
    onAimChange,
  };

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const isMobileGpu =
      typeof navigator !== 'undefined' &&
      ((navigator.maxTouchPoints ?? 0) > 0 || window.innerWidth < 900);
    const lowEndDevice =
      stateRef.current.settings.graphicsQuality === 'low' ||
      (typeof navigator !== 'undefined' && (navigator.hardwareConcurrency ?? 8) <= 4 && isMobileGpu);

    let renderer: THREE.WebGLRenderer | null = null;
    try {
      renderer = new THREE.WebGLRenderer({
        alpha: true,
        antialias: !lowEndDevice,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglReady(false);
      return;
    }

    setWebglReady(true);
    const maxDpr =
      stateRef.current.settings.graphicsQuality === 'low'
        ? 1.0
        : stateRef.current.settings.graphicsQuality === 'high'
          ? isMobileGpu
            ? 1.5
            : 2.0
          : isMobileGpu
            ? 1.25
            : 1.5;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
    renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.26;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const maxAnisotropy = Math.min(isMobileGpu ? 4 : 8, renderer.capabilities.getMaxAnisotropy?.() ?? 4);
    const scene = new THREE.Scene();
    const envMap = createProceduralEnvMap(renderer);
    scene.environment = envMap;
    const tabletopFog = new THREE.FogExp2(0x0b1524, 0.018);

    const tex = getWildlandsTextureSuite();

    const camera = new THREE.PerspectiveCamera(
      68,
      (container.clientWidth || 640) / Math.max(1, container.clientHeight || 480),
      0.05,
      220,
    );
    scene.add(camera);

    // Three-point outdoor sunlight + cool sky fill + rim lighting for crisp PBR metal, polymer & hand realism
    scene.add(new THREE.HemisphereLight(0xdff0ff, 0x162030, 1.45));
    const keyLight = new THREE.DirectionalLight(0xfff1d6, 2.1);
    keyLight.position.set(12, 24, 14);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 65;
    keyLight.shadow.camera.left = -24;
    keyLight.shadow.camera.right = 24;
    keyLight.shadow.camera.top = 24;
    keyLight.shadow.camera.bottom = -24;
    keyLight.shadow.bias = -0.0005;
    scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight(0x56c8ff, 1.15);
    rimLight.position.set(-14, 10, -14);
    scene.add(rimLight);
    // Dedicated camera-attached viewmodel key/fill lights so weapons & hands ALWAYS show crisp specular bevels
    const viewFill = new THREE.PointLight(0xeef6ff, 0.85, 3.2);
    viewFill.position.set(0.28, 0.42, 0.25);
    camera.add(viewFill);
    const viewRim = new THREE.PointLight(0xffdfb0, 0.5, 2.8);
    viewRim.position.set(-0.35, 0.12, -0.35);
    camera.add(viewRim);

    // Upgraded Tactical Dusk Arena Environment (ONLY visible when camera is off / tabletop mode!)
    const tabletopGroup = new THREE.Group();
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(38, 64),
      new THREE.MeshStandardMaterial({
        map: tex.tacticalDeck.map,
        bumpMap: tex.tacticalDeck.bumpMap,
        bumpScale: 0.04,
        roughnessMap: tex.tacticalDeck.roughnessMap,
        color: 0xffffff,
        roughness: 0.82,
        metalness: 0.18,
      }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;

    // Tactile dusk sky dome gradient so tabletop mode feels grounded outdoors instead of a void
    const skyCanvas = document.createElement('canvas');
    skyCanvas.width = 4;
    skyCanvas.height = 256;
    const sctx = skyCanvas.getContext('2d')!;
    const sg = sctx.createLinearGradient(0, 0, 0, 256);
    sg.addColorStop(0.0, '#071224');
    sg.addColorStop(0.32, '#102542');
    sg.addColorStop(0.49, '#2b4768');
    sg.addColorStop(0.54, '#3d4c5e');
    sg.addColorStop(0.65, '#0b1420');
    sg.addColorStop(1.0, '#050910');
    sctx.fillStyle = sg;
    sctx.fillRect(0, 0, 4, 256);
    const skyTex = new THREE.CanvasTexture(skyCanvas);
    skyTex.colorSpace = THREE.SRGBColorSpace;
    const skyDome = new THREE.Mesh(
      new THREE.SphereGeometry(120, 24, 16),
      new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false }),
    );

    // Subtle steel perimeter helipad ring & 8 tactical beacon pylons framing the arena depth
    const deckRing = new THREE.Mesh(
      new THREE.RingGeometry(15.5, 16.05, 64),
      new THREE.MeshStandardMaterial({
        color: 0x00e5ff,
        emissive: 0x00a8cc,
        emissiveIntensity: 0.8,
        roughness: 0.4,
        metalness: 0.6,
        side: THREE.DoubleSide,
      }),
    );
    deckRing.rotation.x = -Math.PI / 2;
    deckRing.position.y = 0.02;

    const pylonMat = new THREE.MeshStandardMaterial({
      map: tex.gunmetal.map,
      bumpMap: tex.gunmetal.bumpMap,
      bumpScale: 0.02,
      color: 0x334155,
      metalness: 0.72,
      roughness: 0.38,
    });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const px = Math.cos(a) * 18.5;
      const pz = Math.sin(a) * 18.5;
      const basePad = new THREE.Mesh(
        new THREE.CylinderGeometry(0.55, 0.68, 0.14, 8),
        pylonMat,
      );
      basePad.position.set(px, 0.07, pz);
      basePad.receiveShadow = true;
      const pylon = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.28, 2.0, 8),
        pylonMat,
      );
      pylon.position.set(px, 1.12, pz);
      pylon.castShadow = true;
      pylon.receiveShadow = true;
      const capColor = i % 2 === 0 ? 0xffb800 : 0x00e5ff;
      const collar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.21, 0.21, 0.12, 8),
        new THREE.MeshStandardMaterial({
          color: capColor,
          emissive: capColor,
          emissiveIntensity: 1.75,
          roughness: 0.22,
        }),
      );
      collar.position.set(px, 1.98, pz);
      const capCone = new THREE.Mesh(
        new THREE.CylinderGeometry(0.08, 0.2, 0.16, 8),
        pylonMat,
      );
      capCone.position.set(px, 2.12, pz);
      tabletopGroup.add(basePad, pylon, collar, capCone);
    }

    // Soft circular bokeh dust motes for atmospheric depth parallax (no square pixels!)
    const moteCount = 100;
    const motePos = new Float32Array(moteCount * 3);
    for (let i = 0; i < moteCount; i++) {
      motePos[i * 3] = (Math.random() - 0.5) * 34;
      motePos[i * 3 + 1] = 0.8 + Math.random() * 6.5;
      motePos[i * 3 + 2] = (Math.random() - 0.5) * 34;
    }
    const moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
    const moteMat = new THREE.PointsMaterial({
      map: tex.smokePuff,
      color: 0xdbeafe,
      size: 0.24,
      transparent: true,
      opacity: 0.26,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const dustMotes = new THREE.Points(moteGeo, moteMat);

    tabletopGroup.add(skyDome, floor, deckRing, dustMotes);
    scene.add(tabletopGroup);

    const worldGroup = new THREE.Group();
    scene.add(worldGroup);

    // Strict manual precision crosshair raycaster (zero auto-aim cone!)
    const centerRaycaster = new THREE.Raycaster();
    const centerNdc = new THREE.Vector2(0, 0);

    // Priority-load the currently equipped strict GLB weapon + skin + green hand rig FIRST so
    // initial mobile render is instantaneous, then lazily warm the remaining base GLBs.
    const weaponMount = new THREE.Group();
    camera.add(weaponMount);
    const weaponRigs = new Map<string, DetailedBlasterRig>();
    const getRigKey = (wId: WeaponId, skinId?: string) => `${wId}:${skinId ?? 'default'}`;
    const ensureWeaponRig = (wId: WeaponId, skinId?: string): DetailedBlasterRig => {
      const key = getRigKey(wId, skinId);
      let rig = weaponRigs.get(key);
      if (!rig) {
        const colorHex = parseInt(WEAPONS[wId].vfx.beamColor.replace('#', ''), 16) || 0x00e5ff;
        rig = buildDetailedBlasterRig(wId, colorHex, tex, skinId, maxAnisotropy);
        rig.root.visible =
          key === getRigKey(stateRef.current.player.activeWeapon, stateRef.current.activeWeaponSkinId);
        weaponMount.add(rig.root);
        weaponRigs.set(key, rig);
      }
      return rig;
    };
    ensureWeaponRig(player.activeWeapon, activeWeaponSkinId);
    // Load additional weapon GLBs lazily on weapon switch instead of spiking RAM/VRAM at t=1.6s!

    const droneBundles = new Map<string, PhotorealDroneBundle>();
    const droneOrbitAngles = new Map<string, number>();
    const tmpDroneCenter = new THREE.Vector3();
    const tmpDroneSphere = new THREE.Sphere();
    const tmpSphereHit = new THREE.Vector3();
    const tmpSmokePos = new THREE.Vector3();
    let lastEmittedAimKey = '';
    const ballistics = new BallisticsEngine();
    const debris: RigidDebrisBody[] = [];
    const rings: ActiveShockRing[] = [];
    const smokes: ActiveSmokePuff[] = [];
    const fireballs: ActiveFireball[] = [];
    const electricArcs: ActiveElectricArc[] = [];
    let explosionShakeAmp = 0;
    let lastDroneHitPoint: THREE.Vector3 | null = null;

    const spawnSmokePuff = (pos: THREE.Vector3, colorHex: number, scale = 0.22, maxLife = 0.7) => {
      const mat = new THREE.SpriteMaterial({
        map: tex.smokePuff,
        color: colorHex,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.position.copy(pos);
      sprite.scale.setScalar(scale);
      scene.add(sprite);
      smokes.push({
        sprite,
        vel: new THREE.Vector3(
          (Math.random() - 0.5) * 0.45,
          0.65 + Math.random() * 0.65,
          (Math.random() - 0.5) * 0.45,
        ),
        life: maxLife,
        maxLife,
        growSpeed: scale * 2.2,
      });
    };

    const spawnShockRing = (pos: THREE.Vector3, colorHex: number, startScale = 0.12, grow = 4.2) => {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.18, 0.28, 24),
        new THREE.MeshBasicMaterial({
          color: colorHex,
          transparent: true,
          opacity: 0.92,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      );
      ring.position.copy(pos);
      ring.lookAt(camera.position);
      ring.scale.setScalar(startScale);
      scene.add(ring);
      rings.push({ mesh: ring, life: 0.34, maxLife: 0.34, growSpeed: grow });
    };

    const spawnPhysicalDebris = (
      pos: THREE.Vector3,
      colorHex: number,
      count: number,
      includeMetalChunks: boolean,
    ) => {
      const fx = stateRef.current.settings.effectsQuality;
      const fxScale = stateRef.current.settings.reducedMotion || fx === 'low' ? 0.35 : fx === 'high' ? 1.0 : 0.7;
      const cappedCount = Math.max(2, Math.min(Math.round(count * fxScale), Math.max(0, 44 - debris.length)));
      for (let i = 0; i < cappedCount; i++) {
        const isMetal = includeMetalChunks && i % 2 === 0;
        const mesh = new THREE.Mesh(
          isMetal
            ? new THREE.BoxGeometry(
                0.08 + Math.random() * 0.14,
                0.03 + Math.random() * 0.06,
                0.08 + Math.random() * 0.12,
              )
            : new THREE.OctahedronGeometry(0.045 + Math.random() * 0.055),
          isMetal
            ? new THREE.MeshStandardMaterial({
                map: tex.carbonFiber.map,
                color: 0x334155,
                metalness: 0.8,
                roughness: 0.3,
                transparent: true,
                opacity: 1,
              })
            : new THREE.MeshBasicMaterial({
                color: colorHex,
                transparent: true,
                opacity: 0.95,
                blending: THREE.AdditiveBlending,
              }),
        );
        mesh.position.copy(pos);
        scene.add(mesh);
        debris.push({
          mesh,
          vel: new THREE.Vector3(
            (Math.random() - 0.5) * (isMetal ? 8.5 : 11),
            (isMetal ? 1.8 : 0.8) + Math.random() * 5.8,
            (Math.random() - 0.5) * (isMetal ? 8.5 : 11),
          ),
          angVel: new THREE.Vector3(
            (Math.random() - 0.5) * 14,
            (Math.random() - 0.5) * 14,
            (Math.random() - 0.5) * 14,
          ),
          life: isMetal ? 1.35 + Math.random() * 0.45 : 0.52 + Math.random() * 0.3,
          maxLife: isMetal ? 1.7 : 0.75,
          restitution: isMetal ? 0.42 : 0.65,
          gravityScale: isMetal ? 1.0 : 0.65,
          floorY: 0.08,
        });
      }
    };

    const spawnBrassShellCasing = (rig: DetailedBlasterRig, isShotgun: boolean) => {
      if (debris.length >= 44) return;
      const worldPos = new THREE.Vector3();
      rig.ejectPort.getWorldPosition(worldPos);
      const shell = new THREE.Mesh(
        isShotgun
          ? new THREE.CylinderGeometry(0.0085, 0.0085, 0.038, 8)
          : new THREE.CylinderGeometry(0.0042, 0.0045, 0.026, 8),
        new THREE.MeshStandardMaterial({
          color: isShotgun ? 0xb91c1c : 0xd4a942,
          metalness: isShotgun ? 0.35 : 0.94,
          roughness: isShotgun ? 0.45 : 0.22,
          transparent: true,
          opacity: 1,
        }),
      );
      shell.position.copy(worldPos);
      scene.add(shell);

      const ejectDir = new THREE.Vector3(1.15, 0.72 + Math.random() * 0.28, 0.15 + Math.random() * 0.2)
        .applyQuaternion(camera.quaternion)
        .normalize();
      debris.push({
        mesh: shell,
        vel: ejectDir.multiplyScalar(2.3 + Math.random() * 0.8),
        angVel: new THREE.Vector3(
          16 + Math.random() * 14,
          12 + Math.random() * 10,
          -18 - Math.random() * 12,
        ),
        life: 0.78,
        maxLife: 0.78,
        restitution: 0.48,
        gravityScale: 1.0,
        floorY: 0.02,
      });
    };

    const spawnEjectedEnergyCell = (rig: DetailedBlasterRig, colorHex: number) => {
      const worldPos = new THREE.Vector3();
      rig.ejectPort.getWorldPosition(worldPos);
      const cell = new THREE.Mesh(
        new THREE.CylinderGeometry(0.012, 0.012, 0.055, 8),
        new THREE.MeshStandardMaterial({
          color: colorHex,
          emissive: colorHex,
          emissiveIntensity: 1.5,
          metalness: 0.7,
          roughness: 0.25,
          transparent: true,
          opacity: 1,
        }),
      );
      cell.position.copy(worldPos);
      scene.add(cell);

      const rightDir = new THREE.Vector3(1, 0.35, 0.1).applyQuaternion(camera.quaternion).normalize();
      debris.push({
        mesh: cell,
        vel: rightDir.multiplyScalar(2.4),
        angVel: new THREE.Vector3(11, 8, -14),
        life: 0.9,
        maxLife: 0.9,
        restitution: 0.45,
        gravityScale: 0.85,
        floorY: 0.04,
      });
    };

    const spawnDroneSparkHit = (pos: THREE.Vector3) => {
      // Strictly mechanical drone impact: yellow-orange metallic sparks + brief cyan-white electric arc flash (ZERO blood!)
      spawnShockRing(pos, 0xffb703, 0.12, 3.2);
      const sparkPalette = [0xffd166, 0xffb703, 0xff7b00];
      const sparkColor = sparkPalette[Math.floor(Math.random() * sparkPalette.length)] ?? 0xffb703;
      spawnPhysicalDebris(pos, sparkColor, 14, false);

      const arcMesh = new THREE.Mesh(
        new THREE.IcosahedronGeometry(0.22, 0),
        new THREE.MeshBasicMaterial({
          color: 0x7dd3fc,
          wireframe: true,
          transparent: true,
          opacity: 0.95,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      arcMesh.position.copy(pos);
      arcMesh.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
      const arcLight = new THREE.PointLight(0x7dd3fc, 6.5, 4.5);
      arcLight.position.copy(pos);
      scene.add(arcMesh, arcLight);
      electricArcs.push({ mesh: arcMesh, light: arcLight, life: 0.11, maxLife: 0.11 });
    };

    const spawnDroneFieryExplosion = (pos: THREE.Vector3, reducedMotion: boolean) => {
      // Multi-layered mechanical drone destruction: incandescent white-orange core + expanding fireball
      // + shockwave ring + rising dark charcoal smoke + glowing embers & charred shrapnel + orange light flash + micro-shake!
      spawnShockRing(pos, 0xff6a00, 0.28, 8.8);
      spawnPhysicalDebris(pos, 0xff7b00, 28, true);

      const core = new THREE.Mesh(
        new THREE.SphereGeometry(0.24, 14, 12),
        new THREE.MeshBasicMaterial({
          color: 0xfff3c4,
          transparent: true,
          opacity: 1,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      core.position.copy(pos);

      const outer = new THREE.Mesh(
        new THREE.SphereGeometry(0.36, 16, 14),
        new THREE.MeshBasicMaterial({
          color: 0xff6a00,
          transparent: true,
          opacity: 0.92,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      outer.position.copy(pos);

      const light = new THREE.PointLight(0xff7b1c, 15, 14);
      light.position.copy(pos);

      scene.add(core, outer, light);
      fireballs.push({ core, outer, light, life: 0.62, maxLife: 0.62, maxScale: 3.6 });

      const smokeCount = reducedMotion ? 4 : 8;
      for (let k = 0; k < smokeCount; k++) {
        spawnSmokePuff(
          pos
            .clone()
            .add(
              new THREE.Vector3(
                (Math.random() - 0.5) * 0.9,
                0.08 + Math.random() * 0.35,
                (Math.random() - 0.5) * 0.9,
              ),
            ),
          k % 2 === 0 ? 0x1e293b : 0x334155,
          0.55 + Math.random() * 0.4,
          1.25 + Math.random() * 0.4,
        );
      }

      explosionShakeAmp = Math.min(0.065, explosionShakeAmp + (reducedMotion ? 0.01 : 0.042));
    };

    // AAA 60 FPS First-Person Hand IK, Micro-Movement, 4-Phase Recoil & 5-Phase Reload Controller
    const animController = new FirstPersonAnimController(player.activeWeapon);
    let rafId = 0;
    let lastFlashTick = fireFlashTick;
    let lastReloadTick = reloadTriggerTick;
    let lastHitTick = hitImpactEvent?.tick ?? 0;
    let lastExplosionTick = explosionEvent?.tick ?? 0;

    let adsBlend = 0;
    let prevWeaponRigKey = getRigKey(player.activeWeapon, activeWeaponSkinId);
    let prevLookYaw = yawRad;
    let prevLookPitch = pitchRad;
    let prevPosX = player.position.x;
    let prevPosZ = player.position.z;
    let prevWeaponState: WeaponState = weaponState;
    let smokeEmitAccum = 0;
    let lastAimEmit = 0;
    let hasSeededMountPose = false;
    const smoothMountPos = new THREE.Vector3();
    const smoothMountQuat = new THREE.Quaternion();
    const goalMountQuat = new THREE.Quaternion();
    const goalMountEuler = new THREE.Euler();
    const smoothGunBodyQuat = new THREE.Quaternion();
    const goalGunBodyQuat = new THREE.Quaternion();
    const goalGunBodyEuler = new THREE.Euler();

    let prevMs = performance.now();
    const t0 = prevMs;
    const imuEulerTmp = new THREE.Euler(0, 0, 0, 'YXZ');

    const animate = (nowMs: number) => {
      rafId = requestAnimationFrame(animate);
      const dt = Math.min(0.05, Math.max(0.001, (nowMs - prevMs) / 1000));
      prevMs = nowMs;
      const elapsed = (nowMs - t0) / 1000;
      const s = stateRef.current;

      const isTabletop = s.renderMode === 'tabletop';
      tabletopGroup.visible = isTabletop;
      scene.fog = isTabletop ? tabletopFog : null;
      // Skip costly 1024x1024 shadow-map rendering in live AR camera mode (no floor plane!)
      if (keyLight.castShadow !== isTabletop) {
        keyLight.castShadow = isTabletop;
        renderer!.shadowMap.autoUpdate = isTabletop;
      }
      if (isTabletop) {
        dustMotes.rotation.y = elapsed * 0.02;
      }
      renderer!.setClearColor(isTabletop ? 0x071224 : 0x000000, isTabletop ? 1 : 0);

      // Smooth ADS & Sniper 2.6x optical scope zoom (frame-rate-independent exponential damping)
      const adsTarget = s.isAiming || s.sniperScoped ? 1 : 0;
      adsBlend += (adsTarget - adsBlend) * (1 - Math.exp(-15 * dt));
      const targetFov = s.sniperScoped ? 26 : 68 - adsBlend * 18;
      if (Math.abs(camera.fov - targetFov) > 0.1) {
        camera.fov += (targetFov - camera.fov) * (1 - Math.exp(-14 * dt));
        camera.updateProjectionMatrix();
      }
      weaponMount.visible = !(s.sniperScoped && adsBlend > 0.55);

      // Active sculpted PBR blaster + skin + equip/switch trigger
      const beamColorInt = parseInt(s.beamHex.replace('#', ''), 16) || 0x00e5ff;
      const activeRigKey = getRigKey(s.player.activeWeapon, s.activeWeaponSkinId);
      if (activeRigKey !== prevWeaponRigKey) {
        prevWeaponRigKey = activeRigKey;
        animController.triggerEquip(s.player.activeWeapon);
      }
      animController.setSwappingOut(s.weaponState === 'swap');

      const activeRig = ensureWeaponRig(s.player.activeWeapon, s.activeWeaponSkinId);
      for (const [key, rig] of weaponRigs.entries()) {
        rig.root.visible = key === activeRigKey;
        rig.muzzleDebugGizmo.visible = Boolean(s.nozzleDebugMode) && key === activeRigKey;
      }

      const heatColor = new THREE.Color(beamColorInt).lerp(
        new THREE.Color(s.overheated ? 0xff1e42 : 0xff7b1c),
        Math.min(1, s.heatRatio * 1.15),
      );
      const coreMat = activeRig.energyCore.material as THREE.MeshStandardMaterial;
      coreMat.color.copy(heatColor);
      coreMat.emissive.copy(heatColor);
      coreMat.emissiveIntensity = s.overheated
        ? 2.5 + Math.sin(elapsed * 26) * 1.0
        : 1.6 + s.heatRatio * 1.4;

      // Trigger 5-phase reload on explicit reloadTriggerTick OR transition into weaponState === 'reload'
      if (s.reloadTriggerTick !== lastReloadTick) {
        lastReloadTick = s.reloadTriggerTick;
        animController.triggerReload(s.reloadKind);
      } else if (s.weaponState === 'reload' && prevWeaponState !== 'reload') {
        animController.triggerReload(s.player.ammoInMag <= 0 ? 'empty' : 'tactical');
      }
      prevWeaponState = s.weaponState;

      // Queue strict nozzle-to-aimpoint ballistic shot (executed right AFTER camera & weaponMount transforms update!)
      let pendingBallisticShot = false;
      if (s.fireFlashTick !== lastFlashTick) {
        lastFlashTick = s.fireFlashTick;
        animController.triggerFire(s.settings.reducedMotion);
        pendingBallisticShot = true;
      }

      // Compute camera angular velocity & horizontal movement speed for look lag, wrist roll & footstep bob
      const imuQ = s.imuQuaternionRef?.current;
      let curYaw = s.yawRad;
      let curPitch = s.pitchRad;
      if (imuQ && s.renderMode !== 'tabletop') {
        imuEulerTmp.setFromQuaternion(imuQ, 'YXZ');
        curYaw = imuEulerTmp.y;
        curPitch = imuEulerTmp.x;
      }
      let dYaw = curYaw - prevLookYaw;
      if (dYaw > Math.PI) dYaw -= Math.PI * 2;
      if (dYaw < -Math.PI) dYaw += Math.PI * 2;
      const dPitch = curPitch - prevLookPitch;
      prevLookYaw = curYaw;
      prevLookPitch = curPitch;

      const moveDist = Math.hypot(s.player.position.x - prevPosX, s.player.position.z - prevPosZ);
      prevPosX = s.player.position.x;
      prevPosZ = s.player.position.z;
      const moveSpeedMps = Math.min(6.0, moveDist / dt);

      // Step unified AAA 60 FPS procedural + keyframed animation controller!
      const pose = animController.step({
        dt,
        elapsedSec: elapsed,
        lookYawVel: dYaw / dt,
        lookPitchVel: dPitch / dt,
        moveSpeedMps,
        isSprinting: moveSpeedMps > 2.6,
        isAds: s.isAiming || s.sniperScoped,
        readyToFire: !s.overheated && s.player.ammoInMag > 0,
        reducedMotion: s.settings.reducedMotion,
      });

      // Emit exact frame-synced handling & reload audio cues (mag_out, mag_in, bolt_slap, hand_slap, safety_click)
      for (const cue of pose.audioCues) {
        audioManager.playEvent(`weapon.anim.${cue}`, {
          weaponId: s.player.activeWeapon,
          bypassThrottle: true,
        });
      }
      if (pose.ejectSpentCellNow) {
        spawnEjectedEnergyCell(activeRig, beamColorInt);
      }

      // Apply real-world AR/VR IMU + physical parallax + recoil & explosion camera micro-shake
      const pOff = s.parallaxPosRef?.current;
      explosionShakeAmp *= Math.pow(0.002, dt);
      const shakePitch = explosionShakeAmp > 0.001 ? (Math.random() - 0.5) * explosionShakeAmp : 0;
      const shakeYaw = explosionShakeAmp > 0.001 ? (Math.random() - 0.5) * explosionShakeAmp : 0;
      const shakeRoll = explosionShakeAmp > 0.001 ? (Math.random() - 0.5) * explosionShakeAmp * 1.4 : 0;
      camera.position.set(
        s.player.position.x + (pOff ? pOff.x : 0),
        1.6 + (pOff ? pOff.y : 0),
        s.player.position.z + (pOff ? pOff.z : 0),
      );
      if (imuQ && s.renderMode !== 'tabletop') {
        camera.quaternion.copy(imuQ);
        if (pose.cameraImpulse.pitch + shakePitch !== 0) camera.rotateX(pose.cameraImpulse.pitch + shakePitch);
        if (pose.cameraImpulse.yaw + shakeYaw !== 0) camera.rotateY(pose.cameraImpulse.yaw + shakeYaw);
        if (pose.cameraImpulse.roll + shakeRoll !== 0) camera.rotateZ(pose.cameraImpulse.roll + shakeRoll);
      } else {
        camera.rotation.order = 'YXZ';
        camera.rotation.y = s.yawRad + pose.cameraImpulse.yaw + shakeYaw;
        camera.rotation.x = Math.max(-0.72, Math.min(0.72, s.pitchRad + pose.cameraImpulse.pitch + shakePitch));
        camera.rotation.z = pose.cameraImpulse.roll + shakeRoll;
      }

      // Apply mechanical sync (blowback slide, trigger, mag offset, smoothly damped gunBody cant)
      activeRig.slideAssembly.position.z = pose.slideTravelZ;
      activeRig.triggerFinger.rotation.x = -pose.triggerPull01 * 0.48;
      activeRig.energyCell.position.set(pose.magOffset[0], pose.magOffset[1], pose.magOffset[2]);
      goalGunBodyEuler.set(pose.gunBodyRot[0], pose.gunBodyRot[1], pose.gunBodyRot[2]);
      goalGunBodyQuat.setFromEuler(goalGunBodyEuler);
      const gunBodyDamp = 1 - Math.exp(-16 * dt);
      if (!hasSeededMountPose) {
        smoothGunBodyQuat.copy(goalGunBodyQuat);
      } else {
        if (smoothGunBodyQuat.dot(goalGunBodyQuat) < 0) {
          goalGunBodyQuat.set(
            -goalGunBodyQuat.x,
            -goalGunBodyQuat.y,
            -goalGunBodyQuat.z,
            -goalGunBodyQuat.w,
          );
        }
        smoothGunBodyQuat.slerp(goalGunBodyQuat, gunBodyDamp);
      }
      activeRig.gunBody.quaternion.copy(smoothGunBodyQuat);

      // Solve gimbal-free Quaternion-SLERP IK socket blends with smooth hand damping so hands glide fluidly!
      const sockets = activeRig.socketRig.sockets;
      const handDamp = hasSeededMountPose ? 1 - Math.exp(-18 * dt) : 1;
      solveHandSocketIkBlend(
        activeRig.socketRig.rightHand,
        sockets[pose.rightHandGoal.from],
        sockets[pose.rightHandGoal.to],
        pose.rightHandGoal.weight,
        pose.rightHandGoal.offset,
        pose.rightHandGoal.euler,
        handDamp,
      );
      solveHandSocketIkBlend(
        activeRig.socketRig.leftHand,
        sockets[pose.leftHandGoal.from],
        sockets[pose.leftHandGoal.to],
        pose.leftHandGoal.weight,
        pose.leftHandGoal.offset,
        pose.leftHandGoal.euler,
        handDamp,
      );
      applyHandMicroDetails(activeRig.socketRig.rightHand, pose.rightHandMicro);
      applyHandMicroDetails(activeRig.socketRig.leftHand, pose.leftHandMicro);

      // Mount blaster ergonomically with RESPONSIVE PORTRAIT/LANDSCAPE framing & silky damping!
      // On narrow portrait phones (aspect < 1.0), horizontal half-width at z=-0.46 is only ~0.14m,
      // so hipX=0.21 used to push the ENTIRE rifle off the right edge!
      const handSign = s.settings.handedness === 'left' ? -1 : 1;
      const isPortrait = camera.aspect < 1.05;
      const hipX = (isPortrait ? Math.max(0.052, Math.min(0.14, camera.aspect * 0.145)) : 0.2) * handSign;
      const hipY = isPortrait ? -0.175 : -0.21;
      const hipZ = isPortrait ? -0.56 : -0.46;
      const hipToeInYaw = isPortrait ? 0.11 : 0.03;

      const mountX = THREE.MathUtils.lerp(hipX, activeRig.adsOffset.x, adsBlend);
      const mountY = THREE.MathUtils.lerp(hipY, activeRig.adsOffset.y, adsBlend);
      const mountZ = THREE.MathUtils.lerp(hipZ, activeRig.adsOffset.z, adsBlend);

      const goalPosX = mountX + pose.weaponPos[0] * handSign;
      const goalPosY = mountY + pose.weaponPos[1];
      const goalPosZ = mountZ + pose.weaponPos[2];
      goalMountEuler.set(
        pose.weaponRot[0],
        (pose.weaponRot[1] + THREE.MathUtils.lerp(hipToeInYaw, 0, adsBlend)) * handSign,
        pose.weaponRot[2] * handSign + (s.overheated ? Math.sin(elapsed * 30) * 0.032 : 0),
      );
      goalMountQuat.setFromEuler(goalMountEuler);

      if (!hasSeededMountPose) {
        smoothMountPos.set(goalPosX, goalPosY, goalPosZ);
        smoothMountQuat.copy(goalMountQuat);
        hasSeededMountPose = true;
      } else {
        const posDamp = 1 - Math.exp(-20 * dt);
        const rotDamp = 1 - Math.exp(-16 * dt);
        smoothMountPos.x += (goalPosX - smoothMountPos.x) * posDamp;
        smoothMountPos.y += (goalPosY - smoothMountPos.y) * posDamp;
        smoothMountPos.z += (goalPosZ - smoothMountPos.z) * posDamp;
        if (smoothMountQuat.dot(goalMountQuat) < 0) {
          goalMountQuat.set(-goalMountQuat.x, -goalMountQuat.y, -goalMountQuat.z, -goalMountQuat.w);
        }
        smoothMountQuat.slerp(goalMountQuat, rotDamp);
      }
      weaponMount.position.copy(smoothMountPos);
      weaponMount.quaternion.copy(smoothMountQuat);

      // Fire strict nozzle-to-aimpoint ballistic round AFTER current-frame camera & weaponMount transforms!
      if (pendingBallisticShot) {
        const viewW = container.clientWidth || window.innerWidth || 960;
        const viewH = container.clientHeight || window.innerHeight || 540;
        const aimCtx = s.fireAimContextRef?.current;
        ballistics.fireShot({
          scene,
          camera,
          weaponMount,
          rig: activeRig,
          weaponId: s.player.activeWeapon,
          skinId: s.activeWeaponSkinId,
          beamColorHex: beamColorInt,
          viewW,
          viewH,
          droneHitWorldPoint: lastDroneHitPoint,
          humanHitResult: aimCtx?.humanHit ?? null,
          burstShotIndex: aimCtx?.burstIndex ?? 0,
          onSpawnNozzleSmoke: (mPos) => spawnSmokePuff(mPos, 0xdbeafe, 0.11, 0.4),
        });
        if (s.player.activeWeapon !== 'plasma_marksman') {
          spawnBrassShellCasing(activeRig, s.player.activeWeapon === 'scatter_pulse');
        }
      }

      // Advance strict ballistic projectiles, swept arrivals, nozzle micro-sparks & flash decay
      ballistics.step(scene, dt);

      // Process Drone Hit Impact VFX (yellow-orange metallic sparks + electric arc flash — ZERO BLOOD!)
      if (s.hitImpactEvent && s.hitImpactEvent.tick !== lastHitTick) {
        lastHitTick = s.hitImpactEvent.tick;
        const hp = new THREE.Vector3(
          s.hitImpactEvent.position.x,
          s.hitImpactEvent.position.y,
          s.hitImpactEvent.position.z,
        );
        spawnDroneSparkHit(hp);
      }

      // Process Drone Destruction Fiery Explosion (core flash + fireball + shockwave + embers + dark smoke + shake!)
      if (s.explosionEvent && s.explosionEvent.tick !== lastExplosionTick) {
        lastExplosionTick = s.explosionEvent.tick;
        const ep = new THREE.Vector3(
          s.explosionEvent.position.x,
          s.explosionEvent.position.y,
          s.explosionEvent.position.z,
        );
        spawnDroneFieryExplosion(ep, s.settings.reducedMotion);
      }

      // Update fiery drone destruction fireballs & orange flash lights
      for (let i = fireballs.length - 1; i >= 0; i--) {
        const fb = fireballs[i]!;
        fb.life -= dt;
        const prog = 1 - Math.max(0, fb.life / fb.maxLife);
        const eased = 1 - Math.pow(1 - prog, 2.2);
        const coreScale = 1 + eased * (fb.maxScale * 0.65);
        const outerScale = 1 + eased * fb.maxScale;
        fb.core.scale.setScalar(coreScale);
        fb.outer.scale.setScalar(outerScale);
        const coreMat = fb.core.material as THREE.MeshBasicMaterial;
        const outerMat = fb.outer.material as THREE.MeshBasicMaterial;
        coreMat.opacity = Math.max(0, 1 - prog * 1.45);
        outerMat.opacity = Math.max(0, (1 - prog) * 0.9);
        outerMat.color.setHex(prog < 0.4 ? 0xff7b00 : 0xb91c1c);
        fb.light.intensity = Math.max(0, 15 * Math.pow(1 - prog, 2));
        if (fb.life <= 0) {
          scene.remove(fb.core, fb.outer, fb.light);
          fb.core.geometry.dispose();
          coreMat.dispose();
          fb.outer.geometry.dispose();
          outerMat.dispose();
          fireballs.splice(i, 1);
        }
      }

      // Update brief cyan-white electric arc flashes on metallic drone hits
      for (let i = electricArcs.length - 1; i >= 0; i--) {
        const arc = electricArcs[i]!;
        arc.life -= dt;
        const ratio = Math.max(0, arc.life / arc.maxLife);
        arc.mesh.scale.setScalar(1 + (1 - ratio) * 1.3);
        arc.mesh.rotation.y += 18 * dt;
        (arc.mesh.material as THREE.MeshBasicMaterial).opacity = ratio;
        arc.light.intensity = ratio * 6.5;
        if (arc.life <= 0) {
          scene.remove(arc.mesh, arc.light);
          arc.mesh.geometry.dispose();
          (arc.mesh.material as THREE.Material).dispose();
          electricArcs.splice(i, 1);
        }
      }

      // Update expanding plasma shockwave rings
      for (let i = rings.length - 1; i >= 0; i--) {
        const r = rings[i]!;
        r.life -= dt;
        r.mesh.scale.addScalar(r.growSpeed * dt);
        (r.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, r.life / r.maxLife);
        if (r.life <= 0) {
          scene.remove(r.mesh);
          r.mesh.geometry.dispose();
          (r.mesh.material as THREE.Material).dispose();
          rings.splice(i, 1);
        }
      }

      // Update Jolt-inspired rigid-body tumbling debris & ejected energy cells
      for (let i = debris.length - 1; i >= 0; i--) {
        const body = debris[i]!;
        if (!stepRigidDebrisBody(body, dt)) {
          scene.remove(body.mesh);
          body.mesh.geometry.dispose();
          (body.mesh.material as THREE.Material).dispose();
          debris.splice(i, 1);
        }
      }

      // Update rising smoke / barrel vapor puffs
      for (let i = smokes.length - 1; i >= 0; i--) {
        const sm = smokes[i]!;
        sm.life -= dt;
        sm.sprite.position.addScaledVector(sm.vel, dt);
        sm.sprite.scale.addScalar(sm.growSpeed * dt);
        (sm.sprite.material as THREE.SpriteMaterial).opacity = Math.max(
          0,
          (sm.life / sm.maxLife) * 0.52,
        );
        if (sm.life <= 0) {
          scene.remove(sm.sprite);
          (sm.sprite.material as THREE.Material).dispose();
          smokes.splice(i, 1);
        }
      }

      // Sync & animate photorealistic mechanical 3D Quadcopter & Boss Drones!
      const liveDroneIds = new Set(s.drones.filter((d) => !d.eliminated).map((d) => d.id));
      for (const [id, bundle] of droneBundles.entries()) {
        if (!liveDroneIds.has(id)) {
          worldGroup.remove(bundle.root);
          droneBundles.delete(id);
          droneOrbitAngles.delete(id);
        }
      }

      smokeEmitAccum += dt;
      const emitDamageSmoke = smokeEmitAccum > 0.22;
      if (emitDamageSmoke) smokeEmitAccum = 0;

      for (const drone of s.drones) {
        if (drone.eliminated) continue;
        let bundle = droneBundles.get(drone.id);
        if (!bundle) {
          bundle = buildPhotorealDrone(drone.kind, tex);
          worldGroup.add(bundle.root);
          droneBundles.set(drone.id, bundle);
          droneOrbitAngles.set(drone.id, drone.orbitAngle);
        }

        const isStunned = drone.stunnedUntilTs > nowMs;
        // Advance orbital flight smoothly at 60 FPS inside Three.js (zero React 10-Hz ticker!)
        const nextOrbitAngle =
          (droneOrbitAngles.get(drone.id) ?? drone.orbitAngle) +
          (isStunned ? 0 : drone.orbitSpeed * dt);
        droneOrbitAngles.set(drone.id, nextOrbitAngle);
        const nav = computeDroneNavFlight({
          playerPos: s.player.position,
          orbitAngle: nextOrbitAngle,
          orbitRadius: drone.orbitRadius,
          orbitSpeed: isStunned ? 0 : drone.orbitSpeed,
          baseHeightY: drone.heightY,
          elapsed,
          coverVolumes: s.map.coverVolumes,
          isBoss: drone.kind === 'boss',
        });

        bundle.root.position.copy(nav.position);
        bundle.root.lookAt(camera.position.x, nav.position.y, camera.position.z);
        bundle.chassisTiltGroup.rotation.z = nav.bankRoll;
        bundle.chassisTiltGroup.rotation.x = nav.pitchTilt;

        // High-RPM spinning motion-blur rotor discs + physical carbon blades
        const rpm = isStunned ? 5 : 36;
        for (const disc of bundle.rotorDiscs) {
          disc.rotation.z += rpm * dt;
        }
        for (const blade of bundle.rotorBlades) {
          blade.rotation.y += rpm * 1.3 * dt;
        }

        // Aviation strobe LED pulse & ion thruster flicker
        bundle.navLedMat.color.setHex(Math.sin(elapsed * 9 + drone.orbitAngle) > 0.35 ? 0x10d990 : 0x064e3b);
        for (const cone of bundle.thrusterCones) {
          cone.scale.y = 0.85 + Math.sin(elapsed * 24) * 0.22;
        }

        bundle.shieldDome.visible = drone.shield > 0;
        if (drone.shield > 0) {
          bundle.shieldDome.rotation.y += 0.65 * dt;
        }

        // Optical Gimbal Scanner telegraph: cyan/violet idle -> yellow stunned -> bright crimson attack lock!
        const eyeColor = isStunned
          ? 0xfacc15
          : drone.attackCharge > 0.62
            ? 0xff1e42
            : drone.kind === 'boss'
              ? 0xff2a55
              : drone.kind === 'interceptor'
                ? 0xa855f7
                : 0x00e5ff;
        bundle.eyeMat.color.setHex(eyeColor);
        bundle.eyeMat.emissive.setHex(eyeColor);
        bundle.eyeMat.emissiveIntensity = drone.attackCharge > 0.62 ? 3.2 : 2.1;

        // Damaged drone (< 40% HP) emits escalating dark charcoal smoke + sparks when critical!
        const hpRatio = drone.hp / Math.max(1, drone.maxHp);
        if (emitDamageSmoke && hpRatio < 0.4) {
          const damageSeverity = (0.4 - hpRatio) / 0.4;
          tmpSmokePos.set(nav.position.x, nav.position.y + 0.14, nav.position.z);
          spawnSmokePuff(
            tmpSmokePos,
            0x1e293b,
            (drone.kind === 'boss' ? 0.58 : 0.32) * (0.85 + damageSeverity * 0.65),
            0.95 + damageSeverity * 0.35,
          );
          if (hpRatio < 0.22) {
            spawnPhysicalDebris(nav.position, 0xff9e00, 3, false);
          }
        }
      }

      // STRICT MANUAL CROSSHAIR RAYCAST (~15 Hz) — zero auto-aim, zero AR virtual boxed dolls!
      // Bounding-sphere pre-reject skips full triangle-mesh raycasting on off-axis drones.
      if (s.onAimChange && nowMs - lastAimEmit > 65) {
        lastAimEmit = nowMs;
        camera.updateMatrixWorld(true);
        centerRaycaster.setFromCamera(centerNdc, camera);

        let bestAim: AimedTargetReadout | null = null;
        let closestDist = Infinity;
        let bestDronePoint: THREE.Vector3 | null = null;

        for (const d of s.drones) {
          if (d.eliminated) continue;
          const bundle = droneBundles.get(d.id);
          if (!bundle) continue;
          bundle.root.updateMatrixWorld(true);
          bundle.root.getWorldPosition(tmpDroneCenter);
          tmpDroneSphere.set(tmpDroneCenter, d.kind === 'boss' ? 1.55 : 0.96);
          // Cheap bounding-sphere pre-reject eliminates 99% of mesh triangle tests
          if (!centerRaycaster.ray.intersectsSphere(tmpDroneSphere)) continue;

          const hits = centerRaycaster.intersectObject(bundle.chassisTiltGroup, true);
          const validHit = hits.find((h) => {
            if (!h.object.visible) return false;
            if (h.object === bundle.shieldDome && !bundle.shieldDome.visible) return false;
            if (bundle.rotorDiscs.includes(h.object)) return false;
            return true;
          });

          let hitDist: number | null = null;
          let hitPt: THREE.Vector3 | null = null;
          if (validHit) {
            hitDist = validHit.distance;
            hitPt = validHit.point.clone();
          } else {
            tmpDroneSphere.radius = d.kind === 'boss' ? 1.15 : 0.72;
            const sphereHit = centerRaycaster.ray.intersectSphere(tmpDroneSphere, tmpSphereHit);
            if (sphereHit) {
              hitDist = camera.position.distanceTo(sphereHit);
              hitPt = sphereHit.clone();
            }
          }

          if (hitDist !== null && hitPt && hitDist < closestDist) {
            closestDist = hitDist;
            bestDronePoint = hitPt;
            bestAim = {
              id: d.id,
              kind: d.kind === 'boss' ? 'boss' : 'drone',
              hitZone: 'body',
              displayName: d.name,
              team: 'drone',
              hp: d.hp,
              maxHp: d.maxHp,
              shield: d.shield,
              maxShield: d.maxShield,
              distanceMeters: Math.round(hitDist),
              hitWorldPos: { x: hitPt.x, y: hitPt.y, z: hitPt.z },
            };
          }
        }

        lastDroneHitPoint = bestDronePoint;
        // Only trigger React state update when the aimed target or HP/shield actually changes
        const aimKey = bestAim
          ? `${bestAim.id}:${bestAim.hitZone}:${bestAim.hp}:${bestAim.shield}`
          : '';
        if (aimKey !== lastEmittedAimKey) {
          lastEmittedAimKey = aimKey;
          s.onAimChange(bestAim, []);
        }
      }

      renderer!.render(scene, camera);
    };

    rafId = requestAnimationFrame(animate);

    const onResize = () => {
      if (!container || !renderer) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / Math.max(1, h);
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
      ballistics.dispose(scene);
      for (const r of rings) {
        scene.remove(r.mesh);
        r.mesh.geometry.dispose();
        (r.mesh.material as THREE.Material).dispose();
      }
      for (const d of debris) {
        scene.remove(d.mesh);
        d.mesh.geometry.dispose();
        (d.mesh.material as THREE.Material).dispose();
      }
      for (const sm of smokes) {
        scene.remove(sm.sprite);
        (sm.sprite.material as THREE.Material).dispose();
      }
      for (const fb of fireballs) {
        scene.remove(fb.core, fb.outer, fb.light);
        fb.core.geometry.dispose();
        (fb.core.material as THREE.Material).dispose();
        fb.outer.geometry.dispose();
        (fb.outer.material as THREE.Material).dispose();
      }
      for (const arc of electricArcs) {
        scene.remove(arc.mesh, arc.light);
        arc.mesh.geometry.dispose();
        (arc.mesh.material as THREE.Material).dispose();
      }
      tabletopGroup.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry?.dispose();
        }
      });
      droneBundles.clear();
      droneOrbitAngles.clear();
      envMap.dispose();
      skyTex.dispose();
      moteGeo.dispose();
      moteMat.dispose();
      renderer?.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map.id]);

  return (
    <div className="relative h-full w-full overflow-hidden">
      <div ref={containerRef} className="h-full w-full" />
      {!webglReady && (
        <div
          className="absolute inset-0 flex flex-col items-center justify-center bg-[#06101C]/85 p-4 text-center"
          data-testid="tabletop-2d-fallback"
        >
          <div className="font-display text-xs font-bold uppercase tracking-widest text-cyan-300">
            ShootAR Tactical View ({renderMode.replace('_', ' ')})
          </div>
          <div className="mt-1 text-xs text-slate-300">
            Active Weapon: <strong className="text-white">{player.activeWeapon}</strong>
            {peerPlayers.length > 0 ? (
              <>
                {' · '}Opponent:{' '}
                <strong className="text-amber-300">
                  {peerPlayers[0]!.displayName} ({peerPlayers[0]!.hp} HP)
                </strong>
              </>
            ) : (
              <>
                {' · '}Active Drones:{' '}
                <strong className="text-cyan-200">{drones.filter((d) => !d.eliminated).length}</strong>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
