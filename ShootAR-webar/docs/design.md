# System, UX & Visual Design Document — Light Wars WebAR

**Version:** 1.0  
**Date:** December 20, 2026  

---

## 1. Visual Identity & Art Direction

Light Wars WebAR blends a **tactical sci-fi HUD** with **high-contrast neon laser telemetry** so virtual weapons, tracers, and drones remain legible over unpredictable real-world rooms (bright sunlit yards, dim living rooms, cluttered hallways).

### Color Tokens (HUD & VFX)
- **Primary Visor Cyan (`#00F0FF`):** Crosshair, active visor shield rim, friendly squad markers, standard laser tracers.
- **Threat Crimson (`#FF2A4B`):** Off-screen drone directional arrows, incoming damage vignette, boss health bars, enemy team highlights.
- **Tactical Amber (`#FFB800`):** Low-ammo warning, reload pulse, Boss-Core perk selection cards, L-Bucks salvage drops.
- **Shield Emerald (`#00E676`):** Health kits, `PATCH` / `REGEN` active state, visor recharge pulse.
- **HUD Glass Surface (`rgba(10, 14, 22, 0.72)` with `backdrop-filter: blur(8px)`):** High-contrast panels that stay readable against live camera feeds without obscuring player peripheral vision.

---

## 2. Dual-Track WebAR Engine Design

Because **iOS Safari does not support the WebXR Device API for `immersive-ar`** as of December 2026, the client uses a unified `ARSessionManager` that exposes a single camera + pose interface to the game loop while routing between two backends:

```text
                    ┌──────────────────────────────┐
                    │   ARSessionManager.start()   │
                    └──────────────┬───────────────┘
                                   │
             navigator.xr.isSessionSupported('immersive-ar')?
                      ┌────────────┴────────────┐
                     YES                        NO
                      │                         │
                      ▼                         ▼
        ┌──────────────────────────┐  ┌──────────────────────────┐
        │   Track A: WebXR AR      │  │  Track B: Camera + IMU   │
        │  (Android Chrome 147+)   │  │  (iOS Safari / Fallback) │
        ├──────────────────────────┤  ├──────────────────────────┤
        │ • immersive-ar session   │  │ • getUserMedia(rear cam) │
        │ • Hit-test & Anchors     │  │ • DeviceOrientationEvent │
        │ • Depth Sensing occlusion│  │   (gesture-gated on iOS) │
        │ • Plane Detection        │  │ • Optional 8thwall.org   │
        │ • LightProbe estimation  │  │   free SLAM binary       │
        │ • DOM Overlay for HUD    │  │ • Assumed 1.5m floor     │
        └──────────────────────────┘  └──────────────────────────┘
```

### Critical iOS Permission Flow
On iOS 14.5+, `DeviceOrientationEvent.requestPermission()` **must** be invoked synchronously inside a direct user click/tap handler (the **"Enter AR Arena"** button). If denied, iOS caches the denial for the browser session, so the UI must display a clear pre-permission explainer card *before* triggering the native prompt and provide a touch-drag fallback if denied.

---

## 3. Mobile-First HUD & Ergonomics (Landscape & Portrait)

Players hold their phone in two hands (landscape preferred, portrait supported for one-handed casual Solo):

- **Top Center:** Wave counter + Boss Name & segmented HP Bar (Solo) or Match Timer + Score/Teams Bar (PvP).
- **Top Left:** Player Health Bar (`500 HP`), Visor Shield Ring (pulses cyan while recharging, flashes crimson under fire), and active Boss-Core Perk badges.
- **Top Right:** Pause / **SAFETY** quick-toggle (mute flashes / haptics) + Room Code badge in multiplayer.
- **Center Screen:** Dynamic recoil-blooming reticle, hitmarker (`X` white on body, gold on weak-point/eye crit), and **red edge-of-screen directional arrows** indicating off-screen drones or incoming fire.
- **Bottom Left:** Tactical Throwables wheel (Frag / Flashbang / Smoke) + **ADS (Aim Down Sights / 3X–4X Scope)** hold/toggle button.
- **Bottom Right:** Large ergonomic **FIRE** button (thumb-anchored), **Ammo Counter (`14 / 17`)** with auto-refill progress arc, and **One-Tap Primary/Secondary Swap** button.

---

## 4. PvP Real-World Hit Detection Pipeline

Unlike native ARKit/ARCore apps with proprietary multi-user spatial anchors, a cross-platform web app solves PvP laser tag using a **Hybrid Vision + Authoritative Server** pipeline:

1. **Offscreen Vision Loop (`15–20 Hz`):** Downscale the live camera frame to `320×240` on an `OffscreenCanvas` and feed it to **MediaPipe Pose Landmarker** (`@mediapipe/tasks-vision`, `LIVE_STREAM` mode).
2. **Anatomical Hitboxes:** Project the 33 pose landmarks into 2D screen-space bounding volumes:
   - **Head Zone** (landmarks `0–10`): `1.5×` critical multiplier.
   - **Torso Zone** (shoulders `11–12` to hips `23–24`): `1.0×` base damage.
3. **Target Disambiguation (2–6 Players):**
   - **Color / Team Jersey Sampling:** Sample average HSV color inside the detected torso polygon and match against each player's lobby-registered shirt/team color.
   - **Optional Marker Mode (High Accuracy):** Support printable chest/arm **MindAR** or **AR.js** fiducial badges for tournament-grade player ID resolution in dim rooms.
4. **Authoritative Server Verification (Colyseus 0.18):**
   - Client sends `{ seq, timestamp, weaponId, crosshairXY, hitZone, confidence, targetColorId }`.
   - Server validates fire-rate cooldown, magazine count, reload state, player alive status, and `Even Footing` weapon stat overrides before applying damage and broadcasting the hit confirmation + audio/haptic cue to both shooter and target.

---

## 5. Audio, Haptics & Accessibility Design

- **Zero-Latency Weapon Audio:** Use **PlinkFX** (CC0 303-sound bank with built-in voice-limiting and iOS Safari audio unlock) + **ZzFX** for instant laser, hitmarker, reload, and shield SFX, layered with **Howler.js** (`howler.spatial`) or **Omnitone** for 3D head-tracked enemy drone positioning.
- **Dynamic Music:** **Tone.js** procedural tension stem that intensifies when a Boss spawns or player HP drops below 25%.
- **Haptics:** `navigator.vibrate()` pulse patterns on Android (short `18ms` tap on shot, `60ms` thump on hit received; safely no-op on iOS Safari where Vibration API is unsupported).
- **SAFETY Mode:** When `hideBrightFlashes` is enabled, replace whiteout flashbang screens with a low-luminance dark blur + icon indicator and clamp bloom emissive intensity to `<= 0.35`.
