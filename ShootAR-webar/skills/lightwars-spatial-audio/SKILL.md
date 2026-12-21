---
name: lightwars-spatial-audio
description: Zero-latency procedural laser-tag SFX (PlinkFX/ZzFX), 3D spatial enemy audio (Howler/Omnitone), and adaptive Tone.js combat music for Light Wars WebAR.
---
# Light Wars Spatial Audio Skill

## Rules & Patterns
1. **iOS Safari Audio Unlock:** Resume/unlock `AudioContext` synchronously inside the first tap gesture ("Enter AR Arena").
2. **Zero-Asset Weapon & UI SFX:**
   - Use `maximilianfeix/plinkfx` (CC0) or `KilledByAPixel/ZzFX` for `laser`, `blaster`, `gunshot`, `reload`, `explosion`, `hitmarker`, and `shield-on` with built-in voice limiting so rapid-fire SMGs (`896 rpm` Mantis/Mammoth) never clip.
3. **3D Positional Audio:**
   - Do **not** use archived `resonance-audio-web-sdk` (archived Apr 2026).
   - Sync `Howler.pos()` / `Howler.orientation()` (`howler.spatial`) or `GoogleChrome/omnitone` (`setRotationMatrix4`) to the WebAR camera quaternion every frame so off-screen drones are audible by direction.
4. **Haptics Safety:** Gate all `navigator.vibrate(...)` calls behind `settings.hapticsEnabled && 'vibrate' in navigator`.
