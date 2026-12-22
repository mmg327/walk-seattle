// Downloads OpenStreetMap features + elevation tiles for the play area and bakes
// them into compact files the browser loads at runtime.
//   node scripts/fetch-data.mjs
import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';
import { fromArrayBuffer } from 'geotiff';

// Downtown, Pike Place, Belltown, Seattle Center (+ waterfront)
const BBOX = { s: 47.6000, w: -122.3640, n: 47.6280, e: -122.3250 };
const ORIGIN = { lat: (BBOX.s + BBOX.n) / 2, lon: (BBOX.w + BBOX.e) / 2 };
const M_PER_DEG_LAT = 111320;
const M_PER_DEG_LON = 111320 * Math.cos((ORIGIN.lat * Math.PI) / 180);
const GRID = 3; // heightmap spacing in meters
const PIER_HEIGHT = 5;
const OUT = path.resolve('public/data');
const CACHE = path.resolve('scripts/.cache');
fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(CACHE, { recursive: true });

// local coords: x = east (m), z = south (m)  (three.js: -z is north)
const toXZ = (lat, lon) => [
  Math.round((lon - ORIGIN.lon) * M_PER_DEG_LON * 10) / 10,
  Math.round(-(lat - ORIGIN.lat) * M_PER_DEG_LAT * 10) / 10,
];
const minX = toXZ(ORIGIN.lat, BBOX.w)[0];
const maxX = toXZ(ORIGIN.lat, BBOX.e)[0];
const minZ = toXZ(BBOX.n, ORIGIN.lon)[1];
const maxZ = toXZ(BBOX.s, ORIGIN.lon)[1];

async function cached(name, fn) {
  const p = path.join(CACHE, name);
  if (fs.existsSync(p)) return fs.readFileSync(p);
  const buf = await fn();
  fs.writeFileSync(p, buf);
  return buf;
}

// ---------------------------------------------------------------- OSM
async function fetchOSM() {
  const b = `${BBOX.s},${BBOX.w},${BBOX.n},${BBOX.e}`;
  const q = `[out:json][timeout:300][bbox:${b}];
(
  way["building"]; relation["building"];
  way["building:part"]; relation["building:part"];
  way["highway"];
  way["area:highway"];
  way["leisure"~"park|garden|playground|pitch|dog_park"]; relation["leisure"="park"];
  way["landuse"~"grass|recreation_ground|cemetery|forest"];
  way["natural"~"water|wood|scrub|grassland"];
  way["man_made"="pier"]; relation["man_made"="pier"];
  way["amenity"="parking"];
  way["railway"~"rail|light_rail|monorail|tram"];
  node["natural"="tree"];
);
out geom;`;
  const servers = [
    'https://overpass-api.de/api/interpreter',
    'https://overpass.private.coffee/api/interpreter',
    'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
    'https://overpass.kumi.systems/api/interpreter',
  ];
  const buf = await cached('osm.json', async () => {
    for (let attempt = 0; attempt < 3; attempt++) for (const url of servers) {
      try {
        console.log('Querying', url);
        const r = await fetch(url, {
          method: 'POST',
          body: 'data=' + encodeURIComponent(q),
          headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'walk-seattle-demo' },
        });
        if (!r.ok) throw new Error(r.status + ' ' + (await r.text()).slice(0, 200));
        const out = Buffer.from(await r.arrayBuffer());
        const txt = out.toString();
        if (!txt.trimStart().startsWith('{')) throw new Error('non-JSON: ' + txt.slice(0, 300));
        const j = JSON.parse(txt);
        if (j.remark && /error|timed out/i.test(j.remark)) throw new Error(j.remark);
        return out;
      } catch (e) {
        console.warn('  failed:', e.message.slice(0, 300));
        await new Promise((r) => setTimeout(r, 5000 * (attempt + 1)));
      }
    }
    throw new Error('All Overpass servers failed');
  });
  return JSON.parse(buf.toString());
}

// join relation member ways into closed rings
function joinRings(ways) {
  const rings = [];
  const pool = ways.map((w) => w.slice());
  while (pool.length) {
    let ring = pool.shift();
    let guard = 0;
    while (guard++ < 1000) {
      const a = ring[0], z = ring[ring.length - 1];
      if (a.lat === z.lat && a.lon === z.lon && ring.length > 3) break;
      const i = pool.findIndex((w) => {
        const s = w[0], e = w[w.length - 1];
        return (s.lat === z.lat && s.lon === z.lon) || (e.lat === z.lat && e.lon === z.lon);
      });
      if (i < 0) break;
      let w = pool.splice(i, 1)[0];
      if (!(w[0].lat === z.lat && w[0].lon === z.lon)) w = w.reverse();
      ring = ring.concat(w.slice(1));
    }
    rings.push(ring);
  }
  return rings;
}

