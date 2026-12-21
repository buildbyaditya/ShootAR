# Light Wars WebAR — Complete Project Blueprint & Starter Kit

A browser-based WebAR laser-tag FPS inspired by **Light Wars AR: Laser Tag Party** (Sunbird Creative Labs LLC, Season 1 / v8.0.x, Dec 2026). This repository contains the full product specification, technical architecture, game design bible, curated GitHub resource index, AI coding-agent `SKILL.md` modules, structured game data, and a runnable Vite + TypeScript + Three.js WebAR starter app.

## Folder Structure

```text
light-wars-webar/
├── README.md                              # This file
├── docs/
│   ├── prd.md                             # Product Requirements Document (modes, weapons, WebAR parity, safety, milestones)
│   ├── design.md                          # System, UX/HUD & Dual-Track WebAR Design Document
│   ├── game.md                            # Game Design Document (loop, 23 weapons, 9-slot gunsmith, 100 waves, 11 bosses)
│   ├── architecture.md                    # Technical Architecture (Three.js, Rapier, BVH, MediaPipe, Colyseus 0.18)
│   └── github-resources.md                # Verified GitHub Repos (AI Skills, Engines, Animation, Physics, Audio, VFX)
├── skills/                                # Tailored Agent SKILL.md modules + GitHub skill install guide
│   ├── SKILL-INSTALL-GUIDE.md
│   ├── lightwars-webar-core/SKILL.md
│   ├── lightwars-character-ai/SKILL.md
│   ├── lightwars-physics-ballistics/SKILL.md
│   ├── lightwars-spatial-audio/SKILL.md
│   └── lightwars-ar-environment-vfx/SKILL.md
├── data/
│   ├── weapons.json                       # 23-weapon Season 1 roster & 9-slot gunsmith schema
│   └── solo-waves.json                    # 5 drone classes, 11 bosses, & 7 boss-core perks
└── starter-webapp/                        # Runnable Vite + TypeScript + Three.js WebAR starter scaffold
    ├── package.json
    ├── tsconfig.json
    ├── vite.config.ts
    ├── index.html
    └── src/
        ├── main.ts
        ├── ar/arSession.ts
        ├── combat/weaponSystem.ts
        ├── audio/soundEngine.ts
        └── net/roomClient.ts
```

## Quick Start (Starter Web App)

> **HTTPS Required**: `navigator.xr`, `navigator.mediaDevices.getUserMedia`, and `DeviceOrientationEvent.requestPermission()` require a secure context (`https://` or `localhost`). On mobile devices over LAN, serve with HTTPS (e.g., `@vitejs/plugin-basic-ssl` or Cloudflare Tunnel / ngrok).

```bash
cd starter-webapp
npm install
npm run dev
```

## Recommended Reading Order

1. `docs/prd.md` — Product scope, target platforms, feature parity matrix, and release milestones.
2. `docs/game.md` — Complete gameplay rules, 23-weapon stats, 9-slot Gunsmith, Solo 100-wave + 11-boss progression, and PvP modes.
3. `docs/design.md` — Dual-track WebAR UX (Android Chrome WebXR vs. iOS Safari camera/gyro fallback), HUD layout, and MediaPipe PvP hit detection.
4. `docs/architecture.md` — Codebase structure, fixed-timestep loop, authoritative Colyseus 0.18 networking, and mobile 60 FPS budgets.
5. `docs/github-resources.md` & `skills/SKILL-INSTALL-GUIDE.md` — Verified GitHub repositories, licenses, 2026 deprecation watch-outs, and AI agent skill installation commands.
