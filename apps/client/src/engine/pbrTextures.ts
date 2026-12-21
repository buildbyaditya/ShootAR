import * as THREE from 'three';
import textures from 'textures';

export interface PbrMaterialMaps {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

export interface WildlandsTextureSuite {
  gunmetal: PbrMaterialMaps;
  carbonFiber: PbrMaterialMaps;
  knurledGrip: PbrMaterialMaps;
  agentGlove: PbrMaterialMaps;
  suitSleeve: PbrMaterialMaps;
  droneHull: PbrMaterialMaps;
  rotorBlur: THREE.CanvasTexture;
  muzzleStar: THREE.CanvasTexture;
  smokePuff: THREE.CanvasTexture;
  visorPatternMeta: { id: string; url: string };
}

function makeCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  repeatX = 1,
  repeatY = 1,
  isColor = true,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.needsUpdate = true;
  return tex;
}

function buildBrushedGunmetal(): PbrMaterialMaps {
  const size = 256;
  const [cCol, col] = makeCanvas(size);
  const [cBmp, bmp] = makeCanvas(size);
  const [cRgh, rgh] = makeCanvas(size);

  col.fillStyle = '#222a36';
  col.fillRect(0, 0, size, size);
  bmp.fillStyle = '#808080';
  bmp.fillRect(0, 0, size, size);
  rgh.fillStyle = '#525252';
  rgh.fillRect(0, 0, size, size);

  // Fine horizontal CNC-brushed titanium striations & micro edge wear
  for (let y = 0; y < size; y++) {
    const streak = (Math.sin(y * 1.9) * 0.5 + 0.5) * 20 + ((y * 37) % 19);
    const vCol = Math.round(30 + streak * 0.9);
    col.fillStyle = `rgb(${vCol}, ${vCol + 6}, ${vCol + 14})`;
    col.fillRect(0, y, size, 1);

    const vBmp = Math.round(112 + (streak % 32));
    bmp.fillStyle = `rgb(${vBmp},${vBmp},${vBmp})`;
    bmp.fillRect(0, y, size, 1);

    const vRgh = Math.round(68 + (streak % 40));
    rgh.fillStyle = `rgb(${vRgh},${vRgh},${vRgh})`;
    rgh.fillRect(0, y, size, 1);
  }

  // Machined receiver panel seams & hex rivets
  col.strokeStyle = 'rgba(8, 12, 18, 0.72)';
  col.lineWidth = 2;
  col.strokeRect(10, 10, size - 20, size - 20);
  col.beginPath();
  col.moveTo(0, size * 0.5);
  col.lineTo(size, size * 0.5);
  col.stroke();

  bmp.strokeStyle = '#303030';
  bmp.lineWidth = 3;
  bmp.strokeRect(10, 10, size - 20, size - 20);

  // Edge metallic wear highlight
  col.strokeStyle = 'rgba(180, 200, 224, 0.25)';
  col.lineWidth = 1;
  col.strokeRect(13, 13, size - 26, size - 26);

  // Recessed precision bolts
  const bolts: readonly [number, number][] = [
    [24, 24],
    [size - 24, 24],
    [24, size - 24],
    [size - 24, size - 24],
  ];
  for (const [bx, by] of bolts) {
    col.fillStyle = '#0f1722';
    col.beginPath();
    col.arc(bx, by, 5, 0, Math.PI * 2);
    col.fill();
    col.strokeStyle = '#64748b';
    col.lineWidth = 1.5;
    col.stroke();

    bmp.fillStyle = '#202020';
    bmp.beginPath();
    bmp.arc(bx, by, 5, 0, Math.PI * 2);
    bmp.fill();
  }

  return {
    map: finalizeTexture(cCol, 2, 2, true),
    bumpMap: finalizeTexture(cBmp, 2, 2, false),
    roughnessMap: finalizeTexture(cRgh, 2, 2, false),
  };
}

