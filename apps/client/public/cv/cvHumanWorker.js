/* eslint-disable no-undef */
/**
 * ShootAR On-Device OpenCV Human & Head/Body Hitbox Worker.
 * Runs 100% locally in a Web Worker — raw camera frames NEVER leave the device.
 * Uses OpenCV.js WASM + Haar Cascade detectors (head/face + upperbody) with
 * temporal IoU smoothing to separate `headBox` and `bodyBox` in normalized [0..1] coords.
 */

let cvReady = false;
let faceCascade = null;
let upperBodyCascade = null;
let nextTrackSeq = 1;
let activeTracks = [];

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

function rectIoU(a, b) {
  const x1 = Math.max(a.x, b.x);
  const y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.w, b.x + b.w);
  const y2 = Math.min(a.y + a.h, b.y + b.h);
  const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  if (inter <= 0) return 0;
  const union = a.w * a.h + b.w * b.h - inter;
  return union > 0 ? inter / union : 0;
}

function lerpRect(prev, next, alpha) {
  return {
    x: prev.x + (next.x - prev.x) * alpha,
    y: prev.y + (next.y - prev.y) * alpha,
    w: prev.w + (next.w - prev.w) * alpha,
    h: prev.h + (next.h - prev.h) * alpha,
  };
}

function buildFromHead(head) {
  const headBox = {
    x: clamp01(head.x),
    y: clamp01(head.y),
    w: Math.min(1 - clamp01(head.x), head.w),
    h: Math.min(1 - clamp01(head.y), head.h),
  };
  const bodyW = Math.min(0.68, headBox.w * 2.35);
  const bodyX = clamp01(headBox.x + headBox.w * 0.5 - bodyW * 0.5);
  const bodyY = clamp01(headBox.y + headBox.h * 0.94);
  const bodyH = Math.min(1 - bodyY, headBox.h * 3.7);
  const bodyBox = {
    x: bodyX,
    y: bodyY,
    w: Math.min(1 - bodyX, bodyW),
    h: Math.max(0.05, bodyH),
  };
  const minX = Math.min(headBox.x, bodyBox.x);
  const minY = Math.min(headBox.y, bodyBox.y);
  const maxX = Math.max(headBox.x + headBox.w, bodyBox.x + bodyBox.w);
  const maxY = Math.max(headBox.y + headBox.h, bodyBox.y + bodyBox.h);
  return {
    headBox,
    bodyBox,
    fullBox: { x: minX, y: minY, w: maxX - minX, h: maxY - minY },
    confidence: 0.92,
  };
}

function buildFromUpperBody(ub) {
  // Upper-body cascade covers head + shoulders + upper chest; split cleanly into head & torso
  const headW = ub.w * 0.44;
  const headH = ub.h * 0.32;
  const headX = clamp01(ub.x + (ub.w - headW) * 0.5);
  const headY = clamp01(ub.y + ub.h * 0.04);
  const headBox = {
    x: headX,
    y: headY,
    w: Math.min(1 - headX, headW),
    h: Math.min(1 - headY, headH),
  };
  const bodyX = clamp01(ub.x + ub.w * 0.08);
  const bodyY = clamp01(headY + headBox.h * 0.96);
  const bodyW = Math.min(1 - bodyX, ub.w * 0.84);
  const bodyH = Math.min(1 - bodyY, ub.h * 1.48);
  const bodyBox = {
    x: bodyX,
    y: bodyY,
    w: bodyW,
    h: Math.max(0.08, bodyH),
  };
  const minX = Math.min(headBox.x, bodyBox.x);
  const minY = Math.min(headBox.y, bodyBox.y);
  const maxX = Math.max(headBox.x + headBox.w, bodyBox.x + bodyBox.w);
  const maxY = Math.max(headBox.y + headBox.h, bodyBox.y + bodyBox.h);
  return {
    headBox,
    bodyBox,
    fullBox: { x: minX, y: minY, w: maxX - minX, h: maxY - minY },
    confidence: 0.78,
  };
}

async function loadCascadeIntoFs(url, fsPath) {
  const res = await fetch(url);
  if (!res.ok) throw new Error('Failed to load cascade ' + url);
  const bytes = new Uint8Array(await res.arrayBuffer());
  try {
    self.cv.FS_unlink('/' + fsPath);
  } catch (_) {
    // Not present yet
  }
  self.cv.FS_createDataFile('/', fsPath, bytes, true, false, false);
  const classifier = new self.cv.CascadeClassifier();
  const ok = classifier.load(fsPath);
  if (!ok) throw new Error('OpenCV failed to load classifier ' + fsPath);
  return classifier;
}

