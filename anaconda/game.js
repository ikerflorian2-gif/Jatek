// Anaconda — kígyós ügyességi játék egy nagy kör alakú arénában.
// Egyél színes pöttyöket, nőj nagyra; ha a fejed egy másik kígyó testének megy, meghalsz.
// A többi kígyót a gép irányítja. Irányítás: bal alsó kör (joystick), jobb lent gyorsítás.
'use strict';

(() => {
  const TAU = Math.PI * 2;
  const R = 2300;               // aréna sugara
  const FOOD_MAX = 760;         // ennyi "természetes" étel van egyszerre
  const FOOD_HARD_MAX = 1900;
  const BOT_COUNT = 14;
  const SPEED = 165;
  const BOOST = 330;
  const MIN_BOOST_MASS = 14;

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

  /* ───── Kígyó ───── */

  const radiusFor = (m) => Math.min(34, 9 + Math.sqrt(m) * 0.62);
  const segCountFor = (m) => Math.min(420, Math.floor(12 + m * 0.6));

  let nextId = 1;
  class Snake {
    constructor(x, y, ang, mass, colors, name, isPlayer) {
      this.id = nextId++;
      this.mass = mass;
      this.r = radiusFor(mass);
      this.ang = ang;
      this.target = ang;
      this.colors = colors;
      this.name = name;
      this.player = !!isPlayer;
      this.alive = true;
      this.boost = false;
      this.boosting = false;
      this.dropAcc = 0;
      this.think = 0;
      this.aggro = Math.random() < 0.3;
      this.wander = ang;
      this.age = 0;
      // A pálya: régebbi pontok elöl, a fej a végén. A testrészek ezen a nyomvonalon ülnek.
      this.path = [];
      const len = segCountFor(mass) * this.spacing() + 40;
      for (let d = len; d >= 0; d -= 3) this.path.push({ x: x - Math.cos(ang) * d, y: y - Math.sin(ang) * d });
      this.segs = [];
      this.box = { x0: 0, y0: 0, x1: 0, y1: 0 };
      this.layout();
    }
    spacing() { return this.r * 0.5; }
    get head() { return this.segs[0]; }

    layout() {
      const p = this.path, d = this.spacing(), n = segCountFor(this.mass), segs = this.segs;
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
      // befoglaló doboz (ütközésvizsgálathoz)
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (let q = 0; q < n; q++) {
        const s = segs[q];
        if (s.x < x0) x0 = s.x; if (s.x > x1) x1 = s.x;
        if (s.y < y0) y0 = s.y; if (s.y > y1) y1 = s.y;
      }
      const b = this.box; b.x0 = x0 - this.r; b.y0 = y0 - this.r; b.x1 = x1 + this.r; b.y1 = y1 + this.r;
    }

    update(dt) {
      this.age += dt;
      const turnRate = 5.4 / (1 + (this.r - 9) / 28);
      const diff = wrap(this.target - this.ang);
      const mx = turnRate * dt;
      this.ang = wrap(this.ang + clamp(diff, -mx, mx));
      this.boosting = this.boost && this.mass > MIN_BOOST_MASS;
      const sp = this.boosting ? BOOST : SPEED;
      const h = this.path[this.path.length - 1];
      this.path.push({ x: h.x + Math.cos(this.ang) * sp * dt, y: h.y + Math.sin(this.ang) * sp * dt });
      if (this.boosting) {
        const loss = 5.5 * dt;
        this.mass -= loss;
        this.dropAcc += loss;
        if (this.dropAcc >= 1.4) {
          const t = this.segs[this.segs.length - 1];
          addFood(t.x + rand(-4, 4), t.y + rand(-4, 4), this.dropAcc * 0.75, this.colors[0]);
          this.dropAcc = 0;
        }
      }
      this.r += (radiusFor(this.mass) - this.r) * Math.min(1, dt * 3);
      this.layout();
    }
  }

  /* ───── Világ ───── */

  let snakes = [];
  let foods = [];
  let natural = 0;
  let me = null;
  let state = 'menu';           // menu | play | dead | pause
  let cam = { x: 0, y: 0, z: 1 };
  let deadInfo = null;
  let respawnQueue = [];
  let best = +localStorage.getItem('ana:best') || 0;

  function addFood(x, y, v, color, isNatural) {
    if (foods.length >= FOOD_HARD_MAX && !isNatural) return;
    const r = Math.min(13, 3.6 + Math.sqrt(v) * 2.1);
    foods.push({ x, y, v, r, c: color || pick(FOOD_COLORS), ph: Math.random() * TAU, nat: !!isNatural });
    if (isNatural) natural++;
  }
  function spawnNatural() {
    const a = Math.random() * TAU, d = Math.sqrt(Math.random()) * (R - 30);
    addFood(Math.cos(a) * d, Math.sin(a) * d, Math.random() < 0.12 ? 2 : 1, null, true);
  }

  function safeSpot(minFromMe) {
    let bestP = null, bestScore = -1;
    for (let t = 0; t < 40; t++) {
      const a = Math.random() * TAU, d = Math.sqrt(Math.random()) * R * 0.82;
      const x = Math.cos(a) * d, y = Math.sin(a) * d;
      let near = Infinity;
      for (const s of snakes) {
        if (!s.alive) continue;
        for (let k = 0; k < s.segs.length; k += 3) {
          const q = s.segs[k];
          const dd = Math.hypot(q.x - x, q.y - y) - s.r;
          if (dd < near) near = dd;
        }
      }
      if (me && me.alive && minFromMe) near = Math.min(near, Math.hypot(me.head.x - x, me.head.y - y) - minFromMe + 300);
      if (near > 320) return { x, y };
      if (near > bestScore) { bestScore = near; bestP = { x, y }; }
    }
    return bestP;
  }

  function spawnBot() {
    const p = safeSpot(700);
    const roll = Math.random();
    const mass = roll < 0.55 ? rand(10, 40) : roll < 0.88 ? rand(40, 120) : rand(120, 320);
    const used = new Set(snakes.filter((s) => s.alive).map((s) => s.name));
    let name = pick(NAMES);
    for (let t = 0; t < 10 && used.has(name); t++) name = pick(NAMES);
    const b = new Snake(p.x, p.y, Math.atan2(-p.y, -p.x) + rand(-1.2, 1.2), mass, pick(PALETTE), name, false);
    snakes.push(b);
    return b;
  }

  function initWorld() {
    snakes = []; foods = []; natural = 0; respawnQueue = [];
    for (let i = 0; i < FOOD_MAX; i++) spawnNatural();
    for (let i = 0; i < BOT_COUNT; i++) spawnBot();
  }

  function kill(s, reason, killer) {
    if (!s.alive) return;
    s.alive = false;
    // A teste étellé válik
    const total = s.mass * 0.8;
    const pieces = clamp(Math.floor(s.mass / 2.2), 6, s.segs.length);
    const step = s.segs.length / pieces;
    const v = total / pieces;
    for (let i = 0; i < pieces; i++) {
      const q = s.segs[Math.floor(i * step)];
      addFood(q.x + rand(-s.r, s.r) * 0.7, q.y + rand(-s.r, s.r) * 0.7, v * rand(0.7, 1.3), Math.random() < 0.7 ? s.colors[0] : s.colors[2]);
    }
    if (s.player) {
      deadInfo = { reason, killer: killer ? killer.name : null, len: Math.floor(s.mass), rank: rankOf(s), at: performance.now() };
      if (navigator.vibrate) try { navigator.vibrate(180); } catch (e) {}
    } else {
      respawnQueue.push(performance.now() + rand(1500, 5000));
    }
  }

  function rankOf(s) {
    const alive = snakes.filter((x) => x.alive || x === s).sort((a, b) => b.mass - a.mass);
    return alive.indexOf(s) + 1;
  }

  /* ───── Gépi kígyók ───── */

  function dangerAt(x, y, self, margin) {
    const dc = Math.hypot(x, y);
    if (dc > R - 70) return 2 + (dc - (R - 70)) / 50;
    let worst = 0;
    for (const o of snakes) {
      if (!o.alive || o === self) continue;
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
    b.think = rand(0.08, 0.16);
    const h = b.head;
    const look = 70 + b.r * 4;
    const margin = b.r + 14;

    // 1) Veszély előttünk? Akkor a legbiztonságosabb irány felé fordulunk.
    const ahead = Math.max(dangerAt(h.x + Math.cos(b.ang) * look, h.y + Math.sin(b.ang) * look, b, margin),
      dangerAt(h.x + Math.cos(b.ang) * look * 0.5, h.y + Math.sin(b.ang) * look * 0.5, b, margin));
    if (ahead > 0) {
      let bestA = b.ang, bestD = Infinity;
      for (const off of [-2.2, -1.5, -0.9, -0.45, 0.45, 0.9, 1.5, 2.2]) {
        const a = b.ang + off;
        const d = dangerAt(h.x + Math.cos(a) * look, h.y + Math.sin(a) * look, b, margin) +
          dangerAt(h.x + Math.cos(a) * look * 0.5, h.y + Math.sin(a) * look * 0.5, b, margin) + Math.abs(off) * 0.05;
        if (d < bestD) { bestD = d; bestA = a; }
      }
      b.target = bestA;
      b.boost = ahead > 1 && b.mass > 40 && Math.random() < 0.3;
      return;
    }

    // 2) Támadás: a nagyobb, "agresszív" kígyó a játékos feje elé vág.
    if (b.aggro && me && me.alive && b.mass > me.mass * 1.1) {
      const mh = me.head;
      const d = Math.hypot(mh.x - h.x, mh.y - h.y);
      if (d < 420) {
        const tx = mh.x + Math.cos(me.ang) * (90 + me.r * 3);
        const ty = mh.y + Math.sin(me.ang) * (90 + me.r * 3);
        b.target = Math.atan2(ty - h.y, tx - h.x);
        b.boost = d < 260 && b.mass > 30;
        return;
      }
    }

    // 3) Étel keresése (érték / távolság)
    let bestF = null, bestS = 0;
    const range = 380 + b.r * 3;
    for (let i = 0; i < foods.length; i++) {
      const f = foods[i];
      const dx = f.x - h.x, dy = f.y - h.y;
      if (dx > range || dx < -range || dy > range || dy < -range) continue;
      const d = Math.sqrt(dx * dx + dy * dy) + 20;
      if (d > range) continue;
      const turn = Math.abs(wrap(Math.atan2(dy, dx) - b.ang));
      const s = f.v / (d * (1 + turn * 0.8));
      if (s > bestS) { bestS = s; bestF = f; }
    }
    if (bestF) {
      b.target = Math.atan2(bestF.y - h.y, bestF.x - h.x);
      b.boost = bestF.v > 3 && b.mass > 30 && Math.random() < 0.25;
    } else {
      b.wander += rand(-0.6, 0.6);
      // ne kószáljon a fal felé
      if (Math.hypot(h.x, h.y) > R * 0.7) b.wander = Math.atan2(-h.y, -h.x) + rand(-0.6, 0.6);
      b.target = b.wander;
      b.boost = false;
    }
  }

  /* ───── Ütközés, evés ───── */

  function collide() {
    for (const a of snakes) {
      if (!a.alive) continue;
      const h = a.head;
      if (Math.hypot(h.x, h.y) > R - a.r * 0.6) { kill(a, 'wall'); continue; }
      for (const b of snakes) {
        if (b === a || !b.alive) continue;
        const bx = b.box, m = a.r;
        if (h.x < bx.x0 - m || h.x > bx.x1 + m || h.y < bx.y0 - m || h.y > bx.y1 + m) continue;
        // fej a fejnek: a kisebbik hal meg
        const bh = b.head;
        const hr = a.r + b.r;
        if ((bh.x - h.x) ** 2 + (bh.y - h.y) ** 2 < hr * hr * 0.6) {
          if (a.mass <= b.mass) { kill(a, 'snake', b); break; }
          continue;
        }
        const lim = (a.r * 0.65 + b.r * 0.85) ** 2;
        let hit = false;
        for (let k = 2; k < b.segs.length; k++) {
          const q = b.segs[k];
          const dx = q.x - h.x, dy = q.y - h.y;
          if (dx * dx + dy * dy < lim) { hit = true; break; }
        }
        if (hit) { kill(a, 'snake', b); break; }
      }
    }
  }

  function eat(dt) {
    for (const s of snakes) {
      if (!s.alive) continue;
      const h = s.head;
      const mag = s.r * 2.6 + 26;
      const mag2 = mag * mag;
      for (let i = foods.length - 1; i >= 0; i--) {
        const f = foods[i];
        const dx = h.x - f.x, dy = h.y - f.y;
        if (dx > mag || dx < -mag || dy > mag || dy < -mag) continue;
        const d2 = dx * dx + dy * dy;
        if (d2 > mag2) continue;
        const d = Math.sqrt(d2);
        if (d < s.r + f.r * 0.5) {
          s.mass += f.v;
          if (f.nat) natural--;
          foods[i] = foods[foods.length - 1];
          foods.pop();
        } else {
          const pull = Math.min(1, dt * 7);   // mágnes: a közeli étel a fej felé úszik
          f.x += dx * pull; f.y += dy * pull;
        }
      }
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
    if (e.key === 'Escape' && state === 'play') pause();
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
    // méhsejt, ami ismétlődve hézagmentesen illeszkedik (84 × 72-es csempe)
    hex(0, 0); hex(84, 0); hex(0, 72); hex(84, 72); hex(42, 36);
    hex(42, -36); hex(42, 108);
    return ctx.createPattern(c, 'repeat');
  })();

  function drawSnake(s, vx0, vy0, vx1, vy1) {
    const b = s.box;
    if (b.x1 < vx0 || b.x0 > vx1 || b.y1 < vy0 || b.y0 > vy1) return;
    const segs = s.segs, n = segs.length, r = s.r;
    const [main, dark, light] = s.colors;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const trace = () => {
      ctx.beginPath();
      ctx.moveTo(segs[n - 1].x, segs[n - 1].y);
      for (let k = n - 2; k >= 0; k--) ctx.lineTo(segs[k].x, segs[k].y);
    };
    trace();
    if (s.boosting) {
      ctx.strokeStyle = main; ctx.globalAlpha = 0.22; ctx.lineWidth = r * 2 + 16; ctx.stroke(); ctx.globalAlpha = 1;
    }
    ctx.strokeStyle = dark; ctx.lineWidth = r * 2 + 4; ctx.stroke();
    ctx.strokeStyle = main; ctx.lineWidth = r * 2; ctx.stroke();
    // anakonda-foltok
    ctx.fillStyle = dark;
    ctx.globalAlpha = 0.75;
    const every = 4;
    for (let k = n - 1 - ((n - 1) % every); k >= every; k -= every) {
      const q = segs[k], p = segs[k - 1];
      if (q.x < vx0 - r || q.x > vx1 + r || q.y < vy0 - r || q.y > vy1 + r) continue;
      const a = Math.atan2(p.y - q.y, p.x - q.x) + Math.PI / 2;
      const side = (k / every) % 2 === 0 ? 1 : -1;
      ctx.beginPath();
      ctx.arc(q.x + Math.cos(a) * r * 0.42 * side, q.y + Math.sin(a) * r * 0.42 * side, r * 0.34, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    // fényes gerinc
    trace();
    ctx.strokeStyle = light; ctx.globalAlpha = 0.22; ctx.lineWidth = r * 0.55; ctx.stroke(); ctx.globalAlpha = 1;
    // fej
    const h = segs[0];
    ctx.fillStyle = main; ctx.strokeStyle = dark; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(h.x, h.y, r * 1.08, 0, TAU); ctx.fill(); ctx.stroke();
    const look = s.player ? s.target : s.ang;
    for (const side of [-1, 1]) {
      const a = s.ang + side * 0.62;
      const ex = h.x + Math.cos(a) * r * 0.55, ey = h.y + Math.sin(a) * r * 0.55;
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(ex, ey, r * 0.36, 0, TAU); ctx.fill();
      ctx.fillStyle = '#0B0B0F';
      ctx.beginPath(); ctx.arc(ex + Math.cos(look) * r * 0.15, ey + Math.sin(look) * r * 0.15, r * 0.19, 0, TAU); ctx.fill();
    }
    // név
    if (!s.player || state !== 'play') {
      ctx.font = `600 ${Math.round(12 / cam.z)}px -apple-system, Segoe UI, Roboto, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(255,255,255,.7)';
      ctx.fillText(s.name, h.x, h.y - r - 10 / cam.z);
    }
  }

  function draw(now) {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.fillStyle = '#1A0A0D';
    ctx.fillRect(0, 0, W, H);

    const z = cam.z;
    ctx.save();
    ctx.translate(W / 2, H / 2);
    ctx.scale(z, z);
    ctx.translate(-cam.x, -cam.y);
    const vx0 = cam.x - W / 2 / z, vx1 = cam.x + W / 2 / z, vy0 = cam.y - H / 2 / z, vy1 = cam.y + H / 2 / z;

    // aréna
    ctx.beginPath(); ctx.arc(0, 0, R, 0, TAU);
    ctx.fillStyle = bgPattern; ctx.fill();
    ctx.lineWidth = 14; ctx.strokeStyle = 'rgba(239,68,68,.55)'; ctx.stroke();
    ctx.lineWidth = 3; ctx.strokeStyle = '#F87171'; ctx.stroke();

    // étel
    const t = now / 1000;
    for (let i = 0; i < foods.length; i++) {
      const f = foods[i];
      if (f.x < vx0 - 20 || f.x > vx1 + 20 || f.y < vy0 - 20 || f.y > vy1 + 20) continue;
      const pr = f.r * (1 + Math.sin(t * 3 + f.ph) * 0.12);
      ctx.fillStyle = f.c;
      ctx.globalAlpha = 0.18;
      ctx.beginPath(); ctx.arc(f.x, f.y, pr * 2.1, 0, TAU); ctx.fill();
      ctx.globalAlpha = 1;
      ctx.beginPath(); ctx.arc(f.x, f.y, pr, 0, TAU); ctx.fill();
    }

    // kígyók (a játékos legfelül)
    for (const s of snakes) if (s.alive && s !== me) drawSnake(s, vx0, vy0, vx1, vy1);
    if (me && me.alive) drawSnake(me, vx0, vy0, vx1, vy1);
    ctx.restore();

    if (state === 'play' || state === 'pause') drawControls();
    if (state === 'play' || state === 'pause' || state === 'dead') drawMinimap();
  }

  function drawControls() {
    // joystick
    ctx.fillStyle = 'rgba(255,255,255,.07)';
    ctx.strokeStyle = 'rgba(255,255,255,.22)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(joy.cx, joy.cy, joy.r, 0, TAU); ctx.fill(); ctx.stroke();
    // irányjelző pöttyök
    ctx.fillStyle = 'rgba(255,255,255,.25)';
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2;
      ctx.beginPath(); ctx.arc(joy.cx + Math.cos(a) * joy.r * 0.78, joy.cy + Math.sin(a) * joy.r * 0.78, 2.5, 0, TAU); ctx.fill();
    }
    let kx = joy.dx, ky = joy.dy;
    if (!joy.active && me && me.alive) { kx = Math.cos(me.target) * joy.r * 0.35; ky = Math.sin(me.target) * joy.r * 0.35; }
    ctx.fillStyle = joy.active ? 'rgba(74,222,128,.9)' : 'rgba(255,255,255,.55)';
    ctx.beginPath(); ctx.arc(joy.cx + kx, joy.cy + ky, joy.r * 0.42, 0, TAU); ctx.fill();

    // gyorsítás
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
    for (const s of snakes) {
      if (!s.alive || s === me) continue;
      if (s.mass < 60) continue;
      ctx.fillStyle = s.colors[0]; ctx.globalAlpha = 0.6;
      ctx.beginPath(); ctx.arc(cx + s.head.x * k, cy + s.head.y * k, clamp(s.r * k * 4, 1.5, 3.5), 0, TAU); ctx.fill();
    }
    ctx.globalAlpha = 1;
    if (me && me.alive) {
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(cx + me.head.x * k, cy + me.head.y * k, 3.2, 0, TAU); ctx.fill();
    }
  }

  /* ───── HUD ───── */

  let hudT = 0;
  function updateHud(dt) {
    hudT -= dt;
    if (hudT > 0) return;
    hudT = 0.4;
    if (me) $('score').textContent = Math.floor(me.mass);
    const alive = snakes.filter((s) => s.alive).sort((a, b) => b.mass - a.mass);
    const top = alive.slice(0, 6);
    const row = (s, i) => `<div class="lb-row ${s === me ? 'me' : ''}"><span class="n">${i + 1}</span><span class="dot" style="background:${s.colors[0]}"></span><span class="nm">${esc(s.name)}</span><span class="v">${Math.floor(s.mass)}</span></div>`;
    let html = '<div class="lb-title">Ranglista</div>' + top.map(row).join('');
    if (me && me.alive && !top.includes(me)) html += '<div class="lb-sep"></div>' + row(me, alive.indexOf(me));
    $('lb').innerHTML = html;
  }
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* ───── Képernyők ───── */

  const show = (id, on) => { $(id).hidden = !on; };

  function start() {
    const name = ($('name').value || '').trim() || 'Te';
    localStorage.setItem('ana:name', name);
    if (me && me.alive) kill(me, 'restart');
    snakes = snakes.filter((s) => s.alive);
    const p = safeSpot(0);
    me = new Snake(p.x, p.y, Math.atan2(-p.y, -p.x), 10, PALETTE[0], name, true);
    snakes.push(me);
    cam.x = p.x; cam.y = p.y;
    deadInfo = null;
    state = 'play';
    show('ov-start', false); show('ov-dead', false); show('ov-pause', false); show('hud', true);
    hudT = 0;
    lastT = performance.now();
  }

  function pause() {
    if (state !== 'play') return;
    state = 'pause';
    show('ov-pause', true);
  }
  function resume() {
    state = 'play';
    show('ov-pause', false);
    lastT = performance.now();
  }

  function showDead() {
    state = 'dead';
    const d = deadInfo;
    if (d.len > best) { best = d.len; localStorage.setItem('ana:best', String(best)); }
    $('dead-title').textContent = d.reason === 'wall' ? 'A falnak mentél!' : 'Megettek!';
    $('dead-sub').textContent = d.reason === 'wall' ? 'Az aréna széle halálos — figyelj a piros vonalra.' : d.killer ? `${d.killer} testének mentél neki.` : 'Egy másik kígyónak mentél neki.';
    $('dead-len').textContent = d.len;
    $('dead-rank').textContent = '#' + d.rank;
    $('dead-best').textContent = best;
    show('hud', false);
    show('ov-dead', true);
  }

  $('play').addEventListener('click', start);
  $('again').addEventListener('click', start);
  $('resume').addEventListener('click', resume);
  $('restart').addEventListener('click', start);
  $('pause').addEventListener('click', pause);
  $('name').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $('name').blur(); start(); } });
  $('name').value = localStorage.getItem('ana:name') || localStorage.getItem('tipi:name') || '';
  if (best) $('best').textContent = `Rekordod: ${best}`;
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });

  /* ───── Fő ciklus ───── */

  let lastT = performance.now();
  let follow = null;

  function step(dt, now) {
    while (natural < FOOD_MAX) spawnNatural();
    for (const s of snakes) {
      if (!s.alive) continue;
      if (!s.player) botThink(s, dt);
    }
    playerInput();
    for (const s of snakes) if (s.alive) s.update(dt);
    collide();
    eat(dt);
    // halott kígyók eltávolítása, gépiek pótlása
    if (snakes.some((s) => !s.alive && s !== me)) snakes = snakes.filter((s) => s.alive || s === me);
    for (let i = respawnQueue.length - 1; i >= 0; i--) {
      if (now >= respawnQueue[i]) { respawnQueue.splice(i, 1); spawnBot(); }
    }
    const bots = snakes.filter((s) => s.alive && !s.player).length;
    if (bots + respawnQueue.length < BOT_COUNT) respawnQueue.push(now + rand(1500, 4000));
  }

  function frame(now) {
    const dt = Math.min(0.05, (now - lastT) / 1000);
    lastT = now;
    if (state !== 'pause') step(dt, now);

    // kamera
    let target = null;
    if (me && me.alive) target = me;
    else if (state === 'menu') {
      if (!follow || !follow.alive) follow = snakes.filter((s) => s.alive).sort((a, b) => b.mass - a.mass)[0];
      target = follow;
    }
    const baseZ = clamp(Math.min(W, H) / 640, 0.55, 1.3);
    if (target) {
      const h = target.head;
      const k = Math.min(1, dt * 6);
      cam.x += (h.x - cam.x) * k; cam.y += (h.y - cam.y) * k;
      const zWant = baseZ * clamp(1.12 - (target.r - 9) / 42, 0.5, 1.12);
      cam.z += (zWant - cam.z) * Math.min(1, dt * 1.5);
    } else if (cam.z === 1) cam.z = baseZ;

    if (state === 'play' && me && !me.alive && deadInfo && now - deadInfo.at > 1100) showDead();
    if (state === 'play') updateHud(dt);
    draw(now);
    requestAnimationFrame(frame);
  }

  resize();
  initWorld();
  requestAnimationFrame(frame);
})();
