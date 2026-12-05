// Kockalövő – kockás aréna FPS gépi ellenfelekkel
import * as THREE from './vendor/three.module.min.js';

// ================= Segédfüggvények =================
const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const rand = (a, b) => a + Math.random() * (b - a);
const randi = (a, b) => Math.floor(rand(a, b + 1));
const TAU = Math.PI * 2;
function angDiff(a, b) { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; }
function approachAngle(a, b, maxStep) { const d = angDiff(a, b); return Math.abs(d) <= maxStep ? b : a + Math.sign(d) * maxStep; }
function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

// ================= Beállítások, rekordok =================
const LS = 'klv:';
function load(k, def) { try { const v = JSON.parse(localStorage.getItem(LS + k)); return v == null ? def : v; } catch (e) { return def; } }
function save(k, v) { try { localStorage.setItem(LS + k, JSON.stringify(v)); } catch (e) { /* tele */ } }
const settings = Object.assign({ touchSens: 1, mouseSens: 1, fov: 95, btnScale: 1, aimAssist: true, sound: true, quality: 'high', difficulty: 1 }, load('settings', {}));
const records = Object.assign({ wins: [0, 0, 0], bestKills: 0, matches: 0 }, load('records', {}));
const IS_TOUCH = (window.matchMedia && matchMedia('(pointer: coarse)').matches) || ('ontouchstart' in window);
let touchMode = IS_TOUCH;

// ================= Konstansok =================
const G = 22, JUMP_V = 7.6, R = 0.35, H = 1.8, EYE = 1.6, STEP = 0.55;
const WALK = 6.0, SPRINT = 8.2, BOT_SPEED = 5.0;
const KILL_GOAL = 20, MATCH_TIME = 300, RESPAWN_TIME = 3, MAX_HP = 100, SPAWN_PROT = 1.6;

const DIFFS = [
  { name: 'Könnyű', react: 0.85, aimErr: 0.075, turn: 3.2, dmg: 9, burst: [2, 4], pause: [0.7, 1.3], detect: 32, fov: 0.95, jumpy: 0.05, rate: 0.16 },
  { name: 'Közepes', react: 0.5, aimErr: 0.045, turn: 5.5, dmg: 12, burst: [3, 6], pause: [0.4, 0.9], detect: 42, fov: 1.15, jumpy: 0.2, rate: 0.13 },
  { name: 'Nehéz', react: 0.28, aimErr: 0.024, turn: 9, dmg: 15, burst: [4, 8], pause: [0.2, 0.55], detect: 55, fov: 1.35, jumpy: 0.45, rate: 0.11 },
];

const WEAPONS = [
  { id: 'rifle', name: 'Zivatar', mag: 30, interval: 0.095, dmg: 20, head: 1.6, pellets: 1, spread: 0.014, adsSpread: 0.004, moveSpread: 0.02, airSpread: 0.05, bloom: 0.004, bloomMax: 0.025, recoil: 0.0065, reload: 1.5, range: 160, adsFov: 0.72, fall: [45, 100, 0.65] },
  { id: 'shotgun', name: 'Seprű', mag: 6, interval: 0.8, dmg: 12, head: 1.5, pellets: 9, spread: 0.075, adsSpread: 0.055, moveSpread: 0.01, airSpread: 0.02, bloom: 0, bloomMax: 0, recoil: 0.06, reload: 2.0, range: 45, adsFov: 0.85, fall: [9, 26, 0.3] },
  { id: 'sniper', name: 'Sas', mag: 5, interval: 1.15, dmg: 90, head: 2.2, pellets: 1, spread: 0.07, adsSpread: 0.0006, moveSpread: 0.05, airSpread: 0.1, bloom: 0, bloomMax: 0, recoil: 0.075, reload: 2.3, range: 260, adsFov: 0.3, scope: true, fall: null },
];

// ================= Hang (WebAudio szintetizálva) =================
const Snd = (() => {
  let ctx = null, master = null, noiseBuf = null;
  function init() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume().catch(() => {}); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    try {
      ctx = new AC(); master = ctx.createGain(); master.gain.value = 0.45; master.connect(ctx.destination);
      noiseBuf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.6), ctx.sampleRate);
      const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    } catch (e) { ctx = null; }
  }
  function out(node, pan) {
    if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = clamp(pan, -1, 1); node.connect(p); p.connect(master); } else node.connect(master);
  }
  function noise(t, dur, freq, q, vol, pan, type) {
    const s = ctx.createBufferSource(); s.buffer = noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = type || 'bandpass'; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain(); g.gain.setValueAtTime(Math.max(0.0001, vol), t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); out(g, pan); s.start(t); s.stop(t + dur + 0.02);
  }
  function tone(t, dur, f0, f1, vol, type, pan) {
    const o = ctx.createOscillator(); o.type = type || 'sine'; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(Math.max(0.0001, vol), t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); out(g, pan); o.start(t); o.stop(t + dur + 0.02);
  }
  function play(fn) { if (!ctx || !settings.sound || ctx.state !== 'running') return; try { fn(ctx.currentTime); } catch (e) { /* hang hiba */ } }
  return {
    init,
    shot(kind, vol = 1, pan = 0) {
      if (vol < 0.02) return;
      play((t) => {
        if (kind === 'rifle') { noise(t, 0.11, 1700, 0.7, 0.55 * vol, pan); tone(t, 0.07, 190, 60, 0.35 * vol, 'triangle', pan); }
        else if (kind === 'shotgun') { noise(t, 0.32, 1100, 0.5, 0.9 * vol, pan, 'lowpass'); tone(t, 0.2, 130, 40, 0.7 * vol, 'sine', pan); }
        else { noise(t, 0.5, 1500, 0.4, 0.8 * vol, pan); tone(t, 0.3, 260, 40, 0.5 * vol, 'sawtooth', pan); }
      });
    },
    hit(head) { play((t) => tone(t, 0.06, head ? 2200 : 1500, head ? 2000 : 1300, 0.25, 'square')); },
    kill() { play((t) => { tone(t, 0.09, 880, 880, 0.25, 'square'); tone(t + 0.08, 0.16, 1320, 1320, 0.25, 'square'); }); },
    hurt() { play((t) => { tone(t, 0.15, 160, 60, 0.6, 'sine'); noise(t, 0.08, 500, 1, 0.3); }); },
    reload() { play((t) => { noise(t, 0.04, 3000, 3, 0.4, 0, 'highpass'); noise(t + 0.25, 0.05, 2500, 3, 0.45, 0, 'highpass'); }); },
    reloadEnd() { play((t) => noise(t, 0.05, 2000, 2, 0.5, 0, 'highpass')); },
    empty() { play((t) => noise(t, 0.03, 4000, 4, 0.35, 0, 'highpass')); },
    jump() { play((t) => tone(t, 0.1, 300, 500, 0.12, 'sine')); },
    land() { play((t) => noise(t, 0.08, 300, 1, 0.25, 0, 'lowpass')); },
    swap() { play((t) => noise(t, 0.06, 1800, 2, 0.3, 0, 'bandpass')); },
    spawn() { play((t) => { tone(t, 0.25, 300, 900, 0.18, 'triangle'); }); },
  };
})();

// ================= Renderer, jelenet =================
const canvas = $('cv');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: (window.devicePixelRatio || 1) < 1.5, powerPreference: 'high-performance', stencil: false });
renderer.autoClear = false;
renderer.info.autoReset = false;
function dprCap() { return settings.quality === 'low' ? 1 : (IS_TOUCH ? 1.5 : 2); }
let pixelRatio = Math.min(window.devicePixelRatio || 1, dprCap());
renderer.setPixelRatio(pixelRatio);

const scene = new THREE.Scene();
const FOG_COLOR = new THREE.Color(0xf3c9ad);
scene.fog = new THREE.Fog(FOG_COLOR, 38, 120);
scene.background = FOG_COLOR;
const camera = new THREE.PerspectiveCamera(60, 1, 0.05, 400);
camera.rotation.order = 'YXZ';
scene.add(new THREE.HemisphereLight(0xe4eeff, 0x6e5c50, 1.5));
const sun = new THREE.DirectionalLight(0xfff0dc, 2.1); sun.position.set(0.55, 1, 0.3); scene.add(sun);

const fpScene = new THREE.Scene();
const fpCam = new THREE.PerspectiveCamera(58, 1, 0.01, 10);
fpScene.add(new THREE.HemisphereLight(0xe4eeff, 0x55463c, 1.7));
const fpSun = new THREE.DirectionalLight(0xffffff, 1.6); fpSun.position.set(0.4, 1, 0.6); fpScene.add(fpSun);

// ================= Geometria-építő (összevont dobozok) =================
const FACES = [
  { n: [1, 0, 0], c: (b) => [[b[3], b[1], b[5]], [b[3], b[1], b[2]], [b[3], b[4], b[2]], [b[3], b[4], b[5]]], uv: [2, 1] },
  { n: [-1, 0, 0], c: (b) => [[b[0], b[1], b[2]], [b[0], b[1], b[5]], [b[0], b[4], b[5]], [b[0], b[4], b[2]]], uv: [2, 1] },
  { n: [0, 1, 0], c: (b) => [[b[0], b[4], b[5]], [b[3], b[4], b[5]], [b[3], b[4], b[2]], [b[0], b[4], b[2]]], uv: [0, 2] },
  { n: [0, -1, 0], c: (b) => [[b[0], b[1], b[2]], [b[3], b[1], b[2]], [b[3], b[1], b[5]], [b[0], b[1], b[5]]], uv: [0, 2] },
  { n: [0, 0, 1], c: (b) => [[b[0], b[1], b[5]], [b[3], b[1], b[5]], [b[3], b[4], b[5]], [b[0], b[4], b[5]]], uv: [0, 1] },
  { n: [0, 0, -1], c: (b) => [[b[3], b[1], b[2]], [b[0], b[1], b[2]], [b[0], b[4], b[2]], [b[3], b[4], b[2]]], uv: [0, 1] },
];
const _col = new THREE.Color();
class GeoBuilder {
  constructor() { this.p = []; this.n = []; this.c = []; this.uv = []; this.idx = []; this.vc = 0; }
  box(x0, y0, z0, x1, y1, z1, color, o = {}) {
    const b = [x0, y0, z0, x1, y1, z1];
    _col.set(color);
    const cr = _col.r, cg = _col.g, cb = _col.b;
    const tile = o.tile || 2;
    const aoBottom = o.ao != null ? o.ao : (y0 <= 0.01 ? 0.7 : 0.86);
    for (let f = 0; f < 6; f++) {
      if (o.skip && o.skip.includes(f)) continue;
      if (f === 3 && y0 <= 0.001 && !o.keepBottom) continue;
      const F = FACES[f]; const cs = F.c(b);
      for (let k = 0; k < 4; k++) {
        const v = cs[k];
        this.p.push(v[0], v[1], v[2]); this.n.push(F.n[0], F.n[1], F.n[2]);
        let m = 1;
        if (f !== 2 && f !== 3 && v[1] === y0) m = aoBottom;
        if (f === 3) m = 0.75;
        this.c.push(cr * m, cg * m, cb * m);
        if (o.fit) this.uv.push(k === 1 || k === 2 ? 1 : 0, k >= 2 ? 1 : 0);
        else this.uv.push(v[F.uv[0]] / tile, v[F.uv[1]] / tile);
      }
      const a = this.vc; this.idx.push(a, a + 1, a + 2, a, a + 2, a + 3); this.vc += 4;
    }
  }
  quadTop(x0, z0, x1, z1, y, color, tile = 2) {
    _col.set(color);
    const cs = [[x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0]];
    for (const v of cs) { this.p.push(v[0], v[1], v[2]); this.n.push(0, 1, 0); this.c.push(_col.r, _col.g, _col.b); this.uv.push(v[0] / tile, v[2] / tile); }
    const a = this.vc; this.idx.push(a, a + 1, a + 2, a, a + 2, a + 3); this.vc += 4;
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.idx); g.computeBoundingSphere();
    return g;
  }
}

function makeTileTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 700; i++) { const v = (232 + Math.random() * 23) | 0; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect((Math.random() * 128) | 0, (Math.random() * 128) | 0, 2, 2); }
  g.strokeStyle = 'rgba(0,0,0,0.2)'; g.lineWidth = 5; g.strokeRect(2.5, 2.5, 123, 123);
  g.strokeStyle = 'rgba(255,255,255,0.55)'; g.lineWidth = 2; g.strokeRect(7, 7, 114, 114);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  return t;
}
function makeFlashTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,230,1)'); gr.addColorStop(0.25, 'rgba(255,220,120,0.9)'); gr.addColorStop(0.6, 'rgba(255,140,40,0.35)'); gr.addColorStop(1, 'rgba(255,100,0,0)');
  g.fillStyle = gr; g.beginPath();
  for (let i = 0; i < 16; i++) { const a = (i / 16) * TAU, r = i % 2 ? 12 : 32; g.lineTo(32 + Math.cos(a) * r, 32 + Math.sin(a) * r); }
  g.closePath(); g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// ================= Pálya =================
const boxes = []; // ütközés: {min:{x,y,z}, max:{x,y,z}}
const C = {
  floorA: 0x9aa4bb, floorB: 0x8c97b0, wall: 0x515d80, wallCap: 0xff8a50, keep: 0xf08a3c, stair: 0xf6c453, tower: 0x4c8df0,
  balcony: 0x35b3ad, bridge: 0xe5566b, crate: 0xc98d52, crateDark: 0x9c6a3a, cover: 0x8c6fe0, pillar: 0x48c47a, parapet: 0xffd9a0,
};
const mapGeo = new GeoBuilder();
function addBox(cx, cz, w, d, y0, h, color, o = {}) {
  const b = { min: { x: cx - w / 2, y: y0, z: cz - d / 2 }, max: { x: cx + w / 2, y: y0 + h, z: cz + d / 2 } };
  if (!o.noCollide) boxes.push(b);
  if (!o.noRender) mapGeo.box(b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z, color, o);
  return b;
}
function stairs(cx, cz, w, depth, dirX, dirZ, steps, stepH, baseTop, color) {
  // lépcső a (cx,cz) ponttól dir irányba lefelé haladva; az első fok magassága baseTop - stepH
  for (let i = 0; i < steps; i++) {
    const top = baseTop - stepH * (i + 1);
    if (top <= 0.01) break;
    const ox = cx + dirX * (i + 0.5) * depth, oz = cz + dirZ * (i + 0.5) * depth;
    const ww = dirX !== 0 ? depth : w, dd = dirZ !== 0 ? depth : w;
    addBox(ox, oz, ww, dd, 0, top, i % 2 ? color : shade(color, 0.92));
  }
}
function shade(hex, m) { _col.set(hex); _col.multiplyScalar(m); return _col.getHex(); }
function crate(cx, cz, s, y0 = 0) { addBox(cx, cz, s, s, y0, s, C.crate, { fit: true }); }