const ringXZ = (geom) => {
  const pts = geom.map((p) => toXZ(p.lat, p.lon));
  if (pts.length > 1) {
    const a = pts[0], b = pts[pts.length - 1];
    if (a[0] === b[0] && a[1] === b[1]) pts.pop();
  }
  return pts;
};

function outers(el) {
  if (el.type === 'way') return el.geometry ? [ringXZ(el.geometry)] : [];
  const ws = (el.members || []).filter((m) => m.type === 'way' && m.geometry && m.role !== 'inner').map((m) => m.geometry);
  return joinRings(ws).map(ringXZ);
}

function parseHeight(v) {
  if (!v) return null;
  const m = String(v).match(/[\d.]+/);
  if (!m) return null;
  let h = parseFloat(m[0]);
  if (/ft|'/.test(v)) h *= 0.3048;
  return isFinite(h) ? h : null;
}

function pointInPoly(x, z, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}
const centroid = (p) => p.reduce((a, b) => [a[0] + b[0] / p.length, a[1] + b[1] / p.length], [0, 0]);
const polyBox = (p) => {
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (const [x, z] of p) { a = Math.min(a, x); b = Math.min(b, z); c = Math.max(c, x); d = Math.max(d, z); }
  return [a, b, c, d];
};

// ---------------------------------------------------------------- elevation
const Z = 15;
const lon2tx = (lon) => ((lon + 180) / 360) * 2 ** Z;
const lat2ty = (lat) => {
  const r = (lat * Math.PI) / 180;
  return ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** Z;
};

async function fetchElevation() {
  const x0 = Math.floor(lon2tx(BBOX.w)), x1 = Math.floor(lon2tx(BBOX.e));
  const y0 = Math.floor(lat2ty(BBOX.n)), y1 = Math.floor(lat2ty(BBOX.s));
  const tiles = {};
  for (let x = x0; x <= x1; x++)
    for (let y = y0; y <= y1; y++) {
      const buf = await cached(`t_${Z}_${x}_${y}.png`, async () => {
        const url = `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${Z}/${x}/${y}.png`;
        console.log('Tile', url);
        const r = await fetch(url);
        if (!r.ok) throw new Error('tile ' + r.status);
        return Buffer.from(await r.arrayBuffer());
      });
      tiles[`${x}_${y}`] = PNG.sync.read(buf);
    }
  const px = (gx, gy) => {
    const tx = Math.floor(gx / 256), ty = Math.floor(gy / 256);
    const t = tiles[`${tx}_${ty}`];
    if (!t) return 0;
    const i = ((gy - ty * 256) * 256 + (gx - tx * 256)) * 4;
    return t.data[i] * 256 + t.data[i + 1] + t.data[i + 2] / 256 - 32768;
  };
  const sample = (lat, lon) => {
    const gx = lon2tx(lon) * 256 - 0.5, gy = lat2ty(lat) * 256 - 0.5;
    const ix = Math.floor(gx), iy = Math.floor(gy), fx = gx - ix, fy = gy - iy;
    return (
      px(ix, iy) * (1 - fx) * (1 - fy) + px(ix + 1, iy) * fx * (1 - fy) +
      px(ix, iy + 1) * (1 - fx) * fy + px(ix + 1, iy + 1) * fx * fy
    );
  };
  const w = Math.ceil((maxX - minX) / GRID) + 1;
  const h = Math.ceil((maxZ - minZ) / GRID) + 1;
  const data = new Float32Array(w * h);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const x = minX + i * GRID, z = minZ + j * GRID;
      const lat = ORIGIN.lat - z / M_PER_DEG_LAT, lon = ORIGIN.lon + x / M_PER_DEG_LON;
      data[j * w + i] = sample(lat, lon);
    }
  return { w, h, data };
}

