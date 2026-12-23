import * as THREE from 'three';

export const PLACES = [
  { id: 'needle', name: 'Space Needle', lat: 47.62051, lon: -122.3493, r: 45, blurb: '605 ft of 1962 World’s Fair optimism' },
  { id: 'market', name: 'Pike Place Market', lat: 47.60937, lon: -122.34195, r: 35, blurb: 'Meet me under the clock' },
  { id: 'gum', name: 'The Gum Wall', lat: 47.60838, lon: -122.34037, r: 22, blurb: 'Post Alley’s stickiest landmark' },
  { id: 'wheel', name: 'Seattle Great Wheel', lat: 47.60613, lon: -122.34248, r: 40, blurb: 'Pier 57, 175 ft over Elliott Bay' },
  { id: 'starbucks', name: '“Original” Starbucks', lat: 47.60966, lon: -122.34253, r: 18, blurb: '1912 Pike Place (since 1977)' },
  { id: 'aquarium', name: 'Seattle Aquarium', lat: 47.6074, lon: -122.343, r: 35, blurb: 'Pier 59 — say hi to the sea otters' },
  { id: 'library', name: 'Seattle Central Library', lat: 47.6067, lon: -122.3325, r: 40, blurb: 'Rem Koolhaas’ glass diamond' },
  { id: 'mopop', name: 'MoPOP', lat: 47.6215, lon: -122.3481, r: 45, blurb: 'Frank Gehry’s crumpled guitar' },
  { id: 'chihuly', name: 'Chihuly Garden and Glass', lat: 47.6206, lon: -122.3504, r: 35, blurb: 'Glass gardens beside the Needle' },
  { id: 'fountain', name: 'International Fountain', lat: 47.6222, lon: -122.3514, r: 35, blurb: 'Dodge the jets in summer' },
  { id: 'sculpture', name: 'Olympic Sculpture Park', lat: 47.6166, lon: -122.3553, r: 60, blurb: 'Art with a view of the Olympics' },
  { id: 'westlake', name: 'Westlake Center', lat: 47.6116, lon: -122.337, r: 40, blurb: 'Monorail terminal & downtown hub' },
  { id: 'steinbrueck', name: 'Victor Steinbrueck Park', lat: 47.6105, lon: -122.3446, r: 35, blurb: 'Totem poles and sunset views' },
  { id: 'pioneer', name: 'Pioneer Square Pergola', lat: 47.6017, lon: -122.3343, r: 30, blurb: 'Where Seattle began' },
  { id: 'columbia', name: 'Columbia Center', lat: 47.6045, lon: -122.3305, r: 40, blurb: 'Tallest tower in the city' },
  { id: 'denny', name: 'Denny Park', lat: 47.6188, lon: -122.341, r: 50, blurb: 'Seattle’s oldest park' },
];

export function placeXZ(data, p) {
  return [(p.lon - data.origin.lon) * data.mPerDeg[0], -(p.lat - data.origin.lat) * data.mPerDeg[1]];
}

function nearestSegment(data, x, z, nameRe) {
  let best = null, bd = Infinity;
  for (const r of data.roads) {
    if (!r.n || !nameRe.test(r.n)) continue;
    for (let i = 0; i < r.p.length - 1; i++) {
      const [ax, az] = r.p[i], [bx, bz] = r.p[i + 1];
      const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
      const d = Math.hypot(x - ax - dx * t, z - az - dz * t);
      if (d < bd) { bd = d; best = { ax, az, bx, bz, px: ax + dx * t, pz: az + dz * t, d }; }
    }
  }
  return best;
}

