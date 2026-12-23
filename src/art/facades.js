import * as THREE from 'three';
import {
  createCanvas,
  heightToNormalTexture,
  makeCanvasTexture,
  mulberry32,
  tileFbm2D,
} from './texUtils.js';

const SIZE = 512;

function createPBRBuffers() {
  const albedo = createCanvas(SIZE);
  const rough = createCanvas(SIZE);
  const metal = createCanvas(SIZE);
  const emissive = createCanvas(SIZE);
  const height = new Float32Array(SIZE * SIZE);
  height.fill(0.5);

  // Initialize roughness=0.5, metalness=0, emissive=black
  rough.ctx.fillStyle = 'rgb(128,128,128)';
  rough.ctx.fillRect(0, 0, SIZE, SIZE);
  metal.ctx.fillStyle = 'rgb(0,0,0)';
  metal.ctx.fillRect(0, 0, SIZE, SIZE);
  emissive.ctx.fillStyle = 'rgb(0,0,0)';
  emissive.ctx.fillRect(0, 0, SIZE, SIZE);

  return { albedo, rough, metal, emissive, height };
}

function fillHeightRect(height, x0, y0, w, h, val) {
  const xStart = Math.max(0, Math.floor(x0));
  const yStart = Math.max(0, Math.floor(y0));
  const xEnd = Math.min(SIZE, Math.ceil(x0 + w));
  const yEnd = Math.min(SIZE, Math.ceil(y0 + h));
  for (let y = yStart; y < yEnd; y++) {
    const row = y * SIZE;
    for (let x = xStart; x < xEnd; x++) {
      height[row + x] = val;
    }
  }
}

function finalizeMaterial(buf, opts = {}) {
  const { normalScale = 1.2, emissiveIntensity = 0.85, roughness = 1.0, metalness = 1.0 } = opts;
  return new THREE.MeshStandardMaterial({
    map: makeCanvasTexture(buf.albedo.canvas, { srgb: true }),
    normalMap: heightToNormalTexture(buf.height, SIZE, normalScale * 2.2),
    normalScale: new THREE.Vector2(normalScale, normalScale),
    roughnessMap: makeCanvasTexture(buf.rough.canvas, { srgb: false }),
    metalnessMap: makeCanvasTexture(buf.metal.canvas, { srgb: false }),
    emissiveMap: makeCanvasTexture(buf.emissive.canvas, { srgb: true }),
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity,
    roughness,
    metalness,
  });
}

/**
 * Draw interior office/room details (blinds, ceiling light bar, warm/cool glow).
 */
