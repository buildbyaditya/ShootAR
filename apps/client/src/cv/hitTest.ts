import type {
  CrosshairHitResult,
  DetectedHumanTarget,
  NormRect,
  PoseKeypoint2D,
} from './cvTypes';

export function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export function pointInRect(px: number, py: number, rect: NormRect): boolean {
  return (
    px >= rect.x &&
    px <= rect.x + rect.w &&
    py >= rect.y &&
    py <= rect.y + rect.h
  );
}

export function rectIoU(a: NormRect, b: NormRect): number {
  const x1 = Math.max(a.x, b.x);
  const y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.w, b.x + b.w);
  const y2 = Math.min(a.y + a.h, b.y + b.h);
  const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  if (inter <= 0) return 0;
  const union = a.w * a.h + b.w * b.h - inter;
  return union > 0 ? inter / union : 0;
}

export function lerpRect(prev: NormRect, next: NormRect, alpha: number): NormRect {
  return {
    x: prev.x + (next.x - prev.x) * alpha,
    y: prev.y + (next.y - prev.y) * alpha,
    w: prev.w + (next.w - prev.w) * alpha,
    h: prev.h + (next.h - prev.h) * alpha,
  };
}

/**
 * Projects a normalized [0..1] coordinate from the raw rear camera video frame
 * into normalized [0..1] screen/viewport coordinates when rendered with CSS `object-cover`.
 * Fixes portrait-vs-landscape aspect-ratio cropping distortion so detected human hitboxes
 * align pixel-accurately with the center crosshair across all phones & browsers!
 */
export function mapVideoNormToViewportNorm(
  vx: number,
  vy: number,
  videoW: number,
  videoH: number,
  viewW: number,
  viewH: number,
): { x: number; y: number } {
  if (videoW <= 0 || videoH <= 0 || viewW <= 0 || viewH <= 0) {
    return { x: vx, y: vy };
  }
  const scale = Math.max(viewW / videoW, viewH / videoH);
  const renderedW = videoW * scale;
  const renderedH = videoH * scale;
  const cropX = (renderedW - viewW) * 0.5;
  const cropY = (renderedH - viewH) * 0.5;
  return {
    x: (vx * renderedW - cropX) / viewW,
    y: (vy * renderedH - cropY) / viewH,
  };
}

export function mapVideoRectToViewportRect(
  rect: NormRect,
  videoW: number,
  videoH: number,
  viewW: number,
  viewH: number,
): NormRect | null {
  const tl = mapVideoNormToViewportNorm(rect.x, rect.y, videoW, videoH, viewW, viewH);
  const br = mapVideoNormToViewportNorm(
    rect.x + rect.w,
    rect.y + rect.h,
    videoW,
    videoH,
    viewW,
    viewH,
  );
  const x1 = clamp01(tl.x);
  const y1 = clamp01(tl.y);
  const x2 = clamp01(br.x);
  const y2 = clamp01(br.y);
  const w = x2 - x1;
  const h = y2 - y1;
  if (w < 0.015 || h < 0.015) return null;
  return { x: x1, y: y1, w, h };
}

function boxFromPoints(pts: Array<{ x: number; y: number }>, padX: number, padY: number): NormRect | null {
  if (pts.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of pts) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  const x1 = clamp01(minX - padX);
  const y1 = clamp01(minY - padY);
  const x2 = clamp01(maxX + padX);
  const y2 = clamp01(maxY + padY);
  if (x2 - x1 < 0.015 || y2 - y1 < 0.015) return null;
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
}

/**
 * Builds smoothed, anatomically separated 3-zone hitboxes (`headBox`, `bodyBox` torso,
 * `limbBoxes` arms & legs) from MediaPipe BlazePose's 33 normalized landmarks, properly
 * projected into `object-cover` viewport coordinates.
 */