function buildMap() {
  const A = 32; // fél méret
  // padló (csak ütközés) + csempék
  addBox(0, 0, 2 * A + 2, 2 * A + 2, -1, 1, 0, { noRender: true });
  for (let x = -A; x < A; x += 4) for (let z = -A; z < A; z += 4) mapGeo.quadTop(x, z, x + 4, z + 4, 0, ((x + z) / 4) & 1 ? C.floorA : C.floorB, 2);
  // külső falak
  addBox(0, -A - 0.5, 2 * A + 2, 1, 0, 7, C.wall); addBox(0, A + 0.5, 2 * A + 2, 1, 0, 7, C.wall);
  addBox(-A - 0.5, 0, 1, 2 * A, 0, 7, C.wall); addBox(A + 0.5, 0, 1, 2 * A, 0, 7, C.wall);
  addBox(0, -A - 0.5, 2 * A + 2.2, 1.2, 7, 0.35, C.wallCap, { noCollide: true }); addBox(0, A + 0.5, 2 * A + 2.2, 1.2, 7, 0.35, C.wallCap, { noCollide: true });
  addBox(-A - 0.5, 0, 1.2, 2 * A, 7, 0.35, C.wallCap, { noCollide: true }); addBox(A + 0.5, 0, 1.2, 2 * A, 7, 0.35, C.wallCap, { noCollide: true });
  // falpillérek díszítésnek
  for (let i = -24; i <= 24; i += 12) { addBox(i, -A + 0.3, 1.6, 0.6, 0, 7, shade(C.wall, 0.85)); addBox(i, A - 0.3, 1.6, 0.6, 0, 7, shade(C.wall, 0.85)); }

  // ---- központi vár (3 m magas) ----
  addBox(0, 0, 12, 12, 0, 3, C.keep);
  const PH = 0.9, PT = 0.4;
  addBox(-3.75, -5.8, 4.5, PT, 3, PH, C.parapet); addBox(3.75, -5.8, 4.5, PT, 3, PH, C.parapet);
  addBox(-3.75, 5.8, 4.5, PT, 3, PH, C.parapet); addBox(3.75, 5.8, 4.5, PT, 3, PH, C.parapet);
  addBox(5.8, -3.6, PT, 4.4, 3, PH, C.parapet); addBox(5.8, 3.6, PT, 4.4, 3, PH, C.parapet);
  addBox(-5.8, -3.6, PT, 4.4, 3, PH, C.parapet); addBox(-5.8, 3.6, PT, 4.4, 3, PH, C.parapet);
  // torony a vár tetején (5.5 m) + lépcső
  addBox(0, 0, 3, 3, 3, 2.5, C.tower);
  addBox(-3.1, -2.25, 0.8, 1.5, 3, 0.5, C.stair); addBox(-2.3, -2.25, 0.8, 1.5, 3, 1.0, shade(C.stair, 0.92));
  addBox(-1.5, -2.25, 0.8, 1.5, 3, 1.5, C.stair); addBox(-0.3, -2.25, 1.6, 1.5, 3, 2.0, shade(C.stair, 0.92));
  // lépcsők a várra (É és D)
  stairs(0, -6, 3, 1, 0, -1, 6, 0.5, 3, C.stair);
  stairs(0, 6, 3, 1, 0, 1, 6, 0.5, 3, C.stair);

  // ---- oldalsó erkélyek (K és Ny, 3 m) + hidak ----
  addBox(28.5, 0, 5, 24, 0, 3, C.balcony); addBox(-28.5, 0, 5, 24, 0, 3, C.balcony);
  addBox(16, 0, 20, 2.5, 2.5, 0.5, C.bridge); addBox(-16, 0, 20, 2.5, 2.5, 0.5, C.bridge);
  // hídpillérek
  addBox(16, 0, 1, 1, 0, 2.5, shade(C.bridge, 0.7)); addBox(-16, 0, 1, 1, 0, 2.5, shade(C.bridge, 0.7));
  addBox(26.2, -6.62, PT, 10.75, 3, PH, C.parapet); addBox(26.2, 6.62, PT, 10.75, 3, PH, C.parapet);
  addBox(-26.2, -6.62, PT, 10.75, 3, PH, C.parapet); addBox(-26.2, 6.62, PT, 10.75, 3, PH, C.parapet);
  stairs(28.5, -12, 5, 1, 0, -1, 6, 0.5, 3, C.stair); stairs(28.5, 12, 5, 1, 0, 1, 6, 0.5, 3, C.stair);
  stairs(-28.5, -12, 5, 1, 0, -1, 6, 0.5, 3, C.stair); stairs(-28.5, 12, 5, 1, 0, 1, 6, 0.5, 3, C.stair);

  // ---- északi rész ----
  addBox(0, -20, 10, 0.8, 0, 1.3, C.cover);
  addBox(-10, -18, 1.6, 1.6, 0, 4.5, C.pillar); addBox(10, -18, 1.6, 1.6, 0, 4.5, C.pillar);
  crate(-25, -25, 3); crate(-22, -26.5, 1.2); crate(-26.5, -21.6, 1.2); crate(-25.2, -25.2, 1.5, 3);
  addBox(21, -22, 7, 0.8, 0, 3, C.cover); addBox(17.9, -25, 0.8, 5.2, 0, 3, C.cover);
  crate(-14, -27, 2); crate(-11.8, -27.4, 1.2);
  crate(6, -27, 2); addBox(-4, -26, 4, 0.8, 0, 2.2, C.pillar);
  // ---- déli rész (elforgatott tükör, más elrendezés) ----
  addBox(0, 20, 10, 0.8, 0, 1.3, C.cover);
  addBox(-10, 18, 1.6, 1.6, 0, 4.5, C.pillar); addBox(10, 18, 1.6, 1.6, 0, 4.5, C.pillar);
  crate(25, 25, 3); crate(22, 26.5, 1.2); crate(26.5, 21.6, 1.2); crate(25.2, 25.2, 1.5, 3);
  addBox(-21, 22, 7, 0.8, 0, 3, C.cover); addBox(-17.9, 25, 0.8, 5.2, 0, 3, C.cover);
  crate(14, 27, 2); crate(11.8, 27.4, 1.2);
  crate(-6, 27, 2); addBox(4, 26, 4, 0.8, 0, 2.2, C.pillar);
  // ---- oldalsó földszinti fedezékek ----
  crate(13, -6, 2); crate(14.6, -7.4, 1); crate(18, 7, 2); crate(18, 7, 1, 2);
  crate(-13, 6, 2); crate(-14.6, 7.4, 1); crate(-18, -7, 2); crate(-18, -7, 1, 2);
  addBox(12, 13, 0.8, 5, 0, 1.3, C.cover); addBox(-12, -13, 0.8, 5, 0, 1.3, C.cover);
  addBox(-12, 13, 3, 3, 0, 1.0, C.cover); addBox(12, -13, 3, 3, 0, 1.0, C.cover);
  crate(22, -15, 2); crate(-22, 15, 2); crate(22, 16, 1.4); crate(-22, -16, 1.4);
  // ---- távoli díszlet (nincs ütközés) ----
  let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const sc = [0x6d7fb8, 0x7e6fb8, 0x5f8fae, 0x8a7aa8, 0x6aa0a8];
  for (let i = 0; i < 46; i++) {
    const a = (i / 46) * TAU + rnd() * 0.1, r = 52 + rnd() * 40;
    const w = 6 + rnd() * 12, h = 8 + rnd() * 26;
    addBox(Math.cos(a) * r, Math.sin(a) * r, w, w * (0.6 + rnd() * 0.8), 0, h, sc[i % sc.length], { noCollide: true, tile: 4 });
  }
  // a díszlet alatti talaj
  mapGeo.quadTop(-140, -140, 140, -A - 1, -0.02, 0x7d879e, 8); mapGeo.quadTop(-140, A + 1, 140, 140, -0.02, 0x7d879e, 8);
  mapGeo.quadTop(-140, -A - 1, -A - 1, A + 1, -0.02, 0x7d879e, 8); mapGeo.quadTop(A + 1, -A - 1, 140, A + 1, -0.02, 0x7d879e, 8);
}
buildMap();
const tileTex = makeTileTexture();
const mapMesh = new THREE.Mesh(mapGeo.build(), new THREE.MeshLambertMaterial({ vertexColors: true, map: tileTex }));
mapMesh.matrixAutoUpdate = false; scene.add(mapMesh);

// ég (színátmenetes gömb)
const skyMesh = (function sky() {
  const g = new THREE.SphereGeometry(300, 24, 16); const pos = g.attributes.position; const cols = [];
  const top = new THREE.Color(0x2f62d8), mid = new THREE.Color(0x7aa7f0), hor = FOG_COLOR.clone();
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) / 300; const c = new THREE.Color();
    if (y > 0.25) c.copy(mid).lerp(top, clamp((y - 0.25) / 0.75, 0, 1)); else if (y > 0) c.copy(hor).lerp(mid, y / 0.25); else c.copy(hor);
    cols.push(c.r, c.g, c.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
  m.renderOrder = -1; scene.add(m);
  return m;
})();

// ================= Ütközés-segédek =================
function overlapsBox(x, y, z, b, r = R, h = H) {
  return x + r > b.min.x && x - r < b.max.x && z + r > b.min.z && z - r < b.max.z && y + h > b.min.y && y < b.max.y;
}
function bodyFree(x, y, z, r = R, h = H) { for (let i = 0; i < boxes.length; i++) if (overlapsBox(x, y, z, boxes[i], r, h)) return false; return true; }
function groundAt(x, z, maxY, rad) {
  let g = -50;
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    if (b.max.y <= maxY + 1e-4 && b.max.y > g && x > b.min.x - rad && x < b.max.x + rad && z > b.min.z - rad && z < b.max.z + rad) g = b.max.y;
  }
  return g;
}
function rayAABB(ox, oy, oz, dx, dy, dz, mnx, mny, mnz, mxx, mxy, mxz, maxT) {
  let t0 = 0, t1 = maxT, inv, a, b, tmp;
  if (Math.abs(dx) < 1e-9) { if (ox < mnx || ox > mxx) return -1; } else { inv = 1 / dx; a = (mnx - ox) * inv; b = (mxx - ox) * inv; if (a > b) { tmp = a; a = b; b = tmp; } if (a > t0) t0 = a; if (b < t1) t1 = b; if (t0 > t1) return -1; }
  if (Math.abs(dy) < 1e-9) { if (oy < mny || oy > mxy) return -1; } else { inv = 1 / dy; a = (mny - oy) * inv; b = (mxy - oy) * inv; if (a > b) { tmp = a; a = b; b = tmp; } if (a > t0) t0 = a; if (b < t1) t1 = b; if (t0 > t1) return -1; }
  if (Math.abs(dz) < 1e-9) { if (oz < mnz || oz > mxz) return -1; } else { inv = 1 / dz; a = (mnz - oz) * inv; b = (mxz - oz) * inv; if (a > b) { tmp = a; a = b; b = tmp; } if (a > t0) t0 = a; if (b < t1) t1 = b; if (t0 > t1) return -1; }
  return t0;
}
function raycastMap(ox, oy, oz, dx, dy, dz, maxT) {
  let best = maxT, hit = false;
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    const t = rayAABB(ox, oy, oz, dx, dy, dz, b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z, best);
    if (t >= 0 && t < best) { best = t; hit = true; }
  }
  return hit ? best : -1;
}
function los(ax, ay, az, bx, by, bz) {
  const dx = bx - ax, dy = by - ay, dz = bz - az; const L = Math.hypot(dx, dy, dz); if (L < 1e-6) return true;
  return raycastMap(ax, ay, az, dx / L, dy / L, dz / L, L) < 0;
}

