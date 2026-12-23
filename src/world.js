import * as THREE from 'three';
import { Water } from 'three/addons/objects/Water.js';

// ------------------------------------------------------------ helpers
export function hash(n) {
  n = (n ^ 61) ^ (n >>> 16);
  n = (n + (n << 3)) | 0;
  n ^= n >>> 4;
  n = Math.imul(n, 0x27d4eb2d);
  n ^= n >>> 15;
  return (n >>> 0) / 4294967295;
}
export function pointInPoly(x, z, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], zi = poly[i][1], xj = poly[j][0], zj = poly[j][1];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}
const signedArea = (p) => {
  let a = 0;
  for (let i = 0; i < p.length; i++) {
    const [x1, z1] = p[i], [x2, z2] = p[(i + 1) % p.length];
    a += x1 * z2 - x2 * z1;
  }
  return a / 2;
};
const polyBox = (p) => {
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (const [x, z] of p) { if (x < a) a = x; if (z < b) b = z; if (x > c) c = x; if (z > d) d = z; }
  return [a, b, c, d];
};

// ------------------------------------------------------------ height field
export class HeightField {
  constructor(meta, bounds, i16) {
    this.w = meta.w; this.h = meta.h; this.grid = meta.grid;
    this.minX = bounds.minX; this.minZ = bounds.minZ;
    this.d = new Float32Array(i16.length);
    for (let i = 0; i < i16.length; i++) this.d[i] = i16[i] * meta.scale;
  }
  raw(i, j) {
    i = Math.max(0, Math.min(this.w - 1, i)); j = Math.max(0, Math.min(this.h - 1, j));
    return this.d[j * this.w + i];
  }
  at(x, z) {
    const gx = (x - this.minX) / this.grid, gz = (z - this.minZ) / this.grid;
    const i = Math.floor(gx), j = Math.floor(gz), fx = gx - i, fz = gz - j;
    // match the triangle split used by the mesh (diagonal from (i,j+1) to (i+1,j))
    const a = this.raw(i, j), b = this.raw(i + 1, j), c = this.raw(i, j + 1), d = this.raw(i + 1, j + 1);
    if (fx + fz <= 1) return a + (b - a) * fx + (c - a) * fz;
    return d + (c - d) * (1 - fx) + (b - d) * (1 - fz);
  }
}