function buildCarbonFiber(): PbrMaterialMaps {
  const size = 128;
  const [cCol, col] = makeCanvas(size);
  const [cBmp, bmp] = makeCanvas(size);
  const [cRgh, rgh] = makeCanvas(size);

  col.fillStyle = '#0c1017';
  col.fillRect(0, 0, size, size);
  bmp.fillStyle = '#606060';
  bmp.fillRect(0, 0, size, size);
  rgh.fillStyle = '#555555';
  rgh.fillRect(0, 0, size, size);

  const cell = 8;
  for (let y = 0; y < size; y += cell) {
    for (let x = 0; x < size; x += cell) {
      const diag = ((x / cell + y / cell) % 4 + 4) % 4;
      const bright = diag < 2;
      const gCol = col.createLinearGradient(x, y, x + cell, y + cell);
      if (bright) {
        gCol.addColorStop(0, '#141a24');
        gCol.addColorStop(0.5, '#313d4f');
        gCol.addColorStop(1, '#11161f');
      } else {
        gCol.addColorStop(0, '#0a0e14');
        gCol.addColorStop(0.5, '#1d2532');
        gCol.addColorStop(1, '#090c11');
      }
      col.fillStyle = gCol;
      col.fillRect(x + 0.5, y + 0.5, cell - 1, cell - 1);

      bmp.fillStyle = bright ? '#c8c8c8' : '#4a4a4a';
      bmp.fillRect(x + 1, y + 1, cell - 2, cell - 2);

      rgh.fillStyle = bright ? '#484848' : '#909090';
      rgh.fillRect(x, y, cell, cell);
    }
  }

  return {
    map: finalizeTexture(cCol, 4, 4, true),
    bumpMap: finalizeTexture(cBmp, 4, 4, false),
    roughnessMap: finalizeTexture(cRgh, 4, 4, false),
  };
}

function buildKnurledGrip(): PbrMaterialMaps {
  const size = 128;
  const [cCol, col] = makeCanvas(size);
  const [cBmp, bmp] = makeCanvas(size);
  const [cRgh, rgh] = makeCanvas(size);

  col.fillStyle = '#14181f';
  col.fillRect(0, 0, size, size);
  bmp.fillStyle = '#252525';
  bmp.fillRect(0, 0, size, size);
  rgh.fillStyle = '#c8c8c8';
  rgh.fillRect(0, 0, size, size);

  const step = 12;
  for (let y = 0; y < size; y += step) {
    for (let x = 0; x < size; x += step) {
      col.fillStyle = '#222832';
      col.beginPath();
      col.moveTo(x + step / 2, y + 1);
      col.lineTo(x + step - 1, y + step / 2);
      col.lineTo(x + step / 2, y + step - 1);
      col.lineTo(x + 1, y + step / 2);
      col.closePath();
      col.fill();

      bmp.fillStyle = '#e0e0e0';
      bmp.beginPath();
      bmp.moveTo(x + step / 2, y + 2);
      bmp.lineTo(x + step - 2, y + step / 2);
      bmp.lineTo(x + step / 2, y + step - 2);
      bmp.lineTo(x + 2, y + step / 2);
      bmp.closePath();
      bmp.fill();
    }
  }

  return {
    map: finalizeTexture(cCol, 3, 3, true),
    bumpMap: finalizeTexture(cBmp, 3, 3, false),
    roughnessMap: finalizeTexture(cRgh, 3, 3, false),
  };
}

function buildAgentLeatherGlove(): PbrMaterialMaps {
  const size = 256;
  const [cCol, col] = makeCanvas(size);
  const [cBmp, bmp] = makeCanvas(size);
  const [cRgh, rgh] = makeCanvas(size);

  // Matte stealth-agent black leather base (Hitman tactile look!)
  col.fillStyle = '#13151a';
  col.fillRect(0, 0, size, size);
  bmp.fillStyle = '#707070';
  bmp.fillRect(0, 0, size, size);
  rgh.fillStyle = '#a8a8a8';
  rgh.fillRect(0, 0, size, size);

  // Leather pebble micro-grain
  for (let i = 0; i < 2400; i++) {
    const px = (i * 73) % size;
    const py = (i * 139 + Math.floor(i / 4) * 17) % size;
    const rad = 1 + (i % 3);
    const v = 16 + (i % 15);
    col.fillStyle = `rgb(${v},${v + 1},${v + 3})`;
    col.beginPath();
    col.arc(px, py, rad, 0, Math.PI * 2);
    col.fill();

    const bv = 95 + (i % 70);
    bmp.fillStyle = `rgb(${bv},${bv},${bv})`;
    bmp.beginPath();
    bmp.arc(px, py, rad, 0, Math.PI * 2);
    bmp.fill();
  }

  // Precision glove stitching seams
  col.strokeStyle = 'rgba(72, 82, 98, 0.55)';
  col.setLineDash([5, 4]);
  col.lineWidth = 2;
  col.beginPath();
  col.moveTo(0, size * 0.35);
  col.lineTo(size, size * 0.35);
  col.moveTo(0, size * 0.72);
  col.lineTo(size, size * 0.72);
  col.stroke();

  return {
    map: finalizeTexture(cCol, 2, 2, true),
    bumpMap: finalizeTexture(cBmp, 2, 2, false),
    roughnessMap: finalizeTexture(cRgh, 2, 2, false),
  };
}