// ================= Navigációs háló (automatikus) =================
const NAV = { nodes: [], cell: new Map() };
const NAV_R = 0.42;
function navKey(ix, iz) { return ix * 1000 + iz; }
function walkable(a, b) {
  const dx = b.x - a.x, dz = b.z - a.z; const L = Math.hypot(dx, dz); const n = Math.max(1, Math.ceil(L / 0.25));
  let y = a.y;
  for (let i = 1; i <= n; i++) {
    const t = i / n; const x = a.x + dx * t, z = a.z + dz * t;
    const g = groundAt(x, z, y + STEP - 0.05, NAV_R + 0.01);
    if (g < y - 3.6 || g < -1) return false;
    if (!bodyFree(x, g + 0.02, z, NAV_R, H - 0.05)) return false;
    y = g;
  }
  return Math.abs(y - b.y) <= STEP - 0.04;
}
function buildNav() {
  const t0 = performance.now();
  const S = 2;
  for (let x = -30; x <= 30; x += S) for (let z = -30; z <= 30; z += S) {
    const tops = [0];
    for (const b of boxes) if (b.max.y > 0 && b.max.y < 20 && x >= b.min.x - 1e-3 && x <= b.max.x + 1e-3 && z >= b.min.z - 1e-3 && z <= b.max.z + 1e-3) tops.push(b.max.y);
    const seen = new Set();
    for (const y of tops) {
      const key = Math.round(y * 100); if (seen.has(key)) continue; seen.add(key);
      if (Math.abs(groundAt(x, z, y + 0.01, 0.05) - y) > 0.01) continue;
      if (!bodyFree(x, y + 0.02, z, NAV_R, H - 0.05)) continue;
      const node = { x, y, z, id: NAV.nodes.length, edges: [] };
      NAV.nodes.push(node);
      const k = navKey(Math.round(x / S), Math.round(z / S));
      if (!NAV.cell.has(k)) NAV.cell.set(k, []);
      NAV.cell.get(k).push(node);
    }
  }
  for (const a of NAV.nodes) {
    const ix = Math.round(a.x / S), iz = Math.round(a.z / S);
    for (let ox = -2; ox <= 2; ox++) for (let oz = -2; oz <= 2; oz++) {
      if (!ox && !oz) continue;
      if ((Math.abs(ox) === 2 || Math.abs(oz) === 2) && ox && oz) continue; // 2-es lépés csak egyenesen
      const list = NAV.cell.get(navKey(ix + ox, iz + oz)); if (!list) continue;
      for (const b of list) if (walkable(a, b)) a.edges.push({ to: b.id, cost: Math.hypot(b.x - a.x, (b.y - a.y) * 0.5, b.z - a.z) });
    }
  }
  // elérhetetlen csomópontok kiszűrése a legnagyobb komponens alapján (földszintről)
  const N = NAV.nodes.length; const reach = new Uint8Array(N);
  const start = NAV.nodes.findIndex((n) => n.y === 0 && Math.abs(n.x) > 10);
  const st = [start]; reach[start] = 1;
  while (st.length) { const i = st.pop(); for (const e of NAV.nodes[i].edges) if (!reach[e.to]) { reach[e.to] = 1; st.push(e.to); } }
  for (const n of NAV.nodes) n.ok = !!reach[n.id];
  NAV.good = NAV.nodes.filter((n) => n.ok);
  NAV.upper = NAV.good.filter((n) => n.y > 2.5);
  if (!NAV.upper.length) NAV.upper = NAV.good;
  NAV.ms = Math.round(performance.now() - t0);
}
buildNav();
function nearestNode(x, y, z) {
  const ix = Math.round(x / 2), iz = Math.round(z / 2); let best = null, bd = 1e9;
  for (let r = 0; r <= 2 && !best; r++) {
    for (let ox = -r; ox <= r; ox++) for (let oz = -r; oz <= r; oz++) {
      if (Math.max(Math.abs(ox), Math.abs(oz)) !== r) continue;
      const list = NAV.cell.get(navKey(ix + ox, iz + oz)); if (!list) continue;
      for (const n of list) {
        if (!n.ok) continue;
        const dy = n.y - y; if (dy > 1.2) continue;
        const d = (n.x - x) ** 2 + (n.z - z) ** 2 + dy * dy * 4;
        if (d < bd) { bd = d; best = n; }
      }
    }
  }
  return best;
}
const AS = { g: new Float32Array(NAV.nodes.length), came: new Int32Array(NAV.nodes.length), stamp: new Uint32Array(NAV.nodes.length), closed: new Uint32Array(NAV.nodes.length), cur: 0 };
function astar(s, goal) {
  if (!s || !goal) return null; if (s === goal) return [goal.id];
  const st = ++AS.cur; const heap = []; // [f, id]
  const push = (f, id) => { heap.push([f, id]); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const top = heap[0]; const last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = i * 2 + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
  const h = (n) => Math.hypot(n.x - goal.x, n.z - goal.z);
  AS.stamp[s.id] = st; AS.g[s.id] = 0; AS.came[s.id] = -1; push(h(s), s.id);
  let iter = 0;
  while (heap.length && iter++ < 4000) {
    const [, id] = pop();
    if (AS.closed[id] === st) continue; AS.closed[id] = st;
    if (id === goal.id) {
      const path = []; let c = id; while (c !== -1) { path.push(c); c = AS.came[c]; } return path.reverse();
    }
    const n = NAV.nodes[id]; const gN = AS.g[id];
    for (const e of n.edges) {
      const ng = gN + e.cost;
      if (AS.stamp[e.to] !== st || ng < AS.g[e.to]) { AS.stamp[e.to] = st; AS.g[e.to] = ng; AS.came[e.to] = id; push(ng + h(NAV.nodes[e.to]), e.to); }
    }
  }
  return null;
}

// spawn pontok
const SPAWNS = [
  [-24, -28], [24, -28], [0, -28], [-28, -20], [28, -20], [-14, -22], [14, -22],
  [-24, 28], [24, 28], [0, 28], [-28, 20], [28, 20], [-14, 22], [14, 22],
  [-20, 0], [20, 0], [-9, -9], [9, 9], [-9, 9], [9, -9],
  [28.5, -6], [28.5, 6], [-28.5, -6], [-28.5, 6], [-3.5, -4.2], [3.5, 4.2],
].map(([x, z]) => ({ x, z, y: groundAt(x, z, 10, 0.05) })).filter((s) => bodyFree(s.x, s.y + 0.01, s.z));

// ================= Részecskék, nyomjelzők =================
const _dummy = new THREE.Object3D();
class Particles {
  constructor(max, mat) {
    this.max = max; this.list = [];
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat, max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
    this.mesh.frustumCulled = false; this.mesh.count = 0; scene.add(this.mesh);
  }
  spawn(x, y, z, vx, vy, vz, size, color, life, grav = 1, bounce = true) {
    if (this.list.length >= this.max) this.list.shift();
    _col.set(color);
    this.list.push({ x, y, z, vx, vy, vz, size, r: _col.r, g: _col.g, b: _col.b, life, max: life, grav, bounce, rx: Math.random() * 3, ry: Math.random() * 3, sx: rand(-8, 8), sy: rand(-8, 8) });
  }
  update(dt) {
    const L = this.list; let n = 0;
    for (let i = 0; i < L.length; i++) {
      const p = L[i]; p.life -= dt; if (p.life <= 0) continue;
      p.vy -= G * p.grav * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.rx += p.sx * dt; p.ry += p.sy * dt;
      if (p.bounce && p.vy < 0) {
        const gy = groundAt(p.x, p.z, p.y + 0.3, 0) + p.size * 0.5;
        if (p.y < gy) { p.y = gy; p.vy *= -0.35; p.vx *= 0.6; p.vz *= 0.6; p.sx *= 0.5; p.sy *= 0.5; }
      }
      L[n++] = p;
    }
    L.length = n;
    for (let i = 0; i < n; i++) {
      const p = L[i]; const k = Math.min(1, p.life / Math.min(0.25, p.max)); const s = p.size * k;
      _dummy.position.set(p.x, p.y, p.z); _dummy.rotation.set(p.rx, p.ry, 0); _dummy.scale.set(s, s, s); _dummy.updateMatrix();
      this.mesh.setMatrixAt(i, _dummy.matrix); this.mesh.instanceColor.setXYZ(i, p.r, p.g, p.b);
    }
    this.mesh.count = n; this.mesh.instanceMatrix.needsUpdate = true; this.mesh.instanceColor.needsUpdate = true;
  }
  clear() { this.list.length = 0; this.mesh.count = 0; }
}
const debris = new Particles(260, new THREE.MeshLambertMaterial());
const sparks = new Particles(160, new THREE.MeshBasicMaterial({ toneMapped: false, fog: false }));

const tracers = (() => {
  const MAX = 80; const pos = new Float32Array(MAX * 6), col = new Float32Array(MAX * 8);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('color', new THREE.BufferAttribute(col, 4).setUsage(THREE.DynamicDrawUsage));
  const mesh = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, fog: false }));
  mesh.frustumCulled = false; scene.add(mesh);
  const list = [];
  return {
    add(sx, sy, sz, ex, ey, ez, color, speed = 260, len = 4) {
      if (list.length >= MAX) list.shift();
      const dx = ex - sx, dy = ey - sy, dz = ez - sz; const d = Math.hypot(dx, dy, dz) || 1; _col.set(color);
      list.push({ sx, sy, sz, dx: dx / d, dy: dy / d, dz: dz / d, d, age: 0, speed, len, r: _col.r, g: _col.g, b: _col.b });
    },
    update(dt) {
      let n = 0;
      for (let i = 0; i < list.length; i++) {
        const t = list[i]; t.age += dt; const head = t.age * t.speed; if (head - t.len > t.d) continue; list[n++] = t;
      }
      list.length = n;
      for (let i = 0; i < n; i++) {
        const t = list[i]; const head = Math.min(t.d, t.age * t.speed); const tail = Math.max(0, head - t.len);
        pos[i * 6] = t.sx + t.dx * tail; pos[i * 6 + 1] = t.sy + t.dy * tail; pos[i * 6 + 2] = t.sz + t.dz * tail;
        pos[i * 6 + 3] = t.sx + t.dx * head; pos[i * 6 + 4] = t.sy + t.dy * head; pos[i * 6 + 5] = t.sz + t.dz * head;
        col[i * 8] = t.r; col[i * 8 + 1] = t.g; col[i * 8 + 2] = t.b; col[i * 8 + 3] = 0.0;
        col[i * 8 + 4] = t.r; col[i * 8 + 5] = t.g; col[i * 8 + 6] = t.b; col[i * 8 + 7] = 0.95;
      }
      g.setDrawRange(0, n * 2); g.attributes.position.needsUpdate = true; g.attributes.color.needsUpdate = true;
    },
    clear() { list.length = 0; g.setDrawRange(0, 0); },
  };
})();

// ================= Szereplők =================
const BOT_DEFS = [
  ['Kocka Karcsi', '#E5484D'], ['Pixel Panni', '#3E8BFF'], ['Turbó Tibi', '#30C46B'], ['Vödör Viki', '#B45CFF'],
  ['Bütyök Béla', '#FF9F1C'], ['Lézer Lili', '#14C8C8'], ['Mókus Marci', '#FF5FA2'],
];
class Fighter {
  constructor(name, css, isPlayer) {
    this.name = name; this.css = css; this.isPlayer = isPlayer;
    this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3(); this.yaw = 0; this.pitch = 0;
    this.hp = MAX_HP; this.alive = false; this.kills = 0; this.deaths = 0; this.streak = 0; this.bestStreak = 0;
    this.onGround = false; this.respawnT = 0; this.spawnProt = 0; this.hurtT = 99; this.viewY = 0;
  }
}
const player = new Fighter('Te', '#FFB23F', true);
player.inGame = false;
player.mags = WEAPONS.map((w) => w.mag);
Object.assign(player, { weapon: 0, fireCd: 0, reloadT: 0, switchT: 0, adsT: 0, bloom: 0, recoilAcc: 0, bob: 0, killer: null, deathT: 0, lastKillT: -9, multi: 0 });

function buildBot(name, css) {
  const b = new Fighter(name, css, false);
  const col = new THREE.Color(css); const light = col.clone().lerp(new THREE.Color(0xffffff), 0.25).getHex(); const dark = col.clone().multiplyScalar(0.45).getHex();
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const body = new GeoBuilder();
  body.box(-0.32, 0.72, -0.19, 0.32, 1.36, 0.19, css, { ao: 0.8, keepBottom: true });
  body.box(-0.335, 0.72, -0.2, 0.335, 0.82, 0.2, 0x26262e, { ao: 1, keepBottom: true });
  body.box(-0.11, 1.06, -0.205, 0.11, 1.24, -0.19, 0xf4f4f5, { ao: 1 });
  body.box(-0.23, 1.38, -0.23, 0.23, 1.84, 0.23, light, { ao: 0.85, keepBottom: true });
  body.box(-0.2, 1.53, -0.245, 0.2, 1.69, -0.225, 0x15151c, { ao: 1 });
  body.box(-0.15, 1.585, -0.252, -0.05, 1.635, -0.24, 0x8ffcff, { ao: 1 });
  body.box(0.05, 1.585, -0.252, 0.15, 1.635, -0.24, 0x8ffcff, { ao: 1 });
  body.box(-0.03, 1.84, -0.03, 0.03, 1.98, 0.03, dark, { ao: 1 });
  body.box(-0.06, 1.98, -0.06, 0.06, 2.08, 0.06, 0xffd23f, { ao: 1 });
  const arms = new GeoBuilder(); // váll-pivot: (0, 1.3, 0)
  arms.box(0.3, -0.14, -0.38, 0.46, 0.06, 0.08, css, { ao: 1, keepBottom: true });
  arms.box(0.06, -0.13, -0.46, 0.42, -0.02, -0.34, dark, { ao: 1, keepBottom: true });
  arms.box(-0.46, -0.14, -0.5, -0.3, 0.06, 0.06, css, { ao: 1, keepBottom: true });
  arms.box(-0.42, -0.12, -0.66, 0.12, -0.02, -0.54, dark, { ao: 1, keepBottom: true });
  arms.box(0.02, -0.1, -0.92, 0.16, 0.03, -0.28, 0x23252c, { ao: 1, keepBottom: true });
  arms.box(0.05, -0.26, -0.56, 0.13, -0.1, -0.46, 0x34363f, { ao: 1, keepBottom: true });
  arms.box(0.04, 0.03, -0.62, 0.14, 0.07, -0.42, 0xffd23f, { ao: 1, keepBottom: true });
  const leg = new GeoBuilder();
  leg.box(-0.13, -0.72, -0.14, 0.13, 0, 0.14, 0x3a3d4a, { ao: 1, keepBottom: true });
  leg.box(-0.145, -0.72, -0.21, 0.145, -0.58, 0.15, 0x1f2028, { ao: 1, keepBottom: true });
  const legGeo = leg.build();
  const g = new THREE.Group();
  const mBody = new THREE.Mesh(body.build(), mat); g.add(mBody);
  const mArms = new THREE.Mesh(arms.build(), mat); mArms.position.set(0, 1.3, 0); g.add(mArms);
  const mL = new THREE.Mesh(legGeo, mat); mL.position.set(-0.16, 0.74, 0); g.add(mL);
  const mR = new THREE.Mesh(legGeo, mat); mR.position.set(0.16, 0.74, 0); g.add(mR);
  g.visible = false; scene.add(g);
  Object.assign(b, {
    group: g, arms: mArms, legL: mL, legR: mR, mat, colorHex: col.getHex(), lightHex: light,
    target: null, canSee: false, reactT: 0, trackT: 0, thinkT: Math.random() * 0.2, path: null, pathI: 0, repathT: 0,
    strafeDir: 1, strafeT: 0, prefDist: rand(9, 18), err: new THREE.Vector3(), errT: new THREE.Vector3(), errTimer: 0,
    burstLeft: 0, burstPause: 0, fireCd: 0, mag: 30, reloadT: 0, lastKnown: new THREE.Vector3(), lastKnownT: -99,
    stuckT: 0, lastPos: new THREE.Vector3(), walkPhase: 0, flashT: 0, wantJump: false, lastAttacker: null, goalMode: 0,
  });
  return b;
}
const bots = BOT_DEFS.map(([n, c]) => buildBot(n, c));
const fighters = [player, ...bots];