function drawWindowInterior(buf, x, y, w, h, rng, style = 'office') {
  const { albedo, rough, metal, emissive, height } = buf;
  const isLit = rng() < (style === 'retail' ? 0.88 : 0.46);
  const blindRatio = rng() < 0.55 ? 0.15 + rng() * 0.55 : 0;

  // Glass base
  const skyGrad = albedo.ctx.createLinearGradient(x, y, x, y + h);
  if (style === 'tower') {
    skyGrad.addColorStop(0, '#2a4d64');
    skyGrad.addColorStop(0.55, '#1b3549');
    skyGrad.addColorStop(1, '#122230');
  } else if (style === 'retail') {
    skyGrad.addColorStop(0, '#24303a');
    skyGrad.addColorStop(1, '#181e24');
  } else {
    skyGrad.addColorStop(0, '#22303c');
    skyGrad.addColorStop(1, '#141c24');
  }
  albedo.ctx.fillStyle = skyGrad;
  albedo.ctx.fillRect(x, y, w, h);

  // Subtle interior silhouettes
  if (isLit) {
    const warm = style === 'brick' || style === 'civic' || style === 'retail' || rng() < 0.55;
    const r = warm ? 255 : 210;
    const g = warm ? 205 + Math.floor(rng() * 30) : 230;
    const b = warm ? 135 + Math.floor(rng() * 35) : 255;
    const strength = style === 'retail' ? 0.78 + rng() * 0.2 : 0.42 + rng() * 0.48;

    const eGrad = emissive.ctx.createLinearGradient(x, y, x, y + h);
    eGrad.addColorStop(0, `rgba(${r},${g},${b},${(strength * 0.95).toFixed(2)})`);
    eGrad.addColorStop(0.45, `rgba(${r},${g},${b},${(strength * 0.72).toFixed(2)})`);
    eGrad.addColorStop(1, `rgba(${Math.floor(r * 0.7)},${Math.floor(g * 0.65)},${Math.floor(b * 0.6)},${(strength * 0.45).toFixed(2)})`);
    emissive.ctx.fillStyle = eGrad;
    emissive.ctx.fillRect(x + 1, y + 1, w - 2, h - 2);

    // Subtle warm tint on albedo too
    albedo.ctx.fillStyle = `rgba(${r},${g},${b},0.16)`;
    albedo.ctx.fillRect(x + 1, y + 1, w - 2, h - 2);

    // Ceiling luminaire bar
    emissive.ctx.fillStyle = `rgba(255,250,235,${Math.min(1, strength + 0.15).toFixed(2)})`;
    emissive.ctx.fillRect(x + w * 0.2, y + 3, w * 0.6, Math.max(2, h * 0.06));
  } else {
    // Unlit room: faint desk/curtain depth
    albedo.ctx.fillStyle = 'rgba(10, 16, 22, 0.35)';
    albedo.ctx.fillRect(x + 2, y + h * 0.55, w - 4, h * 0.43);
  }

  // Horizontal Venetian blinds
  if (blindRatio > 0) {
    const blindH = Math.floor(h * blindRatio);
    albedo.ctx.fillStyle = style === 'tower' ? 'rgba(180,192,202,0.38)' : 'rgba(215,205,188,0.45)';
    albedo.ctx.fillRect(x + 1, y + 1, w - 2, blindH);
    for (let sy = y + 3; sy < y + blindH; sy += 4) {
      albedo.ctx.fillStyle = 'rgba(25,30,36,0.28)';
      albedo.ctx.fillRect(x + 1, sy, w - 2, 1);
      if (isLit) {
        emissive.ctx.fillStyle = 'rgba(0,0,0,0.42)';
        emissive.ctx.fillRect(x + 1, sy - 2, w - 2, 2);
      }
    }
  }

  // Diagonal specular sky sheen on glass
  const sheen = albedo.ctx.createLinearGradient(x, y, x + w, y + h);
  sheen.addColorStop(0, 'rgba(190,225,245,0.14)');
  sheen.addColorStop(0.5, 'rgba(190,225,245,0.02)');
  sheen.addColorStop(1, 'rgba(255,255,255,0.08)');
  albedo.ctx.fillStyle = sheen;
  albedo.ctx.fillRect(x, y, w, h);

  // Glass PBR: smooth & moderately reflective
  rough.ctx.fillStyle = 'rgb(22,22,22)';
  rough.ctx.fillRect(x, y, w, h);
  metal.ctx.fillStyle = style === 'tower' ? 'rgb(72,72,72)' : 'rgb(38,38,38)';
  metal.ctx.fillRect(x, y, w, h);
  fillHeightRect(height, x, y, w, h, 0.25);
}

/**
 * 1. Modern glass curtain-wall tower.
 */
