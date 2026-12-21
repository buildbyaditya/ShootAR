import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  CrosshairHitResult,
  DetectedHumanTarget,
  NormRect,
  OpenCvEngineState,
} from '../cv/cvTypes';
import {
  buildPoseHitboxesFromLandmarks,
  hitTestOpenCvTargets,
  lerpRect,
  mapVideoRectToViewportRect,
  rectIoU,
} from '../cv/hitTest';

const POSE_INTERVAL_MS = 50; // ~20 Hz smooth on-device BlazePose tracking without dropping 60 FPS WebGL
const FALLBACK_SAMPLE_W = 288;
const FALLBACK_SAMPLE_H = 162;
const OCCLUSION_GRACE_MS = 220; // Short 220ms occlusion grace prevents single-frame flicker
const EMA_ALPHA = 0.52;

export interface OpenCvDetectorHandle {
  state: OpenCvEngineState;
  backend: 'mediapipe_pose' | 'opencv_fallback' | 'none';
  targets: DetectedHumanTarget[];
  inferenceMs: number;
  errorMessage: string | null;
  /** Strict manual crosshair hit check against the latest live camera real-human targets */
  hitTestCrosshair: (cx?: number, cy?: number) => CrosshairHitResult | null;
}

/**
 * Real-Time On-Device Live Camera Human Recognition Hook.
 * Primary engine: MediaPipe Tasks Vision BlazePose Lite (33 real-time body landmarks
 * hosted locally under `/cv/mediapipe/`) with exact `object-cover` aspect-ratio projection,
 * multi-zone Head/Torso/Limbs hitboxes, EMA temporal smoothing, and 220ms occlusion grace.
 * Automatic fallback: local OpenCV Haar Worker with identical `object-cover` projection.
 * Raw camera frames NEVER leave the device.
 */
