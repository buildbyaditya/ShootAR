---
name: lightwars-ar-environment-vfx
description: WebXR depth occlusion, LightProbe lighting estimation, holographic shield shaders, and mobile-safe three.quarks combat VFX for Light Wars WebAR.
---
# Light Wars AR Environment & VFX Skill

## Rules & Patterns
1. **WebXR Depth Occlusion (`tentone/enva-xr` pattern):**
   - When `depth-sensing` is active on Android Chrome, transform Three.js drone/tracer materials via `onBeforeCompile` to discard fragments deeper than the real-world depth texture so drones hide behind furniture and doorways.
2. **Mobile-Safe Particles (`Alchemist0823/three.quarks`):**
   - Initialize `BatchedRenderer` with mobile budget settings (disable soft-particle depth resolves on mobile tile GPUs).
   - Pool muzzle flashes, colored per-gun laser tracers, impact sparks, and `SHRAPNEL` AoE explosions.
3. **Custom Shaders:**
   - Use `ektogamat/threejs-vanilla-holographic-material` for Bulwark shields and AR boundary grids.
   - Use `FarazzShaikh/THREE-CustomShaderMaterial` for hit-flash emissive pulses and drone kill disintegration without breaking PBR lighting.
4. **Photosensitivity Compliance:** Respect `settings.hideBrightFlashes` by clamping flashbang screen alpha and muzzle-flash bloom intensity.
