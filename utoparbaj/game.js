// Ütőpárbaj — kétütős retró labdajáték álló telefonra.
// Alsó ütő: 1. játékos. Felső ütő: gép, 2. játékos (ugyanazon a telefonon, multi-touch) vagy online ellenfél.
// Fizika: fix időlépés (1/480 mp), így gyors labdánál sem "ugrik át" az ütőn.
//
// Online: a házigazda telefonja szimulál (ő az alsó, 0-s oldal), a vendég a felső (1-es) ütőt irányítja.
// A vendég ~30/s küldi az ütője helyét (room.fast), a házigazda ~30/s küld pillanatképet (labda, ütők, állás).
// A vendég tükrözve látja a pályát (ő van alul), a saját ütőjét késés nélkül rajzolja, a labdát
// sebesség alapján előrevetíti és finoman korrigálja; a pontállás/szünet/vége a megmaradó állapotban (setState) megy.
'use strict';

(() => {
  const $ = (id) => document.getElementById(id);
  const cv = $('cv');
  const ctx = cv.getContext('2d');
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const rand = (a, b) => a + Math.random() * (b - a);
  const now = () => performance.now() / 1000;
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* ───── Beállítások / tárolás ───── */
  const LS = 'utp:';
  const store = {
    get(k, d) { try { const v = localStorage.getItem(LS + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(LS + k, JSON.stringify(v)); } catch (e) { /* privát mód */ } },
    del(k) { try { localStorage.removeItem(LS + k); } catch (e) { /* mindegy */ } },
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
  let FH = 1900;              // magassága a képernyőhöz igazodik (online: rögzített arány)
  const ONLINE_RATIO = 1.9;
  const PAD_W = 200, PAD_H = 26, BALL = 26, BR = BALL / 2;
  let PAD_Y = 110;            // ütők távolsága a pálya szélétől
  const DT = 1 / 480;
  const COLORS = ['#22D3EE', '#F472B6'];
  const GLOW = ['rgba(34,211,238,', 'rgba(244,114,182,'];
  const NS = 'utoparbaj-q7k2/v1';
  const SEND_DT = 1 / 30;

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
    mode: 'demo',      // demo | cpu | duo | online | sim
    phase: 'serve',    // serve | live | over
    timer: 1.2,
    score: [0, 0],
    target: 7,
    serveDir: 1,
    ball: { x: FW / 2, y: 0, vx: 0, vy: 0 },
    speed: 0, base: 0, max: 0,
    hits: 0, walls: 0, rally: 0, longest: 0,
    paused: false,
    flash: [0, 0],
    lastScorer: -1,
    first: true,
    time: 0,
  };
  const trail = [];
  const parts = [];

  // Online állapot
  const NET = {
    room: null, role: null, guestPid: null, names: ['', ''], mid: 1,
    remote: null,          // házigazda: a vendég utolsó ütő-adata {x, vx, t}
    snap: null,            // vendég: utolsó pillanatkép
    rtt: 0.12, sendT: 0, pingT: 0, outN: 0, inN: -1, snapN: -1,
    corr: { x: 0, y: 0 }, live: false, localHitT: -9,
    st: null, hold: false, awayT: 0, aiTake: false, pausedBy: '', over: -1, lastState: '',
    stats: { snaps: 0, jumps: 0, maxJump: 0, frames: 0 },
  };
  const online = () => G.mode === 'online';
  const isGuest = () => G.mode === 'online' && NET.role === 'guest';
  const isHostOnline = () => G.mode === 'online' && NET.role === 'host';
  const mySide = () => (isGuest() ? 1 : 0);
  // képernyő-oldal: a vendégnél tükrözünk, így mindenki alul látja magát (0 = alsó)
  const vs = (side) => (isGuest() ? 1 - side : side);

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
    if (!actx || settings.mute || (G.mode !== 'cpu' && G.mode !== 'duo' && G.mode !== 'online')) return;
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
    paddle() { tone(460 + Math.min(500, Math.max(0, G.speed / G.base - 1) * 320), 0.07, 'square', 0.22); },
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
    // online módban mindkét telefonon ugyanaz az arány kell (a fizika közös)
    const ratio = online() ? ONLINE_RATIO : clamp(ah / aw, 1.3, 2.3);
    let fw = aw, fh = aw * ratio;
    if (fh > ah) { fh = ah; fw = ah / ratio; }
    const oldFH = FH;
    FH = FW * ratio;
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
    // HUD gombok a középvonal két végén (az ütők csak a pálya tetején/alján mozognak, ide nem érnek)
    const midY = field.y + field.h / 2;
    const pb = $('pause'), mb = $('mute');
    pb.style.left = (field.x + 8) + 'px'; pb.style.top = (midY - 19) + 'px';
    mb.style.left = (field.x + field.w - 46) + 'px'; mb.style.top = (midY - 19) + 'px';
  }
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', () => setTimeout(resize, 250));

  /* ───── Meccs vezérlés ───── */
  function newMatch(mode) {
    const wasOnline = online();
    G.mode = mode;
    if (wasOnline !== online()) resize();
    G.score = [0, 0];
    G.target = mode === 'demo' ? 99 : settings.target;
    G.hits = 0; G.walls = 0; G.rally = 0; G.longest = 0;
    G.paused = false;
    G.first = true;
    G.lastScorer = -1;
    G.flash[0] = G.flash[1] = 0;
    parts.length = 0;
    G.serveDir = Math.random() < 0.5 ? 1 : -1;
    pads[0].ctrl = mode === 'demo' || mode === 'sim' ? 'ai' : 'human';
    pads[1].ctrl = mode === 'duo' ? 'human' : mode === 'online' ? 'remote' : 'ai';
    if (isGuest()) { pads[0].ctrl = 'net'; pads[1].ctrl = 'human'; }
    pads[0].diff = 1; pads[1].diff = mode === 'cpu' ? settings.diff : 1;
    if (mode === 'demo') { pads[0].diff = 2; pads[1].diff = 2; }
    for (const p of pads) { p.x = p.tx = FW / 2; p.vx = 0; p.toward = false; p.aiT = 0; p.keys = false; }
    NET.live = false; NET.corr.x = NET.corr.y = 0;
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
      } else if (G.mode === 'online') { if (who === 0) sfx.win(); else sfx.lose(); } else sfx.win();
      if (isHostOnline()) pushState();
      return;
    }
    sfx.point(good);
    if (G.mode === 'demo' && Math.max(G.score[0], G.score[1]) >= 11) G.score = [0, 0];
    toServe(1.25);
    if (isHostOnline()) pushState();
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
        // minden közeledő labdánál egyszer sorsolunk hibát és célzást;
        // a hiba nő a labda sebességével és a falpattanások számával
        const tHit = Math.abs((p.y - b.y) / (b.vy || 1));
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
    if (!(dt > 0)) return;
    let maxV;
    if (p.ctrl === 'ai') maxV = DIFFS[p.diff].speed;
    else maxV = p.keys ? 1800 : 9000;
    const tx = clamp(p.tx, PAD_W / 2, FW - PAD_W / 2);
    const dx = clamp(tx - p.x, -maxV * dt, maxV * dt);
    p.x += dx;
    p.vx = p.vx * 0.85 + (dx / dt) * 0.15;
  }
  // a pattanás szöge: hol éri a labda az ütőt (+ egy kis "csavar" az ütő mozgásából)
  function bounceVel(b, p, dir, speed) {
    const off = clamp((b.x - p.x) / (PAD_W / 2 + BR), -1, 1);
    let ang = off * 1.05 + clamp(p.vx / 9000, -0.18, 0.18);
    ang = clamp(ang, -1.13, 1.13);   // max ~65°, így mindig halad előre is
    b.vx = Math.sin(ang) * speed;
    b.vy = Math.cos(ang) * speed * dir;
  }
  function burst(b, side, dir) {
    for (let i = 0; i < 8; i++) {
      parts.push({ x: b.x, y: b.y, vx: rand(-260, 260), vy: dir * rand(60, 380), life: rand(0.25, 0.5), sd: side });
    }
  }
  function hitPad(p, dir) {
    const b = G.ball;
    b.y = dir < 0 ? p.y - PAD_H / 2 - BR : p.y + PAD_H / 2 + BR;
    G.speed = Math.min(G.max, G.speed * 1.065);
    bounceVel(b, p, dir, G.speed);
    G.hits++; G.rally++;
    p.flash = 1;
    sfx.paddle();
    burst(b, p.side, dir);
  }
  function stepBall(dt) {
    const b = G.ball;
    b.x += b.vx * dt; b.y += b.vy * dt;
    if (b.x < BR) { b.x = BR; b.vx = Math.abs(b.vx); sfx.wall(); G.walls++; }
    else if (b.x > FW - BR) { b.x = FW - BR; b.vx = -Math.abs(b.vx); sfx.wall(); G.walls++; }
    const p0 = pads[0], p1 = pads[1];
    if (b.vy > 0 && b.y + BR >= p0.y - PAD_H / 2 && b.y < p0.y && Math.abs(b.x - p0.x) <= PAD_W / 2 + BR) hitPad(p0, -1);
    else if (b.vy < 0 && b.y - BR <= p1.y + PAD_H / 2 && b.y > p1.y && Math.abs(b.x - p1.x) <= PAD_W / 2 + BR) hitPad(p1, 1);
    if (b.y - BR > FH + 4) scorePoint(1);
    else if (b.y + BR < -4) scorePoint(0);
  }

  let acc = 0;
  function update(dt) {
    G.time += dt;
    if (isGuest()) { guestUpdate(dt); return; }
    // billentyűzet
    const k0 = (keys.ArrowRight ? 1 : 0) - (keys.ArrowLeft ? 1 : 0) + (G.mode === 'cpu' || online() ? (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0) : 0);
    const k1 = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
    if (pads[0].ctrl === 'human' && k0) { pads[0].keys = true; pads[0].tx = pads[0].x + Math.sign(k0) * 300; }
    else if (pads[0].keys && !k0) pads[0].tx = pads[0].x;
    if (G.mode === 'duo' && k1) { pads[1].keys = true; pads[1].tx = pads[1].x + k1 * 300; }
    else if (pads[1].keys && !k1 && pads[1].ctrl === 'human') pads[1].tx = pads[1].x;

    if (isHostOnline()) {
      hostPresence();
      if (pads[1].ctrl === 'remote' && NET.remote) {
        const age = Math.min(0.06, now() - NET.remote.t);
        pads[1].tx = NET.remote.x + NET.remote.vx * age;
      }
      if (NET.hold) { hostSend(dt); return; }
    }

    for (const p of pads) if (p.ctrl === 'ai') aiThink(p, dt);

    if (G.phase === 'serve') {
      G.timer -= dt;
      if (G.timer <= 0) launch();
    } else if (G.phase === 'over') {
      G.timer -= dt;
      if (G.timer <= 0 && G.timer > -1) {
        G.timer = -9;
        if (isHostOnline()) { NET.over = G.score[0] > G.score[1] ? 0 : 1; pushState(); }
        else if (G.mode === 'cpu' || G.mode === 'duo') showEnd();
      }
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
    fxDecay(dt);
    if (isHostOnline()) hostSend(dt);
  }
  function fxDecay(dt) {
    for (const p of pads) p.flash = Math.max(0, p.flash - dt * 4);
    G.flash[0] = Math.max(0, G.flash[0] - dt * 1.5);
    G.flash[1] = Math.max(0, G.flash[1] - dt * 1.5);
    for (let i = parts.length - 1; i >= 0; i--) {
      const q = parts[i];
      q.life -= dt; q.x += q.vx * dt; q.y += q.vy * dt; q.vx *= 0.96; q.vy *= 0.96;
      if (q.life <= 0) parts.splice(i, 1);
    }
  }

  /* ───── Online: házigazda ───── */
  const PH = ['serve', 'live', 'over'];
  const r1 = (v) => Math.round(v);
  function hostSend(dt) {
    NET.sendT -= dt;
    if (NET.sendT > 0 || !NET.room) return;
    NET.sendT = SEND_DT;
    const b = G.ball;
    NET.room.fast({
      t: 's', k: NET.key, n: ++NET.outN, ph: PH.indexOf(G.phase), tm: Math.round(G.timer * 100) / 100,
      b: [r1(b.x), r1(b.y), r1(b.vx), r1(b.vy)], p: [r1(pads[0].x), r1(pads[0].vx), r1(pads[1].x)],
      sp: r1(G.speed), h: G.hits, sc: G.score.slice(), f: G.first ? 1 : 0, ls: G.lastScorer, hd: NET.hold ? 1 : 0,
    });
  }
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
  // a vendég kiesett? -> várunk (szünet), 15 mp után a gép veszi át az ütőjét, amíg vissza nem jön
  function hostPresence() {
    const room = NET.room;
    if (!room) return;
    const gp = room.players.find((p) => p.pid === NET.guestPid);
    const on = !!(gp && gp.online);
    if (gp && gp.name && gp.name !== NET.names[1]) { NET.names[1] = gp.name; pushState(); }
    if (on) {
      if (NET.hold || NET.aiTake) { NET.hold = false; NET.aiTake = false; NET.awayT = 0; pads[1].ctrl = 'remote'; pushState(); }
      return;
    }
    if (G.phase === 'over') return;
    if (!NET.awayT) { NET.awayT = now(); NET.hold = true; pushState(); }
    else if (NET.hold && now() - NET.awayT > 15) {
      NET.hold = false; NET.aiTake = true; pads[1].ctrl = 'ai'; pads[1].diff = 1; pushState();
    }
  }
  function onAction(pid, a) {
    if (!a || typeof a !== 'object') return;
    if (pid !== NET.room.me && pid !== NET.guestPid) return;   // csak a két játékos
    if (a.t === 'pause') {
      if (G.phase === 'over') return;
      const on = !!a.on;
      if (on === G.paused) return;
      G.paused = on;
      const p = NET.room.players.find((x) => x.pid === pid);
      NET.pausedBy = on ? (p ? p.name : '') : '';
      if (!on) last = performance.now();
      pushState();
    }
  }
  function onFast(pid, d) {
    if (!d || typeof d !== 'object' || !NET.room) return;
    if (NET.role === 'host') {
      if (pid !== NET.guestPid) return;
      if (d.t === 'in' && typeof d.x === 'number' && isFinite(d.x)) {
        if (d.k !== NET.inK) { NET.inK = d.k; NET.inN = -1; }   // a vendég újratöltött: új sorszámozás
        if (d.n <= NET.inN) return;          // régebbi (sorrendcsere a relék között)
        NET.inN = d.n;
        NET.remote = { x: clamp(d.x, 0, FW), vx: clamp(+d.vx || 0, -9000, 9000), t: now() };
      } else if (d.t === 'pg') {
        NET.room.fast({ t: 'po', c: d.c, to: pid });
      }
    } else {
      if (d.t === 's') onSnap(d);
      else if (d.t === 'po' && d.to === NET.room.me && typeof d.c === 'number') {
        const smp = clamp(now() - d.c, 0, 1);
        NET.rtt = NET.rtt * 0.75 + smp * 0.25;
      }
    }
  }

  /* ───── Online: vendég ───── */
  function extrap(b, t) {
    // egyszerű előrevetítés falpattanásokkal (az ütőket a házigazda kezeli)
    const lo = BR, span = FW - 2 * BR;
    let u = (b[0] + b[2] * t - lo) % (2 * span);
    if (u < 0) u += 2 * span;
    const refl = u > span;
    return { x: lo + (refl ? 2 * span - u : u), y: b[1] + b[3] * t, vx: refl ? -b[2] : b[2], vy: b[3] };
  }
  const lead = () => clamp(NET.rtt, 0.02, 0.25);
  function onSnap(sn) {
    if (sn.k !== NET.snapK) { NET.snapK = sn.k; NET.snapN = -1; }   // a házigazda újratöltött: új sorszámozás
    if (sn.n <= NET.snapN) return;
    NET.snapN = sn.n;
    sn.rt = now();
    const prev = NET.snap;
    NET.snap = sn;
    NET.stats.snaps++;
    const ph = PH[sn.ph] || 'serve';
    // pontváltozás -> villanás + hang
    if (Array.isArray(sn.sc)) {
      for (let i = 0; i < 2; i++) {
        if (sn.sc[i] > G.score[i]) {
          G.flash[i] = 1;
          if (sn.sc[i] >= G.target) { if (i === mySide()) sfx.win(); else sfx.lose(); }
          else sfx.point(i === mySide());
        }
      }
      G.score = sn.sc.slice();
    }
    // a házigazda ütése, amit mi nem jeleztünk előre -> hang
    if (prev && sn.h > prev.h && now() - NET.localHitT > 0.35) { G.speed = sn.sp; sfx.paddle(); }
    G.speed = sn.sp || G.speed;
    G.first = !!sn.f;
    G.lastScorer = sn.ls;
    if (ph !== 'live') {
      if (G.phase !== ph || Math.abs(G.timer - sn.tm) > 0.15) G.timer = sn.tm;
      G.phase = ph;
      NET.live = false;
      G.ball.x = sn.b[0]; G.ball.y = sn.b[1]; G.ball.vx = G.ball.vy = 0;
      trail.length = 0;
      return;
    }
    if (G.phase !== 'live' || !NET.live) {
      G.phase = 'live';
      const S = extrap(sn.b, lead());
      Object.assign(G.ball, S);
      NET.live = true; NET.corr.x = NET.corr.y = 0;
      sfx.serve();
      return;
    }
    const S = extrap(sn.b, lead());
    const D = G.ball;
    const sameDir = Math.sign(S.vy) === Math.sign(D.vy);
    if (!sameDir && now() - NET.localHitT < NET.rtt + 0.2) return;   // a házigazda még nem látta a mi (előre jelzett) ütésünket
    const ex = S.x - D.x, ey = S.y - D.y;
    if (!sameDir || Math.hypot(ex, ey) > 320) {
      // a házigazda mást döntött (pl. mégsem találtuk el): gyorsan átállunk
      D.vx = S.vx; D.vy = S.vy;
      NET.corr.x = ex; NET.corr.y = ey;
      if (Math.hypot(ex, ey) > 320) { D.x = S.x; D.y = S.y; NET.corr.x = NET.corr.y = 0; trail.length = 0; }
    } else {
      NET.corr.x = ex; NET.corr.y = ey;
      D.vx += (S.vx - D.vx) * 0.5; D.vy += (S.vy - D.vy) * 0.5;
    }
  }
  function guestUpdate(dt) {
    const me = pads[1], opp = pads[0];
    // billentyűzet (tükrözve: jobbra nyíl a képernyőn jobbra visz)
    const k = (keys.ArrowRight ? 1 : 0) - (keys.ArrowLeft ? 1 : 0) + (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
    if (k) { me.keys = true; me.tx = me.x - Math.sign(k) * 300; } else if (me.keys) me.tx = me.x;
    movePad(me, dt);
    // küldés ~30/s + késésmérés
    NET.sendT -= dt; NET.pingT -= dt;
    if (NET.room && NET.sendT <= 0) { NET.sendT = SEND_DT; NET.room.fast({ t: 'in', k: NET.key, n: ++NET.outN, x: r1(me.x), vx: r1(me.vx) }); }
    if (NET.room && NET.pingT <= 0) { NET.pingT = 1; NET.room.fast({ t: 'pg', c: now() }); }
    const sn = NET.snap;
    if (sn) {
      const age = Math.min(now() - sn.rt, 0.3);
      // az ellenfél ütője: előrevetítve, simítva
      const tx = clamp(sn.p[0] + sn.p[1] * Math.min(age + lead(), 0.25), PAD_W / 2, FW - PAD_W / 2);
      const k2 = Math.min(1, dt * 14);
      const ox = opp.x;
      opp.x += (tx - opp.x) * k2;
      opp.vx = (opp.x - ox) / Math.max(dt, 1e-3);
      if (G.phase !== 'live') G.timer = Math.max(0, G.timer - dt);
      if (G.phase === 'live' && NET.live && now() - sn.rt < 0.4) guestBall(dt);
    }
    if (G.phase === 'live') {
      trail.push({ x: G.ball.x, y: G.ball.y });
      if (trail.length > 12) trail.shift();
    }
    fxDecay(dt);
  }
  function guestBall(dt) {
    const b = G.ball;
    const px = b.x, py = b.y;
    const n = Math.max(1, Math.ceil(dt / DT));
    const h = dt / n;
    const kc = Math.min(1, dt * 7);
    const cx = NET.corr.x * kc, cy = NET.corr.y * kc;
    NET.corr.x -= cx; NET.corr.y -= cy;
    b.x += cx; b.y += cy;
    for (let i = 0; i < n; i++) {
      b.x += b.vx * h; b.y += b.vy * h;
      if (b.x < BR) { b.x = BR; b.vx = Math.abs(b.vx); sfx.wall(); }
      else if (b.x > FW - BR) { b.x = FW - BR; b.vx = -Math.abs(b.vx); sfx.wall(); }
      // előre jelzett ütések (a házigazda később megerősíti)
      const p0 = pads[0], p1 = pads[1];
      let hp = null, dir = 0;
      if (b.vy > 0 && b.y + BR >= p0.y - PAD_H / 2 && b.y < p0.y && Math.abs(b.x - p0.x) <= PAD_W / 2 + BR) { hp = p0; dir = -1; }
      else if (b.vy < 0 && b.y - BR <= p1.y + PAD_H / 2 && b.y > p1.y && Math.abs(b.x - p1.x) <= PAD_W / 2 + BR) { hp = p1; dir = 1; }
      if (hp) {
        b.y = dir < 0 ? hp.y - PAD_H / 2 - BR : hp.y + PAD_H / 2 + BR;
        const sp = Math.min(G.max, Math.hypot(b.vx, b.vy) * 1.065);
        bounceVel(b, hp, dir, sp);
        G.speed = sp;
        NET.localHitT = now();
        NET.corr.x = NET.corr.y = 0;
        hp.flash = 1;
        sfx.paddle();
        burst(b, hp.side, dir);
      }
    }
    // simaság mérése (teszthez): a képkockánkénti elmozdulás eltérése a várttól
    const exp = Math.hypot(b.vx, b.vy) * dt;
    const got = Math.hypot(b.x - px, b.y - py);
    const dev = Math.abs(got - exp);
    NET.stats.frames++;
    if (dev > NET.stats.maxJump) NET.stats.maxJump = dev;
    if (dev > 40) NET.stats.jumps++;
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
    const fl = isGuest();
    const mx = (x) => (fl ? FW - x : x) * s;
    const my = (y) => (fl ? FH - y : y) * s;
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
        const v = vs(i);
        ctx.fillStyle = GLOW[v] + (0.12 * G.flash[i]) + ')';
        ctx.fillRect(0, v === 0 ? field.h / 2 : 0, field.w, field.h / 2);
      }
    }
    // középvonal
    ctx.setLineDash([14 * s * 2, 12 * s * 2]);
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.lineWidth = Math.max(2, 6 * s);
    ctx.beginPath(); ctx.moveTo(0, field.h / 2); ctx.lineTo(field.w, field.h / 2); ctx.stroke();
    ctx.setLineDash([]);
    // pontszám (alul mindig a "saját", tükrözve a vendégnél)
    const fs = Math.round(150 * s);
    const flipTop = G.mode === 'duo';
    const so = Math.min(field.h * 0.13, 280 * s);
    const counting = G.mode !== 'demo' && G.phase === 'serve' && G.first;
    const bs = vs(0) === 0 ? 0 : 1;   // melyik oldal van alul
    const ts = 1 - bs;
    if (!counting) {
      text(String(G.score[bs]), field.w / 2, field.h / 2 + so, fs, GLOW[0] + (0.2 + 0.6 * G.flash[bs]) + ')', false, 900);
      text(String(G.score[ts]), field.w / 2, field.h / 2 - so, fs, GLOW[1] + (0.2 + 0.6 * G.flash[ts]) + ')', flipTop, 900);
    }
    if (online()) {
      const ns = Math.max(12, Math.round(30 * s));
      const nmB = NET.names[bs] || '', nmT = (NET.names[ts] || '') + (NET.aiTake && ts === 1 ? ' (gép játszik helyette)' : '');
      text(nmB, field.w / 2, field.h / 2 + so + fs * 0.62, ns, GLOW[0] + '.55)', false, 700);
      text(nmT, field.w / 2, field.h / 2 - so - fs * 0.62, ns, GLOW[1] + '.55)', false, 700);
    }
    // részecskék
    for (const q of parts) {
      ctx.globalAlpha = clamp(q.life * 2.5, 0, 1);
      ctx.fillStyle = COLORS[vs(q.sd)];
      ctx.fillRect(mx(q.x) - 3, my(q.y) - 3, 6, 6);
    }
    ctx.globalAlpha = 1;
    // ütők
    for (const p of pads) {
      const col = COLORS[vs(p.side)];
      const px = mx(p.x) - PAD_W * s / 2, py = my(p.y) - PAD_H * s / 2;
      ctx.shadowColor = col;
      ctx.shadowBlur = 14 + 16 * p.flash;
      rr(px, py, PAD_W * s, PAD_H * s, PAD_H * s / 2);
      ctx.fillStyle = col;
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
        ctx.fillRect(mx(t.x) - sz / 2, my(t.y) - sz / 2, sz, sz);
      }
    }
    if (showBall) {
      ctx.shadowColor = '#fff'; ctx.shadowBlur = 16;
      ctx.fillStyle = '#FFFFFF';
      rr(mx(b.x) - BR * s, my(b.y) - BR * s, BALL * s, BALL * s, 5 * s);
      ctx.fill();
      ctx.shadowBlur = 0;
    }
    // feliratok
    if (G.mode !== 'demo') {
      if (G.phase === 'serve' && G.first) {
        const n = Math.ceil(G.timer / 0.55);
        const lbl = n > 0 ? String(n) : '';
        text(lbl, field.w / 2, field.h / 2 + so, fs, 'rgba(244,244,245,.9)', false, 900);
        if (flipTop) text(lbl, field.w / 2, field.h / 2 - so, fs, 'rgba(244,244,245,.9)', true, 900);
        const ls = Math.max(13, Math.round(34 * s));
        let lb = G.mode === 'cpu' ? 'TE' : '1. JÁTÉKOS', lt = G.mode === 'cpu' ? 'GÉP' : '2. JÁTÉKOS';
        if (online()) { lb = 'TE'; lt = (NET.names[ts] || 'ELLENFÉL').toUpperCase(); }
        text(lb, field.w / 2, field.h - (PAD_Y + 70) * s, ls, GLOW[0] + '.8)', false, 800);
        text(lt, field.w / 2, (PAD_Y + 70) * s, ls, GLOW[1] + '.8)', flipTop, 800);
      } else if (G.phase === 'serve' && G.lastScorer >= 0 && G.timer > 0.85) {
        const ls = Math.round(46 * s * 1.4);
        const v = vs(G.lastScorer);
        text('+1', field.w / 2, v === 0 ? field.h * 0.75 : field.h * 0.25, ls, COLORS[v], v === 1 && flipTop, 900);
      }
      if (isHostOnline() && NET.hold) {
        ctx.fillStyle = 'rgba(15,15,19,.75)';
        ctx.fillRect(0, field.h / 2 - 34, field.w, 68);
        text(`${NET.names[1] || 'Az ellenfél'} nem elérhető — várakozás…`, field.w / 2, field.h / 2, Math.max(13, Math.round(32 * s)), '#F4F4F5', false, 700);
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
    else if (isHostOnline()) { NET.pauseT = (NET.pauseT || 0) - dt; if (NET.pauseT <= 0) { NET.pauseT = 0.2; NET.sendT = 0; hostSend(0); } }   // szünetben is küldünk (ritkábban), hogy az újracsatlakozó lássa az állást
    draw();
    requestAnimationFrame(frame);
  }

  /* ───── Bevitel ───── */
  const touches = new Map(); // pointerId -> oldal
  const fieldX = (cx) => (cx - field.x) / field.s;
  const playing = () => (G.mode === 'cpu' || G.mode === 'duo' || G.mode === 'online') && !G.paused;
  function sideFor(e) {
    if (isGuest()) return 1;
    if (G.mode !== 'duo') return 0;
    return e.clientY >= field.y + field.h / 2 ? 0 : 1;
  }
  function aimPad(side, e) {
    const p = pads[side];
    if (p.ctrl !== 'human') return;
    p.keys = false;
    const x = fieldX(e.clientX);
    p.tx = isGuest() ? FW - x : x;
  }
  cv.addEventListener('pointerdown', (e) => {
    unlockAudio();
    e.preventDefault();
    if (!playing()) return;
    const side = sideFor(e);
    touches.set(e.pointerId, side);
    try { cv.setPointerCapture(e.pointerId); } catch (err) { /* nem baj */ }
    aimPad(side, e);
  }, { passive: false });
  cv.addEventListener('pointermove', (e) => {
    if (!playing()) return;
    if (touches.has(e.pointerId)) aimPad(touches.get(e.pointerId), e);
    else if (e.pointerType === 'mouse') aimPad(isGuest() ? 1 : 0, e);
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
    if ((G.mode === 'cpu' || G.mode === 'duo' || G.mode === 'online') && $('ov-end').hidden) {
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
    if (G.mode === 'online') {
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
      ns: NS, title: 'Online párbaj', max: 2, accent: '#22D3EE', onText: '#083344',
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
    room.on('kicked', (why) => { if (NET.room === room && room.started) { leaveRoom(); msg('Nem sikerült belépni', why === 'full' ? 'A szoba megtelt.' : 'A játék már elindult ebben a szobában.'); } });
    room.on('start', (cfg) => { if (NET.room === room) beginOnline(cfg || {}, false); });
    if (room.isHost && room.started) { beginOnline(room.cfg || {}, true); return; }   // házigazda újratöltés után
    Online.lobby($('onl-box'), room, {
      min: 2, title: 'Online párbaj', accent: '#22D3EE', onText: '#083344',
      startLabel: 'Indítás',
      note: lobbyNote,
      onStart: (r) => r.startGame({ tg: settings.target }),
      onLeave: () => { NET.room = null; Online.banner(''); hideAll(); show('ov-start', true); },
    });
  }
  // a váróban a házigazda választja ki a győzelemhez kellő pontot
  function lobbyNote(room) {
    if (!room.isHost) return '<p class="best">A győzelemhez kellő pontszámot a házigazda választja ki.</p>';
    return '<div class="opt"><div class="opt-label">Győzelemig</div><div class="seg">' +
      [5, 7, 11].map((v) => `<button data-tg="${v}" class="${v === settings.target ? 'on' : ''}">${v} pont</button>`).join('') + '</div></div>';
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
    NET.remote = null; NET.snap = null; NET.snapN = -1; NET.inN = -1; NET.outN = 0; NET.key = Math.random().toString(36).slice(2, 7);
    NET.hold = false; NET.aiTake = false; NET.awayT = 0; NET.over = -1; NET.pausedBy = ''; NET.lastState = '';
    NET.st = null;
    NET.stats = { snaps: 0, jumps: 0, maxJump: 0, frames: 0 };
    newMatch('online');
    G.target = [5, 7, 11].includes(cfg.tg) ? cfg.tg : 7;
    if (room.isHost) {
      const sv = resume ? store.get('on:' + room.code, null) : null;
      if (sv) {
        if (Array.isArray(sv.sc)) G.score = sv.sc.slice(0, 2).map((v) => v | 0);
        NET.mid = sv.mid || 1;
        if (sv.gp) NET.guestPid = sv.gp;
        if (Array.isArray(sv.nm)) NET.names = sv.nm.slice(0, 2);
        if (sv.ov >= 0) { NET.over = sv.ov; G.phase = 'over'; G.timer = -9; }
        else G.first = false;
      } else NET.mid = (NET.mid || 0) + 1;
      pushState();
    }
    $('hud').hidden = false;
  }
  function rematch() {
    if (!isHostOnline()) return;
    NET.mid++;
    NET.over = -1; NET.pausedBy = '';
    const keepNames = NET.names.slice();
    newMatch('online');
    G.target = NET.st && NET.st.tg ? NET.st.tg : G.target;
    NET.names = keepNames;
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
      if (Array.isArray(st.sc) && (!prev || st.mid !== prev.mid)) { G.score = st.sc.slice(); }
      if (prev && st.mid !== prev.mid) { newMatch('online'); G.target = st.tg; G.score = st.sc.slice(); NET.snapN = -1; }
      G.paused = !!st.pa;
      if (!G.paused) last = performance.now();
    }
    // szünet
    if (st.pa && st.ov < 0) {
      $('pause-title').textContent = 'Szünet';
      $('pause-score').textContent = `${st.pb ? st.pb + ' megállította a játékot. ' : ''}${NET.names[0]} ${st.sc[0]} : ${st.sc[1]} ${NET.names[1]}`;
      $('restart').hidden = true;
      $('to-menu').textContent = 'Kilépés a szobából';
      show('ov-pause', true);
    } else show('ov-pause', false);
    // vége / visszavágó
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
    G, pads, settings, DIFFS, NET,
    get FH() { return FH; }, FW, PAD_W, PAD_H, BALL,
    field,
    start, toMenu, togglePause, openOnline, showEnd,
    // gyorsított gép–gép szimuláció rajzolás nélkül
    simulate(seconds, diffA = 1, diffB = 1) {
      newMatch('sim');
      G.target = 1e9;
      pads[0].ctrl = 'ai'; pads[1].ctrl = 'ai';
      pads[0].diff = diffA; pads[1].diff = diffB;
      const res = { points: [0, 0], hits: 0, maxRally: 0, escapes: 0, maxSpeed: 0, stuck: 0, nan: 0 };
      let liveT = 0;
      const step = 1 / 60;
      for (let t = 0; t < seconds; t += step) {
        update(step);
        const b = G.ball;
        if (!isFinite(b.x) || !isFinite(b.y)) { res.nan++; toServe(0.5); }
        if (b.x < BR - 0.01 || b.x > FW - BR + 0.01) res.escapes++;
        res.maxSpeed = Math.max(res.maxSpeed, Math.hypot(b.vx, b.vy));
        if (G.phase === 'live') { liveT += step; if (liveT > 60) { res.stuck++; liveT = 0; } } else liveT = 0;
      }
      res.points = G.score.slice();
      res.hits = G.hits;
      res.maxRally = G.longest;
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
