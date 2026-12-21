import { useCallback, useEffect, useRef, useState } from 'react';
import type { PlayerSettings } from '@wve/shared';
import { useDebugStore } from '../store/useDebugStore';
import { useSafetyStore } from '../store/useSafetyStore';

export type CameraPermissionState =
  | 'prompt'
  | 'requesting'
  | 'granted'
  | 'denied'
  | 'no_camera'
  | 'insecure_context'
  | 'in_use'
  | 'unsupported';

export interface CameraStreamController {
  stream: MediaStream | null;
  permission: CameraPermissionState;
  errorMessage: string | null;
  active: boolean;
  startCamera: () => Promise<boolean>;
  stopCamera: () => void;
}

const QUALITY_CONSTRAINTS: Record<
  PlayerSettings['cameraQuality'],
  { width: number; height: number; frameRate: number }
> = {
  low: { width: 640, height: 360, frameRate: 24 },
  balanced: { width: 1280, height: 720, frameRate: 30 },
  high: { width: 1920, height: 1080, frameRate: 30 },
};

/**
 * Reliable rear-camera lifecycle hook.
 * - Requests camera ONLY after explicit user button click (`startCamera()`).
 * - Prefers environment-facing rear camera with graceful fallback.
 * - Stops all tracks cleanly on exit or unmount.
 * - Never uploads, records, or transmits raw camera frames.
 */
export function useCameraStream(cameraQuality: PlayerSettings['cameraQuality']): CameraStreamController {
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [permission, setPermission] = useState<CameraPermissionState>('prompt');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        try {
          track.stop();
        } catch {
          // Track already ended
        }
      }
      streamRef.current = null;
    }
    setStream(null);
    useDebugStore.getState().setDebug({ cameraStreamState: 'stopped' });
  }, []);

  // Automatically release camera when global Safety Stop Camera is pressed
  const globalCameraStopped = useSafetyStore((s) => s.cameraStopped);
  useEffect(() => {
    if (globalCameraStopped && streamRef.current) {
      stopCamera();
    }
  }, [globalCameraStopped, stopCamera]);

  // Always stop camera tracks when leaving the arena
  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  const startCamera = useCallback(async (): Promise<boolean> => {
    setErrorMessage(null);

    const isSecure = Boolean(
      window.isSecureContext ||
        window.location.hostname === 'localhost' ||
        window.location.hostname === '127.0.0.1',
    );
    if (!isSecure) {
      const msg = 'Camera requires HTTPS. Open on https://shootar.pages.dev or use Tabletop Mode.';
      setPermission('insecure_context');
      setErrorMessage(msg);
      useDebugStore.getState().setDebug({
        cameraPermission: 'insecure_context',
        cameraStreamState: 'blocked',
        lastError: msg,
      });
      return false;
    }

    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
      const msg = 'This browser does not support camera access. Switch to Tabletop Mode to play.';
      setPermission('unsupported');
      setErrorMessage(msg);
      useDebugStore.getState().setDebug({
        cameraPermission: 'unsupported',
        cameraStreamState: 'unavailable',
        lastError: msg,
      });
      return false;
    }

    setPermission('requesting');
    useDebugStore.getState().setDebug({
      cameraPermission: 'requesting',
      cameraStreamState: 'starting',
    });

    const q = QUALITY_CONSTRAINTS[cameraQuality] ?? QUALITY_CONSTRAINTS.balanced;

    const tryAcquire = async (constraints: MediaStreamConstraints): Promise<MediaStream> => {
      return Promise.race([
        navigator.mediaDevices.getUserMedia(constraints),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('Camera startup timed out (8s).')), 8000),
        ),
      ]);
    };

    try {
      let acquired: MediaStream;
      try {
        acquired = await tryAcquire({
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: q.width },
            height: { ideal: q.height },
            frameRate: { ideal: q.frameRate },
          },
          audio: false,
        });
      } catch (primaryErr) {
        // Fallback if exact environment constraint is rejected on desktop webcams
        const name = primaryErr instanceof DOMException ? primaryErr.name : '';
        if (name === 'OverconstrainedError' || name === 'ConstraintNotSatisfiedError') {
          acquired = await tryAcquire({ video: true, audio: false });
        } else {
          throw primaryErr;
        }
      }

      stopCamera();
      streamRef.current = acquired;
      setStream(acquired);
      setPermission('granted');
      useSafetyStore.setState({ cameraStopped: false });
      useDebugStore.getState().setDebug({
        cameraPermission: 'granted',
        cameraStreamState: `live (${acquired.getVideoTracks()[0]?.label || 'rear camera'})`,
        lastError: null,
      });
      return true;
    } catch (err) {
      const name = err instanceof DOMException ? err.name : (err as { name?: string })?.name ?? '';
      let nextPerm: CameraPermissionState = 'denied';
      let msg = 'Camera permission was denied. Enable camera access or switch to Tabletop Mode.';

      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        nextPerm = 'denied';
        msg = 'Camera permission denied. Allow camera access in browser settings, retry, or use Tabletop Mode.';
      } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        nextPerm = 'no_camera';
        msg = 'No camera device detected on this device. Use Tabletop Mode to play right away.';
      } else if (name === 'NotReadableError' || name === 'TrackStartError') {
        nextPerm = 'in_use';
        msg = 'Camera is currently in use by another app or tab. Close the other app and tap Retry Camera.';
      } else if (err instanceof Error && err.message) {
        msg = err.message;
      }

      setPermission(nextPerm);
      setErrorMessage(msg);
      useDebugStore.getState().setDebug({
        cameraPermission: nextPerm,
        cameraStreamState: 'error',
        lastError: msg,
      });
      return false;
    }
  }, [cameraQuality, stopCamera]);

  return {
    stream,
    permission,
    errorMessage,
    active: stream !== null,
    startCamera,
    stopCamera,
  };
}