function buildTailoredSuitSleeve(): PbrMaterialMaps {
  const size = 128;
  const [cCol, col] = makeCanvas(size);
  const [cBmp, bmp] = makeCanvas(size);
  const [cRgh, rgh] = makeCanvas(size);

  col.fillStyle = '#11141b';
  col.fillRect(0, 0, size, size);
  bmp.fillStyle = '#787878';
  bmp.fillRect(0, 0, size, size);
  rgh.fillStyle = '#d8d8d8';
  rgh.fillRect(0, 0, size, size);

  // Fine dark tailored wool/tactical twill weave
  for (let y = 0; y < size; y += 3) {
    col.fillStyle = y % 6 === 0 ? '#181d27' : '#0e1118';
    col.fillRect(0, y, size, 1.5);
    bmp.fillStyle = y % 6 === 0 ? '#989898' : '#585858';
    bmp.fillRect(0, y, size, 1.5);
  }

  return {
    map: finalizeTexture(cCol, 3, 3, true),
    bumpMap: finalizeTexture(cBmp, 3, 3, false),
    roughnessMap: finalizeTexture(cRgh, 3, 3, false),
  };
}

function buildDroneAircraftHull(): PbrMaterialMaps {
  const size = 256;
  const [cCol, col] = makeCanvas(size);
  const [cBmp, bmp] = makeCanvas(size);
  const [cRgh, rgh] = makeCanvas(size);

  col.fillStyle = '#2d3748';
  col.fillRect(0, 0, size, size);
  bmp.fillStyle = '#808080';
  bmp.fillRect(0, 0, size, size);
  rgh.fillStyle = '#606060';
  rgh.fillRect(0, 0, size, size);

  // Industrial matte aircraft composite grain
  for (let y = 0; y < size; y += 2) {
    const shade = 42 + ((y * 19) % 14);
    col.fillStyle = `rgb(${shade},${shade + 8},${shade + 18})`;
    col.fillRect(0, y, size, 2);
  }

  // Panel lines + cooling louvers
  col.strokeStyle = '#0f172a';
  col.lineWidth = 3;
  col.strokeRect(8, 8, size - 16, size - 16);
  bmp.strokeStyle = '#222222';
  bmp.lineWidth = 4;
  bmp.strokeRect(8, 8, size - 16, size - 16);

  // Cooling vent slats
  for (let i = 0; i < 6; i++) {
    const vy = 44 + i * 16;
    col.fillStyle = '#0b111c';
    col.fillRect(36, vy, size - 72, 7);
    bmp.fillStyle = '#181818';
    bmp.fillRect(36, vy, size - 72, 7);
  }

  // Subtle amber industrial hazard stripe strip near lower edge
  col.fillStyle = '#d97706';
  col.fillRect(16, size - 34, size - 32, 12);
  col.fillStyle = '#111827';
  for (let x = 16; x < size - 24; x += 22) {
    col.beginPath();
    col.moveTo(x, size - 34);
    col.lineTo(x + 11, size - 34);
    col.lineTo(x + 4, size - 22);
    col.lineTo(x - 7, size - 22);
    col.closePath();
    col.fill();
  }

  return {
    map: finalizeTexture(cCol, 1, 1, true),
    bumpMap: finalizeTexture(cBmp, 1, 1, false),
    roughnessMap: finalizeTexture(cRgh, 1, 1, false),
  };
}

