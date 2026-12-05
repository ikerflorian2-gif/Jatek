// Kígyó — klasszikus rácsos kígyós játék, régi mobiltelefonos hangulattal.
// Két mód: „Fallal" (a pálya széle halálos) és „Fal nélkül" (a szélen átbújsz a túloldalra).
'use strict';

(() => {
  const $ = (id) => document.getElementById(id);
  const cv = $('cv');
  const ctx = cv.getContext('2d');
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const rand = (a, b) => a + Math.random() * (b - a);

  const DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
  const OPP = { up: 'down', down: 'up', left: 'right', right: 'left' };
  const MODES = {
    fal: { name: 'Fallal', desc: 'A pálya széle is halálos — óvatosan a kanyarokban!' },
    wrap: { name: 'Fal nélkül', desc: 'A szélen átbújsz a túloldalra. Csak magadba ne harapj!' },
  };
  const BONUS_LIFE = 6;

  /* ───── Tárolás ───── */
  const store = {
    get(k, d) { try { const v = localStorage.getItem('kgy:' + k); return v == null ? d : v; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('kgy:' + k, String(v)); } catch (e) { /* privát mód */ } },
  };
  const isTouch = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
  let mode = store.get('mode', 'fal') === 'wrap' ? 'wrap' : 'fal';
  let dpadOn = store.get('dpad', isTouch ? '1' : '0') === '1';
  let muted = store.get('mute', '0') === '1';
  const best = { fal: parseInt(store.get('best:fal', '0'), 10) || 0, wrap: parseInt(store.get('best:wrap', '0'), 10) || 0 };

  /* ───── Állapot ───── */
  let W = 0, H = 0, DPR = 1, cell = 20, cols = 17, rows = 20, BX = 0, BY = 0;
  const safe = { t: 0, r: 0, b: 0, l: 0 };
  let state = 'menu';            // menu | ready | play | paused | dying | over
  let snake = [], dir = 'right', queue = [], prevTail = null, grow = 0;
  let food = null, bonus = null, score = 0, eaten = 0, acc = 0, tick = 0.155;
  let deathT = 0, deathReason = '', animT = 0, timeScale = 1, newRecord = false;
  let parts = [], pops = [];

  /* ───── Elrendezés: a pálya pontosan kitölti a képernyőt, négyzetes cellákkal ───── */
  function layout(keepGrid) {
    DPR = Math.min(2, window.devicePixelRatio || 1);
    W = window.innerWidth; H = window.innerHeight;
    cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
    const sr = $('safe').getBoundingClientRect();
    safe.t = sr.top; safe.l = sr.left; safe.r = Math.max(0, W - sr.right); safe.b = Math.max(0, H - sr.bottom);
    const hudH = 58;
    const bottom = dpadOn ? 186 : 10;
    const aw = W - safe.l - safe.r - 16;
    const ah = Math.max(120, H - safe.t - safe.b - hudH - bottom);
    if (!keepGrid) {
      let c = Math.floor(clamp(aw / 17, 14, 34));
      if (aw / c > 30) c = Math.floor(aw / 30);
      if (ah / c > 34) c = Math.max(c, Math.floor(ah / 34));
      if (ah / c < 12) c = Math.max(8, Math.floor(ah / 12));
      cell = c;
      cols = Math.max(10, Math.floor(aw / c));
      rows = Math.max(10, Math.floor(ah / c));
    } else {
      cell = Math.max(6, Math.floor(Math.min(aw / cols, ah / rows)));
    }
    BX = Math.round(safe.l + 8 + (aw - cols * cell) / 2);
    BY = Math.round(safe.t + hudH + (ah - rows * cell) / 2);
    const hud = $('hud');
    const hw = Math.max(Math.min(cols * cell, 560), Math.min(300, W - 16));
    hud.style.left = Math.round(BX + (cols * cell - hw) / 2) + 'px';
    hud.style.width = hw + 'px';
    $('mode-tag').style.display = hw < 340 ? 'none' : '';
    $('dpad').hidden = !(dpadOn && state !== 'menu' && state !== 'over');
  }

  /* ───── Hang ───── */
  let AC = null, master = null;
  function unlockAudio() {
    if (!AC) {
      try { AC = new (window.AudioContext || window.webkitAudioContext)(); master = AC.createGain(); master.gain.value = 0.5; master.connect(AC.destination); }
      catch (e) { AC = null; }
    }
    if (AC && AC.state === 'suspended') AC.resume().catch(() => {});
  }
  function tone(f0, f1, dur, type, vol, delay) {
    if (!AC || muted) return;
    const t = AC.currentTime + (delay || 0);
    const o = AC.createOscillator(), g = AC.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.03);
  }
  const SFX = {
    eat() { tone(520, 880, 0.08, 'square', 0.06); },
    bonus() { [660, 880, 1100, 1320].forEach((f, i) => tone(f, f, 0.08, 'square', 0.05, i * 0.05)); },
    bonusAppear() { tone(1200, 1500, 0.06, 'triangle', 0.06); tone(1500, 1800, 0.06, 'triangle', 0.06, 0.08); },
    die() { tone(440, 60, 0.6, 'sawtooth', 0.09); tone(330, 50, 0.6, 'square', 0.04, 0.05); },
    turn() { tone(300, 280, 0.025, 'square', 0.015); },
  };

  /* ───── Játéklogika ───── */
  function newGame() {
    unlockAudio();
    setState('ready');
    layout(false);
    const hy = Math.floor(rows / 2), hx = Math.floor(cols / 2) + 1;
    snake = [[hx, hy], [hx - 1, hy], [hx - 2, hy], [hx - 3, hy]];
    dir = 'right'; queue = []; grow = 0; prevTail = null;
    score = 0; eaten = 0; acc = 0; tick = tickFor(0);
    bonus = null; parts = []; pops = []; newRecord = false;
    placeFood();
    updateHud(true);
  }
  function tickFor(n) { return Math.max(0.062, 0.155 - n * 0.0025); }
  function occupied(x, y) {
    for (const s of snake) if (s[0] === x && s[1] === y) return true;
    return false;
  }
  function freeCell() {
    const free = [];
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      if (!occupied(x, y) && !(food && food.x === x && food.y === y) && !(bonus && bonus.x === x && bonus.y === y)) free.push([x, y]);
    }
    return free.length ? free[(Math.random() * free.length) | 0] : null;
  }
  function placeFood() {
    const c = freeCell();
    food = c ? { x: c[0], y: c[1], t: 0 } : null;
  }
  function setDir(d) {
    if (!DIRS[d]) return;
    if (state === 'ready') {
      if (d === OPP[dir]) return;
      queue = [d]; state = 'play'; acc = 0;
      return;
    }
    if (state !== 'play') return;
    const last = queue.length ? queue[queue.length - 1] : dir;
    if (d === last || d === OPP[last]) return;
    if (queue.length < 3) queue.push(d);
  }
  function step() {
    if (queue.length) { const nd = queue.shift(); if (nd !== OPP[dir]) dir = nd; }
    const [dx, dy] = DIRS[dir];
    let nx = snake[0][0] + dx, ny = snake[0][1] + dy;
    if (mode === 'wrap') { nx = (nx + cols) % cols; ny = (ny + rows) % rows; }
    else if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) { die('Falnak mentél.'); return; }
    const ateFood = food && food.x === nx && food.y === ny;
    const ateBonus = bonus && bonus.x === nx && bonus.y === ny;
    const willGrow = grow > 0 || ateFood || ateBonus;
    const len = snake.length - (willGrow ? 0 : 1);
    for (let i = 0; i < len; i++) if (snake[i][0] === nx && snake[i][1] === ny) { die('Magadba haraptál.'); return; }
    snake.unshift([nx, ny]);
    if (ateFood) {
      eaten++; grow += 1; addScore(10, nx, ny, '#FB7185');
      SFX.eat(); burst(nx, ny, '#FB7185');
      tick = tickFor(eaten);
      placeFood();
      if (!bonus && eaten % 5 === 0 && Math.random() < 0.85) {
        const c = freeCell();
        if (c) { bonus = { x: c[0], y: c[1], life: BONUS_LIFE }; SFX.bonusAppear(); }
      }
    }
    if (ateBonus) {
      const v = bonusValue();
      grow += 1; addScore(v, nx, ny, '#FACC15');
      SFX.bonus(); burst(nx, ny, '#FACC15'); burst(nx, ny, '#FEF08A');
      bonus = null;
    }
    if (grow > 0) { grow--; prevTail = null; } else prevTail = snake.pop();
    if (!food) placeFood();
  }
  function bonusValue() { return bonus ? Math.max(10, Math.round(50 * bonus.life / BONUS_LIFE / 5) * 5) : 0; }
  function addScore(n, x, y, color) {
    score += n;
    pops.push({ x: x + 0.5, y: y + 0.5, txt: '+' + n, life: 0.9, color });
    updateHud();
  }
  function burst(x, y, color) {
    for (let i = 0; i < 10; i++) {
      const a = Math.random() * TAU, sp = rand(1.5, 4.5);
      parts.push({ x: x + 0.5, y: y + 0.5, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: rand(0.3, 0.6), c: color });
    }
  }
  function die(reason) {
    state = 'dying'; deathT = 0; deathReason = reason; prevTail = null;
    SFX.die();
    if (navigator.vibrate) { try { navigator.vibrate(120); } catch (e) { /* nem baj */ } }
    if (score > best[mode]) { best[mode] = score; store.set('best:' + mode, score); newRecord = score > 0; }
  }

  function update(dt) {
    animT += dt;
    if (state === 'play') {
      if (food) food.t += dt;
      if (bonus) { bonus.life -= dt; if (bonus.life <= 0) bonus = null; }
      acc += dt;
      let guard = 0;
      while (acc >= tick && state === 'play' && guard++ < 10) { acc -= tick; step(); }
    } else if (state === 'dying') {
      deathT += dt;
      if (deathT > 1.2) gameOver();
    } else if (state === 'ready') {
      if (food) food.t += dt;
    }
    for (const p of parts) { p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.92; p.vy *= 0.92; p.life -= dt; }
    parts = parts.filter((p) => p.life > 0);
    for (const p of pops) { p.y -= 1.6 * dt; p.life -= dt; }
    pops = pops.filter((p) => p.life > 0);
  }

  /* ───── Rajzolás ───── */
  const C = {
    board: '#0F1A12', board2: '#122016', grid: 'rgba(163,230,53,.05)', wall: 'rgba(163,230,53,.55)', wallSoft: 'rgba(163,230,53,.22)',
    body: '#A3E635', bodyDark: '#3F6212', head: '#D9F99D', eye: '#0F0F13', food: '#FB7185', leaf: '#4ADE80', bonus: '#FACC15',
  };
  const FONT = '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Inter", "Segoe UI", Roboto, sans-serif';

  function snakeChain(alpha) {
    // folytonos („kibontott") koordináták a cellák középpontjaira, a falon átbújást is kezelve
    const n = snake.length;
    const seq = [[snake[0][0] + 0.5, snake[0][1] + 0.5]];
    const unwrap = (a, b, m) => { let d = a - b; if (d > 1) d -= m; if (d < -1) d += m; return d; };
    for (let i = 1; i < n; i++) {
      const pv = seq[i - 1];
      seq.push([pv[0] + unwrap(snake[i][0], snake[i - 1][0], cols), pv[1] + unwrap(snake[i][1], snake[i - 1][1], rows)]);
    }
    const pts = [];
    pts.push([lerp(seq[1][0], seq[0][0], alpha), lerp(seq[1][1], seq[0][1], alpha)]);
    for (let i = 1; i < n; i++) pts.push(seq[i]);
    if (prevTail) {
      const l = seq[n - 1];
      const t = [l[0] + unwrap(prevTail[0], snake[n - 1][0], cols), l[1] + unwrap(prevTail[1], snake[n - 1][1], rows)];
      if (alpha < 1) pts.push([lerp(t[0], l[0], alpha), lerp(t[1], l[1], alpha)]);
    }
    return { pts, dir: [seq[0][0] - seq[1][0], seq[0][1] - seq[1][1]] };
  }

  function drawSnake(alpha) {
    if (!snake.length) return;
    const { pts, dir: hd } = snakeChain(alpha);
    const dying = state === 'dying' || state === 'over';
    if (state === 'dying' && ((deathT * 8) | 0) % 2 === 1) return;
    const bodyC = dying ? '#F87171' : C.body, darkC = dying ? '#7F1D1D' : C.bodyDark, headC = dying ? '#FCA5A5' : C.head;
    const offs = mode === 'wrap' ? [[0, 0], [cols, 0], [-cols, 0], [0, rows], [0, -rows]] : [[0, 0]];
    for (const [ox, oy] of offs) {
      ctx.save();
      ctx.translate(ox * cell, oy * cell);
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(pts[pts.length - 1][0] * cell, pts[pts.length - 1][1] * cell);
      for (let i = pts.length - 2; i >= 0; i--) ctx.lineTo(pts[i][0] * cell, pts[i][1] * cell);
      ctx.strokeStyle = darkC; ctx.lineWidth = cell * 0.8; ctx.stroke();
      ctx.strokeStyle = bodyC; ctx.lineWidth = cell * 0.6; ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,.18)'; ctx.lineWidth = cell * 0.14; ctx.stroke();
      // fej
      const hx = pts[0][0] * cell, hy = pts[0][1] * cell;
      const len = Math.hypot(hd[0], hd[1]) || 1, fx = hd[0] / len, fy = hd[1] / len;
      if (!dying && ((animT * 0.6) % 1) < 0.18) {
        ctx.strokeStyle = '#F43F5E'; ctx.lineWidth = Math.max(1.5, cell * 0.08);
        ctx.beginPath(); ctx.moveTo(hx + fx * cell * 0.4, hy + fy * cell * 0.4); ctx.lineTo(hx + fx * cell * 0.72, hy + fy * cell * 0.72); ctx.stroke();
      }
      ctx.fillStyle = darkC; ctx.beginPath(); ctx.arc(hx, hy, cell * 0.46, 0, TAU); ctx.fill();
      ctx.fillStyle = headC; ctx.beginPath(); ctx.arc(hx, hy, cell * 0.37, 0, TAU); ctx.fill();
      const px = -fy, py = fx;
      for (const s of [-1, 1]) {
        const ex = hx + fx * cell * 0.12 + px * s * cell * 0.19, ey = hy + fy * cell * 0.12 + py * s * cell * 0.19;
        ctx.fillStyle = C.eye; ctx.beginPath(); ctx.arc(ex, ey, Math.max(1.4, cell * 0.085), 0, TAU); ctx.fill();
        if (dying) { ctx.strokeStyle = C.eye; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(ex - cell * 0.08, ey - cell * 0.08); ctx.lineTo(ex + cell * 0.08, ey + cell * 0.08); ctx.stroke(); }
      }
      ctx.restore();
    }
  }

  function drawFood() {
    if (food) {
      const cx = (food.x + 0.5) * cell, cy = (food.y + 0.5) * cell;
      const pulse = 1 + Math.sin(animT * 5) * 0.06;
      const r = cell * 0.3 * pulse;
      ctx.fillStyle = 'rgba(251,113,133,.16)'; ctx.beginPath(); ctx.arc(cx, cy, r * 1.7, 0, TAU); ctx.fill();
      ctx.fillStyle = C.food; ctx.beginPath(); ctx.arc(cx, cy + cell * 0.04, r, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.beginPath(); ctx.arc(cx - r * 0.35, cy - r * 0.25, r * 0.28, 0, TAU); ctx.fill();
      ctx.fillStyle = C.leaf; ctx.beginPath(); ctx.ellipse(cx + r * 0.35, cy - r * 1.05, r * 0.42, r * 0.2, -0.6, 0, TAU); ctx.fill();
    }
    if (bonus) {
      const cx = (bonus.x + 0.5) * cell, cy = (bonus.y + 0.5) * cell;
      const f = clamp(bonus.life / BONUS_LIFE, 0, 1);
      if (bonus.life < 1.6 && ((animT * 8) | 0) % 2) return;
      const r = cell * 0.36 * (1 + Math.sin(animT * 9) * 0.08);
      ctx.strokeStyle = 'rgba(250,204,21,.85)'; ctx.lineWidth = Math.max(1.5, cell * 0.08);
      ctx.beginPath(); ctx.arc(cx, cy, cell * 0.5, -Math.PI / 2, -Math.PI / 2 + TAU * f); ctx.stroke();
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(animT * 1.5);
      ctx.fillStyle = C.bonus;
      ctx.beginPath();
      for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, rr = i % 2 ? r * 0.45 : r; ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#FEF9C3'; ctx.beginPath(); ctx.arc(0, 0, r * 0.25, 0, TAU); ctx.fill();
      ctx.restore();
    }
  }

  let boardCache = null, boardKey = '';
  function boardImage() {
    const key = [cols, rows, cell, DPR, mode].join('|');
    if (key === boardKey && boardCache) return boardCache;
    const c = document.createElement('canvas');
    c.width = Math.round(cols * cell * DPR); c.height = Math.round(rows * cell * DPR);
    const g = c.getContext('2d');
    g.scale(DPR, DPR);
    g.fillStyle = C.board; g.fillRect(0, 0, cols * cell, rows * cell);
    g.fillStyle = C.board2;
    for (let y = 0; y < rows; y++) for (let x = (y % 2); x < cols; x += 2) g.fillRect(x * cell, y * cell, cell, cell);
    g.fillStyle = C.grid;
    for (let y = 1; y < rows; y++) for (let x = 1; x < cols; x++) g.fillRect(x * cell - 1, y * cell - 1, 2, 2);
    boardCache = c; boardKey = key;
    return c;
  }

  function render() {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.fillStyle = '#0F0F13'; ctx.fillRect(0, 0, W, H);
    const bw = cols * cell, bh = rows * cell;
    // keret
    ctx.save();
    if (mode === 'fal') {
      ctx.strokeStyle = state === 'dying' && deathReason.startsWith('Fal') ? '#F87171' : C.wall; ctx.lineWidth = 3;
      ctx.strokeRect(BX - 2.5, BY - 2.5, bw + 5, bh + 5);
    } else {
      ctx.strokeStyle = C.wallSoft; ctx.lineWidth = 2; ctx.setLineDash([cell * 0.35, cell * 0.3]);
      ctx.strokeRect(BX - 2, BY - 2, bw + 4, bh + 4);
    }
    ctx.restore();
    ctx.drawImage(boardImage(), BX, BY, bw, bh);
    ctx.save();
    ctx.beginPath(); ctx.rect(BX, BY, bw, bh); ctx.clip();
    ctx.translate(BX, BY);
    if (state !== 'menu') {
      drawFood();
      const alpha = state === 'play' ? clamp(acc / tick, 0, 1) : state === 'paused' ? clamp(acc / tick, 0, 1) : 1;
      drawSnake(alpha);
      for (const p of parts) { ctx.globalAlpha = clamp(p.life * 2.5, 0, 1); ctx.fillStyle = p.c; const s = Math.max(2, cell * 0.14); ctx.fillRect(p.x * cell - s / 2, p.y * cell - s / 2, s, s); }
      ctx.globalAlpha = 1;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = '800 ' + Math.max(12, Math.round(cell * 0.6)) + 'px ' + FONT;
      for (const p of pops) { ctx.globalAlpha = clamp(p.life * 2, 0, 1); ctx.fillStyle = p.color; ctx.fillText(p.txt, p.x * cell, p.y * cell - cell * 0.6); }
      ctx.globalAlpha = 1;
      if (state === 'ready') { drawHint(bw, bh); drawFood(); }
    } else {
      drawMenuSnake(bw, bh);
    }
    ctx.restore();
  }

  function drawHint(bw, bh) {
    const t1 = isTouch ? 'Húzd el az ujjad az induláshoz' : 'Nyomj egy nyilat az induláshoz';
    const t2 = isTouch ? (dpadOn ? 'vagy nyomd meg az irányítókeresztet' : 'fel, le vagy jobbra') : 'vagy W A S D';
    ctx.font = '700 15px ' + FONT;
    const w = Math.min(bw - 16, Math.max(ctx.measureText(t1).width, 180) + 36);
    const y = bh * 0.76;
    ctx.fillStyle = 'rgba(15,15,19,.82)';
    roundRect(ctx, bw / 2 - w / 2, y - 30, w, 60, 16); ctx.fill();
    ctx.fillStyle = '#F4F4F5'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(t1, bw / 2, y - 9);
    ctx.font = '600 12.5px ' + FONT; ctx.fillStyle = '#A1A1AA';
    ctx.fillText(t2, bw / 2, y + 12);
  }
  function roundRect(g, x, y, w, h, r) {
    g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
  }
  function drawMenuSnake(bw, bh) {
    // díszítő kígyó a menü hátterében
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath();
    for (let i = 0; i <= 40; i++) {
      const t = animT * 0.8 - i * 0.12;
      const x = bw / 2 + Math.sin(t) * bw * 0.32, y = bh / 2 + Math.sin(t * 2) * bh * 0.18;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.globalAlpha = 0.35;
    ctx.strokeStyle = C.bodyDark; ctx.lineWidth = cell * 0.8; ctx.stroke();
    ctx.strokeStyle = C.body; ctx.lineWidth = cell * 0.6; ctx.stroke();
    ctx.globalAlpha = 1;
  }

  /* ───── Képernyők / HUD ───── */
  const ovs = ['ov-start', 'ov-help', 'ov-pause', 'ov-over'];
  function show(id) { for (const o of ovs) $(o).hidden = o !== id; }
  function setState(s) {
    state = s;
    $('hud').hidden = s === 'menu';
    $('dpad').hidden = !(dpadOn && (s === 'ready' || s === 'play' || s === 'paused' || s === 'dying'));
    if (s === 'menu') { show('ov-start'); renderMenu(); }
    else if (s === 'paused') { show('ov-pause'); $('pause-sub').textContent = MODES[mode].name + ' · ' + score + ' pont · hossz ' + snake.length; }
    else if (s === 'over') show('ov-over');
    else show(null);
    swipe = null;
  }
  function renderMenu() {
    document.querySelectorAll('.seg-btn').forEach((b) => {
      const on = b.dataset.mode === mode;
      b.classList.toggle('on', on); b.setAttribute('aria-checked', on ? 'true' : 'false');
    });
    $('best-fal').textContent = 'Rekord: ' + best.fal;
    $('best-wrap').textContent = 'Rekord: ' + best.wrap;
    $('mode-desc').textContent = MODES[mode].desc;
    $('dpad-toggle').checked = dpadOn;
  }
  let lastHud = -1;
  function updateHud(force) {
    if (force || score !== lastHud) {
      $('score').textContent = score;
      $('hbest').textContent = Math.max(best[mode], score);
      $('mode-tag').textContent = MODES[mode].name;
      lastHud = score;
    }
  }
  function renderMute() {
    $('mute').innerHTML = muted
      ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H3v6h3l5 4z" fill="currentColor"/><path d="m22 9-6 6M16 9l6 6"/></svg>'
      : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H3v6h3l5 4z" fill="currentColor"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/></svg>';
    $('mute').setAttribute('aria-label', muted ? 'Hang bekapcsolása' : 'Hang kikapcsolása');
  }
  function gameOver() {
    $('over-title').textContent = newRecord ? 'Új rekord!' : 'Vége!';
    $('over-title').className = 'big' + (newRecord ? ' newrec' : '');
    $('over-sub').textContent = deathReason + ' · ' + MODES[mode].name;
    $('over-score').textContent = score;
    $('over-len').textContent = snake.length;
    $('over-best').textContent = best[mode];
    setState('over');
  }
  let pausedFrom = 'play';
  function pauseGame() { if (state === 'play' || state === 'ready') { pausedFrom = state; setState('paused'); } }
  function resumeGame() {
    if (state !== 'paused') return;
    unlockAudio();
    setState(pausedFrom);
  }

  document.querySelectorAll('.seg-btn').forEach((b) => b.addEventListener('click', () => { mode = b.dataset.mode; store.set('mode', mode); renderMenu(); }));
  $('dpad-toggle').addEventListener('change', (e) => { dpadOn = e.target.checked; store.set('dpad', dpadOn ? '1' : '0'); layout(false); });
  $('start').addEventListener('click', newGame);
  $('again').addEventListener('click', newGame);
  $('restart').addEventListener('click', newGame);
  $('resume').addEventListener('click', resumeGame);
  $('to-menu').addEventListener('click', () => setState('menu'));
  $('over-menu').addEventListener('click', () => setState('menu'));
  $('pause').addEventListener('click', pauseGame);
  $('mute').addEventListener('click', () => { muted = !muted; store.set('mute', muted ? '1' : '0'); renderMute(); unlockAudio(); });
  $('help-btn').addEventListener('click', () => show('ov-help'));
  $('help-close').addEventListener('click', () => show('ov-start'));

  /* ───── Bevitel ───── */
  let swipe = null;
  const SWIPE_MIN = 20;
  cv.addEventListener('pointerdown', (e) => {
    if (state !== 'play' && state !== 'ready') return;
    e.preventDefault(); unlockAudio();
    swipe = { id: e.pointerId, x: e.clientX, y: e.clientY };
    try { cv.setPointerCapture(e.pointerId); } catch (err) { /* nem baj */ }
  });
  cv.addEventListener('pointermove', (e) => {
    if (!swipe || e.pointerId !== swipe.id) return;
    const dx = e.clientX - swipe.x, dy = e.clientY - swipe.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE_MIN) return;
    const d = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up');
    setDir(d);
    swipe.x = e.clientX; swipe.y = e.clientY;
  });
  const endSwipe = (e) => { if (swipe && e.pointerId === swipe.id) swipe = null; };
  cv.addEventListener('pointerup', endSwipe);
  cv.addEventListener('pointercancel', endSwipe);
  cv.addEventListener('contextmenu', (e) => e.preventDefault());
  document.addEventListener('gesturestart', (e) => e.preventDefault());

  document.querySelectorAll('.dbtn').forEach((b) => {
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation(); unlockAudio();
      setDir(b.dataset.dir);
      b.classList.add('on'); setTimeout(() => b.classList.remove('on'), 130);
    });
  });

  const KEYS = { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right' };
  window.addEventListener('keydown', (e) => {
    const d = KEYS[e.code];
    if (d && (state === 'play' || state === 'ready')) { e.preventDefault(); unlockAudio(); setDir(d); return; }
    if (e.code === 'KeyP' || e.code === 'Escape' || e.code === 'Space') {
      if (state === 'play' || state === 'ready') { pauseGame(); e.preventDefault(); }
      else if (state === 'paused') { resumeGame(); e.preventDefault(); }
    } else if (e.code === 'Enter' && (state === 'menu' || state === 'over') && $('ov-help').hidden) { e.preventDefault(); newGame(); }
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) pauseGame(); });
  window.addEventListener('resize', () => layout(state !== 'menu' && state !== 'over'));
  window.addEventListener('orientationchange', () => setTimeout(() => layout(state !== 'menu' && state !== 'over'), 200));

  /* ───── Fő ciklus ───── */
  let last = performance.now();
  function frame(t) {
    requestAnimationFrame(frame);
    let dt = (t - last) / 1000; last = t;
    if (!(dt > 0)) dt = 0;
    if (dt > 0.1) dt = 0.1;
    if (state !== 'paused') update(dt * timeScale);
    render();
  }

  layout(false);
  renderMute();
  setState('menu');
  requestAnimationFrame(frame);

  // Teszteléshez
  window.__game = {
    get state() { return state; }, get snake() { return snake; }, get food() { return food; }, get bonus() { return bonus; },
    get dir() { return dir; }, get queue() { return queue; }, get cols() { return cols; }, get rows() { return rows; },
    get cell() { return cell; }, get board() { return { BX, BY, w: cols * cell, h: rows * cell }; },
    get mode() { return mode; }, set mode(m) { mode = m === 'wrap' ? 'wrap' : 'fal'; renderMenu(); },
    get score() { return score; }, get eaten() { return eaten; }, get tick() { return tick; }, get best() { return best; },
    set speed(v) { timeScale = v; },
    start: newGame, setDir, step, gameOver,
    spawnBonus() { const c = freeCell(); if (c) bonus = { x: c[0], y: c[1], life: BONUS_LIFE }; },
  };
})();