export function buildPoseHitboxesFromLandmarks(
  rawLandmarks: ReadonlyArray<{ x: number; y: number; visibility?: number }>,
  videoW: number,
  videoH: number,
  viewW: number,
  viewH: number,
): Omit<DetectedHumanTarget, 'trackId' | 'lastSeenTs'> | null {
  if (rawLandmarks.length < 25) return null;

  const projected: PoseKeypoint2D[] = rawLandmarks.map((lm) => {
    const p = mapVideoNormToViewportNorm(lm.x, lm.y, videoW, videoH, viewW, viewH);
    return { x: p.x, y: p.y, visibility: lm.visibility ?? 0.85 };
  });

  const visible = (indices: number[], minVis = 0.32) =>
    indices
      .map((idx) => projected[idx])
      .filter((pt): pt is PoseKeypoint2D => pt !== undefined && pt.visibility >= minVis);

  // 1. Torso reference scale from shoulders (11, 12) and hips (23, 24)
  const shoulders = visible([11, 12], 0.25);
  const hips = visible([23, 24], 0.2);
  const shoulderSpan =
    shoulders.length === 2
      ? Math.hypot(shoulders[0]!.x - shoulders[1]!.x, shoulders[0]!.y - shoulders[1]!.y)
      : 0.16;

  // 2. Head hit-zone from face/ear landmarks (0..10), padded to cover cranium/helmet cleanly
  const headPts = visible([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 0.25);
  let headBox: NormRect | null = null;
  if (headPts.length >= 2) {
    const padX = Math.max(0.025, shoulderSpan * 0.22);
    const padY = Math.max(0.035, shoulderSpan * 0.34);
    headBox = boxFromPoints(headPts, padX, padY);
  } else if (shoulders.length === 2) {
    // Back-facing person fallback: infer head cleanly centered above shoulders
    const midX = (shoulders[0]!.x + shoulders[1]!.x) * 0.5;
    const midY = (shoulders[0]!.y + shoulders[1]!.y) * 0.5;
    const hw = Math.max(0.06, shoulderSpan * 0.52);
    const hh = hw * 1.25;
    headBox = {
      x: clamp01(midX - hw * 0.5),
      y: clamp01(midY - hh * 1.08),
      w: Math.min(1, hw),
      h: Math.min(1, hh),
    };
  }
  if (!headBox) return null;

  // 3. Torso / Chest hit-zone (shoulders 11, 12 -> hips 23, 24, or inferred from shoulders when seated/cropped)
  let bodyBox: NormRect | null = null;
  if (shoulders.length >= 1 && hips.length >= 1) {
    bodyBox = boxFromPoints([...shoulders, ...hips], shoulderSpan * 0.18, shoulderSpan * 0.08);
  } else if (shoulders.length >= 1) {
    const midX =
      shoulders.length === 2 ? (shoulders[0]!.x + shoulders[1]!.x) * 0.5 : shoulders[0]!.x;
    const topY = Math.min(...shoulders.map((s) => s.y));
    const bw = Math.max(0.12, shoulderSpan * 1.25);
    const bh = Math.min(1 - clamp01(topY), Math.max(0.18, shoulderSpan * 1.85));
    bodyBox = {
      x: clamp01(midX - bw * 0.5),
      y: clamp01(topY),
      w: Math.min(1 - clamp01(midX - bw * 0.5), bw),
      h: Math.max(0.06, bh),
    };
  } else {
    const fallback = buildHumanHitboxesFromHead(headBox);
    bodyBox = fallback.bodyBox;
  }
  if (!bodyBox) return null;

  // Ensure headBox sits cleanly above bodyBox so neck boundary never ambiguate zones
  if (bodyBox.y < headBox.y + headBox.h * 0.85) {
    const shift = headBox.y + headBox.h * 0.85 - bodyBox.y;
    bodyBox = {
      x: bodyBox.x,
      y: clamp01(bodyBox.y + shift),
      w: bodyBox.w,
      h: Math.max(0.05, bodyBox.h - shift),
    };
  }

  // 4. Separate Limb hit-zones (Left Arm 11-13-15, Right Arm 12-14-16, Left Leg 23-25-27, Right Leg 24-26-28)
  const limbGroups: number[][] = [
    [13, 15], // Left forearm/elbow
    [14, 16], // Right forearm/elbow
    [23, 25, 27], // Left leg
    [24, 26, 28], // Right leg
  ];
  const limbPad = Math.max(0.022, shoulderSpan * 0.16);
  const limbBoxes: NormRect[] = [];
  for (const grp of limbGroups) {
    const pts = visible(grp, 0.3);
    if (pts.length >= 2) {
      const box = boxFromPoints(pts, limbPad, limbPad);
      if (box) limbBoxes.push(box);
    }
  }

  // 5. Union silhouette box & mean confidence
  const allBoxes = [headBox, bodyBox, ...limbBoxes];
  const minX = Math.min(...allBoxes.map((b) => b.x));
  const minY = Math.min(...allBoxes.map((b) => b.y));
  const maxX = Math.max(...allBoxes.map((b) => b.x + b.w));
  const maxY = Math.max(...allBoxes.map((b) => b.y + b.h));

  const corePts = [...headPts, ...shoulders, ...hips];
  const avgConf =
    corePts.length > 0
      ? corePts.reduce((acc, pt) => acc + pt.visibility, 0) / corePts.length
      : 0.72;

  return {
    headBox,
    bodyBox,
    limbBoxes,
    fullBox: { x: minX, y: minY, w: maxX - minX, h: maxY - minY },
    confidence: Math.max(0.5, Math.min(0.99, avgConf)),
    keypoints: projected,
  };
}

/**
 * Strict manual precision crosshair hit test against live detected real-human targets.
 * Priority: Head (critical) -> Torso/Chest (standard) -> Limbs (reduced) -> null (strict miss).
 * Zero auto-aim or magnetic snapping.
 */
export function hitTestOpenCvTargets(
  targets: readonly DetectedHumanTarget[],
  crosshairX = 0.5,
  crosshairY = 0.5,
): CrosshairHitResult | null {
  // 1. Head hit-zone priority (strict alignment inside headBox)
  for (const t of targets) {
    if (pointInRect(crosshairX, crosshairY, t.headBox)) {
      return {
        trackId: t.trackId,
        zone: 'head',
        impactX: crosshairX,
        impactY: crosshairY,
        confidence: t.confidence,
        target: t,
      };
    }
  }
  // 2. Torso / Chest hit-zone (strict alignment inside bodyBox)
  for (const t of targets) {
    if (pointInRect(crosshairX, crosshairY, t.bodyBox)) {
      return {
        trackId: t.trackId,
        zone: 'body',
        impactX: crosshairX,
        impactY: crosshairY,
        confidence: t.confidence,
        target: t,
      };
    }
  }
  // 3. Limbs hit-zone (arms & legs)
  for (const t of targets) {
    for (const lb of t.limbBoxes ?? []) {
      if (pointInRect(crosshairX, crosshairY, lb)) {
        return {
          trackId: t.trackId,
          zone: 'limbs',
          impactX: crosshairX,
          impactY: crosshairY,
          confidence: t.confidence,
          target: t,
        };
      }
    }
  }
  return null;
}

/**
 * Infers proportional head, torso, and limb hitboxes from a detected head bounding box
 * (used cleanly as an automatic fallback if Pose Landmarker WASM is unavailable).
 */
export function buildHumanHitboxesFromHead(head: NormRect): {
  headBox: NormRect;
  bodyBox: NormRect;
  limbBoxes: NormRect[];
  fullBox: NormRect;
} {
  const headBox: NormRect = {
    x: clamp01(head.x),
    y: clamp01(head.y),
    w: Math.min(1 - clamp01(head.x), head.w),
    h: Math.min(1 - clamp01(head.y), head.h),
  };

  const bodyW = Math.min(0.66, headBox.w * 2.15);
  const bodyX = clamp01(headBox.x + headBox.w * 0.5 - bodyW * 0.5);
  const bodyY = clamp01(headBox.y + headBox.h * 0.94);
  const bodyH = Math.min(1 - bodyY, headBox.h * 3.1);

  const bodyBox: NormRect = {
    x: bodyX,
    y: bodyY,
    w: Math.min(1 - bodyX, bodyW),
    h: Math.max(0.05, bodyH),
  };

  // Approximate outer arm boxes alongside torso
  const armW = Math.min(0.14, headBox.w * 0.55);
  const limbBoxes: NormRect[] = [];
  if (bodyBox.x - armW > 0.01) {
    limbBoxes.push({ x: clamp01(bodyBox.x - armW), y: bodyBox.y, w: armW, h: bodyBox.h * 0.82 });
  }
  if (bodyBox.x + bodyBox.w + armW < 0.99) {
    limbBoxes.push({ x: clamp01(bodyBox.x + bodyBox.w), y: bodyBox.y, w: armW, h: bodyBox.h * 0.82 });
  }

  const all = [headBox, bodyBox, ...limbBoxes];
  const minX = Math.min(...all.map((b) => b.x));
  const minY = Math.min(...all.map((b) => b.y));
  const maxX = Math.max(...all.map((b) => b.x + b.w));
  const maxY = Math.max(...all.map((b) => b.y + b.h));

  return {
    headBox,
    bodyBox,
    limbBoxes,
    fullBox: { x: minX, y: minY, w: maxX - minX, h: maxY - minY },
  };
}
