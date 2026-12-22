import * as THREE from 'three';
import { HeightField, buildTerrain, buildBuildings, buildTrees, buildMonorail, Collider, pointInPoly } from './world.js';
import { Player } from './player.js';
import { Environment } from './env.js';
import { buildLandmarks, PLACES, placeXZ } from './landmarks.js';
import { MiniMap } from './minimap.js';

const $ = (id) => document.getElementById(id);
const setLoad = (msg, f) => { $('load-msg').textContent = msg; $('load-bar').style.width = Math.round(f * 100) + '%'; };
const tick = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));

async function main() {
  setLoad('Downloading Seattle…', 0.05);
  const [data, hbuf] = await Promise.all([
    fetch('./data/seattle.json').then((r) => r.json()),
    fetch('./data/height.bin').then((r) => r.arrayBuffer()),
  ]);
  const hf = new HeightField(data.height, data.bounds, new Int16Array(hbuf));

  const canvas = $('c');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, logarithmicDepthBuffer: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(innerWidth, innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.1, 25000);
  addEventListener('resize', () => {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
  });

  // piers are baked into the height field, so walkable = above water or on a pier
  const piers = data.areas.filter((a) => a.k === 'pier');
  const world = {
    ground: (x, z) => Math.max(hf.at(x, z), 0),
    collide: (x, z, r) => (world.collider ? world.collider.resolve(x, z, r) : [x, z]),
    walkable: (x, z) => {
      const b = data.bounds;
      if (x < b.minX + 5 || x > b.maxX - 5 || z < b.minZ + 5 || z > b.maxZ - 5) return false;
      if (hf.at(x, z) > 0.8) return true;
      return piers.some((p) => pointInPoly(x, z, p.p));
    },
  };

  setLoad('Painting streets and sidewalks…', 0.15);
  await tick();
  const terrain = buildTerrain(data, hf, renderer, (f) => setLoad('Painting streets and sidewalks…', 0.15 + f * 0.45));
  scene.add(terrain.group);

  setLoad('Raising buildings…', 0.62);
  await tick();
  const landmarks = buildLandmarks(data, world);
  const bld = buildBuildings(data, hf, landmarks.skip);
  scene.add(bld.group);
  world.collider = new Collider(bld.colliders);

  setLoad('Planting trees…', 0.8);
  await tick();
  scene.add(buildTrees(data, hf));
  const mono = buildMonorail(data, hf);
  scene.add(mono.group);
  scene.add(landmarks.group);

  setLoad('Checking the weather…', 0.9);
  await tick();
  const env = new Environment(scene, renderer);
  const player = new Player(scene, camera, canvas, world);
  // start at the top of Pike Street, looking down at the market
  const [mx, mz] = placeXZ(data, PLACES.find((p) => p.id === 'market'));
  let sx = mx + 70, sz = mz - 30, sd = Infinity;
  for (const r of data.roads) if (r.n === 'Pike Street') for (const [x, z] of r.p) {
    const d = Math.hypot(x - (mx + 75), z - (mz - 40));
    if (d < sd) { sd = d; sx = x; sz = z; }
  }
  player.teleport(sx, sz, Math.atan2(-(mx - sx), -(mz - sz)));

  const qp = new URLSearchParams(location.search);
  const qPlace = qp.get('place');
  if (qPlace) {
    const found = PLACES.find((p) => p.id === qPlace);
    if (found) {
      const [px, pz] = placeXZ(data, found);
      player.teleport(px + 45, pz + 45, Math.atan2(45, 45));
    }
  }
  if (qp.has('hour')) env.hour = Number(qp.get('hour')) || env.hour;
  if (qp.get('rain') === '1') env.setRain(true);
  if (qp.has('dist')) player.dist = Number(qp.get('dist')) || player.dist;
  const mini = new MiniMap(data, hf, $('minimap'), $('bigmap-c'));

  $('loading').classList.add('hidden');
  $('hud').classList.remove('hidden');

  // ---------------------------------------------------------------- UI
  let toastT = 0;
  const toast = (html) => { $('toast').innerHTML = html; $('toast').classList.add('show'); toastT = 4; };
  toast('Welcome to Seattle!<small>Walk downhill to Pike Place Market</small>');
  const visited = new Set();
  const speeds = [1, 10, 60, 0];
  let speedIdx = 0;
  addEventListener('keydown', (e) => {
    if (e.code === 'KeyR') { env.setRain(!env.raining); toast(env.raining ? 'Classic Seattle drizzle 🌧️' : 'The clouds part ☀️'); }
    if (e.code === 'KeyT') { speedIdx = (speedIdx + 1) % speeds.length; env.timeScale = speeds[speedIdx]; toast(env.timeScale ? `Time ×${env.timeScale}` : 'Time paused'); }
    if (e.code === 'BracketRight') env.hour = (env.hour + 1) % 24;
    if (e.code === 'BracketLeft') env.hour = (env.hour + 23) % 24;
    if (e.code === 'KeyH') $('help').classList.toggle('hidden');
    if (e.code === 'KeyM') {
      const bm = $('bigmap');
      bm.classList.toggle('hidden');
      if (!bm.classList.contains('hidden')) mini.drawBig(player.pos.x, player.pos.z);
    }
  });
  $('bigmap-c').addEventListener('click', (e) => {
    const [x, z] = mini.bigToWorld(e);
    if (world.walkable(x, z)) { player.teleport(x, z); $('bigmap').classList.add('hidden'); }
    else toast('Can’t walk on water (yet)');
  });

  // ---------------------------------------------------------------- loop
  const clock = new THREE.Clock();
  let hudT = 0;
  function frame() {
    const dt = Math.min(clock.getDelta(), 0.1);
    player.update(dt);
    env.update(dt, player.pos, terrain.groundMats, terrain.waterMat, bld.wallMat);
    landmarks.update(dt, env, camera);

    hudT -= dt;
    if (hudT <= 0) {
      hudT = 0.25;
      $('clock').textContent = env.clockString();
      $('weather').textContent = env.raining ? '🌧️ Rain' : env.night > 0.5 ? '🌙 Clear' : '☀️ Clear';
      let near = null, nd = Infinity;
      for (const p of PLACES) {
        const [x, z] = placeXZ(data, p);
        const d = Math.hypot(player.pos.x - x, player.pos.z - z);
        if (d < p.r && d < nd) { nd = d; near = p; }
      }
      $('place').textContent = near ? '📍 ' + near.name : '';
      if (near && !visited.has(near.id)) {
        visited.add(near.id);
        toast(`${near.name}<small>${near.blurb} · ${visited.size}/${PLACES.length} spots found</small>`);
      }
    }
    if (toastT > 0) { toastT -= dt; if (toastT <= 0) $('toast').classList.remove('show'); }
    mini.draw(player.pos.x, player.pos.z, player.firstPerson ? player.heading : player.yaw);
    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  }
  frame();
  window.__game = { player, env, data, hf, scene, camera, renderer };
}

main().catch((e) => {
  console.error(e);
  setLoad('Something went wrong: ' + e.message, 1);
});
