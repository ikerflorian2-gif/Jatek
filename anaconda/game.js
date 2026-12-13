// Anaconda — kígyós ügyességi játék egy nagy kör alakú arénában.
// Egyél színes pöttyöket, nőj nagyra; ha a fejed egy másik kígyó testének megy, meghalsz.
//
// Módok:
//   • Egyedül — gépi kígyók ellen, minden a telefonodon fut.
//   • Közös játék — kóddal: a házigazda létrehozza, a többiek csatlakoznak.
//     Mindenki a saját kígyóját irányítja és küldi (kb. 12×/mp); a gépi kígyókat a házigazda
//     telefonja futtatja. Az étel helye egy közös "magból" számolódik, így mindenkinél ugyanott van;
//     ha valaki megesz egyet, azt elküldi, és mindenkinél eltűnik / máshol újranő.
//     Ha a házigazda kilép, a többiek közül valaki automatikusan átveszi a gépi kígyókat.
'use strict';

(() => {
  const TAU = Math.PI * 2;
  const R = 2300;               // aréna sugara
  const FOOD_N = 760;           // természetes étel alapmennyisége (1×) — a beállítás ennek a szorzója
  const FOOD_MIN = 0.1, FOOD_MAX = 10;
  const BOTS_MAX = 40;
  const DROP_MAX = 1400;        // elhullott étel felső korlátja
  const DROP_TTL = 90000;       // ennyi idő után eltűnik az elhullott étel
  const BOT_SOLO = 14;
  const BOT_ONLINE_DEF = 10;    // a közös játék automatikus képletének értéke 1 játékosnál
  const foodCount = (fm) => Math.max(1, Math.round(FOOD_N * fm));
  // Gépek erőssége: 0 Könnyű, 1 Normál (a régi viselkedés), 2 Nehéz, 3 Profi
  const LEVEL_NAMES = ['Könnyű', 'Normál', 'Nehéz', 'Profi'];
  const LEVELS = [
    { think: [0.24, 0.38], turn: 0.75, aggro: 0, preyK: 9, preyR: 0, lead: 0, huntBoost: 0, look: 0.65, dirs: [-1.6, -0.8, 0.8, 1.6], blind: 0.3, margin: 8, mass: 0.55, food: 0.6, noise: 0.35, circle: false },
    { think: [0.08, 0.16], turn: 1, aggro: 0.3, preyK: 1.1, preyR: 420, lead: 90, huntBoost: 260, look: 1, dirs: [-2.2, -1.5, -0.9, -0.45, 0.45, 0.9, 1.5, 2.2], blind: 0, margin: 14, mass: 1, food: 1, noise: 0, circle: false },
    { think: [0.06, 0.11], turn: 1.1, aggro: 0.65, preyK: 0.8, preyR: 600, lead: 110, huntBoost: 340, look: 1.15, dirs: [-2.4, -1.8, -1.2, -0.7, -0.35, 0.35, 0.7, 1.2, 1.8, 2.4], blind: 0, mass: 1.35, margin: 16, food: 1.2, noise: 0, circle: false },
    { think: [0.035, 0.07], turn: 1.22, aggro: 1, preyK: 0.45, preyR: 850, lead: 130, huntBoost: 460, look: 1.3, dirs: [-2.6, -2.1, -1.6, -1.15, -0.75, -0.4, -0.18, 0.18, 0.4, 0.75, 1.15, 1.6, 2.1, 2.6], blind: 0, mass: 1.8, margin: 18, food: 1.4, noise: 0, circle: true },
  ];
  const SPEED = 165;
  const BOOST = 330;
  const MIN_BOOST_MASS = 14;
  const LAT = 0.1;              // becsült hálózati késés (mp) — ennyivel előre jelezzük a távoli fejeket
  const SEND_MS = 80;
  const BOT_SEND_MS = 100;
  const REC_KEEP = 1500;        // az evéseket ennyi ideig ismételjük az üzenetekben (biztonság kedvéért)
  const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

  const PALETTE = [
    ['#22C55E', '#14532D', '#86EFAC'],
    ['#F59E0B', '#78350F', '#FCD34D'],
    ['#3B82F6', '#1E3A8A', '#93C5FD'],
    ['#EC4899', '#831843', '#F9A8D4'],
    ['#A855F7', '#4C1D95', '#D8B4FE'],
    ['#EF4444', '#7F1D1D', '#FCA5A5'],
    ['#06B6D4', '#164E63', '#67E8F9'],
    ['#EAB308', '#713F12', '#FDE047'],
    ['#F97316', '#7C2D12', '#FDBA74'],
    ['#84CC16', '#365314', '#BEF264'],
    ['#E4E4E7', '#3F3F46', '#FFFFFF'],
    ['#14B8A6', '#134E4A', '#5EEAD4'],
  ];
  const FOOD_COLORS = ['#FACC15', '#F472B6', '#60A5FA', '#F97316', '#A78BFA', '#4ADE80', '#F87171', '#22D3EE', '#FDE68A'];
  const NAMES = ['Zsömle', 'Kobra Kati', 'Sziszegő', 'Pötyi', 'Tekergő', 'Viper Vili', 'Boa Bandi', 'Mamba', 'Piton Pali',
    'Gyík Gyula', 'Kukac', 'Spagetti', 'Csavargó', 'Hurok', 'Nudli', 'Cikcakk', 'Slussz', 'Gumikígyó', 'Kígyóbűvölő',
    'Siklós Sári', 'Tekerge Tibi', 'Bajusz', 'Zöldike', 'Sárkány', 'Csíkos', 'Fánk', 'Zokni', 'Rakéta'];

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
  function hr(a, b, c, k) {
    // determinisztikus álvéletlen [0,1) — mindenkinél ugyanazt adja
    let x = (a | 0) ^ Math.imul(b + 1, 0x9E3779B1) ^ Math.imul(c + 7, 0x85EBCA77) ^ Math.imul(k + 13, 0xC2B2AE3D);
    x = Math.imul(x ^ (x >>> 16), 0x45D9F3B);
    x = Math.imul(x ^ (x >>> 16), 0x45D9F3B);
    x ^= x >>> 16;
    return (x >>> 0) / 4294967296;
  }
  const strHash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };

  const PID = (() => {
    let id = sessionStorage.getItem('ana:pid');
    if (!id) { id = 'p' + Math.random().toString(36).slice(2, 10); sessionStorage.setItem('ana:pid', id); }
    return id;
  })();

  /* ───── Kígyó ───── */

  // Méret a tömegből — nincs felső korlát: a kígyó addig nőhet, amíg ki nem tölti a pályát.
  // GROW_M1 tömegig a régi képlet (vékony, hosszú kígyó); utána a vastagság m^0.6, a hossz m^0.4
  // szerint nő, így a test területe (≈ hossz × vastagság) a tömeggel arányos marad.
  const GROW_M1 = 500;
  const R1 = 9 + 0.62 * Math.sqrt(GROW_M1);
  const LEN1 = (12 + 0.6 * GROW_M1) * R1 * 0.5;
  const R_SANE = R * 0.25;      // csak józansági határ: a pálya kitöltésekor r ≈ 0.16 R, ez annak másfélszerese
  const SEG_MAX = 400;          // legfeljebb ennyi szelvény — hosszabb testnél a szelvények ritkulnak
  const radiusFor = (m) => {
    m = Math.max(1, m);
    return m <= GROW_M1 ? 9 + Math.sqrt(m) * 0.62 : Math.min(R_SANE, R1 * Math.pow(m / GROW_M1, 0.6));
  };
  const lengthFor = (m) => {
    m = Math.max(1, m);
    return m <= GROW_M1 ? (12 + 0.6 * m) * radiusFor(m) * 0.5 : LEN1 * Math.pow(m / GROW_M1, 0.4);
  };
  // nagy kígyó gyorsabban halad (különben nem érné el az ételt), de legfeljebb 4×
  const spMulFor = (r) => Math.min(4, 1 + Math.max(0, r - 30) / 150);
  // az étel-mágnes sugara (legfeljebb a pálya 40%-a — különben az egész pályát "beszippantaná" minden képkockában)
  const magFor = (r) => Math.min(r * 2.6 + 26, R * 0.4);
  // Az étel értéke a mérettel nő: annyival, amennyivel a fej által "lesöpört" sáv (mágnes × sebesség)
  // a tömegnél lassabban nő. Így folyamatos evésnél a duplázódási idő minden méretben nagyjából állandó.
  const GROW_M0 = 140;
  const SWEEP0 = magFor(radiusFor(GROW_M0)) * spMulFor(radiusFor(GROW_M0));
  // ennyi tömegnél a test területe (hossz × vastagság) eléri a pálya területét — innen az étel értéke már nem nő tovább
  const M_FULL = GROW_M1 * Math.PI * R * R / (2 * R1 * LEN1);
  const growMul = (m) => {
    if (m <= GROW_M0) return 1;
    m = Math.min(m, M_FULL);
    const r = radiusFor(m);
    return Math.max(1, (m / GROW_M0) * SWEEP0 / (magFor(r) * spMulFor(r)));
  };
  // vékony test nem állít meg egy sokkal vastagabb fejet (különben a pályát kitöltő óriást bármelyik kis kígyó megölné)
  const CRUSH = 5;

  // kind: 'me' (a sajátod), 'bot' (nálunk futó gépi), 'remote' (más játékos), 'rbot' (a házigazdánál futó gépi)
  class Snake {
    constructor(o) {
      this.id = o.id;
      this.kind = o.kind;
      this.mass = o.mass;
      this.r = radiusFor(o.mass);
      this.ang = o.ang;
      this.target = o.ang;
      this.ci = o.ci;
      this.colors = PALETTE[o.ci % PALETTE.length];
      this.name = o.name;
      this.alive = true;
      this.boost = false;
      this.boosting = false;
      this.dropAcc = 0;
      this.dropN = 0;
      this.think = 0;
      this.L = o.L || LEVELS[botLvl];     // a gépi kígyó erőssége
      this.aggro = Math.random() < this.L.aggro;
      this.wander = o.ang;
      this.err = { x: 0, y: 0 };
      this.netT = now();
      this.born = now();
      this.segs = [];
      this.box = { x0: 0, y0: 0, x1: 0, y1: 0 };
      if (o.pts && o.pts.length > 1) this.fromPts(o.pts);
      else this.straight(o.x, o.y, o.ang);
    }
    get local() { return this.kind === 'me' || this.kind === 'bot'; }
    get human() { return this.kind === 'me' || this.kind === 'remote'; }
    spacing() { return Math.max(this.r * 0.5, lengthFor(this.mass) / SEG_MAX); }
    segN() { return clamp(Math.floor(lengthFor(this.mass) / this.spacing()), 8, SEG_MAX); }
    get head() { return this.segs[0]; }

    straight(x, y, ang) {
      this.path = [];
      // a fejtől hátrafelé fektetjük le a testet; a fal előtt elkanyarodik, hogy a pályán belül maradjon
      // (különben a hosszú kígyó farka kilógna, és ha elpusztul, az étele a pályán kívülre kerülne)
      const len = lengthFor(this.mass) + 40, st = Math.max(3, this.spacing() / 3), lim2 = (R - 60) ** 2;
      const ca = Math.cos(0.26), sa = Math.sin(0.26);
      let cx = x, cy = y, dx = -Math.cos(ang), dy = -Math.sin(ang);
      const pts = [{ x, y }];
      for (let d = 0; d < len; d += st) {
        let nx = cx + dx * st, ny = cy + dy * st;
        for (let t = 0; t < 24 && nx * nx + ny * ny > lim2; t++) {
          const ex = dx * ca - dy * sa; dy = dx * sa + dy * ca; dx = ex;
          nx = cx + dx * st; ny = cy + dy * st;
        }
        cx = nx; cy = ny; pts.push({ x: cx, y: cy });
      }
      this.path = pts.reverse();
      this.err.x = this.err.y = 0;
      this.layout();
    }
    fromPts(pts) {
      // pts: [x0,y0,x1,y1,…] a fejtől a farok felé
      this.path = [];
      for (let k = pts.length - 2; k >= 0; k -= 2) this.path.push({ x: pts[k], y: pts[k + 1] });
      this.err.x = this.err.y = 0;
      this.layout();
    }
    bodyPts(maxN) {
      const n = this.segs.length, step = Math.max(1, Math.ceil(n / maxN)), out = [];
      for (let k = 0; k < n; k += step) out.push(Math.round(this.segs[k].x), Math.round(this.segs[k].y));
      const t = this.segs[n - 1];
      if ((n - 1) % step) out.push(Math.round(t.x), Math.round(t.y));
      return out;
    }

    layout() {
      const p = this.path, d = this.spacing(), n = this.segN(), segs = this.segs;
      let i = p.length - 1;
      let cx = p[i].x, cy = p[i].y;
      let k = 0;
      const put = (x, y) => { if (segs[k]) { segs[k].x = x; segs[k].y = y; } else segs[k] = { x, y }; k++; };
      put(cx, cy);
      let need = d;
      let j = i - 1;
      while (k < n && j >= 0) {
        const nx = p[j].x, ny = p[j].y;
        const dx = nx - cx, dy = ny - cy;
        const L = Math.sqrt(dx * dx + dy * dy);
        if (L >= need) {
          const t = need / L;
          cx += dx * t; cy += dy * t;
          put(cx, cy);
          need = d;
        } else {
          need -= L; cx = nx; cy = ny; j--;
        }
      }
      while (k < n) put(cx, cy);           // növekedéskor a farok "kitekeredik"
      segs.length = n;
      if (j > 40) p.splice(0, j - 20);     // a régi nyomvonalat eldobjuk
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (let q = 0; q < n; q++) {
        const s = segs[q];
        if (s.x < x0) x0 = s.x; if (s.x > x1) x1 = s.x;
        if (s.y < y0) y0 = s.y; if (s.y > y1) y1 = s.y;
      }
      const b = this.box; b.x0 = x0 - this.r; b.y0 = y0 - this.r; b.x1 = x1 + this.r; b.y1 = y1 + this.r;
    }

    update(dt) {
      const spm = spMulFor(this.r);
      // a fordulókör legfeljebb ~300 egység — így a pályát kitöltő óriás is irányítható marad
      const turnRate = Math.max(0.55, 5.4 / (1 + (this.r - 9) / 28)) * spm * (this.human ? 1 : this.L.turn);
      const diff = wrap(this.target - this.ang);
      const mx = turnRate * dt;
      this.ang = wrap(this.ang + clamp(diff, -mx, mx));
      this.boosting = this.boost && this.mass > MIN_BOOST_MASS;
      const sp = (this.boosting ? BOOST : SPEED) * spm;
      const h = this.path[this.path.length - 1];
      const np = { x: h.x + Math.cos(this.ang) * sp * dt, y: h.y + Math.sin(this.ang) * sp * dt };
      if (!this.local) {
        // a távoli kígyót finoman a kapott helyzet felé húzzuk
        const k = Math.min(1, dt * 8);
        const cx = this.err.x * k, cy = this.err.y * k;
        np.x += cx; np.y += cy; this.err.x -= cx; this.err.y -= cy;
      }
      this.path.push(np);
      if (this.local && this.boosting) {
        // a gyorsítás ára a mérettel arányos (nagy kígyónak se legyen ingyen), a cseppek száma kb. állandó
        const rate = Math.max(5.5, this.mass * 0.006);
        const loss = rate * dt;
        this.mass -= loss;
        this.dropAcc += loss;
        if (this.dropAcc >= Math.max(1.4, rate * 0.12)) {
          const t = this.segs[this.segs.length - 1];
          const id = `${this.id}:b${this.dropN++}`;
          const v = r1(this.dropAcc * 0.75);
          const x = Math.round(t.x + rand(-4, 4)), y = Math.round(t.y + rand(-4, 4));
          addDrop(id, x, y, v, this.colors[0]);
          recFor(this).nd.push([id, x, y, v, this.colors[0], now()]);
          this.dropAcc = 0;
        }
      }
      this.r += (radiusFor(this.mass) - this.r) * Math.min(1, dt * 3);
      this.layout();
    }

    applyNet(x, y, a, ta, b, m, pts) {
      this.netT = now();
      this.target = ta;
      this.boost = !!b;
      this.boosting = !!b;
      this.mass = m;
      const sp = (b ? BOOST : SPEED) * spMulFor(radiusFor(m));
      const px = x + Math.cos(a) * sp * LAT, py = y + Math.sin(a) * sp * LAT;
      const h = this.head;
      const ex = px - h.x, ey = py - h.y;
      const snap = Math.max(260, sp * 0.8);
      if (ex * ex + ey * ey > snap * snap) {
        this.ang = a; this.target = ta;
        if (pts && pts.length > 1) this.fromPts(pts); else this.straight(px, py, a);
        return;
      }
      this.err.x = ex; this.err.y = ey;
      this.ang = wrap(this.ang + wrap(a - this.ang) * 0.6);
    }
  }

  /* ───── Világ ───── */

  let snakes = [];
  const byId = new Map();
  let me = null;
  let state = 'menu';           // menu | play | dead | pause
  let mode = 'solo';            // solo | multi
  let cam = { x: 0, y: 0, z: 1 };
  let deadInfo = null;
  let respawnQueue = [];
  let best = +localStorage.getItem('ana:best') || 0;
  let life = 0;
  let botN = 0;
  // az aktuális világ beállításai (egyedül: a saját menüből; közösen: a házigazdától, a meta üzenetben)
  let foodMul = 1;
  let foodN = FOOD_N;
  let botSet = BOT_SOLO;        // null = automatikus (közös játék régi képlete)
  let botLvl = 1;

  function addSnake(s) { snakes.push(s); byId.set(s.id, s); return s; }
  function removeSnake(s) { s.alive = false; byId.delete(s.id); snakes = snakes.filter((x) => x !== s); }

  /* ───── Étel ───── */

  let seed = (Math.random() * 2 ** 31) | 0;
  const allocNat = (n) => ({
    x: new Float32Array(n), y: new Float32Array(n), ox: new Float32Array(n), oy: new Float32Array(n),
    r: new Float32Array(n), v: new Float32Array(n), g: new Int32Array(n), c: new Array(n), ph: new Float32Array(n),
    cell: new Int32Array(n), items: new Int32Array(n),
  });
  let nat = allocNat(FOOD_N);
  const drops = new Map();
  const deadIds = new Set();

  // Térbeli rács: az evés, a gépi ételkeresés és a rajzolás csak a közeli cellákat nézi végig,
  // nem az összes ételt (10× ételnél és 40 gépnél ez a különbség a sima és a szaggatott játék között).
  const CS = 128, GOFF = R + 256, GN = Math.ceil(2 * GOFF / CS), GCELLS = GN * GN;
  const gStart = new Int32Array(GCELLS + 1), gFill = new Int32Array(GCELLS);
  const dGrid = Array.from({ length: GCELLS }, () => []);
  const dUsed = [];
  const gc = (v) => { const c = ((v + GOFF) / CS) | 0; return c < 0 ? 0 : c >= GN ? GN - 1 : c; };
  function buildGrids() {
    const n = foodN, cell = nat.cell, items = nat.items;
    gStart.fill(0);
    for (let i = 0; i < n; i++) {
      const c = gc(nat.y[i] + nat.oy[i]) * GN + gc(nat.x[i] + nat.ox[i]);
      cell[i] = c; gStart[c + 1]++;
    }
    for (let c = 0; c < GCELLS; c++) { gStart[c + 1] += gStart[c]; gFill[c] = gStart[c]; }
    for (let i = 0; i < n; i++) items[gFill[cell[i]]++] = i;
    for (const c of dUsed) dGrid[c].length = 0;
    dUsed.length = 0;
    for (const [id, f] of drops) {
      f.id = id;
      const c = gc(f.y) * GN + gc(f.x);
      if (!dGrid[c].length) dUsed.push(c);
      dGrid[c].push(f);
    }
  }
  // fn(i) minden természetes ételre, fd(f) minden elhullottra a [x0,x1]×[y0,y1] téglalap celláiban
  function forFood(x0, y0, x1, y1, fn, fd) {
    const cx0 = gc(x0), cx1 = gc(x1), cy0 = gc(y0), cy1 = gc(y1), items = nat.items;
    for (let cy = cy0; cy <= cy1; cy++) {
      for (let cx = cx0; cx <= cx1; cx++) {
        const c = cy * GN + cx;
        for (let k = gStart[c], e = gStart[c + 1]; k < e; k++) fn(items[k]);
        if (fd) { const l = dGrid[c]; for (let k = 0; k < l.length; k++) if (!l[k].gone) fd(l[k]); }
      }
    }
  }

  function natPos(i) {
    const g = nat.g[i];
    const a = hr(seed, i, g, 1) * TAU, d = Math.sqrt(hr(seed, i, g, 2)) * (R - 30);
    nat.x[i] = Math.cos(a) * d; nat.y[i] = Math.sin(a) * d;
    nat.v[i] = hr(seed, i, g, 3) < 0.12 ? 2 : 1;
    nat.r[i] = Math.min(13, 3.6 + Math.sqrt(nat.v[i]) * 2.1) + hr(seed, i, g, 5) * 1.2;
    nat.c[i] = FOOD_COLORS[(hr(seed, i, g, 4) * FOOD_COLORS.length) | 0];
    nat.ph[i] = hr(seed, i, g, 6) * TAU;
    nat.ox[i] = 0; nat.oy[i] = 0;
  }
  function initFood(s, fm) {
    seed = s | 0;
    foodMul = clamp(+fm || 1, FOOD_MIN, FOOD_MAX);
    const n = foodCount(foodMul);
    if (n !== foodN || nat.g.length !== n) { foodN = n; nat = allocNat(n); }
    nat.g.fill(0);
    for (let i = 0; i < foodN; i++) natPos(i);
    drops.clear();
    buildGrids();
  }
  function natEaten(i, g) {
    // valaki megette az i. ételt a g. "generációban" → máshol újranő
    if (!(i >= 0 && i < foodN) || nat.g[i] > g) return false;
    nat.g[i] = g + 1;
    natPos(i);
    return true;
  }
  function addDrop(id, x, y, v, c) {
    if (drops.has(id) || drops.size >= DROP_MAX) return;
    drops.set(id, { id, gone: false, x, y, v, r: Math.min(13, 3.6 + Math.sqrt(v) * 2.1), c, ph: Math.random() * TAU, born: now() });
  }

  // a nálunk futó kígyók evései — ezeket küldjük el
  const myRec = { e: [], d: [], nd: [] };
  const botRec = { e: [], d: [], nd: [] };
  const recFor = (s) => (s.kind === 'me' ? myRec : botRec);
  function recent(list) {
    const t = now() - REC_KEEP;
    while (list.length && list[0][list[0].length - 1] < t) list.shift();
    return list.map((x) => x.slice(0, -1));
  }
  function delDrop(id) {
    const f = drops.get(id);
    if (f) { f.gone = true; drops.delete(id); }
  }
  function applyItems(o) {
    if (Array.isArray(o.e)) for (const [i, g] of o.e) natEaten(i, g);
    if (Array.isArray(o.d)) for (const [id] of o.d) delDrop(id);
    if (Array.isArray(o.nd)) for (const [id, x, y, v, c] of o.nd) addDrop(id, x, y, v, c);
  }

  function safeSpot(minFromMe) {
    // ha a pályát már nagy kígyók töltik ki, többször próbálkozunk (a szabad rést keressük)
    let bestP = null, bestScore = -Infinity;
    for (let t = 0; t < 160; t++) {
      if (t >= 40 && bestScore > 40) break;
      const a = Math.random() * TAU, d = Math.sqrt(Math.random()) * R * 0.82;
      const x = Math.cos(a) * d, y = Math.sin(a) * d;
      let near = Infinity;
      for (const s of snakes) {
        if (!s.alive) continue;
        const b = s.box;
        const bx = x < b.x0 ? b.x0 - x : x > b.x1 ? x - b.x1 : 0, by = y < b.y0 ? b.y0 - y : y > b.y1 ? y - b.y1 : 0;
        if (Math.hypot(bx, by) >= near) continue;   // ez a kígyó biztosan messzebb van a legközelebbinél
        for (let k = 0; k < s.segs.length; k += 2) {
          const q = s.segs[k];
          const dd = Math.hypot(q.x - x, q.y - y) - s.r;
          if (dd < near) near = dd;
        }
      }
      if (me && me.alive && minFromMe) near = Math.min(near, Math.hypot(me.head.x - x, me.head.y - y) - minFromMe + 300);
      if (near > 320) return { x, y, near };
      if (near > bestScore) { bestScore = near; bestP = { x, y, near }; }
    }
    return bestP;
  }

  function spawnBot(lvl) {
    const L = LEVELS[lvl == null ? botLvl : lvl];
    const p = safeSpot(700);
    if (!p || p.near < 120) return null;     // nincs szabad hely (óriás tölti ki a pályát) — később újra próbáljuk
    const roll = Math.random();
    const mass = (roll < 0.55 ? rand(10, 40) : roll < 0.88 ? rand(40, 120) : rand(120, 320)) * L.mass;
    const used = new Set(snakes.filter((s) => s.alive).map((s) => s.name));
    let name = pick(NAMES);
    for (let t = 0; t < 10 && used.has(name); t++) name = pick(NAMES);
    const id = `B${PID.slice(1, 5)}.${botN++}`;
    return addSnake(new Snake({ id, kind: 'bot', x: p.x, y: p.y, ang: Math.atan2(-p.y, -p.x) + rand(-1.2, 1.2), mass, ci: (Math.random() * PALETTE.length) | 0, name, L }));
  }

  function botTarget() {
    if (botSet != null) return botSet;      // a beállított szám: pontosan ennyi gép, a játékosok számától függetlenül
    if (mode === 'solo') return BOT_SOLO;
    const humans = snakes.filter((s) => s.human).length + (me && me.alive ? 0 : 1);
    return clamp(12 - humans * 2, 4, 10);
  }

  function resetWorld(s, fm, bots, lvl) {
    botSet = bots === undefined ? BOT_SOLO : bots;
    botLvl = lvl == null ? 1 : lvl;
    snakes = []; byId.clear(); respawnQueue = []; deadIds.clear();
    myRec.e = []; myRec.d = []; myRec.nd = [];
    botRec.e = []; botRec.d = []; botRec.nd = [];
    me = null;
    initFood(s, fm);
  }

  // A kígyó testéből étel lesz. Visszaadja a darabokat (hogy el lehessen küldeni).
  function bodyToFood(s, did) {
    const total = s.mass * 0.8;
    const pieces = clamp(Math.floor(s.mass / 2.2), 6, Math.min(70, s.segs.length));
    const step = s.segs.length / pieces;
    const v = total / pieces;
    const out = [];
    for (let i = 0; i < pieces; i++) {
      const q = s.segs[Math.floor(i * step)];
      let x = q.x + rand(-s.r, s.r) * 0.7, y = q.y + rand(-s.r, s.r) * 0.7;
      const d = Math.hypot(x, y);
      if (d > R - 25) { x *= (R - 25) / d; y *= (R - 25) / d; }   // a pályán kívülre nem kerülhet étel
      out.push([Math.round(x), Math.round(y), r1(v * rand(0.7, 1.3)), Math.random() < 0.7 ? 0 : 2]);
    }
    placePieces(did, out, s.colors);
    return out;
  }
  function placePieces(did, pieces, colors) {
    pieces.forEach(([x, y, v, ci], k) => addDrop(`${did}:${k}`, x, y, v, colors[ci] || colors[0]));
  }

  function kill(s, reason, killer) {
    if (!s.alive) return;
    const did = `${s.id}~${Math.random().toString(36).slice(2, 7)}`;
    const pieces = bodyToFood(s, did);
    deadIds.add(s.id);
    if (net && s.local) net.pub('x', { id: s.id, did, p: pieces, ci: s.ci, k: killer ? killer.name : null, by: PID }, { qos: 1 });
    if (s.kind === 'me') {
      deadInfo = { reason, killer: killer ? killer.name : null, len: Math.floor(s.mass), rank: rankOf(s), at: now() };
      s.alive = false;
      if (navigator.vibrate) try { navigator.vibrate(180); } catch (e) {}
    } else {
      removeSnake(s);
    }
  }

  function rankOf(s) {
    const alive = snakes.filter((x) => x.alive || x === s).sort((a, b) => b.mass - a.mass);
    return alive.indexOf(s) + 1;
  }

  /* ───── Gépi kígyók ───── */

  function dangerAt(x, y, self, margin, wallOnly) {
    const dc = Math.hypot(x, y), wl = R - 56 - margin * 0.6;   // vastag kígyónak a fal "közelebb" van
    if (dc > wl) return 2 + (dc - wl) / 50;
    if (wallOnly) return 0;
    let worst = 0;
    for (const o of snakes) {
      if (!o.alive || o === self) continue;
      if (self && o.r * CRUSH < self.r) continue;   // ez a vékony test nem veszélyes ránk
      const b = o.box, m = margin + o.r;
      if (x < b.x0 - m || x > b.x1 + m || y < b.y0 - m || y > b.y1 + m) continue;
      const lim = (o.r + margin) * (o.r + margin);
      for (let k = 0; k < o.segs.length; k += 2) {
        const q = o.segs[k];
        const dx = q.x - x, dy = q.y - y;
        const d2 = dx * dx + dy * dy;
        if (d2 < lim) { const w = 1 - Math.sqrt(d2) / (o.r + margin) + 0.5; if (w > worst) worst = w; }
      }
    }
    return worst;
  }

  function botThink(b, dt) {
    b.think -= dt;
    if (b.think > 0) return;
    const L = b.L;
    b.think = rand(L.think[0], L.think[1]);
    const h = b.head;
    const look = Math.min(70 + b.r * 4, 250 + b.r * 1.8) * L.look;   // óriásnál ne lásson a fél pályán át (különben a fal mindig "előtte" van)
    const margin = b.r + L.margin;

    // 1) Veszély előttünk? Akkor a legbiztonságosabb irány felé fordulunk.
    //    (A könnyű gép néha "nem figyel" — ilyenkor csak a falat veszi észre.)
    const blind = L.blind && Math.random() < L.blind;
    const dz = (x, y) => (blind ? dangerAt(x, y, null, margin, true) : dangerAt(x, y, b, margin));
    const ahead = Math.max(dz(h.x + Math.cos(b.ang) * look, h.y + Math.sin(b.ang) * look),
      dz(h.x + Math.cos(b.ang) * look * 0.5, h.y + Math.sin(b.ang) * look * 0.5));
    if (ahead > 0) {
      let bestA = b.ang, bestD = Infinity;
      for (const off of L.dirs) {
        const a = b.ang + off;
        const d = dz(h.x + Math.cos(a) * look, h.y + Math.sin(a) * look) +
          dz(h.x + Math.cos(a) * look * 0.5, h.y + Math.sin(a) * look * 0.5) + Math.abs(off) * 0.05;
        if (d < bestD) { bestD = d; bestA = a; }
      }
      b.target = bestA;
      // csak kígyó elől menekülve gyorsít (a fal veszélye ≥ 2) — gyorsítva szélesebb ívben fordul, a falnak menne
      b.boost = ahead > 1 && ahead < 2 && b.mass > 40 && Math.random() < 0.3;
      return;
    }

    // 2) Támadás: az "agresszív" kígyó egy játékos feje elé vág; a profi körbe is teker.
    if (b.aggro) {
      let prey = null, pd = L.preyR;
      for (const s of snakes) {
        if (!s.alive || !s.human || b.mass < s.mass * L.preyK) continue;
        const d = Math.hypot(s.head.x - h.x, s.head.y - h.y);
        if (d < pd) { pd = d; prey = s; }
      }
      if (prey) {
        const ph = prey.head;
        const orbit = prey.r * 3 + 75;
        // körbetekerés: ha elég hosszú vagyunk, a zsákmány feje körül körözünk, a testünk gyűrűt zár
        if (L.circle && pd < orbit * 2.2 && b.segs.length * b.spacing() > orbit * TAU * 1.15) {
          if (!b.circDir) b.circDir = Math.random() < 0.5 ? 1 : -1;
          const a0 = Math.atan2(h.y - ph.y, h.x - ph.x) + b.circDir * 0.85;
          const rr = Math.max(prey.r * 2 + b.r + 18, orbit * (pd < orbit * 1.2 ? 0.8 : 1));
          b.target = Math.atan2(ph.y + Math.sin(a0) * rr - h.y, ph.x + Math.cos(a0) * rr - h.x);
          b.boost = b.mass > 25;
          return;
        }
        b.circDir = 0;
        // elévágás: a zsákmány várható útjának egy pontja felé (a profi messzebbre számol előre)
        const lead = L.lead + prey.r * 3 + (L.circle ? pd * 0.3 : 0);
        const pa = prey.target != null && L.circle ? prey.ang + wrap(prey.target - prey.ang) * 0.5 : prey.ang;
        const tx = ph.x + Math.cos(pa) * lead;
        const ty = ph.y + Math.sin(pa) * lead;
        b.target = Math.atan2(ty - h.y, tx - h.x);
        b.boost = pd < L.huntBoost && b.mass > 30;
        return;
      }
    }

    // 3) Étel keresése (érték / távolság) — csak a közeli rácscellákban
    let bx = 0, by = 0, bv = 0, bestS = 0;
    const range = (380 + b.r * 3) * L.food;
    const consider = (fx, fy, v) => {
      const dx = fx - h.x, dy = fy - h.y;
      if (dx > range || dx < -range || dy > range || dy < -range) return;
      const d = Math.sqrt(dx * dx + dy * dy) + 20;
      if (d > range) return;
      const turn = Math.abs(wrap(Math.atan2(dy, dx) - b.ang));
      const s = v / (d * (1 + turn * 0.8));
      if (s > bestS) { bestS = s; bx = fx; by = fy; bv = v; }
    };
    forFood(h.x - range, h.y - range, h.x + range, h.y + range,
      (i) => consider(nat.x[i] + nat.ox[i], nat.y[i] + nat.oy[i], nat.v[i]),
      (f) => consider(f.x, f.y, f.v));
    if (bestS > 0) {
      b.target = Math.atan2(by - h.y, bx - h.x) + (L.noise ? rand(-L.noise, L.noise) : 0);
      b.boost = bv > 3 && b.mass > 30 && Math.random() < 0.25;
    } else {
      b.wander += rand(-0.6, 0.6);
      if (Math.hypot(h.x, h.y) > R * 0.7) b.wander = Math.atan2(-h.y, -h.x) + rand(-0.6, 0.6);
      b.target = b.wander;
      b.boost = false;
    }
  }

  /* ───── Ütközés, evés ───── */

  // Igaz, ha "a" feje nekiment valaminek. Csak a nálunk futó kígyókat vizsgáljuk —
  // a többiek a saját telefonjukon döntenek.
  const SPAWN_SAFE = 2000;
  function checkHit(a) {
    const h = a.head;
    if (Math.hypot(h.x, h.y) > R - a.r * 0.6) return { reason: 'wall' };
    if ((a.kind === 'me' || a.kind === 'bot') && now() - a.born < SPAWN_SAFE) return null;   // születés utáni védelem
    for (const b of snakes) {
      if (b === a || !b.alive) continue;
      const bx = b.box, m = a.r;
      if (h.x < bx.x0 - m || h.x > bx.x1 + m || h.y < bx.y0 - m || h.y > bx.y1 + m) continue;
      const bh = b.head;
      const hr2 = (a.r + b.r) ** 2;
      if ((bh.x - h.x) ** 2 + (bh.y - h.y) ** 2 < hr2 * 0.6) {
        if (a.mass <= b.mass) return { reason: 'snake', killer: b };
        continue;
      }
      if (b.r * CRUSH < a.r) continue;      // ilyen vékony test nem állítja meg ezt a fejet
      const lim = (a.r * 0.65 + b.r * 0.85) ** 2;
      for (let k = 2; k < b.segs.length; k++) {
        const q = b.segs[k];
        const dx = q.x - h.x, dy = q.y - h.y;
        if (dx * dx + dy * dy < lim) return { reason: 'snake', killer: b };
      }
    }
    return null;
  }

  function collide() {
    for (const s of snakes.slice()) {
      if (!s.alive || !s.local) continue;
      if (s.kind === 'bot' && !hosting()) continue;
      const hit = checkHit(s);
      if (hit) kill(s, hit.reason, hit.killer);
    }
  }

  function eat(dt) {
    const t = now();
    const pull = Math.min(1, dt * 7);
    const items = nat.items;
    for (const s of snakes) {
      if (!s.alive || !s.local) continue;
      const rec = recFor(s);
      const h = s.head;
      const mag = magFor(s.r);
      const mag2 = mag * mag;
      const gm = growMul(s.mass);   // a természetes étel értéke a mérettel nő (lásd growMul)
      // a mágnes legalább a fejnél gyorsabban húzza az ételt — különben a mozgó fej mögött "lóg" és sosem éri utol
      const chase = ((s.boosting ? BOOST : SPEED) * spMulFor(s.r) * 1.4 + 30) * dt;
      const cx0 = gc(h.x - mag), cx1 = gc(h.x + mag), cy0 = gc(h.y - mag), cy1 = gc(h.y + mag);
      for (let cy = cy0; cy <= cy1; cy++) {
        for (let cx = cx0; cx <= cx1; cx++) {
          const c = cy * GN + cx;
          for (let k = gStart[c], e = gStart[c + 1]; k < e; k++) {
            const i = items[k];
            const fx = nat.x[i] + nat.ox[i], fy = nat.y[i] + nat.oy[i];
            const dx = h.x - fx, dy = h.y - fy;
            if (dx > mag || dx < -mag || dy > mag || dy < -mag) continue;
            const d2 = dx * dx + dy * dy;
            if (d2 > mag2) continue;
            if (Math.sqrt(d2) < s.r + nat.r[i] * 0.5) {
              s.mass += nat.v[i] * gm;
              rec.e.push([i, nat.g[i], t]);
              natEaten(i, nat.g[i]);
            } else { const k = Math.min(1, Math.max(pull, chase / Math.sqrt(d2))); nat.ox[i] += dx * k; nat.oy[i] += dy * k; }   // mágnes
          }
          const l = dGrid[c];
          for (let k = 0; k < l.length; k++) {
            const f = l[k];
            if (f.gone) continue;
            const dx = h.x - f.x, dy = h.y - f.y;
            if (dx > mag || dx < -mag || dy > mag || dy < -mag) continue;
            const d2 = dx * dx + dy * dy;
            if (d2 > mag2) continue;
            if (Math.sqrt(d2) < s.r + f.r * 0.5) {
              s.mass += f.v;
              rec.d.push([f.id, t]);
              delDrop(f.id);
            } else { const k = Math.min(1, Math.max(pull, chase / Math.sqrt(d2))); f.x += dx * k; f.y += dy * k; }
          }
        }
      }
    }
  }

  /* ───── Hálózat (közös játék) ───── */

  let net = null;
  let room = null;              // { code, host, hostTs }
  let isHost = false;
  let netOnline = 0;
  let seq = 0, botSeq = 0;
  let lastSend = 0, lastBotSend = 0, lastFull = 0, lastFoodSnap = 0, lastPresence = 0;
  let lastBotMsg = 0, joinedAt = 0;
  const lastSeq = new Map();
  const peers = new Map();      // pid → utolsó üzenet ideje
  let botFullIdx = 0;
  let pendingFood = null;
  let metaWait = null;
  let joinReady = false;

  const hosting = () => mode === 'solo' || isHost;
  // a megtartott (retained) meta üzenet: a mag mellett a házigazda beállításai is ebben mennek mindenkihez
  const metaMsg = () => ({ host: PID, seed, ts: room.hostTs, fm: foodMul, bn: botSet, bl: botLvl });
  const readBots = (v) => (v == null ? null : clamp(Math.round(+v) || 0, 0, BOTS_MAX));
  const readLvl = (v) => clamp(Math.round(+v) || 0, 0, LEVELS.length - 1);

  function startNet(code, asHost) {
    stopNet();
    room = { code, host: asHost ? PID : null, hostTs: 0 };
    isHost = false;
    lastSeq.clear(); peers.clear();
    lastBotMsg = 0; joinedAt = now();
    net = new AnaNet(code, {
      onMsg,
      onStatus: (n) => { netOnline = n; updateCode(); },
      onConnect: (e) => {
        if (isHost) {
          net.pubTo(e, 'm', metaMsg(), { retain: true, qos: 1 });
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
    for (const s of snakes) if (s.kind === 'rbot') { s.kind = 'bot'; s.L = LEVELS[botLvl]; s.err.x = s.err.y = 0; }
    net.pub('m', metaMsg(), { retain: true, qos: 1 });
    net.pub('f', { s: seed, g: Array.from(nat.g) }, { retain: true, qos: 1 });
  }
  function resignHost() {
    if (!isHost) return;
    isHost = false;
    for (const s of snakes.slice()) if (s.kind === 'bot') removeSnake(s);
    respawnQueue = [];
  }

  function onMsg(topic, o) {
    const t = now();
    if (topic === 'm') {
      if (!room || typeof o.seed !== 'number') return;
      if (state === 'joining') {
        if (joinReady) return;
        clearTimeout(metaWait);
        botSet = readBots(o.bn);
        botLvl = o.bl == null ? 1 : readLvl(o.bl);
        initFood(o.seed, o.fm == null ? 1 : o.fm);
        if (pendingFood && pendingFood.s === o.seed) mergeFood(pendingFood);
        room.host = o.host; room.hostTs = o.ts || 0;
        lastBotMsg = t;
        joinReady = true;
        // egy pillanatig csak figyelünk, hogy lássuk a többi kígyót, és szabad helyen szülessünk
        $('wait-txt').innerHTML = `Csatlakozva!<br><small class="info">${esc(settingsLine())}</small>`;
        setTimeout(() => { if (state === 'joining' && room) enterPlay(); }, 1300);
        return;
      }
      if (o.seed !== seed) return;
      if (o.host !== PID && isHost && (o.ts || 0) > room.hostTs) resignHost();
      if ((o.ts || 0) >= room.hostTs) {
        room.host = o.host; room.hostTs = o.ts || 0;
        if (o.host !== PID && 'bn' in o) { botSet = readBots(o.bn); botLvl = readLvl(o.bl); }
      }
      return;
    }
    if (topic === 'f') {
      if (typeof o.s !== 'number' || !Array.isArray(o.g)) return;
      if (state === 'joining') { if (joinReady && o.s === seed) mergeFood(o); else pendingFood = o; return; }
      if (o.s === seed && !isHost) mergeFood(o);
      return;
    }
    if ((state === 'joining' && !joinReady) || state === 'menu' || mode !== 'multi') return;
    if (topic.startsWith('s/')) {
      const pid = topic.slice(2);
      if (pid === PID) return;
      peers.set(pid, t);
      applyItems(o);
      if (!o.id || deadIds.has(o.id)) return;
      if ((lastSeq.get(o.id) || 0) >= o.q) return;
      lastSeq.set(o.id, o.q);
      let s = byId.get(o.id);
      if (!s) {
        s = addSnake(new Snake({ id: o.id, kind: 'remote', x: o.x, y: o.y, ang: o.a, mass: o.m, ci: o.c | 0, name: String(o.n || 'Játékos').slice(0, 14), pts: o.f }));
      }
      s.name = String(o.n || s.name).slice(0, 14);
      s.applyNet(o.x, o.y, o.a, o.ta, o.b, o.m, o.f);
      return;
    }
    if (topic === 'b') {
      if (o.h === PID) return;
      if (isHost) {
        if (o.h < PID) resignHost(); else return;
      }
      peers.set(o.h, t);
      lastBotMsg = t;
      if (room) room.host = o.h;
      applyItems(o);
      if ((lastSeq.get('b:' + o.h) || 0) >= o.q) return;
      lastSeq.set('b:' + o.h, o.q);
      const full = o.f || {};
      for (const [id, x, y, a, ta, b, m, ci, name] of o.l || []) {
        if (deadIds.has(id)) continue;
        let s = byId.get(id);
        if (!s) s = addSnake(new Snake({ id, kind: 'rbot', x, y, ang: a, mass: m, ci, name, pts: full[id] }));
        if (s.kind !== 'rbot') continue;
        s.applyNet(x, y, a, ta, b, m, full[id]);
      }
      return;
    }
    if (topic === 'x') {
      if (o.by === PID || !o.id || !o.did) return;
      if (deadIds.has(o.id)) return;
      deadIds.add(o.id);
      const s = byId.get(o.id);
      const colors = s ? s.colors : PALETTE[(o.ci | 0) % PALETTE.length];
      placePieces(o.did, o.p || [], colors);
      if (s) removeSnake(s);
    }
  }

  function mergeFood(o) {
    // csak azonos méretű (azonos szorzójú) táblát fogadunk el — eltérő darabszámmal nem futhatunk
    if (o.g.length !== foodN) return;
    const n = foodN;
    for (let i = 0; i < n; i++) if (o.g[i] > nat.g[i]) { nat.g[i] = o.g[i]; natPos(i); }
  }

  function netTick() {
    if (!net || mode !== 'multi') return;
    const t = now();
    // saját kígyó
    if (me && me.alive && t - lastSend >= SEND_MS) {
      lastSend = t;
      const h = me.head;
      const msg = { id: me.id, n: me.name, c: me.ci, x: r1(h.x), y: r1(h.y), a: r3(me.ang), ta: r3(me.target), b: me.boosting ? 1 : 0, m: r1(me.mass), q: ++seq,
        e: recent(myRec.e), d: recent(myRec.d), nd: recent(myRec.nd) };
      if (t - lastFull > 900) { lastFull = t; msg.f = me.bodyPts(32); }
      net.pub('s/' + PID, msg);
    } else if ((!me || !me.alive) && t - lastPresence > 500) {
      lastPresence = t;
      net.pub('s/' + PID, { id: null, q: ++seq, e: recent(myRec.e), d: recent(myRec.d), nd: recent(myRec.nd) });
    }
    // gépi kígyók (házigazda)
    if (isHost && t - lastBotSend >= BOT_SEND_MS) {
      lastBotSend = t;
      const bots = snakes.filter((s) => s.alive && s.kind === 'bot');
      const l = bots.map((s) => [s.id, r1(s.head.x), r1(s.head.y), r3(s.ang), r3(s.target), s.boosting ? 1 : 0, r1(s.mass), s.ci, s.name]);
      const f = {};
      for (let k = 0; k < 2 && bots.length; k++) { const s = bots[botFullIdx++ % bots.length]; f[s.id] = s.bodyPts(28); }
      net.pub('b', { h: PID, q: ++botSeq, l, f, e: recent(botRec.e), d: recent(botRec.d), nd: recent(botRec.nd) });
      if (t - lastFoodSnap > 5000) { lastFoodSnap = t; net.pub('f', { s: seed, g: Array.from(nat.g) }, { retain: true }); }
    }
    // házigazda-csere: ha a gépi kígyók már nem jönnek, a legkisebb azonosítójú átveszi
    if (!isHost && room && t - Math.max(lastBotMsg, joinedAt) > 5000) {
      const alive = [PID, ...[...peers].filter(([, at]) => t - at < 3000).map(([p]) => p)].sort();
      if (alive[0] === PID) becomeHost();
      else lastBotMsg = t - 2500;   // adjunk még egy kis időt a másiknak
    }
    // eltűnt játékosok és gépi kígyók
    for (const s of snakes.slice()) {
      if (s.kind === 'remote' && t - s.netT > 3000) removeSnake(s);
      else if (s.kind === 'rbot' && t - s.netT > 2000) removeSnake(s);
    }
  }

  /* ───── Irányítás ───── */

  const joy = { cx: 0, cy: 0, r: 62, id: null, dx: 0, dy: 0, active: false };
  const boostBtn = { cx: 0, cy: 0, r: 38, id: null, on: false };
  const keys = {};
  let mouseAim = null;

  function layoutControls() {
    const rect = $('safe').getBoundingClientRect();
    safe.t = rect.top; safe.l = rect.left; safe.r = W - rect.right; safe.b = H - rect.bottom;
    joy.r = clamp(Math.min(W, H) * 0.16, 52, 78);
    joy.cx = safe.l + 22 + joy.r;
    joy.cy = H - safe.b - 22 - joy.r;
    boostBtn.r = clamp(joy.r * 0.62, 34, 48);
    boostBtn.cx = W - safe.r - 28 - boostBtn.r;
    boostBtn.cy = H - safe.b - 30 - boostBtn.r;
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
    if (d > 6 && me) me.target = Math.atan2(y - joy.cy, x - joy.cx);
  }

  cv.addEventListener('pointerdown', (e) => {
    if (state !== 'play') return;
    e.preventDefault();
    const x = e.clientX, y = e.clientY;
    if (e.pointerType === 'mouse') {
      if (me) me.boost = true;
      boostBtn.id = e.pointerId;
      return;
    }
    if (Math.hypot(x - boostBtn.cx, y - boostBtn.cy) < boostBtn.r * 1.5 && boostBtn.id == null) {
      boostBtn.id = e.pointerId; boostBtn.on = true; if (me) me.boost = true;
      return;
    }
    // A bal alsó kör környéke (vagy bárhol a képernyő bal felén lent) irányít.
    const nearJoy = Math.hypot(x - joy.cx, y - joy.cy) < joy.r * 2.2 || (x < W * 0.55 && y > H * 0.45);
    if (nearJoy && joy.id == null) {
      joy.id = e.pointerId; joy.active = true;
      setJoy(x, y);
    }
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
    if (e.pointerId === boostBtn.id) { boostBtn.id = null; boostBtn.on = false; if (me) me.boost = false; }
  };
  window.addEventListener('pointerup', release);
  window.addEventListener('pointercancel', release);
  window.addEventListener('keydown', (e) => {
    if (e.target && e.target.tagName === 'INPUT') return;
    keys[e.key] = true;
    if (e.key === ' ' && me) { me.boost = true; e.preventDefault(); }
    if (e.key === 'Escape' && state === 'play') openMenu();
  });
  window.addEventListener('keyup', (e) => {
    keys[e.key] = false;
    if (e.key === ' ' && me && boostBtn.id == null) me.boost = false;
  });
  document.addEventListener('contextmenu', (e) => e.preventDefault());

  function playerInput() {
    if (!me || !me.alive) return;
    let kx = 0, ky = 0;
    if (keys.ArrowLeft || keys.a) kx--; if (keys.ArrowRight || keys.d) kx++;
    if (keys.ArrowUp || keys.w) ky--; if (keys.ArrowDown || keys.s) ky++;
    if (kx || ky) { me.target = Math.atan2(ky, kx); mouseAim = null; return; }
    if (mouseAim && joy.id == null) me.target = Math.atan2(mouseAim.y - H / 2, mouseAim.x - W / 2);
  }

  /* ───── Rajzolás ───── */

  const bgPattern = (() => {
    const c = document.createElement('canvas');
    const w = 84, h = 72;
    c.width = w; c.height = h;
    const g = c.getContext('2d');
    g.fillStyle = '#0A1A13'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#123224'; g.lineWidth = 2;
    const hex = (cx, cy) => {
      g.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = Math.PI / 3 * i;
        const x = cx + Math.cos(a) * 24, y = cy + Math.sin(a) * 24;
        i ? g.lineTo(x, y) : g.moveTo(x, y);
      }
      g.closePath(); g.stroke();
    };
    hex(0, 0); hex(84, 0); hex(0, 72); hex(84, 72); hex(42, 36);
    hex(42, -36); hex(42, 108);
    return ctx.createPattern(c, 'repeat');
  })();

  function drawSnake(s, vx0, vy0, vx1, vy1) {
    const b = s.box;
    if (b.x1 < vx0 || b.x0 > vx1 || b.y1 < vy0 || b.y0 > vy1) return;
    const segs = s.segs, n = segs.length, r = s.r;
    const [main, dark, light] = s.colors;
    const prot = s.kind !== 'remote' && now() - s.born < SPAWN_SAFE;
    if (prot) ctx.globalAlpha = 0.45 + 0.35 * Math.sin(now() / 90);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const trace = () => {
      ctx.beginPath();
      ctx.moveTo(segs[n - 1].x, segs[n - 1].y);
      for (let k = n - 2; k >= 0; k--) ctx.lineTo(segs[k].x, segs[k].y);
    };
    trace();
    const baseA = ctx.globalAlpha;
    if (s.boosting) {
      ctx.strokeStyle = main; ctx.globalAlpha = 0.22 * baseA; ctx.lineWidth = r * 2 + 16; ctx.stroke(); ctx.globalAlpha = baseA;
    }
    ctx.strokeStyle = dark; ctx.lineWidth = r * 2 + 4; ctx.stroke();
    ctx.strokeStyle = main; ctx.lineWidth = r * 2; ctx.stroke();
    // anakonda-foltok
    ctx.fillStyle = dark;
    ctx.globalAlpha = 0.75 * baseA;
    const every = 4;
    for (let k = n - 1 - ((n - 1) % every); k >= every && r * cam.z > 1.5; k -= every) {   // túl kicsi foltot nem rajzolunk
      const q = segs[k], p = segs[k - 1];
      if (q.x < vx0 - r || q.x > vx1 + r || q.y < vy0 - r || q.y > vy1 + r) continue;
      const a = Math.atan2(p.y - q.y, p.x - q.x) + Math.PI / 2;
      const side = (k / every) % 2 === 0 ? 1 : -1;
      ctx.beginPath();
      ctx.arc(q.x + Math.cos(a) * r * 0.42 * side, q.y + Math.sin(a) * r * 0.42 * side, r * 0.34, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = baseA;
    trace();
    ctx.strokeStyle = light; ctx.globalAlpha = 0.22 * baseA; ctx.lineWidth = r * 0.55; ctx.stroke(); ctx.globalAlpha = baseA;
    // fej
    const h = segs[0];
    ctx.fillStyle = main; ctx.strokeStyle = dark; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(h.x, h.y, r * 1.08, 0, TAU); ctx.fill(); ctx.stroke();
    const look = s.target;
    for (const side of [-1, 1]) {
      const a = s.ang + side * 0.62;
      const ex = h.x + Math.cos(a) * r * 0.55, ey = h.y + Math.sin(a) * r * 0.55;
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(ex, ey, r * 0.36, 0, TAU); ctx.fill();
      ctx.fillStyle = '#0B0B0F';
      ctx.beginPath(); ctx.arc(ex + Math.cos(look) * r * 0.15, ey + Math.sin(look) * r * 0.15, r * 0.19, 0, TAU); ctx.fill();
    }
    // név (a játékosoké hangsúlyosabb)
    if (s !== me || state !== 'play') {
      ctx.font = `${s.human ? 700 : 600} ${Math.round((s.human ? 14 : 12) / cam.z)}px -apple-system, Segoe UI, Roboto, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillStyle = s.human ? '#FFFFFF' : 'rgba(255,255,255,.65)';
      ctx.fillText(s.name, h.x, h.y - r - 10 / cam.z);
    }
    ctx.globalAlpha = 1;
  }

  let foodLod = 0;               // 1/zoom, ha nagyon messziről nézünk (egyszerűsített étel), különben 0
  function drawFood(x, y, r, c, ph, t) {
    if (foodLod) {
      const q = Math.max(r, foodLod * 0.9);
      ctx.fillStyle = c; ctx.fillRect(x - q, y - q, q * 2, q * 2);
      return;
    }
    const pr = r * (1 + Math.sin(t * 3 + ph) * 0.12);
    ctx.fillStyle = c;
    ctx.globalAlpha = 0.18;
    ctx.beginPath(); ctx.arc(x, y, pr * 2.1, 0, TAU); ctx.fill();
    ctx.globalAlpha = 1;
    ctx.beginPath(); ctx.arc(x, y, pr, 0, TAU); ctx.fill();
  }

  function draw(tm) {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.fillStyle = '#1A0A0D';
    ctx.fillRect(0, 0, W, H);

    const z = cam.z;
    ctx.save();
    ctx.translate(W / 2, H / 2);
    ctx.scale(z, z);
    ctx.translate(-cam.x, -cam.y);
    const vx0 = cam.x - W / 2 / z, vx1 = cam.x + W / 2 / z, vy0 = cam.y - H / 2 / z, vy1 = cam.y + H / 2 / z;

    ctx.beginPath(); ctx.arc(0, 0, R, 0, TAU);
    ctx.fillStyle = z < 0.28 ? '#0C1E16' : bgPattern; ctx.fill();   // messziről a minta csak zaj lenne
    ctx.lineWidth = Math.max(14, 4 / z); ctx.strokeStyle = 'rgba(239,68,68,.55)'; ctx.stroke();
    ctx.lineWidth = Math.max(3, 1.5 / z); ctx.strokeStyle = '#F87171'; ctx.stroke();

    const t = tm / 1000;
    foodLod = z < 0.32 ? 1 / z : 0;
    // csak a képernyőre eső rácscellák ételét nézzük
    forFood(vx0 - 30, vy0 - 30, vx1 + 30, vy1 + 30, (i) => {
      const x = nat.x[i] + nat.ox[i], y = nat.y[i] + nat.oy[i];
      if (x < vx0 - 30 || x > vx1 + 30 || y < vy0 - 30 || y > vy1 + 30) return;
      drawFood(x, y, nat.r[i], nat.c[i], nat.ph[i], t);
    }, (f) => {
      if (f.x < vx0 - 30 || f.x > vx1 + 30 || f.y < vy0 - 30 || f.y > vy1 + 30) return;
      drawFood(f.x, f.y, f.r, f.c, f.ph, t);
    });

    for (const s of snakes) if (s.alive && s !== me) drawSnake(s, vx0, vy0, vx1, vy1);
    if (me && me.alive) drawSnake(me, vx0, vy0, vx1, vy1);
    ctx.restore();

    if (state === 'play' || state === 'pause') drawControls();
    if (state === 'play' || state === 'pause' || state === 'dead') drawMinimap();
  }

  function drawControls() {
    ctx.fillStyle = 'rgba(255,255,255,.07)';
    ctx.strokeStyle = 'rgba(255,255,255,.22)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(joy.cx, joy.cy, joy.r, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.25)';
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2;
      ctx.beginPath(); ctx.arc(joy.cx + Math.cos(a) * joy.r * 0.78, joy.cy + Math.sin(a) * joy.r * 0.78, 2.5, 0, TAU); ctx.fill();
    }
    let kx = joy.dx, ky = joy.dy;
    if (!joy.active && me && me.alive) { kx = Math.cos(me.target) * joy.r * 0.35; ky = Math.sin(me.target) * joy.r * 0.35; }
    ctx.fillStyle = joy.active ? 'rgba(74,222,128,.9)' : 'rgba(255,255,255,.55)';
    ctx.beginPath(); ctx.arc(joy.cx + kx, joy.cy + ky, joy.r * 0.42, 0, TAU); ctx.fill();

    const on = boostBtn.on || (me && me.boost);
    const can = me && me.mass > MIN_BOOST_MASS;
    ctx.fillStyle = on && can ? 'rgba(250,204,21,.9)' : 'rgba(255,255,255,.09)';
    ctx.strokeStyle = 'rgba(255,255,255,.22)';
    ctx.beginPath(); ctx.arc(boostBtn.cx, boostBtn.cy, boostBtn.r, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.save();
    ctx.translate(boostBtn.cx, boostBtn.cy);
    const k = boostBtn.r / 38;
    ctx.scale(k, k);
    ctx.fillStyle = on && can ? '#1A1405' : can ? 'rgba(255,255,255,.85)' : 'rgba(255,255,255,.3)';
    ctx.beginPath();
    ctx.moveTo(3, -17); ctx.lineTo(-10, 3); ctx.lineTo(-1, 3); ctx.lineTo(-4, 17); ctx.lineTo(10, -4); ctx.lineTo(1, -4); ctx.lineTo(3, -17);
    ctx.fill();
    ctx.restore();
  }

  function drawMinimap() {
    const mr = clamp(Math.min(W, H) * 0.1, 34, 56);
    const cx = boostBtn.cx;
    const cy = boostBtn.cy - boostBtn.r - 18 - mr;
    ctx.fillStyle = 'rgba(10,25,19,.7)';
    ctx.strokeStyle = 'rgba(248,113,113,.5)';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(cx, cy, mr, 0, TAU); ctx.fill(); ctx.stroke();
    const k = mr / R;
    // a nagy (látható vastagságú) kígyók testét is felrajzoljuk — így látszik, mennyit töltenek ki a pályából
    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, mr, 0, TAU); ctx.clip();
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (const s of snakes) {
      if (!s.alive || s.r * k * 2 < 1.2) continue;
      const g = s.segs, st = Math.max(1, Math.floor(g.length / 80));
      ctx.beginPath(); ctx.moveTo(cx + g[0].x * k, cy + g[0].y * k);
      for (let q = st; q < g.length; q += st) ctx.lineTo(cx + g[q].x * k, cy + g[q].y * k);
      ctx.strokeStyle = s === me ? 'rgba(255,255,255,.55)' : s.colors[0]; ctx.globalAlpha = s === me ? 1 : 0.5;
      ctx.lineWidth = s.r * k * 2; ctx.stroke();
    }
    ctx.restore();
    for (const s of snakes) {
      if (!s.alive || s === me) continue;
      if (!s.human && s.mass < 60) continue;
      ctx.fillStyle = s.colors[0]; ctx.globalAlpha = s.human ? 1 : 0.55;
      ctx.beginPath(); ctx.arc(cx + s.head.x * k, cy + s.head.y * k, s.human ? 2.6 : clamp(s.r * k * 4, 1.5, 3.5), 0, TAU); ctx.fill();
    }
    ctx.globalAlpha = 1;
    if (me && me.alive) {
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(cx + me.head.x * k, cy + me.head.y * k, 3.2, 0, TAU); ctx.fill();
    }
  }

  /* ───── HUD ───── */

  let hudT = 0;
  // a ranglistán a nagy számok röviden (különben a nevek nem férnek ki): 23,2k · 1,4M
  const fmtBig = (v) => {
    v = Math.floor(v);
    if (v < 10000) return String(v);
    const [d, u] = v < 1e6 ? [1e3, 'k'] : [1e6, 'M'];
    return String(v / d < 100 ? Math.floor(v / d * 10) / 10 : Math.floor(v / d)).replace('.', ',') + u;
  };
  function updateHud(dt) {
    hudT -= dt;
    if (hudT > 0) return;
    hudT = 0.4;
    if (me) $('score').textContent = Math.floor(me.mass);
    const alive = snakes.filter((s) => s.alive).sort((a, b) => b.mass - a.mass);
    const top = alive.slice(0, 6);
    const row = (s, i) => `<div class="lb-row ${s === me ? 'me' : ''} ${s.human ? 'hum' : ''}"><span class="n">${i + 1}</span><span class="dot" style="background:${s.colors[0]}"></span><span class="nm">${esc(s.name)}</span><span class="v">${fmtBig(s.mass)}</span></div>`;
    let html = '<div class="lb-title">Ranglista</div>' + top.map(row).join('');
    if (mode === 'multi') $('code-n').textContent = `${new Set([PID, ...[...peers].filter(([, at]) => now() - at < 3000).map(([p]) => p)]).size} fő`;
    if (me && me.alive && !top.includes(me)) html += '<div class="lb-sep"></div>' + row(me, alive.indexOf(me));
    $('lb').innerHTML = html;
  }
  function updateCode() {
    const chip = $('code-chip');
    if (!chip) return;
    chip.hidden = mode !== 'multi' || !room;
    if (room) {
      $('code-txt').textContent = room.code;
      $('code-dot').className = 'net-dot ' + (netOnline > 0 ? 'on' : 'off');
    }
  }

  /* ───── Képernyők ───── */

  const show = (id, on) => { $(id).hidden = !on; };
  const OVERLAYS = ['ov-start', 'ov-join', 'ov-host', 'ov-wait', 'ov-dead', 'ov-pause', 'ov-share'];
  const only = (id) => { for (const o of OVERLAYS) show(o, o === id); };

  /* ───── Beállítások: bogyók szorzója, gépi ellenfelek száma, gépek erőssége ───── */

  const FOOD_STEPS = [0.1, 0.25, 0.5, 0.75, 1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10];
  const fmtMul = (v) => String(Math.round(v * 100) / 100).replace('.', ',');
  const fmtN = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  // solo: az egyéni játék; host: a közös játék házigazdája (null gépszám = automatikus, a régi képlet)
  const OPT = {
    solo: { kf: 'ana:food', kb: 'ana:bots', kl: 'ana:lvl', botsDef: BOT_SOLO },
    host: { kf: 'ana:hfood', kb: 'ana:hbots', kl: 'ana:hlvl', botsDef: null },
  };
  const opts = {};
  function loadOpts(k) {
    const c = OPT[k];
    const f = parseFloat(localStorage.getItem(c.kf));
    const braw = localStorage.getItem(c.kb);
    const b = braw === null || braw === '' ? NaN : parseInt(braw, 10);
    const l = parseInt(localStorage.getItem(c.kl), 10);
    opts[k] = {
      food: Number.isFinite(f) ? clamp(f, FOOD_MIN, FOOD_MAX) : 1,
      bots: Number.isFinite(b) ? clamp(b, 0, BOTS_MAX) : c.botsDef,
      lvl: Number.isFinite(l) ? clamp(l, 0, LEVELS.length - 1) : 1,
    };
  }
  function saveOpts(k) {
    const c = OPT[k], o = opts[k];
    localStorage.setItem(c.kf, String(o.food));
    if (o.bots == null) localStorage.removeItem(c.kb); else localStorage.setItem(c.kb, String(o.bots));
    localStorage.setItem(c.kl, String(o.lvl));
  }
  const parseNum = (el) => {
    const v = el.valueAsNumber;
    if (Number.isFinite(v)) return v;
    const t = String(el.value || '').trim().replace(',', '.');
    return t === '' ? NaN : Number(t);
  };

  function optsHtml(k) {
    const lv = LEVEL_NAMES.map((n, i) => `<button type="button" data-l="${i}" aria-pressed="false">${n}</button>`).join('');
    return `
      <div class="opt">
        <label class="opt-l" for="${k}-food">Bogyók</label>
        <div class="stp"><button type="button" class="stp-b" data-d="-1" aria-label="Kevesebb bogyó">−</button><span class="stp-w mul"><input id="${k}-food" type="number" inputmode="decimal" min="${FOOD_MIN}" max="${FOOD_MAX}" step="any" enterkeyhint="done" aria-describedby="${k}-food-n"></span><button type="button" class="stp-b" data-d="1" aria-label="Több bogyó">+</button></div>
        <div class="opt-n" id="${k}-food-n" aria-live="polite"></div>
      </div>
      <div class="opt">
        <label class="opt-l" for="${k}-bots">Gépi ellenfelek</label>
        <div class="stp"><button type="button" class="stp-b" data-d="-1" aria-label="Kevesebb gép">−</button><span class="stp-w"><input id="${k}-bots" type="number" inputmode="numeric" min="0" max="${BOTS_MAX}" step="1" enterkeyhint="done" aria-describedby="${k}-bots-n"></span><button type="button" class="stp-b" data-d="1" aria-label="Több gép">+</button></div>
        <div class="opt-n" id="${k}-bots-n" aria-live="polite"></div>
      </div>
      <div class="opt opt-wide">
        <span class="opt-l" id="${k}-lvl-l">Gépek erőssége</span>
        <div class="seg" id="${k}-lvl" role="group" aria-labelledby="${k}-lvl-l">${lv}</div>
      </div>`;
  }

  function bindOpts(k) {
    $(`${k}-opts`).innerHTML = optsHtml(k);
    const fIn = $(`${k}-food`), bIn = $(`${k}-bots`), fN = $(`${k}-food-n`), bN = $(`${k}-bots-n`);
    const timers = {};
    const note = (el, html, warn) => {
      el.innerHTML = html; el.classList.toggle('warn', !!warn);
      clearTimeout(timers[el.id]);
      if (warn) timers[el.id] = setTimeout(() => render(), 3500);
    };
    const foodNote = (v) => `≈ ${fmtN(foodCount(v))} bogyó`;
    const botsNote = () => {
      const b = opts[k].bots;
      if (b == null) return 'automatikus <span style="opacity:.75">(többen: kevesebb)</span>';
      const base = b === 0 ? 'egyedül a pályán' : k === 'host' ? 'pontosan ennyi' : 'gépi kígyó';
      return k === 'host' ? `${base}<button type="button" data-auto>auto</button>` : base;
    };
    const render = () => {
      const o = opts[k];
      if (document.activeElement !== fIn) fIn.value = String(o.food);
      if (document.activeElement !== bIn) bIn.value = String(o.bots == null ? BOT_ONLINE_DEF : o.bots);
      note(fN, foodNote(o.food)); note(bN, botsNote());
      for (const b of $(`${k}-lvl`).children) b.setAttribute('aria-pressed', String(+b.dataset.l === o.lvl));
    };
    // élő előnézet gépelés közben (a mezőt nem írjuk át)
    fIn.addEventListener('input', () => {
      const v = parseNum(fIn);
      if (!Number.isFinite(v)) note(fN, `Írj be egy számot (${fmtMul(FOOD_MIN)}–${FOOD_MAX})`, true);
      else if (v < FOOD_MIN || v > FOOD_MAX) note(fN, `${fmtMul(FOOD_MIN)} és ${FOOD_MAX} között lehet`, true);
      else note(fN, foodNote(v));
    });
    bIn.addEventListener('input', () => {
      const v = parseNum(bIn);
      if (!Number.isFinite(v)) note(bN, `Írj be egy számot (0–${BOTS_MAX})`, true);
      else if (v < 0 || v > BOTS_MAX) note(bN, `0 és ${BOTS_MAX} között lehet`, true);
      else note(bN, Math.round(v) === 0 ? 'egyedül a pályán' : `${Math.round(v)} gép`);
    });
    // véglegesítés (Enter, kilépés a mezőből, vagy indításkor): ha kell, a határra igazítjuk, és szólunk
    const commitFood = () => {
      const o = opts[k], v = parseNum(fIn);
      let msg = null;
      if (!Number.isFinite(v)) msg = `Érvénytelen szám — maradt ${fmtMul(o.food)}×`;
      else {
        const c = clamp(Math.round(v * 100) / 100, FOOD_MIN, FOOD_MAX);
        if (v < FOOD_MIN) msg = `Legalább ${fmtMul(FOOD_MIN)}× — ${foodNote(c)}`;
        else if (v > FOOD_MAX) msg = `Legfeljebb ${FOOD_MAX}× — ${foodNote(c)}`;
        o.food = c;
      }
      fIn.value = String(o.food);
      saveOpts(k);
      if (msg) note(fN, msg, true); else note(fN, foodNote(o.food));
    };
    const commitBots = () => {
      const o = opts[k], v = parseNum(bIn);
      let msg = null;
      if (!Number.isFinite(v)) {
        if (String(bIn.value).trim() === '' && k === 'host') o.bots = null;
        else msg = `Érvénytelen szám — maradt ${o.bots == null ? 'auto' : o.bots}`;
      } else {
        const c = clamp(Math.round(v), 0, BOTS_MAX);
        if (v < 0) msg = 'Legalább 0 (0 = egyedül a pályán)';
        else if (v > BOTS_MAX) msg = `Legfeljebb ${BOTS_MAX} gép`;
        else if (c !== v) msg = `Csak egész szám: ${c}`;
        // a házigazdánál: ha nem nyúlt hozzá (az automatikus értéket hagyta), automatikus marad
        if (!(k === 'host' && o.bots == null && c === BOT_ONLINE_DEF && !msg)) o.bots = c;
      }
      bIn.value = String(o.bots == null ? BOT_ONLINE_DEF : o.bots);
      saveOpts(k);
      if (msg) note(bN, msg, true); else note(bN, botsNote());
    };
    fIn.addEventListener('change', commitFood);
    bIn.addEventListener('change', commitBots);
    for (const el of [fIn, bIn]) el.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); el.blur(); } });
    // −/+ gombok
    fIn.closest('.stp').addEventListener('click', (e) => {
      const d = e.target.closest('.stp-b'); if (!d) return;
      const o = opts[k], up = +d.dataset.d > 0;
      o.food = up ? FOOD_STEPS.find((x) => x > o.food + 1e-9) || FOOD_MAX : [...FOOD_STEPS].reverse().find((x) => x < o.food - 1e-9) || FOOD_MIN;
      fIn.value = String(o.food); saveOpts(k); note(fN, foodNote(o.food));
    });
    bIn.closest('.stp').addEventListener('click', (e) => {
      const d = e.target.closest('.stp-b'); if (!d) return;
      const o = opts[k];
      o.bots = clamp((o.bots == null ? BOT_ONLINE_DEF : o.bots) + +d.dataset.d, 0, BOTS_MAX);
      bIn.value = String(o.bots); saveOpts(k); note(bN, botsNote());
    });
    bN.addEventListener('click', (e) => {
      if (!e.target.closest('[data-auto]')) return;
      opts[k].bots = null; saveOpts(k); bIn.value = String(BOT_ONLINE_DEF); render();
    });
    $(`${k}-lvl`).addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      opts[k].lvl = +b.dataset.l; saveOpts(k); render();
    });
    opts[k].commit = () => { commitFood(); commitBots(); };
    opts[k].render = render;
    render();
  }
  loadOpts('solo'); loadOpts('host');
  bindOpts('solo'); bindOpts('host');

  // a futó (közös) játék beállításai egy sorban — a csatlakozók csak ezt látják, nem állíthatják
  function settingsLine() {
    const b = botSet == null ? `auto (${botTarget()})` : String(botSet);
    return `Bogyók: ${fmtMul(foodMul)}× · Gépi ellenfelek: ${b}` + (botSet === 0 ? '' : ` · ${LEVEL_NAMES[botLvl]}`);
  }
  function settingsHtml() {
    const b = botSet == null ? `auto (${botTarget()})` : String(botSet);
    return `Bogyók: <b>${fmtMul(foodMul)}×</b> (${fmtN(foodN)}) · Gépi ellenfelek: <b>${b}</b>` + (botSet === 0 ? '' : ` · <b>${LEVEL_NAMES[botLvl]}</b>`);
  }

  function myName() {
    const el = $('ov-join').hidden ? $('name') : $('join-name');
    const name = (el.value || '').trim().slice(0, 14) || 'Te';
    localStorage.setItem('ana:name', name);
    $('name').value = $('join-name').value = name;
    return name;
  }

  function spawnMe() {
    const name = myName();
    if (me && me.alive) kill(me, 'restart');
    if (me) { byId.delete(me.id); snakes = snakes.filter((s) => s !== me); }
    const p = safeSpot(0);
    life++;
    const ci = mode === 'multi' ? strHash(PID) % PALETTE.length : 0;
    me = addSnake(new Snake({ id: `${PID}.${life}`, kind: 'me', x: p.x, y: p.y, ang: Math.atan2(-p.y, -p.x), mass: 10, ci, name }));
    cam.x = p.x; cam.y = p.y;
    deadInfo = null;
    state = 'play';
    only(null);
    show('hud', true);
    hudT = 0;
    lastT = now();
    updateCode();
  }

  function menuWorld() {
    // a menü hátterében futó bemutató világ (alapbeállításokkal)
    resetWorld((Math.random() * 2 ** 31) | 0);
    for (let i = 0; i < BOT_SOLO; i++) spawnBot();
  }

  function playSolo() {
    stopNet();
    mode = 'solo';
    history.replaceState(null, '', location.pathname + brokerQuery(''));
    const o = opts.solo;
    o.commit();
    resetWorld((Math.random() * 2 ** 31) | 0, o.food, o.bots, o.lvl);
    for (let i = 0; i < botTarget(); i++) spawnBot();
    spawnMe();
  }

  function brokerQuery(prefix) {
    const b = new URLSearchParams(location.search).getAll('broker');
    const q = new URLSearchParams();
    b.forEach((x) => q.append('broker', x));
    if (prefix) q.set('r', prefix);
    const s = q.toString();
    return s ? '?' + s : '';
  }
  function roomUrl(code) { return location.origin + location.pathname + brokerQuery(code); }

  function hostGame() {
    myName();
    const o = opts.host;
    o.commit();
    let code = '';
    for (let i = 0; i < 5; i++) code += CODE_CHARS[(Math.random() * CODE_CHARS.length) | 0];
    mode = 'multi';
    resetWorld((Math.random() * 2 ** 31) | 0, o.food, o.bots, o.lvl);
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
      menuWorld();
      $('join-code').value = code;
      $('join-err').textContent = netOnline ? 'Nem találtunk játékot ezzel a kóddal.' : 'Nem sikerült kapcsolódni. Ellenőrizd az internetet.';
      only('ov-join');
    }, 9000);
  }

  function enterPlay() {
    joinedAt = now();
    spawnMe();
  }

  function leaveGame() {
    if (me && me.alive) kill(me, 'left');
    stopNet();
    mode = 'solo';
    state = 'menu';
    me = null;
    history.replaceState(null, '', location.pathname + brokerQuery(''));
    menuWorld();
    show('hud', false);
    only('ov-start');
    updateCode();
  }

  function openMenu() {
    if (state !== 'play') return;
    if (mode === 'solo') { state = 'pause'; $('pause-title').textContent = 'Szünet'; $('pause-sub').textContent = 'A többi kígyó is megállt.'; }
    else { $('pause-title').textContent = 'Menü'; $('pause-sub').textContent = 'Közös játékban nincs szünet — a kígyód közben is megy!'; }
    $('share-btn').hidden = mode !== 'multi';
    $('pause-info').hidden = mode !== 'multi';
    if (mode === 'multi') $('pause-info').innerHTML = settingsHtml();
    $('restart').textContent = mode === 'multi' ? 'Kilépés a közös játékból' : 'Új kígyó';
    only('ov-pause');
  }
  function resume() {
    if (state === 'pause') state = 'play';
    only(null);
    lastT = now();
  }

  function openShare() {
    if (!room) return;
    const url = roomUrl(room.code);
    $('share-code').textContent = room.code;
    $('share-info').innerHTML = settingsHtml();
    $('share-url').textContent = url.replace(/^https?:\/\//, '');
    let svg = '';
    try { const q = qrcode(0, 'M'); q.addData(url); q.make(); svg = q.createSvgTag({ cellSize: 4, margin: 0, scalable: true }); } catch (e) {}
    $('share-qr').innerHTML = svg;
    $('share-native').hidden = !navigator.share;
    if (state === 'play' && mode === 'solo') state = 'pause';
    only('ov-share');
  }

  function showDead() {
    state = 'dead';
    const d = deadInfo;
    if (d.len > best) { best = d.len; localStorage.setItem('ana:best', String(best)); }
    $('dead-title').textContent = d.reason === 'wall' ? 'A falnak mentél!' : d.reason === 'left' ? 'Kiléptél' : 'Megettek!';
    $('dead-sub').textContent = d.reason === 'wall' ? 'Az aréna széle halálos — figyelj a piros vonalra.'
      : d.reason === 'left' ? 'Közös játékban, ha elhagyod az oldalt, a kígyód elpusztul.'
      : d.killer ? `${d.killer} testének mentél neki.` : 'Egy másik kígyónak mentél neki.';
    $('dead-len').textContent = d.len;
    $('dead-rank').textContent = '#' + d.rank;
    $('dead-best').textContent = best;
    $('dead-leave').hidden = mode !== 'multi';
    show('hud', false);
    only('ov-dead');
  }

  $('solo').addEventListener('click', playSolo);
  $('host').addEventListener('click', () => { opts.host.render(); only('ov-host'); });
  $('host-go').addEventListener('click', hostGame);
  $('host-back').addEventListener('click', () => only('ov-start'));
  $('join').addEventListener('click', () => { only('ov-join'); setTimeout(() => $('join-code').focus(), 50); });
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
  $('code-chip').addEventListener('click', openShare);
  $('share-close').addEventListener('click', () => { if (state === 'dead') only('ov-dead'); else resume(); });
  $('share-native').addEventListener('click', () => {
    if (!room || !navigator.share) return;
    navigator.share({ title: 'Anaconda', text: `Gyere kígyózni! Kód: ${room.code}`, url: roomUrl(room.code) }).catch(() => {});
  });
  $('name').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $('name').blur(); } });
  $('name').value = $('join-name').value = localStorage.getItem('ana:name') || localStorage.getItem('tipi:name') || '';
  $('name').addEventListener('input', () => { $('join-name').value = $('name').value; });
  if (best) $('best').textContent = `Rekordod: ${best}`;
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) { lastT = now(); return; }
    if (mode === 'solo') { if (state === 'play') openMenu(); return; }
    // közös játékban: ha elhagyod az oldalt, a kígyód elpusztul, és átadod a házigazdaságot
    if (me && me.alive) { kill(me, 'left'); }
    resignHost();
  });

  /* ───── Fő ciklus ───── */

  let lastT = now();
  let follow = null;

  function step(dt) {
    const t = now();
    for (const s of snakes) if (s.alive && s.kind === 'bot') botThink(s, dt);
    playerInput();
    for (const s of snakes) if (s.alive) s.update(dt);
    collide();
    eat(dt);
    if (hosting()) {
      for (let i = respawnQueue.length - 1; i >= 0; i--) {
        if (t >= respawnQueue[i]) { respawnQueue.splice(i, 1); if (!spawnBot()) respawnQueue.push(t + rand(2500, 5000)); }
      }
      const bots = snakes.filter((s) => s.alive && s.kind === 'bot').length;
      if (bots + respawnQueue.length < botTarget()) respawnQueue.push(t + rand(1500, 4000));
      if (bots > botTarget() + 1) { const extra = snakes.find((s) => s.kind === 'bot' && s.alive); if (extra) kill(extra, 'trim'); }
    }
    for (const [id, f] of drops) if (t - f.born > DROP_TTL) delDrop(id);
    if (!net) { myRec.e.length = myRec.d.length = myRec.nd.length = 0; botRec.e.length = botRec.d.length = botRec.nd.length = 0; }
    netTick();
  }

  function frame(tm) {
    const t = now();
    const dt = Math.min(0.05, (t - lastT) / 1000);
    lastT = t;
    buildGrids();
    if (state !== 'pause' && (state !== 'joining' || joinReady)) step(dt);

    let target = null;
    if (me && me.alive) target = me;
    else if (state === 'menu' || state === 'joining') {
      if (!follow || !follow.alive) follow = snakes.filter((s) => s.alive).sort((a, b) => b.mass - a.mass)[0];
      target = follow;
    }
    const baseZ = clamp(Math.min(W, H) / 640, 0.55, 1.3);
    if (target) {
      const h = target.head;
      const k = Math.min(1, dt * 6);
      cam.x += (h.x - cam.x) * k; cam.y += (h.y - cam.y) * k;
      // nagy kígyónál tovább távolodunk, egészen addig, hogy az egész pálya látszódjon
      const zr = target.r > 35 ? 0.5 * Math.pow(35 / target.r, 0.85) : clamp(1.12 - (target.r - 9) / 42, 0.5, 1.12);
      const zWant = Math.max(Math.min(W, H) / (2.3 * R), baseZ * zr);
      cam.z += (zWant - cam.z) * Math.min(1, dt * 1.5);
    } else if (cam.z === 1) cam.z = baseZ;

    if ((state === 'play' || state === 'pause') && me && !me.alive && deadInfo && t - deadInfo.at > 1100) showDead();
    if (state === 'play') updateHud(dt);
    draw(tm);
    requestAnimationFrame(frame);
  }

  resize();
  resetWorld(seed);
  for (let i = 0; i < BOT_SOLO; i++) spawnBot();
  const startRoom = (new URLSearchParams(location.search).get('r') || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (startRoom.length === 5) { $('join-code').value = startRoom; only('ov-join'); }
  // hibakereséshez / tesztekhez
  window.__ana = { get state() { return state; }, get mode() { return mode; }, get me() { return me; }, get snakes() { return snakes; }, get isHost() { return isHost; }, get seed() { return seed; }, get nat() { return nat; }, get foodN() { return foodN; }, get foodMul() { return foodMul; }, get botSet() { return botSet; }, get botLvl() { return botLvl; }, botTarget, spawnBot, LEVELS, drops, growMul, radiusFor, lengthFor, botThink, safeSpot, tick: (dt) => { buildGrids(); step(dt); }, get room() { return room; }, get deadInfo() { return deadInfo; } };
  requestAnimationFrame(frame);
})();
