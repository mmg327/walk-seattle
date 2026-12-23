import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { HeightField, buildTerrain, buildBuildings, buildTrees, buildMonorail, buildStreetlights, Collider, pointInPoly } from './world.js';
import { buildStreetFurniture } from './art/props.js';
import { buildRoofDetails } from './art/roofDetails.js';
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

  const isMobile = matchMedia('(pointer: coarse)').matches || innerWidth < 768;
  const canvas = $('c');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !isMobile, logarithmicDepthBuffer: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, isMobile ? 1.5 : 2));
  renderer.setSize(innerWidth, innerHeight, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const aspect = innerWidth / innerHeight;
  const camera = new THREE.PerspectiveCamera(aspect < 0.8 ? 75 : 60, aspect, 0.1, 25000);

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.32, 0.45, 0.92);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  addEventListener('resize', () => {
    const a = innerWidth / innerHeight;
    camera.fov = a < 0.8 ? 75 : 60;
    camera.aspect = a;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight, false);
    composer.setSize(innerWidth, innerHeight);
  });

  // piers are baked into the height field, so walkable = above water or on a pier
  const piers = data.areas.filter((a) => a.k === 'pier');
  const world = {
    bounds: data.bounds,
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
  const terrain = buildTerrain(data, hf, renderer, (f) => setLoad('Painting streets and sidewalks…', 0.15 + f * 0.45), isMobile ? 1024 : 2048, isMobile ? 512 : 1024);
  scene.add(terrain.group);

  setLoad('Raising buildings…', 0.62);
  await tick();
  const landmarks = buildLandmarks(data, world);
  const bld = buildBuildings(data, hf, landmarks.skip);
  scene.add(bld.group);
  scene.add(buildRoofDetails(bld.roofRects));
  world.collider = new Collider(bld.colliders);

  setLoad('Planting trees & street props…', 0.8);
  await tick();
  const treesGroup = buildTrees(data, hf);
  scene.add(treesGroup);
  const mono = buildMonorail(data, hf);
  scene.add(mono.group);
  const lights = buildStreetlights(data, hf);
  scene.add(lights.group);
  scene.add(buildStreetFurniture(data.roads, data.areas, (x, z) => hf.at(x, z)));
  scene.add(landmarks.group);

  // Moving Seattle Center Monorail train along the longest track path
  const monoPath = mono.paths.slice().sort((a, b) => b.length - a.length)[0];
  let monoTrain = null, monoCurve = null;
  if (monoPath && monoPath.length > 2) {
    monoCurve = new THREE.CatmullRomCurve3(monoPath);
    monoTrain = new THREE.Group();
    const carMat = new THREE.MeshStandardMaterial({ color: 0xd8dce0, roughness: 0.25, metalness: 0.6 });
    const stripeMat = new THREE.MeshStandardMaterial({ color: 0xc82828, roughness: 0.4 });
    const car = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.8, 18), carMat);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.66, 0.55, 18.05), stripeMat);
    stripe.position.y = 0.2;
    monoTrain.add(car, stripe);
    scene.add(monoTrain);
  }

  setLoad('Checking the weather…', 0.9);
  await tick();
  const env = new Environment(scene, renderer, isMobile);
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
  if (qp.get('fly') === '1') player.toggleFly();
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
  const toggleBigMap = () => {
    const bm = $('bigmap');
    bm.classList.toggle('hidden');
    if (!bm.classList.contains('hidden')) mini.drawBig(player.pos.x, player.pos.z);
  };
  addEventListener('keydown', (e) => {
    if (e.code === 'KeyR') { env.setRain(!env.raining); $('btn-rain').classList.toggle('active', env.raining); toast(env.raining ? 'Classic Seattle drizzle 🌧️' : 'The clouds part ☀️'); }
    if (e.code === 'KeyT') { speedIdx = (speedIdx + 1) % speeds.length; env.timeScale = speeds[speedIdx]; toast(env.timeScale ? `Time ×${env.timeScale}` : 'Time paused'); }
    if (e.code === 'BracketRight') env.hour = (env.hour + 1) % 24;
    if (e.code === 'BracketLeft') env.hour = (env.hour + 23) % 24;
    if (e.code === 'KeyH') $('help').classList.toggle('hidden');
    if (e.code === 'KeyM') toggleBigMap();
  });
  $('minimap').addEventListener('click', toggleBigMap);
  $('btn-map').addEventListener('click', toggleBigMap);
  $('btn-view').addEventListener('click', () => {
    player.toggleView();
    $('btn-view').classList.toggle('active', player.firstPerson);
    toast(player.firstPerson ? 'First-person view' : 'Third-person view');
  });
  $('btn-rain').addEventListener('click', () => {
    env.setRain(!env.raining);
    $('btn-rain').classList.toggle('active', env.raining);
    toast(env.raining ? 'Classic Seattle drizzle 🌧️' : 'The clouds part ☀️');
  });
  $('btn-hour').addEventListener('click', () => { env.hour = (env.hour + 2) % 24; });
  $('btn-jog').addEventListener('click', () => {
    player.jogToggle = !player.jogToggle;
    $('btn-jog').classList.toggle('active', player.jogToggle);
  });
  player.onFlyChange = (f) => {
    $('btn-fly').classList.toggle('active', f);
    $('fly-btns').classList.toggle('hidden', !f);
    toast(f ? 'Flight mode! 🕊️<small>Space/C (or ▲/▼) to climb &amp; dive</small>' : 'Back on foot');
  };
  $('btn-fly').addEventListener('click', () => player.toggleFly());
  const holdBtn = (el, onChange) => {
    el.addEventListener('touchstart', (e) => { e.preventDefault(); onChange(true); }, { passive: false });
    el.addEventListener('touchend', () => onChange(false));
    el.addEventListener('touchcancel', () => onChange(false));
    el.addEventListener('mousedown', () => onChange(true));
    addEventListener('mouseup', () => onChange(false));
  };
  holdBtn($('btn-up'), (v) => (player.flyUp = v));
  holdBtn($('btn-down'), (v) => (player.flyDown = v));

  // Virtual thumbstick
  const joy = $('joy'), knob = $('joy-knob');
  let joyId = null;
  const updateJoy = (t) => {
    const r = joy.getBoundingClientRect();
    const maxR = r.width * 0.42;
    let dx = t.clientX - (r.left + r.width / 2);
    let dy = t.clientY - (r.top + r.height / 2);
    const d = Math.hypot(dx, dy);
    if (d > maxR) { dx = (dx / d) * maxR; dy = (dy / d) * maxR; }
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    player.joyX = dx / maxR;
    player.joyY = -dy / maxR;
  };
  const resetJoy = () => { joyId = null; knob.style.transform = ''; player.joyX = 0; player.joyY = 0; };
  joy.addEventListener('touchstart', (e) => {
    e.preventDefault();
    if (joyId === null) { const t = e.changedTouches[0]; joyId = t.identifier; updateJoy(t); }
  }, { passive: false });
  joy.addEventListener('touchmove', (e) => {
    e.preventDefault();
    for (const t of e.touches) if (t.identifier === joyId) { updateJoy(t); break; }
  }, { passive: false });
  joy.addEventListener('touchend', (e) => { for (const t of e.changedTouches) if (t.identifier === joyId) resetJoy(); });
  joy.addEventListener('touchcancel', resetJoy);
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
    env.update(dt, player.pos, terrain.groundMats, terrain.water, bld.facadeMats);
    if (treesGroup.userData?.uTime) treesGroup.userData.uTime.value = performance.now() * 0.001;
    for (const fm of bld.facadeMats) if (fm.userData?.uInteriorBoost) fm.userData.uInteriorBoost.value = 0.7 + env.night * 1.4;
    lights.lensMat.emissiveIntensity = env.night * 3.8;
    if (monoTrain && monoCurve) {
      const t = 0.5 - 0.5 * Math.cos(performance.now() * 0.00012);
      const p = monoCurve.getPointAt(t);
      const look = monoCurve.getPointAt(Math.min(1, t + 0.005));
      monoTrain.position.set(p.x, p.y + 1.6, p.z);
      monoTrain.lookAt(look.x, look.y + 1.6, look.z);
    }
    landmarks.update(dt, env, camera);

    hudT -= dt;
    if (hudT <= 0) {
      hudT = 0.25;
      $('clock').textContent = env.clockString();
      $('weather').textContent = env.raining ? '🌧️ Rain' : env.night > 0.5 ? '🌙 Clear' : '☀️ Clear';
      const alt = Math.max(0, Math.round(player.pos.y - world.ground(player.pos.x, player.pos.z)));
      $('alt').textContent = player.flying ? `🕊️ ${alt}m` : '';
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
    composer.render();
    requestAnimationFrame(frame);
  }
  frame();
  window.__game = { player, env, data, hf, scene, camera, renderer };
}

main().catch((e) => {
  console.error(e);
  setLoad('Something went wrong: ' + e.message, 1);
});