function buildGlassTower() {
  const buf = createPBRBuffers();
  const rng = mulberry32(101);
  const cols = 4;
  const rows = 4;
  const cellW = SIZE / cols;
  const cellH = SIZE / rows;

  // Base dark anodized aluminum frame
  buf.albedo.ctx.fillStyle = '#252c34';
  buf.albedo.ctx.fillRect(0, 0, SIZE, SIZE);
  buf.rough.ctx.fillStyle = 'rgb(88,88,88)';
  buf.rough.ctx.fillRect(0, 0, SIZE, SIZE);
  buf.metal.ctx.fillStyle = 'rgb(215,215,215)';
  buf.metal.ctx.fillRect(0, 0, SIZE, SIZE);
  fillHeightRect(buf.height, 0, 0, SIZE, SIZE, 0.85);

  for (let r = 0; r < rows; r++) {
    const cy = r * cellH;
    // Spandrel band at bottom of each floor
    const spandrelH = 26;
    const spGrad = buf.albedo.ctx.createLinearGradient(0, cy + cellH - spandrelH, 0, cy + cellH);
    spGrad.addColorStop(0, '#303b46');
    spGrad.addColorStop(1, '#1e252c');
    buf.albedo.ctx.fillStyle = spGrad;
    buf.albedo.ctx.fillRect(0, cy + cellH - spandrelH, SIZE, spandrelH);
    buf.rough.ctx.fillStyle = 'rgb(65,65,65)';
    buf.rough.ctx.fillRect(0, cy + cellH - spandrelH, SIZE, spandrelH);
    buf.metal.ctx.fillStyle = 'rgb(180,180,180)';
    buf.metal.ctx.fillRect(0, cy + cellH - spandrelH, SIZE, spandrelH);
    fillHeightRect(buf.height, 0, cy + cellH - spandrelH, SIZE, spandrelH, 0.68);

    for (let c = 0; c < cols; c++) {
      const cx = c * cellW;
      const pad = 6;
      const winW = cellW - pad * 2;
      const winH = cellH - spandrelH - pad * 2;
      drawWindowInterior(buf, cx + pad, cy + pad, winW, winH, rng, 'tower');

      // Thin secondary horizontal transom mullion
      const transY = cy + pad + Math.floor(winH * 0.28);
      buf.albedo.ctx.fillStyle = '#2b333c';
      buf.albedo.ctx.fillRect(cx + pad, transY, winW, 4);
      buf.emissive.ctx.fillStyle = '#000000';
      buf.emissive.ctx.fillRect(cx + pad, transY, winW, 4);
      buf.rough.ctx.fillStyle = 'rgb(85,85,85)';
      buf.rough.ctx.fillRect(cx + pad, transY, winW, 4);
      buf.metal.ctx.fillStyle = 'rgb(210,210,210)';
      buf.metal.ctx.fillRect(cx + pad, transY, winW, 4);
      fillHeightRect(buf.height, cx + pad, transY, winW, 4, 0.8);
    }
  }

  return finalizeMaterial(buf, { normalScale: 1.15, emissiveIntensity: 0.9 });
}

/**
 * 2. Historic urban brick facade with mortar joints, stone sills/lintels, and sash windows.
 */
