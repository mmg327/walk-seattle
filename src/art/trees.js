import * as THREE from 'three';
import {
  createCanvas,
  heightToNormalTexture,
  makeCanvasTexture,
  mergeNormalized,
  mulberry32,
  tileFbm2D,
} from './texUtils.js';

/**
 * Generate tileable bark PBR material (albedo + normal + roughness).
 */
function createBarkMaterial() {
  const size = 256;
  const albedo = createCanvas(size);
  const rough = createCanvas(size);
  const height = new Float32Array(size * size);
  const rng = mulberry32(701);

  const aImg = albedo.ctx.createImageData(size, size);
  const rImg = rough.ctx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      // Stretched vertical bark ridges
      const furrow = tileFbm2D(u * 2.2, v * 0.45, 8, 4, 709);
      const fine = tileFbm2D(u * 4, v * 2, 16, 3, 719);
      const h = Math.max(0, Math.min(1, furrow * 0.72 + fine * 0.28));
      height[y * size + x] = h;

      const lichen = fine > 0.72 && furrow > 0.52 ? 1 : 0;
      const base = 42 + h * 58 + (rng() - 0.5) * 8;
      const idx = (y * size + x) * 4;
      aImg.data[idx] = Math.min(255, base * 1.12 + lichen * 18);
      aImg.data[idx + 1] = Math.min(255, base * 0.96 + lichen * 26);
      aImg.data[idx + 2] = Math.min(255, base * 0.8 + lichen * 10);
      aImg.data[idx + 3] = 255;

      const rv = Math.floor(210 + (1 - h) * 35);
      rImg.data[idx] = rv;
      rImg.data[idx + 1] = rv;
      rImg.data[idx + 2] = rv;
      rImg.data[idx + 3] = 255;
    }
  }

  albedo.ctx.putImageData(aImg, 0, 0);
  rough.ctx.putImageData(rImg, 0, 0);

  return new THREE.MeshStandardMaterial({
    map: makeCanvasTexture(albedo.canvas, { srgb: true, repeatX: 2, repeatY: 4 }),
    normalMap: heightToNormalTexture(height, size, 2.4, { repeatX: 2, repeatY: 4 }),
    normalScale: new THREE.Vector2(1.2, 1.2),
    roughnessMap: makeCanvasTexture(rough.canvas, { srgb: false, repeatX: 2, repeatY: 4 }),
    roughness: 0.94,
    metalness: 0.0,
  });
}

/**
 * Generate 512x512 crisp alpha-cutout deciduous leaf-cluster texture.
 */
function createLeafClusterTexture() {
  const size = 512;
  const { canvas, ctx } = createCanvas(size);
  const rng = mulberry32(808);
  ctx.clearRect(0, 0, size, size);

  // Subtle central twigs
  ctx.strokeStyle = '#3f3526';
  ctx.lineCap = 'round';
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + (rng() - 0.5) * 0.3;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(size * 0.5, size * 0.5);
    ctx.lineTo(size * 0.5 + Math.cos(a) * size * 0.34, size * 0.5 + Math.sin(a) * size * 0.34);
    ctx.stroke();
  }

  // Draw 68 overlapping organic leaves in a natural cluster silhouette
  const leafCount = 68;
  for (let i = 0; i < leafCount; i++) {
    const radial = Math.pow(rng(), 0.65) * (size * 0.38);
    const theta = rng() * Math.PI * 2;
    const cx = size * 0.5 + Math.cos(theta) * radial;
    const cy = size * 0.5 + Math.sin(theta) * radial;
    const len = 34 + rng() * 34;
    const wid = len * (0.46 + rng() * 0.16);
    const rot = theta + (rng() - 0.5) * 1.1;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);

    // Depth shading: inner leaves slightly darker, outer leaves brighter
    const depth = i / leafCount;
    const g = Math.floor(115 + depth * 65 + (rng() - 0.5) * 24);
    const r = Math.floor(g * (0.58 + rng() * 0.16));
    const b = Math.floor(g * (0.34 + rng() * 0.1));

    ctx.beginPath();
    ctx.moveTo(-len * 0.45, 0);
    ctx.bezierCurveTo(-len * 0.15, -wid, len * 0.25, -wid * 0.72, len * 0.55, 0);
    ctx.bezierCurveTo(len * 0.25, wid * 0.72, -len * 0.15, wid, -len * 0.45, 0);
    ctx.closePath();

    const grad = ctx.createLinearGradient(-len * 0.45, 0, len * 0.55, 0);
    grad.addColorStop(0, `rgb(${Math.max(20, r - 18)},${Math.max(30, g - 22)},${Math.max(12, b - 10)})`);
    grad.addColorStop(1, `rgb(${Math.min(255, r + 24)},${Math.min(255, g + 22)},${Math.min(255, b + 10)})`);
    ctx.fillStyle = grad;
    ctx.fill();

    // Leaf midrib vein
    ctx.strokeStyle = `rgba(${Math.min(255, r + 45)},${Math.min(255, g + 45)},${Math.min(255, b + 20)},0.45)`;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-len * 0.4, 0);
    ctx.lineTo(len * 0.45, 0);
    ctx.stroke();

    ctx.restore();
  }

  return makeCanvasTexture(canvas, { srgb: true, wrap: THREE.ClampToEdgeWrapping });
}

