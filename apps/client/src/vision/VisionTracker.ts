import {
  FaceDetector,
  FilesetResolver,
  ObjectDetector,
  PoseLandmarker,
  type Detection,
  type NormalizedLandmark,
} from '@mediapipe/tasks-vision';
import {
  circleIntersectsBox,
  pointInHeadCore,
  computeBoxIoU,
  computeCoverProjection,
  createBoundingBox,
  expandBoundingBox,
  lerpBoundingBox,
  mapFacePixelBoxToScreen,
  mapNormalizedLandmarkToScreen,
  unionBoundingBoxes,
  type CoverProjection,
  type ScreenPoint,
} from './CoordinateMapper';
import {
  COMBAT_CONFIG,
  MEDIAPIPE_ASSETS,
  VISION_CONFIG,
  type BoundingBox,
  type CameraFacingMode,
  type HitResult,
  type MoveDirection,
  type PoseScreenPoint,
  type TargetPosture,
  type TrackedTarget,
  type VisionConfig,
} from './types';

export interface RawPoseCandidate {
  landmarks: ReadonlyArray<{ x: number; y: number; visibility?: number }>;
}

export interface RawFaceCandidate {
  originX: number;
  originY: number;
  width: number;
  height: number;
  score: number;
}

export interface RawPersonBoxCandidate {
  originX: number;
  originY: number;
  width: number;
  height: number;
  score: number;
}

interface BuiltRawTarget {
  fullBox: BoundingBox;
  headBox: BoundingBox;
  bodyBox: BoundingBox;
  limbBoxes: BoundingBox[];
  poseScreenPoints: PoseScreenPoint[];
  confidence: number;
  headSource: 'face_detector' | 'pose_fallback' | 'object_fallback';
  shoulderY: number | null;
  torsoHeight: number | null;
  shoulderSpan: number | null;
}

interface InternalTargetTrack {
  target: TrackedTarget;
  standingTorsoHeight: number;
  standingShoulderY: number;
  prevCenterX: number;
  prevCenterY: number;
  prevTimestampMs: number;
}

const HEAD_INDICES = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;
const LIMB_CHAINS: ReadonlyArray<readonly [number, number]> = [
  [11, 13], // Left upper arm
  [13, 15], // Left forearm
  [12, 14], // Right upper arm
  [14, 16], // Right forearm
  [23, 25], // Left thigh
  [25, 27], // Left shin
  [24, 26], // Right thigh
  [26, 28], // Right shin
];

/**
 * Pure, framework-agnostic triple-model MediaPipe VisionTracker wrapping:
 *  - `PoseLandmarker` (`pose_landmarker_full.task` w/ auto fallback to `pose_landmarker_lite.task`)
 *    for full body, torso, limbs, posture & anatomical cranial head estimation
 *  - `FaceDetector` (`blaze_face_short_range.tflite`) for tight close/mid-range headshot boxes
 *  - `ObjectDetector` (`efficientdet_lite0.tflite`, `categoryAllowlist: ['person']`) as a
 *    distant/back-turned/occluded human fallback running every 3rd inference frame.
 *
 * Includes GPU -> CPU automatic fallback, frame deduplication, monotonic timestamps,
 * IoU + centroid identity association, adaptive One-Euro-style smoothing, occlusion grace,
 * velocity/posture analysis, and precision `checkHit(x, y)` registration.
 */
export class VisionTracker {
  public readonly config: VisionConfig;
  public activeDelegate: 'GPU' | 'CPU' | 'UNINITIALIZED' = 'UNINITIALIZED';
  public activeModels = 'uninitialized';

  private poseLandmarker: PoseLandmarker | null = null;
  private faceDetector: FaceDetector | null = null;
  private objectDetector: ObjectDetector | null = null;
  private disposed = false;

  private lastVideoTime = -1;
  private lastTimestampMs = 0;
  private lastInferenceAtMs = 0;
  private lastInferenceMs = 0;
  private smoothedInferenceMs = 45;
  private frameCounter = 0;
  private lastRawPersons: RawPersonBoxCandidate[] = [];
  private cvCanvas: HTMLCanvasElement | null = null;
  private cvCtx: CanvasRenderingContext2D | null = null;
  private nextTargetId = 1;

  private tracks: InternalTargetTrack[] = [];
  private cachedTargets: TrackedTarget[] = [];

  // Reusable zero-allocation scratch objects for hot 60-FPS loop
  private readonly projScratch: CoverProjection = {
    videoW: 1,
    videoH: 1,
    viewW: 1,
    viewH: 1,
    scale: 1,
    renderedW: 1,
    renderedH: 1,
    offsetX: 0,
    offsetY: 0,
    isMirrored: false,
  };
  private readonly ptScratch: ScreenPoint = { x: 0, y: 0 };

  constructor(configOverrides?: Partial<VisionConfig>) {
    this.config = { ...VISION_CONFIG, ...configOverrides };
  }

  /**
   * Initializes MediaPipe WASM fileset + PoseLandmarker + FaceDetector with automatic GPU -> CPU fallback.
   */
  public static async create(configOverrides?: Partial<VisionConfig>): Promise<VisionTracker> {
    const tracker = new VisionTracker(configOverrides);
    await tracker.init();
    return tracker;
  }

