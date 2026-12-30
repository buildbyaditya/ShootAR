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
  desertTan: PbrMaterialMaps;
  tacticalDeck: PbrMaterialMaps;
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

  // Blazing warm ballistic powder flash halo fading smoothly to zero alpha
  const core = ctx.createRadialGradient(cx, cy, 2, cx, cy, size * 0.46);
  core.addColorStop(0.0, 'rgba(255, 255, 250, 1.0)');
  core.addColorStop(0.14, 'rgba(255, 232, 150, 0.96)');
  core.addColorStop(0.32, 'rgba(255, 145, 32, 0.68)');
  core.addColorStop(0.62, 'rgba(255, 72, 12, 0.2)');
  core.addColorStop(1.0, 'rgba(255, 40, 0, 0.0)');
  ctx.fillStyle = core;
  ctx.fillRect(0, 0, size, size);

  // Asymmetric organic fiery gas jets (zero flat wedge look!)
  const spikeAngles = [0, 0.95, 2.15, 3.12, 4.18, 5.25];
  spikeAngles.forEach((ang, idx) => {
    const len = size * (idx % 2 === 0 ? 0.47 : 0.34);
    const halfW = idx % 2 === 0 ? 15 : 10;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(ang);
    const spike = ctx.createLinearGradient(0, 0, len, 0);
    spike.addColorStop(0.0, 'rgba(255, 252, 224, 0.98)');
    spike.addColorStop(0.28, 'rgba(255, 188, 66, 0.8)');
    spike.addColorStop(0.68, 'rgba(255, 92, 16, 0.28)');
    spike.addColorStop(1.0, 'rgba(255, 40, 0, 0.0)');
    ctx.fillStyle = spike;
    ctx.beginPath();
    ctx.moveTo(-4, 0);
    ctx.quadraticCurveTo(len * 0.28, -halfW, len, 0);
    ctx.quadraticCurveTo(len * 0.28, halfW, -4, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  });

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

function buildDesertTanCerakote(): PbrMaterialMaps {
  const size = 256;
  const [cCol, col] = makeCanvas(size);
  const [cBmp, bmp] = makeCanvas(size);
  const [cRgh, rgh] = makeCanvas(size);

  col.fillStyle = '#9c835d';
  col.fillRect(0, 0, size, size);
  bmp.fillStyle = '#808080';
  bmp.fillRect(0, 0, size, size);
  rgh.fillStyle = '#9c9c9c';
  rgh.fillRect(0, 0, size, size);

  // Subtle matte cerakote powder-coat grain & edge scuffing
  for (let i = 0; i < 4200; i++) {
    const px = (i * 97) % size;
    const py = (i * 53 + Math.floor(i / 8) * 13) % size;
    const d = (i % 21) - 10;
    col.fillStyle = `rgb(${152 + d}, ${126 + Math.round(d * 0.85)}, ${89 + Math.round(d * 0.65)})`;
    col.fillRect(px, py, 2, 2);
    const bv = 112 + ((i * 31) % 36);
    bmp.fillStyle = `rgb(${bv},${bv},${bv})`;
    bmp.fillRect(px, py, 2, 2);
  }

  // Machined receiver seams, rail grooves & anodized fasteners
  col.strokeStyle = 'rgba(42, 34, 24, 0.55)';
  col.lineWidth = 2;
  col.strokeRect(12, 12, size - 24, size - 24);
  for (let y = 32; y < size - 24; y += 48) {
    col.fillStyle = 'rgba(38, 30, 20, 0.25)';
    col.fillRect(16, y, size - 32, 3);
    bmp.fillStyle = '#404040';
    bmp.fillRect(16, y, size - 32, 3);
    rgh.fillStyle = '#c0c0c0';
    rgh.fillRect(16, y, size - 32, 3);
  }
  col.strokeStyle = 'rgba(224, 204, 168, 0.28)';
  col.lineWidth = 1.2;
  col.strokeRect(15, 15, size - 30, size - 30);

  return {
    map: finalizeTexture(cCol, 2, 2, true),
    bumpMap: finalizeTexture(cBmp, 2, 2, false),
    roughnessMap: finalizeTexture(cRgh, 2, 2, false),
  };
}

function buildTacticalArenaDeck(): PbrMaterialMaps {
  const size = 512;
  const [cCol, col] = makeCanvas(size);
  const [cBmp, bmp] = makeCanvas(size);
  const [cRgh, rgh] = makeCanvas(size);

  col.fillStyle = '#141c28';
  col.fillRect(0, 0, size, size);
  bmp.fillStyle = '#808080';
  bmp.fillRect(0, 0, size, size);
  rgh.fillStyle = '#9e9e9e';
  rgh.fillRect(0, 0, size, size);

  // Fine weathered concrete / asphalt aggregate speckle
  for (let i = 0; i < 9500; i++) {
    const x = (i * 131 + Math.floor(i / 17) * 7) % size;
    const y = (i * 223 + Math.floor(i / 29) * 11) % size;
    const v = 18 + (i % 24);
    col.fillStyle = `rgb(${v},${v + 7},${v + 16})`;
    col.fillRect(x, y, 2, 2);
    const bv = 104 + (i % 48);
    bmp.fillStyle = `rgb(${bv},${bv},${bv})`;
    bmp.fillRect(x, y, 2, 2);
    const rv = 115 + (i % 90);
    rgh.fillStyle = `rgb(${rv},${rv},${rv})`;
    rgh.fillRect(x, y, 3, 3);
  }

  // Expansion joint concrete slab grid
  col.strokeStyle = 'rgba(4, 8, 14, 0.85)';
  col.lineWidth = 4;
  bmp.strokeStyle = '#242424';
  bmp.lineWidth = 6;
  rgh.strokeStyle = '#e0e0e0';
  rgh.lineWidth = 6;
  for (const pos of [0, 256]) {
    col.beginPath();
    col.moveTo(pos, 0);
    col.lineTo(pos, size);
    col.moveTo(0, pos);
    col.lineTo(size, pos);
    col.stroke();
    bmp.beginPath();
    bmp.moveTo(pos, 0);
    bmp.lineTo(pos, size);
    bmp.moveTo(0, pos);
    bmp.lineTo(size, pos);
    bmp.stroke();
    rgh.beginPath();
    rgh.moveTo(pos, 0);
    rgh.lineTo(pos, size);
    rgh.moveTo(0, pos);
    rgh.lineTo(size, pos);
    rgh.stroke();
  }

  // Subtle metallic wear stripe & tactical stencil crosshairs
  col.strokeStyle = 'rgba(0, 229, 255, 0.14)';
  col.lineWidth = 2;
  col.strokeRect(18, 18, 220, 220);
  col.strokeRect(274, 274, 220, 220);
  col.fillStyle = 'rgba(255, 184, 0, 0.12)';
  col.fillRect(24, 232, 88, 6);
  col.fillRect(400, 20, 88, 6);

  return {
    map: finalizeTexture(cCol, 8, 8, true),
    bumpMap: finalizeTexture(cBmp, 8, 8, false),
    roughnessMap: finalizeTexture(cRgh, 8, 8, false),
  };
}

/**
 * Generates a realistic 512x256 studio/outdoor HDR-style equirectangular PMREM reflection map
 * so brushed titanium, gunmetal, carbon fiber, gold skins, and sapphire optic lenses pop with
 * photorealistic specular highlights and warm/cool ambient contrast!
 */
export function createProceduralEnvMap(renderer: THREE.WebGLRenderer): THREE.Texture {
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#dff2ff'); // bright zenith sky
  grad.addColorStop(0.24, '#79a8d8'); // cool clear sky
  grad.addColorStop(0.46, '#2a3c56'); // distant horizon band
  grad.addColorStop(0.51, '#d8e4ef'); // bright horizon atmospheric rim
  grad.addColorStop(0.56, '#262d38'); // dark ground bounce
  grad.addColorStop(0.8, '#141922'); // asphalt bounce
  grad.addColorStop(1, '#090d14');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Warm sunlight key disc (gives authentic warm highlight glint on metallic edges & barrels)
  const sun = ctx.createRadialGradient(w * 0.72, h * 0.24, 4, w * 0.72, h * 0.24, 58);
  sun.addColorStop(0, 'rgba(255, 250, 232, 1)');
  sun.addColorStop(0.25, 'rgba(255, 224, 168, 0.85)');
  sun.addColorStop(1, 'rgba(255, 195, 110, 0)');
  ctx.fillStyle = sun;
  ctx.fillRect(0, 0, w, h);

  // Overhead studio softboxes for crisp brushed-metal longitudinal streaks along receivers
  ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.fillRect(42, 26, 132, 22);
  ctx.fillRect(216, 40, 92, 16);
  // Subtle cool tactical rim strip opposite the warm key sun
  ctx.fillStyle = 'rgba(110, 215, 255, 0.65)';
  ctx.fillRect(16, 118, 220, 10);
  // Warm amber floor bounce card
  ctx.fillStyle = 'rgba(255, 175, 85, 0.28)';
  ctx.fillRect(320, 134, 168, 16);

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
    desertTan: buildDesertTanCerakote(),
    tacticalDeck: buildTacticalArenaDeck(),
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
