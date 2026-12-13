// Torpedó — felület és játékvezérlés (a szabályok és a gépi játékos az engine.js-ben).
// Módok: gép ellen (3 szint), ketten egy telefonon (átadó képernyővel), online (shared/online.js).
// Online: mindkét telefon a saját hajóit tartja meg; a házigazda vezeti a játszmát, de a vendég hajóit
// nem ismeri — a vendég telefonja dönti el a rá leadott lövések eredményét, és csak azt küldi el.
'use strict';

(() => {
  const E = window.TPEngine;
  const $ = (id) => document.getElementById(id);
  const LS = 'tp:';
  const store = {
    get(k, d) { try { const v = localStorage.getItem(LS + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(LS + k, JSON.stringify(v)); } catch (e) { /* privát mód */ } },
    del(k) { try { localStorage.removeItem(LS + k); } catch (e) { /* mindegy */ } },
  };
  const opts = Object.assign({ again: true, touch: false, level: 1, mute: false, names: ['', ''] }, store.get('opts', {}));
  if (![0, 1, 2].includes(opts.level)) opts.level = 1;
  const saveOpts = () => store.set('opts', opts);
  let stats = store.get('stats', null);
  if (!stats || !Array.isArray(stats.w)) stats = { w: [0, 0, 0], l: [0, 0, 0], ow: 0, ol: 0 };
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const LEVELS = ['Könnyű', 'Normál', 'Nehéz'];
  const art = (w) => (/^[AEIOUÁÉÍÓÖŐÚÜŰ]/i.test(w) ? 'az' : 'a');
  const Art = (w) => (art(w) === 'az' ? 'Az' : 'A');
  const shipName = (id) => E.FLEET[id].name;

  let fast = false;           // teszthez: animációk és várakozások nélkül
  const wait = (ms) => new Promise((r) => setTimeout(r, fast ? 0 : ms));

  // ---------- hang (WebAudio, szintetizálva) ----------
  let actx = null, master = null, noiseBuf = null;
  function unlockAudio() {
    if (actx) { if (actx.state === 'suspended') actx.resume().catch(() => {}); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      actx = new AC();
      master = actx.createGain();
      master.gain.value = opts.mute ? 0 : 0.55;
      master.connect(actx.destination);
      const len = actx.sampleRate * 1.5;
      noiseBuf = actx.createBuffer(1, len, actx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    } catch (e) { actx = null; }
  }
  function tone(freq, dur, type, vol, to, delay) {
    if (!actx || opts.mute || fast) return;
    const t0 = actx.currentTime + (delay || 0);
    const o = actx.createOscillator(), g = actx.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, t0);
    if (to) o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol || 0.2, t0 + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(master);
    o.start(t0); o.stop(t0 + dur + 0.03);
  }
  function noise(dur, vol, type, f0, f1, delay, q) {
    if (!actx || opts.mute || fast || !noiseBuf) return;
    const t0 = actx.currentTime + (delay || 0);
    const s = actx.createBufferSource(), f = actx.createBiquadFilter(), g = actx.createGain();
    s.buffer = noiseBuf;
    f.type = type || 'lowpass';
    f.frequency.setValueAtTime(f0, t0);
    f.frequency.exponentialRampToValueAtTime(Math.max(30, f1 || f0), t0 + dur);
    f.Q.value = q || 0.8;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    s.connect(f); f.connect(g); g.connect(master);
    s.start(t0, Math.random() * 0.4); s.stop(t0 + dur + 0.05);
  }
  const sfx = {
    fire() { tone(1500, 0.24, 'sine', 0.07, 420); noise(0.18, 0.05, 'highpass', 3000, 1200); },
    splash() { noise(0.5, 0.32, 'bandpass', 1400, 260, 0, 1.2); tone(240, 0.22, 'sine', 0.08, 90); },
    hit() { noise(0.55, 0.55, 'lowpass', 2600, 160); tone(120, 0.45, 'sine', 0.45, 38); },
    sunk() {
      noise(0.7, 0.6, 'lowpass', 3000, 120); tone(110, 0.6, 'sine', 0.5, 30);
      noise(0.6, 0.4, 'lowpass', 1600, 90, 0.18); tone(330, 0.7, 'triangle', 0.12, 110, 0.2);
    },
    win() { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.22, 'triangle', 0.18, 0, i * 0.12)); tone(1046, 0.5, 'sine', 0.08, 0, 0.5); },
    lose() { [392, 330, 262, 196].forEach((f, i) => tone(f, 0.28, 'triangle', 0.18, 0, i * 0.17)); },
    click() { tone(900, 0.04, 'triangle', 0.1); },
    place() { tone(520, 0.06, 'triangle', 0.14); tone(780, 0.07, 'triangle', 0.1, 0, 0.05); },
    rotate() { tone(660, 0.05, 'triangle', 0.12, 880); },
    bad() { tone(150, 0.14, 'square', 0.08, 110); },
    turn() { tone(740, 0.08, 'sine', 0.08); tone(988, 0.1, 'sine', 0.07, 0, 0.08); },
  };
  const ICON_ON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H3v6h3l5 4z" fill="currentColor"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/></svg>';
  const ICON_OFF = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H3v6h3l5 4z" fill="currentColor"/><path d="m22 9-6 6M16 9l6 6"/></svg>';
  function setMute(m) {
    opts.mute = !!m; saveOpts();
    if (master) master.gain.value = opts.mute ? 0 : 0.55;
    $('mute-btn').innerHTML = opts.mute ? ICON_OFF : ICON_ON;
    $('sound-btn').textContent = 'Hang: ' + (opts.mute ? 'ki' : 'be');
  }
  document.addEventListener('pointerdown', unlockAudio, true);

  // ---------- apró felületi segédek ----------
  function toast(text, cls) {
    if (fast) return;
    const el = document.createElement('div');
    el.className = 'toast' + (cls ? ' ' + cls : '');
    el.textContent = text;
    const L = $('toasts');
    while (L.children.length > 2) L.firstChild.remove();
    L.appendChild(el);
    setTimeout(() => el.remove(), 1750);
  }
  const OVS = ['ov-start', 'ov-duo', 'ov-hide', 'ov-menu', 'ov-rules', 'ov-end', 'ov-online', 'ov-msg'];
  const show = (id, on) => { $(id).hidden = !on; };
  const hideAll = () => OVS.forEach((id) => show(id, false));
  function setStatus(main, sub, cls) {
    $('title').textContent = main;
    const s = $('status');
    s.textContent = sub || ' ';
    s.className = cls || '';
  }

  // ---------- táblák ----------
  const COLS = E.COLS;
  function makeBoard() {
    const el = document.createElement('div');
    el.className = 'board';
    let cells = '';
    for (let i = 0; i < 100; i++) cells += '<div class="c" data-i="' + i + '"></div>';
    el.innerHTML = '<div class="colh">' + COLS.split('').map((c) => '<span>' + c + '</span>').join('') + '</div>' +
      '<div class="rowh">' + Array.from({ length: 10 }, (_, i) => '<span>' + (i + 1) + '</span>').join('') + '</div>' +
      '<div class="sea"><div class="layer ships"></div><div class="layer cells">' + cells + '</div><div class="layer fx"></div>' +
      '<div class="layer aim" hidden><div class="ar"></div><div class="ac"></div><div class="ax"></div></div></div>';
    const B = { el, cs: 30, sea: el.querySelector('.sea'), shipsEl: el.querySelector('.ships'), fxEl: el.querySelector('.fx'), aimEl: el.querySelector('.aim'),
      cells: Array.from(el.querySelectorAll('.c')), colh: Array.from(el.querySelectorAll('.colh span')), rowh: Array.from(el.querySelectorAll('.rowh span')), cls: [] };
    return B;
  }
  function sizeBoard(B, cs, labels) {
    B.cs = cs;
    B.el.style.setProperty('--cs', cs + 'px');
    B.el.style.setProperty('--lb', labels ? Math.max(13, Math.min(18, Math.round(cs * 0.52))) + 'px' : '0px');
    B.el.classList.toggle('nolb', !labels);
  }
  // d: { marks, ships: [{s, cls}], news: Set, pend: idx, extra: {idx: cls} }
  function drawBoard(B, d) {
    const marks = d.marks || [];
    for (let i = 0; i < 100; i++) {
      let c = 'c';
      const m = marks[i] | 0;
      if (m) c += ' m' + m;
      if (d.news && d.news.has(i)) c += ' new';
      if (d.pend === i) c += ' pend';
      if (d.extra && d.extra[i]) c += ' ' + d.extra[i];
      if (B.cls[i] !== c) { B.cells[i].className = c; B.cls[i] = c; }
    }
    B.shipsEl.innerHTML = (d.ships || []).map((x) => shipHTML(x.s, x.cls)).join('');
  }
  function shipHTML(s, cls) {
    const w = s.d ? 1 : s.len, h = s.d ? s.len : 1;
    return '<div class="ship' + (s.d ? ' v' : '') + (cls ? ' ' + cls : '') + '" data-id="' + s.id + '" style="left:calc(var(--cs) * ' + s.c + ');top:calc(var(--cs) * ' + s.r +
      ');width:calc(var(--cs) * ' + (w - 0.2) + ');height:calc(var(--cs) * ' + (h - 0.2) + ')"></div>';
  }
  function fx(B, idx, kind, extra) {
    if (fast) return;
    const life = kind === 'shell' ? 270 : 900;
    const i = document.createElement('i');
    i.className = kind + (extra ? ' ' + extra : '');
    i.style.left = 'calc(var(--cs) * ' + (idx % 10) + ')';
    i.style.top = 'calc(var(--cs) * ' + ((idx / 10) | 0) + ')';
    B.fxEl.appendChild(i);
    setTimeout(() => i.remove(), life);
  }
  function quake(B) {
    if (fast) return;
    B.sea.classList.remove('quake'); void B.sea.offsetWidth; B.sea.classList.add('quake');
    setTimeout(() => B.sea.classList.remove('quake'), 500);
  }
  function cellAt(B, x, y) {
    const r = B.sea.getBoundingClientRect();
    const cs = r.width / 10;
    const c = Math.floor((x - r.left) / cs), rr = Math.floor((y - r.top) / cs);
    if (c < 0 || c > 9 || rr < 0 || rr > 9) return -1;
    return rr * 10 + c;
  }

  const TB = makeBoard();   // célpont: az ellenfél tábla
  const OB = makeBoard();   // a saját tábla
  const END = makeBoard();  // a vége képernyőn
  $('end-board').appendChild(END.el);

  // ---------- állapot ----------
  // S: az éppen futó játszma (mode: cpu | duo | online)
  let S = null;
  let phase = 'idle';        // idle | place | wait | play | over
  let focus = 'target';      // melyik tábla nagy: target | own
  let paused = false;
  let token = 0;             // új játszma indításakor nő — a régi időzítők így leállnak
  let layoutLand = false;

  function setPhase(p) {
    phase = p;
    const app = $('app');
    app.classList.remove('phase-idle', 'phase-place', 'phase-wait', 'phase-play', 'phase-over');
    app.classList.add('phase-' + p);
    layout();
  }

  // ---------- elrendezés (méretek a képernyőhöz) ----------
  function readSafe() {
    const r = $('safe').getBoundingClientRect();
    return { t: r.top, l: r.left, r: window.innerWidth - r.right, b: window.innerHeight - r.bottom };
  }
  const lbOf = (cs) => Math.max(13, Math.min(18, Math.round(cs * 0.52)));
  function layout() {
    const W = window.innerWidth, Hh = window.innerHeight;
    const sf = readSafe();
    const aw = W - sf.l - sf.r, ah = Hh - sf.t - sf.b;
    const land = aw > ah * 1.15;
    layoutLand = land;
    $('app').classList.toggle('land', land);
    const placing = phase === 'place';
    const waiting = phase === 'wait';
    const FLEET_H = 17 + 5 * 21 + 45; // flotta lista + gomb magassága
    const FLEET_W = W < 360 ? 140 : 168;
    let cs, cs2 = 12, ts = 22, sideRow = true, compact = false;
    const CAP = 17;
    if (!land) {
      const availW = aw - 16;
      const availH = ah - 52 - 10;
      cs = Math.min(46, Math.floor((availW - lbOf(30)) / 10));
      const bottomH = (c) => {
        if (placing) { const t = Math.max(16, Math.min(34, Math.round(c * 0.8), Math.floor((availW - 12) / 9))); return 36 + 8 + (2 * t + 8) + 8 + 46; }
        if (waiting) return 0;
        const c2 = Math.max(10, Math.min(20, Math.round(c * 0.45), Math.floor((availW - FLEET_W - 12) / 10)));
        return Math.max(CAP + 10 * c2, FLEET_H);
      };
      while (cs > 14 && CAP + lbOf(cs) + 10 * cs + 8 + bottomH(cs) > availH) cs--;
      ts = Math.max(16, Math.min(34, Math.round(cs * 0.8), Math.floor((availW - 12) / 9)));
      cs2 = Math.max(10, Math.min(20, Math.round(cs * 0.45), Math.floor((availW - FLEET_W - 12) / 10)));
    } else {
      const availH = ah - 12;
      cs = Math.max(14, Math.min(46, Math.floor((availH - CAP - lbOf(30)) / 10)));
      const bigW = 10 * cs + lbOf(cs) + 10;
      const colW = aw - bigW - 14 - 12;
      const colH = ah - 52 - 10;
      ts = Math.max(14, Math.min(30, Math.round(cs * 0.8), Math.floor((colW - 12) / 9)));
      // egymás mellett, ha elfér; különben egymás alatt (gomb nélkül)
      cs2 = Math.min(20, Math.floor((colW - FLEET_W - 12) / 10), Math.floor((colH - CAP) / 10));
      if (cs2 < 12) {
        // keskeny oszlop: a flottalista csak ikonokkal
        compact = true;
        cs2 = Math.min(20, Math.floor((colW - 64 - 12) / 10), Math.floor((colH - CAP) / 10));
      }
      if (cs2 < 11) {
        compact = false;
        sideRow = false;
        cs2 = Math.max(9, Math.min(18, Math.floor((colH - CAP - 12 - (FLEET_H - 43)) / 10), Math.floor(colW / 10)));
      }
    }
    $('swap-btn').hidden = !sideRow || compact;
    $('side').classList.toggle('compact', compact);
    $('side').style.setProperty('--fw', (compact ? 64 : FLEET_W) + 'px');
    const fb = document.querySelector('.fleet-box');
    fb.style.flex = sideRow ? '' : 'none';
    fb.style.width = sideRow ? '' : FLEET_W + 'px';
    $('side').style.flexDirection = sideRow ? 'row' : 'column';
    $('side').style.alignItems = sideRow ? 'flex-start' : 'center';
    $('tray').style.setProperty('--ts', ts + 'px');
    S_sizes = { cs, cs2 };
    placeBoards();
  }
  let S_sizes = { cs: 30, cs2: 13 };
  // a két tábla a nagy és a kis helyre kerül a fókusz szerint
  function placeBoards() {
    const big = $('slot-big'), small = $('slot-small');
    let bigB, smallB = null;
    if (phase === 'place' || phase === 'wait') { bigB = OB; }
    else if (phase === 'play' || phase === 'over') { bigB = focus === 'own' ? OB : TB; smallB = bigB === OB ? TB : OB; }
    else bigB = TB;
    if (bigB.el.parentNode !== big) big.appendChild(bigB.el);
    sizeBoard(bigB, S_sizes.cs, true);
    if (smallB) {
      if (smallB.el.parentNode !== small) small.appendChild(smallB.el);
      sizeBoard(smallB, S_sizes.cs2, false);
    } else {
      const other = bigB === OB ? TB : OB;
      if (other.el.parentNode) other.el.remove();
    }
    const capBig = $('cap-big'), capSmall = $('cap-small');
    if (phase === 'place' || phase === 'wait') capBig.textContent = S && S.mode === 'duo' ? esc(S.names[S.me]) + ' flottája' : 'Saját flottád';
    else capBig.textContent = bigB === TB ? oppLabel() + ' vizei' : 'Saját flottád';
    capSmall.textContent = (smallB === TB ? oppLabel() + ' vizei' : 'Saját flottád') + ' ⤢';
    $('swap-btn').textContent = (bigB === TB ? 'Saját tábla' : 'Célpont tábla') + ' ⤢';
  }
  function oppLabel() {
    if (!S) return 'Ellenfél';
    if (S.mode === 'cpu') return 'A gép';
    return S.names[1 - S.me] || 'Ellenfél';
  }
  function setFocus(f) {
    if (focus === f) return;
    focus = f;
    placeBoards();
    render();
  }
  window.addEventListener('resize', () => layout());
  window.addEventListener('orientationchange', () => setTimeout(layout, 250));
  if (window.visualViewport) window.visualViewport.addEventListener('resize', () => layout());
  // a lap ne görögjön/nagyítson a játéktéren (a panelek görgethetők maradnak)
  document.addEventListener('touchmove', (e) => { if (!e.target.closest('.overlay')) e.preventDefault(); }, { passive: false });
  document.addEventListener('gesturestart', (e) => e.preventDefault());
  document.addEventListener('dblclick', (e) => e.preventDefault());

  // ---------- rajzolás ----------
  function render() {
    if (!S) return;
    if (phase === 'place') { renderPlacement(); return; }
    const G = S.G;
    if (!G) return;
    const me = S.me, op = 1 - me;
    const mine = myShips();
    const deadMine = new Set(G.P[me].sunk.map((s) => s.id));
    drawBoard(OB, {
      marks: G.P[me].marks,
      ships: (mine || []).map((s) => ({ s, cls: deadMine.has(s.id) ? 'dead' : '' })),
      news: S.news ? S.news[me] : null,
      pend: S.pend && S.pend.by === op ? S.pend.idx : -1,
    });
    const foeShips = G.P[op].sunk.map((s) => ({ s, cls: 'foe' }));
    drawBoard(TB, { marks: G.P[op].marks, ships: foeShips, pend: S.pend && S.pend.by === me ? S.pend.idx : -1 });
    const myT = canShoot();
    TB.el.classList.toggle('turn', phase === 'play' && G.turn === me && !G.over);
    OB.el.classList.toggle('oppturn', phase === 'play' && G.turn === op && !G.over);
    // ellenfél flottája
    const gone = new Set(G.P[op].sunk.map((s) => s.id));
    const afloat = (E.FLEET.length - gone.size) + ' úszik';
    const who = S.mode === 'cpu' ? 'Gép' : (S.names[op] || 'Ellenfél');
    $('fleet-h').innerHTML = $('side').classList.contains('compact') ? afloat : '<span>' + esc(who) + '</span><span>: ' + afloat + '</span>';
    $('fleet').innerHTML = E.FLEET.map((f) => '<li class="' + (gone.has(f.id) ? 'dead' : '') + '"><span class="sh">' + '<i></i>'.repeat(f.len) + '</span><span class="nm">' + f.name + '</span></li>').join('');
    // fejléc
    const st = G.st[me];
    const info = st.shots ? 'Lövés: ' + st.shots + ' · találat: ' + st.hits + ' (' + Math.round(100 * st.hits / st.shots) + '%)' : 'Válassz célpontot!';
    if (G.over) setStatus(G.winner === me ? 'Győzelem!' : (S.mode === 'duo' ? S.names[G.winner] + ' nyert' : 'Vereség'), info);
    else if (S.pend && S.pend.by === me) setStatus('Lövés: ' + E.label(S.pend.idx) + '…', S.mode === 'online' ? 'Várakozás ' + S.names[op] + ' telefonjára' : info, 'mine');
    else if (G.turn === me) setStatus(S.mode === 'duo' ? S.names[me] + ' jön' : 'Te jössz', myT && aimIdx >= 0 ? 'Cél: ' + E.label(aimIdx) : info, 'mine');
    else if (S.mode === 'cpu') setStatus('A gép lő…', LEVELS[S.level] + ' gép · ' + G.st[op].shots + ' lövés', 'opp');
    else setStatus(S.names[op] + ' lő…', S.offline ? S.names[op] + ' nem elérhető…' : info, 'opp');
  }
  function myShips() {
    if (!S) return null;
    if (S.mode === 'online') return S.ships;
    return S.G ? S.G.P[S.me].ships : null;
  }
  function canShoot() {
    return !!(S && S.G && phase === 'play' && !S.G.over && !S.busy && !paused && S.G.turn === S.me && !S.pend && !S.waitShot);
  }

  // ---------- lövés animáció ----------
  // ev: { by, idx, res, ship, auto } — a G már tartalmazza; itt csak megjelenítjük
  async function playShot(ev, tk) {
    const viewerShot = ev.by === S.me;
    const B = viewerShot ? TB : OB;
    if (!fast) {
      sfx.fire();
      fx(B, ev.idx, 'shell');
      await wait(260);
      if (tk !== token) return;
    }
    render();
    if (ev.res === 'miss') {
      sfx.splash(); fx(B, ev.idx, 'splash');
      await wait(480);
    } else if (ev.res === 'hit') {
      sfx.hit(); fx(B, ev.idx, 'boom'); quake(B);
      toast(viewerShot ? 'Talált!' : 'Találat ért!', 'hit');
      await wait(650);
    } else {
      sfx.sunk(); quake(B);
      if (ev.ship) E.cellsOf(ev.ship).forEach((i, k) => setTimeout(() => fx(B, i, 'boom', i === ev.idx ? 'big' : ''), k * 70));
      const nm = ev.ship ? shipName(ev.ship.id) : 'hajó';
      if (viewerShot) toast('Elsüllyesztetted ' + art(nm) + ' ' + nm + 't!', 'sunk');
      else toast('Elsüllyedt ' + art(nm) + ' ' + nm + 'd!', 'sunk');
      if (ev.auto && ev.auto.length && !fast) {
        ev.auto.forEach((i) => { B.cells[i].classList.add('auto-in'); B.cls[i] = null; });
      }
      const el = B.shipsEl.querySelector('[data-id="' + (ev.ship ? ev.ship.id : -1) + '"]');
      if (el) el.classList.add('sink-in');
      await wait(950);
    }
  }

  // ---------- célzás az ellenfél tábláján ----------
  let aimIdx = -1, aimPid = null;
  function showAim(idx) {
    aimIdx = idx;
    const A = TB.aimEl;
    TB.colh.forEach((s, i) => s.classList.toggle('on', idx >= 0 && i === idx % 10));
    TB.rowh.forEach((s, i) => s.classList.toggle('on', idx >= 0 && i === ((idx / 10) | 0)));
    if (idx < 0) { A.hidden = true; return; }
    A.hidden = false;
    const r = (idx / 10) | 0, c = idx % 10;
    A.querySelector('.ar').style.top = 'calc(var(--cs) * ' + r + ')';
    A.querySelector('.ac').style.left = 'calc(var(--cs) * ' + c + ')';
    const ax = A.querySelector('.ax');
    ax.style.left = 'calc(var(--cs) * ' + c + ')'; ax.style.top = 'calc(var(--cs) * ' + r + ')';
    ax.classList.toggle('bad', S.G.P[1 - S.me].marks[idx] !== 0);
    if (S) $('status').textContent = 'Cél: ' + E.label(idx);
  }
  TB.sea.addEventListener('pointerdown', (e) => {
    if (TB.el.parentNode !== $('slot-big') || !canShoot()) return;
    e.preventDefault();
    aimPid = e.pointerId;
    showAim(cellAt(TB, e.clientX, e.clientY));
  });
  window.addEventListener('pointermove', (e) => {
    if (aimPid !== e.pointerId) return;
    const i = cellAt(TB, e.clientX, e.clientY);
    if (i !== aimIdx) showAim(i);
  });
  window.addEventListener('pointerup', (e) => {
    if (aimPid !== e.pointerId) return;
    aimPid = null;
    const i = aimIdx;
    showAim(-1);
    if (i >= 0) humanFire(i); else render();
  });
  window.addEventListener('pointercancel', (e) => { if (aimPid === e.pointerId) { aimPid = null; showAim(-1); render(); } });
  function toggleFocus() {
    if (phase !== 'play' && phase !== 'over') return;
    sfx.click();
    setFocus(focus === 'own' ? 'target' : 'own');
  }
  $('slot-small').addEventListener('click', toggleFocus);
  $('swap-btn').addEventListener('click', toggleFocus);

  async function humanFire(idx) {
    if (!canShoot()) return;
    const G = S.G;
    if (G.P[1 - S.me].marks[idx] !== 0) { sfx.bad(); return; }
    if (S.mode === 'online') { onlineFire(idx); return; }
    const tk = token;
    S.busy = true;
    const ev = E.shoot(G, idx);
    if (!ev) { S.busy = false; return; }
    if (S.mode === 'duo') S.turnLog.push(ev);
    await playShot(ev, tk);
    if (tk !== token) return;
    S.busy = false;
    saveLocal();
    if (G.over) { finishLocal(); return; }
    if (G.turn !== S.me) {
      if (S.mode === 'cpu') aiTurn();
      else handover(G.turn);
    } else render();
  }

  // ---------- gép ----------
  const untilResumed = () => new Promise((res) => { const t = () => (paused ? setTimeout(t, 150) : res()); t(); });
  async function aiTurn() {
    const tk = token, G = S.G;
    S.busy = true;
    S.news = [new Set(), null];
    render();
    await wait(450);
    if (tk !== token) return;
    setFocus('own');
    while (G.turn === 1 && !G.over) {
      await wait(620 + Math.random() * 480);
      await untilResumed();
      if (tk !== token) return;
      const idx = E.aiPick(S.level, G.P[0].marks, G.P[0].sunk, G.opts.touch);
      const ev = E.shoot(G, idx);
      if (!ev) break;
      S.news[0].add(idx);
      await playShot(ev, tk);
      if (tk !== token) return;
      saveLocal();
    }
    if (G.over) { S.busy = false; finishLocal(); return; }
    await wait(550);
    if (tk !== token) return;
    S.busy = false;
    setFocus('target');
    sfx.turn();
    render();
  }

  // ---------- ketten: átadás ----------
  function handover(next, first) {
    const tk = token;
    S.busy = true;
    S.hand = next;
    saveLocal();
    render();
    setTimeout(() => {
      if (tk !== token) return;
      showHand(next, first ? 'start' : 'turn');
    }, first || fast ? 0 : 1000);
  }
  function showHand(p, kind) {
    const nm = S.names[p], other = S.names[1 - p];
    $('hide-title').textContent = 'Add át a telefont ' + nm + ' részére';
    let sub = '';
    if (kind === 'place') sub = '<b>' + esc(nm) + '</b> helyezi el a hajóit. ' + esc(other) + ', ne nézz oda!';
    else if (kind === 'start') sub = 'Indul a csata! <b>' + esc(nm) + '</b> kezd.';
    else sub = '<b>' + esc(nm) + '</b> következik.';
    $('hide-sub').innerHTML = sub;
    let log = '';
    if (kind === 'turn' && S.turnLog && S.turnLog.length) {
      log = esc(other) + ' lövései a tábládra:<br>' + S.turnLog.map((ev) => '<b>' + E.label(ev.idx) + '</b> ' +
        (ev.res === 'miss' ? 'mellé' : ev.res === 'hit' ? 'talált' : 'elsüllyesztette: ' + shipName(ev.ship.id))).join(' · ');
    }
    $('hide-log').innerHTML = log;
    $('hide-go').textContent = 'Én vagyok ' + nm + ' — mehet';
    $('hide-go').dataset.kind = kind;
    $('hide-go').dataset.p = p;
    $('app').classList.add('phase-idle');
    hideAll();
    show('ov-hide', true);
  }
  $('hide-go').addEventListener('click', () => {
    sfx.click();
    const kind = $('hide-go').dataset.kind, p = +$('hide-go').dataset.p;
    show('ov-hide', false);
    if (!S) return;
    if (kind === 'place') { S.me = p; startPlacement(); return; }
    S.me = p;
    S.hand = -1;
    S.news = [null, null];
    S.news[p] = new Set((S.turnLog || []).map((ev) => ev.idx));
    S.turnLog = [];
    S.busy = false;
    focus = 'target';
    setPhase('play');
    render();
    saveLocal();
  });

  // ---------- elhelyezés ----------
  // PL.ships: a lerakott hajók; PL.done(ships) hívódik a „Kész” gombra
  const PL = { ships: [], sel: -1, done: null, touch: false };
  function startPlacement() {
    PL.ships = []; PL.sel = -1; PL.touch = S.G ? S.G.opts.touch : !!(S.opts && S.opts.touch);
    PL.done = (ships) => placementDone(ships);
    focus = 'target';
    setPhase('place');
    buildTray();
    renderPlacement();
  }
  function buildTray() {
    $('tray').innerHTML = E.FLEET.map((f) => '<div class="tship ship" data-id="' + f.id + '">' + '<i></i>'.repeat(f.len) + '</div>').join('');
  }
  function renderPlacement(extra) {
    const placed = new Set(PL.ships.map((s) => s.id));
    drawBoard(OB, { marks: null, ships: PL.ships.map((s) => ({ s, cls: (s.id === PL.sel ? 'sel' : '') + (D && D.from === 'board' && D.id === s.id && D.moved ? ' lift' : '') })), extra });
    OB.el.classList.remove('turn', 'oppturn');
    document.querySelectorAll('#tray .tship').forEach((t) => {
      const id = +t.dataset.id;
      t.classList.toggle('used', placed.has(id) || !!(D && D.moved && D.from === 'tray' && D.id === id));
      t.classList.toggle('sel', id === PL.sel && !placed.has(id));
    });
    $('ready-btn').disabled = PL.ships.length !== E.FLEET.length;
    const nm = S && S.mode === 'duo' ? S.names[S.me] + ': ' : '';
    setStatus('Helyezd el a hajóidat', nm + PL.ships.length + ' / ' + E.FLEET.length + ' hajó a helyén', 'mine');
  }
  // húzás
  let D = null;
  function startDrag(e, id, d, k, from) {
    const f = E.FLEET[id];
    D = { id, len: f.len, d, k, from, x0: e.clientX, y0: e.clientY, moved: false, pid: e.pointerId, cand: null, touch: e.pointerType !== 'mouse', ghost: null };
  }
  function dragGhost() {
    if (D.ghost) return;
    const g = document.createElement('div');
    g.className = 'dragghost';
    const cs = OB.cs;
    g.innerHTML = '<div class="ship' + (D.d ? ' v' : '') + '" style="width:' + ((D.d ? 1 : D.len) * cs - 4) + 'px;height:' + ((D.d ? D.len : 1) * cs - 4) + 'px;border-radius:' + (cs * 0.45) + 'px"></div>';
    document.body.appendChild(g);
    D.ghost = g;
  }
  function dragMove(e) {
    const cs = OB.cs;
    const lift = D.touch ? Math.round(cs * 1.1) : 0;
    const gx = e.clientX - (D.d ? 0.5 : D.k + 0.5) * cs;
    const gy = e.clientY - lift - (D.d ? D.k + 0.5 : 0.5) * cs;
    D.ghost.style.transform = 'translate(' + (gx + 2) + 'px,' + (gy + 2) + 'px)';
    const r = OB.sea.getBoundingClientRect();
    const fc = (gx - r.left) / cs, fr = (gy - r.top) / cs;
    const w = D.d ? 1 : D.len, h = D.d ? D.len : 1;
    // ha a hajó közepe messze a táblán kívül van, nincs jelölt hely
    const mx = fc + w / 2, my = fr + h / 2;
    if (mx < -0.6 || my < -0.6 || mx > 10.6 || my > 10.6) { D.cand = null; }
    else {
      const c = Math.max(0, Math.min(10 - w, Math.round(fc))), rr = Math.max(0, Math.min(10 - h, Math.round(fr)));
      const s = { id: D.id, len: D.len, d: D.d, r: rr, c };
      D.cand = { s, ok: E.canPlace(PL.ships, s, PL.touch) };
    }
    D.ghost.classList.toggle('bad', !!(D.cand && !D.cand.ok));
    const extra = {};
    if (!PL.touch || true) {
      const blk = E.blockedCells(PL.ships, D.id, PL.touch);
      for (let i = 0; i < 100; i++) if (blk[i]) extra[i] = 'blk';
    }
    if (D.cand) for (const i of E.cellsOf(D.cand.s)) extra[i] = D.cand.ok ? 'pv-ok' : 'pv-bad';
    renderPlacement(extra);
  }
  function dragEnd() {
    const d = D; D = null;
    if (d.ghost) d.ghost.remove();
    if (d.cand && d.cand.ok) {
      PL.ships = PL.ships.filter((s) => s.id !== d.id).concat([d.cand.s]);
      PL.sel = -1;
      sfx.place();
    } else if (d.cand) { sfx.bad(); toast('Ide nem fér', 'bad'); }
    renderPlacement();
  }
  function rotateShip(id, pivot) {
    const s = PL.ships.find((x) => x.id === id);
    if (!s) return;
    const nd = 1 - s.d;
    const cands = [{ r: s.r, c: s.c }];
    if (pivot >= 0) {
      const pr = (pivot / 10) | 0, pc = pivot % 10;
      const k = s.d ? pr - s.r : pc - s.c;   // a koppintott mező helye a hajón belül
      cands.push(nd ? { r: pr - k, c: pc } : { r: pr, c: pc - k });
    }
    for (let sh = 1; sh < s.len; sh++) cands.push(nd ? { r: s.r - sh, c: s.c } : { r: s.r, c: s.c - sh });
    for (const p of cands) {
      const t = { id, len: s.len, d: nd, r: p.r, c: p.c };
      if (E.canPlace(PL.ships, t, PL.touch)) {
        PL.ships = PL.ships.map((x) => (x.id === id ? t : x));
        sfx.rotate();
        renderPlacement();
        return;
      }
    }
    sfx.bad();
    toast('Így nem fordítható el', 'bad');
    const el = OB.shipsEl.querySelector('[data-id="' + id + '"]');
    if (el) { el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); }
  }
  $('tray').addEventListener('pointerdown', (e) => {
    const t = e.target.closest('.tship');
    if (!t || phase !== 'place' || D) return;
    e.preventDefault();
    const id = +t.dataset.id;
    const r = t.getBoundingClientRect();
    const k = Math.max(0, Math.min(E.FLEET[id].len - 1, Math.floor((e.clientX - r.left) / (r.width / E.FLEET[id].len))));
    startDrag(e, id, 0, k, 'tray');
  });
  OB.sea.addEventListener('pointerdown', (e) => {
    if (phase !== 'place' || D) return;
    e.preventDefault();
    const idx = cellAt(OB, e.clientX, e.clientY);
    if (idx < 0) return;
    const s = PL.ships.find((x) => E.cellsOf(x).includes(idx));
    if (s) {
      const k = E.cellsOf(s).indexOf(idx);
      startDrag(e, s.id, s.d, k, 'board');
      D.tapIdx = idx;
    } else if (PL.sel >= 0) {
      // kijelölt hajó lerakása koppintással
      const f = E.FLEET[PL.sel];
      for (const d of [0, 1]) {
        const w = d ? 1 : f.len, h = d ? f.len : 1;
        const s2 = { id: f.id, len: f.len, d, r: Math.min((idx / 10) | 0, 10 - h), c: Math.min(idx % 10, 10 - w) };
        if (E.canPlace(PL.ships, s2, PL.touch)) { PL.ships = PL.ships.concat([s2]); PL.sel = -1; sfx.place(); renderPlacement(); return; }
      }
      sfx.bad(); toast('Ide nem fér', 'bad');
    }
  });
  window.addEventListener('pointermove', (e) => {
    if (!D || e.pointerId !== D.pid) return;
    if (!D.moved && Math.hypot(e.clientX - D.x0, e.clientY - D.y0) < 7) return;
    if (!D.moved) { D.moved = true; dragGhost(); }
    dragMove(e);
  });
  window.addEventListener('pointerup', (e) => {
    if (!D || e.pointerId !== D.pid) return;
    if (!D.moved) {
      const d = D; D = null;
      if (d.from === 'board') rotateShip(d.id, d.tapIdx);
      else { PL.sel = PL.sel === d.id ? -1 : d.id; sfx.click(); renderPlacement(); }
      return;
    }
    dragEnd();
  });
  window.addEventListener('pointercancel', (e) => {
    if (!D || e.pointerId !== D.pid) return;
    if (D.ghost) D.ghost.remove();
    D = null; renderPlacement();
  });
  $('rand-btn').addEventListener('click', () => { if (phase !== 'place') return; PL.ships = E.randomFleet(Math.random, PL.touch); PL.sel = -1; sfx.place(); renderPlacement(); });
  $('clear-btn').addEventListener('click', () => { if (phase !== 'place') return; PL.ships = []; PL.sel = -1; sfx.click(); renderPlacement(); });
  $('ready-btn').addEventListener('click', () => {
    if (phase !== 'place' || PL.ships.length !== E.FLEET.length || !E.validFleet(PL.ships, PL.touch)) return;
    sfx.click();
    const ships = PL.ships.map(E.cleanShip);
    PL.done(ships);
  });

  function placementDone(ships) {
    if (S.mode === 'online') { onlineReady(ships); return; }
    S.G.P[S.me].ships = ships;
    if (S.mode === 'cpu') {
      S.G.P[1].ships = E.randomFleet(Math.random, S.G.opts.touch);
      beginPlay();
    } else if (S.me === 0) {
      showHand(1, 'place');
    } else {
      beginPlay();
    }
  }
  function beginPlay() {
    const G = S.G;
    G.turn = Math.random() < 0.5 ? 0 : 1;
    S.news = [null, null];
    S.turnLog = [];
    S.busy = false;
    focus = 'target';
    if (S.mode === 'cpu') {
      S.me = 0;
      setPhase('play');
      render();
      saveLocal();
      toast(G.turn === 0 ? 'Te kezdesz!' : 'A gép kezd', 'cool');
      if (G.turn === 1) aiTurn(); else sfx.turn();
    } else {
      saveLocal();
      handover(G.turn, true);
    }
  }

  // ---------- helyi játszma indítása / mentése ----------
  function newLocal(mode) {
    token++;
    paused = false;
    S = { mode, level: opts.level, names: mode === 'cpu' ? ['Te', 'Gép'] : duoNames(), G: E.newGame({ again: opts.again, touch: opts.touch }), me: 0, busy: false, news: [null, null], turnLog: [], hand: -1 };
    hideAll();
    if (mode === 'duo') { showHand(0, 'place'); return; }
    startPlacement();
  }
  function duoNames() {
    return [0, 1].map((i) => (opts.names[i] || '').trim() || (i + 1) + '. játékos');
  }
  function saveLocal() {
    if (!S || S.mode === 'online' || !S.G || phase === 'place') return;
    if (S.G.over) { store.del('save'); return; }
    store.set('save', { v: 1, mode: S.mode, level: S.level, names: S.names, G: S.G, me: S.me, hand: S.hand, turnLog: S.turnLog || [] });
  }
  function loadLocal() {
    const o = store.get('save', null);
    if (!o || o.v !== 1 || !o.G || !o.G.P || !o.G.P[0].ships || !o.G.P[1].ships || o.G.over) return null;
    return o;
  }
  function resumeLocal() {
    const o = loadLocal();
    if (!o) { refreshStart(); return; }
    token++;
    paused = false;
    S = { mode: o.mode, level: o.level, names: o.names, G: o.G, me: o.mode === 'cpu' ? 0 : o.me, busy: false, news: [null, null], turnLog: o.turnLog || [], hand: o.hand };
    hideAll();
    focus = 'target';
    if (S.mode === 'cpu') {
      setPhase('play');
      render();
      if (S.G.turn === 1) aiTurn();
    } else {
      // ketten: mindig az átadó képernyővel folytatjuk
      setPhase('play');
      showHand(S.G.turn, S.turnLog.length ? 'turn' : 'start');
    }
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) saveLocal(); });

  async function finishLocal() {
    const tk = token, G = S.G;
    store.del('save');
    setPhase('over');
    render();
    const humanWon = S.mode === 'cpu' ? G.winner === 0 : true;
    if (S.mode === 'cpu') {
      if (humanWon) stats.w[S.level]++; else stats.l[S.level]++;
      store.set('stats', stats);
    }
    if (humanWon) sfx.win(); else sfx.lose();
    await wait(1100);
    if (tk !== token) return;
    showEnd();
  }

  // ---------- vége képernyő ----------
  function showEnd() {
    const G = S.G, me = S.me, op = 1 - me;
    let title, sub, showSeat, cap;
    const W = G.winner;
    const sw = G.st[W];
    if (S.mode === 'duo') {
      title = '<span class="win-t">' + esc(S.names[W]) + ' nyert!</span>';
      sub = sw.shots + ' lövésből süllyesztette el a teljes flottát.';
      showSeat = W;
      cap = S.names[W] + ' megmaradt hajói';
    } else {
      const won = W === me;
      title = won ? '<span class="win-t">Győztél!</span>' : '<span class="lose-t">' + (S.mode === 'cpu' ? 'A gép nyert' : esc(S.names[op]) + ' nyert') + '</span>';
      sub = won ? sw.shots + ' lövésből süllyesztetted el a teljes flottát.' : (S.mode === 'cpu' ? 'A gép ' : esc(S.names[op]) + ' ') + sw.shots + ' lövésből végzett.';
      showSeat = op;
      cap = (S.mode === 'cpu' ? 'A gép' : S.names[op]) + ' megmaradt hajói';
    }
    $('end-title').innerHTML = title;
    $('end-sub').textContent = sub;
    const nm = S.mode === 'cpu' ? ['Te', 'Gép'] : S.mode === 'duo' ? S.names : [me === 0 ? 'Te' : S.names[0], me === 1 ? 'Te' : S.names[1]];
    const order = S.mode === 'duo' ? [0, 1] : [me, op];
    const pct = (x) => (x.shots ? Math.round(100 * x.hits / x.shots) + '%' : '–');
    const cols = [['Lövés', (k) => G.st[k].shots], ['Találat', (k) => pct(G.st[k])], ['Széria', (k) => G.st[k].best], ['Hajó', (k) => G.P[1 - k].sunk.length + '/5']];
    if (window.innerWidth < 360) cols.splice(2, 1);   // keskeny kijelzőn a nevek kapjanak helyet
    $('end-grid').style.gridTemplateColumns = 'minmax(40px, 1fr) repeat(' + cols.length + ', auto)';
    let h = '<div class="h"></div>' + cols.map((c) => '<div class="h">' + c[0] + '</div>').join('');
    for (const k of order) h += '<div class="pn">' + esc(nm[k]) + '</div>' + cols.map((c) => '<div class="n">' + c[1](k) + '</div>').join('');
    $('end-grid').innerHTML = h;
    drawEndBoard(showSeat, cap);
    const onl = S.mode === 'online';
    $('again-btn').hidden = onl && !(R && R.isHost);
    $('again-btn').textContent = onl ? 'Visszavágó' : 'Új játék';
    $('end-wait').hidden = !(onl && R && !R.isHost);
    $('end-menu').textContent = onl ? 'Kilépés' : 'Főmenü';
    hideAll();
    show('ov-end', true);
    const ov = $('ov-end');
    ov.style.pointerEvents = 'none';
    setTimeout(() => { ov.style.pointerEvents = ''; }, 600);
  }
  function drawEndBoard(seat, cap) {
    const G = S.G;
    let ships = G.P[seat].ships;
    if (S.mode === 'online') ships = seat === S.me ? S.ships : (S.reveal && S.reveal[seat]) || null;
    const sunk = new Set(G.P[seat].sunk.map((s) => s.id));
    const left = ships ? ships.filter((s) => !sunk.has(s.id)) : [];
    const cs = Math.max(12, Math.min(24, Math.floor((Math.min(window.innerWidth, 390) - 90) / 10), Math.floor((window.innerHeight - 410) / 10)));
    sizeBoard(END, cs, true);
    let list;
    if (!ships) {
      list = G.P[seat].sunk.map((s) => ({ s, cls: 'foe' }));
      $('end-cap').textContent = cap + ' — betöltés…';
    } else {
      list = ships.map((s) => ({ s, cls: sunk.has(s.id) ? 'dead' : 'left' }));
      $('end-cap').textContent = left.length ? cap + ' (' + left.length + ')' : cap.replace(' megmaradt hajói', ' flottája') + ' — mind elsüllyedt';
    }
    drawBoard(END, { marks: G.P[seat].marks, ships: list });
  }
  $('again-btn').addEventListener('click', () => {
    sfx.click();
    if (!S) return;
    if (S.mode === 'online') { if (R && R.isHost) hostNewRound(); return; }
    newLocal(S.mode);
  });
  $('end-menu').addEventListener('click', () => { if (S && S.mode === 'online') leaveOnline(); else toStart(); });

  // ---------- menük ----------
  function refreshStart() {
    document.querySelectorAll('#seg-level button').forEach((b) => b.classList.toggle('on', +b.dataset.v === opts.level));
    document.querySelectorAll('.tgl[data-opt]').forEach((t) => t.classList.toggle('on', !!opts[t.dataset.opt]));
    const sv = loadLocal();
    $('continue-btn').hidden = !sv;
    if (sv) $('continue-btn').textContent = 'Folytatás — ' + (sv.mode === 'cpu' ? 'gép ellen (' + LEVELS[sv.level] + ')' : sv.names.join(' – '));
    const parts = [];
    for (let i = 0; i < 3; i++) if (stats.w[i] + stats.l[i]) parts.push(LEVELS[i] + ': ' + stats.w[i] + '/' + (stats.w[i] + stats.l[i]));
    $('stats').textContent = parts.length ? 'Győzelmek a gép ellen — ' + parts.join(' · ') : '';
  }
  function toStart() {
    token++;
    paused = false;
    if (S && S.mode !== 'online') saveLocal();
    S = null;
    hideAll();
    setPhase('idle');
    setStatus('Torpedó', '');
    refreshStart();
    show('ov-start', true);
  }
  document.querySelectorAll('#seg-level button').forEach((b) => b.addEventListener('click', () => { opts.level = +b.dataset.v; saveOpts(); sfx.click(); refreshStart(); }));
  document.querySelectorAll('.tgl[data-opt]').forEach((t) => t.addEventListener('click', () => { opts[t.dataset.opt] = !opts[t.dataset.opt]; saveOpts(); sfx.click(); refreshStart(); }));
  $('cpu-btn').addEventListener('click', () => { sfx.click(); newLocal('cpu'); });
  $('continue-btn').addEventListener('click', () => { sfx.click(); resumeLocal(); });
  $('duo-btn').addEventListener('click', () => {
    sfx.click();
    $('dn0').value = opts.names[0] || ''; $('dn1').value = opts.names[1] || '';
    hideAll(); show('ov-duo', true);
  });
  $('duo-go').addEventListener('click', () => {
    opts.names = [$('dn0').value.trim().slice(0, 14), $('dn1').value.trim().slice(0, 14)];
    saveOpts(); sfx.click();
    newLocal('duo');
  });
  $('duo-back').addEventListener('click', () => { hideAll(); show('ov-start', true); });
  let rulesFrom = null;
  document.querySelectorAll('.rules-open').forEach((b) => b.addEventListener('click', () => {
    sfx.click();
    rulesFrom = b.closest('.overlay');
    if (rulesFrom) rulesFrom.hidden = true;
    show('ov-rules', true);
  }));
  $('rules-close').addEventListener('click', () => { show('ov-rules', false); if (rulesFrom) rulesFrom.hidden = false; });
  function openMenu() {
    if (!S) return;
    sfx.click();
    if (S.mode !== 'online') paused = true;
    const onl = S.mode === 'online';
    $('leave-btn').hidden = !onl;
    $('leave-btn').textContent = onl && R && R.isHost ? 'Szoba bezárása (kilépés)' : 'Kilépés a szobából';
    $('newgame-btn').hidden = onl;
    $('newgame-btn').textContent = 'Főmenü (a játszma mentve)';
    let sub = S.mode === 'cpu' ? 'Gép ellen · ' + LEVELS[S.level] : S.mode === 'duo' ? S.names.join(' – ') : 'Online · ' + (S.names[1 - S.me] || '');
    const rules = [S.G && S.G.opts.again ? 'találat után újra lősz' : 'minden lövés után csere', S.G && S.G.opts.touch ? 'a hajók érintkezhetnek' : 'a hajók nem érintkezhetnek'];
    $('menu-sub').textContent = sub + ' — ' + rules.join(', ');
    show('ov-menu', true);
  }
  $('menu-btn').addEventListener('click', openMenu);
  $('resume-btn').addEventListener('click', () => { sfx.click(); show('ov-menu', false); paused = false; });
  $('sound-btn').addEventListener('click', () => { unlockAudio(); setMute(!opts.mute); sfx.click(); });
  $('mute-btn').addEventListener('click', () => { unlockAudio(); setMute(!opts.mute); sfx.click(); });
  $('newgame-btn').addEventListener('click', () => { show('ov-menu', false); toStart(); });
  $('leave-btn').addEventListener('click', () => { show('ov-menu', false); leaveOnline(); });
  $('msg-ok').addEventListener('click', () => { const f = msgOk; msgOk = null; show('ov-msg', false); if (f) f(); });
  $('msg-alt').addEventListener('click', () => { const f = msgAlt; msgAlt = null; show('ov-msg', false); if (f) f(); });
  let msgOk = null, msgAlt = null, msgKind = '';
  function msg(title, sub, okLabel, onOk, altLabel, onAlt, kind) {
    $('msg-title').textContent = title;
    $('msg-sub').textContent = sub || '';
    $('msg-ok').textContent = okLabel || 'Rendben';
    $('msg-alt').hidden = !altLabel;
    if (altLabel) $('msg-alt').textContent = altLabel;
    msgOk = onOk || null; msgAlt = onAlt || null; msgKind = kind || '';
    show('ov-msg', true);
  }
  // „‹ Játékok”: online szobából kilépünk előtte
  document.querySelectorAll('.to-hub').forEach((a) => a.addEventListener('click', (e) => {
    saveLocal();
    if (!R) return;
    e.preventDefault();
    try { R.leave(); } catch (err) { /* mindegy */ }
    if (R.isHost) store.del('onl:' + R.code);
    setTimeout(() => { location.href = '../'; }, 450);
  }));

  // =====================================================================
  // ONLINE — két telefon. A házigazda vezeti a játszmát (kör, statisztika, nyilvános állás),
  // a hajók viszont mindkét telefonon a gazdájuknál maradnak: a vendég hajóit a házigazda nem ismeri.
  //   vendég lő:     act {t:'shot'}  → a házigazda a saját hajóiból kiértékeli
  //   házigazda lő:  állásban pend   → a vendég telefonja kiértékeli → act {t:'res'}
  //   a végén mindkét fél felfedi a flottáját (act {t:'reveal'}), hogy a másik láthassa a megmaradt hajókat.
  // =====================================================================
  const NS = 'torpedo-k8w3/v1';
  const AWAY_MS = 45000;
  let R = null, H = null, OQ = [], oBusy = false, lastSt = null;
  const rid = () => Math.random().toString(36).slice(2, 9);
  const marksStr = (m) => m.join('');
  const parseMarks = (s) => Array.from(String(s || '').padEnd(100, '0').slice(0, 100), (ch) => +ch || 0);

  // ---- házigazda ----
  function hostSave() { if (H && R) store.set('onl:' + R.code, H); }
  function hostLoad() {
    const o = store.get('onl:' + R.code, null);
    if (!o || !o.G || !o.gid) return false;
    H = o; H.seq = H.seq || 0;
    return true;
  }
  function hostSeats() {
    const host = R.players.find((p) => p.host) || { pid: R.me, name: R.name };
    const guest = R.players.find((p) => !p.host) || { pid: null, name: 'Vendég' };
    return [{ pid: host.pid, name: host.name }, { pid: guest.pid, name: guest.name }];
  }
  function hostNewRound(cfg) {
    const prev = H;
    cfg = cfg || (prev ? prev.G.opts : (R.cfg || {}));
    H = { gid: rid(), seats: prev && prev.seats[1].pid ? prev.seats : hostSeats(), G: E.newGame({ again: cfg.again !== false, touch: !!cfg.touch }),
      ready: [0, 0], ph: 'place', pend: null, rv: [null, null], evs: [], seq: prev ? prev.seq : 0, myShips: null };
    hostPublish();
  }
  function hostPublish() {
    const G = H.G;
    H.seq++;
    // mély másolat: a házigazda saját nézete (és az online.js) ne hivatkozzon a H.G tömbjeire
    R.setState(JSON.parse(JSON.stringify({
      v: 1, seq: H.seq, gid: H.gid, ph: H.ph, names: H.seats.map((x) => x.name), pids: H.seats.map((x) => x.pid), ready: H.ready,
      opts: G.opts, turn: G.turn, winner: G.winner, n: G.n, m: [marksStr(G.P[0].marks), marksStr(G.P[1].marks)], sk: [G.P[0].sunk, G.P[1].sunk],
      st: G.st, pend: H.pend, evs: H.evs.slice(-8), rv: H.ph === 'over' ? [H.myShips, H.rv[1]] : [null, null],
    })));
    hostSave();
  }
  function hostMaybeBegin() {
    if (H.ph !== 'place' || !H.ready[0] || !H.ready[1]) return;
    H.ph = 'play';
    H.G.turn = Math.random() < 0.5 ? 0 : 1;
  }
  function hostEv(ev) {
    H.evs.push(ev);
    if (H.evs.length > 12) H.evs.shift();
    if (H.G.over) H.ph = 'over';
  }
  function hostAction(pid, a) {
    if (!H || !a || typeof a !== 'object') return;
    const G = H.G;
    const seat = pid === R.me ? 0 : (pid === H.seats[1].pid ? 1 : -1);
    if (seat !== 1 || a.gid !== H.gid) return;
    if (a.t === 'ready') {
      if (H.ph !== 'place' || H.ready[1]) return;
      H.ready[1] = 1; hostMaybeBegin(); hostPublish();
    } else if (a.t === 'shot') {
      if (H.ph !== 'play' || G.turn !== 1 || H.pend) return;
      const ev = E.shoot(G, a.idx | 0);
      if (!ev) return;
      hostEv(ev); hostPublish();
    } else if (a.t === 'res') {
      if (H.ph !== 'play' || !H.pend || a.n !== H.pend.n || a.idx !== H.pend.idx) return;
      let r = { res: a.res === 'hit' || a.res === 'sunk' ? a.res : 'miss' };
      if (r.res === 'sunk') {
        const s = a.ship;
        const f = s && E.FLEET[s.id];
        const ok = f && s.len === f.len && (s.d === 0 || s.d === 1) && E.inBounds(s) && E.cellsOf(s).includes(a.idx) &&
          E.cellsOf(s).every((i) => i === a.idx || G.P[1].marks[i] === 2) && !G.P[1].sunk.some((x) => x.id === s.id);
        if (ok) r.ship = E.cleanShip(s); else r.res = 'hit';
      }
      H.pend = null;
      const ev = E.shoot(G, a.idx, r);
      if (!ev) { hostPublish(); return; }
      hostEv(ev); hostPublish();
    } else if (a.t === 'reveal') {
      if (H.ph !== 'over' || H.rv[1] || !E.validFleet(a.ships, G.opts.touch)) return;
      H.rv[1] = a.ships.map(E.cleanShip); hostPublish();
    }
  }
  function hostReady(ships) {
    H.myShips = ships;
    H.G.P[0].ships = ships;
    H.ready[0] = 1;
    hostMaybeBegin();
    hostPublish();
  }
  function hostFire(idx) {
    const G = H.G;
    if (H.ph !== 'play' || G.turn !== 0 || H.pend || G.P[1].marks[idx] !== 0) return;
    H.pend = { idx, n: G.n + 1, by: 0 };
    hostPublish();
  }

  // ---- közös kliens (a házigazda is ebből rajzol) ----
  function onlineReady(ships) {
    S.ships = ships;
    store.set('gs:' + R.code + ':' + S.gid, ships);
    setPhase('wait');
    renderWait();
    // (a házigazda saját állása szinkron érkezik vissza, ezért a fázist előbb állítjuk)
    if (R.isHost) hostReady(ships);
    else R.act({ t: 'ready', gid: S.gid });
  }
  function onlineFire(idx) {
    if (R.isHost) { hostFire(idx); return; }
    S.waitShot = idx;
    S.pend = { idx, by: S.me };
    clearTimeout(S.wsT);
    S.wsT = setTimeout(() => { if (S && S.waitShot === idx) { S.waitShot = null; S.pend = null; render(); } }, 9000);
    render();
    R.act({ t: 'shot', gid: S.gid, idx });
  }
  function renderWait() {
    drawBoard(OB, { marks: null, ships: (S.ships || []).map((s) => ({ s, cls: '' })) });
    OB.el.classList.remove('turn', 'oppturn');
    const nm = S.names[1 - S.me] || 'Az ellenfél';
    setStatus('Várakozás…', nm + ' még a hajóit helyezi el', 'opp');
  }
  function viewG(st) {
    const G = E.newGame(st.opts);
    for (let k = 0; k < 2; k++) { G.P[k].marks = parseMarks(st.m[k]); G.P[k].sunk = JSON.parse(JSON.stringify(st.sk[k] || [])); }
    G.st = JSON.parse(JSON.stringify(st.st)); G.turn = st.turn; G.n = st.n; G.over = st.ph === 'over'; G.winner = st.winner;
    return G;
  }
  function onState(st) {
    if (!R || !st || st.v !== 1) return;
    OQ.push(st);
    pumpO();
  }
  async function pumpO() {
    if (oBusy) return;
    oBusy = true;
    try {
      while (OQ.length) {
        const st = OQ.shift();
        if (lastSt && st.gid === lastSt.gid && st.seq <= lastSt.seq) continue;
        await applyState(st, OQ.length < 2);
      }
    } catch (e) { console.error(e); } finally { oBusy = false; }
  }
  async function applyState(st, anim) {
    const me = R.isHost ? 0 : 1, op = 1 - me;
    const prev = lastSt;
    lastSt = st;
    const tk = token;
    if (!S || S.mode !== 'online') return;
    S.names = st.names.map((n, i) => (i === me ? 'Te' : n));
    S.names[op] = st.names[op];
    S.reveal = st.rv;
    if (S.gid !== st.gid) {
      // új kör (vagy első belépés / újratöltés)
      S.gid = st.gid;
      S.ships = me === 0 && H && H.gid === st.gid ? H.myShips : store.get('gs:' + R.code + ':' + st.gid, null);
      S.G = null; S.pend = null; S.waitShot = null; S.answered = -1; S.revealed = false; S.endShown = false;
      S.news = [null, null];
      if (!$('ov-end').hidden) show('ov-end', false);
    }
    S.opts = st.opts;
    if (st.ph === 'place') {
      if (!st.ready[me] || !S.ships) {
        if (st.ready[me] && !S.ships) {
          msg('A hajóid nem találhatók', 'Ezen a telefonon nincs meg az elhelyezésed ehhez a játszmához, így nem lehet folytatni.', 'Kilépés', () => leaveOnline());
          return;
        }
        if (phase !== 'place') startPlacement();
      } else {
        if (phase !== 'wait') setPhase('wait');
        renderWait();
      }
      return;
    }
    if (!S.ships) {
      msg('A hajóid nem találhatók', 'Ezen a telefonon nincs meg az elhelyezésed ehhez a játszmához, így nem lehet folytatni.', 'Kilépés', () => leaveOnline());
      return;
    }
    // játék / vége
    const firstView = !S.G;
    if (firstView) {
      S.G = viewG(st);
      // az első állásnál a már lezajlott lövéseket nem animáljuk
      S.G.P[me].ships = S.ships;
      focus = st.turn === me ? 'target' : 'own';
      setPhase(st.ph === 'over' ? 'over' : 'play');
      if (st.n === 0) { toast(st.turn === me ? 'Te kezdesz!' : S.names[op] + ' kezd', 'cool'); if (st.turn === me) sfx.turn(); }
      render();
    } else {
      const evs = (st.evs || []).filter((e) => e.n > S.G.n).sort((a, b) => a.n - b.n);
      const contiguous = evs.length && evs[0].n === S.G.n + 1 && evs.every((e, i) => e.n === evs[0].n + i);
      if (anim && contiguous) {
        S.busy = true;
        for (const ev of evs) {
          S.G.turn = ev.by;
          const loc = E.shoot(S.G, ev.idx, ev);
          if (!loc) break;
          if (S.pend && S.pend.idx === ev.idx) S.pend = null;
          S.waitShot = null;
          if (ev.by === op) {
            if (focus !== 'own' && phase === 'play') { setFocus('own'); await wait(350); }
            if (!S.news[me] || (prev && prev.turn === me)) S.news[me] = new Set();
            S.news[me].add(ev.idx);
          }
          await playShot(Object.assign({}, ev, { auto: loc.auto }), tk);
          if (tk !== token || !S) return;
        }
        S.busy = false;
      }
      const keepNews = S.news;
      S.G = viewG(st);
      S.G.P[me].ships = S.ships;
      S.news = keepNews;
    }
    S.pend = st.pend ? { idx: st.pend.idx, by: st.pend.by } : (S.waitShot != null ? S.pend : null);
    if (st.pend || (prev && prev.n !== st.n)) { S.waitShot = null; if (!st.pend) S.pend = null; }
    // a házigazda lövését a vendég telefonja értékeli ki
    if (st.pend && me === 1 && st.pend.by === 0 && S.answered !== st.pend.n) {
      S.answered = st.pend.n;
      const r = E.resolve(S.ships, S.G.P[1].marks, st.pend.idx);
      R.act({ t: 'res', gid: st.gid, n: st.pend.n, idx: st.pend.idx, res: r.res, ship: r.ship });
    }
    if (st.ph === 'over') {
      if (phase !== 'over') setPhase('over');
      if (me === 1 && !st.rv[1] && !S.revealed) { S.revealed = true; R.act({ t: 'reveal', gid: st.gid, ships: S.ships }); }
      render();
      if (!S.endShown) {
        S.endShown = true;
        const won = st.winner === me;
        if (won) stats.ow++; else stats.ol++;
        store.set('stats', stats);
        if (won) sfx.win(); else sfx.lose();
        await wait(firstViewDelay(firstView));
        if (tk !== token || !S) return;
        showEnd();
      } else if (!$('ov-end').hidden) {
        drawEndBoard(op, S.names[op] + ' megmaradt hajói');
      }
      return;
    }
    // fókusz a soron lévőhöz
    const turnChanged = !prev || prev.turn !== st.turn || prev.gid !== st.gid || prev.ph !== st.ph;
    if (turnChanged && !firstView) {
      if (st.turn === me) {
        S.busy = true;
        await wait(450);
        if (tk !== token || !S) return;
        S.busy = false;
        setFocus('target'); sfx.turn();
      } else setFocus('own');
    }
    render();
  }
  const firstViewDelay = (f) => (f ? 200 : 1100);

  function enterOnlineGame() {
    token++;
    paused = false;
    S = { mode: 'online', names: ['Te', 'Ellenfél'], me: R.isHost ? 0 : 1, G: null, ships: null, gid: null, busy: false, news: [null, null], pend: null, waitShot: null, offline: false };
    lastSt = null; OQ = [];
    hideAll();
    setPhase('wait');
    drawBoard(OB, { marks: null, ships: [] });
    setStatus('Kapcsolódás…', 'Várakozás az állásra');
  }
  function attachRoom(room) {
    R = room;
    Online.autoBanner(room);
    room.on('start', (cfg) => {
      if (R !== room) return;
      enterOnlineGame();
      if (room.isHost && !H) { if (!hostLoad()) hostNewRound(cfg || {}); else hostPublish(); }
    });
    room.on('state', (st) => { if (R === room) onState(st); });
    if (room.isHost) {
      room.on('action', (pid, a) => { if (R === room) hostAction(pid, a); });
      room.on('players', (list) => { if (R === room) watchAway(list.some((p) => !p.host && p.online)); });
    } else {
      room.on('host', (ok) => { if (R === room) watchAway(ok); });
    }
    room.on('closed', () => { if (R === room && !room.isHost) { leaveOnline(true); msg('A szoba bezárult', 'A házigazda kilépett, vagy a szoba megszűnt.', 'Főmenü'); } });
    room.on('kicked', (why) => {
      if (R !== room || !S) return;
      leaveOnline(true);
      msg('Nem sikerült belépni', why === 'full' ? 'A szoba megtelt.' : why === 'removed' ? 'A házigazda eltávolított a szobából.' : 'A játék már elindult ebben a szobában.', 'Főmenü');
    });
    if (room.isHost && room.started) {
      // a házigazda újratöltötte az oldalt: a mentett játszma folytatódik
      enterOnlineGame();
      if (!hostLoad()) hostNewRound(room.cfg || {}); else hostPublish();
      return;
    }
    Online.lobby($('onl-box'), room, {
      min: 2, max: 2, title: 'Torpedó — szoba', accent: '#38BDF8', onText: '#062235',
      note: lobbyNote,
      onStart: (r) => r.startGame({ again: opts.again, touch: opts.touch }),
      onLeave: () => { R = null; H = null; Online.banner(''); openOnline(); },
    });
  }
  function lobbyNote(room) {
    const t = (k, lb) => '<div class="opt"><label>' + lb + '</label><button class="tgl' + (opts[k] ? ' on' : '') + '" data-lopt="' + k + '"><i></i></button></div>';
    if (!room.isHost) return '<p class="best">Két játékos. A szabályokat a házigazda állítja be; mindenki a saját telefonján helyezi el a hajóit.</p>';
    return '<div class="opts" style="margin-top:4px">' + t('again', 'Találat után újra lősz') + t('touch', 'A hajók érintkezhetnek') + '</div>';
  }
  $('onl-box').addEventListener('click', (e) => {
    const b = e.target.closest('[data-lopt]');
    if (!b || !R || !R.isHost) return;
    opts[b.dataset.lopt] = !opts[b.dataset.lopt]; saveOpts(); sfx.click();
    const nt = $('onl-box').querySelector('.note');
    if (nt) nt.innerHTML = lobbyNote(R);
  });
  // ellenfél távol: banner, majd felajánljuk a játék befejezését
  let awaySince = 0, awayT = 0;
  function watchAway(ok) {
    if (!S || S.mode !== 'online') return;
    const was = S.offline;
    S.offline = !ok;
    clearTimeout(awayT);
    if (ok) {
      awaySince = 0;
      if (msgKind === 'away' && !$('ov-msg').hidden) show('ov-msg', false);
      if (R && R.isHost) Online.banner('');
    } else {
      if (!awaySince) awaySince = Date.now();
      const nm = (S.names && S.names[1 - S.me]) || 'Az ellenfél';
      if (R && R.isHost && phase !== 'idle') Online.banner(nm + ' nem elérhető — várakozás…');
      armAway();
    }
    if (was !== S.offline && S.G) render();
  }
  function armAway() {
    clearTimeout(awayT);
    awayT = setTimeout(() => {
      if (!S || S.mode !== 'online' || !S.offline || phase === 'over') return;
      const nm = (S.names && S.names[1 - S.me]) || 'Az ellenfél';
      msg(nm + ' nem elérhető', 'Már ' + Math.round((Date.now() - awaySince) / 1000) + ' másodperce nincs kapcsolat. Várhatsz még rá, vagy befejezheted a játékot.',
        'Várok még', () => armAway(), 'Játék befejezése', () => leaveOnline(), 'away');
    }, Math.max(1000, awaySince + AWAY_MS - Date.now()));
  }
  function leaveOnline(silent) {
    clearTimeout(awayT);
    if (R) {
      try { R.leave(); } catch (e) { /* mindegy */ }
      if (R.isHost) store.del('onl:' + R.code);
    }
    R = null; H = null; lastSt = null; OQ = [];
    Online.banner('');
    if (!silent) toStart();
    else { token++; S = null; hideAll(); setPhase('idle'); refreshStart(); show('ov-start', true); }
  }
  function openOnline() {
    if (!window.Online) { msg('Az online mód nem elérhető', 'Nem sikerült betölteni a kapcsolódáshoz szükséges fájlokat.'); return; }
    hideAll();
    show('ov-online', true);
    Online.menu($('onl-box'), {
      ns: NS, title: 'Torpedó — online', max: 2, accent: '#38BDF8', onText: '#062235',
      onRoom: attachRoom,
      onBack: () => { hideAll(); refreshStart(); show('ov-start', true); },
    });
  }
  $('online-btn').addEventListener('click', () => { sfx.click(); openOnline(); });

  // ---------- logó ----------
  $('logo').innerHTML = '<svg viewBox="0 0 150 64"><defs><linearGradient id="lg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#E2E8F0"/><stop offset="1" stop-color="#64748B"/></linearGradient>' +
    '<radialGradient id="lb" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#FFF7ED"/><stop offset=".35" stop-color="#FDBA74"/><stop offset=".7" stop-color="#F97316" stop-opacity=".8"/><stop offset="1" stop-color="#EF4444" stop-opacity="0"/></radialGradient></defs>' +
    '<path d="M8 50h134" stroke="#38BDF8" stroke-opacity=".35" stroke-width="2" stroke-dasharray="6 6"/>' +
    '<path d="M22 40h78l-8 11H30z" fill="url(#lg)"/><rect x="48" y="30" width="22" height="10" rx="2" fill="#94A3B8"/><rect x="56" y="22" width="6" height="9" fill="#CBD5E1"/>' +
    '<path d="M70 34l20-6" stroke="#CBD5E1" stroke-width="3" stroke-linecap="round"/>' +
    '<circle cx="118" cy="26" r="17" fill="url(#lb)"/><circle cx="118" cy="26" r="11" fill="none" stroke="#7DD3FC" stroke-width="2"/><path d="M118 10v8M118 34v8M102 26h8M126 26h8" stroke="#7DD3FC" stroke-width="2" stroke-linecap="round"/></svg>';

  // ---------- teszthook ----------
  window.__tp = {
    E,
    get S() { return S; }, get phase() { return phase; }, get focus() { return focus; }, get PL() { return PL; },
    get R() { return R; }, get H() { return H; }, get lastSt() { return lastSt; },
    setFast(v) { fast = !!v; },
    canShoot, humanFire, setFocus, layout,
    startCpu(level) { opts.level = level; newLocal('cpu'); },
    startDuo(names) { opts.names = names || ['Anna', 'Bence']; newLocal('duo'); },
    randomPlace() { PL.ships = E.randomFleet(Math.random, PL.touch); renderPlacement(); },
    ready() { $('ready-btn').click(); },
    handGo() { $('hide-go').click(); },
    // egy még ismeretlen mező az ellenfél tábláján
    target() { const m = S.G.P[1 - S.me].marks; return E.aiPick(2, m, S.G.P[1 - S.me].sunk, S.G.opts.touch); },
    cellCenter(which, idx) { const B = which === 'own' ? OB : TB; const r = B.cells[idx].getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; },
    openOnline,
  };

  // ---------- indulás ----------
  setMute(opts.mute);
  toStart();
  { const sv = window.Online && Online.saved(NS); if (window.Online && (Online.urlCode() || (sv && Date.now() - sv.t < 30 * 60000))) openOnline(); }
})();