function textCanvas(draw, w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// ---------------------------------------------------------------- Space Needle
function spaceNeedle() {
  const g = new THREE.Group();
  const white = new THREE.MeshStandardMaterial({ color: 0xf1f0ea, roughness: 0.5, metalness: 0.2 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x3b4650, roughness: 0.3, metalness: 0.6 });
  const gold = new THREE.MeshStandardMaterial({ color: 0xd8a24a, roughness: 0.45, metalness: 0.5 });
  const lights = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff2c8, emissiveIntensity: 0 });

  const prof = [[18, 0], [12.5, 28], [6.2, 60], [5.8, 70], [7.2, 105], [9, 140], [10, 152]];
  for (let k = 0; k < 3; k++)
    for (const off of [-0.2, 0.2]) {
      const a = (k * Math.PI * 2) / 3 + off;
      const curve = new THREE.CatmullRomCurve3(prof.map(([r, y]) => {
        // legs twist slightly so pairs pinch at the waist
        const aa = a - off * (1 - Math.min(1, Math.abs(y - 62) / 62)) * 0.9;
        return new THREE.Vector3(Math.cos(aa) * r, y, Math.sin(aa) * r);
      }));
      const m = new THREE.Mesh(new THREE.TubeGeometry(curve, 40, 0.85, 8), white);
      m.castShadow = true;
      g.add(m);
    }
  // cross bracing rings
  for (const [y, r] of [[28, 12.5], [100, 7]]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.5, 6, 24), white);
    ring.rotation.x = Math.PI / 2; ring.position.y = y;
    g.add(ring);
  }
  // 100-ft level
  const level100 = new THREE.Mesh(new THREE.CylinderGeometry(13.5, 13.5, 2.5, 32), white);
  level100.position.y = 30;
  g.add(level100);
  // core
  const core = new THREE.Mesh(new THREE.CylinderGeometry(2.8, 3.4, 158, 16), white);
  core.position.y = 79;
  core.castShadow = true;
  g.add(core);
  // elevator cars (gold)
  const elev = new THREE.Mesh(new THREE.BoxGeometry(1.6, 3, 1.6), gold);
  elev.position.set(3.4, 60, 0);
  g.add(elev);
  g.userData.elevator = elev;
  // saucer (lathe)
  const pts = [[0, 150], [4, 150.5], [12, 154], [19.5, 158.5], [21.5, 161], [21.5, 162.2], [17.5, 163], [17.5, 166.5], [19.5, 167.5], [19, 169], [13, 172], [6, 175.5], [2, 176.5], [0, 177]];
  const saucer = new THREE.Mesh(new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), 48), white);
  saucer.castShadow = true;
  g.add(saucer);
  const glass = new THREE.Mesh(new THREE.CylinderGeometry(17.6, 18.6, 3.6, 48, 1, true), dark);
  glass.position.y = 164.8;
  g.add(glass);
  const halo = new THREE.Mesh(new THREE.TorusGeometry(21.6, 0.35, 6, 64), lights);
  halo.rotation.x = Math.PI / 2; halo.position.y = 161.6;
  g.add(halo);
  const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.9, 8, 8), white);
  spire.position.y = 181;
  g.add(spire);
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.9, 12, 8), lights);
  beacon.position.y = 185.3;
  g.add(beacon);
  g.userData.lights = lights;
  return g;
}

// ---------------------------------------------------------------- Great Wheel
function greatWheel() {
  const g = new THREE.Group();
  const white = new THREE.MeshStandardMaterial({ color: 0xf4f4f4, roughness: 0.4, metalness: 0.4 });
  const led = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xff3366, emissiveIntensity: 0 });
  const R = 24, C = 28;
  const wheel = new THREE.Group();
  wheel.position.y = C;
  for (const zo of [-1.3, 1.3]) {
    const rim = new THREE.Mesh(new THREE.TorusGeometry(R, 0.45, 8, 96), white);
    rim.position.z = zo;
    wheel.add(rim);
    const ledRim = new THREE.Mesh(new THREE.TorusGeometry(R - 1.2, 0.15, 4, 96), led);
    ledRim.position.z = zo;
    wheel.add(ledRim);
  }
  for (let i = 0; i < 21; i++) {
    const a = (i / 21) * Math.PI * 2;
    for (const zo of [-1.3, 1.3]) {
      const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, R, 4), white);
      spoke.position.set((Math.cos(a) * R) / 2, (Math.sin(a) * R) / 2, zo * 0.6);
      spoke.rotation.z = a - Math.PI / 2;
      wheel.add(spoke);
    }
  }
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 1.8, 4, 16), white);
  hub.rotation.x = Math.PI / 2;
  wheel.add(hub);
  g.add(wheel);
  // gondolas
  const gondGeo = new THREE.BoxGeometry(2.4, 2.6, 2.4);
  const gondMat = new THREE.MeshStandardMaterial({ color: 0xe8edf0, roughness: 0.3, metalness: 0.3 });
  const gondolas = [];
  for (let i = 0; i < 42; i++) {
    const m = new THREE.Mesh(gondGeo, gondMat);
    m.castShadow = true;
    g.add(m);
    gondolas.push(m);
  }
  // A-frame legs
  for (const zo of [-6, 6])
    for (const xo of [-11, 11]) {
      const a = new THREE.Vector3(xo, 0, zo), b = new THREE.Vector3(0, C, zo > 0 ? 2 : -2);
      const len = a.distanceTo(b);
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.9, len, 8), white);
      leg.position.copy(a).add(b).multiplyScalar(0.5);
      leg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
      leg.castShadow = true;
      g.add(leg);
    }
  g.userData = { wheel, gondolas, led, R, C };
  return g;
}

