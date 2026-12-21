# GitHub Research Catalog

These are research/implementation resources, not assets to blindly copy into the game.

## Core rendering

### Three.js
Repository: https://github.com/mrdoob/three.js
License: MIT
Use for WebGL/WebGPU/WebXR foundations.

### React Three Fiber
Repository: https://github.com/pmndrs/react-three-fiber
License: MIT
Use for React-driven 3D scene composition.

### Drei
Repository: https://github.com/pmndrs/drei
License: MIT
Use for reusable R3F helpers, loaders, cameras, positional audio, and animation utilities.

## Physics

### React Three Rapier
Repository: https://github.com/pmndrs/react-three-rapier
License: MIT
Use as the React integration for Rapier physics.

### Perspecta
Repository: https://github.com/grep-many/perspecta
Research value:
- character controller
- touch input
- camera presets
- GLTF environments
- Rapier integration
- animation state organization

## WebXR / AR

### Immersive Web SDK
Repository: https://github.com/meta/immersive-web-sdk
Use for research into WebXR architecture, locomotion, interaction, spatial audio, physics, and scene understanding.

### WebXR AR demos
Repository: https://github.com/dmvrg/webxr-ar-demos
Use for AR interaction/procedural effects experiments.

### react-xr
Repository: https://github.com/acondess/react-xr
Use as historical/reference material for React + WebXR patterns; verify current browser compatibility before selecting it for production.

### WebXR First Steps
Repository: https://github.com/meta-quest/webxr-first-steps
Useful tutorial/reference for WebXR input, sound, vibration, animations, and emulation.

## Audio

### Howler.js
Repository: https://github.com/goldfire/howler.js
License: MIT
Use for browser audio management, caching, groups, sprites, and spatial/stereo playback.

## Multiplayer

### Colyseus
Repository: https://github.com/colyseus/colyseus
Use as a research reference for authoritative multiplayer architecture and room synchronization.

For the Light Wars production deployment, compare Colyseus with Cloudflare Durable Objects before selecting the final server runtime.

## Broader WebXR directory

### Awesome WebXR Development
Repository: https://github.com/Pico-Developer/awesome-webxr-development
Useful catalog of WebXR engines, frameworks, animation, shaders, physics, and examples.

## General web game engine research

### PlayCanvas Engine
Repository: https://github.com/jamestiotio/playcanvas-engine
Useful reference for browser game rendering, animation, physics, input, audio, asset streaming, and mobile performance.

### Brandeis Web Engine
Repository: https://github.com/BrandeisPatrick/web-engine
Useful reference for deterministic simulation, character controllers, touch input, animation, audio, camera rigs, LOD, particles, and mobile quality tiers.

## Three.js skill repository

### threejs-skills
Repository: https://github.com/alton47/threejs-skills
Useful reference for:
- geometry
- materials
- lighting
- cameras
- animation
- physics
- shaders
- postprocessing
- GLTF
- React
- performance
- WebXR
- audio

## Research rule

Before importing any code or asset from a repository:
1. inspect its current license
2. inspect dependency license compatibility
3. record attribution requirements
4. pin a known version/commit
5. avoid copying proprietary or unclear assets
6. keep a project attribution ledger
