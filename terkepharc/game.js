// Térképharc — felület, egyjátékos „házigazda”, online mód.
(function () {
  'use strict';
  const E = window.TH_E;
  const MAPS = window.TH_MAPS;
  E.setMaps(MAPS);
  const $ = (id) => document.getElementById(id);
  const NS = 'terkepharc-v7n2/v1';
  const SVGNS = 'http://www.w3.org/2000/svg';
  const AUTO_MS = 30000;
  const PCOL = ['#E0584F', '#4C82DB', '#3EA96B'];
  const PCOLL = ['#FCA5A0', '#9CC0FA', '#8FE0AE'];
  const PNAME = ['piros', 'kék', 'zöld'];
  const CAT = { tort: 'Történelem', fold: 'Földrajz', tud: 'Tudomány', sport: 'Sport', kult: 'Kultúra', nyelv: 'Nyelv', alt: 'Általános', usa: 'USA', pol: 'Közélet' };
  const BOTN = ['Botond', 'Kinga', 'Vazul'];
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const fmtN = (v) => {
    if (v == null || !isFinite(v)) return '–';
    const neg = v < 0; v = Math.abs(v);
    const s = (Math.round(v * 10) / 10).toString().split('.');
    s[0] = s[0].length > 4 ? s[0].replace(/\B(?=(\d{3})+(?!\d))/g, ' ') : s[0];
    return (neg ? '−' : '') + s.join(',');
  };
  const store = {
    get(k, d) { try { const v = localStorage.getItem('th:' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('th:' + k, JSON.stringify(v)); } catch (e) {} },
    del(k) { try { localStorage.removeItem('th:' + k); } catch (e) {} },
  };

  // ---------- kérdésbank ----------
  let bankReady = Promise.resolve();
  if (!window.TH_Q) {
    bankReady = new Promise((res) => {
      const s = document.createElement('script');
      s.src = 'questions.sample.js?v=1';
      s.onload = () => res(); s.onerror = () => res();
      document.head.appendChild(s);
    });
  }

  // Közélet-csomag: csak akkor töltjük be, ha kell (a magyar térképen fut)
  let polReady = null;
  function loadPol() {
    if (window.TH_QPOL) return Promise.resolve();
    if (!polReady) polReady = new Promise((res) => {
      const s = document.createElement('script');
      s.src = 'questions-kozelet.js?v=5';
      s.onload = () => res(); s.onerror = () => { polReady = null; res(); };
      document.head.appendChild(s);
    });
    return polReady;
  }
  const mapOf = (m) => (m === 'us' ? 'us' : 'hu');
  async function bankFor(qs) {
    await bankReady;
    if (qs === 'pol') { await loadPol(); if (window.TH_QPOL) return window.TH_QPOL; }
    return window.TH_Q;
  }
  const mapName = (v) => (v.qs === 'pol' ? 'Közélet 2021–2026' : MAPS[v.map].name);

  // ---------- hang ----------
  let AC = null, muted = store.get('mute', false);
  function ac() { if (!AC) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {} } if (AC && AC.state === 'suspended') AC.resume(); return AC; }
  function tone(f, d, type, vol, f2, delay) {
    if (muted) return; const a = ac(); if (!a) return;
    const t = a.currentTime + (delay || 0);
    const o = a.createOscillator(), g = a.createGain();
    o.type = type || 'sine'; o.frequency.setValueAtTime(f, t);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + d);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol || 0.12, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(g); g.connect(a.destination); o.start(t); o.stop(t + d + 0.02);
  }
  function noise(d, vol) {
    if (muted) return; const a = ac(); if (!a) return;
    const b = a.createBuffer(1, a.sampleRate * d, a.sampleRate), ch = b.getChannelData(0);
    for (let i = 0; i < ch.length; i++) ch[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / ch.length, 2);
    const s = a.createBufferSource(), g = a.createGain(), f = a.createBiquadFilter();
    f.type = 'lowpass'; f.frequency.value = 700; g.gain.value = vol || 0.3;
    s.buffer = b; s.connect(f); f.connect(g); g.connect(a.destination); s.start();
  }
  const SND = {
    tap() { tone(660, 0.05, 'triangle', 0.06); },
    tick() { tone(1200, 0.04, 'square', 0.03); },
    ok() { tone(660, 0.12, 'triangle', 0.1); tone(990, 0.18, 'triangle', 0.1, null, 0.1); },
    bad() { tone(300, 0.25, 'sawtooth', 0.06, 160); },
    take() { tone(280, 0.35, 'triangle', 0.08, 640); },
    tower() { noise(0.45, 0.35); tone(140, 0.3, 'sine', 0.15, 60); },
    q() { tone(520, 0.08, 'sine', 0.07); tone(780, 0.1, 'sine', 0.07, null, 0.08); },
    win() { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.25, 'triangle', 0.1, null, i * 0.12)); },
  };
  function syncMute() { $('snd-btn').classList.toggle('muted', muted); }
  $('snd-btn').addEventListener('click', () => { muted = !muted; store.set('mute', muted); syncMute(); if (!muted) SND.tap(); });
  syncMute();

  function toast(msg, cls) {
    const t = document.createElement('div');
    t.className = 'toast' + (cls ? ' ' + cls : '');
    t.textContent = msg;
    $('toasts').appendChild(t);
    setTimeout(() => t.remove(), 2300);
  }

  // =====================================================================
  //  Térkép (SVG): rajz, nagyítás/mozgatás, kijelölés, animációk
  // =====================================================================
  const svg = $('map'), world = $('world');
  const L = { under: $('l-under'), reg: $('l-reg'), water: $('l-water'), fx: $('l-fx'), lbl: $('l-lbl'), ico: $('l-ico'), top: $('l-top') };
  let MK = null, MD = null;            // aktuális térkép kulcsa és adata
  let regEls = [], lblEls = [], valEls = [], coEls = {};
  let castleEls = {};
  const Z = { k: 1, tx: 0, ty: 0, user: false, auto: false };
  function el(tag, attrs, parent) { const e = document.createElementNS(SVGNS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (parent) parent.appendChild(e); return e; }

  function buildMap(key) {
    if (MK === key) return;
    MK = key; MD = MAPS[key];
    for (const k in L) L[k].innerHTML = '';
    const old = $('defs').querySelectorAll('.dyn'); old.forEach((x) => x.remove());
    svg.setAttribute('viewBox', MD.vb.join(' '));
    regEls = []; lblEls = []; valEls = []; coEls = {}; castleEls = {};
    // árnyék
    const sh = el('g', { transform: 'translate(2.5 4)', class: 'coastshadow' }, L.under);
    if (MD.outline) el('path', { d: MD.outline }, sh);
    (MD.insets || []).forEach((x) => el('rect', { x: x.r[0], y: x.r[1], width: x.r[2], height: x.r[3], rx: 10, class: 'inset' }, L.under));
    MD.regions.forEach((r, i) => {
      const p = el('path', { d: r.d, id: 'r-' + i, class: 'rg free', 'data-i': i }, L.reg);
      regEls.push(p);
    });
    if (MD.water) {
      const cp = el('clipPath', { id: 'cp-land', class: 'dyn' }, $('defs'));
      el('path', { d: MD.outline }, cp);
      const wg = el('g', { 'clip-path': 'url(#cp-land)' }, L.water);
      MD.water.rivers.forEach((d) => el('path', { d, class: 'water-r' }, wg));
      MD.water.lakes.forEach((d) => el('path', { d, class: 'water-l' }, L.water));
    }
    MD.regions.forEach((r, i) => {
      const co = MD.callouts && MD.callouts[r.id];
      if (co) {
        const g = el('g', {}, L.lbl);
        el('line', { x1: r.lx, y1: r.ly, x2: co[0] - 9, y2: co[1], class: 'callout' }, g);
        const t = el('text', { x: co[0], y: co[1], class: 'lbl ab' }, g);
        t.textContent = r.ab;
        coEls[i] = g;
      }
      const t = el('text', { x: r.lx, y: r.ly, class: 'lbl' + (key === 'us' ? ' ab' : '') }, L.lbl);
      t.textContent = key === 'us' ? r.ab : r.n;
      lblEls.push(t);
      const v = el('text', { x: r.lx, y: r.ly, class: 'lbl val' }, L.lbl);
      valEls.push(v);
    });
    Z.k = 1; Z.tx = 0; Z.ty = 0; Z.user = false; Z.auto = false;
    applyZoom();
  }

  function vbScale() {
    const rc = svg.getBoundingClientRect();
    const W = MD.vb[2], H = MD.vb[3];
    const s = Math.min(rc.width / W, rc.height / H) || 1;
    return { s, ox: (rc.width - W * s) / 2, oy: (rc.height - H * s) / 2, rc, W, H };
  }
  function clampZ() {
    const { s, ox, oy, W, H } = vbScale();
    Z.k = Math.max(1, Math.min(7, Z.k));
    const ex = ox / s, ey = oy / s;
    const cl = (t, size, e) => { const span = size * Z.k; if (span <= size + 2 * e) return (size - span) / 2; return Math.max(size + e - span, Math.min(-e, t)); };
    Z.tx = cl(Z.tx, W, ex); Z.ty = cl(Z.ty, H, ey);
  }
  let lblRaf = 0;
  function applyZoom() {
    if (!MD) return;
    clampZ();
    world.setAttribute('transform', `translate(${Z.tx.toFixed(2)} ${Z.ty.toFixed(2)}) scale(${Z.k.toFixed(4)})`);
    $('zoom-reset').hidden = Z.k < 1.05;
    if (!lblRaf) lblRaf = requestAnimationFrame(() => { lblRaf = 0; updateLabels(); });
  }
  function updateLabels() {
    if (!MD) return;
    const { s } = vbScale();
    const px = s * Z.k;                     // 1 térképegység ennyi képernyőpont
    const u = 1 / px;
    svg.style.setProperty('--u', u.toFixed(4));
    const own = V ? V.own : null, val = V ? V.val : null;
    const us = MK === 'us';
    MD.regions.forEach((r, i) => {
      const room = 2 * r.lr * px;           // beírható kör átmérője pontban
      const isCastle = V && V.ps.some((p) => !p.out && p.ca === i);
      let showName, txt;
      if (us) {
        const full = room > r.n.length * 6.2 + 8 && Z.k > 2.2;
        showName = room > 15 || (!coEls[i] && room > 11);
        txt = full ? r.n : r.ab;
      } else {
        showName = Z.k >= 1.4 && room > r.n.length * 5.6;
        if (!showName && Z.k >= 1.4 && room > 24) { showName = true; txt = r.ab; } else txt = r.n;
      }
      const t = lblEls[i];
      if (t.textContent !== txt) t.textContent = txt;
      const yoff = isCastle ? 17 * u : 0;
      t.setAttribute('y', (r.ly + yoff).toFixed(1));
      const hide = !showName || (isCastle && room < 46);
      t.style.display = hide ? 'none' : '';
      if (coEls[i]) coEls[i].style.display = showName ? 'none' : '';
      // érték
      const v = valEls[i];
      const duelR = V && V.duel && ['cq', 'crev', 'tq', 'trev', 'res'].includes(V.st) ? V.duel.r : -1;
      const showVal = val && own && own[i] >= 0 && (val[i] > 200 || Z.k >= 2.2) && !isCastle && room > 18 && i !== duelR;
      if (showVal) {
        v.textContent = val[i];
        v.setAttribute('y', (r.ly + (hide ? 0 : 11 * u)).toFixed(1));
        v.style.display = '';
      } else v.style.display = 'none';
    });
    for (const k in castleEls) { const c = castleEls[k]; c.g.setAttribute('transform', `translate(${c.x} ${c.y}) scale(${(u * 1).toFixed(4)})`); }
    L.top.querySelectorAll('[data-sc]').forEach((g) => g.setAttribute('transform', `translate(${g.dataset.x} ${g.dataset.y}) scale(${u.toFixed(4)}) translate(0 ${g.dataset.oy || 0})`));
  }
  function zoomAt(vx, vy, k1) {
    const wx = (vx - Z.tx) / Z.k, wy = (vy - Z.ty) / Z.k;
    Z.k = Math.max(1, Math.min(7, k1));
    Z.tx = vx - wx * Z.k; Z.ty = vy - wy * Z.k;
    applyZoom();
  }
  let ztw = 0;
  function zoomTo(k, tx, ty, ms) {
    cancelAnimationFrame(ztw);
    const k0 = Z.k, x0 = Z.tx, y0 = Z.ty, t0 = performance.now();
    const step = (now) => {
      const p = Math.max(0, Math.min(1, (now - t0) / (ms || 380))), e = 1 - Math.pow(1 - p, 3);
      Z.k = k0 + (k - k0) * e; Z.tx = x0 + (tx - x0) * e; Z.ty = y0 + (ty - y0) * e;
      applyZoom();
      if (p < 1) ztw = requestAnimationFrame(step);
    };
    ztw = requestAnimationFrame(step);
  }
  function zoomReset(ms) { Z.user = false; Z.auto = false; zoomTo(1, 0, 0, ms); }
  function focusBox(x0, y0, x1, y1) {
    const W = MD.vb[2], H = MD.vb[3];
    const pad = 40;
    const k = Math.max(1, Math.min(4, Math.min(W / (x1 - x0 + 2 * pad), H / (y1 - y0 + 2 * pad))));
    if (k < 1.25) return;
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    Z.auto = true;
    // célpozíció kiszámítása klampolással
    const save = { k: Z.k, tx: Z.tx, ty: Z.ty };
    Z.k = k; Z.tx = W / 2 - cx * k; Z.ty = H / 2 - cy * k; clampZ();
    const tgt = { k: Z.k, tx: Z.tx, ty: Z.ty };
    Object.assign(Z, save);
    zoomTo(tgt.k, tgt.tx, tgt.ty, 520);
  }
  $('zoom-reset').addEventListener('click', () => zoomReset());

  // mutató-események: koppintás, húzás, csípés
  const ptrs = new Map();
  let gest = null;
  function toVb(cx, cy) { const { s, ox, oy, rc } = vbScale(); return [(cx - rc.left - ox) / s, (cy - rc.top - oy) / s]; }
  let lastPtrType = 'mouse';
  svg.addEventListener('pointerdown', (e) => {
    ac(); lastPtrType = e.pointerType;
    try { svg.setPointerCapture(e.pointerId); } catch (err) {}
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, tgt: e.target });
    if (ptrs.size === 1) gest = { type: 'tap', k: Z.k, tx: Z.tx, ty: Z.ty, moved: false };
    else if (ptrs.size === 2) {
      const [a, b] = [...ptrs.values()];
      gest = { type: 'pinch', d0: Math.hypot(a.x - b.x, a.y - b.y) || 1, k0: Z.k, mid: toVb((a.x + b.x) / 2, (a.y + b.y) / 2), tx0: Z.tx, ty0: Z.ty, moved: true };
    }
  });
  svg.addEventListener('pointermove', (e) => {
    const p = ptrs.get(e.pointerId); if (!p || !gest) return;
    p.x = e.clientX; p.y = e.clientY;
    if (gest.type === 'pinch' && ptrs.size >= 2) {
      const [a, b] = [...ptrs.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const mid = toVb((a.x + b.x) / 2, (a.y + b.y) / 2);
      const k1 = Math.max(1, Math.min(7, gest.k0 * d / gest.d0));
      const wx = (gest.mid[0] - gest.tx0) / gest.k0, wy = (gest.mid[1] - gest.ty0) / gest.k0;
      Z.k = k1; Z.tx = mid[0] - wx * k1; Z.ty = mid[1] - wy * k1; Z.user = true;
      applyZoom();
    } else if (ptrs.size === 1) {
      const dx = p.x - p.x0, dy = p.y - p.y0;
      if (!gest.moved && Math.hypot(dx, dy) > 8) { gest.moved = true; gest.type = 'pan'; svg.classList.add('panning'); }
      if (gest.type === 'pan') {
        const { s } = vbScale();
        Z.tx = gest.tx + dx / s; Z.ty = gest.ty + dy / s; Z.user = true;
        applyZoom();
      }
    }
  });
  function ptrEnd(e) {
    const p = ptrs.get(e.pointerId); if (!p) return;
    ptrs.delete(e.pointerId);
    if (gest && gest.type === 'tap' && !gest.moved && e.type === 'pointerup') {
      const rg = p.tgt && p.tgt.closest ? p.tgt.closest('.rg') : null;
      if (rg) onRegionTap(+rg.dataset.i);
    }
    if (ptrs.size === 0) { gest = null; svg.classList.remove('panning'); }
    else if (ptrs.size === 1) { const q = [...ptrs.values()][0]; q.x0 = q.x; q.y0 = q.y; gest = { type: 'pan', tx: Z.tx, ty: Z.ty, moved: true }; }
  }
  svg.addEventListener('pointerup', ptrEnd);
  svg.addEventListener('pointercancel', ptrEnd);
  svg.addEventListener('wheel', (e) => {
    e.preventDefault();
    const [vx, vy] = toVb(e.clientX, e.clientY);
    Z.user = true;
    zoomAt(vx, vy, Z.k * Math.exp(-e.deltaY * 0.0022));
  }, { passive: false });
  svg.addEventListener('dblclick', (e) => { if (lastPtrType !== 'mouse') return; const [vx, vy] = toVb(e.clientX, e.clientY); Z.user = true; zoomAt(vx, vy, Z.k < 2.5 ? Z.k * 2 : 1); });
  window.addEventListener('resize', () => applyZoom());
  if (window.ResizeObserver) new ResizeObserver(() => applyZoom()).observe($('mapwrap'));

  // --- tulajdonosok, várak, kijelölés ---
  const animating = new Set();
  function paintOwners() {
    if (!V) return;
    for (let i = 0; i < regEls.length; i++) {
      if (animating.has(i)) continue;
      const o = V.own[i];
      const c = 'rg ' + (o < 0 ? 'free' : 'o' + o) + (selSet && selSet.has(i) ? ' can' : '');
      if (regEls[i].getAttribute('class') !== c) regEls[i].setAttribute('class', c);
    }
  }
  function castleShape(p, tw) {
    // saját rajz: zömök őrtorony, fölötte a tornyok jelzői
    let h = `<g class="castle"><circle r="15" fill="rgba(10,12,16,.55)"/>`;
    h += `<path class="body" d="M-9 9V-3h-2.2v-5.5h4v2.8h2.6v-2.8h3.2v2.8h2.6v-2.8h4V-3H9V9z" fill="${PCOL[p]}"/>`;
    h += `<path d="M-2.4 9V4a2.4 2.4 0 0 1 4.8 0v5z" fill="#111"/>`;
    for (let i = 0; i < 3; i++) h += `<rect class="pip${i >= tw ? ' gone' : ''}" data-k="${i}" x="${-10.5 + i * 7.5}" y="-18.5" width="6" height="7" rx="1.2" fill="#E8B04B"/>`;
    return h + '</g>';
  }
  function paintCastles() {
    if (!V) return;
    const want = {};
    V.ps.forEach((p, i) => { if (!p.out && p.ca >= 0) want[p.ca] = { p: i, tw: p.tw }; });
    for (const k in castleEls) if (!want[k] || castleEls[k].p !== want[k].p) { castleEls[k].g.remove(); delete castleEls[k]; }
    for (const k in want) {
      const r = MD.regions[k];
      let c = castleEls[k];
      if (!c) {
        const g = el('g', {}, L.ico);
        c = castleEls[k] = { g, x: r.lx, y: r.ly, p: want[k].p, tw: -1 };
      }
      if (c.tw !== want[k].tw) { c.g.innerHTML = castleShape(want[k].p, want[k].tw); c.tw = want[k].tw; }
    }
  }
  let selSet = null, selR = -1;
  function paintSel() {
    L.top.querySelectorAll('.glowg').forEach((x) => x.remove());
    const g = el('g', { class: 'glowg' }, L.top);
    world.classList.toggle('selmode', !!selSet);
    if (selSet) for (const i of selSet) el('path', { d: MD.regions[i].d, class: 'glow' + (i === selR ? ' pick' : '') }, g);
    if (V && V.duel && (V.st === 'cq' || V.st === 'crev' || V.st === 'tq' || V.st === 'trev' || V.st === 'res') && V.duel.r >= 0) {
      el('path', { d: MD.regions[V.duel.r].d, class: 'glow tgt' }, g);
      const r = MD.regions[V.duel.r];
      const sw = el('g', { class: 'swords', 'data-sc': 1, 'data-x': r.lx, 'data-y': r.ly, 'data-oy': castleEls[V.duel.r] ? -36 : 0 }, g);
      sw.innerHTML = `<circle r="13" fill="rgba(10,12,16,.75)" stroke="${PCOL[V.duel.a]}" stroke-width="2.2"/><path d="M-6 -6l12 12M6 -6l-12 12M-7 3l4 4M7 3l-4 4" stroke="#FDE68A" stroke-width="2.4" stroke-linecap="round"/>`;
    }
    paintOwners();
    updateLabels();
  }

  // --- animációk ---
  let swN = 0;
  function sweep(r, p, from) {
    const R = MD.regions[r];
    const id = 'sw' + (++swN);
    const cp = el('clipPath', { id, class: 'dyn' }, $('defs'));
    el('path', { d: R.d }, cp);
    const g = el('g', { 'clip-path': `url(#${id})` }, L.fx);
    let sx = R.lx, sy = R.ly;
    if (from != null && from >= 0) { const F = MD.regions[from]; sx = (F.lx + R.lx * 2) / 3; sy = (F.ly + R.ly * 2) / 3; }
    const bb = R.bb;
    const maxR = Math.max(Math.hypot(bb[0] - sx, bb[1] - sy), Math.hypot(bb[2] - sx, bb[1] - sy), Math.hypot(bb[0] - sx, bb[3] - sy), Math.hypot(bb[2] - sx, bb[3] - sy)) + 2;
    const c = el('circle', { cx: sx, cy: sy, r: 0, fill: PCOL[p], opacity: 0.95 }, g);
    const ring = el('circle', { cx: sx, cy: sy, r: 0, fill: 'none', stroke: '#fff', 'stroke-width': 2, 'vector-effect': 'non-scaling-stroke', opacity: 0.8 }, g);
    animating.add(r);
    const t0 = performance.now(), dur = 700;
    return new Promise((res) => {
      const step = (now) => {
        const q = Math.max(0, Math.min(1, (now - t0) / dur)), e = 1 - Math.pow(1 - q, 2.4);
        c.setAttribute('r', (maxR * e).toFixed(1));
        ring.setAttribute('r', (maxR * e).toFixed(1)); ring.setAttribute('opacity', (0.8 * (1 - q)).toFixed(2));
        if (q < 1) requestAnimationFrame(step);
        else {
          animating.delete(r);
          paintOwners();
          setTimeout(() => { g.remove(); cp.remove(); }, 30);
          res();
        }
      };
      requestAnimationFrame(step);
    });
  }
  function floatText(r, txt, color, dy) {
    const R = MD.regions[r];
    const { s } = vbScale(); const u = 1 / (s * Z.k);
    const g = el('g', { transform: `translate(${R.lx} ${R.ly + (dy || -6) * u}) scale(${u.toFixed(4)})` }, L.fx);
    const t = el('text', { class: 'fxtext floatup', 'font-size': 15, fill: color || '#FDE68A', 'stroke-width': 3.5 }, g);
    t.textContent = txt;
    setTimeout(() => g.remove(), 1600);
  }
  function towerFall(r) {
    const c = castleEls[r]; if (!c) return;
    const pips = c.g.querySelectorAll('.pip:not(.gone)');
    const pip = pips[pips.length - 1];
    if (!pip) return;
    const cl = pip.cloneNode(true);
    cl.classList.add('falling');
    pip.parentNode.appendChild(cl);
    pip.classList.add('gone');
    setTimeout(() => cl.remove(), 1000);
    // rázkódás
    const t0 = performance.now();
    const shake = (now) => { const q = (now - t0) / 380; if (q >= 1) { c.g.setAttribute('transform', c.g.getAttribute('transform').replace(/ rotate\([^)]*\)/, '')); return; }
      const tr = c.g.getAttribute('transform').replace(/ rotate\([^)]*\)/, '');
      c.g.setAttribute('transform', tr + ` rotate(${(Math.sin(q * 30) * 8 * (1 - q)).toFixed(1)})`); requestAnimationFrame(shake); };
    requestAnimationFrame(shake);
  }
  function playEvents(evs, prevV) {
    let annex = 0;
    for (const e of evs) {
      if (e.t === 'take') {
        if (!regEls[e.r]) continue;
        const delay = e.how === 'annex' ? 120 + 70 * annex++ : 0;
        let from = -1;
        if (e.how === 'attack' || e.how === 'castle') from = MD.regions[e.r].adj.find((x) => prevV && prevV.own[x] === e.p);
        else from = MD.regions[e.r].adj.find((x) => V.own[x] === e.p && x !== e.r);
        // amíg a söprés el nem indul, a régi szín marad
        animating.add(e.r);
        setTimeout(() => { sweep(e.r, e.p, from); if (e.how !== 'annex') floatText(e.r, '+' + e.val, PCOLL[e.p]); }, delay);
        if (!annex || annex === 1) SND.take();
      } else if (e.t === 'tower') { towerFall(e.r); SND.tower(); }
      else if (e.t === 'defend') { floatText(e.r, '+' + e.pts + ' védve', PCOLL[e.p]); }
      else if (e.t === 'out') { toast(`${V.ps[e.p].n} vára elesett — kiesett!`, 'bad'); }
      else if (e.t === 'bround' && V.st !== 'end') { /* a fejléc mutatja */ }
    }
  }

  // =====================================================================
  //  Házigazda (egyjátékos módban helyben, online a házigazda telefonján)
  // =====================================================================
  function Host(G, o) {
    this.G = G; this.Q = o.Q; this.pubFn = o.pub; this.saveFn = o.save; this.T = []; this.plan = {}; this.planQ = -1; this.paused = false;
  }
  Host.prototype = {
    isAuto(p) { const pl = this.G.players[p]; return pl.kind === 'bot' || pl.auto; },
    lvlOf(p) { const pl = this.G.players[p]; return pl.kind === 'bot' ? pl.lvl : 1; },
    clear() { this.T.forEach(clearTimeout); this.T = []; },
    later(ms, fn) { this.T.push(setTimeout(fn, Math.max(0, ms))); },
    start() { this.after(); },
    after() {
      const G = this.G;
      const ev = G.ev.splice(0);
      if (ev.length) { G.eseq++; G.lastEv = ev; }
      if (this.saveFn) { G.el = Date.now() - G.t0; this.saveFn(G); }
      this.pubFn(E.view(G, Date.now()));
      this.schedule();
    },
    schedule() {
      this.clear();
      const G = this.G;
      if (G.ended || this.paused) return;
      const now = Date.now();
      if (G.st === 'tq' || G.st === 'cq') {
        if (this.planQ !== G.qn) { this.planQ = G.qn; this.plan = {}; }
        const st = G.st, qn = G.qn;
        for (const p of G.who) {
          if (!this.isAuto(p) || G.ans[p]) continue;
          if (!this.plan[p]) this.plan[p] = st === 'tq' ? E.Bot.tip(G.q, this.lvlOf(p)) : E.Bot.choice(G.q, this.lvlOf(p));
          const pl = this.plan[p];
          this.later(G.t0 + pl.t - now, () => {
            if (G.qn !== qn || G.st !== st || G.ans[p]) return;
            if (E.act(G, p, { t: 'ans', v: pl.v }, Date.now(), this.Q)) this.after();
          });
        }
        if (E.allIn(G)) { this.later(950, () => this.advance()); return; }
      }
      if ((G.st === 'pick' || G.st === 'atk') && this.isAuto(G.cur)) {
        const seq = G.seq;
        this.later(900 + Math.random() * 900, () => {
          if (G.seq !== seq) return;
          const r = G.st === 'pick' ? E.Bot.pick(G, G.cur) : E.Bot.target(G, G.cur);
          if (r >= 0 && E.act(G, G.cur, { t: 'pick', r }, Date.now(), this.Q)) this.after();
          else this.advance();
        });
      }
      if (G.dur > 0) this.later(G.t0 + G.dur - now, () => this.advance());
    },
    advance() { if (this.paused || this.G.ended) return; E.next(this.G, Date.now(), this.Q); this.after(); },
    act(p, a) { if (this.paused) return false; if (E.act(this.G, p, a, Date.now(), this.Q)) { this.after(); return true; } return false; },
    pause() { if (this.paused) return; this.paused = true; this.pausedAt = Date.now(); this.clear(); },
    resume() { if (!this.paused) return; this.G.t0 += Date.now() - this.pausedAt; this.paused = false; this.after(); },
    stop() { this.paused = true; this.clear(); },
  };

  // =====================================================================
  //  Kliens: megjelenítés a nyilvános nézetből
  // =====================================================================
  let V = null, prevV = null, me = 0, mode = null; // mode: 'solo' | 'online'
  let deadline = 0, lastEseq = -1, lastGid = null;
  let H = null;                // Host (egyjátékos módban mindig, online csak a házigazdánál)
  let R = null;                // online szoba
  let myAns = { qn: -1, v: null };
  let buf = '';
  let cardKey = '';
  let lastTick = -1;

  function stepKey(v) { return [v.gid, v.st, v.qn, v.cur, v.tgt, v.round, v.bRound, v.bi, v.st === 'pick' && v.picks ? v.picks.done + '/' + v.pq.length : ''].join('|'); }

  function show(v) {
    if (!v || v.v !== 1) return;
    const first = !V || v.gid !== lastGid;
    prevV = first ? null : V;
    V = v;
    if (first) { lastGid = v.gid; lastEseq = v.eseq; myAns = { qn: -1, v: null }; buf = ''; cardKey = ''; animating.clear(); L.fx.innerHTML = ''; }
    buildMap(v.map);
    deadline = performance.now() + (v.rem || 0);
    if (mode === 'online' && R) {
      const s = v.ps.findIndex((p) => p.pid && p.pid === R.me);
      me = s;
    }
    const newEv = !first && v.eseq > lastEseq;
    lastEseq = v.eseq;
    // kijelölés
    const myTurn = (v.st === 'pick' || v.st === 'atk') && v.cur === me && me >= 0;
    const key = stepKey(v);
    const stepChanged = key !== cardKey;
    if (stepChanged) { selR = -1; }
    selSet = myTurn ? new Set(v.legal || []) : null;
    if (newEv) playEvents(v.ev || [], prevV);
    paintOwners();
    paintCastles();
    paintSel();
    renderBar(v);
    renderHead(v);
    if (stepChanged) { cardKey = key; buildCard(v); onStepChange(v, myTurn); }
    else updateCard(v);
    if (v.st === 'end') showEnd(v);
    else if (!$('ov-end').hidden) $('ov-end').hidden = true;
  }
  function onStepChange(v, myTurn) {
    if (v.st === 'tq' || v.st === 'cq') SND.q();
    if (myTurn && MK === 'us' && !Z.user) {
      const L2 = v.legal || [];
      if (L2.length) {
        let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
        for (const i of L2) { const b = MD.regions[i].bb; x0 = Math.min(x0, b[0]); y0 = Math.min(y0, b[1]); x1 = Math.max(x1, b[2]); y1 = Math.max(y1, b[3]); }
        // a saját területek is látszódjanak
        focusBox(x0, y0, x1, y1);
      }
    } else if (Z.auto && !Z.user) zoomReset(450);
    if (myTurn) { SND.tap(); }
  }

  function renderBar(v) {
    const bar = $('pbar');
    if (bar.children.length !== v.ps.length) {
      bar.innerHTML = v.ps.map((p, i) => `<div class="pc" style="--pc:${PCOL[i]}"><span class="dot" hidden></span>
        <div class="pc-top"><span class="pc-nm"></span></div>
        <div class="pc-mid"><span class="pc-sc">0</span><span class="pc-tw"><i></i><i></i><i></i></span></div>
        <div class="pc-sub"></div></div>`).join('');
    }
    v.ps.forEach((p, i) => {
      const c = bar.children[i];
      const cur = (v.st === 'pick' || v.st === 'atk') && v.cur === i;
      const inDuel = v.duel && (v.st === 'cq' || v.st === 'crev' || v.st === 'tq' || v.st === 'trev') && (v.duel.a === i || v.duel.d === i);
      c.classList.toggle('cur', cur || !!inDuel);
      c.classList.toggle('out', p.out);
      const nm = esc(p.n) + (i === me && p.n !== 'Te' ? ' <span class="me">(te)</span>' : '');
      const bot = p.k === 'b' ? '<svg class="pc-bot" viewBox="0 0 16 16" fill="currentColor"><rect x="3" y="5" width="10" height="8" rx="2.5"/><rect x="7.2" y="1.5" width="1.6" height="3.5"/><circle cx="6" cy="9" r="1.2" fill="#1A1A21"/><circle cx="10" cy="9" r="1.2" fill="#1A1A21"/></svg>' : '';
      const top = c.querySelector('.pc-top');
      const tag = p.auto ? '<span class="pc-tag">gép</span>' : p.off ? '<span class="pc-tag off">offline</span>' : '';
      const th = `<span class="pc-nm">${nm}</span>${tag || bot}`;
      if (top.innerHTML !== th) top.innerHTML = th;
      const sc = c.querySelector('.pc-sc');
      if (sc.textContent !== String(p.sc)) {
        const old = +sc.textContent;
        sc.textContent = p.sc;
        if (prevV && p.sc !== old) { sc.classList.remove('bump'); void sc.offsetWidth; sc.classList.add('bump'); }
      }
      c.querySelectorAll('.pc-tw i').forEach((t, k) => t.classList.toggle('gone', k >= p.tw));
      let sub = p.reg + ' terület';
      if (p.def) sub += ' · ' + p.def + ' véd.';
      if (p.off && !p.auto) sub = '<span class="auto">nem elérhető</span>';
      if (p.auto) sub = '<span class="auto">(gép játszik helyette)</span>';
      const se = c.querySelector('.pc-sub');
      if (se.innerHTML !== sub) se.innerHTML = sub;
      const dot = c.querySelector('.dot');
      const wi = (v.st === 'tq' || v.st === 'cq') ? v.who.indexOf(i) : -1;
      dot.hidden = wi < 0;
      if (wi >= 0) dot.classList.toggle('did', !!v.ansd[wi]);
    });
  }
  function renderHead(v) {
    let t = 'Térképharc', s = mapName(v);
    if (v.phase === 'expand' || v.st === 'intro') { t = 'Terjeszkedés'; s = v.st === 'intro' ? mapName(v) + ' · várak kijelölve' : (v.final ? 'Utolsó tippkör' : `${v.round}/${v.rounds}. kör`) + ' · ' + mapName(v); }
    if (v.st === 'phase') { t = 'Csata'; s = 'Indul a csata!'; }
    else if (v.phase === 'battle') { t = 'Csata'; s = `${v.bRound}/${v.bRounds}. kör · ${Math.min(v.bi + 1, v.order.length)}/${v.order.length}. támadás`; }
    if (v.st === 'end') { t = 'Vége'; s = 'Végeredmény'; }
    $('phase-t').textContent = t; $('phase-s').textContent = s;
  }
  const pn = (i) => `<b style="color:${PCOLL[i]}">${esc(V.ps[i].n)}</b>`;
  const rn = (r) => esc(MD.regions[r].n);
  const dot = (i) => `<span class="pdot" style="background:${PCOL[i]}"></span>`;
  function catChip(q) { const c = $('cat-chip'); c.className = 'chip cat-' + (q.cat || 'alt'); c.textContent = CAT[q.cat] || 'Kérdés'; }
  function phChip(t) { const c = $('cat-chip'); c.className = 'chip ph'; c.textContent = t; }
  function duelLine(v) {
    const d = v.duel;
    return `<div class="duel"><span class="side">${dot(d.a)}<span>${esc(v.ps[d.a].n)}</span></span><svg class="sw" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M5 5l14 14M19 5L5 19M4 14l6 6M20 14l-6 6"/></svg><span class="side"><span>${esc(v.ps[d.d].n)}</span>${dot(d.d)}</span></div>`;
  }

  function buildCard(v) {
    const body = $('card-body');
    const who = $('card-who');
    $('timer').hidden = !(v.dur > 0 && ['tq', 'cq', 'pick', 'atk'].includes(v.st));
    const inQ = v.who.indexOf(me) >= 0;
    if (v.st === 'intro') {
      phChip('Kezdés'); who.innerHTML = '';
      const myc = me >= 0 ? `Te vagy a <b style="color:${PCOLL[me]}">${PNAME[me]}</b>. ` : '';
      body.innerHTML = `<div class="info"><div class="big1">A várak kijelölve</div><p class="small">${myc}Mindenki egy várral indul (3 torony). Tippelj pontosan, hogy minél több területet választhass!</p></div>`;
    } else if (v.st === 'tq') {
      catChip(v.q);
      who.innerHTML = v.phase === 'battle' ? 'Döntő tipp — a közelebbi nyer' : (v.final ? 'Utolsó tippkör' : 'Tipp — a legközelebbi választ');
      let h = '';
      if (v.phase === 'battle' && v.duel) h += duelLine(v);
      h += `<div class="qtext">${esc(v.q.text)}</div>`;
      if (inQ) {
        h += `<div class="tipdisp" id="tipdisp"></div><div class="keys" id="keys">
          ${['1', '2', '3', '⌫', '4', '5', '6', '±', '7', '8', '9', ','].map((k) => `<button class="key${/\d/.test(k) ? '' : ' fn'}" data-k="${k}">${k}</button>`).join('')}
          <button class="key z" data-k="0">0</button><button class="key ok" data-k="ok">Kész</button></div>`;
      } else {
        h += `<div class="spect">Nézőként követed a döntő tippet</div><div class="tipdisp"><span class="ph">várakozás…</span></div>`;
      }
      h += `<div class="wait-line" id="wait-line"></div>`;
      body.innerHTML = h;
      if (inQ) { $('keys').addEventListener('click', onKey); }
      updateTipDisp(v);
    } else if (v.st === 'trev') {
      catChip(v.q);
      who.innerHTML = v.phase === 'battle' ? 'Döntő tipp eredménye' : 'Eredmény';
      const u = v.q.unit ? ' ' + esc(v.q.unit) : '';
      let h = `<div class="qtext" style="font-size:14px;color:#A1A1AA;margin-bottom:6px">${esc(v.q.text)}</div>`;
      h += `<div class="reveal-v"><small>Helyes válasz</small><b>${fmtN(v.q.v)}${u}</b></div><div class="rank">`;
      v.rank.forEach((x, i) => {
        const tag = v.phase === 'battle' ? (x.win ? '<span class="pk">nyert</span>' : '<span class="pk zero">–</span>')
          : `<span class="pk${x.picks ? '' : ' zero'}">${x.picks ? '+' + x.picks + ' terület' : '0'}</span>`;
        h += `<div class="rrow${x.p === me ? ' me' : ''}"><span class="pos" style="background:${PCOL[x.p]}">${i + 1}</span><span class="nm">${esc(v.ps[x.p].n)}</span>
          <span class="v">${x.v == null ? '–' : fmtN(x.v)}</span><span class="d">${x.v == null ? 'nem tippelt' : (x.d === 0 ? 'telitalálat' : '±' + fmtN(x.d)) + ' · ' + (x.t / 1000).toFixed(1) + ' mp'}</span>${tag}</div>`;
      });
      body.innerHTML = h + '</div>';
      const mine = v.rank.find((x) => x.p === me);
      if (mine) { if (v.rank[0].p === me) SND.ok(); else if (mine.v == null || (v.phase === 'expand' && !mine.picks)) SND.bad(); }
    } else if (v.st === 'pick' || v.st === 'atk') {
      phChip(v.st === 'pick' ? 'Terjeszkedés' : 'Támadás');
      const cur = v.cur;
      if (cur === me) {
        who.innerHTML = v.st === 'pick' ? `Még <b>${v.picks ? v.picks.n : 1}</b> terület` : 'Te támadsz';
        const t = v.st === 'pick' ? 'Válassz egy szabad területet!' : 'Válaszd ki, kit támadsz!';
        const sm = v.st === 'pick' ? 'A világító területek közül választhatsz (a sajátoddal szomszédosak, ha van ilyen).' : 'Csak a saját területeddel szomszédos ellenséges terület támadható. Várnál minden ledöntött torony után folytatódik az ostrom, amíg a védő meg nem véd.';
        body.innerHTML = `<div class="info"><div class="big1">${t}</div><p class="small">${sm}</p><div class="rname" id="rname">&nbsp;</div><button class="btn-go" id="go-btn" disabled>${v.st === 'pick' ? 'Elfoglalom' : 'Megtámadom'}</button></div>`;
        $('go-btn').addEventListener('click', () => { if (selR >= 0) sendPick(selR); });
      } else {
        who.innerHTML = '';
        const more = v.st === 'pick' && v.pq && v.pq.length > 1 ? `<p class="small">Utána: ${v.pq.slice(1).map((x) => pn(x.p) + ' (' + x.n + ')').join(', ')}</p>` : '';
        body.innerHTML = `<div class="info"><div class="big1">${pn(cur)} ${v.st === 'pick' ? 'területet választ' : 'támadni készül'}</div>
          <p class="small">${v.st === 'pick' ? (v.picks ? `Még ${v.picks.n} terület választható.` : '') : 'Ha téged támad, te is felelsz a kérdésre — védd meg a területed!'}</p>${more}</div>`;
      }
    } else if (v.st === 'phase') {
      phChip('Csata'); who.innerHTML = '';
      body.innerHTML = `<div class="info"><div class="res-ico">⚔️</div><div class="big1">Betelt a térkép — kezdődik a csata!</div><p class="small">${v.bRounds} körön át mindenki sorra támad egy szomszédos ellenséges területet. A támadó és a védő ugyanarra a kérdésre felel. Várostromnál minden ledöntött torony után jön a következő kérdés, amíg a védő meg nem véd.</p></div>`;
    } else if (v.st === 'cq' || v.st === 'crev') {
      catChip(v.q);
      const d = v.duel;
      who.innerHTML = `${rn(d.r)}${d.castle ? (d.n > 1 ? ` (vár, ${d.n}. roham)` : ' (vár)') : ''}`;
      const rev = v.st === 'crev';
      let h = duelLine(v) + `<div class="qtext">${esc(v.q.text)}</div>`;
      if (!inQ && !rev) h += `<div class="spect">Nézőként követed a párbajt</div>`;
      h += '<div class="answers" id="answers">' + v.q.a.map((a, i) => `<button class="ans" data-i="${i}">${esc(a)}<span class="who"></span></button>`).join('') + '</div>';
      h += `<div class="wait-line" id="wait-line"></div>`;
      body.innerHTML = h;
      $('answers').addEventListener('click', (e) => { const b = e.target.closest('.ans'); if (b) onChoice(+b.dataset.i); });
      updateChoice(v);
      if (rev && inQ) { const ok = v.ans[me] === v.q.c; ok ? SND.ok() : SND.bad(); }
    } else if (v.st === 'res') {
      phChip('Eredmény');
      const r = v.res, d = v.duel;
      who.innerHTML = rn(r.r);
      let ico = '🤝', t = '', sm = '';
      const marks = d ? `<p class="small">${pn(d.a)} ${mark(d.aOk)} &nbsp;·&nbsp; ${pn(d.d)} ${mark(d.dOk)}${d.tb != null && d.aOk && d.dOk ? ' &nbsp;·&nbsp; döntő tipp: ' + (d.tb >= 0 ? pn(d.tb) : 'senki') : ''}</p>` : '';
      if (r.kind === 'take') { ico = '🚩'; t = r.a === me ? `Elfoglaltad: ${rn(r.r)}` : `${pn(r.a)} elfoglalta: ${rn(r.r)}`; sm = 'A terület értéke +100 pont.'; }
      else if (r.kind === 'tower') { ico = '🏰'; t = `Ledőlt egy torony!`; sm = (r.d === me ? `A váradnak ${v.ps[r.d].tw} tornya maradt.` : `${pn(r.d)} várának ${v.ps[r.d].tw} tornya maradt.`) + (r.cont ? ' <b>Az ostrom folytatódik – jön a következő kérdés!</b>' : ''); }
      else if (r.kind === 'castle') { ico = '👑'; t = r.a === me ? `Bevetted ${pn(r.d)} várát!` : r.d === me ? `${pn(r.a)} bevette a váradat!` : `${pn(r.a)} bevette ${pn(r.d)} várát!`; sm = 'A vesztes összes területe a hódítóé, ő kiesett.'; }
      else if (r.kind === 'defend') { ico = '🛡️'; t = r.d === me ? `Megvédted: ${rn(r.r)}` : `${pn(r.d)} megvédte: ${rn(r.r)}`; sm = '+100 védekezési pont.'; }
      else { ico = '🤷'; t = 'Egyikük sem talált'; sm = 'A terület gazdája nem változik.'; }
      body.innerHTML = `<div class="info"><div class="res-ico">${ico}</div><div class="big1">${t}</div><p class="small">${sm}</p>${marks}</div>`;
      if (d && (d.a === me || d.d === me)) { (r.win === me) ? SND.ok() : (r.win >= 0 ? SND.bad() : 0); }
    } else if (v.st === 'end') {
      phChip('Vége'); who.innerHTML = '';
      body.innerHTML = `<div class="info"><div class="big1">Vége a játéknak</div><button class="btn-go" id="end-open">Eredmények</button></div>`;
      $('end-open').addEventListener('click', () => { $('ov-end').hidden = false; });
    }
  }
  const mark = (ok) => ok == null ? '<span class="res-mark q">?</span>' : ok ? '<span class="res-mark y">✓</span>' : '<span class="res-mark n">✗</span>';
  function waitLine(v) {
    const w = $('wait-line'); if (!w) return;
    const left = v.who.filter((p, k) => !v.ansd[k]);
    if (!left.length) { w.textContent = 'Mindenki válaszolt'; return; }
    const iAns = myAns.qn === v.qn || (v.who.indexOf(me) >= 0 && v.ansd[v.who.indexOf(me)]);
    w.innerHTML = (iAns ? 'Válasz elküldve · ' : '') + 'Várakozás: ' + left.map((p) => esc(v.ps[p].n)).join(', ');
  }
  function updateCard(v) {
    if (v.st === 'tq') { updateTipDisp(v); waitLine(v); }
    else if (v.st === 'cq' || v.st === 'crev') updateChoice(v);
    if ((v.st === 'pick' || v.st === 'atk') && v.cur === me) updatePickInfo();
  }

  // --- tipp ---
  function updateTipDisp(v) {
    const d = $('tipdisp'); if (!d) { waitLine(v); return; }
    const sent = myAns.qn === v.qn || (v.who.indexOf(me) >= 0 && v.ansd[v.who.indexOf(me)]);
    const u = v.q.unit ? `<span class="u">${esc(v.q.unit)}</span>` : '';
    const shown = sent && myAns.qn === v.qn ? fmtN(myAns.v) : buf.replace('-', '−');
    if (sent) d.innerHTML = myAns.qn === v.qn ? `${shown}${u}` : '<span class="ph">válasz elküldve</span>';
    else d.innerHTML = buf ? `${shown}<span class="caret"></span>${u}` : `<span class="ph">Írd be a tipped</span>${u}`;
    d.classList.toggle('sent', sent);
    const keys = $('keys');
    if (keys) keys.querySelectorAll('.key').forEach((k) => { k.disabled = sent || (k.dataset.k === 'ok' && !/\d/.test(buf)); });
    waitLine(v);
  }
  function onKey(e) {
    const b = e.target.closest('.key'); if (!b || b.disabled) return;
    keyIn(b.dataset.k);
  }
  function keyIn(k) {
    if (!V || V.st !== 'tq' || V.who.indexOf(me) < 0 || myAns.qn === V.qn) return;
    if (k === 'ok') return submitTip();
    if (k === '⌫') buf = buf.slice(0, -1);
    else if (k === '±') buf = buf.startsWith('-') ? buf.slice(1) : '-' + buf;
    else if (k === ',') { if (!buf.includes(',') && /\d$/.test(buf)) buf += ','; }
    else if (/\d/.test(k)) {
      const digits = buf.replace(/\D/g, '');
      if (buf.includes(',') && /,\d$/.test(buf)) return;
      if (digits.length >= 10) return;
      if (buf === '0' || buf === '-0') buf = buf.slice(0, -1);
      buf += k;
    }
    SND.tap();
    updateTipDisp(V);
  }
  function submitTip() {
    if (!V || V.st !== 'tq' || V.who.indexOf(me) < 0 || myAns.qn === V.qn) return;
    if (!/\d/.test(buf)) return;
    const v = parseFloat(buf.replace(',', '.'));
    if (!isFinite(v)) return;
    myAns = { qn: V.qn, v };
    send({ t: 'ans', v });
    buf = '';
    updateTipDisp(V);
  }
  document.addEventListener('keydown', (e) => {
    if (!V || document.querySelector('.overlay:not([hidden])')) return;
    if (V.st === 'tq') {
      if (/^\d$/.test(e.key)) keyIn(e.key);
      else if (e.key === 'Backspace') keyIn('⌫');
      else if (e.key === ',' || e.key === '.') keyIn(',');
      else if (e.key === '-') keyIn('±');
      else if (e.key === 'Enter') keyIn('ok');
    } else if (V.st === 'cq' && /^[1-4]$/.test(e.key)) onChoice(+e.key - 1);
    else if ((V.st === 'pick' || V.st === 'atk') && e.key === 'Enter' && selR >= 0) sendPick(selR);
  });

  // --- négyválaszos ---
  function onChoice(i) {
    if (!V || V.st !== 'cq' || V.who.indexOf(me) < 0) return;
    if (myAns.qn === V.qn || V.ansd[V.who.indexOf(me)]) return;
    myAns = { qn: V.qn, v: i };
    SND.tap();
    send({ t: 'ans', v: i });
    updateChoice(V);
  }
  function updateChoice(v) {
    const box = $('answers'); if (!box) return;
    const inQ = v.who.indexOf(me) >= 0;
    const sent = myAns.qn === v.qn || (inQ && v.ansd[v.who.indexOf(me)]);
    const rev = v.st === 'crev';
    box.querySelectorAll('.ans').forEach((b, i) => {
      b.disabled = rev || !inQ || sent;
      b.classList.toggle('mine', myAns.qn === v.qn && myAns.v === i && !rev);
      b.classList.toggle('dim', !rev && sent && myAns.v !== i);
      b.classList.toggle('ok', rev && v.q.c === i);
      const chosenBy = rev ? v.who.filter((p) => v.ans[p] === i) : [];
      b.classList.toggle('wrong', rev && v.q.c !== i && chosenBy.length > 0);
      b.querySelector('.who').innerHTML = chosenBy.map((p) => `<i style="background:${PCOL[p]}">${esc(v.ps[p].n.slice(0, 1).toUpperCase())}</i>`).join('');
    });
    const w = $('wait-line');
    if (rev && w) {
      const d = v.duel;
      w.innerHTML = `${pn(d.a)} ${mark(v.ans[d.a] === v.q.c && v.ans[d.a] != null)} · ${pn(d.d)} ${mark(v.ans[d.d] === v.q.c && v.ans[d.d] != null)}` +
        (v.who.some((p) => v.ans[p] == null) ? ' · <span style="color:#71717A">(aki nem felelt, az hibásnak számít)</span>' : '');
    } else waitLine(v);
  }

  // --- területválasztás ---
  function onRegionTap(i) {
    if (!V || !MD) return;
    const myTurn = (V.st === 'pick' || V.st === 'atk') && V.cur === me;
    if (myTurn && selSet && selSet.has(i)) {
      if (selR === i) { sendPick(i); return; }
      selR = i; SND.tap();
      paintSel(); updatePickInfo();
      return;
    }
    // információ
    const r = MD.regions[i], o = V.own[i];
    const own = o >= 0 ? V.ps[o].n : 'szabad';
    const cs = V.ps.findIndex((p) => !p.out && p.ca === i);
    hint(`${r.n} · ${own}${o >= 0 ? ' · ' + V.val[i] + ' pont' : ''}${cs >= 0 ? ' · vár (' + V.ps[cs].tw + ' torony)' : ''}`);
    if (myTurn) toast(V.st === 'pick' ? 'Ezt most nem választhatod' : 'Ezt most nem támadhatod', 'bad');
  }
  let hintT = 0;
  function hint(t) { const h = $('map-hint'); h.textContent = t; h.classList.add('show'); clearTimeout(hintT); hintT = setTimeout(() => h.classList.remove('show'), 1800); }
  function updatePickInfo() {
    const n = $('rname'), b = $('go-btn'); if (!n || !b) return;
    if (selR < 0) { n.innerHTML = '<span style="color:#71717A;font-size:15px;font-weight:600">Koppints egy világító területre</span>'; b.disabled = true; return; }
    const r = MD.regions[selR], o = V.own[selR];
    const cs = V.ps.findIndex((p) => !p.out && p.ca === selR);
    n.innerHTML = esc(r.n) + (o >= 0 ? `<span class="v">${pn(o)} · ${V.val[selR]}${cs >= 0 ? ' · vár' : ''}</span>` : '<span class="v">200</span>');
    b.disabled = false;
  }
  function sendPick(r) {
    if (!V || V.cur !== me) return;
    const b = $('go-btn'); if (b) b.disabled = true;
    send({ t: 'pick', r });
  }

  function send(a) {
    if (mode === 'solo' && H) { if (!H.act(0, a)) toast('Ezt most nem lehet', 'bad'); }
    else if (mode === 'online' && R) R.act(a);
  }

  // --- időzítő ---
  function timerLoop() {
    requestAnimationFrame(timerLoop);
    if (!V) return;
    const tm = $('timer');
    if (tm.hidden) return;
    const rem = Math.max(0, deadline - performance.now());
    const frac = V.dur ? rem / V.dur : 0;
    $('t-fg').style.strokeDashoffset = (119.4 * (1 - frac)).toFixed(1);
    const sec = Math.ceil(rem / 1000);
    const tn = $('t-num'); if (tn.textContent !== String(sec)) tn.textContent = sec;
    tm.classList.toggle('low', rem < 3500);
    const mine = (V.st === 'tq' || V.st === 'cq') ? V.who.indexOf(me) >= 0 && myAns.qn !== V.qn : (V.cur === me && (V.st === 'pick' || V.st === 'atk'));
    if (mine && sec <= 3 && sec > 0 && sec !== lastTick) { lastTick = sec; SND.tick(); }
    if (sec > 3) lastTick = -1;
  }
  requestAnimationFrame(timerLoop);

  // --- vége ---
  let endShownFor = null;
  function showEnd(v) {
    const key = v.gid;
    const fin = v.final;
    const w = fin[0];
    const iWon = w.p === me;
    $('end-title').textContent = iWon ? 'Győztél! 🏆' : `${v.ps[w.p].n} nyert`;
    $('end-sub').innerHTML = me >= 0 ? `Helyezésed: <b>${fin.findIndex((x) => x.p === me) + 1}.</b> · ${mapName(v)}` : mapName(v);
    $('end-table').innerHTML = fin.map((x, i) => `<div class="erow${i === 0 ? ' win' : ''}"><div class="h"><span class="pos">${i + 1}.</span>${dot(x.p)}<span class="nm">${esc(v.ps[x.p].n)}${x.p === me && v.ps[x.p].n !== 'Te' ? ' (te)' : ''}${x.out ? ' <small style="color:#71717A">· kiesett</small>' : ''}</span><span class="sc">${x.sc}</span></div>
      <div class="st"><div><b>${x.reg}</b><small>terület</small></div><div><b>${x.pct == null ? '–' : x.pct + '%'}</b><small>helyes (${x.chOk}/${x.chT})</small></div><div><b>${x.best}</b><small>legjobb sorozat</small></div><div><b>${x.tipW}</b><small>tipp-győzelem</small></div></div></div>`).join('');
    const host = mode === 'solo' || (R && R.isHost);
    $('again-btn').hidden = !host;
    $('again-btn').textContent = mode === 'online' ? 'Visszavágó' : 'Új játék';
    $('end-wait').hidden = host || mode !== 'online';
    $('end-leave').hidden = mode !== 'online';
    if (endShownFor !== key) {
      endShownFor = key;
      setTimeout(() => { if (V && V.st === 'end' && V.gid === key) { $('ov-end').hidden = false; if (iWon) SND.win(); } }, 1400);
      if (mode === 'solo') {
        store.del('solo');
        const st = store.get('stats', { g: 0, w: 0 });
        st.g++; if (iWon) st.w++;
        store.set('stats', st);
      }
    }
  }
  $('end-map').addEventListener('click', () => { $('ov-end').hidden = true; });
  $('again-btn').addEventListener('click', () => {
    $('ov-end').hidden = true;
    if (mode === 'solo') startSolo();
    else if (mode === 'online' && R && R.isHost) hostStart(lastCfg || R.cfg || oopts, true);
  });
  $('end-leave').addEventListener('click', () => leaveOnline());

  // =====================================================================
  //  Egyjátékos mód
  // =====================================================================
  const opts = Object.assign({ map: 'hu', lvl: 1, br: 4 }, store.get('opts', {}));
  function syncOpts() {
    document.querySelectorAll('[data-opt]').forEach((s) => s.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.v === String(opts[s.dataset.opt]))));
    const st = store.get('stats', { g: 0, w: 0 });
    $('best').textContent = st.g ? `Győzelmek: ${st.w} / ${st.g} játék` : '';
    $('continue-btn').hidden = !store.get('solo', null);
    syncSteps();
  }
  // körszám-léptető (3–10)
  function syncSteps() {
    document.querySelectorAll('.step').forEach((el) => {
      const o = el.dataset.step === 'o' ? oopts : opts;
      el.querySelector('b').textContent = o.br;
      el.querySelector('[data-d="-1"]').disabled = o.br <= 3;
      el.querySelector('[data-d="1"]').disabled = o.br >= 10;
    });
  }
  document.querySelectorAll('.step').forEach((el) => el.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const on = el.dataset.step === 'o', o = on ? oopts : opts;
    o.br = Math.max(3, Math.min(10, (o.br | 0) + (+b.dataset.d)));
    store.set(on ? 'oopts' : 'opts', o); syncSteps();
  }));
  document.querySelectorAll('[data-opt]').forEach((s) => s.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    opts[s.dataset.opt] = s.dataset.opt === 'lvl' ? +b.dataset.v : b.dataset.v;
    store.set('opts', opts); syncOpts();
  }));
  function newGid() { return Math.random().toString(36).slice(2, 8); }
  async function startSolo(saved) {
    await bankReady;
    stopAll();
    mode = 'solo'; me = 0;
    let G = saved;
    if (!G) {
      const names = E.shuffle(BOTN.slice(), Math.random);
      G = E.newGame({ map: mapOf(opts.map), bRounds: opts.br, players: [{ name: 'Te', kind: 'human' }, { name: names[0], kind: 'bot', lvl: opts.lvl }, { name: names[1], kind: 'bot', lvl: opts.lvl }] });
      G.gid = newGid();
      G.qs = opts.map === 'pol' ? 'pol' : '';
      G.t0 = Date.now();
    } else G.t0 = Date.now() - Math.min(G.el || 0, Math.max(0, G.dur - 4000));
    hideOverlays();
    V = null;
    const bank = await bankFor(G.qs);
    H = new Host(G, { Q: E.makeQ(bank), pub: (v) => { v.gid = G.gid; v.qs = G.qs || ''; show(v); }, save: (g) => store.set('solo', g) });
    H.start();
  }
  $('start-btn').addEventListener('click', () => { ac(); startSolo(); });
  $('continue-btn').addEventListener('click', () => { ac(); const g = store.get('solo', null); if (g) startSolo(g); });
  function stopAll() { if (H) H.stop(); H = null; }
  function hideOverlays() { ['ov-start', 'ov-menu', 'ov-end', 'ov-online', 'ov-rules'].forEach((id) => { $(id).hidden = true; }); }

  // --- menü ---
  let rulesBack = null;
  document.querySelectorAll('.rules-open').forEach((b) => b.addEventListener('click', () => {
    rulesBack = ['ov-start', 'ov-menu'].find((id) => !$(id).hidden) || null;
    if (rulesBack) $(rulesBack).hidden = true;
    $('ov-rules').hidden = false;
  }));
  $('rules-close').addEventListener('click', () => { $('ov-rules').hidden = true; if (rulesBack) $(rulesBack).hidden = false; });
  $('menu-btn').addEventListener('click', () => {
    if (!mode) { $('ov-start').hidden = false; return; }
    if (mode === 'solo' && H) H.pause();
    $('menu-table').innerHTML = V ? V.ps.map((p, i) => `<div class="srow">${dot(i)}<span class="nm">${esc(p.n)}${i === me && p.n !== 'Te' ? ' (te)' : ''}</span><span class="sc">${p.sc}</span></div>`).join('') : '';
    $('leave-btn').hidden = mode !== 'online';
    $('new-btn').hidden = mode === 'online';
    $('ov-menu').hidden = false;
  });
  $('resume-btn').addEventListener('click', () => { $('ov-menu').hidden = true; if (mode === 'solo' && H) H.resume(); });
  $('new-btn').addEventListener('click', () => { $('ov-menu').hidden = true; stopAll(); store.del('solo'); mode = null; syncOpts(); $('ov-start').hidden = false; });
  $('leave-btn').addEventListener('click', () => leaveOnline());

  // =====================================================================
  //  Online mód (házigazda-hiteles)
  // =====================================================================
  const oopts = Object.assign({ map: 'hu', fill: true, lvl: 1, br: 4 }, store.get('oopts', {}));
  let lastCfg = null;
  let offSince = {};
  function hostSave(G) { if (R) store.set('onl:' + R.code, G); }
  function hostLoad() { const G = R ? store.get('onl:' + R.code, null) : null; return G && G.v === 1 ? G : null; }
  function hostPub(G) {
    return (v) => {
      v.gid = G.gid; v.qs = G.qs || '';
      R.setState(v);
    };
  }
  function hostSendPriv(G) { G.players.forEach((p, i) => { if (p.pid) R.setPrivate(p.pid, { seat: i, gid: G.gid }); }); }
  async function hostStart(cfg, rematch) {
    await bankReady;
    lastCfg = cfg;
    stopAll();
    let seats;
    if (rematch && H0seats) seats = H0seats.map((s) => Object.assign({}, s));
    else {
      const hum = R.players.slice(0, 3).map((p) => ({ name: p.name, kind: 'human', pid: p.pid }));
      seats = hum.slice();
      const bn = E.shuffle(BOTN.slice(), Math.random);
      if (cfg.fill) while (seats.length < 3) seats.push({ name: bn[seats.length - hum.length], kind: 'bot', lvl: cfg.lvl == null ? 1 : cfg.lvl });
    }
    H0seats = seats;
    const bank = await bankFor(cfg.map === 'pol' ? 'pol' : '');
    const G = E.newGame({ map: mapOf(cfg.map), bRounds: cfg.br, players: seats });
    G.gid = newGid(); G.t0 = Date.now(); G.cfg = cfg; G.seats = seats; G.qs = cfg.map === 'pol' ? 'pol' : '';
    offSince = {};
    H = new Host(G, { Q: E.makeQ(bank), pub: hostPub(G), save: hostSave });
    hostSendPriv(G);
    H.start();
    hostPlayers(R.players);
  }
  let H0seats = null;
  async function hostResume(G) {
    const bank = await bankFor(G.qs);
    stopAll();
    G.t0 = Date.now() - Math.min(G.el || 0, Math.max(0, G.dur - 4000));
    lastCfg = G.cfg; H0seats = G.seats;
    offSince = {};
    H = new Host(G, { Q: E.makeQ(bank), pub: hostPub(G), save: hostSave });
    hostSendPriv(G);
    H.start();
    hostPlayers(R.players);
  }
  function hostAction(pid, a) {
    if (!H) return;
    const G = H.G;
    const seat = G.players.findIndex((p) => p.pid === pid);
    if (seat < 0) return;
    if (!a || (a.t !== 'ans' && a.t !== 'pick')) return;
    if (!H.act(seat, a)) R.setPrivate(pid, { seat, gid: G.gid, rej: Date.now() });
  }
  function hostPlayers(list) {
    if (!H) return;
    const G = H.G;
    let ch = false;
    G.players.forEach((s, i) => {
      if (s.kind !== 'human' || !s.pid) return;
      const p = list.find((x) => x.pid === s.pid);
      const on = !!(p && p.online);
      if (!on && !offSince[s.pid]) {
        offSince[s.pid] = Date.now(); s.off = true; ch = true;
        setTimeout(() => {
          if (!H || H.G !== G || !offSince[s.pid]) return;
          if (Date.now() - offSince[s.pid] >= AUTO_MS - 50 && !s.auto) { s.auto = true; H.after(); }
        }, AUTO_MS);
      }
      if (on && offSince[s.pid]) { delete offSince[s.pid]; s.off = false; s.auto = false; ch = true; }
      if (p && p.name && p.name !== s.name) { s.name = p.name; ch = true; }
    });
    if (ch) H.after();
  }

  function enterOnline() {
    mode = 'online'; V = null; me = -1;
    hideOverlays();
    $('card-body').innerHTML = '<div class="info"><div class="big1">Várakozás a házigazdára…</div></div>';
    phChip('Online'); $('card-who').textContent = '';
  }
  function attachRoom(room) {
    R = room;
    Online.autoBanner(room);
    room.on('start', (cfg) => {
      enterOnline();
      if (room.isHost && !H) {
        const g = hostLoad();
        if (g) hostResume(g); else hostStart(cfg || oopts);
      }
    });
    room.on('state', (st) => { if (mode !== 'online' || !st || st.v !== 1) return; show(st); });
    room.on('private', (d) => {
      if (!d || mode !== 'online') return;
      if (typeof d.seat === 'number' && V && V.gid === d.gid) me = d.seat;
      if (d.rej && Date.now() - d.rej < 4000) toast('Ezt most nem lehet', 'bad');
    });
    if (room.isHost) {
      room.on('action', (pid, a) => hostAction(pid, a));
      room.on('players', (list) => { hostPlayers(list); renderLobbyOpts(); });
    }
    room.on('closed', () => { if (!room.isHost) closedByHost(); });
    room.on('kicked', (why) => { if (mode === 'online' && why === 'removed') closedByHost('A házigazda eltávolított a szobából.'); });
    if (room.isHost && room.started) {
      enterOnline();
      Promise.resolve(room._kready).then(async () => {
        await bankReady;
        if (R !== room || H) return;
        const g = hostLoad();
        if (g) hostResume(g); else hostStart(room.cfg || oopts);
      });
      return;
    }
    parkOpts();
    Online.lobby($('onl-box'), room, {
      min: 2, title: 'Térképharc — szoba', accent: '#E8B04B', onText: '#2A1A02',
      onStart: (r) => { store.set('oopts', oopts); r.startGame(Object.assign({}, oopts)); },
      onLeave: () => { R = null; mode = null; $('onl-opts').hidden = true; openOnlineMenu(); },
      note: (r) => r.isHost ? '' : '<p class="sub" style="margin:4px 0 0">2–3 játékos. A házigazda választ térképet, és dönt a gépi játékosról.</p>',
    });
    $('onl-opts').hidden = !room.isHost;
    const stb = $('onl-box').querySelector('.start');
    if (stb && room.isHost) stb.parentNode.insertBefore(onlOptsEl, stb);
    renderLobbyOpts();
  }
  function renderLobbyOpts() {
    if (!R || !R.isHost || mode === 'online') return;
    syncSteps();
    document.querySelectorAll('[data-oopt]').forEach((el2) => {
      const k = el2.dataset.oopt;
      if (el2.classList.contains('seg')) el2.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.v === String(oopts[k])));
      else el2.classList.toggle('on', !!oopts[k]);
    });
    const full = R.players.length >= 3;
    const t = document.querySelector('[data-oopt="fill"]');
    if (t) t.closest('.opt').style.opacity = full ? '.4' : '';
  }
  document.querySelectorAll('[data-oopt]').forEach((el2) => el2.addEventListener('click', (e) => {
    const k = el2.dataset.oopt;
    if (el2.classList.contains('seg')) { const b = e.target.closest('button'); if (!b) return; oopts[k] = k === 'lvl' ? +b.dataset.v : b.dataset.v; }
    else oopts[k] = !oopts[k];
    store.set('oopts', oopts);
    renderLobbyOpts();
  }));
  const onlOptsEl = $('onl-opts'), onlHome = onlOptsEl.parentNode, onlNext = onlOptsEl.nextSibling;
  function parkOpts() { onlHome.insertBefore(onlOptsEl, onlNext); }
  function openOnlineMenu() {
    parkOpts();
    hideOverlays();
    $('ov-online').hidden = false;
    $('onl-opts').hidden = true;
    Online.menu($('onl-box'), {
      ns: NS, title: 'Térképharc — online', max: 3, accent: '#E8B04B', onText: '#2A1A02',
      onRoom: (room) => attachRoom(room),
      onBack: () => { $('ov-online').hidden = true; $('ov-start').hidden = false; },
    });
  }
  function resetToStart(msg) {
    stopAll();
    mode = null; R = null; V = null; me = 0;
    Online.banner('');
    hideOverlays();
    syncOpts();
    $('ov-start').hidden = false;
    if (msg) toast(msg, 'bad');
  }
  function leaveOnline() {
    if (R) { try { R.leave(); } catch (e) {} if (R.isHost) store.del('onl:' + R.code); }
    resetToStart();
  }
  function closedByHost(msg) {
    if (!R) return;
    try { R.leave(); } catch (e) {}
    resetToStart(msg || 'A házigazda bezárta a szobát.');
  }
  $('online-btn').addEventListener('click', () => { ac(); openOnlineMenu(); });
  // „‹ Játékok”: online módban előbb kilépünk a szobából
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href="../"]');
    if (!a || !R) return;
    e.preventDefault();
    try { R.leave(); } catch (err) {}
    if (R.isHost) store.del('onl:' + R.code);
    setTimeout(() => { location.href = '../'; }, 450);
  }, true);

  // ---------- indulás ----------
  syncOpts();
  buildMap(opts.map === 'us' ? 'us' : 'hu');
  { const sv = Online.saved(NS); if (Online.urlCode() || (sv && Date.now() - sv.t < 30 * 60000)) openOnlineMenu(); }

  // ---------- teszthook ----------
  window.__th = {
    get V() { return V; }, get me() { return me; }, get H() { return H; }, get R() { return R; }, get mode() { return mode; }, get Z() { return Z; },
    E, MAPS, bankReady,
    startSolo(o) { Object.assign(opts, o || {}); return startSolo(); },
    tapRegion: onRegionTap, sendPick, onChoice, keyIn,
    answerTip(v) { buf = String(v).replace('.', ','); submitTip(); },
    speed(f) { for (const k in E.DUR) E.DUR[k] = Math.round(E.DUR[k] * f); },
    advance() { if (H) H.advance(); },
    zoomTo, zoomReset,
  };
})();
