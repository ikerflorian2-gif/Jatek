// Aranyháború — oldalnézetes stratégiai csata.
// Bal oldalon a te szobrod, jobb oldalon az ellenségé. Bányászok gyűjtik az aranyat,
// a gombsorral sereget képzel, három paranccsal vezényled. Az ellenséges gép ugyanígy gazdálkodik.
'use strict';

(() => {
  const $ = (id) => document.getElementById(id);
  const cv = $('cv');
  const ctx = cv.getContext('2d');
  let W = 0, H = 0, DPR = 1;
  const safe = { t: 0, r: 0, b: 0, l: 0 };

  const rand = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const sign = (v) => (v < 0 ? -1 : 1);

  /* ───── Világ ───── */
  const WORLD_W = 3000;
  const VIEW_H = 262;        // a látható világ magassága (világ-egységben)
  const GROUND = 188;        // a talajsáv teteje
  const DEPTH = 44;          // a mélységsáv vastagsága
  const BASE_X = [150, WORLD_W - 150];
  const MINES = [[370, 490], [WORLD_W - 370, WORLD_W - 490]];
  const POP_CAP = 30;
  const PASSIVE = 1.5;       // arany / mp alapjövedelem
  const DIR = [1, -1];
  const COLORS = [
    { main: '#38BDF8', dark: '#0C4A6E', light: '#BAE6FD', skin: '#E0F2FE', proj: '#BAE6FD' },
    { main: '#F87171', dark: '#7F1D1D', light: '#FECACA', skin: '#FFE4E6', proj: '#FECACA' },
  ];

  const TYPES = {
    miner:  { name: 'Bányász',  cost: 150,  pop: 1, cd: 3,   hp: 90,   speed: 82, dmg: 5,  range: 18,  rate: 1.2, miner: true, gather: 30, mineTime: 2.4 },
    sword:  { name: 'Kardos',   cost: 125,  pop: 1, cd: 3.5, hp: 130,  speed: 78, dmg: 15, range: 22,  rate: 0.85 },
    archer: { name: 'Íjász',    cost: 275,  pop: 1, cd: 4.5, hp: 85,   speed: 68, dmg: 13, range: 270, rate: 1.4, ranged: 'arrow' },
    spear:  { name: 'Lándzsás', cost: 450,  pop: 2, cd: 6.5, hp: 420,  speed: 56, dmg: 24, range: 36,  rate: 1.3, armor: 0.3 },
    mage:   { name: 'Mágus',    cost: 850,  pop: 3, cd: 10,  hp: 170,  speed: 56, dmg: 32, range: 230, rate: 2.4, ranged: 'orb', splash: 55 },
    giant:  { name: 'Óriás',    cost: 1400, pop: 5, cd: 15,  hp: 1700, speed: 40, dmg: 70, range: 46,  rate: 2.1, splash: 48, big: 1.8 },
  };
  const ORDER = ['miner', 'sword', 'archer', 'spear', 'mage', 'giant'];
  const UNLOCK = { miner: 1, sword: 1, archer: 1, spear: 2, mage: 4, giant: 6 };
  for (const k of ORDER) TYPES[k].key = k;

  const LEVELS = [
    { name: 'Első vér',          desc: 'A szomszéd tábor csak kardosokkal jön. Építsd ki a bányászaidat, aztán támadj!', hp: 1500, inc: 0.55, gold: 150, maxMiners: 3, mix: { sword: 1 }, wave: 950, grow: 250, think: 2.4 },
    { name: 'Íjak a dombon',     desc: 'Megjelennek az ellenséges íjászok. Új egységed: a nehéz Lándzsás.', hp: 2000, inc: 0.78, gold: 250, maxMiners: 4, mix: { sword: 3, archer: 2 }, wave: 800, grow: 300, think: 1.6 },
    { name: 'Pajzsfal',          desc: 'Az ellenség is pajzsos lándzsásokat állít a frontra.', hp: 2300, inc: 0.88, gold: 300, maxMiners: 4, mix: { sword: 3, archer: 2, spear: 1 }, wave: 950, grow: 320, think: 1.5 },
    { name: 'Arany-szurdok',     desc: 'Gazdag ellenfél, gyorsabb hullámok. Új egységed: a Mágus, aki egyszerre több ellenfelet sebez.', hp: 2600, inc: 0.98, gold: 350, maxMiners: 5, mix: { sword: 3, archer: 3, spear: 2 }, wave: 1100, grow: 350, think: 1.4 },
    { name: 'Lila tűz',          desc: 'Az ellenséges mágusok tüzet szórnak. Ne tömörüljön a sereged!', hp: 3000, inc: 1.06, gold: 400, maxMiners: 5, mix: { sword: 3, archer: 3, spear: 2, mage: 1 }, wave: 1300, grow: 380, think: 1.3 },
    { name: 'Kőtörők',           desc: 'Kemény, kitartó sereg. Új egységed: az Óriás — lassú, de megállíthatatlan.', hp: 3300, inc: 1.08, gold: 450, maxMiners: 6, mix: { sword: 2, archer: 3, spear: 3, mage: 1 }, wave: 1500, grow: 420, think: 1.2 },
    { name: 'Az óriás ébredése', desc: 'Az ellenség óriásokat is küld. Íjászokkal és mágusokkal gyengítsd őket messziről!', hp: 3600, inc: 1.14, gold: 500, maxMiners: 6, mix: { sword: 2, archer: 3, spear: 2, mage: 1, giant: 1 }, wave: 1800, grow: 450, think: 1.1 },
    { name: 'Az utolsó szobor',  desc: 'A végső csata. Az ellenség mindent bevet, ami csak van.', hp: 4200, inc: 1.22, gold: 600, maxMiners: 7, mix: { sword: 2, archer: 3, spear: 3, mage: 2, giant: 1 }, wave: 2000, grow: 500, think: 1.0 },
  ];

  /* ───── Mentés ───── */
  const LS = 'aranyh:';
  let unlocked = clamp(+localStorage.getItem(LS + 'unlocked') || 1, 1, LEVELS.length);
  let done = [];
  try { done = JSON.parse(localStorage.getItem(LS + 'done') || '[]') || []; } catch (e) { done = []; }
  function saveProgress() {
    localStorage.setItem(LS + 'unlocked', String(unlocked));
    localStorage.setItem(LS + 'done', JSON.stringify(done));
  }

  /* ───── Állapot ───── */
  let state = 'menu';        // menu | play | pause | end
  let level = 0;             // 0-alapú
  let sides = [];
  let units = [];
  let projs = [];
  let parts = [];
  let floats = [];
  let time = 0;
  let uid = 0;
  let ctrl = null;           // közvetlenül irányított egység
  let winner = -1;
  let endT = 0;
  let demo = true;
  const lists = [[], []];
  const input = { jx: 0, jy: 0, atk: false };

  function makeSide(i, o) {
    const q = {};
    for (const k of ORDER) q[k] = { n: 0, t: 0 };
    return {
      i, gold: o.gold, inc: o.inc, cmd: 'defend', q,
      allowed: o.allowed,
      statue: { isStatue: true, side: i, x: BASE_X[i], y: DEPTH * 0.5, hp: o.hp, maxHp: o.hp, r: 40, flash: 0, shootT: 1, dead: false, garrison: false },
      ai: o.ai ? Object.assign({ t: 1, next: null, waveT: o.ai.wave, startVal: 0 }, o.ai) : null,
      stats: { trained: 0, lost: 0, gold: 0 },
    };
  }

  function startLevel(i, opts = {}) {
    level = i;
    demo = !!opts.demo;
    const L = LEVELS[i];
    units = []; projs = []; parts = []; floats = [];
    time = 0; ctrl = null; winner = -1; endT = 0;
    const playerAllowed = ORDER.filter((k) => UNLOCK[k] <= i + 1);
    const enemyAllowed = ['miner'].concat(Object.keys(L.mix));
    sides = [
      makeSide(0, { gold: opts.demo ? 300 : 400, inc: 1, hp: 2500, allowed: playerAllowed, ai: opts.playerAi || null }),
      makeSide(1, { gold: L.gold, inc: L.inc, hp: L.hp, allowed: enemyAllowed, ai: { mix: L.mix, maxMiners: L.maxMiners, wave: L.wave, grow: L.grow, think: L.think } }),
    ];
    for (const S of sides) { spawnUnit(S, 'miner'); spawnUnit(S, 'miner'); }
    if (!opts.demo) spawnUnit(sides[0], 'sword');
    spawnUnit(sides[1], 'sword');
    cam.x = 0;
    buildBar();
  }

  /* ───── Egységek ───── */
  function popUsed(S) {
    let p = 0;
    for (const u of units) if (!u.dead && u.side === S.i) p += u.T.pop;
    for (const k of ORDER) p += S.q[k].n * TYPES[k].pop;
    return p;
  }
  function canTrain(S, k) {
    const T = TYPES[k];
    return S.allowed.includes(k) && S.gold >= T.cost && popUsed(S) + T.pop <= POP_CAP && S.q[k].n < 5;
  }
  function train(S, k) {
    if (!canTrain(S, k)) return false;
    S.gold -= TYPES[k].cost;
    S.q[k].n++;
    return true;
  }
  function trainTick(S, dt) {
    for (const k of ORDER) {
      const q = S.q[k];
      if (q.n <= 0) { q.t = 0; continue; }
      q.t += dt;
      if (q.t >= TYPES[k].cd) { q.t = 0; q.n--; spawnUnit(S, k); }
    }
  }

  function spawnUnit(S, k) {
    const T = TYPES[k], d = DIR[S.i];
    const size = T.big || 1;
    const u = {
      id: ++uid, side: S.i, T, x: BASE_X[S.i] + d * rand(14, 34), y: rand(6, DEPTH - 6), vx: 0,
      hp: T.hp, maxHp: T.hp, dead: false, deadT: 0, face: d, walk: 0, moving: false,
      atkCd: rand(0, 0.4), swing: 0, swingDur: k === 'giant' ? 0.7 : 0.38, hitAt: -1, tgt: null, target: null, retarget: 0,
      slot: rand(-40, 40), slotY: rand(5, DEPTH - 5), flash: 0, garrison: false, size, r: 9 * size,
      spd: T.speed * rand(0.93, 1.07), mstate: 'toMine', mine: 0, mineX: 0, carry: 0, mineT: 0,
    };
    if (T.miner) {
      const cnt = [0, 0];
      for (const o of units) if (!o.dead && o.side === S.i && o.T.miner) cnt[o.mine]++;
      u.mine = cnt[0] <= cnt[1] ? 0 : 1;
      u.mineX = MINES[S.i][u.mine] + rand(-16, 16);
    }
    units.push(u);
    S.stats.trained++;
    return u;
  }

  function moveTo(u, tx, ty, dt, mul = 1) {
    const dx = tx - u.x;
    const sp = u.spd * mul;
    let arrived = true;
    if (Math.abs(dx) > 2) {
      const st = Math.min(Math.abs(dx), sp * dt);
      u.x += sign(dx) * st;
      u.face = sign(dx);
      u.moving = true;
      arrived = Math.abs(dx) - st <= 2;
    }
    const dy = ty - u.y;
    if (Math.abs(dy) > 1) u.y += sign(dy) * Math.min(Math.abs(dy), sp * 0.5 * dt);
    return arrived;
  }

  function findTarget(u, cmd) {
    const foes = lists[1 - u.side];
    const T = u.T, base = BASE_X[u.side], d = DIR[u.side];
    const aggro = cmd === 'attack' ? (T.ranged ? T.range + 110 : 340) : (T.ranged ? T.range + 40 : 200);
    let best = null, bd = 1e9;
    for (let i = 0; i < foes.length; i++) {
      const f = foes[i];
      const dx = Math.abs(f.x - u.x);
      let ok = dx < aggro;
      if (!ok && cmd === 'defend') ok = (f.x - base) * d < 780;
      if (!ok) continue;
      const sc = dx + Math.abs(f.y - u.y) * 0.5 + (f.T.miner ? 70 : 0);
      if (sc < bd) { bd = sc; best = f; }
    }
    return best;
  }

  function tryAttack(u, tg) {
    if (u.atkCd > 0 || u.swing > 0) return;
    u.atkCd = u.T.rate;
    u.swing = u.swingDur;
    u.hitAt = u.swingDur * 0.5;
    u.tgt = tg;
    if (tg) u.face = sign(tg.x - u.x);
  }

  function engage(u, tg, dt) {
    const T = u.T;
    const dx = tg.x - u.x;
    if (Math.abs(dx) > 1) u.face = sign(dx);
    if (T.ranged) {
      if (Math.abs(dx) <= T.range) tryAttack(u, tg);
      else moveTo(u, tg.x - sign(dx) * T.range * 0.9, u.y, dt);
      return;
    }
    const reach = T.range + tg.r;
    const dy = tg.y - u.y;
    if (Math.abs(dx) <= reach && Math.abs(dy) < 14 + tg.r * 0.6) tryAttack(u, tg);
    else moveTo(u, tg.x - sign(dx) * reach * 0.8, tg.y, dt);
  }

  function updateUnit(u, dt) {
    const S = sides[u.side], T = u.T, d = DIR[u.side];
    if (u.flash > 0) u.flash -= dt;
    if (u.swing > 0) {
      u.swing -= dt;
      if (u.hitAt >= 0 && u.swing <= u.hitAt) { u.hitAt = -1; doHit(u); }
    }
    u.atkCd -= dt;
    u.moving = false;
    const x0 = u.x;
    if (u === ctrl) controlled(u, dt);
    else if (S.cmd === 'garrison') {
      if (u.garrison) u.hp = Math.min(u.maxHp, u.hp + u.maxHp * 0.06 * dt);
      else if (moveTo(u, BASE_X[u.side] - d * 6, u.slotY, dt, 1.15)) {
        u.garrison = true;
        if (u.carry) deposit(u);
        if (u.T.miner) { u.mstate = 'toMine'; u.mineT = 0; }
      }
    } else {
      if (u.garrison) { u.garrison = false; u.x = BASE_X[u.side] + d * 16; }
      if (T.miner) minerLogic(u, S, dt);
      else {
        if (u.target && (u.target.dead || u.target.garrison)) u.target = null;
        u.retarget -= dt;
        if (u.retarget <= 0) { u.retarget = rand(0.25, 0.4); u.target = findTarget(u, S.cmd); }
        const tg = u.target;
        if (tg) engage(u, tg, dt);
        else if (S.cmd === 'attack') {
          const st = sides[1 - u.side].statue;
          if (Math.abs(st.x - u.x) <= T.range + st.r) { u.face = sign(st.x - u.x); tryAttack(u, st); }
          else moveTo(u, st.x, u.slotY, dt);
        } else {
          const off = T.ranged ? 455 : 560;
          if (moveTo(u, BASE_X[u.side] + d * (off + u.slot), u.slotY, dt) && u.swing <= 0) u.face = d;
        }
      }
    }
    u.x = clamp(u.x, BASE_X[0] - 70, BASE_X[1] + 70);
    u.vx = dt > 0 ? (u.x - x0) / dt : 0;
    if (u.moving) u.walk += dt * u.spd * 0.13 / u.size; else u.walk *= 0.8;
  }

  function minerLogic(u, S, dt) {
    const T = u.T;
    if (u.mstate === 'toMine') {
      if (moveTo(u, u.mineX, u.slotY * 0.4 + 2, dt)) { u.mstate = 'mining'; u.mineT = 0; u.face = sign(MINES[u.side][u.mine] - BASE_X[u.side]) ; }
    } else if (u.mstate === 'mining') {
      u.mineT += dt;
      if (u.swing <= 0) { u.swing = 0.6; u.hitAt = -1; }
      if (u.mineT >= T.mineTime) { u.carry = T.gather; u.mstate = 'toBase'; }
    } else {
      if (moveTo(u, BASE_X[u.side] + DIR[u.side] * 20, u.slotY, dt)) { deposit(u); u.mstate = 'toMine'; }
    }
  }

  function deposit(u) {
    const S = sides[u.side];
    const g = Math.round(u.carry * S.inc);
    S.gold += g; S.stats.gold += g;
    u.carry = 0;
    if (u.side === 0 && !demo) addFloat(u.x, GROUND + u.y - 50, '+' + g, '#FDE68A');
  }

  function controlled(u, dt) {
    const T = u.T;
    const mx = input.jx, my = input.jy;
    if (Math.abs(mx) > 0.08 || Math.abs(my) > 0.08) {
      u.x += mx * u.spd * 1.35 * dt;
      u.y = clamp(u.y + my * u.spd * 0.8 * dt, 2, DEPTH - 2);
      u.moving = Math.abs(mx) > 0.08 || Math.abs(my) > 0.08;
      if (Math.abs(mx) > 0.15 && u.swing <= 0) u.face = sign(mx);
    }
    if (input.atk && u.atkCd <= 0 && u.swing <= 0) {
      const foes = lists[1 - u.side];
      let best = null, bd = 1e9;
      const reachX = T.ranged ? T.range : T.range + 22;
      for (const f of foes) {
        const dx = (f.x - u.x) * u.face;
        if (dx < -8 || dx > reachX + f.r) continue;
        if (!T.ranged && Math.abs(f.y - u.y) > 22 + f.r * 0.5) continue;
        const sc = dx + Math.abs(f.y - u.y);
        if (sc < bd) { bd = sc; best = f; }
      }
      const st = sides[1 - u.side].statue;
      if (!best && Math.abs(st.x - u.x) <= reachX + st.r) best = st;
      const f = u.face;
      tryAttack(u, best);
      u.face = f;
      u.atkCd = T.rate * 0.8;
    }
  }

  function dmgOf(u) { return u.T.dmg * (u === ctrl ? 1.5 : 1); }

  function doHit(u) {
    const T = u.T, tg = u.tgt;
    if (T.miner) return;
    if (T.ranged) { launch(u, tg); return; }
    const dm = dmgOf(u);
    if (T.splash) {
      const cx = tg ? tg.x : u.x + u.face * (T.range + 10);
      const cy = tg && !tg.isStatue ? tg.y : u.y;
      splashAt(u.side, cx, cy, T.splash, dm, tg);
      shake(u.side === 0 ? 3 : 2);
      dust(cx, GROUND + cy, 8);
      return;
    }
    if (!tg || tg.dead) return;
    const reach = (T.range + tg.r) * 1.5 + (u === ctrl ? 10 : 0);
    if (Math.abs(tg.x - u.x) <= reach) hurt(tg, dm, u.side);
  }

  function splashAt(side, cx, cy, rad, dm, main) {
    const foes = lists[1 - side];
    for (const f of foes) {
      if (f.dead) continue;
      const dx = Math.abs(f.x - cx), dy = Math.abs(f.y - cy);
      if (dx < rad + f.r && dy < rad * 0.7) hurt(f, f === main ? dm : dm * 0.7, side);
    }
    const st = sides[1 - side].statue;
    if (Math.abs(st.x - cx) < rad + st.r) hurt(st, dm, side);
  }

  function hurt(tg, dm, srcSide) {
    if (tg.dead || winner >= 0) return;
    if (tg.isStatue) {
      tg.hp -= dm;
      tg.flash = 0.12;
      addFloat(tg.x + rand(-20, 20), GROUND - 110 + rand(-10, 10), Math.round(dm), '#FFFFFF');
      if (tg.hp <= 0) { tg.hp = 0; tg.dead = true; finish(srcSide); }
      return;
    }
    if (tg.T.armor) dm *= 1 - tg.T.armor;
    tg.hp -= dm;
    tg.flash = 0.1;
    sparks(tg.x, GROUND + tg.y - 22 * tg.size, COLORS[tg.side].main, 4);
    addFloat(tg.x + rand(-6, 6), GROUND + tg.y - 50 * tg.size, Math.round(dm), srcSide === 0 ? '#FDE68A' : '#FCA5A5');
    if (tg.hp <= 0) kill(tg);
  }

  function kill(u) {
    u.dead = true; u.deadT = 0; u.hp = 0;
    sides[u.side].stats.lost++;
    if (u === ctrl) setCtrl(null);
  }

  function statueTick(S, dt) {
    const st = S.statue;
    if (st.flash > 0) st.flash -= dt;
    st.shootT -= dt;
    if (st.shootT > 0) return;
    let g = 0;
    for (const u of units) if (u.garrison && !u.dead && u.side === S.i) g++;
    const foes = lists[1 - S.i];
    let best = null, bd = 420;
    for (const f of foes) { const dx = Math.abs(f.x - st.x); if (dx < bd) { bd = dx; best = f; } }
    if (!best) { st.shootT = 0.3; return; }
    st.shootT = g > 0 ? 1.5 / (1 + 0.3 * Math.min(g, 12)) : 3.2;
    launchFrom(S.i, st.x, DEPTH * 0.5, 120, best, 16 + Math.min(g, 10), 'arrow', 0);
  }

  /* ───── Lövedékek ───── */
  function launch(u, tg) {
    const T = u.T;
    const x0 = u.x + u.face * 10 * u.size, h0 = 28 * u.size;
    launchFrom(u.side, x0, u.y, h0, tg, dmgOf(u), T.ranged, T.splash || 0, u.face, T.range);
  }
  function launchFrom(side, x0, y0, h0, tg, dmg, kind, splash, face, range) {
    let x1, y1, h1;
    if (tg) {
      x1 = tg.x; y1 = tg.isStatue ? y0 : tg.y; h1 = tg.isStatue ? 50 : 20 * (tg.size || 1);
      const dist = Math.abs(x1 - x0);
      const T0 = clamp(dist / 430, 0.25, 0.85);
      if (tg.vx) x1 += tg.vx * T0;
    } else {
      x1 = x0 + (face || 1) * (range || 200) * 0.85; y1 = y0; h1 = 0;
    }
    const dist = Math.abs(x1 - x0);
    const dur = clamp(dist / 430, 0.25, 0.85);
    projs.push({ side, kind, x0, y0, h0, x1, y1, h1, t: 0, dur, arc: kind === 'orb' ? dist * 0.08 : dist * 0.16, dmg, tg, splash, px: x0, py: 0 });
  }
  function projPos(p, k) {
    const x = p.x0 + (p.x1 - p.x0) * k;
    const y = p.y0 + (p.y1 - p.y0) * k;
    const h = p.h0 + (p.h1 - p.h0) * k + p.arc * 4 * k * (1 - k);
    return [x, GROUND + y - h];
  }
  function updateProjs(dt) {
    for (let i = projs.length - 1; i >= 0; i--) {
      const p = projs[i];
      p.t += dt;
      const k = Math.min(1, p.t / p.dur);
      if (k < 1) continue;
      projs.splice(i, 1);
      if (p.splash) {
        splashAt(p.side, p.x1, p.y1, p.splash, p.dmg, p.tg);
        burst(p.x1, GROUND + p.y1 - 10, '#C084FC', 10);
      } else if (p.tg && !p.tg.dead && !p.tg.garrison && Math.abs(p.tg.x - p.x1) < 26 + p.tg.r) {
        hurt(p.tg, p.dmg, p.side);
      } else dust(p.x1, GROUND + p.y1, 3);
    }
  }

  /* ───── Effektek ───── */
  function sparks(x, y, color, n) {
    for (let i = 0; i < n && parts.length < 320; i++) {
      parts.push({ x, y, vx: rand(-90, 90), vy: rand(-120, -20), life: 0, max: rand(0.25, 0.45), color: i % 2 ? '#FFFFFF' : color, s: rand(1.5, 2.8), g: 380 });
    }
  }
  function burst(x, y, color, n) {
    for (let i = 0; i < n && parts.length < 320; i++) {
      const a = rand(0, Math.PI * 2), v = rand(40, 140);
      parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 30, life: 0, max: rand(0.3, 0.6), color: i % 3 ? color : '#FFFFFF', s: rand(2, 3.5), g: 120 });
    }
  }
  function dust(x, y, n) {
    for (let i = 0; i < n && parts.length < 320; i++) {
      parts.push({ x: x + rand(-8, 8), y, vx: rand(-50, 50), vy: rand(-60, -10), life: 0, max: rand(0.3, 0.6), color: '#78716C', s: rand(2, 4), g: 150 });
    }
  }
  function addFloat(x, y, txt, color) {
    if (floats.length > 70) floats.shift();
    floats.push({ x, y, txt: String(txt), color, t: 0 });
  }
  let shakeA = 0;
  function shake(a) { shakeA = Math.max(shakeA, a); }
  function updateFx(dt) {
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      p.life += dt;
      if (p.life >= p.max) { parts[i] = parts[parts.length - 1]; parts.pop(); continue; }
      p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt;
    }
    for (let i = floats.length - 1; i >= 0; i--) {
      const f = floats[i];
      f.t += dt; f.y -= 28 * dt;
      if (f.t > 0.9) floats.splice(i, 1);
    }
    shakeA = Math.max(0, shakeA - dt * 14);
  }

  /* ───── Gépi ellenfél ───── */
  function armyValue(side, nearBase) {
    let v = 0;
    const base = BASE_X[side];
    for (const u of units) {
      if (u.dead || u.T.miner) continue;
      if (nearBase == null) { if (u.side === side) v += u.T.cost; }
      else if (u.side !== side && Math.abs(u.x - base) < nearBase) v += u.T.cost;
    }
    return v;
  }
  function weightedPick(mix, allowed) {
    let sum = 0;
    for (const k in mix) if (allowed.includes(k)) sum += mix[k];
    let r = Math.random() * sum;
    for (const k in mix) { if (!allowed.includes(k)) continue; r -= mix[k]; if (r <= 0) return k; }
    return 'sword';
  }
  function aiThink(S, dt) {
    const ai = S.ai;
    ai.t -= dt;
    if (ai.t > 0) return;
    ai.t = ai.think * rand(0.8, 1.2);
    let miners = S.q.miner.n;
    for (const u of units) if (!u.dead && u.side === S.i && u.T.miner) miners++;
    const want = Math.min(ai.maxMiners, 2 + Math.floor(time / 35));
    const myArmy = armyValue(S.i);
    const threat = armyValue(S.i, 900);
    if (miners < want && (miners < 2 || threat < myArmy + 200)) {
      train(S, 'miner');
    } else {
      if (!ai.next || !S.allowed.includes(ai.next)) ai.next = weightedPick(ai.mix, S.allowed);
      if (train(S, ai.next)) ai.next = null;
      else if (popUsed(S) + TYPES[ai.next].pop > POP_CAP) ai.next = null;
    }
    const foeArmy = armyValue(1 - S.i);
    const full = popUsed(S) >= POP_CAP - 2;
    if (S.cmd === 'attack') {
      if (myArmy < ai.startVal * 0.35 || (threat > myArmy * 1.3 && threat > 300)) S.cmd = 'defend';
    } else if (S.cmd === 'garrison') {
      if (threat < 150 || myArmy > threat) S.cmd = 'defend';
    } else {
      if (myArmy > 0 && (myArmy >= ai.waveT || full || (myArmy >= 500 && myArmy > foeArmy * 2.2 && threat < 100))) {
        S.cmd = 'attack'; ai.startVal = myArmy; ai.waveT = Math.min(4500, ai.waveT + ai.grow);
      } else if (threat > myArmy * 2.5 && threat > 450 && S.statue.hp < S.statue.maxHp * 0.6) S.cmd = 'garrison';
    }
  }

  /* ───── Fő szimuláció ───── */
  function update(dt) {
    time += dt;
    lists[0].length = 0; lists[1].length = 0;
    for (const u of units) if (!u.dead && !u.garrison) lists[u.side].push(u);
    for (const S of sides) {
      trainTick(S, dt);
      if (S.ai && winner < 0) aiThink(S, dt);
      statueTick(S, dt);
      const g = PASSIVE * S.inc * dt;
      S.gold += g; S.stats.gold += g;
    }
    for (const u of units) {
      if (u.dead) u.deadT += dt;
      else updateUnit(u, dt);
    }
    let j = 0;
    for (let i = 0; i < units.length; i++) { const u = units[i]; if (!u.dead || u.deadT < 1.6) units[j++] = u; }
    units.length = j;
    updateProjs(dt);
    updateFx(dt);
    if (winner >= 0) endT += dt;
  }

  function finish(w) {
    if (winner >= 0) return;
    winner = w;
    const st = sides[1 - w].statue;
    for (let i = 0; i < 4; i++) burst(st.x + rand(-30, 30), GROUND - rand(20, 120), COLORS[1 - w].main, 14);
    shake(8);
    if (demo) return;
    if (w === 0) {
      done[level] = done[level] ? Math.min(done[level], Math.round(time)) : Math.round(time);
      if (level + 2 > unlocked) unlocked = Math.min(LEVELS.length, level + 2);
      saveProgress();
    }
  }

  /* ───── Kamera és elrendezés ───── */
  const cam = { x: 0, s: 1, oy: 0, top: 0, bottom: 0 };
  const mm = { x: 0, y: 0, w: 0, h: 12 };
  const joy = { cx: 0, cy: 0, r: 52, id: null, kx: 0, ky: 0, active: false };
  const atkBtn = { cx: 0, cy: 0, r: 40, id: null };

  function layout() {
    const rect = $('safe').getBoundingClientRect();
    safe.t = rect.top; safe.l = rect.left; safe.r = W - rect.right; safe.b = H - rect.bottom;
    const playing = state !== 'menu';
    let top = safe.t, bottom = H - safe.b;
    if (playing) {
      const hb = $('hud').getBoundingClientRect();
      mm.x = safe.l + 10; mm.w = W - safe.l - safe.r - 20; mm.y = hb.bottom + 7; mm.h = 12;
      top = mm.y + mm.h + 6;
      const bi = $('bar-in');
      bi.style.transform = '';
      const avail = W - safe.l - safe.r - 12, bw = bi.offsetWidth;
      if (bw > avail) bi.style.transform = `scale(${(avail / bw).toFixed(3)})`;
      bottom = bi.getBoundingClientRect().top + 2;
    }
    cam.top = top; cam.bottom = bottom;
    cam.s = Math.min((bottom - top) / VIEW_H, W / (W < H ? 400 : 560));
    if (!playing) cam.s = Math.min(H / VIEW_H * 0.75, W / 600);
    cam.oy = bottom - VIEW_H * cam.s;
    joy.r = clamp(Math.min(W, H) * 0.13, 42, 60);
    atkBtn.r = clamp(joy.r * 0.8, 34, 46);
    atkBtn.cx = W - safe.r - 24 - atkBtn.r;
    atkBtn.cy = bottom - 18 - atkBtn.r;
    clampCam();
  }
  function viewW() { return W / cam.s; }
  function clampCam() { cam.x = clamp(cam.x, -40, WORLD_W + 40 - viewW()); if (viewW() > WORLD_W + 80) cam.x = (WORLD_W - viewW()) / 2; }
  function resize() {
    DPR = Math.min(2, window.devicePixelRatio || 1);
    W = window.innerWidth; H = window.innerHeight;
    cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
    layout();
  }
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', () => setTimeout(resize, 250));

  /* ───── Bemenet ───── */
  const drag = { id: null, x: 0, y: 0, sx: 0, sy: 0, moved: false, mm: false };
  const keys = {};

  function setCtrl(u) {
    if (ctrl) { ctrl.retarget = 0; }
    ctrl = u;
    input.jx = input.jy = 0; input.atk = false;
    joy.id = null; joy.active = false; atkBtn.id = null;
    $('release').hidden = !u;
  }

  function pickUnit(sx, sy) {
    const wx = cam.x + sx / cam.s, wy = (sy - cam.oy) / cam.s;
    let best = null, bd = 1e9;
    for (const u of units) {
      if (u.dead || u.garrison || u.side !== 0 || u.T.miner) continue;
      const fy = GROUND + u.y;
      if (wy < fy - 54 * u.size - 10 || wy > fy + 14) continue;
      const dx = Math.abs(u.x - wx);
      if (dx > 18 * u.size + 12 / cam.s) continue;
      const sc = dx + Math.abs(fy - 20 * u.size - wy) * 0.3;
      if (sc < bd) { bd = sc; best = u; }
    }
    return best;
  }

  function inMinimap(x, y) { return y >= mm.y - 10 && y <= mm.y + mm.h + 10 && x >= mm.x - 6 && x <= mm.x + mm.w + 6; }
  function mmJump(x) { cam.x = (x - mm.x) / mm.w * WORLD_W - viewW() / 2; clampCam(); }

  function setJoy(x, y) {
    let dx = x - joy.cx, dy = y - joy.cy;
    const d = Math.hypot(dx, dy);
    if (d > joy.r) { dx = dx / d * joy.r; dy = dy / d * joy.r; }
    joy.kx = dx; joy.ky = dy;
    input.jx = dx / joy.r; input.jy = dy / joy.r;
  }

  cv.addEventListener('pointerdown', (e) => {
    if (state !== 'play') return;
    e.preventDefault();
    const x = e.clientX, y = e.clientY;
    if (inMinimap(x, y)) { drag.id = e.pointerId; drag.mm = true; mmJump(x); return; }
    if (ctrl) {
      if (Math.hypot(x - atkBtn.cx, y - atkBtn.cy) < atkBtn.r * 1.4 && atkBtn.id == null) { atkBtn.id = e.pointerId; input.atk = true; return; }
      if (x < W * 0.5 && joy.id == null) {
        joy.id = e.pointerId; joy.active = true;
        joy.cx = clamp(x, safe.l + joy.r + 6, W * 0.5 - joy.r);
        joy.cy = clamp(y, cam.top + joy.r, cam.bottom - joy.r - 4);
        setJoy(x, y);
        return;
      }
    }
    if (drag.id == null) { drag.id = e.pointerId; drag.x = drag.sx = x; drag.y = drag.sy = y; drag.moved = false; drag.mm = false; }
  });
  cv.addEventListener('pointermove', (e) => {
    if (e.pointerId === joy.id) { setJoy(e.clientX, e.clientY); return; }
    if (e.pointerId !== drag.id) return;
    if (drag.mm) { mmJump(e.clientX); return; }
    const dx = e.clientX - drag.x;
    drag.x = e.clientX; drag.y = e.clientY;
    if (Math.abs(e.clientX - drag.sx) + Math.abs(e.clientY - drag.sy) > 9) drag.moved = true;
    if (drag.moved && !ctrl) { cam.x -= dx / cam.s; clampCam(); }
  });
  function ptrUp(e) {
    if (e.pointerId === joy.id) { joy.id = null; joy.active = false; input.jx = input.jy = 0; return; }
    if (e.pointerId === atkBtn.id) { atkBtn.id = null; input.atk = false; return; }
    if (e.pointerId !== drag.id) return;
    drag.id = null;
    if (drag.mm || drag.moved || state !== 'play') return;
    const u = pickUnit(e.clientX, e.clientY);
    if (u) { setCtrl(u === ctrl ? null : u); }
  }
  cv.addEventListener('pointerup', ptrUp);
  cv.addEventListener('pointercancel', ptrUp);
  cv.addEventListener('wheel', (e) => { if (state === 'play' && !ctrl) { cam.x += (e.deltaX || e.deltaY) / cam.s; clampCam(); } }, { passive: true });

  window.addEventListener('keydown', (e) => {
    keys[e.code] = true;
    if (e.code === 'Escape') { if (state === 'play') openPause(); else if (state === 'pause') resume(); return; }
    if (state !== 'play') return;
    const n = '123456'.indexOf(e.key);
    if (n >= 0) { pressUnit(ORDER[n]); return; }
    if (e.code === 'KeyZ') setCmd('defend');
    if (e.code === 'KeyX') setCmd('attack');
    if (e.code === 'KeyC') setCmd('garrison');
    if (e.code === 'Space') e.preventDefault();
  });
  window.addEventListener('keyup', (e) => { keys[e.code] = false; });
  function keyInput(dt) {
    const L = keys.ArrowLeft || keys.KeyA, R = keys.ArrowRight || keys.KeyD, U = keys.ArrowUp || keys.KeyW, D = keys.ArrowDown || keys.KeyS;
    if (ctrl) {
      if (joy.id == null) { input.jx = (R ? 1 : 0) - (L ? 1 : 0); input.jy = (D ? 1 : 0) - (U ? 1 : 0); }
      if (atkBtn.id == null) input.atk = !!keys.Space;
    } else if (L || R) { cam.x += ((R ? 1 : 0) - (L ? 1 : 0)) * 700 * dt; clampCam(); }
  }

  /* ───── Gombsor ───── */
  const ubtns = {};
  const iconCache = {};
  function unitIcon(k) {
    if (iconCache[k]) return iconCache[k];
    const c = document.createElement('canvas');
    c.width = c.height = 80;
    const g = c.getContext('2d');
    const sc = k === 'giant' ? 1.4 : 1.55;
    g.translate(k === 'archer' ? 34 : 38, 74);
    g.scale(sc, sc);
    drawFigure(g, k, COLORS[0], 0, 0, false, 1);
    return (iconCache[k] = c.toDataURL());
  }
  function buildBar() {
    const box = $('units');
    box.innerHTML = '';
    const S = sides[0];
    ORDER.forEach((k) => {
      const T = TYPES[k];
      const b = document.createElement('button');
      b.className = 'ubtn';
      b.setAttribute('aria-label', T.name);
      b.innerHTML = `<i class="cd"></i><img alt="" src="${unitIcon(k)}"><b>${T.cost}</b><em></em><span class="lock">🔒 ${UNLOCK[k]}. pálya</span>`;
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); pressUnit(k); });
      box.appendChild(b);
      ubtns[k] = { el: b, em: b.querySelector('em'), cd: b.querySelector('.cd'), last: '' };
      if (!S.allowed.includes(k)) b.classList.add('locked');
    });
    syncCmd();
  }
  function pressUnit(k) {
    if (state !== 'play') return;
    const S = sides[0];
    if (!S.allowed.includes(k)) { toast(`A(z) ${TYPES[k].name} a(z) ${UNLOCK[k]}. pályától érhető el`); return; }
    if (train(S, k)) return;
    if (popUsed(S) + TYPES[k].pop > POP_CAP) toast('Megtelt a sereg (30 hely)');
    else if (S.q[k].n >= 5) toast('Legfeljebb 5 várakozhat egyszerre');
    else toast('Nincs elég arany');
  }
  function setCmd(c) {
    if (state !== 'play') return;
    sides[0].cmd = c;
    syncCmd();
  }
  function syncCmd() {
    const c = sides[0] ? sides[0].cmd : 'defend';
    document.querySelectorAll('.cmd').forEach((b) => b.classList.toggle('on', b.dataset.cmd === c));
  }
  document.querySelectorAll('.cmd').forEach((b) => b.addEventListener('pointerdown', (e) => { e.preventDefault(); setCmd(b.dataset.cmd); }));

  let toastT = 0;
  function toast(msg) {
    const t = $('toast');
    t.textContent = msg; t.classList.add('on');
    clearTimeout(toastT);
    toastT = setTimeout(() => t.classList.remove('on'), 1400);
  }

  let hudT = 0;
  function updateHud(dt) {
    hudT -= dt;
    if (hudT > 0) return;
    hudT = 0.1;
    const S = sides[0];
    $('gold').textContent = Math.floor(S.gold);
    $('pop').textContent = popUsed(S) + '/' + POP_CAP;
    $('hp0').style.width = (S.statue.hp / S.statue.maxHp * 100).toFixed(1) + '%';
    $('hp1').style.width = (sides[1].statue.hp / sides[1].statue.maxHp * 100).toFixed(1) + '%';
    const pu = popUsed(S);
    for (const k of ORDER) {
      const b = ubtns[k]; if (!b) continue;
      const q = S.q[k], T = TYPES[k];
      const p = q.n > 0 ? 1 - q.t / T.cd : 0;
      const poor = S.gold < T.cost || pu + T.pop > POP_CAP;
      const key = q.n + '|' + p.toFixed(2) + '|' + poor;
      if (key === b.last) continue;
      b.last = key;
      b.cd.style.setProperty('--p', p.toFixed(3));
      b.em.textContent = q.n; b.em.classList.toggle('on', q.n > 0);
      b.el.classList.toggle('poor', poor);
    }
  }

  /* ───── Rajzolás ───── */
  function rr(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y); c.lineTo(x + w - r, y); c.quadraticCurveTo(x + w, y, x + w, y + r);
    c.lineTo(x + w, y + h - r); c.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    c.lineTo(x + r, y + h); c.quadraticCurveTo(x, y + h, x, y + h - r);
    c.lineTo(x, y + r); c.quadraticCurveTo(x, y, x + r, y); c.closePath();
  }

  // Egy figura a talpánál (0,0), jobbra néz. walk: lépésfázis, atk: 0..1 ütés-előrehaladás.
  function drawFigure(c, k, col, walk, atk, flash, alpha) {
    const main = flash ? '#FFFFFF' : col.main, dark = flash ? '#FFFFFF' : col.dark;
    const la = Math.sin(walk) * 0.55;
    const giant = k === 'giant';
    c.lineCap = 'round'; c.lineJoin = 'round';
    c.globalAlpha = alpha;
    // lábak
    if (k !== 'mage') {
      c.strokeStyle = dark; c.lineWidth = giant ? 6 : 4;
      c.beginPath(); c.moveTo(0, -16); c.lineTo(Math.sin(-la) * 16, -16 + Math.cos(la) * 16); c.stroke();
      c.strokeStyle = main;
      c.beginPath(); c.moveTo(0, -16); c.lineTo(Math.sin(la) * 16, -16 + Math.cos(la) * 16); c.stroke();
    }
    // hátsó kar fegyver nélkül (lándzsás pajzs mögött)
    // törzs
    c.fillStyle = main;
    if (k === 'mage') {
      c.beginPath(); c.moveTo(-5, -31); c.lineTo(5, -31); c.lineTo(9 + la * 2, 0); c.lineTo(-9 + la * 2, 0); c.closePath(); c.fill();
      c.fillStyle = dark; c.fillRect(-8 + la * 2, -3, 17, 3);
    } else if (giant) {
      rr(c, -9, -34, 18, 21, 7); c.fill();
      c.fillStyle = dark; c.fillRect(-9, -18, 18, 3);
    } else {
      rr(c, -5.5, -31, 11, 17, 4.5); c.fill();
      c.fillStyle = dark; c.fillRect(-5.5, -17, 11, 2.2);
    }
    // fej
    const hy = giant ? -40 : -37, hr = giant ? 7.5 : 6.5;
    c.fillStyle = flash ? '#FFFFFF' : col.skin;
    c.beginPath(); c.arc(1, hy, hr, 0, Math.PI * 2); c.fill();
    c.strokeStyle = dark; c.lineWidth = 1.4; c.stroke();
    c.fillStyle = '#18181B';
    c.beginPath(); c.arc(4, hy - 1, 1.2, 0, Math.PI * 2); c.fill();
    // fejfedők
    c.fillStyle = dark;
    if (k === 'miner') {
      c.fillStyle = '#FACC15';
      c.beginPath(); c.arc(1, hy - 1, hr + 0.6, Math.PI, 0); c.fill();
      c.fillRect(-6, hy - 1.5, 14, 2);
      c.fillStyle = '#FEF9C3'; c.beginPath(); c.arc(6.5, hy - 4, 1.6, 0, Math.PI * 2); c.fill();
    } else if (k === 'sword') {
      c.beginPath(); c.arc(1, hy - 1, hr + 0.5, Math.PI * 1.05, Math.PI * 1.95); c.fill();
    } else if (k === 'archer') {
      c.beginPath(); c.moveTo(-6, hy + 4); c.quadraticCurveTo(-6, hy - 10, 6, hy - 7); c.lineTo(8, hy - 3); c.quadraticCurveTo(-1, hy - 6, -2, hy + 5); c.closePath(); c.fill();
    } else if (k === 'spear') {
      c.beginPath(); c.arc(1, hy - 0.5, hr + 1, Math.PI, 0); c.fill();
      c.fillStyle = main; c.beginPath(); c.moveTo(-3, hy - 7); c.quadraticCurveTo(1, hy - 15, 7, hy - 12); c.lineTo(5, hy - 7); c.closePath(); c.fill();
    } else if (k === 'mage') {
      c.beginPath(); c.moveTo(-7, hy - 3); c.lineTo(9, hy - 3); c.lineTo(-3, hy - 19); c.closePath(); c.fill();
      c.fillStyle = '#C084FC'; c.beginPath(); c.arc(-3, hy - 19, 1.8, 0, Math.PI * 2); c.fill();
    } else if (giant) {
      c.fillRect(-6, hy - 8, 14, 3);
      c.beginPath(); c.moveTo(-6, hy - 8); c.lineTo(-4, hy - 13); c.lineTo(-1, hy - 8); c.moveTo(1, hy - 8); c.lineTo(3, hy - 14); c.lineTo(5, hy - 8); c.fill();
    }
    // kar + fegyver
    const sx = 1, sy = giant ? -31 : -28;
    let a;   // kar szöge: 0 = lefelé, + = előre
    if (k === 'miner') a = atk > 0 ? 0.6 - Math.sin(atk * Math.PI) * 2.8 : 0.5;
    else if (k === 'sword') a = atk > 0 ? -2.3 + Math.min(1, atk * 1.6) * 3.2 : 0.55;
    else if (k === 'archer') a = 1.5;
    else if (k === 'spear') a = 1.4;
    else if (k === 'mage') a = atk > 0 ? 0.8 + Math.sin(atk * Math.PI) * 1.2 : 0.75;
    else a = atk > 0 ? -2.5 + Math.min(1, atk * 1.4) * 3.4 : 0.5;
    const al = giant ? 15 : 12;
    const hx = sx + Math.sin(a) * al, hyy = sy + Math.cos(a) * al;
    if (k === 'sword') { // pajzs a háton/elöl
      c.fillStyle = dark; c.beginPath(); c.arc(-2, -23, 6, 0, Math.PI * 2); c.fill();
      c.fillStyle = col.light; c.beginPath(); c.arc(-2, -23, 2, 0, Math.PI * 2); c.fill();
    }
    c.strokeStyle = dark; c.lineWidth = giant ? 5.5 : 3.6;
    c.beginPath(); c.moveTo(sx, sy); c.lineTo(hx, hyy); c.stroke();
    c.save();
    c.translate(hx, hyy);
    c.rotate(-a);
    // a lokális rendszerben +y a kar irányába mutat
    if (k === 'miner') {
      c.strokeStyle = '#92400E'; c.lineWidth = 2.2;
      c.beginPath(); c.moveTo(0, -3); c.lineTo(0, 11); c.stroke();
      c.strokeStyle = '#A1A1AA'; c.lineWidth = 2.4;
      c.beginPath(); c.moveTo(-6, 9); c.quadraticCurveTo(0, 13, 6, 9); c.stroke();
    } else if (k === 'sword') {
      c.strokeStyle = '#E4E4E7'; c.lineWidth = 2.6;
      c.beginPath(); c.moveTo(0, 0); c.lineTo(0, 17); c.stroke();
      c.strokeStyle = '#A16207'; c.lineWidth = 2.4;
      c.beginPath(); c.moveTo(-3.5, 1); c.lineTo(3.5, 1); c.stroke();
    } else if (k === 'archer') {
      c.strokeStyle = '#A16207'; c.lineWidth = 2;
      c.beginPath(); c.arc(-2, 0, 11, -1.2, 1.2); c.stroke();
      const pull = atk > 0 ? Math.sin(Math.min(1, atk * 1.8) * Math.PI * 0.5) * 7 : 0;
      c.strokeStyle = '#E7E5E4'; c.lineWidth = 0.9;
      c.beginPath(); c.moveTo(-2 + 11 * Math.cos(-1.2), 11 * Math.sin(-1.2)); c.lineTo(-2 - pull, 0); c.lineTo(-2 + 11 * Math.cos(1.2), 11 * Math.sin(1.2)); c.stroke();
    } else if (k === 'spear') {
      const th = atk > 0 ? Math.sin(atk * Math.PI) * 10 : 0;
      c.strokeStyle = '#92400E'; c.lineWidth = 2.2;
      c.beginPath(); c.moveTo(0, -14 + th); c.lineTo(0, 24 + th); c.stroke();
      c.fillStyle = '#E4E4E7';
      c.beginPath(); c.moveTo(-3, 22 + th); c.lineTo(0, 31 + th); c.lineTo(3, 22 + th); c.closePath(); c.fill();
    } else if (k === 'mage') {
      c.strokeStyle = '#78350F'; c.lineWidth = 2.2;
      c.beginPath(); c.moveTo(0, 12); c.lineTo(0, -16); c.stroke();
      c.fillStyle = '#C084FC';
      c.globalAlpha = alpha * (0.5 + (atk > 0 ? 0.5 : 0.2));
      c.beginPath(); c.arc(0, -18, atk > 0 ? 6.5 : 4.5, 0, Math.PI * 2); c.fill();
      c.globalAlpha = alpha;
      c.fillStyle = '#F5D0FE'; c.beginPath(); c.arc(0, -18, 2.4, 0, Math.PI * 2); c.fill();
    } else if (giant) {
      c.fillStyle = '#78350F';
      c.beginPath(); c.moveTo(-2, -2); c.lineTo(2, -2); c.lineTo(5.5, 22); c.quadraticCurveTo(0, 27, -5.5, 22); c.closePath(); c.fill();
      c.fillStyle = '#A8A29E';
      c.beginPath(); c.arc(3, 17, 1.4, 0, 7); c.arc(-3, 13, 1.4, 0, 7); c.fill();
    }
    c.restore();
    if (k === 'spear') { // nagy pajzs elöl
      c.fillStyle = dark; rr(c, 4, -34, 8, 25, 3); c.fill();
      c.fillStyle = main; rr(c, 6, -31, 4, 19, 2); c.fill();
    }
    c.globalAlpha = 1;
  }

  function drawUnit(u) {
    const col = COLORS[u.side];
    const fy = GROUND + u.y;
    ctx.save();
    ctx.translate(u.x, fy);
    // árnyék
    ctx.fillStyle = 'rgba(0,0,0,.28)';
    ctx.beginPath(); ctx.ellipse(0, 0, 10 * u.size, 2.6 * u.size, 0, 0, Math.PI * 2); ctx.fill();
    if (u === ctrl) {
      ctx.strokeStyle = '#FACC15'; ctx.lineWidth = 1.8;
      ctx.beginPath(); ctx.ellipse(0, 0, 15 * u.size, 4.5 * u.size, 0, 0, Math.PI * 2); ctx.stroke();
    }
    let alpha = 1;
    if (u.dead) {
      alpha = Math.max(0, 1 - u.deadT / 1.6);
      ctx.rotate(-u.face * Math.min(1, u.deadT * 4) * 1.45);
    }
    ctx.scale(u.face * u.size, u.size);
    let atk = 0;
    if (u.swing > 0) atk = 1 - u.swing / u.swingDur;
    if (u.T.miner && u.mstate === 'mining') atk = 1 - u.swing / 0.6;
    drawFigure(ctx, u.T.key, col, u.walk, atk, u.flash > 0, alpha);
    if (u.T.miner && u.carry) {
      ctx.fillStyle = '#FACC15'; ctx.strokeStyle = '#713F12'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(-7, -26, 4.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    ctx.restore();
    if (!u.dead && (u.hp < u.maxHp || u === ctrl)) {
      const w = 22 * u.size, y = fy - 52 * u.size - 6;
      ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(u.x - w / 2 - 1, y - 1, w + 2, 5);
      ctx.fillStyle = u.side === 0 ? '#38BDF8' : '#F87171';
      ctx.fillRect(u.x - w / 2, y, w * Math.max(0, u.hp / u.maxHp), 3);
    }
  }

  function drawStatue(S) {
    const st = S.statue, col = COLORS[S.i];
    const x = st.x + (st.flash > 0 ? rand(-1.5, 1.5) : 0), y = GROUND + DEPTH * 0.35;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(DIR[S.i], 1);
    const fl = st.flash > 0;
    // talapzat
    ctx.fillStyle = '#3F3F46'; rr(ctx, -46, -16, 92, 18, 4); ctx.fill();
    ctx.fillStyle = '#52525B'; rr(ctx, -36, -32, 72, 18, 4); ctx.fill();
    ctx.fillStyle = '#71717A'; ctx.fillRect(-36, -32, 72, 3);
    // kristály-oszlop
    const hp = st.hp / st.maxHp;
    const g = ctx.createLinearGradient(-20, 0, 20, 0);
    g.addColorStop(0, fl ? '#FFFFFF' : col.dark); g.addColorStop(0.5, fl ? '#FFFFFF' : col.main); g.addColorStop(1, fl ? '#FFFFFF' : col.dark);
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.moveTo(-22, -32); ctx.lineTo(22, -32); ctx.lineTo(14, -128); ctx.lineTo(0, -150); ctx.lineTo(-14, -128); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.22)';
    ctx.beginPath(); ctx.moveTo(-8, -34); ctx.lineTo(0, -34); ctx.lineTo(0, -146); ctx.lineTo(-6, -128); ctx.closePath(); ctx.fill();
    // címer-gyűrű
    ctx.strokeStyle = col.light; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(0, -82, 11, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#FACC15';
    ctx.beginPath(); ctx.moveTo(0, -91); ctx.lineTo(7, -82); ctx.lineTo(0, -73); ctx.lineTo(-7, -82); ctx.closePath(); ctx.fill();
    // repedések
    ctx.strokeStyle = 'rgba(15,15,19,.75)'; ctx.lineWidth = 1.6;
    if (hp < 0.75) { ctx.beginPath(); ctx.moveTo(-15, -50); ctx.lineTo(-6, -62); ctx.lineTo(-10, -72); ctx.stroke(); }
    if (hp < 0.5) { ctx.beginPath(); ctx.moveTo(12, -100); ctx.lineTo(4, -112); ctx.lineTo(8, -122); ctx.moveTo(14, -40); ctx.lineTo(6, -48); ctx.stroke(); }
    if (hp < 0.25) { ctx.beginPath(); ctx.moveTo(-10, -120); ctx.lineTo(0, -104); ctx.lineTo(-4, -92); ctx.moveTo(18, -60); ctx.lineTo(8, -70); ctx.stroke(); }
    // zászló
    const t = performance.now() / 1000;
    ctx.strokeStyle = '#A1A1AA'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-40, -32); ctx.lineTo(-40, -86); ctx.stroke();
    ctx.fillStyle = col.main;
    ctx.beginPath(); ctx.moveTo(-40, -86); ctx.quadraticCurveTo(-28, -84 + Math.sin(t * 3) * 3, -16, -80); ctx.lineTo(-40, -70); ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  function drawMine(x) {
    const y = GROUND + 4;
    ctx.fillStyle = '#44403C';
    ctx.beginPath(); ctx.moveTo(x - 34, y + 6); ctx.quadraticCurveTo(x - 30, y - 22, x - 6, y - 26); ctx.quadraticCurveTo(x + 22, y - 28, x + 34, y + 6); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#57534E';
    ctx.beginPath(); ctx.moveTo(x - 22, y); ctx.quadraticCurveTo(x - 16, y - 18, x, y - 20); ctx.quadraticCurveTo(x + 10, y - 16, x + 12, y); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#FACC15';
    for (const [dx, dy, r] of [[-14, -10, 3.5], [4, -17, 3], [16, -6, 4], [-4, -4, 2.5], [24, -12, 2.5]]) {
      ctx.beginPath(); ctx.moveTo(x + dx, y + dy - r); ctx.lineTo(x + dx + r, y + dy); ctx.lineTo(x + dx, y + dy + r); ctx.lineTo(x + dx - r, y + dy); ctx.closePath(); ctx.fill();
    }
  }

  // háttér: előre kiszámolt dombok
  const hills1 = [], hills2 = [];
  for (let x = -200; x <= WORLD_W + 400; x += 60) {
    hills1.push([x, 110 + Math.sin(x * 0.004) * 22 + Math.sin(x * 0.011 + 1) * 10]);
    hills2.push([x, 145 + Math.sin(x * 0.006 + 2) * 16 + Math.sin(x * 0.017) * 7]);
  }
  const stars = [];
  for (let i = 0; i < 70; i++) stars.push([Math.random(), Math.random() * 0.6, Math.random() * 1.2 + 0.4]);
  let skyGrad = null, skyH = 0;

  function drawHills(arr, par, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    const off = cam.x * (1 - par);
    ctx.moveTo(arr[0][0] + off, GROUND + 2);
    for (const p of arr) ctx.lineTo(p[0] + off, p[1]);
    ctx.lineTo(arr[arr.length - 1][0] + off, GROUND + 2);
    ctx.closePath(); ctx.fill();
  }

  function draw() {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    if (!skyGrad || skyH !== H) {
      skyGrad = ctx.createLinearGradient(0, 0, 0, H);
      skyGrad.addColorStop(0, '#0B0B14'); skyGrad.addColorStop(0.6, '#1B1630'); skyGrad.addColorStop(1, '#2A1E33');
      skyH = H;
    }
    ctx.fillStyle = skyGrad; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#E4E4E7';
    for (const s of stars) { ctx.globalAlpha = 0.25 + s[2] * 0.3; ctx.fillRect(s[0] * W, s[1] * (cam.oy + GROUND * cam.s * 0.6), s[2], s[2]); }
    ctx.globalAlpha = 1;
    // hold
    ctx.fillStyle = '#FDE68A';
    ctx.beginPath(); ctx.arc(W * 0.78, Math.max(cam.top + 30, cam.oy + 40 * cam.s), 16, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(11,11,20,.9)';
    ctx.beginPath(); ctx.arc(W * 0.78 + 7, Math.max(cam.top + 30, cam.oy + 40 * cam.s) - 4, 14, 0, Math.PI * 2); ctx.fill();

    const sh = shakeA ? rand(-shakeA, shakeA) : 0;
    const s = cam.s;
    ctx.setTransform(DPR * s, 0, 0, DPR * s, DPR * (-cam.x * s + sh), DPR * cam.oy);
    const vx0 = cam.x - 60, vx1 = cam.x + viewW() + 60;
    drawHills(hills1, 0.3, '#221B35');
    drawHills(hills2, 0.55, '#1D2A2A');
    // talaj
    ctx.fillStyle = '#1F3B2C'; ctx.fillRect(cam.x - 100, GROUND - 4, viewW() + 200, 8);
    ctx.fillStyle = '#2B2219'; ctx.fillRect(cam.x - 100, GROUND + 2, viewW() + 200, VIEW_H - GROUND + 400);
    ctx.fillStyle = '#33291E'; ctx.fillRect(cam.x - 100, GROUND + DEPTH + 4, viewW() + 200, 3);
    // föld alatti réteg a portré nézet alján
    for (let i = 0; i < 2; i++) for (const mx of MINES[i]) if (mx > vx0 - 40 && mx < vx1 + 40) drawMine(mx);
    for (const S of sides) if (S.statue.x > vx0 - 80 && S.statue.x < vx1 + 80) drawStatue(S);
    // egységek mélység szerint
    const vis = [];
    for (const u of units) if (!u.garrison && u.x > vx0 && u.x < vx1) vis.push(u);
    vis.sort((a, b) => (a.dead === b.dead ? a.y - b.y : a.dead ? -1 : 1));
    for (const u of vis) drawUnit(u);
    // lövedékek
    ctx.lineCap = 'round';
    for (const p of projs) {
      const k = Math.min(1, p.t / p.dur);
      const [x, y] = projPos(p, k);
      if (x < vx0 || x > vx1) continue;
      if (p.kind === 'orb') {
        ctx.fillStyle = 'rgba(192,132,252,.35)'; ctx.beginPath(); ctx.arc(x, y, 7, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#F5D0FE'; ctx.beginPath(); ctx.arc(x, y, 3.2, 0, Math.PI * 2); ctx.fill();
      } else {
        const [x2, y2] = projPos(p, Math.max(0, k - 0.04));
        const a = Math.atan2(y - y2, x - x2);
        ctx.strokeStyle = COLORS[p.side].proj; ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.moveTo(x - Math.cos(a) * 9, y - Math.sin(a) * 9); ctx.lineTo(x, y); ctx.stroke();
      }
    }
    for (const p of parts) {
      ctx.globalAlpha = 1 - p.life / p.max;
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.s / 2, p.y - p.s / 2, p.s, p.s);
    }
    ctx.globalAlpha = 1;
    // lebegő számok
    const fs = 12 / s;
    ctx.font = `800 ${fs.toFixed(1)}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`;
    ctx.textAlign = 'center';
    ctx.lineWidth = 3 / s; ctx.strokeStyle = 'rgba(0,0,0,.6)';
    for (const f of floats) {
      if (f.x < vx0 || f.x > vx1) continue;
      ctx.globalAlpha = Math.min(1, 1.6 - f.t * 1.6);
      ctx.strokeText(f.txt, f.x, f.y); ctx.fillStyle = f.color; ctx.fillText(f.txt, f.x, f.y);
    }
    ctx.globalAlpha = 1;

    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    if (state === 'play' || state === 'pause' || state === 'end') drawMinimap();
    if (ctrl && state === 'play') drawControls();
  }

  function drawMinimap() {
    ctx.fillStyle = 'rgba(26,26,33,.82)';
    rr(ctx, mm.x, mm.y, mm.w, mm.h, 6); ctx.fill();
    const sx = mm.w / WORLD_W;
    ctx.fillStyle = 'rgba(255,255,255,.12)';
    const vx = mm.x + clamp(cam.x, 0, WORLD_W) * sx, vw = Math.min(mm.w, viewW() * sx);
    rr(ctx, clamp(vx, mm.x, mm.x + mm.w - vw), mm.y, vw, mm.h, 6); ctx.fill();
    for (let i = 0; i < 2; i++) {
      ctx.fillStyle = COLORS[i].main;
      ctx.fillRect(mm.x + BASE_X[i] * sx - 3, mm.y + 1, 6, mm.h - 2);
    }
    for (const u of units) {
      if (u.dead || u.garrison) continue;
      ctx.fillStyle = u.side === 0 ? '#7DD3FC' : '#FCA5A5';
      ctx.fillRect(mm.x + u.x * sx - 1, mm.y + 3 + (u.y / DEPTH) * (mm.h - 7), 2, 2);
    }
  }

  function drawControls() {
    if (joy.active) {
      ctx.fillStyle = 'rgba(255,255,255,.08)'; ctx.strokeStyle = 'rgba(255,255,255,.2)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(joy.cx, joy.cy, joy.r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(250,204,21,.85)';
      ctx.beginPath(); ctx.arc(joy.cx + joy.kx, joy.cy + joy.ky, joy.r * 0.42, 0, Math.PI * 2); ctx.fill();
    } else {
      const cx = safe.l + 18 + joy.r, cy = cam.bottom - 12 - joy.r;
      ctx.strokeStyle = 'rgba(255,255,255,.18)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(cx, cy, joy.r, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,.4)';
      ctx.font = '700 11px -apple-system, BlinkMacSystemFont, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('‹ mozgás ›', cx, cy + 4);
    }
    ctx.fillStyle = input.atk ? 'rgba(250,204,21,.95)' : 'rgba(250,204,21,.7)';
    ctx.beginPath(); ctx.arc(atkBtn.cx, atkBtn.cy, atkBtn.r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#422006'; ctx.lineWidth = 3.2; ctx.lineCap = 'round';
    const c = atkBtn.cx, d = atkBtn.cy, r = atkBtn.r * 0.4;
    ctx.beginPath(); ctx.moveTo(c - r, d + r); ctx.lineTo(c + r, d - r); ctx.moveTo(c + r * 0.2, d - r); ctx.lineTo(c + r, d - r); ctx.lineTo(c + r, d - r * 0.2); ctx.moveTo(c - r * 0.9, d + r * 0.1); ctx.lineTo(c - r * 0.1, d + r * 0.9); ctx.stroke();
  }

  /* ───── Képernyők ───── */
  const OVS = ['ov-start', 'ov-levels', 'ov-help', 'ov-intro', 'ov-pause', 'ov-end'];
  let helpBack = 'ov-start';
  function only(id) { for (const o of OVS) $(o).hidden = o !== id; }
  function showHud(on) { $('hud').hidden = !on; $('bar').hidden = !on; if (!on) $('release').hidden = true; layout(); }

  function renderProgress() {
    const n = done.filter(Boolean).length;
    $('progress').textContent = n ? `Teljesített pályák: ${n}/${LEVELS.length}` : '';
  }
  function renderLevels() {
    const box = $('levels');
    box.innerHTML = '';
    LEVELS.forEach((L, i) => {
      const b = document.createElement('button');
      b.className = 'lvl' + (done[i] ? ' done' : '');
      b.disabled = i + 1 > unlocked;
      b.innerHTML = `<b>${i + 1}</b><span>${b.disabled ? '🔒' : L.name}</span>`;
      b.addEventListener('click', () => openIntro(i));
      box.appendChild(b);
    });
  }
  function openIntro(i) {
    level = i;
    const L = LEVELS[i];
    $('intro-n').textContent = `${i + 1}. pálya`;
    $('intro-name').textContent = L.name;
    $('intro-desc').textContent = L.desc;
    const nu = ORDER.filter((k) => UNLOCK[k] === i + 1 && i > 0);
    $('intro-unlock').hidden = !nu.length;
    if (nu.length) $('intro-unlock').textContent = 'Új egység: ' + nu.map((k) => TYPES[k].name).join(', ');
    only('ov-intro');
  }
  function play(i) {
    startLevel(i);
    state = 'play';
    only(null);
    showHud(true);
    cam.x = 0; clampCam();
    lastT = performance.now();
  }
  function goMenu(ov) {
    state = 'menu';
    showHud(false);
    startDemo();
    renderProgress(); renderLevels();
    only(ov || 'ov-start');
  }
  function startDemo() {
    startLevel(3, { demo: true, playerAi: { mix: { sword: 3, archer: 2, spear: 1, mage: 1 }, maxMiners: 5, wave: 1100, grow: 350, think: 1.4 } });
    sides[1].inc = 1; sides[1].statue.hp = sides[1].statue.maxHp = 2500;
    cam.x = WORLD_W / 2 - viewW() / 2;
  }
  function openPause() {
    if (state !== 'play') return;
    state = 'pause';
    $('pause-sub').textContent = `${level + 1}. pálya — ${LEVELS[level].name}`;
    only('ov-pause');
  }
  function resume() { state = 'play'; only(null); lastT = performance.now(); }
  function showEnd() {
    state = 'end';
    const win = winner === 0;
    $('end-title').textContent = win ? 'Győzelem!' : 'Vereség';
    $('end-sub').textContent = win
      ? (level + 1 < LEVELS.length ? 'Ledöntötted az ellenséges szobrot. Jöhet a következő pálya!' : 'Megnyerted a teljes hadjáratot! Igazi hadvezér vagy.')
      : 'Az ellenség ledöntötte a szobrodat. Próbáld újra más taktikával!';
    const m = Math.floor(time / 60), s = Math.floor(time % 60);
    $('st-time').textContent = `${m}:${String(s).padStart(2, '0')}`;
    $('st-trained').textContent = sides[0].stats.trained;
    $('st-gold').textContent = Math.round(sides[0].stats.gold);
    $('end-next').hidden = !(win && level + 1 < LEVELS.length);
    only('ov-end');
  }

  $('b-campaign').addEventListener('click', () => { renderLevels(); only('ov-levels'); });
  $('b-help').addEventListener('click', () => { helpBack = 'ov-start'; only('ov-help'); });
  $('help-close').addEventListener('click', () => only(helpBack));
  $('levels-back').addEventListener('click', () => only('ov-start'));
  $('intro-go').addEventListener('click', () => play(level));
  $('intro-back').addEventListener('click', () => { renderLevels(); only('ov-levels'); });
  $('pause').addEventListener('click', openPause);
  $('resume').addEventListener('click', resume);
  $('restart').addEventListener('click', () => play(level));
  $('pause-help').addEventListener('click', () => { helpBack = 'ov-pause'; only('ov-help'); });
  $('pause-levels').addEventListener('click', () => goMenu('ov-levels'));
  $('end-next').addEventListener('click', () => openIntro(level + 1));
  $('end-retry').addEventListener('click', () => play(level));
  $('end-levels').addEventListener('click', () => goMenu('ov-levels'));
  $('release').addEventListener('click', () => setCtrl(null));
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { if (state === 'play') openPause(); }
    else lastT = performance.now();
  });

  /* ───── Fő ciklus ───── */
  let lastT = performance.now();
  let speed = 1;
  function frame() {
    const t = performance.now();
    const prevT = lastT;
    let dt = Math.min(0.05, (t - lastT) / 1000) * speed;
    lastT = t;
    if (state === 'play' || state === 'end' || state === 'menu') {
      if (state === 'play') keyInput(dt);
      while (dt > 0) { const st = Math.min(dt, 0.05); update(st); dt -= st; }
      if (ctrl && !ctrl.dead) { cam.x += (ctrl.x - viewW() / 2 - cam.x) * Math.min(1, (t - prevT) / 1000 * 6); clampCam(); }
      if (state === 'play') {
        updateHud(0.016);
        if (winner >= 0 && endT > 1.4) { setCtrl(null); showEnd(); }
      }
      if (state === 'menu' && winner >= 0 && endT > 3) startDemo();
    }
    draw();
    requestAnimationFrame(frame);
  }

  resize();
  goMenu();
  requestAnimationFrame(frame);

  // Tesztekhez / hibakereséshez
  window.__ag = {
    get state() { return state; }, get sides() { return sides; }, get units() { return units; }, get winner() { return winner; }, get time() { return time; },
    get cam() { return cam; }, get ctrl() { return ctrl; }, LEVELS, TYPES,
    set speed(v) { speed = v; },
    startLevel(i, playerAi) { play(i); if (playerAi) sides[0].ai = Object.assign({ t: 1, next: null, waveT: playerAi.wave, startVal: 0 }, playerAi); },
    // gyors szimuláció rajzolás nélkül; visszaadja az eredményt
    sim(sec, step = 1 / 30) { const n = Math.ceil(sec / step); for (let i = 0; i < n && winner < 0; i++) update(step); return { winner, time, units: units.length }; },
    spawn(side, k, n = 1) { for (let i = 0; i < n; i++) spawnUnit(sides[side], k); },
    train: (k) => pressUnit(k), setCmd, setCtrl, pickUnit,
    bench(n = 300) { const t0 = performance.now(); for (let i = 0; i < n; i++) { update(1 / 60); draw(); } return (performance.now() - t0) / n; },
    unlockAll() { unlocked = LEVELS.length; saveProgress(); },
  };
})();