// ------------------------------------------------------------ ground painting
const COLORS = {
  land: '#8f8b7e', water: '#24465c', park: '#6c9a4c', wood: '#4d7838', pitch: '#78a85a',
  parking: '#6a6a6a', plaza: '#bdb5a5', pier: '#7d6b55', road: '#4b4b4e', sidewalk: '#b7b2a6',
  footway: '#c8c3b6', pedestrian: '#c4b89f', steps: '#a49e92', yellow: '#e0b84a', white: '#f2f2f2', rail: '#5b544c',
};
const CAR = new Set(['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'motorway_link', 'trunk_link', 'primary_link', 'secondary_link', 'tertiary_link', 'living_street', 'service']);
const FOOT = new Set(['footway', 'path', 'cycleway', 'bridleway', 'track']);

function poly(ctx, p) {
  ctx.beginPath();
  ctx.moveTo(p[0][0], p[0][1]);
  for (let i = 1; i < p.length; i++) ctx.lineTo(p[i][0], p[i][1]);
  ctx.closePath();
}
function line(ctx, p) {
  ctx.beginPath();
  ctx.moveTo(p[0][0], p[0][1]);
  for (let i = 1; i < p.length; i++) ctx.lineTo(p[i][0], p[i][1]);
}

let noisePattern = null;
function getNoise(ctx) {
  if (noisePattern) return noisePattern;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const img = g.createImageData(128, 128);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 110 + Math.random() * 90;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  noisePattern = ctx.createPattern(c, 'repeat');
  return noisePattern;
}

/** Paints the map onto ctx. ctx must already be transformed so that 1 unit = 1 meter. */
export function paintGround(ctx, data, hf, view, opts = {}) {
  const { detail = true, buildings = false, pxPerM = 1 } = opts;
  const [vx0, vz0, vx1, vz1] = view;
  const visible = (b) => !(b[2] < vx0 || b[0] > vx1 || b[3] < vz0 || b[1] > vz1);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  ctx.fillStyle = COLORS.land;
  ctx.fillRect(vx0, vz0, vx1 - vx0, vz1 - vz0);

  // water where the terrain is below sea level
  ctx.fillStyle = COLORS.water;
  const g = hf.grid;
  const i0 = Math.max(0, Math.floor((vx0 - hf.minX) / g)), i1 = Math.min(hf.w - 1, Math.ceil((vx1 - hf.minX) / g));
  const j0 = Math.max(0, Math.floor((vz0 - hf.minZ) / g)), j1 = Math.min(hf.h - 1, Math.ceil((vz1 - hf.minZ) / g));
  for (let j = j0; j <= j1; j++)
    for (let i = i0; i <= i1; i++)
      if (hf.d[j * hf.w + i] < 0.3) ctx.fillRect(hf.minX + i * g - g / 2, hf.minZ + j * g - g / 2, g + 0.3, g + 0.3);

  if (detail) {
    ctx.save();
    ctx.globalAlpha = 0.07;
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = getNoise(ctx);
    ctx.fillRect(vx0, vz0, vx1 - vx0, vz1 - vz0);
    ctx.restore();
  }

  for (const a of data.areas) {
    if (!a._b) a._b = polyBox(a.p);
    if (!visible(a._b)) continue;
    ctx.fillStyle = COLORS[a.k] || COLORS.plaza;
    poly(ctx, a.p);
    ctx.fill();
    if (a.k === 'pier' && detail) {
      ctx.save();
      ctx.clip();
      ctx.strokeStyle = '#00000022';
      ctx.lineWidth = 0.08;
      for (let x = Math.floor(a._b[0]); x < a._b[2]; x += 0.4) { ctx.beginPath(); ctx.moveTo(x, a._b[1]); ctx.lineTo(x, a._b[3]); ctx.stroke(); }
      ctx.restore();
    }
  }

  const roads = data.roads.filter((r) => {
    if (!r._b) r._b = polyBox(r.p);
    const pad = r.w + 4;
    return r.p.length > 1 && visible([r._b[0] - pad, r._b[1] - pad, r._b[2] + pad, r._b[3] + pad]);
  });
  const minW = 1.5 / pxPerM;

  // sidewalk band beside car roads
  ctx.strokeStyle = COLORS.sidewalk;
  for (const r of roads) if (CAR.has(r.t) && r.t !== 'service' && !r.t.startsWith('motorway')) { ctx.lineWidth = r.w + 5; line(ctx, r.p); ctx.stroke(); }
  // asphalt
  ctx.strokeStyle = COLORS.road;
  for (const r of roads) if (CAR.has(r.t)) { ctx.lineWidth = Math.max(minW, r.w); line(ctx, r.p); ctx.stroke(); }
  // pedestrian streets
  ctx.strokeStyle = COLORS.pedestrian;
  for (const r of roads) if (r.t === 'pedestrian') { ctx.lineWidth = Math.max(minW, r.w); line(ctx, r.p); ctx.stroke(); }

  if (detail) {
    // center lines
    ctx.lineWidth = 0.3;
    for (const r of roads) {
      if (!['primary', 'secondary', 'tertiary', 'trunk'].includes(r.t) || r.b) continue;
      if (r.o) { ctx.strokeStyle = COLORS.white; ctx.setLineDash([3, 6]); }
      else { ctx.strokeStyle = COLORS.yellow; ctx.setLineDash([]); }
      line(ctx, r.p); ctx.stroke();
    }
    ctx.setLineDash([]);
    // tram tracks
    ctx.strokeStyle = '#3a3633';
    ctx.lineWidth = 0.25;
    for (const r of data.rails) if (r.t === 'tram' || r.t === 'rail') { line(ctx, r.p); ctx.stroke(); }
  }

  // footways & sidewalks
  for (const r of roads) {
    if (!FOOT.has(r.t) && r.t !== 'steps') continue;
    if (r.f === 'crossing') continue;
    ctx.strokeStyle = r.t === 'steps' ? COLORS.steps : COLORS.footway;
    ctx.lineWidth = Math.max(minW, r.w);
    line(ctx, r.p); ctx.stroke();
    if (r.t === 'steps' && detail) {
      ctx.save(); ctx.strokeStyle = '#00000040'; ctx.setLineDash([0.12, 0.3]); ctx.lineWidth = r.w * 0.9; line(ctx, r.p); ctx.stroke(); ctx.restore();
    }
  }
  // crosswalks (zebra)
  if (detail) {
    ctx.strokeStyle = COLORS.white;
    ctx.lineCap = 'butt';
    ctx.setLineDash([0.6, 0.6]);
    ctx.lineWidth = 3;
    for (const r of roads) if (r.f === 'crossing') { line(ctx, r.p); ctx.stroke(); }
    ctx.setLineDash([]);
    ctx.lineCap = 'round';
  } else {
    ctx.strokeStyle = COLORS.footway;
    for (const r of roads) if (r.f === 'crossing') { ctx.lineWidth = Math.max(minW, 2); line(ctx, r.p); ctx.stroke(); }
  }

  if (buildings) {
    ctx.fillStyle = '#5d5a55';
    ctx.strokeStyle = '#4a4743';
    ctx.lineWidth = 0.8;
    for (const b of data.buildings) {
      if (!b._b) b._b = polyBox(b.p);
      if (!visible(b._b) || b.roof) continue;
      poly(ctx, b.p); ctx.fill(); ctx.stroke();
    }
  }
}

// seamless procedural wave normal map for realistic Water
function waterNormalsTex(size = 256) {
  const data = new Uint8Array(size * size * 4);
  const h = new Float32Array(size * size);
  const waves = [
    [2, 3, 1.0], [-3, 2, 0.8], [5, -4, 0.5], [-6, -5, 0.4], [9, 7, 0.25], [-11, 8, 0.2],
  ];
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      let v = 0;
      const u = (x / size) * Math.PI * 2, w = (y / size) * Math.PI * 2;
      for (const [fx, fy, a] of waves) v += Math.sin(u * fx + w * fy) * a;
      h[y * size + x] = v;
    }
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size, xp = (x + 1) % size;
      const ym = (y - 1 + size) % size, yp = (y + 1) % size;
      const dx = (h[y * size + xm] - h[y * size + xp]) * 0.45;
      const dy = (h[ym * size + x] - h[yp * size + x]) * 0.45;
      const l = Math.hypot(dx, dy, 1);
      const i = (y * size + x) * 4;
      data[i] = Math.round(((dx / l) * 0.5 + 0.5) * 255);
      data[i + 1] = Math.round(((dy / l) * 0.5 + 0.5) * 255);
      data[i + 2] = Math.round(((1 / l) * 0.5 + 0.5) * 255);
      data[i + 3] = 255;
    }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

// seamless tiling detail map: R = asphalt/concrete grain, G = puddle mask
function groundDetailTex(size = 256) {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const u = (x / size) * Math.PI * 2, v = (y / size) * Math.PI * 2;
      const puddle = Math.sin(u * 2 + 0.4) * Math.cos(v * 2 - 0.7) + 0.5 * Math.sin(u * 3 - v * 2);
      const grain = 110 + (Math.random() - 0.5) * 60;
      const i = (y * size + x) * 4;
      data[i] = Math.max(0, Math.min(255, grain));
      data[i + 1] = Math.max(0, Math.min(255, Math.round((puddle * 0.5 + 0.5) * 255)));
      data[i + 2] = 128;
      data[i + 3] = 255;
    }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

// ------------------------------------------------------------ terrain
export function buildTerrain(data, hf, renderer, onProgress, maxTex = 2048, waterTexSize = 1024) {
  const group = new THREE.Group();
  const N = 4;
  const TEX = Math.min(maxTex, renderer.capabilities.maxTextureSize);
  const aniso = renderer.capabilities.getMaxAnisotropy();
  const detailTex = groundDetailTex(256);
  const chunks = [];
  for (let cj = 0; cj < N; cj++)
    for (let ci = 0; ci < N; ci++) {
      const i0 = Math.floor((ci * (hf.w - 1)) / N), i1 = Math.floor(((ci + 1) * (hf.w - 1)) / N);
      const j0 = Math.floor((cj * (hf.h - 1)) / N), j1 = Math.floor(((cj + 1) * (hf.h - 1)) / N);
      const x0 = hf.minX + i0 * hf.grid, x1 = hf.minX + i1 * hf.grid;
      const z0 = hf.minZ + j0 * hf.grid, z1 = hf.minZ + j1 * hf.grid;
      const nx = i1 - i0 + 1, nz = j1 - j0 + 1;
      const pos = new Float32Array(nx * nz * 3), uv = new Float32Array(nx * nz * 2);
      for (let j = 0; j < nz; j++)
        for (let i = 0; i < nx; i++) {
          const k = j * nx + i;
          const x = x0 + i * hf.grid, z = z0 + j * hf.grid;
          pos[k * 3] = x; pos[k * 3 + 1] = hf.raw(i0 + i, j0 + j); pos[k * 3 + 2] = z;
          uv[k * 2] = i / (nx - 1); uv[k * 2 + 1] = 1 - j / (nz - 1);
        }
      const idx = new Uint32Array((nx - 1) * (nz - 1) * 6);
      let q = 0;
      for (let j = 0; j < nz - 1; j++)
        for (let i = 0; i < nx - 1; i++) {
          const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
          idx[q++] = a; idx[q++] = c; idx[q++] = b;
          idx[q++] = b; idx[q++] = c; idx[q++] = d;
        }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      geo.setIndex(new THREE.BufferAttribute(idx, 1));
      geo.computeVertexNormals();

      const wM = x1 - x0, hM = z1 - z0;
      const canvas = document.createElement('canvas');
      canvas.width = wM >= hM ? TEX : Math.round((TEX * wM) / hM);
      canvas.height = hM >= wM ? TEX : Math.round((TEX * hM) / wM);
      const ctx = canvas.getContext('2d');
      const s = canvas.width / wM;
      ctx.setTransform(s, 0, 0, canvas.height / hM, -x0 * s, (-z0 * canvas.height) / hM);
      paintGround(ctx, data, hf, [x0, z0, x1, z1], { detail: true, pxPerM: s });
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = aniso;
      const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.94, metalness: 0.02 });
      mat.userData.uRain = { value: 0 };
      mat.onBeforeCompile = (shader) => {
        shader.uniforms.uDetail = { value: detailTex };
        shader.uniforms.uRain = mat.userData.uRain;
        shader.fragmentShader = 'uniform sampler2D uDetail;\nuniform float uRain;\n' + shader.fragmentShader;
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <map_fragment>',
          `#include <map_fragment>
           vec2 dDet = texture2D(uDetail, vMapUv * 110.0).rg;
           diffuseColor.rgb *= (0.88 + dDet.r * 0.24);`,
        );
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
           float puddle = smoothstep(0.62 - uRain * 0.25, 0.85 - uRain * 0.2, texture2D(uDetail, vMapUv * 22.0).g) * uRain;
           roughnessFactor = mix(roughnessFactor, 0.07, puddle);`,
        );
      };
      const mesh = new THREE.Mesh(geo, mat);
      mesh.receiveShadow = true;
      group.add(mesh);
      chunks.push(mesh);
      onProgress?.((cj * N + ci + 1) / (N * N));
    }

  // reflective animated water
  const water = new Water(new THREE.PlaneGeometry(30000, 30000), {
    textureWidth: waterTexSize,
    textureHeight: waterTexSize,
    waterNormals: waterNormalsTex(256),
    sunDirection: new THREE.Vector3(0.5, 0.7, 0.3).normalize(),
    sunColor: 0xffffff,
    waterColor: 0x0e3346,
    distortionScale: 2.8,
    fog: true,
  });
  water.rotation.x = -Math.PI / 2;
  water.position.y = 0;
  group.add(water);

  // distant land ring so the world doesn't end in a cliff (east / north / south)
  const b = data.bounds;
  const far = new THREE.MeshStandardMaterial({ color: 0x5e6e4e, roughness: 1 });
  const mk = (x, z, w, d, y) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, 1, d), far);
    m.position.set(x, y - 0.5, z);
    group.add(m);
  };
  mk(b.maxX + 3000, 0, 6000, 20000, 60); // Capitol Hill / First Hill side
  mk(0, b.minZ - 2500, b.maxX - b.minX + 400, 5000, 40); // Queen Anne side (north)
  mk(800, b.maxZ + 2500, b.maxX - b.minX - 1600, 5000, 8); // SODO (south)
  return { group, chunks, water, groundMats: chunks.map((c) => c.material) };
}

// ------------------------------------------------------------ buildings
function windowTextures() {
  const S = 512, B = 8; // 8 x 8 bays
  const cell = S / B;
  const base = document.createElement('canvas');
  const emi = document.createElement('canvas');
  const rough = document.createElement('canvas');
  const metal = document.createElement('canvas');
  const norm = document.createElement('canvas');
  for (const c of [base, emi, rough, metal, norm]) { c.width = c.height = S; }
  const g = base.getContext('2d'), e = emi.getContext('2d');
  const rg = rough.getContext('2d'), mg = metal.getContext('2d'), ng = norm.getContext('2d');

  // Subtle concrete/masonry grain on walls
  g.fillStyle = '#f2f0ec'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 4000; i++) {
    const v = 225 + Math.random() * 25;
    g.fillStyle = `rgb(${v},${v},${v - 2})`;
    g.fillRect(Math.random() * S, Math.random() * S, 2, 2);
  }
  e.fillStyle = '#000'; e.fillRect(0, 0, S, S);
  rg.fillStyle = '#dedede'; rg.fillRect(0, 0, S, S); // matte walls (~0.87 roughness)
  mg.fillStyle = '#080808'; mg.fillRect(0, 0, S, S); // non-metallic walls
  ng.fillStyle = 'rgb(128,128,255)'; ng.fillRect(0, 0, S, S);

  for (let r = 0; r < B; r++)
    for (let c = 0; c < B; c++) {
      const x = c * cell + cell * 0.14, y = r * cell + cell * 0.18, w = cell * 0.72, h = cell * 0.62;
      // recessed dark frame
      g.fillStyle = '#383d42';
      g.fillRect(x - 2, y - 2, w + 4, h + 4);
      // normal bevel around window recess
      ng.fillStyle = 'rgb(128,60,255)'; ng.fillRect(x - 2, y - 2, w + 4, 2);
      ng.fillStyle = 'rgb(128,196,255)'; ng.fillRect(x - 2, y + h, w + 4, 2);
      ng.fillStyle = 'rgb(60,128,255)'; ng.fillRect(x - 2, y, 2, h);
      ng.fillStyle = 'rgb(196,128,255)'; ng.fillRect(x + w, y, 2, h);

      // reflective glass pane
      const shade = 48 + Math.random() * 34;
      g.fillStyle = `rgb(${shade},${shade + 12},${shade + 22})`;
      g.fillRect(x, y, w, h);
      // subtle interior blind/reflection gradient
      const grad = g.createLinearGradient(x, y, x, y + h);
      grad.addColorStop(0, '#ffffff28');
      grad.addColorStop(0.45, '#ffffff08');
      grad.addColorStop(1, '#00000022');
      g.fillStyle = grad;
      g.fillRect(x, y, w, h);

      // glossy glass in roughness & metallic in metalness
      rg.fillStyle = '#181818'; rg.fillRect(x, y, w, h); // ~0.09 roughness -> crisp sky reflection
      mg.fillStyle = '#787878'; mg.fillRect(x, y, w, h); // ~0.47 metalness -> glass Fresnel look

      if (Math.random() < 0.44) {
        const warm = Math.random() < 0.78;
        e.fillStyle = warm ? `hsl(${36 + Math.random() * 14},92%,${55 + Math.random() * 20}%)` : `hsl(198,65%,${70 + Math.random() * 15}%)`;
        e.fillRect(x + 1, y + 1, w - 2, h - 2);
      }
    }
  const mk = (c, srgb) => {
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  };
  return { map: mk(base, true), emissive: mk(emi, true), roughness: mk(rough, false), metalness: mk(metal, false), normal: mk(norm, false) };
}

const PALETTE_LOW = ['#b5a48c', '#a05a48', '#8f4c3c', '#c9bda6', '#d8d2c4', '#9c9a94', '#b8865e', '#7d7d7a', '#c2b59b', '#e0dccf'];
const PALETTE_TALL = ['#7c8a96', '#5f7182', '#9aa6ae', '#4e5d6b', '#b9c0c4', '#8b9da8', '#a9a39a', '#d0cdc5'];

export function buildBuildings(data, hf, skip = []) {
  const walls = { pos: [], nor: [], uv: [], col: [] };
  const roofs = { pos: [], nor: [], col: [] };
  const colliders = [];
  const tmp = new THREE.Color();
  const groupBase = (data.outlines || []).map((p) => {
    let m = Infinity;
    for (const [x, z] of p) m = Math.min(m, hf.at(x, z));
    return m;
  });

  for (let bi = 0; bi < data.buildings.length; bi++) {
    const b = data.buildings[bi];
    let p = b.p;
    if (p.length < 3) continue;
    const [bx0, bz0, bx1, bz1] = polyBox(p);
    const cx = (bx0 + bx1) / 2, cz = (bz0 + bz1) / 2;
    if (skip.some((s) => Math.hypot(cx - s.x, cz - s.z) < s.r)) continue;
    let area = signedArea(p);
    if (area > 0) { p = p.slice().reverse(); area = -area; }
    area = -area;
    const seed = hash(bi * 7919 + 13);

    let h = b.h;
    if (h == null) {
      const k = b.k;
      if (k === 'house' || k === 'detached' || k === 'shed' || k === 'garage') h = 6 + seed * 3;
      else if (k === 'apartments' || k === 'residential') h = 14 + seed * 12;
      else if (area < 60) h = 3.5 + seed * 2;
      else if (area < 400) h = 7 + seed * 8;
      else h = 10 + seed * 16;
    }
    let base = Infinity;
    for (const [x, z] of p) base = Math.min(base, hf.at(x, z));
    if (b.g !== undefined && isFinite(groupBase[b.g])) base = groupBase[b.g];
    if (base < 0.5) base = Math.max(base, 0.5);
    const bottom = base + (b.m || 0) - (b.m ? 0 : 1.0);
    const top = base + Math.max(h, (b.m || 0) + 0.5);

    if (b.c) {
      const firstCol = String(b.c).split(';')[0].trim();
      try { tmp.set(firstCol); } catch { tmp.set(PALETTE_LOW[0]); }
    }
    else tmp.set((h > 45 ? PALETTE_TALL : PALETTE_LOW)[Math.floor(seed * 1000) % (h > 45 ? PALETTE_TALL.length : PALETTE_LOW.length)]);
    const col = tmp.clone();
    const roofCol = col.clone().multiplyScalar(0.62).lerp(new THREE.Color(0x55575a), 0.5);

    // walls
    let u = 0;
    const floorH = b.k === 'house' ? 3 : 3.6;
    const vOff = Math.floor(seed * 8);
    for (let i = 0; i < p.length; i++) {
      const [ax, az] = p[i], [bx, bz] = p[(i + 1) % p.length];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 0.01) continue;
      const nx = -(bz - az) / len, nz = (bx - ax) / len;
      const u0 = u / 3.2, u1 = (u + len) / 3.2;
      const v0 = (bottom - base) / floorH + vOff, v1 = (top - base) / floorH + vOff;
      const W = walls;
      // tri 1: a_b, b_b, b_t ; tri 2: a_b, b_t, a_t
      W.pos.push(ax, bottom, az, bx, bottom, bz, bx, top, bz, ax, bottom, az, bx, top, bz, ax, top, az);
      for (let k = 0; k < 6; k++) { W.nor.push(nx, 0, nz); W.col.push(col.r, col.g, col.b); }
      W.uv.push(u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1);
      u += len;
      if (!b.roof && (b.m || 0) < 2.5) colliders.push(ax, az, bx, bz);
    }
    // roof
    const contour = p.map(([x, z]) => new THREE.Vector2(x, z));
    let tris;
    try { tris = THREE.ShapeUtils.triangulateShape(contour, []); } catch { tris = []; }
    for (const [ia, ib, ic] of tris) {
      let A = p[ia], B = p[ib], C = p[ic];
      const cross = (B[1] - A[1]) * (C[0] - A[0]) - (B[0] - A[0]) * (C[1] - A[1]);
      if (cross < 0) { const t = B; B = C; C = t; }
      roofs.pos.push(A[0], top, A[1], B[0], top, B[1], C[0], top, C[1]);
      for (let k = 0; k < 3; k++) { roofs.nor.push(0, 1, 0); roofs.col.push(roofCol.r, roofCol.g, roofCol.b); }
    }
    if (!b.roof && area > 220 && tris.length) {
      // procedural roof penthouse / HVAC unit for skyline realism
      const bw = Math.min(8, Math.max(2.5, (bx1 - bx0) * 0.22));
      const bd = Math.min(8, Math.max(2.5, (bz1 - bz0) * 0.22));
      const bh = h > 40 ? 3.5 + seed * 3 : 1.6 + seed * 1.4;
      const hx0 = cx - bw / 2, hx1 = cx + bw / 2, hz0 = cz - bd / 2, hz1 = cz + bd / 2;
      if (pointInPoly(hx0, hz0, p) && pointInPoly(hx1, hz1, p)) {
        const pc = roofCol.clone().multiplyScalar(0.82);
        const pushQ = (ax, ay, az, bx, by, bz, cx2, cy2, cz2, dx, dy, dz, nx, ny, nz) => {
          roofs.pos.push(ax, ay, az, bx, by, bz, cx2, cy2, cz2, ax, ay, az, cx2, cy2, cz2, dx, dy, dz);
          for (let k = 0; k < 6; k++) { roofs.nor.push(nx, ny, nz); roofs.col.push(pc.r, pc.g, pc.b); }
        };
        const y0 = top, y1 = top + bh;
        pushQ(hx0, y1, hz0, hx0, y1, hz1, hx1, y1, hz1, hx1, y1, hz0, 0, 1, 0);
        pushQ(hx0, y0, hz1, hx1, y0, hz1, hx1, y1, hz1, hx0, y1, hz1, 0, 0, 1);
        pushQ(hx1, y0, hz0, hx0, y0, hz0, hx0, y1, hz0, hx1, y1, hz0, 0, 0, -1);
        pushQ(hx1, y0, hz1, hx1, y0, hz0, hx1, y1, hz0, hx1, y1, hz1, 1, 0, 0);
        pushQ(hx0, y0, hz0, hx0, y0, hz1, hx0, y1, hz1, hx0, y1, hz0, -1, 0, 0);
      }
    }
    if (b.roof) {
      // underside of canopies
      for (const [ia, ib, ic] of tris) {
        let A = p[ia], B = p[ib], C = p[ic];
        const cross = (B[1] - A[1]) * (C[0] - A[0]) - (B[0] - A[0]) * (C[1] - A[1]);
        if (cross > 0) { const t = B; B = C; C = t; }
        roofs.pos.push(A[0], bottom, A[1], B[0], bottom, B[1], C[0], bottom, C[1]);
        for (let k = 0; k < 3; k++) { roofs.nor.push(0, -1, 0); roofs.col.push(roofCol.r, roofCol.g, roofCol.b); }
      }
    }
  }

  const tex = windowTextures();
  const wallGeo = new THREE.BufferGeometry();
  wallGeo.setAttribute('position', new THREE.Float32BufferAttribute(walls.pos, 3));
  wallGeo.setAttribute('normal', new THREE.Float32BufferAttribute(walls.nor, 3));
  wallGeo.setAttribute('uv', new THREE.Float32BufferAttribute(walls.uv.map((v, i) => (i % 2 ? v / 8 : v / 8)), 2));
  wallGeo.setAttribute('color', new THREE.Float32BufferAttribute(walls.col, 3));
  const wallMat = new THREE.MeshStandardMaterial({
    vertexColors: true, map: tex.map, emissiveMap: tex.emissive, emissive: 0xffffff, emissiveIntensity: 0,
    roughnessMap: tex.roughness, metalnessMap: tex.metalness, normalMap: tex.normal,
    roughness: 1, metalness: 1, envMapIntensity: 1.25,
  });
  const roofGeo = new THREE.BufferGeometry();
  roofGeo.setAttribute('position', new THREE.Float32BufferAttribute(roofs.pos, 3));
  roofGeo.setAttribute('normal', new THREE.Float32BufferAttribute(roofs.nor, 3));
  roofGeo.setAttribute('color', new THREE.Float32BufferAttribute(roofs.col, 3));
  const roofMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });

  const group = new THREE.Group();
  const wm = new THREE.Mesh(wallGeo, wallMat);
  const rm = new THREE.Mesh(roofGeo, roofMat);
  for (const m of [wm, rm]) { m.castShadow = true; m.receiveShadow = true; group.add(m); }
  return { group, wallMat, colliders: new Float32Array(colliders) };
}

// ------------------------------------------------------------ trees
export function buildTrees(data, hf) {
  const pts = data.trees.slice();
  // scatter extra trees in parks
  let seed = 1;
  for (const a of data.areas) {
    if (a.k !== 'park' && a.k !== 'wood') continue;
    const [x0, z0, x1, z1] = polyBox(a.p);
    const area = (x1 - x0) * (z1 - z0);
    const n = Math.min(400, Math.floor(area / (a.k === 'wood' ? 60 : 220)));
    for (let i = 0; i < n; i++) {
      const x = x0 + hash(seed++) * (x1 - x0), z = z0 + hash(seed++) * (z1 - z0);
      if (pointInPoly(x, z, a.p)) pts.push([x, z]);
    }
  }
  const trunkGeo = new THREE.CylinderGeometry(0.14, 0.24, 1, 7);
  trunkGeo.translate(0, 0.5, 0);
  // 3-lobe organic canopy instead of a single low-poly blob
  const leafGeo = new THREE.DodecahedronGeometry(0.75, 1);
  const trunk = new THREE.InstancedMesh(trunkGeo, new THREE.MeshStandardMaterial({ color: 0x4d3828, roughness: 0.95 }), pts.length);
  const leaves = new THREE.InstancedMesh(leafGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 }), pts.length * 3);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), v = new THREE.Vector3();
  const c = new THREE.Color();
  const greens = [0x3b662c, 0x4a7834, 0x2d5428, 0x568438, 0x385b32, 0x62883c];
  pts.forEach(([x, z], i) => {
    const r = hash(i * 31 + 7);
    const y = hf.at(x, z);
    const th = 2.6 + r * 3.2;
    m.compose(v.set(x, y, z), q.identity(), s.set(1, th, 1));
    trunk.setMatrixAt(i, m);
    const rad = 1.6 + r * 2.0;
    const evergreen = r > 0.78;
    const baseCol = new THREE.Color(evergreen ? 0x254426 : greens[Math.floor(r * 97) % greens.length]);
    for (let k = 0; k < 3; k++) {
      const idx = i * 3 + k;
      const a = r * 6.28 + k * 2.09;
      const ox = evergreen ? 0 : Math.cos(a) * rad * 0.42;
      const oz = evergreen ? 0 : Math.sin(a) * rad * 0.42;
      const oy = evergreen ? th + k * rad * 0.95 : th + rad * (0.55 + (k === 0 ? 0.35 : 0));
      const kr = evergreen ? rad * (1.0 - k * 0.25) : rad * (k === 0 ? 1.05 : 0.82);
      q.setFromAxisAngle(v.set(0, 1, 0), a);
      m.compose(v.set(x + ox, y + oy, z + oz), q, evergreen ? s.set(kr * 0.85, kr * 1.4, kr * 0.85) : s.set(kr, kr * 0.8, kr));
      leaves.setMatrixAt(idx, m);
      leaves.setColorAt(idx, c.copy(baseCol).offsetHSL(0, 0, (k - 1) * 0.03));
    }
  });
  trunk.castShadow = leaves.castShadow = true;
  leaves.receiveShadow = true;
  const group = new THREE.Group();
  group.add(trunk, leaves);
  return group;
}

// ------------------------------------------------------------ monorail
export function buildMonorail(data, hf) {
  const group = new THREE.Group();
  const beamMat = new THREE.MeshStandardMaterial({ color: 0xc9c6bd, roughness: 0.7 });
  const box = new THREE.BoxGeometry(1, 1, 1);
  const H = 7.5;
  const paths = [];
  for (const r of data.rails) {
    if (r.t !== 'monorail') continue;
    const pts = r.p.map(([x, z]) => new THREE.Vector3(x, hf.at(x, z) + H, z));
    paths.push(pts);
    let dist = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      const len = a.distanceTo(b);
      if (len < 0.05) continue;
      const beam = new THREE.Mesh(box, beamMat);
      beam.position.copy(a).add(b).multiplyScalar(0.5);
      beam.scale.set(0.9, 1.4, len + 0.2);
      beam.lookAt(b);
      beam.castShadow = true;
      group.add(beam);
      // pillars
      while (dist < len) {
        const t = dist / len;
        const pp = a.clone().lerp(b, t);
        const g = hf.at(pp.x, pp.z);
        const col = new THREE.Mesh(box, beamMat);
        col.scale.set(1.1, pp.y - g, 1.1);
        col.position.set(pp.x, (pp.y + g) / 2 - 0.7, pp.z);
        col.castShadow = true;
        group.add(col);
        dist += 32;
      }
      dist -= len;
    }
  }
  return { group, paths };
}

// ------------------------------------------------------------ streetlights
export function buildStreetlights(data, hf) {
  const spots = [];
  const litTypes = new Set(['primary', 'secondary', 'tertiary', 'pedestrian']);
  for (const r of data.roads) {
    if (!litTypes.has(r.t) || r.b) continue;
    let acc = 20;
    for (let i = 0; i < r.p.length - 1; i++) {
      const [ax, az] = r.p[i], [bx, bz] = r.p[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 1) continue;
      const nx = -(bz - az) / len, nz = (bx - ax) / len;
      while (acc < len) {
        const t = acc / len;
        const off = r.w * 0.5 + 1.1;
        const x = ax + (bx - ax) * t + nx * off;
        const z = az + (bz - az) * t + nz * off;
        if (hf.at(x, z) > 0.8) spots.push([x, z]);
        acc += 55;
      }
      acc -= len;
    }
  }
  const poleGeo = new THREE.CylinderGeometry(0.07, 0.11, 6.2, 6);
  poleGeo.translate(0, 3.1, 0);
  const bulbGeo = new THREE.SphereGeometry(0.24, 8, 6);
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x2a3036, roughness: 0.4, metalness: 0.7 });
  const bulbMat = new THREE.MeshStandardMaterial({ color: 0xfff3d6, emissive: 0xffb85c, emissiveIntensity: 0 });
  const poles = new THREE.InstancedMesh(poleGeo, poleMat, spots.length);
  const bulbs = new THREE.InstancedMesh(bulbGeo, bulbMat, spots.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(1, 1, 1), v = new THREE.Vector3();
  spots.forEach(([x, z], i) => {
    const y = hf.at(x, z);
    m.compose(v.set(x, y, z), q, s);
    poles.setMatrixAt(i, m);
    m.compose(v.set(x, y + 6.2, z), q, s);
    bulbs.setMatrixAt(i, m);
  });
  const group = new THREE.Group();
  group.add(poles, bulbs);
  return { group, bulbMat };
}

// ------------------------------------------------------------ collision grid
export class Collider {
  constructor(segs, cell = 16) {
    this.s = segs; this.cell = cell; this.map = new Map();
    for (let k = 0; k < segs.length; k += 4) {
      const x0 = Math.min(segs[k], segs[k + 2]) - 1, x1 = Math.max(segs[k], segs[k + 2]) + 1;
      const z0 = Math.min(segs[k + 1], segs[k + 3]) - 1, z1 = Math.max(segs[k + 1], segs[k + 3]) + 1;
      for (let i = Math.floor(x0 / cell); i <= Math.floor(x1 / cell); i++)
        for (let j = Math.floor(z0 / cell); j <= Math.floor(z1 / cell); j++) {
          const key = i * 100000 + j;
          let a = this.map.get(key);
          if (!a) this.map.set(key, (a = []));
          a.push(k);
        }
    }
  }
  /** pushes (x,z) out of walls; returns [x,z] */
  resolve(x, z, r) {
    for (let iter = 0; iter < 3; iter++) {
      const list = this.map.get(Math.floor(x / this.cell) * 100000 + Math.floor(z / this.cell));
      if (!list) break;
      let moved = false;
      for (const k of list) {
        const ax = this.s[k], az = this.s[k + 1], bx = this.s[k + 2], bz = this.s[k + 3];
        const dx = bx - ax, dz = bz - az;
        const l2 = dx * dx + dz * dz;
        let t = l2 ? ((x - ax) * dx + (z - az) * dz) / l2 : 0;
        t = Math.max(0, Math.min(1, t));
        const px = ax + dx * t, pz = az + dz * t;
        const ex = x - px, ez = z - pz;
        const d = Math.hypot(ex, ez);
        if (d < r && d > 1e-6) { x = px + (ex / d) * r; z = pz + (ez / d) * r; moved = true; }
      }
      if (!moved) break;
    }
    return [x, z];
  }
}
