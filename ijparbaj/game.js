// Íjpárbaj — körökre osztott íjász-párbaj pálcikaemberekkel, dombos tájon.
// Húzd hátra az ujjad (mint egy csúzlinál): az irány a szög, a hossz az erő. A röppálya elejét pontok mutatják.
// Ballisztikus repülés, szél. Fej = azonnali győzelem, törzs = 40, láb = 20 sebzés.
// Módok: hadjárat gép ellen (egyre erősebb és messzebb álló ellenfelek, mentéssel), gyors meccs, 2 játékos.
'use strict';

(() => {
  const TAU = Math.PI * 2;
  const GRAV = 400;           // egység/s²
  const VMAX = 860;           // teljes erőnél a kezdősebesség
  const WIND_ACC = 14;        // 1 szélegység ennyi vízszintes gyorsulás
  const PHYS_DT = 1 / 240;
  const HP_MAX = 100;
  const DMG = { head: 100, body: 40, legs: 20 };
  const ARCH = { headR: 6.5, headY: 41, neckY: 34.5, hipY: 19, shoulderY: 31.5, bodyR: 4.8, legR: 3.6, footDX: 6.5 };
  const COLORS = ['#38BDF8', '#F97316'];
  const ENEMY_NAMES = ['Tegez Tóbiás', 'Íjas Ilka', 'Húros Huba', 'Vessző Vilma', 'Céltáblás Csaba', 'Nyílzápor Nóra', 'Messzelátó Márk', 'Sasszem Sári', 'Vihar Vince', 'Holdíj Hanna', 'Ködvadász Kende', 'Mesterlövő Mira'];
  const DIFF_NAMES = ['Könnyű', 'Közepes', 'Nehéz'];

  const $ = (id) => document.getElementById(id);
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const gauss = () => { let u = 0, v = 0; while (!u) u = Math.random(); while (!v) v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * v); };
  const now = () => performance.now();
  const smooth = (t) => t * t * (3 - 2 * t);
  const store = {
    get(k, d) { try { const v = localStorage.getItem('ijp:' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('ijp:' + k, JSON.stringify(v)); } catch (e) { /* nem baj */ } },
  };

  /* ───── Geometria ───── */
  function segSegDist(p1x, p1y, p2x, p2y, q1x, q1y, q2x, q2y) {
    const d1x = p2x - p1x, d1y = p2y - p1y, d2x = q2x - q1x, d2y = q2y - q1y;
    const rx = p1x - q1x, ry = p1y - q1y;
    const a = d1x * d1x + d1y * d1y, e = d2x * d2x + d2y * d2y, f = d2x * rx + d2y * ry;
    let s, t;
    if (a < 1e-9 && e < 1e-9) return Math.hypot(rx, ry);
    if (a < 1e-9) { s = 0; t = clamp(f / e, 0, 1); }
    else {
      const c = d1x * rx + d1y * ry;
      if (e < 1e-9) { t = 0; s = clamp(-c / a, 0, 1); }
      else {
        const b = d1x * d2x + d1y * d2y, den = a * e - b * b;
        s = den > 1e-9 ? clamp((b * f - c * e) / den, 0, 1) : 0;
        t = (b * s + f) / e;
        if (t < 0) { t = 0; s = clamp(-c / a, 0, 1); } else if (t > 1) { t = 1; s = clamp((b - c) / a, 0, 1); }
      }
    }
    const cx = p1x + d1x * s - (q1x + d2x * t), cy = p1y + d1y * s - (q1y + d2y * t);
    return Math.hypot(cx, cy);
  }

  /* ───── Terep ───── */
  function makeTerrain(D, seed, hill) {
    let a = seed | 0;
    const rnd = () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
    const p = [rnd() * TAU, rnd() * TAU, rnd() * TAU, rnd() * TAU];
    const amp = [40 + rnd() * 30, 20 + rnd() * 18, 7 + rnd() * 6];
    const ridgeX = D * (0.4 + rnd() * 0.2), ridgeW = D * (0.12 + rnd() * 0.1);
    const raw = (x) => amp[0] * Math.sin(x * 0.0035 + p[0]) + amp[1] * Math.sin(x * 0.0093 + p[1]) + amp[2] * Math.sin(x * 0.031 + p[2])
      + hill * Math.exp(-Math.pow((x - ridgeX) / ridgeW, 2));
    const lift = 20 + rnd() * 50;      // a jobb oldali íjász kicsit magasabban/alacsonyabban állhat
    const tilt = (rnd() - 0.5) * lift;
    const base = (x) => raw(x) + (x / D) * tilt;
    const y0 = base(0), y1 = base(D);
    return function h(x) {
      let y = base(x);
      for (const [cx, cy] of [[0, y0], [D, y1]]) {
        const d = Math.abs(x - cx);
        if (d < 22) y = cy;
        else if (d < 70) y = lerp(cy, y, smooth((d - 22) / 48));
      }
      return y;
    };
  }

  /* ───── Állapot ───── */
  const cv = $('cv');
  const ctx = cv.getContext('2d');
  let W = 0, H = 0, DPR = 1, S = 1;
  const safe = { t: 0, r: 0, b: 0, l: 0 };
  let speed = 1;
  let paused = false;
  let G = null;
  let M = 1;                  // 1 = normál nézet, -1 = tükrözött (online vendég: a saját íjásza balra)
  const cam = { x: 0, y: 0, tx: 0, ty: 0 };
  const cfg = { diff: store.get('diff', 1), wind: store.get('wind', 1), range: store.get('range', 1) };
  let setupMode = 'quick';
  const camp = { level: store.get('level', 1), streak: store.get('streak', 0), best: store.get('best', 0) };

  function newArcher(x, y, name, color, ai, facing) {
    return { x, y, name, color, ai, facing, hp: HP_MAX, dead: false, fall: 0, fallDir: 0, aimA: facing > 0 ? 0.6 : Math.PI - 0.6, aimP: 0, stuck: [], shots: 0, hits: 0, heads: 0, flash: 0 };
  }

  // opts: { mode: 'camp'|'quick'|'2p', D, windMax, ai: {base, floor, decay}, names, hill }
  function startMatch(opts) {
    const seed = (Math.random() * 1e9) | 0;
    const h = makeTerrain(opts.D, seed, opts.hill);
    const a0 = newArcher(0, h(0), opts.names[0], COLORS[0], false, 1);
    const a1 = newArcher(opts.D, h(opts.D), opts.names[1], COLORS[1], opts.mode !== '2p', -1);
    G = {
      opts, mode: opts.mode, D: opts.D, h, archers: [a0, a1], cur: opts.starter || 0, phase: 'aim', turnNo: 0,
      wind: opts.windMax ? (Math.random() * 2 - 1) * opts.windMax * 0.6 : 0,
      arrow: null, groundArrows: [], particles: [], popups: [], timer: 0, aiPlan: null, aiShots: 0, aiBias: 0,
      drag: null, hinted: store.get('hinted', false),
    };
    if (opts.ai) G.aiBias = (Math.random() < 0.5 ? -1 : 1) * opts.ai.base * (0.6 + Math.random() * 0.5);
    const sh = G.archers[G.cur];
    cam.x = cam.tx = sh.x + (G.cur === 0 ? 1 : -1) * viewW() * 0.22;
    cam.y = cam.ty = sh.y + viewH() * 0.12;
    paused = false;
    showOverlay(null);
    $('hud').hidden = false; $('pills').hidden = false;
    $('f0').style.setProperty('--c', COLORS[0]); $('f1').style.setProperty('--c', COLORS[1]);
    $('n0').textContent = a0.name; $('n1').textContent = a1.name;
    beginTurn(true);
  }

  const viewW = () => W / S;
  const viewH = () => H / S;

  function beginTurn(first) {
    G.phase = 'aim';
    G.timer = 0;
    G.aiPlan = null;
    if (!first && G.opts.windMax) G.wind = clamp(G.wind + gauss() * G.opts.windMax * 0.35, -G.opts.windMax, G.opts.windMax);
    const a = G.archers[G.cur];
    a.aimP = 0;
    if (a.ai) G.timer = 0.55;
    else if (!G.hinted) $('hint').hidden = false;
    if (G.mode === '2p' && !first) banner(a.name + ' jön', a.color, 1100);
    renderHud();
  }

  /* ───── Íjász alkatrészek (találati zónák) ───── */
  function parts(a) {
    const x = a.x, y = a.y;
    return [
      { part: 'head', x1: x, y1: y + ARCH.headY, x2: x, y2: y + ARCH.headY, r: ARCH.headR },
      { part: 'body', x1: x, y1: y + ARCH.hipY, x2: x, y2: y + ARCH.neckY, r: ARCH.bodyR },
      { part: 'legs', x1: x, y1: y + ARCH.hipY, x2: x - ARCH.footDX, y2: y + 1, r: ARCH.legR },
      { part: 'legs', x1: x, y1: y + ARCH.hipY, x2: x + ARCH.footDX, y2: y + 1, r: ARCH.legR },
    ];
  }
  function launchPoint(a, ang) {
    return { x: a.x + Math.cos(ang) * 13, y: a.y + ARCH.shoulderY + Math.sin(ang) * 13 };
  }

  // Egy lépés: visszaadja az eseményt (null = repül tovább)
  function stepArrow(ar, dt, h, targets) {
    const ox = ar.x, oy = ar.y;
    // állandó gyorsulás → pontos képlet, így a lépésköztől független a pálya
    ar.x += ar.vx * dt + 0.5 * ar.ax * dt * dt;
    ar.y += ar.vy * dt - 0.5 * GRAV * dt * dt;
    ar.vx += ar.ax * dt;
    ar.vy -= GRAV * dt;
    ar.t += dt;
    for (const tg of targets) {
      if (tg.a.dead) continue;
      if (tg.idx === ar.owner && ar.t < 0.35) continue;
      // gyors előszűrés
      if (Math.abs(ar.x - tg.a.x) > 30 && Math.abs(ox - tg.a.x) > 30) continue;
      for (const p of tg.parts) {
        if (segSegDist(ox, oy, ar.x, ar.y, p.x1, p.y1, p.x2, p.y2) <= p.r) return { kind: 'hit', idx: tg.idx, part: p.part };
      }
    }
    const gy = h(ar.x);
    if (ar.y <= gy) {
      // pontosítás felezéssel
      let lo = 0, hi = 1;
      for (let i = 0; i < 10; i++) {
        const m = (lo + hi) / 2, mx = ox + (ar.x - ox) * m, my = oy + (ar.y - oy) * m;
        if (my <= h(mx)) hi = m; else lo = m;
      }
      ar.x = ox + (ar.x - ox) * hi; ar.y = oy + (ar.y - oy) * hi;
      return { kind: 'ground' };
    }
    if (ar.y < -2000 || ar.x < -3000 || ar.x > ar.maxX) return { kind: 'lost' };
    return null;
  }

  // Wd: „világ” = { archers, D, h } — helyi játékban G, online a házigazda motorja
  function makeArrow(Wd, shIdx, ang, power, wind) {
    const a = Wd.archers[shIdx];
    const lp = launchPoint(a, ang);
    const v = VMAX * power;
    return { x: lp.x, y: lp.y, vx: Math.cos(ang) * v, vy: Math.sin(ang) * v, ax: wind * WIND_ACC, t: 0, owner: shIdx, trail: [], maxX: Wd.D + 3000 };
  }

  /* ───── Gépi célzás ───── */
  function simulate(Wd, shIdx, ang, power, wind) {
    const ar = makeArrow(Wd, shIdx, ang, power, wind);
    const tIdx = 1 - shIdx, tA = Wd.archers[tIdx];
    const targets = [{ idx: tIdx, a: tA, parts: parts(tA) }];
    const cx = tA.x, cy = tA.y + 27;
    let minD = 1e9;
    const dir = Math.sign(tA.x - Wd.archers[shIdx].x);
    for (let i = 0; i < 1200; i++) {
      const ev = stepArrow(ar, 1 / 120, Wd.h, targets);
      const d = Math.hypot(ar.x - cx, ar.y - cy);
      if (d < minD) minD = d;
      if (ev) return { ev, x: ar.x, minD, over: (ar.x - cx) * dir };
    }
    return { ev: { kind: 'lost' }, x: ar.x, minD, over: (ar.x - cx) * dir };
  }

  function aiSolve(Wd, shIdx, wind) {
    const sh = Wd.archers[shIdx], tg = Wd.archers[1 - shIdx];
    const dir = Math.sign(tg.x - sh.x);
    let best = null, fallback = null;
    for (let deg = 22; deg <= 72; deg += 2.5) {
      const ang = dir > 0 ? deg * Math.PI / 180 : Math.PI - deg * Math.PI / 180;
      let runStart = -1, bestRun = null;
      const N = 70;
      for (let i = 0; i <= N; i++) {
        const p = 0.2 + (0.8 * i) / N;
        const r = simulate(Wd, shIdx, ang, p, wind);
        const good = r.ev.kind === 'hit' && r.ev.part === 'body';
        if (!fallback || r.minD < fallback.minD) fallback = { ang, p, minD: r.minD };
        if (good && runStart < 0) runStart = i;
        if ((!good || i === N) && runStart >= 0) {
          const end = good ? i : i - 1;
          if (!bestRun || end - runStart > bestRun.w) bestRun = { w: end - runStart, p: 0.2 + 0.8 * ((runStart + end) / 2) / N };
          runStart = -1;
        }
      }
      if (bestRun) {
        const score = bestRun.w * 2 - Math.abs(deg - 42) * 0.25;
        if (!best || score > best.score) best = { ang, p: bestRun.p, score };
      }
    }
    if (best) {
      // finomítás: a törzs-találati sáv pontos közepe
      let lo = null, hi = null;
      for (let p = best.p - 0.03; p <= best.p + 0.03; p += 0.001) {
        const r = simulate(Wd, shIdx, best.ang, p, wind);
        if (r.ev.kind === 'hit' && r.ev.part === 'body') { if (lo === null) lo = p; hi = p; }
        else if (lo !== null) break;
      }
      if (lo !== null) best.p = (lo + hi) / 2;
    }
    return best || fallback;
  }

  function aiPlanShot() {
    const sh = G.archers[G.cur];
    const ai = G.opts.ai || { base: 0.06, floor: 0.012, decay: 0.72 };
    const sol = aiSolve(G, G.cur, G.wind);
    const n = G.aiShots;
    const k = Math.pow(ai.decay, n);
    // szisztematikus hiba (bias), ami lövésről lövésre csökken + véletlen szórás
    const pErr = G.aiBias * k + gauss() * (ai.base * 0.35 * k + ai.floor);
    const aErr = gauss() * (0.02 * k + ai.floor * 0.4);
    G.aiShots++;
    G.aiPlan = { ang: sol.ang + aErr, p: clamp(sol.p + pErr, 0.15, 1), t: 0, dur: 0.85, a0: sh.aimA, p0: 0, sol };
  }

  /* ───── Lövés ───── */
  function fire(ang, power) {
    if (G.mode === 'online') { onlineFire(ang, power); return; }
    const a = G.archers[G.cur];
    a.aimA = ang; a.aimP = 0;
    a.shots++;
    G.arrow = makeArrow(G, G.cur, ang, power, G.wind);
    G.phase = 'fly';
    G.timer = 0;
    $('hint').hidden = true;
    twang(power);
  }

  function onArrowEvent(ev) {
    const ar = G.arrow;
    G.arrow = null;
    const shooter = G.archers[ar.owner];
    const ang = Math.atan2(ar.vy, ar.vx);
    if (ev.kind === 'hit') {
      const tg = G.archers[ev.idx];
      const dmg = DMG[ev.part];
      tg.hp = Math.max(0, tg.hp - dmg);
      tg.flash = 1;
      // a nyíl a testben marad (relatív koordináta, kicsit beljebb tolva)
      tg.stuck.push({ dx: ar.x + Math.cos(ang) * 6 - tg.x, dy: ar.y + Math.sin(ang) * 6 - tg.y, ang, color: shooter.color });
      if (ev.idx !== ar.owner) { shooter.hits++; if (ev.part === 'head') shooter.heads++; }
      const txt = ev.part === 'head' ? 'FEJLÖVÉS!' : '-' + dmg + (ev.part === 'legs' ? ' láb' : '');
      addPopup(txt, ar.x, ar.y + 22, ev.part === 'head' ? '#FACC15' : '#F87171', ev.part === 'head' ? 26 : 20);
      burst(ar.x, ar.y, tg.color, ev.part === 'head' ? 26 : 14);
      hitSound(ev.part === 'head');
      if (tg.hp <= 0) { tg.dead = true; tg.fallDir = Math.sign(ar.vx) || 1; }
      if (ev.idx === ar.owner) addPopup('Saját magad?!', ar.x, ar.y + 46, '#A1A1AA', 16);
    } else if (ev.kind === 'ground') {
      G.groundArrows.push({ x: ar.x + Math.cos(ang) * 7, y: ar.y + Math.sin(ang) * 7, ang, color: shooter.color });
      if (G.groundArrows.length > 40) G.groundArrows.shift();
      burst(ar.x, ar.y, '#71717A', 8);
      thud();
      const tg = G.archers[1 - ar.owner];
      const miss = Math.round(Math.abs(ar.x - tg.x) / 10);
      addPopup(miss <= 1 ? 'Hajszálon múlt!' : 'Mellé · ' + miss + ' m', ar.x, ar.y + 26, '#A1A1AA', 16);
    } else {
      addPopup('Elszállt…', clamp(ar.x, cam.x - viewW() / 2 + 60, cam.x + viewW() / 2 - 60), cam.y + viewH() * 0.2, '#A1A1AA', 16);
    }
    G.phase = 'impact';
    G.timer = 0;
    G.lastImpact = { x: ar.x, y: ar.y };
    renderHud();
  }

  function afterImpact() {
    const dead = G.archers.findIndex((a) => a.dead);
    if (dead >= 0) { G.phase = 'over'; G.timer = 0; const g = G; setTimeout(() => { if (G === g) endMatch(1 - dead); }, 1300 / speed); return; }
    G.cur = 1 - G.cur;
    G.turnNo++;
    beginTurn(false);
  }

  /* ───── Meccs vége ───── */
  function endMatch(winIdx) {
    if (!G) return;
    G.phase = 'done';
    const w = G.archers[winIdx], me = G.archers[0];
    const title = $('end-title'), sub = $('end-sub');
    $('end-next').hidden = true;
    const humanWon = winIdx === 0;
    $('end-menu').textContent = 'Főmenü';
    if (G.mode === '2p') {
      title.textContent = w.name + ' nyert!';
      sub.textContent = w.heads ? 'Fejlövéssel dőlt el.' : 'Szép párbaj volt.';
      $('end-again').textContent = 'Visszavágó';
    } else if (G.mode === 'camp') {
      if (humanWon) {
        camp.level++; camp.streak++;
        if (camp.streak > camp.best) camp.best = camp.streak;
        title.textContent = 'Győztél!';
        sub.textContent = G.archers[1].name + ' legyőzve. Sorozat: ' + camp.streak + ' · rekord: ' + camp.best;
        $('end-next').hidden = false;
        $('end-next').innerHTML = 'Következő ellenfél<small>' + camp.level + '. szint · ' + Math.round(campParams(camp.level).D / 10) + ' m</small>';
      } else {
        camp.streak = 0;
        title.textContent = 'Elestél';
        sub.textContent = G.archers[1].name + ' (' + G.opts.level + '. szint) győzött. Próbáld újra!';
      }
      store.set('level', camp.level); store.set('streak', camp.streak); store.set('best', camp.best);
      $('end-again').textContent = 'Újra';
    } else {
      title.textContent = humanWon ? 'Győztél!' : 'A gép nyert';
      sub.textContent = DIFF_NAMES[G.opts.diff] + ' szint';
      $('end-again').textContent = 'Visszavágó';
    }
    $('end-again').hidden = G.mode === 'camp' && humanWon;
    const P = G.mode === '2p' ? w : me;
    const acc = P.shots ? Math.round((P.hits / P.shots) * 100) : 0;
    $('end-stats').innerHTML =
      '<div class="stat"><small>' + (G.mode === '2p' ? 'Lövés' : 'Lövéseid') + '</small><b>' + P.shots + '</b></div>' +
      '<div class="stat"><small>Pontosság</small><b>' + acc + '%</b></div>' +
      '<div class="stat"><small>Fejlövés</small><b>' + P.heads + '</b></div>';
    showOverlay('ov-end');
    if (humanWon || G.mode === '2p') fanfare(); else sadSound();
    updateMenu();
  }

  /* ───── Módok ───── */
  function campParams(level) {
    const n = level - 1;
    return {
      D: Math.min(1500, 520 + n * 65),
      windMax: level < 3 ? 0 : Math.min(4.5, 0.8 + (level - 3) * 0.35),
      hill: Math.min(170, 20 + n * 12),
      ai: { base: Math.max(0.035, 0.1 - n * 0.006), floor: Math.max(0.0045, 0.024 - n * 0.0017), decay: Math.max(0.55, 0.78 - n * 0.02) },
    };
  }
  function enemyName(level) {
    const nm = ENEMY_NAMES[(level - 1) % ENEMY_NAMES.length];
    const round = Math.floor((level - 1) / ENEMY_NAMES.length);
    return round ? nm + ' ' + ['II', 'III', 'IV', 'V', 'VI'][Math.min(4, round - 1)] : nm;
  }
  function startCampaign() {
    const pr = campParams(camp.level);
    startMatch({ mode: 'camp', level: camp.level, D: pr.D, windMax: pr.windMax, hill: pr.hill, ai: pr.ai, names: ['Te', enemyName(camp.level)] });
    banner(camp.level + '. ellenfél: ' + enemyName(camp.level), COLORS[1], 1600);
  }
  const RANGES = [[480, 650], [700, 950], [1000, 1350]];
  const WINDS = [0, 2, 4.5];
  const QUICK_AI = [{ base: 0.1, floor: 0.022, decay: 0.8 }, { base: 0.075, floor: 0.012, decay: 0.72 }, { base: 0.05, floor: 0.006, decay: 0.62 }];
  function startQuick(diff, wind, range) {
    const r = RANGES[range];
    startMatch({ mode: 'quick', diff, D: Math.round(lerp(r[0], r[1], Math.random())), windMax: WINDS[wind], hill: 30 + Math.random() * 90, ai: QUICK_AI[diff], names: ['Te', 'Gépi ' + ['Gyuri', 'Gréta', 'Gedeon'][diff]] });
  }
  let twoStarter = 0;
  function start2p(wind, range) {
    const r = RANGES[range];
    startMatch({ mode: '2p', D: Math.round(lerp(r[0], r[1], Math.random())), windMax: WINDS[wind], hill: 30 + Math.random() * 90, names: ['1. játékos', '2. játékos'], starter: twoStarter });
    twoStarter = 1 - twoStarter;
  }
  function restart() {
    if (!G) return;
    if (G.mode === 'camp') startCampaign();
    else if (G.mode === 'quick') startQuick(G.opts.diff, cfg.wind, cfg.range);
    else start2p(cfg.wind, cfg.range);
  }

  /* ───── Bevitel ───── */
  function humanTurn() {
    if (!G || paused || G.phase !== 'aim' || overlayOpen() !== null) return false;
    if (G.mode === 'online') return onlMyTurn();
    return !G.archers[G.cur].ai;
  }
  const dragScale = () => Math.min(W, H) * 0.36;

  function dragAim(d) {
    const dx = d.sx - d.x, dy = d.sy - d.y;       // húzással ellentétes irány
    const len = Math.hypot(dx, dy);
    const power = clamp(len / dragScale(), 0, 1);
    let ang = Math.atan2(-dy, dx);
    if (M < 0) ang = Math.PI - ang;
    if (ang > Math.PI) ang -= TAU;
    return { ang, power, len };
  }

  cv.addEventListener('pointerdown', (e) => {
    if (!humanTurn() || G.drag) return;
    e.preventDefault();
    try { cv.setPointerCapture(e.pointerId); } catch (er) { /* nem baj */ }
    audio();
    G.drag = { id: e.pointerId, sx: e.clientX, sy: e.clientY, x: e.clientX, y: e.clientY };
  });
  cv.addEventListener('pointermove', (e) => {
    if (!G || !G.drag || G.drag.id !== e.pointerId) return;
    e.preventDefault();
    G.drag.x = e.clientX; G.drag.y = e.clientY;
    const a = G.archers[G.cur], r = dragAim(G.drag);
    if (r.len > 10) { a.aimA = r.ang; a.aimP = r.power; }
  });
  function endDrag(e, cancel) {
    if (!G || !G.drag || G.drag.id !== e.pointerId) return;
    const d = G.drag; G.drag = null;
    const a = G.archers[G.cur];
    if (cancel || !humanTurn()) { a.aimP = 0; return; }
    d.x = e.clientX; d.y = e.clientY;
    const r = dragAim(d);
    if (r.len < 14 || r.power < 0.08) { a.aimP = 0; return; }
    if (!G.hinted) { G.hinted = true; store.set('hinted', true); }
    fire(r.ang, r.power);
  }
  cv.addEventListener('pointerup', (e) => endDrag(e, false));
  cv.addEventListener('pointercancel', (e) => endDrag(e, true));

  /* ───── Effektek ───── */
  function addPopup(text, x, y, color, size) { G.popups.push({ text, x, y, color, size: size || 18, t: 0 }); }
  function burst(x, y, color, n) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, v = 40 + Math.random() * 120;
      G.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v + 60, t: 0, life: 0.5 + Math.random() * 0.4, color });
    }
  }
  let bannerTimer = 0;
  function banner(text, color, ms) {
    const el = $('banner');
    el.textContent = text; el.style.color = color || '#F4F4F5';
    el.hidden = false;
    clearTimeout(bannerTimer);
    bannerTimer = setTimeout(() => { el.hidden = true; }, (ms || 1200) / speed);
  }

  /* ───── Hang ───── */
  let actx = null, soundOn = store.get('sound', true);
  function audio() {
    if (!soundOn) return null;
    if (!actx) { try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return null; } }
    if (actx.state === 'suspended') actx.resume();
    return actx;
  }
  function noise(len, freq, gain, type) {
    const a = audio(); if (!a) return;
    const buf = a.createBuffer(1, Math.floor(a.sampleRate * len), a.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 2.5);
    const s = a.createBufferSource(); s.buffer = buf;
    const f = a.createBiquadFilter(); f.type = type || 'lowpass'; f.frequency.value = freq;
    const g = a.createGain(); g.gain.value = gain;
    s.connect(f); f.connect(g); g.connect(a.destination); s.start();
  }
  function tone(f0, f1, len, gain, type, delay) {
    const a = audio(); if (!a) return;
    const t = a.currentTime + (delay || 0);
    const o = a.createOscillator(), g = a.createGain();
    o.type = type || 'triangle';
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + len);
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g); g.connect(a.destination); o.start(t); o.stop(t + len + 0.02);
  }
  function twang(p) { tone(240 + p * 120, 90, 0.22, 0.22, 'sawtooth'); noise(0.12, 2500, 0.18, 'bandpass'); }
  function thud() { noise(0.12, 600, 0.5); }
  function hitSound(head) { noise(0.1, 1200, 0.5); tone(head ? 880 : 300, head ? 1320 : 150, 0.18, 0.18, 'square'); }
  function fanfare() { [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.22, 0.16, 'triangle', i * 0.11)); }
  function sadSound() { [392, 330, 262].forEach((f, i) => tone(f, f * 0.97, 0.3, 0.14, 'triangle', i * 0.16)); }

  /* ───── HUD ───── */
  function renderHud() {
    if (!G) return;
    for (let i = 0; i < 2; i++) {
      const a = G.archers[i], k = M < 0 ? 1 - i : i;      // tükrözött nézetben a kártyák is helyet cserélnek
      $('h' + k).textContent = a.hp;
      $('b' + k).style.width = (a.hp / HP_MAX) * 100 + '%';
      $('f' + k).classList.toggle('cur', i === G.cur && G.phase !== 'over' && G.phase !== 'done');
      $('f' + k).style.setProperty('--c', a.color);
      if (G.mode === 'online') $('n' + k).textContent = a.name;
    }
    const w = G.wind * M;
    if (!G.opts.windMax) $('wind').innerHTML = 'Szélcsend';
    else if (Math.abs(w) < 0.25) $('wind').innerHTML = 'Szél: 0';
    else $('wind').innerHTML = 'Szél <span class="arr">' + (w < 0 ? '◀' : '') + '</span> ' + Math.abs(w).toFixed(1).replace('.', ',') + ' <span class="arr">' + (w > 0 ? '▶' : '') + '</span>';
    $('dist').textContent = Math.round(G.D / 10) + ' m' + (G.mode === 'camp' ? ' · ' + G.opts.level + '. szint' : '');
    $('turn').hidden = G.mode !== 'online';
    if (G.mode === 'online') $('turn').innerHTML = onlTurnText();
  }

  /* ───── Képernyők ───── */
  const OVERLAYS = ['ov-start', 'ov-setup', 'ov-help', 'ov-pause', 'ov-end', 'ov-online', 'ov-msg'];
  let helpReturn = 'ov-start';
  function showOverlay(id) { for (const o of OVERLAYS) $(o).hidden = o !== id; }
  function overlayOpen() { for (const o of OVERLAYS) if (!$(o).hidden) return o; return null; }
  function setChips(group, val) { document.querySelectorAll('.chips[data-group="' + group + '"] .chip').forEach((b) => b.classList.toggle('on', b.dataset.v === String(val))); }
  // a lobbiban utólag létrejövő gombok miatt delegált kezelés
  document.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('.chip'); if (!b) return;
    const box = b.closest('.chips'); if (!box || !box.dataset.group) return;
    cfg[box.dataset.group] = +b.dataset.v;
    setChips(box.dataset.group, b.dataset.v);
    if (box.dataset.group[0] === 'o') store.set(box.dataset.group, +b.dataset.v);
  });
  function updateMenu() {
    const pr = campParams(camp.level);
    $('m-camp').innerHTML = '<span>Hadjárat</span><small>' + camp.level + '. ellenfél · ' + enemyName(camp.level) + ' · ' + Math.round(pr.D / 10) + ' m</small>';
    const parts = [];
    if (camp.streak) parts.push('Sorozat: ' + camp.streak);
    if (camp.best) parts.push('Rekord sorozat: ' + camp.best);
    $('best').textContent = parts.join(' · ');
  }
  $('m-camp').onclick = () => startCampaign();
  $('m-quick').onclick = () => { setupMode = 'quick'; $('setup-title').textContent = 'Gyors meccs'; $('diff-box').hidden = false; ['diff', 'wind', 'range'].forEach((g) => setChips(g, cfg[g])); showOverlay('ov-setup'); };
  $('m-2p').onclick = () => { setupMode = '2p'; $('setup-title').textContent = '2 játékos'; $('diff-box').hidden = true; ['wind', 'range'].forEach((g) => setChips(g, cfg[g])); showOverlay('ov-setup'); };
  $('m-help').onclick = () => { helpReturn = 'ov-start'; showOverlay('ov-help'); };
  $('m-online').onclick = () => openOnline();
  document.querySelectorAll('[data-back]').forEach((b) => { b.onclick = () => showOverlay(b.closest('#ov-help') ? helpReturn : 'ov-start'); });
  $('setup-go').onclick = () => {
    store.set('diff', cfg.diff); store.set('wind', cfg.wind); store.set('range', cfg.range);
    if (setupMode === 'quick') startQuick(cfg.diff, cfg.wind, cfg.range); else start2p(cfg.wind, cfg.range);
  };
  $('pause').onclick = () => {
    if (!G || G.phase === 'done') return;
    paused = true; if (G.drag) { G.archers[G.cur].aimP = 0; G.drag = null; }
    const onlm = G.mode === 'online';
    $('p-restart').hidden = onlm;
    $('p-menu').textContent = onlm ? 'Kilépés a szobából' : 'Főmenü';
    $('pause-sub').textContent = onlm ? 'Online szoba: ' + (room ? room.code : '') + ' — a játék közben fut tovább' : G.mode === 'camp' ? 'Hadjárat · ' + G.opts.level + '. szint' : G.mode === 'quick' ? 'Gyors meccs · ' + DIFF_NAMES[G.opts.diff] : '2 játékos';
    $('p-sound').textContent = 'Hang: ' + (soundOn ? 'be' : 'ki');
    showOverlay('ov-pause');
  };
  $('resume').onclick = () => { paused = false; showOverlay(null); };
  $('p-restart').onclick = () => restart();
  $('p-menu').onclick = () => toMenu();
  $('p-help').onclick = () => { helpReturn = 'ov-pause'; showOverlay('ov-help'); };
  $('p-sound').onclick = () => { soundOn = !soundOn; store.set('sound', soundOn); $('p-sound').textContent = 'Hang: ' + (soundOn ? 'be' : 'ki'); };
  $('end-next').onclick = () => startCampaign();
  $('end-menu').onclick = () => toMenu();
  $('end-again').onclick = () => { if (G && G.mode === 'online') { if (room && room.isHost) hostRematch(); } else restart(); };
  $('p-hub').onclick = () => { leaveRoom(); location.href = '../'; };
  $('end-hub').onclick = () => { leaveRoom(); location.href = '../'; };
  $('msg-ok').onclick = () => toMenu();
  function toMenu() {
    leaveRoom();
    G = null; paused = false; M = 1;
    $('hud').hidden = true; $('pills').hidden = true; $('hint').hidden = true; $('banner').hidden = true; $('turn').hidden = true;
    updateMenu();
    showOverlay('ov-start');
  }
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { if (G && !paused && G.phase !== 'done' && overlayOpen() === null) $('pause').click(); else if (paused) $('resume').click(); }
  });

  /* ───── Frissítés ───── */
  function update(dt) {
    if (!G) { menuCam(dt); return; }
    for (let i = G.particles.length - 1; i >= 0; i--) {
      const p = G.particles[i]; p.t += dt; p.vy -= GRAV * 0.6 * dt; p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.t > p.life) G.particles.splice(i, 1);
    }
    for (let i = G.popups.length - 1; i >= 0; i--) { G.popups[i].t += dt; if (G.popups[i].t > 1.4) G.popups.splice(i, 1); }
    for (const a of G.archers) {
      a.flash = Math.max(0, a.flash - dt * 3);
      if (a.dead) a.fall = Math.min(1, a.fall + dt * 2.2);
    }
    if (paused && G.mode !== 'online') return;
    G.timer += dt;
    const a = G.archers[G.cur];

    if (G.phase === 'aim') {
      if (G.raim) {
        // online: a másik játékos (vagy a helyette játszó gép) célzásának rövid lejátszása
        const r = G.raim;
        r.t += dt;
        const u = smooth(Math.min(1, r.t / 0.55));
        a.aimA = lerp(r.a0, r.a1, u); a.aimP = lerp(0, r.shot.power, u);
        if (r.t >= 0.7) { G.raim = null; launchReplay(r.shot); }
      } else if (a.ai) {
        if (!G.aiPlan && G.timer > 0.55) aiPlanShot();
        if (G.aiPlan) {
          const pl = G.aiPlan;
          pl.t += dt;
          const u = smooth(Math.min(1, pl.t / pl.dur));
          a.aimA = lerp(pl.a0, pl.ang, u); a.aimP = lerp(0, pl.p, u);
          if (pl.t >= pl.dur + 0.15) fire(pl.ang, pl.p);
        }
      }
      const dir = G.cur === 0 ? 1 : -1;
      cam.tx = a.x + dir * viewW() * 0.22;
      cam.ty = a.y + viewH() * 0.12;
    } else if (G.phase === 'fly') {
      // mindig egész PHYS_DT lépések: így minden telefon ugyanannyi lépésben ér célba
      G.flyAcc = (G.flyAcc || 0) + dt;
      while (G.flyAcc >= PHYS_DT && G.arrow) {
        G.flyAcc -= PHYS_DT;
        const ar = G.arrow;
        if (ar.hold) { G.flyAcc = 0; break; }
        const targets = G.archers.map((x, idx) => ({ idx, a: x, parts: parts(x) }));
        const ev = stepArrow(ar, PHYS_DT, G.h, targets);
        ar.steps = (ar.steps || 0) + 1;
        if (G.mode === 'online') {
          // a házigazda eredménye a döntő: annyi lépés után, amennyit ő számolt, oda ér, ahova ő mondta
          if (ar.res && ar.steps >= ar.res.steps) { onlineLand(ar); break; }
          if (ev) { if (ar.res) onlineLand(ar); else ar.hold = true; break; }
        } else if (ev) { onArrowEvent(ev); break; }
      }
      if (G.arrow && G.arrow.mine && !G.arrow.res && now() - onl.sentAt > 9000) onlineCancelShot();
      if (G.arrow) {
        const ar = G.arrow;
        ar.trail.push(ar.x, ar.y);
        if (ar.trail.length > 40) ar.trail.splice(0, 2);
        cam.tx = ar.x + ar.vx * 0.12;
        const groundTy = G.h(ar.x) + viewH() * 0.12;
        cam.ty = Math.max(groundTy, ar.y - viewH() * 0.15);
      }
    } else if (G.phase === 'impact') {
      if (G.lastImpact) { cam.tx = G.lastImpact.x; cam.ty = Math.max(G.h(G.lastImpact.x) + viewH() * 0.12, G.lastImpact.y - viewH() * 0.15); }
      if (G.timer > 1.0) { if (G.mode === 'online') onlineAfterImpact(); else afterImpact(); }
    } else if (G.phase === 'wait') {
      if (G.lastImpact) { cam.tx = G.lastImpact.x; cam.ty = Math.max(G.h(G.lastImpact.x) + viewH() * 0.12, G.lastImpact.y - viewH() * 0.15); }
    } else if (G.phase === 'over' || G.phase === 'done') {
      const d = G.archers.find((x) => x.dead);
      if (d) { cam.tx = d.x; cam.ty = d.y + viewH() * 0.1; }
    }
    const k = G.phase === 'fly' ? 7 : 3.2;
    const f = 1 - Math.exp(-dt * k);
    cam.x += (cam.tx - cam.x) * f;
    cam.y += (cam.ty - cam.y) * f;
  }

  // Menü háttér: lassan úszó táj két íjásszal
  let menuScene = null;
  function menuCam(dt) {
    if (!menuScene) {
      const D = 700, h = makeTerrain(D, 4242, 60);
      menuScene = { D, h, archers: [newArcher(0, h(0), '', COLORS[0], false, 1), newArcher(D, h(D), '', COLORS[1], true, -1)], t: 0 };
      menuScene.archers[0].aimP = 0.7; menuScene.archers[1].aimA = Math.PI - 0.7;
    }
    menuScene.t += dt;
    cam.x = menuScene.D / 2 + Math.sin(menuScene.t * 0.12) * menuScene.D * 0.45;
    cam.y = menuScene.h(cam.x) + viewH() * 0.15;
  }

  /* ───── Rajzolás ───── */
  const wx = (x) => M * (x - cam.x) * S + W / 2;
  const wy = (y) => H / 2 - (y - cam.y) * S;

  const stars = [];
  for (let i = 0; i < 90; i++) stars.push({ x: Math.random(), y: Math.random() * 0.7, r: Math.random() * 1.3 + 0.3, tw: Math.random() * TAU });

  function drawSky(t) {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#0B0B10'); g.addColorStop(0.55, '#151525'); g.addColorStop(1, '#22203A');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    for (const s of stars) {
      const x = ((s.x * W * 1.6 - M * cam.x * S * 0.05) % (W * 1.6) + W * 1.6) % (W * 1.6) - W * 0.3;
      ctx.globalAlpha = 0.35 + 0.35 * Math.sin(t / 900 + s.tw);
      ctx.fillStyle = '#E4E4E7';
      ctx.fillRect(x, s.y * H, s.r, s.r);
    }
    ctx.globalAlpha = 1;
    // hold
    const mx = W * 0.78 - M * cam.x * S * 0.02, my = H * 0.2;
    const glow = ctx.createRadialGradient(mx, my, 10, mx, my, 70);
    glow.addColorStop(0, 'rgba(232,228,216,.13)'); glow.addColorStop(1, 'rgba(232,228,216,0)');
    ctx.fillStyle = glow; ctx.fillRect(mx - 70, my - 70, 140, 140);
    ctx.save();
    ctx.beginPath(); ctx.arc(mx, my, 22, 0, TAU); ctx.clip();
    ctx.beginPath(); ctx.arc(mx, my, 22, 0, TAU); ctx.arc(mx + 9, my - 5, 19, 0, TAU);
    ctx.fillStyle = '#E8E4D8'; ctx.fill('evenodd');
    ctx.restore();
    // távoli hegyek (parallaxis)
    mountains(0.18, '#18182A', 0.62, 70, 0.0021, 1.3);
    mountains(0.35, '#1C1C2C', 0.7, 50, 0.0042, 4.1);
  }
  function mountains(par, color, baseFrac, amp, freq, ph) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, H);
    const off = cam.x * par;
    const baseY = H * baseFrac - (cam.y - 0) * S * par * 0.4;
    for (let x = 0; x <= W + 8; x += 8) {
      const u = M * x / S + off;
      const y = baseY - (Math.sin(u * freq + ph) * 0.6 + Math.sin(u * freq * 2.3 + ph * 2) * 0.3 + Math.abs(Math.sin(u * freq * 0.7)) * 0.5) * amp * S * 0.8;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(W, H);
    ctx.closePath(); ctx.fill();
  }

  function drawTerrain(h) {
    const x0 = cam.x - W / 2 / S - 10, x1 = cam.x + W / 2 / S + 10;
    const step = 4 / S;
    ctx.beginPath();
    ctx.moveTo(wx(x0), H + 10);
    for (let x = x0; x <= x1; x += step) ctx.lineTo(wx(x), wy(h(x)));
    ctx.lineTo(wx(x1), H + 10);
    ctx.closePath();
    const g = ctx.createLinearGradient(0, wy(h(cam.x)) - 40 * S, 0, H);
    g.addColorStop(0, '#22222C'); g.addColorStop(1, '#121217');
    ctx.fillStyle = g; ctx.fill();
    ctx.beginPath();
    for (let x = x0; x <= x1; x += step) { const sx = wx(x), sy = wy(h(x)); if (x === x0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy); }
    ctx.strokeStyle = '#2DD4BF'; ctx.globalAlpha = 0.55; ctx.lineWidth = 2; ctx.stroke();
    ctx.globalAlpha = 1;
    // fűcsomók
    ctx.strokeStyle = 'rgba(45,212,191,.35)'; ctx.lineWidth = 1.2;
    const gs = 23;
    for (let x = Math.floor(x0 / gs) * gs; x <= x1; x += gs) {
      const hh = Math.sin(x * 12.9898) * 43758.5453; const r = hh - Math.floor(hh);
      if (r < 0.45) continue;
      const sx = wx(x + r * 10), sy = wy(h(x + r * 10));
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx - 2 * S, sy - 5 * S); ctx.moveTo(sx, sy); ctx.lineTo(sx + 1.5 * S, sy - 6 * S); ctx.stroke();
    }
  }

  function drawArrowShape(x, y, ang, color, scale, alpha, noMir) {
    // x,y = hegy (képernyő), ang = világ-szög (y fel); noMir: már tükrözött koordináta-rendszerben rajzolunk
    const L = 30 * S * (scale || 1);
    const c = Math.cos(ang) * (noMir ? 1 : M), s = -Math.sin(ang);
    const bx = x - c * L, by = y - s * L;
    ctx.save();
    ctx.globalAlpha = alpha == null ? 1 : alpha;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#D6C7A1'; ctx.lineWidth = 1.6 * S;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(bx, by); ctx.stroke();
    // hegy
    const px = -s, py = c;
    ctx.fillStyle = '#E4E4E7';
    ctx.beginPath(); ctx.moveTo(x + c * 2 * S, y + s * 2 * S); ctx.lineTo(x - c * 5 * S + px * 2.6 * S, y - s * 5 * S + py * 2.6 * S); ctx.lineTo(x - c * 5 * S - px * 2.6 * S, y - s * 5 * S - py * 2.6 * S); ctx.closePath(); ctx.fill();
    // tollak
    ctx.fillStyle = color;
    for (const sg of [1, -1]) {
      ctx.beginPath();
      ctx.moveTo(bx + c * 8 * S, by + s * 8 * S);
      ctx.lineTo(bx + px * 3.5 * S * sg - c * 1 * S, by + py * 3.5 * S * sg - s * 1 * S);
      ctx.lineTo(bx, by);
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }

  function drawArcher(a, isCur, t) {
    const lw = Math.max(2, 2.6 * S);
    ctx.save();
    ctx.translate(wx(a.x), wy(a.y));
    if (M < 0) ctx.scale(-1, 1);
    if (a.fall > 0) ctx.rotate(a.fallDir * smooth(a.fall) * Math.PI / 2 * 0.98);
    const P = (x, y) => [x * S, -y * S];
    const body = a.flash > 0 ? '#FCA5A5' : '#E4E4E7';
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    // jelölő a soron lévő íjász alatt
    if (isCur && !a.dead) {
      ctx.fillStyle = a.color; ctx.globalAlpha = 0.25 + 0.15 * Math.sin(t / 250);
      ctx.beginPath(); ctx.ellipse(0, 0, 16 * S, 4 * S, 0, 0, TAU); ctx.fill();
      ctx.globalAlpha = 1;
    }
    // beállt nyilak (a test mögött)
    for (const st of a.stuck) {
      const [sx, sy] = P(st.dx, st.dy);
      drawArrowShapeLocal(sx, sy, st.ang, st.color);
    }
    ctx.strokeStyle = body; ctx.lineWidth = lw;
    const hip = P(0, ARCH.hipY), neck = P(0, ARCH.neckY), sh = P(0, ARCH.shoulderY);
    // lábak
    ctx.beginPath();
    ctx.moveTo(...P(-ARCH.footDX, 0)); ctx.lineTo(...hip); ctx.lineTo(...P(ARCH.footDX, 0));
    ctx.moveTo(...hip); ctx.lineTo(...neck);
    ctx.stroke();
    // fej
    const hc = P(0, ARCH.headY);
    ctx.fillStyle = '#0F0F13';
    ctx.beginPath(); ctx.arc(hc[0], hc[1], ARCH.headR * S, 0, TAU); ctx.fill(); ctx.stroke();
    // fejpánt lobogó szalaggal
    const wind = G ? G.wind : 0.5;
    const flap = Math.sin(t / 120 + a.x) * 1.5;
    ctx.strokeStyle = a.color; ctx.lineWidth = lw * 0.9;
    ctx.beginPath(); ctx.moveTo(hc[0] - ARCH.headR * S, hc[1] - 1.5 * S); ctx.lineTo(hc[0] + ARCH.headR * S, hc[1] - 1.5 * S); ctx.stroke();
    const back = -a.facing;
    const tail = (wind * 1.6 + back * 4) ;
    ctx.beginPath();
    ctx.moveTo(hc[0] + back * ARCH.headR * S, hc[1] - 1.5 * S);
    ctx.quadraticCurveTo(hc[0] + (back * 8 + tail * 0.6) * S, hc[1] + (flap - 1) * S, hc[0] + (back * 6 + tail * 1.6) * S, hc[1] + (2 + flap) * S);
    ctx.stroke();
    // szem
    if (!a.dead) { ctx.fillStyle = body; ctx.beginPath(); ctx.arc(hc[0] + Math.cos(a.aimA) * 2.6 * S, hc[1] - Math.sin(a.aimA) * 1.5 * S + 1 * S, 1.1 * S, 0, TAU); ctx.fill(); }
    else { ctx.strokeStyle = body; ctx.lineWidth = 1.2 * S; const ex = hc[0] + 2 * S, ey = hc[1] + S; ctx.beginPath(); ctx.moveTo(ex - 1.5 * S, ey - 1.5 * S); ctx.lineTo(ex + 1.5 * S, ey + 1.5 * S); ctx.moveTo(ex + 1.5 * S, ey - 1.5 * S); ctx.lineTo(ex - 1.5 * S, ey + 1.5 * S); ctx.stroke(); }
    // íj + karok
    const ang = a.dead ? (a.facing > 0 ? -0.6 : Math.PI + 0.6) : a.aimA;
    const c = Math.cos(ang), s = Math.sin(ang);
    const bowR = 13;
    const hand = [c * bowR, ARCH.shoulderY + s * bowR];            // íjat tartó kéz
    const pull = 3 + a.aimP * 10;
    const nock = [c * (bowR - 7 - pull), ARCH.shoulderY + s * (bowR - 7 - pull)];   // húr húzási pontja
    ctx.strokeStyle = body; ctx.lineWidth = lw;
    ctx.beginPath(); ctx.moveTo(...sh); ctx.lineTo(...P(hand[0], hand[1])); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(...sh); ctx.lineTo(...P((nock[0] + c * 2) * 0.5 - s * 3, ((nock[1] + ARCH.shoulderY) * 0.5) + c * 3 - 2)); ctx.lineTo(...P(nock[0], nock[1])); ctx.stroke();
    // íj: ív a kéz körül, merőlegesen a célzásra
    const bend = 10 - a.aimP * 2;
    const tip1 = [hand[0] - s * bend - c * (4 + a.aimP * 3), hand[1] + c * bend - s * (4 + a.aimP * 3)];
    const tip2 = [hand[0] + s * bend - c * (4 + a.aimP * 3), hand[1] - c * bend - s * (4 + a.aimP * 3)];
    ctx.strokeStyle = '#B08550'; ctx.lineWidth = lw * 1.05;
    ctx.beginPath(); ctx.moveTo(...P(tip1[0], tip1[1])); ctx.quadraticCurveTo(...P(hand[0] + c * 5, hand[1] + s * 5), ...P(tip2[0], tip2[1])); ctx.stroke();
    ctx.strokeStyle = a.color; ctx.lineWidth = lw * 0.6;
    ctx.beginPath(); ctx.moveTo(...P(hand[0] - s * 1.5 + c * 1.5, hand[1] + c * 1.5 + s * 1.5)); ctx.lineTo(...P(hand[0] + s * 1.5 + c * 1.5, hand[1] - c * 1.5 + s * 1.5)); ctx.stroke();
    // húr
    ctx.strokeStyle = 'rgba(244,244,245,.75)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(...P(tip1[0], tip1[1])); ctx.lineTo(...P(nock[0], nock[1])); ctx.lineTo(...P(tip2[0], tip2[1])); ctx.stroke();
    // felajzott nyíl
    if (!a.dead && (a.aimP > 0.02 || (G && G.phase === 'aim' && G.archers[G.cur] === a))) {
      const tipW = [nock[0] + c * 30, nock[1] + s * 30];
      const [tx, ty] = P(tipW[0], tipW[1]);
      drawArrowShapeLocal(tx, ty, ang, a.color);
    }
    ctx.restore();
  }
  function drawArrowShapeLocal(x, y, ang, color) {
    // a már eltolt/elforgatott koordinátarendszerben rajzol
    const sv = ctx.getTransform();
    drawArrowShape(x, y, ang, color, 1, 1, true);
    ctx.setTransform(sv);
  }

  function drawPreview(a) {
    if (a.aimP < 0.03) return;
    const lp = launchPoint(a, a.aimA);
    const vx = Math.cos(a.aimA) * VMAX * a.aimP, vy = Math.sin(a.aimA) * VMAX * a.aimP;
    const ax = G.wind * WIND_ACC;
    const dt = 0.035;
    const N = 11;                      // csak a röppálya eleje
    for (let k = 1; k <= N; k++) {
      const tt = k * dt;
      const x = lp.x + vx * tt + 0.5 * ax * tt * tt, y = lp.y + vy * tt - 0.5 * GRAV * tt * tt;
      ctx.globalAlpha = 0.9 * (1 - k / (N + 1));
      ctx.fillStyle = '#F4F4F5';
      ctx.beginPath(); ctx.arc(wx(x), wy(y), Math.max(1.6, 2.4 * S * (1 - k / (N * 1.6))), 0, TAU); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawAimInfo(a) {
    if (a.aimP < 0.03) return;
    const deg = Math.round(((a.facing > 0 ? a.aimA : Math.PI - a.aimA) * 180) / Math.PI);
    const txt = deg + '° · ' + Math.round(a.aimP * 100) + '%';
    const x = wx(a.x), y = wy(a.y) + 22;
    ctx.font = '800 14px -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", Roboto, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const w = ctx.measureText(txt).width + 18;
    ctx.fillStyle = 'rgba(15,15,19,.8)';
    roundRect(x - w / 2, y - 12, w, 24, 10); ctx.fill();
    ctx.fillStyle = '#F4F4F5'; ctx.fillText(txt, x, y + 0.5);
    // erőcsík
    ctx.fillStyle = 'rgba(255,255,255,.12)'; roundRect(x - w / 2, y + 15, w, 4, 2); ctx.fill();
    ctx.fillStyle = a.aimP > 0.92 ? '#F97316' : '#2DD4BF'; roundRect(x - w / 2, y + 15, w * a.aimP, 4, 2); ctx.fill();
  }
  function roundRect(x, y, w, h, r) {
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }

  function drawOffscreen(a, label) {
    const sx = wx(a.x), sy = wy(a.y + 25);
    const m = 26;
    if (sx > m && sx < W - m && sy > safe.t + 100 && sy < H - m) return;
    const ex = clamp(sx, m, W - m), ey = clamp(sy, safe.t + 112, H - safe.b - 40);
    const ang = Math.atan2(sy - ey, sx - ex);
    ctx.save();
    ctx.translate(ex, ey);
    ctx.fillStyle = 'rgba(15,15,19,.8)';
    ctx.beginPath(); ctx.arc(0, 0, 19, 0, TAU); ctx.fill();
    ctx.strokeStyle = a.color; ctx.lineWidth = 2; ctx.stroke();
    ctx.rotate(ang);
    ctx.fillStyle = a.color;
    ctx.beginPath(); ctx.moveTo(25, 0); ctx.lineTo(17, -6); ctx.lineTo(17, 6); ctx.closePath(); ctx.fill();
    ctx.restore();
    ctx.font = '800 11px -apple-system, BlinkMacSystemFont, "Inter", sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#F4F4F5';
    ctx.fillText(label, ex, ey);
  }

  function draw(t) {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    drawSky(t);
    const scene = G || menuScene;
    if (!scene) return;
    const h = scene.h;
    // földbe állt nyilak (a terep előtt rajzolva, így a hegyük a föld alá kerül)
    if (G) for (const ga of G.groundArrows) drawArrowShape(wx(ga.x), wy(ga.y), ga.ang, ga.color, 1);
    drawTerrain(h);
    const cur = G ? G.archers[G.cur] : null;
    for (const a of scene.archers) drawArcher(a, G && a === cur && (G.phase === 'aim'), t);
    if (G) {
      if (G.phase === 'aim' && cur && !cur.dead) { drawPreview(cur); drawAimInfo(cur); }
      // húzás vezetővonal
      if (G.drag) {
        const d = G.drag;
        ctx.strokeStyle = 'rgba(255,255,255,.25)'; ctx.lineWidth = 2; ctx.setLineDash([4, 6]);
        ctx.beginPath(); ctx.moveTo(d.sx, d.sy); ctx.lineTo(d.x, d.y); ctx.stroke(); ctx.setLineDash([]);
        ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.beginPath(); ctx.arc(d.sx, d.sy, 6, 0, TAU); ctx.fill();
      }
      if (G.arrow) {
        const ar = G.arrow;
        ctx.strokeStyle = 'rgba(244,244,245,.18)'; ctx.lineWidth = 1.5;
        ctx.beginPath();
        for (let i = 0; i < ar.trail.length; i += 2) { const sx = wx(ar.trail[i]), sy = wy(ar.trail[i + 1]); if (!i) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy); }
        ctx.stroke();
        drawArrowShape(wx(ar.x), wy(ar.y), Math.atan2(ar.vy, ar.vx), G.archers[ar.owner].color, 1);
        // magasság-jelző, ha kirepült felül
        if (wy(ar.y) < safe.t + 60) {
          const x = clamp(wx(ar.x), 20, W - 20);
          ctx.fillStyle = G.archers[ar.owner].color;
          ctx.beginPath(); ctx.moveTo(x, safe.t + 100); ctx.lineTo(x - 7, safe.t + 112); ctx.lineTo(x + 7, safe.t + 112); ctx.closePath(); ctx.fill();
        }
      }
      for (const p of G.particles) {
        ctx.globalAlpha = Math.max(0, 1 - p.t / p.life);
        ctx.fillStyle = p.color;
        ctx.fillRect(wx(p.x) - 1.5, wy(p.y) - 1.5, 3, 3);
      }
      ctx.globalAlpha = 1;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (const pp of G.popups) {
        const a = Math.max(0, 1 - Math.max(0, pp.t - 0.6) / 0.8);
        ctx.globalAlpha = a;
        ctx.font = '900 ' + pp.size + 'px -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", Roboto, sans-serif';
        const x = wx(pp.x), y = wy(pp.y) - pp.t * 26;
        ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,.65)'; ctx.strokeText(pp.text, x, y);
        ctx.fillStyle = pp.color; ctx.fillText(pp.text, x, y);
      }
      ctx.globalAlpha = 1;
      if (G.phase === 'aim' && cur) {
        const other = G.archers[1 - G.cur];
        drawOffscreen(other, Math.round(Math.abs(other.x - cur.x) / 10) + 'm');
      }
    }
  }

  /* ───── Méretezés, ciklus ───── */
  function resize() {
    DPR = Math.min(2, window.devicePixelRatio || 1);
    W = window.innerWidth; H = window.innerHeight;
    cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
    S = clamp(Math.min(W, H * 0.8) / 330, 0.85, 2.2);
    const sr = $('safe').getBoundingClientRect();
    safe.t = sr.top; safe.l = sr.left; safe.r = W - sr.right; safe.b = H - sr.bottom;
  }
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', () => setTimeout(resize, 200));

  let lastT = now();
  function frame() {
    const t = now();
    const dt = Math.min(0.05, (t - lastT) / 1000) * speed;
    lastT = t;
    update(dt);
    draw(t);
    requestAnimationFrame(frame);
  }

  /* ───── Online (barátokkal, mindenki a saját telefonján) ───── */
  // A házigazda telefonja a döntőbíró: ő tárolja a terep magját, a szelet, az életerőt, és ő számolja ki,
  // hova csapódik a nyíl. A lövő csak a szöget és az erőt küldi (room.act), mindenki ugyanazt a röppályát
  // játssza le ugyanazokból az adatokból, a végén a házigazda eredményére igazítva.
  const ONS = 'ijparbaj-v7qe/v1';
  let room = null, E = null, hostTimer = 0;
  const onl = { st: null, active: false, shownShot: 0, waiting: false, sentAt: 0, endShown: 0, lastTurn: '' };
  cfg.owind = store.get('owind', 1); cfg.orange = store.get('orange', 1);

  const mySeatIn = (st) => (st && room ? st.seats.findIndex((s) => s.pid === room.me) : -1);
  function onlMyTurn() {
    const st = onl.st;
    if (!st || !room || G.raim || onl.waiting || G.arrow) return false;
    const s = st.seats[st.cur];
    return st.phase === 'aim' && !!s && s.pid === room.me && !s.away;
  }
  function onlTurnText() {
    const st = onl.st;
    if (!st || !room) return '';
    if (st.phase === 'over') return 'Vége';
    const s = st.seats[st.cur];
    if (!s) return '';
    const nm = esc(s.name);
    if (s.away) return nm + ' <span class="dim">(gép játszik helyette)</span>';
    if (s.pid === room.me) return '<b>Te jössz!</b>';
    return nm + (st.phase === 'aim' ? ' céloz…' : ' lőtt');
  }
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function leaveRoom() {
    if (hostTimer) { clearInterval(hostTimer); hostTimer = 0; }
    if (room) { try { room.leave(); } catch (e) { /* mindegy */ } room = null; }
    if (typeof Online !== 'undefined') Online.banner('');
    E = null; onl.st = null; onl.active = false; onl.waiting = false;
  }
  function msg(title, text) {
    G = null; M = 1; paused = false;
    $('hud').hidden = true; $('pills').hidden = true; $('hint').hidden = true; $('turn').hidden = true;
    $('msg-title').textContent = title; $('msg-text').textContent = text;
    showOverlay('ov-msg');
  }
  function openOnline() {
    if (typeof Online === 'undefined') { msg('Az online mód nem érhető el', 'Nem sikerült betölteni a hálózati modult.'); return; }
    showOverlay('ov-online');
    $('onl-box').innerHTML = '';
    Online.menu($('onl-box'), { ns: ONS, title: 'Online íjpárbaj', max: 2, accent: '#2DD4BF', onRoom, onBack: () => showOverlay('ov-start') });
  }
  function optsNote(r) {
    if (!r.isHost) return '<p class="onl-note">A házigazda választja a szelet és a távolságot. Te a jobb oldalon állsz, de a saját telefonodon balra látod magad.</p>';
    const ch = (g, v, l) => '<button class="chip' + (cfg[g] === v ? ' on' : '') + '" data-v="' + v + '">' + l + '</button>';
    return '<div class="onl-opts">' +
      '<div class="lbl">Szél</div><div class="chips" data-group="owind">' + ch('owind', 0, 'Nincs') + ch('owind', 1, 'Gyenge') + ch('owind', 2, 'Erős') + '</div>' +
      '<div class="lbl">Távolság</div><div class="chips" data-group="orange">' + ch('orange', 0, 'Közel') + ch('orange', 1, 'Közepes') + ch('orange', 2, 'Messze') + '</div>' +
      '</div>';
  }
  function onRoom(r) {
    room = r;
    Online.autoBanner(room);
    room.on('start', () => { if (!room.isHost) enterOnlineGame(); });
    room.on('state', (st) => onState(st));
    room.on('closed', () => { if (room && !room.isHost) { leaveRoom(); msg('A szoba bezárult', 'A házigazda kilépett, vagy a szoba már nem létezik.'); } });
    room.on('kicked', (why) => { if (onl.active) { leaveRoom(); msg('Nem vagy a szobában', why === 'removed' ? 'A házigazda eltávolított.' : 'A játék már elindult nélküled.'); } });
    room.on('players', () => { if (G && G.mode === 'online') renderHud(); });
    if (room.isHost) {
      room.on('action', (pid, a) => hostAction(pid, a));
      if (room.started) {
        const saved = store.get('onl:' + room.code, null);
        if (saved && saved.seats) { E = saved; startHostLoop(); enterOnlineGame(); hostPublish(); return; }
      }
    }
    Online.lobby($('onl-box'), room, {
      min: 2, title: 'Online íjpárbaj', accent: '#2DD4BF',
      note: optsNote,
      onStart: (rr) => {
        const c = { wind: cfg.owind, range: cfg.orange };
        rr.startGame(c);
        hostNew(c);
        enterOnlineGame();
      },
      onLeave: () => { room = null; showOverlay('ov-start'); },
    });
  }
  function enterOnlineGame() {
    onl.active = true; onl.waiting = false; onl.endShown = 0; onl.lastTurn = '';
    G = null;
    showOverlay(null);
    if (onl.st) onState(onl.st);
    else banner('Kapcsolódás…', '#A1A1AA', 2500);
  }

  // ── házigazda: játékmotor (nincs benne rajzolás) ──
  let hostWorld = null;
  function hostWd() {
    const key = E.match + ':' + E.seed;
    if (!hostWorld || hostWorld.key !== key) {
      const h = makeTerrain(E.D, E.seed, E.hill);
      hostWorld = { key, h, D: E.D, archers: [{ x: 0, y: h(0) }, { x: E.D, y: h(E.D) }] };
    }
    hostWorld.archers.forEach((a, i) => { a.dead = E.seats[i].dead; });
    return hostWorld;
  }
  function hostNew(c, keep) {
    const seats = keep ? keep.map((s) => ({ pid: s.pid, name: s.name }))
      : room.players.slice(0, 2).map((p) => ({ pid: p.pid, name: p.name }));
    while (seats.length < 2) seats.push({ pid: null, name: 'Gép' });
    const r = RANGES[c.range] || RANGES[1];
    const prev = E;
    E = {
      c, match: (prev && prev.match ? prev.match + 1 : 1),
      D: Math.round(lerp(r[0], r[1], Math.random())), seed: (Math.random() * 1e9) | 0, hill: 30 + Math.random() * 90,
      windMax: WINDS[c.wind] != null ? WINDS[c.wind] : WINDS[1],
      seats: seats.map((s, i) => ({ pid: s.pid, name: s.name, color: COLORS[i], away: false, hp: HP_MAX, dead: false, fallDir: 0, stuck: [], shots: 0, hits: 0, heads: 0, aiShots: 0, aiBias: 0 })),
      starter: prev && keep ? 1 - prev.starter : 0, cur: 0, wind: 0, phase: 'aim', seq: 0, shot: null, ground: [],
      winner: -1, waitUntil: 0, botAt: 0, off: {},
    };
    E.cur = E.starter;
    E.wind = E.windMax ? Math.round((Math.random() * 2 - 1) * E.windMax * 0.6 * 100) / 100 : 0;
    startHostLoop();
    hostPublish();
  }
  function hostRematch() { if (E) hostNew(E.c, E.seats); }

  function hostShoot(ang, power) {
    const Wd = hostWd();
    const sh = E.seats[E.cur];
    const ar = makeArrow(Wd, E.cur, ang, power, E.wind);
    const targets = Wd.archers.map((a, idx) => ({ idx, a, parts: parts(a) }));
    let ev = null, steps = 0;
    while (!ev && steps < 240 * 40) { ev = stepArrow(ar, PHYS_DT, Wd.h, targets); steps++; }
    if (!ev) ev = { kind: 'lost' };
    const r2 = (v) => Math.round(v * 100) / 100;
    const res = { kind: ev.kind, idx: ev.idx, part: ev.part, x: r2(ar.x), y: r2(ar.y), vx: r2(ar.vx), vy: r2(ar.vy), steps };
    const aa = Math.atan2(ar.vy, ar.vx);
    sh.shots++;
    if (ev.kind === 'hit') {
      const tg = E.seats[ev.idx], ta = Wd.archers[ev.idx];
      tg.hp = Math.max(0, tg.hp - DMG[ev.part]);
      tg.stuck.push({ dx: r2(ar.x + Math.cos(aa) * 6 - ta.x), dy: r2(ar.y + Math.sin(aa) * 6 - ta.y), ang: r2(aa), color: sh.color });
      if (tg.stuck.length > 16) tg.stuck.shift();
      if (ev.idx !== E.cur) { sh.hits++; if (ev.part === 'head') sh.heads++; }
      if (tg.hp <= 0) { tg.dead = true; tg.fallDir = Math.sign(ar.vx) || 1; }
    } else if (ev.kind === 'ground') {
      E.ground.push({ x: r2(ar.x + Math.cos(aa) * 7), y: r2(ar.y + Math.sin(aa) * 7), ang: r2(aa), color: sh.color });
      if (E.ground.length > 40) E.ground.shift();
    }
    E.seq++;
    E.shot = { n: E.seq, owner: E.cur, ang, power, wind: E.wind, res };
    E.phase = 'fly';
    // célzás-lejátszás + repülés + becsapódás ideje, utána jön a következő
    E.waitUntil = Date.now() + 750 + (steps / 240) * 1000 + 1500;
  }
  function hostAdvance() {
    const dead = E.seats.findIndex((s) => s.dead);
    if (dead >= 0) { E.phase = 'over'; E.winner = 1 - dead; return; }
    E.cur = 1 - E.cur;
    if (E.windMax) E.wind = Math.round(clamp(E.wind + gauss() * E.windMax * 0.35, -E.windMax, E.windMax) * 100) / 100;
    E.phase = 'aim'; E.botAt = 0;
  }
  function hostAction(pid, a) {
    if (!E || !a) return;
    if (a.t === 'shoot') {
      const s = E.seats[E.cur];
      const ok = E.phase === 'aim' && s && s.pid === pid && !s.away && a.n === E.seq &&
        typeof a.ang === 'number' && typeof a.power === 'number' && isFinite(a.ang) && isFinite(a.power) && a.power >= 0.05;
      if (!ok) { hostPublish(); return; }   // elutasítva: mindenki visszakapja az érvényes állást
      hostShoot(clamp(a.ang, -Math.PI, Math.PI * 1.5), clamp(a.power, 0.05, 1));
      hostPublish();
    }
  }
  function startHostLoop() {
    if (hostTimer) clearInterval(hostTimer);
    hostTimer = setInterval(hostTick, 200);
  }
  function hostTick() {
    if (!E || !room) return;
    const t = Date.now();
    let ch = false;
    // kiesett játékos: 30 mp után a gép lő helyette, amíg vissza nem jön
    for (const s of E.seats) {
      if (!s.pid) continue;
      const p = room.players.find((q) => q.pid === s.pid);
      const on = p ? p.online !== false : false;
      if (on) { delete E.off[s.pid]; if (s.away) { s.away = false; ch = true; } }
      else {
        if (!E.off[s.pid]) E.off[s.pid] = t;
        if (!s.away && t - E.off[s.pid] > 30000) { s.away = true; ch = true; }
      }
    }
    if (E.phase === 'fly' && t >= E.waitUntil) { hostAdvance(); ch = true; }
    else if (E.phase === 'aim') {
      const s = E.seats[E.cur];
      if (s.away || !s.pid) {
        if (!E.botAt) E.botAt = t + 1200;
        else if (t >= E.botAt) {
          E.botAt = 0;
          const ai = QUICK_AI[1];
          if (!s.aiShots) s.aiBias = (Math.random() < 0.5 ? -1 : 1) * ai.base * (0.6 + Math.random() * 0.5);
          const sol = aiSolve(hostWd(), E.cur, E.wind);
          const k = Math.pow(ai.decay, s.aiShots++);
          const pErr = s.aiBias * k + gauss() * (ai.base * 0.35 * k + ai.floor);
          const aErr = gauss() * (0.02 * k + ai.floor * 0.4);
          hostShoot(sol.ang + aErr, clamp(sol.p + pErr, 0.15, 1));
          ch = true;
        }
      }
    }
    if (ch) hostPublish();
  }
  function hostPublish() {
    if (!E || !room) return;
    const st = {
      match: E.match, D: E.D, seed: E.seed, hill: E.hill, windMax: E.windMax,
      seats: E.seats.map((s) => ({ pid: s.pid, name: s.name, color: s.color, away: s.away, hp: s.hp, dead: s.dead, fallDir: s.fallDir, stuck: s.stuck, shots: s.shots, hits: s.hits, heads: s.heads })),
      cur: E.cur, wind: E.wind, phase: E.phase, seq: E.seq, shot: E.shot, ground: E.ground, winner: E.winner,
    };
    room.setState(st);
    store.set('onl:' + room.code, E);
  }

  // ── minden telefon (a házigazdáé is): megjelenítés kizárólag az állásból ──
  const onlBusy = () => !!(G && (G.raim || G.arrow || G.phase === 'impact'));
  function buildOnlineG(st) {
    const h = makeTerrain(st.D, st.seed, st.hill);
    const mine = mySeatIn(st);
    M = mine === 1 ? -1 : 1;
    const archers = st.seats.map((s, i) => newArcher(i ? st.D : 0, h(i ? st.D : 0), s.name, s.color, false, i ? -1 : 1));
    G = {
      opts: { windMax: st.windMax }, mode: 'online', match: st.match, D: st.D, h, archers, cur: st.cur, phase: 'wait', turnNo: 0,
      wind: st.wind, arrow: null, groundArrows: [], particles: [], popups: [], timer: 0, aiPlan: null, raim: null,
      drag: null, hinted: store.get('hinted', false), lastImpact: null,
    };
    const sh = archers[st.cur];
    cam.x = cam.tx = sh.x + (st.cur === 0 ? 1 : -1) * viewW() * 0.22;
    cam.y = cam.ty = sh.y + viewH() * 0.12;
    paused = false;
    onl.waiting = false; onl.lastTurn = ''; onl.endShown = 0;
    if (overlayOpen() !== 'ov-pause') showOverlay(null);
    $('hud').hidden = false; $('pills').hidden = false;
    if (mine < 0) M = 1;
  }
  function onState(st) {
    if (!st || !st.seats) return;
    onl.st = st;
    if (!onl.active) return;
    if (!G || G.mode !== 'online' || G.match !== st.match) {
      buildOnlineG(st);
      onl.shownShot = st.shot ? st.shot.n : 0;   // újratöltés / új meccs: a régi lövést nem játsszuk le újra
      applyView(st);
      return;
    }
    const sh = st.shot;
    if (sh && sh.n > onl.shownShot) {
      const ar = G.arrow;
      if (ar && ar.mine && !ar.res && sh.owner === ar.owner) {
        // a saját lövésem: a már repülő nyíl megkapja a házigazda eredményét
        onl.shownShot = sh.n; ar.res = sh.res; ar.n = sh.n;
        if (ar.hold) onlineLand(ar);
        return;
      }
      if (onlBusy()) return;              // a mostani animáció után folytatjuk
      onl.shownShot = sh.n;
      startReplay(sh);
      return;
    }
    if (onlBusy()) return;
    applyView(st);
  }
  function startReplay(sh) {
    const a = G.archers[sh.owner];
    G.cur = sh.owner; G.wind = sh.wind;
    G.phase = 'aim'; G.timer = 0;
    let d = sh.ang - a.aimA; while (d > Math.PI) d -= TAU; while (d < -Math.PI) d += TAU;
    G.raim = { shot: sh, t: 0, a0: a.aimA, a1: a.aimA + d };
    $('hint').hidden = true;
    renderHud();
  }
  function launchReplay(sh) {
    const a = G.archers[sh.owner];
    a.aimA = sh.ang; a.aimP = 0;
    G.arrow = makeArrow(G, sh.owner, sh.ang, sh.power, sh.wind);
    G.arrow.res = sh.res; G.arrow.n = sh.n; G.arrow.steps = 0;
    G.phase = 'fly'; G.timer = 0; G.flyAcc = 0;
    twang(sh.power);
  }
  function onlineFire(ang, power) {
    const st = onl.st;
    if (!st || !room) return;
    const a = G.archers[G.cur];
    a.aimA = ang; a.aimP = 0;
    onl.waiting = true; onl.sentAt = now();
    // előbb induljon a nyíl, mert a házigazdánál az állás azonnal (szinkron) visszajön
    G.arrow = makeArrow(G, G.cur, ang, power, G.wind);
    G.arrow.mine = true; G.arrow.steps = 0;
    G.phase = 'fly'; G.timer = 0; G.flyAcc = 0;
    $('hint').hidden = true;
    twang(power);
    room.act({ t: 'shoot', ang: Math.round(ang * 1e5) / 1e5, power: Math.round(power * 1e4) / 1e4, n: st.seq });
  }
  function onlineCancelShot() {
    // a házigazda nem fogadta el (vagy nem válaszolt): vissza az utolsó érvényes álláshoz
    G.arrow = null; onl.waiting = false;
    G.phase = 'wait';
    if (onl.st) applyView(onl.st);
  }
  function onlineLand(ar) {
    const r = ar.res;
    onl.drift = Math.hypot(ar.x - r.x, ar.y - r.y);   // mennyit kellett igazítani (teszthez)
    onl.drifts = (onl.drifts || []).concat(Math.round(onl.drift * 100) / 100).slice(-50);
    ar.x = r.x; ar.y = r.y; ar.vx = r.vx; ar.vy = r.vy; ar.hold = false;
    onArrowEvent({ kind: r.kind, idx: r.idx, part: r.part });
  }
  function onlineAfterImpact() {
    G.phase = 'wait'; G.timer = 0;
    onl.waiting = false;
    if (onl.st) onState(onl.st);
  }
  function applyView(st) {
    G.cur = st.cur; G.wind = st.wind; G.opts.windMax = st.windMax;
    st.seats.forEach((s, i) => {
      const a = G.archers[i];
      a.name = s.name + (room && s.pid === room.me ? ' (te)' : '') + (s.away ? ' 🤖' : '');
      a.color = s.color; a.hp = s.hp;
      if (s.dead) { if (!a.dead) { a.dead = true; a.fallDir = s.fallDir || 1; } }
      else { a.dead = false; a.fall = 0; }
      a.stuck = s.stuck.map((q) => ({ dx: q.dx, dy: q.dy, ang: q.ang, color: q.color }));
      a.shots = s.shots; a.hits = s.hits; a.heads = s.heads;
    });
    G.groundArrows = st.ground.map((q) => ({ x: q.x, y: q.y, ang: q.ang, color: q.color }));
    if (st.phase === 'aim') {
      const key = st.match + ':' + st.seq;
      if (G.phase !== 'aim' || onl.lastTurn !== key) {
        G.phase = 'aim'; G.timer = 0;
        const a = G.archers[st.cur], s = st.seats[st.cur];
        a.aimP = 0;
        if (onl.lastTurn !== key) {
          const mine = room && s.pid === room.me;
          banner(mine ? 'Te jössz!' : s.name + ' jön', s.color, 1100);
          if (mine && !G.hinted) $('hint').hidden = false;
        }
        onl.lastTurn = key;
      }
    } else if (st.phase === 'fly') {
      G.phase = 'wait';
    } else if (st.phase === 'over') {
      if (G.phase !== 'over' && G.phase !== 'done') {
        G.phase = 'over'; G.timer = 0;
        const g = G, m = st.match;
        setTimeout(() => { if (G === g && onl.st && onl.st.match === m && onl.st.phase === 'over') onlineEnd(onl.st); }, 1300 / speed);
      }
    }
    if (G.phase !== 'aim' || !onlMyTurn()) { $('hint').hidden = true; if (G.drag) { G.drag = null; } }
    renderHud();
  }
  function onlineEnd(st) {
    if (!G) return;
    G.phase = 'done';
    const w = st.seats[st.winner], meI = mySeatIn(st);
    const me = meI >= 0 ? st.seats[meI] : w;
    const iWon = meI === st.winner;
    $('end-title').textContent = meI < 0 ? w.name + ' nyert!' : iWon ? 'Győztél!' : w.name + ' nyert';
    $('end-sub').textContent = (w.heads ? 'Fejlövéssel dőlt el. ' : '') + (room && room.isHost ? 'Indíthatsz visszavágót ugyanebben a szobában.' : 'A házigazda indíthat visszavágót.');
    $('end-next').hidden = true;
    $('end-again').hidden = !(room && room.isHost);
    $('end-again').textContent = 'Visszavágó';
    $('end-menu').textContent = 'Kilépés a szobából';
    const acc = me.shots ? Math.round((me.hits / me.shots) * 100) : 0;
    $('end-stats').innerHTML =
      '<div class="stat"><small>Lövéseid</small><b>' + me.shots + '</b></div>' +
      '<div class="stat"><small>Pontosság</small><b>' + acc + '%</b></div>' +
      '<div class="stat"><small>Fejlövés</small><b>' + me.heads + '</b></div>';
    if (overlayOpen() !== 'ov-pause') showOverlay('ov-end');
    if (iWon) fanfare(); else sadSound();
  }

  /* ───── Teszt-hook ───── */
  window.__game = {
    get state() { return G; },
    set speed(v) { speed = v; },
    get speed() { return speed; },
    startCampaign, startQuick, start2p,
    campaign: camp, campParams,
    // a soron lévő emberi játékos lő: szög fokban (a cél felé mérve), erő 0..1
    fire(deg, power) {
      if (!humanTurn()) return false;
      const a = G.archers[G.cur];
      const ang = a.facing > 0 ? deg * Math.PI / 180 : Math.PI - deg * Math.PI / 180;
      fire(ang, power); return true;
    },
    solve() { return aiSolve(G, G.cur, G.wind); },
    humanTurn,
    toMenu,
    openOnline,
    get room() { return room; },
    get engine() { return E; },
    get onl() { return onl; },
    get mirror() { return M; },
    // képernyőn húzás szimulálása (tükrözött nézetben is): dx,dy = húzás képpontban
    dragAimTest(dx, dy) { return dragAim({ sx: 200, sy: 400, x: 200 + dx, y: 400 + dy }); },
  };

  resize();
  updateMenu();
  showOverlay('ov-start');
  requestAnimationFrame(frame);
  if (typeof Online !== 'undefined' && Online.urlCode()) openOnline();
})();
