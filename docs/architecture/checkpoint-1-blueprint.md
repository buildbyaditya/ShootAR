# Wolves vs Eagles: Wildlands AR — Master Blueprint & Checkpoint 1 Review

> **Status:** Checkpoint 1 (Foundation) implemented, typechecked, built, and tested. Halted pending review before Checkpoint 2.

## 1. Monorepo Folder Structure

```text
ShootAR/
├── package.json                                # npm workspaces root
├── tsconfig.base.json                          # strict shared TS config
├── docker-compose.yml                          # PostgreSQL 16 + Redis 7
├── .env.example                                # HTTPS/WSS, secrets, DB/Redis config
├── docs/architecture/checkpoint-1-blueprint.md
├── packages/shared/                            # @wve/shared (types, constants, Zod schemas)
│   └── src/
│       ├── constants.ts                        # Teams, 5 weapons, HP/shield, loot, modes, safety items
│       ├── schemas/auth.ts                     # Session, non-photo avatar, safety consent
│       ├── schemas/settings.ts                 # Controls, gyro, accessibility, reticle, aim-assist
│       ├── schemas/arena.ts                    # Arena, CoverVolume (box/cylinder/barrier), BoundaryPolygon
│       ├── schemas/room.ts                     # Private online rooms, signed invites, passcodes
│       └── schemas/events.ts                   # Client intents & authoritative server events
├── apps/server/                                # @wve/server (Fastify 5 + PG + Redis + Socket.IO in CP4)
│   ├── migrations/001_initial_schema.sql       # Full PostgreSQL DDL
│   └── src/
│       ├── app.ts / index.ts / config.ts       # 64KB body cap, HTTPS guard, security headers, rate limit
│       ├── security/tokens.ts & authGuard.ts   # HMAC-SHA256 session/invite tokens, scrypt passcodes
│       ├── security/rateLimit.ts               # Redis / memory sliding-window limiter
│       ├── store/{types,memory,postgres,redis}.ts
│       └── routes/{health,auth,settings,rooms}.ts
└── apps/client/                                # @wve/client (React 19 + Vite 6 + Tailwind 4 + PWA)
    ├── public/icons/{app-icon,maskable-icon}.svg
    └── src/
        ├── index.css                           # Outdoor-readable AR sport design tokens & a11y themes
        ├── lib/api.ts                          # Typed API client
        ├── store/{useAuthStore,useSettingsStore,useSafetyStore,useRoomStore}.ts
        ├── components/icons/{TeamBadges,Avatars}.tsx
        ├── components/ui/{Button,Card,Toggle,Slider,SafetyControlBar}.tsx
        ├── components/layout/{AppShell,ReticlePreview}.tsx
        └── screens/{WelcomeSafety,AuthProfile,Home,CreateRoom,JoinInvite,Settings}Screen.tsx
```

## 2. Selected Libraries (Across Full Roadmap)

| Layer | Checkpoint 1 (Installed) | Upcoming Checkpoints (CP2–CP9) |
|---|---|---|
| Frontend UI & State | React 19, TypeScript 5.8, Vite 6, Tailwind CSS v4, Zustand 5, `lucide-react`, `vite-plugin-pwa` | React Three Fiber / Three.js (`three`, `@react-three/fiber`, `@react-three/drei`) for CP2 |
| Local AR & On-Device CV | — | WebXR Device API (feature-detected), `getUserMedia` rear camera, MediaPipe Tasks Vision (`@mediapipe/tasks-vision`) in Web Worker, QR/AprilTag JS/WASM decoder in Worker (CP3/CP6) |
| Backend Core | Node.js 24, Fastify 5, `@fastify/cors`, Zod 3, `pg`, `ioredis` | Socket.IO (`socket.io` + `@socket.io/redis-adapter`) in CP4; server ray-vs-cover intersection engine in CP5 |
| Testing | Vitest 3, Testing Library React, jsdom, Fastify `.inject()` | Playwright E2E + tabletop multi-client sim harness in CP4/CP5 |

## 3. Data Model Summary

