import * as THREE from 'three';

export type ARTrackMode = 'webxr' | 'camera-imu' | 'desktop-sim';

export interface ARSessionContext {
  mode: ARTrackMode;
  cleanup: () => void;
}

/**
 * Dual-track AR bootstrap:
 * 1. Android Chrome: Native WebXR `immersive-ar` with hit-test & DOM overlay.
 * 2. iOS Safari / non-WebXR mobile: `getUserMedia` rear camera + gesture-gated DeviceOrientationEvent.
 * 3. Desktop fallback: Virtual 3D arena with pointer/mouse look.
 */
export async function startARSession(
  renderer: THREE.WebGLRenderer,
  camera: THREE.PerspectiveCamera,
  videoEl: HTMLVideoElement,
  hudEl: HTMLElement
): Promise<ARSessionContext> {
  // Track A: WebXR immersive-ar (Android Chrome / ARCore)
  if (navigator.xr && (await navigator.xr.isSessionSupported('immersive-ar'))) {
    const session = await navigator.xr.requestSession('immersive-ar', {
      optionalFeatures: ['hit-test', 'depth-sensing', 'plane-detection', 'light-estimation', 'dom-overlay'],
      domOverlay: { root: hudEl },
    });
    renderer.xr.enabled = true;
    await renderer.xr.setSession(session);
    return {
      mode: 'webxr',
      cleanup: () => {
        void session.end();
      },
    };
  }

  // Track B: Camera passthrough + IMU (iOS Safari & non-WebXR mobile)
  if (navigator.mediaDevices?.getUserMedia) {
    try {
      // iOS 14.5+ requires requestPermission() inside a direct user click gesture
      const DevOrient = DeviceOrientationEvent as unknown as {
        requestPermission?: () => Promise<'granted' | 'denied'>;
      };
      if (typeof DevOrient?.requestPermission === 'function') {
        await DevOrient.requestPermission().catch(() => 'denied');
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      videoEl.srcObject = stream;
      videoEl.style.display = 'block';
      await videoEl.play();

      const onOrientation = (ev: DeviceOrientationEvent) => {
        if (ev.alpha === null || ev.beta === null || ev.gamma === null) return;
        const alpha = THREE.MathUtils.degToRad(ev.alpha);
        const beta = THREE.MathUtils.degToRad(ev.beta);
        const gamma = THREE.MathUtils.degToRad(ev.gamma);
        const euler = new THREE.Euler(beta - Math.PI / 2, alpha, -gamma, 'YXZ');
        camera.quaternion.setFromEuler(euler);
      };
      window.addEventListener('deviceorientation', onOrientation, true);

      return {
        mode: 'camera-imu',
        cleanup: () => {
          window.removeEventListener('deviceorientation', onOrientation, true);
          stream.getTracks().forEach((t) => t.stop());
          videoEl.style.display = 'none';
        },
      };
    } catch {
      // Fall through to desktop simulator if camera is unavailable/denied
    }
  }

  // Track C: Desktop simulator fallback
  return {
    mode: 'desktop-sim',
    cleanup: () => {},
  };
}
