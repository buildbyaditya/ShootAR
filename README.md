<div align="center">

<img src="apps/client/public/icons/app-icon.svg" alt="ShootAR Logo" width="84" />

# ShootAR

**Mobile-first WebAR multiplayer FPS — play live through your phone camera with zero app install.**

[![Live Demo](https://img.shields.io/badge/LIVE-shootar.pages.dev-FFB800?style=for-the-badge&logo=cloudflarepages&logoColor=06080E)](https://shootar.pages.dev)
[![React 19](https://img.shields.io/badge/React-19-00E5FF?style=for-the-badge&logo=react&logoColor=06080E)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Three.js](https://img.shields.io/badge/Three.js-WebGL-000000?style=for-the-badge&logo=threedotjs&logoColor=white)](https://threejs.org)
[![MediaPipe](https://img.shields.io/badge/MediaPipe-On--Device_CV-10D990?style=for-the-badge&logo=google&logoColor=06080E)](https://ai.google.dev/edge/mediapipe/solutions/guide)
[![Cloudflare Pages](https://img.shields.io/badge/Cloudflare_Pages-D1_%26_KV-F38020?style=for-the-badge&logo=cloudflare&logoColor=white)](https://pages.cloudflare.com)

<br />

<img src="docs/media/shootar-hero-banner.png" alt="ShootAR Mobile Showcase — Home, Live Combat, and QR Room Invite" width="100%" />

[Live App](https://shootar.pages.dev) · [Animations](#-live-mobile-animations) · [Screenshots](#-mobile-screenshot-gallery) · [Features](#-key-features) · [Architecture](#-architecture) · [Quick Start](#-local-development) · [Deploy](#-deployment)

</div>

---

## Overview

**ShootAR** is a browser-based, mobile-first WebAR multiplayer shooter built with **React**, **TypeScript**, **Three.js**, **MediaPipe Tasks Vision**, and **Cloudflare Pages Functions**. Open the link on any phone to drop into solo drone waves, live camera combat, **Free-for-All**, or private **1v1 through 8v8 Team VS** rooms shared via QR code, invite link, or manual room code — no native app download required.

Raw camera frames are processed **strictly on-device** and are never uploaded, stored, or streamed.

---

## 🎬 Live Mobile Animations

Captured directly from [shootar.pages.dev](https://shootar.pages.dev) in a `390×844` mobile viewport.

<table>
  <tr>
    <th align="center">Live 3D Gameplay &amp; Sniper Scope</th>
    <th align="center">Full Mobile App Tour</th>
  </tr>
  <tr>
    <td align="center">
      <img src="docs/media/shootar-mobile-gameplay.gif" alt="ShootAR live mobile 3D gameplay animation" width="280" />
      <br /><sub>Idle breathing, Pulse Rifle bursts, reload animation &amp; Void Sniper 2.6× hold-to-scope firing</sub>
    </td>
    <td align="center">
      <img src="docs/media/shootar-mobile-tour.gif" alt="ShootAR mobile UI tour animation" width="280" />
      <br /><sub>Home → Modes → Create Room → QR Invite → Manage Rooms → Armory → Combat → Scope</sub>
    </td>
  </tr>
</table>

---

## 📱 Mobile Screenshot Gallery

### Core Lobby, Modes & Private Rooms

<table>
  <tr>
    <th align="center">Home / Drop Zone</th>
    <th align="center">Mode Selector</th>
    <th align="center">Create Room (Hit Zones)</th>
    <th align="center">QR Invite Card</th>
  </tr>
  <tr>
    <td align="center"><img src="docs/media/01-home-mobile.png" alt="ShootAR Home screen on mobile" width="195" /></td>
    <td align="center"><img src="docs/media/02-modes-mobile.png" alt="ShootAR Play Modes screen on mobile" width="195" /></td>
    <td align="center"><img src="docs/media/03-create-room-mobile.png" alt="ShootAR Create Room with Headshot + Body and Body Shots Only modes" width="195" /></td>
    <td align="center"><img src="docs/media/04-qr-invite-mobile.png" alt="ShootAR QR Code Invite Card" width="195" /></td>
  </tr>
</table>

### Room Management, Armory, Combat & Settings

<table>
  <tr>
    <th align="center">Manage Rooms</th>
    <th align="center">Armory &amp; Crates</th>
    <th align="center">Pulse Rifle AR Combat</th>
    <th align="center">Void Sniper 2.6× Scope</th>
  </tr>
  <tr>
    <td align="center"><img src="docs/media/05-manage-rooms-mobile.png" alt="ShootAR Manage Rooms screen" width="195" /></td>
    <td align="center"><img src="docs/media/06-armory-mobile.png" alt="ShootAR Armory and Supply Crates screen" width="195" /></td>
    <td align="center"><img src="docs/media/07-gameplay-shooting-mobile.png" alt="ShootAR mobile Pulse Rifle gameplay" width="195" /></td>
    <td align="center"><img src="docs/media/08-gameplay-sniper-mobile.png" alt="ShootAR Void Sniper scope overlay" width="195" /></td>
  </tr>
</table>

<table>
  <tr>
    <th align="center">Live Leaderboards</th>
    <th align="center">Settings &amp; HUD Customizer</th>
  </tr>
  <tr>
    <td align="center"><img src="docs/media/09-leaderboard-mobile.png" alt="ShootAR Leaderboards screen" width="220" /></td>
    <td align="center"><img src="docs/media/10-settings-mobile.png" alt="ShootAR Settings and Customize HUD screen" width="220" /></td>
  </tr>
</table>

---

## ✨ Key Features

- **On-Device MediaPipe Human Detection & Precision Hitboxes**
  - Dual-model `PoseLandmarker` + `FaceDetector` cached same-origin under `apps/client/public/cv/mediapipe/` (`@mediapipe/tasks-vision` WASM).
  - Tight anatomical head ellipse (`pointInHeadCore`, `headMaxShoulderRatio: 0.38`, `headCoreScale: 0.72`, `headPrecisionRadiusPx: 2`) so headshots require accurate crosshair placement.
  - 200-HP target tracking, floating damage numbers, isolated VFX (blood/headshot blast on live human hits vs. sparks/fire explosions on mechanical drones), and a 5-second golden respawn immunity aura.
- **Room Hit-Zone Modes**
  - **Headshot + Body** — built for outdoor / long-distance play (small head ellipse = instant elimination).
  - **Body Shots Only** — built for small indoor spaces (enforced both client- and server-side; head hits convert cleanly to body damage).
- **Scalable Private Multiplayer (`Free-for-All` & `1v1`–`8v8` VS)**
  - Share rooms via **scannable QR code**, **128-bit signed invite link** (`/room/:inviteToken`), or **manual room code** with optional PBKDF2-hashed passcode lock.
  - Transparent session recovery (`401` auto-refresh), read-only lobby polling (`GET /api/rooms/:id`), and zero AI drones injected into private PvP rooms.
  - Server-authoritative simulation for room membership, team capacity, damage, eliminations, win milestones (`Kills`, `Points`, `Headshots`), and leaderboards.
- **Dedicated Host Room Management (`/manage-rooms`)**
  - View all active hosted rooms, **edit settings live** (room name, FFA ↔ VS mode, squad size `1v1`–`8v8` / `2P`–`16P`, map, mission, score goal, duration, hit-zone rule, passcode lock), **lock/unlock teams**, **kick players**, **revoke or regenerate QR invites**, and **delete rooms** with confirmation.
- **Weapons, First-Person Hands & Progression**
  - **8 unlockable base weapons** (Starter Pistol → Photon SMG → Pulse Rifle → Scatter Pulse → AK-47 → SCAR-H → Plasma Marksman → Void Sniper) with **tiered skins**, fingerless 3D first-person hands, per-gun barrel-bore muzzle calibration, hold-to-scope sniper firing, supply crates, and daily drops.
- **Kill Tracking & Escalating Performance Announcer**
  - Monotonic match kill counter (`K <count>`) across live camera humans, drones, and PvP peers (synced cleanly with scoreboard & results screen).
  - Synchronous Web Audio API + Web Speech API callouts inside tap gestures (with stuck-`speaking` recovery):
    `First Blood! Eliminated!` → `Double Kill!` → `Triple Kill!` → `Quadra Kill! Unstoppable!` → `Master on Fire!` → `Monster Kill!` → `Dominating! Rampage!` → `Mega Kill!` → `Legendary!` → `Godlike!`
- **Mobile-First PWA & Fallbacks**
  - Fullscreen `100dvh` layout with `env(safe-area-inset-*)` support, **Liquid Glass** customizable controls (`FIRE`, `RELOAD`, `WEAPON`, `SCOPE`), gyroscope/accelerometer look, `WebXR → Camera Overlay → Tabletop Simulator` fallback order, and offline-ready service worker caching.

---

## 🏗 Architecture

```mermaid
flowchart LR
  subgraph Client["Mobile Browser / PWA (apps/client)"]
    UI["React 19 + Tailwind + Zustand"]
    AR["Three.js 3D Weapons & Hands"]
    CV["MediaPipe Pose + Face (On-Device)"]
    Audio["Web Audio + Kill Announcer"]
  end

  subgraph Edge["Cloudflare Pages Functions (apps/client/functions)"]
    API["/api/auth · /api/rooms · /api/arenas · /api/leaderboards"]
    Crypto["Web Crypto (HMAC-SHA256, PBKDF2, 128-bit Tokens)"]
  end

  subgraph Store["Edge Persistence"]
    D1["Cloudflare D1 (live_state + tables)"]
    KV["Cloudflare KV (ROOMS_KV fallback)"]
  end

  UI --> AR
  UI --> CV
  UI --> Audio
  UI <-->|"HTTPS JSON intents & polling"| API
  API --> Crypto
  API --> D1
  API --> KV
```

### Repository Structure

```text
ShootAR/
├── apps/
│   ├── client/
│   │   ├── functions/           # Cloudflare Pages Functions API (edge backend)
│   │   ├── public/              # Icons, audio, 3D GLB models, local MediaPipe WASM/models
│   │   └── src/
│   │       ├── audio/           # Weapon SFX & KillAnnouncerAudio engine
│   │       ├── components/      # ArenaLoader, LightWarsCanvas3D, Liquid Glass UI, Debug overlay
│   │       ├── engine/          # 3D weapon & fingerless hand rigs, animation system
│   │       ├── hooks/           # Camera stream, gyro/accel, useVisionTracker
│   │       ├── screens/         # Home, Play Modes, Create Room, Join, Lobby, Manage Rooms, Armory, Settings, Leaderboards
│   │       ├── store/           # Zustand persisted stores (auth, room, settings, progression, HUD)
│   │       ├── vfx/             # Blood/spark particle pools & 5s golden immunity aura
│   │       ├── vision/          # VisionTracker, CoordinateMapper, TargetCombatManager
│   │       └── weapons/         # Per-gun nozzle calibration & aim-converging BallisticsEngine
│   └── server/                  # Standalone Node/TypeScript Fastify server mirror
├── packages/
│   └── shared/                  # Zod schemas, constants, weapon stats, deterministic arena map reducer
└── docs/
    └── media/                   # Real mobile screenshots, hero banner & animated GIFs
```

---

## 🧭 App Routes

| Route | Purpose |
| --- | --- |
| `/` | Home / Drop Zone, rank card, quick AR deploy & active room shortcut |
| `/play` | Mode selector (Solo Arena, Shooting, Royale, AR Cam, FFA, 1v1, Squad Clash, Custom) |
| `/create-room` | Host private room (FFA / VS, `1v1`–`8v8`, map, mission, hit-zone rule, passcode) & QR invite card |
| `/manage-rooms` | Host dashboard — edit settings, revoke/regenerate QR invites, lock teams, kick players, delete rooms |
| `/join` | Join via manual room code or pasted invite link |
| `/room/:inviteToken` | Invite resolution, passcode gate, guest sign-in, live team/FFA lobby & host controls |
| `/arena/solo` · `/arena/shooting` · `/arena/battle-royale` · `/arena/ar-camera` | Fullscreen mobile arenas (supports `?tabletop=1` and `?weapon=<id>`) |
| `/loadout` | Armory, supply crates, daily drops, 8 base weapons & tiered skins |
| `/leaderboards` | Global server-authoritative Weekly / All-Time leaderboards |
| `/settings` | Audio, sensitivity, gyro, accessibility, camera quality & HUD layout customizer |
| `/results` | Post-match summary & XP / crate awards |

---

## 🛠 Local Development

**Prerequisites:** Node.js `>= 20`

```bash
# Install workspace dependencies
npm install

# Build shared schemas & engine package
npm run build --workspace=@wve/shared

# Start client dev server
npm run dev:client

# Optional: start standalone Node server
npm run dev:server
```

---

## ✅ Typecheck, Tests & Production Build

```bash
# Typecheck all workspaces
npm run typecheck

# Run tests (shared + client Vitest suites)
npm test --workspace=@wve/shared
npm test --workspace=@wve/client

# Production build
npm run build --workspace=@wve/client
```

Latest verified test snapshot:
- `packages/shared`: **6/6** passing
- `apps/client`: **70/70** passing across 13 suites (`pagesFunctions`, `roomInviteManagement`, `teamMultiplayerScale`, `private1v1AndCombat`, `visionBallisticsAndStreaks`, `opencvManualAimAndModes`, `firstPersonAnimSystem`, `weaponAudioPipeline`, `weaponModelsGlb`, `arenaAndCamera`, `app`, `audio`, `enginePhysicsAndEffect`)

---

## 🚀 Deployment (Cloudflare Pages)

Production is configured via [apps/client/wrangler.jsonc](apps/client/wrangler.jsonc) with `DB` (D1) and `ROOMS_KV` bindings, serving both the Vite PWA frontend and `apps/client/functions/api/*` edge endpoints.

```bash
cd apps/client
npm run build
npx wrangler pages deploy ./dist --project-name=shootar --branch=main
```

Optional environment secrets (set via Cloudflare Pages Dashboard or `wrangler pages secret put`):
- `SESSION_SECRET` — HMAC-SHA256 secret for player session tokens
- `INVITE_SIGNING_SECRET` — HMAC-SHA256 secret for 128-bit signed invite tokens
- `APP_BASE_URL` — canonical public URL (defaults to `https://shootar.pages.dev`)

---

## 🛡 Safety & Privacy

- Raw camera frames stay strictly **on-device** inside the browser and are never uploaded, stored, or streamed.
- No facial recognition or identity tracking — anonymous on-device detection runs locally per viewport only.
- In-match **Safety Pause** keeps the live real-world camera feed visible while pausing combat, with quick access to **Calibrate**, **Hide Bars**, **Switch Camera**, **Stop Camera**, and **Exit Match**.
- HTTPS-only camera access (`getUserMedia`) with automatic fallback to Tabletop Mode when camera/WebXR is unavailable.

---

## 📄 Assets & Credits

Audio licensing and source ownership notes are documented in [docs/AUDIO_LICENSE_LEDGER.md](docs/AUDIO_LICENSE_LEDGER.md).
