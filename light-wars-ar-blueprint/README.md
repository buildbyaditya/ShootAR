# Light Wars AR — Web Game Blueprint

A production-oriented blueprint for a mobile-first WebAR multiplayer game.

## Goal

Light Wars AR is a browser-based AR game built around fictional light/energy weapons, virtual opponents, checkpoints, drones, objectives, deterministic multiplayer state, touch controls, device motion, and safe AR play-area calibration.

This package contains the product requirements, design system, technical architecture, game rules, AR design, multiplayer contracts, physics/animation/audio plans, QA matrix, security requirements, deployment plan, and GitHub research catalog.

## Important scope decision

The game uses fictional energy weapons and virtual-game effects. It does not identify real people as enemies, perform face recognition, upload raw camera frames, or simulate real-world harm.

## Recommended baseline stack

- React + TypeScript + Vite
- Three.js
- React Three Fiber
- Drei
- Rapier via React Three Rapier
- WebXR with camera/tabletop fallbacks
- Zustand for local game/UI state
- WebSocket/authoritative realtime server
- Cloudflare Pages + Workers/Pages Functions
- Durable Objects or another authoritative realtime service
- D1/PostgreSQL-compatible persistence as required

## Start order

1. Read `docs/PRD.md`
2. Read `docs/DESIGN.md`
3. Read `docs/GAME.md`
4. Read `architecture/ARCHITECTURE.md`
5. Read `ar/AR.md`
6. Read `multiplayer/MULTIPLAYER.md`
7. Read `research/GITHUB_RESOURCES.md`
8. Follow `qa/TEST_PLAN.md`

## This is a blueprint, not a claim that the full game has already been implemented.