  public async init(): Promise<void> {
    if (this.disposed) return;

    // Load exact version-matched same-origin WASM & models first (zero CORS, instant from Cloudflare Pages!),
    // with automatic fallback to official MediaPipe CDN URLs if local assets are unavailable.
    const tryInitFromSource = async (
      wasmRoot: string,
      poseFullUrl: string,
      poseLiteUrl: string,
      faceUrl: string,
      objectUrl: string,
    ): Promise<boolean> => {
      const fileset = await FilesetResolver.forVisionTasks(wasmRoot);
      if (this.disposed) return true;

      const buildFaceCpu = async (): Promise<FaceDetector | null> => {
        try {
          // Run tiny 229KB BlazeFace on CPU WASM (<2ms!) so it NEVER collides with Three.js / Pose GPU WebGL contexts!
          return await FaceDetector.createFromOptions(fileset, {
            baseOptions: {
              modelAssetPath: faceUrl,
              delegate: 'CPU',
            },
            runningMode: 'VIDEO',
            minDetectionConfidence: this.config.minFaceDetectionConfidence,
            minSuppressionThreshold: this.config.faceMinSuppressionThreshold,
          });
        } catch (faceErr) {
          console.warn('[ShootAR Vision] FaceDetector fallback skipped:', faceErr);
          return null;
        }
      };

      const buildObjectCpu = async (): Promise<ObjectDetector | null> => {
        try {
          // Person-only EfficientDet fallback catches distant/back-turned/side-profile humans
          return await ObjectDetector.createFromOptions(fileset, {
            baseOptions: {
              modelAssetPath: objectUrl,
              delegate: 'CPU',
            },
            runningMode: 'VIDEO',
            scoreThreshold: this.config.objectMinScore,
            maxResults: this.config.maxTargets + 2,
            categoryAllowlist: ['person'],
          });
        } catch (objErr) {
          console.warn('[ShootAR Vision] ObjectDetector person fallback skipped:', objErr);
          return null;
        }
      };

      const buildPose = async (modelUrl: string, delegate: 'GPU' | 'CPU') =>
        PoseLandmarker.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath: modelUrl,
            delegate,
          },
          runningMode: 'VIDEO',
          numPoses: this.config.maxTargets,
          minPoseDetectionConfidence: this.config.minPoseDetectionConfidence,
          minPosePresenceConfidence: this.config.minPosePresenceConfidence,
          minTrackingConfidence: this.config.minTrackingConfidence,
          outputSegmentationMasks: false,
        });

      const isMobileDevice =
        typeof navigator !== 'undefined' &&
        ((navigator.maxTouchPoints ?? 0) > 0 || (navigator.hardwareConcurrency ?? 8) <= 6);
      const poseAttempts: Array<{ url: string; delegate: 'GPU' | 'CPU'; label: string }> = isMobileDevice
        ? [
            // On mobile, PoseLite is ~3x faster and avoids fighting Three.js for GPU bandwidth/VRAM
            { url: poseLiteUrl, delegate: 'GPU', label: 'PoseLite' },
            { url: poseLiteUrl, delegate: 'CPU', label: 'PoseLite' },
            { url: poseFullUrl, delegate: 'GPU', label: 'PoseFull' },
            { url: poseFullUrl, delegate: 'CPU', label: 'PoseFull' },
          ]
        : [
            { url: poseFullUrl, delegate: 'GPU', label: 'PoseFull' },
            { url: poseFullUrl, delegate: 'CPU', label: 'PoseFull' },
            { url: poseLiteUrl, delegate: 'GPU', label: 'PoseLite' },
            { url: poseLiteUrl, delegate: 'CPU', label: 'PoseLite' },
          ];

      let pose: PoseLandmarker | null = null;
      let chosenDelegate: 'GPU' | 'CPU' = 'CPU';
      let chosenPoseLabel = 'PoseLite';
      let lastErr: unknown = null;

      for (const opt of poseAttempts) {
        try {
          pose = await buildPose(opt.url, opt.delegate);
          chosenDelegate = opt.delegate;
          chosenPoseLabel = opt.label;
          break;
        } catch (err) {
          lastErr = err;
          console.warn(`[ShootAR Vision] ${opt.label} (${opt.delegate}) failed; trying next fallback.`, err);
          if (this.disposed) return true;
        }
      }

      if (!pose) {
        throw lastErr ?? new Error('Unable to initialize PoseLandmarker');
      }

      const [face, obj] = await Promise.all([buildFaceCpu(), buildObjectCpu()]);
      if (this.disposed) {
        pose.close();
        face?.close();
        obj?.close();
        return true;
      }

      this.poseLandmarker = pose;
      this.faceDetector = face;
      this.objectDetector = obj;
      this.activeDelegate = chosenDelegate;
      this.activeModels = [chosenPoseLabel, face ? 'Face' : null, obj ? 'PersonDet' : null]
        .filter(Boolean)
        .join('+');
      return true;
    };

    try {
      await tryInitFromSource(
        MEDIAPIPE_ASSETS.LOCAL_WASM_PATH,
        MEDIAPIPE_ASSETS.LOCAL_POSE_FULL_MODEL_URL,
        MEDIAPIPE_ASSETS.LOCAL_POSE_MODEL_URL,
        MEDIAPIPE_ASSETS.LOCAL_FACE_MODEL_URL,
        MEDIAPIPE_ASSETS.LOCAL_OBJECT_MODEL_URL,
      );
    } catch (localErr) {
      console.warn('[ShootAR Vision] Local MediaPipe assets failed, retrying official CDN.', localErr);
      if (this.disposed) return;
      await tryInitFromSource(
        MEDIAPIPE_ASSETS.WASM_PATH,
        MEDIAPIPE_ASSETS.POSE_FULL_MODEL_URL,
        MEDIAPIPE_ASSETS.POSE_MODEL_URL,
        MEDIAPIPE_ASSETS.FACE_MODEL_URL,
        MEDIAPIPE_ASSETS.OBJECT_MODEL_URL,
      );
    }
  }

  public getLastInferenceMs(): number {
    return this.lastInferenceMs;
  }

  public getTargets(): TrackedTarget[] {
    return this.cachedTargets;
  }

  /**
   * Executes one frame of dual-model Pose + Face detection with frame deduplication
   * and strictly monotonic timestamps. Returns live reference to tracked targets array.
   */
  public detectFrame(
    video: HTMLVideoElement,
    viewW: number,
    viewH: number,
    facingMode: CameraFacingMode,
    nowMs = performance.now(),
  ): TrackedTarget[] {
    if (this.disposed || !this.poseLandmarker) {
      return this.cachedTargets;
    }

    if (
      video.paused ||
      video.ended ||
      video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA ||
      video.videoWidth <= 0 ||
      video.videoHeight <= 0
    ) {
      return this.cachedTargets;
    }

    // Frame deduplication SAFE for live MediaStream on iOS Safari / Android Chrome:
    // On some mobile browsers `video.currentTime` stays at 0 for live MediaStreams!
    // Self-throttle inference cadence proportionally to measured latency so Three.js + touch HUD stay silky!
    if (video.currentTime > 0 && video.currentTime === this.lastVideoTime) {
      return this.cachedTargets;
    }
    const minIntervalMs = Math.max(66, Math.min(260, this.smoothedInferenceMs * 2.4));
    if (nowMs - this.lastInferenceAtMs < minIntervalMs) {
      return this.cachedTargets;
    }
    this.lastVideoTime = video.currentTime;
    this.lastInferenceAtMs = nowMs;

    // Strictly monotonic integer timestamp required by MediaPipe VIDEO graphs
    const timestampMs = Math.max(Math.round(nowMs), this.lastTimestampMs + 1);
    this.lastTimestampMs = timestampMs;

    // Downscale camera frame into a tiny reusable <=480px-wide offscreen canvas before MediaPipe inference:
    // keeps the visible rear-camera feed crystal-clear while slashing WASM/GPU pixel copy by up to 7x!
    const maxCvWidth = 480;
    let source: HTMLVideoElement | HTMLCanvasElement = video;
    let srcW = video.videoWidth;
    let srcH = video.videoHeight;
    if (typeof document !== 'undefined' && video.videoWidth > maxCvWidth) {
      const targetW = maxCvWidth;
      const targetH = Math.max(1, Math.round((video.videoHeight / video.videoWidth) * targetW));
      if (!this.cvCanvas) {
        this.cvCanvas = document.createElement('canvas');
        this.cvCtx = this.cvCanvas.getContext('2d', { alpha: false });
      }
      if (this.cvCtx) {
        if (this.cvCanvas.width !== targetW || this.cvCanvas.height !== targetH) {
          this.cvCanvas.width = targetW;
          this.cvCanvas.height = targetH;
        }
        this.cvCtx.drawImage(video, 0, 0, targetW, targetH);
        source = this.cvCanvas;
        srcW = targetW;
        srcH = targetH;
      }
    }

    const t0 = performance.now();
    let rawPoses: NormalizedLandmark[][] = [];
    let rawFaceDetections: Detection[] = [];

    try {
      const poseRes = this.poseLandmarker.detectForVideo(source, timestampMs);
      rawPoses = poseRes.landmarks ?? [];
    } catch {
      rawPoses = [];
    }

    if (this.faceDetector) {
      try {
        const faceRes = this.faceDetector.detectForVideo(source, timestampMs);
        rawFaceDetections = faceRes.detections ?? [];
      } catch {
        rawFaceDetections = [];
      }
    }

    const rawFaces: RawFaceCandidate[] = [];
    for (const det of rawFaceDetections) {
      const bb = det.boundingBox;
      if (!bb || bb.width <= 0 || bb.height <= 0) continue;
      rawFaces.push({
        originX: bb.originX,
        originY: bb.originY,
        width: bb.width,
        height: bb.height,
        score: det.categories?.[0]?.score ?? 0.75,
      });
    }

    // Run heavy EfficientDet CPU fallback ONLY when Pose found 0 humans (avoids periodic freeze spikes!)
    this.frameCounter += 1;
    const runObjThisFrame =
      this.objectDetector &&
      rawPoses.length === 0 &&
      this.frameCounter % this.config.objectDetectIntervalFrames === 0;
    if (runObjThisFrame && this.objectDetector) {
      try {
        const objRes = this.objectDetector.detectForVideo(source, timestampMs);
        const persons: RawPersonBoxCandidate[] = [];
        for (const det of objRes.detections ?? []) {
          const cat = det.categories?.[0];
          const label = cat?.categoryName?.toLowerCase() ?? '';
          if (label && label !== 'person') continue;
          const bb = det.boundingBox;
          if (!bb || bb.width <= 0 || bb.height <= 0) continue;
          persons.push({
            originX: bb.originX,
            originY: bb.originY,
            width: bb.width,
            height: bb.height,
            score: cat?.score ?? 0.5,
          });
        }
        this.lastRawPersons = persons;
      } catch {
        this.lastRawPersons = [];
      }
    } else if (rawPoses.length > 0 || !this.objectDetector) {
      this.lastRawPersons = [];
    }

    const result = this.processRawDetections(
      rawPoses.map((landmarks) => ({ landmarks })),
      rawFaces,
      srcW,
      srcH,
      viewW,
      viewH,
      facingMode,
      timestampMs,
      this.lastRawPersons,
    );

    const infMs = performance.now() - t0;
    this.lastInferenceMs = Math.round(infMs * 10) / 10;
    this.smoothedInferenceMs = this.smoothedInferenceMs * 0.75 + infMs * 0.25;
    return result;
  }

  /**
   * Pure deterministic fusion + tracking step: converts raw Pose landmarks, Face boxes,
   * and optional person ObjectDetector boxes into smoothed, ID-persistent `TrackedTarget[]`
   * with velocity, direction, and posture. Exposed publicly for deterministic unit testing.
   */
  public processRawDetections(
    poses: ReadonlyArray<RawPoseCandidate>,
    faces: ReadonlyArray<RawFaceCandidate>,
    videoW: number,
    videoH: number,
    viewW: number,
    viewH: number,
    facingMode: CameraFacingMode,
    timestampMs: number,
    persons: ReadonlyArray<RawPersonBoxCandidate> = [],
  ): TrackedTarget[] {
    const proj = computeCoverProjection(videoW, videoH, viewW, viewH, facingMode, this.projScratch);
    const visThresh = this.config.landmarkVisibilityThreshold;

    // 1. Project all BlazeFace boxes into CSS viewport pixels
    const screenFaces: Array<{ box: BoundingBox; score: number; used: boolean }> = [];
    for (const f of faces) {
      const mapped = mapFacePixelBoxToScreen(f.originX, f.originY, f.width, f.height, proj);
      if (mapped) {
        screenFaces.push({ box: mapped, score: f.score, used: false });
      }
    }

    const builtTargets: BuiltRawTarget[] = [];

    // 2. Process every PoseLandmarker person and fuse with closest FaceDetector box
    for (const pose of poses) {
      const lms = pose.landmarks;
      if (!lms || lms.length < 25) continue;

      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      let visSum = 0;
      let visCount = 0;

      const screenPts: PoseScreenPoint[] = new Array(lms.length);
      for (let i = 0; i < lms.length; i++) {
        const lm = lms[i]!;
        const vis = lm.visibility ?? 1.0;
        const p = mapNormalizedLandmarkToScreen(lm.x, lm.y, proj, this.ptScratch);
        screenPts[i] = { x: p.x, y: p.y, visibility: vis };
        if (vis >= visThresh) {
          if (p.x < minX) minX = p.x;
          if (p.y < minY) minY = p.y;
          if (p.x > maxX) maxX = p.x;
          if (p.y > maxY) maxY = p.y;
          visSum += vis;
          visCount++;
        }
      }

      if (visCount < 4 || !Number.isFinite(minX)) continue;

      const fullRaw = createBoundingBox(
        minX - 10,
        minY - 12,
        Math.max(24, maxX - minX + 20),
        Math.max(40, maxY - minY + 24),
      );

      // Shoulders (11, 12) and Hips (23, 24)
      const ls = screenPts[11]!;
      const rs = screenPts[12]!;
      const lh = screenPts[23]!;
      const rh = screenPts[24]!;
      const hasBothShoulders = ls.visibility >= visThresh * 0.6 && rs.visibility >= visThresh * 0.6;
      const shoulderSpan = hasBothShoulders
        ? Math.max(24, Math.hypot(ls.x - rs.x, ls.y - rs.y))
        : Math.max(28, fullRaw.width * 0.42);
      const shoulderMidY = hasBothShoulders ? (ls.y + rs.y) * 0.5 : null;
      const shoulderMidX = hasBothShoulders ? (ls.x + rs.x) * 0.5 : fullRaw.centerX;

      // Anatomical cranial head anchor:
      // Prefer eyes/ears (indices 1..8) over nose/mouth average so the headbox centers
      // squarely over the skull/upper face instead of sagging down toward the chin.
      let hMinX = Infinity;
      let hMinY = Infinity;
      let hMaxX = -Infinity;
      let hMaxY = -Infinity;
      let hSumX = 0;
      let hSumY = 0;
      let hCount = 0;
      let eeSumX = 0;
      let eeSumY = 0;
      let eeCount = 0;
      let mSumY = 0;
      let mCount = 0;
      for (const idx of HEAD_INDICES) {
        const pt = screenPts[idx];
        if (!pt || pt.visibility < visThresh * 0.6) continue;
        if (pt.x < hMinX) hMinX = pt.x;
        if (pt.y < hMinY) hMinY = pt.y;
        if (pt.x > hMaxX) hMaxX = pt.x;
        if (pt.y > hMaxY) hMaxY = pt.y;
        hSumX += pt.x;
        hSumY += pt.y;
        hCount++;
        if (idx >= 1 && idx <= 8) {
          eeSumX += pt.x;
          eeSumY += pt.y;
          eeCount++;
        } else if (idx === 9 || idx === 10) {
          mSumY += pt.y;
          mCount++;
        }
      }

      const headAnchorX =
        eeCount > 0 ? eeSumX / eeCount : hCount > 0 ? hSumX / hCount : shoulderMidX;
      const headAnchorY =
        eeCount > 0
          ? mCount > 0
            ? eeSumY / eeCount - Math.max(4, mSumY / mCount - eeSumY / eeCount) * 0.16
            : eeSumY / eeCount - Math.min(8, shoulderSpan * 0.04)
          : hCount > 0
            ? hSumY / hCount
            : shoulderMidY !== null
              ? shoulderMidY - shoulderSpan * 0.48
              : fullRaw.y + fullRaw.height * 0.14;

      // Primary FaceDetector match near pose head anchor or upper 35% of fullBox
      let matchedFaceIdx = -1;
      let bestFaceDist = 0.35 * fullRaw.width + 60;
      const upperBandMaxY = fullRaw.y + fullRaw.height * 0.4;
      for (let fi = 0; fi < screenFaces.length; fi++) {
        const sf = screenFaces[fi]!;
        if (sf.used) continue;
        const dist = Math.hypot(sf.box.centerX - headAnchorX, sf.box.centerY - headAnchorY);
        const insideUpper =
          sf.box.centerX >= fullRaw.x - 40 &&
          sf.box.centerX <= fullRaw.x + fullRaw.width + 40 &&
          sf.box.centerY >= fullRaw.y - 50 &&
          sf.box.centerY <= upperBandMaxY + 40;
        if (dist <= bestFaceDist && (insideUpper || dist <= shoulderSpan * 0.85)) {
          bestFaceDist = dist;
          matchedFaceIdx = fi;
        }
      }

      let headBox: BoundingBox;
      let headSource: 'face_detector' | 'pose_fallback';
      if (matchedFaceIdx >= 0) {
        const sf = screenFaces[matchedFaceIdx]!;
        sf.used = true;
        headBox = expandBoundingBox(
          sf.box,
          this.config.headFaceBoxPaddingX,
          this.config.headFaceBoxPaddingY,
        );
        headSource = 'face_detector';
      } else {
        // Pose fallback headbox with minimum anatomical diameter derived from shoulders
        const minHeadDiam = Math.max(18, shoulderSpan * 0.32);
        if (hCount >= 2) {
          const rawW = Math.max(minHeadDiam * 0.72, hMaxX - hMinX);
          const rawH = Math.max(minHeadDiam * 0.85, hMaxY - hMinY);
          const baseHead = createBoundingBox(
            headAnchorX - rawW * 0.5,
            headAnchorY - rawH * 0.52,
            rawW,
            rawH,
          );
          headBox = expandBoundingBox(
            baseHead,
            this.config.headFallbackPaddingX,
            this.config.headFallbackPaddingY,
          );
        } else {
          const hw = minHeadDiam;
          const hh = minHeadDiam * 1.18;
          headBox = createBoundingBox(headAnchorX - hw * 0.5, headAnchorY - hh * 0.55, hw, hh);
        }
        headSource = 'pose_fallback';
      }

      // Anatomical clamp: never let a head box grow wider than ~42% of the shoulder span
      if (hasBothShoulders && shoulderSpan > 20) {
        const maxHeadW = shoulderSpan * this.config.headMaxShoulderRatio;
        if (headBox.width > maxHeadW) {
          const scale = maxHeadW / headBox.width;
          const nw = headBox.width * scale;
          const nh = Math.max(nw * 1.05, headBox.height * scale);
          headBox = createBoundingBox(headBox.centerX - nw * 0.5, headBox.centerY - nh * 0.5, nw, nh);
        }
      }

      // Body / Torso Zone (shoulders 11, 12 + hips 23, 24 with waist-up framing projection!)
      const hasBothHips = lh.visibility >= visThresh * 0.55 && rh.visibility >= visThresh * 0.55;
      const bodyTopRaw =
        shoulderMidY !== null
          ? Math.max(headBox.y + headBox.height * 0.86, shoulderMidY - shoulderSpan * 0.1)
          : headBox.y + headBox.height * 0.92;

      let bodyMinX: number;
      let bodyMaxX: number;
      let bodyBottomRaw: number;
      let torsoHeight: number | null = null;

      if (hasBothShoulders && hasBothHips) {
        bodyMinX = Math.min(ls.x, rs.x, lh.x, rh.x);
        bodyMaxX = Math.max(ls.x, rs.x, lh.x, rh.x);
        const hipMidY = (lh.y + rh.y) * 0.5;
        bodyBottomRaw = Math.max(bodyTopRaw + 28, Math.max(lh.y, rh.y));
        torsoHeight = Math.max(12, hipMidY - (shoulderMidY ?? bodyTopRaw));
      } else if (hasBothShoulders) {
        // Waist-up framing: project torso downward from shoulderSpan * 1.45 clamped to viewport bottom
        bodyMinX = Math.min(ls.x, rs.x);
        bodyMaxX = Math.max(ls.x, rs.x);
        bodyBottomRaw = Math.min(viewH, bodyTopRaw + shoulderSpan * 1.45);
      } else {
        bodyMinX = headBox.centerX - headBox.width * 1.05;
        bodyMaxX = headBox.centerX + headBox.width * 1.05;
        bodyBottomRaw = Math.min(viewH, bodyTopRaw + headBox.height * 2.3);
      }

      const rawBody = createBoundingBox(
        bodyMinX,
        bodyTopRaw,
        Math.max(32, bodyMaxX - bodyMinX),
        Math.max(32, bodyBottomRaw - bodyTopRaw),
      );
      const bodyBox = expandBoundingBox(
        rawBody,
        this.config.torsoPaddingX,
        this.config.torsoPaddingY,
      );

      // Optional Limb Boxes (arms & legs when visible)
      const limbBoxes: BoundingBox[] = [];
      const pad = this.config.limbRadiusPx;
      for (const [aIdx, bIdx] of LIMB_CHAINS) {
        const a = screenPts[aIdx];
        const b = screenPts[bIdx];
        if (!a || !b || a.visibility < visThresh || b.visibility < visThresh) continue;
        const lx = Math.min(a.x, b.x) - pad;
        const ly = Math.min(a.y, b.y) - pad;
        const lw = Math.abs(a.x - b.x) + pad * 2;
        const lhBox = Math.abs(a.y - b.y) + pad * 2;
        limbBoxes.push(createBoundingBox(lx, ly, lw, lhBox));
      }

      const fullBox = unionBoundingBoxes(unionBoundingBoxes(fullRaw, headBox), bodyBox);
      const confidence = Math.min(1, visSum / Math.max(1, visCount));

      builtTargets.push({
        fullBox,
        headBox,
        bodyBox,
        limbBoxes,
        poseScreenPoints: screenPts,
        confidence,
        headSource,
        shoulderY: shoulderMidY,
        torsoHeight,
        shoulderSpan,
      });
    }

    // 3. CLOSE-UP FACE-ONLY TARGET SYNTHESIS:
    // If a human is standing close to the camera so PoseLandmarker drops their pose,
    // synthesize a complete headBox + bodyBox target directly from the unmatched FaceDetector box!
    for (const sf of screenFaces) {
      if (sf.used || builtTargets.length >= this.config.maxTargets) continue;
      // Reject tiny or low-confidence background blobs so non-face objects never create headshot boxes
      if (sf.score < 0.45 || sf.box.width < 20 || sf.box.height < 20) continue;
      const headBox = expandBoundingBox(
        sf.box,
        this.config.headFaceBoxPaddingX,
        this.config.headFaceBoxPaddingY,
      );
      const bodyW = headBox.width * 2.1;
      const bodyH = Math.min(
        Math.max(40, viewH - (headBox.y + headBox.height * 0.9)),
        headBox.height * 2.4,
      );
      const bodyBox = createBoundingBox(
        headBox.centerX - bodyW * 0.5,
        headBox.y + headBox.height * 0.92,
        bodyW,
        bodyH,
      );
      const fullBox = unionBoundingBoxes(headBox, bodyBox);
      builtTargets.push({
        fullBox,
        headBox,
        bodyBox,
        limbBoxes: [],
        poseScreenPoints: [],
        confidence: sf.score,
        headSource: 'face_detector',
        shoulderY: bodyBox.y,
        torsoHeight: null,
        shoulderSpan: bodyW * 0.72,
      });
    }

      // 3B. OBJECT-DETECTOR PERSON FALLBACK:
      // Catch distant, side-profile, or back-turned humans that PoseLandmarker / BlazeFace missed.
      // Headbox stays tight and conservative (<= 34% of body width) so headshots still require precision aim.
    for (const p of persons) {
      if (builtTargets.length >= this.config.maxTargets) break;
      if (p.score < this.config.objectMinScore) continue;
      const mapped = mapFacePixelBoxToScreen(p.originX, p.originY, p.width, p.height, proj);
      if (!mapped || mapped.width < 28 || mapped.height < 52) continue;

      const overlapsExisting = builtTargets.some((existing) => {
        if (computeBoxIoU(existing.fullBox, mapped) > 0.25) return true;
        return (
          mapped.centerX >= existing.fullBox.x &&
          mapped.centerX <= existing.fullBox.x + existing.fullBox.width &&
          mapped.centerY >= existing.fullBox.y &&
          mapped.centerY <= existing.fullBox.y + existing.fullBox.height
        );
      });
      if (overlapsExisting) continue;

      const headW = Math.min(mapped.width * 0.34, Math.max(18, mapped.height * 0.12));
      const headH = headW * 1.18;
      const headBox = createBoundingBox(
        mapped.centerX - headW * 0.5,
        mapped.y + mapped.height * 0.02,
        headW,
        headH,
      );
      const bodyW = Math.max(26, mapped.width * 0.78);
      const bodyTop = headBox.y + headBox.height * 0.92;
      const bodyH = Math.max(
        36,
        Math.min(mapped.height * 0.56, Math.max(36, viewH - bodyTop)),
      );
      const bodyBox = createBoundingBox(mapped.centerX - bodyW * 0.5, bodyTop, bodyW, bodyH);
      builtTargets.push({
        fullBox: mapped,
        headBox,
        bodyBox,
        limbBoxes: [],
        poseScreenPoints: [],
        confidence: p.score,
        headSource: 'object_fallback',
        shoulderY: bodyTop,
        torsoHeight: null,
        shoulderSpan: bodyW * 0.85,
      });
    }

    // 4. Cross-frame Identity Association (0.65 * IoU + 0.35 * (1 - normDist)) + Adaptive One-Euro Smoothing
    const viewDiag = Math.max(1, Math.hypot(viewW, viewH));
    const maxDistPx = viewDiag * this.config.maxMatchDistanceRatio;
    const matchedTrackIndices = new Set<number>();
    const nextTracks: InternalTargetTrack[] = [];

    for (const det of builtTargets.slice(0, this.config.maxTargets)) {
      let bestIdx = -1;
      let bestScore = 0.08;

      for (let ti = 0; ti < this.tracks.length; ti++) {
        if (matchedTrackIndices.has(ti)) continue;
        const prev = this.tracks[ti]!.target;
        const iou = Math.max(
          computeBoxIoU(prev.fullBox, det.fullBox),
          computeBoxIoU(prev.headBox, det.headBox),
        );
        const centroidDist = Math.hypot(
          prev.fullBox.centerX - det.fullBox.centerX,
          prev.fullBox.centerY - det.fullBox.centerY,
        );
        if (centroidDist > maxDistPx && iou < this.config.minMatchIoU) continue;
        const normDist = Math.min(1, centroidDist / Math.max(1, maxDistPx));
        const score = 0.65 * iou + 0.35 * (1 - normDist);
        if (score > bestScore) {
          bestScore = score;
          bestIdx = ti;
        }
      }

      if (bestIdx >= 0) {
        matchedTrackIndices.add(bestIdx);
        const existing = this.tracks[bestIdx]!;
        const prevT = existing.target;
        const dt = Math.max((timestampMs - existing.prevTimestampMs) / 1000, 0.001);

        const moveDist = Math.hypot(
          det.bodyBox.centerX - existing.prevCenterX,
          det.bodyBox.centerY - existing.prevCenterY,
        );
        const speedNorm = Math.min(
          1,
          moveDist / dt / Math.max(1, this.config.smoothingSpeedRefPxPerSec),
        );
        const adaptiveAlpha =
          this.config.minSmoothingAlpha +
          (this.config.maxSmoothingAlpha - this.config.minSmoothingAlpha) * speedNorm;
        const adaptiveHeadAlpha = Math.min(0.82, adaptiveAlpha + 0.06);

        const smoothedFull = lerpBoundingBox(prevT.fullBox, det.fullBox, adaptiveAlpha);
        const smoothedHead = lerpBoundingBox(prevT.headBox, det.headBox, adaptiveHeadAlpha);
        const smoothedBody = lerpBoundingBox(prevT.bodyBox, det.bodyBox, adaptiveAlpha);

        const rawVx = (smoothedBody.centerX - existing.prevCenterX) / dt;
        const rawVy = (smoothedBody.centerY - existing.prevCenterY) / dt;
        const vAlpha = this.config.velocitySmoothingAlpha;
        const vx = prevT.velocity.vx + (rawVx - prevT.velocity.vx) * vAlpha;
        const vy = prevT.velocity.vy + (rawVy - prevT.velocity.vy) * vAlpha;
        const speed = Math.hypot(vx, vy);

        const direction: MoveDirection =
          Math.abs(vx) < this.config.stillSpeedThresholdPxPerSec
            ? 'still'
            : vx > 0
              ? 'right'
              : 'left';

        // Rolling standing posture baseline & crouching detection
        let standingTorso = existing.standingTorsoHeight;
        let standingShoulderY = existing.standingShoulderY;
        let posture: TargetPosture = 'standing';

        if (det.torsoHeight !== null && det.torsoHeight > 0) {
          if (det.torsoHeight > standingTorso) {
            standingTorso = standingTorso * 0.7 + det.torsoHeight * 0.3;
          }
          if (standingTorso > 0 && det.torsoHeight / standingTorso < this.config.crouchTorsoRatioThreshold) {
            posture = 'crouching';
          }
        }
        if (det.shoulderY !== null) {
          if (det.shoulderY < standingShoulderY) {
            standingShoulderY = standingShoulderY * 0.7 + det.shoulderY * 0.3;
          }
          const shoulderDropRatio = (det.shoulderY - standingShoulderY) / Math.max(1, viewH);
          if (shoulderDropRatio > this.config.crouchShoulderDropRatio) {
            posture = 'crouching';
          }
        }

        // Smooth poseScreenPoints with adaptive alpha so stationary outlines stay rock-steady and moving ones stay locked
        const smoothedPosePoints: PoseScreenPoint[] =
          det.poseScreenPoints.length > 0 &&
          prevT.poseScreenPoints.length === det.poseScreenPoints.length
            ? det.poseScreenPoints.map((pt, idx) => {
                const prevPt = prevT.poseScreenPoints[idx]!;
                return {
                  x: prevPt.x + (pt.x - prevPt.x) * adaptiveAlpha,
                  y: prevPt.y + (pt.y - prevPt.y) * adaptiveAlpha,
                  visibility: pt.visibility,
                };
              })
            : det.poseScreenPoints;

        // Preserve exact combat & 5-second immunity state across frames!
        const updatedTarget: TrackedTarget = {
          id: prevT.id,
          fullBox: smoothedFull,
          headBox: smoothedHead,
          bodyBox: smoothedBody,
          limbBoxes: det.limbBoxes,
          poseScreenPoints: smoothedPosePoints,
          velocity: { vx, vy, speed },
          direction,
          posture,
          confidence: Math.max(prevT.confidence * 0.7, det.confidence),
          headSource: det.headSource,
          lastSeenTimestamp: timestampMs,
          hp: prevT.hp,
          maxHp: prevT.maxHp,
          trailingHp: prevT.trailingHp,
          lifeState: prevT.lifeState,
          immuneStartedAt: prevT.immuneStartedAt,
          immuneUntil: prevT.immuneUntil,
          eliminatedUntil: prevT.eliminatedUntil,
          lastDamagedAt: prevT.lastDamagedAt,
        };

        nextTracks.push({
          target: updatedTarget,
          standingTorsoHeight: standingTorso,
          standingShoulderY,
          prevCenterX: smoothedBody.centerX,
          prevCenterY: smoothedBody.centerY,
          prevTimestampMs: timestampMs,
        });
      } else {
        const newTarget: TrackedTarget = {
          id: this.nextTargetId++,
          fullBox: det.fullBox,
          headBox: det.headBox,
          bodyBox: det.bodyBox,
          limbBoxes: det.limbBoxes,
          poseScreenPoints: det.poseScreenPoints,
          velocity: { vx: 0, vy: 0, speed: 0 },
          direction: 'still',
          posture: 'standing',
          confidence: det.confidence,
          headSource: det.headSource,
          lastSeenTimestamp: timestampMs,
          hp: COMBAT_CONFIG.humanMaxHp,
          maxHp: COMBAT_CONFIG.humanMaxHp,
          trailingHp: COMBAT_CONFIG.humanMaxHp,
          lifeState: 'alive',
          immuneStartedAt: 0,
          immuneUntil: 0,
          eliminatedUntil: 0,
          lastDamagedAt: 0,
        };

        nextTracks.push({
          target: newTarget,
          standingTorsoHeight: det.torsoHeight ?? det.bodyBox.height,
          standingShoulderY: det.shoulderY ?? det.bodyBox.y,
          prevCenterX: det.bodyBox.centerX,
          prevCenterY: det.bodyBox.centerY,
          prevTimestampMs: timestampMs,
        });
      }
    }

    // 5. Occlusion Grace Retention (250ms alive; 450ms for 5-second immune targets so golden shine stays locked!)
    for (let ti = 0; ti < this.tracks.length; ti++) {
      if (matchedTrackIndices.has(ti)) continue;
      const old = this.tracks[ti]!;
      const graceMs =
        old.target.lifeState === 'immune_respawn'
          ? this.config.immuneOcclusionGraceMs
          : this.config.occlusionGraceMs;
      if (timestampMs - old.target.lastSeenTimestamp <= graceMs) {
        const dampedVx = old.target.velocity.vx * 0.82;
        const dampedVy = old.target.velocity.vy * 0.82;
        const dampedSpeed = Math.hypot(dampedVx, dampedVy);
        old.target = {
          ...old.target,
          velocity: { vx: dampedVx, vy: dampedVy, speed: dampedSpeed },
          direction:
            Math.abs(dampedVx) < this.config.stillSpeedThresholdPxPerSec
              ? 'still'
              : dampedVx > 0
                ? 'right'
                : 'left',
        };
        nextTracks.push(old);
      }
    }

    this.tracks = nextTracks.slice(0, this.config.maxTargets + 2);
    this.cachedTargets = this.tracks.map((tr) => tr.target);
    return this.cachedTargets;
  }

  /**
   * Hit check against tracked human targets.
   * - HEAD: strict precision ellipse (inner `headCoreScale` of the head box + ~3px tolerance) — the
   *   crosshair centre itself must sit on the head. No circle-radius forgiveness for headshots.
   * - BODY / LIMB: forgiving circle-vs-AABB with `radiusPx` (default `hitCheckRadiusPx`).
   * - When `allowHeadshots === false` (BODY-ONLY rooms) a precise head hit is registered as a body hit.
   * By default tests ONLY `lifeState === 'alive'` targets; `includeImmune` falls back to immune ones.
   */
  public checkHit(
    x: number,
    y: number,
    radiusPx: number = this.config.hitCheckRadiusPx,
    includeImmune = false,
    allowHeadshots = true,
  ): HitResult {
    const checkPool = (pool: TrackedTarget[]): HitResult | null => {
      // Prefer the closest (largest) person when multiple overlap
      const sorted = [...pool].sort((a, b) => b.fullBox.height - a.fullBox.height);
      const precisionR = this.config.headPrecisionRadiusPx + this.config.headshotPriorityBoostPx;

      for (const target of sorted) {
        if (pointInHeadCore(x, y, target.headBox, this.config.headCoreScale, precisionR)) {
          return {
            hit: true,
            zone: allowHeadshots ? 'headshot' : 'body',
            targetId: target.id,
            hitX: x,
            hitY: y,
            target,
          };
        }
      }
      for (const target of sorted) {
        if (circleIntersectsBox(x, y, radiusPx, target.bodyBox)) {
          return { hit: true, zone: 'body', targetId: target.id, hitX: x, hitY: y, target };
        }
      }
      for (const target of sorted) {
        for (const limb of target.limbBoxes) {
          if (circleIntersectsBox(x, y, radiusPx, limb)) {
            return { hit: true, zone: 'limb', targetId: target.id, hitX: x, hitY: y, target };
          }
        }
      }
      return null;
    };

    const aliveHit = checkPool(this.cachedTargets.filter((t) => t.lifeState === 'alive'));
    if (aliveHit) return aliveHit;

    if (includeImmune) {
      const immuneHit = checkPool(
        this.cachedTargets.filter((t) => t.lifeState === 'immune_respawn'),
      );
      if (immuneHit) return immuneHit;
    }

    return {
      hit: false,
      zone: 'miss',
      targetId: null,
      hitX: x,
      hitY: y,
      target: null,
    };
  }

  /**
   * Clean teardown releasing all MediaPipe WebGL/WASM graphs and clearing tracked state.
   */
  public dispose(): void {
    this.disposed = true;
    try {
      this.poseLandmarker?.close();
    } catch {
      // Ignore already closed graph
    }
    try {
      this.faceDetector?.close();
    } catch {
      // Ignore already closed graph
    }
    try {
      this.objectDetector?.close();
    } catch {
      // Ignore already closed graph
    }
    this.poseLandmarker = null;
    this.faceDetector = null;
    this.objectDetector = null;
    this.activeDelegate = 'UNINITIALIZED';
    this.activeModels = 'uninitialized';
    this.frameCounter = 0;
    this.lastRawPersons = [];
    this.cvCanvas = null;
    this.cvCtx = null;
    this.tracks = [];
    this.cachedTargets = [];
  }
}
