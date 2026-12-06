// Darts — klasszikus darts telefonra.
// Dobás: a nyíl az ujjad alatt van (vízszintesen követi), felfelé pöccintéssel dobsz. A pöccintés sebessége
// adja a dobás erejét (valódi hajítási fizika, 2,37 m-es táv), az oldalirány a ferdeséget.
// Módok: 501/301 gép ellen, többen egy telefonon (2–4 fő), Körbe gyakorlás, online (2–4 telefon, házigazda-alapú).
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
  let bcx = 0, bcy = 0, K = 1, RPX = 100, restX = 0, restY = 0, DE = 1, YC = 0;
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
    restY = Math.max(bcy + RPX * 0.72, botT - 112);   // a nyugvó nyíl hegye (a teste lefelé kifér a sáv fölé)
    setupCamera();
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

  /* ───── Dobásfizika ───── */
  // Valódi hajítás: a tábla 2,37 m-re van, a nyíl 15°-os szögben indul a tábla közepe alól.
  // A pöccintés felfelé irányú sebessége (képernyőmagasság/s → m/s) adja a nyíl sebességét:
  // gyengén → lent ér célba (vagy a tábla alatt), erősen → fent (vagy fölötte). Nincs automatikus korrekció.
  const PH = {
    Z: 2.37, G: 9.81, TH: 15 * DEG, Y0: -0.06, LEN: 0.155,
    SCREEN_M: 0.14,     // a képernyő magassága „méterben” — így minden telefonon hasonló az érzés
    HS_MID: 0.42,       // ekkora kézsebesség (m/s ≈ 3 képernyő/s) a tábla közepére visz
    GAIN: 4.1,          // nyílsebesség-változás (m/s) per kézsebesség (m/s)
    SKEW_MM: 210,       // oldalirányú pöccintés hatása (mm / (vx/vy))
  };
  const COS = Math.cos(PH.TH), SIN = Math.sin(PH.TH), TAN = Math.tan(PH.TH);
  const yAtBoard = (v) => { const t = PH.Z / (v * COS); return PH.Y0 + v * SIN * t - 0.5 * PH.G * t * t; };
  const vForY = (y) => { const d = PH.Y0 + PH.Z * TAN - y; return d <= 0.004 ? 60 : Math.sqrt((PH.G * PH.Z * PH.Z) / (2 * COS * COS * d)); };
  const V_MID = vForY(0);
  const dartSpeed = (hs) => Math.max(2.2, V_MID + PH.GAIN * (hs - PH.HS_MID));
  const FLY_SLOW = 1.45;   // a repülés kicsit lassítva látszik (szebb)

  // Kamera: a szem DE méterrel a dobóvonal mögött, YC magasságban (a tábla síkjában K px/mm a lépték)
  function proj(X, Y, Z) {
    const sc = K * 1000 * (PH.Z + DE) / Math.max(0.05, Z + DE);
    return { x: bcx + X * sc, y: bcy - (Y - YC) * sc - YC * K * 1000, s: sc };
  }
  function setupCamera() {
    DE = 2.0;
    const sc0 = K * 1000 * (PH.Z + DE) / DE;
    // a nyíl hegye a dobóvonalon (Z=0, Y=Y0) a nyugalmi helyre (restY) essen
    YC = (restY - bcy + PH.Y0 * sc0) / (sc0 - K * 1000);
  }

  // Repülés a tábla (x, y) mm pontjába; startSX: a kiindulás képernyő-x-e (null = egyenesen alatta)
  function makeFlight(xmm, ymm, startSX, color, onLand) {
    const X = xmm / 1000, Y = ymm / 1000;
    const v = vForY(Y), vz = v * COS, T = PH.Z / vz;
    const s0 = K * 1000 * (PH.Z + DE) / DE;
    const X0 = startSX == null ? X * DE / (PH.Z + DE) : (startSX - bcx) / s0;
    return { X0, vx: (X - X0) / T, vy0: v * SIN, vz, T, t: 0, color, x: xmm, y: ymm, onLand, wob: Math.random() * 6, v };
  }
  const flightPos = (f, t) => ({ X: f.X0 + f.vx * t, Y: PH.Y0 + f.vy0 * t - 0.5 * PH.G * t * t, Z: f.vz * t });
  function flightDir(f, t, wobble) {
    let dx = f.vx, dy = f.vy0 - PH.G * t, dz = f.vz;
    const n = Math.hypot(dx, dy, dz); dx /= n; dy /= n; dz /= n;
    if (wobble) { const e = Math.exp(-t * 6); dx += 0.06 * Math.sin(t * 52 + f.wob) * e; dy += 0.045 * Math.cos(t * 43 + f.wob) * e; }
    return { dx, dy, dz };
  }
  // A beállt nyíl iránya (determinisztikus, hogy minden telefonon ugyanúgy álljon)
  function stuckDir(xmm, ymm) {
    const f = makeFlight(xmm, ymm, null);
    const d = flightDir(f, f.T, false);
    d.dx += Math.sin(xmm * 12.99 + ymm * 7.13) * 0.05;
    d.dy += Math.cos(xmm * 4.71 - ymm * 9.37) * 0.04;
    return d;
  }
  const offBoard = (x, y) => Math.hypot(x, y) > VR + 4;

  // Emberi dobás a mért pöccintésből (ujj x-e, sebesség px/s; vy felfelé pozitív)
  function computeThrow(fx, vxPx, vyPx, noise) {
    const hs = (vyPx / H) * PH.SCREEN_M;
    const v = dartSpeed(hs);
    const n = noise === false ? 0 : 1;
    const skew = clamp(vxPx / vyPx, -0.8, 0.8);
    const x = (fx - bcx) / K + skew * PH.SKEW_MM + gauss() * 1.5 * n;
    const y = yAtBoard(v) * 1000 + gauss() * 1.5 * n;
    return { x, y, v, hs };
  }

  /* ───── Játékállapot ───── */
  const cfg = {
    diff: store.get('diff', 1), start: store.get('start', 501), legs: store.get('legs', 1),
    np: store.get('np', 2), mgame: store.get('mgame', '501'), names: store.get('names', ['', '', '', '']),
    ogame: store.get('ogame', '501'), olegs: store.get('olegs', 1), obot: store.get('obot', -1),
  };
  let G = null;          // aktuális meccs (online módban: a kapott állásból épített nézet)
  let speed = 1;         // teszthez gyorsítható
  let paused = false;
  const falls = [];      // leeső nyilak (csak látvány)

  function newPlayer(name, color, ai) {
    return { name, color, ai, finished: false, rem: 0, legs: 0, darts: 0, scored: 0, legDarts: 0, target: 1, high: 0 };
  }

  function startMatch(opts) {
    G = {
      mode: opts.mode, game: opts.game, legsToWin: opts.legsToWin || 1, diff: opts.diff || 0,
      players: opts.players, cur: 0, starter: 0, turn: [], turnStart: 0, phase: 'wait',
      stuck: [], fly: null, aiT: 0, opts, legNo: 1,
    };
    startLeg();
    enterGameUi();
    if (!store.get('hinted2', false) && !curP().ai) $('hint').hidden = false;
  }
  function enterGameUi() {
    $('hud').hidden = false; $('bottom').hidden = false;
    showOverlay(null);
    paused = false;
    layout();
  }

  function startLeg() {
    for (const p of G.players) { p.rem = G.game === 'clock' ? 0 : G.game; p.target = 1; p.legDarts = 0; }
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
    hold = null;
    renderHud();
  }

  // Egy nyíl becsapódott (x, y mm-ben, y felfelé) — helyi játék
  function registerDart(x, y, color) {
    const p = curP();
    const r = scoreAt(x, y);
    landFx(x, y, color, r);
    if (!offBoard(x, y)) G.stuck.push({ x, y, color, dir: stuckDir(x, y) });
    p.darts++; p.legDarts++;
    G.turn.push(r);

    if (G.game === 'clock') {
      const want = p.target === 21 ? 25 : p.target;
      if (r.score > 0 && r.base === want) { r.hit = true; p.target++; tones([660], 0.08); }
      if (p.target > 21) { p.finished = true; renderHud(); setTimeout(() => clockFinished(p), 650); G.phase = 'wait'; return; }
      renderHud();
      if (G.turn.length >= 3) endTurn(); else G.phase = 'aim';
      return;
    }
    const nr = p.rem - r.score;
    if (nr < 0 || nr === 1 || (nr === 0 && !r.dbl)) {
      r.bust = true;
      p.rem = G.turnStart;
      bustFx(x, y);
      renderHud();
      endTurn('bust');
      return;
    }
    p.rem = nr;
    renderHud();
    if (nr === 0) { legWon(p); return; }
    if (G.turn.length >= 3) endTurn(); else G.phase = 'aim';
  }

  // Becsapódás látvány + hang (helyi és online közös)
  function landFx(x, y, color, r, clockHit) {
    const sp = toScreen(x, y);
    if (offBoard(x, y)) {
      const f = makeFlight(x, y, null);
      falls.push({ X: x / 1000, Y: y / 1000, vy: f.vy0 - PH.G * f.T, t: 0, color, dir: flightDir(f, f.T, false), spin: (Math.random() - 0.5) * 6 });
      thunk(false);
      const txt = y < -VR ? 'Túl gyenge' : y > VR ? 'Túl erős' : 'Mellé';
      addPopup(txt, clamp(sp.x, 70, W - 70), clamp(sp.y, bcy - RPX + 20, bcy + RPX - 20), '#A1A1AA');
      return;
    }
    thunk(r.score > 0);
    let txt = r.score === 0 ? 'Mellé' : r.label === 'BULL' ? 'BULLSEYE!' : r.label;
    let col = r.score === 0 ? '#A1A1AA' : (r.mult >= 2 || r.base === 25) ? '#FBBF24' : '#F4F4F5';
    if (clockHit || r.hit) { txt = '✓ ' + (r.base === 25 ? 'Bull' : r.base); col = '#4ADE80'; }
    addPopup(txt, sp.x, sp.y - 26, col);
  }
  function bustFx(x, y) {
    const sp = toScreen(clamp(x, -VR, VR), clamp(y, -VR, VR));
    addPopup('BESOKALLT!', sp.x, sp.y - 50, '#F87171');
    tones([220, 160], 0.12, 'sawtooth');
  }

  function turnText(turn) {
    return (turn || G.turn).map((r) => (r.score === 0 ? '0' : r.label === 'BULL' ? 'Bull' : r.label)).join(' · ');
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
    const g = G;
    if (G.mode === 'multi') {
      setTimeout(() => { if (G === g && G.phase === 'wait') showPass(p, headline, turnText(), bust); }, 750 / speed);
    } else {
      setTimeout(() => {
        if (G !== g) return;
        toast(headline, small, bust ? 'bust' : (headline === '180!' ? 'win' : ''), 1150);
        setTimeout(() => { if (G === g && G.phase === 'wait') nextPlayer(); }, 1250 / speed);
      }, 450 / speed);
    }
  }

  function nextPlayer() { G.cur = (G.cur + 1) % G.players.length; beginTurn(); }

  function legWon(p) {
    G.phase = 'wait';
    bookTurn(p, false);
    const last = G.turn[G.turn.length - 1];
    p.legs++;
    tones([523, 659, 784, 1047], 0.1);
    const matchOver = p.legs >= G.legsToWin;
    const g = G;
    setTimeout(() => {
      if (G !== g) return;
      toast(matchOver ? p.name + ' nyert!' : 'Leg: ' + p.name, 'Kiszálló: ' + G.turnStart + ' (' + turnText() + ')' + (last && last.label === 'BULL' ? ' — bullseye!' : ''), 'win', 1600);
      setTimeout(() => {
        if (G !== g) return;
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

  function tableHtml(players, game, legsToWin, winner) {
    let rows = '';
    if (game === 'clock') {
      rows = '<div class="tr th"><span>Játékos</span><span>Nyíl</span><span>Cél</span><span>Talál.</span></div>';
      for (const p of players) {
        const hits = Math.min(21, p.target - 1);
        rows += '<div class="tr' + (p === winner ? ' win' : '') + '"><span>' + esc(p.name) + '</span><span>' + p.darts + '</span><span>' + (p.target > 21 ? 'kész' : p.target === 21 ? 'Bull' : p.target) + '</span><span>' + (p.darts ? Math.round((hits / p.darts) * 100) : 0) + '%</span></div>';
      }
    } else {
      rows = '<div class="tr th"><span>Játékos</span><span>Átlag</span><span>Legjobb</span><span>Nyíl</span></div>';
      for (const p of players) {
        rows += '<div class="tr' + (p === winner ? ' win' : '') + '"><span>' + esc(p.name) + (legsToWin > 1 ? ' (' + p.legs + ')' : '') + '</span><span>' + avg(p).toFixed(1) + '</span><span>' + p.high + '</span><span>' + p.darts + '</span></div>';
      }
    }
    return rows;
  }

  function endMatch(winner, isBest) {
    G.phase = 'over';
    $('hint').hidden = true;
    const title = $('end-title'), sub = $('end-sub');
    if (G.game === 'clock') {
      if (G.mode === 'clock') {
        title.textContent = 'Körbe értél!';
        sub.textContent = winner.darts + ' nyílból' + (isBest ? ' — új rekord!' : ' · rekord: ' + store.get('clockBest', winner.darts) + ' nyíl');
      } else {
        title.textContent = winner.name + ' nyert!';
        sub.textContent = 'Elsőként ért körbe ' + winner.darts + ' nyílból.';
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
      $('end-again').textContent = 'Visszavágó';
    }
    $('end-again').hidden = false;
    $('end-menu').textContent = 'Főmenü';
    $('end-table').innerHTML = tableHtml(G.players, G.game, G.legsToWin, winner);
    const g = G;
    setTimeout(() => { if (G === g && G.phase === 'over') showOverlay('ov-end'); }, 300);
    updateBest();
  }

  function restartSame() {
    const o = G.opts;
    for (const p of o.players) Object.assign(p, newPlayer(p.name, p.color, p.ai));
    startMatch(o);
  }

  /* ───── Gépi játékos ───── */
  function aiChooseTarget(p, dartsLeft, game) {
    if (game === 'clock') return p.target === 21 ? 'BULL' : 'S' + p.target;
    const rem = p.rem;
    const co = checkout(rem, dartsLeft);
    if (co) return co[0];
    if (rem > 170) return 'T20';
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
  function aiLanding(p, dartsLeft, game, sigma) {
    const tp = targetPoint(aiChooseTarget(p, dartsLeft, game));
    return { x: tp.x + gauss() * sigma, y: tp.y + gauss() * sigma };
  }

  function aiThrow() {
    const p = curP();
    const l = aiLanding(p, 3 - G.turn.length, G.game, G.mode === 'ai' ? DIFF_SIGMA[G.diff] : 15);
    launch(makeFlight(l.x, l.y, restX + (Math.random() - 0.5) * 70, p.color, (f) => registerDart(f.x, f.y, f.color)));
  }

  function launch(f) { G.phase = 'fly'; G.fly = f; }

  /* ───── Érintés: a nyíl az ujj alatt, felfelé pöccintés ───── */
  let hold = null;        // { id, t0, samples:[] }
  let fingerX = 0;

  function myTurn() {
    if (!G) return false;
    if (G.mode === 'online') { const p = curP(); return !!(p && room && p.pid === room.me && !p.bot && !p.away && !onl.waiting); }
    return !curP().ai;
  }
  function canThrow() { return G && !paused && G.phase === 'aim' && !G.fly && myTurn() && overlayOpen() === null; }

  cv.addEventListener('pointerdown', (e) => {
    if (!canThrow() || hold) return;
    e.preventDefault();
    try { cv.setPointerCapture(e.pointerId); } catch (er) { /* nem baj */ }
    audio();
    const t = now();
    hold = { id: e.pointerId, t0: t, samples: [{ t, x: e.clientX, y: e.clientY }] };
    fingerX = e.clientX;
  });
  cv.addEventListener('pointermove', (e) => {
    if (!hold || e.pointerId !== hold.id) return;
    e.preventDefault();
    const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : null;
    const list = evs && evs.length ? evs : [e];
    for (const ev of list) hold.samples.push({ t: ev.timeStamp || now(), x: ev.clientX, y: ev.clientY });
    if (hold.samples.length > 80) hold.samples.splice(0, hold.samples.length - 80);
    // a nyíl csak vízszintesen követi az ujjat, amíg nem pöccint
    const v = recentVy(hold.samples, 50);
    if (v < 0.5 * H) fingerX = e.clientX;
  });

  // Felfelé mutató sebesség (px/s) az utolsó ms ezredmásodpercből, lineáris illesztéssel
  function fit(S, ms) {
    const tEnd = S[S.length - 1].t;
    let pts = S.filter((p) => tEnd - p.t <= ms);
    if (pts.length < 3) pts = S.slice(-3);
    if (pts.length < 2) return { vx: 0, vy: 0 };
    const n = pts.length, t0 = pts[0].t;
    let st = 0, sx = 0, sy = 0, stt = 0, stx = 0, sty = 0;
    for (const p of pts) { const t = (p.t - t0) / 1000; st += t; sx += p.x; sy += p.y; stt += t * t; stx += t * p.x; sty += t * p.y; }
    const den = n * stt - st * st;
    if (den <= 1e-9) return { vx: 0, vy: 0 };
    return { vx: (n * stx - st * sx) / den, vy: -(n * sty - st * sy) / den };
  }
  const recentVy = (S, ms) => (S.length < 2 ? 0 : fit(S, ms).vy);

  function release(e, cancel) {
    if (!hold || e.pointerId !== hold.id) return;
    const h = hold;
    hold = null;
    if (cancel || !canThrow()) return;
    const t = now();
    const S = h.samples;
    const lm = S[S.length - 1];
    if (e.clientX !== lm.x || e.clientY !== lm.y) S.push({ t: Math.max(t, lm.t + 1), x: e.clientX, y: e.clientY });
    const last = S[S.length - 1];
    const stopped = t - last.t > 90;          // megállt az ujj elengedés előtt → nem dobás
    const v = stopped ? { vx: 0, vy: 0 } : fit(S, 70);
    if (v.vy < 0.8 * H) {                       // túl lassú: csak igazítás volt
      if (last.t - h.t0 < 300 && Math.hypot(last.x - S[0].x, last.y - S[0].y) < 10) flashHint();
      return;
    }
    // a pöccintés kezdetén lévő ujj-x (a pöccintés oldalirányú része a ferdeséget adja)
    const segV = (k) => { const a = S[k - 1], b = S[k]; return (a.y - b.y) / Math.max(0.012, (b.t - a.t) / 1000); };
    let k = S.length - 1;
    while (k > 0 && segV(k) > Math.max(200, v.vy * 0.3)) k--;
    const fx = S[k].x;
    store.set('hinted2', true);
    $('hint').hidden = true;
    throwFrom(fx, v.vx, v.vy);
  }
  cv.addEventListener('pointerup', (e) => release(e, false));
  cv.addEventListener('pointercancel', (e) => release(e, true));

  function throwFrom(fx, vx, vy, noNoise) {
    const r = computeThrow(fx, vx, vy, noNoise ? false : undefined);
    const p = curP();
    if (G.mode === 'online') onlineThrow(fx, r, p.color);
    else launch(makeFlight(r.x, r.y, fx, p.color, (f) => registerDart(f.x, f.y, f.color)));
    return r;
  }

  let hintTimer = 0;
  function flashHint() {
    const h = $('hint');
    h.hidden = false;
    clearTimeout(hintTimer);
    hintTimer = setTimeout(() => { if (store.get('hinted2', false)) h.hidden = true; }, 2200);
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
    const online = G.mode === 'online';
    G.players.forEach((p, i) => {
      let big, meta;
      if (G.game === 'clock') {
        big = p.target > 21 ? '✓' : p.target === 21 ? 'Bull' : '→ ' + p.target;
        meta = p.darts + ' nyíl';
      } else {
        big = p.rem;
        meta = 'átl. ' + avg(p).toFixed(1);
        if (G.legsToWin > 1) meta += ' <span class="legs">' + '●'.repeat(p.legs) + '○'.repeat(Math.max(0, G.legsToWin - p.legs)) + '</span>';
      }
      const me = online && p.pid && room && p.pid === room.me;
      const off = online && p.offline;
      html += '<div class="pl' + (i === G.cur ? ' cur' : '') + (off ? ' off' : '') + '"><div class="nm"><span class="dot" style="background:' + p.color + '"></span>' + esc(p.name) + (me ? ' (te)' : '') + (p.away ? ' 🤖' : '') + '</div><div class="rem">' + big + '</div><div class="meta">' + meta + '</div></div>';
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
    let who = '';
    if (online) {
      if (p.away) who = esc(p.name) + ' (gép játszik helyette) · ';
      else if (p.bot) who = esc(p.name) + ' (gép) · ';
      else if (p.pid === room.me) who = '<b>Te jössz!</b> · ';
      else who = esc(p.name) + ' dob · ';
    }
    if (G.game === 'clock') {
      info = who + (p.target > 21 ? 'Kész!' : 'Célpont: <b>' + (p.target === 21 ? 'Bull' : p.target) + '</b>');
    } else if (bust) info = who + '<b>Besokallás</b> — a kör nem számít';
    else if (p.rem === 0) info = who + '<b>Kiszállt!</b>';
    else {
      const co = left > 0 ? checkout(p.rem, left) : null;
      if (co) info = who + 'Kiszálló: <b>' + co.join('  ') + '</b>';
      else if (p.rem <= 170 && left > 0) info = who + 'Nincs kiszálló (' + p.rem + ')';
      else info = who + (online ? 'még ' + p.rem : esc(p.name) + ' · még ' + p.rem + ' pont');
    }
    $('info').innerHTML = info;
  }

  /* ───── Képernyők ───── */
  const OVERLAYS = ['ov-start', 'ov-ai', 'ov-multi', 'ov-help', 'ov-pause', 'ov-pass', 'ov-end', 'ov-online', 'ov-msg'];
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
  document.addEventListener('click', (e) => {
    const b = e.target.closest('.chip'); if (!b) return;
    const box = b.closest('.chips'); if (!box) return;
    const g = box.dataset.group, v = b.dataset.v;
    if (g === 'diff') cfg.diff = +v;
    else if (g === 'start') cfg.start = +v;
    else if (g === 'legs') cfg.legs = +v;
    else if (g === 'np') { cfg.np = +v; renderNames(); }
    else if (g === 'mgame') cfg.mgame = v;
    else if (g === 'ogame') { cfg.ogame = v; store.set('ogame', v); }
    else if (g === 'olegs') { cfg.olegs = +v; store.set('olegs', +v); }
    else if (g === 'obot') { cfg.obot = +v; store.set('obot', +v); }
    setChips(g, v);
  });
  function renderNames() {
    const box = $('names');
    readNames();
    let h = '';
    for (let i = 0; i < cfg.np; i++) h += '<input maxlength="12" data-i="' + i + '" placeholder="' + (i + 1) + '. játékos" value="' + esc(cfg.names[i] || '') + '" autocomplete="off" enterkeyhint="done">';
    box.innerHTML = h;
  }
  function readNames() { $('names').querySelectorAll('input').forEach((inp) => { cfg.names[+inp.dataset.i] = inp.value.trim(); }); }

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
  $('m-online').onclick = () => openOnline();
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
  function startClock() { startMatch({ mode: 'clock', game: 'clock', players: [newPlayer('Te', COLORS[0], false)] }); }

  $('ai-go').onclick = () => startAI(cfg.diff, cfg.start, cfg.legs);
  $('multi-go').onclick = () => {
    readNames();
    store.set('np', cfg.np); store.set('mgame', cfg.mgame); store.set('names', cfg.names);
    startMulti(cfg.np, cfg.mgame, cfg.names);
  };
  $('pause').onclick = () => {
    if (!G) return;
    paused = true; hold = null;
    const online = G.mode === 'online';
    $('pause-sub').textContent = online ? 'Online szoba: ' + room.code + ' — a játék közben fut tovább' : G.mode === 'ai' ? G.game + ' · ' + DIFF_NAMES[G.diff] : G.mode === 'clock' ? 'Körbe gyakorlás' : (G.game === 'clock' ? 'Körbe' : G.game) + ' · ' + G.players.length + ' játékos';
    $('p-restart').hidden = online;
    $('p-menu').textContent = online ? 'Kilépés a szobából' : 'Főmenü';
    $('p-sound').textContent = 'Hang: ' + (soundOn ? 'be' : 'ki');
    showOverlay('ov-pause');
  };
  $('resume').onclick = () => {
    paused = false; showOverlay(null);
    if (G && G.mode === 'online') { if (onl.st) onlineEndCheck(onl.st); }
    else if (G && G.passPending) showPass.apply(null, G.passPending);
  };
  $('p-restart').onclick = () => { if (G && G.mode !== 'online') restartSame(); };
  $('p-menu').onclick = () => toMenu();
  $('p-hub').onclick = () => { leaveRoom(); location.href = '../'; };
  $('p-help').onclick = () => { helpReturn = 'ov-pause'; showOverlay('ov-help'); };
  $('p-sound').onclick = () => { soundOn = !soundOn; store.set('sound', soundOn); $('p-sound').textContent = 'Hang: ' + (soundOn ? 'be' : 'ki'); };
  $('pass-go').onclick = () => { showOverlay(null); if (G && G.phase === 'wait') nextPlayer(); };
  $('pass-menu').onclick = () => { $('pause').click(); };
  $('end-again').onclick = () => {
    if (!G) return;
    if (G.mode === 'online') { if (room && room.isHost) hostRematch(); }
    else restartSame();
  };
  $('end-menu').onclick = () => toMenu();
  $('end-hub').onclick = () => { leaveRoom(); location.href = '../'; };
  $('msg-ok').onclick = () => toMenu();

  function toMenu() {
    leaveRoom();
    G = null; paused = false; hold = null; falls.length = 0;
    $('hud').hidden = true; $('bottom').hidden = true; $('toast').hidden = true; $('hint').hidden = true;
    updateBest();
    showOverlay('ov-start');
    layout();
  }

  /* ───── ONLINE (házigazda-alapú) ───── */
  const ONS = 'darts-q7mz/v1';
  let room = null;
  let E = null;               // házigazda: a valódi játékállás
  let hostTimer = 0;
  const onl = { st: null, shownSeq: -1, ownSeq: -1, waiting: false, lastEv: 0, queue: null };

  function leaveRoom() {
    if (hostTimer) { clearInterval(hostTimer); hostTimer = 0; }
    if (room) { try { room.leave(); } catch (e) { /* mindegy */ } room = null; }
    Online.banner('');
    E = null;
  }

  function openOnline() {
    if (typeof Online === 'undefined') { msg('Az online mód nem érhető el', 'Nem sikerült betölteni a hálózati modult.'); return; }
    showOverlay('ov-online');
    $('onl-box').innerHTML = '';
    Online.menu($('onl-box'), { ns: ONS, title: 'Online darts', max: 4, accent: '#F43F5E', onRoom, onBack: () => showOverlay('ov-start') });
  }

  function msg(title, text) { $('msg-title').textContent = title; $('msg-text').textContent = text; showOverlay('ov-msg'); }

  function optsNote(r) {
    if (!r.isHost) return '<p class="onl-note">A házigazda választja a játékot.</p>';
    const ch = (g, v, l, cur) => '<button class="chip' + (String(cur) === String(v) ? ' on' : '') + '" data-v="' + v + '">' + l + '</button>';
    return '<div class="onl-opts">' +
      '<div class="lbl">Játék</div><div class="chips" data-group="ogame">' + ch('ogame', '501', '501', cfg.ogame) + ch('ogame', '301', '301', cfg.ogame) + ch('ogame', 'clock', 'Körbe', cfg.ogame) + '</div>' +
      '<div class="lbl">Győzelemhez (501/301)</div><div class="chips" data-group="olegs">' + ch('olegs', 1, '1 leg', cfg.olegs) + ch('olegs', 2, '2 leg', cfg.olegs) + ch('olegs', 3, '3 leg', cfg.olegs) + '</div>' +
      '<div class="lbl">Gépi játékos is</div><div class="chips" data-group="obot">' + ch('obot', -1, 'Nincs', cfg.obot) + ch('obot', 1, 'Közepes', cfg.obot) + ch('obot', 3, 'Profi', cfg.obot) + '</div>' +
      '</div>';
  }

  function onRoom(r) {
    room = r;
    Online.autoBanner(room);
    room.on('start', () => { if (!room.isHost) enterOnlineGame(); });
    room.on('state', (st) => onState(st));
    room.on('closed', () => { if (room && !room.isHost) { leaveRoom(); G = null; $('hud').hidden = true; $('bottom').hidden = true; msg('A szoba bezárult', 'A házigazda kilépett, vagy a szoba már nem létezik.'); } });
    room.on('kicked', (why) => { if (G && G.mode === 'online') { leaveRoom(); G = null; $('hud').hidden = true; $('bottom').hidden = true; msg('Nem vagy a szobában', why === 'removed' ? 'A házigazda eltávolított.' : 'A játék már elindult nélküled.'); } });
    room.on('players', () => { if (G && G.mode === 'online' && onl.st) applyView(onl.st, false); });
    if (room.isHost) {
      room.on('action', (pid, a) => hostAction(pid, a));
      if (room.started) {
        const saved = store.get('onl:' + room.code, null);
        if (saved) { E = saved; startHostLoop(); enterOnlineGame(); hostPublish(); return; }
      }
    }
    Online.lobby($('onl-box'), room, {
      min: 2, title: 'Online darts', accent: '#F43F5E',
      note: optsNote,
      onStart: (rr) => {
        const c = { game: cfg.ogame, legs: cfg.olegs, bot: cfg.obot };
        rr.startGame(c);
        hostNew(c);
        enterOnlineGame();
      },
      onLeave: () => { room = null; showOverlay('ov-start'); },
    });
  }

  function enterOnlineGame() {
    onl.shownSeq = -1; onl.ownSeq = -1; onl.waiting = false; onl.lastEv = 0; onl.queue = null;
    if (!G || G.mode !== 'online') G = { mode: 'online', game: 501, legsToWin: 1, players: [{ name: '…', color: COLORS[0], rem: 501, legs: 0, darts: 0, scored: 0, high: 0, target: 1 }], cur: 0, turn: [], turnStart: 501, stuck: [], fly: null, phase: 'wait' };
    enterGameUi();
    if (onl.st) onState(onl.st);
  }

  // ── házigazda: játékmotor ──
  function hostNew(c, keepSeats) {
    const seats = keepSeats ? keepSeats.map((s) => ({ pid: s.pid, name: s.name, bot: s.bot, diff: s.diff, color: s.color }))
      : room.players.map((p, i) => ({ pid: p.pid, name: p.name, bot: false, color: COLORS[i] }));
    if (!keepSeats && c.bot >= 0 && seats.length < 4) seats.push({ pid: null, name: BOT_NAMES[c.bot], bot: true, diff: c.bot, color: COLORS[seats.length] });
    const game = c.game === 'clock' ? 'clock' : +c.game;
    E = {
      c, game, legsToWin: game === 'clock' ? 1 : (c.legs || 1), match: (E && E.match ? E.match + 1 : 1),
      seats: seats.map((s) => Object.assign(s, { away: false, rem: 0, legs: 0, darts: 0, scored: 0, high: 0, target: 1, finished: false })),
      cur: 0, starter: E && keepSeats ? (E.firstStarter + 1) % seats.length : 0, turn: [], turnStart: 0, stuck: [], seq: 0,
      phase: 'aim', ev: null, evId: (E && E.evId) || 0, winner: -1, waitUntil: 0, next: null, botAt: 0, off: {},
    };
    E.firstStarter = E.starter;
    hostStartLeg();
    startHostLoop();
    hostPublish();
  }
  function hostStartLeg() {
    for (const s of E.seats) { s.rem = E.game === 'clock' ? 0 : E.game; s.target = 1; }
    E.cur = E.starter;
    hostBeginTurn();
  }
  function hostBeginTurn() { E.turn = []; E.stuck = []; E.turnStart = E.seats[E.cur].rem; E.phase = 'aim'; E.botAt = 0; }
  function hostEv(kind, head, small) { E.ev = { id: ++E.evId, kind, head, small }; }

  function hostThrow(x, y) {
    const s = E.seats[E.cur];
    const r = scoreAt(x, y);
    E.seq++;
    E.stuck.push({ x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100, c: s.color, n: E.seq });
    s.darts++;
    const rr = { label: r.label, score: r.score, mult: r.mult, base: r.base, dbl: r.dbl };
    E.turn.push(rr);
    const tt = () => E.turn.map((q) => (q.score === 0 ? '0' : q.label === 'BULL' ? 'Bull' : q.label)).join(' · ');
    const wait = (ms, next) => { E.phase = 'wait'; E.next = next; E.waitUntil = Date.now() + ms; };
    if (E.game === 'clock') {
      const want = s.target === 21 ? 25 : s.target;
      if (r.score > 0 && r.base === want) { rr.hit = true; s.target++; }
      if (s.target > 21) { s.finished = true; E.winner = E.cur; hostEv('match', s.name + ' nyert!', 'Körbe ért ' + s.darts + ' nyílból'); wait(1800, 'match'); return; }
      if (E.turn.length >= 3) { const h = E.turn.filter((q) => q.hit).length; hostEv('turn', h ? h + ' találat' : 'Nem talált', s.name + ' · ' + tt()); wait(2000, 'turn'); }
      return;
    }
    const nr = s.rem - r.score;
    if (nr < 0 || nr === 1 || (nr === 0 && !r.dbl)) {
      rr.bust = true; s.rem = E.turnStart;
      hostEv('bust', 'Besokallt!', s.name + ' · ' + tt()); wait(2000, 'turn'); return;
    }
    s.rem = nr;
    if (nr === 0) {
      const pts = E.turnStart; s.scored += pts; if (pts > s.high) s.high = pts;
      s.legs++;
      if (s.legs >= E.legsToWin) { E.winner = E.cur; hostEv('match', s.name + ' nyert!', 'Kiszálló: ' + pts + ' (' + tt() + ')'); wait(2000, 'match'); }
      else { hostEv('leg', 'Leg: ' + s.name, 'Kiszálló: ' + pts + ' (' + tt() + ')'); wait(2400, 'leg'); }
      return;
    }
    if (E.turn.length >= 3) {
      const pts = E.turnStart - s.rem; s.scored += pts; if (pts > s.high) s.high = pts;
      hostEv('turn', pts === 180 ? '180!' : String(pts), s.name + ' · ' + tt()); wait(2000, 'turn');
    }
  }
  function hostAdvance() {
    const nx = E.next; E.next = null;
    if (nx === 'turn') { E.cur = (E.cur + 1) % E.seats.length; hostBeginTurn(); }
    else if (nx === 'leg') { E.starter = (E.starter + 1) % E.seats.length; hostStartLeg(); }
    else if (nx === 'match') { E.phase = 'over'; }
  }
  function hostRematch() { if (!E) return; hostNew(E.c, E.seats); }

  function hostAction(pid, a) {
    if (!E || !a) return;
    if (a.t === 'throw') {
      const s = E.seats[E.cur];
      const ok = E.phase === 'aim' && s && s.pid === pid && !s.bot && !s.away && a.n === E.seq &&
        typeof a.x === 'number' && typeof a.y === 'number' && isFinite(a.x) && isFinite(a.y);
      if (!ok) { hostPublish(); return; }   // elutasítva: mindenki visszakapja az érvényes állást
      hostThrow(clamp(a.x, -600, 600), clamp(a.y, -600, 600));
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
    // kiesett játékos: 30 mp után gép dob helyette, amíg vissza nem jön
    for (const s of E.seats) {
      if (s.bot || !s.pid) continue;
      const p = room.players.find((q) => q.pid === s.pid);
      const on = p ? p.online !== false : false;
      if (on) { delete E.off[s.pid]; if (s.away) { s.away = false; ch = true; } }
      else {
        if (!E.off[s.pid]) E.off[s.pid] = t;
        if (!s.away && t - E.off[s.pid] > 30000) { s.away = true; ch = true; }
      }
    }
    if (E.phase === 'wait' && t >= E.waitUntil) { hostAdvance(); ch = true; }
    else if (E.phase === 'aim') {
      const s = E.seats[E.cur];
      if (s.bot || s.away) {
        if (!E.botAt) E.botAt = t + 1100;
        else if (t >= E.botAt) {
          E.botAt = 0;
          const l = aiLanding(s, 3 - E.turn.length, E.game, DIFF_SIGMA[s.bot ? s.diff : 1]);
          hostThrow(l.x, l.y);
          ch = true;
        }
      }
    }
    if (ch) hostPublish();
  }
  function hostPublish() {
    if (!E || !room) return;
    const st = {
      game: E.game, legsToWin: E.legsToWin, match: E.match,
      seats: E.seats.map((s) => ({ pid: s.pid, name: s.name, color: s.color, bot: s.bot, away: s.away, rem: s.rem, legs: s.legs, darts: s.darts, scored: s.scored, high: s.high, target: s.target, finished: s.finished })),
      cur: E.cur, turn: E.turn, turnStart: E.turnStart, stuck: E.stuck, seq: E.seq, phase: E.phase, ev: E.ev, winner: E.winner,
    };
    room.setState(st);
    store.set('onl:' + room.code, E);
  }

  // ── minden telefon (a házigazdáé is): megjelenítés az állásból ──
  function onlineThrow(fx, r, color) {
    const st = onl.st;
    if (!st) return;
    onl.ownSeq = st.seq + 1;
    onl.waiting = true;
    G.phase = 'fly';
    G.fly = makeFlight(r.x, r.y, fx, color, (f) => {
      const sc = scoreAt(f.x, f.y);
      landFx(f.x, f.y, f.color, sc, G.game === 'clock' && curP() && sc.score > 0 && sc.base === (curP().target === 21 ? 25 : curP().target));
      if (!offBoard(f.x, f.y)) G.stuck.push({ x: f.x, y: f.y, color: f.color, dir: stuckDir(f.x, f.y) });
      onl.shownSeq = onl.ownSeq;
      if (onl.queue) { const q = onl.queue; onl.queue = null; onState(q); }
      else G.phase = 'wait';
    });
    // (a házigazdánál az állás azonnal visszajön — addigra a repülés már fut, így sorba áll)
    room.act({ t: 'throw', x: Math.round(r.x * 100) / 100, y: Math.round(r.y * 100) / 100, n: st.seq });
  }

  function onState(st) {
    onl.st = st;
    if (!G || G.mode !== 'online') return;
    if (G.fly) { onl.queue = st; return; }        // előbb a repülő nyíl érjen célba
    if (st.seq >= onl.ownSeq) onl.waiting = false;
    const last = st.stuck[st.stuck.length - 1];
    const fresh = last && last.n === st.seq && st.seq === onl.shownSeq + 1 && st.seq !== onl.ownSeq;
    if (fresh) {
      // más dobott: lejátsszuk a repülést, aztán frissítünk
      applyView(st, true);
      const sx = restX + Math.sin(st.seq * 2.3) * 35;
      G.phase = 'fly';
      G.fly = makeFlight(last.x, last.y, sx, last.c, (f) => {
        const r = scoreAt(f.x, f.y);
        const tgt = onl.prevTarget;
        landFx(f.x, f.y, f.color, r, st.game === 'clock' && r.score > 0 && tgt != null && r.base === (tgt === 21 ? 25 : tgt));
        onl.shownSeq = st.seq;
        if (onl.queue) { const q = onl.queue; onl.queue = null; onState(q); } else applyView(st, false);
      });
      return;
    }
    onl.shownSeq = st.seq;
    applyView(st, false);
  }

  function applyView(st, dropLast) {
    const pl = room ? room.players : [];
    const prevCur = G && G.players && G.players[G.cur];
    onl.prevTarget = prevCur ? prevCur.target : null;
    const players = st.seats.map((s) => {
      const rp = s.pid ? pl.find((q) => q.pid === s.pid) : null;
      return { name: s.name, color: s.color, ai: false, bot: s.bot, away: s.away, pid: s.pid, offline: !!(rp && rp.online === false), rem: s.rem, legs: s.legs, darts: s.darts, scored: s.scored, high: s.high, target: s.target, finished: s.finished };
    });
    const stuck = (dropLast ? st.stuck.slice(0, -1) : st.stuck).filter((d) => !offBoard(d.x, d.y)).map((d) => ({ x: d.x, y: d.y, color: d.c, dir: stuckDir(d.x, d.y) }));
    const keepFly = G && G.fly;
    G = { mode: 'online', game: st.game, legsToWin: st.legsToWin, players, cur: st.cur, turn: dropLast ? st.turn.slice(0, -1) : st.turn, turnStart: st.turnStart, stuck, fly: keepFly || null, phase: st.phase === 'aim' ? 'aim' : st.phase === 'over' ? 'over' : 'wait' };
    renderHud();
    if (!dropLast) {
      if (st.ev && st.ev.id !== onl.lastEv) {
        const first = onl.lastEv === 0;
        onl.lastEv = st.ev.id;
        if (!first || st.phase !== 'over') {
          toast(st.ev.head, st.ev.small, st.ev.kind === 'bust' ? 'bust' : (st.ev.kind === 'turn' && st.ev.head !== '180!') ? '' : 'win', st.ev.kind === 'match' ? 1800 : 1500);
          if (st.ev.kind === 'bust') tones([220, 160], 0.12, 'sawtooth');
          if (st.ev.kind === 'leg' || st.ev.kind === 'match') tones([523, 659, 784, 1047], 0.1);
        }
      }
      onlineEndCheck(st);
    }
  }

  function onlineEndCheck(st) {
    if (paused) return;
    if (st.phase === 'over') {
      if (overlayOpen() === 'ov-end') return;
      const w = st.winner >= 0 ? G.players[st.winner] : null;
      const mine = w && w.pid && room && w.pid === room.me;
      $('end-title').textContent = !w ? 'Vége' : mine ? 'Győztél!' : w.name + ' nyert!';
      $('end-sub').textContent = room && room.isHost ? 'Indíthatsz visszavágót ugyanebben a szobában.' : 'A házigazda indíthat visszavágót.';
      $('end-table').innerHTML = tableHtml(G.players, G.game, G.legsToWin, w);
      $('end-again').hidden = !(room && room.isHost);
      $('end-again').textContent = 'Visszavágó';
      $('end-menu').textContent = 'Kilépés a szobából';
      setTimeout(() => { if (G && G.mode === 'online' && G.phase === 'over' && !paused) showOverlay('ov-end'); }, 600);
    } else if (overlayOpen() === 'ov-end') showOverlay(null);
  }

  /* ───── Rajzolás ───── */
  function seg(a, b, col, wm) {
    ctx.strokeStyle = col;
    ctx.lineWidth = Math.max(1, wm * (a.s + b.s) / 2);
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  }
  // P: a hegy világkoordinátái (m), d: egységirány a tábla felé
  function drawDart3D(P, d, color, alpha, shadow) {
    const pt = (k) => proj(P.X - d.dx * k, P.Y - d.dy * k, P.Z - d.dz * k);
    const a = pt(0), b = pt(0.026), c = pt(0.074), e = pt(0.104), f = pt(PH.LEN), m = pt(0.118);
    ctx.save();
    ctx.globalAlpha = alpha == null ? 1 : alpha;
    ctx.lineCap = 'round';
    if (shadow) {
      ctx.save();
      ctx.globalAlpha *= 0.32;
      ctx.translate(4, 6);
      seg(a, f, '#000', 0.006);
      ctx.restore();
    }
    seg(a, b, '#D4D4D8', 0.0017);
    seg(b, c, '#6B6B75', 0.0072);
    seg(b, c, '#B4B4BE', 0.0024);
    seg(c, m, '#2A2A30', 0.0034);
    // toll: két szárny a képernyőn a tengelyre merőlegesen
    let ux = f.x - e.x, uy = f.y - e.y;
    const L = Math.hypot(ux, uy);
    let nx, ny;
    if (L < 0.5) { nx = 1; ny = 0; ux = 0; uy = 0; } else { nx = -uy / L; ny = ux / L; }
    const w = 0.0175 * f.s;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(e.x, e.y);
    ctx.lineTo(f.x + nx * w, f.y + ny * w);
    ctx.lineTo(f.x + ux * 0.12, f.y + uy * 0.12);
    ctx.lineTo(f.x - nx * w, f.y - ny * w);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.22)';
    ctx.beginPath(); ctx.moveTo(e.x, e.y); ctx.lineTo(f.x + nx * w * 0.5, f.y + ny * w * 0.5); ctx.lineTo(f.x + ux * 0.12, f.y + uy * 0.12); ctx.closePath(); ctx.fill();
    seg(e, f, 'rgba(0,0,0,.35)', 0.0018);
    ctx.restore();
  }
  const REST_DIR = { dx: 0, dy: SIN, dz: COS };
  function restTip(sx) { const s0 = K * 1000 * (PH.Z + DE) / DE; return { X: (sx - bcx) / s0, Y: PH.Y0, Z: 0 }; }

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
    for (let i = falls.length - 1; i >= 0; i--) {
      const f = falls[i]; f.t += dt; f.vy -= PH.G * dt * 0.8; f.Y += f.vy * dt;
      if (f.t > 1.2) falls.splice(i, 1);
    }
    if (!G) return;
    if (G.fly) {
      G.fly.t += dt / FLY_SLOW;
      if (G.fly.t >= G.fly.T) {
        const f = G.fly; G.fly = null;
        if (G.mode !== 'online') G.phase = 'wait';
        f.onLand(f);
      }
      return;
    }
    if (paused || G.mode === 'online') return;
    if (G.phase === 'aim' && curP().ai && overlayOpen() === null) {
      G.aiT -= dt;
      if (G.aiT <= 0) { G.aiT = 0.75; aiThrow(); }
    }
  }

  function draw(t) {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    const bg = ctx.createRadialGradient(bcx, bcy, RPX * 0.6, bcx, bcy, Math.max(W, H));
    bg.addColorStop(0, '#1C1A22'); bg.addColorStop(0.45, '#121116'); bg.addColorStop(1, '#0B0B0E');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    // padló-sejtetés: dobóvonal
    ctx.strokeStyle = 'rgba(244,63,94,.18)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, restY + 40); ctx.lineTo(W, restY + 40); ctx.stroke();
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 30; ctx.shadowOffsetY = 10;
    ctx.fillStyle = '#0d0d10'; ctx.beginPath(); ctx.arc(bcx, bcy, RPX, 0, TAU); ctx.fill();
    ctx.restore();
    if (boardImg) ctx.drawImage(boardImg, bcx - RPX - 2 / DPR, bcy - RPX - 2 / DPR, (boardImg.width) / DPR, (boardImg.height) / DPR);

    if (G && G.game === 'clock' && G.phase !== 'over') {
      const p = curP();
      if (p && p.target <= 21) highlightSegment(p.target === 21 ? 25 : p.target, t);
    }

    if (G) {
      for (const d of G.stuck) drawDart3D({ X: d.x / 1000, Y: d.y / 1000, Z: PH.Z }, d.dir || stuckDir(d.x, d.y), d.color, 1, true);
      const p = curP();
      if (G.fly) {
        const f = G.fly, tt = Math.min(f.t, f.T);
        drawDart3D(flightPos(f, tt), flightDir(f, tt, true), f.color, 1, false);
      } else if (G.phase === 'aim' && p && !paused) {
        const mine = myTurn();
        const sx = mine && hold ? fingerX : restX;
        const bob = hold ? 0 : Math.sin(t / 380) * 0.004;
        const tip = restTip(sx); tip.Y += bob;
        drawDart3D(tip, REST_DIR, p.color, mine ? 1 : 0.45, false);
      }
    }
    for (const f of falls) {
      const a = Math.max(0, 1 - f.t / 1.2);
      const d = { dx: f.dir.dx + Math.sin(f.t * f.spin) * 0.4, dy: f.dir.dy - f.t * 0.8, dz: f.dir.dz };
      const n = Math.hypot(d.dx, d.dy, d.dz); d.dx /= n; d.dy /= n; d.dz /= n;
      drawDart3D({ X: f.X, Y: f.Y, Z: PH.Z - 0.03 }, d, f.color, a, false);
    }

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
      if (G && !paused) $('pause').click();
      else if (paused) $('resume').click();
    }
  });

  /* ───── Teszt-hook ───── */
  window.__game = {
    scoreAt, checkout, targetPoint, computeThrow, yAtBoard, dartSpeed, PH,
    get state() { return G; },
    get engine() { return E; },
    get room() { return room; },
    get onl() { return onl; },
    set speed(v) { speed = v; },
    startAI, startMulti, startClock, openOnline,
    canThrow, myTurn,
    // programozott dobás a tábla egy pontjára (mm, y felfelé), szórás nélkül, ugyanazzal a repüléssel
    throwAt(x, y) {
      if (!canThrow()) return false;
      const p = curP();
      if (G.mode === 'online') onlineThrow(restX, { x, y }, p.color);
      else launch(makeFlight(x, y, restX, p.color, (f) => registerDart(f.x, f.y, f.color)));
      return true;
    },
    // pöccintés megadott sebességgel (px/s), mintha az ujj fx-nél lett volna
    flick(fx, vx, vy, noNoise) { if (!canThrow()) return null; return throwFrom(fx, vx, vy, noNoise); },
    passGo() { $('pass-go').click(); },
    layoutInfo() { return { bcx, bcy, K, RPX, restX, restY, H, DE, YC }; },
    proj,
  };

  resize();
  updateBest();
  showOverlay('ov-start');
  if (typeof Online !== 'undefined' && Online.urlCode()) openOnline();
  requestAnimationFrame(frame);
})();