function buildHistoricBrick() {
  const buf = createPBRBuffers();
  const rng = mulberry32(202);

  // Mortar base
  buf.albedo.ctx.fillStyle = '#b9afa1';
  buf.albedo.ctx.fillRect(0, 0, SIZE, SIZE);
  buf.rough.ctx.fillStyle = 'rgb(235,235,235)';
  buf.rough.ctx.fillRect(0, 0, SIZE, SIZE);
  fillHeightRect(buf.height, 0, 0, SIZE, SIZE, 0.35);

  // Running-bond brick courses
  const brickH = 12;
  const brickW = 32;
  const mortar = 2;
  const courses = Math.ceil(SIZE / brickH);
  for (let row = 0; row < courses; row++) {
    const y = row * brickH;
    const offset = (row % 2) * (brickW * 0.5);
    for (let x = -brickW; x < SIZE + brickW; x += brickW) {
      const bx = x + offset + mortar * 0.5;
      const by = y + mortar * 0.5;
      const bw = brickW - mortar;
      const bh = brickH - mortar;

      const tone = rng();
      const r = Math.floor(132 + tone * 44);
      const g = Math.floor(58 + tone * 26);
      const b = Math.floor(42 + tone * 18);
      buf.albedo.ctx.fillStyle = `rgb(${r},${g},${b})`;
      buf.albedo.ctx.fillRect(bx, by, bw, bh);

      const roughVal = Math.floor(195 + rng() * 40);
      buf.rough.ctx.fillStyle = `rgb(${roughVal},${roughVal},${roughVal})`;
      buf.rough.ctx.fillRect(bx, by, bw, bh);
      fillHeightRect(buf.height, bx, by, bw, bh, 0.62 + rng() * 0.1);
    }
  }

  // Subtle grime/weathering pass
  for (let y = 0; y < SIZE; y += 2) {
    for (let x = 0; x < SIZE; x += 2) {
      const n = tileFbm2D(x / SIZE, y / SIZE, 6, 3, 211);
      if (n < 0.45) {
        buf.albedo.ctx.fillStyle = `rgba(35,28,24,${((0.45 - n) * 0.35).toFixed(2)})`;
        buf.albedo.ctx.fillRect(x, y, 2, 2);
      }
    }
  }

  // 2x4 arched/linteled sash windows
  const cols = 4;
  const rows = 2;
  const cellW = SIZE / cols;
  const cellH = SIZE / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const wx = c * cellW + 26;
      const wy = r * cellH + 44;
      const ww = cellW - 52;
      const wh = cellH - 96;

      // Stone lintel & sill
      buf.albedo.ctx.fillStyle = '#cfc5b4';
      buf.albedo.ctx.fillRect(wx - 6, wy - 16, ww + 12, 14);
      buf.albedo.ctx.fillRect(wx - 6, wy + wh + 2, ww + 12, 12);
      fillHeightRect(buf.height, wx - 6, wy - 16, ww + 12, 14, 0.88);
      fillHeightRect(buf.height, wx - 6, wy + wh + 2, ww + 12, 12, 0.9);

      // Dark painted wood outer frame
      buf.albedo.ctx.fillStyle = '#24292d';
      buf.albedo.ctx.fillRect(wx, wy, ww, wh);
      fillHeightRect(buf.height, wx, wy, ww, wh, 0.55);

      drawWindowInterior(buf, wx + 6, wy + 6, ww - 12, wh - 12, rng, 'brick');

      // Sash meeting rail & vertical muntin
      const midY = wy + Math.floor(wh * 0.5);
      const midX = wx + Math.floor(ww * 0.5);
      buf.albedo.ctx.fillStyle = '#2d3338';
      buf.albedo.ctx.fillRect(wx + 6, midY - 2, ww - 12, 5);
      buf.albedo.ctx.fillRect(midX - 1, wy + 6, 3, wh - 12);
      buf.emissive.ctx.fillStyle = '#000000';
      buf.emissive.ctx.fillRect(wx + 6, midY - 2, ww - 12, 5);
      buf.emissive.ctx.fillRect(midX - 1, wy + 6, 3, wh - 12);
      fillHeightRect(buf.height, wx + 6, midY - 2, ww - 12, 5, 0.65);
    }
  }

  return finalizeMaterial(buf, { normalScale: 1.45, emissiveIntensity: 0.85 });
}

/**
 * 3. Precast concrete office building with panel seams, tie-holes, and punched ribbon windows.
 */
