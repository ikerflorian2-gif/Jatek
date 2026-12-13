// Amőba — sejtfaló ügyességi játék egy kerek "Petri-csészében".
// Egyél pöttyöket, hízz meg, és nyeld le a nálad legalább 25%-kal kisebb amőbákat.
// Osztódással kettéválsz (a fele előrelő), kilövéssel egy darabot lősz ki magadból.
// A tüskés gömbök a nagy amőbákat sok darabra robbantják.
//
// Közös játék kóddal (mint az Anacondában): mindenki a saját sejtjeit futtatja és küldi;
// a gépi amőbákat a házigazda futtatja; az étel és a tüskés gömbök helye közös magból számolódik.
// Hogy ki kit evett meg, azt mindig az "áldozat" telefonja dönti el, és elküldi — így nincs vita.
'use strict';

(() => {
  const TAU = Math.PI * 2;
  const R = 3000;               // a csésze sugara
  const PEL_N = 1200;           // pöttyök alapszáma (1×); a tényleges szám a beállított szorzóból jön
  const VIR_N = 22;             // tüskés gömbök száma
  const VIR_M = 100;
  const VIR_ABSORB = 5000;      // ekkora sejtet a tüskés gömb már nem robbant szét, csak elnyeli
  const MAX_CELLS = 16;
  const START_M = 20;
  const MIN_SPLIT = 36;
  const MIN_EJECT = 35;
  const EJECT_LOSS = 16;
  const EJECT_M = 12;
  const EAT_RATIO = 1.25;
  const BOT_SOLO = 16;
  const BOT_MULTI_DEF = 12;     // a közös játék alapértéke = az automatikus képlet 1 játékosnál
  const FOOD_MIN = 0.1, FOOD_MAX = 10, BOTS_MAX = 40;
  // A gépi amőbák erőssége. Normál = az eredeti viselkedés.
  // think: gondolkodási idő (s), daze: ennyi eséllyel "elbambul", gas: sebesség, mass: kezdő tömeg szorzója,
  // sense/splitAware: milyen messziről (és osztódással elérhető távolságból) veszi észre a veszélyt,
  // hunt/preyK: milyen messze és mekkora zsákmányt üldöz, human: mennyire szereti az embereket üldözni,
  // split: osztódásos támadás esélye, lead: előre célzás,
  // food: ételkeresés sugara, hide: tüskés gömb mögé bújik, avoidVir: nagyként kerüli a tüskés gömböt.
  const LEVELS = [
    { name: 'Könnyű', think: [0.4, 0.65], daze: 0.3, gas: 0.8, mass: 0.6, sense: 90, splitAware: false, fleeAt: 0.004, hunt: 300, preyK: 1.6, human: 0.6, split: [0.03, 0.04], splitMax: 2, splitSafe: false, lead: 0, food: 0.6, hide: false, avoidVir: 0.4 },
    { name: 'Normál', think: [0.12, 0.22], daze: 0, gas: 1, mass: 1, sense: 240, splitAware: false, fleeAt: 0.0015, hunt: 520, preyK: 1.3, human: 1, split: [0.25, 0.3], splitMax: 4, splitSafe: false, lead: 0, food: 1, hide: false, avoidVir: 1 },
    { name: 'Nehéz', think: [0.08, 0.13], daze: 0, gas: 1, mass: 1.25, sense: 280, splitAware: true, fleeAt: 0.0015, hunt: 700, preyK: 1.27, human: 1.6, split: [0.55, 0.25], splitMax: 6, splitSafe: true, lead: 0.4, food: 1.3, hide: true, avoidVir: 1 },
    { name: 'Profi', think: [0.05, 0.08], daze: 0, gas: 1, mass: 1.5, sense: 300, splitAware: true, fleeAt: 0.0015, hunt: 900, preyK: 1.26, human: 2.5, split: [0.85, 0.15], splitMax: 8, splitSafe: true, lead: 0.4, aimSplit: true, food: 1.5, hide: true, avoidVir: 1 },
  ];
  const SEND_MS = 80;
  const BOT_SEND_MS = 100;
  const REC_KEEP = 1500;
  const BLOB_MAX = 600;
  const BLOB_TTL = 120000;
  const SPAWN_SAFE = 2000;
  const SPAWN_IN = 500;          // ms: a frissen megjelent pötty/tüskés gömb ennyi ideig még nem ehető (nem eszi meg rögtön újra az, akinek a belsejében született)
  const RIM = 110;               // a sejt csak a pereme közelében eszik (amit besöpör); a mélyen benne született pötty a peremhez érve fogy el
  const REC_MAX = 400;           // ennyi friss evést küldünk el egy üzenetben (a többit az 5 mp-es ételpillanatkép javítja)
  const NS = 'amoeba-r7m2/v2';
  const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

  const PALETTE = [
    ['#38BDF8', '#0369A1', '#BAE6FD'],
    ['#F472B6', '#9D174D', '#FBCFE8'],
    ['#A3E635', '#3F6212', '#D9F99D'],
    ['#FB923C', '#9A3412', '#FED7AA'],
    ['#C084FC', '#6B21A8', '#E9D5FF'],
    ['#FACC15', '#854D0E', '#FEF08A'],
    ['#F87171', '#991B1B', '#FECACA'],
    ['#2DD4BF', '#115E59', '#99F6E4'],
    ['#818CF8', '#3730A3', '#C7D2FE'],
    ['#4ADE80', '#166534', '#BBF7D0'],
    ['#E879F9', '#86198F', '#F5D0FE'],
    ['#FDBA74', '#9A3412', '#FFEDD5'],
  ];
  const PEL_COLORS = ['#38BDF8', '#F472B6', '#A3E635', '#FB923C', '#C084FC', '#FACC15', '#F87171', '#2DD4BF', '#818CF8', '#E879F9'];
  const NAMES = ['Pacni', 'Buborék', 'Zselé', 'Kocsonya', 'Gumicukor', 'Plazma', 'Nyálka', 'Csepp', 'Pöttyös', 'Galuska',
    'Puding', 'Habcsók', 'Gombóc', 'Bogyó', 'Lencse', 'Muffin', 'Mochi', 'Pufi', 'Zabszem', 'Mákos', 'Golyó', 'Sejtike',
    'Amőbi', 'Paramécium', 'Pöszke', 'Gömböc', 'Mazsola', 'Tejbegríz', 'Kakaós', 'Pogácsa'];

  const $ = (id) => document.getElementById(id);
  const cv = $('cv');
  const ctx = cv.getContext('2d');
  let W = 0, H = 0, DPR = 1;
  const safe = { t: 0, r: 0, b: 0, l: 0 };

  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = (arr) => arr[(Math.random() * arr.length) | 0];
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const r1 = (v) => Math.round(v * 10) / 10;
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let tOff = 0;                  // csak a gyorsított teszthez (__amo.ff)
  const now = () => performance.now() + tOff;
  // nagy tömeg rövidítve: 12 345 → 12,3e · 1 234 567 → 1,23M
  const fmtM = (m) => { m = Math.floor(m); return m < 1e4 ? String(m) : m < 1e6 ? (m / 1e3).toFixed(m < 1e5 ? 1 : 0).replace('.', ',') + 'e' : (m / 1e6).toFixed(2).replace('.', ',') + 'M'; };
  function hr(a, b, c, k) {
    let x = (a | 0) ^ Math.imul(b + 1, 0x9E3779B1) ^ Math.imul(c + 7, 0x85EBCA77) ^ Math.imul(k + 13, 0xC2B2AE3D);
    x = Math.imul(x ^ (x >>> 16), 0x45D9F3B);
    x = Math.imul(x ^ (x >>> 16), 0x45D9F3B);
    x ^= x >>> 16;
    return (x >>> 0) / 4294967296;
  }
  const strHash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };

  const PID = (() => {
    let id = sessionStorage.getItem('amo:pid');
    if (!id) { id = 'p' + Math.random().toString(36).slice(2, 10); sessionStorage.setItem('amo:pid', id); }
    return id;
  })();

  const radius = (m) => 4 + Math.sqrt(Math.max(1, m)) * 3.2;
  // nagyon nagyként is el kell érni az ételt: a sebességnek van alsó határa
  const speed = (m) => Math.max(55, 560 / Math.pow(Math.max(1, m), 0.32));
  const mergeDelay = (m) => 9000 + Math.min(m, 1800) * 12;
  // Arányos növekedés: egy pötty értéke a mérettel nő, hogy a duplázódás ideje (~45 mp folyamatos evésnél)
  // kicsiként és óriásként is nagyjából ugyanannyi legyen. eatRate = várható pötty/mp az alap (1×) sűrűségnél:
  // kicsiként a célzott pöttyvadászat, nagyként a test által besöpört sáv dominál.
  const RHO = PEL_N / (Math.PI * R * R);
  // (a csésze nagy részét elfoglaló sejtnél a benne újraszületett pöttyöket is "besöpri" — ezt az 1/(1-A) tag veszi figyelembe)
  const eatRate = (m) => { const r = radius(m), A = Math.min(1, (r / R) ** 2); return speed(m) * (2 * r * RHO + 1.2 * Math.sqrt(RHO)) / (1 - 0.9 * A); };
  const GAIN_K = 0.02;           // ≈ ln2 / duplázódási idő (≈30 mp folyamatos evésnél; a tesztből hangolva)
  const foodGain = (m) => Math.max(1, GAIN_K * m / eatRate(m));
  // biztonsági korlát: a méretarányos többletből másodpercenként legfeljebb a tömeg ennyiszerese jöhet
  // (a robbanáskor szétszóródó darabok vagy a csészét majdnem kitöltő sejt se nőjön robbanásszerűen)
  const GROW_CAP = 0.05;
  const VIR_R = radius(VIR_M);
  // a csésze ~80%-át kitöltő gépi amőba kipukkad (sok kilőtt darabkára esik szét, és később kicsiként tér vissza),
  // különben egy gép a teljes csészét elfoglalná, és senki sem tudna újraéledni
  const BOT_POP_M = Math.pow((0.9 * R - 4) / 3.2, 2);

  /* ───── Játékosok és sejtek ───── */

  // kind: 'me', 'bot' (nálunk fut), 'remote' (más játékos), 'rbot' (a házigazdánál futó gépi)
  class Owner {
    constructor(o) {
      this.id = o.id;
      this.pid = o.pid || PID;
      this.kind = o.kind;
      this.name = o.name;
      this.ci = o.ci;
      this.colors = PALETTE[o.ci % PALETTE.length];
      this.cells = [];
      this.alive = true;
      this.aim = { x: 0, y: 0, m: 0 };
      this.dir = { x: 1, y: 0 };
      this.think = 0;
      this.peak = 0;
      this.netT = now();
      this.born = now();
      this.cellN = 0;
      this.ejN = 0;
      this.killer = null;
      this.fb = 0;            // a méretarányos növekedés kerete (lásd GROW_CAP)
      this.mergeUntil = 0;    // eddig húzódnak össze a darabok (Összeolvadás gomb)
    }
    get local() { return this.kind === 'me' || this.kind === 'bot'; }
    get human() { return this.kind === 'me' || this.kind === 'remote'; }
    get mass() { let m = 0; for (const c of this.cells) m += c.m; return m; }
    center() {
      let x = 0, y = 0, m = 0;
      for (const c of this.cells) { x += c.x * c.m; y += c.y * c.m; m += c.m; }
      return m ? { x: x / m, y: y / m } : { x: 0, y: 0 };
    }
    biggest() { let b = null; for (const c of this.cells) if (!b || c.m > b.m) b = c; return b; }
    newCell(x, y, m, id) {
      const c = { id: id || `${this.id}:${this.cellN++}`, x, y, m, r: radius(m), vx: 0, vy: 0, mergeAt: 0, tx: x, ty: y, evx: 0, evy: 0, rt: now(), seed: 0, owner: this };
      c.seed = (strHash(c.id) % 1000) / 100;
      this.cells.push(c);
      cellById.set(c.id, c);
      return c;
    }
    dropCell(c) {
      const i = this.cells.indexOf(c);
      if (i >= 0) this.cells.splice(i, 1);
      cellById.delete(c.id);
    }
  }

  let owners = [];
  const ownerById = new Map();
  const cellById = new Map();
  let me = null;
  let state = 'menu';
  let mode = 'solo';
  const cam = { x: 0, y: 0, z: 1 };
  let deadInfo = null;
  let respawnQueue = [];
  let best = +localStorage.getItem('amo:best') || 0;
  let life = 0, botN = 0;
  // az aktuális pálya beállításai (közös játékban a házigazdáé); bots: null = automatikus
  const world = { food: 1, bots: BOT_SOLO, lv: 1 };

  function addOwner(o) { owners.push(o); ownerById.set(o.id, o); return o; }
  function removeOwner(o) {
    o.alive = false;
    for (const c of o.cells) cellById.delete(c.id);
    o.cells = [];
    ownerById.delete(o.id);
    owners = owners.filter((x) => x !== o);
  }

  /* ───── Étel, kilőtt darabok, tüskés gömbök ───── */

  let seed = (Math.random() * 2 ** 31) | 0;
  const foodCount = (f) => Math.max(1, Math.round(PEL_N * f));
  let pelN = 0;
  const pel = { x: null, y: null, g: null, c: null, r: null, t: null };   // t: mikor jelent meg (helyi idő, ms)
  // Rács a pöttyökhöz: az evés, a gépek ételkeresése és a rajzolás csak a közeli cellákat nézi.
  const GS = 120, GN = Math.ceil((2 * R) / GS) + 1;
  const gHead = new Int32Array(GN * GN);
  let gNext = null, gPrev = null, gBk = null;
  const gi = (v) => clamp(((v + R) / GS) | 0, 0, GN - 1);
  function gDel(i) {
    const b = gBk[i]; if (b < 0) return;
    const p = gPrev[i], n = gNext[i];
    if (p >= 0) gNext[p] = n; else gHead[b] = n;
    if (n >= 0) gPrev[n] = p;
    gBk[i] = -1;
  }
  function gIns(i) {
    const b = gi(pel.y[i]) * GN + gi(pel.x[i]);
    gBk[i] = b; gPrev[i] = -1; gNext[i] = gHead[b];
    if (gHead[b] >= 0) gPrev[gHead[b]] = i;
    gHead[b] = i;
  }
  function allocFood(n) {
    pelN = n;
    if (!pel.x || pel.x.length !== n) {
      pel.x = new Float32Array(n); pel.y = new Float32Array(n); pel.g = new Int32Array(n); pel.c = new Uint8Array(n); pel.r = new Float32Array(n); pel.t = new Float64Array(n);
      gNext = new Int32Array(n); gPrev = new Int32Array(n); gBk = new Int32Array(n);
    }
    gHead.fill(-1); gBk.fill(-1);
  }
  const vir = { x: new Float32Array(VIR_N), y: new Float32Array(VIR_N), g: new Int32Array(VIR_N), rot: new Float32Array(VIR_N), t: new Float64Array(VIR_N) };
  const blobs = new Map();

  function pelPos(i) {
    const g = pel.g[i];
    const a = hr(seed, i, g, 1) * TAU, d = Math.sqrt(hr(seed, i, g, 2)) * (R - 20);
    gDel(i);
    pel.x[i] = Math.cos(a) * d; pel.y[i] = Math.sin(a) * d;
    pel.c[i] = (hr(seed, i, g, 3) * PEL_COLORS.length) | 0;
    pel.r[i] = 4.5 + hr(seed, i, g, 4) * 2;
    pel.t[i] = now();
    gIns(i);
  }
  function virPos(i) {
    const g = vir.g[i];
    const a = hr(seed, i + 5000, g, 1) * TAU, d = (0.12 + 0.82 * Math.sqrt(hr(seed, i + 5000, g, 2))) * (R - 150);
    vir.x[i] = Math.cos(a) * d; vir.y[i] = Math.sin(a) * d;
    vir.rot[i] = hr(seed, i + 5000, g, 3) * TAU;
    vir.t[i] = now();
  }
  function initFood(s) {
    seed = s | 0;
    allocFood(foodCount(world.food));
    pel.g.fill(0); vir.g.fill(0);
    for (let i = 0; i < pelN; i++) pelPos(i);
    for (let i = 0; i < VIR_N; i++) virPos(i);
    pel.t.fill(0); vir.t.fill(0);
    blobs.clear();
  }
  function pelEaten(i, g) { if (!(i >= 0 && i < pelN) || pel.g[i] > g) return false; pel.g[i] = g + 1; pelPos(i); return true; }
  function virEaten(i, g) { if (i < 0 || i >= VIR_N || vir.g[i] > g) return false; vir.g[i] = g + 1; virPos(i); return true; }
  function addBlob(id, x, y, m, ci, sx, sy) {
    if (blobs.has(id) || blobs.size >= BLOB_MAX) return;
    blobs.set(id, { x, y, m, ci, r: radius(m) * 0.75, sx: sx == null ? x : sx, sy: sy == null ? y : sy, born: now() });
  }
  function blobPos(b, t) {
    const k = clamp((t - b.born) / 350, 0, 1), e = 1 - (1 - k) * (1 - k) * (1 - k);
    return { x: b.sx + (b.x - b.sx) * e, y: b.sy + (b.y - b.sy) * e };
  }

  const myRec = { e: [], d: [], nd: [], v: [] };
  const botRec = { e: [], d: [], nd: [], v: [] };
  const recFor = (o) => (o.kind === 'me' ? myRec : botRec);
  function recent(list) {
    const t = now() - REC_KEEP;
    let k = 0;
    while (k < list.length && list[k][list[k].length - 1] < t) k++;
    if (list.length - k > REC_MAX * 2) k = list.length - REC_MAX * 2;   // óriásként nagyon sokat eszünk: a régieket eldobjuk
    if (k) list.splice(0, k);
    const from = Math.max(0, list.length - REC_MAX);
    const out = new Array(list.length - from);
    for (let j = from; j < list.length; j++) out[j - from] = list[j].slice(0, -1);
    return out;
  }
  function applyItems(o) {
    if (Array.isArray(o.e)) for (const [i, g] of o.e) pelEaten(i, g);
    if (Array.isArray(o.v)) for (const [i, g] of o.v) virEaten(i, g);
    if (Array.isArray(o.d)) for (const [id] of o.d) blobs.delete(id);
    if (Array.isArray(o.nd)) for (const [id, x, y, m, ci, sx, sy] of o.nd) addBlob(id, x, y, m, ci, sx, sy);
  }

  function safeSpot() {
    let bestP = null, bestS = -Infinity;
    for (let t = 0; t < 40; t++) {
      const a = Math.random() * TAU, d = Math.sqrt(Math.random()) * R * 0.85;
      const x = Math.cos(a) * d, y = Math.sin(a) * d;
      let near = Infinity;
      for (const o of owners) {
        if (o === me) continue;
        for (const c of o.cells) {
          const dd = Math.hypot(c.x - x, c.y - y) - c.r * (c.m > START_M * 1.2 ? 3 : 1);
          if (dd < near) near = dd;
        }
      }
      for (let i = 0; i < VIR_N; i++) near = Math.min(near, Math.hypot(vir.x[i] - x, vir.y[i] - y) - VIR_R - 20);
      if (near > 250) return { x, y };
      if (near > bestS) { bestS = near; bestP = { x, y }; }
    }
    return bestP;
  }

  function spawnBot(lv) {
    const p = safeSpot();
    if (lv == null) lv = world.lv;
    const roll = Math.random();
    const m = (roll < 0.5 ? rand(20, 60) : roll < 0.85 ? rand(60, 200) : rand(200, 600)) * LEVELS[lv].mass;
    const used = new Set(owners.map((o) => o.name));
    let name = pick(NAMES);
    for (let t = 0; t < 10 && used.has(name); t++) name = pick(NAMES);
    const o = addOwner(new Owner({ id: `B${PID.slice(1, 5)}.${botN++}`, kind: 'bot', name, ci: (Math.random() * PALETTE.length) | 0 }));
    o.newCell(p.x, p.y, m);
    o.style = Math.random();      // 0..1: félénk ↔ merész
    o.lv = lv;
    return o;
  }

  function botTarget() {
    if (mode === 'solo') return world.bots == null ? BOT_SOLO : world.bots;
    if (world.bots != null) return world.bots;     // a házigazda fix számot állított be
    const humans = owners.filter((o) => o.human).length + (me && me.alive ? 0 : 1);
    return clamp(14 - humans * 2, 5, 12);
  }

  function resetWorld(s) {
    owners = []; ownerById.clear(); cellById.clear(); respawnQueue = [];
    for (const r of [myRec, botRec]) { r.e = []; r.d = []; r.nd = []; r.v = []; }
    me = null;
    initFood(s);
  }

  /* ───── Mozgás, osztódás, kilövés ───── */

  function aimDir(o) {
    const l = Math.hypot(o.aim.x, o.aim.y);
    if (l > 0.01) { o.dir.x = o.aim.x / l; o.dir.y = o.aim.y / l; }
    return o.dir;
  }

  // Összeolvadás: a saját darabok a legnagyobb felé húzódnak, és a szokásos várakozás nélkül összeolvadnak
  const MERGE_PULL_MS = 900;
  function mergeAll(o) {
    if (!o || !o.alive || o.cells.length < 2) return;
    const t = now();
    o.mergeUntil = t + MERGE_PULL_MS;
    for (const c of o.cells) c.mergeAt = Math.min(c.mergeAt, t + 450);   // előbb látszódjon az összehúzódás, aztán olvadjanak össze
  }

  function split(o) {
    if (!o.alive) return;
    const t = now();
    const d = aimDir(o);
    const list = o.cells.slice().sort((a, b) => b.m - a.m);
    for (const c of list) {
      if (o.cells.length >= MAX_CELLS) break;
      if (c.m < MIN_SPLIT) continue;
      const half = c.m / 2;
      c.m = half;
      const nc = o.newCell(c.x + d.x * c.r * 0.3, c.y + d.y * c.r * 0.3, half);
      const v0 = 4.5 * (radius(half) * 3.2 + 140);
      nc.vx = d.x * v0; nc.vy = d.y * v0;
      c.mergeAt = nc.mergeAt = t + mergeDelay(half * 2);
    }
  }

  function eject(o) {
    if (!o.alive) return;
    const d = aimDir(o);
    const t = now();
    for (const c of o.cells) {
      if (c.m < MIN_EJECT) continue;
      c.m -= EJECT_LOSS;
      const a = Math.atan2(d.y, d.x) + rand(-0.12, 0.12);
      const sx = c.x + Math.cos(a) * (c.r + 4), sy = c.y + Math.sin(a) * (c.r + 4);
      const dist = 170 + rand(0, 40);
      let ex = sx + Math.cos(a) * dist, ey = sy + Math.sin(a) * dist;
      const de = Math.hypot(ex, ey);
      if (de > R - 10) { ex *= (R - 10) / de; ey *= (R - 10) / de; }
      const id = `${o.id}:e${o.ejN++}`;
      const item = [id, Math.round(ex), Math.round(ey), EJECT_M, o.ci, Math.round(sx), Math.round(sy)];
      addBlob(...item);
      recFor(o).nd.push([...item, t]);
    }
  }

  function explode(o, c) {
    // tüskés gömb: sok darabra robban
    const t = now();
    const room = MAX_CELLS - o.cells.length;
    if (room <= 0) return;
    const n = Math.min(room, Math.max(3, Math.floor(c.m / 40)), 12);
    const piece = c.m / (n + 1);
    c.m = piece;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * TAU + rand(-0.2, 0.2);
      const nc = o.newCell(c.x + Math.cos(a) * c.r * 0.3, c.y + Math.sin(a) * c.r * 0.3, piece);
      const v0 = 4.5 * (radius(piece) * 2.2 + 80);
      nc.vx = Math.cos(a) * v0; nc.vy = Math.sin(a) * v0;
      nc.mergeAt = t + mergeDelay(piece * (n + 1));
    }
    c.mergeAt = t + mergeDelay(piece * (n + 1));
  }

  function updateLocal(o, dt, t) {
    const cs = o.cells;
    const om = o.mass;
    const pulling = o.mergeUntil > t && cs.length > 1;
    if (pulling) {
      const big = o.biggest();
      const k = Math.min(1, dt * 5);
      for (const c of cs) {
        if (c === big) continue;
        c.vx *= 0.5; c.vy *= 0.5;
        c.x += (big.x - c.x) * k; c.y += (big.y - c.y) * k;
      }
    } else if (o.mergeUntil) o.mergeUntil = 0;
    o.fb = Math.min(om * GROW_CAP * 2, (o.fb || 0) + om * GROW_CAP * dt);
    const ctr = o.center();
    const mag = clamp(o.aim.m, 0, 1);
    const d = aimDir(o);
    for (const c of cs) {
      const sp = speed(c.m) * mag;
      c.x += (d.x * sp + c.vx) * dt;
      c.y += (d.y * sp + c.vy) * dt;
      const k = Math.exp(-dt * 4.5);
      c.vx *= k; c.vy *= k;
      if (cs.length > 1) {   // a darabok összetartanak
        const pull = Math.min(1, dt * 0.9);
        c.x += (ctr.x - c.x) * pull * 0.6; c.y += (ctr.y - c.y) * pull * 0.6;
      }
    }
    // saját darabok: taszítás, illetve összeolvadás
    for (let i = 0; i < cs.length; i++) {
      for (let j = i + 1; j < cs.length; j++) {
        const a = cs[i], b = cs[j];
        const dx = b.x - a.x, dy = b.y - a.y;
        const dd = Math.sqrt(dx * dx + dy * dy) || 0.01;
        if (t >= a.mergeAt && t >= b.mergeAt) {
          if (dd < (a.r + b.r) * 0.45) {
            const [big, small] = a.m >= b.m ? [a, b] : [b, a];
            big.m += small.m;
            o.dropCell(small);
            j--; if (small === a) { i--; break; }
          }
          continue;
        }
        const minD = a.r + b.r;
        if (dd < minD && Math.hypot(a.vx, a.vy) < 150 && Math.hypot(b.vx, b.vy) < 150) {
          const ov = (minD - dd) * Math.min(1, dt * 12);
          const nx = dx / dd, ny = dy / dd, tm = a.m + b.m;
          a.x -= nx * ov * (b.m / tm); a.y -= ny * ov * (b.m / tm);
          b.x += nx * ov * (a.m / tm); b.y += ny * ov * (a.m / tm);
        }
      }
    }
    for (const c of cs) {
      const dc = Math.hypot(c.x, c.y), lim = Math.max(0, R - c.r * 0.5);   // a csészénél nagyobb sejt középen marad
      if (dc > lim) { const k = dc > 1e-6 ? lim / dc : 0; c.x *= k; c.y *= k; c.vx *= 0.5; c.vy *= 0.5; }
      c.r += (radius(c.m) - c.r) * Math.min(1, dt * 8);
    }
  }

  function updateRemote(o, dt, t) {
    const k = Math.min(1, dt * 10);
    for (const c of o.cells) {
      const age = Math.min(0.25, (t - c.rt) / 1000);
      const tx = c.tx + c.evx * age, ty = c.ty + c.evy * age;
      c.x += (tx - c.x) * k; c.y += (ty - c.y) * k;
      c.r += (radius(c.m) - c.r) * Math.min(1, dt * 8);
    }
  }

  function applyCells(o, list) {
    const t = now();
    const seen = new Set();
    for (const [cid, x, y, m] of list) {
      seen.add(cid);
      let c = cellById.get(cid);
      if (c && c.owner !== o) continue;
      if (!c) { c = o.newCell(x, y, m, cid); c.r = radius(m); }
      else {
        const dts = Math.max(0.03, (t - c.rt) / 1000);
        const vx = (x - c.tx) / dts, vy = (y - c.ty) / dts;
        c.evx = clamp(c.evx * 0.4 + vx * 0.6, -900, 900); c.evy = clamp(c.evy * 0.4 + vy * 0.6, -900, 900);
        if (Math.hypot(x - c.x, y - c.y) > 600) { c.x = x; c.y = y; }
      }
      c.tx = x; c.ty = y; c.m = m; c.rt = t;
    }
    for (const c of o.cells.slice()) if (!seen.has(c.id)) o.dropCell(c);
  }

  /* ───── Evés ───── */

  function eat(dt, t) {
    for (const o of owners) {
      if (!o.alive || !o.local) continue;
      if (o.kind === 'bot' && !hosting()) continue;
      const rec = recFor(o);
      for (const c of o.cells.slice()) {
        if (!o.cells.includes(c)) continue;
        const r = c.r, rr = r * r, born = t - SPAWN_IN, ri = Math.max(0, r - RIM), ri2 = ri * ri;
        let ate = 0;
        // pöttyök (csak a sejt körüli rácscellák)
        const gx0 = gi(c.x - r), gx1 = gi(c.x + r), gy1 = gi(c.y + r);
        for (let gy = gi(c.y - r); gy <= gy1; gy++) {
          for (let gx = gx0; gx <= gx1; gx++) {
            for (let i = gHead[gy * GN + gx], nx; i >= 0; i = nx) {
              nx = gNext[i];
              const dx = pel.x[i] - c.x; if (dx > r || dx < -r) continue;
              const dy = pel.y[i] - c.y; if (dy > r || dy < -r) continue;
              const d2 = dx * dx + dy * dy;
              if (d2 < rr && d2 >= ri2 && pel.t[i] <= born) { ate++; rec.e.push([i, pel.g[i], t]); pelEaten(i, pel.g[i]); }
            }
          }
        }
        if (ate) {
          const extra = Math.min(ate * (foodGain(c.m) - 1), Math.max(0, o.fb));
          o.fb -= extra;
          c.m += ate + extra;
        }
        // kilőtt darabok
        for (const [id, b] of blobs) {
          if (t - b.born < 300) continue;
          const dx = b.x - c.x, dy = b.y - c.y;
          if (dx * dx + dy * dy < (r - b.r * 0.3) ** 2 && c.m > b.m * 1.1) { c.m += b.m; rec.d.push([id, t]); blobs.delete(id); }
        }
        // tüskés gömbök
        if (c.m >= VIR_M * 1.33) {
          for (let i = 0; i < VIR_N; i++) {
            const dx = vir.x[i] - c.x, dy = vir.y[i] - c.y;
            const d2 = dx * dx + dy * dy;
            if (d2 < (r - VIR_R * 0.3) ** 2 && d2 >= ri2 && vir.t[i] <= born) {
              rec.v.push([i, vir.g[i], t]);
              virEaten(i, vir.g[i]);
              c.m += VIR_M * 0.5;
              if (c.m < VIR_ABSORB) explode(o, c);
              break;
            }
          }
        }
      }
    }
    // sejt a sejtet: mindig az áldozat oldalán döntünk
    for (const o of owners) {
      if (!o.alive || !o.local) continue;
      if (o.kind === 'bot' && !hosting()) continue;
      if (t - o.born < SPAWN_SAFE) continue;     // frissen született (játékos vagy gép): még nem nyelhető le
      for (const c of o.cells.slice()) {
        let eater = null;
        for (const p of owners) {
          if (p === o || !p.alive) continue;
          for (const d of p.cells) {
            if (d.m < c.m * EAT_RATIO) continue;
            const lim = d.r - c.r * 0.35;
            if (lim <= 0) continue;
            const dx = d.x - c.x, dy = d.y - c.y;
            if (dx * dx + dy * dy < lim * lim) { eater = d; break; }
          }
          if (eater) break;
        }
        if (!eater) continue;
        o.dropCell(c);
        const p = eater.owner;
        if (p.local && (p.kind === 'me' || hosting())) eater.m += c.m;
        else if (net) net.pub('x', { eid: Math.random().toString(36).slice(2, 10), v: c.id, vo: o.id, by: eater.id, m: r1(c.m) }, { qos: 1 });
        if (!o.cells.length) ownerDied(o, p.name);
      }
    }
  }

  function popBot(o) {
    const p = o.center(), t = now(), m = o.mass, rad = radius(m);
    for (let k = 0; k < 48; k++) {
      const a = Math.random() * TAU, d = Math.sqrt(Math.random()) * rad * 0.9;
      let x = p.x + Math.cos(a) * d, y = p.y + Math.sin(a) * d;
      const dc = Math.hypot(x, y); if (dc > R - 10) { x *= (R - 10) / dc; y *= (R - 10) / dc; }
      const item = [`${o.id}:p${k}`, Math.round(x), Math.round(y), EJECT_M * 2, o.ci, Math.round(p.x), Math.round(p.y)];
      addBlob(...item);
      botRec.nd.push([...item, t]);
    }
    removeOwner(o);
  }

  function ownerDied(o, killerName) {
    o.alive = false;
    if (o.kind === 'me') {
      deadInfo = { killer: killerName, peak: Math.floor(o.peak), rank: rankOf(o), at: now() };
      if (navigator.vibrate) try { navigator.vibrate(160); } catch (e) {}
    } else if (o.kind === 'bot') {
      removeOwner(o);      // pótlás a step()-ben, csak ha kevesebb a gép a beállítottnál
    }
  }

  function rankOf(o) {
    const list = owners.filter((x) => x.alive || x === o).sort((a, b) => (b === o ? b.peak : b.mass) - (a === o ? a.peak : a.mass));
    return list.indexOf(o) + 1;
  }

  /* ───── Gépi amőbák ───── */

  // egy sejt becsült sebessége (az előre célzáshoz)
  function cellVel(d) {
    const o = d.owner;
    if (o.local) { const sp = speed(d.m) * clamp(o.aim.m, 0, 1); return { x: o.dir.x * sp + d.vx, y: o.dir.y * sp + d.vy }; }
    return { x: d.evx, y: d.evy };
  }

  function botThink(o, dt) {
    o.think -= dt;
    if (o.think > 0) return;
    const L = LEVELS[o.lv] || LEVELS[1];
    o.think = rand(L.think[0], L.think[1]);
    const c0 = o.biggest();
    if (!c0) return;
    if (L.daze && Math.random() < L.daze) { o.aim.m = L.gas; return; }   // elbambul: megy tovább, amerre eddig
    const ctr = o.center();
    let fx = 0, fy = 0, threat = 0;
    let prey = null, preyScore = 0;
    let halfRisk = false;     // van-e a közelben, aki a kilőtt felünket megenné
    for (const p of owners) {
      if (p === o || !p.alive) continue;
      const canSplit = L.splitAware && p.cells.length < MAX_CELLS;
      for (const d of p.cells) {
        const dx = d.x - ctr.x, dy = d.y - ctr.y;
        const dist = Math.hypot(dx, dy) || 1;
        if (L.splitSafe && d.m >= c0.m * 0.5 * EAT_RATIO && dist < d.r + c0.r + 650) halfRisk = true;
        // veszély: aki minket meg tud enni (az okosabbak az osztódással elérhető távolságot is számolják)
        const sr = canSplit && d.m >= MIN_SPLIT ? radius(d.m / 2) * 3.2 + 140 : 0;
        let danger = false;
        for (const c of o.cells) {
          const dd = Math.hypot(d.x - c.x, d.y - c.y);
          if (d.m >= c.m * EAT_RATIO && dd < d.r + c.r + L.sense + d.r * 1.5) { danger = true; break; }
          if (sr && d.m / 2 >= c.m * EAT_RATIO && dd < d.r + c.r + sr + 80) { danger = true; break; }
        }
        if (danger) {
          const w = (d.m / c0.m) / dist;
          fx -= dx / dist * w; fy -= dy / dist * w; threat += w;
          continue;
        }
        if (c0.m >= d.m * L.preyK && dist < L.hunt + c0.r) {
          const s = d.m / dist * (p.human ? L.human : 1);
          if (s > preyScore) { preyScore = s; prey = d; }
        }
      }
    }
    // a szélétől is távol tartjuk
    const dc = Math.hypot(ctr.x, ctr.y);
    if (dc > R - 250) { fx -= ctr.x / dc * 0.02; fy -= ctr.y / dc * 0.02; threat += 0.01; }
    if (threat > L.fleeAt && (o.style < 0.7 || !prey)) {
      // kicsiként a tüskés gömb mögé bújik (a nagy üldöző abba nem mer belemenni)
      if (L.hide && c0.m < VIR_M * 1.2) {
        const fl = Math.hypot(fx, fy) || 1;
        let vb = -1, vd = 520;
        for (let i = 0; i < VIR_N; i++) {
          const vx = vir.x[i] - c0.x, vy = vir.y[i] - c0.y, d = Math.hypot(vx, vy) || 1;
          if (d < vd && (vx * fx + vy * fy) / (d * fl) > -0.2) { vd = d; vb = i; }
        }
        if (vb >= 0) { fx = fx / fl + (vir.x[vb] - c0.x) / vd * 0.9; fy = fy / fl + (vir.y[vb] - c0.y) / vd * 0.9; }
      }
      o.aim.x = fx; o.aim.y = fy; o.aim.m = L.gas;
      return;
    }
    if (prey) {
      let px = prey.x, py = prey.y;
      const v = L.lead || L.aimSplit ? cellVel(prey) : null;
      if (L.lead) {
        const tl = Math.min(0.7, Math.hypot(px - c0.x, py - c0.y) / speed(c0.m)) * L.lead;
        px += v.x * tl; py += v.y * tl;
      }
      o.aim.x = px - c0.x; o.aim.y = py - c0.y; o.aim.m = L.gas;
      const dist = Math.hypot(o.aim.x, o.aim.y);
      const reach = radius(c0.m / 2) * 3.2 + 140 + c0.r;
      if (c0.m / 2 >= prey.m * EAT_RATIO * 1.05 && dist < reach && o.cells.length < L.splitMax &&
          (!L.splitSafe || (threat < L.fleeAt * 0.5 && !halfRisk)) && Math.random() < L.split[0] + o.style * L.split[1]) {
        // a profi oda lő, ahol a zsákmány a kilőtt fél érkezésekor lesz (~0,3 s)
        if (L.aimSplit) { o.aim.x = prey.x + v.x * 0.3 - c0.x; o.aim.y = prey.y + v.y * 0.3 - c0.y; }
        split(o);
      }
      return;
    }
    // étel: a legjobb pötty a közelben (tüskés gömböt nagyként kerüljük)
    let bx = 0, by = 0, bs = 0;
    const range = (360 + c0.r * 2) * L.food;
    const ri = Math.max(0, c0.r - RIM), ri2 = ri * ri;     // a saját belsejében lévőt úgysem eszi meg
    const gx0 = gi(c0.x - range), gx1 = gi(c0.x + range), gy1 = gi(c0.y + range);
    for (let gy = gi(c0.y - range); gy <= gy1; gy++) {
      for (let gx = gx0; gx <= gx1; gx++) {
        for (let i = gHead[gy * GN + gx]; i >= 0; i = gNext[i]) {
          const dx = pel.x[i] - c0.x, dy = pel.y[i] - c0.y;
          if (dx > range || dx < -range || dy > range || dy < -range || dx * dx + dy * dy < ri2) continue;
          const s = 1 / (Math.hypot(dx, dy) + 30);
          if (s > bs) { bs = s; bx = dx; by = dy; }
        }
      }
    }
    for (const b of blobs.values()) {
      const dx = b.x - c0.x, dy = b.y - c0.y;
      if (Math.abs(dx) > range || Math.abs(dy) > range) continue;
      const s = b.m / (Math.hypot(dx, dy) + 30);
      if (s > bs) { bs = s; bx = dx; by = dy; }
    }
    if (bs > 0) { o.aim.x = bx; o.aim.y = by; } else { o.aim.x = -ctr.x + rand(-300, 300); o.aim.y = -ctr.y + rand(-300, 300); }
    if (c0.m >= VIR_M * 1.33 && c0.m < VIR_ABSORB && o.cells.length < MAX_CELLS && o.style < L.avoidVir) {
      for (let i = 0; i < VIR_N; i++) {
        const dx = vir.x[i] - c0.x, dy = vir.y[i] - c0.y, d = Math.hypot(dx, dy);
        if (d < c0.r + VIR_R + 90) { o.aim.x -= dx / d * 400; o.aim.y -= dy / d * 400; }
      }
    }
    o.aim.m = L.gas;
  }

  /* ───── Hálózat ───── */

  let net = null;
  let room = null;
  let isHost = false;
  let netOnline = 0;
  let seq = 0, botSeq = 0;
  let lastSend = 0, lastBotSend = 0, lastFoodSnap = 0, lastPresence = 0;
  let lastBotMsg = 0, joinedAt = 0;
  const lastSeq = new Map();
  const peers = new Map();
  const seenEv = new Set();
  let pendingFood = null;
  let metaWait = null;
  let joinReady = false;

  const hosting = () => mode === 'solo' || isHost;
  const foodSnap = () => ({ s: seed, n: pelN, g: Array.from(pel.g), vg: Array.from(vir.g) });
  // a megtartott meta-üzenet: mag + a házigazda beállításai (bogyószorzó, gépek száma, erőssége)
  const metaMsg = () => ({ host: PID, seed, ts: room.hostTs, fm: world.food, bn: world.bots, lv: world.lv });

  function startNet(code, asHost) {
    stopNet();
    room = { code, host: asHost ? PID : null, hostTs: 0 };
    isHost = false;
    lastSeq.clear(); peers.clear(); seenEv.clear();
    lastBotMsg = 0; joinedAt = now();
    net = new AnaNet(code, {
      ns: NS,
      onMsg,
      onStatus: (n) => { netOnline = n; updateCode(); },
      onConnect: (e) => {
        if (isHost) {
          net.pubTo(e, 'm', metaMsg(), { retain: true, qos: 1 });
          net.pubTo(e, 'f', foodSnap(), { retain: true, qos: 1 });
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
    for (const o of owners) if (o.kind === 'rbot') { o.kind = 'bot'; o.style = Math.random(); o.lv = world.lv; for (const c of o.cells) { c.vx = c.vy = 0; } }
    net.pub('m', metaMsg(), { retain: true, qos: 1 });
    net.pub('f', foodSnap(), { retain: true, qos: 1 });
  }
  function resignHost() {
    if (!isHost) return;
    isHost = false;
    for (const o of owners.slice()) if (o.kind === 'bot') removeOwner(o);
    respawnQueue = [];
  }
  function mergeFood(o) {
    if (o.g.length !== pelN) return;      // más méretű pálya (nem ehhez a beállításhoz tartozik)
    for (let i = 0; i < pelN; i++) if (o.g[i] > pel.g[i]) { pel.g[i] = o.g[i]; pelPos(i); }
    if (Array.isArray(o.vg)) for (let i = 0; i < Math.min(VIR_N, o.vg.length); i++) if (o.vg[i] > vir.g[i]) { vir.g[i] = o.vg[i]; virPos(i); }
  }

  function onMsg(topic, o) {
    const t = now();
    if (topic === 'm') {
      if (!room || typeof o.seed !== 'number') return;
      if (state === 'joining') {
        if (joinReady) return;
        clearTimeout(metaWait);
        applyWorldMeta(o);
        initFood(o.seed);
        $('wait-cfg').textContent = cfgText();
        if (pendingFood && pendingFood.s === o.seed) mergeFood(pendingFood);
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
      if (state === 'joining' && !joinReady) { pendingFood = o; return; }
      if (o.s === seed && !isHost) mergeFood(o);
      return;
    }
    if ((state === 'joining' && !joinReady) || state === 'menu' || mode !== 'multi') return;
    if (topic.startsWith('s/')) {
      const pid = topic.slice(2);
      if (pid === PID) return;
      peers.set(pid, t);
      applyItems(o);
      if (!o.id) { for (const x of owners.slice()) if (x.kind === 'remote' && x.pid === pid) removeOwner(x); return; }
      if ((lastSeq.get(o.id) || 0) >= o.q) return;
      lastSeq.set(o.id, o.q);
      let ow = ownerById.get(o.id);
      if (!ow) {
        for (const x of owners.slice()) if (x.kind === 'remote' && x.pid === pid) removeOwner(x);   // előző élete
        ow = addOwner(new Owner({ id: o.id, pid, kind: 'remote', name: String(o.n || 'Játékos').slice(0, 14), ci: o.c | 0 }));
      }
      ow.netT = t;
      ow.name = String(o.n || ow.name).slice(0, 14);
      applyCells(ow, Array.isArray(o.cl) ? o.cl : []);
      return;
    }
    if (topic === 'b') {
      if (o.h === PID) return;
      if (isHost) { if (o.h < PID) resignHost(); else return; }
      peers.set(o.h, t);
      lastBotMsg = t;
      if (room) room.host = o.h;
      applyItems(o);
      if ((lastSeq.get('b:' + o.h) || 0) >= o.q) return;
      lastSeq.set('b:' + o.h, o.q);
      const ids = new Set();
      for (const [id, name, ci, cl] of o.l || []) {
        ids.add(id);
        let ow = ownerById.get(id);
        if (!ow) ow = addOwner(new Owner({ id, pid: o.h, kind: 'rbot', name, ci }));
        if (ow.kind !== 'rbot') continue;
        ow.netT = t;
        applyCells(ow, cl || []);
      }
      for (const x of owners.slice()) if (x.kind === 'rbot' && !ids.has(x.id)) removeOwner(x);
      return;
    }
    if (topic === 'x') {
      if (!o.eid || seenEv.has(o.eid)) return;
      seenEv.add(o.eid);
      // az áldozat sejtje eltűnik; ha a falánk sejt nálunk van, megkapja a tömeget
      const vc = cellById.get(o.v);
      if (vc && !vc.owner.local) vc.owner.dropCell(vc);
      const ec = cellById.get(o.by);
      if (ec && ec.owner.local && (ec.owner.kind === 'me' || hosting())) ec.m += +o.m || 0;
    }
  }

  function netTick() {
    if (!net || mode !== 'multi') return;
    const t = now();
    if (me && me.alive && t - lastSend >= SEND_MS) {
      lastSend = t;
      net.pub('s/' + PID, { id: me.id, n: me.name, c: me.ci, q: ++seq,
        cl: me.cells.map((c) => [c.id, r1(c.x), r1(c.y), r1(c.m)]),
        e: recent(myRec.e), d: recent(myRec.d), nd: recent(myRec.nd), v: recent(myRec.v) });
    } else if ((!me || !me.alive) && t - lastPresence > 500) {
      lastPresence = t;
      net.pub('s/' + PID, { id: null, q: ++seq, e: recent(myRec.e), d: recent(myRec.d), nd: recent(myRec.nd), v: recent(myRec.v) });
    }
    if (isHost && t - lastBotSend >= BOT_SEND_MS) {
      lastBotSend = t;
      const l = owners.filter((o) => o.alive && o.kind === 'bot').map((o) => [o.id, o.name, o.ci, o.cells.map((c) => [c.id, r1(c.x), r1(c.y), r1(c.m)])]);
      net.pub('b', { h: PID, q: ++botSeq, l, e: recent(botRec.e), d: recent(botRec.d), nd: recent(botRec.nd), v: recent(botRec.v) });
      if (t - lastFoodSnap > 5000) { lastFoodSnap = t; net.pub('f', foodSnap(), { retain: true }); }
    }
    if (!isHost && room && t - Math.max(lastBotMsg, joinedAt) > 5000) {
      const alive = [PID, ...[...peers].filter(([, at]) => t - at < 3000).map(([p]) => p)].sort();
      if (alive[0] === PID) becomeHost();
      else lastBotMsg = t - 2500;
    }
    for (const o of owners.slice()) {
      if (o.kind === 'remote' && t - o.netT > 3000) removeOwner(o);
      else if (o.kind === 'rbot' && t - o.netT > 2000) removeOwner(o);
    }
    if (seenEv.size > 2000) seenEv.clear();
  }

  /* ───── Irányítás ───── */

  const joy = { cx: 0, cy: 0, r: 62, id: null, dx: 0, dy: 0, active: false };
  const btnSplit = { cx: 0, cy: 0, r: 40, id: null, on: false };
  const btnEject = { cx: 0, cy: 0, r: 30, id: null, on: false, next: 0 };
  const btnMerge = { cx: 0, cy: 0, r: 30, id: null, on: false };
  const keys = {};
  let mouseAim = null;

  function layoutControls() {
    const rect = $('safe').getBoundingClientRect();
    safe.t = rect.top; safe.l = rect.left; safe.r = W - rect.right; safe.b = H - rect.bottom;
    joy.r = clamp(Math.min(W, H) * 0.16, 52, 78);
    joy.cx = safe.l + 22 + joy.r;
    joy.cy = H - safe.b - 22 - joy.r;
    btnSplit.r = clamp(joy.r * 0.66, 36, 50);
    btnSplit.cx = W - safe.r - 24 - btnSplit.r;
    btnSplit.cy = H - safe.b - 28 - btnSplit.r;
    btnEject.r = btnSplit.r * 0.72;
    btnEject.cx = btnSplit.cx - btnSplit.r - btnEject.r - 18;
    btnEject.cy = btnSplit.cy + btnSplit.r - btnEject.r;
    btnMerge.r = btnEject.r;      // az összeolvadás a kilövés fölött (a térkép a feldarabolás fölött van)
    btnMerge.cx = btnEject.cx;
    btnMerge.cy = btnEject.cy - btnEject.r - 22 - btnMerge.r;
  }
  function resize() {
    DPR = Math.min(2, window.devicePixelRatio || 1);
    W = window.innerWidth; H = window.innerHeight;
    cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
    layoutControls();
  }
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', () => setTimeout(resize, 200));

  function setJoy(x, y) {
    let dx = x - joy.cx, dy = y - joy.cy;
    const d = Math.hypot(dx, dy);
    if (d > joy.r) { dx = dx / d * joy.r; dy = dy / d * joy.r; }
    joy.dx = dx; joy.dy = dy;
    if (!me) return;
    const m = Math.min(1, d / joy.r);
    if (m > 0.12) { me.aim.x = dx; me.aim.y = dy; me.aim.m = clamp((m - 0.12) / 0.7, 0.15, 1); }
    else me.aim.m = 0;
  }
  const hit = (b, x, y) => Math.hypot(x - b.cx, y - b.cy) < b.r * 1.35;
  const canMerge = () => !!(me && me.alive && me.cells.length >= 2);

  cv.addEventListener('pointerdown', (e) => {
    if (state !== 'play') return;
    e.preventDefault();
    const x = e.clientX, y = e.clientY;
    if (hit(btnSplit, x, y)) { btnSplit.on = true; btnSplit.id = e.pointerId; split(me); return; }
    if (hit(btnEject, x, y)) { btnEject.on = true; btnEject.id = e.pointerId; eject(me); btnEject.next = now() + 260; return; }
    if (canMerge() && hit(btnMerge, x, y)) { btnMerge.on = true; btnMerge.id = e.pointerId; mergeAll(me); return; }
    if (e.pointerType === 'mouse') return;
    const nearJoy = Math.hypot(x - joy.cx, y - joy.cy) < joy.r * 2.2 || (x < W * 0.55 && y > H * 0.45);
    if (nearJoy && joy.id == null) { joy.id = e.pointerId; joy.active = true; setJoy(x, y); }
  }, { passive: false });
  // iOS: húzás közben se görgessen / rugózzon az oldal, így az irányító kör a helyén marad
  document.addEventListener('touchmove', (e) => { if (!(e.target.closest && e.target.closest('.overlay'))) e.preventDefault(); }, { passive: false });
  window.addEventListener('pointermove', (e) => {
    if (state !== 'play') return;
    if (e.pointerId === joy.id) { setJoy(e.clientX, e.clientY); return; }
    if (e.pointerType === 'mouse') mouseAim = { x: e.clientX, y: e.clientY };
  });
  const release = (e) => {
    if (e.pointerId === joy.id) { joy.id = null; joy.active = false; joy.dx = joy.dy = 0; }
    if (e.pointerId === btnSplit.id) { btnSplit.id = null; btnSplit.on = false; }
    if (e.pointerId === btnEject.id) { btnEject.id = null; btnEject.on = false; }
    if (e.pointerId === btnMerge.id) { btnMerge.id = null; btnMerge.on = false; }
  };
  window.addEventListener('pointerup', release);
  window.addEventListener('pointercancel', release);
  window.addEventListener('keydown', (e) => {
    if (e.target && e.target.tagName === 'INPUT') return;
    if (keys[e.key]) return;
    keys[e.key] = true;
    if (state !== 'play' || !me) return;
    if (e.key === ' ') { split(me); e.preventDefault(); }
    if (e.key === 'w' || e.key === 'W') eject(me);
    if (e.key === 'q' || e.key === 'Q' || e.key === 'e' || e.key === 'E') mergeAll(me);
    if (e.key === 'Escape') openMenu();
  });
  window.addEventListener('keyup', (e) => { keys[e.key] = false; });
  document.addEventListener('contextmenu', (e) => e.preventDefault());

  function playerInput() {
    if (!me || !me.alive) return;
    if (btnEject.on && now() >= btnEject.next) { eject(me); btnEject.next = now() + 120; }
    let kx = 0, ky = 0;
    if (keys.ArrowLeft) kx--; if (keys.ArrowRight) kx++;
    if (keys.ArrowUp) ky--; if (keys.ArrowDown) ky++;
    if (kx || ky) { me.aim.x = kx; me.aim.y = ky; me.aim.m = 1; mouseAim = null; return; }
    if (mouseAim && joy.id == null) {
      const dx = mouseAim.x - W / 2, dy = mouseAim.y - H / 2;
      me.aim.x = dx; me.aim.y = dy; me.aim.m = clamp(Math.hypot(dx, dy) / (Math.min(W, H) * 0.25), 0, 1);
    }
  }

  /* ───── Rajzolás ───── */

  function drawCell(c, t, z) {
    const o = c.owner;
    const [main, dark, light] = o.colors;
    const r = c.r;
    const n = clamp(Math.round(r / 2.5), 18, 90);
    ctx.beginPath();
    for (let k = 0; k <= n; k++) {
      const a = (k / n) * TAU;
      const w = 1 + 0.022 * Math.sin(t * 2.2 + a * 5 + c.seed) + 0.016 * Math.sin(t * 3.1 - a * 3 + c.seed * 2);
      const x = c.x + Math.cos(a) * r * w, y = c.y + Math.sin(a) * r * w;
      k ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    }
    const prot = o.kind === 'me' && now() - o.born < SPAWN_SAFE;
    ctx.globalAlpha = prot ? 0.5 + 0.3 * Math.sin(t * 11) : 1;
    ctx.fillStyle = main; ctx.fill();
    ctx.lineWidth = Math.max(3, r * 0.07); ctx.strokeStyle = dark; ctx.stroke();
    // sejtmag
    ctx.fillStyle = light; ctx.globalAlpha *= 0.32;
    ctx.beginPath(); ctx.arc(c.x - r * 0.28, c.y - r * 0.24, r * 0.3, 0, TAU); ctx.fill();
    ctx.globalAlpha = 1;
    const sr = r * z;
    if (sr > 13) {
      const fs = Math.max(11 / z, r * 0.34);
      ctx.font = `800 ${fs}px -apple-system, Segoe UI, Roboto, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.lineWidth = fs * 0.16; ctx.strokeStyle = 'rgba(0,0,0,.45)';
      ctx.strokeText(o.name, c.x, c.y);
      ctx.fillStyle = '#fff'; ctx.fillText(o.name, c.x, c.y);
      if (o.kind === 'me' && sr > 24) {
        const ms = fs * 0.6;
        ctx.font = `700 ${ms}px -apple-system, Segoe UI, Roboto, sans-serif`;
        ctx.fillStyle = 'rgba(255,255,255,.85)';
        ctx.fillText(fmtM(c.m), c.x, c.y + fs * 0.85);
      }
    }
  }

  function drawVirus(i, t) {
    const x = vir.x[i], y = vir.y[i], r = VIR_R;
    const n = 26, rot = vir.rot[i] + t * 0.15;
    ctx.beginPath();
    for (let k = 0; k <= n * 2; k++) {
      const a = rot + (k / (n * 2)) * TAU;
      const rr = k % 2 ? r * 0.9 : r * 1.06;
      const px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr;
      k ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
    }
    ctx.fillStyle = 'rgba(217,70,239,.55)'; ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = '#F0ABFC'; ctx.stroke();
    ctx.fillStyle = 'rgba(253,224,255,.25)';
    ctx.beginPath(); ctx.arc(x, y, r * 0.45, 0, TAU); ctx.fill();
  }

  const pelBuf = PEL_COLORS.map(() => []);
  function draw(tm) {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.fillStyle = '#05060F';
    ctx.fillRect(0, 0, W, H);
    const z = cam.z;
    ctx.save();
    ctx.translate(W / 2, H / 2);
    ctx.scale(z, z);
    ctx.translate(-cam.x, -cam.y);
    const vx0 = cam.x - W / 2 / z, vx1 = cam.x + W / 2 / z, vy0 = cam.y - H / 2 / z, vy1 = cam.y + H / 2 / z;
    const t = tm / 1000;

    // a csésze
    ctx.beginPath(); ctx.arc(0, 0, R, 0, TAU);
    ctx.fillStyle = '#0D1226'; ctx.fill();
    ctx.save(); ctx.clip();
    const gs = 60;
    if (gs * z > 7) {
      ctx.strokeStyle = 'rgba(148,163,200,.08)'; ctx.lineWidth = 1 / z;
      ctx.beginPath();
      for (let x = Math.floor(vx0 / gs) * gs; x <= vx1; x += gs) { ctx.moveTo(x, vy0); ctx.lineTo(x, vy1); }
      for (let y = Math.floor(vy0 / gs) * gs; y <= vy1; y += gs) { ctx.moveTo(vx0, y); ctx.lineTo(vx1, y); }
      ctx.stroke();
    }
    ctx.restore();
    ctx.beginPath(); ctx.arc(0, 0, R, 0, TAU);
    ctx.lineWidth = 18; ctx.strokeStyle = 'rgba(56,189,248,.18)'; ctx.stroke();
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(125,211,252,.7)'; ctx.stroke();

    // pöttyök: csak a látható rácscellák, színenként egyetlen útvonalban
    for (const b of pelBuf) b.length = 0;
    const px0 = vx0 - 10, px1 = vx1 + 10, py0 = vy0 - 10, py1 = vy1 + 10, tn = now();
    const gx0 = gi(px0), gx1 = gi(px1), gy1 = gi(py1);
    for (let gy = gi(py0); gy <= gy1; gy++) {
      for (let gx = gx0; gx <= gx1; gx++) {
        for (let i = gHead[gy * GN + gx]; i >= 0; i = gNext[i]) {
          const x = pel.x[i], y = pel.y[i];
          if (x < px0 || x > px1 || y < py0 || y > py1) continue;
          pelBuf[pel.c[i]].push(i);
        }
      }
    }
    for (let k = 0; k < PEL_COLORS.length; k++) {
      const b = pelBuf[k];
      if (!b.length) continue;
      ctx.fillStyle = PEL_COLORS[k];
      ctx.beginPath();
      if (z < 0.36) for (const i of b) { const r = pel.r[i] * Math.min(1, 0.3 + (tn - pel.t[i]) / SPAWN_IN); ctx.rect(pel.x[i] - r, pel.y[i] - r, r * 2, r * 2); }   // kicsinyítve (≤ 2 px) elég egy négyzet
      else for (const i of b) { const x = pel.x[i], y = pel.y[i], r = pel.r[i] * Math.min(1, 0.3 + (tn - pel.t[i]) / SPAWN_IN); ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, TAU); }
      ctx.fill();
    }
    // kilőtt darabok
    for (const b of blobs.values()) {
      const p = blobPos(b, now());
      if (p.x < vx0 - 20 || p.x > vx1 + 20 || p.y < vy0 - 20 || p.y > vy1 + 20) continue;
      const col = PALETTE[b.ci % PALETTE.length];
      ctx.fillStyle = col[0]; ctx.strokeStyle = col[1]; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(p.x, p.y, b.r, 0, TAU); ctx.fill(); ctx.stroke();
    }
    // sejtek és tüskés gömbök méret szerint (a nagyobb van felül)
    const list = [];
    for (const o of owners) {
      if (!o.alive) continue;
      for (const c of o.cells) {
        if (c.x + c.r < vx0 || c.x - c.r > vx1 || c.y + c.r < vy0 || c.y - c.r > vy1) continue;
        list.push(c);
      }
    }
    for (let i = 0; i < VIR_N; i++) {
      if (vir.x[i] + VIR_R < vx0 || vir.x[i] - VIR_R > vx1 || vir.y[i] + VIR_R < vy0 || vir.y[i] - VIR_R > vy1) continue;
      list.push({ virus: i, r: VIR_R * 1.02 });
    }
    list.sort((a, b) => a.r - b.r);
    for (const c of list) { if (c.virus != null) drawVirus(c.virus, t); else drawCell(c, t, z); }
    ctx.restore();

    if (state === 'play' || state === 'pause') drawControls();
    if (state === 'play' || state === 'pause' || state === 'dead') drawMinimap();
  }

  function drawButton(b, on, enabled, icon) {
    ctx.fillStyle = on && enabled ? 'rgba(125,211,252,.9)' : 'rgba(255,255,255,.09)';
    ctx.strokeStyle = 'rgba(255,255,255,.22)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(b.cx, b.cy, b.r, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.save();
    ctx.translate(b.cx, b.cy);
    const k = b.r / 40; ctx.scale(k, k);
    const col = on && enabled ? '#082F49' : enabled ? 'rgba(255,255,255,.9)' : 'rgba(255,255,255,.3)';
    icon(col);
    ctx.restore();
  }

  function drawControls() {
    ctx.fillStyle = 'rgba(255,255,255,.07)';
    ctx.strokeStyle = 'rgba(255,255,255,.22)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(joy.cx, joy.cy, joy.r, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.25)';
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2;
      ctx.beginPath(); ctx.arc(joy.cx + Math.cos(a) * joy.r * 0.78, joy.cy + Math.sin(a) * joy.r * 0.78, 2.5, 0, TAU); ctx.fill();
    }
    let kx = joy.dx, ky = joy.dy;
    if (!joy.active && me && me.alive) { const d = aimDir(me); kx = d.x * joy.r * 0.6 * me.aim.m; ky = d.y * joy.r * 0.6 * me.aim.m; }
    ctx.fillStyle = joy.active ? 'rgba(125,211,252,.9)' : 'rgba(255,255,255,.55)';
    ctx.beginPath(); ctx.arc(joy.cx + kx, joy.cy + ky, joy.r * 0.42, 0, TAU); ctx.fill();

    const canSplit = me && me.alive && me.cells.length < MAX_CELLS && me.cells.some((c) => c.m >= MIN_SPLIT);
    const canEject = me && me.alive && me.cells.some((c) => c.m >= MIN_EJECT);
    drawButton(btnSplit, btnSplit.on, canSplit, (col) => {
      ctx.fillStyle = col; ctx.strokeStyle = col; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(-9, 3, 10, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.arc(11, -7, 7, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.moveTo(1, -3); ctx.lineTo(6, -6); ctx.stroke();
    });
    if (canMerge()) {
      drawButton(btnMerge, btnMerge.on || me.mergeUntil > now(), true, (col) => {
        ctx.fillStyle = col; ctx.strokeStyle = col; ctx.lineWidth = 3.2; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.arc(0, 0, 9, 0, TAU); ctx.fill();
        for (const sx of [-1, 1]) {
          ctx.beginPath(); ctx.moveTo(sx * 25, 0); ctx.lineTo(sx * 14, 0); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(sx * 18, -5); ctx.lineTo(sx * 13, 0); ctx.lineTo(sx * 18, 5); ctx.stroke();
        }
        ctx.lineCap = 'butt';
      });
    }
    drawButton(btnEject, btnEject.on, canEject, (col) => {
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.arc(-8, 6, 9, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.arc(12, -10, 5, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.arc(4, -2, 2.6, 0, TAU); ctx.fill();
    });
  }

  function drawMinimap() {
    const mr = clamp(Math.min(W, H) * 0.1, 34, 56);
    const cx = btnSplit.cx;
    const cy = btnSplit.cy - btnSplit.r - 18 - mr;
    ctx.fillStyle = 'rgba(14,18,40,.72)';
    ctx.strokeStyle = 'rgba(125,211,252,.5)'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(cx, cy, mr, 0, TAU); ctx.fill(); ctx.stroke();
    const k = mr / R;
    for (const o of owners) {
      if (!o.alive || o === me) continue;
      if (!o.human && o.mass < 300) continue;
      const p = o.center();
      ctx.fillStyle = o.colors[0]; ctx.globalAlpha = o.human ? 1 : 0.55;
      ctx.beginPath(); ctx.arc(cx + p.x * k, cy + p.y * k, Math.min(mr, Math.max(o.human ? 2.6 : 2, radius(o.mass) * k)), 0, TAU); ctx.fill();
    }
    ctx.globalAlpha = 1;
    if (me && me.alive) {
      const p = me.center();
      const rr = radius(me.mass) * k;
      ctx.fillStyle = '#fff';
      if (rr > 3.2) { ctx.globalAlpha = 0.45; ctx.beginPath(); ctx.arc(cx + p.x * k, cy + p.y * k, Math.min(mr, rr), 0, TAU); ctx.fill(); ctx.globalAlpha = 1; }
      ctx.beginPath(); ctx.arc(cx + p.x * k, cy + p.y * k, 3.2, 0, TAU); ctx.fill();
    }
  }

  /* ───── HUD és képernyők ───── */

  let hudT = 0;
  function updateHud(dt) {
    hudT -= dt;
    if (hudT > 0) return;
    hudT = 0.4;
    if (me) $('score').textContent = fmtM(me.mass);
    const alive = owners.filter((o) => o.alive && o.cells.length).sort((a, b) => b.mass - a.mass);
    const top = alive.slice(0, 6);
    const row = (o, i) => `<div class="lb-row ${o === me ? 'me' : ''} ${o.human ? 'hum' : ''}"><span class="n">${i + 1}</span><span class="dot" style="background:${o.colors[0]}"></span><span class="nm">${esc(o.name)}</span><span class="v">${fmtM(o.mass)}</span></div>`;
    let html = '<div class="lb-title">Ranglista</div>' + top.map(row).join('');
    if (me && me.alive && !top.includes(me)) html += '<div class="lb-sep"></div>' + row(me, alive.indexOf(me));
    $('lb').innerHTML = html;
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

  const show = (id, on) => { $(id).hidden = !on; };
  const OVERLAYS = ['ov-start', 'ov-host', 'ov-join', 'ov-wait', 'ov-dead', 'ov-pause', 'ov-share'];
  const only = (id) => { for (const o of OVERLAYS) show(o, o === id); };

  /* ───── Beállítások (bogyók, gépi ellenfelek, erősség) ───── */

  const LS = { food: 'amo:food', bots: 'amo:bots', mbots: 'amo:mbots', lv: 'amo:lv' };
  const normFood = (v) => Math.round(clamp(v, FOOD_MIN, FOOD_MAX) * 100) / 100;
  const normBots = (v) => clamp(Math.round(v), 0, BOTS_MAX);
  const fmtFood = (f) => String(f).replace('.', ',');
  const FOOD_STEPS = [0.1, 0.2, 0.3, 0.5, 0.75, 1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10];
  function lsNum(k) { const v = localStorage.getItem(k); if (v == null || v === '') return null; const n = +v; return Number.isFinite(n) ? n : null; }
  const prefs = {
    food: lsNum(LS.food) != null ? normFood(lsNum(LS.food)) : 1,
    bots: lsNum(LS.bots) != null ? normBots(lsNum(LS.bots)) : BOT_SOLO,
    mbots: lsNum(LS.mbots) != null ? normBots(lsNum(LS.mbots)) : null,     // null: automatikus
    lv: lsNum(LS.lv) != null ? clamp(Math.round(lsNum(LS.lv)), 0, LEVELS.length - 1) : 1,
  };
  function savePrefs() {
    try {
      localStorage.setItem(LS.food, String(prefs.food));
      localStorage.setItem(LS.bots, String(prefs.bots));
      localStorage.setItem(LS.mbots, prefs.mbots == null ? '' : String(prefs.mbots));
      localStorage.setItem(LS.lv, String(prefs.lv));
    } catch (e) {}
  }
  function applyWorldMeta(o) {
    world.food = typeof o.fm === 'number' && Number.isFinite(o.fm) ? normFood(o.fm) : 1;
    world.bots = Number.isInteger(o.bn) ? normBots(o.bn) : null;
    world.lv = Number.isInteger(o.lv) ? clamp(o.lv, 0, LEVELS.length - 1) : 1;
  }
  function cfgText() {
    const b = world.bots == null ? 'automatikus' : world.bots;
    return `Bogyók: ${fmtFood(world.food)}× · Gépi ellenfelek: ${b}` + (world.bots === 0 ? '' : ` · ${LEVELS[world.lv].name}`);
  }
  function readNum(el) {
    let v = el.valueAsNumber;
    if (!Number.isFinite(v)) v = parseFloat(String(el.value).replace(',', '.'));
    return v;
  }
  const noteT = {};
  function setNote(id, html, warn) {
    const el = $(id);
    el.innerHTML = html;
    el.classList.toggle('warn', !!warn);
    clearTimeout(noteT[id]);
    if (warn) noteT[id] = setTimeout(() => refreshNotes(), 2600);
  }
  function refreshNotes() {
    for (const p of ['s', 'h']) setNote(p + '-food-n', `≈ ${foodCount(prefs.food)} bogyó`);
    setNote('s-bots-n', prefs.bots === 0 ? 'egyedül leszel' : 'rajtad kívül');
    setNote('h-bots-n', prefs.mbots == null ? 'automatikus'
      : (prefs.mbots === 0 ? 'csak ti' : 'fix szám') + ' · <button type="button" class="set-auto" id="h-bots-auto">auto</button>');
  }
  function fillSettings() {
    for (const p of ['s', 'h']) {
      $(p + '-food').value = prefs.food;
      for (const b of $(p + '-lv').children) { const on = +b.dataset.lv === prefs.lv; b.classList.toggle('on', on); b.setAttribute('aria-checked', on ? 'true' : 'false'); }
    }
    $('s-bots').value = prefs.bots;
    $('h-bots').value = prefs.mbots == null ? BOT_MULTI_DEF : prefs.mbots;
    refreshNotes();
  }
  // live: gépelés közben (a mezőt nem írjuk át), különben véglegesítés
  function setFood(p, v, live) {
    const el = $(p + '-food');
    if (!Number.isFinite(v)) {
      if (!live) { el.value = prefs.food; setNote(p + '-food-n', 'Írj be egy számot 0,1 és 10 között', true); }
      return;
    }
    const n = normFood(v);
    prefs.food = n; savePrefs();
    const other = p === 's' ? 'h' : 's';
    $(other + '-food').value = n;
    const warn = v < FOOD_MIN ? `Legalább 0,1× lehet — ≈ ${foodCount(n)} bogyó` : v > FOOD_MAX ? `Legfeljebb 10× lehet — ≈ ${foodCount(n)} bogyó` : '';
    if (!live && String(el.value) !== String(n)) el.value = n;
    if (warn) setNote(p + '-food-n', warn, true);
    else for (const q of ['s', 'h']) setNote(q + '-food-n', `≈ ${foodCount(n)} bogyó`);
  }
  function setBots(p, v, live) {
    const el = $(p + '-bots');
    const cur = p === 's' ? prefs.bots : prefs.mbots == null ? BOT_MULTI_DEF : prefs.mbots;
    if (!Number.isFinite(v)) {
      if (!live) { el.value = cur; setNote(p + '-bots-n', 'Írj be egy egész számot 0 és 40 között', true); }
      return;
    }
    const n = normBots(v);
    if (p === 's') prefs.bots = n; else prefs.mbots = n;
    savePrefs();
    if (!live && String(el.value) !== String(n)) el.value = n;
    const warn = v < 0 ? 'Legalább 0 lehet' : v > BOTS_MAX ? `Legfeljebb ${BOTS_MAX} lehet` : Math.round(v) !== v ? `Csak egész szám lehet — ${n} lett` : '';
    if (warn && (!live || v < 0 || v > BOTS_MAX)) setNote(p + '-bots-n', warn, true);
    else refreshNotes();
  }
  function setLevel(lv) { prefs.lv = clamp(lv | 0, 0, LEVELS.length - 1); savePrefs(); fillSettings(); }
  for (const p of ['s', 'h']) {
    const food = $(p + '-food'), bots = $(p + '-bots');
    const curBots = () => (p === 's' ? prefs.bots : prefs.mbots == null ? BOT_MULTI_DEF : prefs.mbots);
    food.addEventListener('input', () => setFood(p, readNum(food), true));
    food.addEventListener('change', () => setFood(p, readNum(food), false));
    food.addEventListener('blur', () => { if (String(food.value) !== String(prefs.food)) setFood(p, readNum(food), false); });
    bots.addEventListener('input', () => setBots(p, readNum(bots), true));
    bots.addEventListener('change', () => setBots(p, readNum(bots), false));
    bots.addEventListener('blur', () => { if (String(bots.value) !== String(curBots())) setBots(p, readNum(bots), false); });
    for (const el of [food, bots]) el.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); el.blur(); } });
    $(p + '-food-m').addEventListener('click', () => { const v = prefs.food; let n = FOOD_MIN; for (const x of FOOD_STEPS) if (x < v - 1e-9) n = x; setFood(p, n, false); });
    $(p + '-food-p').addEventListener('click', () => { const v = prefs.food; let n = FOOD_MAX; for (let k = FOOD_STEPS.length - 1; k >= 0; k--) if (FOOD_STEPS[k] > v + 1e-9) n = FOOD_STEPS[k]; setFood(p, n, false); });
    $(p + '-bots-m').addEventListener('click', () => setBots(p, curBots() - 1, false));
    $(p + '-bots-p').addEventListener('click', () => setBots(p, curBots() + 1, false));
    $(p + '-lv').addEventListener('click', (e) => { const b = e.target.closest('button[data-lv]'); if (b) setLevel(+b.dataset.lv); });
  }
  $('h-bots-n').addEventListener('click', (e) => {
    if (!e.target.closest('#h-bots-auto')) return;
    prefs.mbots = null; savePrefs(); fillSettings();
  });
  fillSettings();

  function myName() {
    const el = $('ov-join').hidden ? $('name') : $('join-name');
    const name = (el.value || '').trim().slice(0, 14) || 'Te';
    localStorage.setItem('amo:name', name);
    $('name').value = $('join-name').value = name;
    return name;
  }

  function spawnMe() {
    const name = myName();
    if (me) removeOwner(me);
    const p = safeSpot();
    life++;
    const ci = mode === 'multi' ? strHash(PID) % PALETTE.length : 0;
    me = addOwner(new Owner({ id: `${PID}.${life}`, kind: 'me', name, ci }));
    me.newCell(p.x, p.y, START_M);
    me.peak = START_M;
    cam.x = p.x; cam.y = p.y;
    deadInfo = null;
    state = 'play';
    only(null);
    show('hud', true);
    hudT = 0;
    lastT = now();
    updateCode();
  }

  function brokerQuery(code) {
    const q = new URLSearchParams();
    new URLSearchParams(location.search).getAll('broker').forEach((x) => q.append('broker', x));
    if (code) q.set('r', code);
    const s = q.toString();
    return s ? '?' + s : '';
  }
  const roomUrl = (code) => location.origin + location.pathname + brokerQuery(code);

  function menuWorld() {
    world.food = 1; world.bots = BOT_SOLO; world.lv = 1;     // a menü háttere mindig az alap pálya
    resetWorld((Math.random() * 2 ** 31) | 0);
    for (let i = 0; i < BOT_SOLO; i++) spawnBot();
  }

  function playSolo() {
    stopNet();
    mode = 'solo';
    history.replaceState(null, '', location.pathname + brokerQuery(''));
    world.food = prefs.food; world.bots = prefs.bots; world.lv = prefs.lv;
    resetWorld((Math.random() * 2 ** 31) | 0);
    for (let i = 0; i < world.bots; i++) spawnBot();
    spawnMe();
  }
  function hostGame() {
    myName();
    fillSettings();
    only('ov-host');
  }
  function startHost() {
    myName();
    let code = '';
    for (let i = 0; i < 5; i++) code += CODE_CHARS[(Math.random() * CODE_CHARS.length) | 0];
    mode = 'multi';
    world.food = prefs.food; world.bots = prefs.mbots; world.lv = prefs.lv;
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
    pendingFood = null;
    joinReady = false;
    $('wait-cfg').textContent = '';
    startNet(code, false);
    state = 'joining';
    history.replaceState(null, '', location.pathname + brokerQuery(code));
    $('wait-txt').textContent = `Kapcsolódás a(z) ${code} játékhoz…`;
    only('ov-wait');
    metaWait = setTimeout(() => {
      if (state !== 'joining') return;
      stopNet();
      mode = 'solo'; state = 'menu';
      history.replaceState(null, '', location.pathname + brokerQuery(''));
      menuWorld();
      $('join-code').value = code;
      $('join-err').textContent = netOnline ? 'Nem találtunk játékot ezzel a kóddal.' : 'Nem sikerült kapcsolódni. Ellenőrizd az internetet.';
      only('ov-join');
    }, 9000);
  }
  function enterPlay() { joinedAt = now(); spawnMe(); }
  function leaveGame() {
    stopNet();
    mode = 'solo'; state = 'menu'; me = null;
    history.replaceState(null, '', location.pathname + brokerQuery(''));
    menuWorld();
    show('hud', false);
    only('ov-start');
    updateCode();
  }
  function openMenu() {
    if (state !== 'play') return;
    if (mode === 'solo') { state = 'pause'; $('pause-title').textContent = 'Szünet'; $('pause-sub').textContent = 'A többiek is megálltak.'; }
    else { $('pause-title').textContent = 'Menü'; $('pause-sub').textContent = 'Közös játékban nincs szünet — az amőbád közben is megy!'; }
    $('pause-cfg').textContent = cfgText();
    $('share-btn').hidden = mode !== 'multi';
    $('restart').textContent = mode === 'multi' ? 'Kilépés a közös játékból' : 'Újrakezdés';
    only('ov-pause');
  }
  function resume() { if (state === 'pause') state = 'play'; only(null); lastT = now(); }
  function openShare() {
    if (!room) return;
    const url = roomUrl(room.code);
    $('share-code').textContent = room.code;
    $('share-url').textContent = url.replace(/^https?:\/\//, '');
    let svg = '';
    try { const q = qrcode(0, 'M'); q.addData(url); q.make(); svg = q.createSvgTag({ cellSize: 4, margin: 0, scalable: true }); } catch (e) {}
    $('share-qr').innerHTML = svg;
    $('share-native').hidden = !navigator.share;
    $('share-cfg').textContent = cfgText();
    only('ov-share');
  }
  function showDead() {
    state = 'dead';
    const d = deadInfo;
    if (d.peak > best) { best = d.peak; localStorage.setItem('amo:best', String(best)); }
    $('dead-title').textContent = d.left ? 'Kiléptél' : 'Lenyeltek!';
    $('dead-sub').textContent = d.left ? 'Közös játékban, ha elhagyod az oldalt, az amőbád elpusztul.' : d.killer ? `${d.killer} nyelt le.` : 'Egy nagyobb amőba lenyelt.';
    $('dead-len').textContent = fmtM(d.peak);
    $('dead-rank').textContent = '#' + d.rank;
    $('dead-best').textContent = fmtM(best);
    $('dead-leave').hidden = mode !== 'multi';
    show('hud', false);
    only('ov-dead');
  }

  $('solo').addEventListener('click', playSolo);
  $('host').addEventListener('click', hostGame);
  $('host-go').addEventListener('click', startHost);
  $('host-back').addEventListener('click', () => { fillSettings(); only('ov-start'); });
  $('join').addEventListener('click', () => { only('ov-join'); setTimeout(() => $('join-code').focus(), 50); });
  $('join-go').addEventListener('click', () => joinGame($('join-code').value));
  $('join-back').addEventListener('click', () => { history.replaceState(null, '', location.pathname + brokerQuery('')); only('ov-start'); });
  $('join-code').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $('join-code').blur(); joinGame($('join-code').value); } });
  $('join-code').addEventListener('input', (e) => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5); });
  $('wait-cancel').addEventListener('click', leaveGame);
  $('again').addEventListener('click', spawnMe);
  $('dead-leave').addEventListener('click', leaveGame);
  $('resume').addEventListener('click', resume);
  $('restart').addEventListener('click', () => (mode === 'multi' ? leaveGame() : playSolo()));
  $('share-btn').addEventListener('click', openShare);
  $('pause').addEventListener('click', openMenu);
  $('code-chip').addEventListener('click', openShare);
  $('share-close').addEventListener('click', () => { if (state === 'dead') only('ov-dead'); else resume(); });
  $('share-native').addEventListener('click', () => {
    if (!room || !navigator.share) return;
    navigator.share({ title: 'Amőba', text: `Gyere amőbázni! Kód: ${room.code}`, url: roomUrl(room.code) }).catch(() => {});
  });
  $('name').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $('name').blur(); } });
  $('name').value = $('join-name').value = localStorage.getItem('amo:name') || localStorage.getItem('ana:name') || localStorage.getItem('tipi:name') || '';
  $('name').addEventListener('input', () => { $('join-name').value = $('name').value; });
  if (best) $('best').textContent = `Rekordod: ${fmtM(best)}`;
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) { lastT = now(); return; }
    if (mode === 'solo') { if (state === 'play') openMenu(); return; }
    if (me && me.alive) {
      me.alive = false;
      deadInfo = { left: true, peak: Math.floor(me.peak), rank: rankOf(me), at: now() };
      for (const c of me.cells) cellById.delete(c.id);
      me.cells = [];
    }
    resignHost();
  });

  /* ───── Fő ciklus ───── */

  let lastT = now();
  let follow = null;

  function step(dt) {
    const t = now();
    if (hosting()) for (const o of owners) if (o.alive && o.kind === 'bot') botThink(o, dt);
    playerInput();
    for (const o of owners) {
      if (!o.alive) continue;
      if (o.local) updateLocal(o, dt, t); else updateRemote(o, dt, t);
    }
    eat(dt, t);
    if (me && me.alive) me.peak = Math.max(me.peak, me.mass);
    if (hosting()) {
      const want = botTarget();
      let bots = owners.filter((o) => o.alive && o.kind === 'bot').length;
      for (let i = respawnQueue.length - 1; i >= 0; i--) {
        if (t < respawnQueue[i]) continue;
        respawnQueue.splice(i, 1);
        if (bots < want) { spawnBot(); bots++; }
      }
      if (respawnQueue.length > Math.max(0, want - bots)) respawnQueue.length = Math.max(0, want - bots);
      if (bots + respawnQueue.length < want) respawnQueue.push(t + rand(500, 1500));
      // fix számnál pontosan annyi; automatikusnál (közös játék) 1 ráhagyással
      if (bots > want + (mode === 'multi' && world.bots == null ? 1 : 0)) { const extra = owners.find((o) => o.kind === 'bot'); if (extra) removeOwner(extra); }
      for (const o of owners.slice()) if (o.kind === 'bot' && o.alive && o.mass >= BOT_POP_M) popBot(o);
    }
    for (const [id, b] of blobs) if (t - b.born > BLOB_TTL) blobs.delete(id);
    if (!net) for (const r of [myRec, botRec]) { r.e.length = r.d.length = r.nd.length = r.v.length = 0; }
    netTick();
  }

  function frame(tm) {
    const t = now();
    const dt = Math.min(0.05, (t - lastT) / 1000);
    lastT = t;
    if (state !== 'pause' && (state !== 'joining' || joinReady)) step(dt);

    let target = null;
    if (me && me.alive && me.cells.length) target = me;
    else if (state === 'menu' || state === 'joining') {
      if (!follow || !follow.alive || !follow.cells.length) follow = owners.filter((o) => o.alive && o.cells.length).sort((a, b) => b.mass - a.mass)[0];
      target = follow;
    }
    const baseZ = clamp(Math.min(W, H) / 460, 0.6, 1.6);
    if (target) {
      const p = target.center();
      const k = Math.min(1, dt * 5);
      cam.x += (p.x - cam.x) * k; cam.y += (p.y - cam.y) * k;
      let spread = 0;
      for (const c of target.cells) spread = Math.max(spread, Math.hypot(c.x - p.x, c.y - p.y) + c.r);
      let zWant = baseZ * clamp(1.15 - Math.log10(Math.max(1, target.mass) / 20) * 0.38, 0.22, 1.15);
      zWant = Math.min(zWant, Math.min(W, H) / (2.6 * spread + 1));
      cam.z += (zWant - cam.z) * Math.min(1, dt * 1.6);
    } else if (cam.z === 1) cam.z = baseZ;

    if ((state === 'play' || state === 'pause') && me && !me.alive && deadInfo && t - deadInfo.at > 900) showDead();
    if (state === 'play') updateHud(dt);
    draw(tm);
    requestAnimationFrame(frame);
  }

  resize();
  menuWorld();
  const startRoom = (new URLSearchParams(location.search).get('r') || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (startRoom.length === 5) { $('join-code').value = startRoom; only('ov-join'); }
  // gyorsított szimuláció a tesztekhez: sec másodpercnyi játékidő rajzolás nélkül (cb minden lépés előtt)
  function ff(sec, dt, cb) { dt = dt || 1 / 60; for (let k = 0, n = Math.round(sec / dt); k < n; k++) { tOff += dt * 1000; if (cb) cb(); step(dt); } lastT = now(); }
  window.__amo = { ff, foodGain, speed, radius, R, get pelN() { return pelN; }, get grid() { return { gHead, gNext, GN, GS }; }, world, prefs, LEVELS, botTarget: () => botTarget(), spawnBot: (lv) => spawnBot(lv), get state() { return state; }, get me() { return me; }, get owners() { return owners; }, get isHost() { return isHost; }, get seed() { return seed; }, pel, vir, blobs, split: () => split(me), eject: () => eject(me), merge: () => mergeAll(me), get btnMerge() { return btnMerge; }, get deadInfo() { return deadInfo; } };
  requestAnimationFrame(frame);
})();