// ================= Első személyű fegyvermodellek =================
const SLEEVE = 0x2f4fb8, GLOVE = 0x26262e;
function buildViewModels() {
  const models = [];
  const mk = (fn, muzzle) => { const gb = new GeoBuilder(); fn(gb); const m = new THREE.Mesh(gb.build(), new THREE.MeshLambertMaterial({ vertexColors: true })); const grp = new THREE.Group(); grp.add(m); grp.userData.muzzle = new THREE.Vector3(...muzzle); return grp; };
  const o = { ao: 1, keepBottom: true };
  models.push(mk((g) => {
    g.box(-0.03, -0.04, -0.05, 0.03, 0.03, 0.25, 0x2b2f3a, o);
    g.box(-0.022, -0.025, -0.38, 0.022, 0.016, -0.05, 0x3a4050, o);
    g.box(-0.01, -0.012, -0.47, 0.01, 0.005, -0.38, 0x17191e, o);
    g.box(-0.0315, -0.006, -0.02, 0.0315, 0.009, 0.2, 0xff6b3d, o);
    g.box(-0.018, -0.14, 0.0, 0.018, -0.04, 0.06, 0x1e2128, o);
    g.box(-0.017, -0.12, 0.15, 0.017, -0.04, 0.2, 0x1e2128, o);
    g.box(-0.024, -0.06, 0.25, 0.024, 0.02, 0.42, 0x3a4050, o);
    g.box(-0.014, 0.03, 0.02, 0.014, 0.038, 0.1, 0x17191e, o); g.box(-0.014, 0.038, 0.06, -0.005, 0.055, 0.1, 0x17191e, o); g.box(0.005, 0.038, 0.06, 0.014, 0.055, 0.1, 0x17191e, o);
    g.box(-0.004, 0.016, -0.35, 0.004, 0.042, -0.33, 0xffb23f, o);
    g.box(-0.034, -0.105, 0.13, 0.034, -0.035, 0.21, GLOVE, o);
    g.box(0.0, -0.19, 0.19, 0.075, -0.09, 0.6, SLEEVE, o);
    g.box(-0.042, -0.07, -0.27, 0.03, -0.015, -0.17, GLOVE, o);
    g.box(-0.14, -0.17, -0.22, -0.05, -0.07, 0.3, SLEEVE, o);
  }, [0, -0.004, -0.48]));
  models.push(mk((g) => {
    g.box(-0.036, -0.048, -0.06, 0.036, 0.036, 0.22, 0x30343e, o);
    g.box(-0.031, -0.02, -0.46, -0.001, 0.016, -0.06, 0x1f2228, o);
    g.box(0.001, -0.02, -0.46, 0.031, 0.016, -0.06, 0x1f2228, o);
    g.box(-0.042, -0.062, -0.34, 0.042, -0.018, -0.15, 0xa0612f, o);
    g.box(-0.03, -0.075, 0.22, 0.03, 0.02, 0.44, 0x8a5228, o);
    g.box(-0.02, -0.13, 0.13, 0.02, -0.04, 0.19, 0x8a5228, o);
    g.box(-0.037, 0.0, -0.05, 0.037, 0.012, 0.18, 0xffb23f, o);
    g.box(-0.036, -0.115, 0.12, 0.036, -0.04, 0.2, GLOVE, o);
    g.box(0.0, -0.2, 0.18, 0.08, -0.095, 0.6, SLEEVE, o);
    g.box(-0.05, -0.08, -0.3, 0.035, -0.02, -0.19, GLOVE, o);
    g.box(-0.16, -0.18, -0.25, -0.06, -0.075, 0.3, SLEEVE, o);
  }, [0, -0.002, -0.47]));
  models.push(mk((g) => {
    g.box(-0.028, -0.04, -0.08, 0.028, 0.03, 0.25, 0x4a5a3c, o);
    g.box(-0.012, -0.016, -0.62, 0.012, 0.01, -0.08, 0x1d2024, o);
    g.box(-0.02, -0.024, -0.67, 0.02, 0.018, -0.6, 0x2a2d33, o);
    g.box(-0.024, 0.045, -0.13, 0.024, 0.092, 0.12, 0x15171b, o);
    g.box(-0.03, 0.04, -0.15, 0.03, 0.098, -0.12, 0x2a2d33, o);
    g.box(-0.018, 0.052, -0.153, 0.018, 0.086, -0.149, 0x5fd6ff, o);
    g.box(-0.008, 0.03, -0.06, 0.008, 0.046, -0.04, 0x2a2d33, o); g.box(-0.008, 0.03, 0.06, 0.008, 0.046, 0.08, 0x2a2d33, o);
    g.box(-0.026, -0.07, 0.25, 0.026, 0.025, 0.46, 0x4a5a3c, o);
    g.box(-0.016, -0.1, -0.02, 0.016, -0.04, 0.04, 0x1e2128, o);
    g.box(0.028, 0.0, 0.1, 0.07, 0.014, 0.12, 0x9aa0a8, o);
    g.box(-0.029, -0.008, -0.07, 0.029, 0.004, 0.2, 0xffb23f, o);
    g.box(-0.034, -0.105, 0.13, 0.034, -0.035, 0.21, GLOVE, o);
    g.box(0.0, -0.19, 0.19, 0.075, -0.09, 0.6, SLEEVE, o);
    g.box(-0.04, -0.07, -0.33, 0.03, -0.015, -0.23, GLOVE, o);
    g.box(-0.15, -0.17, -0.28, -0.05, -0.07, 0.28, SLEEVE, o);
  }, [0, 0, -0.68]));
  return models;
}
const viewModels = buildViewModels();
const vmRoot = new THREE.Group(); fpScene.add(vmRoot);
viewModels.forEach((m) => { m.visible = false; vmRoot.add(m); });
const flashTex = makeFlashTexture();
const muzzleFlash = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.28), new THREE.MeshBasicMaterial({ map: flashTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
muzzleFlash.visible = false; vmRoot.add(muzzleFlash);
const VM_HIP = new THREE.Vector3(0.15, -0.128, -0.33), VM_ADS = [new THREE.Vector3(0, -0.034, -0.3), new THREE.Vector3(0, -0.026, -0.3), new THREE.Vector3(0, -0.07, -0.3)];
vmRoot.scale.setScalar(0.65);
const vm = { kick: 0, swayX: 0, swayY: 0, flashT: 0 };

// ================= Bemenet =================
const input = { keys: Object.create(null), joyX: 0, joyY: 0, joySprint: false, fireHeld: 0, mouseFire: false, aimHeld: false, aimToggle: false, jumpQ: false, lookActive: false };
function wantFire() { return input.fireHeld > 0 || input.mouseFire || !!input.forceFire; }
function wantAim() { return input.aimHeld || input.aimToggle; }

// ================= Játékállapot =================
let mode = 'loading';
const match = { diff: settings.difficulty, time: MATCH_TIME, over: false, endT: 0, reason: '', shots: 0, hits: 0, heads: 0, dmg: 0 };
let simTime = 0;

// ================= HUD elemek =================
const hud = {
  root: $('hud'), myKills: $('my-kills'), timer: $('timer'), leadName: $('lead-name'), leadKills: $('lead-kills'),
  feed: $('feed'), cross: $('crosshair'), hit: $('hitmarker'), target: $('target-name'), reload: $('reload-ring'), reloadFg: $('reload-fg'),
  dirs: $('dmg-dirs'), nums: $('dmgnums'), center: $('center-msg'), streak: $('streak-msg'), hpFill: $('hp-fill'), hpNum: $('hp-num'),
  hpBox: document.querySelector('.hp'), mag: $('ammo-mag'), max: $('ammo-max'), wname: $('weapon-name'), vignette: $('vignette'), scope: $('scope'),
  board: $('board'), boardBody: $('board-body'), boardInfo: $('board-info'), switchLabel: $('switch-label'),
};
const hudCache = {};
function setText(el, key, v) { if (hudCache[key] !== v) { hudCache[key] = v; el.textContent = v; } }

const ddPool = []; for (let i = 0; i < 4; i++) { const d = document.createElement('div'); d.className = 'dd'; hud.dirs.appendChild(d); ddPool.push({ el: d, t: 0, x: 0, z: 0 }); }
const dnPool = []; for (let i = 0; i < 8; i++) { const d = document.createElement('div'); d.className = 'dn'; d.style.display = 'none'; hud.nums.appendChild(d); dnPool.push({ el: d, t: 0, p: new THREE.Vector3() }); }
let dnIdx = 0;
function showDamageNumber(pos, amount, head) {
  const d = dnPool[dnIdx++ % dnPool.length]; d.t = 0.8; d.p.copy(pos); d.el.textContent = Math.round(amount); d.el.className = 'dn' + (head ? ' head' : ''); d.el.style.display = '';
}
function hitMarker(kind) { const h = hud.hit; h.className = ''; void h.offsetWidth; h.className = 'show' + (kind ? ' ' + kind : ''); }
function damageDir(from) {
  let d = ddPool.find((x) => x.t <= 0) || ddPool[0]; d.t = 1.1; d.x = from.x; d.z = from.z;
}
let streakTO = 0;
function streakMsg(txt) { const s = hud.streak; s.textContent = txt; s.className = ''; void s.offsetWidth; s.className = 'show'; clearTimeout(streakTO); streakTO = setTimeout(() => { s.className = ''; }, 1700); }
function addFeed(killer, victim, weapon, head) {
  const el = document.createElement('div');
  el.className = 'kf' + (killer === player || victim === player ? ' me' : '');
  el.innerHTML = `<span style="color:${killer.css}">${esc(killer.name)}</span><span class="w">[${esc(weapon)}]</span>${head ? '<span class="hs">fejlövés</span>' : ''}<span style="color:${victim.css}">${esc(victim.name)}</span>`;
  hud.feed.insertBefore(el, hud.feed.firstChild);
  while (hud.feed.children.length > 5) hud.feed.removeChild(hud.feed.lastChild);
  setTimeout(() => el.classList.add('out'), 5000); setTimeout(() => el.remove(), 5500);
}

// ================= Mozgás / fizika =================
function moveFighter(f, dt) {
  const wasGround = f.onGround;
  f.vel.y = Math.max(f.vel.y - G * dt, -28);
  // X
  f.pos.x += f.vel.x * dt; resolveHoriz(f, 'x', f.vel.x);
  f.pos.z += f.vel.z * dt; resolveHoriz(f, 'z', f.vel.z);
  f.pos.y += f.vel.y * dt;
  f.onGround = false;
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    if (!overlapsBox(f.pos.x, f.pos.y, f.pos.z, b)) continue;
    if (f.vel.y <= 0) { f.pos.y = b.max.y; f.vel.y = 0; f.onGround = true; }
    else { f.pos.y = b.min.y - H - 1e-4; f.vel.y = 0; }
  }
  // lefelé tapadás lépcsőn
  if (!f.onGround && wasGround && f.vel.y <= 0 && !f.jumped) {
    const g = groundAt(f.pos.x, f.pos.z, f.pos.y + 0.01, R - 0.02);
    if (f.pos.y - g < STEP + 0.05 && bodyFree(f.pos.x, g + 0.001, f.pos.z)) { f.pos.y = g; f.vel.y = 0; f.onGround = true; }
  }
  f.jumped = false;
  if (f.pos.y < -20) { f.pos.y = 5; f.vel.set(0, 0, 0); }
}
function resolveHoriz(f, ax, v) {
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    if (!overlapsBox(f.pos.x, f.pos.y, f.pos.z, b)) continue;
    const stepH = b.max.y - f.pos.y;
    if (stepH > 0 && stepH <= STEP && (f.onGround || f.vel.y <= 0.5) && bodyFree(f.pos.x, b.max.y + 0.001, f.pos.z)) { f.pos.y = b.max.y + 0.001; continue; }
    if (v > 0) f.pos[ax] = b.min[ax] - R - 1e-4; else if (v < 0) f.pos[ax] = b.max[ax] + R + 1e-4;
    else {
      const pl = f.pos[ax] - (b.min[ax] - R), pr = (b.max[ax] + R) - f.pos[ax];
      f.pos[ax] = pl < pr ? b.min[ax] - R - 1e-4 : b.max[ax] + R + 1e-4;
    }
    f.vel[ax] = 0; f.blocked = true;
  }
}
function separateFighters() {
  for (let i = 0; i < fighters.length; i++) {
    const a = fighters[i]; if (!a.alive) continue;
    for (let j = i + 1; j < fighters.length; j++) {
      const b = fighters[j]; if (!b.alive) continue;
      if (Math.abs(a.pos.y - b.pos.y) > H) continue;
      const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z; const d = Math.hypot(dx, dz);
      if (d < R * 2 && d > 1e-4) {
        const push = (R * 2 - d) * 0.5; const nx = dx / d, nz = dz / d;
        tryShift(a, -nx * push, -nz * push); tryShift(b, nx * push, nz * push);
      }
    }
  }
}
function tryShift(f, dx, dz) { if (bodyFree(f.pos.x + dx, f.pos.y + 0.01, f.pos.z + dz)) { f.pos.x += dx; f.pos.z += dz; } }

