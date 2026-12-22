// Enriches buildings in public/data/seattle.json that lack OSM heights using
// USGS Entwine (WA_KingCo_1_2021) lidar point cloud tiles.
import fs from 'node:fs';
import path from 'node:path';
import { createLazPerf } from 'laz-perf';

const BASE = 'https://s3-us-west-2.amazonaws.com/usgs-lidar-public/WA_KingCo_1_2021';
const CACHE = path.resolve('scripts/.cache/ept');
fs.mkdirSync(CACHE, { recursive: true });

const dataPath = path.resolve('public/data/seattle.json');
const heightPath = path.resolve('public/data/height.bin');
const data = JSON.parse(fs.readFileSync(dataPath, 'utf8'));
const hbuf = fs.readFileSync(heightPath);
const hi16 = new Int16Array(hbuf.buffer, hbuf.byteOffset, hbuf.byteLength / 2);

const ORIGIN = data.origin;
const [M_PER_DEG_LON, M_PER_DEG_LAT] = data.mPerDeg;
const { minX, maxX, minZ, maxZ } = data.bounds;

const to3857 = (lat, lon) => [
  (lon * 20037508.34) / 180,
  (Math.log(Math.tan(((90 + lat) * Math.PI) / 360)) * 20037508.34) / Math.PI,
];
const from3857ToXZ = (mx, my) => {
  const lon = (mx * 180) / 20037508.34;
  const lat = (Math.atan(Math.exp((my * Math.PI) / 20037508.34)) * 360) / Math.PI - 90;
  return [(lon - ORIGIN.lon) * M_PER_DEG_LON, -(lat - ORIGIN.lat) * M_PER_DEG_LAT];
};

const minLat = ORIGIN.lat - maxZ / M_PER_DEG_LAT;
const maxLat = ORIGIN.lat - minZ / M_PER_DEG_LAT;
const minLon = ORIGIN.lon + minX / M_PER_DEG_LON;
const maxLon = ORIGIN.lon + maxX / M_PER_DEG_LON;
const [mx0, my0] = to3857(minLat, minLon);
const [mx1, my1] = to3857(maxLat, maxLon);

async function cached(name, fn) {
  const p = path.join(CACHE, name);
  if (fs.existsSync(p)) return fs.readFileSync(p);
  const buf = await fn();
  fs.writeFileSync(p, buf);
  return buf;
}

const ept = JSON.parse((await cached('ept.json', async () => Buffer.from(await (await fetch(BASE + '/ept.json')).arrayBuffer()))).toString());
const h0 = JSON.parse((await cached('h_0-0-0-0.json', async () => Buffer.from(await (await fetch(BASE + '/ept-hierarchy/0-0-0-0.json')).arrayBuffer()))).toString());

const b = ept.bounds;
const size = b[3] - b[0];

// Collect all tiles at depth 7 & 8 overlapping our bbox
const tiles = new Set();
const d6Step = size / (1 << 6);
const i6x0 = Math.floor((mx0 - b[0]) / d6Step), i6x1 = Math.floor((mx1 - b[0]) / d6Step);
const i6y0 = Math.floor((my0 - b[1]) / d6Step), i6y1 = Math.floor((my1 - b[1]) / d6Step);
const i6z = Math.floor((0 - b[2]) / d6Step);

for (let x = i6x0; x <= i6x1; x++) {
  for (let y = i6y0; y <= i6y1; y++) {
    const k6 = `6-${x}-${y}-${i6z}`;
    if (h0[k6] !== -1) {
      if (h0[k6] > 0) tiles.add(k6);
      continue;
    }
    const sub = JSON.parse((await cached(`h_${k6}.json`, async () => Buffer.from(await (await fetch(`${BASE}/ept-hierarchy/${k6}.json`)).arrayBuffer()))).toString());
    for (const [k, cnt] of Object.entries(sub)) {
      if (cnt <= 0) continue;
      const [d, tx, ty, tz] = k.split('-').map(Number);
      if (d !== 8 && d !== 7) continue;
      const step = size / (1 << d);
      const tx0 = b[0] + tx * step, tx1 = tx0 + step;
      const ty0 = b[1] + ty * step, ty1 = ty0 + step;
      const tz0 = b[2] + tz * step, tz1 = tz0 + step;
      if (tx1 < mx0 || tx0 > mx1 || ty1 < my0 || ty0 > my1 || tz1 < -20 || tz0 > 400) continue;
      tiles.add(k);
    }
  }
}