/**
 * Generate 512x512 alpha-cutout conifer needle-spray texture.
 */
function createConiferSprayTexture() {
  const size = 512;
  const { canvas, ctx } = createCanvas(size);
  const rng = mulberry32(909);
  ctx.clearRect(0, 0, size, size);

  // Branchlet sprays radiating from center-bottom
  const sprays = 14;
  for (let s = 0; s < sprays; s++) {
    const baseAngle = -Math.PI * 0.5 + (s / (sprays - 1) - 0.5) * 2.1;
    const bx0 = size * 0.5;
    const by0 = size * 0.72;
    const len = size * (0.34 + rng() * 0.24);
    const bx1 = bx0 + Math.cos(baseAngle) * len;
    const by1 = by0 + Math.sin(baseAngle) * len;

    // Woody twig
    ctx.strokeStyle = '#4a3828';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(bx0, by0);
    ctx.lineTo(bx1, by1);
    ctx.stroke();

    // Dense needles along twig
    const steps = 38;
    for (let k = 0; k < steps; k++) {
      const t = k / steps;
      const px = bx0 + (bx1 - bx0) * t;
      const py = by0 + (by1 - by0) * t;
      for (const side of [-1, 1]) {
        const na = baseAngle + side * (0.55 + rng() * 0.35);
        const nl = (16 + rng() * 14) * (1 - t * 0.35);
        const g = Math.floor(82 + t * 44 + (rng() - 0.5) * 22);
        const r = Math.floor(g * 0.48);
        const b = Math.floor(g * 0.58);
        ctx.strokeStyle = `rgb(${r},${g},${b})`;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px + Math.cos(na) * nl, py + Math.sin(na) * nl);
        ctx.stroke();
      }
    }
  }

  return makeCanvasTexture(canvas, { srgb: true, wrap: THREE.ClampToEdgeWrapping });
}

/**
 * Create a slightly cupped leaf card with outward-biased normals for volumetric canopy shading.
 */
function makeCuppedCard(w, h, centerOut = new THREE.Vector3(0, 1, 0)) {
  const geo = new THREE.PlaneGeometry(w, h, 2, 2);
  const pos = geo.getAttribute('position');
  const norm = geo.getAttribute('normal');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const r2 = (x / w) ** 2 + (y / h) ** 2;
    pos.setZ(i, -r2 * Math.min(w, h) * 0.22);
  }
  geo.computeVertexNormals();
  // Blend normals toward outward canopy normal for soft volumetric lighting
  const n = new THREE.Vector3();
  const out = centerOut.clone().normalize();
  for (let i = 0; i < norm.count; i++) {
    n.fromBufferAttribute(norm, i).lerp(out, 0.55).normalize();
    norm.setXYZ(i, n.x, n.y, n.z);
  }
  return geo;
}

/**
 * Build unit-scaled (height=1, canopyRadius=1) deciduous wood + foliage geometries.
 */