Core persistent and realtime entities (all camera data excluded by architecture):
- **Account & Profile**: `id`, `displayName`, `avatarId` (non-photo vector enum), `preferredTeam`, `safetyVersion`, `safetyAcceptedAt`.
- **PlayerSettings**: `sensitivity`, `gyroEnabled`, `gyroScale`, `handedness`, `hapticsEnabled`, `audioMasterVolume`, `audioSfxVolume`, `audioUiVolume`, `reducedMotion`, `highContrast`, `colorBlindMode`, `reticleSize`, `reticleStyle`, `aimAssistStrength`, `showIconBadgesAlways`.
- **Room (Private Online Lobby)**: `id`, `code`, `roomName`, `hostAccountId`, `mode`, `teamSize`, `matchDurationSec`, `scoreLimit`, `lootDensity`, `missionType`, `coverMode`, `arenaSafeRadiusMeters`, `passcodeHash/Salt`, `state`, `lootSeed`.
- **RoomInvite**: `id`, `roomId`, `nonce`, `expiresAt`, `revokedAt` (backed by HMAC-SHA256 `inv1.*` signed token).
- **Arena & CoverVolume**: `calibrationMarkerId`, `boundaryPolygon`, `coverVolumes[]` (`box | cylinder | barrier`, `position`, `rotation`, `dimensions`, `safetyApproved: true`), `spawnPoints[]`, `lootZones[]`, `objectiveZones[]`.
- **Match, MatchPlayerStats & Leaderboards**: server-owned results (`eliminations`, `assists`, `deaths`, `healing_done`, `objective_score`, `damage_dealt`), weekly/all-time/private group rankings.

## 4. Realtime Event Map

- **Client Intents**: `joinRoom`, `readyUp`, `arenaLayoutUpdated`, `calibrationComplete`, `markerSeen`, `fireIntent`, `reloadIntent`, `swapWeaponIntent`, `pickupIntent`, `useMedkitIntent`, `objectiveInteractIntent`, `pauseMatch`, `leaveMatch`.
- **Server Authoritative Events**: `roomUpdated`, `teamsLocked`, `arenaSynced`, `matchStarted`, `playerStateUpdated`, `lootSpawned`, `reloadStarted`, `reloadCompleted`, `hitConfirmed`, `coverBlocked`, `damageApplied`, `playerEliminated`, `playerRespawned`, `objectiveUpdated`, `scoreUpdated`, `matchPaused`, `matchEnded`.

## 5. AR Fallback Matrix

| Tier | Capabilities | Rendering & Tracking | Cover Placement | Target Use |
|---|---|---|---|---|
| **Tier 1: WebXR Immersive AR** | Android Chrome w/ ARCore (`xr.isSessionSupported('immersive-ar')`) | 6DoF WebXR pose anchored to shared calibration marker + Three.js holograms | Manual host placement (MVP) + optional plane/hit-test suggestions (host confirmed) | Supported modern Android devices |
| **Tier 2: Rear-Camera Overlay (Primary Fallback)** | iOS Safari / Android non-ARCore (`getUserMedia({ video: { facingMode: 'environment' } })` + DeviceOrientation) | Rear-camera `<video>` + 3DoF gyro + shared marker visual re-anchoring + Three.js overlay | Manual host tap-to-place Box/Cylinder/Barrier volumes relative to calibration marker | Universal mobile web (iOS & Android) |
| **Tier 3: Tabletop Simulator** | Desktop browsers (Chrome/Safari/Firefox, no camera/XR) | Top-down & first-person 3D virtual arena with simulated cover, virtual markers, and bystanders | Interactive drag/place cover editor & virtual calibration origin | Multi-client QA, server LOS/cover validation, desktop testing |

## 6. Risk Register

1. **Camera privacy / accidental frame transmission**: Mitigated via strict local-only Worker pipeline, zero upload APIs, and 64 KB Fastify `bodyLimit`.
2. **Misidentifying unknown bystanders**: Mitigated by requiring authenticated match membership + opt-in match-scoped QR/AprilTag token; anonymous person segmentation renders grey "do not target" suppression only.
3. **Physical safety around obstacles/vehicles**: Mitigated by mandatory Safety Briefing, host-confirmed safe venue & boundary polygon, auto-pause on boundary exit, instant global Safety Pause, and explicit no-climbing/no-vehicle-entry rules.
4. **Cross-device AR drift & iOS lack of WebXR**: Mitigated by making rear-camera overlay + manual cover anchors the first-class MVP path, with periodic marker re-anchor and "Signal lost" hitbox hiding below confidence threshold (`0.72`).
5. **Client spoofing / wall shooting**: Mitigated by server-authoritative combat: sequence numbers, rate limits, ammo/cooldown checks, and server ray-vs-`CoverVolume` occlusion checks prior to hit confirmation.

## 7. MVP Scope vs Later Enhancements

- **MVP (Checkpoints 1–8)**: PWA shell, non-photo auth, signed private room invites, accessibility settings, rear-camera overlay + WebXR optional, local CV bystander suppression, shared calibration marker, manual host-placed cover volumes (`box/cylinder/barrier`), tabletop simulator, 5 pulse blasters, broad torso hit region only, 200 HP + 50 shield, Duel 1v1 / Squad Clash / Cover Control / Intel Run / Custom N-v-N, deterministic seeded loot, private/weekly/all-time leaderboards.
- **Later Enhancements (Post-MVP / CP9+)**: Enhanced WebXR depth/mesh auto-suggested cover (still host-confirmed), Last Pack Standing (no-respawn bounded arena mode), advanced procedural audio & compressed glTF LOD packs.
