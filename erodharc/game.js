// Erődharc — egysávos erődvédő stratégia öt korszakon át.
// A katonák sorban készülnek, maguktól meneteznek és harcolnak. Legyőzött ellenség = arany + XP;
// XP-ből korszakot váltasz (új egységek, tornyok, különleges képesség). A gép ugyanígy fejlődik.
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

  /* ───── Világ és adatok ───── */
  const WORLD_W = 1600;
  const VIEW_H = 250;
  const GROUND = 198;
  const BASE = [90, WORLD_W - 90];
  const FRONT = 50;            // az erőd eleje a középponttól
  const DIR = [1, -1];
  const MAX_UNITS = 45;        // oldalanként a pályán
  const SIDE = [
    { main: '#60A5FA', dark: '#1E3A8A', light: '#BFDBFE', glow: '#93C5FD', bar: '#3B82F6', txt: '#A7F3D0' },
    { main: '#FB923C', dark: '#7C2D12', light: '#FED7AA', glow: '#FDBA74', bar: '#F97316', txt: '#FDBA74' },
  ];
  const SKIN = '#E8C39E';
  const ROLES = ['melee', 'ranged', 'heavy'];
  const ROLE_L = { melee: 'K', ranged: 'T', heavy: 'N' };
  const PK = ['stone', 'javelin', 'bolt', 'fire', 'bullet', 'ball', 'laser'];

  const AGES = [
    { name: 'Kőkor',        evo: 0,     fort: 1500, units: ['Bunkós', 'Parittyás', 'Sziklagörgető'], proj: 'stone',   turret: 'Kőhajító',    tproj: 'stone', special: 'Kőzápor', spShort: 'Kőzápor' },
    { name: 'Ókor',         evo: 750,   fort: 2200, units: ['Kardos', 'Dárdavető', 'Teknőspajzs'],   proj: 'javelin', turret: 'Nyílvető',    tproj: 'bolt',  special: 'Nyílzápor', spShort: 'Nyílzápor' },
    { name: 'Középkor',     evo: 3000,  fort: 3200, units: ['Lovag', 'Számszeríjas', 'Faltörő kos'], proj: 'bolt',    turret: 'Tűzkatapult', tproj: 'fire',  special: 'Tűzeső', spShort: 'Tűzeső' },
    { name: 'Puskapor-kor', evo: 8800,  fort: 4600, units: ['Szuronyos', 'Muskétás', 'Tábori ágyú'], proj: 'bullet',  turret: 'Ágyútorony',  tproj: 'ball',  special: 'Ágyútűz', spShort: 'Ágyútűz' },
    { name: 'Jövő',         evo: 28000, fort: 6500, units: ['Plazmakardos', 'Lézerlövész', 'Lépegető'], proj: 'laser', turret: 'Lézertorony', tproj: 'laser', special: 'Orbitális csapás', spShort: 'Orbitális' },
  ];
  const BASE_STATS = {
    melee:  { hp: 60,  dmg: 11, rate: 0.9,  range: 14,  speed: 46, cost: 20, time: 1.3, r: 9 },
    ranged: { hp: 40,  dmg: 8,  rate: 1.15, range: 155, speed: 44, cost: 30, time: 1.6, r: 9 },
    heavy:  { hp: 240, dmg: 22, rate: 1.4,  range: 16,  speed: 33, cost: 95, time: 3.0, r: 15 },
  };
  const UNITS = AGES.map((A, a) => ROLES.map((role, ri) => {
    const b = BASE_STATS[role], m = Math.pow(2.1, a), cm = Math.pow(2.4, a);
    return {
      name: A.units[ri], age: a, role, hp: Math.round(b.hp * m), dmg: b.dmg * m, rate: b.rate, range: b.range,
      speed: Math.round(b.speed * 1.15) + a * 3, cost: Math.round(b.cost * cm / 5) * 5, time: b.time + a * 0.15, r: b.r,
      fortMul: 1, splash: 0, proj: role === 'ranged' ? A.proj : null, code: a * 3 + ri,
    };
  }));
  Object.assign(UNITS[0][2], { r: 17 });
  Object.assign(UNITS[1][2], { r: 18, hp: Math.round(UNITS[1][2].hp * 1.15) });
  Object.assign(UNITS[2][2], { r: 22, fortMul: 3, speed: 31, hp: Math.round(UNITS[2][2].hp * 1.2) });
  Object.assign(UNITS[3][2], { r: 18, proj: 'ball', range: 210, splash: 40, rate: 2.2, speed: 32 });
  Object.assign(UNITS[4][2], { r: 18, proj: 'laser', range: 185, splash: 36, rate: 1.6, hp: Math.round(UNITS[4][2].hp * 1.15) });
  const TURRETS = AGES.map((A, a) => ({
    name: A.turret, age: a, cost: Math.round(110 * Math.pow(2.4, a) / 5) * 5, dmg: 9 * Math.pow(2.1, a),
    rate: [1.6, 1.15, 2.0, 2.2, 0.9][a], range: [290, 320, 330, 360, 380][a], splash: [0, 0, 34, 40, 0][a], proj: A.tproj,
  }));
  const SLOTS = [[38, -64], [22, -102], [2, -138]];
  const SPECIAL_CD = 60;
  const SIEGE_T = 15 * 60;   // ennyi idő után a tornyok elhallgatnak, hogy ne legyen végtelen állóháború

  const DIFFS = [
    { name: 'Könnyű', desc: 'Lassabban fejlődik, ritkán épít tornyot.', color: '#34D399', mult: 0.72, think: 1.8, turret: 0.25, smart: 0.4 },
    { name: 'Normál', desc: 'Kiegyensúlyozott ellenfél.', color: '#FACC15', mult: 1.08, think: 1.15, turret: 0.5, smart: 0.8 },
    { name: 'Nehéz', desc: 'Gyorsabb gazdaság, okos képességhasználat.', color: '#F87171', mult: 1.3, think: 0.75, turret: 0.75, smart: 1 },
  ];

  /* ───── Mentés ───── */
  const LS = 'erod:';
  let wins = [0, 0, 0];
  try { wins = JSON.parse(localStorage.getItem(LS + 'wins') || '[0,0,0]'); if (!Array.isArray(wins)) wins = [0, 0, 0]; } catch (e) { wins = [0, 0, 0]; }
  let lastDiff = clamp(+localStorage.getItem(LS + 'diff') || 1, 0, 2);

  /* ───── Állapot ───── */
  let state = 'menu';   // menu | play | pause | end
  let diff = 1;
  let sides = [], units = [], projs = [], drops = [], parts = [], floats = [];
  let time = 0, uid = 0, winner = -1, endT = 0, demo = true, siegeOn = false;
  let net = null;          // online szoba állapota (null = gép elleni / bemutató mód)
  const lists = [[], []];

  function makeSide(i, o) {
    return {
      i, gold: o.gold, xp: 0, age: 0, mult: o.mult || 1, elite: 0,
      fort: { isFort: true, side: i, x: BASE[i] + DIR[i] * FRONT, hp: AGES[0].fort, maxHp: AGES[0].fort, flash: 0, dead: false, r: 0 },
      queue: [], qT: 0, turrets: [null, null, null], spCd: 40, spUsed: 0,
      ai: o.ai ? Object.assign({ t: 1 }, o.ai) : null,
      stats: { kills: 0, sent: 0 },
    };
  }
  function startGame(d, opts = {}) {
    diff = d;
    demo = !!opts.demo;
    units = []; projs = []; drops = []; parts = []; floats = [];
    lists[0].length = 0; lists[1].length = 0;
    time = 0; winner = -1; endT = 0; siegeOn = false;
    const D = DIFFS[d];
    sides = [
      makeSide(0, { gold: 175, ai: opts.playerAi || null, mult: opts.playerMult || 1 }),
      makeSide(1, { gold: 175, ai: opts.online ? null : { think: D.think, turret: D.turret, smart: D.smart }, mult: opts.online ? 1 : D.mult }),
    ];
    cam.x = 0;
    buildBar();
  }

  /* ───── Gazdaság, sor, korszak ───── */
  function enqueue(S, ri) {
    const D = UNITS[S.age][ri];
    if (S.queue.length >= 5 || S.gold < D.cost) return false;
    S.gold -= D.cost;
    S.queue.push(D);
    return true;
  }
  function trainTick(S, dt) {
    if (!S.queue.length) { S.qT = 0; return; }
    const D = S.queue[0];
    S.qT = Math.min(D.time, S.qT + dt);
    if (S.qT < D.time) return;
    // csak akkor lép ki, ha van hely az erőd előtt
    let n = 0;
    for (const u of lists[S.i]) { n++; if (Math.abs(u.x - S.fort.x) < u.D.r + D.r + 4) return; }
    if (n >= MAX_UNITS) return;
    S.queue.shift(); S.qT = 0;
    spawn(S, D);
  }
  function spawn(S, D) {
    const em = 1 + S.elite * 0.12;
    const u = {
      id: ++uid, side: S.i, D, x: S.fort.x + DIR[S.i] * (D.r - 2), y: rand(0, 7), hp: D.hp * em, maxHp: D.hp * em, dm: em, dead: false, deadT: 0,
      walk: rand(0, 6), atkCd: 0.2, swing: 0, swingDur: D.role === 'heavy' ? 0.6 : 0.4, hitAt: -1, tgt: null, flash: 0, moving: false,
    };
    units.push(u);
    lists[S.i].push(u);
    S.stats.sent++;
    return u;
  }
  const eliteCost = (S) => Math.round(AGES[AGES.length - 1].evo * 0.6 * Math.pow(1.6, S.elite) / 100) * 100;
  const evoTarget = (S) => (S.age < AGES.length - 1 ? AGES[S.age + 1].evo : (S.spentXp || AGES[AGES.length - 1].evo) + eliteCost(S));
  function canEvolve(S) { return S.age < AGES.length - 1 ? S.xp >= AGES[S.age + 1].evo : S.elite < 10 && S.xp >= evoTarget(S); }
  function evolve(S) {
    if (!canEvolve(S)) return false;
    if (S.age === AGES.length - 1) {
      S.spentXp = evoTarget(S);
      S.elite++;
      burst(BASE[S.i], GROUND - 80, '#FDE68A', 18);
      if (S.i === 0 && !demo) toast(`Elit kiképzés ${S.elite}. szint: +${S.elite * 12}% erő`);
      return true;
    }
    S.age++;
    const f = S.fort, nm = AGES[S.age].fort;
    f.hp += nm - f.maxHp; f.maxHp = nm;
    burst(BASE[S.i], GROUND - 80, '@' + S.i + 'g', 26);
    if (S.i === 0 && !demo) { toast(`Új kor: ${AGES[S.age].name}!`); buildBar(); }
    return true;
  }
  function turretSlot(S) {
    for (let i = 0; i < 3; i++) if (!S.turrets[i]) return i;
    let best = -1, ba = S.age;
    for (let i = 0; i < 3; i++) if (S.turrets[i].D.age < ba) { ba = S.turrets[i].D.age; best = i; }
    return best;
  }
  function buildTurret(S) {
    const slot = turretSlot(S), D = TURRETS[S.age];
    if (slot < 0 || S.gold < D.cost) return false;
    S.gold -= D.cost;
    const old = S.turrets[slot];
    if (old) S.gold += Math.round(old.D.cost * 0.5);
    S.turrets[slot] = { D, cd: 0.6, rec: 0 };
    const [sx, sy] = SLOTS[slot];
    burst(BASE[S.i] + sx * DIR[S.i], GROUND + sy, '#E4E4E7', 10);
    return true;
  }
  function useSpecial(S) {
    if (S.spCd > 0) return false;
    S.spCd = SPECIAL_CD; S.spUsed++;
    const F = lists[1 - S.i];
    const n = 18, a = S.age;
    for (let k = 0; k < n; k++) {
      let x;
      if (F.length && Math.random() < 0.75) x = F[(Math.random() * F.length) | 0].x + rand(-30, 30);
      else x = S.fort.x + DIR[S.i] * rand(120, 760);
      const dr = { side: S.i, age: a, x, delay: k * 0.11 + rand(0, 0.15), t: 0, dur: a === 4 ? 0.25 : 0.55, dmg: 26 * Math.pow(2.1, a), r: 36 };
      drops.push(dr);
      if (fxOn) fxLog.push([8, S.i, a, r1(x), Math.round(dr.delay * 1000), Math.round(dr.dur * 1000)]);
    }
    if (S.i === 0 && !demo) toast(AGES[a].special + '!');
    return true;
  }

  /* ───── Harc ───── */
  const prog = (u, side) => (u.x - BASE[side]) * DIR[side];

  function updateSide(S, dt) {
    const arr = lists[S.i], F = sides[1 - S.i], foes = lists[F.i];
    let ef = null;
    for (const f of foes) if (!f.dead) { ef = f; break; }
    const pf = prog(F.fort, S.i);
    for (let k = 0; k < arr.length; k++) {
      const u = arr[k], D = u.D;
      if (u.flash > 0) u.flash -= dt;
      u.atkCd -= dt;
      if (u.swing > 0) {
        u.swing -= dt;
        if (u.hitAt >= 0 && u.swing <= u.hitAt) { u.hitAt = -1; doHit(u); }
      }
      const p = prog(u, S.i);
      // célpont
      let tg = null;
      if (ef) {
        const pe = prog(ef, S.i);
        if (pe - ef.D.r - u.D.r - p <= D.range + 2) tg = ef;
      }
      if (!tg && pf - p - D.r <= D.range + 2) tg = F.fort;
      if (tg && u.atkCd <= 0 && u.swing <= 0) {
        u.atkCd = D.rate; u.swing = u.swingDur; u.hitAt = u.swingDur * 0.45; u.tgt = tg;
      }
      // mozgás
      let limit = pf - D.r;
      if (k > 0) { const a = arr[k - 1]; limit = Math.min(limit, prog(a, S.i) - a.D.r - D.r - 3); }
      if (ef) limit = Math.min(limit, prog(ef, S.i) - ef.D.r - D.r - 1);
      u.moving = false;
      if (u.swing <= 0 || D.role === 'ranged') {
        const np = Math.min(p + D.speed * dt, limit);
        if (np > p + 0.01) { u.x = BASE[S.i] + np * DIR[S.i]; u.moving = true; u.walk += dt * D.speed * 0.14; }
      }
    }
  }

  function doHit(u) {
    const D = u.D, tg = u.tgt;
    if (!tg) return;
    if (D.proj) { launch(u.side, u.x + DIR[u.side] * (D.r * 0.6), D.role === 'heavy' ? 18 : 30, tg, D.dmg * u.dm, D.proj, D.splash, D.fortMul); return; }
    if (tg.dead) return;
    hurt(tg, D.dmg * u.dm, u.side, D.fortMul);
    if (D.role === 'heavy') shake(1.5);
  }

  function launch(side, x0, h0, tg, dmg, kind, splash, fortMul) {
    const x1 = tg.isFort ? tg.x - DIR[side] * rand(0, 14) : tg.x;
    const h1 = tg.isFort ? rand(30, 90) : 18;
    const dist = Math.abs(x1 - x0);
    const spd = { stone: 360, javelin: 420, bolt: 560, fire: 340, bullet: 1100, ball: 460, laser: 4000 }[kind] || 400;
    const dur = Math.max(0.06, dist / spd);
    const arc = { stone: 0.22, javelin: 0.18, bolt: 0.06, fire: 0.25, bullet: 0, ball: 0.15, laser: 0 }[kind] * dist;
    projs.push({ side, kind, x0, h0, x1, h1, t: 0, dur, arc, dmg, tg, splash, fortMul: fortMul || 1 });
    if (fxOn) fxLog.push([7, PK.indexOf(kind), side, r1(x0), r1(h0), r1(x1), r1(h1), Math.round(dur * 1000), r1(arc)]);
    if (kind === 'bullet' || kind === 'ball') smoke(x0, GROUND - h0, 3);
  }
  function projPos(p, k) {
    return [p.x0 + (p.x1 - p.x0) * k, GROUND - (p.h0 + (p.h1 - p.h0) * k + p.arc * 4 * k * (1 - k))];
  }
  function updateProjs(dt) {
    for (let i = projs.length - 1; i >= 0; i--) {
      const p = projs[i];
      p.t += dt;
      if (p.t < p.dur) continue;
      projs.splice(i, 1);
      const foes = lists[1 - p.side];
      if (p.splash) {
        splashAt(p.side, p.x1, p.splash, p.dmg, p.tg, p.fortMul);
        burst(p.x1, GROUND - p.h1, p.kind === 'laser' ? '@' + p.side + 'g' : '#FDBA74', 9);
        continue;
      }
      let tg = p.tg;
      if (!tg.isFort && tg.dead) { tg = foes[0] && Math.abs(foes[0].x - p.x1) < 30 + foes[0].D.r ? foes[0] : null; }
      if (tg) hurt(tg, p.dmg, p.side, p.fortMul);
      else dust(p.x1, GROUND, 3);
    }
  }
  function splashAt(side, x, r, dmg, main, fortMul) {
    for (const f of lists[1 - side]) {
      if (f.dead) continue;
      if (Math.abs(f.x - x) <= r + f.D.r) hurt(f, f === main ? dmg : dmg * 0.6, side, 1);
    }
    const fort = sides[1 - side].fort;
    if (main === fort || Math.abs(fort.x - x) <= r) hurt(fort, dmg, side, fortMul || 1);
  }

  function hurt(tg, dmg, src, fortMul) {
    if (tg.dead || winner >= 0) return;
    if (tg.isFort) {
      dmg *= fortMul || 1;
      tg.hp -= dmg; tg.flash = 0.12;
      if (fxOn) fxLog.push([9, tg.side]);
      addFloat(tg.x - DIR[tg.side] * 20 + rand(-14, 14), GROUND - 90 + rand(-20, 20), dmg, '#FFFFFF');
      if (tg.hp <= 0) { tg.hp = 0; tg.dead = true; finish(src); }
      return;
    }
    tg.hp -= dmg; tg.flash = 0.1;
    sparks(tg.x, GROUND + tg.y - 20, '@' + tg.side + 'm', 3);
    addFloat(tg.x + rand(-6, 6), GROUND + tg.y - 46 - tg.D.r * 0.6, dmg, '@' + src + 't');
    if (tg.hp <= 0) kill(tg, src);
  }
  function kill(u, src) {
    u.dead = true; u.deadT = 0; u.hp = 0;
    const K = sides[src], V = sides[u.side];
    K.gold += Math.round(u.D.cost * 0.85 * K.mult);
    K.xp += Math.round(u.D.cost * 1.0 * K.mult);
    V.xp += Math.round(u.D.cost * 0.25 * V.mult);
    K.stats.kills++;
    if ((net || src === 0) && !demo && Math.random() < 0.6) addFloat(u.x, GROUND - 62, '+' + Math.round(u.D.cost * 0.85 * K.mult), '#FDE68A', src);
    if (u.D.role === 'heavy') smoke(u.x, GROUND - 14, 6);
  }

  function turretTick(S, dt) {
    let ef = null;
    for (const f of lists[1 - S.i]) if (!f.dead) { ef = f; break; }
    for (let i = 0; i < 3; i++) {
      const T = S.turrets[i]; if (!T) continue;
      T.cd -= dt; T.rec = Math.max(0, T.rec - dt * 3);
      if (T.cd > 0 || !ef) continue;
      if (Math.abs(ef.x - BASE[S.i]) > T.D.range) continue;
      T.cd = T.D.rate; T.rec = 1;
      const [sx, sy] = SLOTS[i];
      launch(S.i, BASE[S.i] + DIR[S.i] * (sx + 12), -sy + 6, ef, T.D.dmg, T.D.proj, T.D.splash, 1);
    }
  }

  function updateDrops(dt) {
    for (let i = drops.length - 1; i >= 0; i--) {
      const d = drops[i];
      if (d.delay > 0) { d.delay -= dt; continue; }
      d.t += dt;
      if (d.t < d.dur) continue;
      drops.splice(i, 1);
      for (const f of lists[1 - d.side]) if (!f.dead && Math.abs(f.x - d.x) <= d.r + f.D.r) hurt(f, d.dmg, d.side, 1);
      burst(d.x, GROUND - 4, ['#A8A29E', '#E5E7EB', '#FB923C', '#FDE68A', '@' + d.side + 'g'][d.age], 8);
      dust(d.x, GROUND, 4);
      shake(1.2);
    }
  }

  /* ───── Effektek ───── */
  // Effekt-napló: online házigazdánál minden effekt a pillanatképbe is bekerül, a vendég visszajátssza.
  let fxOn = false;
  const fxLog = [];
  const r1 = (v) => Math.round(v);
  function rc(c) { // '@0m' = 0. oldal fő színe stb. (a vendég a tükrözéskor felcseréli az oldalt)
    if (c[0] !== '@') return c;
    return SIDE[+c[1]][{ m: 'main', g: 'glow', t: 'txt' }[c[2]]];
  }
  function sparks(x, y, color, n) {
    if (fxOn) fxLog.push([1, r1(x), r1(y), color, n]);
    color = rc(color);
    for (let i = 0; i < n && parts.length < 320; i++) parts.push({ x, y, vx: rand(-90, 90), vy: rand(-120, -20), life: 0, max: rand(0.25, 0.45), color: i % 2 ? '#FFFFFF' : color, s: rand(1.5, 2.8), g: 380 });
  }
  function burst(x, y, color, n) {
    if (fxOn) fxLog.push([2, r1(x), r1(y), color, n]);
    color = rc(color);
    for (let i = 0; i < n && parts.length < 320; i++) {
      const a = rand(0, Math.PI * 2), v = rand(40, 150);
      parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 30, life: 0, max: rand(0.3, 0.6), color: i % 3 ? color : '#FFFFFF', s: rand(2, 3.5), g: 120 });
    }
  }
  function dust(x, y, n) {
    if (fxOn) fxLog.push([3, r1(x), r1(y), n]);
    for (let i = 0; i < n && parts.length < 320; i++) parts.push({ x: x + rand(-8, 8), y, vx: rand(-50, 50), vy: rand(-60, -10), life: 0, max: rand(0.3, 0.6), color: '#78716C', s: rand(2, 4), g: 150 });
  }
  function smoke(x, y, n) {
    if (fxOn) fxLog.push([4, r1(x), r1(y), n]);
    for (let i = 0; i < n && parts.length < 320; i++) parts.push({ x: x + rand(-5, 5), y: y + rand(-4, 4), vx: rand(-15, 15), vy: rand(-30, -8), life: 0, max: rand(0.5, 0.9), color: '#A1A1AA', s: rand(4, 7), g: -10 });
  }
  // owner: csak ennek az oldalnak látszik (pl. a saját arany-jutalom); -1 = mindenkinek
  function addFloat(x, y, v, color, owner = -1) {
    const txt = typeof v === 'number' ? fmt(v) : v;
    if (fxOn) fxLog.push([5, r1(x), r1(y), txt, color, owner]);
    if (owner > 0) return;   // a helyi nézet mindig a 0. oldalé
    if (floats.length > 70) floats.shift();
    floats.push({ x, y, txt, color: rc(color), t: 0 });
  }
  function fmt(v) { v = Math.round(v); return v >= 1e6 ? (v / 1e6).toFixed(1).replace('.', ',') + 'M' : v >= 10000 ? (v / 1000).toFixed(0) + 'e' : String(v); }
  let shakeA = 0;
  function shake(a) { if (fxOn) fxLog.push([6, a]); shakeA = Math.max(shakeA, a); }
  function updateFx(dt) {
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      p.life += dt;
      if (p.life >= p.max) { parts[i] = parts[parts.length - 1]; parts.pop(); continue; }
      p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt;
    }
    for (let i = floats.length - 1; i >= 0; i--) { const f = floats[i]; f.t += dt; f.y -= 28 * dt; if (f.t > 0.9) floats.splice(i, 1); }
    shakeA = Math.max(0, shakeA - dt * 14);
  }

  /* ───── Gépi ellenfél ───── */
  function aiThink(S, dt) {
    const ai = S.ai;
    ai.t -= dt;
    if (ai.t > 0) return;
    ai.t = ai.think * rand(0.8, 1.2);
    if (canEvolve(S)) { evolve(S); return; }
    const foes = lists[1 - S.i];
    if (S.spCd <= 0) {
      let near = 0;
      for (const f of foes) if (Math.abs(f.x - BASE[S.i]) < 800) near++;
      if (near >= 5 || (near >= 2 && S.fort.hp < S.fort.maxHp * 0.5) || (near >= 1 && Math.random() > ai.smart)) { useSpecial(S); return; }
    }
    const slot = turretSlot(S);
    const tc = TURRETS[S.age].cost;
    if (slot >= 0 && time > 25 && S.gold >= tc + UNITS[S.age][0].cost * 2 && Math.random() < ai.turret * 0.4) { buildTurret(S); return; }
    if (S.queue.length < 3) {
      const r = Math.random();
      let ri = r < 0.42 ? 0 : r < 0.76 ? 1 : 2;
      const ef = foes[0];
      if (ef && ef.D.role === 'heavy' && Math.random() < 0.4) ri = 2;
      if (S.gold < UNITS[S.age][ri].cost) {
        if (ri === 2 && Math.random() < 0.5) return;
        ri = S.gold >= UNITS[S.age][1].cost && Math.random() < 0.4 ? 1 : 0;
      }
      enqueue(S, ri);
    }
  }

  /* ───── Fő szimuláció ───── */
  function update(dt) {
    time += dt;
    for (const S of sides) {
      const L = lists[S.i];
      let j = 0;
      for (let i = 0; i < L.length; i++) if (!L[i].dead) L[j++] = L[i];
      L.length = j;
      const s = S.i;
      L.sort((a, b) => prog(b, s) - prog(a, s));
    }
    for (const S of sides) {
      if (winner < 0) {
        trainTick(S, dt);
        if (S.ai) aiThink(S, dt);
        S.spCd = Math.max(0, S.spCd - dt);
        S.gold += UNITS[S.age][0].cost / 12 * S.mult * dt;
      }
      if (S.fort.flash > 0) S.fort.flash -= dt;
    }
    if (winner < 0) {
      updateSide(sides[0], dt);
      updateSide(sides[1], dt);
      if (time < SIEGE_T) { turretTick(sides[0], dt); turretTick(sides[1], dt); }
      else if (!siegeOn) { siegeOn = true; if (!demo) toast('Ostromidő! A tornyok kifogytak a lőszerből.'); }
    }
    for (const u of units) if (u.dead) u.deadT += dt;
    let j = 0;
    for (let i = 0; i < units.length; i++) { const u = units[i]; if (!u.dead || u.deadT < 1.3) units[j++] = u; }
    units.length = j;
    updateProjs(dt);
    updateDrops(dt);
    updateFx(dt);
    if (winner >= 0) endT += dt;
  }
  function finish(w) {
    if (winner >= 0) return;
    winner = w;
    const f = sides[1 - w].fort;
    for (let i = 0; i < 5; i++) burst(BASE[1 - w] + rand(-40, 40), GROUND - rand(20, 140), '@' + (1 - w) + 'm', 14);
    for (let i = 0; i < 4; i++) smoke(BASE[1 - w] + rand(-40, 40), GROUND - rand(20, 120), 4);
    void f;
    shake(8);
    if (!demo && w === 0) { wins[diff] = (wins[diff] || 0) + 1; localStorage.setItem(LS + 'wins', JSON.stringify(wins)); }
  }

  /* ───── Kamera ───── */
  const cam = { x: 0, s: 1, oy: 0, top: 0, bottom: 0 };
  const mm = { x: 0, y: 0, w: 0, h: 12 };
  function layout() {
    const rect = $('safe').getBoundingClientRect();
    safe.t = rect.top; safe.l = rect.left; safe.r = W - rect.right; safe.b = H - rect.bottom;
    const playing = state !== 'menu';
    let top = safe.t, bottom = H - safe.b;
    if (playing) {
      const hb = $('hud').getBoundingClientRect();
      mm.x = safe.l + 10; mm.w = W - safe.l - safe.r - 20; mm.y = hb.bottom + 7; mm.h = 12;
      const q = $('queue');
      q.style.left = mm.x + 'px'; q.style.top = (mm.y + mm.h + 6) + 'px';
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
    clampCam();
  }
  const viewW = () => W / cam.s;
  function clampCam() { cam.x = clamp(cam.x, -30, WORLD_W + 30 - viewW()); if (viewW() > WORLD_W + 60) cam.x = (WORLD_W - viewW()) / 2; }
  function resize() {
    DPR = Math.min(2, window.devicePixelRatio || 1);
    W = window.innerWidth; H = window.innerHeight;
    cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
    layout();
  }
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', () => setTimeout(resize, 250));

  /* ───── Bemenet ───── */
  const drag = { id: null, x: 0, sx: 0, sy: 0, moved: false, mm: false };
  const inMinimap = (x, y) => y >= mm.y - 10 && y <= mm.y + mm.h + 10 && x >= mm.x - 6 && x <= mm.x + mm.w + 6;
  function mmJump(x) { cam.x = (x - mm.x) / mm.w * WORLD_W - viewW() / 2; clampCam(); }
  cv.addEventListener('pointerdown', (e) => {
    if (state !== 'play') return;
    e.preventDefault();
    if (drag.id != null) return;
    drag.id = e.pointerId; drag.x = drag.sx = e.clientX; drag.sy = e.clientY; drag.moved = false;
    drag.mm = inMinimap(e.clientX, e.clientY);
    if (drag.mm) mmJump(e.clientX);
  });
  cv.addEventListener('pointermove', (e) => {
    if (e.pointerId !== drag.id) return;
    if (drag.mm) { mmJump(e.clientX); return; }
    const dx = e.clientX - drag.x;
    drag.x = e.clientX;
    if (Math.abs(e.clientX - drag.sx) + Math.abs(e.clientY - drag.sy) > 8) drag.moved = true;
    if (drag.moved) { cam.x -= dx / cam.s; clampCam(); }
  });
  const ptrUp = (e) => { if (e.pointerId === drag.id) drag.id = null; };
  cv.addEventListener('pointerup', ptrUp);
  cv.addEventListener('pointercancel', ptrUp);
  cv.addEventListener('wheel', (e) => { if (state === 'play') { cam.x += (e.deltaX || e.deltaY) / cam.s; clampCam(); } }, { passive: true });
  const keys = {};
  window.addEventListener('keydown', (e) => {
    keys[e.code] = true;
    if (e.code === 'Escape') { if (state === 'play') openPause(); else if (state === 'pause') resume(); return; }
    if (state !== 'play') return;
    const n = '123456'.indexOf(e.key);
    if (n >= 0) pressBtn(n);
  });
  window.addEventListener('keyup', (e) => { keys[e.code] = false; });

  /* ───── Gombsor ───── */
  let btns = [];
  const iconCache = {};
  function unitIcon(D) {
    const key = D.age + D.role;
    if (iconCache[key]) return iconCache[key];
    const c = document.createElement('canvas');
    c.width = c.height = 80;
    const g = c.getContext('2d');
    const sc = D.role === 'heavy' ? (D.age === 2 ? 1.2 : 1.3) : 1.55;
    g.translate(D.role === 'heavy' ? 36 : 38, 74);
    g.scale(sc, sc);
    drawUnitShape(g, D, SIDE[0], 0, 0, false, 0);
    return (iconCache[key] = c.toDataURL());
  }
  function turretIcon(a) {
    const key = 't' + a;
    if (iconCache[key]) return iconCache[key];
    const c = document.createElement('canvas');
    c.width = c.height = 80;
    const g = c.getContext('2d');
    g.translate(30, 58); g.scale(2.2, 2.2);
    g.fillStyle = '#52525B'; rr(g, -10, 0, 22, 6, 2); g.fill();
    drawTurretShape(g, a, SIDE[0], 0);
    return (iconCache[key] = c.toDataURL());
  }
  const SP_SVG = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M13 2 4 14h7l-1 8 9-12h-7z"/></svg>';
  const EVO_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20V5M5 11l7-7 7 7"/><path d="M5 20h14"/></svg>';
  function buildBar() {
    const S = sides[0];
    if (!S) return;
    const box = $('units');
    box.innerHTML = '';
    btns = [];
    const add = (cls, html, fn, label) => {
      const b = document.createElement('button');
      b.className = 'ubtn ' + cls;
      b.setAttribute('aria-label', label);
      b.innerHTML = html;
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); fn(); });
      box.appendChild(b);
      btns.push({ el: b, last: '' });
      return b;
    };
    UNITS[S.age].forEach((D, ri) => add('u', `<img alt="" src="${unitIcon(D)}"><b>${D.cost}</b>`, () => pressBtn(ri), D.name));
    const T = TURRETS[S.age];
    add('tw', `<img alt="" src="${turretIcon(S.age)}"><b>${T.cost}</b>`, () => pressBtn(3), T.name);
    add('sp', `<i class="cd"></i><span class="ico">${SP_SVG}</span><small>${AGES[S.age].spShort}</small>`, () => pressBtn(4), AGES[S.age].special);
    add('evo', `<span class="ico">${EVO_SVG}</span><small>Kor ↑</small><span class="xpbar"><s></s></span>`, () => pressBtn(5), 'Korszakváltás');
    layout();
  }
  // Ellenőrzés módosítás nélkül: hibaüzenet vagy null.
  function checkCmd(S, n) {
    if (n <= 2) {
      if (S.queue.length >= 5) return 'Megtelt a sor (5)';
      if (S.gold < UNITS[S.age][n].cost) return 'Nincs elég arany';
    } else if (n === 3) {
      if (turretSlot(S) < 0) return 'Minden helyen a legújabb torony áll';
      if (S.gold < TURRETS[S.age].cost) return 'Nincs elég arany';
    } else if (n === 4) {
      if (S.spCd > 0) return `Töltődik: ${Math.ceil(S.spCd)} mp`;
    } else if (n === 5) {
      if (S.age >= AGES.length - 1 && S.elite >= 10) return 'Elérted a legmagasabb szintet';
      if (!canEvolve(S)) return `Még ${fmt(evoTarget(S) - S.xp)} XP kell`;
    } else return 'Ismeretlen parancs';
    return null;
  }
  function applyCmd(S, n) {
    if (checkCmd(S, n)) return false;
    if (n <= 2) return enqueue(S, n);
    if (n === 3) return buildTurret(S);
    if (n === 4) return useSpecial(S);
    return evolve(S);
  }
  function pressBtn(n) {
    if (state !== 'play' && !(net && state === 'pause')) return;
    const S = sides[0];
    const err = checkCmd(S, n);
    if (err) { toast(err); return; }
    if (net) {
      // online: mindenki (a házigazda is) akcióként küldi, a házigazda szimulációja dönt
      net.room.act({ t: 'b', n });
      if (n === 4 && !net.host) toast(AGES[S.age].special + '!');
      return;
    }
    applyCmd(S, n);
  }
  let toastT = 0;
  function toast(msg) {
    const t = $('toast');
    t.textContent = msg; t.classList.add('on');
    clearTimeout(toastT);
    toastT = setTimeout(() => t.classList.remove('on'), 1400);
  }
  let hudT = 0;
  const qEls = [];
  function updateHud(dt) {
    hudT -= dt;
    if (hudT > 0) return;
    hudT = 0.1;
    const S = sides[0], E = sides[1];
    $('gold').textContent = Math.floor(S.gold);
    const next = S.elite < 10 || S.age < AGES.length - 1 ? evoTarget(S) : 0;
    $('xp').textContent = next ? `${fmt(S.xp)}/${fmt(next)}` : fmt(S.xp);
    $('age').textContent = AGES[S.age].name;
    $('hp0').style.width = (S.fort.hp / S.fort.maxHp * 100).toFixed(1) + '%';
    $('hp1').style.width = (E.fort.hp / E.fort.maxHp * 100).toFixed(1) + '%';
    if (!qEls.length) for (let i = 0; i < 5; i++) { const el = document.createElement('i'); el.innerHTML = '<s></s>'; $('queue').appendChild(el); qEls.push(el); }
    for (let i = 0; i < 5; i++) {
      const D = S.queue[i], el = qEls[i];
      const cls = D ? D.role : '';
      if (el.className !== cls) { el.className = cls; el.dataset.l = D ? ROLE_L[D.role] : ''; }
      el.style.setProperty('--p', i === 0 && D ? (S.qT / D.time).toFixed(2) : 0);
    }
    if (btns.length < 6) return;
    for (let i = 0; i < 3; i++) btns[i].el.classList.toggle('poor', S.gold < UNITS[S.age][i].cost || S.queue.length >= 5);
    const slot = turretSlot(S);
    btns[3].el.classList.toggle('poor', slot < 0 || S.gold < TURRETS[S.age].cost);
    const spP = (S.spCd / SPECIAL_CD).toFixed(3);
    btns[4].el.style.setProperty('--p', spP);
    btns[4].el.classList.toggle('ready', S.spCd <= 0);
    btns[4].el.classList.toggle('poor', S.spCd > 0);
    const evoReady = canEvolve(S);
    btns[5].el.classList.toggle('ready', evoReady);
    btns[5].el.classList.toggle('poor', !evoReady);
    const prev = S.age < AGES.length - 1 ? AGES[S.age].evo : (S.spentXp || AGES[S.age].evo);
    btns[5].el.style.setProperty('--x', next ? clamp((S.xp - prev) / (next - prev), 0, 1).toFixed(3) : 1);
    const lbl = S.age < AGES.length - 1 ? 'Kor ↑' : `Elit ${S.elite + 1}`;
    if (btns[5].lbl !== lbl) { btns[5].lbl = lbl; btns[5].el.querySelector('small').textContent = lbl; }
  }

  /* ───── Rajzolás: segédek ───── */
  function rr(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y); c.lineTo(x + w - r, y); c.quadraticCurveTo(x + w, y, x + w, y + r);
    c.lineTo(x + w, y + h - r); c.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    c.lineTo(x + r, y + h); c.quadraticCurveTo(x, y + h, x, y + h - r);
    c.lineTo(x, y + r); c.quadraticCurveTo(x, y, x + r, y); c.closePath();
  }
  function line(c, x1, y1, x2, y2) { c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke(); }
  function circ(c, x, y, r) { c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill(); }

  const OUTFIT = [
    { body: '#8B5E3C', legs: '#5B3A22' },
    { body: null, legs: '#78350F' },
    { body: '#9CA3AF', legs: '#4B5563' },
    { body: null, legs: '#1F2937' },
    { body: '#64748B', legs: '#334155' },
  ];

  // Ember alak: talppont (0,0), jobbra néz. armA: a fegyveres kar szöge (0 = le, + = előre).
  function drawHuman(c, a, col, walk, flash, armA, weapon, atk) {
    const O = OUTFIT[a];
    const la = Math.sin(walk) * 0.55;
    const body = flash ? '#FFFFFF' : (O.body || col.main);
    const legs = flash ? '#FFFFFF' : O.legs;
    c.lineCap = 'round'; c.lineJoin = 'round';
    c.strokeStyle = legs; c.lineWidth = 4;
    line(c, 0, -15, Math.sin(-la) * 15, -15 + Math.cos(la) * 15);
    line(c, 0, -15, Math.sin(la) * 15, -15 + Math.cos(la) * 15);
    c.fillStyle = body;
    rr(c, -5.5, -30, 11, 17, 4.5); c.fill();
    // kor-jelölők a testen
    if (!flash) {
      if (a === 0) { c.fillStyle = col.main; c.beginPath(); c.moveTo(-5.5, -30); c.lineTo(-1, -30); c.lineTo(5.5, -20); c.lineTo(5.5, -15); c.closePath(); c.fill(); c.fillRect(-5.5, -17, 11, 3); }
      if (a === 1) { c.fillStyle = '#B45309'; c.fillRect(-5.5, -19, 11, 3); }
      if (a === 2) { c.fillStyle = col.main; rr(c, -3.5, -29, 7, 15, 2); c.fill(); c.fillStyle = col.light; c.fillRect(-0.8, -27, 1.6, 9); c.fillRect(-3, -24, 6, 1.6); }
      if (a === 3) { c.strokeStyle = '#F4F4F5'; c.lineWidth = 1.4; line(c, -5, -29, 5, -16); line(c, 5, -29, -5, -16); }
      if (a === 4) { c.fillStyle = col.main; rr(c, -4.5, -28, 9, 7, 2); c.fill(); c.strokeStyle = col.glow; c.lineWidth = 1.5; line(c, -3, -21, -3, -15); line(c, 3, -21, 3, -15); }
    }
    // fej + fejfedő
    const hy = -36;
    c.fillStyle = flash ? '#FFFFFF' : (a === 4 ? '#94A3B8' : SKIN);
    circ(c, 1, hy, 6.2);
    if (a === 4) { c.fillStyle = flash ? '#FFFFFF' : col.glow; rr(c, 1.5, hy - 2.5, 6.5, 3.6, 1.8); c.fill(); }
    else { c.fillStyle = '#18181B'; circ(c, 4, hy - 1, 1.1); }
    if (!flash) {
      if (a === 0) { c.fillStyle = '#3F2A1B'; c.beginPath(); c.arc(0, hy - 1.5, 6.4, Math.PI * 0.95, Math.PI * 1.9); c.lineTo(-6, hy + 2); c.fill(); c.fillStyle = col.main; c.fillRect(-5.5, hy - 4, 12, 2.2); }
      if (a === 1) { c.fillStyle = '#B45309'; c.beginPath(); c.arc(1, hy - 0.5, 6.8, Math.PI, 0); c.fill(); c.fillRect(-6, hy - 1, 3, 6); c.fillStyle = col.main; c.beginPath(); c.moveTo(-6, hy - 6); c.quadraticCurveTo(1, hy - 15, 8, hy - 6); c.lineTo(5, hy - 6); c.quadraticCurveTo(1, hy - 11, -3, hy - 5); c.fill(); }
      if (a === 2) { c.fillStyle = '#6B7280'; c.beginPath(); c.arc(1, hy, 6.9, Math.PI * 0.85, Math.PI * 2.15); c.fill(); c.fillStyle = '#111827'; c.fillRect(2, hy - 1.5, 6, 1.6); }
      if (a === 3) { c.fillStyle = '#111827'; c.fillRect(-4.5, hy - 14, 10, 9); c.fillRect(-5.5, hy - 6, 12, 2); c.fillStyle = col.main; c.fillRect(-1, hy - 18, 3, 5); }
      if (a === 4) { c.strokeStyle = '#4B5563'; c.lineWidth = 1.5; line(c, -3, hy - 6, -5, hy - 11); c.fillStyle = col.glow; circ(c, -5, hy - 11, 1.4); }
    }
    // kar + fegyver
    const sx = 1, sy = -27, al = 12;
    const hx = sx + Math.sin(armA) * al, hyy = sy + Math.cos(armA) * al;
    c.strokeStyle = flash ? '#FFFFFF' : (a === 4 ? '#94A3B8' : a === 2 ? '#6B7280' : SKIN);
    c.lineWidth = 3.4;
    line(c, sx, sy, hx, hyy);
    c.save(); c.translate(hx, hyy); c.rotate(-armA);
    weapon(c, atk);
    c.restore();
  }

  function shieldRound(c, col) { c.fillStyle = col.dark; circ(c, -1, -22, 6.2); c.fillStyle = col.main; circ(c, -1, -22, 4.2); c.fillStyle = '#FDE68A'; circ(c, -1, -22, 1.4); }

  // Egység rajzolása a talppontban, jobbra nézve.
  function drawUnitShape(c, D, col, walk, atk, flash, t) {
    const a = D.age;
    const swingA = (rest, from, to) => (atk > 0 ? from + Math.min(1, atk * 1.6) * (to - from) : rest);
    if (D.role === 'melee') {
      if (a === 1) shieldRound(c, col);
      if (a === 2) { c.fillStyle = col.dark; c.beginPath(); c.moveTo(-6, -30); c.lineTo(4, -30); c.lineTo(3, -18); c.lineTo(-1, -12); c.lineTo(-5, -18); c.closePath(); c.fill(); c.fillStyle = col.main; c.fillRect(-2.5, -28, 3, 12); }
      const arm = a === 3 ? (atk > 0 ? 1.45 : 1.25) : swingA(0.55, -2.3, 1.1);
      drawHuman(c, a, col, walk, flash, arm, (g) => {
        g.lineCap = 'round';
        if (a === 0) { g.fillStyle = '#7C4A23'; g.beginPath(); g.moveTo(-1.6, -2); g.lineTo(1.6, -2); g.lineTo(4, 16); g.quadraticCurveTo(0, 20, -4, 16); g.closePath(); g.fill(); }
        if (a === 1) { g.strokeStyle = '#E5E7EB'; g.lineWidth = 2.6; line(g, 0, 0, 0, 13); g.strokeStyle = '#B45309'; g.lineWidth = 2.2; line(g, -3, 1, 3, 1); }
        if (a === 2) { g.strokeStyle = '#F4F4F5'; g.lineWidth = 2.4; line(g, 0, 0, 0, 19); g.strokeStyle = '#A16207'; g.lineWidth = 2.4; line(g, -4, 1.5, 4, 1.5); }
        if (a === 3) { const th = atk > 0 ? Math.sin(atk * Math.PI) * 7 : 0; g.strokeStyle = '#78350F'; g.lineWidth = 3; line(g, 0, -10 + th, 0, 14 + th); g.strokeStyle = '#D4D4D8'; g.lineWidth = 1.4; line(g, 0, 14 + th, 0, 23 + th); }
        if (a === 4) { g.strokeStyle = '#4B5563'; g.lineWidth = 3; line(g, 0, -2, 0, 3); g.strokeStyle = col.glow; g.lineWidth = 3; g.globalAlpha = 0.5; line(g, 0, 3, 0, 22); g.globalAlpha = 1; g.strokeStyle = '#FFFFFF'; g.lineWidth = 1.2; line(g, 0, 3, 0, 21); }
      }, atk);
    } else if (D.role === 'ranged') {
      let arm = 1.5;
      if (a === 0) arm = atk > 0 ? -2.5 + atk * 4 : 0.4;
      if (a === 1) arm = atk > 0 ? -2.6 + Math.min(1, atk * 1.5) * 3.6 : -2.6;
      drawHuman(c, a, col, walk, flash, arm, (g) => {
        g.lineCap = 'round';
        if (a === 0) { g.strokeStyle = '#A8A29E'; g.lineWidth = 1; line(g, 0, 0, 0, 8); if (!(atk > 0.6)) { g.fillStyle = '#78716C'; circ(g, 0, 9, 2.2); } }
        if (a === 1) { if (!(atk > 0.55)) { g.strokeStyle = '#92400E'; g.lineWidth = 1.8; line(g, 0, -12, 0, 12); g.fillStyle = '#D4D4D8'; g.beginPath(); g.moveTo(-2, 11); g.lineTo(0, 16); g.lineTo(2, 11); g.fill(); } }
        if (a === 2) { g.strokeStyle = '#78350F'; g.lineWidth = 2.6; line(g, 0, -3, 0, 12); g.strokeStyle = '#52525B'; g.lineWidth = 1.8; g.beginPath(); g.arc(-5, 10, 7, -0.9, 0.9); g.stroke(); }
        if (a === 3) { g.strokeStyle = '#78350F'; g.lineWidth = 3; line(g, 0, -8, 0, 8); g.strokeStyle = '#3F3F46'; g.lineWidth = 1.8; line(g, 0, 8, 0, 20); if (atk > 0 && atk < 0.5) { g.fillStyle = '#FDE68A'; circ(g, 0, 22, 2.5); } }
        if (a === 4) { g.fillStyle = '#4B5563'; rr(g, -2.5, -6, 5, 22, 2); g.fill(); g.fillStyle = col.glow; g.fillRect(-1, 2, 2, 12); if (atk > 0 && atk < 0.5) { g.globalAlpha = 0.6; circ(g, 0, 18, 3.5); g.globalAlpha = 1; } }
      }, atk);
    } else {
      drawHeavy(c, a, col, walk, atk, flash, t);
    }
  }

  function drawHeavy(c, a, col, walk, atk, flash, t) {
    const fl = (v) => (flash ? '#FFFFFF' : v);
    c.lineCap = 'round'; c.lineJoin = 'round';
    if (a === 0) { // sziklagörgető: nagy alak tol egy követ
      c.save(); c.translate(-6, 0); c.scale(1.25, 1.25);
      const la = Math.sin(walk) * 0.5;
      c.strokeStyle = fl('#5B3A22'); c.lineWidth = 4.5;
      line(c, 0, -15, Math.sin(-la) * 15 - 2, -15 + Math.cos(la) * 15); line(c, 0, -15, Math.sin(la) * 15 - 2, -15 + Math.cos(la) * 15);
      c.fillStyle = fl('#8B5E3C'); c.save(); c.translate(0, -15); c.rotate(0.35); rr(c, -6, -17, 13, 18, 5); c.fill(); c.restore();
      c.fillStyle = fl(col.main); c.fillRect(-4, -18, 11, 3);
      c.fillStyle = fl(SKIN); circ(c, 7, -34, 6.5);
      c.fillStyle = '#3F2A1B'; c.beginPath(); c.arc(6, -35.5, 6.6, Math.PI * 0.95, Math.PI * 1.9); c.fill();
      c.strokeStyle = fl(SKIN); c.lineWidth = 4; line(c, 6, -26, 15, -20);
      c.restore();
      const push = atk > 0 ? Math.sin(atk * Math.PI) * 6 : 0;
      c.save(); c.translate(17 + push, -13); c.rotate(walk * 0.25);
      c.fillStyle = fl('#78716C'); circ(c, 0, 0, 13);
      c.strokeStyle = '#57534E'; c.lineWidth = 1.6; line(c, -6, -4, 2, 1); line(c, 2, 1, 4, 8); line(c, 5, -8, 8, -3);
      c.restore();
    } else if (a === 1) { // teknőspajzs
      const la = Math.sin(walk) * 0.5;
      c.strokeStyle = fl('#78350F'); c.lineWidth = 3.4;
      for (const ox of [-12, 0, 12]) { line(c, ox, -10, ox + Math.sin(la) * 8, 0); line(c, ox, -10, ox - Math.sin(la) * 8, 0); }
      const th = atk > 0 ? Math.sin(atk * Math.PI) * 8 : 0;
      c.strokeStyle = '#92400E'; c.lineWidth = 1.8; line(c, 6, -20, 26 + th, -20); line(c, 6, -30, 24 + th, -30);
      c.fillStyle = '#D4D4D8'; for (const yy of [-20, -30]) { c.beginPath(); c.moveTo(26 + th - (yy === -30 ? 2 : 0), yy - 2); c.lineTo(30 + th - (yy === -30 ? 2 : 0), yy); c.lineTo(26 + th - (yy === -30 ? 2 : 0), yy + 2); c.fill(); }
      c.fillStyle = fl(col.dark); rr(c, -19, -40, 38, 30, 6); c.fill();
      c.fillStyle = fl(col.main);
      for (let i = 0; i < 3; i++) { rr(c, -17 + i * 12, -38, 10, 26, 3); c.fill(); }
      c.fillStyle = '#FDE68A'; for (let i = 0; i < 3; i++) circ(c, -12 + i * 12, -25, 1.6);
    } else if (a === 2) { // faltörő kos
      const ram = atk > 0 ? Math.sin(atk * Math.PI) * 10 : 0;
      c.strokeStyle = '#3F2A1B'; c.lineWidth = 6; line(c, -20, -18, 24 + ram, -18);
      c.fillStyle = '#4B5563'; rr(c, 22 + ram, -23, 8, 10, 3); c.fill();
      c.fillStyle = fl('#7C4A23'); rr(c, -24, -26, 42, 14, 3); c.fill();
      c.fillStyle = fl(col.main); c.beginPath(); c.moveTo(-28, -24); c.lineTo(-14, -42); c.lineTo(8, -42); c.lineTo(22, -24); c.closePath(); c.fill();
      c.strokeStyle = fl(col.dark); c.lineWidth = 1.5; line(c, -20, -30, 16, -30); line(c, -16, -36, 12, -36);
      for (const wx of [-14, 10]) {
        c.fillStyle = '#3F2A1B'; circ(c, wx, -7, 7);
        c.strokeStyle = '#A8A29E'; c.lineWidth = 1.2;
        const r = walk * 0.6; line(c, wx + Math.cos(r) * 6, -7 + Math.sin(r) * 6, wx - Math.cos(r) * 6, -7 - Math.sin(r) * 6);
        line(c, wx + Math.cos(r + 1.57) * 6, -7 + Math.sin(r + 1.57) * 6, wx - Math.cos(r + 1.57) * 6, -7 - Math.sin(r + 1.57) * 6);
      }
    } else if (a === 3) { // tábori ágyú + tüzér
      const rec = atk > 0 ? Math.sin(Math.min(1, atk * 2) * Math.PI) * -4 : 0;
      c.save(); c.translate(-20, 0); c.scale(0.85, 0.85);
      drawHuman(c, 3, col, walk, flash, 1.2, () => {}, 0);
      c.restore();
      c.save(); c.translate(rec, 0);
      c.fillStyle = fl('#78350F'); c.beginPath(); c.moveTo(-14, -6); c.lineTo(6, -14); c.lineTo(8, -10); c.lineTo(-12, -2); c.fill();
      c.save(); c.translate(4, -16); c.rotate(-0.2);
      c.fillStyle = fl('#27272A'); rr(c, -10, -5, 30, 10, 4); c.fill();
      c.fillStyle = fl(col.main); c.fillRect(-4, -5, 3, 10); c.fillRect(12, -5, 2.5, 10);
      c.restore();
      c.fillStyle = '#57534E'; circ(c, 2, -9, 9);
      c.fillStyle = '#292524'; circ(c, 2, -9, 3);
      c.restore();
    } else { // lépegető robot
      const la = Math.sin(walk) * 0.45;
      c.strokeStyle = fl('#64748B'); c.lineWidth = 5;
      for (const s of [1, -1]) {
        const kx = 2 + Math.sin(la * s) * 10, ky = -14;
        line(c, 0, -26, kx + 4, ky); line(c, kx + 4, ky, Math.sin(la * s) * 12 - 2, 0);
      }
      c.fillStyle = fl('#94A3B8'); rr(c, -16, -50, 30, 26, 7); c.fill();
      c.fillStyle = fl(col.glow); rr(c, 2, -45, 10, 8, 3); c.fill();
      c.fillStyle = fl(col.main); c.fillRect(-14, -30, 26, 3);
      c.fillStyle = fl('#1F2937'); rr(c, 6, -34, 22, 7, 3); c.fill();
      if (atk > 0 && atk < 0.5) { c.fillStyle = col.glow; c.globalAlpha = 0.7; circ(c, 30, -30, 5); c.globalAlpha = 1; }
      c.strokeStyle = '#6B7280'; c.lineWidth = 1.5; line(c, -10, -50, -12, -58); c.fillStyle = col.glow; circ(c, -12, -58, 1.8);
    }
    void t;
  }

  function drawTurretShape(c, a, col, rec) {
    const back = -rec * 3;
    c.lineCap = 'round'; c.lineJoin = 'round';
    if (a === 0) { c.fillStyle = '#7C4A23'; c.fillRect(-6, -6, 12, 6); c.strokeStyle = '#5B3A22'; c.lineWidth = 2.4; line(c, 0, -5, 10 - rec * 8, -16 + rec * 6); c.fillStyle = '#78716C'; circ(c, 11 - rec * 8, -17 + rec * 6, 3); }
    if (a === 1) { c.fillStyle = '#92400E'; c.fillRect(-5, -5, 10, 5); c.save(); c.translate(back, -8); c.strokeStyle = '#78350F'; c.lineWidth = 2.4; line(c, -6, 0, 12, 0); c.strokeStyle = '#A16207'; c.lineWidth = 1.6; c.beginPath(); c.arc(8, 0, 7, -1.4, 1.4); c.stroke(); c.restore(); }
    if (a === 2) { c.fillStyle = '#6B7280'; c.fillRect(-7, -6, 14, 6); c.strokeStyle = '#78350F'; c.lineWidth = 2.6; line(c, -2, -6, -10 + rec * 16, -16 - rec * 2); c.fillStyle = '#F97316'; circ(c, -10 + rec * 16, -17 - rec * 2, 2.8); }
    if (a === 3) { c.fillStyle = '#44403C'; c.fillRect(-6, -6, 12, 6); c.save(); c.translate(back, -9); c.rotate(-0.12); c.fillStyle = '#18181B'; rr(c, -6, -3.5, 20, 7, 3); c.fill(); c.fillStyle = col.main; c.fillRect(-2, -3.5, 2, 7); c.restore(); }
    if (a === 4) { c.fillStyle = '#374151'; rr(c, -7, -8, 14, 8, 3); c.fill(); c.save(); c.translate(back, -11); c.fillStyle = '#4B5563'; rr(c, -4, -3, 18, 6, 3); c.fill(); c.fillStyle = col.glow; c.fillRect(2, -1, 10, 2); c.restore(); c.fillStyle = col.glow; circ(c, 0, -10, 2.4); }
  }

  /* ───── Erődök ───── */
  const FORT_PAL = [
    { wall: '#7C5A3A', dark: '#5B3A22', roof: '#A16207', light: '#9C7A55' },
    { wall: '#C2A878', dark: '#9C8457', roof: '#B45309', light: '#DCC9A0' },
    { wall: '#6B7280', dark: '#4B5563', roof: '#374151', light: '#9CA3AF' },
    { wall: '#8B4A3A', dark: '#5F2E22', roof: '#3F3F46', light: '#A86553' },
    { wall: '#334155', dark: '#1E293B', roof: '#0F172A', light: '#475569' },
  ];
  function drawFort(S) {
    const a = S.age, P = FORT_PAL[a], col = SIDE[S.i], f = S.fort;
    const shakeX = f.flash > 0 ? rand(-1.2, 1.2) : 0;
    ctx.save();
    ctx.translate(BASE[S.i] + shakeX, GROUND + 6);
    ctx.scale(DIR[S.i], 1);
    const fl = f.flash > 0;
    // hátsó épület
    ctx.fillStyle = fl ? '#FFFFFF' : P.dark;
    if (a === 4) { rr(ctx, -64, -98, 56, 98, 10); ctx.fill(); }
    else { ctx.fillRect(-62, -86, 54, 86); }
    // fő torony
    ctx.fillStyle = fl ? '#FFFFFF' : P.wall;
    if (a === 4) { rr(ctx, -26, -150, 52, 150, 12); ctx.fill(); }
    else ctx.fillRect(-24, -146, 48, 146);
    // elülső fal
    ctx.fillRect(-40, -54, 92, 54);
    // részletek koronként
    ctx.fillStyle = P.light;
    if (a === 0) {
      ctx.strokeStyle = P.dark; ctx.lineWidth = 1.5;
      for (let x = -22; x < 24; x += 8) line(ctx, x, -146, x, 0);
      ctx.fillStyle = P.wall;
      for (let x = -40; x < 54; x += 9) { ctx.beginPath(); ctx.moveTo(x, -54); ctx.lineTo(x + 4.5, -64); ctx.lineTo(x + 9, -54); ctx.fill(); }
      ctx.fillStyle = P.roof; ctx.beginPath(); ctx.moveTo(-32, -146); ctx.lineTo(0, -176); ctx.lineTo(32, -146); ctx.fill();
      ctx.beginPath(); ctx.moveTo(-68, -86); ctx.lineTo(-35, -110); ctx.lineTo(-2, -86); ctx.fill();
    } else if (a === 1) {
      for (let x = -36; x < 50; x += 14) ctx.fillRect(x, -50, 5, 50);
      ctx.fillRect(-28, -150, 56, 6); ctx.fillRect(-44, -58, 100, 6);
      ctx.fillStyle = P.roof; ctx.beginPath(); ctx.moveTo(-30, -150); ctx.lineTo(0, -172); ctx.lineTo(30, -150); ctx.fill();
    } else if (a === 2 || a === 3) {
      ctx.fillStyle = P.wall;
      for (let x = -24; x < 24; x += 12) ctx.fillRect(x, -156, 7, 10);
      for (let x = -40; x < 52; x += 12) ctx.fillRect(x, -62, 7, 8);
      ctx.strokeStyle = P.dark; ctx.lineWidth = 1;
      for (let y = -140; y < 0; y += 10) line(ctx, -24, y, 24, y);
      for (let y = -48; y < 0; y += 10) line(ctx, 24, y, 52, y);
      if (a === 3) { ctx.fillStyle = '#27272A'; ctx.fillRect(-26, -112, 52, 4); ctx.fillRect(-42, -30, 94, 4); }
    } else {
      ctx.fillStyle = col.glow; ctx.globalAlpha = 0.8;
      ctx.fillRect(-18, -140, 3, 120); ctx.fillRect(15, -140, 3, 120); ctx.fillRect(-36, -40, 86, 3);
      ctx.globalAlpha = 1;
      ctx.fillStyle = P.light; ctx.beginPath(); ctx.arc(0, -150, 22, Math.PI, 0); ctx.fill();
      ctx.fillStyle = col.glow; circ(ctx, 0, -158, 5);
    }
    // kapu
    ctx.fillStyle = '#18181B';
    ctx.beginPath(); ctx.moveTo(30, 0); ctx.lineTo(30, -24); ctx.arc(38, -24, 8, Math.PI, 0); ctx.lineTo(46, 0); ctx.fill();
    // zászló
    const tm = performance.now() / 1000;
    ctx.strokeStyle = '#D4D4D8'; ctx.lineWidth = 2;
    const fy = a === 0 ? -176 : a === 4 ? -172 : -160;
    line(ctx, -8, fy, -8, fy - 26);
    ctx.fillStyle = col.main;
    ctx.beginPath(); ctx.moveTo(-8, fy - 26); ctx.quadraticCurveTo(4, fy - 24 + Math.sin(tm * 3) * 3, 16, fy - 20); ctx.lineTo(-8, fy - 12); ctx.fill();
    // toronyhelyek
    for (let i = 0; i < 3; i++) {
      const [sx, sy] = SLOTS[i];
      ctx.fillStyle = '#3F3F46'; rr(ctx, sx - 11, sy, 24, 6, 2); ctx.fill();
      const T = S.turrets[i];
      if (T) { ctx.save(); ctx.translate(sx, sy); drawTurretShape(ctx, T.D.age, col, T.rec); ctx.restore(); }
      else { ctx.fillStyle = 'rgba(255,255,255,.12)'; circ(ctx, sx + 1, sy - 4, 3); }
    }
    // sérülés
    const hp = f.hp / f.maxHp;
    ctx.strokeStyle = 'rgba(10,10,14,.7)'; ctx.lineWidth = 1.6;
    if (hp < 0.66) { line(ctx, -14, -120, -6, -106); line(ctx, -6, -106, -12, -96); }
    if (hp < 0.33) { line(ctx, 10, -80, 2, -66); line(ctx, 2, -66, 8, -54); line(ctx, 40, -50, 34, -38); }
    ctx.restore();
  }

  /* ───── Háttér ───── */
  const SKY = [
    ['#1A1424', '#3B2131', '#5B3A33'],
    ['#14172A', '#2A2440', '#4A3550'],
    ['#0F1424', '#1F2A44', '#34405E'],
    ['#14141C', '#2A2530', '#45352F'],
    ['#07070F', '#151530', '#24204A'],
  ];
  const hills1 = [], hills2 = [];
  for (let x = -200; x <= WORLD_W + 400; x += 50) {
    hills1.push([x, 112 + Math.sin(x * 0.005) * 24 + Math.sin(x * 0.013 + 1) * 10]);
    hills2.push([x, 150 + Math.sin(x * 0.007 + 2) * 14 + Math.sin(x * 0.019) * 6]);
  }
  const stars = [];
  for (let i = 0; i < 60; i++) stars.push([Math.random(), Math.random() * 0.55, Math.random() * 1.2 + 0.4]);
  let skyGrad = null, skyKey = '';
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
    const pa = sides[0] ? sides[0].age : 0;
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    const key = H + ':' + pa;
    if (skyKey !== key) {
      const sk = SKY[pa];
      skyGrad = ctx.createLinearGradient(0, 0, 0, H);
      skyGrad.addColorStop(0, sk[0]); skyGrad.addColorStop(0.65, sk[1]); skyGrad.addColorStop(1, sk[2]);
      skyKey = key;
    }
    ctx.fillStyle = skyGrad; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#E4E4E7';
    for (const s of stars) { ctx.globalAlpha = 0.2 + s[2] * 0.25; ctx.fillRect(s[0] * W, s[1] * (cam.oy + 120 * cam.s), s[2], s[2]); }
    ctx.globalAlpha = 1;

    const s = cam.s, sh = shakeA ? rand(-shakeA, shakeA) : 0;
    ctx.setTransform(DPR * s, 0, 0, DPR * s, DPR * (-cam.x * s + sh), DPR * cam.oy);
    const vx0 = cam.x - 80, vx1 = cam.x + viewW() + 80;
    drawHills(hills1, 0.3, 'rgba(10,10,20,.45)');
    drawHills(hills2, 0.55, 'rgba(10,14,16,.55)');
    ctx.fillStyle = '#26332A'; ctx.fillRect(cam.x - 100, GROUND + 4, viewW() + 200, 6);
    ctx.fillStyle = '#2A231C'; ctx.fillRect(cam.x - 100, GROUND + 9, viewW() + 200, VIEW_H - GROUND + 400);
    ctx.fillStyle = '#332A20'; ctx.fillRect(cam.x - 100, GROUND + 22, viewW() + 200, 2);
    for (const S of sides) if (BASE[S.i] > vx0 - 120 && BASE[S.i] < vx1 + 120) drawFort(S);
    // egységek
    const vis = [];
    for (const u of units) if (u.x > vx0 && u.x < vx1) vis.push(u);
    vis.sort((a, b) => (a.dead === b.dead ? a.y - b.y : a.dead ? -1 : 1));
    for (const u of vis) drawUnit(u);
    // lövedékek
    ctx.lineCap = 'round';
    for (const p of projs) {
      const k = Math.min(1, p.t / p.dur);
      const [x, y] = projPos(p, k);
      if (x < vx0 || x > vx1) continue;
      drawProj(p, x, y, k);
    }
    for (const d of drops) {
      if (d.delay > 0 || d.x < vx0 || d.x > vx1) continue;
      const k = d.t / d.dur;
      const y = GROUND - 260 * (1 - k);
      drawDrop(d, d.x - 60 * (1 - k) * DIR[d.side], y);
    }
    for (const p of parts) { ctx.globalAlpha = Math.max(0, 1 - p.life / p.max); ctx.fillStyle = p.color; ctx.fillRect(p.x - p.s / 2, p.y - p.s / 2, p.s, p.s); }
    ctx.globalAlpha = 1;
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
    if (state !== 'menu') drawMinimap();
  }

  function drawUnit(u) {
    const col = SIDE[u.side];
    const fy = GROUND + u.y;
    const d = DIR[u.side];
    ctx.save();
    ctx.translate(u.x, fy);
    ctx.fillStyle = u.side === 0 ? 'rgba(96,165,250,.45)' : 'rgba(251,146,60,.45)';
    ctx.beginPath(); ctx.ellipse(0, 1, u.D.r + 3, 3.4, 0, 0, Math.PI * 2); ctx.fill();
    let alpha = 1;
    if (u.dead) {
      alpha = Math.max(0, 1 - u.deadT / 1.3);
      if (u.D.role !== 'heavy') ctx.rotate(-d * Math.min(1, u.deadT * 4) * 1.4);
    }
    ctx.globalAlpha = alpha;
    ctx.scale(d, 1);
    const atk = u.swing > 0 ? 1 - u.swing / u.swingDur : 0;
    drawUnitShape(ctx, u.D, col, u.walk, atk, u.flash > 0, 0);
    ctx.restore();
    ctx.globalAlpha = 1;
    if (!u.dead && u.hp < u.maxHp) {
      const w = Math.max(20, u.D.r * 2), y = fy - (u.D.role === 'heavy' ? 60 : 50);
      ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(u.x - w / 2 - 1, y - 1, w + 2, 5);
      ctx.fillStyle = col.bar; ctx.fillRect(u.x - w / 2, y, w * Math.max(0, u.hp / u.maxHp), 3);
    }
  }

  function drawProj(p, x, y, k) {
    const col = SIDE[p.side];
    switch (p.kind) {
      case 'stone': ctx.fillStyle = '#A8A29E'; circ(ctx, x, y, 2.6); break;
      case 'ball': ctx.fillStyle = '#18181B'; circ(ctx, x, y, 3.6); break;
      case 'fire': ctx.fillStyle = 'rgba(249,115,22,.45)'; circ(ctx, x, y, 6); ctx.fillStyle = '#FDE68A'; circ(ctx, x, y, 2.8); break;
      case 'bullet': ctx.fillStyle = '#FDE68A'; circ(ctx, x, y, 1.6); break;
      case 'laser': {
        ctx.strokeStyle = col.glow; ctx.lineWidth = 2.4; ctx.globalAlpha = 0.85;
        line(ctx, p.x0, GROUND - p.h0, x, y); ctx.globalAlpha = 1; break;
      }
      default: {
        const [x2, y2] = projPos(p, Math.max(0, k - 0.05));
        const a = Math.atan2(y - y2, x - x2), L = p.kind === 'javelin' ? 13 : 9;
        ctx.strokeStyle = p.kind === 'javelin' ? '#92400E' : '#E5E7EB'; ctx.lineWidth = 1.6;
        line(ctx, x - Math.cos(a) * L, y - Math.sin(a) * L, x, y);
      }
    }
  }
  function drawDrop(d, x, y) {
    const col = SIDE[d.side];
    if (d.age === 0) { ctx.fillStyle = '#78716C'; circ(ctx, x, y, 6); ctx.fillStyle = '#A8A29E'; circ(ctx, x - 2, y - 2, 2); }
    else if (d.age === 1) { ctx.strokeStyle = '#E5E7EB'; ctx.lineWidth = 1.6; line(ctx, x + 6 * DIR[d.side], y - 12, x, y); }
    else if (d.age === 2) { ctx.fillStyle = 'rgba(249,115,22,.45)'; circ(ctx, x, y, 9); ctx.fillStyle = '#FDE68A'; circ(ctx, x, y, 4); }
    else if (d.age === 3) { ctx.fillStyle = '#18181B'; circ(ctx, x, y, 4.5); ctx.strokeStyle = 'rgba(161,161,170,.5)'; ctx.lineWidth = 2; line(ctx, x + 10 * DIR[d.side], y - 14, x, y); }
    else { ctx.strokeStyle = col.glow; ctx.globalAlpha = 0.7; ctx.lineWidth = 6; line(ctx, d.x, GROUND - 400, d.x, y); ctx.globalAlpha = 1; ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 2; line(ctx, d.x, GROUND - 400, d.x, y); }
  }

  function drawMinimap() {
    ctx.fillStyle = 'rgba(26,26,33,.82)';
    rr(ctx, mm.x, mm.y, mm.w, mm.h, 6); ctx.fill();
    const sx = mm.w / WORLD_W;
    ctx.fillStyle = 'rgba(255,255,255,.12)';
    const vw = Math.min(mm.w, viewW() * sx);
    rr(ctx, clamp(mm.x + cam.x * sx, mm.x, mm.x + mm.w - vw), mm.y, vw, mm.h, 6); ctx.fill();
    for (let i = 0; i < 2; i++) { ctx.fillStyle = SIDE[i].main; ctx.fillRect(mm.x + BASE[i] * sx - 3, mm.y + 1, 6, mm.h - 2); }
    for (const u of units) {
      if (u.dead) continue;
      ctx.fillStyle = u.side === 0 ? SIDE[0].light : SIDE[1].light;
      const big = u.D.role === 'heavy' ? 3 : 2;
      ctx.fillRect(mm.x + u.x * sx - 1, mm.y + mm.h / 2 - big / 2, big, big);
    }
  }

  /* ───── Online 1v1 ─────
     A házigazda (0. oldal) futtatja a teljes szimulációt. A vendég csak parancsokat küld (room.act),
     a házigazda ~12/s tömör pillanatképet küld (room.fast): egységek, oldalak adatai, effekt-napló.
     A vendég a saját erődjét bal oldalon látja: nála minden tükrözve van (x → WORLD_W - x, oldal → 1 - oldal),
     az egységpozíciókat két pillanatkép között interpolálja. */
  const NET_NS = 'erodharc-k4w8/v1';
  const SNAP_MS = 80;
  const INTERP = 0.18;
  const GUEST_AI = { think: 1.15, turret: 0.5, smart: 0.8 };

  function mkNet(room, host) {
    return { room, host, guest: null, names: ['', ''], round: 0, sendT: 0, saveT: 0, offT: 0, aiTook: false, endSent: false,
      snaps: [], off: null, lastT: -1, pend: [], gu: new Map(), lastAge: 0, lastElite: 0, lastSiege: 0, endAt: 0, bytes: 0, nSnap: 0, maxB: 0, t0: performance.now() };
  }
  const mir = (x) => WORLD_W - x;
  const swc = (c) => (typeof c === 'string' && c[0] === '@' ? '@' + (1 - +c[1]) + c[2] : c);
  const shortName = (n) => (n.length > 8 ? n.slice(0, 7) + '…' : n);

  function setNames() {
    const t0 = $('tag0'), t1 = $('tag1');
    if (!net) { t0.textContent = 'Te'; t1.textContent = 'Gép'; t0.classList.remove('nm'); t1.classList.remove('nm'); return; }
    const me = net.host ? 0 : 1, op = 1 - me;
    t0.textContent = shortName(net.names[me] || 'Te');
    t1.textContent = shortName(net.names[op] || 'Ellenfél') + (net.host && net.aiTook ? ' (gép)' : '');
    t0.classList.add('nm'); t1.classList.add('nm');
  }
  function refreshNames() {
    if (!net) return;
    const r = net.room, h = r.players.find((p) => p.host), g = r.players.find((p) => p.pid === net.guest) || r.players.find((p) => !p.host);
    if (h) net.names[0] = h.name;
    if (g) { net.names[1] = g.name; if (net.host && !net.guest) net.guest = g.pid; }
    setNames();
  }

  function enterOnlineUi() {
    state = 'play';
    only(null);
    showHud(true);
    cam.x = 0; clampCam();
    lastT = performance.now();
    setNames();
  }

  // ── Házigazda ──
  function hostStart(room, saved) {
    net = mkNet(room, true);
    const g = room.players.find((p) => !p.host);
    net.guest = (room.cfg && room.cfg.g) || (g && g.pid) || null;
    refreshNames();
    fxOn = false;
    if (saved) restoreEngine(saved); else startGame(1, { online: true });
    fxOn = true; fxLog.length = 0;
    enterOnlineUi();
    publishPhase();
    saveEngine();
  }
  function publishPhase() {
    net.room.setState({ ph: winner >= 0 ? 'end' : 'play', w: winner, round: net.round, names: net.names });
  }
  function hostAction(pid, a) {
    if (!net || !net.host || !a || a.t !== 'b') return;
    const side = pid === net.room.me ? 0 : pid === net.guest ? 1 : -1;
    const n = a.n | 0;
    if (side < 0 || winner >= 0 || n < 0 || n > 5) return;   // idegen játékos / vége / érvénytelen
    applyCmd(sides[side], n);
  }
  function hostSnap() {
    const U = [];
    for (const u of units) {
      const sq = u.swing > 0 ? Math.max(1, Math.round((1 - u.swing / u.swingDur) * 10)) : 0;
      U.push(u.id, u.side, u.D.code, Math.round(u.x), Math.max(0, Math.round(u.hp / u.maxHp * 100)), sq | (u.flash > 0 ? 16 : 0) | (u.dead ? 32 : 0));
    }
    const S = sides.map((X) => [X.gold | 0, X.xp | 0, X.age, X.elite, X.spentXp || 0, Math.ceil(X.fort.hp), X.fort.maxHp, Math.ceil(X.spCd * 10), Math.round(X.qT * 100),
      X.queue.map((D) => D.code), X.turrets.map((T) => (T ? T.D.age : -1)), X.turrets.map((T) => (T ? Math.round(T.rec * 9) : 0)), X.stats.kills]);
    let F = fxLog.splice(0, fxLog.length);
    if (F.length > 80) F = F.filter((e) => e[0] >= 5).slice(-80);   // túl sok effektnél a részecskék maradnak ki
    const o = { k: 's', t: Math.round(time * 1000) / 1000, sg: siegeOn ? 1 : 0, S, U, F };
    net.room.fast(o);
    const b = JSON.stringify(o).length;
    net.bytes += b; net.nSnap++; if (b > net.maxB) net.maxB = b;
  }
  function hostNet(dt) {
    net.sendT += dt * 1000;
    if (net.sendT >= SNAP_MS) { net.sendT = 0; hostSnap(); }
    net.saveT += dt;
    if (net.saveT > 2) { net.saveT = 0; saveEngine(); }
    if (winner >= 0 && !net.endSent) { net.endSent = true; publishPhase(); saveEngine(); }
    // a vendég kiesett: 30 mp után a gép játszik helyette, amíg vissza nem jön
    const gp = net.room.players.find((p) => p.pid === net.guest);
    if (gp && gp.online) {
      net.offT = 0;
      if (net.aiTook) { net.aiTook = false; sides[1].ai = null; setNames(); toast(`${net.names[1]} visszatért`); }
    } else if (winner < 0) {
      net.offT += dt;
      if (net.offT > 30 && !net.aiTook) { net.aiTook = true; sides[1].ai = Object.assign({ t: 1 }, GUEST_AI); setNames(); toast(`${net.names[1] || 'A vendég'} kiesett (gép játszik helyette)`); }
    }
  }
  function saveEngine() {
    if (!net || !net.host) return;
    const o = { v: 1, round: net.round, t: time, uid, sg: siegeOn, guest: net.guest, w: winner,
      S: sides.map((X) => ({ g: X.gold, x: X.xp, a: X.age, e: X.elite, sx: X.spentXp || 0, hp: X.fort.hp, mh: X.fort.maxHp, q: X.queue.map((D) => D.code), qt: X.qT,
        tw: X.turrets.map((T) => (T ? T.D.age : -1)), sp: X.spCd, k: X.stats.kills, n: X.stats.sent })),
      U: units.filter((u) => !u.dead).map((u) => [u.id, u.side, u.D.code, Math.round(u.x), Math.round(u.hp), Math.round(u.maxHp), u.dm]) };
    try { localStorage.setItem(LS + 'onl:' + net.room.code, JSON.stringify(o)); } catch (e) {}
  }
  function loadEngine(code) { try { return JSON.parse(localStorage.getItem(LS + 'onl:' + code) || 'null'); } catch (e) { return null; } }
  function restoreEngine(o) {
    startGame(1, { online: true });
    time = o.t || 0; uid = o.uid || 0; siegeOn = !!o.sg; net.round = o.round || 0;
    if (o.guest) net.guest = o.guest;
    o.S.forEach((x, i) => {
      const X = sides[i];
      Object.assign(X, { gold: x.g, xp: x.x, age: x.a, elite: x.e, spentXp: x.sx || undefined, qT: x.qt, spCd: x.sp });
      X.fort.hp = x.hp; X.fort.maxHp = x.mh;
      X.queue = x.q.map((c) => UNITS[(c / 3) | 0][c % 3]);
      X.turrets = x.tw.map((a) => (a < 0 ? null : { D: TURRETS[a], cd: 0.5, rec: 0 }));
      X.stats.kills = x.k; X.stats.sent = x.n;
    });
    for (const [id, side, c, x, hp, mh, dm] of o.U) {
      const u = spawn(sides[side], UNITS[(c / 3) | 0][c % 3]);
      Object.assign(u, { id, x, hp, maxHp: mh, dm: dm || 1 });
    }
    buildBar();
  }
  function rematch() {
    if (!net || !net.host) return;
    net.round++; net.endSent = false; net.aiTook = false; net.offT = 0;
    fxOn = false; startGame(1, { online: true }); fxOn = true; fxLog.length = 0;
    enterOnlineUi();
    publishPhase(); saveEngine();
  }

  // ── Vendég ──
  function guestReset() {
    fxOn = false;
    startGame(1, { online: true });
    sides[1].ai = null;
    net.snaps = []; net.pend = []; net.gu = new Map(); net.off = null; net.lastT = -1; net.endAt = 0; net.lastAge = 0; net.lastElite = 0; net.lastSiege = 0;
  }
  function guestStart(room) {
    net = mkNet(room, false);
    refreshNames();
    guestReset();
    enterOnlineUi();
    if (room._state) onState(room._state);
  }
  function guestSnap(d) {
    const L = performance.now() / 1000, sample = L - d.t;
    if (net.off == null || d.t < net.lastT - 0.5) { net.snaps = []; net.pend = []; net.off = sample; }
    else if (sample < net.off) net.off = sample;
    else net.off += (sample - net.off) * 0.02;
    if (d.t <= net.lastT) return;          // régi / dupla
    net.lastT = d.t;
    net.bytes += 1; net.nSnap++;
    const m = new Map(), U = d.U;
    for (let i = 0; i + 5 < U.length; i += 6) m.set(U[i], [1 - U[i + 1], U[i + 2], mir(U[i + 3]), U[i + 4], U[i + 5]]);
    net.snaps.push({ t: d.t, m });
    if (net.snaps.length > 10) net.snaps.shift();
    d.S.forEach((x, hi) => {
      const X = sides[1 - hi];
      X.gold = x[0]; X.xp = x[1]; X.age = x[2]; X.elite = x[3]; X.spentXp = x[4] || undefined;
      X.fort.hp = x[5]; X.fort.maxHp = x[6]; X.spCd = x[7] / 10; X.qT = x[8] / 100;
      X.queue = x[9].map((c) => UNITS[(c / 3) | 0][c % 3]);
      X.turrets = x[10].map((a, j) => (a < 0 ? null : { D: TURRETS[a], rec: x[11][j] / 9, cd: 0 }));
      X.stats.kills = x[12];
    });
    const me = sides[0];
    if (me.age !== net.lastAge) { if (me.age > net.lastAge) toast(`Új kor: ${AGES[me.age].name}!`); net.lastAge = me.age; buildBar(); }
    if (me.elite > net.lastElite) { toast(`Elit kiképzés ${me.elite}. szint: +${me.elite * 12}% erő`); net.lastElite = me.elite; }
    if (d.sg && !net.lastSiege) { net.lastSiege = 1; toast('Ostromidő! A tornyok kifogytak a lőszerből.'); }
    if (d.F && d.F.length) net.pend.push({ t: d.t - SNAP_MS / 1000, e: d.F });
  }
  function playFx(e) {
    switch (e[0]) {
      case 1: sparks(mir(e[1]), e[2], swc(e[3]), e[4]); break;
      case 2: burst(mir(e[1]), e[2], swc(e[3]), e[4]); break;
      case 3: dust(mir(e[1]), e[2], e[3]); break;
      case 4: smoke(mir(e[1]), e[2], e[3]); break;
      case 5: addFloat(mir(e[1]), e[2], e[3], swc(e[4]), e[5] < 0 ? -1 : 1 - e[5]); break;
      case 6: shake(e[1]); break;
      case 7: projs.push({ side: 1 - e[2], kind: PK[e[1]], x0: mir(e[3]), h0: e[4], x1: mir(e[5]), h1: e[6], t: 0, dur: e[7] / 1000, arc: e[8], vis: true }); break;
      case 8: drops.push({ side: 1 - e[1], age: e[2], x: mir(e[3]), delay: e[4] / 1000, t: 0, dur: e[5] / 1000, vis: true }); break;
      case 9: sides[1 - e[1]].fort.flash = 0.12; break;
    }
  }
  function guestUpdate(dt) {
    const sn = net.snaps;
    if (net.off != null && sn.length) {
      const rt = performance.now() / 1000 - net.off - INTERP;
      time = Math.max(0, rt);
      let i = sn.length - 1;
      while (i > 0 && sn[i].t > rt) i--;
      const a = sn[i], b = sn[i + 1] || null;
      const k = b ? clamp((rt - a.t) / (b.t - a.t), 0, 1) : 0;
      const cur = b || a;
      const seen = new Set();
      for (const [id, v] of cur.m) {
        const pv = b ? a.m.get(id) : null;
        const x = pv ? pv[2] + (v[2] - pv[2]) * k : v[2];
        let u = net.gu.get(id);
        if (!u) {
          u = { id, side: v[0], D: UNITS[(v[1] / 3) | 0][v[1] % 3], x, y: (id * 37) % 8, hp: 100, maxHp: 100, dead: false, deadT: 0, walk: 0, swing: 0, swingDur: 1, flash: 0, moving: false };
          net.gu.set(id, u);
          if (pv == null && b && !a.m.has(id)) u.x = x;
        }
        const dx = Math.abs(x - u.x);
        if (dx < 40) u.walk += dx * 0.14;
        u.x = x;
        const src = k < 0.5 && pv ? pv : v;
        u.hp = src[3];
        const an = src[4], sq = an & 15;
        u.swing = sq ? 1 - sq / 10 : 0;
        u.flash = an & 16 ? 0.05 : 0;
        if (an & 32) { if (!u.dead) { u.dead = true; u.deadT = 0; } } else u.dead = false;
        seen.add(id);
      }
      for (const id of net.gu.keys()) if (!seen.has(id)) net.gu.delete(id);
      units = Array.from(net.gu.values());
      for (const u of units) if (u.dead) u.deadT += dt;
      // effektek a saját idejükben
      while (net.pend.length && net.pend[0].t <= rt) { for (const e of net.pend.shift().e) playFx(e); }
    }
    for (let i = projs.length - 1; i >= 0; i--) { const p = projs[i]; p.t += dt; if (p.t >= p.dur) projs.splice(i, 1); }
    for (let i = drops.length - 1; i >= 0; i--) { const d = drops[i]; if (d.delay > 0) { d.delay -= dt; continue; } d.t += dt; if (d.t >= d.dur) drops.splice(i, 1); }
    for (const X of sides) if (X.fort.flash > 0) X.fort.flash -= dt;
    updateFx(dt);
  }

  // ── Közös ──
  function onState(st) {
    if (!net || !st) return;
    if (st.names) { net.names = st.names.slice(); setNames(); }
    if (net.host) return;
    if (st.round !== net.round) {
      net.round = st.round;
      guestReset();
      if (state === 'end') enterOnlineUi();
    }
    if (st.ph === 'end' && st.w >= 0) { if (winner < 0) { winner = 1 - st.w; net.endAt = performance.now(); } }
    else if (st.ph === 'play' && state === 'end') { winner = -1; enterOnlineUi(); }
  }
  function leaveOnline() {
    if (!net) return;
    const r = net.room;
    if (net.host) { try { localStorage.removeItem(LS + 'onl:' + r.code); } catch (e) {} }
    net = null; fxOn = false; fxLog.length = 0;
    try { r.leave(); } catch (e) {}
    Online.banner('');
    setNames();
  }
  let lobbyRoom = null;
  function onRoom(room) {
    lobbyRoom = room;
    Online.autoBanner(room);
    room.on('action', hostAction);
    room.on('fast', (pid, d) => { if (net && !net.host && net.room === room && d && d.k === 's') guestSnap(d); });
    room.on('state', (st) => { if (net && net.room === room) onState(st); });
    room.on('players', () => { if (net && net.room === room) refreshNames(); });
    room.on('start', (cfg) => {
      if (net) return;
      if (room.isHost) hostStart(room, null);
      else guestStart(room);
    });
    room.on('closed', () => {
      if (net && net.room === room && !net.host) { net = null; fxOn = false; Online.banner(''); setNames(); showMsg('A szoba bezárult', 'A házigazda kilépett, vagy a szoba megszűnt.'); }
    });
    room.on('kicked', () => { if (net && net.room === room) { net = null; showMsg('Nem sikerült belépni', 'A játék már elindult, vagy a szoba megtelt.'); } });
    // a házigazda újratöltötte az oldalt: a játék folytatódik a mentett állásból
    if (room.isHost && room.started) { hostStart(room, loadEngine(room.code)); return; }
    only('ov-online');
    Online.lobby($('onl-box'), room, {
      min: 2, title: 'Erődharc — szoba', accent: '#34D399', onText: '#022C22',
      note: () => '<p class="sub" style="margin:4px 0 0">1 a 1 ellen: mindketten a saját telefonotokon, a saját erődötök bal oldalon.</p>',
      onStart: (r) => { const g = r.players.find((p) => !p.host); r.startGame({ g: g && g.pid }); },
      onLeave: () => goMenu(),
    });
  }
  function openOnline() {
    only('ov-online');
    Online.menu($('onl-box'), { ns: NET_NS, title: 'Online játék', max: 2, accent: '#34D399', onText: '#022C22', onRoom, onBack: () => only('ov-start') });
  }
  function showMsg(title, text) {
    state = 'menu'; showHud(false); startDemo();
    $('msg-title').textContent = title; $('msg-text').textContent = text;
    only('ov-msg');
  }

  /* ───── Képernyők ───── */
  const OVS = ['ov-start', 'ov-diff', 'ov-help', 'ov-pause', 'ov-end', 'ov-online', 'ov-msg'];
  let helpBack = 'ov-start';
  function only(id) { for (const o of OVS) $(o).hidden = o !== id; }
  function showHud(on) { $('hud').hidden = !on; $('bar').hidden = !on; $('queue').hidden = !on; layout(); }
  function renderDiffs() {
    const box = $('diffs');
    box.innerHTML = '';
    DIFFS.forEach((D, i) => {
      const b = document.createElement('button');
      b.className = 'diff';
      b.innerHTML = `<span class="dot" style="background:${D.color}"></span><div><b>${D.name}</b><span>${D.desc}</span></div>${wins[i] ? `<span class="w">${wins[i]} győzelem</span>` : ''}`;
      if (i === lastDiff) b.style.boxShadow = 'inset 0 0 0 2px rgba(52,211,153,.55)';
      b.addEventListener('click', () => { lastDiff = i; localStorage.setItem(LS + 'diff', String(i)); play(i); });
      box.appendChild(b);
    });
  }
  function play(d) {
    if (net) leaveOnline();
    startGame(d);
    state = 'play';
    only(null);
    showHud(true);
    setNames();
    cam.x = 0; clampCam();
    lastT = performance.now();
  }
  function startDemo() {
    const f = fxOn; fxOn = false;
    startGame(1, { demo: true, playerAi: { think: 1.1, turret: 0.5, smart: 0.8 } });
    sides[0].mult = sides[1].mult = 1.6;
    cam.x = WORLD_W / 2 - viewW() / 2;
    fxOn = f && !!net;
  }
  function goMenu() { if (net) leaveOnline(); state = 'menu'; showHud(false); startDemo(); only('ov-start'); }
  function openPause() {
    if (state !== 'play') return;
    state = 'pause';
    const on = !!net;
    $('pause-title').textContent = on ? 'Menü' : 'Szünet';
    $('pause-sub').textContent = on ? 'Online játékban a csata közben is folytatódik.' : `Nehézség: ${DIFFS[diff].name} · ${AGES[sides[0].age].name}`;
    $('restart').hidden = on;
    $('pause-menu').textContent = on ? 'Kilépés a szobából' : 'Főmenü';
    only('ov-pause');
  }
  function resume() { state = 'play'; only(null); lastT = performance.now(); }
  function showEnd() {
    state = 'end';
    const win = winner === 0;
    $('end-title').textContent = win ? 'Győzelem!' : 'Vereség';
    if (net) {
      const op = net.names[net.host ? 1 : 0] || 'Az ellenfél';
      $('end-sub').textContent = win ? `Leromboltad ${op} erődjét!` : `${op} lerombolta az erődödet.`;
    } else $('end-sub').textContent = win ? `Leromboltad a gép erődjét (${DIFFS[diff].name}).` : 'A gép lerombolta az erődödet. Próbáld újra!';
    const m = Math.floor(time / 60), s = Math.floor(time % 60);
    $('st-time').textContent = `${m}:${String(s).padStart(2, '0')}`;
    $('st-kills').textContent = sides[0].stats.kills;
    $('st-age').textContent = `${sides[0].age + 1}/5`;
    $('end-again').hidden = $('end-menu').hidden = !!net;
    $('end-rematch').hidden = !(net && net.host);
    $('end-wait').hidden = !(net && !net.host);
    $('end-leave').hidden = !net;
    only('ov-end');
  }
  $('b-play').addEventListener('click', () => { renderDiffs(); only('ov-diff'); });
  $('b-online').addEventListener('click', openOnline);
  $('b-help').addEventListener('click', () => { helpBack = 'ov-start'; only('ov-help'); });
  $('help-close').addEventListener('click', () => only(helpBack));
  $('diff-back').addEventListener('click', () => only('ov-start'));
  $('pause').addEventListener('click', openPause);
  $('resume').addEventListener('click', resume);
  $('restart').addEventListener('click', () => play(diff));
  $('pause-help').addEventListener('click', () => { helpBack = 'ov-pause'; only('ov-help'); });
  $('pause-menu').addEventListener('click', goMenu);
  $('end-again').addEventListener('click', () => { renderDiffs(); only('ov-diff'); });
  $('end-menu').addEventListener('click', goMenu);
  $('end-rematch').addEventListener('click', rematch);
  $('end-leave').addEventListener('click', goMenu);
  $('msg-ok').addEventListener('click', goMenu);
  // „‹ Játékok”: online módban előbb kilépünk a szobából
  document.querySelectorAll('a.to-hub').forEach((a) => a.addEventListener('click', () => { if (net) leaveOnline(); else if (lobbyRoom && !lobbyRoom._closed) lobbyRoom.leave(); }));
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { if (state === 'play') openPause(); } else lastT = performance.now();
  });

  /* ───── Fő ciklus ───── */
  let lastT = performance.now();
  function frame() {
    const t = performance.now();
    let dt = Math.min(0.05, (t - lastT) / 1000);
    lastT = t;
    const live = state === 'play' || (net && state === 'pause');
    if (live || state === 'end' || state === 'menu') {
      if (state === 'play') {
        const L = keys.ArrowLeft || keys.KeyA, R = keys.ArrowRight || keys.KeyD;
        if (L || R) { cam.x += ((R ? 1 : 0) - (L ? 1 : 0)) * 700 * dt; clampCam(); }
      }
      if (net && !net.host) guestUpdate(dt); else update(dt);
      if (net && net.host) hostNet(dt);
      if (live) {
        updateHud(dt);
        if (net && !net.host) { if (net.endAt && t - net.endAt > 1300) showEnd(); }
        else if (winner >= 0 && endT > 1.5) showEnd();
      }
      if (state === 'menu' && winner >= 0 && endT > 3) startDemo();
    }
    draw();
    requestAnimationFrame(frame);
  }

  resize();
  goMenu();
  if (Online.urlCode()) openOnline();
  requestAnimationFrame(frame);

  // Tesztekhez / hibakereséshez
  window.__eh = {
    get state() { return state; }, get sides() { return sides; }, get units() { return units; }, get winner() { return winner; }, get time() { return time; },
    get cam() { return cam; }, UNITS, TURRETS, AGES,
    start(d, playerAi) { play(d); if (playerAi) sides[0].ai = Object.assign({ t: 1 }, playerAi); },
    sim(sec, step = 1 / 30) { const n = Math.ceil(sec / step); for (let i = 0; i < n && winner < 0; i++) update(step); return { winner, time, units: units.length }; },
    benchSplit(n = 200) { let a = 0, b = 0; for (let i = 0; i < n; i++) { const t0 = performance.now(); update(1 / 60); const t1 = performance.now(); draw(); a += t1 - t0; b += performance.now() - t1; } return { update: a / n, draw: b / n }; },
    bench(n = 300) { const t0 = performance.now(); for (let i = 0; i < n; i++) { update(1 / 60); draw(); } return (performance.now() - t0) / n; },
    spawn(side, age, ri, n = 1) { for (let i = 0; i < n; i++) { const u = spawn(sides[side], UNITS[age][ri]); u.x += DIR[side] * i * 4; } },
    get net() { return net; }, get projs() { return projs; }, get floats() { return floats; },
    press: pressBtn, evolve: (s) => evolve(sides[s]), buildTurret: (s) => buildTurret(sides[s]), useSpecial: (s) => useSpecial(sides[s]),
  };
})();
