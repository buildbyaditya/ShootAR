---
name: lightwars-physics-ballistics
description: Ultra-fast BVH hitscan raycasting, per-weapon recoil/optics kinematics, Rapier grenade arcs, and MediaPipe PvP hit validation for Light Wars WebAR.
---
# Light Wars Physics & Ballistics Skill

## Rules & Patterns
1. **Hitscan Raycasting (`gkjohnson/three-mesh-bvh`):**
   - Build BVH structures asynchronously in a Web Worker for all drone/boss/arena meshes.
   - Set `raycaster.firstHitOnly = true` unless the player holds the **PIERCE** Boss-Core perk (which collects ordered intersections up to `1 + pierceTier`).
2. **Weapon Recoil & Optics Physics:**
   - Apply per-shot `recoilPitch` (vertical climb), `recoilYaw` (random horizontal kick), and `kickZ` (viewmodel setback) with critically damped spring recovery each frame.
   - Clamp ADS FOV transitions smoothly (`70°` hipfire → `35°` 3X scope → `25°` 4X scope).
3. **Throwables (`dimforge/rapier` or `pmndrs/cannon-es`):**
   - Use `dimforge/rapier` TypeScript bindings (never archived `dimforge/rapier.js`) for frag/flashbang/smoke parabolic arcs and floor bounces.
4. **PvP Hitbox Detection (`@mediapipe/tasks-vision`):**
   - Run `PoseLandmarker` in `LIVE_STREAM` mode at `15–20 Hz` on a `320×240` offscreen canvas; map landmarks `0–10` (head) and `11–12/23–24` (torso) to screen-space hit zones and validate every hit on the Colyseus 0.18 server.
