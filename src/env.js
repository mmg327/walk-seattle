import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';

export class Environment {
  constructor(scene, renderer, mobile = false) {
    this.scene = scene;
    this.renderer = renderer;
    this.hour = 13.5;
    this.timeScale = 1; // 1 => one game day = 24 real minutes
    this.raining = false;
    this.rainAmt = 0;

    this.sky = new Sky();
    this.sky.scale.setScalar(20000);
    scene.add(this.sky);
    const u = this.sky.material.uniforms;
    u.turbidity.value = 6; u.rayleigh.value = 1.6; u.mieCoefficient.value = 0.006; u.mieDirectionalG.value = 0.8;

    this.hemi = new THREE.HemisphereLight(0xbfd8ff, 0x5a5448, 0.9);
    scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xffffff, 2.2);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(mobile ? 1024 : 2048, mobile ? 1024 : 2048);
    const sc = this.sun.shadow.camera;
    sc.left = -90; sc.right = 90; sc.top = 90; sc.bottom = -90; sc.near = 1; sc.far = 900;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.6;
    scene.add(this.sun, this.sun.target);

    scene.fog = new THREE.FogExp2(0xc8d6e0, 0.0011);

    // stars
    const sp = new Float32Array(1500 * 3);
    for (let i = 0; i < 1500; i++) {
      const v = new THREE.Vector3().randomDirection();
      v.y = Math.abs(v.y) + 0.05;
      v.normalize().multiplyScalar(9000);
      sp.set([v.x, v.y, v.z], i * 3);
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    this.stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 14, sizeAttenuation: true, transparent: true, opacity: 0, fog: false, depthWrite: false }));
    scene.add(this.stars);

    // rain
    const N = 9000;
    this.rainBox = 70;
    const rp = new Float32Array(N * 6);
    this.rainSeeds = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      this.rainSeeds[i * 3] = Math.random() * this.rainBox;
      this.rainSeeds[i * 3 + 1] = Math.random() * 40;
      this.rainSeeds[i * 3 + 2] = Math.random() * this.rainBox;
    }
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.BufferAttribute(rp, 3));
    this.rain = new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: 0xaabbcc, transparent: true, opacity: 0.45, depthWrite: false }));
    this.rain.frustumCulled = false;
    this.rain.visible = false;
    scene.add(this.rain);
    this.rainFall = 0;

    this.sunDir = new THREE.Vector3();
    this.night = 0;
    this.audio = null;

    // Live Sky IBL via PMREMGenerator so glass & metal reflect the real sky
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.pmrem.compileEquirectangularShader();
    this.iblScene = new THREE.Scene();
    this.iblSky = new Sky();
    this.iblSky.scale.setScalar(1000);
    this.iblScene.add(this.iblSky);
    this.envRT = null;
    this.lastIblHour = -99;
    this.lastIblRain = -99;
  }

  setRain(on) {
    this.raining = on;
    this.ensureAudio();
  }

  ensureAudio() {
    if (this.audio) return;
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const len = ctx.sampleRate * 3;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = buf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; last = (last + 0.05 * w) / 1.05; d[i] = last * 3 + w * 0.15; }
      const src = ctx.createBufferSource();
      src.buffer = buf; src.loop = true;
      const filt = ctx.createBiquadFilter();
      filt.type = 'lowpass'; filt.frequency.value = 2200;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      src.connect(filt).connect(gain).connect(ctx.destination);
      src.start();
      this.audio = { ctx, gain };
    } catch { this.audio = { gain: null }; }
  }

  update(dt, focus, groundMats, water, facadeMats) {
    this.hour = (this.hour + (dt * this.timeScale * 24) / (24 * 60)) % 24;
    this.rainAmt += ((this.raining ? 1 : 0) - this.rainAmt) * Math.min(1, dt * 0.6);
    const r = this.rainAmt;

    // sun path for Seattle-ish latitude
    const t = ((this.hour - 6) / 12) * Math.PI;
    this.sunDir.set(Math.cos(t), Math.sin(t) * 0.78, Math.sin(Math.max(0, t)) * 0.5 + 0.2).normalize();
    const elev = this.sunDir.y;
    const day = THREE.MathUtils.smoothstep(elev, -0.12, 0.15);
    this.night = 1 - day;
    const golden = THREE.MathUtils.smoothstep(elev, 0.0, 0.08) * (1 - THREE.MathUtils.smoothstep(elev, 0.12, 0.35));

    const u = this.sky.material.uniforms;
    u.sunPosition.value.copy(this.sunDir);
    u.rayleigh.value = 1.6 + r * 2;
    u.turbidity.value = 6 + r * 14;

    this.sun.position.copy(focus).addScaledVector(this.sunDir, 400);
    this.sun.target.position.copy(focus);
    const sunCol = new THREE.Color(0xffffff).lerp(new THREE.Color(0xffa060), golden);
    this.sun.color.copy(sunCol);
    this.sun.intensity = day * 2.4 * (1 - r * 0.75);
    this.sun.castShadow = day > 0.05;

    const skyDay = new THREE.Color(0xbfd8ff), skyNight = new THREE.Color(0x26324a);
    this.hemi.color.copy(skyDay).lerp(skyNight, this.night);
    this.hemi.groundColor.set(0x5a5448).lerp(new THREE.Color(0x1a1a22), this.night);
    this.hemi.intensity = THREE.MathUtils.lerp(1.25, 0.6, this.night) * (1 - r * 0.18);

    const fogDay = new THREE.Color(0xc8d6e0).lerp(new THREE.Color(0xe8c8a8), golden * 0.6);
    const fogCol = fogDay.lerp(new THREE.Color(0x0e1420), this.night).lerp(new THREE.Color(this.night > 0.5 ? 0x1a2028 : 0x8e979e), r * 0.7);
    this.scene.fog.color.copy(fogCol);
    this.scene.fog.density = 0.0009 + r * 0.004 + this.night * 0.0005;
    this.renderer.setClearColor(fogCol);
    // dim and grey the sky when raining / at night
    this.sky.material.uniforms.mieCoefficient.value = 0.006 + r * 0.02;
    this.renderer.toneMappingExposure = THREE.MathUtils.lerp(0.95, 0.72, r) * THREE.MathUtils.lerp(1, 0.58, this.night);

    // Refresh Sky IBL cubemap when sun or rain changes noticeably
    if (Math.abs(this.hour - this.lastIblHour) > 0.1 || Math.abs(r - this.lastIblRain) > 0.08) {
      this.lastIblHour = this.hour;
      this.lastIblRain = r;
      const iu = this.iblSky.material.uniforms;
      iu.sunPosition.value.copy(this.sunDir);
      iu.rayleigh.value = u.rayleigh.value;
      iu.turbidity.value = u.turbidity.value;
      iu.mieCoefficient.value = u.mieCoefficient.value;
      iu.mieDirectionalG.value = u.mieDirectionalG.value;
      const nextRT = this.pmrem.fromScene(this.iblScene, 0.04);
      this.scene.environment = nextRT.texture;
      this.scene.environmentIntensity = THREE.MathUtils.lerp(0.85, 0.25, this.night) * (1 - r * 0.35);
      this.envRT?.dispose();
      this.envRT = nextRT;
    }

    this.stars.material.opacity = Math.max(0, this.night - 0.3) * (1 - r);
    this.stars.position.copy(focus);

    for (const fm of facadeMats) fm.emissiveIntensity = this.night * 1.8;
    // wet look & rain puddles
    for (const m of groundMats) {
      m.roughness = 0.94 - r * 0.45;
      m.color.setScalar(1 - r * 0.25);
      if (m.userData.uRain) m.userData.uRain.value = r;
    }
    if (water?.material?.uniforms) {
      const wu = water.material.uniforms;
      wu.time.value += dt * (0.45 + r * 0.35);
      wu.sunDirection.value.copy(this.sunDir).normalize();
      wu.sunColor.value.copy(sunCol).multiplyScalar(day * (1 - r * 0.7));
      wu.waterColor.value.set(0x0e3346).lerp(new THREE.Color(0x050c12), this.night).lerp(new THREE.Color(0x28363e), r * 0.5 * day);
      wu.distortionScale.value = 2.4 + r * 1.8;
    }

    // rain particles
    this.rain.visible = r > 0.02;
    if (this.rain.visible) {
      this.rain.material.opacity = 0.45 * r;
      this.rainFall += dt * 14;
      const pos = this.rain.geometry.attributes.position.array;
      const B = this.rainBox, s = this.rainSeeds;
      const ox = focus.x - B / 2, oz = focus.z - B / 2;
      const count = Math.floor((s.length / 3) * r);
      for (let i = 0; i < s.length / 3; i++) {
        const k = i * 6;
        if (i >= count) { pos[k + 1] = pos[k + 4] = -1e4; continue; }
        const x = ox + ((((s[i * 3] - ox) % B) + B) % B);
        const z = oz + ((((s[i * 3 + 2] - oz) % B) + B) % B);
        const y = focus.y - 6 + ((((s[i * 3 + 1] - this.rainFall) % 40) + 40) % 40);
        pos[k] = x; pos[k + 1] = y; pos[k + 2] = z;
        pos[k + 3] = x + 0.04; pos[k + 4] = y + 0.7; pos[k + 5] = z + 0.02;
      }
      this.rain.geometry.attributes.position.needsUpdate = true;
    }
    if (this.audio?.gain) this.audio.gain.gain.value = r * 0.35;
  }

  clockString() {
    const h = Math.floor(this.hour), m = Math.floor((this.hour - h) * 60);
    const ap = h < 12 ? 'AM' : 'PM';
    return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${ap}`;
  }
}