function buildConcreteOffice() {
  const buf = createPBRBuffers();
  const rng = mulberry32(303);

  // Precast concrete base with subtle aggregate noise
  const img = buf.albedo.ctx.createImageData(SIZE, SIZE);
  const rImg = buf.rough.ctx.createImageData(SIZE, SIZE);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const n = tileFbm2D(x / SIZE, y / SIZE, 16, 4, 309);
      const speck = (rng() - 0.5) * 14;
      const v = Math.max(120, Math.min(205, 162 + (n - 0.5) * 34 + speck));
      const idx = (y * SIZE + x) * 4;
      img.data[idx] = v;
      img.data[idx + 1] = v - 2;
      img.data[idx + 2] = v - 6;
      img.data[idx + 3] = 255;

      const rv = Math.floor(175 + n * 55);
      rImg.data[idx] = rv;
      rImg.data[idx + 1] = rv;
      rImg.data[idx + 2] = rv;
      rImg.data[idx + 3] = 255;

      buf.height[y * SIZE + x] = 0.7 + (n - 0.5) * 0.08;
    }
  }
  buf.albedo.ctx.putImageData(img, 0, 0);
  buf.rough.ctx.putImageData(rImg, 0, 0);

  // Panel seam grid (4x4)
  const cols = 4;
  const rows = 4;
  const cellW = SIZE / cols;
  const cellH = SIZE / rows;

  for (let r = 0; r < rows; r++) {
    const y = r * cellH;
    buf.albedo.ctx.fillStyle = '#5c5e60';
    buf.albedo.ctx.fillRect(0, y, SIZE, 3);
    fillHeightRect(buf.height, 0, y, SIZE, 3, 0.35);

    for (let c = 0; c < cols; c++) {
      const x = c * cellW;
      buf.albedo.ctx.fillStyle = '#5c5e60';
      buf.albedo.ctx.fillRect(x, 0, 3, SIZE);
      fillHeightRect(buf.height, x, 0, 3, SIZE, 0.35);

      // Deep punched window reveal
      const wx = x + 14;
      const wy = y + 26;
      const ww = cellW - 28;
      const wh = cellH - 54;

      // Shadowed concrete reveal
      buf.albedo.ctx.fillStyle = '#484b4e';
      buf.albedo.ctx.fillRect(wx - 4, wy - 5, ww + 8, wh + 10);
      fillHeightRect(buf.height, wx - 4, wy - 5, ww + 8, wh + 10, 0.42);

      // Aluminum frame
      buf.albedo.ctx.fillStyle = '#7b8289';
      buf.albedo.ctx.fillRect(wx, wy, ww, wh);
      buf.metal.ctx.fillStyle = 'rgb(190,190,190)';
      buf.metal.ctx.fillRect(wx, wy, ww, wh);
      buf.rough.ctx.fillStyle = 'rgb(90,90,90)';
      buf.rough.ctx.fillRect(wx, wy, ww, wh);

      drawWindowInterior(buf, wx + 4, wy + 4, ww - 8, wh - 8, rng, 'office');

      // Form-tie dimples on concrete spandrel
      buf.albedo.ctx.fillStyle = '#5b5d5f';
      buf.albedo.ctx.fillRect(x + 22, y + 12, 4, 4);
      buf.albedo.ctx.fillRect(x + cellW - 26, y + 12, 4, 4);
      fillHeightRect(buf.height, x + 22, y + 12, 4, 4, 0.4);
      fillHeightRect(buf.height, x + cellW - 26, y + 12, 4, 4, 0.4);
    }
  }

  return finalizeMaterial(buf, { normalScale: 1.3, emissiveIntensity: 0.85 });
}

/**
 * 4. Grand civic limestone facade with ashlar blocks, pilasters, and tall corniced windows.
 */