console.log('EPT tiles to read (depth 7-8):', tiles.size);

// 3m DSM grid matching height.bin
const { w: hw, h: hh, grid, scale } = data.height;
const dsm = new Float32Array(hw * hh).fill(-Infinity);
const LazPerf = await createLazPerf();

const tileList = [...tiles];
let done = 0;
const CONCURRENCY = 10;

async function processTile(k) {
  const buf = await cached(`${k}.laz`, async () => {
    const r = await fetch(`${BASE}/ept-data/${k}.laz`);
    if (!r.ok) throw new Error(`${k}: ${r.status}`);
    return Buffer.from(await r.arrayBuffer());
  });
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  const dv = new DataView(ab);
  const sx = dv.getFloat64(131, true), sy = dv.getFloat64(139, true), sz = dv.getFloat64(147, true);
  const ox = dv.getFloat64(155, true), oy = dv.getFloat64(163, true), oz = dv.getFloat64(171, true);

  const u8 = new Uint8Array(ab);
  const ptr = LazPerf._malloc(u8.length);
  LazPerf.HEAPU8.set(u8, ptr);
  const laszip = new LazPerf.LASZip();
  laszip.open(ptr, u8.length);
  const count = laszip.getCount();
  const pointLen = laszip.getPointLength();
  const format = laszip.getPointFormat();
  const pPtr = LazPerf._malloc(pointLen);

  for (let i = 0; i < count; i++) {
    laszip.getPoint(pPtr);
    const view = new DataView(LazPerf.HEAPU8.buffer, pPtr, pointLen);
    const cls = format >= 6 ? view.getUint8(16) : view.getUint8(15) & 0x1f;
    if (cls === 7 || cls === 18) continue; // skip noise points
    const mx = view.getInt32(0, true) * sx + ox;
    const my = view.getInt32(4, true) * sy + oy;
    const z = view.getInt32(8, true) * sz + oz;
    if (z < -10 || z > 350) continue;
    const [x, gz] = from3857ToXZ(mx, my);
    const gi = Math.round((x - minX) / grid);
    const gj = Math.round((gz - minZ) / grid);
    if (gi >= 0 && gi < hw && gj >= 0 && gj < hh) {
      const idx = gj * hw + gi;
      if (z > dsm[idx]) dsm[idx] = z;
    }
  }
  laszip.delete();
  LazPerf._free(pPtr);
  LazPerf._free(ptr);
  done++;
  if (done % 20 === 0 || done === tileList.length) console.log(`  decoded ${done}/${tileList.length}`);
}

for (let i = 0; i < tileList.length; i += CONCURRENCY) {
  await Promise.all(tileList.slice(i, i + CONCURRENCY).map(processTile));
}

function pointInPoly(x, z, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

let filled = 0;
for (const bld of data.buildings) {
  if (bld.h != null) continue;
  let bx0 = Infinity, bz0 = Infinity, bx1 = -Infinity, bz1 = -Infinity;
  for (const [x, z] of bld.p) {
    if (x < bx0) bx0 = x; if (z < bz0) bz0 = z;
    if (x > bx1) bx1 = x; if (z > bz1) bz1 = z;
  }
  const i0 = Math.max(0, Math.floor((bx0 - minX) / grid)), i1 = Math.min(hw - 1, Math.ceil((bx1 - minX) / grid));
  const j0 = Math.max(0, Math.floor((bz0 - minZ) / grid)), j1 = Math.min(hh - 1, Math.ceil((bz1 - minZ) / grid));
  const diffs = [];
  for (let j = j0; j <= j1; j++) {
    for (let i = i0; i <= i1; i++) {
      const idx = j * hw + i;
      if (dsm[idx] === -Infinity) continue;
      const x = minX + i * grid, z = minZ + j * grid;
      if (pointInPoly(x, z, bld.p)) {
        const g = hi16[idx] * scale;
        const dh = dsm[idx] - g;
        if (dh > 2 && dh < 310) diffs.push(dh);
      }
    }
  }
  if (diffs.length >= 2) {
    diffs.sort((a, b) => a - b);
    const h75 = diffs[Math.floor(diffs.length * 0.75)];
    bld.h = Math.round(h75 * 10) / 10;
    filled++;
  }
}

fs.writeFileSync(dataPath, JSON.stringify(data));
const withH = data.buildings.filter((x) => x.h != null).length;
console.log(`Filled ${filled} missing building heights from USGS Entwine lidar (${withH}/${data.buildings.length} now have heights)`);
