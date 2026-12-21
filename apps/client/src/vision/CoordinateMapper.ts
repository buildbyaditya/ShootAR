import type { BoundingBox, CameraFacingMode } from './types';

export interface CoverProjection {
  videoW: number;
  videoH: number;
  viewW: number;
  viewH: number;
  scale: number;
  renderedW: number;
  renderedH: number;
  offsetX: number;
  offsetY: number;
  isMirrored: boolean;
}

export interface ScreenPoint {
  x: number;
  y: number;
}

/**
 * Pure, zero-allocation math mapping MediaPipe video coordinates <-> CSS viewport/canvas pixels
 * while strictly accounting for `object-fit: cover` aspect-ratio cropping and horizontal
 * mirroring when `facingMode === "user"`.
 */
export function computeCoverProjection(
  videoW: number,
  videoH: number,
  viewW: number,
  viewH: number,
  facingMode: CameraFacingMode,
  out?: CoverProjection,
): CoverProjection {
  const safeVideoW = Math.max(1, videoW);
  const safeVideoH = Math.max(1, videoH);
  const safeViewW = Math.max(1, viewW);
  const safeViewH = Math.max(1, viewH);

  const scale = Math.max(safeViewW / safeVideoW, safeViewH / safeVideoH);
  const renderedW = safeVideoW * scale;
  const renderedH = safeVideoH * scale;
  const offsetX = (safeViewW - renderedW) * 0.5;
  const offsetY = (safeViewH - renderedH) * 0.5;
  const isMirrored = facingMode === 'user';

  if (out) {
    out.videoW = safeVideoW;
    out.videoH = safeVideoH;
    out.viewW = safeViewW;
    out.viewH = safeViewH;
    out.scale = scale;
    out.renderedW = renderedW;
    out.renderedH = renderedH;
    out.offsetX = offsetX;
    out.offsetY = offsetY;
    out.isMirrored = isMirrored;
    return out;
  }

  return {
    videoW: safeVideoW,
    videoH: safeVideoH,
    viewW: safeViewW,
    viewH: safeViewH,
    scale,
    renderedW,
    renderedH,
    offsetX,
    offsetY,
    isMirrored,
  };
}

/**
 * Maps a MediaPipe normalized landmark (nx, ny) in [0, 1] directly to CSS viewport pixels.
 */
export function mapNormalizedLandmarkToScreen(
  nx: number,
  ny: number,
  proj: CoverProjection,
  out?: ScreenPoint,
): ScreenPoint {
  const effectiveX = proj.isMirrored ? 1.0 - nx : nx;
  const sx = effectiveX * proj.renderedW + proj.offsetX;
  const sy = ny * proj.renderedH + proj.offsetY;
  if (out) {
    out.x = sx;
    out.y = sy;
    return out;
  }
  return { x: sx, y: sy };
}

/**
 * Maps a MediaPipe FaceDetector pixel bounding box (in raw video coordinates [0..videoW] x [0..videoH])
 * to CSS viewport pixel space, applying mirror swap when facingMode === "user".
 */
export function mapFacePixelBoxToScreen(
  originX: number,
  originY: number,
  width: number,
  height: number,
  proj: CoverProjection,
): BoundingBox | null {
  if (width <= 0 || height <= 0) return null;

  const nx1 = originX / proj.videoW;
  const nx2 = (originX + width) / proj.videoW;
  const ny1 = originY / proj.videoH;
  const ny2 = (originY + height) / proj.videoH;

  const mx1 = proj.isMirrored ? 1.0 - nx2 : nx1;
  const mx2 = proj.isMirrored ? 1.0 - nx1 : nx2;

  const x = mx1 * proj.renderedW + proj.offsetX;
  const y = ny1 * proj.renderedH + proj.offsetY;
  const screenW = Math.max(1, (mx2 - mx1) * proj.renderedW);
  const screenH = Math.max(1, (ny2 - ny1) * proj.renderedH);

  // Reject boxes completely outside the visible viewport
  if (x + screenW < 0 || x > proj.viewW || y + screenH < 0 || y > proj.viewH) {
    return null;
  }

  return createBoundingBox(x, y, screenW, screenH);
}

/**
 * Inverse projection: maps viewport CSS pixel (sx, sy) back to normalized [0..1] viewport coordinates.
 */
