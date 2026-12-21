import * as THREE from 'three';
import { startARSession } from './ar/arSession';
import { WeaponSystem } from './combat/weaponSystem';
import { SoundEngine } from './audio/soundEngine';

const canvas = document.getElementById('ar-canvas') as HTMLCanvasElement;
const videoEl = document.getElementById('camera-feed') as HTMLVideoElement;
const startGate = document.getElementById('start-gate') as HTMLElement;
const hudEl = document.getElementById('hud') as HTMLElement;
const modeStatus = document.getElementById('mode-status') as HTMLElement;
const btnStart = document.getElementById('btn-start') as HTMLButtonElement;
const btnFire = document.getElementById('btn-fire') as HTMLButtonElement;
const btnSwap = document.getElementById('btn-swap') as HTMLButtonElement;
const btnAds = document.getElementById('btn-ads') as HTMLButtonElement;
const ammoVal = document.getElementById('ammo-val') as HTMLElement;
const scoreVal = document.getElementById('score-val') as HTMLElement;

const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
renderer.setSize(window.innerWidth, window.innerHeight);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.05, 60);
scene.add(new THREE.HemisphereLight(0x88eeff, 0x1e293b, 1.4));

// Spawn a sample floating Scout Drone target in front of the player
const drones: THREE.Mesh[] = [];
const droneGeo = new THREE.OctahedronGeometry(0.28, 1);
const droneMat = new THREE.MeshStandardMaterial({ color: 0xff2a4b, emissive: 0x660015, metalness: 0.5, roughness: 0.25 });

function spawnDrone(angleRad: number, distance = 3.5): void {
  const mesh = new THREE.Mesh(droneGeo, droneMat.clone());
  mesh.position.set(Math.sin(angleRad) * distance, 0.2 + (Math.random() - 0.5) * 0.8, -Math.cos(angleRad) * distance);
  mesh.userData = { hp: 75, baseAngle: angleRad, distance };
  scene.add(mesh);
  drones.push(mesh);
}
spawnDrone(0);
spawnDrone(0.6, 4.0);

const weapons = new WeaponSystem();
const raycaster = new THREE.Raycaster();
let sound: SoundEngine | null = null;
let score = 0;
let isAds = false;

function updateHud(): void {
  ammoVal.textContent = `${weapons.currentAmmo} / ${weapons.active.mag}`;
  btnSwap.textContent = `SWAP: ${weapons.active.name.toUpperCase()}`;
  scoreVal.textContent = String(score);
}

// Detect AR capability upfront
(async () => {
  const hasWebXR = Boolean(navigator.xr && (await navigator.xr.isSessionSupported('immersive-ar').catch(() => false)));
  modeStatus.textContent = hasWebXR
    ? 'WebXR immersive-ar detected (Android ARCore)'
    : 'Camera + Gyroscope AR fallback ready (iOS / Desktop)';
})();

btnStart.addEventListener('click', async () => {
  const hideBrightFlashes = (document.getElementById('opt-hide-flashes') as HTMLInputElement).checked;
  const disableHaptics = (document.getElementById('opt-no-haptics') as HTMLInputElement).checked;
  sound = new SoundEngine({ hideBrightFlashes, disableHaptics });
  sound.unlock();

  await startARSession(renderer, camera, videoEl, hudEl);
  startGate.style.display = 'none';
  hudEl.style.display = 'block';
  updateHud();
});

btnSwap.addEventListener('click', () => {
  weapons.swap();
  updateHud();
});

btnAds.addEventListener('click', () => {
  isAds = !isAds;
  camera.fov = isAds ? 35 : 70;
  camera.updateProjectionMatrix();
});

btnFire.addEventListener('pointerdown', () => {
  if (!weapons.fire(performance.now(), updateHud)) return;
  sound?.playLaser();
  updateHud();

  raycaster.setFromCamera(new THREE.Vector2(0, 0), camera);
  const hits = raycaster.intersectObjects(drones, false);
  if (hits.length > 0) {
    const target = hits[0].object as THREE.Mesh;
    target.userData.hp -= weapons.active.damage;
    sound?.playHit(target.userData.hp <= 0);
    if (target.userData.hp <= 0) {
      scene.remove(target);
      drones.splice(drones.indexOf(target), 1);
      score += 100;
      spawnDrone((Math.random() - 0.5) * Math.PI, 3.0 + Math.random() * 2.0);
      updateHud();
    }
  }
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

let prevTime = performance.now();
renderer.setAnimationLoop((now) => {
  const dt = Math.min((now - prevTime) / 1000, 0.05);
  prevTime = now;
  weapons.update(dt);

  for (const d of drones) {
    d.rotation.y += dt * 1.4;
    d.position.y += Math.sin(now * 0.003 + d.userData.baseAngle) * dt * 0.3;
  }
  renderer.render(scene, camera);
});