// USGS 3DEP 1 m lidar-derived bare-earth DEM, resampled onto our grid
async function fetchElevation3DEP() {
  const w = Math.ceil((maxX - minX) / GRID) + 1;
  const h = Math.ceil((maxZ - minZ) / GRID) + 1;
  // pixel centers line up with our grid points
  const dLon = GRID / M_PER_DEG_LON, dLat = GRID / M_PER_DEG_LAT;
  const lon0 = ORIGIN.lon + minX / M_PER_DEG_LON, lat0 = ORIGIN.lat - minZ / M_PER_DEG_LAT;
  const bbox = [lon0 - dLon / 2, lat0 - (h - 0.5) * dLat, lon0 + (w - 0.5) * dLon, lat0 + dLat / 2];
  const params = new URLSearchParams({
    bbox: bbox.join(','), bboxSR: '4326', imageSR: '4326', size: `${w},${h}`,
    format: 'tiff', pixelType: 'F32', interpolation: 'RSP_BilinearInterpolation', noDataInterpretation: 'esriNoDataMatchAny', f: 'image',
  });
  const url = 'https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/exportImage?' + params;
  const buf = await cached(`3dep_${GRID}m.tif`, async () => {
    console.log('Downloading USGS 3DEP', w, 'x', h);
    const r = await fetch(url);
    if (!r.ok) throw new Error('3DEP ' + r.status);
    const b = Buffer.from(await r.arrayBuffer());
    if (b.slice(0, 2).toString() !== 'II' && b.slice(0, 2).toString() !== 'MM') throw new Error('3DEP: not a TIFF: ' + b.slice(0, 200).toString());
    return b;
  });
  const tiff = await fromArrayBuffer(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  const img = await tiff.getImage();
  if (img.getWidth() !== w || img.getHeight() !== h) throw new Error(`3DEP size mismatch ${img.getWidth()}x${img.getHeight()}`);
  const [ras] = await img.readRasters();
  const data = new Float32Array(w * h);
  for (let k = 0; k < data.length; k++) {
    const v = ras[k];
    data[k] = !isFinite(v) || v < -100 || v > 2000 ? -5 : v; // nodata over open water
  }
  return { w, h, data };
}

// ---------------------------------------------------------------- main
const osm = await fetchOSM();
console.log('OSM elements:', osm.elements.length);

const buildings = [], parts = [], roads = [], areas = [], trees = [], rails = [];
const HW_W = {
  motorway: 14, trunk: 12, primary: 13, secondary: 11, tertiary: 10, unclassified: 8, residential: 8,
  motorway_link: 7, trunk_link: 7, primary_link: 7, secondary_link: 7, tertiary_link: 7,
  living_street: 6, service: 5, pedestrian: 6, footway: 2.4, path: 2.2, cycleway: 2.5, steps: 2.4,
  corridor: 2,
};

for (const el of osm.elements) {
  const t = el.tags || {};
  if (el.type === 'node') {
    if (t.natural === 'tree') trees.push(toXZ(el.lat, el.lon));
    continue;
  }
  if (t.building || t['building:part']) {
    if (t.building === 'roof' || t['building:part'] === 'roof') {
      // canopies: thin slab at height
    }
    let h = parseHeight(t.height);
    const lv = parseFloat(t['building:levels']);
    if (h == null && isFinite(lv)) h = lv * 3.4 + 1;
    let min = parseHeight(t.min_height);
    const mlv = parseFloat(t['building:min_level']);
    if (min == null && isFinite(mlv)) min = mlv * 3.4;
    for (const ring of outers(el)) {
      if (ring.length < 3) continue;
      const b = {
        p: ring,
        h: h ?? null,
        m: min ?? 0,
        n: t.name || undefined,
        c: t['building:colour'] || t['building:color'] || undefined,
        k: t.building || t['building:part'],
        id: el.id,
      };
      if (t.building === 'roof' || t['building:part'] === 'roof') { b.roof = 1; if (!b.m) b.m = (h ?? 4) - 0.5; }
      (t['building:part'] && !t.building ? parts : buildings).push(b);
    }
    continue;
  }
  if (t.man_made === 'pier') {
    for (const ring of outers(el)) if (ring.length >= 3 && (el.type === 'relation' || t.area !== 'no')) {
      const closed = el.type === 'relation' || (el.geometry && el.geometry[0].lat === el.geometry.at(-1).lat && el.geometry[0].lon === el.geometry.at(-1).lon);
      if (closed) areas.push({ k: 'pier', p: ring });
    }
    continue;
  }
  if (t['area:highway']) {
    for (const ring of outers(el)) areas.push({ k: t['area:highway'] === 'footway' || t['area:highway'] === 'pedestrian' ? 'plaza' : 'road', p: ring });
    continue;
  }
  if (t.highway && el.type === 'way' && el.geometry) {
    const pts = el.geometry.map((p) => toXZ(p.lat, p.lon));
    if (t.area === 'yes' && t.highway === 'pedestrian') { areas.push({ k: 'plaza', p: ringXZ(el.geometry) }); continue; }
    if (t.area === 'yes') continue;
    if (t.tunnel === 'yes' || t.layer < 0 || t.indoor === 'yes' || t.highway === 'corridor') continue;
    if (t.highway === 'proposed' || t.highway === 'construction' || t.highway === 'elevator') continue;
    let w = HW_W[t.highway] ?? 4;
    const lanes = parseFloat(t.lanes);
    if (isFinite(lanes) && w > 6) w = Math.max(6, lanes * 3.3);
    roads.push({
      t: t.highway,
      f: t.footway || undefined, // sidewalk / crossing
      w: Math.round(w * 10) / 10,
      p: pts,
      n: t.name || undefined,
      o: t.oneway === 'yes' ? 1 : undefined,
      b: t.bridge && t.bridge !== 'no' ? 1 : undefined,
    });
    continue;
  }
  if (t.railway && el.type === 'way' && el.geometry) {
    if (t.tunnel === 'yes') continue;
    rails.push({ t: t.railway, p: el.geometry.map((p) => toXZ(p.lat, p.lon)), b: t.bridge ? 1 : undefined });
    continue;
  }
  let kind = null;
  if (t.leisure === 'park' || t.leisure === 'garden' || t.leisure === 'dog_park' || t.landuse === 'grass' || t.landuse === 'recreation_ground' || t.natural === 'grassland') kind = 'park';
  else if (t.leisure === 'playground' || t.leisure === 'pitch') kind = 'pitch';
  else if (t.natural === 'wood' || t.natural === 'scrub' || t.landuse === 'forest') kind = 'wood';
  else if (t.natural === 'water') kind = 'water';
  else if (t.amenity === 'parking') kind = 'parking';
  if (kind) for (const ring of outers(el)) if (ring.length >= 3) areas.push({ k: kind, p: ring });
}

// Drop building outlines that are fully represented by building:parts
const partBoxes = parts.map((p) => ({ c: centroid(p.p), p }));
const keptBuildings = [];
const outlines = []; // footprints of buildings drawn via parts (used for a shared base height)
let dropped = 0;
for (const b of buildings) {
  const [a, c, d, e] = polyBox(b.p);
  const inside = partBoxes.filter(({ c: pc }) => pc[0] > a && pc[0] < d && pc[1] > c && pc[1] < e && pointInPoly(pc[0], pc[1], b.p));
  if (inside.length) {
    dropped++;
    const g = outlines.push(b.p) - 1;
    for (const { p } of inside) if (p.g === undefined) p.g = g;
    continue;
  }
  keptBuildings.push(b);
}
const allBuildings = keptBuildings.concat(parts).map((b) => { delete b.id; return b; });
console.log(`buildings: ${allBuildings.length} (dropped ${dropped} outlines with parts), roads: ${roads.length}, areas: ${areas.length}, trees: ${trees.length}, rails: ${rails.length}`);

// Elevation
let hm;
try {
  hm = await fetchElevation3DEP();
  console.log('Using USGS 3DEP 1 m lidar DEM');
} catch (e) {
  console.warn('3DEP failed, falling back to Terrarium tiles:', e.message);
  hm = await fetchElevation();
}
// Bake piers into heightmap and clamp sea floor
const piers = areas.filter((a) => a.k === 'pier').map((a) => ({ p: a.p, box: polyBox(a.p) }));
for (let j = 0; j < hm.h; j++)
  for (let i = 0; i < hm.w; i++) {
    const x = minX + i * GRID, z = minZ + j * GRID;
    let v = hm.data[j * hm.w + i];
    if (v < 0.5) v = Math.max(-6, v - 3);
    for (const pr of piers) {
      const [a, b, c, d] = pr.box;
      if (x >= a - 2 && x <= c + 2 && z >= b - 2 && z <= d + 2 && pointInPoly(x, z, pr.p)) { v = Math.max(v, PIER_HEIGHT); break; }
    }
    hm.data[j * hm.w + i] = v;
  }
const i16 = new Int16Array(hm.w * hm.h);
for (let k = 0; k < i16.length; k++) i16[k] = Math.round(hm.data[k] * 10);
fs.writeFileSync(path.join(OUT, 'height.bin'), Buffer.from(i16.buffer));

const out = {
  origin: ORIGIN,
  mPerDeg: [M_PER_DEG_LON, M_PER_DEG_LAT],
  bounds: { minX, maxX, minZ, maxZ },
  height: { w: hm.w, h: hm.h, grid: GRID, scale: 0.1 },
  buildings: allBuildings,
  outlines,
  roads,
  areas,
  rails,
  trees,
};
fs.writeFileSync(path.join(OUT, 'seattle.json'), JSON.stringify(out));
console.log('Wrote', path.join(OUT, 'seattle.json'), (fs.statSync(path.join(OUT, 'seattle.json')).size / 1e6).toFixed(1) + ' MB');