function buildDeciduousGeometries() {
  const rng = mulberry32(1111);
  const woodParts = [];

  // Tapered trunk (0 to 0.52 height) with slight organic lean
  const trunkH = 0.52;
  const trunk = new THREE.CylinderGeometry(0.036, 0.072, trunkH, 8, 3);
  trunk.translate(0, trunkH * 0.5, 0);
  woodParts.push(trunk);

  // 5 angled primary branches reaching into crown
  for (let i = 0; i < 5; i++) {
    const yaw = (i / 5) * Math.PI * 2 + (rng() - 0.5) * 0.4;
    const pitch = 0.52 + rng() * 0.35;
    const len = 0.42 + rng() * 0.14;
    const br = new THREE.CylinderGeometry(0.014, 0.03, len, 6, 1);
    br.translate(0, len * 0.5, 0);
    br.rotateZ(pitch);
    br.rotateY(yaw);
    br.translate(0, 0.34 + (i % 2) * 0.09, 0);
    woodParts.push(br);
  }

  // 22 intersecting cupped leaf-cluster cards forming an organic crown (y: 0.38..1.0)
  const foliageParts = [];
  const cardCount = 22;
  for (let i = 0; i < cardCount; i++) {
    const t = i / cardCount;
    const phi = Math.acos(1 - 2 * ((i + 0.5) / cardCount));
    const theta = i * 2.3999632 + (rng() - 0.5) * 0.3; // golden angle
    const rad = i < 6 ? 0.25 + rng() * 0.2 : 0.42 + rng() * 0.36;

    const cx = Math.sin(phi) * Math.cos(theta) * rad;
    const cz = Math.sin(phi) * Math.sin(theta) * rad;
    const cy = 0.68 + Math.cos(phi) * 0.26 + (rng() - 0.5) * 0.06;

    const cardSize = 0.72 + (1 - Math.abs(t - 0.5)) * 0.25;
    const outDir = new THREE.Vector3(cx, cy - 0.65, cz);
    if (outDir.lengthSq() < 0.001) outDir.set(0, 1, 0);
    const card = makeCuppedCard(cardSize, cardSize, outDir);

    card.rotateX((rng() - 0.5) * 1.4);
    card.rotateY(rng() * Math.PI * 2);
    card.rotateZ((rng() - 0.5) * 0.9);
    card.translate(cx, cy, cz);
    foliageParts.push(card);
  }

  return {
    woodGeo: mergeNormalized(woodParts),
    foliageGeo: mergeNormalized(foliageParts),
  };
}

/**
 * Build unit-scaled (height=1, canopyRadius=1) conifer wood + foliage geometries.
 */
function buildConiferGeometries() {
  const rng = mulberry32(2222);
  const trunk = new THREE.CylinderGeometry(0.015, 0.065, 0.94, 7, 2);
  trunk.translate(0, 0.47, 0);

  const foliageParts = [];
  const tiers = 7;
  for (let tier = 0; tier < tiers; tier++) {
    const frac = tier / (tiers - 1); // 0 bottom -> 1 top
    const y = 0.24 + frac * 0.72;
    const tierR = (1 - frac * 0.82) * 0.92;
    const cardsInTier = Math.max(3, Math.round(6 - frac * 3));

    for (let c = 0; c < cardsInTier; c++) {
      const yaw = (c / cardsInTier) * Math.PI * 2 + tier * 0.75;
      const cardW = tierR * 1.15;
      const cardH = 0.28 + (1 - frac) * 0.12;
      const outDir = new THREE.Vector3(Math.cos(yaw), 0.35, Math.sin(yaw));
      const card = makeCuppedCard(cardW, cardH, outDir);
      card.rotateX(-0.55 - frac * 0.25);
      card.rotateY(yaw);
      card.translate(Math.cos(yaw) * tierR * 0.38, y, Math.sin(yaw) * tierR * 0.38);
      foliageParts.push(card);
    }
  }

  return {
    woodGeo: mergeNormalized([trunk]),
    foliageGeo: mergeNormalized(foliageParts),
  };
}

/**
 * Normalize a tree input entry to { x, z, h, r, isConifer }.
 */
function parseTreeEntry(entry, index) {
  const x = Array.isArray(entry) ? entry[0] : entry.x ?? entry.pos?.[0] ?? 0;
  const z = Array.isArray(entry) ? entry[1] : entry.z ?? entry.pos?.[1] ?? 0;
  const h = Math.max(3.0, Number(entry.h ?? entry.height ?? 8.5 + (index % 5) * 0.9));
  const r = Math.max(1.4, Number(entry.r ?? entry.radius ?? h * 0.36));
  const typeStr = String(entry.type ?? entry.species ?? '').toLowerCase();
  const isConifer =
    typeStr.includes('conifer') ||
    typeStr.includes('pine') ||
    typeStr.includes('spruce') ||
    typeStr.includes('evergreen') ||
    (typeStr === '' && index % 6 === 5);
  return { x, z, h, r, isConifer };
}

/**
 * Build instanced, lifelike deciduous & conifer street trees respecting LiDAR height `h`
 * and canopy radius `r`.
 * @param {Array<object>} trees
 * @param {(x: number, z: number) => number} [groundAt]
 * @returns {THREE.Group}
 */
