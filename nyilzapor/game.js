// Nyílzápor — felülnézetes íjász-aréna.
// Mozogj a bal alsó körrel, célozz és lőj a jobb alsóval. Gyűjts kristályokat, lőj le másokat,
// lépj szintet és válassz fejlesztést. A bokrokban elbújhatsz.
//
// Módok:
//   • Egyedül — gépi íjászok ellen, minden a telefonodon fut.
//   • Közös játék — kóddal (../anaconda/net.js, AnaNet). Mindenki a saját íjászát szimulálja és küldi
//     (kb. 12×/mp); a gépi íjászokat a házigazda futtatja. A pálya és a kristályok egy közös "magból"
//     számolódnak. A lövéseket mindenki elküldi, mindenkinél repülnek; a találatról mindig az dönt,
//     akit eltaláltak (a gépiekről a házigazda) — a halálát az 'x' témán küldi el.
//     Ha a házigazda eltűnik, a legkisebb azonosítójú játékos veszi át a gépieket.
'use strict';

(() => {
  const TAU = Math.PI * 2;
  const HALF = 1700;            // az aréna fél szélessége (négyzet: -HALF..HALF)
  const ROCK_N = 34;
  const BUSH_N = 30;
  const ORB_N = 300;
  const DROP_MAX = 500;
  const DROP_TTL = 60000;
  const BOT_SOLO = 12;
  const AR = 20;                // íjász sugara
  const SPAWN_SAFE = 2200;
  const LAT = 0.1;
  const SEND_MS = 80;
  const BOT_SEND_MS = 100;
  const REC_KEEP = 1500;
  const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const NS = 'nyilzapor-q8w3/v1';
  const LS = 'nyz:';

  const PALETTE = [
    ['#F59E0B', '#78350F', '#FDE68A'],
    ['#3B82F6', '#1E3A8A', '#93C5FD'],
    ['#EC4899', '#831843', '#F9A8D4'],
    ['#22C55E', '#14532D', '#86EFAC'],
    ['#A855F7', '#4C1D95', '#D8B4FE'],
    ['#EF4444', '#7F1D1D', '#FCA5A5'],
    ['#06B6D4', '#164E63', '#67E8F9'],
    ['#F97316', '#7C2D12', '#FDBA74'],
    ['#84CC16', '#365314', '#BEF264'],
    ['#E4E4E7', '#3F3F46', '#FFFFFF'],
    ['#14B8A6', '#134E4A', '#5EEAD4'],
    ['#EAB308', '#713F12', '#FDE047'],
  ];
  const NAMES = ['Tegez Teri', 'Vessző Vili', 'Nyílhegy', 'Céllövő Cili', 'Húros Huba', 'Sólyomszem', 'Bagoly', 'Szélvész',
    'Tollas Tóni', 'Kökény', 'Csipke', 'Mókus', 'Zuzmó', 'Vadmacska', 'Erdei Emma', 'Bokor Béla', 'Gally Gergő', 'Tüske',
    'Szöcske', 'Fürge Feri', 'Csalán', 'Holló', 'Rigó Rita', 'Bátor Bence', 'Lomb', 'Mohás Marci', 'Íjas Imre', 'Pitypang'];

  const ICONS = {
    multi: '<path d="M5 19L12 4M5 19L19 9M5 19l14 3" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" fill="none"/><path d="M12 4l-3.5 2.2M12 4l.9 4M19 9l-4 .2M19 9l-1.8 3.6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    rate: '<path d="M13.5 2L4 14h7l-1.5 8L20 10h-7z" fill="currentColor"/>',
    pierce: '<circle cx="12" cy="12" r="5.5" stroke="currentColor" stroke-width="2.2" fill="none"/><path d="M2 12h19M17 8l4 4-4 4" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" fill="none"/>',
    bounce: '<path d="M3 5l9 13 9-13" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" fill="none"/><path d="M21 5l-4.2.6M21 5l-.4 4.2" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M6 20h12" stroke="currentColor" stroke-width="2" stroke-linecap="round" opacity=".5"/>',
    dmg: '<path d="M12 2l6 9-6 11-6-11z" fill="currentColor"/><path d="M12 6v12" stroke="#0F0F13" stroke-width="1.6" opacity=".5"/>',
    hp: '<path d="M12 21s-7.5-4.6-9.6-9.4C.8 7.8 3.4 4 7 4c2.2 0 3.7 1.3 5 3 1.3-1.7 2.8-3 5-3 3.6 0 6.2 3.8 4.6 7.6C19.5 16.4 12 21 12 21z" fill="currentColor"/>',
    regen: '<path d="M12 4v16M4 12h16" stroke="currentColor" stroke-width="3.4" stroke-linecap="round"/>',
    speed: '<path d="M4 6l6 6-6 6M12 6l6 6-6 6" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" fill="none"/>',
    range: '<circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="2" fill="none"/><circle cx="12" cy="12" r="4.5" stroke="currentColor" stroke-width="2" fill="none"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/>',
    side: '<path d="M12 12H2.5M12 12h9.5M6 8.5L2.5 12 6 15.5M18 8.5l3.5 3.5-3.5 3.5" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" fill="none"/><circle cx="12" cy="12" r="2.5" fill="currentColor"/>',
    back: '<path d="M21 12H4M8 7.5L3.5 12 8 16.5" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" fill="none"/>',
  };
  const UPS = [
    { k: 'multi', t: 'Több nyíl', d: '+1 nyíl legyezőben', max: 4, c: '#F59E0B' },
    { k: 'rate', t: 'Gyorsabb lövés', d: 'Gyorsabb felhúzás', max: 5, c: '#38BDF8' },
    { k: 'pierce', t: 'Átütő nyíl', d: '+1 célon átrepül', max: 3, c: '#A78BFA' },
    { k: 'bounce', t: 'Pattanó nyíl', d: 'Lepattan a sziklákról', max: 3, c: '#2DD4BF' },
    { k: 'dmg', t: 'Nagyobb sebzés', d: '+25% sebzés', max: 5, c: '#EF4444' },
    { k: 'hp', t: 'Több élet', d: '+25 max. élet', max: 5, c: '#22C55E' },
    { k: 'regen', t: 'Regeneráció', d: 'Folyamatos gyógyulás', max: 4, c: '#4ADE80' },
    { k: 'speed', t: 'Gyorsabb mozgás', d: '+10% sebesség', max: 4, c: '#FACC15' },
    { k: 'range', t: 'Messzebbre lő', d: '+15% lőtávolság', max: 3, c: '#F472B6' },
    { k: 'side', t: 'Oldalnyilak', d: 'Jobbra-balra is lő', max: 1, c: '#FB923C' },
    { k: 'back', t: 'Hátsó nyíl', d: 'Hátrafelé is lő', max: 1, c: '#94A3B8' },
  ];
  const UP_BY = Object.fromEntries(UPS.map((u) => [u.k, u]));

  const $ = (id) => document.getElementById(id);
  const cv = $('cv');
  const ctx = cv.getContext('2d');
  let W = 0, H = 0, DPR = 1;
  const safe = { t: 0, r: 0, b: 0, l: 0 };

  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = (arr) => arr[(Math.random() * arr.length) | 0];
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const wrap = (a) => { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; };
  const r1 = (v) => Math.round(v * 10) / 10;
  const r3 = (v) => Math.round(v * 1000) / 1000;
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const now = () => performance.now();
  let gt = 0;                   // játékidő (ms) — szünetben áll
  const gnow = () => gt;
  function hr(a, b, c, k) {
    let x = (a | 0) ^ Math.imul(b + 1, 0x9E3779B1) ^ Math.imul(c + 7, 0x85EBCA77) ^ Math.imul(k + 13, 0xC2B2AE3D);
    x = Math.imul(x ^ (x >>> 16), 0x45D9F3B);
    x = Math.imul(x ^ (x >>> 16), 0x45D9F3B);
    x ^= x >>> 16;
    return (x >>> 0) / 4294967296;
  }
  function mulberry(s) {
    return () => { s |= 0; s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  const strHash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
  function segD2(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1, dy = y2 - y1, l = dx * dx + dy * dy;
    let t = l ? ((px - x1) * dx + (py - y1) * dy) / l : 0;
    t = clamp(t, 0, 1);
    const ex = x1 + dx * t - px, ey = y1 + dy * t - py;
    return ex * ex + ey * ey;
  }

  const PID = (() => {
    let id = sessionStorage.getItem(LS + 'pid');
    if (!id) { id = 'p' + Math.random().toString(36).slice(2, 10); sessionStorage.setItem(LS + 'pid', id); }
    return id;
  })();

  /* ───── Pálya ───── */

  let seed = (Math.random() * 2 ** 31) | 0;
  let rocks = [], bushes = [];

  function genMap(s) {
    const rnd = mulberry(s ^ 0x5bd1e995);
    rocks = []; bushes = [];
    for (let t = 0; t < 600 && rocks.length < ROCK_N; t++) {
      const r = 42 + rnd() * 66;
      const x = (rnd() * 2 - 1) * (HALF - r - 60), y = (rnd() * 2 - 1) * (HALF - r - 60);
      if (Math.hypot(x, y) < 180) continue;
      if (rocks.some((o) => Math.hypot(o.x - x, o.y - y) < o.r + r + 110)) continue;
      const n = 11, pts = [];
      for (let i = 0; i < n; i++) { const a = i / n * TAU + rnd() * 0.25; const k = 0.9 + rnd() * 0.16; pts.push(Math.cos(a) * r * k, Math.sin(a) * r * k); }
      rocks.push({ x, y, r, pts, sh: rnd() });
    }
    for (let t = 0; t < 600 && bushes.length < BUSH_N; t++) {
      const r = 66 + rnd() * 52;
      const x = (rnd() * 2 - 1) * (HALF - r - 30), y = (rnd() * 2 - 1) * (HALF - r - 30);
      if (rocks.some((o) => Math.hypot(o.x - x, o.y - y) < o.r + r + 20)) continue;
      if (bushes.some((o) => Math.hypot(o.x - x, o.y - y) < o.r + r + 40)) continue;
      const blobs = [];
      const n = 6 + ((rnd() * 3) | 0);
      for (let i = 0; i < n; i++) { const a = i / n * TAU + rnd() * 0.5; const d = r * (0.45 + rnd() * 0.15); blobs.push([Math.cos(a) * d, Math.sin(a) * d, r * (0.48 + rnd() * 0.16)]); }
      blobs.push([0, 0, r * 0.6]);
      const berries = [];
      for (let i = 0; i < 4; i++) { const a = rnd() * TAU, d = rnd() * r * 0.75; berries.push([Math.cos(a) * d, Math.sin(a) * d]); }
      bushes.push({ x, y, r, blobs, berries });
    }
  }
  function inRock(x, y, pad) {
    for (const o of rocks) { const dx = x - o.x, dy = y - o.y, m = o.r + pad; if (dx * dx + dy * dy < m * m) return o; }
    return null;
  }
  function bushAt(x, y) {
    for (let i = 0; i < bushes.length; i++) { const o = bushes[i]; const dx = x - o.x, dy = y - o.y, m = o.r * 0.82; if (dx * dx + dy * dy < m * m) return i; }
    return -1;
  }
  function clearLine(x1, y1, x2, y2) {
    for (const o of rocks) if (segD2(o.x, o.y, x1, y1, x2, y2) < (o.r * 0.92) ** 2) return false;
    return true;
  }

  /* ───── Íjász ───── */

  const need = (lv) => 6 + lv * 4 + Math.floor(lv * lv * 0.4);

  // kind: 'me' (a sajátod), 'bot' (nálunk futó gépi), 'remote' (más játékos), 'rbot' (a házigazdánál futó gépi)
  class Archer {
    constructor(o) {
      this.id = o.id;
      this.kind = o.kind;
      this.name = o.name;
      this.ci = o.ci;
      this.colors = PALETTE[o.ci % PALETTE.length];
      this.x = o.x; this.y = o.y;
      this.vx = 0; this.vy = 0;
      this.mx = 0; this.my = 0;
      this.ang = o.ang || 0;
      this.aimAng = this.ang;
      this.aiming = false;
      this.up = {};
      this.mh = o.mh || 120;
      this.hp = o.hp != null ? o.hp : this.mh;
      this.lv = o.lv || 1;
      this.xp = 0;
      this.score = o.score || 0;
      this.kills = o.kills || 0;
      this.cd = 0.4;
      this.shotN = 0;
      this.born = gnow();
      this.prot = false;
      this.flash = 0;
      this.lastShot = -9999;
      this.lastHurt = -9999;
      this.alive = true;
      this.bush = -1;
      this.netT = now();
      this.err = { x: 0, y: 0 };
      // gépi
      this.skill = o.skill || 0.5;
      this.think = 0;
      this.tgt = null;
      this.track = 0;
      this.aimErr = 0;
      this.strafe = Math.random() < 0.5 ? 1 : -1;
      this.goal = null;
      this.gx = 0; this.gy = 0;
    }
    get local() { return this.kind === 'me' || this.kind === 'bot'; }
    get human() { return this.kind === 'me' || this.kind === 'remote'; }
    get speed() { return 215 * (1 + 0.1 * (this.up.speed || 0)); }
    get reload() { return 0.72 * Math.pow(0.84, this.up.rate || 0); }
    get dmg() { return 20 * (1 + 0.25 * (this.up.dmg || 0)); }
    get range() { return 540 * (1 + 0.15 * (this.up.range || 0)); }
    get arrowSpd() { return 900 * (1 + 0.08 * (this.up.range || 0)); }
    get regen() { return (this.up.regen || 0) * 2.2; }
    pull() {
      if (this.local) return clamp(1 - this.cd / this.reload, 0, 1);
      return clamp((gnow() - this.lastShot) / 550, 0, 1);
    }
  }

  let archers = [];
  const byId = new Map();
  let me = null;
  let state = 'menu';           // menu | play | pick | pause | dead | joining
  let mode = 'solo';            // solo | multi
  const cam = { x: 0, y: 0, z: 0.6 };
  let deadInfo = null;
  let respawnQueue = [];
  let best = +localStorage.getItem(LS + 'best') || 0;
  let life = 0;
  let botN = 0;
  let arrows = [];
  const seenArrows = new Map();
  let parts = [];
  let floats = [];
  let pendingPicks = 0;
  let offer = null;
  let pendingShot = null;
  let hurtFx = 0;

  function addArcher(a) { archers.push(a); byId.set(a.id, a); return a; }
  function removeArcher(a) { a.alive = false; byId.delete(a.id); archers = archers.filter((x) => x !== a); }

  /* ───── Kristályok (tapasztalat) ───── */

  const nat = { x: new Float32Array(ORB_N), y: new Float32Array(ORB_N), ox: new Float32Array(ORB_N), oy: new Float32Array(ORB_N), v: new Float32Array(ORB_N), g: new Int32Array(ORB_N), ph: new Float32Array(ORB_N) };
  const drops = new Map();
  const deadIds = new Set();

  function natPos(i) {
    const g = nat.g[i];
    let x = 0, y = 0;
    for (let k = 0; k < 8; k++) {
      x = (hr(seed, i, g, 1 + k * 2) * 2 - 1) * (HALF - 40);
      y = (hr(seed, i, g, 2 + k * 2) * 2 - 1) * (HALF - 40);
      if (!inRock(x, y, 18)) break;
    }
    nat.x[i] = x; nat.y[i] = y;
    nat.v[i] = hr(seed, i, g, 30) < 0.12 ? 3 : 1;
    nat.ph[i] = hr(seed, i, g, 31) * TAU;
    nat.ox[i] = 0; nat.oy[i] = 0;
  }
  function initWorld(s) {
    seed = s | 0;
    genMap(seed);
    nat.g.fill(0);
    for (let i = 0; i < ORB_N; i++) natPos(i);
    drops.clear();
  }
  function natEaten(i, g) {
    if (i < 0 || i >= ORB_N || nat.g[i] > g) return false;
    nat.g[i] = g + 1;
    natPos(i);
    return true;
  }
  function addDrop(id, x, y, v) {
    if (drops.has(id) || drops.size >= DROP_MAX) return;
    drops.set(id, { x, y, v, ph: Math.random() * TAU, born: gnow() });
  }
  function placeDrops(did, pieces) { pieces.forEach(([x, y, v], k) => addDrop(`${did}:${k}`, x, y, v)); }

  // a nálunk futó íjászok eseményei — ezeket küldjük el
  const myRec = { e: [], d: [], sh: [] };
  const botRec = { e: [], d: [], sh: [] };
  const recFor = (a) => (a.kind === 'me' ? myRec : botRec);
  function prune(list) { const t = now() - REC_KEEP; while (list.length && list[0][list[0].length - 1] < t) list.shift(); }
  function recent(list) { prune(list); return list.map((x) => x.slice(0, -1)); }
  function recentShots(list) { prune(list); const t = now(); return list.map((x) => [...x.slice(0, -1), Math.round(t - x[x.length - 1])]); }
  function applyItems(o) {
    if (Array.isArray(o.e)) for (const [i, g] of o.e) natEaten(i, g);
    if (Array.isArray(o.d)) for (const [id] of o.d) drops.delete(id);
    if (Array.isArray(o.sh)) for (const s of o.sh) netShot(s);
  }

  function spawnSpot(minDist) {
    let bestP = null, bestS = -Infinity;
    for (let t = 0; t < 40; t++) {
      const x = rand(-HALF + 120, HALF - 120), y = rand(-HALF + 120, HALF - 120);
      if (inRock(x, y, AR + 30)) continue;
      let near = Infinity;
      for (const a of archers) if (a.alive) near = Math.min(near, Math.hypot(a.x - x, a.y - y));
      if (near > (minDist || 650)) return { x, y };
      if (near > bestS) { bestS = near; bestP = { x, y }; }
    }
    return bestP || { x: 0, y: 0 };
  }

  /* ───── Lövés, nyilak ───── */

  function makeArrow(id, oid, x, y, ang, spd, rng, dmg, pierce, bounce, ci) {
    const ar = { id, oid, x, y, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd, spd, left: rng, rng, dmg, pierce, bounce, hit: [], c: PALETTE[ci % PALETTE.length][0], dead: false };
    arrows.push(ar);
    seenArrows.set(id, now());
    return ar;
  }

  function fire(a, ang) {
    if (!a.alive) return;
    const n = 1 + (a.up.multi || 0);
    const dirs = [];
    const spread = 0.13;
    for (let i = 0; i < n; i++) dirs.push(ang + (i - (n - 1) / 2) * spread);
    if (a.up.side) dirs.push(ang + Math.PI / 2, ang - Math.PI / 2);
    if (a.up.back) dirs.push(ang + Math.PI);
    const spd = a.arrowSpd, rng = a.range, dmg = r1(a.dmg), pierce = a.up.pierce || 0, bounce = a.up.bounce || 0;
    const t = now();
    const g = gnow();
    for (const d of dirs) {
      const id = `${a.id}:${a.shotN++}`;
      const x = a.x + Math.cos(d) * (AR + 6), y = a.y + Math.sin(d) * (AR + 6);
      makeArrow(id, a.id, x, y, d, spd, rng, dmg, pierce, bounce, a.ci);
      if (net) recFor(a).sh.push([id, a.id, r1(x), r1(y), r3(d), Math.round(spd), Math.round(rng), dmg, pierce, bounce, a.ci, t]);
    }
    a.cd = a.reload;
    a.lastShot = g;
    a.ang = ang;
    if (a.prot) { a.prot = false; a.born = -1e9; }   // ha lősz, elveszted a védelmet
  }

  function netShot(s) {
    if (!Array.isArray(s) || s.length < 12) return;
    const [id, oid, x, y, ang, spd, rng, dmg, pierce, bounce, ci, age] = s;
    if (seenArrows.has(id)) return;
    const o = byId.get(oid);
    if (o) { o.lastShot = Math.max(o.lastShot, gnow() - (age || 0)); o.ang = ang; }
    const ar = makeArrow(id, oid, x, y, ang, clamp(+spd || 900, 300, 1400), clamp(+rng || 540, 100, 1000), clamp(+dmg || 20, 1, 80), pierce | 0, bounce | 0, ci | 0);
    let adv = clamp((age || 0) / 1000 + LAT, 0, 1);
    while (adv > 0 && !ar.dead) { const h = Math.min(adv, 1 / 60); moveArrow(ar, h, false); adv -= h; }
  }

  function moveArrow(ar, dt, hits) {
    const steps = Math.max(1, Math.ceil(ar.spd * dt / 28));
    const h = dt / steps;
    for (let s = 0; s < steps && !ar.dead; s++) {
      const px = ar.x, py = ar.y;
      ar.x += ar.vx * h; ar.y += ar.vy * h;
      ar.left -= ar.spd * h;
      const rk = inRock(ar.x, ar.y, 0);
      if (rk) {
        if (ar.bounce > 0) {
          let nx = ar.x - rk.x, ny = ar.y - rk.y; const d = Math.hypot(nx, ny) || 1; nx /= d; ny /= d;
          const dot = ar.vx * nx + ar.vy * ny;
          ar.vx -= 2 * dot * nx; ar.vy -= 2 * dot * ny;
          ar.x = rk.x + nx * (rk.r + 1); ar.y = rk.y + ny * (rk.r + 1);
          ar.bounce--; ar.left = Math.max(ar.left, ar.rng * 0.5);
          ar.hit.length = 0;
          dust(ar.x, ar.y, '#9CA3AF', 4);
        } else { ar.dead = true; dust(ar.x, ar.y, '#9CA3AF', 5); return; }
      }
      if (ar.x < -HALF || ar.x > HALF || ar.y < -HALF || ar.y > HALF) {
        if (ar.bounce > 0) {
          if (ar.x < -HALF || ar.x > HALF) { ar.vx = -ar.vx; ar.x = clamp(ar.x, -HALF, HALF); }
          if (ar.y < -HALF || ar.y > HALF) { ar.vy = -ar.vy; ar.y = clamp(ar.y, -HALF, HALF); }
          ar.bounce--; ar.left = Math.max(ar.left, ar.rng * 0.5);
          ar.hit.length = 0;
        } else { ar.dead = true; return; }
      }
      if (hits) {
        for (const a of archers) {
          if (!a.alive || a.id === ar.oid || a.prot || ar.hit.includes(a.id)) continue;
          const dx = a.x - ar.x, dy = a.y - ar.y;
          if (dx > 60 || dx < -60 || dy > 60 || dy < -60) continue;
          if (segD2(a.x, a.y, px, py, ar.x, ar.y) < (AR + 3) ** 2) {
            hitArcher(ar, a);
            if (ar.dead) return;
          }
        }
      }
      if (ar.left <= 0) { ar.dead = true; return; }
    }
  }

  function hitArcher(ar, a) {
    ar.hit.push(a.id);
    const auth = a.kind === 'me' || (a.kind === 'bot' && hosting());
    a.flash = 0.18;
    dust(ar.x, ar.y, a.colors[0], 6);
    if (me && ar.oid === me.id) floats.push({ x: a.x, y: a.y - AR - 10, txt: '-' + Math.round(ar.dmg), life: 0.8, c: '#FDE68A' });
    if (auth) damage(a, ar.dmg, ar.oid);
    if (ar.pierce > 0) ar.pierce--; else ar.dead = true;
  }

  function damage(a, dmg, oid) {
    if (!a.alive) return;
    a.hp -= dmg;
    a.lastHurt = gnow();
    if (a === me) { hurtFx = 0.35; if (navigator.vibrate) try { navigator.vibrate(30); } catch (e) {} }
    if (a.kind === 'bot' && oid) { const o = byId.get(oid); if (o && o.alive && (!a.tgt || Math.random() < 0.6)) a.tgt = o; }
    if (a.hp <= 0) kill(a, oid);
  }

  function kill(a, oid, reason) {
    if (!a.alive) return;
    const did = `${a.id}~${Math.random().toString(36).slice(2, 7)}`;
    const cnt = clamp(3 + a.lv, 4, 14);
    const total = Math.min(70, 4 + Math.floor(a.score * 0.35));
    const pieces = [];
    if (reason !== 'trim') {
      for (let i = 0; i < cnt; i++) {
        const ang = Math.random() * TAU, d = rand(8, 46);
        let x = a.x + Math.cos(ang) * d, y = a.y + Math.sin(ang) * d;
        if (inRock(x, y, 6)) { x = a.x; y = a.y; }
        pieces.push([Math.round(x), Math.round(y), Math.max(1, Math.round(total / cnt))]);
      }
      placeDrops(did, pieces);
    }
    deadIds.add(a.id);
    const killer = oid ? byId.get(oid) : null;
    const kn = killer ? killer.name : null;
    if (net && a.local) net.pub('x', { id: a.id, did, p: pieces, k: oid || null, kn, lv: a.lv, n: a.name, by: PID }, { qos: 1 });
    burst(a.x, a.y, a.colors[0]);
    credit(oid, a.lv, a.name);
    if (a.kind === 'me') {
      deadInfo = { reason: reason || 'shot', killer: kn, score: Math.floor(a.score), kills: a.kills, lv: a.lv, rank: rankOf(a), at: gnow() };
      a.alive = false;
      pendingPicks = 0; offer = null; pendingShot = null;
      hidePick();
      if (navigator.vibrate) try { navigator.vibrate(180); } catch (e) {}
    } else {
      removeArcher(a);
    }
  }

  function credit(oid, vlv, vname) {
    const k = oid ? byId.get(oid) : null;
    if (!k || !k.alive || !k.local) return;
    k.kills++;
    addXp(k, 6 + (vlv || 1) * 3);
    if (k === me) toast(`Kilőtted: ${vname || 'valakit'}`);
  }

  function rankOf(a) {
    const l = archers.filter((x) => x.alive || x === a).sort((p, q) => q.score - p.score);
    return l.indexOf(a) + 1;
  }

  /* ───── Szintlépés, fejlesztések ───── */

  function offerFor(a) {
    const c = UPS.filter((u) => (a.up[u.k] || 0) < u.max);
    for (let i = c.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [c[i], c[j]] = [c[j], c[i]]; }
    return c.slice(0, 3);
  }
  function applyUp(a, k) {
    const u = UP_BY[k];
    if (!u || (a.up[k] || 0) >= u.max) return false;
    a.up[k] = (a.up[k] || 0) + 1;
    if (k === 'hp') { a.mh = 120 + 25 * a.up.hp; a.hp = Math.min(a.mh, a.hp + 25); }
    return true;
  }
  function addXp(a, v) {
    if (!a.alive) return;
    a.xp += v; a.score += v;
    while (a.xp >= need(a.lv)) {
      a.xp -= need(a.lv);
      a.lv++;
      a.hp = Math.min(a.mh, a.hp + 20);
      if (a === me) { pendingPicks++; floats.push({ x: a.x, y: a.y - 40, txt: 'Szintlépés!', life: 1.2, c: '#FBBF24' }); }
      else if (a.kind === 'bot') botUpgrade(a);
    }
    if (a === me && pendingPicks > 0 && !offer) showPick();
  }
  function botUpgrade(b) {
    const o = offerFor(b);
    if (!o.length) return;
    const pref = { dmg: 1.4, rate: 1.4, multi: 1.5, hp: 1.1, pierce: 1, bounce: 0.7, regen: 0.9, speed: 0.9, range: 1, side: 0.6, back: 0.4 };
    let pickU = o[0];
    if (Math.random() < b.skill) { let bs = -1; for (const u of o) { const s = (pref[u.k] || 1) * rand(0.7, 1.3); if (s > bs) { bs = s; pickU = u; } } }
    else pickU = pick(o);
    applyUp(b, pickU.k);
  }

  function showPick() {
    if (!me || !me.alive || pendingPicks <= 0) { hidePick(); return; }
    offer = offerFor(me);
    if (!offer.length) { pendingPicks = 0; offer = null; hidePick(); return; }
    $('pick-more').textContent = pendingPicks > 1 ? `(még ${pendingPicks - 1})` : '';
    $('cards').innerHTML = offer.map((u, i) => {
      const lv = me.up[u.k] || 0;
      let pips = '';
      for (let p = 0; p < u.max; p++) pips += `<i class="${p < lv ? 'on' : p === lv ? 'nx' : ''}"></i>`;
      return `<button class="card" data-i="${i}"><span class="ic" style="background:${u.c}22;color:${u.c}"><svg viewBox="0 0 24 24">${ICONS[u.k]}</svg></span><span class="t">${u.t}</span><span class="d">${u.d}</span><span class="pips">${pips}</span></button>`;
    }).join('');
    const p = $('pick');
    p.classList.toggle('dim', mode === 'solo');
    p.hidden = false;
    if (mode === 'solo' && state === 'play') state = 'pick';
  }
  function hidePick() { $('pick').hidden = true; if (state === 'pick') { state = 'play'; lastT = now(); } }
  function choose(i) {
    if (!offer || !offer[i] || !me || !me.alive) return;
    applyUp(me, offer[i].k);
    floats.push({ x: me.x, y: me.y - 40, txt: offer[i].t, life: 1.1, c: offer[i].c });
    offer = null;
    pendingPicks--;
    if (pendingPicks > 0) showPick(); else hidePick();
  }
  $('cards').addEventListener('click', (e) => {
    const b = e.target.closest('.card');
    if (b) choose(+b.dataset.i);
  });

  /* ───── Gépi íjászok ───── */

  function visibleTo(a, viewer) {
    if (a.bush < 0) return true;
    const t = gnow();
    if (t - a.lastShot < 900 || t - a.lastHurt < 500) return true;
    if (!viewer) return false;
    if (viewer.bush === a.bush) return true;
    return Math.hypot(a.x - viewer.x, a.y - viewer.y) < 150;
  }

  function spawnBot() {
    const p = spawnSpot(650);
    const used = new Set(archers.filter((s) => s.alive).map((s) => s.name));
    let name = pick(NAMES);
    for (let t = 0; t < 12 && used.has(name); t++) name = pick(NAMES);
    const roll = Math.random();
    const skill = roll < 0.35 ? rand(0.15, 0.4) : roll < 0.8 ? rand(0.4, 0.7) : rand(0.7, 1);
    const b = addArcher(new Archer({ id: `B${PID.slice(1, 5)}.${botN++}`, kind: 'bot', x: p.x, y: p.y, ang: rand(-Math.PI, Math.PI), ci: (Math.random() * PALETTE.length) | 0, name, skill }));
    const r2 = Math.random();
    const extra = r2 < 0.5 ? 0 : r2 < 0.85 ? 1 + ((Math.random() * 3) | 0) : 4 + ((Math.random() * 4) | 0);
    for (let i = 0; i < extra; i++) { b.score += need(b.lv); b.lv++; botUpgrade(b); }
    b.score += (Math.random() * 6) | 0;
    b.hp = b.mh;
    b.react = 0.65 - b.skill * 0.4;
    b.aggro = Math.random() < 0.25 + b.skill * 0.3;
    return b;
  }

  function botTarget() {
    if (mode === 'solo') return BOT_SOLO;
    const humans = archers.filter((s) => s.human).length + (me && me.alive ? 0 : 1);
    return clamp(10 - humans * 2, 4, 8);
  }

  function nearestEnemy(a, maxD, needVisible) {
    let bestA = null, bs = Infinity;
    for (const o of archers) {
      if (o === a || !o.alive || o.prot) continue;
      const d = Math.hypot(o.x - a.x, o.y - a.y);
      if (d > maxD) continue;
      if (needVisible && !visibleTo(o, a)) continue;
      if (d < bs) { bs = d; bestA = o; }
    }
    return bestA;
  }

  function decide(b) {
    const rng = b.range;
    let tgt = b.tgt && b.tgt.alive && !b.tgt.prot && Math.hypot(b.tgt.x - b.x, b.tgt.y - b.y) < rng * 1.4 && visibleTo(b.tgt, b) ? b.tgt : null;
    if (!tgt || Math.random() < 0.25) {
      let bs = Infinity, cand = null;
      for (const o of archers) {
        if (o === b || !o.alive || o.prot) continue;
        const d = Math.hypot(o.x - b.x, o.y - b.y);
        if (d > rng * (b.aggro ? 1.45 : 1.15) || !visibleTo(o, b)) continue;
        let s = d * (0.6 + (o.hp / o.mh) * 0.6);
        if (o.human && b.aggro) s *= 0.85;
        if (!o.human && o.tgt !== b) { if (d > rng * 0.9) continue; s *= 1.5; }   // a gépiek egymást kicsit kevésbé
        if (o.human && gnow() - o.born < 8000) s *= 2.2;   // az újonnan érkezőt kicsit kíméljük
        if (s < bs) { bs = s; cand = o; }
      }
      if (cand) tgt = cand;
    }
    if (tgt !== b.tgt) { b.track = 0; b.aimErr = (Math.random() - 0.5) * (1 - b.skill) * 0.5; }
    b.tgt = tgt;
    let gx = 0, gy = 0;
    if (tgt) {
      const dx = tgt.x - b.x, dy = tgt.y - b.y, d = Math.hypot(dx, dy) || 1;
      const ux = dx / d, uy = dy / d;
      const low = b.hp < b.mh * 0.3 && b.skill > 0.45 && tgt.hp > b.hp;
      if (low) {
        gx = -ux; gy = -uy;
        let nb = null, nd = 420;
        for (const o of bushes) { const dd = Math.hypot(o.x - b.x, o.y - b.y); if (dd < nd && (o.x - b.x) * ux + (o.y - b.y) * uy < dd * 0.3) { nd = dd; nb = o; } }
        if (nb) { gx = (nb.x - b.x) / nd; gy = (nb.y - b.y) / nd; }
      } else {
        const want = rng * (0.5 + 0.25 * b.skill);
        const radial = d > want + 50 ? 1 : d < want - 70 ? -0.8 : 0;
        if (Math.random() < 0.1) b.strafe = -b.strafe;
        const sw = 0.3 + b.skill * 0.8;
        gx = ux * radial + -uy * b.strafe * sw;
        gy = uy * radial + ux * b.strafe * sw;
      }
    } else {
      // kristály keresése
      let bx = 0, by = 0, bsc = 0;
      const R = 650;
      const consider = (fx, fy, v) => {
        const dx = fx - b.x, dy = fy - b.y;
        if (dx > R || dx < -R || dy > R || dy < -R) return;
        const d = Math.sqrt(dx * dx + dy * dy) + 30;
        const s = v / d;
        if (s > bsc) { bsc = s; bx = fx; by = fy; }
      };
      for (let i = 0; i < ORB_N; i++) consider(nat.x[i], nat.y[i], nat.v[i]);
      for (const f of drops.values()) consider(f.x, f.y, f.v * 1.3);
      if (bsc > 0) { gx = bx - b.x; gy = by - b.y; }
      else {
        if (!b.goal || Math.hypot(b.goal.x - b.x, b.goal.y - b.y) < 80) {
          if (Math.random() < 0.35 && bushes.length) { const o = pick(bushes); b.goal = { x: o.x, y: o.y }; }
          else b.goal = { x: rand(-HALF + 200, HALF - 200), y: rand(-HALF + 200, HALF - 200) };
        }
        gx = b.goal.x - b.x; gy = b.goal.y - b.y;
      }
      const l = Math.hypot(gx, gy) || 1; gx /= l; gy /= l;
    }
    b.gx = gx; b.gy = gy;
  }

  function steer(a, dx, dy) {
    let l = Math.hypot(dx, dy);
    if (l < 0.01) return [0, 0];
    const mag = Math.min(1, l);
    dx /= l; dy /= l;
    for (const o of rocks) {
      const rx = o.x - a.x, ry = o.y - a.y;
      const d = Math.hypot(rx, ry);
      const gap = d - o.r - AR;
      if (gap > 70) continue;
      const nx = rx / d, ny = ry / d;
      const dot = dx * nx + dy * ny;
      if (dot <= 0) continue;
      let tx = -ny, ty = nx;
      if (tx * dx + ty * dy < 0) { tx = -tx; ty = -ty; }
      const w = clamp(1 - gap / 70, 0, 1) * dot;
      dx = dx * (1 - w) + tx * w; dy = dy * (1 - w) + ty * w;
      l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
    }
    // aréna széle
    const m = 120;
    if (a.x < -HALF + m) dx += 0.6; if (a.x > HALF - m) dx -= 0.6;
    if (a.y < -HALF + m) dy += 0.6; if (a.y > HALF - m) dy -= 0.6;
    l = Math.hypot(dx, dy) || 1;
    return [dx / l * mag, dy / l * mag];
  }

  function botThink(b, dt) {
    b.think -= dt;
    if (b.think <= 0) { b.think = 0.1 + (1 - b.skill) * 0.25 + Math.random() * 0.08; decide(b); }
    [b.mx, b.my] = steer(b, b.gx, b.gy);
    const t = b.tgt;
    if (t && t.alive) {
      b.track += dt;
      const dx = t.x - b.x, dy = t.y - b.y, d = Math.hypot(dx, dy);
      const tt = d / b.arrowSpd;
      const lead = b.skill * 0.95;
      const px = t.x + t.vx * tt * lead, py = t.y + t.vy * tt * lead;
      const aim = Math.atan2(py - b.y, px - b.x);
      b.aimAng = aim;
      b.ang = aim;
      if (b.cd <= 0 && b.track > b.react && d < b.range * 0.95 && (b.skill < 0.35 || clearLine(b.x, b.y, t.x, t.y))) {
        fire(b, aim + b.aimErr);
        b.aimErr = (Math.random() - 0.5) * (1 - b.skill) * 0.7;
        b.cd += (1 - b.skill) * 0.5 * Math.random();
      }
    } else { b.tgt = null; b.track = 0; }
  }

  /* ───── Mozgás ───── */

  function moveArcher(a, dt) {
    const t = gnow();
    if (a.local) {
      a.prot = t - a.born < SPAWN_SAFE;
      const sp = a.speed;
      const k = Math.min(1, dt * 12);
      a.vx += (a.mx * sp - a.vx) * k; a.vy += (a.my * sp - a.vy) * k;
      a.x += a.vx * dt; a.y += a.vy * dt;
      if (a.cd > 0) a.cd -= dt;
      const reg = a.regen + (t - a.lastHurt > 5000 ? 1.5 : 0);
      if (a.hp < a.mh) a.hp = Math.min(a.mh, a.hp + reg * dt);
      // arra néz, amerre céloz / lőtt / megy
      if (a.kind === 'me') {
        if (a.aiming) a.ang = a.aimAng;
        else if (t - a.lastShot > 450 && (a.mx || a.my)) a.ang = wrap(a.ang + wrap(Math.atan2(a.my, a.mx) - a.ang) * Math.min(1, dt * 10));
      } else if (!a.tgt && (a.mx || a.my) && t - a.lastShot > 450) a.ang = wrap(a.ang + wrap(Math.atan2(a.my, a.mx) - a.ang) * Math.min(1, dt * 8));
    } else {
      const k = Math.min(1, dt * 8);
      const cx = a.err.x * k, cy = a.err.y * k;
      a.x += a.vx * dt + cx; a.y += a.vy * dt + cy;
      a.err.x -= cx; a.err.y -= cy;
    }
    // sziklák
    for (const o of rocks) {
      const dx = a.x - o.x, dy = a.y - o.y, m = o.r + AR;
      const d2 = dx * dx + dy * dy;
      if (d2 < m * m) { const d = Math.sqrt(d2) || 1; a.x = o.x + dx / d * m; a.y = o.y + dy / d * m; }
    }
    a.x = clamp(a.x, -HALF + AR, HALF - AR);
    a.y = clamp(a.y, -HALF + AR, HALF - AR);
    if (a.flash > 0) a.flash -= dt;
    a.bush = bushAt(a.x, a.y);
  }

  function separate() {
    for (let i = 0; i < archers.length; i++) {
      const a = archers[i];
      if (!a.alive || !a.local) continue;
      for (let j = 0; j < archers.length; j++) {
        const b = archers[j];
        if (b === a || !b.alive) continue;
        const dx = a.x - b.x, dy = a.y - b.y, m = AR * 2;
        const d2 = dx * dx + dy * dy;
        if (d2 < m * m && d2 > 0.01) { const d = Math.sqrt(d2); const p = (m - d) * (b.local ? 0.5 : 1); a.x += dx / d * p; a.y += dy / d * p; }
      }
    }
  }

  function collect(dt) {
    const t = now();
    for (const a of archers) {
      if (!a.alive || !a.local) continue;
      if (a.kind === 'bot' && !hosting()) continue;
      const rec = recFor(a);
      const mag = 90, mag2 = mag * mag, eatR = AR + 8;
      const pull = Math.min(1, dt * 6);
      for (let i = 0; i < ORB_N; i++) {
        const fx = nat.x[i] + nat.ox[i], fy = nat.y[i] + nat.oy[i];
        const dx = a.x - fx, dy = a.y - fy;
        if (dx > mag || dx < -mag || dy > mag || dy < -mag) continue;
        const d2 = dx * dx + dy * dy;
        if (d2 > mag2) continue;
        if (d2 < eatR * eatR) {
          const v = nat.v[i];
          if (net) rec.e.push([i, nat.g[i], t]);
          natEaten(i, nat.g[i]);
          addXp(a, v);
        } else { nat.ox[i] += dx * pull; nat.oy[i] += dy * pull; }
      }
      for (const [id, f] of drops) {
        const dx = a.x - f.x, dy = a.y - f.y;
        if (dx > mag || dx < -mag || dy > mag || dy < -mag) continue;
        const d2 = dx * dx + dy * dy;
        if (d2 > mag2) continue;
        if (d2 < eatR * eatR) {
          if (net) rec.d.push([id, t]);
          drops.delete(id);
          addXp(a, f.v);
        } else { f.x += dx * pull; f.y += dy * pull; }
      }
    }
  }

  /* ───── Effektek ───── */

  function dust(x, y, c, n) {
    if (parts.length > 400) return;
    for (let i = 0; i < n; i++) { const a = Math.random() * TAU, s = rand(40, 160); parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(0.2, 0.45), max: 0.45, c, r: rand(1.5, 3.5) }); }
  }
  function burst(x, y, c) {
    for (let i = 0; i < 26; i++) { const a = Math.random() * TAU, s = rand(60, 280); parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(0.4, 0.9), max: 0.9, c: i % 3 ? c : '#FFFFFF', r: rand(2, 5) }); }
  }
  let toastT = null;
  function toast(txt) {
    const el = $('toast');
    el.textContent = txt; el.hidden = false;
    clearTimeout(toastT);
    toastT = setTimeout(() => { el.hidden = true; }, 1800);
  }

  /* ───── Hálózat (közös játék) ───── */

  let net = null;
  let room = null;              // { code, host, hostTs }
  let isHost = false;
  let netOnline = 0;
  let seq = 0, botSeq = 0;
  let lastSend = 0, lastBotSend = 0, lastOrbSnap = 0, lastPresence = 0;
  let lastBotMsg = 0, joinedAt = 0;
  const lastSeq = new Map();
  const peers = new Map();
  let pendingOrbs = null;
  let metaWait = null;
  let joinReady = false;

  const hosting = () => mode === 'solo' || isHost;

  function startNet(code, asHost) {
    stopNet();
    room = { code, host: asHost ? PID : null, hostTs: 0 };
    isHost = false;
    lastSeq.clear(); peers.clear();
    lastBotMsg = 0; joinedAt = now();
    net = new AnaNet(code, {
      ns: NS,
      onMsg,
      onStatus: (n) => { netOnline = n; updateCode(); },
      onConnect: (e) => {
        if (isHost) {
          net.pubTo(e, 'm', { host: PID, seed, ts: room.hostTs }, { retain: true, qos: 1 });
          net.pubTo(e, 'f', { s: seed, g: Array.from(nat.g) }, { retain: true, qos: 1 });
        }
      },
    });
    net.start();
  }
  function stopNet() {
    if (net) { const n = net; setTimeout(() => n.stop(), 400); }
    net = null; room = null; isHost = false;
    clearTimeout(metaWait);
  }
  function becomeHost() {
    isHost = true;
    room.host = PID;
    room.hostTs = Date.now();
    lastBotMsg = now();
    for (const s of archers) if (s.kind === 'rbot') { s.kind = 'bot'; s.err.x = s.err.y = 0; s.react = 0.65 - s.skill * 0.4; s.born = -1e9; }
    net.pub('m', { host: PID, seed, ts: room.hostTs }, { retain: true, qos: 1 });
    net.pub('f', { s: seed, g: Array.from(nat.g) }, { retain: true, qos: 1 });
  }
  function resignHost() {
    if (!isHost) return;
    isHost = false;
    for (const s of archers.slice()) if (s.kind === 'bot') removeArcher(s);
    respawnQueue = [];
  }

  function applyRemote(a, o) {
    a.netT = now();
    a.vx = +o.vx || 0; a.vy = +o.vy || 0;
    const px = o.x + a.vx * LAT, py = o.y + a.vy * LAT;
    const ex = px - a.x, ey = py - a.y;
    if (ex * ex + ey * ey > 300 * 300) { a.x = px; a.y = py; a.err.x = a.err.y = 0; }
    else { a.err.x = ex; a.err.y = ey; }
    if (gnow() - a.lastShot > 300) a.ang = +o.a || 0;
    a.hp = +o.hp; a.mh = +o.mh || 120; a.lv = o.lv | 0 || 1; a.score = +o.sc || 0; a.kills = o.k | 0;
    a.prot = !!o.p;
  }

  function onMsg(topic, o) {
    const t = now();
    if (topic === 'm') {
      if (!room || typeof o.seed !== 'number') return;
      if (state === 'joining') {
        if (joinReady) return;
        clearTimeout(metaWait);
        initWorld(o.seed);
        if (pendingOrbs && pendingOrbs.s === o.seed) mergeOrbs(pendingOrbs);
        room.host = o.host; room.hostTs = o.ts || 0;
        lastBotMsg = t;
        joinReady = true;
        setTimeout(() => { if (state === 'joining' && room) enterPlay(); }, 1300);
        return;
      }
      if (o.seed !== seed) return;
      if (o.host !== PID && isHost && (o.ts || 0) > room.hostTs) resignHost();
      if ((o.ts || 0) >= room.hostTs) { room.host = o.host; room.hostTs = o.ts || 0; }
      return;
    }
    if (topic === 'f') {
      if (typeof o.s !== 'number' || !Array.isArray(o.g)) return;
      if (state === 'joining') { pendingOrbs = o; return; }
      if (o.s === seed && !isHost) mergeOrbs(o);
      return;
    }
    if ((state === 'joining' && !joinReady) || state === 'menu' || mode !== 'multi') return;
    if (topic.startsWith('s/')) {
      const pid = topic.slice(2);
      if (pid === PID) return;
      peers.set(pid, t);
      if (o.id && !deadIds.has(o.id) && (lastSeq.get(o.id) || 0) < o.q) {
        lastSeq.set(o.id, o.q);
        let a = byId.get(o.id);
        if (!a) a = addArcher(new Archer({ id: o.id, kind: 'remote', x: o.x, y: o.y, ang: o.a, ci: o.c | 0, name: String(o.n || 'Játékos').slice(0, 14) }));
        a.name = String(o.n || a.name).slice(0, 14);
        applyRemote(a, o);
      }
      applyItems(o);
      return;
    }
    if (topic === 'b') {
      if (o.h === PID) return;
      if (isHost) { if (o.h < PID) resignHost(); else return; }
      peers.set(o.h, t);
      lastBotMsg = t;
      if (room) room.host = o.h;
      if ((lastSeq.get('b:' + o.h) || 0) < o.q) {
        lastSeq.set('b:' + o.h, o.q);
        for (const [id, x, y, vx, vy, a, hp, mh, lv, sc, ci, name, k, p] of o.l || []) {
          if (deadIds.has(id)) continue;
          let s = byId.get(id);
          if (!s) s = addArcher(new Archer({ id, kind: 'rbot', x, y, ang: a, ci: ci | 0, name: String(name).slice(0, 14) }));
          if (s.kind !== 'rbot') continue;
          applyRemote(s, { x, y, vx, vy, a, hp, mh, lv, sc, k, p });
        }
      }
      applyItems(o);
      return;
    }
    if (topic === 'x') {
      if (o.by === PID || !o.id || !o.did) return;
      if (deadIds.has(o.id)) return;
      deadIds.add(o.id);
      placeDrops(o.did, Array.isArray(o.p) ? o.p : []);
      const s = byId.get(o.id);
      if (s) { burst(s.x, s.y, s.colors[0]); removeArcher(s); }
      credit(o.k, o.lv, o.n);
    }
  }

  function mergeOrbs(o) {
    const n = Math.min(ORB_N, o.g.length);
    for (let i = 0; i < n; i++) if (o.g[i] > nat.g[i]) { nat.g[i] = o.g[i]; natPos(i); }
  }

  function netTick() {
    if (!net || mode !== 'multi') return;
    const t = now();
    if (me && me.alive && t - lastSend >= SEND_MS) {
      lastSend = t;
      net.pub('s/' + PID, { id: me.id, n: me.name, c: me.ci, x: r1(me.x), y: r1(me.y), vx: r1(me.vx), vy: r1(me.vy), a: r3(me.ang),
        hp: r1(me.hp), mh: me.mh, lv: me.lv, sc: Math.floor(me.score), k: me.kills, p: me.prot ? 1 : 0, q: ++seq,
        sh: recentShots(myRec.sh), e: recent(myRec.e), d: recent(myRec.d) });
    } else if ((!me || !me.alive) && t - lastPresence > 500) {
      lastPresence = t;
      net.pub('s/' + PID, { id: null, q: ++seq, sh: recentShots(myRec.sh), e: recent(myRec.e), d: recent(myRec.d) });
    }
    if (isHost && t - lastBotSend >= BOT_SEND_MS) {
      lastBotSend = t;
      const l = archers.filter((s) => s.alive && s.kind === 'bot').map((s) => [s.id, r1(s.x), r1(s.y), r1(s.vx), r1(s.vy), r3(s.ang), r1(s.hp), s.mh, s.lv, Math.floor(s.score), s.ci, s.name, s.kills, s.prot ? 1 : 0]);
      net.pub('b', { h: PID, q: ++botSeq, l, sh: recentShots(botRec.sh), e: recent(botRec.e), d: recent(botRec.d) });
      if (t - lastOrbSnap > 5000) { lastOrbSnap = t; net.pub('f', { s: seed, g: Array.from(nat.g) }, { retain: true }); }
    }
    if (!isHost && room && t - Math.max(lastBotMsg, joinedAt) > 5000) {
      const alive = [PID, ...[...peers].filter(([, at]) => t - at < 3000).map(([p]) => p)].sort();
      if (alive[0] === PID) becomeHost();
      else lastBotMsg = t - 2500;
    }
    for (const s of archers.slice()) {
      if (s.kind === 'remote' && t - s.netT > 3000) removeArcher(s);
      else if (s.kind === 'rbot' && t - s.netT > 2000) removeArcher(s);
    }
  }

  /* ───── Irányítás ───── */

  const joy = { cx: 0, cy: 0, r: 62, id: null, dx: 0, dy: 0, active: false };
  const aim = { cx: 0, cy: 0, r: 52, id: null, sx: 0, sy: 0, t0: 0, dx: 0, dy: 0, active: false };
  const keys = {};
  let mouse = null;             // { x, y, down }

  function layoutControls() {
    const rect = $('safe').getBoundingClientRect();
    safe.t = rect.top; safe.l = rect.left; safe.r = W - rect.right; safe.b = H - rect.bottom;
    joy.r = clamp(Math.min(W, H) * 0.16, 52, 78);
    joy.cx = safe.l + 22 + joy.r;
    joy.cy = H - safe.b - 22 - joy.r;
    aim.r = clamp(joy.r * 0.9, 48, 70);
    aim.cx = W - safe.r - 22 - aim.r;
    aim.cy = H - safe.b - 22 - aim.r;
  }
  function resize() {
    DPR = Math.min(2, window.devicePixelRatio || 1);
    W = window.innerWidth; H = window.innerHeight;
    cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
    layoutControls();
  }
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', () => setTimeout(resize, 200));

  const playing = () => state === 'play';
  function setJoy(x, y) {
    let dx = x - joy.cx, dy = y - joy.cy;
    const d = Math.hypot(dx, dy);
    if (d > joy.r) { dx = dx / d * joy.r; dy = dy / d * joy.r; }
    joy.dx = dx; joy.dy = dy;
  }
  function setAim(x, y) {
    let dx = x - aim.sx, dy = y - aim.sy;
    const d = Math.hypot(dx, dy);
    if (d > 12) { aim.active = true; if (me) { me.aimAng = Math.atan2(dy, dx); me.aiming = true; } }
    if (d > aim.r) { dx = dx / d * aim.r; dy = dy / d * aim.r; }
    aim.dx = dx; aim.dy = dy;
  }

  function requestShot(ang) {
    if (!me || !me.alive) return;
    if (me.cd <= 0) fire(me, ang);
    else pendingShot = { ang, until: gnow() + me.cd * 1000 + 120 };
  }
  function autoShot() {
    if (!me || !me.alive) return;
    const t = nearestEnemy(me, me.range * 1.1, true);
    if (t) {
      const d = Math.hypot(t.x - me.x, t.y - me.y), tt = d / me.arrowSpd;
      requestShot(Math.atan2(t.y + t.vy * tt * 0.6 - me.y, t.x + t.vx * tt * 0.6 - me.x));
    } else requestShot(me.ang);
  }

  cv.addEventListener('pointerdown', (e) => {
    if (!playing()) return;
    e.preventDefault();
    const x = e.clientX, y = e.clientY;
    if (e.pointerType === 'mouse') {
      mouse = { x, y, down: true };
      return;
    }
    const nearAim = Math.hypot(x - aim.cx, y - aim.cy) < aim.r * 1.8 || (x > W * 0.55 && y > H * 0.4);
    if (nearAim && aim.id == null) {
      aim.id = e.pointerId; aim.sx = x; aim.sy = y; aim.t0 = now(); aim.active = false; aim.dx = aim.dy = 0;
      return;
    }
    const nearJoy = Math.hypot(x - joy.cx, y - joy.cy) < joy.r * 2.2 || (x < W * 0.55 && y > H * 0.4);
    if (nearJoy && joy.id == null) { joy.id = e.pointerId; joy.active = true; setJoy(x, y); }
  }, { passive: false });
  window.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse') { if (mouse) { mouse.x = e.clientX; mouse.y = e.clientY; } else mouse = { x: e.clientX, y: e.clientY, down: false }; }
    if (!playing()) return;
    if (e.pointerId === joy.id) setJoy(e.clientX, e.clientY);
    else if (e.pointerId === aim.id) setAim(e.clientX, e.clientY);
  });
  const release = (e) => {
    if (e.pointerType === 'mouse' && mouse) mouse.down = false;
    if (e.pointerId === joy.id) { joy.id = null; joy.active = false; joy.dx = joy.dy = 0; }
    if (e.pointerId === aim.id) {
      aim.id = null;
      if (e.type !== 'pointercancel' && playing()) {
        if (aim.active && me) requestShot(me.aimAng);
        else if (now() - aim.t0 < 350) autoShot();
      }
      aim.active = false; aim.dx = aim.dy = 0;
      if (me) me.aiming = false;
    }
  };
  window.addEventListener('pointerup', release);
  window.addEventListener('pointercancel', release);
  window.addEventListener('keydown', (e) => {
    if (e.target && e.target.tagName === 'INPUT') return;
    keys[e.key.length === 1 ? e.key.toLowerCase() : e.key] = true;
    if (e.key === ' ') { e.preventDefault(); if (playing() && !e.repeat) autoShot(); }
    if (e.key === 'Escape' && state === 'play') openMenu();
    if (offer && (e.key === '1' || e.key === '2' || e.key === '3')) choose(+e.key - 1);
  });
  window.addEventListener('keyup', (e) => { keys[e.key.length === 1 ? e.key.toLowerCase() : e.key] = false; });
  window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
  document.addEventListener('contextmenu', (e) => e.preventDefault());

  function playerInput() {
    if (!me || !me.alive) return;
    let mx = 0, my = 0;
    if (joy.active) {
      const d = Math.hypot(joy.dx, joy.dy) / joy.r;
      if (d > 0.15) { mx = joy.dx / joy.r; my = joy.dy / joy.r; const m = Math.min(1, (d - 0.15) / 0.55 + 0.35); const l = Math.hypot(mx, my); mx = mx / l * m; my = my / l * m; }
    } else {
      if (keys.ArrowLeft || keys.a) mx--; if (keys.ArrowRight || keys.d) mx++;
      if (keys.ArrowUp || keys.w) my--; if (keys.ArrowDown || keys.s) my++;
      const l = Math.hypot(mx, my); if (l) { mx /= l; my /= l; }
    }
    me.mx = mx; me.my = my;
    if (mouse && aim.id == null) {
      const sx = W / 2 + (me.x - cam.x) * cam.z, sy = H / 2 + (me.y - cam.y) * cam.z;
      me.aimAng = Math.atan2(mouse.y - sy, mouse.x - sx);
      me.aiming = !!mouse.down;
      if (mouse.down && me.cd <= 0) fire(me, me.aimAng);
    }
    if (pendingShot) {
      if (gnow() > pendingShot.until) pendingShot = null;
      else if (me.cd <= 0) { fire(me, pendingShot.ang); pendingShot = null; }
    }
  }

  /* ───── Rajzolás ───── */

  const groundPattern = (() => {
    const c = document.createElement('canvas');
    const s = 160;
    c.width = s; c.height = s;
    const g = c.getContext('2d');
    g.fillStyle = '#141A15'; g.fillRect(0, 0, s, s);
    const rnd = mulberry(7);
    for (let i = 0; i < 70; i++) {
      const x = rnd() * s, y = rnd() * s;
      g.fillStyle = rnd() < 0.5 ? 'rgba(52,84,56,.35)' : 'rgba(8,12,9,.35)';
      g.beginPath(); g.ellipse(x, y, 1.2 + rnd() * 3, 1 + rnd() * 2, rnd() * 3, 0, TAU); g.fill();
    }
    g.strokeStyle = 'rgba(70,110,74,.25)'; g.lineWidth = 1.2;
    for (let i = 0; i < 14; i++) {
      const x = rnd() * s, y = rnd() * s;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x - 2, y - 5); g.moveTo(x, y); g.lineTo(x + 1, y - 6); g.moveTo(x, y); g.lineTo(x + 3, y - 4); g.stroke();
    }
    g.strokeStyle = 'rgba(255,255,255,.035)'; g.lineWidth = 2;
    g.strokeRect(0, 0, s, s);
    return ctx.createPattern(c, 'repeat');
  })();

  function drawRock(o) {
    const p = o.pts;
    ctx.save();
    ctx.translate(o.x, o.y);
    ctx.fillStyle = 'rgba(0,0,0,.35)';
    ctx.beginPath();
    for (let i = 0; i < p.length; i += 2) { const x = p[i] + 7, y = p[i + 1] + 10; i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
    ctx.closePath(); ctx.fill();
    const shade = Math.round(56 + o.sh * 14);
    ctx.fillStyle = `rgb(${shade},${shade + 4},${shade + 14})`;
    ctx.strokeStyle = '#1C1E25'; ctx.lineWidth = 4; ctx.lineJoin = 'round';
    ctx.beginPath();
    for (let i = 0; i < p.length; i += 2) { i ? ctx.lineTo(p[i], p[i + 1]) : ctx.moveTo(p[i], p[i + 1]); }
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = `rgba(255,255,255,.08)`;
    ctx.beginPath();
    for (let i = 0; i < p.length; i += 2) { const x = p[i] * 0.66 - o.r * 0.12, y = p[i + 1] * 0.66 - o.r * 0.16; i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,.25)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(p[2] * 0.3, p[3] * 0.3); ctx.lineTo(p[2] * 0.75, p[3] * 0.75); ctx.lineTo(p[4] * 0.85, p[5] * 0.85); ctx.stroke();
    ctx.restore();
  }

  function blobPath(o, k, ox, oy) {
    ctx.beginPath();
    for (const [x, y, r] of o.blobs) { ctx.moveTo(x + r * ox + r * k, y + r * oy); ctx.arc(x + r * ox, y + r * oy, r * k, 0, TAU); }
  }
  function drawBush(o, faded) {
    ctx.save();
    ctx.translate(o.x, o.y);
    if (faded) {
      // ha benne állsz: áttetsző lomb, hogy lásd magad
      ctx.globalAlpha = 0.45;
      ctx.fillStyle = '#21572F'; blobPath(o, 1, 0, 0); ctx.fill();
      ctx.globalAlpha = 0.3;
      ctx.fillStyle = '#2E7240'; blobPath(o, 0.38, -0.25, -0.3); ctx.fill();
      ctx.globalAlpha = 0.8;
    } else {
      ctx.globalAlpha = 0.97;
      ctx.fillStyle = '#163D22'; blobPath(o, 1, 0, 0); ctx.fill();
      ctx.fillStyle = '#21572F'; blobPath(o, 0.78, -0.12, -0.15); ctx.fill();
      ctx.fillStyle = '#2E7240'; blobPath(o, 0.38, -0.25, -0.3); ctx.fill();
    }
    ctx.fillStyle = '#E11D48';
    for (const [x, y] of o.berries) { ctx.beginPath(); ctx.arc(x, y, 3.2, 0, TAU); ctx.fill(); }
    ctx.restore();
  }

  function drawArcher(a, alpha) {
    const t = now();
    const [main, dark, light] = a.colors;
    ctx.save();
    ctx.translate(a.x, a.y);
    let ga = alpha;
    if (a.prot) ga *= 0.45 + 0.35 * Math.sin(t / 90);
    ctx.globalAlpha = ga;
    // árnyék
    ctx.fillStyle = 'rgba(0,0,0,.35)';
    ctx.beginPath(); ctx.ellipse(4, 7, AR * 1.05, AR * 0.9, 0, 0, TAU); ctx.fill();
    ctx.rotate(a.ang);
    // tegez a háton
    ctx.fillStyle = '#5B3A1E';
    ctx.save(); ctx.rotate(2.5);
    ctx.fillRect(AR * 0.35, -5, 16, 10);
    ctx.fillStyle = '#E7D3A8';
    ctx.fillRect(AR * 0.35 + 14, -4, 5, 2); ctx.fillRect(AR * 0.35 + 14, 1, 5, 2);
    ctx.restore();
    // test (köpeny)
    ctx.fillStyle = dark;
    ctx.beginPath(); ctx.arc(0, 0, AR, 0, TAU); ctx.fill();
    ctx.fillStyle = main;
    ctx.beginPath(); ctx.arc(-1, 0, AR - 3, 0, TAU); ctx.fill();
    // csuklya
    ctx.fillStyle = dark;
    ctx.beginPath(); ctx.arc(-3, 0, AR * 0.5, 0, TAU); ctx.fill();
    ctx.fillStyle = light; ctx.globalAlpha = ga * 0.5;
    ctx.beginPath(); ctx.arc(-5, -3, AR * 0.22, 0, TAU); ctx.fill();
    ctx.globalAlpha = ga;
    // íj
    const pull = a.pull();
    const bowR = AR + 7, span = 1.05;
    const ex = Math.cos(span) * bowR, ey = Math.sin(span) * bowR;
    const sx = ex - 4 - pull * 14;
    // kezek
    ctx.fillStyle = '#E8B98A';
    ctx.beginPath(); ctx.arc(bowR - 2, 0, 4, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(sx, 0, 3.6, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(ex, -ey); ctx.lineTo(sx, 0); ctx.lineTo(ex, ey); ctx.stroke();
    ctx.strokeStyle = '#7C4A1E'; ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(0, 0, bowR, -span, span); ctx.stroke();
    ctx.strokeStyle = '#B07A3E'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(0, 0, bowR, -span * 0.9, span * 0.9); ctx.stroke();
    if (pull >= 1 || (a.local && a.cd <= 0)) {
      // felhelyezett nyíl
      ctx.strokeStyle = '#E7D3A8'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(sx, 0); ctx.lineTo(bowR + 10, 0); ctx.stroke();
      ctx.fillStyle = '#CBD5E1';
      ctx.beginPath(); ctx.moveTo(bowR + 15, 0); ctx.lineTo(bowR + 8, -3.5); ctx.lineTo(bowR + 8, 3.5); ctx.fill();
    }
    if (a.flash > 0) {
      ctx.globalAlpha = ga * clamp(a.flash / 0.18, 0, 1) * 0.8;
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath(); ctx.arc(0, 0, AR, 0, TAU); ctx.fill();
    }
    ctx.restore();
    ctx.globalAlpha = alpha;
    // élet és szint (képernyőn állandó méret)
    const u = 1 / cam.z;
    const bw = 34 * u, bh = 4.5 * u, by = a.y - AR - 9 * u;
    const frac = clamp(a.hp / a.mh, 0, 1);
    ctx.fillStyle = 'rgba(0,0,0,.55)';
    ctx.fillRect(a.x - bw / 2 - u, by - u, bw + 2 * u, bh + 2 * u);
    ctx.fillStyle = frac > 0.5 ? '#22C55E' : frac > 0.25 ? '#F59E0B' : '#EF4444';
    ctx.fillRect(a.x - bw / 2, by, bw * frac, bh);
    const bx = a.x - bw / 2 - 8 * u;
    ctx.fillStyle = a === me ? '#FBBF24' : '#25252E';
    ctx.beginPath(); ctx.arc(bx, by + bh / 2, 7.5 * u, 0, TAU); ctx.fill();
    ctx.fillStyle = a === me ? '#2A1A02' : '#F4F4F5';
    ctx.font = `800 ${9.5 * u}px -apple-system, Segoe UI, Roboto, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(a.lv), bx, by + bh / 2 + 0.5 * u);
    if (a !== me) {
      ctx.font = `${a.human ? 700 : 600} ${(a.human ? 12.5 : 11) * u}px -apple-system, Segoe UI, Roboto, sans-serif`;
      ctx.fillStyle = a.human ? '#FFFFFF' : 'rgba(255,255,255,.72)';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(a.name, a.x, by - 4 * u);
    }
    ctx.globalAlpha = 1;
  }

  function drawArrow(ar) {
    const sp = ar.spd || 1;
    const ux = ar.vx / sp, uy = ar.vy / sp;
    const L = 30;
    const fade = clamp(ar.left / 80, 0, 1);
    ctx.globalAlpha = fade;
    const tx = ar.x - ux * L, ty = ar.y - uy * L;
    ctx.strokeStyle = '#E7D3A8'; ctx.lineWidth = 2.6; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(ar.x, ar.y); ctx.stroke();
    ctx.fillStyle = '#E2E8F0';
    ctx.beginPath();
    ctx.moveTo(ar.x + ux * 8, ar.y + uy * 8);
    ctx.lineTo(ar.x - uy * 4.5, ar.y + ux * 4.5);
    ctx.lineTo(ar.x + uy * 4.5, ar.y - ux * 4.5);
    ctx.fill();
    ctx.strokeStyle = ar.c; ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(tx + ux * 7, ty + uy * 7); ctx.lineTo(tx - uy * 5, ty + ux * 5);
    ctx.moveTo(tx + ux * 7, ty + uy * 7); ctx.lineTo(tx + uy * 5, ty - ux * 5);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  function drawOrb(x, y, v, ph, t, kind) {
    const r = v >= 3 ? 8 : 6;
    const pr = r * (1 + Math.sin(t * 3 + ph) * 0.12);
    const c = kind ? '#A78BFA' : v >= 3 ? '#FBBF24' : '#38BDF8';
    ctx.fillStyle = c;
    ctx.globalAlpha = 0.18;
    ctx.beginPath(); ctx.arc(x, y, pr * 2.1, 0, TAU); ctx.fill();
    ctx.globalAlpha = 1;
    ctx.beginPath(); ctx.moveTo(x, y - pr * 1.25); ctx.lineTo(x + pr, y); ctx.lineTo(x, y + pr * 1.25); ctx.lineTo(x - pr, y); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.55)';
    ctx.beginPath(); ctx.moveTo(x, y - pr * 1.25); ctx.lineTo(x + pr * 0.45, y - pr * 0.1); ctx.lineTo(x, y); ctx.closePath(); ctx.fill();
  }

  function draw(tm) {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.fillStyle = '#0A0A0D';
    ctx.fillRect(0, 0, W, H);
    const z = cam.z;
    ctx.save();
    ctx.translate(W / 2, H / 2);
    ctx.scale(z, z);
    ctx.translate(-cam.x, -cam.y);
    const vx0 = cam.x - W / 2 / z - 60, vx1 = cam.x + W / 2 / z + 60, vy0 = cam.y - H / 2 / z - 60, vy1 = cam.y + H / 2 / z + 60;
    const inView = (x, y, r) => x + r > vx0 && x - r < vx1 && y + r > vy0 && y - r < vy1;

    ctx.fillStyle = groundPattern;
    ctx.fillRect(-HALF, -HALF, HALF * 2, HALF * 2);
    ctx.lineWidth = 12; ctx.strokeStyle = 'rgba(245,158,11,.25)';
    ctx.strokeRect(-HALF - 6, -HALF - 6, HALF * 2 + 12, HALF * 2 + 12);
    ctx.lineWidth = 3; ctx.strokeStyle = '#F59E0B';
    ctx.strokeRect(-HALF, -HALF, HALF * 2, HALF * 2);

    const t = tm / 1000;
    for (let i = 0; i < ORB_N; i++) {
      const x = nat.x[i] + nat.ox[i], y = nat.y[i] + nat.oy[i];
      if (inView(x, y, 20)) drawOrb(x, y, nat.v[i], nat.ph[i], t, 0);
    }
    for (const f of drops.values()) if (inView(f.x, f.y, 20)) drawOrb(f.x, f.y, f.v >= 3 ? 3 : 1, f.ph, t, 1);

    // célzás
    if (me && me.alive && me.aiming && (state === 'play' || state === 'pick')) {
      const L = me.range;
      const ready = me.cd <= 0;
      ctx.strokeStyle = ready ? 'rgba(251,191,36,.6)' : 'rgba(255,255,255,.3)';
      ctx.lineWidth = 3; ctx.setLineDash([10, 10]);
      const n = 1 + (me.up.multi || 0);
      for (let i = 0; i < n; i++) {
        const a = me.aimAng + (i - (n - 1) / 2) * 0.13;
        ctx.beginPath(); ctx.moveTo(me.x + Math.cos(a) * 30, me.y + Math.sin(a) * 30); ctx.lineTo(me.x + Math.cos(a) * L, me.y + Math.sin(a) * L); ctx.stroke();
      }
      ctx.setLineDash([]);
      ctx.beginPath(); ctx.arc(me.x + Math.cos(me.aimAng) * L, me.y + Math.sin(me.aimAng) * L, 9, 0, TAU); ctx.stroke();
    }

    for (const o of rocks) if (inView(o.x, o.y, o.r + 12)) drawRock(o);
    for (const ar of arrows) if (inView(ar.x, ar.y, 40)) drawArrow(ar);
    for (const a of archers) {
      if (!a.alive || a === me || !inView(a.x, a.y, 60)) continue;
      const vis = state === 'menu' || !me || !me.alive ? a.bush < 0 || visibleTo(a, null) : visibleTo(a, me);
      if (vis) drawArcher(a, a.bush >= 0 ? 0.85 : 1);
    }
    if (me && me.alive) drawArcher(me, 1);
    for (let i = 0; i < bushes.length; i++) {
      const o = bushes[i];
      if (!inView(o.x, o.y, o.r * 1.3)) continue;
      drawBush(o, !!(me && me.alive && me.bush === i));
    }
    for (const p of parts) {
      ctx.globalAlpha = clamp(p.life / p.max, 0, 1);
      ctx.fillStyle = p.c;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, TAU); ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    for (const f of floats) {
      ctx.globalAlpha = clamp(f.life * 2, 0, 1);
      ctx.font = `800 ${15 / cam.z}px -apple-system, Segoe UI, Roboto, sans-serif`;
      ctx.fillStyle = f.c;
      ctx.fillText(f.txt, f.x, f.y);
    }
    ctx.globalAlpha = 1;
    ctx.restore();

    if (hurtFx > 0) {
      const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.7);
      g.addColorStop(0, 'rgba(239,68,68,0)');
      g.addColorStop(1, `rgba(239,68,68,${hurtFx})`);
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    }
    if (state === 'play' || state === 'pause' || state === 'pick') drawControls();
    if (state === 'play' || state === 'pause' || state === 'pick' || state === 'dead') drawMinimap();
  }

  function drawControls() {
    // mozgás
    ctx.fillStyle = 'rgba(255,255,255,.07)';
    ctx.strokeStyle = 'rgba(255,255,255,.22)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(joy.cx, joy.cy, joy.r, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.25)';
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; ctx.beginPath(); ctx.arc(joy.cx + Math.cos(a) * joy.r * 0.78, joy.cy + Math.sin(a) * joy.r * 0.78, 2.5, 0, TAU); ctx.fill(); }
    ctx.fillStyle = joy.active ? 'rgba(251,191,36,.9)' : 'rgba(255,255,255,.5)';
    ctx.beginPath(); ctx.arc(joy.cx + joy.dx, joy.cy + joy.dy, joy.r * 0.42, 0, TAU); ctx.fill();
    // célzás / lövés
    const ready = me && me.alive && me.cd <= 0;
    ctx.fillStyle = aim.active ? 'rgba(251,191,36,.14)' : 'rgba(255,255,255,.07)';
    ctx.strokeStyle = 'rgba(255,255,255,.22)';
    ctx.beginPath(); ctx.arc(aim.cx, aim.cy, aim.r, 0, TAU); ctx.fill(); ctx.stroke();
    if (me && me.alive) {
      const p = me.pull();
      ctx.strokeStyle = ready ? '#FBBF24' : 'rgba(251,191,36,.55)';
      ctx.lineWidth = 4; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.arc(aim.cx, aim.cy, aim.r + 5, -Math.PI / 2, -Math.PI / 2 + TAU * p); ctx.stroke();
    }
    const kx = aim.cx + aim.dx, ky = aim.cy + aim.dy;
    ctx.fillStyle = aim.active ? 'rgba(251,191,36,.95)' : ready ? 'rgba(255,255,255,.6)' : 'rgba(255,255,255,.35)';
    ctx.beginPath(); ctx.arc(kx, ky, aim.r * 0.46, 0, TAU); ctx.fill();
    // íj ikon
    ctx.save();
    ctx.translate(kx, ky);
    ctx.rotate(aim.active && me ? me.aimAng : -Math.PI / 4);
    const s = aim.r * 0.3;
    ctx.strokeStyle = aim.active ? '#2A1A02' : '#18181B'; ctx.lineWidth = 2.6; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(-s * 0.3, 0, s, -1.1, 1.1); ctx.stroke();
    ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(-s * 0.3 + Math.cos(1.1) * s, -Math.sin(1.1) * s); ctx.lineTo(-s * 0.3 + Math.cos(1.1) * s, Math.sin(1.1) * s); ctx.stroke();
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-s * 0.6, 0); ctx.lineTo(s * 1.1, 0); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(s * 1.1, 0); ctx.lineTo(s * 0.75, -s * 0.3); ctx.moveTo(s * 1.1, 0); ctx.lineTo(s * 0.75, s * 0.3); ctx.stroke();
    ctx.restore();
  }

  function drawMinimap() {
    const ms = clamp(Math.min(W, H) * 0.2, 64, 104);
    let x0 = W - safe.r - 12 - ms, y0 = aim.cy - aim.r - 22 - ms;
    if (y0 < lbBottom + 10) { x0 = aim.cx - aim.r - 26 - ms; y0 = H - safe.b - 16 - ms; }   // alacsony képernyőn a lövőgomb mellé
    ctx.fillStyle = 'rgba(26,26,33,.7)';
    ctx.strokeStyle = 'rgba(245,158,11,.45)';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x0, y0, ms, ms, 10) : ctx.rect(x0, y0, ms, ms); ctx.fill(); ctx.stroke();
    const k = ms / (HALF * 2);
    const mx = (x) => x0 + (x + HALF) * k, my = (y) => y0 + (y + HALF) * k;
    ctx.fillStyle = 'rgba(160,165,180,.35)';
    for (const o of rocks) { ctx.beginPath(); ctx.arc(mx(o.x), my(o.y), Math.max(1.2, o.r * k), 0, TAU); ctx.fill(); }
    ctx.fillStyle = 'rgba(46,114,64,.5)';
    for (const o of bushes) { ctx.beginPath(); ctx.arc(mx(o.x), my(o.y), Math.max(1.5, o.r * k), 0, TAU); ctx.fill(); }
    for (const a of archers) {
      if (!a.alive || a === me || !a.human) continue;
      ctx.fillStyle = a.colors[0];
      ctx.beginPath(); ctx.arc(mx(a.x), my(a.y), 2.6, 0, TAU); ctx.fill();
    }
    if (me && me.alive) { ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(mx(me.x), my(me.y), 3.2, 0, TAU); ctx.fill(); }
  }

  /* ───── HUD ───── */

  let hudT = 0;
  let lbBottom = 0;
  function updateHud(dt) {
    hudT -= dt;
    if (hudT > 0) return;
    hudT = 0.25;
    if (me) {
      $('score').textContent = Math.floor(me.score);
      $('lvl').textContent = me.lv;
      $('kills').textContent = me.kills;
      $('xpfill').style.width = `${clamp(me.xp / need(me.lv), 0, 1) * 100}%`;
    }
    const alive = archers.filter((s) => s.alive).sort((a, b) => b.score - a.score);
    const top = alive.slice(0, 5);
    const row = (s, i) => `<div class="lb-row ${s === me ? 'me' : ''} ${s.human ? 'hum' : ''}"><span class="n">${i + 1}</span><span class="dot" style="background:${s.colors[0]}"></span><span class="nm">${esc(s.name)}</span><span class="v">${Math.floor(s.score)}</span></div>`;
    let html = '<div class="lb-title">Ranglista</div>' + top.map(row).join('');
    if (me && me.alive && !top.includes(me)) html += '<div class="lb-sep"></div>' + row(me, alive.indexOf(me));
    $('lb').innerHTML = html;
    lbBottom = $('lb').getBoundingClientRect().bottom;
    if (mode === 'multi') $('code-n').textContent = `${new Set([PID, ...[...peers].filter(([, at]) => now() - at < 3000).map(([p]) => p)]).size} fő`;
  }
  function updateCode() {
    const chip = $('code-chip');
    chip.hidden = mode !== 'multi' || !room;
    if (room) {
      $('code-txt').textContent = room.code;
      $('code-dot').className = 'net-dot ' + (netOnline > 0 ? 'on' : 'off');
    }
  }

  /* ───── Képernyők ───── */

  const show = (id, on) => { $(id).hidden = !on; };
  const OVERLAYS = ['ov-start', 'ov-help', 'ov-join', 'ov-wait', 'ov-dead', 'ov-pause', 'ov-share'];
  const only = (id) => { for (const o of OVERLAYS) show(o, o === id); };

  function myName() {
    const el = $('ov-join').hidden ? $('name') : $('join-name');
    const name = (el.value || '').trim().slice(0, 14) || 'Te';
    localStorage.setItem(LS + 'name', name);
    $('name').value = $('join-name').value = name;
    return name;
  }

  function spawnMe() {
    const name = myName();
    if (me && me.alive) kill(me, null, 'restart');
    if (me) { byId.delete(me.id); archers = archers.filter((s) => s !== me); }
    const p = spawnSpot(700);
    life++;
    const ci = mode === 'multi' ? strHash(PID) % PALETTE.length : 0;
    me = addArcher(new Archer({ id: `${PID}.${life}`, kind: 'me', x: p.x, y: p.y, ang: Math.atan2(-p.y, -p.x), ci, name }));
    cam.x = p.x; cam.y = p.y;
    deadInfo = null;
    pendingPicks = 0; offer = null; pendingShot = null;
    hidePick();
    state = 'play';
    only(null);
    show('hud', true);
    hudT = 0;
    lastT = now();
    updateCode();
  }

  function resetWorld(s) {
    archers = []; byId.clear(); respawnQueue = []; deadIds.clear(); arrows = []; seenArrows.clear(); parts = []; floats = [];
    myRec.e = []; myRec.d = []; myRec.sh = [];
    botRec.e = []; botRec.d = []; botRec.sh = [];
    me = null;
    initWorld(s);
  }

  function playSolo() {
    stopNet();
    mode = 'solo';
    history.replaceState(null, '', location.pathname + brokerQuery(''));
    resetWorld((Math.random() * 2 ** 31) | 0);
    for (let i = 0; i < BOT_SOLO; i++) spawnBot();
    spawnMe();
  }

  function brokerQuery(code) {
    const b = new URLSearchParams(location.search).getAll('broker');
    const q = new URLSearchParams();
    b.forEach((x) => q.append('broker', x));
    if (code) q.set('r', code);
    const s = q.toString();
    return s ? '?' + s : '';
  }
  function roomUrl(code) { return location.origin + location.pathname + brokerQuery(code); }

  function hostGame() {
    myName();
    let code = '';
    for (let i = 0; i < 5; i++) code += CODE_CHARS[(Math.random() * CODE_CHARS.length) | 0];
    mode = 'multi';
    resetWorld((Math.random() * 2 ** 31) | 0);
    startNet(code, true);
    isHost = true;
    room.host = PID;
    room.hostTs = Date.now();
    history.replaceState(null, '', location.pathname + brokerQuery(code));
    for (let i = 0; i < botTarget(); i++) spawnBot();
    spawnMe();
    setTimeout(() => { if (room && room.code === code) openShare(); }, 300);
  }

  function joinGame(code) {
    myName();
    code = (code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
    if (code.length !== 5) { $('join-err').textContent = 'A kód 5 karakter.'; return; }
    $('join-err').textContent = '';
    mode = 'multi';
    resetWorld(0);
    pendingOrbs = null;
    joinReady = false;
    startNet(code, false);
    state = 'joining';
    history.replaceState(null, '', location.pathname + brokerQuery(code));
    $('wait-txt').textContent = `Kapcsolódás a(z) ${code} játékhoz…`;
    only('ov-wait');
    metaWait = setTimeout(() => {
      if (state !== 'joining') return;
      stopNet();
      mode = 'solo';
      state = 'menu';
      history.replaceState(null, '', location.pathname + brokerQuery(''));
      resetWorld((Math.random() * 2 ** 31) | 0);
      for (let i = 0; i < BOT_SOLO; i++) spawnBot();
      $('join-code').value = code;
      $('join-err').textContent = netOnline ? 'Nem találtunk játékot ezzel a kóddal.' : 'Nem sikerült kapcsolódni. Ellenőrizd az internetet.';
      only('ov-join');
    }, 9000);
  }

  function enterPlay() { joinedAt = now(); spawnMe(); }

  function leaveGame() {
    if (me && me.alive) kill(me, null, 'left');
    stopNet();
    mode = 'solo';
    state = 'menu';
    me = null;
    hidePick();
    history.replaceState(null, '', location.pathname + brokerQuery(''));
    resetWorld((Math.random() * 2 ** 31) | 0);
    for (let i = 0; i < BOT_SOLO; i++) spawnBot();
    show('hud', false);
    only('ov-start');
    updateCode();
  }

  function upsHtml() {
    if (!me) return '';
    return UPS.filter((u) => me.up[u.k]).map((u) => `<span>${u.t} <b>${me.up[u.k]}</b></span>`).join('');
  }
  function openMenu() {
    if (state !== 'play' && state !== 'pick') return;
    if (mode === 'solo') { state = 'pause'; $('pause-title').textContent = 'Szünet'; $('pause-sub').textContent = 'A többi íjász is megállt.'; }
    else { $('pause-title').textContent = 'Menü'; $('pause-sub').textContent = 'Közös játékban nincs szünet — az íjászod közben is ott áll!'; }
    $('pause-ups').innerHTML = upsHtml();
    $('share-btn').hidden = mode !== 'multi';
    $('restart').textContent = mode === 'multi' ? 'Kilépés a közös játékból' : 'Új íjász';
    $('pick').hidden = true;
    only('ov-pause');
  }
  function resume() {
    only(null);
    if (state === 'pause') state = 'play';
    lastT = now();
    if (offer && me && me.alive) { $('pick').hidden = false; if (mode === 'solo') state = 'pick'; }
  }

  function openShare() {
    if (!room) return;
    const url = roomUrl(room.code);
    $('share-code').textContent = room.code;
    $('share-url').textContent = url.replace(/^https?:\/\//, '');
    let svg = '';
    try { const q = qrcode(0, 'M'); q.addData(url); q.make(); svg = q.createSvgTag({ cellSize: 4, margin: 0, scalable: true }); } catch (e) {}
    $('share-qr').innerHTML = svg;
    $('share-native').hidden = !navigator.share;
    only('ov-share');
  }

  function showDead() {
    state = 'dead';
    const d = deadInfo;
    const rec = d.score > best;
    if (rec) { best = d.score; localStorage.setItem(LS + 'best', String(best)); }
    $('dead-title').textContent = d.reason === 'left' ? 'Kiléptél' : rec && d.score > 0 ? 'Új rekord!' : 'Eltaláltak!';
    $('dead-sub').textContent = d.reason === 'left' ? 'Közös játékban, ha elhagyod az oldalt, az íjászod kiesik.'
      : d.killer ? `${d.killer} nyila talált el.` : 'Egy nyíl eltalált.';
    $('dead-score').textContent = d.score;
    $('dead-kills').textContent = d.kills;
    $('dead-best').textContent = best;
    $('dead-extra').textContent = `Elért szint: ${d.lv} · Helyezés: #${d.rank}`;
    $('dead-leave').hidden = mode !== 'multi';
    show('hud', false);
    only('ov-dead');
  }

  $('solo').addEventListener('click', playSolo);
  $('host').addEventListener('click', hostGame);
  $('join').addEventListener('click', () => { only('ov-join'); setTimeout(() => $('join-code').focus(), 50); });
  $('help-btn').addEventListener('click', () => only('ov-help'));
  $('help-close').addEventListener('click', () => only('ov-start'));
  $('join-go').addEventListener('click', () => joinGame($('join-code').value));
  $('join-back').addEventListener('click', () => { history.replaceState(null, '', location.pathname + brokerQuery('')); only('ov-start'); });
  $('join-code').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $('join-code').blur(); joinGame($('join-code').value); } });
  $('join-code').addEventListener('input', (e) => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5); });
  $('wait-cancel').addEventListener('click', leaveGame);
  $('again').addEventListener('click', spawnMe);
  $('dead-leave').addEventListener('click', leaveGame);
  $('resume').addEventListener('click', resume);
  $('restart').addEventListener('click', () => (mode === 'multi' ? leaveGame() : spawnMe()));
  $('share-btn').addEventListener('click', openShare);
  $('pause').addEventListener('click', openMenu);
  $('code-chip').addEventListener('click', () => { if (mode === 'solo' && state === 'play') state = 'pause'; openShare(); });
  $('share-close').addEventListener('click', () => { if (state === 'dead') only('ov-dead'); else resume(); });
  $('share-native').addEventListener('click', () => {
    if (!room || !navigator.share) return;
    navigator.share({ title: 'Nyílzápor', text: `Gyere íjászkodni! Kód: ${room.code}`, url: roomUrl(room.code) }).catch(() => {});
  });
  $('name').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $('name').blur(); } });
  $('name').value = $('join-name').value = localStorage.getItem(LS + 'name') || localStorage.getItem('ana:name') || '';
  $('name').addEventListener('input', () => { $('join-name').value = $('name').value; });
  if (best) $('best').textContent = `Rekordod: ${best} pont`;
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) { lastT = now(); return; }
    if (mode === 'solo') { if (state === 'play' || state === 'pick') openMenu(); return; }
    if (me && me.alive) kill(me, null, 'left');
    resignHost();
  });

  /* ───── Fő ciklus ───── */

  let lastT = now();
  let follow = null;

  function step(dt) {
    gt += dt * 1000;
    const t = gnow();
    for (const a of archers) if (a.alive && a.kind === 'bot') botThink(a, dt);
    playerInput();
    for (const a of archers) if (a.alive) moveArcher(a, dt);
    separate();
    for (const ar of arrows) moveArrow(ar, dt, true);
    if (arrows.some((a) => a.dead)) arrows = arrows.filter((a) => !a.dead);
    collect(dt);
    if (hosting()) {
      for (let i = respawnQueue.length - 1; i >= 0; i--) if (t >= respawnQueue[i]) { respawnQueue.splice(i, 1); spawnBot(); }
      const bots = archers.filter((s) => s.alive && s.kind === 'bot').length;
      if (bots + respawnQueue.length < botTarget()) respawnQueue.push(t + rand(1500, 4000));
      if (bots > botTarget() + 1) { const extra = archers.find((s) => s.kind === 'bot' && s.alive); if (extra) kill(extra, null, 'trim'); }
    }
    for (const [id, f] of drops) if (t - f.born > DROP_TTL) drops.delete(id);
    for (const p of parts) { p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.92; p.vy *= 0.92; p.life -= dt; }
    if (parts.length) parts = parts.filter((p) => p.life > 0);
    for (const f of floats) { f.y -= 30 * dt; f.life -= dt; }
    if (floats.length) floats = floats.filter((f) => f.life > 0);
    if (seenArrows.size > 600) { const rt = now(); for (const [id, at] of seenArrows) if (rt - at > 5000) seenArrows.delete(id); }
    if (!net) { myRec.e.length = myRec.d.length = myRec.sh.length = 0; botRec.e.length = botRec.d.length = botRec.sh.length = 0; }
    netTick();
  }

  function frame(tm) {
    const t = now();
    const dt = Math.min(0.05, (t - lastT) / 1000);
    lastT = t;
    const running = state === 'play' || state === 'dead' || state === 'menu' || (state === 'joining' && joinReady);
    if (running) step(dt);
    else if (mode === 'multi' && (state === 'pause' || state === 'pick')) step(dt);
    if (hurtFx > 0) hurtFx -= dt;

    let target = null;
    if (me && me.alive) target = me;
    else if (state === 'menu' || state === 'joining') {
      if (!follow || !follow.alive) follow = archers.filter((s) => s.alive).sort((a, b) => b.score - a.score)[0];
      target = follow;
    }
    const zWant = clamp(Math.sqrt(W * H) / 900, 0.5, 1.1) / (1 + 0.07 * ((me && me.up.range) || 0));
    if (target) {
      let tx = target.x, ty = target.y;
      if (target === me && me.aiming) { tx += Math.cos(me.aimAng) * 70; ty += Math.sin(me.aimAng) * 70; }
      const k = Math.min(1, dt * 6);
      cam.x += (tx - cam.x) * k; cam.y += (ty - cam.y) * k;
    }
    cam.z += (zWant - cam.z) * Math.min(1, dt * 2);

    if ((state === 'play' || state === 'pause' || state === 'pick') && me && !me.alive && deadInfo && gnow() - deadInfo.at > 1100) showDead();
    if (state === 'play' || state === 'pick') updateHud(dt);
    draw(tm);
    requestAnimationFrame(frame);
  }

  resize();
  resetWorld(seed);
  for (let i = 0; i < BOT_SOLO; i++) spawnBot();
  cam.z = clamp(Math.sqrt(W * H) / 900, 0.5, 1.1);
  const startRoom = (new URLSearchParams(location.search).get('r') || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (startRoom.length === 5) { $('join-code').value = startRoom; only('ov-join'); }

  // tesztekhez / hibakereséshez
  window.__nyz = {
    get state() { return state; }, get mode() { return mode; }, get me() { return me; }, get archers() { return archers; },
    get arrows() { return arrows; }, get rocks() { return rocks; }, get bushes() { return bushes; }, get isHost() { return isHost; },
    get seed() { return seed; }, get room() { return room; }, get deadInfo() { return deadInfo; }, get offer() { return offer; },
    get pending() { return pendingPicks; }, get best() { return best; }, nat, drops,
    controls() { return { joy: { x: joy.cx, y: joy.cy, r: joy.r }, aim: { x: aim.cx, y: aim.cy, r: aim.r } }; },
    choose, autoShot, addXp: (v) => me && addXp(me, v), shoot: (ang) => requestShot(ang),
    tp(x, y) { if (me) { me.x = x; me.y = y; me.vx = me.vy = 0; } },
    // gyorsított szimuláció (csak egyedül): n lépés 1/60 mp-enként
    sim(n) { for (let i = 0; i < n; i++) step(1 / 60); },
    worldToScreen(x, y) { return { x: W / 2 + (x - cam.x) * cam.z, y: H / 2 + (y - cam.y) * cam.z }; },
  };
  requestAnimationFrame(frame);
})();
