# Resource Selection Decisions

## Recommended primary stack

Three.js + React Three Fiber + Drei + React Three Rapier.

Reason:
- strong React integration
- mature Three.js ecosystem
- GLTF support
- WebXR support
- physics integration
- good fit for a Vite web app

## Multiplayer decision

Preferred production architecture:
Cloudflare Pages frontend + Cloudflare Workers/Pages Functions + Durable Objects for room/realtime authority.

Colyseus is retained as a research/reference option when its server model is a better fit than implementing room state directly with Durable Objects.

## Audio decision

Howler.js is a good abstraction for browser playback. Web Audio API can be used directly for advanced spatial/mixing requirements.

## Asset policy

Do not assume a GitHub repository's example assets are reusable just because the code is open source.

For every model, texture, animation, sound, HDRI, font, or environment:
- record source
- author
- license
- URL
- modification status
- redistribution status
- attribution requirement

## Animation

Use GLTF/GLB animation clips and an explicit gameplay animation state machine.

## Physics

Use Rapier for local interactive physics. Competitive results remain authoritative.

## AR

Prefer native browser WebXR when supported. Build camera-overlay and tabletop fallback modes rather than making WebXR a hard requirement.
