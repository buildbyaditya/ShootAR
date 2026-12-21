---
name: lightwars-character-ai
description: Rigged glTF drone/robot animation pipelines, Yuka steering AI behaviors, and 11-boss finite-state machines for Light Wars WebAR.
---
# Light Wars Character Animation & AI Skill

## Rules & Patterns
1. **Asset Loading (`three` + `gltf-transform`):**
   - Load Draco + KTX2 compressed `.glb` files via `GLTFLoader` with shared geometry/material instances across drone squads to keep draw calls `< 80`.
   - Drive skeletal/rigged animations via `THREE.AnimationMixer` inside the fixed timestep loop, cross-fading (`fadeIn` / `fadeOut`) between `idle`, `strafe`, `attack`, `stunned`, and `destroyed` clips.
2. **Drone Steering (`Mugen87/yuka`):**
   - Implement the 5 Season 1 archetypes using `YUKA.Vehicle` + weighted steering behaviors:
     - **Scout:** High `maxSpeed`, `WanderBehavior` + `Orbit` offset around player pose.
     - **Assault:** `ArriveBehavior` to 4–6m ring + periodic burst fire state.
     - **Striker:** `SeekBehavior` rush with evade jitter.
     - **Bulwark:** Slow advance facing player with frontal holographic shield collider.
     - **Hunter:** `FleeBehavior` to maintain 8–10m standoff + laser telegraph before firing.
3. **Boss Weak-Points:** Tag the boss eye mesh with `userData.hitZone = 'eye'` so `three-mesh-bvh` applies the `EYE` Boss-Core crit multiplier (`3×` / `4×` / `5×`).