// ================= Lövés, sebzés =================
const _o = new THREE.Vector3(), _d = new THREE.Vector3(), _fw = new THREE.Vector3(), _rt = new THREE.Vector3(), _up = new THREE.Vector3(), _tmp = new THREE.Vector3(), _eul = new THREE.Euler(0, 0, 0, 'YXZ');
function dirFromAngles(yaw, pitch, out) { const cp = Math.cos(pitch); return out.set(-Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp); }
function raycastShot(ox, oy, oz, dx, dy, dz, maxT, shooter) {
  const tm = raycastMap(ox, oy, oz, dx, dy, dz, maxT); let best = tm < 0 ? maxT : tm; let who = null, head = false;
  for (const f of fighters) {
    if (f === shooter || !f.alive) continue;
    const px = f.pos.x, py = f.pos.y, pz = f.pos.z;
    let t = rayAABB(ox, oy, oz, dx, dy, dz, px - 0.24, py + 1.38, pz - 0.24, px + 0.24, py + 1.86, pz + 0.24, best);
    if (t >= 0 && t < best) { best = t; who = f; head = true; }
    t = rayAABB(ox, oy, oz, dx, dy, dz, px - 0.34, py, pz - 0.34, px + 0.34, py + 1.38, pz + 0.34, best);
    if (t >= 0 && t < best) { best = t; who = f; head = false; }
  }
  return { t: best, who, head, map: !who && tm >= 0 };
}
function damage(victim, amount, attacker, head, weapon) {
  if (!victim.alive || victim.spawnProt > 0 || match.over && mode !== 'menu') return false;
  victim.hp -= amount; victim.hurtT = 0;
  if (victim.isPlayer) {
    if (attacker) damageDir(attacker.pos);
    hurtFlash = Math.min(1, hurtFlash + amount / 40);
    Snd.hurt();
  } else {
    victim.flashT = 0.12;
    if (attacker) {
      victim.lastAttacker = attacker; victim.lastKnown.copy(attacker.pos); victim.lastKnownT = simTime;
      if (!victim.canSee || Math.random() < 0.5) { if (victim.target !== attacker) { victim.target = attacker; victim.reactT = DIFFS[match.diff].react * 0.8; victim.trackT = 0; } }
    }
  }
  if (victim.hp <= 0) { kill(victim, attacker, weapon, head); return true; }
  return false;
}
function kill(victim, attacker, weapon, head) {
  victim.alive = false; victim.hp = 0; victim.deaths++; victim.respawnT = RESPAWN_TIME; victim.streak = 0;
  if (attacker && attacker !== victim) {
    attacker.kills++; attacker.streak++; attacker.bestStreak = Math.max(attacker.bestStreak, attacker.streak);
    if (!attacker.isPlayer && attacker.target === victim) attacker.target = null;
  }
  if (mode === 'play' || mode === 'ending') addFeed(attacker || victim, victim, weapon, head);
  if (!victim.isPlayer) {
    victim.group.visible = false;
    const p = victim.pos; const cols = [victim.colorHex, victim.lightHex, 0x26262e, 0x3a3d4a];
    for (let i = 0; i < 16; i++) debris.spawn(p.x + rand(-0.3, 0.3), p.y + rand(0.3, 1.8), p.z + rand(-0.3, 0.3), rand(-4, 4), rand(2, 7), rand(-4, 4), rand(0.12, 0.3), cols[i % 4], rand(1.2, 2.2));
    for (let i = 0; i < 8; i++) sparks.spawn(p.x, p.y + 1.1, p.z, rand(-6, 6), rand(-1, 6), rand(-6, 6), 0.1, 0xffe08a, 0.3, 0.5, false);
  } else {
    player.killer = attacker; player.deathT = 0; player.adsT = 0; input.aimToggle = false;
  }
  if (attacker === player && victim !== player) {
    match.kills = (match.kills || 0) + 1; Snd.kill(); hitMarker('kill');
    if (simTime - player.lastKillT < 3.5) player.multi++; else player.multi = 1;
    player.lastKillT = simTime;
    const msgs = { 2: 'Dupla kiütés!', 3: 'Tripla kiütés!', 4: 'Négyes kiütés!' };
    if (player.multi >= 2) streakMsg(msgs[Math.min(4, player.multi)] || 'Őrület!');
    else if (player.streak === 5) streakMsg('Megállíthatatlan! (5)');
    else if (player.streak === 10) streakMsg('Legenda! (10)');
    else if (head) streakMsg('Fejlövés!');
  }
  if ((mode === 'play') && attacker && attacker.kills >= KILL_GOAL) endMatch(attacker === player ? 'me' : 'goal', attacker);
}

function weaponSpread(w) {
  const p = player; const ads = p.adsT;
  let s = lerp(w.spread, w.adsSpread, ads * ads);
  const hs = Math.hypot(p.vel.x, p.vel.z);
  s += w.moveSpread * clamp(hs / WALK, 0, 1.3) * (1 - ads * 0.6);
  if (!p.onGround) s += w.airSpread;
  s += p.bloom;
  return s;
}
function muzzleWorld(out) {
  // a fegyver csövének kb. világkoordinátája (nyomjelzőkhöz)
  dirFromAngles(player.yaw, player.pitch, _fw); _rt.set(Math.cos(player.yaw), 0, -Math.sin(player.yaw)); _up.crossVectors(_rt, _fw);
  const a = player.adsT;
  return out.copy(camera.position).addScaledVector(_fw, 0.7).addScaledVector(_rt, lerp(0.2, 0, a)).addScaledVector(_up, lerp(-0.17, -0.08, a));
}
function playerFire() {
  const p = player; const w = WEAPONS[p.weapon];
  if (p.reloadT > 0 || p.switchT > 0 || p.fireCd > 0) return;
  if (p.mags[p.weapon] <= 0) { startReload(); return; }
  p.fireCd = w.interval; p.mags[p.weapon]--;
  const spread = weaponSpread(w);
  dirFromAngles(p.yaw, p.pitch, _fw); _rt.set(Math.cos(p.yaw), 0, -Math.sin(p.yaw)); _up.crossVectors(_rt, _fw);
  const o = { x: p.pos.x, y: p.viewY + EYE, z: p.pos.z }; const mz = muzzleWorld(new THREE.Vector3());
  const hitsBy = new Map(); let anyHit = false, headAny = false;
  for (let i = 0; i < w.pellets; i++) {
    const a = Math.random() * TAU, r = Math.sqrt(Math.random()) * spread;
    _d.copy(_fw).addScaledVector(_rt, Math.cos(a) * r).addScaledVector(_up, Math.sin(a) * r).normalize();
    const res = raycastShot(o.x, o.y, o.z, _d.x, _d.y, _d.z, w.range, p);
    const hx = o.x + _d.x * res.t, hy = o.y + _d.y * res.t, hz = o.z + _d.z * res.t;
    if (i < 4 || w.pellets === 1) tracers.add(mz.x, mz.y, mz.z, hx, hy, hz, 0xffe9a8, 300, w.id === 'sniper' ? 30 : 5);
    if (res.who) {
      let dmg = w.dmg * (res.head ? w.head : 1);
      if (w.fall) dmg *= res.t <= w.fall[0] ? 1 : lerp(1, w.fall[2], clamp((res.t - w.fall[0]) / (w.fall[1] - w.fall[0]), 0, 1));
      const e = hitsBy.get(res.who) || { dmg: 0, head: false, pt: new THREE.Vector3() };
      e.dmg += dmg; e.head = e.head || res.head; e.pt.set(hx, hy, hz); hitsBy.set(res.who, e);
      anyHit = true; headAny = headAny || res.head;
      for (let k = 0; k < 3; k++) debris.spawn(hx, hy, hz, rand(-2, 2), rand(0, 3), rand(-2, 2), 0.07, res.who.colorHex || 0xff4444, 0.5);
    } else if (res.map) {
      for (let k = 0; k < 3; k++) sparks.spawn(hx - _d.x * 0.05, hy - _d.y * 0.05, hz - _d.z * 0.05, rand(-2.5, 2.5) - _d.x * 2, rand(0, 3), rand(-2.5, 2.5) - _d.z * 2, 0.06, 0xfff0b0, 0.22, 0.6, false);
      debris.spawn(hx - _d.x * 0.05, hy, hz - _d.z * 0.05, rand(-1, 1), rand(1, 2.5), rand(-1, 1), 0.06, 0x9a9aa6, 0.5);
    }
  }
  match.shots++; if (anyHit) match.hits++;
  let killed = false;
  for (const [who, e] of hitsBy) {
    match.dmg += Math.min(e.dmg, who.hp);
    if (e.head) match.heads++;
    showDamageNumber(e.pt, e.dmg, e.head);
    if (damage(who, e.dmg, p, e.head, w.name)) killed = true;
  }
  if (anyHit && !killed) { hitMarker(headAny ? 'head' : ''); Snd.hit(headAny); }
  // visszarúgás
  const rc = w.recoil * rand(0.85, 1.15) * (1 - p.adsT * 0.35);
  p.pitch = clamp(p.pitch + rc, -1.5, 1.5); p.recoilAcc += rc; p.yaw += rand(-1, 1) * w.recoil * 0.25;
  p.bloom = Math.min(w.bloomMax, p.bloom + w.bloom);
  vm.kick = 1; vm.flashT = 0.055;
  Snd.shot(w.id, 0.75);
  if (p.mags[p.weapon] === 0) setTimeout(() => { if (p.mags[p.weapon] === 0 && p.alive) startReload(); }, 180);
}
function startReload() {
  const p = player; const w = WEAPONS[p.weapon];
  if (p.reloadT > 0 || p.switchT > 0 || p.mags[p.weapon] >= w.mag || !p.alive) return;
  p.reloadT = w.reload; p.reloadMax = w.reload; input.aimToggle = false; Snd.reload();
}
function switchWeapon(i) {
  const p = player; if (i === p.weapon || !p.alive) return;
  p.weapon = (i + WEAPONS.length) % WEAPONS.length; p.reloadT = 0; p.switchT = 0.38; p.fireCd = Math.max(p.fireCd, 0.1); input.aimToggle = false; p.bloom = 0;
  viewModels.forEach((m, k) => (m.visible = k === p.weapon)); Snd.swap();
}

// ================= Bot MI =================
const _aim = new THREE.Vector3();
function botEye(b, out) { return out.set(b.pos.x, b.pos.y + EYE, b.pos.z); }
function botSense(b, D) {
  let best = null, bestScore = 1e9;
  const ex = b.pos.x, ey = b.pos.y + EYE, ez = b.pos.z;
  for (const f of fighters) {
    if (f === b || !f.alive) continue;
    const dx = f.pos.x - ex, dz = f.pos.z - ez, dy = f.pos.y + 1.2 - ey; const dist = Math.hypot(dx, dy, dz);
    if (dist > D.detect) continue;
    const ang = Math.abs(angDiff(b.yaw, Math.atan2(-dx, -dz)));
    const known = f === b.target || f === b.lastAttacker;
    if (ang > D.fov && dist > 5 && !known) continue;
    if (!los(ex, ey, ez, f.pos.x, f.pos.y + 1.3, f.pos.z)) continue;
    let score = dist * (f.isPlayer ? 0.75 : 1) * (f === b.target ? 0.6 : 1);
    if (f.spawnProt > 0) score *= 4;
    if (score < bestScore) { bestScore = score; best = f; }
  }
  if (best && best !== b.target) { b.target = best; b.reactT = D.react * rand(0.75, 1.3); b.trackT = 0; }
  b.canSee = !!best;
  if (best) { b.lastKnown.copy(best.pos); b.lastKnownT = simTime; }
  if (!best && b.target && (!b.target.alive || simTime - b.lastKnownT > 6)) b.target = null;
}
function botChooseGoal(b) {
  let goal = null;
  if (b.target && b.target.alive && simTime - b.lastKnownT < 6) goal = nearestNode(b.lastKnown.x, b.lastKnown.y + 0.5, b.lastKnown.z);
  else if (Math.random() < 0.55) {
    const others = fighters.filter((f) => f !== b && f.alive);
    if (others.length) { const o = others[Math.floor(Math.random() * others.length)]; goal = nearestNode(o.pos.x + rand(-4, 4), o.pos.y + 0.5, o.pos.z + rand(-4, 4)); }
  }
  if (!goal) { const list = Math.random() < 0.35 ? NAV.upper : NAV.good; goal = list[Math.floor(Math.random() * list.length)]; }
  const s = nearestNode(b.pos.x, b.pos.y + 0.3, b.pos.z);
  b.path = astar(s, goal); b.pathI = b.path && b.path.length > 1 ? 1 : 0; b.repathT = rand(3.5, 7);
}
function probeFree(b, dx, dz, dist) {
  const x = b.pos.x + dx * dist, z = b.pos.z + dz * dist;
  if (!bodyFree(x, b.pos.y + STEP + 0.02, z, R, H - STEP)) return false;
  const g = groundAt(x, z, b.pos.y + STEP, 0.05);
  return b.pos.y - g < 1.2; // ne essen le nagyot
}
function updateBot(b, dt) {
  if (!b.alive) {
    b.respawnT -= dt;
    if (b.respawnT <= 0 && !(match.over && mode !== 'menu')) respawn(b);
    return;
  }
  const D = DIFFS[match.diff];
  b.spawnProt = Math.max(0, b.spawnProt - dt); b.hurtT += dt; b.flashT -= dt;
  if (b.hurtT > 5) b.hp = Math.min(MAX_HP, b.hp + 15 * dt);
  b.thinkT -= dt;
  if (b.thinkT <= 0) { b.thinkT = rand(0.1, 0.2); botSense(b, D); }
  const tgt = b.target && b.target.alive ? b.target : null;
  let wx = 0, wz = 0, speed = BOT_SPEED;
  const engaged = tgt && b.canSee;
  // ---- útvonal ----
  b.repathT -= dt;
  if (!b.path || b.pathI >= b.path.length || b.repathT <= 0) botChooseGoal(b);
  let pathDX = 0, pathDZ = 0;
  if (b.path && b.pathI < b.path.length) {
    const n = NAV.nodes[b.path[b.pathI]];
    const dx = n.x - b.pos.x, dz = n.z - b.pos.z; const d = Math.hypot(dx, dz);
    if ((d < 0.6 && Math.abs(n.y - b.pos.y) < 1.4) || (d < 1.4 && b.pathI < b.path.length - 1 && Math.abs(n.y - b.pos.y) < 0.3)) b.pathI++;
    if (d > 1e-3) { pathDX = dx / d; pathDZ = dz / d; }
  }
  if (engaged) {
    const dx = tgt.pos.x - b.pos.x, dz = tgt.pos.z - b.pos.z; const dist = Math.hypot(dx, dz) || 1;
    const fx = dx / dist, fz = dz / dist;
    b.strafeT -= dt;
    if (b.strafeT <= 0) { b.strafeDir = Math.random() < 0.5 ? -1 : 1; b.strafeT = rand(0.5, 1.4); if (Math.random() < D.jumpy) b.wantJump = true; }
    let sx = -fz * b.strafeDir, sz = fx * b.strafeDir;
    if (!probeFree(b, sx, sz, 0.8)) { b.strafeDir *= -1; sx = -sx; sz = -sz; if (!probeFree(b, sx, sz, 0.8)) { sx = 0; sz = 0; } }
    if (dist > b.prefDist + 5) { wx = pathDX * 0.8 + sx * 0.5; wz = pathDZ * 0.8 + sz * 0.5; }
    else if (dist < b.prefDist - 5 && probeFree(b, -fx, -fz, 0.8)) { wx = -fx * 0.6 + sx; wz = -fz * 0.6 + sz; }
    else { wx = sx; wz = sz; }
    speed *= 0.85;
  } else {
    wx = pathDX; wz = pathDZ;
  }
  const wl = Math.hypot(wx, wz); if (wl > 1e-3) { wx /= wl; wz /= wl; }
  // gyorsítás
  const k = Math.min(1, (b.onGround ? 10 : 2.5) * dt);
  b.vel.x += (wx * speed - b.vel.x) * k; b.vel.z += (wz * speed - b.vel.z) * k;
  // beragadás
  b.stuckT += dt;
  if (b.stuckT > 0.8) {
    const moved = Math.hypot(b.pos.x - b.lastPos.x, b.pos.z - b.lastPos.z);
    if (moved < 0.6 && wl > 0.1) { b.wantJump = true; b.stuckCount = (b.stuckCount || 0) + 1; if (b.stuckCount > 2) { b.path = null; b.stuckCount = 0; } }
    else b.stuckCount = 0;
    b.lastPos.copy(b.pos); b.stuckT = 0;
  }
  if (b.wantJump && b.onGround) { b.vel.y = JUMP_V; b.onGround = false; b.jumped = true; }
  b.wantJump = false;
  b.blocked = false;
  moveFighter(b, dt);
  // ---- célzás ----
  if (engaged) {
    b.errTimer -= dt;
    const dist = b.pos.distanceTo(tgt.pos);
    if (b.errTimer <= 0) {
      b.errTimer = rand(0.25, 0.5);
      const tSpeed = Math.hypot(tgt.vel.x, tgt.vel.z);
      const mag = D.aimErr * dist * (1 + tSpeed * 0.09) * Math.max(0.55, 1.5 - b.trackT * 0.45) * (tgt.onGround ? 1 : 1.4);
      b.errT.set(rand(-1, 1), rand(-0.8, 0.8), rand(-1, 1)).multiplyScalar(mag);
    }
    b.err.lerp(b.errT, Math.min(1, dt * 5));
    _aim.set(tgt.pos.x + b.err.x, tgt.pos.y + 1.15 + b.err.y, tgt.pos.z + b.err.z);
    const ex = b.pos.x, ey = b.pos.y + EYE, ez = b.pos.z;
    const ax = _aim.x - ex, ay = _aim.y - ey, az = _aim.z - ez;
    const dYaw = Math.atan2(-ax, -az), dPitch = Math.atan2(ay, Math.hypot(ax, az));
    b.yaw = approachAngle(b.yaw, dYaw, D.turn * dt); b.pitch = approachAngle(b.pitch, dPitch, D.turn * 0.7 * dt);
    b.reactT -= dt; b.trackT += dt;
    b.fireCd -= dt;
    if (b.reloadT > 0) { b.reloadT -= dt; if (b.reloadT <= 0) b.mag = 30; }
    else if (b.reactT <= 0 && Math.abs(angDiff(b.yaw, dYaw)) < 0.12 && tgt.spawnProt <= 0) {
      if (b.burstLeft <= 0) { b.burstPause -= dt; if (b.burstPause <= 0) { b.burstLeft = randi(D.burst[0], D.burst[1]); } }
      else if (b.fireCd <= 0) {
        botFire(b, D); b.burstLeft--; b.fireCd = D.rate;
        if (b.burstLeft <= 0) b.burstPause = rand(D.pause[0], D.pause[1]);
        if (b.mag <= 0) { b.reloadT = 1.8; b.burstLeft = 0; }
      }
    }
  } else {
    b.fireCd -= dt;
    if (b.reloadT > 0) { b.reloadT -= dt; if (b.reloadT <= 0) b.mag = 30; } else if (b.mag < 12) b.reloadT = 1.8;
    const hs = Math.hypot(b.vel.x, b.vel.z);
    let desired = b.yaw;
    if (tgt && simTime - b.lastKnownT < 4) { const dx = b.lastKnown.x - b.pos.x, dz = b.lastKnown.z - b.pos.z; desired = Math.atan2(-dx, -dz); }
    else if (hs > 0.5) desired = Math.atan2(-b.vel.x, -b.vel.z);
    b.yaw = approachAngle(b.yaw, desired, 4 * dt); b.pitch = approachAngle(b.pitch, 0, 2 * dt);
    b.burstLeft = 0;
  }
}
function botFire(b, D) {
  b.mag--;
  dirFromAngles(b.yaw, b.pitch, _d);
  const sp = 0.012; _d.x += rand(-sp, sp); _d.y += rand(-sp, sp); _d.z += rand(-sp, sp); _d.normalize();
  const ex = b.pos.x, ey = b.pos.y + EYE, ez = b.pos.z;
  const res = raycastShot(ex, ey, ez, _d.x, _d.y, _d.z, 120, b);
  // cső világpozíció
  _eul.set(b.pitch, b.yaw, 0); _tmp.set(0.09, -0.04, -0.9).applyEuler(_eul); _tmp.x += b.pos.x; _tmp.y += b.pos.y + 1.3; _tmp.z += b.pos.z;
  const hx = ex + _d.x * res.t, hy = ey + _d.y * res.t, hz = ez + _d.z * res.t;
  tracers.add(_tmp.x, _tmp.y, _tmp.z, hx, hy, hz, b.target === player ? 0xff8a6a : 0xffd9a0, 200, 3.5);
  sparks.spawn(_tmp.x, _tmp.y, _tmp.z, 0, 0, 0, 0.18, 0xffe08a, 0.05, 0, false);
  if (res.who) {
    const dist = res.t; let dmg = D.dmg * (res.head ? 1.5 : 1) * (dist > 40 ? 0.7 : 1);
    damage(res.who, dmg, b, res.head, 'Zivatar');
  } else if (res.map && Math.random() < 0.5) sparks.spawn(hx, hy, hz, rand(-2, 2), rand(0, 2), rand(-2, 2), 0.05, 0xfff0b0, 0.18, 0.6, false);
  if (mode === 'play') {
    const dx = b.pos.x - camera.position.x, dz = b.pos.z - camera.position.z; const dist = Math.hypot(dx, dz);
    const vol = clamp(1 - dist / 55, 0, 1) * 0.55;
    const rel = angDiff(player.yaw, Math.atan2(-dx, -dz));
    Snd.shot('rifle', vol, -Math.sin(rel) * 0.8);
  }
}

