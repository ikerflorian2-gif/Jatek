// Darts — klasszikus darts telefonra.
// Dobás: húzással célzol (a célkereszt követi az ujjad elmozdulását), majd felfelé pöccintéssel dobsz.
// A kéz enyhén remeg (a célkereszt imbolyog), a ferde / gyenge pöccintés is elviszi a nyilat.
// Módok: 501/301 gép ellen (dupla kiszálló, besokallás), többen egy telefonon (2–4 fő), Körbe gyakorlás.
'use strict';

(() => {
  /* ───── Tábla geometria (mm, a valódi tábla méretei) ───── */
  const SEG = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
  const R_BE = 6.35, R_BULL = 15.9, R_TIN = 99, R_TOUT = 107, R_DIN = 162, R_DOUT = 170;
  const VR = 197;          // ennyi mm sugarú kör látszik (a számgyűrűvel együtt)
  const TAU = Math.PI * 2;
  const DEG = Math.PI / 180;

  // Pontozás: x jobbra, y FELFELÉ (mm, a tábla közepétől)
  function scoreAt(x, y) {
    const r = Math.hypot(x, y);
    if (r <= R_BE) return { base: 25, mult: 2, score: 50, dbl: true, label: 'BULL' };
    if (r <= R_BULL) return { base: 25, mult: 1, score: 25, dbl: false, label: '25' };
    if (r > R_DOUT) return { base: 0, mult: 0, score: 0, dbl: false, label: 'Mellé' };
    let a = Math.atan2(x, y) / DEG;            // 0 = fent, óramutató szerint nő
    a = ((a + 9) % 360 + 360) % 360;
    const n = SEG[Math.floor(a / 18) % 20];
    let mult = 1;
    if (r >= R_DIN) mult = 2;
    else if (r >= R_TIN && r <= R_TOUT) mult = 3;
    return { base: n, mult, score: n * mult, dbl: mult === 2, label: (mult === 2 ? 'D' : mult === 3 ? 'T' : '') + n };
  }

  // Egy célterület középpontja (mm, y felfelé)
  function targetPoint(label) {
    if (label === 'BULL') return { x: 0, y: 0 };
    if (label === '25') return { x: 0, y: 11 };
    let m = 1, n;
    if (label[0] === 'T') { m = 3; n = +label.slice(1); }
    else if (label[0] === 'D') { m = 2; n = +label.slice(1); }
    else if (label[0] === 'S') n = +label.slice(1);
    else n = +label;
    const i = SEG.indexOf(n);
    const r = m === 3 ? 103 : m === 2 ? 166 : 134;
    const a = i * 18 * DEG;
    return { x: Math.sin(a) * r, y: Math.cos(a) * r };
  }

  /* ───── Kiszálló-táblázat (dinamikus programozás) ───── */
  const DOUBLE_PREF = ['D20', 'D16', 'D8', 'D18', 'D12', 'D10', 'D4', 'D14', 'D6', 'D2', 'BULL', 'D19', 'D17', 'D15', 'D13', 'D11', 'D9', 'D7', 'D5', 'D3', 'D1'];
  const DOUBLES = DOUBLE_PREF.map((l, i) => ({ l, v: l === 'BULL' ? 50 : 2 * +l.slice(1), c: i * 0.6 }));
  const SETUP = [];
  for (let n = 1; n <= 20; n++) {
    SETUP.push({ l: 'T' + n, v: 3 * n, c: (20 - n) * 0.9 });
    SETUP.push({ l: '' + n, v: n, c: 4 + (20 - n) * 0.35 });
    SETUP.push({ l: 'D' + n, v: 2 * n, c: 14 + (20 - n) * 0.3 });
  }
  SETUP.push({ l: '25', v: 25, c: 9 }, { l: 'BULL', v: 50, c: 11 });
  const SETUP_COST = {};
  for (const s of SETUP) SETUP_COST[s.l] = s.c;
  const CO = [[], [], [], []];   // CO[k][r] = {c, route} k nyílból
  for (let r = 0; r <= 170; r++) {
    let b1 = null;
    for (const d of DOUBLES) if (d.v === r && (!b1 || d.c < b1.c)) b1 = { c: d.c, route: [d.l] };
    CO[1][r] = b1;
  }
  for (let k = 2; k <= 3; k++) {
    for (let r = 0; r <= 170; r++) {
      let best = null;
      for (const s of SETUP) {
        const rest = r - s.v;
        if (rest < 2) continue;
        const sub = CO[k - 1][rest];
        if (!sub) continue;
        const c = s.c + sub.c;
        if (!best || c < best.c) best = { c, route: [s.l].concat(sub.route) };
      }
      CO[k][r] = best;
    }
  }
  function checkout(rem, darts) {
    if (rem < 2 || rem > 170) return null;
    for (let k = 1; k <= Math.min(3, darts); k++) if (CO[k][rem]) {
      const r = CO[k][rem].route.slice(), lastD = r.pop();
      r.sort((a, b) => SETUP_COST[a] - SETUP_COST[b]);
      r.push(lastD);
      return r;
    }
    return null;
  }

  /* ───── Segédek ───── */
  const $ = (id) => document.getElementById(id);
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const gauss = () => { let u = 0, v = 0; while (!u) u = Math.random(); while (!v) v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * v); };
  const now = () => performance.now();
  const store = {
    get(k, d) { try { const v = localStorage.getItem('darts:' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('darts:' + k, JSON.stringify(v)); } catch (e) { /* tele / tiltva */ } },
  };

  const COLORS = ['#F43F5E', '#38BDF8', '#FBBF24', '#A78BFA'];
  const DIFF_NAMES = ['Könnyű', 'Közepes', 'Nehéz', 'Profi'];
  const DIFF_SIGMA = [30, 19, 12, 7.5];   // a gép szórása mm-ben
  const BOT_NAMES = ['Gépi Géza', 'Robo Rozi', 'Tüske Tamás', 'Profi Panni'];

  /* ───── Vászon, elrendezés ───── */
  const cv = $('cv');
  const ctx = cv.getContext('2d');
  let W = 0, H = 0, DPR = 1;
  const safe = { t: 0, r: 0, b: 0, l: 0 };
  let bcx = 0, bcy = 0, K = 1, RPX = 100, restX = 0, restY = 0;
  let boardImg = null;

  function layout() {
    const sr = $('safe').getBoundingClientRect();
    safe.t = sr.top; safe.l = sr.left; safe.r = W - sr.right; safe.b = H - sr.bottom;
    const hud = $('hud'), bot = $('bottom');
    const top = (hud.hidden ? safe.t + 60 : hud.getBoundingClientRect().bottom) + 8;
    const botT = bot.hidden ? H - safe.b - 70 : bot.getBoundingClientRect().top;
    const free = 64;                                   // dobózóna a tábla alatt
    const availH = Math.max(120, botT - free - top);
    RPX = Math.min((W - safe.l - safe.r - 10) / 2, availH / 2, 330);
    K = RPX / VR;
    bcx = safe.l + (W - safe.l - safe.r) / 2;
    bcy = top + RPX + Math.max(0, (availH - 2 * RPX) * 0.3);
    restX = bcx;
    restY = Math.min(botT - 30, (bcy + RPX + botT) / 2 + 4);
    renderBoard();
  }
  function resize() {
    DPR = Math.min(2, window.devicePixelRatio || 1);
    W = window.innerWidth; H = window.innerHeight;
    cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
    layout();
  }
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', () => setTimeout(resize, 200));

  const toScreen = (x, y) => ({ x: bcx + x * K, y: bcy - y * K });

  // Determinisztikus álvéletlen a tábla textúrájához
  function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

  function sector(c, r0, r1, a0, a1) {
    c.beginPath();
    c.arc(0, 0, r1, a0, a1);
    c.arc(0, 0, r0, a1, a0, true);
    c.closePath();
  }

  function renderBoard() {
    const size = Math.ceil(RPX * 2 * DPR) + 4;
    if (!boardImg) boardImg = document.createElement('canvas');
    boardImg.width = boardImg.height = size;
    const c = boardImg.getContext('2d');
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, size, size);
    const s = (size - 4) / (VR * 2);
    c.setTransform(s, 0, 0, s, size / 2, size / 2);   // innentől mm-ben rajzolunk, y lefelé

    // Külső perem + számgyűrű
    const g = c.createRadialGradient(0, -40, 20, 0, 0, VR);
    g.addColorStop(0, '#1E1E26'); g.addColorStop(1, '#101015');
    c.fillStyle = g;
    c.beginPath(); c.arc(0, 0, VR, 0, TAU); c.fill();
    c.strokeStyle = 'rgba(255,255,255,.07)'; c.lineWidth = 1.5;
    c.beginPath(); c.arc(0, 0, VR - 1, 0, TAU); c.stroke();
    c.strokeStyle = 'rgba(0,0,0,.6)'; c.lineWidth = 3;
    c.beginPath(); c.arc(0, 0, R_DOUT + 2, 0, TAU); c.stroke();

    const DARK = '#1C1C22', LIGHT = '#CDBF9E', RED = '#D42A45', GREEN = '#17955C';
    for (let i = 0; i < 20; i++) {
      const mid = -Math.PI / 2 + i * 18 * DEG;
      const a0 = mid - 9 * DEG, a1 = mid + 9 * DEG;
      const dark = i % 2 === 0;
      const base = dark ? DARK : LIGHT, ring = dark ? RED : GREEN;
      c.fillStyle = base; sector(c, R_BULL, R_TIN, a0, a1); c.fill();
      c.fillStyle = ring; sector(c, R_TIN, R_TOUT, a0, a1); c.fill();
      c.fillStyle = base; sector(c, R_TOUT, R_DIN, a0, a1); c.fill();
      c.fillStyle = ring; sector(c, R_DIN, R_DOUT, a0, a1); c.fill();
    }
    c.fillStyle = GREEN; c.beginPath(); c.arc(0, 0, R_BULL, 0, TAU); c.fill();
    c.fillStyle = RED; c.beginPath(); c.arc(0, 0, R_BE, 0, TAU); c.fill();

    // Szizál textúra: apró pöttyök
    const rnd = mulberry(7);
    for (let i = 0; i < 2600; i++) {
      const r = Math.sqrt(rnd()) * R_DOUT, a = rnd() * TAU;
      c.fillStyle = rnd() < 0.5 ? 'rgba(0,0,0,.13)' : 'rgba(255,255,255,.06)';
      c.fillRect(Math.cos(a) * r, Math.sin(a) * r, 0.9, 0.9);
    }
    // Enyhe árnyékolás (fény felülről)
    const sh = c.createRadialGradient(-30, -60, 10, 0, 0, R_DOUT);
    sh.addColorStop(0, 'rgba(255,255,255,.06)'); sh.addColorStop(.7, 'rgba(0,0,0,0)'); sh.addColorStop(1, 'rgba(0,0,0,.25)');
    c.fillStyle = sh; c.beginPath(); c.arc(0, 0, R_DOUT, 0, TAU); c.fill();

    // Drótozás
    c.strokeStyle = 'rgba(205,205,215,.55)';
    c.lineWidth = 0.7;
    for (let i = 0; i < 20; i++) {
      const a = -Math.PI / 2 + (i * 18 - 9) * DEG;
      c.beginPath(); c.moveTo(Math.cos(a) * R_BULL, Math.sin(a) * R_BULL); c.lineTo(Math.cos(a) * R_DOUT, Math.sin(a) * R_DOUT); c.stroke();
    }
    for (const r of [R_BE, R_BULL, R_TIN, R_TOUT, R_DIN, R_DOUT]) { c.beginPath(); c.arc(0, 0, r, 0, TAU); c.stroke(); }

    // Számok
    c.fillStyle = '#E4E4E7';
    c.font = '800 17px -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", Roboto, sans-serif';
    c.textAlign = 'center'; c.textBaseline = 'middle';
    for (let i = 0; i < 20; i++) {
      const a = -Math.PI / 2 + i * 18 * DEG;
      c.fillText(String(SEG[i]), Math.cos(a) * 184, Math.sin(a) * 184 + 0.5);
    }
  }

  /* ───── Hang ───── */
  let actx = null, soundOn = store.get('sound', true);
  function audio() {
    if (!soundOn) return null;
    if (!actx) { try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return null; } }
    if (actx.state === 'suspended') actx.resume();
    return actx;
  }
  function thunk(hard) {
    const a = audio(); if (!a) return;
    const t = a.currentTime;
    const len = 0.09, buf = a.createBuffer(1, Math.floor(a.sampleRate * len), a.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3);
    const src = a.createBufferSource(); src.buffer = buf;
    const f = a.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = hard ? 2400 : 1300;
    const gn = a.createGain(); gn.gain.value = 0.55;
    src.connect(f); f.connect(gn); gn.connect(a.destination); src.start(t);
    const o = a.createOscillator(), og = a.createGain();
    o.frequency.setValueAtTime(170, t); o.frequency.exponentialRampToValueAtTime(70, t + 0.08);
    og.gain.setValueAtTime(0.35, t); og.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
    o.connect(og); og.connect(a.destination); o.start(t); o.stop(t + 0.12);
  }
  function tones(freqs, step, type) {
    const a = audio(); if (!a) return;
    freqs.forEach((fr, i) => {
      const t = a.currentTime + i * step;
      const o = a.createOscillator(), g = a.createGain();
      o.type = type || 'triangle'; o.frequency.value = fr;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.18, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + step * 1.8);
      o.connect(g); g.connect(a.destination); o.start(t); o.stop(t + step * 2);
    });
  }

  /* ───── Játékállapot ───── */
  const cfg = {
    diff: store.get('diff', 1), start: store.get('start', 501), legs: store.get('legs', 1),
    np: store.get('np', 2), mgame: store.get('mgame', '501'), names: store.get('names', ['', '', '', '']),
  };
  let G = null;          // aktuális meccs
  let speed = 1;         // teszthez gyorsítható
  let paused = false;

  function newPlayer(name, color, ai) {
    return { name, color, ai, finished: false, rem: 0, legs: 0, darts: 0, scored: 0, legDarts: 0, target: 1, aim: { x: 0, y: 0 }, high: 0, outs: [], first9: 0 };
  }

  function startMatch(opts) {
    G = {
      mode: opts.mode, game: opts.game, legsToWin: opts.legsToWin || 1, diff: opts.diff || 0,
      players: opts.players, cur: 0, starter: 0, turn: [], turnStart: 0, phase: 'wait',
      stuck: [], fly: null, aiT: 0, opts, legNo: 1,
    };
    startLeg();
    $('hud').hidden = false; $('bottom').hidden = false;
    showOverlay(null);
    paused = false;
    layout();
    if (!store.get('hinted', false) && !curP().ai) $('hint').hidden = false;
  }

  function startLeg() {
    for (const p of G.players) {
      p.rem = G.game === 'clock' ? 0 : G.game;
      p.target = 1; p.legDarts = 0;
    }
    G.cur = G.starter;
    beginTurn();
  }

  const curP = () => G.players[G.cur];

  function beginTurn() {
    G.turn = [];
    G.stuck = [];
    G.turnStart = curP().rem;
    G.phase = 'aim';
    G.aiT = 0.85;
    aimHold = null;
    renderHud();
  }

  // Egy nyíl becsapódott (x, y mm-ben, y felfelé)
  function registerDart(x, y, color) {
    const p = curP();
    const r = scoreAt(x, y);
    G.stuck.push({ x, y, color, t: now() });
    p.darts++; p.legDarts++;
    G.turn.push(r);
    const sp = toScreen(x, y);
    thunk(r.score === 0 ? false : true);
    let popupTxt = r.label === 'BULL' ? 'BULLSEYE!' : r.label;
    let popCol = r.score === 0 ? '#A1A1AA' : (r.mult >= 2 || r.base === 25) ? '#FBBF24' : '#F4F4F5';

    if (G.game === 'clock') {
      const want = p.target === 21 ? 25 : p.target;
      if (r.score > 0 && r.base === want) {
        r.hit = true; p.target++;
        popupTxt = '✓ ' + (want === 25 ? 'Bull' : want);
        popCol = '#4ADE80';
        tones([660], 0.08);
      }
      addPopup(popupTxt, sp.x, sp.y - 18, popCol);
      if (p.target > 21) { p.finished = true; renderHud(); setTimeout(() => clockFinished(p), 650); G.phase = 'wait'; return; }
      renderHud();
      if (G.turn.length >= 3) endTurn();
      else G.phase = 'aim';
      return;
    }

    const nr = p.rem - r.score;
    if (nr < 0 || nr === 1 || (nr === 0 && !r.dbl)) {
      r.bust = true;
      p.rem = G.turnStart;
      addPopup('BESOKALLT!', sp.x, sp.y - 18, '#F87171');
      tones([220, 160], 0.12, 'sawtooth');
      renderHud();
      endTurn('bust');
      return;
    }
    p.rem = nr;
    addPopup(popupTxt, sp.x, sp.y - 18, popCol);
    renderHud();
    if (nr === 0) { legWon(p); return; }
    if (G.turn.length >= 3) endTurn();
    else G.phase = 'aim';
  }

  function turnText() {
    return G.turn.map((r) => (r.score === 0 ? '0' : r.label === 'BULL' ? 'Bull' : r.label)).join(' · ');
  }

  function bookTurn(p, bust) {
    const pts = bust ? 0 : G.turnStart - p.rem;
    p.scored += pts;
    if (pts > p.high) p.high = pts;
    return pts;
  }

  function endTurn(kind) {
    G.phase = 'wait';
    const p = curP();
    const bust = kind === 'bust';
    let headline, small;
    if (G.game === 'clock') {
      const hits = G.turn.filter((r) => r.hit).length;
      headline = hits ? hits + ' találat' : 'Nem talált';
      small = p.name + ' · ' + turnText();
    } else {
      const pts = bookTurn(p, bust);
      headline = bust ? 'Besokallt!' : String(pts);
      small = p.name + ' · ' + turnText();
      if (!bust && pts === 180) headline = '180!';
    }
    if (G.mode === 'multi') {
      setTimeout(() => {
        if (!G || G.phase !== 'wait') return;
        showPass(p, headline, turnText(), bust);
      }, 750 / speed);
    } else {
      setTimeout(() => {
        if (!G) return;
        toast(headline, small, bust ? 'bust' : (headline === '180!' ? 'win' : ''), 1150);
        setTimeout(() => { if (G && G.phase === 'wait') nextPlayer(); }, 1250 / speed);
      }, 450 / speed);
    }
  }

  function nextPlayer() {
    G.cur = (G.cur + 1) % G.players.length;
    beginTurn();
  }

  function legWon(p) {
    G.phase = 'wait';
    bookTurn(p, false);
    const last = G.turn[G.turn.length - 1];
    p.outs.push(G.turnStart);
    p.legs++;
    tones([523, 659, 784, 1047], 0.1);
    const matchOver = p.legs >= G.legsToWin;
    setTimeout(() => {
      if (!G) return;
      toast(matchOver ? p.name + ' nyert!' : 'Leg: ' + p.name, 'Kiszálló: ' + G.turnStart + ' (' + turnText() + ')' + (last && last.label === 'BULL' ? ' — bullseye!' : ''), 'win', 1600);
      setTimeout(() => {
        if (!G) return;
        if (matchOver) endMatch(p);
        else { G.starter = (G.starter + 1) % G.players.length; G.legNo++; startLeg(); }
      }, 1700 / speed);
    }, 500 / speed);
  }

  function clockFinished(p) {
    if (!G) return;
    G.phase = 'over';
    tones([523, 659, 784, 1047], 0.1);
    if (G.mode === 'clock') {
      const best = store.get('clockBest', 0);
      const isBest = !best || p.darts < best;
      if (isBest) store.set('clockBest', p.darts);
      endMatch(p, isBest);
    } else endMatch(p);
  }

  function avg(p) { return p.darts ? (p.scored / p.darts) * 3 : 0; }

  function endMatch(winner, isBest) {
    G.phase = 'over';
    $('hint').hidden = true;
    const title = $('end-title'), sub = $('end-sub');
    let rows = '';
    if (G.game === 'clock') {
      if (G.mode === 'clock') {
        title.textContent = 'Körbe értél!';
        sub.textContent = winner.darts + ' nyílból' + (isBest ? ' — új rekord!' : ' · rekord: ' + store.get('clockBest', winner.darts) + ' nyíl');
      } else {
        title.textContent = winner.name + ' nyert!';
        sub.textContent = 'Elsőként ért körbe ' + winner.darts + ' nyílból.';
      }
      rows = '<div class="tr th"><span>Játékos</span><span>Nyíl</span><span>Célpont</span><span>Talál.%</span></div>';
      for (const p of G.players) {
        const hits = Math.min(21, p.target - 1);
        rows += '<div class="tr' + (p === winner ? ' win' : '') + '"><span>' + esc(p.name) + '</span><span>' + p.darts + '</span><span>' + (p.target > 21 ? 'kész' : p.target === 21 ? 'Bull' : p.target) + '</span><span>' + (p.darts ? Math.round((hits / p.darts) * 100) : 0) + '%</span></div>';
      }
      $('end-again').textContent = 'Újra';
    } else {
      const human = G.players.find((p) => !p.ai);
      if (G.mode === 'ai') {
        const won = winner === human;
        title.textContent = won ? 'Győztél!' : 'A gép nyert';
        sub.textContent = won ? DIFF_NAMES[G.diff] + ' szinten — szép kiszálló!' : 'Legközelebb sikerül! (' + DIFF_NAMES[G.diff] + ')';
        if (won) { const w = store.get('wins', [0, 0, 0, 0]); w[G.diff] = (w[G.diff] || 0) + 1; store.set('wins', w); }
      } else {
        title.textContent = winner.name + ' nyert!';
        sub.textContent = G.game + ' · dupla kiszálló';
      }
      rows = '<div class="tr th"><span>Játékos</span><span>Átlag</span><span>Legjobb</span><span>Nyíl</span></div>';
      for (const p of G.players) {
        rows += '<div class="tr' + (p === winner ? ' win' : '') + '"><span>' + esc(p.name) + (G.legsToWin > 1 ? ' (' + p.legs + ')' : '') + '</span><span>' + avg(p).toFixed(1) + '</span><span>' + p.high + '</span><span>' + p.darts + '</span></div>';
      }
      $('end-again').textContent = 'Visszavágó';
    }
    $('end-table').innerHTML = rows;
    setTimeout(() => { if (G && G.phase === 'over') showOverlay('ov-end'); }, 300);
    updateBest();
  }

  function restartSame() {
    const o = G.opts;
    for (const p of o.players) Object.assign(p, newPlayer(p.name, p.color, p.ai), { aim: p.aim });
    startMatch(o);
  }

  /* ───── Gépi játékos ───── */
  function aiChooseTarget(p, dartsLeft) {
    if (G.game === 'clock') return p.target === 21 ? 'BULL' : 'S' + p.target;
    const rem = p.rem;
    const co = checkout(rem, dartsLeft);
    if (co) return co[0];
    if (rem > 170) return 'T20';
    // Beállító nyíl: hagyjon jó duplát
    let best = null;
    for (const s of SETUP) {
      if (s.l[0] === 'D' || s.l === 'BULL') continue;
      const rest = rem - s.v;
      if (rest < 2) continue;
      const c2 = dartsLeft >= 2 ? checkout(rest, dartsLeft - 1) : null;
      const sub = c2 ? CO[c2.length][rest].c : CO[1][rest] ? CO[1][rest].c + 30 : (rest > 40 ? 40 + rest * 0.1 : 99);
      const c = s.c + sub;
      if (!best || c < best.c) best = { c, l: s.l };
    }
    if (best) return best.l;
    return rem >= 62 ? 'T20' : 'S1';
  }

  function aiThrow() {
    const p = curP();
    const label = aiChooseTarget(p, 3 - G.turn.length);
    const tp = targetPoint(label);
    const sg = G.mode === 'ai' ? DIFF_SIGMA[G.diff] : 15;
    // a bull kisebb szórással (pontosabb célzás egyenesen)
    const x = tp.x + gauss() * sg, y = tp.y + gauss() * sg;
    launch(restX + (Math.random() - 0.5) * 60, restY + 20, x, y, p.color);
  }

  /* ───── Nyíl repülése ───── */
  function launch(sx, sy, x, y, color) {
    G.phase = 'fly';
    G.fly = { sx, sy, x, y, color, t: 0, dur: 0.24 };
  }

  /* ───── Érintés: célzás + pöccintés ───── */
  let aimHold = null;     // { id, sx, sy, ax, ay, t0, samples:[] }
  let fingerX = 0, fingerY = 0;
  const swayPhase = { a: Math.random() * 10, b: Math.random() * 10, c: Math.random() * 10, d: Math.random() * 10 };

  function swayAmp(holdMs) {
    const h = holdMs / 1000;
    return Math.min(12, 3.6 * (1 + Math.max(0, h - 2.2) * 0.5));
  }
  function swayAt(tMs, holdMs) {
    const t = tMs / 1000, A = swayAmp(holdMs);
    return {
      x: A * (Math.sin(t * 1.9 + swayPhase.a) * 0.62 + Math.sin(t * 3.7 + swayPhase.b) * 0.38),
      y: A * (Math.sin(t * 1.4 + swayPhase.c) * 0.58 + Math.sin(t * 4.3 + swayPhase.d) * 0.42),
    };
  }

  function canThrow() { return G && !paused && G.phase === 'aim' && !curP().ai && overlayOpen() === null; }

  cv.addEventListener('pointerdown', (e) => {
    if (!canThrow() || aimHold) return;
    e.preventDefault();
    try { cv.setPointerCapture(e.pointerId); } catch (er) { /* nem baj */ }
    audio();
    const p = curP();
    const t = now();
    aimHold = { id: e.pointerId, sx: e.clientX, sy: e.clientY, ax: p.aim.x, ay: p.aim.y, t0: t, samples: [{ t, x: e.clientX, y: e.clientY }] };
    fingerX = e.clientX; fingerY = e.clientY;
  });
  cv.addEventListener('pointermove', (e) => {
    if (!aimHold || e.pointerId !== aimHold.id) return;
    e.preventDefault();
    const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : null;
    const list = evs && evs.length ? evs : [e];
    for (const ev of list) aimHold.samples.push({ t: ev.timeStamp || now(), x: ev.clientX, y: ev.clientY });
    if (aimHold.samples.length > 60) aimHold.samples.splice(0, aimHold.samples.length - 60);
    fingerX = e.clientX; fingerY = e.clientY;
    const p = curP();
    p.aim.x = clamp(aimHold.ax + (e.clientX - aimHold.sx) / K, -VR, VR);
    p.aim.y = clamp(aimHold.ay - (e.clientY - aimHold.sy) / K, -VR, VR);
  });
  function release(e, cancel) {
    if (!aimHold || e.pointerId !== aimHold.id) return;
    const h = aimHold;
    aimHold = null;
    if (cancel || !canThrow()) return;
    const t = now();
    const S = h.samples;
    const lm = S[S.length - 1];
    if (e.clientX !== lm.x || e.clientY !== lm.y) S.push({ t: Math.max(t, lm.t + 1), x: e.clientX, y: e.clientY });
    const last = S[S.length - 1];
    const stopped = t - last.t > 90;         // megállt az ujj elengedés előtt → nem pöccintés
    let j = S.length - 1;
    while (j > 0 && last.t - S[j].t < 60) j--;
    const dt = Math.max(0.008, (last.t - S[j].t) / 1000);
    const vy = stopped ? 0 : (S[j].y - last.y) / dt;      // felfelé pozitív (px/s)
    const vx = stopped ? 0 : (last.x - S[j].x) / dt;
    const p = curP();
    // a pöccintés kezdete: visszafelé, amíg a pöccintés csúcssebességéhez képest gyorsan mozgott felfelé
    const segV = (k) => { const a = S[k - 1], b = S[k]; return (a.y - b.y) / Math.max(0.004, (b.t - a.t) / 1000); };
    let peak = 0;
    for (let k = S.length - 1; k > 0 && last.t - S[k].t < 200; k--) peak = Math.max(peak, segV(k));
    const thr = Math.max(260, peak * 0.4);
    let k = S.length - 1;
    while (k > 0 && segV(k) > thr) k--;
    const fs = S[k];
    const aimX = clamp(h.ax + (fs.x - h.sx) / K, -VR, VR);
    const aimY = clamp(h.ay - (fs.y - h.sy) / K, -VR, VR);
    if (vy < 420) {
      // nem dobás: csak célzás volt
      p.aim.x = clamp(h.ax + (last.x - h.sx) / K, -VR, VR);
      p.aim.y = clamp(h.ay - (last.y - h.sy) / K, -VR, VR);
      if (last.t - h.t0 < 250 && Math.hypot(last.x - h.sx, last.y - h.sy) < 8) flashHint();
      return;
    }
    p.aim.x = aimX; p.aim.y = aimY;   // a célzás megmarad a következő nyílhoz
    const sw = swayAt(fs.t, fs.t - h.t0);
    let ex = clamp(vx / vy, -0.7, 0.7) * 20;
    let ey = 0;
    if (vy < 900) ey = -((900 - vy) / 480) * 20;
    else if (vy > 4200) ey = Math.min(18, ((vy - 4200) / 2000) * 14);
    const x = aimX + sw.x + ex + gauss() * 1.6;
    const y = aimY + sw.y + ey + gauss() * 1.6;
    if (vy < 900) addPopup('Gyenge pöccintés', W / 2, restY - 20, '#A1A1AA');
    else if (Math.abs(vx / vy) > 0.35) addPopup('Ferde pöccintés', W / 2, restY - 20, '#A1A1AA');
    if (!store.get('hinted', false)) { store.set('hinted', true); }
    $('hint').hidden = true;
    launch(last.x, last.y, x, y, p.color);
  }
  cv.addEventListener('pointerup', (e) => release(e, false));
  cv.addEventListener('pointercancel', (e) => release(e, true));

  let hintTimer = 0;
  function flashHint() {
    const h = $('hint');
    h.hidden = false;
    clearTimeout(hintTimer);
    hintTimer = setTimeout(() => { if (store.get('hinted', false)) h.hidden = true; }, 2200);
  }

  /* ───── Felugró feliratok ───── */
  const popups = [];
  function addPopup(text, x, y, color) { popups.push({ text, x, y, color, t: 0 }); }

  let toastTimer = 0;
  function toast(head, small, cls, ms) {
    const el = $('toast');
    el.className = 'toast' + (cls ? ' ' + cls : '');
    el.innerHTML = '<b>' + esc(head) + '</b>' + (small ? '<span>' + esc(small) + '</span>' : '');
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, (ms || 1200) / speed);
  }

  /* ───── HUD ───── */
  function renderHud() {
    if (!G) return;
    const row = $('players');
    row.className = 'board-row n' + G.players.length;
    let html = '';
    G.players.forEach((p, i) => {
      let big, meta;
      if (G.game === 'clock') {
        big = p.target > 21 ? '✓' : p.target === 21 ? 'Bull' : '→ ' + p.target;
        meta = p.darts + ' nyíl';
      } else {
        big = p.rem;
        meta = 'átl. ' + avg(p).toFixed(1);
        if (G.legsToWin > 1) meta += ' <span class="legs">' + '●'.repeat(p.legs) + '○'.repeat(G.legsToWin - p.legs) + '</span>';
      }
      html += '<div class="pl' + (i === G.cur ? ' cur' : '') + '"><div class="nm"><span class="dot" style="background:' + p.color + '"></span>' + esc(p.name) + '</div><div class="rem">' + big + '</div><div class="meta">' + meta + '</div></div>';
    });
    row.innerHTML = html;

    const slots = $('slots').children;
    let sum = 0;
    for (let i = 0; i < 3; i++) {
      const r = G.turn[i], el = slots[i];
      el.className = 'slot';
      if (r) {
        el.textContent = r.score === 0 ? '0' : r.label === 'BULL' ? 'Bull' : r.label;
        if (r.score === 0) el.classList.add('miss');
        else if (r.bust) el.classList.add('bust');
        else if (r.mult >= 2 || r.base === 25 || r.hit) el.classList.add('hot');
        sum += r.score;
      } else {
        el.textContent = '';
        if (i === G.turn.length && G.phase !== 'over') el.classList.add('next');
      }
    }
    const p = curP();
    const bust = G.turn.some((r) => r.bust);
    $('turn-sum').textContent = G.game === 'clock' ? G.turn.filter((r) => r.hit).length + '✓' : bust ? '0' : sum;

    let info;
    const left = 3 - G.turn.length;
    if (G.game === 'clock') {
      info = p.target > 21 ? 'Kész!' : 'Célpont: <b>' + (p.target === 21 ? 'Bull' : p.target) + '</b> · ' + (p.ai ? '' : esc(p.name));
    } else if (bust) info = '<b>Besokallás</b> — a kör nem számít';
    else if (p.rem === 0) info = '<b>Kiszállt!</b>';
    else {
      const co = left > 0 ? checkout(p.rem, left) : null;
      if (co) info = 'Kiszálló: <b>' + co.join('  ') + '</b>';
      else if (p.rem <= 170 && left > 0) info = 'Ennyi nyílból nincs kiszálló (' + p.rem + ')';
      else info = esc(p.name) + ' · még ' + p.rem + ' pont';
    }
    $('info').innerHTML = info;
  }

  /* ───── Képernyők ───── */
  const OVERLAYS = ['ov-start', 'ov-ai', 'ov-multi', 'ov-help', 'ov-pause', 'ov-pass', 'ov-end'];
  let helpReturn = 'ov-start';
  function showOverlay(id) { for (const o of OVERLAYS) $(o).hidden = o !== id; }
  function overlayOpen() { for (const o of OVERLAYS) if (!$(o).hidden) return o; return null; }

  function showPass(p, headline, detail, bust) {
    if (paused) { G.passPending = [p, headline, detail, bust]; return; }
    G.passPending = null;
    const n = G.players[(G.cur + 1) % G.players.length];
    $('pass-who').textContent = p.name + ' köre';
    $('pass-sum').textContent = (detail || '—') + '  =  ' + headline;
    $('pass-sum').style.color = bust ? '#F87171' : '';
    $('pass-next').textContent = n.name;
    $('pass-next').style.color = n.color;
    let sub;
    if (G.game === 'clock') sub = 'Célpont: ' + (n.target === 21 ? 'Bull' : n.target);
    else { const co = checkout(n.rem, 3); sub = 'Még ' + n.rem + ' pont' + (co ? ' · kiszálló: ' + co.join(' ') : ''); }
    $('pass-sub').textContent = sub + ' — add át neki a telefont!';
    showOverlay('ov-pass');
  }

  function setChips(group, val) {
    document.querySelectorAll('.chips[data-group="' + group + '"] .chip').forEach((b) => b.classList.toggle('on', b.dataset.v === String(val)));
  }
  document.querySelectorAll('.chips').forEach((box) => {
    box.addEventListener('click', (e) => {
      const b = e.target.closest('.chip'); if (!b) return;
      const g = box.dataset.group, v = b.dataset.v;
      if (g === 'diff') cfg.diff = +v;
      else if (g === 'start') cfg.start = +v;
      else if (g === 'legs') cfg.legs = +v;
      else if (g === 'np') { cfg.np = +v; renderNames(); }
      else if (g === 'mgame') cfg.mgame = v;
      setChips(g, v);
    });
  });
  function renderNames() {
    const box = $('names');
    readNames();
    let h = '';
    for (let i = 0; i < cfg.np; i++) h += '<input maxlength="12" data-i="' + i + '" placeholder="' + (i + 1) + '. játékos" value="' + esc(cfg.names[i] || '') + '" autocomplete="off" enterkeyhint="done">';
    box.innerHTML = h;
  }
  function readNames() {
    $('names').querySelectorAll('input').forEach((inp) => { cfg.names[+inp.dataset.i] = inp.value.trim(); });
  }

  function updateBest() {
    const b = store.get('clockBest', 0), w = store.get('wins', [0, 0, 0, 0]);
    const parts = [];
    const tw = w.reduce((a, c) => a + (c || 0), 0);
    if (tw) parts.push('Győzelmek a gép ellen: ' + tw);
    if (b) parts.push('Körbe rekord: ' + b + ' nyíl');
    $('best').textContent = parts.join(' · ');
  }

  $('m-ai').onclick = () => { setChips('diff', cfg.diff); setChips('start', cfg.start); setChips('legs', cfg.legs); showOverlay('ov-ai'); };
  $('m-multi').onclick = () => { setChips('np', cfg.np); setChips('mgame', cfg.mgame); renderNames(); showOverlay('ov-multi'); };
  $('m-clock').onclick = () => startClock();
  $('m-help').onclick = () => { helpReturn = 'ov-start'; showOverlay('ov-help'); };
  document.querySelectorAll('[data-back]').forEach((b) => { b.onclick = () => showOverlay(b.closest('#ov-help') ? helpReturn : 'ov-start'); });

  function startAI(diff, start, legs) {
    cfg.diff = diff; cfg.start = start; cfg.legs = legs;
    store.set('diff', diff); store.set('start', start); store.set('legs', legs);
    const me = newPlayer('Te', COLORS[0], false);
    const bot = newPlayer(BOT_NAMES[diff], COLORS[1], true);
    startMatch({ mode: 'ai', game: start, legsToWin: legs, diff, players: [me, bot] });
  }
  function startMulti(np, game, names) {
    const players = [];
    for (let i = 0; i < np; i++) players.push(newPlayer((names && names[i]) || (i + 1) + '. játékos', COLORS[i], false));
    startMatch({ mode: 'multi', game: game === 'clock' ? 'clock' : +game, legsToWin: 1, players });
  }
  function startClock() {
    startMatch({ mode: 'clock', game: 'clock', players: [newPlayer('Te', COLORS[0], false)] });
  }

  $('ai-go').onclick = () => startAI(cfg.diff, cfg.start, cfg.legs);
  $('multi-go').onclick = () => {
    readNames();
    store.set('np', cfg.np); store.set('mgame', cfg.mgame); store.set('names', cfg.names);
    startMulti(cfg.np, cfg.mgame, cfg.names);
  };
  $('pause').onclick = () => {
    if (!G || G.phase === 'over') return;
    paused = true; aimHold = null;
    $('pause-sub').textContent = G.mode === 'ai' ? G.game + ' · ' + DIFF_NAMES[G.diff] : G.mode === 'clock' ? 'Körbe gyakorlás' : (G.game === 'clock' ? 'Körbe' : G.game) + ' · ' + G.players.length + ' játékos';
    $('p-sound').textContent = 'Hang: ' + (soundOn ? 'be' : 'ki');
    showOverlay('ov-pause');
  };
  $('resume').onclick = () => {
    paused = false; showOverlay(null);
    if (G && G.passPending) showPass.apply(null, G.passPending);
  };
  $('p-restart').onclick = () => { if (G) restartSame(); };
  $('p-menu').onclick = () => toMenu();
  $('p-help').onclick = () => { helpReturn = 'ov-pause'; showOverlay('ov-help'); };
  $('p-sound').onclick = () => { soundOn = !soundOn; store.set('sound', soundOn); $('p-sound').textContent = 'Hang: ' + (soundOn ? 'be' : 'ki'); };
  $('pass-go').onclick = () => { showOverlay(null); if (G && G.phase === 'wait') nextPlayer(); };
  $('end-again').onclick = () => { if (G) restartSame(); };
  $('end-menu').onclick = () => toMenu();

  function toMenu() {
    G = null; paused = false; aimHold = null;
    $('hud').hidden = true; $('bottom').hidden = true; $('toast').hidden = true; $('hint').hidden = true;
    updateBest();
    showOverlay('ov-start');
    layout();
  }

  /* ───── Rajzolás ───── */
  function drawDart(x, y, s, color, alpha) {
    // hegy az (x,y)-ban, a test lefelé-jobbra áll ki (enyhe perspektíva)
    const L = 30 * s;
    const dx = 0.2 * L, dy = L;
    ctx.save();
    ctx.globalAlpha = alpha == null ? 1 : alpha;
    ctx.lineCap = 'round';
    // árnyék
    ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = 2.6 * s;
    ctx.beginPath(); ctx.moveTo(x + 1, y + 1); ctx.lineTo(x + dx + 5 * s, y + dy * 0.85 + 3 * s); ctx.stroke();
    // hegy
    ctx.strokeStyle = '#D4D4D8'; ctx.lineWidth = 1.2 * s;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + dx * 0.25, y + dy * 0.25); ctx.stroke();
    // barrel
    ctx.strokeStyle = '#71717A'; ctx.lineWidth = 3.6 * s;
    ctx.beginPath(); ctx.moveTo(x + dx * 0.25, y + dy * 0.25); ctx.lineTo(x + dx * 0.55, y + dy * 0.55); ctx.stroke();
    ctx.strokeStyle = '#A1A1AA'; ctx.lineWidth = 1.2 * s;
    ctx.beginPath(); ctx.moveTo(x + dx * 0.27 - 0.8 * s, y + dy * 0.27); ctx.lineTo(x + dx * 0.53 - 0.8 * s, y + dy * 0.53); ctx.stroke();
    // szár
    ctx.strokeStyle = '#27272A'; ctx.lineWidth = 2 * s;
    ctx.beginPath(); ctx.moveTo(x + dx * 0.55, y + dy * 0.55); ctx.lineTo(x + dx * 0.82, y + dy * 0.82); ctx.stroke();
    // toll (két szárny)
    const fx = x + dx * 0.72, fy = y + dy * 0.72, ex = x + dx, ey = y + dy;
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.moveTo(fx, fy); ctx.lineTo(ex - 7 * s, ey + 1 * s); ctx.lineTo(ex, ey); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(fx, fy); ctx.lineTo(ex + 6 * s, ey - 3 * s); ctx.lineTo(ex, ey); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.25)';
    ctx.beginPath(); ctx.moveTo(fx, fy); ctx.lineTo(ex - 3 * s, ey + 0.5 * s); ctx.lineTo(ex, ey); ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  function drawReticle(x, y, active, color) {
    ctx.save();
    const r = active ? 11 : 9;
    ctx.lineWidth = 3.2; ctx.strokeStyle = 'rgba(0,0,0,.55)';
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.stroke();
    ctx.lineWidth = 1.8; ctx.strokeStyle = active ? '#fff' : 'rgba(255,255,255,.55)';
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x - r - 6, y); ctx.lineTo(x - 4, y); ctx.moveTo(x + 4, y); ctx.lineTo(x + r + 6, y);
    ctx.moveTo(x, y - r - 6); ctx.lineTo(x, y - 4); ctx.moveTo(x, y + 4); ctx.lineTo(x, y + r + 6);
    ctx.stroke();
    ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x, y, 2, 0, TAU); ctx.fill();
    ctx.restore();
  }

  function highlightSegment(n, tms) {
    const a = 0.18 + 0.12 * Math.sin(tms / 260);
    ctx.save();
    ctx.translate(bcx, bcy);
    ctx.fillStyle = 'rgba(74,222,128,' + a.toFixed(3) + ')';
    if (n === 25) { ctx.beginPath(); ctx.arc(0, 0, R_BULL * K, 0, TAU); ctx.fill(); }
    else {
      const i = SEG.indexOf(n);
      const mid = -Math.PI / 2 + i * 18 * DEG;
      sector(ctx, R_BULL * K, R_DOUT * K, mid - 9 * DEG, mid + 9 * DEG); ctx.fill();
      ctx.strokeStyle = 'rgba(74,222,128,.8)'; ctx.lineWidth = 2; ctx.stroke();
    }
    ctx.restore();
  }

  let lastT = now();
  function frame() {
    const t = now();
    const dt = Math.min(0.05, (t - lastT) / 1000) * speed;
    lastT = t;
    update(dt);
    draw(t);
    requestAnimationFrame(frame);
  }

  function update(dt) {
    for (let i = popups.length - 1; i >= 0; i--) { popups[i].t += dt; if (popups[i].t > 1.1) popups.splice(i, 1); }
    if (!G || paused) return;
    if (G.fly) {
      G.fly.t += dt;
      if (G.fly.t >= G.fly.dur) {
        const f = G.fly; G.fly = null;
        registerDart(f.x, f.y, f.color);
      }
    } else if (G.phase === 'aim' && curP().ai && overlayOpen() === null) {
      G.aiT -= dt;
      if (G.aiT <= 0) { G.aiT = 0.75; aiThrow(); }
    }
  }

  function draw(t) {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    // fal: sötét, spotlámpa a tábla mögött
    const bg = ctx.createRadialGradient(bcx, bcy, RPX * 0.6, bcx, bcy, Math.max(W, H));
    bg.addColorStop(0, '#1C1A22'); bg.addColorStop(0.45, '#121116'); bg.addColorStop(1, '#0B0B0E');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    // tábla árnyéka + kép
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 30; ctx.shadowOffsetY = 10;
    ctx.fillStyle = '#0d0d10'; ctx.beginPath(); ctx.arc(bcx, bcy, RPX, 0, TAU); ctx.fill();
    ctx.restore();
    if (boardImg) ctx.drawImage(boardImg, bcx - RPX - 2 / DPR, bcy - RPX - 2 / DPR, (boardImg.width) / DPR, (boardImg.height) / DPR);

    if (G && G.game === 'clock' && G.phase !== 'over') {
      const p = curP();
      if (p.target <= 21) highlightSegment(p.target === 21 ? 25 : p.target, t);
    }

    const ds = Math.max(0.75, Math.min(1.25, K * 1.05));
    if (G) {
      for (const d of G.stuck) { const s = toScreen(d.x, d.y); drawDart(s.x, s.y, ds, d.color); }
      if (G.fly) {
        const f = G.fly, u = Math.min(1, f.t / f.dur), e = 1 - Math.pow(1 - u, 2);
        const to = toScreen(f.x, f.y);
        const x = f.sx + (to.x - f.sx) * e;
        const y = f.sy + (to.y - f.sy) * e - Math.sin(Math.PI * u) * 46;
        drawDart(x, y, ds * (2.3 - 1.3 * e), f.color);
      }
      const p = curP();
      if (G.phase === 'aim' && !p.ai && !paused) {
        if (aimHold) {
          const sw = swayAt(t, t - aimHold.t0);
          const s = toScreen(p.aim.x + sw.x, p.aim.y + sw.y);
          drawReticle(s.x, s.y, true, p.color);
          drawDart(fingerX - 6, fingerY - 56, ds * 2, p.color, 0.95);
        } else {
          const s = toScreen(p.aim.x, p.aim.y);
          drawReticle(s.x, s.y, false, p.color);
          const bob = Math.sin(t / 380) * 3;
          drawDart(restX - 4, restY - 26 + bob, ds * 1.7, p.color, 0.9);
        }
      } else if (G.phase === 'aim' && p.ai && !G.fly) {
        drawDart(restX - 4, restY - 26, ds * 1.7, p.color, 0.5);
      }
    }

    // felugró feliratok
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const pp of popups) {
      const a = Math.max(0, 1 - pp.t / 1.1);
      ctx.globalAlpha = a;
      ctx.font = '900 20px -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", Roboto, sans-serif';
      ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,.7)';
      const y = pp.y - pp.t * 34;
      ctx.strokeText(pp.text, pp.x, y);
      ctx.fillStyle = pp.color; ctx.fillText(pp.text, pp.x, y);
    }
    ctx.globalAlpha = 1;
  }

  /* ───── Billentyűzet (asztali gép) ───── */
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (G && !paused && G.phase !== 'over') $('pause').click();
      else if (paused) $('resume').click();
    }
  });

  /* ───── Teszt-hook ───── */
  window.__game = {
    scoreAt, checkout, targetPoint,
    get state() { return G; },
    set speed(v) { speed = v; },
    startAI, startMulti, startClock,
    // programozott dobás a tábla egy pontjára (mm, y felfelé), szórás nélkül
    throwAt(x, y) { if (!canThrow()) return false; launch(restX, restY, x, y, curP().color); return true; },
    passGo() { $('pass-go').click(); },
    layoutInfo() { return { bcx, bcy, K, RPX, restX, restY }; },
  };

  resize();
  updateBest();
  showOverlay('ov-start');
  requestAnimationFrame(frame);
})();
