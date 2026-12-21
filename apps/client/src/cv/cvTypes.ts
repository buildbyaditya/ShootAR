export interface NormRect {
  /** Normalized viewport coordinates in [0..1] (0 = left/top, 1 = right/bottom) */
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PoseKeypoint2D {
  x: number;
  y: number;
  visibility: number;
}

export type HitZone = 'head' | 'body' | 'limbs';

export type TargetEntityType = 'DRONE' | 'HUMAN_PVP';

export interface DetectedHumanTarget {
  /** Stable local tracking ID (never identifies a real person) */
  trackId: string;
  /** Separated Head hit-zone in viewport [0..1] space (critical / sniper 1-shot headshot) */
  headBox: NormRect;
  /** Separated Torso / Chest hit-zone in viewport [0..1] space (1.0x standard damage) */
  bodyBox: NormRect;
  /** Separated Arm & Leg hit-zones in viewport [0..1] space (0.65x limb damage) */
  limbBoxes: NormRect[];
  /** Union silhouette box for tracking & minimal tactical lock brackets */
  fullBox: NormRect;
  confidence: number;
  lastSeenTs: number;
  /** Optional projected 2D pose landmarks for ultra-clean tactical feedback */
  keypoints?: PoseKeypoint2D[];
}

export interface CrosshairHitResult {
  trackId: string;
  zone: HitZone;
  /** Exact normalized screen impact coordinate [0..1] */
  impactX: number;
  impactY: number;
  confidence: number;
  target: DetectedHumanTarget;
}

export type OpenCvEngineState = 'idle' | 'loading' | 'ready' | 'error';
