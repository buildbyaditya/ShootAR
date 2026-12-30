import { useCallback, useEffect, useRef, useState } from 'react';
import { VisionTracker } from '../vision/VisionTracker';
import {
  VISION_CONFIG,
  type CameraFacingMode,
  type HitResult,
  type TrackedTarget,
  type VisionConfig,
  type VisionMetrics,
} from '../vision/types';

export interface UseVisionTrackerOptions {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  initialFacingMode?: CameraFacingMode;
  autoStart?: boolean;
  /** Optional external camera stream (when camera stream is owned by parent camera hook) */
  externalStream?: MediaStream | null;
  /** Optional frame callback executed inside the 60-FPS rAF loop (zero React re-renders) */
  onTargetsUpdated?: (targets: TrackedTarget[], nowMs: number, dtSec: number) => void;
  config?: Partial<VisionConfig>;
}

export interface UseVisionTrackerReturn {
  targetsRef: React.MutableRefObject<TrackedTarget[]>;
  metricsRef: React.MutableRefObject<VisionMetrics>;
  checkHit: (
    x: number,
    y: number,
    radiusPx?: number,
    includeImmune?: boolean,
    allowHeadshots?: boolean,
  ) => HitResult;
  start: (overrideFacing?: CameraFacingMode) => Promise<void>;
  stop: () => void;
  switchCamera: () => Promise<void>;
  facingMode: CameraFacingMode;
  isReady: boolean;
  isLoading: boolean;
  error: string | null;
  debugMode: boolean;
  setDebugMode: React.Dispatch<React.SetStateAction<boolean>>;
}

function stopStreamTracks(stream: MediaStream | null): void {
  if (!stream) return;
  for (const track of stream.getTracks()) {
    try {
      track.stop();
    } catch {
      // Track already stopped
    }
  }
}

function formatCameraError(err: unknown): string {
  if (typeof window !== 'undefined') {
    const isSecure = Boolean(
      window.isSecureContext ||
        window.location.hostname === 'localhost' ||
        window.location.hostname === '127.0.0.1',
    );
    if (!isSecure) {
      return 'Camera requires HTTPS (secure context). Open via HTTPS to enable live camera tracking.';
    }
  }
  const name = err instanceof DOMException ? err.name : (err as { name?: string })?.name ?? '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return 'Camera permission denied. Allow camera access in browser settings and retry.';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'No camera detected on this device.';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'Camera is currently in use by another app or tab. Close it and retry.';
  }
  return err instanceof Error && err.message ? err.message : 'Unable to start camera tracking.';
}

/**
 * React 18/19 StrictMode-safe hook managing live camera streams (front/rear switching),
 * MediaPipe `VisionTracker` (PoseLandmarker + FaceDetector), and a 60-FPS inference loop
 * with ZERO 60-FPS React re-renders (`targetsRef` + `metricsRef` only!).
 */