function buildRotorMotionBlurTexture(): THREE.CanvasTexture {
  const size = 256;
  const [c, ctx] = makeCanvas(size);
  const cx = size / 2;
  const cy = size / 2;
  const r = size * 0.48;

  ctx.clearRect(0, 0, size, size);

  // Translucent radial motion-blur sweep representing high-RPM carbon propellers
  const grad = ctx.createRadialGradient(cx, cy, r * 0.14, cx, cy, r);
  grad.addColorStop(0, 'rgba(30, 41, 59, 0.85)');
  grad.addColorStop(0.22, 'rgba(148, 163, 184, 0.18)');
  grad.addColorStop(0.75, 'rgba(203, 213, 225, 0.28)');
  grad.addColorStop(0.92, 'rgba(56, 189, 248, 0.65)');
  grad.addColorStop(1, 'rgba(56, 189, 248, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();

  // Motion-smeared twin blade arcs
  for (let b = 0; b < 2; b++) {
    const base = b * Math.PI;
    ctx.fillStyle = 'rgba(226, 232, 240, 0.34)';
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, r * 0.94, base - 0.38, base + 0.38);
    ctx.closePath();
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildMuzzleStarTexture(): THREE.CanvasTexture {
  const size = 256;
  const [c, ctx] = makeCanvas(size);
  const cx = size / 2;
  const cy = size / 2;

  ctx.clearRect(0, 0, size, size);

  // Bright core plasma halo
  const core = ctx.createRadialGradient(cx, cy, 4, cx, cy, size * 0.48);
  core.addColorStop(0, 'rgba(255, 255, 255, 1)');
  core.addColorStop(0.24, 'rgba(186, 244, 255, 0.92)');
  core.addColorStop(0.55, 'rgba(56, 189, 248, 0.38)');
  core.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = core;
  ctx.fillRect(0, 0, size, size);

  // 6 crisp volumetric blast spikes
  ctx.save();
  ctx.translate(cx, cy);
  for (let i = 0; i < 6; i++) {
    ctx.rotate(Math.PI / 3);
    const spike = ctx.createLinearGradient(0, 0, size * 0.48, 0);
    spike.addColorStop(0, 'rgba(255,255,255,0.95)');
    spike.addColorStop(0.5, 'rgba(125,211,252,0.45)');
    spike.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = spike;
    ctx.beginPath();
    ctx.moveTo(0, -10);
    ctx.lineTo(size * 0.48, 0);
    ctx.lineTo(0, 10);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildSmokePuffTexture(): THREE.CanvasTexture {
  const size = 128;
  const [c, ctx] = makeCanvas(size);
  const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
  g.addColorStop(0, 'rgba(226, 232, 240, 0.65)');
  g.addColorStop(0.55, 'rgba(148, 163, 184, 0.24)');
  g.addColorStop(1, 'rgba(15, 23, 42, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates a realistic studio/sky equirectangular PMREM reflection environment
 * so brushed titanium, gunmetal, carbon fiber, and sapphire optic lenses show true PBR highlights!
 */
export function createProceduralEnvMap(renderer: THREE.WebGLRenderer): THREE.Texture {
  const [canvas, ctx] = makeCanvas(256);
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#c7e8ff');
  grad.addColorStop(0.32, '#476b99');
  grad.addColorStop(0.5, '#1e293b');
  grad.addColorStop(0.68, '#38bdf8');
  grad.addColorStop(1, '#09111f');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  // Overhead studio softbox specular strips for crisp metallic edge reflections
  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.fillRect(28, 30, 88, 18);
  ctx.fillRect(156, 46, 64, 14);
  ctx.fillStyle = 'rgba(0, 229, 255, 0.55)';
  ctx.fillRect(10, 128, 236, 8);

  const equirect = new THREE.CanvasTexture(canvas);
  equirect.mapping = THREE.EquirectangularReflectionMapping;
  equirect.colorSpace = THREE.SRGBColorSpace;

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTarget = pmrem.fromEquirectangular(equirect);
  equirect.dispose();
  pmrem.dispose();
  return envTarget.texture;
}

let cachedSuite: WildlandsTextureSuite | null = null;

export function getWildlandsTextureSuite(): WildlandsTextureSuite {
  if (cachedSuite) return cachedSuite;

  // Use riccardoscalco/textures library to generate our tactical visor pattern descriptor
  const visorPattern = textures
    .lines()
    .orientation('diagonal')
    .size(12)
    .strokeWidth(1)
    .stroke('rgba(0,229,255,0.14)');

  cachedSuite = {
    gunmetal: buildBrushedGunmetal(),
    carbonFiber: buildCarbonFiber(),
    knurledGrip: buildKnurledGrip(),
    agentGlove: buildAgentLeatherGlove(),
    suitSleeve: buildTailoredSuitSleeve(),
    droneHull: buildDroneAircraftHull(),
    rotorBlur: buildRotorMotionBlurTexture(),
    muzzleStar: buildMuzzleStarTexture(),
    smokePuff: buildSmokePuffTexture(),
    visorPatternMeta: {
      id: String(visorPattern.id()),
      url: visorPattern.url(),
    },
  };
  return cachedSuite;
}