export function screenToNormalizedViewport(
  sx: number,
  sy: number,
  viewW: number,
  viewH: number,
): { nx: number; ny: number } {
  return {
    nx: Math.max(0, Math.min(1, sx / Math.max(1, viewW))),
    ny: Math.max(0, Math.min(1, sy / Math.max(1, viewH))),
  };
}

export function createBoundingBox(x: number, y: number, width: number, height: number): BoundingBox {
  const safeW = Math.max(1, width);
  const safeH = Math.max(1, height);
  return {
    x,
    y,
    width: safeW,
    height: safeH,
    centerX: x + safeW * 0.5,
    centerY: y + safeH * 0.5,
  };
}

export function expandBoundingBox(
  box: BoundingBox,
  padXRatio: number,
  padYRatio: number,
): BoundingBox {
  const padW = box.width * padXRatio;
  const padH = box.height * padYRatio;
  return createBoundingBox(
    box.x - padW,
    box.y - padH,
    box.width + padW * 2,
    box.height + padH * 2,
  );
}

export function unionBoundingBoxes(a: BoundingBox, b: BoundingBox): BoundingBox {
  const minX = Math.min(a.x, b.x);
  const minY = Math.min(a.y, b.y);
  const maxX = Math.max(a.x + a.width, b.x + b.width);
  const maxY = Math.max(a.y + a.height, b.y + b.height);
  return createBoundingBox(minX, minY, maxX - minX, maxY - minY);
}

export function lerpBoundingBox(prev: BoundingBox, next: BoundingBox, alpha: number): BoundingBox {
  const a = Math.max(0, Math.min(1, alpha));
  const x = prev.x + (next.x - prev.x) * a;
  const y = prev.y + (next.y - prev.y) * a;
  const width = prev.width + (next.width - prev.width) * a;
  const height = prev.height + (next.height - prev.height) * a;
  return createBoundingBox(x, y, width, height);
}

export function computeBoxIoU(a: BoundingBox, b: BoundingBox): number {
  const x1 = Math.max(a.x, b.x);
  const y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.width, b.x + b.width);
  const y2 = Math.min(a.y + a.height, b.y + b.height);
  const interW = Math.max(0, x2 - x1);
  const interH = Math.max(0, y2 - y1);
  const inter = interW * interH;
  if (inter <= 0) return 0;
  const union = a.width * a.height + b.width * b.height - inter;
  return union > 0 ? inter / union : 0;
}

/**
 * Returns true when (px, py) lies inside the precise inner head ellipse (headCoreScale of the head box)
 * expanded only by a tiny precision radius. Used to make headshots demand accurate aim.
 */
export function pointInHeadCore(
  px: number,
  py: number,
  head: BoundingBox,
  coreScale: number,
  precisionRadiusPx: number,
): boolean {
  const rx = Math.max(2, head.width * coreScale * 0.5 + precisionRadiusPx);
  const ry = Math.max(2, head.height * coreScale * 0.5 + precisionRadiusPx);
  const nx = (px - head.centerX) / rx;
  const ny = (py - head.centerY) / ry;
  return nx * nx + ny * ny <= 1;
}

/**
 * Circle-vs-AABB intersection: returns true iff the squared distance from (cx, cy)
 * to the closest point inside `box` is <= radius * radius.
 */
export function circleIntersectsBox(
  cx: number,
  cy: number,
  radius: number,
  box: BoundingBox,
): boolean {
  const closestX = Math.max(box.x, Math.min(cx, box.x + box.width));
  const closestY = Math.max(box.y, Math.min(cy, box.y + box.height));
  const dx = cx - closestX;
  const dy = cy - closestY;
  return dx * dx + dy * dy <= radius * radius;
}

/**
 * Helper to scale an HTMLCanvasElement cleanly for window.devicePixelRatio without distortion.
 */
export function syncCanvasDpr(
  canvas: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D,
  maxDpr = 2,
): { viewW: number; viewH: number; dpr: number } {
  const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
  const viewW = Math.max(1, canvas.clientWidth || window.innerWidth || 960);
  const viewH = Math.max(1, canvas.clientHeight || window.innerHeight || 540);
  const targetW = Math.round(viewW * dpr);
  const targetH = Math.round(viewH * dpr);
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { viewW, viewH, dpr };
}
