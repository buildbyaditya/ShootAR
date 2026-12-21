# Technical Architecture — Light Wars WebAR

**Version:** 1.0  
**Date:** December 20, 2026  

---

## 1. Recommended 2026 Tech Stack

| Layer | Selected Library / Tool | License | Rationale |
| :--- | :--- | :--- | :--- |
| **Build & Language** | Vite + TypeScript (Strict) | MIT | Instant HMR, ES module tree-shaking, HTTPS dev proxy |
| **3D Renderer** | `three` (`mrdoob/three.js` r186+) | MIT | Industry-standard WebGL2/WebGPU + native WebXR `immersive-ar` |
| **WebAR Tracking** | WebXR Device API (Android) + `getUserMedia` / `DeviceOrientationEvent` + optional `8thwall.org` SLAM (iOS) | W3C / Free | Maximizes Android native AR fidelity while guaranteeing iOS Safari playability |
| **PvP Vision Hitbox** | `@mediapipe/tasks-vision` (`google-ai-edge/mediapipe`) | Apache-2.0 | On-device real-time Pose Landmarker in `LIVE_STREAM` mode |
| **Hitscan & Weakpoints** | `three-mesh-bvh` (`gkjohnson/three-mesh-bvh`) | MIT | Casts 500+ rays vs 80k triangles at 60 FPS; ideal for eye crits & shootable parts |
| **Rigid-Body Physics** | `dimforge/rapier` (TS WASM bindings) or `pmndrs/cannon-es` | Apache-2.0 / MIT | Grenade arcs, debris, pickups *(Note: `rapier.js` repo archived Jul 2026; use `dimforge/rapier`)* |
| **Enemy AI & Steering** | `yuka` (`Mugen87/yuka`) | MIT | Flocking, pursue/evade steering, and Boss finite-state machines |
| **VFX & Shaders** | `three.quarks` (`target: 'mobile'`) + `THREE-CustomShaderMaterial` | MIT | GPU-batched muzzle flashes, tracers, explosions, and holographic shields |
| **Audio & Spatial SFX** | `maximilianfeix/plinkfx` + `KilledByAPixel/ZzFX` + `goldfire/howler.js` (`howler.spatial`) | CC0 / MIT | Zero-latency CC0 laser SFX, iOS audio unlock, 3D positional audio *(Note: `resonance-audio` archived Apr 2026)* |
| **Multiplayer Backend** | `colyseus` 0.18 (`colyseus/colyseus`) | MIT | Authoritative rooms, 4-letter room codes, binary delta state sync, reconnects |

---

## 2. Client Runtime Loop & Threading Model

To sustain **60 FPS** without thermal throttling on mobile devices:

1. **Main Render Loop (`requestAnimationFrame` / `renderer.setAnimationLoop`):**
   - Fixed physics/AI accumulator (`dt = 1/60s`, clamped max `0.05s`).
   - Update AR pose (`WebXR` camera matrix OR smoothed `DeviceOrientationEvent` quaternion).
   - Update `WeaponSystem` spring recoil, tracer beams, `three.quarks` particle batch, and `yuka` drone entities.
   - Render Three.js scene with `DPR = Math.min(window.devicePixelRatio, 1.5)`.
2. **Async Vision Cadence (`15–20 Hz`):**
   - Sample live video frame to `320×240` offscreen canvas.
   - Invoke MediaPipe `PoseLandmarker.detectForVideo()` only when previous inference frame has resolved (prevents frame-queue buildup).
3. **Network Tick (`20 Hz`):**
   - Send compact input/shot packets to Colyseus room; interpolate remote score/HP/status updates via `@colyseus/schema`.

---

## 3. Authoritative Colyseus 0.18 Room Schema (Conceptual)

```ts
// Server-side authoritative room state (Colyseus 0.18)
export class PlayerState extends Schema {
  @type("string") id: string = "";
  @type("string") name: string = "";
  @type("string") team: string = "none"; // "cyan" | "crimson" | "none"
  @type("number") hp: number = 500;
  @type("number") shield: number = 100;
  @type("string") activeWeaponId: string = "viper";
  @type("number") kills: number = 0;
  @type("boolean") alive: boolean = true;
}

export class MatchRoomState extends Schema {
  @type("string") roomCode: string = ""; // 4-letter uppercase code
  @type("string") mode: string = "ffa";  // "ffa" | "teams"
  @type("boolean") evenFooting: boolean = false;
  @type("string") phase: string = "lobby"; // "lobby" | "countdown" | "active" | "ended"
  @type({ map: PlayerState }) players = new MapSchema<PlayerState>();
}
```

---

## 4. Asset Pipeline & Optimization Rules

- **3D Models (`.glb`):** Optimize all weapons, attachments, and drones with `gltf-transform` (Draco geometry compression + KTX2/BasisU textures, max `1024×1024` texture atlas per asset).
- **Audio:** Pre-bake or synthesize laser/reload/hitmarker SFX with `plinkfx` / `ZzFX` to avoid multi-megabyte WAV downloads; unlock `AudioContext` on the first user tap ("Enter AR Arena").
- **WebXR Occlusion:** On Android Chrome devices supporting `depth-sensing`, inject depth-buffer comparison into Three.js materials following the `tentone/enva-xr` `AugmentedMaterial` pattern so drones hide cleanly behind real couches and walls.
- **Deployment:** Host the static client on a global HTTPS CDN (Cloudflare Pages / Vercel) and the Colyseus 0.18 Node.js server behind WSS TLS.