// ================= Újraéledés =================
function chooseSpawn(f) {
  const enemies = fighters.filter((o) => o !== f && o.alive);
  let best = null, bestScore = -1e9;
  for (const s of SPAWNS) {
    let minD = 1e9, seen = false;
    for (const e of enemies) {
      const d = Math.hypot(e.pos.x - s.x, e.pos.z - s.z); minD = Math.min(minD, d);
      if (d < 40 && !seen && los(e.pos.x, e.pos.y + EYE, e.pos.z, s.x, s.y + 1.4, s.z)) seen = true;
    }
    const score = Math.min(minD, 30) - (seen ? 18 : 0) + rand(0, 8);
    if (score > bestScore && bodyFree(s.x, s.y + 0.01, s.z)) { bestScore = score; best = s; }
  }
  return best || SPAWNS[0];
}
function respawn(f) {
  const s = chooseSpawn(f);
  f.pos.set(s.x, s.y, s.z); f.vel.set(0, 0, 0); f.hp = MAX_HP; f.alive = true; f.spawnProt = SPAWN_PROT; f.hurtT = 99; f.viewY = s.y;
  // a legnyitottabb irányba nézzen (a közép felé hajolva)
  const toC = Math.atan2(s.x, s.z); let bestYaw = toC, bestD = -1;
  for (let i = 0; i < 16; i++) {
    const yw = toC + (i / 16) * TAU; const dx = -Math.sin(yw), dz = -Math.cos(yw);
    let d = raycastMap(s.x, s.y + EYE, s.z, dx, 0, dz, 40); if (d < 0) d = 40;
    d -= Math.abs(angDiff(yw, toC)) * 3;
    if (d > bestD) { bestD = d; bestYaw = yw; }
  }
  f.yaw = bestYaw; f.pitch = 0; f.onGround = true;
  if (f.isPlayer) {
    f.mags = WEAPONS.map((w) => w.mag); f.reloadT = 0; f.switchT = 0.3; f.fireCd = 0.2; f.adsT = 0; f.bloom = 0; f.recoilAcc = 0; f.killer = null;
    hud.center.innerHTML = ''; if (mode === 'play') Snd.spawn();
  } else {
    f.group.visible = true; f.target = null; f.canSee = false; f.path = null; f.mag = 30; f.reloadT = 0; f.burstLeft = 0; f.lastAttacker = null; f.lastPos.copy(f.pos); f.prefDist = rand(8, 18);
  }
}

// ================= Játékos frissítés =================
let hurtFlash = 0;
function getMove() {
  let x = input.joyX, y = input.joyY, sprint = input.joySprint;
  const k = input.keys;
  if (k.KeyW || k.ArrowUp) y -= 1; if (k.KeyS || k.ArrowDown) y += 1; if (k.KeyA || k.ArrowLeft) x -= 1; if (k.KeyD || k.ArrowRight) x += 1;
  if (k.ShiftLeft || k.ShiftRight) sprint = true;
  const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; }
  return { x, y, sprint: sprint && y < -0.5 };
}
function updatePlayer(dt) {
  const p = player;
  if (!p.alive) {
    p.deathT += dt; p.respawnT -= dt;
    hud.center.innerHTML = `Kiestél!<small>${p.killer ? 'Kiütött: ' + esc(p.killer.name) + ' · ' : ''}újraéledés ${Math.max(1, Math.ceil(p.respawnT))} mp múlva</small>`;
    if (p.respawnT <= 0 && !match.over) respawn(p);
    return;
  }
  p.spawnProt = Math.max(0, p.spawnProt - dt); p.hurtT += dt;
  if (p.hurtT > 5 && p.hp < MAX_HP) p.hp = Math.min(MAX_HP, p.hp + 20 * dt);
  const w = WEAPONS[p.weapon];
  // célzás
  const aiming = wantAim() && p.reloadT <= 0 && p.switchT <= 0;
  p.adsT = clamp(p.adsT + (aiming ? 1 : -1) * dt * (w.scope ? 6 : 9), 0, 1);
  // mozgás
  const mv = getMove();
  const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw), rx = Math.cos(p.yaw), rz = -Math.sin(p.yaw);
  let wx = fx * -mv.y + rx * mv.x, wz = fz * -mv.y + rz * mv.x;
  const ml = Math.hypot(wx, wz); if (ml > 1) { wx /= ml; wz /= ml; }
  const speed = (mv.sprint && p.adsT < 0.3 ? SPRINT : WALK) * (1 - p.adsT * 0.35);
  const k = Math.min(1, (p.onGround ? 14 : 3) * dt);
  p.vel.x += (wx * speed - p.vel.x) * k; p.vel.z += (wz * speed - p.vel.z) * k;
  if (input.jumpQ || input.keys.Space) {
    if (p.onGround) { p.vel.y = JUMP_V; p.onGround = false; p.jumped = true; Snd.jump(); }
    input.jumpQ = false;
  }
  const wasAir = !p.onGround, vy = p.vel.y;
  moveFighter(p, dt);
  if (wasAir && p.onGround && vy < -9) Snd.land();
  // nézet magasság simítás (lépcső)
  if (p.pos.y > p.viewY) p.viewY = Math.min(p.pos.y, p.viewY + Math.max(0.5, p.pos.y - p.viewY) * 14 * dt); else p.viewY = p.pos.y;
  if (p.onGround) p.bob += Math.hypot(p.vel.x, p.vel.z) * dt * 1.7;
  // fegyver időzítők
  p.fireCd -= dt; p.bloom = Math.max(0, p.bloom - dt * 0.08);
  if (p.switchT > 0) p.switchT -= dt;
  if (p.reloadT > 0) { p.reloadT -= dt; if (p.reloadT <= 0) { p.mags[p.weapon] = w.mag; Snd.reloadEnd(); } }
  if (p.recoilAcc > 0) { const r = Math.min(p.recoilAcc, (p.recoilAcc * 7 + 0.01) * dt * (wantFire() && w.id === 'rifle' ? 0.6 : 1)); p.pitch -= r; p.recoilAcc -= r; }
  if (wantFire()) {
    if (p.mags[p.weapon] <= 0 && p.reloadT <= 0 && p.switchT <= 0 && p.fireCd <= 0) { Snd.empty(); p.fireCd = 0.25; startReload(); }
    else playerFire();
  }
  aimAssist(dt, ml > 0.1);
}
function aimAssist(dt, moving) {
  if (!touchMode || !settings.aimAssist) return;
  if (!(moving || wantFire() || input.lookActive)) return;
  const p = player; const ex = p.pos.x, ey = p.viewY + EYE, ez = p.pos.z;
  let best = null, bestA = 0.085 + 0.03 * p.adsT;
  for (const b of bots) {
    if (!b.alive || b.spawnProt > 0) continue;
    const dx = b.pos.x - ex, dy = b.pos.y + 1.15 - ey, dz = b.pos.z - ez; const dist = Math.hypot(dx, dy, dz); if (dist > 60) continue;
    const yawT = Math.atan2(-dx, -dz), pitT = Math.atan2(dy, Math.hypot(dx, dz));
    const a = Math.hypot(angDiff(p.yaw, yawT), pitT - p.pitch);
    if (a < bestA && los(ex, ey, ez, b.pos.x, b.pos.y + 1.2, b.pos.z)) { bestA = a; best = { yawT, pitT }; }
  }
  if (!best) return;
  const strength = (wantFire() ? 2.2 : 1.1) * dt;
  p.yaw += angDiff(p.yaw, best.yawT) * Math.min(1, strength * 2.5);
  p.pitch += (best.pitT - p.pitch) * Math.min(1, strength * 1.5);
}
function lookBy(dx, dy, sens) {
  const p = player; if (!p.alive || mode !== 'play') return;
  const zoom = camera.fov / baseVFov();
  p.yaw -= dx * sens * zoom; p.pitch = clamp(p.pitch - dy * sens * zoom, -1.5, 1.5);
}

