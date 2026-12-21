# Product Requirements Document (PRD) — Light Wars WebAR

**Version:** 1.0  
**Date:** December 20, 2026  
**Target Platform:** Mobile-First Progressive Web App (Android Chrome WebXR + iOS Safari Camera/IMU Fallback) with Desktop Simulator Mode  
**Reference Benchmark:** *Light Wars AR: Laser Tag Party* (Sunbird Creative Labs LLC, Season 1 / v8.0.4, Dec 2026)

---

## 1. Executive Summary & Product Vision

**Light Wars WebAR** brings smartphone laser-tag FPS combat directly to the mobile browser with zero app-store install friction and zero external hardware (no VR headsets, vests, or toy guns). Players open a URL, grant camera and motion permissions, and immediately turn any private room or enclosed yard into an augmented reality arena—fighting escalating waves of AR drones in Solo mode or battling friends in 2–4 player Free-for-All and 3v3 Team matches via 4-letter room codes.

### Why a Web App?
- **Instant Party Onboarding:** Native Light Wars AR requires a 416–545 MB download (Android 14+ / iOS 18.0+) and ~1.8 GB free storage. A WebAR client lets friends join a 4-letter room code in seconds via a shared link or QR code.
- **Cross-Platform Reach:** Combines native **WebXR `immersive-ar`** on Android Chrome (hit-testing, depth occlusion, plane detection, lighting estimation) with a **camera-passthrough + IMU + MediaPipe/SLAM fallback** on iOS Safari.
- **Zero-Install Armory Preview:** Supports instant "Try in AR" weapon previews via WebXR on Android and native AR Quick Look (`.usdz`) on iOS.

---

## 2. Target Audience & Safety Policy

- **Primary Audience:** Adults (18+) playing casual party laser tag in private living rooms, basements, or enclosed private backyards, plus solo mobile FPS players seeking quick 5–15 minute wave-survival sessions.
- **Mandatory Safety Guardrails (Matching v8.0.2+ Standards):**
  - Pre-match **18+ and Private-Space Agreement** (explicitly prohibits play in public spaces).
  - Pre-camera **Clear-Space Prompt** reminding players to look around and keep play areas clear of obstacles.
  - **SAFETY Settings Panel:** Independent toggles to **disable haptics** (`navigator.vibrate`) and **hide bright flashes** (muzzle flashes, flashbang whiteout, high-contrast hit strobes) for photosensitivity and comfort.

---

## 3. Core Game Modes & Feature Requirements

### 3.1 Solo Mode (Wave Survival)
- **Wave Cap & Scaling:** 100 core waves with L-Bucks drops on kills through Wave 100, followed by endless **Overcharge** waves for leaderboard chasing. Drones spawn in pairs starting at Wave 2.
- **Enemy Roster:** 5 core Season 1 drone archetypes (**Scout, Assault, Striker, Bulwark, Hunter**), with an optional modular **Destructible Robot** subsystem (inspired by v7.0.8–v7.0.9) enabled via `three-mesh-bvh` per-part hitboxes.
- **11 Randomized Bosses:** Every Solo run shuffles all 11 bosses between Waves 5 and 50 (**Warden, Barrage, Hydra, Twins, Shade, Hoarder, Vulture, Camper, Cutlass, Boomer**, and **Grenadier / Halo**—note community wiki naming discrepancy between `lightwarar.com` and `lightwarsar.wiki`).
- **7 Boss-Core Perks:** Defeating a boss lets the player choose a Boss Core: `PATCH`, `SHOCK`, `EYE`, `HELPER`, `PIERCE`, `SHRAPNEL`, or `SUPPLY DROP`.
- **Visor Shield & Pickups:** A rechargeable **visor shield** recovers behind cover (or after avoiding incoming fire); defeated enemies drop **L-Bucks**, **health kits**, and **salvage** collected by moving closer or aiming/tapping in fallback mode.

### 3.2 Multiplayer Modes (PvP)
- **Free-for-All (FFA):** 2–4 players, last player standing wins.
- **Teams:** Up to 6 players (3v3 squads).
- **Room-Code Lobbies:** 4-letter room codes (e.g., `K7XM`) with shareable URL/QR code. Replaces native LAN/BLE discovery (which browsers restrict) with instant WebSocket room join.
- **Even Footing Toggle:** Lobby setting (off by default) that locks all players to factory base weapon stats so Gunsmith upgrades do not create pay-to-win or progression imbalances in casual friend matches.