// ---------------------------------------------------------------- Market sign
function marketSign() {
  const g = new THREE.Group();
  const neon = textCanvas((c, w, h) => {
    c.fillStyle = '#f4efe2'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#c8202a';
    c.font = 'bold 150px Georgia, serif';
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('PUBLIC MARKET', w / 2 + 60, h * 0.33);
    c.font = 'bold 120px Georgia, serif';
    c.fillText('CENTER', w / 2 + 60, h * 0.72);
    // clock
    c.beginPath(); c.arc(150, h / 2, 120, 0, Math.PI * 2); c.fillStyle = '#fff'; c.fill();
    c.lineWidth = 14; c.strokeStyle = '#c8202a'; c.stroke();
    c.fillStyle = '#222';
    for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; c.fillRect(150 + Math.cos(a) * 95 - 5, h / 2 + Math.sin(a) * 95 - 5, 10, 10); }
  }, 1600, 400);
  const emi = textCanvas((c, w, h) => {
    c.fillStyle = '#000'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#ff2a30';
    c.shadowColor = '#ff2a30'; c.shadowBlur = 20;
    c.font = 'bold 150px Georgia, serif';
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('PUBLIC MARKET', w / 2 + 60, h * 0.33);
    c.font = 'bold 120px Georgia, serif';
    c.fillText('CENTER', w / 2 + 60, h * 0.72);
    c.beginPath(); c.arc(150, h / 2, 120, 0, Math.PI * 2); c.lineWidth = 14; c.strokeStyle = '#ff2a30'; c.stroke();
    c.shadowBlur = 0; c.fillStyle = '#fff6d8'; c.beginPath(); c.arc(150, h / 2, 108, 0, Math.PI * 2); c.fill();
  }, 1600, 400);
  const mat = new THREE.MeshStandardMaterial({ map: neon, emissiveMap: emi, emissive: 0xffffff, emissiveIntensity: 0.2, side: THREE.DoubleSide });
  const board = new THREE.Mesh(new THREE.PlaneGeometry(14, 3.5), mat);
  board.position.y = 9;
  g.add(board);
  const post = new THREE.MeshStandardMaterial({ color: 0x333333 });
  for (const x of [-5, 5]) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.25, 9, 0.25), post);
    p.position.set(x, 4.5, -0.1);
    g.add(p);
  }
  // clock hands
  const hands = new THREE.Group();
  hands.position.set(-7 + (150 / 1600) * 14, 9, 0.03);
  const hm = new THREE.MeshBasicMaterial({ color: 0x111111 });
  const hh = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.55), hm); hh.geometry.translate(0, 0.27, 0);
  const mh = new THREE.Mesh(new THREE.PlaneGeometry(0.07, 0.85), hm); mh.geometry.translate(0, 0.42, 0);
  hands.add(hh, mh);
  g.add(hands);
  g.userData = { mat, hh, mh };
  return g;
}

// ---------------------------------------------------------------- Gum wall
function gumWall() {
  const tex = textCanvas((c, w, h) => {
    c.fillStyle = '#7b4a3a'; c.fillRect(0, 0, w, h);
    const cols = ['#ff4f8b', '#ff7ab8', '#ffd23f', '#3fd0ff', '#7cff6b', '#ff8c3f', '#c77dff', '#ffffff', '#ff3355', '#5ee6c0'];
    for (let i = 0; i < 14000; i++) {
      c.fillStyle = cols[(Math.random() * cols.length) | 0];
      const x = Math.random() * w, y = Math.random() * h, r = 2 + Math.random() * 5;
      c.beginPath(); c.ellipse(x, y, r, r * (0.6 + Math.random() * 0.6), Math.random() * 3, 0, Math.PI * 2); c.fill();
    }
  }, 2048, 512);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(16, 4), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, side: THREE.DoubleSide }));
  m.position.y = 2;
  const g = new THREE.Group();
  g.add(m);
  return g;
}