export function useOpenCvHumanDetector(
  videoRef: React.RefObject<HTMLVideoElement | null>,
  enabled: boolean,
): OpenCvDetectorHandle {
  const [state, setState] = useState<OpenCvEngineState>('idle');
  const [backend, setBackend] = useState<'mediapipe_pose' | 'opencv_fallback' | 'none'>('none');
  const [targets, setTargets] = useState<DetectedHumanTarget[]>([]);
  const [inferenceMs, setInferenceMs] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const targetsRef = useRef<DetectedHumanTarget[]>([]);
  const nextTrackSeqRef = useRef<number>(1);

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') {
      targetsRef.current = [];
      setTargets([]);
      setState('idle');
      setBackend('none');
      return;
    }

    let cancelled = false;
    let rafId = 0;
    let worker: Worker | null = null;
    let poseLandmarker: {
      detectForVideo: (
        video: HTMLVideoElement,
        timestampMs: number,
      ) => { landmarks?: Array<Array<{ x: number; y: number; visibility?: number }>> };
      close?: () => void;
    } | null = null;

    setState('loading');
    setErrorMessage(null);

    const smoothTrackUpdate = (
      rawDetections: Array<Omit<DetectedHumanTarget, 'trackId' | 'lastSeenTs'>>,
      now: number,
    ): DetectedHumanTarget[] => {
      const prevTracks = targetsRef.current;
      const matched = new Set<string>();
      const nextTracks: DetectedHumanTarget[] = [];

      for (const det of rawDetections) {
        let best: DetectedHumanTarget | null = null;
        let bestIoU = 0.18;
        for (const tr of prevTracks) {
          if (matched.has(tr.trackId)) continue;
          const score = Math.max(
            rectIoU(tr.fullBox, det.fullBox),
            rectIoU(tr.headBox, det.headBox),
          );
          if (score > bestIoU) {
            bestIoU = score;
            best = tr;
          }
        }
        if (best) {
          matched.add(best.trackId);
          nextTracks.push({
            trackId: best.trackId,
            headBox: lerpRect(best.headBox, det.headBox, EMA_ALPHA),
            bodyBox: lerpRect(best.bodyBox, det.bodyBox, EMA_ALPHA),
            limbBoxes: det.limbBoxes,
            fullBox: lerpRect(best.fullBox, det.fullBox, EMA_ALPHA),
            confidence: Math.max(best.confidence * 0.72, det.confidence),
            lastSeenTs: now,
            keypoints: det.keypoints,
          });
        } else {
          nextTracks.push({
            trackId: `human_${nextTrackSeqRef.current++}`,
            headBox: det.headBox,
            bodyBox: det.bodyBox,
            limbBoxes: det.limbBoxes,
            fullBox: det.fullBox,
            confidence: det.confidence,
            lastSeenTs: now,
            keypoints: det.keypoints,
          });
        }
      }

      // 220ms occlusion grace window so live camera humans do not flicker between frames
      for (const tr of prevTracks) {
        if (!matched.has(tr.trackId) && now - tr.lastSeenTs < OCCLUSION_GRACE_MS) {
          nextTracks.push(tr);
        }
      }

      const capped = nextTracks.slice(0, 6);
      targetsRef.current = capped;
      setTargets(capped);
      return capped;
    };

    const startOpenCvFallback = () => {
      if (cancelled || typeof Worker === 'undefined') return;
      try {
        worker = new Worker('/cv/cvHumanWorker.js');
      } catch (err) {
        setState('error');
        setErrorMessage(err instanceof Error ? err.message : 'Vision worker unavailable');
        return;
      }

      let ready = false;
      let busy = false;
      const offscreen = document.createElement('canvas');
      offscreen.width = FALLBACK_SAMPLE_W;
      offscreen.height = FALLBACK_SAMPLE_H;
      const ctx = offscreen.getContext('2d', { willReadFrequently: true });

      worker.onmessage = (e: MessageEvent) => {
        if (cancelled) return;
        const msg = e.data;
        if (!msg) return;
        if (msg.type === 'ready') {
          ready = true;
          setBackend('opencv_fallback');
          setState('ready');
        } else if (msg.type === 'detections') {
          busy = false;
          const vid = videoRef.current;
          const vw = vid?.videoWidth || FALLBACK_SAMPLE_W;
          const vh = vid?.videoHeight || FALLBACK_SAMPLE_H;
          const cw = vid?.clientWidth || window.innerWidth;
          const ch = vid?.clientHeight || window.innerHeight;
          const rawList = (msg.targets ?? []) as Array<{
            headBox: NormRect;
            bodyBox: NormRect;
            fullBox: NormRect;
            confidence: number;
          }>;
          const projected: Array<Omit<DetectedHumanTarget, 'trackId' | 'lastSeenTs'>> = [];
          for (const d of rawList) {
            const hb = mapVideoRectToViewportRect(d.headBox, vw, vh, cw, ch);
            const bb = mapVideoRectToViewportRect(d.bodyBox, vw, vh, cw, ch);
            const fb = mapVideoRectToViewportRect(d.fullBox, vw, vh, cw, ch);
            if (hb && bb && fb) {
              projected.push({
                headBox: hb,
                bodyBox: bb,
                limbBoxes: [],
                fullBox: fb,
                confidence: d.confidence,
              });
            }
          }
          smoothTrackUpdate(projected, performance.now());
          if (typeof msg.inferenceMs === 'number') setInferenceMs(msg.inferenceMs);
        } else if (msg.type === 'error') {
          busy = false;
          setState('error');
          setErrorMessage(msg.message ?? 'OpenCV fallback error');
        }
      };

      worker.postMessage({ type: 'init' });

      let lastSent = 0;
      const tickFallback = (now: number) => {
        if (cancelled) return;
        rafId = requestAnimationFrame(tickFallback);
        if (!ready || busy || !ctx || now - lastSent < 75) return;
        const vid = videoRef.current;
        if (!vid || vid.readyState < 2 || vid.videoWidth <= 0 || vid.videoHeight <= 0) return;
        lastSent = now;
        try {
          ctx.drawImage(vid, 0, 0, FALLBACK_SAMPLE_W, FALLBACK_SAMPLE_H);
          const img = ctx.getImageData(0, 0, FALLBACK_SAMPLE_W, FALLBACK_SAMPLE_H);
          busy = true;
          worker!.postMessage(
            { type: 'frame', buffer: img.data.buffer, width: FALLBACK_SAMPLE_W, height: FALLBACK_SAMPLE_H },
            [img.data.buffer],
          );
        } catch {
          busy = false;
        }
      };
      rafId = requestAnimationFrame(tickFallback);
    };

    const startMediaPipePose = async () => {
      try {
        const visionMod = await import('@mediapipe/tasks-vision');
        if (cancelled) return;
        const fileset = await visionMod.FilesetResolver.forVisionTasks('/cv/mediapipe');
        if (cancelled) return;

        try {
          poseLandmarker = await visionMod.PoseLandmarker.createFromOptions(fileset, {
            baseOptions: {
              modelAssetPath: '/cv/mediapipe/pose_landmarker_lite.task',
              delegate: 'GPU',
            },
            runningMode: 'VIDEO',
            numPoses: 3,
            minPoseDetectionConfidence: 0.45,
            minPosePresenceConfidence: 0.45,
            minTrackingConfidence: 0.45,
          });
        } catch {
          // Seamless CPU delegate fallback when mobile WebGL GPU delegate is busy
          poseLandmarker = await visionMod.PoseLandmarker.createFromOptions(fileset, {
            baseOptions: {
              modelAssetPath: '/cv/mediapipe/pose_landmarker_lite.task',
              delegate: 'CPU',
            },
            runningMode: 'VIDEO',
            numPoses: 3,
            minPoseDetectionConfidence: 0.45,
            minPosePresenceConfidence: 0.45,
            minTrackingConfidence: 0.45,
          });
        }

        if (cancelled) {
          poseLandmarker?.close?.();
          return;
        }

        setBackend('mediapipe_pose');
        setState('ready');

        let lastRunMs = 0;
        let lastVideoTime = -1;

        const tickPose = (now: number) => {
          if (cancelled) return;
          rafId = requestAnimationFrame(tickPose);
          if (!poseLandmarker || now - lastRunMs < POSE_INTERVAL_MS) return;

          const vid = videoRef.current;
          if (!vid || vid.readyState < 2 || vid.videoWidth <= 0 || vid.videoHeight <= 0) return;
          if (vid.currentTime === lastVideoTime) return;

          lastVideoTime = vid.currentTime;
          lastRunMs = now;

          const t0 = performance.now();
          try {
            const result = poseLandmarker.detectForVideo(vid, Math.round(now));
            const viewW = vid.clientWidth || window.innerWidth;
            const viewH = vid.clientHeight || window.innerHeight;
            const dets: Array<Omit<DetectedHumanTarget, 'trackId' | 'lastSeenTs'>> = [];

            for (const pose of result.landmarks ?? []) {
              const built = buildPoseHitboxesFromLandmarks(
                pose,
                vid.videoWidth,
                vid.videoHeight,
                viewW,
                viewH,
              );
              if (built) dets.push(built);
            }

            smoothTrackUpdate(dets, now);
            setInferenceMs(Math.round(performance.now() - t0));
          } catch {
            // Skip single bad video frame cleanly
          }
        };

        rafId = requestAnimationFrame(tickPose);
      } catch {
        if (!cancelled) {
          startOpenCvFallback();
        }
      }
    };

    void startMediaPipePose();

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      poseLandmarker?.close?.();
      poseLandmarker = null;
      worker?.terminate();
      worker = null;
      targetsRef.current = [];
      setTargets([]);
    };
  }, [enabled, videoRef]);

  const hitTestCrosshair = useCallback((cx = 0.5, cy = 0.5): CrosshairHitResult | null => {
    return hitTestOpenCvTargets(targetsRef.current, cx, cy);
  }, []);

  return {
    state,
    backend,
    targets,
    inferenceMs,
    errorMessage,
    hitTestCrosshair,
  };
}