export function useVisionTracker(options: UseVisionTrackerOptions): UseVisionTrackerReturn {
  const {
    videoRef,
    initialFacingMode = 'environment',
    autoStart = false,
    externalStream = null,
    onTargetsUpdated,
    config,
  } = options;

  const [facingMode, setFacingMode] = useState<CameraFacingMode>(initialFacingMode);
  const [isReady, setIsReady] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [debugMode, setDebugMode] = useState(false);

  const targetsRef = useRef<TrackedTarget[]>([]);
  const metricsRef = useRef<VisionMetrics>({
    fps: 0,
    inferenceMs: 0,
    activeDelegate: 'UNINITIALIZED',
    targetCount: 0,
  });

  const trackerRef = useRef<VisionTracker | null>(null);
  const ownedStreamRef = useRef<MediaStream | null>(null);
  const rafIdRef = useRef<number>(0);
  const instanceRunIdRef = useRef<number>(0);
  const facingModeRef = useRef<CameraFacingMode>(facingMode);
  facingModeRef.current = facingMode;

  const viewportRef = useRef<{ width: number; height: number }>({
    width: typeof window !== 'undefined' ? window.innerWidth : 960,
    height: typeof window !== 'undefined' ? window.innerHeight : 540,
  });

  const onTargetsUpdatedRef = useRef(onTargetsUpdated);
  onTargetsUpdatedRef.current = onTargetsUpdated;
  const configRef = useRef(config);
  configRef.current = config;

  // Track viewport size accurately across resizes & mobile orientation changes
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const updateViewport = () => {
      const vid = videoRef.current;
      viewportRef.current = {
        width: Math.max(1, vid?.clientWidth || window.innerWidth || 960),
        height: Math.max(1, vid?.clientHeight || window.innerHeight || 540),
      };
    };

    updateViewport();
    window.addEventListener('resize', updateViewport);
    window.addEventListener('orientationchange', updateViewport);

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && videoRef.current) {
      ro = new ResizeObserver(updateViewport);
      ro.observe(videoRef.current);
    }

    return () => {
      window.removeEventListener('resize', updateViewport);
      window.removeEventListener('orientationchange', updateViewport);
      ro?.disconnect();
    };
  }, [videoRef]);

  const stop = useCallback(() => {
    instanceRunIdRef.current += 1;
    if (rafIdRef.current) {
      cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = 0;
    }
    stopStreamTracks(ownedStreamRef.current);
    ownedStreamRef.current = null;

    const vid = videoRef.current;
    if (vid && !externalStream) {
      vid.srcObject = null;
    }

    trackerRef.current?.dispose();
    trackerRef.current = null;
    targetsRef.current = [];
    metricsRef.current = {
      fps: 0,
      inferenceMs: 0,
      activeDelegate: 'UNINITIALIZED',
      targetCount: 0,
    };
    setIsReady(false);
    setIsLoading(false);
  }, [videoRef, externalStream]);

  const startLoop = useCallback(
    (runId: number) => {
      let lastFrameMs = performance.now();
      let fpsFrames = 0;
      let fpsWindowStart = lastFrameMs;

      const tick = (nowMs: number) => {
        if (runId !== instanceRunIdRef.current) return;
        rafIdRef.current = requestAnimationFrame(tick);

        const dtSec = Math.min(0.1, Math.max(0.001, (nowMs - lastFrameMs) / 1000));
        lastFrameMs = nowMs;

        fpsFrames += 1;
        if (nowMs - fpsWindowStart >= 500) {
          metricsRef.current.fps = Math.round((fpsFrames * 1000) / (nowMs - fpsWindowStart));
          fpsFrames = 0;
          fpsWindowStart = nowMs;
        }

        const tracker = trackerRef.current;
        const vid = videoRef.current;
        if (tracker && vid && vid.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && vid.videoWidth > 0) {
          const vw = vid.clientWidth || viewportRef.current.width || window.innerWidth;
          const vh = vid.clientHeight || viewportRef.current.height || window.innerHeight;
          const detected = tracker.detectFrame(vid, vw, vh, facingModeRef.current, nowMs);
          targetsRef.current = detected;
          metricsRef.current.inferenceMs = tracker.getLastInferenceMs();
          metricsRef.current.activeDelegate = tracker.activeDelegate;
          metricsRef.current.activeModels = tracker.activeModels;
          metricsRef.current.targetCount = detected.length;
        }

        onTargetsUpdatedRef.current?.(targetsRef.current, nowMs, dtSec);
      };

      rafIdRef.current = requestAnimationFrame(tick);
    },
    [videoRef],
  );

  const start = useCallback(
    async (overrideFacing?: CameraFacingMode) => {
      const targetFacing = overrideFacing ?? facingModeRef.current;
      const runId = ++instanceRunIdRef.current;

      if (rafIdRef.current) {
        cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = 0;
      }

      setIsLoading(true);
      setError(null);

      try {
        // 1. Acquire camera stream (unless an active externalStream is supplied)
        let activeStream = externalStream;
        if (!activeStream) {
          if (typeof window !== 'undefined') {
            const isSecure = Boolean(
              window.isSecureContext ||
                window.location.hostname === 'localhost' ||
                window.location.hostname === '127.0.0.1',
            );
            if (!isSecure) {
              throw new Error('Camera requires HTTPS (secure context).');
            }
          }
          if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
            throw new Error('Camera API is unavailable in this browser.');
          }

          // Stop previous tracks BEFORE requesting the new facingMode stream (prevents mobile NotReadableError!)
          stopStreamTracks(ownedStreamRef.current);
          ownedStreamRef.current = null;

          const constraints: MediaStreamConstraints = {
            audio: false,
            video: {
              facingMode: { ideal: targetFacing },
              width: { ideal: 1280 },
              height: { ideal: 720 },
              frameRate: { ideal: 30, max: 60 },
            },
          };

          let acquired: MediaStream;
          try {
            acquired = await navigator.mediaDevices.getUserMedia(constraints);
          } catch (primaryErr) {
            const name = primaryErr instanceof DOMException ? primaryErr.name : '';
            if (name === 'OverconstrainedError' || name === 'ConstraintNotSatisfiedError') {
              acquired = await navigator.mediaDevices.getUserMedia({ audio: false, video: true });
            } else {
              throw primaryErr;
            }
          }

          // StrictMode unmount/supersede guard right after getUserMedia await!
          if (runId !== instanceRunIdRef.current) {
            stopStreamTracks(acquired);
            return;
          }

          ownedStreamRef.current = acquired;
          activeStream = acquired;
        }

        // Attach stream with mandatory iOS Safari / Chrome inline playback attributes
        const vid = videoRef.current;
        if (vid && activeStream) {
          vid.playsInline = true;
          vid.setAttribute('playsinline', 'true');
          vid.setAttribute('webkit-playsinline', 'true');
          vid.muted = true;
          vid.autoplay = true;
          if (vid.srcObject !== activeStream) {
            vid.srcObject = activeStream;
          }
          try {
            await vid.play();
          } catch {
            // Autoplay fallback handled once user taps screen
          }
        }

        if (runId !== instanceRunIdRef.current) {
          if (!externalStream) {
            stopStreamTracks(ownedStreamRef.current);
            ownedStreamRef.current = null;
          }
          return;
        }

        // 2. Initialize singleton MediaPipe VisionTracker (if not already live)
        if (!trackerRef.current) {
          const created = await VisionTracker.create(configRef.current);
          // StrictMode unmount/supersede guard right after WASM/model await!
          if (runId !== instanceRunIdRef.current) {
            created.dispose();
            return;
          }
          trackerRef.current = created;
        }

        metricsRef.current.activeDelegate = trackerRef.current.activeDelegate;
        setFacingMode(targetFacing);
        setIsLoading(false);
        setIsReady(true);

        // 3. Kick off zero-rerender 60-FPS loop
        startLoop(runId);
      } catch (err) {
        if (runId !== instanceRunIdRef.current) return;
        setError(formatCameraError(err));
        setIsLoading(false);
        setIsReady(false);
      }
    },
    [externalStream, videoRef, startLoop],
  );

  const switchCamera = useCallback(async () => {
    const nextFacing: CameraFacingMode =
      facingModeRef.current === 'environment' ? 'user' : 'environment';
    facingModeRef.current = nextFacing;
    setFacingMode(nextFacing);
    await start(nextFacing);
  }, [start]);

  // Auto-start when requested (or when externalStream becomes available) + StrictMode cleanup
  useEffect(() => {
    if (!autoStart) {
      stop();
      return;
    }
    void start(facingModeRef.current);
    return () => {
      stop();
    };
  }, [autoStart, externalStream, start, stop]);

  const checkHit = useCallback(
    (
      x: number,
      y: number,
      radiusPx: number = VISION_CONFIG.hitCheckRadiusPx,
      includeImmune = false,
      allowHeadshots = true,
    ): HitResult => {
      const tracker = trackerRef.current;
      if (tracker) {
        return tracker.checkHit(x, y, radiusPx, includeImmune, allowHeadshots);
      }
      return {
        hit: false,
        zone: 'miss',
        targetId: null,
        hitX: x,
        hitY: y,
        target: null,
      };
    },
    [],
  );

  return {
    targetsRef,
    metricsRef,
    checkHit,
    start,
    stop,
    switchCamera,
    facingMode,
    isReady,
    isLoading,
    error,
    debugMode,
    setDebugMode,
  };
}