// ================= Meccs vezérlés =================
function resetFighters() {
  for (const f of fighters) { f.kills = 0; f.deaths = 0; f.streak = 0; f.bestStreak = 0; f.alive = false; }
  for (const b of bots) { b.group.visible = false; }
}
function startMatch() {
  Snd.init();
  match.diff = settings.difficulty; match.time = MATCH_TIME; match.over = false; match.endT = 0; match.reason = ''; match.shots = 0; match.hits = 0; match.heads = 0; match.dmg = 0; match.kills = 0;
  resetFighters(); debris.clear(); sparks.clear(); tracers.clear(); hud.feed.innerHTML = ''; hud.center.innerHTML = '';
  player.inGame = true; player.weapon = 0; viewModels.forEach((m, k) => (m.visible = k === 0)); player.lastKillT = -9; player.multi = 0;
  respawn(player); player.spawnProt = 0.5;
  bots.forEach((b, i) => { respawn(b); b.spawnProt = 0; b.thinkT = 0.5 + i * 0.05; });
  hurtFlash = 0; input.aimToggle = false; input.fireHeld = 0; input.mouseFire = false;
  setMode('play');
  lockPointer();
}
function endMatch(reason, winner) {
  if (match.over) return;
  match.over = true; match.reason = reason; match.winner = winner || null; match.endT = 0;
  setMode('ending');
}
function ranking() { return fighters.slice().sort((a, b) => b.kills - a.kills || a.deaths - b.deaths || (a.isPlayer ? -1 : 1)); }
function showEnd() {
  setMode('end');
  const rk = ranking(); const rank = rk.indexOf(player) + 1;
  const win = rank === 1;
  $('end-title').textContent = win ? 'Győzelem!' : `${rank}. hely`;
  const w = rk[0];
  $('end-sub').textContent = match.reason === 'time' ? `Lejárt az idő. ${win ? 'Te szerezted a legtöbb kiütést!' : w.name + ' nyert ' + w.kills + ' kiütéssel.'}` : (win ? `Elsőként érted el a ${KILL_GOAL} kiütést! (${DIFFS[match.diff].name})` : `${w.name} érte el elsőként a ${KILL_GOAL} kiütést.`);
  const acc = match.shots ? Math.round((match.hits / match.shots) * 100) : 0;
  const kd = player.deaths ? (player.kills / player.deaths).toFixed(2) : player.kills.toFixed(2);
  const st = [['Kiütés', player.kills], ['Kiesés', player.deaths], ['K/D', kd], ['Pontosság', acc + '%'], ['Fejlövés', match.heads], ['Sorozat', player.bestStreak]];
  $('end-stats').innerHTML = st.map(([a, b]) => `<div class="stat"><small>${a}</small><b>${b}</b></div>`).join('');
  $('end-body').innerHTML = boardRows(rk);
  records.matches++; if (win) records.wins[match.diff]++; records.bestKills = Math.max(records.bestKills, player.kills); save('records', records);
  renderBest();
}
function boardRows(rk) { return rk.map((f, i) => `<tr class="${f.isPlayer ? 'me' : ''}"><td>${i + 1}</td><td class="l"><span class="dot" style="background:${f.css}"></span>${esc(f.name)}</td><td>${f.kills}</td><td>${f.deaths}</td></tr>`).join(''); }
let boardOpen = false, boardT = 0;
function setBoard(open) { boardOpen = open; hud.board.hidden = !open; if (open) refreshBoard(); }
function refreshBoard() { hud.boardBody.innerHTML = boardRows(ranking()); hud.boardInfo.textContent = `${DIFFS[match.diff].name} · cél: ${KILL_GOAL} kiütés`; }

// ================= Módok, overlay-ek =================
const overlays = ['ov-menu', 'ov-settings', 'ov-help', 'ov-pause', 'ov-end'];
let settingsReturn = 'ov-menu';
function showOverlay(id) { for (const o of overlays) $(o).hidden = o !== id; }
function setMode(m) {
  mode = m;
  const inGame = m === 'play' || m === 'ending';
  hud.root.hidden = !(inGame || m === 'paused');
  $('touch').hidden = !(touchMode && m === 'play');
  if (m === 'menu') { showOverlay('ov-menu'); player.inGame = false; player.alive = false; setBoard(false); unlockPointer(); attractReset(); }
  else if (m === 'paused') { showOverlay('ov-pause'); setBoard(false); releaseTouches(); }
  else if (m === 'end') { showOverlay('ov-end'); setBoard(false); unlockPointer(); releaseTouches(); }
  else showOverlay(null);
  if (m !== 'play') { input.fireHeld = 0; input.mouseFire = false; input.aimHeld = false; }
  updateRotateHint();
}
function pauseGame() { if (mode !== 'play') return; setMode('paused'); unlockPointer(); }
function resumeGame() { if (mode !== 'paused') return; setMode('play'); lockPointer(); }
function attractReset() {
  match.over = false; match.diff = 1;
  for (const b of bots) if (!b.alive) { respawn(b); b.spawnProt = 0; }
}

// ================= Pointer lock (asztali) =================
let lockWanted = false;
function lockPointer() {
  if (touchMode || !canvas.requestPointerLock) return;
  lockWanted = true;
  try { const r = canvas.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch (e) { /* nem támogatott */ }
}
function unlockPointer() { lockWanted = false; if (document.pointerLockElement) document.exitPointerLock(); }
document.addEventListener('pointerlockchange', () => {
  if (!document.pointerLockElement && mode === 'play' && !touchMode && lockWanted) pauseGame();
});

// ================= Érintés kezelés =================
const touchEl = $('touch'), layer = $('touch-layer'), joy = $('joy'), knob = $('joy-knob');
const T = { joyId: null, jx: 0, jy: 0, lookId: null, lx: 0, ly: 0, btnLook: new Map() };
function joyRadius() { return joy.offsetWidth * 0.5 || 64; }
function setTouchMode(on) {
  if (touchMode === on) return; touchMode = on;
  $('touch').hidden = !(touchMode && mode === 'play');
  if (on) unlockPointer();
}
layer.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'mouse') { onMouseDown(e); return; }
  setTouchMode(true); Snd.init();
  e.preventDefault();
  if (mode !== 'play') return;
  const W = window.innerWidth;
  if (e.clientX < W * 0.42 && T.joyId === null) {
    T.joyId = e.pointerId;
    const rect = joy.getBoundingClientRect(); const r = rect.width / 2;
    let cx = rect.left + r, cy = rect.top + r;
    if (Math.hypot(e.clientX - cx, e.clientY - cy) > r * 1.1) {
      // lebegő joystick: az ujj helyére ugrik
      cx = clamp(e.clientX, r + 6, W * 0.5); cy = clamp(e.clientY, r + 60, window.innerHeight - r - 6);
      joy.style.left = (cx - r) + 'px'; joy.style.top = (cy - r) + 'px'; joy.style.bottom = 'auto';
    }
    T.jx = cx; T.jy = cy; joy.classList.add('active'); updateJoy(e.clientX, e.clientY);
  } else if (T.lookId === null) {
    T.lookId = e.pointerId; T.lx = e.clientX; T.ly = e.clientY; input.lookActive = true;
  }
  try { layer.setPointerCapture(e.pointerId); } catch (err) { /* */ }
}, { passive: false });
layer.addEventListener('pointermove', (e) => {
  if (e.pointerType === 'mouse') return;
  if (e.pointerId === T.joyId) updateJoy(e.clientX, e.clientY);
  else if (e.pointerId === T.lookId) { lookBy(e.clientX - T.lx, e.clientY - T.ly, 0.0052 * settings.touchSens); T.lx = e.clientX; T.ly = e.clientY; }
}, { passive: false });
function endPointer(e) {
  if (e.pointerType === 'mouse') { onMouseUp(e); return; }
  if (e.pointerId === T.joyId) resetJoy();
  if (e.pointerId === T.lookId) { T.lookId = null; input.lookActive = false; }
}
layer.addEventListener('pointerup', endPointer); layer.addEventListener('pointercancel', endPointer);
function updateJoy(x, y) {
  const r = joyRadius() * 0.78; let dx = x - T.jx, dy = y - T.jy; const l = Math.hypot(dx, dy);
  const cl = Math.min(l, r); const nx = l > 0 ? dx / l : 0, ny = l > 0 ? dy / l : 0;
  knob.style.transform = `translate(${nx * cl}px, ${ny * cl}px)`;
  let mx = (nx * cl) / r, my = (ny * cl) / r; const m = Math.hypot(mx, my);
  if (m < 0.12) { mx = 0; my = 0; }
  input.joyX = mx; input.joyY = my; input.joySprint = l > r * 1.05 && my < -0.7;
  joy.classList.toggle('sprint', input.joySprint);
}
function resetJoy() {
  T.joyId = null; input.joyX = 0; input.joyY = 0; input.joySprint = false; knob.style.transform = ''; joy.classList.remove('active', 'sprint');
  joy.style.left = ''; joy.style.top = ''; joy.style.bottom = '';
}
function releaseTouches() {
  resetJoy(); T.lookId = null; input.lookActive = false; input.fireHeld = 0; T.btnLook.clear();
  document.querySelectorAll('.tbtn.on').forEach((b) => b.classList.remove('on'));
}
function bindBtn(id, down, up, dragLook) {
  const el = $(id);
  el.addEventListener('pointerdown', (e) => {
    e.preventDefault(); e.stopPropagation(); Snd.init();
    if (e.pointerType !== 'mouse') setTouchMode(true);
    try { el.setPointerCapture(e.pointerId); } catch (err) { /* */ }
    el.classList.add('on'); if (dragLook) T.btnLook.set(e.pointerId, { x: e.clientX, y: e.clientY });
    down && down(e);
  }, { passive: false });
  const end = (e) => { if (!el.classList.contains('on')) return; el.classList.remove('on'); T.btnLook.delete(e.pointerId); up && up(e); };
  el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
  if (dragLook) el.addEventListener('pointermove', (e) => {
    const s = T.btnLook.get(e.pointerId); if (!s) return;
    lookBy(e.clientX - s.x, e.clientY - s.y, 0.0052 * settings.touchSens); s.x = e.clientX; s.y = e.clientY;
  });
}
bindBtn('b-fire', () => { input.fireHeld++; }, () => { input.fireHeld = Math.max(0, input.fireHeld - 1); }, true);
bindBtn('b-fire2', () => { input.fireHeld++; }, () => { input.fireHeld = Math.max(0, input.fireHeld - 1); }, false);
bindBtn('b-jump', () => { input.jumpQ = true; }, null, true);
bindBtn('b-reload', () => startReload(), null, false);
bindBtn('b-scope', () => { input.aimToggle = !input.aimToggle; }, null, false);
bindBtn('b-switch', () => switchWeapon(player.weapon + 1), null, false);
// iOS: ne legyen nagyítás/görgetés játék közben
document.addEventListener('touchmove', (e) => { if (mode === 'play' || mode === 'ending') e.preventDefault(); }, { passive: false });
document.addEventListener('gesturestart', (e) => e.preventDefault());
document.addEventListener('dblclick', (e) => e.preventDefault());
document.addEventListener('touchend', () => Snd.init(), { passive: true });
document.addEventListener('click', () => Snd.init());

// ================= Egér + billentyűzet =================
let dragMouse = null, noLock = !canvas.requestPointerLock;
document.addEventListener('pointerlockerror', () => { noLock = true; });
function onMouseDown(e) {
  setTouchMode(false); Snd.init();
  if (mode !== 'play') return;
  if (!document.pointerLockElement) {
    if (!noLock) { lockPointer(); return; }
    dragMouse = { x: e.clientX, y: e.clientY };
  }
  if (e.button === 0) input.mouseFire = true;
  if (e.button === 2) input.aimHeld = true;
}
function onMouseMoveDrag(e) {
  if (document.pointerLockElement || !dragMouse) return;
  lookBy(e.clientX - dragMouse.x, e.clientY - dragMouse.y, 0.0035 * settings.mouseSens); dragMouse.x = e.clientX; dragMouse.y = e.clientY;
}
function onMouseUp(e) { if (e.button === 0) input.mouseFire = false; if (e.button === 2) input.aimHeld = false; dragMouse = null; }
document.addEventListener('mousemove', (e) => { if (document.pointerLockElement === canvas) lookBy(e.movementX, e.movementY, 0.0022 * settings.mouseSens); else onMouseMoveDrag(e); });
document.addEventListener('mouseup', onMouseUp);
document.addEventListener('contextmenu', (e) => { if (mode === 'play') e.preventDefault(); });
document.addEventListener('wheel', (e) => { if (mode === 'play') switchWeapon(player.weapon + (e.deltaY > 0 ? 1 : -1)); }, { passive: true });
window.addEventListener('keydown', (e) => {
  if (e.target && e.target.tagName === 'INPUT') return;
  input.keys[e.code] = true;
  if (mode === 'play') {
    if (e.code === 'KeyR') startReload();
    else if (e.code === 'Digit1') switchWeapon(0); else if (e.code === 'Digit2') switchWeapon(1); else if (e.code === 'Digit3') switchWeapon(2);
    else if (e.code === 'KeyQ') switchWeapon(player.weapon + 1);
    else if (e.code === 'Tab') { e.preventDefault(); setBoard(true); }
    else if (e.code === 'Escape' || e.code === 'KeyP') pauseGame();
    if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
    if (e.code === 'Space') input.jumpQ = true;
  } else if (mode === 'paused' && (e.code === 'Escape' || e.code === 'KeyP')) resumeGame();
});
window.addEventListener('keyup', (e) => { input.keys[e.code] = false; if (e.code === 'Tab') setBoard(false); });
window.addEventListener('blur', () => { input.keys = Object.create(null); input.mouseFire = false; });
document.addEventListener('visibilitychange', () => { if (document.hidden) pauseGame(); });

// ================= UI gombok =================
$('btn-pause').addEventListener('click', pauseGame);
$('score-chip').addEventListener('click', () => setBoard(!boardOpen));
$('m-play').addEventListener('click', () => startMatch());
$('m-settings').addEventListener('click', () => { settingsReturn = 'ov-menu'; showOverlay('ov-settings'); });
$('m-help').addEventListener('click', () => showOverlay('ov-help'));
$('help-close').addEventListener('click', () => showOverlay('ov-menu'));
$('set-close').addEventListener('click', () => showOverlay(settingsReturn));
$('p-resume').addEventListener('click', resumeGame);
$('p-settings').addEventListener('click', () => { settingsReturn = 'ov-pause'; showOverlay('ov-settings'); });
$('p-restart').addEventListener('click', () => startMatch());
$('p-menu').addEventListener('click', () => setMode('menu'));
$('e-again').addEventListener('click', () => startMatch());
$('e-menu').addEventListener('click', () => setMode('menu'));
$('rh-close').addEventListener('click', () => { rotateDismissed = true; updateRotateHint(); });
canvas.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse') onMouseDown(e); });

