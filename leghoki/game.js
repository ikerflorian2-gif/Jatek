// Léghoki — léghoki álló telefonra.
// Alsó ütő: 1. játékos. Felső ütő: gép vagy 2. játékos (ugyanazon a telefonon, multi-touch).
// Fizika: fix időlépés (1/240 mp) — gyors korongnál is megbízható ütközések.
'use strict';

(() => {
  const $ = (id) => document.getElementById(id);
  const cv = $('cv');
  const ctx = cv.getContext('2d');
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const rand = (a, b) => a + Math.random() * (b - a);
  const hyp = Math.hypot;

  /* ───── Beállítások / tárolás ───── */
  const LS = 'lgh:';
  const store = {
    get(k, d) { try { const v = localStorage.getItem(LS + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(LS + k, JSON.stringify(v)); } catch (e) { /* privát mód */ } },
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
  let TH = 1800;              // magassága a képernyőhöz igazodik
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
    mode: 'demo',      // demo | cpu | duo | sim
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
  };
  const trail = [];
  const parts = [];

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
  const audible = () => actx && !settings.mute && (G.mode === 'cpu' || G.mode === 'duo');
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
    const oh = Math.max(120, H - safe.t - safe.b - 2 * m);
    const rail = Math.round(clamp(Math.min(ow, oh) * 0.035, 10, 18));
    const aw = ow - 2 * rail, ah = oh - 2 * rail;
    const ratio = clamp(ah / aw, 1.35, 2.3);
    let iw = aw, ih = aw * ratio;
    if (ih > ah) { ih = ah; iw = ah / ratio; }
    const oldTH = TH;
    TH = TW * ih / iw;
    view.w = iw; view.h = ih; view.s = iw / TW; view.rail = rail;
    view.x = safe.l + m + rail + (aw - iw) / 2;
    view.y = safe.t + m + rail + (ah - ih) / 2;
    if (oldTH !== TH) {
      const k = TH / oldTH;
      puck.y *= k;
      for (const ml of mallets) { ml.y *= k; ml.ty *= k; ml.fy *= k; constrain(ml); }
      trail.length = 0;
    }
    renderTable();
    const midY = view.y + view.h / 2;
    const pb = $('pause'), mb = $('mute');
    pb.style.left = (view.x + 6) + 'px'; pb.style.top = (midY - 19) + 'px';
    mb.style.left = (view.x + view.w - 44) + 'px'; mb.style.top = (midY - 19) + 'px';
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
    G.mode = mode;
    G.score = [0, 0];
    G.target = mode === 'cpu' || mode === 'duo' ? settings.target : 1e9;
    G.paused = false;
    G.phase = 'play';
    G.idle = 0; G.overlapT = 0; G.resets = 0;
    G.scorer = -1; G.flash = 0; parts.length = 0;
    mallets[0].ctrl = mode === 'cpu' || mode === 'duo' ? 'human' : 'ai';
    mallets[1].ctrl = mode === 'duo' ? 'human' : 'ai';
    mallets[0].diff = 2; mallets[1].diff = mode === 'cpu' ? settings.diff : 2;
    for (const m of mallets) {
      m.x = m.tx = m.fx = TW / 2; m.y = m.ty = m.fy = homeY(m.side); m.vx = m.vy = 0; m.keys = false;
      m.ai.snap = null; m.ai.cool = 0; m.ai.striking = 0; m.ai.aim = null;
    }
    placePuck(mode === 'cpu' ? 0 : (Math.random() < 0.5 ? 0 : 1));
    G.banner = mode === 'cpu' || mode === 'duo' ? 1.4 : 0;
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
    G.flash = 1;
    const gy = scorer === 0 ? 0 : TH;
    for (let i = 0; i < 46; i++) {
      const a = rand(0, Math.PI) * (scorer === 0 ? 1 : -1);
      const sp = rand(200, 1100);
      parts.push({ x: clamp(puck.x, GX1, GX2), y: gy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: rand(0.5, 1.2), c: i % 3 ? COLORS[scorer] : '#FFFFFF', r: rand(4, 9) });
    }
    if (G.mode !== 'sim' && G.mode !== 'demo' && navigator.vibrate) { try { navigator.vibrate(60); } catch (e) { /* nincs */ } }
    if (G.score[scorer] >= G.target) {
      G.phase = 'over';
      G.timer = 1.5;
      if (G.mode === 'cpu') {
        if (scorer === 0) { stats.w[settings.diff]++; sfx.win(); } else { stats.l[settings.diff]++; sfx.lose(); }
        store.set('stats', stats);
      } else sfx.win();
      return;
    }
    sfx.goal(G.mode === 'duo' || scorer === 0);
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
    const ox = m.x, oy = m.y;
    let tx, ty, vmax;
    if (m.ctrl === 'human') {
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
  function stepPuck(dt) {
    puck.x += puck.vx * dt; puck.y += puck.vy * dt;
    const f = Math.exp(-FRICTION * dt);
    puck.vx *= f; puck.vy *= f;
    for (const m of mallets) collideMallet(m);
    walls();
    // ha a fal visszanyomta a korongot az ütőbe: az ütő enged (a korong nem szorulhat be)
    let overlap = false;
    for (const m of mallets) {
      const dx = puck.x - m.x, dy = puck.y - m.y, d = hyp(dx, dy);
      if (d < PR + MR - 0.5) {
        const nx = d > 1e-6 ? dx / d : 0, ny = d > 1e-6 ? dy / d : 1;
        m.x = puck.x - nx * (PR + MR); m.y = puck.y - ny * (PR + MR);
        constrain(m);
        if (hyp(puck.x - m.x, puck.y - m.y) < PR + MR - 1) overlap = true;
      }
    }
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
    // billentyűzet
    const kb = [
      { x: (keys.ArrowRight ? 1 : 0) - (keys.ArrowLeft ? 1 : 0), y: (keys.ArrowDown ? 1 : 0) - (keys.ArrowUp ? 1 : 0) },
      { x: (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0), y: (keys.KeyS ? 1 : 0) - (keys.KeyW ? 1 : 0) },
    ];
    if (G.mode === 'cpu') { kb[0].x = kb[0].x || kb[1].x; kb[0].y = kb[0].y || kb[1].y; }
    for (let i = 0; i < 2; i++) {
      const m = mallets[i];
      if (m.ctrl !== 'human') continue;
      if (kb[i].x || kb[i].y) { m.keys = true; m.tx = m.x + kb[i].x * 400; m.ty = m.y + kb[i].y * 400; clampTarget(m); }
      else if (m.keys) { m.tx = m.x; m.ty = m.y; }
    }
    for (const m of mallets) if (m.ctrl === 'ai') aiThink(m, dt);

    if (G.phase === 'goal' || G.phase === 'over') {
      G.timer -= dt;
      puck.vis = Math.max(0, puck.vis - dt * 5);
      if (G.timer <= 0) {
        if (G.phase === 'goal') { G.phase = 'play'; placePuck(1 - G.scorer); sfx.place(); }
        else if (G.timer > -1) { G.timer = -9; if (G.mode === 'cpu' || G.mode === 'duo') showEnd(); }
      }
    }

    acc += dt;
    const n = Math.min(40, Math.floor(acc / DT));
    for (let i = 0; i < n; i++) {
      for (const m of mallets) moveMallet(m, DT, i, n);
      if (G.phase === 'play') stepPuck(DT);
      acc -= DT;
    }
    if (n === 40) acc = 0;
    for (const m of mallets) { m.fx = m.tx; m.fy = m.ty; m.glow = Math.max(0, m.glow - dt * 3); }

    if (G.phase === 'play') {
      const sp = hyp(puck.vx, puck.vy);
      if (sp < 25) G.idle += dt; else G.idle = 0;
      // ha a korong túl sokáig áll a gép térfelén (vagy szimulációban bárhol), óvatosan kimozdítjuk
      const half = puck.y < TH / 2 ? 1 : 0;
      if (G.idle > 10 && mallets[half].ctrl === 'ai') { G.resets++; placePuck(half); }
      if (G.overlapT > 0.4) { G.resets++; G.overlapT = 0; placePuck(half); }
      trail.push({ x: puck.x, y: puck.y, sp });
      if (trail.length > 10) trail.shift();
    } else trail.length = 0;
    G.flash = Math.max(0, G.flash - dt * 1.4);
    G.banner = Math.max(0, G.banner - dt);
    for (let i = parts.length - 1; i >= 0; i--) {
      const q = parts[i];
      q.life -= dt; q.x += q.vx * dt; q.y += q.vy * dt; q.vx *= 0.95; q.vy *= 0.95;
      if (q.life <= 0) parts.splice(i, 1);
    }
  }

  /* ───── Rajzolás ───── */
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
  function drawMallet(m) {
    const s = view.s, x = view.x + m.x * s, y = view.y + m.y * s, r = MR * s;
    const col = COLORS[m.side], rgb = RGB[m.side];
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
      ctx.beginPath(); ctx.arc(view.x + t.x * s, view.y + t.y * s, r * (0.5 + 0.5 * a), 0, Math.PI * 2); ctx.fill();
    }
    const x = view.x + puck.x * s, y = view.y + puck.y * s;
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
    // gól-villanás
    if (G.flash > 0 && G.scorer >= 0) {
      ctx.fillStyle = `rgba(${RGB[G.scorer]},${0.22 * G.flash})`;
      ctx.fillRect(view.x, view.y, view.w, view.h);
    }
    // eredmény a középkörben
    const flipTop = G.mode === 'duo';
    const fs = Math.round(110 * s);
    text(String(G.score[0]), view.x + view.w / 2, view.y + (TH / 2 + 78) * s, fs, `rgba(${RGB[0]},${G.scorer === 0 ? 0.3 + 0.5 * G.flash : 0.3})`, false, 900);
    text(String(G.score[1]), view.x + view.w / 2, view.y + (TH / 2 - 78) * s, fs, `rgba(${RGB[1]},${G.scorer === 1 ? 0.3 + 0.5 * G.flash : 0.3})`, flipTop, 900);
    // részecskék
    for (const q of parts) {
      ctx.globalAlpha = clamp(q.life * 1.6, 0, 1);
      ctx.fillStyle = q.c;
      ctx.beginPath(); ctx.arc(view.x + q.x * s, view.y + q.y * s, q.r * s * 1.4, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
    if (G.phase === 'play' || puck.vis > 0) drawPuck();
    for (const m of mallets) drawMallet(m);
    // feliratok
    if (G.mode === 'cpu' || G.mode === 'duo') {
      if ((G.phase === 'goal' || G.phase === 'over') && G.scorer >= 0) {
        const t = 1 - clamp((G.phase === 'goal' ? G.timer : G.timer + 0.2) / 1.7, 0, 1);
        const sc = 1 + 0.25 * Math.sin(Math.min(1, t * 4) * Math.PI);
        const sz = Math.round(170 * s * sc);
        const col = COLORS[G.scorer];
        ctx.shadowColor = col; ctx.shadowBlur = 24;
        text('GÓL!', view.x + view.w / 2, view.y + TH * 0.75 * s, sz, col, false, 900);
        if (flipTop) text('GÓL!', view.x + view.w / 2, view.y + TH * 0.25 * s, sz, col, true, 900);
        else text('GÓL!', view.x + view.w / 2, view.y + TH * 0.25 * s, sz, col, false, 900);
        ctx.shadowBlur = 0;
      } else if (G.banner > 0) {
        ctx.globalAlpha = clamp(G.banner * 2, 0, 1);
        const ls = Math.max(13, Math.round(40 * s));
        text(G.mode === 'cpu' ? 'TE' : '1. JÁTÉKOS', view.x + view.w / 2, view.y + (TH / 2 + 230) * s, ls, COLORS[0], false, 800);
        text(G.mode === 'cpu' ? 'GÉP' : '2. JÁTÉKOS', view.x + view.w / 2, view.y + (TH / 2 - 230) * s, ls, COLORS[1], flipTop, 800);
        ctx.globalAlpha = 1;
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
    draw();
    requestAnimationFrame(frame);
  }

  /* ───── Bevitel ───── */
  const touches = new Map();   // pointerId -> oldal
  const toTX = (cx) => (cx - view.x) / view.s;
  const toTY = (cy) => (cy - view.y) / view.s;
  function sideFor(e) {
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
  const playing = () => (G.mode === 'cpu' || G.mode === 'duo') && !G.paused;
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
    else if (e.pointerType === 'mouse' && G.mode === 'cpu') aim(0, e);
  });
  const endTouch = (e) => { touches.delete(e.pointerId); };
  cv.addEventListener('pointerup', endTouch);
  cv.addEventListener('pointercancel', endTouch);
  cv.addEventListener('lostpointercapture', endTouch);
  document.addEventListener('touchmove', (e) => { if (!e.target.closest || !e.target.closest('.overlay')) e.preventDefault(); }, { passive: false });
  document.addEventListener('gesturestart', (e) => e.preventDefault());

  const keys = {};
  window.addEventListener('keydown', (e) => {
    keys[e.code] = true;
    if ((G.mode === 'cpu' || G.mode === 'duo') && $('ov-end').hidden) {
      if (e.code === 'Space' || e.code === 'Escape' || e.code === 'KeyP') { e.preventDefault(); togglePause(); }
    }
    if (e.code === 'KeyM') setMute(!settings.mute);
    if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
  });
  window.addEventListener('keyup', (e) => { keys[e.code] = false; });
  window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; });

  /* ───── Képernyők ───── */
  const show = (id, on) => { $(id).hidden = !on; };
  function hideAll() { ['ov-start', 'ov-help', 'ov-pause', 'ov-end'].forEach((id) => show(id, false)); }
  function refreshMenu() {
    document.querySelectorAll('#seg-diff button').forEach((b) => b.classList.toggle('on', +b.dataset.v === settings.diff));
    document.querySelectorAll('#seg-target button').forEach((b) => b.classList.toggle('on', +b.dataset.v === settings.target));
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
    if (!(G.mode === 'cpu' || G.mode === 'duo') || G.phase === 'over') return;
    const p = force !== undefined ? force : !G.paused;
    if (p === G.paused) return;
    G.paused = p;
    if (p) {
      $('pause-score').textContent = G.mode === 'cpu' ? `Te ${G.score[0]} : ${G.score[1]} Gép` : `Alsó ${G.score[0]} : ${G.score[1]} Felső`;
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
    $('ov-end').classList.toggle('duo', G.mode === 'duo');
    if (G.mode === 'cpu') {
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
    $('end-score').innerHTML = `<span class="c0">${G.score[0]}</span><span class="dash">:</span><span class="c1">${G.score[1]}</span>`;
    show('ov-end', true);
    $('hud').hidden = true;
    // véletlen koppintás ellen: a gombok egy pillanatig nem reagálnak
    const ov = $('ov-end');
    ov.style.pointerEvents = 'none';
    setTimeout(() => { ov.style.pointerEvents = ''; }, 700);
  }

  $('play-cpu').onclick = () => start('cpu');
  $('play-duo').onclick = () => start('duo');
  $('help-btn').onclick = () => { unlockAudio(); sfx.click(); show('ov-start', false); show('ov-help', true); };
  $('help-close').onclick = () => { show('ov-help', false); show('ov-start', true); };
  $('pause').addEventListener('click', (e) => { e.stopPropagation(); togglePause(true); });
  $('mute').addEventListener('click', (e) => { e.stopPropagation(); unlockAudio(); setMute(!settings.mute); });
  $('resume').onclick = () => togglePause(false);
  $('restart').onclick = () => start(G.mode);
  $('to-menu').onclick = toMenu;
  $('again').onclick = () => start(G.mode);
  $('end-menu').onclick = toMenu;
  document.querySelectorAll('#seg-diff button').forEach((b) => { b.onclick = () => { settings.diff = +b.dataset.v; store.set('diff', settings.diff); sfx.click(); refreshMenu(); }; });
  document.querySelectorAll('#seg-target button').forEach((b) => { b.onclick = () => { settings.target = +b.dataset.v; store.set('target', settings.target); sfx.click(); refreshMenu(); }; });
  document.addEventListener('visibilitychange', () => { if (document.hidden) togglePause(true); });

  /* ───── Teszt-hook ───── */
  window.__game = {
    G, mallets, puck, settings, DIFFS, view, TW, PR, MR, GX1, GX2,
    get TH() { return TH; },
    start, toMenu, togglePause,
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
  requestAnimationFrame(frame);
})();
