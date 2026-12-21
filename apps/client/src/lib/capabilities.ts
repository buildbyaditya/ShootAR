export interface ArCapabilities {
  hasNavigatorXr: boolean;
  webxrImmersiveArSupported: boolean;
  hasMediaDevices: boolean;
  hasGetUserMedia: boolean;
  isSecureContext: boolean;
  recommendedMode: 'webxr' | 'camera_overlay' | 'tabletop';
  summary: string;
}

/**
 * Progressive AR capability detection.
 * Never blocks gameplay when WebXR is unavailable.
 * Fallback order: WebXR immersive AR -> Camera Overlay AR -> Tabletop simulator.
 */
export async function detectArCapabilities(): Promise<ArCapabilities> {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      hasNavigatorXr: false,
      webxrImmersiveArSupported: false,
      hasMediaDevices: false,
      hasGetUserMedia: false,
      isSecureContext: false,
      recommendedMode: 'tabletop',
      summary: 'Non-browser environment — Tabletop Mode',
    };
  }

  const isSecureContext = Boolean(
    window.isSecureContext ||
      window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1',
  );
  const hasMediaDevices = typeof navigator.mediaDevices !== 'undefined';
  const hasGetUserMedia =
    hasMediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function';

  const xr = (navigator as Navigator & {
    xr?: { isSessionSupported?: (mode: string) => Promise<boolean> };
  }).xr;
  const hasNavigatorXr = typeof xr !== 'undefined';

  let webxrImmersiveArSupported = false;
  if (hasNavigatorXr && typeof xr?.isSessionSupported === 'function') {
    try {
      webxrImmersiveArSupported = await Promise.race([
        xr.isSessionSupported('immersive-ar'),
        new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 1200)),
      ]);
    } catch {
      webxrImmersiveArSupported = false;
    }
  }

  let recommendedMode: ArCapabilities['recommendedMode'] = 'tabletop';
  let summary = 'Camera unavailable — Tabletop Simulator Mode';

  if (webxrImmersiveArSupported && isSecureContext) {
    recommendedMode = 'webxr';
    summary = 'WebXR Immersive AR supported';
  } else if (hasGetUserMedia && isSecureContext) {
    recommendedMode = 'camera_overlay';
    summary = 'AR is unavailable — use Camera Overlay mode';
  } else if (!isSecureContext && hasGetUserMedia) {
    recommendedMode = 'tabletop';
    summary = 'HTTPS required for camera — Tabletop Mode available';
  }

  return {
    hasNavigatorXr,
    webxrImmersiveArSupported,
    hasMediaDevices,
    hasGetUserMedia,
    isSecureContext,
    recommendedMode,
    summary,
  };
}