function buildLimestoneCivic() {
  const buf = createPBRBuffers();
  const rng = mulberry32(404);

  // Warm cream-buff ashlar limestone blocks
  const blockH = 32;
  const blockW = 64;
  for (let y = 0; y < SIZE; y += blockH) {
    const offset = ((y / blockH) % 2) * (blockW * 0.5);
    for (let x = -blockW; x < SIZE + blockW; x += blockW) {
      const bx = x + offset;
      const tone = (rng() - 0.5) * 16;
      const r = Math.floor(214 + tone);
      const g = Math.floor(204 + tone);
      const b = Math.floor(184 + tone);
      buf.albedo.ctx.fillStyle = `rgb(${r},${g},${b})`;
      buf.albedo.ctx.fillRect(bx + 1, y + 1, blockW - 2, blockH - 2);

      // Mortar seam
      buf.albedo.ctx.fillStyle = '#9e9585';
      buf.albedo.ctx.fillRect(bx, y, blockW, 2);
      buf.albedo.ctx.fillRect(bx, y, 2, blockH);

      fillHeightRect(buf.height, bx + 2, y + 2, blockW - 3, blockH - 3, 0.72 + (rng() - 0.5) * 0.04);
      fillHeightRect(buf.height, bx, y, blockW, 2, 0.45);
      fillHeightRect(buf.height, bx, y, 2, blockH, 0.45);

      const rv = Math.floor(188 + rng() * 30);
      buf.rough.ctx.fillStyle = `rgb(${rv},${rv},${rv})`;
      buf.rough.ctx.fillRect(bx, y, blockW, blockH);
    }
  }

  // Classical pilasters & cornice bands
  buf.albedo.ctx.fillStyle = '#ded5c4';
  buf.albedo.ctx.fillRect(0, 0, SIZE, 18);
  buf.albedo.ctx.fillRect(0, SIZE * 0.5 - 8, SIZE, 16);
  fillHeightRect(buf.height, 0, 0, SIZE, 18, 0.92);
  fillHeightRect(buf.height, 0, SIZE * 0.5 - 8, SIZE, 16, 0.9);

  // Tall bronze-framed civic windows (3 cols x 2 rows)
  const cols = 3;
  const rows = 2;
  const cellW = SIZE / cols;
  const cellH = SIZE / rows;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const wx = c * cellW + 34;
      const wy = r * cellH + 34;
      const ww = cellW - 68;
      const wh = cellH - 68;

      // Stone surround
      buf.albedo.ctx.fillStyle = '#e5dccb';
      buf.albedo.ctx.fillRect(wx - 8, wy - 10, ww + 16, 10);
      buf.albedo.ctx.fillRect(wx - 6, wy + wh, ww + 12, 10);
      fillHeightRect(buf.height, wx - 8, wy - 10, ww + 16, 10, 0.9);
      fillHeightRect(buf.height, wx - 6, wy + wh, ww + 12, 10, 0.9);

      // Bronze frame
      buf.albedo.ctx.fillStyle = '#3a3126';
      buf.albedo.ctx.fillRect(wx, wy, ww, wh);
      buf.metal.ctx.fillStyle = 'rgb(145,125,95)';
      buf.metal.ctx.fillRect(wx, wy, ww, wh);

      drawWindowInterior(buf, wx + 5, wy + 5, ww - 10, wh - 10, rng, 'civic');

      // Decorative bronze muntins
      const midX = wx + Math.floor(ww * 0.5);
      buf.albedo.ctx.fillStyle = '#3a3126';
      buf.albedo.ctx.fillRect(midX - 2, wy + 5, 4, wh - 10);
      buf.albedo.ctx.fillRect(wx + 5, wy + Math.floor(wh * 0.35), ww - 10, 3);
      buf.emissive.ctx.fillStyle = '#000000';
      buf.emissive.ctx.fillRect(midX - 2, wy + 5, 4, wh - 10);
      buf.emissive.ctx.fillRect(wx + 5, wy + Math.floor(wh * 0.35), ww - 10, 3);
    }
  }

  return finalizeMaterial(buf, { normalScale: 1.35, emissiveIntensity: 0.85 });
}

/**
 * 5. Warm ground-floor retail & cafe storefront with display windows, awning, and signage band.
 */