function labelSprite(text) {
  const tex = textCanvas((c, w, h) => {
    c.font = 'bold 44px system-ui, sans-serif';
    const tw = c.measureText(text).width;
    c.fillStyle = 'rgba(10,20,30,0.75)';
    const x0 = (w - tw) / 2 - 22;
    c.beginPath(); c.roundRect(x0, 14, tw + 44, 72, 36); c.fill();
    c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(text, w / 2, 51);
  }, 1024, 100);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true, fog: false }));
  s.renderOrder = 10;
  return s;
}

export function buildLandmarks(data, world) {
  const group = new THREE.Group();
  const anim = {};
  const xz = (id) => placeXZ(data, PLACES.find((p) => p.id === id));

  { // Space Needle
    const [x, z] = xz('needle');
    const n = spaceNeedle();
    n.position.set(x, world.ground(x, z), z);
    group.add(n); anim.needle = n;
  }
  { // Great Wheel – put it at the end of Pier 57, facing the bay
    const [x, z] = xz('wheel');
    const w = greatWheel();
    w.position.set(x, Math.max(5, world.ground(x, z)), z);
    w.rotation.y = -0.96;
    group.add(w); anim.wheel = w;
  }
  { // market sign – faces up Pike Street
    const [x, z] = xz('market');
    const s = marketSign();
    const seg = nearestSegment(data, x, z, /^Pike Street$/);
    let ang = 1.2;
    if (seg) {
      let dx = seg.bx - seg.ax, dz = seg.bz - seg.az;
      if (dx < 0) { dx = -dx; dz = -dz; } // point east, up the hill
      ang = Math.atan2(dx, dz);
    }
    s.rotation.y = ang;
    s.position.set(x, world.ground(x, z), z);
    group.add(s); anim.sign = s;
  }
  { // gum wall along Post Alley
    const [x, z] = xz('gum');
    const gw = gumWall();
    const seg = nearestSegment(data, x, z, /Post Alley/);
    if (seg && seg.d < 40) {
      const dx = seg.bx - seg.ax, dz = seg.bz - seg.az, l = Math.hypot(dx, dz);
      let nx = -dz / l, nz = dx / l;
      if (nx > 0) { nx = -nx; nz = -nz; } // west wall of the alley
      gw.position.set(seg.px + nx * 3.2, 0, seg.pz + nz * 3.2);
      gw.rotation.y = Math.atan2(-nx, -nz);
    } else gw.position.set(x, 0, z);
    gw.position.y = world.ground(gw.position.x, gw.position.z);
    group.add(gw);
  }

  { // Seattle Central Library – tilted glass diagrid
    const [x, z] = xz('library');
    const lib = new THREE.Group();
    const glassMat = new THREE.MeshPhysicalMaterial({ color: 0x8fb8cc, roughness: 0.08, metalness: 0.25, reflectivity: 0.9, envMapIntensity: 1.5 });
    const gridMat = new THREE.MeshStandardMaterial({ color: 0x3b4954, roughness: 0.4, metalness: 0.7, wireframe: true });
    for (const [w, h, d, y, rx, rz] of [
      [42, 16, 34, 8, 0, 0.06],
      [36, 18, 30, 24, 0.08, -0.09],
      [32, 16, 26, 39, -0.06, 0.07],
    ]) {
      const box = new THREE.BoxGeometry(w, h, d, 4, 2, 4);
      const m = new THREE.Mesh(box, glassMat);
      m.position.y = y; m.rotation.set(rx, 0.3, rz); m.castShadow = true; m.receiveShadow = true;
      const wf = new THREE.Mesh(box, gridMat);
      wf.position.copy(m.position); wf.rotation.copy(m.rotation); wf.scale.setScalar(1.003);
      lib.add(m, wf);
    }
    lib.position.set(x, world.ground(x, z), z);
    group.add(lib);
  }
  { // MoPOP – Frank Gehry iridescent curved metallic shells
    const [x, z] = xz('mopop');
    const mopop = new THREE.Group();
    const lobes = [
      [0, 10, 0, 18, 12, 22, 0x7b3fa0],
      [-14, 12, 8, 14, 14, 16, 0xd4a448],
      [14, 9, -6, 15, 10, 18, 0x3b6fa0],
      [4, 13, 14, 12, 11, 13, 0xb8384a],
    ];
    for (const [lx, ly, lz, sx, sy, sz, col] of lobes) {
      const mat = new THREE.MeshStandardMaterial({ color: col, roughness: 0.18, metalness: 0.85, envMapIntensity: 1.5 });
      const m = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), mat);
      m.position.set(lx, ly, lz); m.scale.set(sx, sy, sz);
      m.castShadow = true; m.receiveShadow = true;
      mopop.add(m);
    }
    mopop.position.set(x, world.ground(x, z), z);
    group.add(mopop);
  }
  { // Columbia Center – 3-tier dark reflective glass tower
    const [x, z] = xz('columbia');
    const cc = new THREE.Group();
    const glass = new THREE.MeshStandardMaterial({ color: 0x202830, roughness: 0.08, metalness: 0.65, envMapIntensity: 1.6 });
    for (const [rTop, rBot, h, y] of [
      [26, 28, 120, 60],
      [21, 24, 90, 165],
      [16, 19, 75, 247],
    ]) {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, h, 8), glass);
      m.position.y = y; m.rotation.y = 0.4; m.castShadow = true; m.receiveShadow = true;
      cc.add(m);
    }
    cc.position.set(x, world.ground(x, z), z);
    group.add(cc);
  }

  // labels
  const labels = [];
  for (const p of PLACES) {
    const [x, z] = placeXZ(data, p);
    const s = labelSprite(p.name);
    const y = world.ground(x, z) + (p.id === 'needle' ? 195 : p.id === 'wheel' ? 60 : p.id === 'columbia' ? 300 : 18);
    s.position.set(x, y, z);
    group.add(s);
    labels.push({ s, p, x, z });
  }

  return {
    group,
    skip: [
      { ...(([x, z]) => ({ x, z }))(xz('needle')), r: 30 },
      { ...(([x, z]) => ({ x, z }))(xz('library')), r: 38 },
      { ...(([x, z]) => ({ x, z }))(xz('mopop')), r: 42 },
      { ...(([x, z]) => ({ x, z }))(xz('columbia')), r: 42 },
    ],
    update(dt, env, cam) {
      const night = env.night;
      if (anim.needle) {
        anim.needle.userData.lights.emissiveIntensity = night * 3;
        const e = anim.needle.userData.elevator;
        e.position.y = 80 + Math.sin(performance.now() / 9000) * 72;
      }
      if (anim.wheel) {
        const u = anim.wheel.userData;
        u.wheel.rotation.z += dt * 0.06;
        u.gondolas.forEach((g, i) => {
          const a = u.wheel.rotation.z + (i / u.gondolas.length) * Math.PI * 2;
          g.position.set(Math.cos(a) * (u.R + 0.3), u.C + Math.sin(a) * (u.R + 0.3) - 1.4, 0);
        });
        u.led.emissive.setHSL((performance.now() / 8000) % 1, 0.9, 0.55);
        u.led.emissiveIntensity = night * 3;
      }
      if (anim.sign) {
        const u = anim.sign.userData;
        u.mat.emissiveIntensity = 0.15 + night * 2.2;
        const h = env.hour;
        u.hh.rotation.z = -((h % 12) / 12) * Math.PI * 2;
        u.mh.rotation.z = -((h % 1)) * Math.PI * 2;
      }
      for (const l of labels) {
        const d = Math.hypot(cam.position.x - l.x, cam.position.z - l.z);
        const big = l.p.id === 'needle' || l.p.id === 'columbia';
        const far = big ? 1800 : 240;
        const o = THREE.MathUtils.clamp((far - d) / 100, 0, 1) * THREE.MathUtils.clamp((d - 15) / 25, 0, 1);
        l.s.visible = o > 0.01;
        l.s.material.opacity = o;
        const sc = THREE.MathUtils.clamp(d * 0.036, 1.8, big ? 70 : 12);
        l.s.scale.set(sc * 10.24, sc, 1);
      }
    },
  };
}
