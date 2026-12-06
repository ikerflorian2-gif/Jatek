// Léghoki — léghoki álló telefonra.
// Alsó ütő: 1. játékos. Felső ütő: gép, 2. játékos (ugyanazon a telefonon, multi-touch) vagy online ellenfél.
// Fizika: fix időlépés (1/240 mp) — gyors korongnál is megbízható ütközések.
//
// Online: a házigazda szimulál (ő az alsó, 0-s oldal), a vendég a felső (1-es) ütőt irányítja.
// A vendég ~30/s küldi az ütője helyét és sebességét, a házigazda ~30/s pillanatképet küld (korong, ütők, állás).
// A vendég tükrözve látja az asztalt (ő van alul); a saját ütőjét késés nélkül rajzolja, a korongot
// helyben tovább számolja (falak, ütők), és a pillanatképekhez finoman igazítja.
'use strict';

(() => {
  const $ = (id) => document.getElementById(id);
  const cv = $('cv');
  const ctx = cv.getContext('2d');
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const rand = (a, b) => a + Math.random() * (b - a);
  const hyp = Math.hypot;
  const now = () => performance.now() / 1000;

  /* ───── Beállítások / tárolás ───── */
  const LS = 'lgh:';
  const store = {
    get(k, d) { try { const v = localStorage.getItem(LS + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(LS + k, JSON.stringify(v)); } catch (e) { /* privát mód */ } },
    del(k) { try { localStorage.removeItem(LS + k); } catch (e) { /* mindegy */ } },
  };
  const settings = {
    diff: clamp(store.get('diff', 1) | 0, 0, 2),
    target: [5, 7, 10].includes(store.get('target', 7)) ? store.get('target', 7) : 7,
    mute: !!store.get('mute', false),
  };
  let stats = store.get('stats', null);
  if (!stats || !Array.isArray(stats.w) || !Array.isArray(stats.l)) stats = { w: [0, 0, 0], l: [0, 0, 0] };

  /* ───── Asztal (logikai egységek) ───── */
  const TW = 1000;            // asztal belső szélessége
  let TH = 1800;              // magassága a képernyőhöz igazodik (online: rögzített arány)
  const ONLINE_RATIO = 1.8;
  const HUD_H = 48;           // felső sáv a gomboknak (ide az ütők nem érnek el)
  const NS = 'leghoki-m4t8/v1';
  const SEND_DT = 1 / 30;
  const PR = 40;              // korong sugara
  const MR = 68;              // ütő sugara
  const GOAL_W = 390;
  const GX1 = (TW - GOAL_W) / 2, GX2 = (TW + GOAL_W) / 2;
  const POST_R = 5;
  const DT = 1 / 240;
  const PUCK_MAX = 3600;
  const FRICTION = 0.2;       // exponenciális lassulás / mp
  const E_WALL = 0.88, E_MALLET = 0.8;
  const MALLET_VCAP = 4200;   // ütő sebességéből legfeljebb ennyi adódik át
  const HUMAN_VMAX = 9000;
  const COLORS = ['#38BDF8', '#FB7185'];
  const RGB = ['56,189,248', '251,113,133'];

  const DIFFS = [
    { name: 'Könnyű', speed: 1250, strike: 1800, react: 0.27, err: 140, noise: 26, bank: 0, spread: 0.8, anti: 0.35 },
    { name: 'Közepes', speed: 1800, strike: 2700, react: 0.17, err: 95, noise: 12, bank: 0.2, spread: 0.85, anti: 0.6 },
    { name: 'Nehéz', speed: 2300, strike: 3500, react: 0.12, err: 82, noise: 6, bank: 0.3, spread: 0.9, anti: 0.75 },
  ];

  let W = 0, H = 0, DPR = 1;
  const view = { x: 0, y: 0, w: 0, h: 0, s: 1, rail: 12 };   // belső asztal képernyőn (CSS px)
  const safe = { t: 0, r: 0, b: 0, l: 0 };

  /* ───── Állapot ───── */
  function makeMallet(side) {
    return { side, x: TW / 2, y: 0, vx: 0, vy: 0, tx: TW / 2, ty: 0, fx: TW / 2, fy: 0, ctrl: 'ai', diff: 1, keys: false, glow: 0,
      ai: { snap: null, age: 0, reactT: 0, cool: 0, striking: 0, err: 0, aim: null, mode: '' } };
  }
  const mallets = [makeMallet(0), makeMallet(1)];
  const puck = { x: TW / 2, y: 900, vx: 0, vy: 0, vis: 1 };
  const G = {
    mode: 'demo',      // demo | cpu | duo | online | sim
    phase: 'play',     // play | goal | over
    timer: 0,
    score: [0, 0],
    target: 7,
    paused: false,
    scorer: -1,
    idle: 0,
    overlapT: 0,
    flash: 0,
    time: 0,
    banner: 0,
    resets: 0,
    hits: 0,
  };
  const trail = [];
  const parts = [];

  // Online állapot
  const NET = {
    room: null, role: null, guestPid: null, names: ['', ''], mid: 1, key: '',
    remote: null, snap: null, rtt: 0.12, sendT: 0, pingT: 0, pauseT: 0, outN: 0, inN: -1, inK: '', snapN: -1, snapK: '',
    corr: { x: 0, y: 0 }, live: false, localHitT: -9,
    ep: -1, own: -1, opp: null, ho: null, base: null, goalEp: -1, goalT: 0, pkT: 0, fastCorr: 0,
    st: null, hold: false, awayT: 0, aiTake: false, pausedBy: '', over: -1, lastState: '',
    stats: { snaps: 0, jumps: 0, maxJump: 0, frames: 0 },
  };
  const online = () => G.mode === 'online';
  const isGuest = () => G.mode === 'online' && NET.role === 'guest';
  const isHostOnline = () => G.mode === 'online' && NET.role === 'host';
  const mySide = () => (isGuest() ? 1 : 0);
  const vs = (side) => (isGuest() ? 1 - side : side);   // képernyő-oldal (0 = alsó): a vendégnél tükrözünk

  const homeY = (side) => (side === 0 ? TH - MR - 90 : MR + 90);

  /* ───── Hang (WebAudio) ───── */
  let actx = null, master = null, noiseBuf = null;
  function unlockAudio() {
    if (actx) { if (actx.state === 'suspended') actx.resume().catch(() => {}); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      actx = new AC();
      master = actx.createGain();
      master.gain.value = settings.mute ? 0 : 0.6;
      master.connect(actx.destination);
      noiseBuf = actx.createBuffer(1, Math.floor(actx.sampleRate * 0.3), actx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    } catch (e) { actx = null; }
  }
  const audible = () => actx && !settings.mute && (G.mode === 'cpu' || G.mode === 'duo' || G.mode === 'online');
  function tone(freq, dur, type, vol, slide = 0, delay = 0) {
    if (!audible()) return;
    const t0 = actx.currentTime + delay;
    const o = actx.createOscillator(), g = actx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t0);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(master);
    o.start(t0); o.stop(t0 + dur + 0.02);
  }
  function noise(dur, freq, q, vol, delay = 0) {
    if (!audible() || !noiseBuf) return;
    const t0 = actx.currentTime + delay;
    const src = actx.createBufferSource();
    src.buffer = noiseBuf;
    const f = actx.createBiquadFilter();
    f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
    const g = actx.createGain();
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f); f.connect(g); g.connect(master);
    src.start(t0); src.stop(t0 + dur + 0.02);
  }
  let lastHitSnd = 0, lastWallSnd = 0;
  const sfx = {
    hit(v) {
      const now = G.time; if (now - lastHitSnd < 0.05) return; lastHitSnd = now;
      const k = clamp(v / 2500, 0.15, 1);
      noise(0.06, 2200, 1.2, 0.5 * k);
      tone(170 + 90 * k, 0.08, 'sine', 0.35 * k, -60);
    },
    wall(v) {
      const now = G.time; if (now - lastWallSnd < 0.05) return; lastWallSnd = now;
      const k = clamp(v / 2500, 0.1, 1);
      noise(0.04, 3200, 2, 0.28 * k);
      tone(420, 0.04, 'triangle', 0.12 * k);
    },
    goal(good) {
      noise(0.5, 600, 0.6, 0.35);
      if (good) [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.18, 'square', 0.16, 0, i * 0.09));
      else [330, 262, 196].forEach((f, i) => tone(f, 0.24, 'triangle', 0.2, 0, i * 0.12));
    },
    win() { [523, 659, 784, 1046, 1318].forEach((f, i) => tone(f, 0.2, 'square', 0.16, 0, i * 0.11)); },
    lose() { [392, 330, 262, 196].forEach((f, i) => tone(f, 0.26, 'triangle', 0.2, 0, i * 0.15)); },
    place() { tone(880, 0.05, 'sine', 0.15); },
    click() { tone(900, 0.03, 'triangle', 0.12); },
  };
  function setMute(m) {
    settings.mute = m; store.set('mute', m);
    if (master) master.gain.value = m ? 0 : 0.6;
    $('mute').innerHTML = m
      ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H3v6h3l5 4z" fill="currentColor"/><path d="m22 9-6 6M16 9l6 6"/></svg>'
      : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H3v6h3l5 4z" fill="currentColor"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/></svg>';
  }

  /* ───── Méretezés + asztal előrajzolása ───── */
  const tableCv = document.createElement('canvas');
  const tctx = tableCv.getContext('2d');
  function readSafe() {
    const r = $('safe').getBoundingClientRect();
    safe.t = r.top; safe.l = r.left; safe.r = W - r.right; safe.b = H - r.bottom;
  }
  function resize() {
    DPR = Math.min(2, window.devicePixelRatio || 1);
    W = window.innerWidth; H = window.innerHeight;
    cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
    readSafe();
    const m = 4;
    const ow = Math.max(120, W - safe.l - safe.r - 2 * m);
    const oh = Math.max(120, H - safe.t - safe.b - 2 * m - HUD_H);
    const rail = Math.round(clamp(Math.min(ow, oh) * 0.035, 10, 18));
    const aw = ow - 2 * rail, ah = oh - 2 * rail;
    // online módban mindkét telefonon ugyanaz az arány kell (a fizika közös)
    const ratio = online() ? ONLINE_RATIO : clamp(ah / aw, 1.35, 2.3);
    let iw = aw, ih = aw * ratio;
    if (ih > ah) { ih = ah; iw = ah / ratio; }
    const oldTH = TH;
    TH = TW * ih / iw;
    view.w = iw; view.h = ih; view.s = iw / TW; view.rail = rail;
    view.x = safe.l + m + rail + (aw - iw) / 2;
    view.y = safe.t + m + HUD_H + rail + (ah - ih) / 2;
    if (oldTH !== TH) {
      const k = TH / oldTH;
      puck.y *= k;
      for (const ml of mallets) { ml.y *= k; ml.ty *= k; ml.fy *= k; constrain(ml); }
      trail.length = 0;
    }
    renderTable();
    // gombok a felső sávban, az asztalon kívül — így ütő sosem takarhatja el őket
    const by = view.y - rail - HUD_H + (HUD_H - 38) / 2 - 2;
    const pb = $('pause'), mb = $('mute');
    pb.style.left = (view.x - rail) + 'px'; pb.style.top = by + 'px';
    mb.style.left = (view.x + view.w + rail - 38) + 'px'; mb.style.top = by + 'px';
  }
  function rrPath(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
  }
  function renderTable() {
    const rail = view.rail;
    const ox = view.x - rail, oy = view.y - rail, ow = view.w + 2 * rail, oh = view.h + 2 * rail;
    tableCv.width = cv.width; tableCv.height = cv.height;
    const c = tctx;
    c.setTransform(DPR, 0, 0, DPR, 0, 0);
    c.clearRect(0, 0, W, H);
    const s = view.s;
    // keret (palánk)
    rrPath(c, ox, oy, ow, oh, rail + 14);
    const rg = c.createLinearGradient(0, oy, 0, oy + oh);
    rg.addColorStop(0, '#2A1A26'); rg.addColorStop(0.5, '#1B1B24'); rg.addColorStop(1, '#14222E');
    c.fillStyle = rg; c.fill();
    c.strokeStyle = 'rgba(255,255,255,0.08)'; c.lineWidth = 1; c.stroke();
    // jégfelület
    c.save();
    rrPath(c, view.x, view.y, view.w, view.h, 14);
    c.clip();
    const ig = c.createLinearGradient(0, view.y, 0, view.y + view.h);
    ig.addColorStop(0, '#16202F'); ig.addColorStop(0.5, '#0E1A28'); ig.addColorStop(1, '#0F1E2E');
    c.fillStyle = ig; c.fillRect(view.x, view.y, view.w, view.h);
    // fényes csillogás
    const sh = c.createRadialGradient(view.x + view.w * 0.3, view.y + view.h * 0.25, 10, view.x + view.w * 0.3, view.y + view.h * 0.25, view.h * 0.6);
    sh.addColorStop(0, 'rgba(160,210,255,0.10)'); sh.addColorStop(1, 'rgba(160,210,255,0)');
    c.fillStyle = sh; c.fillRect(view.x, view.y, view.w, view.h);
    const sh2 = c.createLinearGradient(view.x, view.y, view.x + view.w, view.y + view.h);
    sh2.addColorStop(0.35, 'rgba(255,255,255,0)'); sh2.addColorStop(0.5, 'rgba(255,255,255,0.035)'); sh2.addColorStop(0.65, 'rgba(255,255,255,0)');
    c.fillStyle = sh2; c.fillRect(view.x, view.y, view.w, view.h);
    // légfuratok
    c.fillStyle = 'rgba(190,220,255,0.07)';
    const gap = 40 * s, dot = Math.max(0.7, 2.6 * s);
    for (let y = view.y + gap / 2; y < view.y + view.h; y += gap) {
      for (let x = view.x + gap / 2; x < view.x + view.w; x += gap) { c.fillRect(x - dot / 2, y - dot / 2, dot, dot); }
    }
    const X = (u) => view.x + u * s, Y = (v) => view.y + v * s;
    const neon = (col, wdt, blur) => { c.strokeStyle = col; c.lineWidth = wdt; c.shadowColor = col; c.shadowBlur = blur; };
    // középvonal + kör
    neon('rgba(200,225,255,0.45)', Math.max(1.5, 5 * s), 8);
    c.beginPath(); c.moveTo(view.x, Y(TH / 2)); c.lineTo(view.x + view.w, Y(TH / 2)); c.stroke();
    c.beginPath(); c.arc(X(TW / 2), Y(TH / 2), 150 * s, 0, Math.PI * 2); c.stroke();
    c.shadowBlur = 0;
    c.fillStyle = 'rgba(200,225,255,0.5)';
    c.beginPath(); c.arc(X(TW / 2), Y(TH / 2), 9 * s, 0, Math.PI * 2); c.fill();
    // kapuelőterek
    for (let side = 0; side < 2; side++) {
      const gy = side === 0 ? TH : 0;
      neon(`rgba(${RGB[side]},0.55)`, Math.max(1.5, 5 * s), 10);
      c.beginPath();
      if (side === 0) c.arc(X(TW / 2), Y(gy), 230 * s, Math.PI, Math.PI * 2);
      else c.arc(X(TW / 2), Y(gy), 230 * s, 0, Math.PI);
      c.stroke();
      // térfél-szín derengés
      c.shadowBlur = 0;
      const hg = c.createLinearGradient(0, Y(gy), 0, Y(TH / 2));
      hg.addColorStop(0, `rgba(${RGB[side]},0.10)`); hg.addColorStop(1, `rgba(${RGB[side]},0)`);
      c.fillStyle = hg;
      c.fillRect(view.x, Math.min(Y(gy), Y(TH / 2)), view.w, view.h / 2);
      // kezdőpontok
      c.fillStyle = `rgba(${RGB[side]},0.45)`;
      const fy = side === 0 ? TH * 0.72 : TH * 0.28;
      c.beginPath(); c.arc(X(TW / 2), Y(fy), 7 * s, 0, Math.PI * 2); c.fill();
      // kapu derengése a jégen
      const gg2 = c.createRadialGradient(X(TW / 2), Y(gy), 0, X(TW / 2), Y(gy), GOAL_W * 0.55 * s);
      gg2.addColorStop(0, `rgba(${RGB[side]},0.30)`); gg2.addColorStop(1, `rgba(${RGB[side]},0)`);
      c.fillStyle = gg2;
      c.fillRect(X(GX1) - 40 * s, side === 0 ? Y(TH) - GOAL_W * 0.6 * s : Y(0), GOAL_W * s + 80 * s, GOAL_W * 0.6 * s);
    }
    c.restore();
    // kapuk (rés a palánkban)
    for (let side = 0; side < 2; side++) {
      const y0 = side === 0 ? view.y + view.h - 1 : oy - 1;
      const gx = X(GX1), gw = GOAL_W * s;
      c.fillStyle = '#05070B';
      c.fillRect(gx, y0, gw, rail + 2);
      c.shadowColor = COLORS[side]; c.shadowBlur = 12;
      c.fillStyle = COLORS[side];
      const pw = Math.max(3, 7 * s);
      c.fillRect(gx - pw, y0, pw, rail + 2);
      c.fillRect(gx + gw, y0, pw, rail + 2);
      c.shadowBlur = 0;
      const gg = c.createLinearGradient(0, y0, 0, y0 + rail + 2);
      if (side === 0) { gg.addColorStop(0, `rgba(${RGB[side]},0.45)`); gg.addColorStop(1, `rgba(${RGB[side]},0)`); }
      else { gg.addColorStop(0, `rgba(${RGB[side]},0)`); gg.addColorStop(1, `rgba(${RGB[side]},0.45)`); }
      c.fillStyle = gg; c.fillRect(gx, y0, gw, rail + 2);
      // gólvonal
      c.strokeStyle = COLORS[side]; c.lineWidth = Math.max(2, 6 * s);
      c.shadowColor = COLORS[side]; c.shadowBlur = 14;
      const ly = side === 0 ? view.y + view.h : view.y;
      c.setLineDash([Math.max(4, 16 * s), Math.max(3, 10 * s)]);
      c.beginPath(); c.moveTo(gx, ly); c.lineTo(gx + gw, ly); c.stroke();
      c.setLineDash([]);
      c.shadowBlur = 0;
    }
    // palánk belső neon éle a két térfél színével
    c.lineWidth = 2;
    for (let side = 0; side < 2; side++) {
      c.strokeStyle = `rgba(${RGB[side]},0.5)`;
      c.shadowColor = COLORS[side]; c.shadowBlur = 8;
      c.beginPath();
      const yA = side === 0 ? view.y + view.h / 2 : view.y + view.h / 2;
      const yB = side === 0 ? view.y + view.h : view.y;
      c.moveTo(view.x - 1, yA); c.lineTo(view.x - 1, yB); c.lineTo(X(GX1) - 1, yB + (side === 0 ? 1 : -1));
      c.moveTo(view.x + view.w + 1, yA); c.lineTo(view.x + view.w + 1, yB); c.lineTo(X(GX2) + 1, yB + (side === 0 ? 1 : -1));
      c.stroke();
    }
    c.shadowBlur = 0;
  }
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', () => setTimeout(resize, 250));

  /* ───── Ütő korlátozása ───── */
  function constrain(m) {
    m.x = clamp(m.x, MR, TW - MR);
    if (m.side === 0) m.y = clamp(m.y, TH / 2 + MR, TH - MR);
    else m.y = clamp(m.y, MR, TH / 2 - MR);
  }
  function clampTarget(m) {
    m.tx = clamp(m.tx, MR, TW - MR);
    m.ty = m.side === 0 ? clamp(m.ty, TH / 2 + MR, TH - MR) : clamp(m.ty, MR, TH / 2 - MR);
  }

  /* ───── Meccs vezérlés ───── */
  function newMatch(mode) {
    const wasOnline = online();
    G.mode = mode;
    if (wasOnline !== online()) resize();
    G.score = [0, 0];
    G.hits = 0;
    G.target = mode === 'cpu' || mode === 'duo' || mode === 'online' ? settings.target : 1e9;
    G.paused = false;
    G.phase = 'play';
    G.idle = 0; G.overlapT = 0; G.resets = 0;
    G.scorer = -1; G.flash = 0; parts.length = 0;
    mallets[0].ctrl = mode === 'cpu' || mode === 'duo' || mode === 'online' ? 'human' : 'ai';
    mallets[1].ctrl = mode === 'duo' ? 'human' : mode === 'online' ? 'remote' : 'ai';
    if (isGuest()) { mallets[0].ctrl = 'net'; mallets[1].ctrl = 'human'; }
    NET.live = false; NET.corr.x = NET.corr.y = 0;
    mallets[0].diff = 2; mallets[1].diff = mode === 'cpu' ? settings.diff : 2;
    for (const m of mallets) {
      m.x = m.tx = m.fx = TW / 2; m.y = m.ty = m.fy = homeY(m.side); m.vx = m.vy = 0; m.keys = false;
      m.ai.snap = null; m.ai.cool = 0; m.ai.striking = 0; m.ai.aim = null;
    }
    placePuck(mode === 'cpu' ? 0 : (Math.random() < 0.5 ? 0 : 1));
    if (isHostOnline()) assignPuck(sideOf());
    else if (isGuest()) { NET.own = -1; NET.ep = -1; }   // a házigazda következő csomagja dönt
    G.banner = mode === 'cpu' || mode === 'duo' || mode === 'online' ? 1.4 : 0;
  }
  function placePuck(side) {
    puck.x = TW / 2;
    puck.y = side === 0 ? TH * 0.72 : TH * 0.28;
    puck.vx = puck.vy = 0;
    puck.vis = 1;
    trail.length = 0;
    // ha ütő áll a helyén, félretoljuk
    for (const m of mallets) {
      const d = hyp(m.x - puck.x, m.y - puck.y);
      if (d < MR + PR + 10) {
        m.y = side === m.side ? (m.side === 0 ? Math.min(TH - MR, puck.y + MR + PR + 20) : Math.max(MR, puck.y - MR - PR - 20)) : m.y;
        if (hyp(m.x - puck.x, m.y - puck.y) < MR + PR + 10) m.x = puck.x + (m.x <= puck.x ? -1 : 1) * (MR + PR + 20);
        constrain(m);
        m.tx = m.fx = m.x; m.ty = m.fy = m.y;
      }
    }
    G.idle = 0;
  }
  function goal(scorer) {
    G.score[scorer]++;
    G.scorer = scorer;
    G.phase = 'goal';
    G.timer = G.mode === 'sim' ? 0.3 : 1.7;
    goalFx(scorer, puck.x);
    if (G.score[scorer] >= G.target) {
      G.phase = 'over';
      G.timer = 1.5;
      if (G.mode === 'cpu') {
        if (scorer === 0) { stats.w[settings.diff]++; sfx.win(); } else { stats.l[settings.diff]++; sfx.lose(); }
        store.set('stats', stats);
      } else if (G.mode === 'online') { if (scorer === 0) sfx.win(); else sfx.lose(); } else sfx.win();
      if (isHostOnline()) pushState();
      return;
    }
    sfx.goal(G.mode === 'duo' || scorer === 0);
    if (isHostOnline()) pushState();
  }
  function goalFx(scorer, x) {
    G.flash = 1;
    const gy = scorer === 0 ? 0 : TH;
    for (let i = 0; i < 46; i++) {
      const a = rand(0, Math.PI) * (scorer === 0 ? 1 : -1);
      const sp = rand(200, 1100);
      parts.push({ x: clamp(x, GX1, GX2), y: gy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: rand(0.5, 1.2), sd: scorer, wh: i % 3 === 0, r: rand(4, 9) });
    }
    if (G.mode !== 'sim' && G.mode !== 'demo' && navigator.vibrate) { try { navigator.vibrate(60); } catch (e) { /* nincs */ } }
  }

  /* ───── Gépi ellenfél ───── */
  // A gép a saját koordinátarendszerében gondolkodik: saját kapu y=0, ellenfélé y=TH.
  function reflectX(x) {
    const lo = PR, span = TW - 2 * PR;
    let u = (x - lo) % (2 * span); if (u < 0) u += 2 * span;
    return lo + (u > span ? 2 * span - u : u);
  }
  function aiThink(m, dt) {
    const d = DIFFS[m.diff];
    const ai = m.ai;
    const flip = m.side === 0;
    const ly = (y) => (flip ? TH - y : y);
    ai.reactT -= dt;
    ai.age += dt;
    if (ai.reactT <= 0 || !ai.snap) {
      ai.reactT = d.react * rand(0.8, 1.2);
      ai.snap = { x: puck.x + rand(-1, 1) * d.noise, y: ly(puck.y) + rand(-1, 1) * d.noise, vx: puck.vx, vy: flip ? -puck.vy : puck.vy };
      ai.age = 0;
    }
    const sn = ai.snap;
    const P = { x: reflectX(sn.x + sn.vx * ai.age), y: clamp(sn.y + sn.vy * ai.age, PR, TH - PR) };
    const V = { x: sn.vx, y: sn.vy };
    const M = { x: m.x, y: ly(m.y) };
    const hy = MR + 90;
    const gc = TW / 2;
    let tx, ty, spd = d.speed;
    if (G.phase !== 'play') {
      tx = gc; ty = hy; ai.aim = null;
    } else if (ai.cool > 0) {
      ai.cool -= dt;
      tx = M.x * 0.6 + gc * 0.4; ty = Math.max(hy, M.y - 120);
      ai.mode = 'cool';
    } else if (P.y > TH / 2 + PR) {
      ai.aim = null; ai.striking = 0;
      if (V.y < -150) {
        // jön felénk: a kapuvonal előtt állunk be
        const yl = hy + 30;
        const t = (yl - P.y) / V.y;
        if (ai.mode !== 'block') ai.err = rand(-1, 1) * d.err;
        const pred = clamp(reflectX(P.x + V.x * t), GX1 - 60, GX2 + 60);
        const naive = gc + (P.x - gc) * 0.3;
        tx = naive + (pred - naive) * d.anti + ai.err; ty = yl;
        ai.mode = 'block';
      } else {
        // várakozás a kapu és a korong között
        const dx = P.x - gc, dy = P.y, dl = hyp(dx, dy) || 1;
        const r = hy + 80;
        tx = gc + dx / dl * r; ty = Math.max(hy, dy / dl * r);
        ai.mode = 'guard';
      }
    } else {
      const behind = P.y < M.y - MR * 0.25;
      if (V.y < -900 && !behind) {
        const yl = clamp(Math.min(M.y, P.y - 80), hy - 40, TH / 2 - MR);
        const t = (yl - P.y) / V.y;
        if (ai.mode !== 'intercept') ai.err = rand(-1, 1) * d.err;
        const pred = reflectX(P.x + V.x * t);
        tx = P.x + (pred - P.x) * d.anti + ai.err; ty = yl;
        ai.mode = 'intercept'; ai.aim = null;
      } else if (behind && P.y > MR + PR + 25) {
        // a korong mögénk került: megkerüljük, nem toljuk a saját kapunk felé
        let side = M.x < P.x ? -1 : 1;
        if (P.x + side * (MR + PR + 40) < MR || P.x + side * (MR + PR + 40) > TW - MR) side = -side;
        if (Math.abs(M.x - P.x) < MR + PR + 25) { tx = P.x + side * (MR + PR + 45); ty = M.y + 10; }
        else { tx = P.x + side * (MR + PR) * 0.35; ty = P.y - MR - PR - 40; }
        ai.mode = 'around'; ai.aim = null;
      } else {
        // támadás: a korong mögé állunk, majd átütjük a cél felé
        if (!ai.aim) {
          let gx = gc + rand(-1, 1) * GOAL_W * 0.5 * d.spread;
          if (Math.random() < d.bank) gx = P.x < gc ? -gx * 0.9 : 2 * TW - gx * 0.9;  // falról
          ai.aim = { x: gx, y: TH + 80 };
          ai.striking = 0;
        }
        const A = { x: P.x + V.x * 0.05, y: P.y + V.y * 0.05 };
        if (P.y <= MR + PR + 25) {
          // a korong a saját alapvonalunknál: oldalról, kifelé ütjük
          ai.aim = { x: P.x < gc ? TW * 0.8 : TW * 0.2, y: P.y + 500 };
        }
        let dx = ai.aim.x - A.x, dy = ai.aim.y - A.y; const dl = hyp(dx, dy) || 1; dx /= dl; dy /= dl;
        const back = MR + PR + 30;
        const ax = A.x - dx * back, ay = A.y - dy * back;
        const mx = A.x - M.x, my = A.y - M.y, ml = hyp(mx, my) || 1;
        const along = (mx * dx + my * dy) / ml;
        if (ai.striking > 0 || (along > 0.88 && ml < MR + PR + 140) || hyp(M.x - ax, M.y - ay) < 35) {
          tx = A.x + dx * 170; ty = A.y + dy * 170; spd = d.strike;
          ai.striking += dt;
          if (ai.striking > 0.45) { ai.cool = rand(0.2, 0.35); ai.striking = 0; ai.aim = null; }
        } else {
          tx = ax; ty = ay;
        }
        ai.mode = 'attack';
      }
    }
    m.tx = tx; m.ty = flip ? TH - ty : ty;
    m.aiSpeed = spd;
    clampTarget(m);
  }

  /* ───── Fizika ───── */
  function moveMallet(m, dt, i, n) {
    if (!(dt > 0)) return;
    const ox = m.x, oy = m.y;
    let tx, ty, vmax;
    if (m.ctrl === 'human' || m.ctrl === 'remote') {
      const k = (i + 1) / n;
      tx = m.fx + (m.tx - m.fx) * k; ty = m.fy + (m.ty - m.fy) * k;
      vmax = m.keys ? 1500 : HUMAN_VMAX;
    } else { tx = m.tx; ty = m.ty; vmax = m.aiSpeed || DIFFS[m.diff].speed; }
    let dx = tx - m.x, dy = ty - m.y;
    const dl = hyp(dx, dy), mx = vmax * dt;
    if (dl > mx) { dx *= mx / dl; dy *= mx / dl; }
    m.x += dx; m.y += dy;
    constrain(m);
    m.vx = (m.x - ox) / dt; m.vy = (m.y - oy) / dt;
  }
  function capPuck() {
    const sp = hyp(puck.vx, puck.vy);
    if (sp > PUCK_MAX) { puck.vx *= PUCK_MAX / sp; puck.vy *= PUCK_MAX / sp; }
  }
  function collideMallet(m) {
    let dx = puck.x - m.x, dy = puck.y - m.y;
    let d = hyp(dx, dy);
    const min = PR + MR;
    if (d >= min) return false;
    if (d < 1e-6) { dx = 0; dy = m.side === 0 ? -1 : 1; d = 1; }
    const nx = dx / d, ny = dy / d;
    puck.x = m.x + nx * min; puck.y = m.y + ny * min;
    let mvx = m.vx, mvy = m.vy;
    const ms = hyp(mvx, mvy);
    if (ms > MALLET_VCAP) { mvx *= MALLET_VCAP / ms; mvy *= MALLET_VCAP / ms; }
    const vn = (puck.vx - mvx) * nx + (puck.vy - mvy) * ny;
    if (vn < 0) {
      puck.vx -= (1 + E_MALLET) * vn * nx;
      puck.vy -= (1 + E_MALLET) * vn * ny;
      capPuck();
      m.glow = Math.min(1, m.glow + clamp(-vn / 2000, 0.25, 1));
      sfx.hit(-vn);
      G.hits++;
      if (online() && m.side === mySide()) { NET.localHitT = now(); NET.corr.x = NET.corr.y = 0; }
      if (m.ctrl === 'ai' && m.ai.mode === 'attack' && m.ai.striking > 0) { m.ai.cool = rand(0.18, 0.32); m.ai.striking = 0; m.ai.aim = null; }
    }
    return true;
  }
  function walls() {
    let hit = 0;
    if (puck.x < PR) { puck.x = PR; if (puck.vx < 0) { hit = -puck.vx; puck.vx = -puck.vx * E_WALL; } }
    else if (puck.x > TW - PR) { puck.x = TW - PR; if (puck.vx > 0) { hit = puck.vx; puck.vx = -puck.vx * E_WALL; } }
    const inMouth = puck.x > GX1 && puck.x < GX2;
    if (!inMouth) {
      if (puck.y < PR) { puck.y = PR; if (puck.vy < 0) { hit = Math.max(hit, -puck.vy); puck.vy = -puck.vy * E_WALL; } }
      else if (puck.y > TH - PR) { puck.y = TH - PR; if (puck.vy > 0) { hit = Math.max(hit, puck.vy); puck.vy = -puck.vy * E_WALL; } }
    }
    // kapufák
    for (let k = 0; k < 4; k++) {
      const px = k & 1 ? GX2 : GX1, py = k & 2 ? TH : 0;
      const dx = puck.x - px, dy = puck.y - py, d = hyp(dx, dy);
      if (d < PR + POST_R && d > 1e-6) {
        const nx = dx / d, ny = dy / d;
        puck.x = px + nx * (PR + POST_R); puck.y = py + ny * (PR + POST_R);
        const vn = puck.vx * nx + puck.vy * ny;
        if (vn < 0) { puck.vx -= (1 + E_WALL) * vn * nx; puck.vy -= (1 + E_WALL) * vn * ny; hit = Math.max(hit, -vn); }
      }
    }
    if (hit > 60) sfx.wall(hit);
  }
  // ha a fal visszanyomta a korongot az ütőbe: az ütő enged (a korong nem szorulhat be)
  function unstick(list) {
    let overlap = false;
    for (const m of list) {
      const dx = puck.x - m.x, dy = puck.y - m.y, d = hyp(dx, dy);
      if (d < PR + MR - 0.5) {
        const nx = d > 1e-6 ? dx / d : 0, ny = d > 1e-6 ? dy / d : 1;
        m.x = puck.x - nx * (PR + MR); m.y = puck.y - ny * (PR + MR);
        constrain(m);
        if (hyp(puck.x - m.x, puck.y - m.y) < PR + MR - 1) overlap = true;
      }
    }
    return overlap;
  }
  function stepPuck(dt) {
    puck.x += puck.vx * dt; puck.y += puck.vy * dt;
    const f = Math.exp(-FRICTION * dt);
    puck.vx *= f; puck.vy *= f;
    for (const m of mallets) collideMallet(m);
    walls();
    const overlap = unstick(mallets);
    if (overlap) G.overlapT += dt; else G.overlapT = Math.max(0, G.overlapT - dt);
    // gól?
    if (puck.x > GX1 && puck.x < GX2) {
      if (puck.y < 0) { goal(0); return; }
      if (puck.y > TH) { goal(1); return; }
    }
    // biztonsági háló (nem fordulhat elő, de ha mégis: visszatesszük)
    if (!isFinite(puck.x) || !isFinite(puck.y) || !isFinite(puck.vx) || !isFinite(puck.vy) ||
      puck.x < -PR || puck.x > TW + PR || puck.y < -PR * 3 || puck.y > TH + PR * 3) {
      G.resets++;
      placePuck(puck.y > TH / 2 ? 0 : 1);
    }
  }

  let acc = 0;
  function update(dt) {
    G.time += dt;
    if (isGuest()) { guestUpdate(dt); return; }
    // billentyűzet
    const kb = [
      { x: (keys.ArrowRight ? 1 : 0) - (keys.ArrowLeft ? 1 : 0), y: (keys.ArrowDown ? 1 : 0) - (keys.ArrowUp ? 1 : 0) },
      { x: (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0), y: (keys.KeyS ? 1 : 0) - (keys.KeyW ? 1 : 0) },
    ];
    if (G.mode === 'cpu' || online()) { kb[0].x = kb[0].x || kb[1].x; kb[0].y = kb[0].y || kb[1].y; }
    for (let i = 0; i < 2; i++) {
      const m = mallets[i];
      if (m.ctrl !== 'human') continue;
      if (kb[i].x || kb[i].y) { m.keys = true; m.tx = m.x + kb[i].x * 400; m.ty = m.y + kb[i].y * 400; clampTarget(m); }
      else if (m.keys) { m.tx = m.x; m.ty = m.y; }
    }
    if (isHostOnline()) {
      hostPresence();
      const m = mallets[1];
      if (m.ctrl === 'remote' && NET.opp) {
        const r = NET.opp, la = Math.min(0.12, now() - r.rt + oneWay() + r.late);
        m.tx = r.x + r.vx * la; m.ty = r.y + r.vy * la;
        clampTarget(m);
      }
      if (NET.hold) { sendPeer(dt); return; }
      // a vendég gazdaként elnémult (pl. elveszett csomagok): visszavesszük a korongot
      if (G.phase === 'play' && NET.own === 1 && !solo() && now() - (NET.pkT || 0) > 1.2) { assignPuck(sideOf()); NET.pkT = now(); }
    }
    for (const m of mallets) if (m.ctrl === 'ai') aiThink(m, dt);

    if (G.phase === 'goal' || G.phase === 'over') {
      G.timer -= dt;
      puck.vis = Math.max(0, puck.vis - dt * 5);
      if (G.timer <= 0) {
        if (G.phase === 'goal') { G.phase = 'play'; place(1 - G.scorer); sfx.place(); }
        else if (G.timer > -1) {
          G.timer = -9;
          if (isHostOnline()) { NET.over = G.score[0] > G.score[1] ? 0 : 1; pushState(); }
          else if (G.mode === 'cpu' || G.mode === 'duo') showEnd();
        }
      }
    }

    const px = puck.x, py = puck.y, h0 = G.hits, svx = Math.sign(puck.vx), svy = Math.sign(puck.vy);
    if (isHostOnline() && G.phase === 'play') applyCorr(dt);
    acc += dt;
    const n = Math.min(40, Math.floor(acc / DT));
    for (let i = 0; i < n; i++) {
      for (const m of mallets) moveMallet(m, DT, i, n);
      if (G.phase === 'play') {
        if (!isHostOnline()) stepPuck(DT);
        else if (owner()) { stepPuck(DT); checkHandoff(); }
        else if (puck.vis > 0) ghostStep(DT, mallets[0], mallets[1]);
      }
      acc -= DT;
    }
    if (isHostOnline() && G.phase === 'play' && NET.hostStats) measure(px, py, h0, svx, svy, dt);
    if (n === 40) acc = 0;
    for (const m of mallets) { m.fx = m.tx; m.fy = m.ty; m.glow = Math.max(0, m.glow - dt * 3); }

    if (G.phase === 'play') {
      const sp = hyp(puck.vx, puck.vy);
      if (sp < 25) G.idle += dt; else G.idle = 0;
      // ha a korong túl sokáig áll a gép térfelén (vagy szimulációban bárhol), óvatosan kimozdítjuk
      const half = puck.y < TH / 2 ? 1 : 0;
      if (G.idle > 10 && mallets[half].ctrl === 'ai') { G.resets++; place(half); }
      if (G.overlapT > 0.4) { G.resets++; G.overlapT = 0; place(half); }
      trail.push({ x: puck.x, y: puck.y, sp });
      if (trail.length > 10) trail.shift();
    } else trail.length = 0;
    fxDecay(dt);
    if (isHostOnline()) sendPeer(dt);
  }
  function fxDecay(dt) {
    G.flash = Math.max(0, G.flash - dt * 1.4);
    G.banner = Math.max(0, G.banner - dt);
    for (let i = parts.length - 1; i >= 0; i--) {
      const q = parts[i];
      q.life -= dt; q.x += q.vx * dt; q.y += q.vy * dt; q.vx *= 0.95; q.vy *= 0.95;
      if (q.life <= 0) parts.splice(i, 1);
    }
  }

  /* ───── Online: közös (a korong gazdája az, akinek a térfelén van) ───── */
  const PH = ['play', 'goal', 'over'];
  const r1 = (v) => Math.round(v);
  const oneWay = () => clamp(NET.rtt / 2, 0.01, 0.15);
  // a vendég nincs itt (várakozás / a gép játszik helyette): mindent a házigazda szimulál
  const solo = () => isHostOnline() && (NET.hold || NET.aiTake);
  const owner = () => NET.own === mySide() || solo();
  // ennyivel a vonalon túl adjuk át a korongot: addig a saját ütőnk még elérheti
  const BAND = PR;
  const pkArr = () => [r1(puck.x), r1(puck.y), r1(puck.vx), r1(puck.vy)];
  const sideOf = () => (puck.y > TH / 2 ? 0 : 1);
  const okArr = (a) => Array.isArray(a) && a.length === 4 && a.every((v) => typeof v === 'number' && isFinite(v));
  // új korszak, új gazda; az átadáskori állapotot egy darabig minden csomagban újraküldjük
  function newEpoch(side) {
    NET.ep++; NET.own = side; NET.pkT = now();
    NET.ho = { pk: pkArr(), pc: now(), until: now() + 0.8 };
    NET.sendT = 0;
  }
  // csak a házigazda: elhelyezés, gól után, újratöltés vagy kiesés után ő osztja ki a korongot
  function assignPuck(side) { newEpoch(side); NET.live = true; }
  function place(side) { placePuck(side); if (isHostOnline()) assignPuck(side); }
  function checkHandoff() {
    if (!online() || solo() || NET.own !== mySide() || G.phase !== 'play' || !(puck.vis > 0)) return;
    if (mySide() === 0 ? puck.y < TH / 2 - BAND : puck.y > TH / 2 + BAND) { newEpoch(1 - mySide()); NET.stats.ho = (NET.stats.ho || 0) + 1; }
  }
  function applyCorr(dt) {
    NET.fastCorr = Math.max(0, (NET.fastCorr || 0) - dt);
    const kc = Math.min(1, dt * (NET.fastCorr > 0 ? 18 : 7));
    let cx = NET.corr.x * kc, cy = NET.corr.y * kc;
    const cl = hyp(cx, cy), cmax = dt * (NET.fastCorr > 0 ? NET.fastMax || 2200 : 2200);   // képkockánként legfeljebb ennyit csúszik (nincs ugrás)
    if (cl > cmax) { cx *= cmax / cl; cy *= cmax / cl; }
    NET.corr.x -= cx; NET.corr.y -= cy;
    puck.x += cx; puck.y += cy;
  }
  // nem mi vagyunk a gazdák: helyi előrejelzés (falak, ütők), a gazda csomagjai finoman korrigálják
  function ghostStep(dt, me, opp) {
    puck.x += puck.vx * dt; puck.y += puck.vy * dt;
    const f = Math.exp(-FRICTION * dt); puck.vx *= f; puck.vy *= f;
    collideMallet(me); collideMallet(opp);
    walls();
    unstick([me]);
    // a kapuba csúszott: elrejtjük, a gazda dönt a gólról
    if (puck.x > GX1 && puck.x < GX2 && (puck.y < 0 || puck.y > TH)) { puck.vis = 0; puck.vx = puck.vy = 0; }
  }
  // a vendég a gazda: a saját kapujába csúszott korongot jelenti a házigazdának
  function guestOwnerStep(dt, me, opp) {
    puck.x += puck.vx * dt; puck.y += puck.vy * dt;
    const f = Math.exp(-FRICTION * dt); puck.vx *= f; puck.vy *= f;
    collideMallet(me); collideMallet(opp);
    walls();
    unstick([me]);
    if (puck.x > GX1 && puck.x < GX2 && puck.y < 0) { puck.vis = 0; puck.vx = puck.vy = 0; reportGoal(); return; }
    if (!isFinite(puck.x) || !isFinite(puck.y) || !isFinite(puck.vx) || !isFinite(puck.vy)) { puck.x = TW / 2; puck.y = TH * 0.28; puck.vx = puck.vy = 0; }
    puck.x = clamp(puck.x, PR, TW - PR);
    checkHandoff();
  }
  function reportGoal() {
    if (NET.goalEp === NET.ep && now() - NET.goalT < 0.6) return;
    NET.goalEp = NET.ep; NET.goalT = now();
    if (NET.room) NET.room.act({ t: 'goal', ep: NET.ep });
  }
  // küldés ~30/s, mindkét irányban: saját ütő + a korong, ha mi vagyunk a gazdája (vagy épp átadtuk)
  function sendPeer(dt) {
    NET.sendT -= dt; NET.pingT -= dt;
    if (!NET.room) return;
    if (NET.pingT <= 0) { NET.pingT = 1; NET.room.fast({ t: 'pg', c: now() }); }
    if (NET.sendT > 0) return;
    NET.sendT = SEND_DT;
    const c = Math.round(now() * 1000);
    const d = { t: isGuest() ? 'in' : 's', k: NET.key, n: ++NET.outN, c, ep: NET.ep, ow: NET.own };
    if (isGuest()) {
      const me = mallets[1];
      d.m = [r1(me.x), r1(me.y), r1(me.svx || 0), r1(me.svy || 0)];
    } else {
      const m0 = mallets[0];
      d.m = [r1(m0.x), r1(m0.y), r1(m0.vx), r1(m0.vy)];
      d.ph = PH.indexOf(G.phase); d.tm = Math.round(G.timer * 100) / 100;
      d.sc = G.score.slice(); d.sr = G.scorer; d.hd = NET.hold ? 1 : 0;
    }
    if (owner() && (!isGuest() || NET.live)) { d.pk = pkArr(); d.pc = c; }
    else if (NET.ho && now() < NET.ho.until) { d.pk = NET.ho.pk; d.pc = Math.round(NET.ho.pc * 1000); }
    NET.room.fast(d);
  }

  /* ───── Online: házigazda ───── */
  function pushState() {
    if (!isHostOnline() || !NET.room) return;
    const st = {
      mid: NET.mid, sc: G.score.slice(), tg: G.target, nm: NET.names.slice(), ov: NET.over,
      pa: G.paused ? 1 : 0, pb: NET.pausedBy, aw: NET.hold ? NET.names[1] : '', ai: NET.aiTake ? 1 : 0,
    };
    const key = JSON.stringify(st);
    if (key === NET.lastState) return;
    NET.lastState = key;
    NET.room.setState(st);
    store.set('on:' + NET.room.code, { sc: G.score, tg: G.target, mid: NET.mid, nm: NET.names, gp: NET.guestPid, ov: NET.over });
  }
  // a vendég kiesett? -> várunk, 15 mp után a gép veszi át az ütőjét, amíg vissza nem jön
  function hostPresence() {
    const room = NET.room;
    if (!room) return;
    const gp = room.players.find((p) => p.pid === NET.guestPid);
    const on = !!(gp && gp.online);
    if (gp && gp.name && gp.name !== NET.names[1]) { NET.names[1] = gp.name; pushState(); }
    if (on) {
      if (NET.hold || NET.aiTake) {
        NET.hold = false; NET.aiTake = false; NET.awayT = 0;
        const m = mallets[1]; m.ctrl = 'remote'; m.tx = m.fx = m.x; m.ty = m.fy = m.y;
        if (G.phase === 'play') assignPuck(sideOf());   // újra kiosztjuk a korongot (a vendég állapota elavult lehet)
        pushState();
      }
      return;
    }
    if (G.phase === 'over') return;
    if (!NET.awayT) { NET.awayT = now(); NET.hold = true; pushState(); }
    else if (NET.hold && now() - NET.awayT > 15) {
      NET.hold = false; NET.aiTake = true; mallets[1].ctrl = 'ai'; mallets[1].diff = 1; mallets[1].ai.snap = null;
      assignPuck(0); NET.live = true; pushState();
    }
  }
  function onAction(pid, a) {
    if (!a || typeof a !== 'object') return;
    if (pid !== NET.room.me && pid !== NET.guestPid) return;   // csak a két játékos
    // a vendég a saját térfelén (ahol ő a korong gazdája) gólt kapott
    if (a.t === 'goal') {
      if (pid === NET.guestPid && G.phase === 'play' && !G.paused && !solo() && NET.own === 1 && a.ep === NET.ep) {
        puck.vis = 0; puck.vx = puck.vy = 0;
        goal(0);
      }
      return;
    }
    if (a.t === 'pause') {
      if (G.phase === 'over') return;
      const on = !!a.on;
      if (on === G.paused) return;
      G.paused = on;
      const p = NET.room.players.find((x) => x.pid === pid);
      NET.pausedBy = on ? (p ? p.name : '') : '';
      if (!on) { last = performance.now(); for (const m of mallets) { m.fx = m.tx; m.fy = m.ty; } }
      pushState();
    }
  }
  function onFast(pid, d) {
    if (!d || typeof d !== 'object' || !NET.room) return;
    if (d.t === 'pg') { if (typeof d.c === 'number') NET.room.fast({ t: 'po', c: d.c, to: pid }); return; }
    if (d.t === 'po') {
      if (d.to === NET.room.me && typeof d.c === 'number') NET.rtt = NET.rtt * 0.75 + clamp(now() - d.c, 0, 1) * 0.25;
      return;
    }
    if (NET.role === 'host') { if (pid === NET.guestPid && d.t === 'in') onPeer(d, false); }
    else if (d.t === 's') onPeer(d, true);
  }

  /* ───── Online: a másik fél csomagja ───── */
  // a gazda korongja előrevetítve (falakkal, súrlódással és a gazda ütőjével, ha ismerjük)
  function extrap(pk, t, om) {
    const sv = { x: puck.x, y: puck.y, vx: puck.vx, vy: puck.vy };
    puck.x = pk[0]; puck.y = pk[1]; puck.vx = pk[2]; puck.vy = pk[3];
    const n = Math.ceil(t / (1 / 240));
    const h = n ? t / n : 0;
    const muted = settings.mute; settings.mute = true;
    let mx = om ? om[0] : 0, my = om ? om[1] : 0;
    const side = om ? (om[1] > TH / 2 ? 0 : 1) : 0;
    let mvx = om ? clamp(om[2], -MALLET_VCAP, MALLET_VCAP) : 0, mvy = om ? clamp(om[3], -MALLET_VCAP, MALLET_VCAP) : 0;
    for (let i = 0; i < n; i++) {
      puck.x += puck.vx * h; puck.y += puck.vy * h;
      const f = Math.exp(-FRICTION * h); puck.vx *= f; puck.vy *= f;
      if (om) {
        // az ütő a sebességével halad (legfeljebb 0,1 mp-ig), a saját térfelén marad
        if (i * h < 0.1) { mx = clamp(mx + mvx * h, MR, TW - MR); my = side === 0 ? clamp(my + mvy * h, TH / 2 + MR, TH - MR) : clamp(my + mvy * h, MR, TH / 2 - MR); }
        else mvx = mvy = 0;
        const dx = puck.x - mx, dy = puck.y - my, d = hyp(dx, dy);
        if (d < PR + MR && d > 1e-6) {
          const nx = dx / d, ny = dy / d;
          puck.x = mx + nx * (PR + MR); puck.y = my + ny * (PR + MR);
          const vn = (puck.vx - mvx) * nx + (puck.vy - mvy) * ny;
          if (vn < 0) { puck.vx -= (1 + E_MALLET) * vn * nx; puck.vy -= (1 + E_MALLET) * vn * ny; capPuck(); }
        }
      }
      walls();
    }
    settings.mute = muted;
    const out = { x: puck.x, y: puck.y, vx: puck.vx, vy: puck.vy };
    Object.assign(puck, sv);
    return out;
  }
  function onPeer(d, fromHost) {
    if (d.k !== NET.inK) {   // a másik fél (újra)csatlakozott: új sorszámozás
      NET.inK = d.k; NET.inN = -1; NET.base = null;
      if (fromHost) NET.ep = -1;   // a házigazda korszakát mindenképp elfogadjuk
      else if (G.phase === 'play' && NET.own === 1 && !solo()) assignPuck(sideOf());   // a vendég újratöltött: újra kiosztjuk
    }
    if (!(d.n > NET.inN)) return;
    NET.inN = d.n;
    const rt = now();
    // hálózati ingadozás: a legkisebb látott késéshez képest mennyit késett ez a csomag
    let late = 0;
    if (typeof d.c === 'number') {
      const dl = rt - d.c / 1000;
      if (NET.base == null || dl < NET.base) NET.base = dl; else NET.base += (dl - NET.base) * 0.002;
      late = clamp(dl - NET.base, 0, 0.2);
    }
    if (okArr(d.m)) NET.opp = { x: clamp(d.m[0], 0, TW), y: clamp(d.m[1], 0, TH), vx: clamp(d.m[2], -9000, 9000), vy: clamp(d.m[3], -9000, 9000), rt, late };
    if (fromHost && !hostFields(d, rt)) return;
    if (!fromHost && G.phase !== 'play') return;
    const pk = okArr(d.pk) ? d.pk : null;
    const dur = clamp(oneWay() + late + (pk && typeof d.pc === 'number' && typeof d.c === 'number' ? (d.c - d.pc) / 1000 : 0), 0, 0.4);
    if (typeof d.ep === 'number' && (d.ow === 0 || d.ow === 1)) {
      // újabb korszak, vagy egyenlőségnél a házigazda nyer
      if (d.ep > NET.ep || (fromHost && d.ep === NET.ep && d.ow !== NET.own)) {
        NET.ep = d.ep; NET.own = d.ow; NET.ho = null;
        if (d.ow === mySide()) { takeOver(pk, dur); return; }
      }
    }
    if (pk) { const S = NET.stats; S.rx = (S.rx || 0) + 1; if (d.ep < NET.ep) S.old = (S.old || 0) + 1; if (owner()) S.mine = (S.mine || 0) + 1; }
    if (pk && d.ep === NET.ep && !owner() && d.ow === NET.own) remotePuck(pk, dur, okArr(d.m) && d.pc === d.c ? d.m : null);
  }
  // mi lettünk a gazdák: az átadott állapotból folytatjuk (ha közben mi már megütöttük, a miénk érvényes)
  function takeOver(pk, dur) {
    NET.pkT = now();
    if (!pk) return;
    const S = extrap(pk, dur);
    if (!NET.live || !(puck.vis > 0)) {
      Object.assign(puck, S); puck.vis = 1; trail.length = 0; NET.corr.x = NET.corr.y = 0; NET.live = true;
      return;
    }
    if (now() - NET.localHitT < dur + 0.1) return;
    const ex = S.x - puck.x, ey = S.y - puck.y;
    const err = hyp(ex, ey);
    if (err > 1200) { Object.assign(puck, S); NET.corr.x = NET.corr.y = 0; trail.length = 0; NET.stats.hard = (NET.stats.hard || 0) + 1; }
    else { puck.vx = S.vx; puck.vy = S.vy; NET.corr.x = ex; NET.corr.y = ey; NET.fastCorr = 0.2; NET.fastMax = err > 500 ? 4500 : 2200; }
  }
  // a gazda korongja: előrevetítjük a mostani időre, a különbséget fokozatosan pótoljuk
  function remotePuck(pk, dur, om) {
    NET.pkT = now();
    NET.stats.snaps++;
    const S = extrap(pk, dur, om);
    if (!NET.live || (!(puck.vis > 0) && !(pk[0] > GX1 && pk[0] < GX2 && (pk[1] < PR || pk[1] > TH - PR)))) {
      Object.assign(puck, S); puck.vis = 1; trail.length = 0; NET.live = true; NET.corr.x = NET.corr.y = 0;
      return;
    }
    const sS = hyp(S.vx, S.vy), sD = hyp(puck.vx, puck.vy);
    const agree = sS < 150 || sD < 150 || (S.vx * puck.vx + S.vy * puck.vy) / (sS * sD) > 0.5;
    if (!agree && now() - NET.localHitT < NET.rtt + 0.2) return;   // a gazda még nem látta a mi (előre jelzett) ütésünket
    const ex = S.x - puck.x, ey = S.y - puck.y, err = hyp(ex, ey);
    if (err > 1200) {
      NET.stats.hard = (NET.stats.hard || 0) + 1;
      Object.assign(puck, S); NET.corr.x = NET.corr.y = 0; trail.length = 0;
    } else if (!agree || err > 200) {
      // nagy eltérés (pl. az ellenfél ütése): az irányt átvesszük, a helyet gyorsan, de csúsztatva pótoljuk
      NET.stats.redir = (NET.stats.redir || 0) + 1;
      if (err > 500) NET.stats.big = (NET.stats.big || 0) + 1;
      puck.vx = S.vx; puck.vy = S.vy; NET.corr.x = ex; NET.corr.y = ey; NET.fastCorr = 0.2; NET.fastMax = err > 500 ? 4500 : 2200;
    } else {
      NET.corr.x = ex; NET.corr.y = ey;
      puck.vx += (S.vx - puck.vx) * 0.5; puck.vy += (S.vy - puck.vy) * 0.5;
    }
  }
  // vendég: a házigazda csomagjának meccsadatai (állás, szakasz); igaz, ha játék folyik
  function hostFields(sn, rt) {
    sn.rt = rt;
    NET.snap = sn;
    const ph = PH[sn.ph] || 'play';
    if (Array.isArray(sn.sc)) {
      for (let i = 0; i < 2; i++) {
        if (sn.sc[i] > G.score[i]) {
          goalFx(i, puck.x);
          G.scorer = i;
          if (sn.sc[i] >= G.target) { if (i === mySide()) sfx.win(); else sfx.lose(); }
          else sfx.goal(i === mySide());
        }
      }
      G.score = sn.sc.slice();
    }
    if (sn.sr >= 0) G.scorer = sn.sr;
    if (ph !== 'play') {
      G.phase = ph; G.timer = sn.tm;
      NET.live = false;
      return false;
    }
    if (G.phase !== 'play') { sfx.place(); G.phase = 'play'; NET.live = false; }
    return true;
  }

  /* ───── Online: vendég ───── */
  function guestUpdate(dt) {
    const me = mallets[1], opp = mallets[0];
    // billentyűzet (tükrözve)
    const kx = (keys.ArrowRight ? 1 : 0) - (keys.ArrowLeft ? 1 : 0) + (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
    const ky = (keys.ArrowDown ? 1 : 0) - (keys.ArrowUp ? 1 : 0) + (keys.KeyS ? 1 : 0) - (keys.KeyW ? 1 : 0);
    if (kx || ky) { me.keys = true; me.tx = me.x - Math.sign(kx) * 400; me.ty = me.y - Math.sign(ky) * 400; clampTarget(me); }
    else if (me.keys) { me.tx = me.x; me.ty = me.y; }
    const sn = NET.snap, o = NET.opp;
    // az ellenfél ütője: a mostani időre előrevetítve, simítva
    if (o) {
      const la = Math.min(now() - o.rt + oneWay() + o.late, 0.15);
      const tx = o.x + o.vx * la, ty = o.y + o.vy * la;
      const k = Math.min(1, dt * 16);
      opp.x += (tx - opp.x) * k; opp.y += (ty - opp.y) * k;
      constrain(opp);
      opp.vx = o.vx; opp.vy = o.vy;
    }
    if (sn && G.phase !== 'play') { G.timer = Math.max(0, G.timer - dt); puck.vis = Math.max(0, puck.vis - dt * 5); }
    const live = G.phase === 'play' && NET.live && sn && now() - sn.rt < 0.5;
    const px = puck.x, py = puck.y, h0 = G.hits, svx = Math.sign(puck.vx), svy = Math.sign(puck.vy);
    if (live) applyCorr(dt);
    acc += dt;
    const n = Math.min(40, Math.floor(acc / DT));
    for (let i = 0; i < n; i++) {
      moveMallet(me, DT, i, n);
      if (live && puck.vis > 0) {
        if (owner()) guestOwnerStep(DT, me, opp);
        else ghostStep(DT, me, opp);
      }
      acc -= DT;
    }
    if (n === 40) acc = 0;
    me.fx = me.tx; me.fy = me.ty;
    for (const m of mallets) m.glow = Math.max(0, m.glow - dt * 3);
    if (live && NET.goalEp === NET.ep && !(puck.vis > 0)) reportGoal();   // ismétlés, amíg a házigazda nem nyugtázza
    me.svx = (me.svx || 0) * 0.6 + me.vx * 0.4; me.svy = (me.svy || 0) * 0.6 + me.vy * 0.4;
    sendPeer(dt);
    if (live) measure(px, py, h0, svx, svy, dt);
    if (live) {
      trail.push({ x: puck.x, y: puck.y, sp: hyp(puck.vx, puck.vy) });
      if (trail.length > 10) trail.shift();
    } else if (G.phase !== 'play') trail.length = 0;
    fxDecay(dt);
  }
  // simaság mérése (teszthez; ütközéses és falpattanásos képkockák nélkül)
  function measure(px, py, h0, svx, svy, dt) {
    if (G.hits !== h0 || svx !== Math.sign(puck.vx) || svy !== Math.sign(puck.vy) || !(puck.vis > 0)) return;
    const exp = hyp(puck.vx, puck.vy) * dt, got = hyp(puck.x - px, puck.y - py), dev = Math.abs(got - exp);
    NET.stats.frames++;
    if (dev > NET.stats.maxJump) NET.stats.maxJump = dev;
    if (dev > 40) NET.stats.jumps++;
  }
  function text(str, x, y, size, color, rot, weight = 800) {
    ctx.save();
    ctx.translate(x, y);
    if (rot) ctx.rotate(Math.PI);
    ctx.font = `${weight} ${size}px -apple-system, BlinkMacSystemFont, "SF Pro Text", "Inter", "Segoe UI", Roboto, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = color;
    ctx.fillText(str, 0, 0);
    ctx.restore();
  }
  // asztal-koordináta -> képernyő (a vendégnél 180°-kal elforgatva)
  const SX = (x) => view.x + (isGuest() ? TW - x : x) * view.s;
  const SY = (y) => view.y + (isGuest() ? TH - y : y) * view.s;
  function drawMallet(m) {
    const s = view.s, x = SX(m.x), y = SY(m.y), r = MR * s;
    const sd = vs(m.side), col = COLORS[sd], rgb = RGB[sd];
    // árnyék
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath(); ctx.arc(x + r * 0.12, y + r * 0.18, r * 1.02, 0, Math.PI * 2); ctx.fill();
    // külső gyűrű
    ctx.shadowColor = col; ctx.shadowBlur = 12 + 18 * m.glow;
    const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.35, r * 0.1, x, y, r);
    g.addColorStop(0, `rgba(${rgb},1)`); g.addColorStop(0.7, col); g.addColorStop(1, `rgba(${rgb},0.75)`);
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    ctx.shadowBlur = 0;
    // belső mélyedés
    ctx.fillStyle = 'rgba(8,12,20,0.55)';
    ctx.beginPath(); ctx.arc(x, y, r * 0.68, 0, Math.PI * 2); ctx.fill();
    // fogantyú
    const kg = ctx.createRadialGradient(x - r * 0.15, y - r * 0.2, r * 0.05, x, y, r * 0.45);
    kg.addColorStop(0, '#FFFFFF'); kg.addColorStop(0.35, `rgba(${rgb},1)`); kg.addColorStop(1, `rgba(${rgb},0.6)`);
    ctx.fillStyle = kg;
    ctx.beginPath(); ctx.arc(x, y, r * 0.42, 0, Math.PI * 2); ctx.fill();
    // fény
    ctx.strokeStyle = `rgba(255,255,255,${0.35 + 0.5 * m.glow})`;
    ctx.lineWidth = Math.max(1, r * 0.06);
    ctx.beginPath(); ctx.arc(x, y, r * 0.86, Math.PI * 1.1, Math.PI * 1.6); ctx.stroke();
  }
  function drawPuck() {
    const s = view.s, r = PR * s;
    for (let i = 0; i < trail.length; i++) {
      const t = trail[i];
      if (t.sp < 700) continue;
      const a = (i + 1) / trail.length;
      ctx.fillStyle = `rgba(200,230,255,${a * 0.16 * Math.min(1, t.sp / 2500)})`;
      ctx.beginPath(); ctx.arc(SX(t.x), SY(t.y), r * (0.5 + 0.5 * a), 0, Math.PI * 2); ctx.fill();
    }
    const x = SX(puck.x), y = SY(puck.y);
    ctx.globalAlpha = puck.vis;
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath(); ctx.arc(x + r * 0.15, y + r * 0.22, r, 0, Math.PI * 2); ctx.fill();
    ctx.shadowColor = 'rgba(190,230,255,0.9)'; ctx.shadowBlur = 14;
    const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
    g.addColorStop(0, '#FFFFFF'); g.addColorStop(0.55, '#E2E8F0'); g.addColorStop(1, '#94A3B8');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(15,23,42,0.35)'; ctx.lineWidth = Math.max(1, r * 0.1);
    ctx.beginPath(); ctx.arc(x, y, r * 0.62, 0, Math.PI * 2); ctx.stroke();
    ctx.globalAlpha = 1;
  }
  function draw() {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#0B0B10';
    ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.drawImage(tableCv, 0, 0);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    const s = view.s;
    ctx.save();
    ctx.beginPath(); ctx.rect(view.x - view.rail, view.y - view.rail, view.w + view.rail * 2, view.h + view.rail * 2); ctx.clip();
    const scr = G.scorer >= 0 ? vs(G.scorer) : -1;   // a gólszerző képernyő-oldala
    // gól-villanás
    if (G.flash > 0 && scr >= 0) {
      ctx.fillStyle = `rgba(${RGB[scr]},${0.22 * G.flash})`;
      ctx.fillRect(view.x, view.y, view.w, view.h);
    }
    // eredmény a középkörben (alul mindig a "saját")
    const flipTop = G.mode === 'duo';
    const fs = Math.round(110 * s);
    const bs = vs(0) === 0 ? 0 : 1, ts = 1 - bs;
    text(String(G.score[bs]), view.x + view.w / 2, view.y + (TH / 2 + 78) * s, fs, `rgba(${RGB[0]},${scr === 0 ? 0.3 + 0.5 * G.flash : 0.3})`, false, 900);
    text(String(G.score[ts]), view.x + view.w / 2, view.y + (TH / 2 - 78) * s, fs, `rgba(${RGB[1]},${scr === 1 ? 0.3 + 0.5 * G.flash : 0.3})`, flipTop, 900);
    if (online()) {
      const ns = Math.max(12, Math.round(30 * s));
      text(NET.names[bs] || '', view.x + view.w / 2, view.y + (TH / 2 + 185) * s, ns, `rgba(${RGB[0]},.6)`, false, 700);
      const tn = (NET.names[ts] || '') + (NET.aiTake && ts === 1 ? ' (gép játszik helyette)' : '');
      text(tn, view.x + view.w / 2, view.y + (TH / 2 - 185) * s, ns, `rgba(${RGB[1]},.6)`, false, 700);
    }
    // részecskék
    for (const q of parts) {
      ctx.globalAlpha = clamp(q.life * 1.6, 0, 1);
      ctx.fillStyle = q.wh ? '#FFFFFF' : COLORS[vs(q.sd)];
      ctx.beginPath(); ctx.arc(SX(q.x), SY(q.y), q.r * s * 1.4, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
    if (G.phase === 'play' || puck.vis > 0) drawPuck();
    for (const m of mallets) drawMallet(m);
    // feliratok
    if (G.mode === 'cpu' || G.mode === 'duo' || online()) {
      if ((G.phase === 'goal' || G.phase === 'over') && scr >= 0) {
        const t = 1 - clamp((G.phase === 'goal' ? G.timer : G.timer + 0.2) / 1.7, 0, 1);
        const sc = 1 + 0.25 * Math.sin(Math.min(1, t * 4) * Math.PI);
        const sz = Math.round(170 * s * sc);
        const col = COLORS[scr];
        ctx.shadowColor = col; ctx.shadowBlur = 24;
        text('GÓL!', view.x + view.w / 2, view.y + TH * 0.75 * s, sz, col, false, 900);
        text('GÓL!', view.x + view.w / 2, view.y + TH * 0.25 * s, sz, col, flipTop, 900);
        ctx.shadowBlur = 0;
      } else if (G.banner > 0) {
        ctx.globalAlpha = clamp(G.banner * 2, 0, 1);
        const ls = Math.max(13, Math.round(40 * s));
        let lb = G.mode === 'cpu' ? 'TE' : '1. JÁTÉKOS', lt = G.mode === 'cpu' ? 'GÉP' : '2. JÁTÉKOS';
        if (online()) { lb = 'TE'; lt = (NET.names[ts] || 'ELLENFÉL').toUpperCase(); }
        text(lb, view.x + view.w / 2, view.y + (TH / 2 + 260) * s, ls, COLORS[0], false, 800);
        text(lt, view.x + view.w / 2, view.y + (TH / 2 - 260) * s, ls, COLORS[1], flipTop, 800);
        ctx.globalAlpha = 1;
      }
      if (isHostOnline() && NET.hold) {
        ctx.fillStyle = 'rgba(15,15,19,.8)';
        ctx.fillRect(view.x, view.y + view.h / 2 - 30, view.w, 60);
        text(`${NET.names[1] || 'Az ellenfél'} nem elérhető — várakozás…`, view.x + view.w / 2, view.y + view.h / 2, Math.max(13, Math.round(32 * s)), '#F4F4F5', false, 700);
      }
    }
    ctx.restore();
  }

  /* ───── Ciklus ───── */
  let last = performance.now();
  function frame(t) {
    const dt = Math.min(0.05, Math.max(0, (t - last) / 1000));
    last = t;
    if (!G.paused) update(dt);
    else if (isHostOnline()) { NET.pauseT -= dt; if (NET.pauseT <= 0) { NET.pauseT = 0.2; NET.sendT = 0; sendPeer(0); } }   // szünetben is küldünk, ritkábban
    draw();
    requestAnimationFrame(frame);
  }

  /* ───── Bevitel ───── */
  const touches = new Map();   // pointerId -> oldal
  const toTX = (cx) => { const x = (cx - view.x) / view.s; return isGuest() ? TW - x : x; };
  const toTY = (cy) => { const y = (cy - view.y) / view.s; return isGuest() ? TH - y : y; };
  function sideFor(e) {
    if (isGuest()) return 1;
    if (G.mode !== 'duo') return 0;
    return e.clientY >= view.y + view.h / 2 ? 0 : 1;
  }
  function aim(side, e) {
    const m = mallets[side];
    if (m.ctrl !== 'human') return;
    m.keys = false;
    m.tx = toTX(e.clientX); m.ty = toTY(e.clientY);
    clampTarget(m);
  }
  const playing = () => (G.mode === 'cpu' || G.mode === 'duo' || G.mode === 'online') && !G.paused;
  cv.addEventListener('pointerdown', (e) => {
    unlockAudio();
    e.preventDefault();
    if (!playing()) return;
    const side = sideFor(e);
    touches.set(e.pointerId, side);
    try { cv.setPointerCapture(e.pointerId); } catch (err) { /* nem baj */ }
    aim(side, e);
  }, { passive: false });
  cv.addEventListener('pointermove', (e) => {
    if (!playing()) return;
    if (touches.has(e.pointerId)) aim(touches.get(e.pointerId), e);
    else if (e.pointerType === 'mouse' && (G.mode === 'cpu' || online())) aim(isGuest() ? 1 : 0, e);
  });
  const endTouch = (e) => { touches.delete(e.pointerId); };
  cv.addEventListener('pointerup', endTouch);
  cv.addEventListener('pointercancel', endTouch);
  cv.addEventListener('lostpointercapture', endTouch);
  document.addEventListener('touchmove', (e) => { if (!e.target.closest || !e.target.closest('.overlay')) e.preventDefault(); }, { passive: false });
  document.addEventListener('gesturestart', (e) => e.preventDefault());

  const keys = {};
  window.addEventListener('keydown', (e) => {
    if (e.target && e.target.tagName === 'INPUT') return;
    keys[e.code] = true;
    if ((G.mode === 'cpu' || G.mode === 'duo' || online()) && $('ov-end').hidden) {
      if (e.code === 'Space' || e.code === 'Escape' || e.code === 'KeyP') { e.preventDefault(); togglePause(); }
    }
    if (e.code === 'KeyM') setMute(!settings.mute);
    if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
  });
  window.addEventListener('keyup', (e) => { keys[e.code] = false; });
  window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; });

  /* ───── Képernyők ───── */
  const show = (id, on) => { $(id).hidden = !on; };
  const OVERLAYS = ['ov-start', 'ov-help', 'ov-pause', 'ov-end', 'ov-online', 'ov-msg'];
  function hideAll() { OVERLAYS.forEach((id) => show(id, false)); }
  function refreshMenu() {
    document.querySelectorAll('#seg-diff button').forEach((b) => b.classList.toggle('on', +b.dataset.v === settings.diff));
    document.querySelectorAll('.seg-target button').forEach((b) => b.classList.toggle('on', +b.dataset.v === settings.target));
    const names = ['Könnyű', 'Közepes', 'Nehéz'];
    const p = names.map((n, i) => `<span class="nw">${n}: <b style="color:#D4D4D8">${stats.w[i]}–${stats.l[i]}</b></span>`);
    $('stats').innerHTML = 'Mérleg a gép ellen (győzelem–vereség)<br>' + p.join(' · ');
  }
  function toMenu() {
    hideAll();
    $('hud').hidden = true;
    newMatch('demo');
    refreshMenu();
    show('ov-start', true);
  }
  function start(mode) {
    unlockAudio();
    sfx.click();
    hideAll();
    touches.clear();
    newMatch(mode);
    $('hud').hidden = false;
  }
  function togglePause(force) {
    if (online()) {
      // online: a szünet közös, a házigazda dönt róla
      const p = force !== undefined ? force : !G.paused;
      if (NET.room && G.phase !== 'over' && NET.over < 0) NET.room.act({ t: 'pause', on: p });
      return;
    }
    if (!(G.mode === 'cpu' || G.mode === 'duo') || G.phase === 'over') return;
    const p = force !== undefined ? force : !G.paused;
    if (p === G.paused) return;
    G.paused = p;
    if (p) {
      $('pause-title').textContent = 'Szünet';
      $('pause-score').textContent = G.mode === 'cpu' ? `Te ${G.score[0]} : ${G.score[1]} Gép` : `Alsó ${G.score[0]} : ${G.score[1]} Felső`;
      $('restart').hidden = false;
      $('to-menu').textContent = '‹ Főmenü';
      show('ov-pause', true);
    } else {
      show('ov-pause', false);
      touches.clear();
      for (const m of mallets) { m.fx = m.tx = m.x; m.fy = m.ty = m.y; }
      last = performance.now();
    }
  }
  function showEnd() {
    const w = G.score[0] > G.score[1] ? 0 : 1;
    const ovE = $('ov-end');
    ovE.classList.toggle('duo', G.mode === 'duo');
    $('again').hidden = false;
    $('end-wait').hidden = true;
    $('end-menu').textContent = '‹ Főmenü';
    if (online()) {
      const me = mySide();
      $('end-title').textContent = w === me ? 'Nyertél!' : 'Vesztettél';
      $('end-sub').textContent = w === me ? `Legyőzted: ${NET.names[1 - me] || 'ellenfél'}` : `${NET.names[w] || 'Az ellenfél'} nyert.`;
      show('end-top', false);
      $('again').hidden = NET.role !== 'host';
      $('end-wait').hidden = NET.role === 'host';
      $('end-menu').textContent = 'Kilépés a szobából';
    } else if (G.mode === 'cpu') {
      $('end-title').textContent = w === 0 ? 'Nyertél!' : 'A gép nyert';
      $('end-sub').textContent = w === 0 ? `Legyőzted a gépet (${DIFFS[settings.diff].name}).` : `Próbáld újra – menni fog! (${DIFFS[settings.diff].name})`;
      show('end-top', false);
    } else {
      $('end-title').textContent = w === 0 ? 'Nyertél!' : 'Vesztettél';
      $('end-sub').textContent = w === 0 ? 'Az alsó játékos győzött.' : 'A felső játékos győzött.';
      $('end-top-title').textContent = w === 1 ? 'Nyertél!' : 'Vesztettél';
      $('end-top-sub').textContent = `${G.score[1]} : ${G.score[0]}`;
      show('end-top', true);
    }
    const bs = vs(0) === 0 ? 0 : 1;
    $('end-score').innerHTML = `<span class="c0">${G.score[bs]}</span><span class="dash">:</span><span class="c1">${G.score[1 - bs]}</span>`;
    show('ov-pause', false);
    show('ov-end', true);
    $('hud').hidden = true;
    // véletlen koppintás ellen: a gombok egy pillanatig nem reagálnak
    ovE.style.pointerEvents = 'none';
    setTimeout(() => { ovE.style.pointerEvents = ''; }, 700);
  }
  function msg(title, sub) {
    hideAll();
    $('hud').hidden = true;
    $('msg-title').textContent = title;
    $('msg-sub').textContent = sub || '';
    show('ov-msg', true);
  }

  /* ───── Online: menü, váró, indítás ───── */
  function leaveRoom() {
    const room = NET.room;
    NET.room = null;
    if (room) { try { room.leave(); } catch (e) { /* mindegy */ } store.del('on:' + room.code); }
    if (window.Online) Online.banner('');
  }
  function toHub() { leaveRoom(); location.href = '../'; }
  function openOnline() {
    if (!window.Online) { msg('Az online mód nem elérhető', 'Nem sikerült betölteni a kapcsolódáshoz szükséges fájlokat.'); return; }
    unlockAudio();
    hideAll();
    show('ov-online', true);
    Online.menu($('onl-box'), {
      ns: NS, title: 'Online léghoki', max: 2, accent: '#38BDF8', onText: '#082F49',
      onRoom: enterRoom,
      onBack: () => { hideAll(); show('ov-start', true); },
    });
  }
  function enterRoom(room) {
    NET.room = room;
    NET.role = room.isHost ? 'host' : 'guest';
    Online.autoBanner(room);
    room.on('fast', onFast);
    room.on('state', onState);
    if (room.isHost) room.on('action', onAction);
    room.on('closed', () => { if (NET.room === room) { leaveRoom(); msg('A szoba bezárult', 'A házigazda kilépett, vagy a szoba megszűnt.'); } });
    room.on('start', (cfg) => { if (NET.room === room) beginOnline(cfg || {}, false); });
    if (room.isHost && room.started) { beginOnline(room.cfg || {}, true); return; }   // házigazda újratöltés után
    Online.lobby($('onl-box'), room, {
      min: 2, title: 'Online léghoki', accent: '#38BDF8', onText: '#082F49',
      startLabel: 'Indítás',
      note: lobbyNote,
      onStart: (r) => r.startGame({ tg: settings.target }),
      onLeave: () => { NET.room = null; Online.banner(''); hideAll(); show('ov-start', true); },
    });
  }
  // a váróban a házigazda választja ki, hány gólig tart a meccs
  function lobbyNote(room) {
    if (!room.isHost) return '<p class="best">A győzelemhez kellő gólszámot a házigazda választja ki.</p>';
    return '<div class="opt"><div class="opt-label">Győzelemig</div><div class="seg">' +
      [5, 7, 10].map((v) => `<button data-tg="${v}" class="${v === settings.target ? 'on' : ''}">${v} gól</button>`).join('') + '</div></div>';
  }
  $('onl-box').addEventListener('click', (e) => {
    const b = e.target.closest('[data-tg]');
    if (!b || !NET.room) return;
    settings.target = +b.dataset.tg; store.set('target', settings.target); sfx.click();
    const nt = $('onl-box').querySelector('.note');
    if (nt) nt.innerHTML = lobbyNote(NET.room);
    refreshMenu();
  });
  function beginOnline(cfg, resume) {
    const room = NET.room;
    if (!room) return;
    hideAll();
    touches.clear();
    const host = room.players.find((p) => p.host) || room.players[0];
    const guest = room.players.find((p) => !p.host);
    NET.guestPid = guest ? guest.pid : null;
    NET.names = [host ? host.name : 'Házigazda', guest ? guest.name : 'Vendég'];
    NET.opp = null; NET.snap = null; NET.inK = ''; NET.inN = -1; NET.outN = 0; NET.base = null; NET.ho = null; NET.goalEp = -1; NET.pkT = 0;
    NET.ep = room.isHost ? Math.floor(Date.now() / 100) % 1e9 : -1; NET.own = -1; NET.key = Math.random().toString(36).slice(2, 7);
    NET.hold = false; NET.aiTake = false; NET.awayT = 0; NET.over = -1; NET.pausedBy = ''; NET.lastState = '';
    NET.st = null;
    NET.stats = { snaps: 0, jumps: 0, maxJump: 0, frames: 0 };
    newMatch('online');
    G.target = [5, 7, 10].includes(cfg.tg) ? cfg.tg : 7;
    if (room.isHost) {
      const sv = resume ? store.get('on:' + room.code, null) : null;
      if (sv) {
        if (Array.isArray(sv.sc)) G.score = sv.sc.slice(0, 2).map((v) => v | 0);
        NET.mid = sv.mid || 1;
        if (sv.gp) NET.guestPid = sv.gp;
        if (Array.isArray(sv.nm)) NET.names = sv.nm.slice(0, 2);
        if (sv.ov >= 0) { NET.over = sv.ov; G.phase = 'over'; G.timer = -9; }
        G.banner = 0;
      } else NET.mid = (NET.mid || 0) + 1;
      pushState();
    }
    $('hud').hidden = false;
  }
  function rematch() {
    if (!isHostOnline()) return;
    NET.mid++;
    NET.over = -1; NET.pausedBy = '';
    const tg = G.target;
    newMatch('online');
    G.target = tg;
    pushState();
  }
  // minden kliens (a házigazda is) ebből rajzolja a képernyőket
  function onState(st) {
    if (!st || !online()) return;
    const prev = NET.st;
    NET.st = st;
    if (Array.isArray(st.nm)) NET.names = st.nm.slice(0, 2);
    if (isGuest()) {
      if (typeof st.tg === 'number') G.target = st.tg;
      if (prev && st.mid !== prev.mid) { newMatch('online'); G.target = st.tg; NET.snapN = -1; }
      if (Array.isArray(st.sc) && (!prev || st.mid !== prev.mid)) G.score = st.sc.slice();
      const wasPaused = G.paused;
      G.paused = !!st.pa;
      if (wasPaused && !G.paused) { last = performance.now(); const me = mallets[1]; me.fx = me.tx = me.x; me.fy = me.ty = me.y; }
    }
    if (st.pa && st.ov < 0) {
      $('pause-title').textContent = 'Szünet';
      $('pause-score').textContent = `${st.pb ? st.pb + ' megállította a játékot. ' : ''}${NET.names[0]} ${st.sc[0]} : ${st.sc[1]} ${NET.names[1]}`;
      $('restart').hidden = true;
      $('to-menu').textContent = 'Kilépés a szobából';
      show('ov-pause', true);
    } else show('ov-pause', false);
    if (st.ov >= 0) { if (Array.isArray(st.sc)) G.score = st.sc.slice(); if ($('ov-end').hidden) showEnd(); }
    else if (!$('ov-end').hidden) { show('ov-end', false); $('hud').hidden = false; }
  }

  /* ───── Gombok ───── */
  $('play-cpu').onclick = () => start('cpu');
  $('play-duo').onclick = () => start('duo');
  $('play-online').onclick = openOnline;
  $('help-btn').onclick = () => { unlockAudio(); sfx.click(); show('ov-start', false); show('ov-help', true); };
  $('help-close').onclick = () => { show('ov-help', false); show('ov-start', true); };
  $('pause').addEventListener('click', (e) => { e.stopPropagation(); togglePause(true); });
  $('mute').addEventListener('click', (e) => { e.stopPropagation(); unlockAudio(); setMute(!settings.mute); });
  $('resume').onclick = () => togglePause(false);
  $('restart').onclick = () => start(G.mode);
  $('to-menu').onclick = () => { if (online()) leaveRoom(); toMenu(); };
  $('again').onclick = () => { if (online()) rematch(); else start(G.mode); };
  $('end-menu').onclick = () => { if (online()) leaveRoom(); toMenu(); };
  $('msg-ok').onclick = toMenu;
  document.querySelectorAll('.to-hub').forEach((b) => { b.onclick = (e) => { e.preventDefault(); toHub(); }; });
  document.querySelectorAll('#seg-diff button').forEach((b) => { b.onclick = () => { settings.diff = +b.dataset.v; store.set('diff', settings.diff); sfx.click(); refreshMenu(); }; });
  document.querySelectorAll('.seg-target button').forEach((b) => { b.onclick = () => { settings.target = +b.dataset.v; store.set('target', settings.target); sfx.click(); refreshMenu(); }; });
  document.addEventListener('visibilitychange', () => { if (document.hidden) togglePause(true); });

  /* ───── Teszt-hook ───── */
  window.__game = {
    G, mallets, puck, settings, DIFFS, view, TW, PR, MR, GX1, GX2, NET,
    get TH() { return TH; },
    start, toMenu, togglePause, openOnline, showEnd,
    step(dt) { update(dt); },
    newMatch,
    // gyorsított gép–gép szimuláció rajzolás nélkül; ellenőrzi, hogy a korong nem szökik ki és nem ragad be
    simulate(seconds, diffA = 1, diffB = 1) {
      newMatch('sim');
      mallets[0].diff = diffA; mallets[1].diff = diffB;
      const res = { goals: [0, 0], escapes: 0, maxIdle: 0, maxSpeed: 0, resets: 0, malletViolations: 0, maxOverlap: 0, longestNoGoal: 0 };
      const step = 1 / 60;
      let idle = 0, sinceGoal = 0, lastTotal = 0;
      for (let t = 0; t < seconds; t += step) {
        update(step);
        if (G.phase === 'play') {
          const inMouth = puck.x > GX1 && puck.x < GX2;
          if (puck.x < PR - 0.5 || puck.x > TW - PR + 0.5 || (!inMouth && (puck.y < PR - 0.5 || puck.y > TH - PR + 0.5))) res.escapes++;
          const sp = hyp(puck.vx, puck.vy);
          res.maxSpeed = Math.max(res.maxSpeed, sp);
          if (sp < 25) { idle += step; res.maxIdle = Math.max(res.maxIdle, idle); } else idle = 0;
          for (const m of mallets) res.maxOverlap = Math.max(res.maxOverlap, PR + MR - hyp(puck.x - m.x, puck.y - m.y));
        }
        for (const m of mallets) {
          if (m.x < MR - 0.01 || m.x > TW - MR + 0.01) res.malletViolations++;
          if (m.side === 0 && (m.y < TH / 2 + MR - 0.01 || m.y > TH - MR + 0.01)) res.malletViolations++;
          if (m.side === 1 && (m.y > TH / 2 - MR + 0.01 || m.y < MR - 0.01)) res.malletViolations++;
        }
        const tot = G.score[0] + G.score[1];
        if (tot !== lastTotal) { lastTotal = tot; sinceGoal = 0; } else { sinceGoal += step; res.longestNoGoal = Math.max(res.longestNoGoal, sinceGoal); }
      }
      res.goals = G.score.slice();
      res.resets = G.resets;
      toMenu();
      return res;
    },
  };

  /* ───── Indítás ───── */
  resize();
  setMute(settings.mute);
  toMenu();
  if (window.Online && Online.urlCode()) openOnline();
  requestAnimationFrame(frame);
})();