export function buildRealisticTrees(trees = [], groundAt = () => 0) {
  const group = new THREE.Group();
  group.name = 'realisticTrees';
  if (!trees || trees.length === 0) return group;

  const deciduousList = [];
  const coniferList = [];
  for (let i = 0; i < trees.length; i++) {
    const parsed = parseTreeEntry(trees[i], i);
    if (parsed.isConifer) coniferList.push(parsed);
    else deciduousList.push(parsed);
  }

  const barkMat = createBarkMaterial();
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  const rng = mulberry32(3333);

  const deciduousPalette = [
    0x4b7a38, 0x58893f, 0x3f6b32, 0x679444, 0x537d41, 0x769842,
  ];
  const coniferPalette = [
    0x274d32, 0x2d5939, 0x21442c, 0x315f41,
  ];

  if (deciduousList.length > 0) {
    const { woodGeo, foliageGeo } = buildDeciduousGeometries();
    const leafMat = new THREE.MeshStandardMaterial({
      map: createLeafClusterTexture(),
      alphaTest: 0.45,
      side: THREE.DoubleSide,
      roughness: 0.72,
      metalness: 0.0,
    });

    const trunkInst = new THREE.InstancedMesh(woodGeo, barkMat, deciduousList.length);
    const crownInst = new THREE.InstancedMesh(foliageGeo, leafMat, deciduousList.length);
    trunkInst.castShadow = true;
    trunkInst.receiveShadow = true;
    crownInst.castShadow = true;
    crownInst.receiveShadow = true;

    for (let i = 0; i < deciduousList.length; i++) {
      const t = deciduousList[i];
      const gy = groundAt(t.x, t.z);
      dummy.position.set(t.x, gy - 0.08, t.z);
      dummy.rotation.set((rng() - 0.5) * 0.05, rng() * Math.PI * 2, (rng() - 0.5) * 0.05);
      dummy.scale.set(t.r, t.h, t.r);
      dummy.updateMatrix();
      trunkInst.setMatrixAt(i, dummy.matrix);
      crownInst.setMatrixAt(i, dummy.matrix);

      color.setHex(deciduousPalette[Math.floor(rng() * deciduousPalette.length)]);
      color.offsetHSL((rng() - 0.5) * 0.03, (rng() - 0.5) * 0.08, (rng() - 0.5) * 0.06);
      crownInst.setColorAt(i, color);
    }
    trunkInst.instanceMatrix.needsUpdate = true;
    crownInst.instanceMatrix.needsUpdate = true;
    if (crownInst.instanceColor) crownInst.instanceColor.needsUpdate = true;

    group.add(trunkInst, crownInst);
  }

  if (coniferList.length > 0) {
    const { woodGeo, foliageGeo } = buildConiferGeometries();
    const needleMat = new THREE.MeshStandardMaterial({
      map: createConiferSprayTexture(),
      alphaTest: 0.45,
      side: THREE.DoubleSide,
      roughness: 0.78,
      metalness: 0.0,
    });

    const trunkInst = new THREE.InstancedMesh(woodGeo, barkMat, coniferList.length);
    const crownInst = new THREE.InstancedMesh(foliageGeo, needleMat, coniferList.length);
    trunkInst.castShadow = true;
    trunkInst.receiveShadow = true;
    crownInst.castShadow = true;
    crownInst.receiveShadow = true;

    for (let i = 0; i < coniferList.length; i++) {
      const t = coniferList[i];
      const gy = groundAt(t.x, t.z);
      dummy.position.set(t.x, gy - 0.08, t.z);
      dummy.rotation.set(0, rng() * Math.PI * 2, 0);
      dummy.scale.set(t.r * 0.9, t.h, t.r * 0.9);
      dummy.updateMatrix();
      trunkInst.setMatrixAt(i, dummy.matrix);
      crownInst.setMatrixAt(i, dummy.matrix);

      color.setHex(coniferPalette[Math.floor(rng() * coniferPalette.length)]);
      color.offsetHSL((rng() - 0.5) * 0.02, 0, (rng() - 0.5) * 0.05);
      crownInst.setColorAt(i, color);
    }
    trunkInst.instanceMatrix.needsUpdate = true;
    crownInst.instanceMatrix.needsUpdate = true;
    if (crownInst.instanceColor) crownInst.instanceColor.needsUpdate = true;

    group.add(trunkInst, crownInst);
  }

  group.userData.deciduousCount = deciduousList.length;
  group.userData.coniferCount = coniferList.length;
  return group;
}
