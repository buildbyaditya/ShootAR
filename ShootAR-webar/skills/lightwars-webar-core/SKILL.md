---
name: lightwars-webar-core
description: Dual-track WebAR session management (Android Chrome WebXR immersive-ar + iOS Safari getUserMedia/DeviceOrientationEvent fallback) and mobile 60 FPS lifecycle for Light Wars WebAR.
---
# Light Wars WebAR Core Skill

## Rules & Patterns
1. **Feature-Detect WebXR First:** Always call `navigator.xr?.isSessionSupported('immersive-ar')` before launching a match.
   - Request `optionalFeatures: ['hit-test', 'depth-sensing', 'plane-detection', 'light-estimation', 'dom-overlay']` so older Android ARCore devices degrade gracefully instead of failing session creation.
2. **iOS Safari Gesture-Gated IMU:**
   - On iOS 14.5+, invoke `DeviceOrientationEvent.requestPermission()` synchronously inside the user's tap on **Enter AR Arena**.
   - Mount a `<video autoplay playsinline muted>` element fed by `getUserMedia({ video: { facingMode: { ideal: 'environment' } } })` behind a transparent WebGL `<canvas>` (`alpha: true`).
3. **Mobile Performance Guardrails:**
   - Cap `renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5))`.
   - Use `THREE.Timer` (Three.js r186+) rather than deprecated `THREE.Clock`.
   - Enforce the 18+ private-space safety gate and SAFETY toggles (`disableHaptics`, `hideBrightFlashes`) before enabling camera passthrough.