async function initOpenCv() {
  try {
    importScripts('/cv/opencv.js');
    // Handle both synchronous and Promise-based opencv.js WASM initialization
    if (self.cv instanceof Promise) {
      self.cv = await self.cv;
    } else if (self.cv && !self.cv.Mat) {
      await new Promise((resolve) => {
        self.cv.onRuntimeInitialized = resolve;
      });
    }
    faceCascade = await loadCascadeIntoFs(
      '/cv/haarcascade_frontalface_default.xml',
      'face.xml',
    );
    upperBodyCascade = await loadCascadeIntoFs(
      '/cv/haarcascade_upperbody.xml',
      'upperbody.xml',
    );
    cvReady = true;
    self.postMessage({ type: 'ready' });
  } catch (err) {
    self.postMessage({
      type: 'error',
      message: err && err.message ? err.message : 'OpenCV initialization failed',
    });
  }
}

function updateTracker(rawDetections, now) {
  const matchedTrackIds = new Set();
  const nextTracks = [];

  for (const det of rawDetections) {
    let bestTrack = null;
    let bestScore = 0.22;
    for (const tr of activeTracks) {
      if (matchedTrackIds.has(tr.trackId)) continue;
      const score = Math.max(
        rectIoU(tr.fullBox, det.fullBox),
        rectIoU(tr.headBox, det.headBox),
      );
      if (score > bestScore) {
        bestScore = score;
        bestTrack = tr;
      }
    }

    if (bestTrack) {
      matchedTrackIds.add(bestTrack.trackId);
      const alpha = 0.58;
      nextTracks.push({
        trackId: bestTrack.trackId,
        headBox: lerpRect(bestTrack.headBox, det.headBox, alpha),
        bodyBox: lerpRect(bestTrack.bodyBox, det.bodyBox, alpha),
        fullBox: lerpRect(bestTrack.fullBox, det.fullBox, alpha),
        confidence: Math.max(bestTrack.confidence * 0.7, det.confidence),
        lastSeenTs: now,
      });
    } else {
      nextTracks.push({
        trackId: 'human_' + nextTrackSeq++,
        headBox: det.headBox,
        bodyBox: det.bodyBox,
        fullBox: det.fullBox,
        confidence: det.confidence,
        lastSeenTs: now,
      });
    }
  }

  // Short 320ms persistence prevents single-frame detection blink while aiming
  for (const tr of activeTracks) {
    if (!matchedTrackIds.has(tr.trackId) && now - tr.lastSeenTs < 320) {
      nextTracks.push(tr);
    }
  }

  activeTracks = nextTracks.slice(0, 8);
  return activeTracks;
}

function processFrame(rgbaBuffer, width, height) {
  if (!cvReady || !self.cv) return [];
  const cv = self.cv;
  const rgba = new cv.Mat(height, width, cv.CV_8UC4);
  const gray = new cv.Mat();
  const heads = new cv.RectVector();
  const bodies = new cv.RectVector();

  try {
    rgba.data.set(new Uint8ClampedArray(rgbaBuffer));
    cv.cvtColor(rgba, gray, cv.COLOR_RGBA2GRAY);
    cv.equalizeHist(gray, gray);

    const minFace = new cv.Size(Math.max(18, Math.round(width * 0.065)), Math.max(18, Math.round(width * 0.065)));
    const minUpper = new cv.Size(Math.max(36, Math.round(width * 0.14)), Math.max(36, Math.round(width * 0.14)));

    faceCascade.detectMultiScale(gray, heads, 1.15, 3, 0, minFace);
    upperBodyCascade.detectMultiScale(gray, bodies, 1.15, 2, 0, minUpper);

    const detections = [];

    // 1. Primary accurate head/face detections -> infer proportional body below
    for (let i = 0; i < heads.size(); i++) {
      const r = heads.get(i);
      const normHead = {
        x: r.x / width,
        y: r.y / height,
        w: r.width / width,
        h: r.height / height,
      };
      detections.push(buildFromHead(normHead));
    }

    // 2. Fuse or append upper-body detections (catches side-facing / farther players)
    for (let i = 0; i < bodies.size(); i++) {
      const r = bodies.get(i);
      const normUb = {
        x: r.x / width,
        y: r.y / height,
        w: r.width / width,
        h: r.height / height,
      };
      const candidate = buildFromUpperBody(normUb);
      const overlapsExisting = detections.some(
        (d) => rectIoU(d.fullBox, candidate.fullBox) > 0.25 || rectIoU(d.headBox, candidate.headBox) > 0.2,
      );
      if (!overlapsExisting) {
        detections.push(candidate);
      }
    }

    return updateTracker(detections, Date.now());
  } finally {
    rgba.delete();
    gray.delete();
    heads.delete();
    bodies.delete();
  }
}

self.onmessage = (e) => {
  const msg = e.data;
  if (!msg) return;
  if (msg.type === 'init') {
    void initOpenCv();
  } else if (msg.type === 'frame') {
    const t0 = performance.now();
    const targets = processFrame(msg.buffer, msg.width, msg.height);
    self.postMessage({
      type: 'detections',
      targets,
      inferenceMs: Math.round(performance.now() - t0),
    });
  } else if (msg.type === 'reset') {
    activeTracks = [];
  }
};