function buildRetailStorefront() {
  const buf = createPBRBuffers();
  const rng = mulberry32(505);

  // Upper facade fascia / signage band (top 22%)
  const signH = Math.floor(SIZE * 0.22);
  buf.albedo.ctx.fillStyle = '#20262e';
  buf.albedo.ctx.fillRect(0, 0, SIZE, signH);
  buf.rough.ctx.fillStyle = 'rgb(110,110,110)';
  buf.rough.ctx.fillRect(0, 0, SIZE, signH);
  buf.metal.ctx.fillStyle = 'rgb(140,140,140)';
  buf.metal.ctx.fillRect(0, 0, SIZE, signH);
  fillHeightRect(buf.height, 0, 0, SIZE, signH, 0.72);

  // Subtle backlit signage bars
  for (let b = 0; b < 2; b++) {
    const bx = b * (SIZE / 2) + 34;
    const bw = SIZE / 2 - 68;
    buf.albedo.ctx.fillStyle = b === 0 ? '#e6d8bd' : '#d8e3e8';
    buf.albedo.ctx.fillRect(bx, 32, bw, 42);
    buf.emissive.ctx.fillStyle = b === 0 ? 'rgba(255,215,150,0.65)' : 'rgba(215,235,255,0.55)';
    buf.emissive.ctx.fillRect(bx, 32, bw, 42);
    fillHeightRect(buf.height, bx, 32, bw, 42, 0.82);
  }

  // Striped fabric awning (y: signH to signH + 64)
  const awningY = signH;
  const awningH = 66;
  const stripeW = 32;
  for (let x = 0; x < SIZE; x += stripeW) {
    const isAccent = (x / stripeW) % 2 === 0;
    const grad = buf.albedo.ctx.createLinearGradient(0, awningY, 0, awningY + awningH);
    grad.addColorStop(0, isAccent ? '#8d2b24' : '#e6dfd3');
    grad.addColorStop(0.85, isAccent ? '#6b1e18' : '#c8bfae');
    grad.addColorStop(1, isAccent ? '#48130f' : '#9c9385');
    buf.albedo.ctx.fillStyle = grad;
    buf.albedo.ctx.fillRect(x, awningY, stripeW, awningH);
  }
  buf.rough.ctx.fillStyle = 'rgb(225,225,225)';
  buf.rough.ctx.fillRect(0, awningY, SIZE, awningH);
  fillHeightRect(buf.height, 0, awningY, SIZE, awningH, 0.94);

  // Scalloped awning valance shadow below awning
  const dispY = awningY + awningH;
  const kickH = 64;
  const dispH = SIZE - dispY - kickH;

  // Storefront pilasters & framing
  buf.albedo.ctx.fillStyle = '#2b241f';
  buf.albedo.ctx.fillRect(0, dispY, SIZE, dispH);
  buf.metal.ctx.fillStyle = 'rgb(160,135,95)';
  buf.metal.ctx.fillRect(0, dispY, SIZE, dispH);
  fillHeightRect(buf.height, 0, dispY, SIZE, dispH, 0.78);

  // 3 wide display windows
  const bays = 3;
  const bayW = SIZE / bays;
  for (let i = 0; i < bays; i++) {
    const wx = i * bayW + 14;
    const ww = bayW - 28;
    const wy = dispY + 10;
    const wh = dispH - 18;
    drawWindowInterior(buf, wx, wy, ww, wh, rng, 'retail');

    // Interior warm display shelving silhouette
    buf.albedo.ctx.fillStyle = 'rgba(40,26,16,0.45)';
    buf.albedo.ctx.fillRect(wx + 8, wy + wh * 0.62, ww - 16, 6);
    buf.albedo.ctx.fillRect(wx + 8, wy + wh * 0.82, ww - 16, 6);
  }

  // Awning cast shadow across top of display windows
  const shGrad = buf.albedo.ctx.createLinearGradient(0, dispY, 0, dispY + 38);
  shGrad.addColorStop(0, 'rgba(0,0,0,0.48)');
  shGrad.addColorStop(1, 'rgba(0,0,0,0)');
  buf.albedo.ctx.fillStyle = shGrad;
  buf.albedo.ctx.fillRect(0, dispY, SIZE, 38);

  // Stone / dark bronze kickplate at bottom
  const kickY = SIZE - kickH;
  buf.albedo.ctx.fillStyle = '#332e2a';
  buf.albedo.ctx.fillRect(0, kickY, SIZE, kickH);
  buf.rough.ctx.fillStyle = 'rgb(130,130,130)';
  buf.rough.ctx.fillRect(0, kickY, SIZE, kickH);
  buf.metal.ctx.fillStyle = 'rgb(100,90,75)';
  buf.metal.ctx.fillRect(0, kickY, SIZE, kickH);
  fillHeightRect(buf.height, 0, kickY, SIZE, kickH, 0.72);

  return finalizeMaterial(buf, { normalScale: 1.25, emissiveIntensity: 0.95 });
}

/**
 * Create 5 distinct architectural PBR MeshStandardMaterials with 512x512 procedural
 * albedo, normal, roughness, metalness, and emissive maps.
 * @returns {{
 *   glassTower: THREE.MeshStandardMaterial,
 *   historicBrick: THREE.MeshStandardMaterial,
 *   concreteOffice: THREE.MeshStandardMaterial,
 *   limestoneCivic: THREE.MeshStandardMaterial,
 *   retailStorefront: THREE.MeshStandardMaterial
 * }}
 */
export function createFacadeMaterials() {
  return {
    glassTower: buildGlassTower(),
    historicBrick: buildHistoricBrick(),
    concreteOffice: buildConcreteOffice(),
    limestoneCivic: buildLimestoneCivic(),
    retailStorefront: buildRetailStorefront(),
  };
}