### 3.3 Weapons, Gunsmith & Combat Feel
- **23-Weapon Roster:** Full Season 1 arsenal across 7 classes (Pistols, SMGs, Rifles, DMR, Sniper, Shotguns, LMG, Launcher) starting with free **Viper** and **Onyx**. Base player HP = `500`, with no distance-dropoff stat.
- **Dual-Carry Loadout:** Carry a Primary and Secondary weapon with one-tap swap.
- **9-Slot Gunsmith:** `optic`, `muzzle`, `barrel`, `handguard`, `underbarrel grip`, `tactical`, `magazine`, `stock/grip`, `action`. Attachments unlock once across compatible guns (15–120 L-Bucks) with strictly positive upgrades (no negative stat penalties).
- **Tactical Throwables & Gear:** **Frag grenades**, **flashbangs**, and **smoke grenades** (effective in both PvP and Solo against drones), plus **REGEN** gear for faster health recovery.
- **Gunplay Polish:** Per-weapon recoil kick/climb curves, 3X/4X optics & Datascope zoom physics, per-gun colored tracers, **auto-refill magazines** when running dry, and Armory **"Try in AR"** preview.

### 3.4 Progression & Economy
- **Soft Currency (`L-Bucks`):** Earned via Solo kills (Waves 1–100), boss clears, and PvP matches.
- **Battle Pass (`Shaka Pass`):** 50-tier progression track with Free and Elite lanes (unlocks Classified **Caracal** rifle at Elite Tier 50).
- **Supply Drops & Daily Spin:** Earned via rank-ups, daily login, and Solo `SUPPLY DROP` boss cores, displaying transparent drop odds (e.g., 2% Legendary weapon chance, 60-drop pity counter).

---

## 4. WebAR Platform Parity Matrix (December 2026)

| Feature | Android Chrome (ARCore WebXR) | iOS Safari (iPhone / iPad) | Desktop Browser (Dev / Spectator) |
| :--- | :--- | :--- | :--- |
| **AR Camera Feed** | Native WebXR `immersive-ar` | `getUserMedia` rear camera + WebGL overlay | Virtual 3D arena backdrop |
| **6DoF World Tracking** | Native WebXR Hit-Test & Anchors | 3DoF `DeviceOrientationEvent` + optional `8thwall.org` SLAM binary | Mouse-look + WASD |
| **Real-World Occlusion** | WebXR Depth Sensing API | Optional MediaPipe person segmentation mask | N/A (virtual cover meshes) |
| **Floor / Plane Detection** | WebXR Plane Detection (Chrome 147+) | Assumed eye-height floor plane (`~1.5m`) via pitch angle | Flat ground grid |
| **Lighting Estimation** | WebXR `LightProbe` | Procedural IBL environment map | Procedural IBL |
| **PvP Hit Detection** | MediaPipe Pose Landmarker + Server Auth | MediaPipe Pose Landmarker + Server Auth | Virtual player avatars |
| **Armory "Try in AR"** | WebXR `immersive-ar` / `<model-viewer>` | Native iOS AR Quick Look (`.usdz`) | Interactive 3D Orbit View |

---

## 5. Non-Functional Requirements & Performance Budgets

- **Frame Rate:** Locked `60 FPS` on mid-tier 2024–2026 phones (`DPR <= 1.5`, `< 80` draw calls, `< 120k` active triangles).
- **Bundle Size:** Initial shell `< 3 MB` gzipped; lazy-load weapon `.glb` (Draco + KTX2 compressed) and MediaPipe WASM models on demand.
- **ML Inference Budget:** Run MediaPipe Pose Landmarker asynchronously in `LIVE_STREAM` mode at `15–20 Hz` on a downscaled `320×240` offscreen canvas so rendering never stalls.
- **Network Latency:** `< 80 ms` round-trip target for room-code hit validation via Colyseus 0.18 WebSockets (with optional WebRTC DataChannel upgrade).
- **Thermal & Battery:** Dynamic resolution scaling if frame time exceeds `18 ms` for 3 consecutive seconds; soft particles disabled on mobile GPU profiles.

---

## 6. Phased Delivery Roadmap

1. **Phase 1 — Playable Solo WebAR Vertical Slice (Weeks 1–3):** Dual-track AR camera/WebXR bootstrap, 3 starter weapons (`Viper`, `Hornet`, `Squall`), procedural SFX (`plinkfx`/`ZzFX`), 3 drone types, waves 1–10, and 1 boss (`Warden`) with visor shield + SAFETY settings.
2. **Phase 2 — Full Solo Content & Gunsmith (Weeks 4–6):** All 23 weapons, 9-slot Gunsmith, throwables (frag/flash/smoke), all 5 drone archetypes, 11 bosses, 7 boss-core perks, L-Bucks economy, and "Try in AR" preview.
3. **Phase 3 — Authoritative PvP Multiplayer (Weeks 7–9):** Colyseus 0.18 backend, 4-letter room codes, FFA (2–4) and Teams (3v3), Even Footing toggle, MediaPipe Pose Landmarker torso/head hit detection + team color/marker disambiguation.
4. **Phase 4 — Polish, Progression & Launch (Weeks 10–12):** Shaka Pass 50-tier track, Supply Drops with pity tracker, `three.quarks` mobile VFX, WebXR depth occlusion (`enva-xr` pattern), automated canvas QA, and PWA deployment.
