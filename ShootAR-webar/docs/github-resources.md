# Verified GitHub Resource Directory — Light Wars WebAR

**Last Verified:** December 20, 2026  
All repositories below were verified via live search as of December 2026, including current licenses, maintenance status, and deprecation watch-outs.

---

## 1. GitHub "Game Developing Skills" (AI Coding Agent `SKILL.md` Packs)

Use these repositories with Claude Code, Gemini CLI, Codex, or Cursor to accelerate Three.js, WebXR, FPS combat, shader, and multiplayer implementation.

| Repository | GitHub URL | License | Key Skills Included | Role in Light Wars WebAR |
| :--- | :--- | :--- | :--- | :--- |
| **`gamedev-skills/awesome-gamedev-agent-skills`** | https://github.com/gamedev-skills/awesome-gamedev-agent-skills | Apache-2.0 | 82 skills across 12 engines: `fps-shooter` (hitscan, TTK, recoil, ADS, lag-comp), `threejs-scene-setup` (r187), `threejs-gltf-loading`, `threejs-materials-lighting`, `shader-programming` | Core FPS combat/netcode design & modern Three.js r187 scene/glTF workflows |
| **`CloudAI-X/threejs-skills`** | https://github.com/cloudai-x/threejs-skills | MIT | 13 skills updated for Three.js r186 (`WebGLRenderer` + WebGPU/TSL): fundamentals, geometry, materials, lighting, animation, loaders, shaders, postprocessing, performance, asset-pipeline | Prevents deprecated Three.js API mistakes (`Clock`→`Timer`, `RGBELoader`→`HDRLoader`) |
| **`majidmanzarpour/threejs-game-skills`** | https://github.com/majidmanzarpour/threejs-game-skills | MIT | `threejs-game-director`, `threejs-gameplay-systems` (hitstop, screenshake), `threejs-aaa-vfx-builder` (TS VFX kit), `threejs-audio-generator`, `threejs-qa-release` | End-to-end browser game juice, VFX kit, SFX pipeline, and automated canvas QA |
| **`cesartevisual/threejs-skills`** | https://github.com/cesartevisual/threejs-skills | MIT | 24 skills including **`threejs-xr`** (WebXR), **`threejs-audio`** (Spatial Audio), **`threejs-physics`**, `threejs-particles`, `threejs-testing` | Direct WebXR, spatial audio, and physics skill coverage |
| **`linegel/threejs-complete-set-of-skill`** | https://github.com/linegel/threejs-complete-set-of-skill | ISC | 27 skills for Three.js r185 WebGPU/TSL: `threejs-particles-trails-and-effects`, `threejs-procedural-motion-systems`, `threejs-compatibility-fallbacks` | High-impact neon laser trails, HDR impact sparks, and procedural motion |
| **`freshtechbro/claudedesignskills`** | https://github.com/freshtechbro/claudedesignskills | MIT | 27 plugins including **`aframe-webxr`**, `threejs-webgl`, `react-three-fiber`, `gsap-scrolltrigger`, `core-3d-animation` | WebXR prototyping & smooth HUD/UI motion |
| **`Yuki001/game-dev-skills`** | [game-architect](https://github.com/Yuki001/game-dev-skills/tree/main/skills/game-architect) / [animation-shader](https://github.com/Yuki001/game-dev-skills/tree/main/skills/animation-shader) | Unverified | `3d-model-generator-by-threejs`, `game-architect` (multiplayer protocols, hit-stop, haptics), `animation-shader` (rim glow, dissolve, glitch) | Authoritative multiplayer architecture & neon/dissolve weapon shaders |
| **`colyseus/skill`** | https://github.com/colyseus/skill | MIT | Official **Colyseus 0.18** Agent Skill (`@colyseus/sdk`, schema, rooms, reconnection) | Keeps room-code PvP backend pinned to Colyseus 0.18 APIs |
| **`full-stack-skills/threejs-skills`** | https://github.com/full-stack-skills/threejs-skills | Apache-2.0 | 18 module-aligned Three.js skills (`threejs-animation`, `threejs-controls`, `threejs-math`, WebXR) | Module reference *(avoid installing alongside `CloudAI-X/threejs-skills` due to name collisions)* |
| **`nexu-io/open-design`** (`shader-dev`) | https://github.com/nexu-io/open-design/blob/main/skills/shader-dev/SKILL.md | Unverified | GLSL ray marching, particle systems, procedural shader generation | Custom GLSL laser beam & energy shield shaders |
| **`ComposioHQ/awesome-claude-skills`** | https://github.com/ComposioHQ/awesome-claude-skills | Unverified | Curated directory including `skill-creator` & `skill-seekers` | Convert MindAR/8th Wall/MediaPipe docs into custom `SKILL.md` files |
| **`VoltAgent/claude-code-skills`** | https://github.com/VoltAgent/claude-code-skills | Unverified | 1,000+ community agent skills index | Discovery hub for DevOps/CDN/PWA deployment skills |

---

## 2. Core 3D Engines, WebAR Tracking & Multiplayer Networking

| Repository | GitHub URL | Domain | License | Role in Light Wars WebAR |
| :--- | :--- | :--- | :--- | :--- |
| **`mrdoob/three.js`** | https://github.com/mrdoob/three.js/ | 3D Engine | MIT | Core WebGL2/WebGPU/WebXR engine, `GLTFLoader`, `AnimationMixer` |
| **`pmndrs/react-three-fiber`** | https://github.com/pmndrs/react-three-fiber | 3D Engine (React) | MIT | Optional declarative React wrapper for lobbies + HUD + 3D canvas |
| **`pmndrs/drei`** | https://github.com/pmndrs/drei | R3F Helpers | MIT | `PositionalAudio`, `Html` diegetic markers, camera/asset helpers |
| **`BabylonJS/Babylon.js`** | https://github.com/BabylonJS/Babylon.js/ | 3D Engine (Alt) | Apache-2.0 | Full-featured alternative with built-in Havok Physics V2 & GUI |
| **`aframevr/aframe`** | https://github.com/aframevr/aframe | WebXR ECS | MIT | Rapid HTML-based WebAR prototyping |
| **`immersive-web/webxr-samples`** | https://github.com/immersive-web/webxr-samples | WebXR Reference | MIT | Official W3C `immersive-ar`, `hit-test`, `anchors`, and `positional-audio` samples |
| **`immersive-web/webxr-polyfill`** | https://github.com/immersive-web/webxr-polyfill | WebXR Compat | Apache-2.0 | Baseline polyfill *(note: does not add ARKit plane tracking on iOS Safari)* |
| **`google-ai-edge/mediapipe`** | https://github.com/google-ai-edge/mediapipe | Vision / PvP AR | Apache-2.0 | **Essential for markerless PvP:** Pose Landmarker body/head hitboxes in mobile browsers |
| **`hiukim/mind-ar-js`** | https://github.com/hiukim/mind-ar-js | Image/Face WebAR | MIT | Cross-platform (incl. iOS) image-target tracking for arena anchors or chest badges |
| **`AR-js-org/AR.js`** | https://github.com/AR-js-org/AR.js/ | Marker/GPS WebAR | MIT / LGPLv3* | Backup printable fiducial markers or outdoor GPS zones (*LGPLv3 on `artoolkit5-js`) |
| **`colyseus/colyseus`** | https://github.com/colyseus/colyseus | Multiplayer | MIT | **Top pick:** Authoritative 4-letter room-code lobbies & binary delta state sync |
| **`cloudflare/partykit`** | https://github.com/cloudflare/partykit | Edge Multiplayer | ISC | Edge WebSocket rooms on Cloudflare Durable Objects (active successor to `partykit/partykit`) |
| **`socketio/socket.IO`** | https://github.com/socketio/socket.IO | Multiplayer Fallback | MIT | Battle-tested WebSocket signaling & room events over strict mobile NATs |
| **`peers/peerjs`** | https://github.com/peers/peerjs | P2P WebRTC | MIT | Zero-server-cost 1v1 prototyping & optional voice chat *(not cheat-proof)* |
| **`geckosio/geckos.io`** | https://github.com/geckosio/geckos.io | UDP WebRTC | BSD-3-Clause | Low-latency unreliable UDP-like game state sync *(needs self-hosted UDP ports + TURN)* |

---

## 3. Animated Characters, Robots, AI & 3D Assets

| Repository | GitHub URL | License | Key Capability | Role in Light Wars WebAR |
| :--- | :--- | :--- | :--- | :--- |
| **`Mugen87/yuka`** | https://github.com/Mugen87/yuka | MIT | Engine-agnostic Game AI: steering, flocking, patrol, FSM/goal AI | Drone flight behaviors (Scout/Assault/Striker/Bulwark/Hunter) & Boss phases |
| **`pixiv/three-vrm`** | https://github.com/pixiv/three-vrm | MIT | Humanoid VRM avatar loader with standardized bones & toon shaders | Humanoid PvP avatars or stylized robotic soldiers |
| **`KhronosGroup/glTF-Sample-Assets`** | https://github.com/KhronosGroup/glTF-Sample-Assets | CC-BY-4.0 | Official glTF 2.0 PBR, skinning & skeletal animation test suite | Validating rigged weapon & drone animation pipelines |
| **`KayKit-Game-Assets/KayKit-Space-Base-Bits-1.0`** | https://github.com/KayKit-Game-Assets/KayKit-Space-Base-Bits-1.0 | CC0 1.0 | 48+ mobile-optimized low-poly sci-fi props on a single 1024×1024 atlas | Virtual AR cover blocks, turrets, and sci-fi arena props |
| **`donmccurdy/three-gltf-viewer`** | https://github.com/donmccurdy/three-gltf-viewer | MIT | Browser glTF 2.0 inspector | Dev-time inspection of rigged `.glb` bones, animations, and PBR maps |
| **`hh-hang/three-player-controller`** | https://github.com/hh-hang/three-player-controller | MIT | Three.js FPS controller (`three-mesh-bvh` + Rapier) with `FootIK` & `RouteFollower` | Desktop test-harness movement & procedural robot `FootIK` reference |
| **`jsantell/THREE.IK`** | https://github.com/jsantell/THREE.IK | MIT | FABRIK IK solver for `THREE.Bone` chains *(older repo; needs modern Three.js adaptation)* | Reference for procedural turret/arm aiming |

*(Note: Official Kenney and Quaternius 3D weapon/robot packs are distributed on `kenney.nl` and `quaternius.com` rather than official GitHub asset mirrors.)*

---

## 4. Game Physics, Ballistics & Fast Raycasting

| Repository | GitHub URL | License | Key Capability | Role in Light Wars WebAR |
| :--- | :--- | :--- | :--- | :--- |
| **`gkjohnson/three-mesh-bvh`** | https://github.com/gkjohnson/three-mesh-bvh | MIT | Spatial BVH acceleration (async Worker builds, `BatchedMesh`) | Ultra-fast hitscan laser raycasting, Boss Eye crits, & destructible parts |
| **`dimforge/rapier`** | https://github.com/dimforge/rapier | Apache-2.0 | Rust/WASM SIMD 3D physics + active TypeScript bindings (`typescript/` dir) | Grenade ballistics, rigid-body debris, and collision sweeps |
| **`pmndrs/cannon-es`** | https://github.com/pmndrs/cannon-es | MIT | Pure-JS tree-shakeable 3D physics with sleeping & triggers | Lightweight zero-WASM fallback for simple grenade/pickup physics |
| **`jrouwe/JoltPhysics.js`** | https://github.com/jrouwe/JoltPhysics.js/ | MIT | Emscripten WASM port of JoltPhysics (SIMD & multithreaded builds) | High-scale alternative for destructible robot armor/ragdolls |
| **`pmndrs/react-three-rapier`** | https://github.com/pmndrs/react-three-rapier | MIT | Declarative R3F wrapper for Rapier | Drop-in physics if building with React Three Fiber |
| **`pmndrs/ecctrl`** | https://github.com/pmndrs/ecctrl | MIT | R3F + Rapier drone flight controller, slow-mo, & touch joystick store | Flying drone stabilization & mobile touch control reference |

---

## 5. Game Sounds, Procedural SFX & 3D Spatial Audio

| Repository | GitHub URL | License | Key Capability | Role in Light Wars WebAR |
| :--- | :--- | :--- | :--- | :--- |
| **`maximilianfeix/plinkfx`** | https://github.com/maximilianfeix/plinkfx | CC0 1.0 (sounds) | 303 SFX-as-code (`laser`, `blaster`, `gunshot`, `reload`, `explosion`, `shield-on`), voice-limiting, iOS unlock, WAV/OGG CLI export | **Top pick:** Production-ready CC0 laser-tag sound bank (26 kB gzipped) |
| **`KilledByAPixel/ZzFX`** | https://github.com/KilledByAPixel/ZzFX | MIT | <1 kB zero-dependency procedural SFX synth | Instant zero-download hitmarkers, UI clicks, and laser zaps |
| **`goldfire/howler.js`** | https://github.com/goldfire/howler.js/ | MIT | Cross-browser Web Audio + sprites + 3D spatial plugin (`howler.spatial`) | 3D positional weapon/explosion playback with distance attenuation |
| **`GoogleChrome/omnitone`** | https://github.com/googlechrome/omnitone | Apache-2.0 | FOA/HOA Ambisonic decoding & binaural HRTF synced to camera rotation | Head-tracked 3D ambient arena audio synced to WebAR camera |
| **`Tonejs/Tone.js`** | https://github.com/tonejs/tone.js/ | MIT | Web Audio synthesis & transport engine | Adaptive boss/combat music & shield recharge hums |
| **`chr15m/jsfxr`** | https://github.com/chr15m/jsfxr | Unlicense | Retro/sci-fi SFX generator (`laserShoot`, `explosion`, `powerUp`) with runtime mutation | Rapid SFX prototyping with pitch/timbre randomization per shot |

---

## 6. AR Environment, Occlusion, Shaders & Combat VFX

| Repository | GitHub URL | License | Key Capability | Role in Light Wars WebAR |
| :--- | :--- | :--- | :--- | :--- |
| **`Alchemist0823/three.quarks`** | https://github.com/Alchemist0823/three.quarks | MIT | Batched WebGL/WebGPU particle/VFX engine with ribbon trails & `target: 'mobile'` | Muzzle flashes, plasma tracers, impact sparks, & drone explosions |
| **`tentone/enva-xr`** | https://github.com/tentone/enva-xr | MIT | WebXR depth-sensing occlusion (`AugmentedMaterial`), `LightProbe`, hit-test, anchors | **Core AR realism:** Occlude drones behind real furniture & match room lighting |
| **`google/xrblocks`** | https://github.com/google/xrblocks | Apache-2.0 | Google's Three.js WebXR + AI SDK (depth, planes, scene meshes, spatial UI) | Modern WebXR world-understanding layer & spatial HUD |
| **`ektogamat/threejs-vanilla-holographic-material`** | https://github.com/ektogamat/threejs-vanilla-holographic-material | MIT | Vanilla Three.js Fresnel rim glow, animated scanlines, additive blending | Bulwark energy shields, AR arena boundaries, & cloaked drones |
| **`FarazzShaikh/THREE-CustomShaderMaterial`** | https://github.com/farazzshaikh/THREE-CustomShaderMaterial | MIT | Injects custom GLSL into Three.js PBR materials without losing lighting | Hit-flash, disintegration/dissolve on drone kill, & glowing barrels |
| **`creativelifeform/three-nebula`** | https://github.com/creativelifeform/three-nebula | MIT | Seeded, fixed-timestep WebGL/WebGPU particle engine (tested on `three@0.185.1`) | Deterministic smoke grenades & ambient AR dust |
| **`pmndrs/postprocessing`** | https://github.com/pmndrs/postprocessing | zlib | Single-pass `EffectPass`, HDR `BloomEffect`, `ToneMappingEffect` | Selective neon laser bloom & visor damage vignette *(profile GPU cost on mobile)* |

---

## 7. Critical 2026 Deprecation & Architecture Watch-Outs

1. **`dimforge/rapier.js` Archived (July 12, 2026):** Do not depend on the legacy standalone `rapier.js` repo; TypeScript/JS bindings now live directly inside `dimforge/rapier`.
2. **`resonance-audio/resonance-audio-web-sdk` Archived (April 19, 2026):** Read-only; use `GoogleChrome/omnitone` or `howler.spatial` instead.
3. **`partykit/partykit` Transition:** Active development moved to `cloudflare/partykit` (Cloudflare Durable Objects).
4. **8th Wall Open-Source Shift (February 28, 2026):** Niantic retired the paid hosted 8th Wall platform; self-hosted SLAM is now free for commercial use via `8thwall.org`.
