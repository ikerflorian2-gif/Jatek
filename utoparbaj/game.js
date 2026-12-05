// Ütőpárbaj — kétütős retró labdajáték álló telefonra.
// Alsó ütő: 1. játékos. Felső ütő: gép vagy 2. játékos (ugyanazon a telefonon, multi-touch).
// Fizika: fix időlépés (1/480 mp), így gyors labdánál sem "ugrik át" az ütőn.
'use strict';

(() => {
  const $ = (id) => document.getElementById(id);
  const cv = $('cv');
  const ctx = cv.getContext('2d');
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const rand = (a, b) => a + Math.random() * (b - a);

  /* ───── Beállítások / tárolás ───── */
  const LS = 'utp:';
  const store = {
    get(k, d) { try { const v = localStorage.getItem(LS + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(LS + k, JSON.stringify(v)); } catch (e) { /* privát mód */ } },
  };
  const settings = {
    diff: clamp(store.get('diff', 1) | 0, 0, 2),
    target: [5, 7, 11].includes(store.get('target', 7)) ? store.get('target', 7) : 7,
    mute: !!store.get('mute', false),
  };
  let stats = store.get('stats', null);
  if (!stats || !Array.isArray(stats.w) || !Array.isArray(stats.l)) stats = { w: [0, 0, 0], l: [0, 0, 0] };

  /* ───── Pálya (logikai egységek) ───── */
  const FW = 1000;            // pálya szélessége
  let FH = 1900;              // magassága a képernyőhöz igazodik
  const PAD_W = 200, PAD_H = 26, BALL = 26, BR = BALL / 2;
  let PAD_Y = 110;            // ütők távolsága a pálya szélétől
  const DT = 1 / 480;
  const COLORS = ['#22D3EE', '#F472B6'];
  const GLOW = ['rgba(34,211,238,', 'rgba(244,114,182,'];

  const DIFFS = [
    { name: 'Könnyű', speed: 950, react: 0.30, err: 95, bErr: 40, predict: false, aim: 0 },
    { name: 'Közepes', speed: 1400, react: 0.18, err: 60, bErr: 32, predict: true, aim: 0.3 },
    { name: 'Nehéz', speed: 2100, react: 0.10, err: 28, bErr: 16, predict: true, aim: 0.7 },
  ];

  let W = 0, H = 0, DPR = 1;
  const field = { x: 0, y: 0, w: 0, h: 0, s: 1 };
  const safe = { t: 0, r: 0, b: 0, l: 0 };

  /* ───── Játékállapot ───── */
  const pads = [
    { side: 0, x: FW / 2, tx: FW / 2, y: 0, vx: 0, ctrl: 'ai', diff: 1, aiT: 0, err: 0, aimOff: 0, toward: false, flash: 0, keys: false },
    { side: 1, x: FW / 2, tx: FW / 2, y: 0, vx: 0, ctrl: 'ai', diff: 1, aiT: 0, err: 0, aimOff: 0, toward: false, flash: 0, keys: false },
  ];
  const G = {
    mode: 'demo',      // demo | cpu | duo
    phase: 'serve',    // serve | live | over
    timer: 1.2,
    score: [0, 0],
    target: 7,
    serveDir: 1,
    ball: { x: FW / 2, y: 0, vx: 0, vy: 0 },
    speed: 0, base: 0, max: 0,
    hits: 0, rally: 0, longest: 0,
    paused: false,
    flash: [0, 0],
    lastScorer: -1,
    first: true,
    time: 0,
  };
  const trail = [];
  const parts = [];

  function baseSpeeds() {
    G.base = FH * 0.56;
    G.max = FH * 1.55;
  }

  /* ───── Hang (WebAudio) ───── */
  let actx = null, master = null;
  function unlockAudio() {
    if (actx) { if (actx.state === 'suspended') actx.resume().catch(() => {}); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      actx = new AC();
      master = actx.createGain();
      master.gain.value = settings.mute ? 0 : 0.5;
      master.connect(actx.destination);
    } catch (e) { actx = null; }
  }
  function tone(freq, dur, type = 'square', vol = 0.25, slide = 0, delay = 0) {
    if (!actx || settings.mute || (G.mode !== 'cpu' && G.mode !== 'duo')) return;
    const t0 = actx.currentTime + delay;
    const o = actx.createOscillator();
    const g = actx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t0);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(master);
    o.start(t0); o.stop(t0 + dur + 0.02);
  }
  const sfx = {
    paddle() { tone(460 + Math.min(500, (G.speed / G.base - 1) * 320), 0.07, 'square', 0.22); },
    wall() { tone(250, 0.05, 'square', 0.15); },
    serve() { tone(660, 0.05, 'triangle', 0.18); },
    point(good) { if (good) { tone(520, 0.09, 'square', 0.2); tone(780, 0.14, 'square', 0.2, 0, 0.09); } else { tone(300, 0.25, 'sawtooth', 0.16, -160); } },
    win() { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.16, 'square', 0.18, 0, i * 0.12)); },
    lose() { [392, 330, 262].forEach((f, i) => tone(f, 0.22, 'triangle', 0.2, 0, i * 0.16)); },
    click() { tone(880, 0.03, 'triangle', 0.12); },
  };
  function setMute(m) {
    settings.mute = m; store.set('mute', m);
    if (master) master.gain.value = m ? 0 : 0.5;
    $('mute').innerHTML = m
      ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H3v6h3l5 4z" fill="currentColor"/><path d="m22 9-6 6M16 9l6 6"/></svg>'
      : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H3v6h3l5 4z" fill="currentColor"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/></svg>';
  }

  /* ───── Méretezés ───── */
  function readSafe() {
    const r = $('safe').getBoundingClientRect();
    safe.t = r.top; safe.l = r.left; safe.r = W - r.right; safe.b = H - r.bottom;
  }
  function resize() {
    DPR = Math.min(2, window.devicePixelRatio || 1);
    W = window.innerWidth; H = window.innerHeight;
    cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
    readSafe();
    const m = 6;
    const aw = Math.max(100, W - safe.l - safe.r - m * 2);
    const ah = Math.max(100, H - safe.t - safe.b - m * 2);
    const ratio = clamp(ah / aw, 1.3, 2.3);
    let fw = aw, fh = aw * ratio;
    if (fh > ah) { fh = ah; fw = ah / ratio; }
    const oldFH = FH;
    FH = FW * (fh / fw);
    field.w = fw; field.h = fh; field.s = fw / FW;
    field.x = safe.l + m + (aw - fw) / 2;
    field.y = safe.t + m + (ah - fh) / 2;
    PAD_Y = Math.max(80, FH * 0.055);
    pads[0].y = FH - PAD_Y; pads[1].y = PAD_Y;
    baseSpeeds();
    if (oldFH !== FH) {
      const k = FH / oldFH;
      G.ball.y *= k; G.ball.vy *= k; G.speed *= k;
      for (const t of trail) t.y *= k;
    }
    // HUD gombok a középvonal két végén
    const midY = field.y + field.h / 2;
    const pb = $('pause'), mb = $('mute');
    pb.style.left = (field.x + 8) + 'px'; pb.style.top = (midY - 19) + 'px';
    mb.style.left = (field.x + field.w - 46) + 'px'; mb.style.top = (midY - 19) + 'px';
  }
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', () => setTimeout(resize, 250));

  /* ───── Meccs vezérlés ───── */
  function newMatch(mode) {
    G.mode = mode;
    G.score = [0, 0];
    G.target = mode === 'demo' ? 99 : settings.target;
    G.hits = 0; G.rally = 0; G.longest = 0;
    G.paused = false;
    G.first = true;
    G.lastScorer = -1;
    G.flash[0] = G.flash[1] = 0;
    parts.length = 0;
    G.serveDir = Math.random() < 0.5 ? 1 : -1;
    pads[0].ctrl = mode === 'demo' ? 'ai' : 'human';
    pads[1].ctrl = mode === 'duo' ? 'human' : 'ai';
    pads[0].diff = 1; pads[1].diff = mode === 'cpu' ? settings.diff : 1;
    if (mode === 'demo') { pads[0].diff = 2; pads[1].diff = 2; }
    for (const p of pads) { p.x = p.tx = FW / 2; p.vx = 0; p.toward = false; p.aiT = 0; }
    toServe(mode === 'demo' ? 0.8 : 1.6);
  }
  function toServe(t) {
    G.phase = 'serve';
    G.timer = t;
    G.ball.x = FW / 2; G.ball.y = FH / 2; G.ball.vx = 0; G.ball.vy = 0;
    trail.length = 0;
  }
  function launch() {
    const ang = rand(-0.42, 0.42);
    G.speed = G.base;
    G.ball.vx = Math.sin(ang) * G.speed;
    G.ball.vy = Math.cos(ang) * G.speed * G.serveDir;
    G.phase = 'live';
    G.rally = 0;
    G.first = false;
    sfx.serve();
  }
  function scorePoint(who) {
    G.score[who]++;
    G.flash[who] = 1;
    G.lastScorer = who;
    G.longest = Math.max(G.longest, G.rally);
    G.serveDir = who === 0 ? -1 : 1; // a pontot vesztő felé adogatunk
    const good = G.mode === 'duo' || who === 0;
    if (G.score[who] >= G.target) {
      G.phase = 'over';
      G.timer = 0.9;
      G.ball.vx = G.ball.vy = 0;
      if (G.mode === 'cpu') {
        if (who === 0) { stats.w[settings.diff]++; sfx.win(); } else { stats.l[settings.diff]++; sfx.lose(); }
        store.set('stats', stats);
      } else sfx.win();
      return;
    }
    sfx.point(good);
    if (G.mode === 'demo' && Math.max(G.score[0], G.score[1]) >= 11) G.score = [0, 0];
    toServe(1.25);
  }

  /* ───── Gépi ütő ───── */
  function predictX(b, yLine, bounce) {
    if (Math.abs(b.vy) < 1) return b.x;
    const t = (yLine - b.y) / b.vy;
    if (t < 0) return b.x;
    let x = b.x + b.vx * t;
    if (!bounce) return clamp(x, BR, FW - BR);
    const lo = BR, span = FW - 2 * BR;
    let u = (x - lo) % (2 * span);
    if (u < 0) u += 2 * span;
    return lo + (u > span ? 2 * span - u : u);
  }
  function aiThink(p, dt) {
    const d = DIFFS[p.diff];
    p.aiT -= dt;
    if (p.aiT > 0) return;
    p.aiT = d.react * rand(0.75, 1.25);
    const b = G.ball;
    const toward = G.phase === 'live' && (p.side === 0 ? b.vy > 0 : b.vy < 0);
    if (toward) {
      if (!p.toward) {
        // minden közeledő labdánál egyszer sorsolunk hibát és célzást
        // a hiba nő a labda sebességével és a falpattanások számával
        const yl = p.side === 0 ? p.y : p.y;
        const tHit = Math.abs((yl - b.y) / (b.vy || 1));
        const bounces = Math.floor(Math.abs(b.vx * tHit) / (FW - BALL));
        p.err = rand(-1, 1) * (d.err * Math.pow(G.speed / G.base, 1.3) + d.bErr * bounces);
        const opp = pads[1 - p.side];
        p.aimOff = Math.random() < d.aim ? (opp.x < FW / 2 ? 1 : -1) * PAD_W * 0.3 : 0;
      }
      const yLine = p.side === 0 ? p.y - PAD_H / 2 - BR : p.y + PAD_H / 2 + BR;
      let x = predictX(b, yLine, d.predict);
      if (!d.predict) x = x * 0.7 + b.x * 0.3;
      p.tx = x + p.err - p.aimOff;
    } else {
      p.tx = FW / 2 + (b.x - FW / 2) * 0.25;
    }
    p.toward = toward;
  }

  /* ───── Fizika ───── */
  function movePad(p, dt) {
    let maxV;
    if (p.ctrl === 'ai') maxV = DIFFS[p.diff].speed;
    else maxV = p.keys ? 1800 : 9000;
    const tx = clamp(p.tx, PAD_W / 2, FW - PAD_W / 2);
    const dx = clamp(tx - p.x, -maxV * dt, maxV * dt);
    p.x += dx;
    p.vx = p.vx * 0.85 + (dx / dt) * 0.15;
  }
  function hitPad(p, dir) {
    const b = G.ball;
    b.y = dir < 0 ? p.y - PAD_H / 2 - BR : p.y + PAD_H / 2 + BR;
    const off = clamp((b.x - p.x) / (PAD_W / 2 + BR), -1, 1);
    let ang = off * 1.05 + clamp(p.vx / 9000, -0.18, 0.18);
    ang = clamp(ang, -1.13, 1.13);   // max ~65°, így mindig halad előre is
    G.speed = Math.min(G.max, G.speed * 1.065);
    b.vx = Math.sin(ang) * G.speed;
    b.vy = Math.cos(ang) * G.speed * dir;
    G.hits++; G.rally++;
    p.flash = 1;
    sfx.paddle();
    for (let i = 0; i < 8; i++) {
      parts.push({ x: b.x, y: b.y, vx: rand(-260, 260), vy: dir * rand(60, 380), life: rand(0.25, 0.5), c: COLORS[p.side] });
    }
  }
  function stepBall(dt) {
    const b = G.ball;
    b.x += b.vx * dt; b.y += b.vy * dt;
    if (b.x < BR) { b.x = BR; b.vx = Math.abs(b.vx); sfx.wall(); }
    else if (b.x > FW - BR) { b.x = FW - BR; b.vx = -Math.abs(b.vx); sfx.wall(); }
    const p0 = pads[0], p1 = pads[1];
    if (b.vy > 0 && b.y + BR >= p0.y - PAD_H / 2 && b.y < p0.y && Math.abs(b.x - p0.x) <= PAD_W / 2 + BR) hitPad(p0, -1);
    else if (b.vy < 0 && b.y - BR <= p1.y + PAD_H / 2 && b.y > p1.y && Math.abs(b.x - p1.x) <= PAD_W / 2 + BR) hitPad(p1, 1);
    if (b.y - BR > FH + 4) scorePoint(1);
    else if (b.y + BR < -4) scorePoint(0);
  }

  let acc = 0;
  function update(dt) {
    G.time += dt;
    // billentyűzet
    const k0 = (keys.ArrowRight ? 1 : 0) - (keys.ArrowLeft ? 1 : 0) + (G.mode === 'cpu' ? (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0) : 0);
    const k1 = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
    if (pads[0].ctrl === 'human' && k0) { pads[0].keys = true; pads[0].tx = pads[0].x + Math.sign(k0) * 300; }
    else if (pads[0].keys && !k0) pads[0].tx = pads[0].x;
    if (G.mode === 'duo' && k1) { pads[1].keys = true; pads[1].tx = pads[1].x + k1 * 300; }
    else if (pads[1].keys && !k1 && pads[1].ctrl === 'human') pads[1].tx = pads[1].x;

    for (const p of pads) if (p.ctrl === 'ai') aiThink(p, dt);

    if (G.phase === 'serve') {
      G.timer -= dt;
      if (G.timer <= 0) launch();
    } else if (G.phase === 'over') {
      G.timer -= dt;
      if (G.timer <= 0 && G.timer > -1) { G.timer = -9; if (G.mode !== 'demo') showEnd(); }
    }

    acc += dt;
    let n = 0;
    while (acc >= DT && n < 200) {
      for (const p of pads) movePad(p, DT);
      if (G.phase === 'live') stepBall(DT);
      acc -= DT; n++;
    }
    if (G.phase === 'live') {
      trail.push({ x: G.ball.x, y: G.ball.y });
      if (trail.length > 12) trail.shift();
    }
    for (const p of pads) p.flash = Math.max(0, p.flash - dt * 4);
    G.flash[0] = Math.max(0, G.flash[0] - dt * 1.5);
    G.flash[1] = Math.max(0, G.flash[1] - dt * 1.5);
    for (let i = parts.length - 1; i >= 0; i--) {
      const q = parts[i];
      q.life -= dt; q.x += q.vx * dt; q.y += q.vy * dt; q.vx *= 0.96; q.vy *= 0.96;
      if (q.life <= 0) parts.splice(i, 1);
    }
  }

  /* ───── Rajzolás ───── */
  function rr(x, y, w, h, r) {
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
    else { ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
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
  function draw() {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.fillStyle = '#0B0B0F';
    ctx.fillRect(0, 0, W, H);
    const s = field.s;
    ctx.save();
    ctx.translate(field.x, field.y);
    // pálya
    rr(0, 0, field.w, field.h, 18);
    const g = ctx.createLinearGradient(0, 0, 0, field.h);
    g.addColorStop(0, '#1A1420'); g.addColorStop(0.5, '#121218'); g.addColorStop(1, '#101A1E');
    ctx.fillStyle = g; ctx.fill();
    ctx.save();
    ctx.clip();
    // finom rács
    ctx.strokeStyle = 'rgba(255,255,255,0.025)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    const step = 50 * s;
    for (let x = step; x < field.w; x += step) { ctx.moveTo(x, 0); ctx.lineTo(x, field.h); }
    for (let y = field.h / 2 % step; y < field.h; y += step) { ctx.moveTo(0, y); ctx.lineTo(field.w, y); }
    ctx.stroke();
    // pontszerzés villanás
    for (let i = 0; i < 2; i++) {
      if (G.flash[i] > 0) {
        const fy = i === 0 ? field.h / 2 : 0;
        ctx.fillStyle = GLOW[i] + (0.12 * G.flash[i]) + ')';
        ctx.fillRect(0, fy, field.w, field.h / 2);
      }
    }
    // középvonal
    ctx.setLineDash([14 * s * 2, 12 * s * 2]);
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.lineWidth = Math.max(2, 6 * s);
    ctx.beginPath(); ctx.moveTo(0, field.h / 2); ctx.lineTo(field.w, field.h / 2); ctx.stroke();
    ctx.setLineDash([]);
    // pontszám
    const fs = Math.round(150 * s);
    const flip = G.mode === 'duo';
    const so = Math.min(field.h * 0.13, 280 * s);
    const counting = G.mode !== 'demo' && G.phase === 'serve' && G.first;
    if (!counting) {
      text(String(G.score[0]), field.w / 2, field.h / 2 + so, fs, GLOW[0] + (0.2 + 0.6 * G.flash[0]) + ')', false, 900);
      text(String(G.score[1]), field.w / 2, field.h / 2 - so, fs, GLOW[1] + (0.2 + 0.6 * G.flash[1]) + ')', flip, 900);
    }
    // részecskék
    for (const q of parts) {
      ctx.globalAlpha = clamp(q.life * 2.5, 0, 1);
      ctx.fillStyle = q.c;
      ctx.fillRect(q.x * s - 3, q.y * s - 3, 6, 6);
    }
    ctx.globalAlpha = 1;
    // ütők
    for (const p of pads) {
      const px = (p.x - PAD_W / 2) * s, py = (p.y - PAD_H / 2) * s;
      ctx.shadowColor = COLORS[p.side];
      ctx.shadowBlur = 14 + 16 * p.flash;
      rr(px, py, PAD_W * s, PAD_H * s, PAD_H * s / 2);
      ctx.fillStyle = COLORS[p.side];
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = 'rgba(255,255,255,' + (0.35 + 0.5 * p.flash) + ')';
      rr(px + PAD_H * s * 0.5, py + PAD_H * s * 0.22, PAD_W * s - PAD_H * s, PAD_H * s * 0.22, PAD_H * s * 0.11);
      ctx.fill();
    }
    // labda + csóva
    const b = G.ball;
    const showBall = G.phase === 'live' || (G.phase === 'serve' && G.timer < 0.9 && Math.floor(G.timer * 8) % 2 === 0);
    if (G.phase === 'live') {
      for (let i = 0; i < trail.length; i++) {
        const t = trail[i], a = (i + 1) / trail.length;
        ctx.fillStyle = 'rgba(255,255,255,' + (a * 0.18) + ')';
        const sz = BALL * s * (0.4 + 0.6 * a);
        ctx.fillRect(t.x * s - sz / 2, t.y * s - sz / 2, sz, sz);
      }
    }
    if (showBall) {
      ctx.shadowColor = '#fff'; ctx.shadowBlur = 16;
      ctx.fillStyle = '#FFFFFF';
      rr(b.x * s - BR * s, b.y * s - BR * s, BALL * s, BALL * s, 5 * s);
      ctx.fill();
      ctx.shadowBlur = 0;
    }
    // feliratok
    if (G.mode !== 'demo') {
      if (G.phase === 'serve' && G.first) {
        const n = Math.ceil(G.timer / 0.55);
        const lbl = n > 0 ? String(n) : '';
        text(lbl, field.w / 2, field.h / 2 + so, fs, 'rgba(244,244,245,.9)', false, 900);
        if (flip) text(lbl, field.w / 2, field.h / 2 - so, fs, 'rgba(244,244,245,.9)', true, 900);
        const ls = Math.max(13, Math.round(34 * s));
        text(G.mode === 'cpu' ? 'TE' : '1. JÁTÉKOS', field.w / 2, (pads[0].y - 70) * s, ls, GLOW[0] + '.8)', false, 800);
        text(G.mode === 'cpu' ? 'GÉP' : '2. JÁTÉKOS', field.w / 2, (pads[1].y + 70) * s, ls, GLOW[1] + '.8)', flip, 800);
      } else if (G.phase === 'serve' && G.lastScorer >= 0 && G.timer > 0.85) {
        const ls = Math.round(46 * s * 1.4);
        const w = G.lastScorer;
        const lbl = '+1';
        const yy = w === 0 ? field.h * 0.75 : field.h * 0.25;
        text(lbl, field.w / 2, yy, ls, COLORS[w], w === 1 && flip, 900);
      }
    }
    ctx.restore();
    ctx.restore();
    // keret
    rr(field.x + 0.5, field.y + 0.5, field.w - 1, field.h - 1, 18);
    ctx.strokeStyle = 'rgba(255,255,255,0.07)';
    ctx.lineWidth = 1;
    ctx.stroke();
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
  const touches = new Map(); // pointerId -> oldal
  const fieldX = (cx) => (cx - field.x) / field.s;
  function sideFor(e) {
    if (G.mode !== 'duo') return 0;
    return e.clientY >= field.y + field.h / 2 ? 0 : 1;
  }
  function aimPad(side, e) {
    const p = pads[side];
    if (p.ctrl !== 'human') return;
    p.keys = false;
    p.tx = fieldX(e.clientX);
  }
  cv.addEventListener('pointerdown', (e) => {
    unlockAudio();
    e.preventDefault();
    if (G.mode === 'demo' || G.paused) return;
    const side = sideFor(e);
    touches.set(e.pointerId, side);
    try { cv.setPointerCapture(e.pointerId); } catch (err) { /* nem baj */ }
    aimPad(side, e);
  }, { passive: false });
  cv.addEventListener('pointermove', (e) => {
    if (G.mode === 'demo' || G.paused) return;
    if (touches.has(e.pointerId)) aimPad(touches.get(e.pointerId), e);
    else if (e.pointerType === 'mouse') aimPad(0, e);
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
    const parts2 = names.map((n, i) => `<span class="nw">${n}: <b style="color:#D4D4D8">${stats.w[i]}–${stats.l[i]}</b></span>`);
    $('stats').innerHTML = 'Mérleg a gép ellen (győzelem–vereség)<br>' + parts2.join(' · ');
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
    if (G.mode === 'demo' || G.phase === 'over') return;
    const p = force !== undefined ? force : !G.paused;
    if (p === G.paused) return;
    G.paused = p;
    if (p) {
      $('pause-score').textContent = G.mode === 'cpu' ? `Te ${G.score[0]} : ${G.score[1]} Gép` : `Alsó ${G.score[0]} : ${G.score[1]} Felső`;
      show('ov-pause', true);
    } else {
      show('ov-pause', false);
      touches.clear();
      last = performance.now();
    }
  }
  function showEnd() {
    const w = G.score[0] > G.score[1] ? 0 : 1;
    const ovE = $('ov-end');
    ovE.classList.toggle('duo', G.mode === 'duo');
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
    G, pads, settings, DIFFS,
    get FH() { return FH; }, FW, PAD_W, PAD_H, BALL,
    field,
    start, toMenu, togglePause,
    // gyorsított gép–gép szimuláció rajzolás nélkül
    simulate(seconds, diffA = 1, diffB = 1) {
      newMatch('demo');
      G.mode = 'sim'; G.target = 1e9;
      pads[0].ctrl = 'ai'; pads[1].ctrl = 'ai';
      pads[0].diff = diffA; pads[1].diff = diffB;
      const res = { points: [0, 0], hits: 0, maxRally: 0, escapes: 0, maxSpeed: 0, stuck: 0, nan: 0 };
      let liveT = 0;
      const step = 1 / 60;
      for (let t = 0; t < seconds; t += step) {
        const before = G.score[0] + G.score[1];
        update(step);
        const b = G.ball;
        if (!isFinite(b.x) || !isFinite(b.y)) { res.nan++; toServe(0.5); }
        if (b.x < BR - 0.01 || b.x > FW - BR + 0.01) res.escapes++;
        res.maxSpeed = Math.max(res.maxSpeed, Math.hypot(b.vx, b.vy));
        if (G.phase === 'live') { liveT += step; if (liveT > 60) { res.stuck++; liveT = 0; } } else liveT = 0;
        if (G.score[0] + G.score[1] !== before) res.maxRally = Math.max(res.maxRally, G.longest);
      }
      res.points = G.score.slice();
      res.hits = G.hits;
      res.maxRally = Math.max(res.maxRally, G.longest);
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