function segInit(id, key, cast) {
  const seg = $(id); const btns = [...seg.querySelectorAll('button')];
  const sync = () => btns.forEach((b) => b.classList.toggle('sel', String(settings[key]) === b.dataset.v));
  btns.forEach((b) => b.addEventListener('click', () => { settings[key] = cast(b.dataset.v); save('settings', settings); sync(); applySettings(); }));
  sync();
}
segInit('seg-diff', 'difficulty', Number);
segInit('seg-quality', 'quality', String);
function sliderInit(key, fmt) {
  const el = $('s-' + key), v = $('v-' + key);
  el.value = settings[key]; v.textContent = fmt(settings[key]);
  el.addEventListener('input', () => { settings[key] = Number(el.value); v.textContent = fmt(settings[key]); applySettings(); });
  el.addEventListener('change', () => save('settings', settings));
}
sliderInit('touchSens', (x) => x.toFixed(2) + '×'); sliderInit('mouseSens', (x) => x.toFixed(2) + '×'); sliderInit('fov', (x) => x + '°'); sliderInit('btnScale', (x) => Math.round(x * 100) + '%');
function toggleInit(key) {
  const el = $('s-' + key); const sync = () => { el.classList.toggle('on', !!settings[key]); el.setAttribute('aria-checked', settings[key] ? 'true' : 'false'); };
  el.addEventListener('click', () => { settings[key] = !settings[key]; save('settings', settings); sync(); Snd.init(); });
  sync();
}
toggleInit('aimAssist'); toggleInit('sound');
function applySettings() {
  document.documentElement.style.setProperty('--bs', settings.btnScale);
  const pr = Math.min(window.devicePixelRatio || 1, dprCap());
  if (pr !== pixelRatio) { pixelRatio = pr; renderer.setPixelRatio(pixelRatio); resize(); }
  resize();
}
function renderBest() {
  const w = records.wins;
  $('best').innerHTML = records.matches ? `Győzelmek: Könnyű <b>${w[0]}</b> · Közepes <b>${w[1]}</b> · Nehéz <b>${w[2]}</b><br>Legtöbb kiütés egy meccsen: <b>${records.bestKills}</b>` : (IS_TOUCH ? 'Bal oldalt mozogsz, jobb oldalt célzol – sok sikert!' : 'Kattints a játéktérre: W A S D + egér, bal klikk a lövés.');
}
let rotateDismissed = false, rotateTO = 0;
function updateRotateHint() {
  const portrait = window.innerHeight > window.innerWidth;
  $('rotate-hint').hidden = !(IS_TOUCH && portrait && !rotateDismissed && mode === 'play');
  if (IS_TOUCH && portrait && mode === 'play' && !rotateDismissed && !rotateTO) rotateTO = setTimeout(() => { rotateDismissed = true; rotateTO = 0; updateRotateHint(); }, 9000);
}

// ================= Méretezés =================
function baseVFov() {
  const aspect = camera.aspect || 1;
  const v = 2 * Math.atan(Math.tan((settings.fov * Math.PI) / 360) / aspect) * (180 / Math.PI);
  return clamp(v, 45, 80);
}
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h; fpCam.aspect = w / h;
  fpCam.fov = clamp(baseVFov() * 0.95, 45, 70);
  camera.updateProjectionMatrix(); fpCam.updateProjectionMatrix();
  updateRotateHint();
}
window.addEventListener('resize', resize);
window.addEventListener('orientationchange', () => setTimeout(resize, 250));

// ================= Fő frissítés =================
function update(dt) {
  simTime += dt;
  if (mode === 'play') {
    match.time -= dt;
    if (match.time <= 0) { match.time = 0; endMatch('time'); }
    updatePlayer(dt);
  } else if (mode === 'ending') {
    if (player.alive) { player.vel.x *= 0.9; player.vel.z *= 0.9; moveFighter(player, dt); }
  }
  if (mode === 'play' || mode === 'ending' || mode === 'menu') {
    for (const b of bots) updateBot(b, dt);
    separateFighters();
  }
}

// ================= Látvány frissítés =================
const _proj = new THREE.Vector3();
let lastHudT = 0, menuAngle = 0;
function updateVisuals(dt, now) {
  // kamera
  const p = player;
  if (mode === 'menu') {
    menuAngle += dt * 0.05;
    camera.position.set(Math.cos(menuAngle) * 36, 15, Math.sin(menuAngle) * 36);
    camera.lookAt(0, 2, 0);
    if (camera.fov !== 55) { camera.fov = 55; camera.updateProjectionMatrix(); }
  } else if (p.inGame) {
    if (p.alive || mode === 'paused') {
      const bobY = Math.sin(p.bob * 2) * 0.035 * (1 - p.adsT), bobX = Math.cos(p.bob) * 0.02 * (1 - p.adsT);
      camera.position.set(p.pos.x + Math.cos(p.yaw) * bobX, p.viewY + EYE + bobY, p.pos.z - Math.sin(p.yaw) * bobX);
      camera.rotation.set(p.pitch, p.yaw, 0);
    } else {
      const k = Math.min(1, p.deathT * 1.5);
      camera.position.set(p.pos.x, p.pos.y + lerp(EYE, 3.2, k), p.pos.z);
      if (p.killer && p.killer.alive) {
        _tmp.set(p.killer.pos.x, p.killer.pos.y + 1.2, p.killer.pos.z);
        const q0 = camera.quaternion.clone(); camera.lookAt(_tmp); const q1 = camera.quaternion.clone(); camera.quaternion.copy(q0).slerp(q1, Math.min(1, dt * 4));
      }
    }
    const w = WEAPONS[p.weapon];
    const fov = lerp(baseVFov(), baseVFov() * w.adsFov, p.adsT * p.adsT);
    if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }
  }
  skyMesh.position.copy(camera.position);
  // botok
  for (const b of bots) {
    if (!b.alive) continue;
    b.group.position.copy(b.pos); b.group.rotation.y = b.yaw; b.arms.rotation.x = b.pitch;
    const hs = Math.hypot(b.vel.x, b.vel.z);
    if (b.onGround) b.walkPhase += hs * dt * 2.2;
    const sw = Math.sin(b.walkPhase) * Math.min(1, hs / 3) * 0.7;
    b.legL.rotation.x = sw; b.legR.rotation.x = -sw;
    const blink = b.spawnProt > 0 && Math.floor(simTime * 10) % 2 === 0;
    b.group.visible = !blink;
    b.mat.emissive.setHex(b.flashT > 0 ? 0xff2020 : 0x000000);
  }
  debris.update(dt); sparks.update(dt); tracers.update(dt);
  // nézetmodell
  const inPlay = p.inGame && p.alive && (mode === 'play' || mode === 'paused' || mode === 'ending');
  const w = WEAPONS[p.weapon];
  const scoped = w.scope && p.adsT > 0.85 && inPlay;
  vmRoot.visible = inPlay && !scoped;
  if (vmRoot.visible) {
    const ads = p.adsT; const target = VM_HIP.clone().lerp(VM_ADS[p.weapon], ads * ads);
    const hs = Math.hypot(p.vel.x, p.vel.z) / WALK;
    const bx = Math.cos(p.bob) * 0.012 * hs * (1 - ads * 0.8), by = Math.abs(Math.sin(p.bob)) * 0.014 * hs * (1 - ads * 0.8);
    vm.kick = Math.max(0, vm.kick - dt * 9);
    let dip = 0, rotX = 0;
    if (p.reloadT > 0) { const t = 1 - p.reloadT / p.reloadMax; const s = Math.sin(Math.min(1, t) * Math.PI); dip = s * 0.12; rotX = -s * 0.6; }
    if (p.switchT > 0) { const s = p.switchT / 0.38; dip = Math.max(dip, s * 0.25); rotX = Math.min(rotX, -s * 0.8); }
    vmRoot.position.set(target.x + bx, target.y - by - dip + (p.onGround ? 0 : 0.015), target.z + vm.kick * (w.id === 'rifle' ? 0.022 : 0.05));
    vmRoot.rotation.set(rotX + vm.kick * (w.id === 'rifle' ? 0.04 : 0.15), lerp(0.04, 0, ads), 0);
    vm.flashT -= dt;
    const mdl = viewModels[p.weapon];
    muzzleFlash.visible = vm.flashT > 0;
    if (muzzleFlash.visible) { muzzleFlash.position.copy(mdl.userData.muzzle); muzzleFlash.rotation.z = Math.random() * TAU; const s = w.id === 'rifle' ? 1 : 1.6; muzzleFlash.scale.set(s, s, s); }
  }
  hud.scope.hidden = !scoped;
  // HUD
  if (hud.root.hidden) return;
  hurtFlash = Math.max(0, hurtFlash - dt * 1.4);
  const lowHp = p.alive && p.hp < 35 ? 0.35 + Math.sin(now / 180) * 0.1 : 0;
  hud.vignette.style.opacity = Math.max(hurtFlash, lowHp).toFixed(2);
  for (const d of ddPool) {
    if (d.t > 0) {
      d.t -= dt; const ang = angDiff(Math.atan2(-(d.x - p.pos.x), -(d.z - p.pos.z)), p.yaw);
      d.el.style.opacity = clamp(d.t, 0, 1).toFixed(2); d.el.style.transform = `rotate(${ang}rad)`;
    } else if (d.el.style.opacity !== '0') d.el.style.opacity = '0';
  }
  for (const d of dnPool) {
    if (d.t <= 0) { if (d.el.style.display !== 'none') d.el.style.display = 'none'; continue; }
    d.t -= dt; d.p.y += dt * 0.8;
    _proj.copy(d.p).project(camera);
    if (_proj.z > 1) { d.el.style.display = 'none'; continue; }
    const x = (_proj.x * 0.5 + 0.5) * window.innerWidth, y = (-_proj.y * 0.5 + 0.5) * window.innerHeight;
    d.el.style.display = ''; d.el.style.transform = `translate(${x}px, ${y}px) translate(-50%,-50%)`; d.el.style.opacity = Math.min(1, d.t * 3).toFixed(2);
  }
  // célkereszt
  const spread = p.alive ? weaponSpread(w) : 0;
  hud.cross.style.setProperty('--gap', (5 + spread * 420).toFixed(1) + 'px');
  hud.cross.classList.toggle('hide', scoped || !p.alive);
  // cél neve
  if (now - lastHudT > 90) {
    lastHudT = now;
    let tn = '';
    if (p.alive) {
      dirFromAngles(p.yaw, p.pitch, _d); const o = camera.position;
      const res = raycastShot(o.x, o.y, o.z, _d.x, _d.y, _d.z, 80, p);
      if (res.who) tn = res.who.name + '|' + Math.max(0, Math.round(res.who.hp));
      hud.cross.classList.toggle('enemy', !!res.who);
    }
    if (hudCache.tn !== tn) { hudCache.tn = tn; if (tn) { const [n, h] = tn.split('|'); hud.target.innerHTML = `${esc(n)}<span class="tb"><i style="width:${h}%"></i></span>`; } else hud.target.innerHTML = ''; }
    setText(hud.myKills, 'mk', String(p.kills));
    const t = Math.ceil(match.time); setText(hud.timer, 'tm', `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`);
    hud.timer.classList.toggle('low', match.time < 30);
    let lead = null; for (const f of fighters) if (f !== p && (!lead || f.kills > lead.kills)) lead = f;
    setText(hud.leadName, 'ln', lead ? lead.name : ''); setText(hud.leadKills, 'lk', String(lead ? lead.kills : 0));
    hud.leadName.style.color = lead ? lead.css : '';
    const hp = Math.max(0, Math.ceil(p.hp)); setText(hud.hpNum, 'hp', String(hp)); hud.hpFill.style.width = hp + '%'; hud.hpBox.classList.toggle('low', hp < 35);
    setText(hud.mag, 'mag', String(p.mags[p.weapon])); setText(hud.max, 'max', '/ ' + w.mag); setText(hud.wname, 'wn', w.name);
    hud.mag.classList.toggle('empty', p.mags[p.weapon] === 0);
    setText(hud.switchLabel, 'sw', String(((p.weapon + 1) % WEAPONS.length) + 1));
    $('b-scope').classList.toggle('on', input.aimToggle);
    if (boardOpen && now - boardT > 500) { boardT = now; refreshBoard(); }
  }
  hud.reload.hidden = !(p.reloadT > 0 && p.alive);
  if (p.reloadT > 0) hud.reloadFg.style.strokeDashoffset = (100.5 * (p.reloadT / p.reloadMax)).toFixed(1);
}

// ================= Fő ciklus =================
let last = performance.now(), fpsAcc = 0, fpsN = 0, fps = 60, slowT = 0;
function render() {
  renderer.info.reset();
  renderer.clear();
  renderer.render(scene, camera);
  if (vmRoot.visible) { renderer.clearDepth(); renderer.render(fpScene, fpCam); }
}
function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (dt <= 0) return;
  fpsAcc += dt; fpsN++;
  if (fpsAcc > 1) {
    fps = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0;
    // adaptív felbontás
    if (mode === 'play' && fps < 40 && pixelRatio > 1) { slowT++; if (slowT >= 3) { pixelRatio = Math.max(1, pixelRatio - 0.25); renderer.setPixelRatio(pixelRatio); resize(); slowT = 0; } } else slowT = 0;
  }
  let simDt = dt;
  if (mode === 'ending') { simDt = dt * 0.35; match.endT += dt; if (match.endT > 1.6) showEnd(); }
  if (mode === 'play' || mode === 'ending' || mode === 'menu') {
    const n = simDt > 1 / 45 ? 2 : 1;
    for (let i = 0; i < n; i++) update(simDt / n);
  }
  updateVisuals(dt, now);
  render();
}

// ================= Teszt-hook =================
window.__game = {
  get mode() { return mode; }, player, bots, fighters, match, NAV, boxes, walkable, groundAt, bodyFree, input, settings, WEAPONS, SPAWNS,
  get fps() { return fps; }, get simTime() { return simTime; },
  start(diff) { if (diff != null) settings.difficulty = diff; startMatch(); },
  step(sec, dt = 1 / 60) { const n = Math.round(sec / dt); for (let i = 0; i < n; i++) { if (mode === 'ending') { match.endT += dt; if (match.endT > 1.6) { showEnd(); break; } } update(dt); } updateVisuals(dt, performance.now()); },
  look: (dx, dy) => lookBy(dx, dy, 0.0052 * settings.touchSens),
  aimAt(f, head) { const o = { x: player.pos.x, y: player.viewY + EYE, z: player.pos.z }; const dx = f.pos.x - o.x, dy = f.pos.y + (head ? 1.62 : 1.0) - o.y, dz = f.pos.z - o.z; player.yaw = Math.atan2(-dx, -dz); player.pitch = Math.atan2(dy, Math.hypot(dx, dz)); },
  los: (a, b) => los(a.pos.x, a.pos.y + EYE, a.pos.z, b.pos.x, b.pos.y + 1.2, b.pos.z),
  switchWeapon, startReload, pause: pauseGame, resume: resumeGame, endMatch: (r) => endMatch(r || 'time'), toMenu: () => setMode('menu'),
  info() { return { mode, fps: Math.round(fps), pr: pixelRatio, calls: renderer.info.render.calls, tris: renderer.info.render.triangles, nav: NAV.nodes.length, navOk: NAV.good.length, navMs: NAV.ms, boxes: boxes.length }; },
};

// ================= Indítás =================
applySettings();
renderBest();
resize();
setMode('menu');
$('loading').remove();
requestAnimationFrame((t) => { last = t; frame(t); });
