// Filmpillanat — felület: egyjátékos mód és társasjáték egy telefonon (2–8 fő).
// Képkockák: hivatalos filmelőzetesek automatikus YouTube-képei (i.ytimg.com). Videót nem játszunk le.
// Kör: „Indítás” → a film 5 képkockájának előtöltése → diavetítés (N mp-enként a következő kép).
// A k. kép alatt adott helyes válasz 6−k pontot ér.
(function () {
  'use strict';
  const E = window.FP_E;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const store = {
    get(k, d) { try { const v = localStorage.getItem('fp:' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('fp:' + k, JSON.stringify(v)); } catch (e) {} },
    del(k) { try { localStorage.removeItem('fp:' + k); } catch (e) {} },
  };
  const YEAR_MIN = 1920, YEAR_MAX = 2030;
  const IMG_TIMEOUT_MS = 9000;  // egy kép (egy felbontás) betöltésére ennyit várunk
  const MAX_SKIPS = 5;          // ennyi egymás utáni hibás film után feladjuk (valószínűleg nincs net)
  const BAD_DAYS = 30;

  // ---------- pakli ----------
  let ALL = [];   // minden érvényes film (kamu válaszokhoz is)
  let FILMS = []; // játszható filmek (legalább 5 képkockával)
  function useDeck() { ALL = E.normalize(window.FP_DECK || []); FILMS = E.playable(ALL); }
  const ready = new Promise((res) => {
    const main = window.FP_DECK;
    if (main) { useDeck(); if (FILMS.length) return res(); }
    // nincs deck.js, vagy nincs benne képkockás film: a minta-pakli (a fő pakli címei kamu válasznak maradnak)
    const s = document.createElement('script');
    s.src = 'deck.sample.js?v=2';
    s.onload = s.onerror = () => {
      const smp = window.FP_DECK && window.FP_DECK !== main ? window.FP_DECK : [];
      window.FP_DECK = smp.concat(Array.isArray(main) ? main : []);
      useDeck(); res();
    };
    document.head.appendChild(s);
  });

  // ---------- beállítások ----------
  const set = Object.assign({ from: YEAR_MIN, to: YEAR_MAX, src: 'mix', ans: 'choice', iv: 3, sfx: true }, store.get('set', {}));
  const prefs = Object.assign({ names: ['', '', ''], rounds: 5 }, store.get('prefs', {}));
  const saveSet = () => store.set('set', set);
  const savePrefs = () => store.set('prefs', prefs);
  const ivMs = () => ([2, 3, 4].indexOf(+set.iv) >= 0 ? +set.iv : 3) * 1000;
  let recent = store.get('recent', []);
  if (!Array.isArray(recent)) recent = [];

  function badMap() {
    const raw = store.get('bad', {}), out = {}, lim = Date.now() - BAD_DAYS * 864e5;
    Object.keys(raw || {}).forEach((k) => { if (raw[k] > lim) out[k] = true; });
    return out;
  }
  function markBad(id) {
    if (!id) return;
    const raw = store.get('bad', {}) || {};
    raw[id] = Date.now();
    store.set('bad', raw);
  }
  const ctx = () => ({ films: FILMS, all: ALL, recent, bad: badMap() });

  // ---------- hangeffektek ----------
  let AC = null;
  function ac() { if (!AC) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {} } if (AC && AC.state === 'suspended') AC.resume(); return AC; }
  function tone(f, d, type, vol, f2, delay) {
    if (!set.sfx) return; const a = ac(); if (!a) return;
    const t = a.currentTime + (delay || 0);
    const o = a.createOscillator(), g = a.createGain();
    o.type = type || 'sine'; o.frequency.setValueAtTime(f, t);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + d);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol || 0.1, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(g); g.connect(a.destination); o.start(t); o.stop(t + d + 0.02);
  }
  const sfx = {
    tap() { tone(620, 0.05, 'triangle', 0.05); },
    tick() { tone(880, 0.04, 'sine', 0.025); },
    good() { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.18, 'triangle', 0.09, null, i * 0.08)); },
    bad() { tone(220, 0.35, 'sawtooth', 0.06, 110); },
    win() { [523, 659, 784, 659, 784, 1047].forEach((f, i) => tone(f, 0.22, 'triangle', 0.09, null, i * 0.11)); },
  };

  // ---------- állapot ----------
  let S = null; // játékállapot (mentve)
  const save = () => { if (S && !S.over) store.set('save', S); };
  const P = () => S.players[S.cur];

  // ---------- toast ----------
  function toast(msg, cls) {
    const t = document.createElement('div');
    t.className = 'toast' + (cls ? ' ' + cls : '');
    t.textContent = msg;
    $('toasts').appendChild(t);
    setTimeout(() => t.remove(), 2900);
  }

  // ---------- overlay-ek ----------
  const OVS = ['ov-start', 'ov-setup', 'ov-settings', 'ov-rules', 'ov-menu', 'ov-hand', 'ov-confirm', 'ov-end'];
  const stack = [];
  let zTop = 100;
  function show(id) { const el = $(id); el.hidden = false; el.style.zIndex = ++zTop; if (stack[stack.length - 1] !== id) stack.push(id); }
  function hide(id) { $(id).hidden = true; const i = stack.lastIndexOf(id); if (i >= 0) stack.splice(i, 1); }
  function only(id) { OVS.forEach((o) => { if (o !== id) $(o).hidden = true; }); stack.length = 0; if (id) show(id); }
  const anyOverlay = () => OVS.some((o) => !$(o).hidden);
  let cfCb = null;
  function confirmBox(title, sub, yes, cb) {
    $('cf-title').textContent = title; $('cf-sub').textContent = sub; $('cf-yes').textContent = yes;
    cfCb = cb; show('ov-confirm');
  }
  $('cf-yes').onclick = () => { hide('ov-confirm'); const f = cfCb; cfCb = null; if (f) f(); };
  $('cf-no').onclick = () => { hide('ov-confirm'); cfCb = null; };

  // =====================================================================
  // Képkockák: előtöltés
  // =====================================================================
  let netOk = false;        // töltődött már be kép ebben a munkamenetben? (különben netprobléma lehet)
  let suspects = [];        // net nélkül elbukott filmek: csak akkor rosszak, ha később más kép betölt
  const PRE = new Map();    // film id -> Promise<{ urls, tried }>
  const KEEP = [];          // betöltött Image objektumok (ne dobja el a böngésző a gyorsítótárból)

  // Az i.ytimg.com CORS-fejlécet küld, így megnézhetjük, nem teljesen fekete-e a kép (néhány videó
  // automatikus képei feketék). Ha a CORS mégsem menne, CORS nélkül töltünk, ellenőrzés nélkül.
  let corsOk = false, corsOff = false;
  function isBlack(im) {
    try {
      const c = document.createElement('canvas'); c.width = 32; c.height = 18;
      const g = c.getContext('2d', { willReadFrequently: true });
      g.drawImage(im, 0, 0, 32, 18);
      const d = g.getImageData(0, 0, 32, 18).data;
      let bright = 0;
      for (let i = 0; i < d.length; i += 4) if (0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2] > 40) bright++;
      return bright < 4;
    } catch (e) { return false; }
  }
  function loadOne(url, plain) {
    return new Promise((res) => {
      const im = new Image();
      const cors = !plain && !corsOff;
      if (cors) im.crossOrigin = 'anonymous';
      let done = false;
      const fin = (ok) => {
        if (done) return; done = true; clearTimeout(t);
        im.onload = im.onerror = null;
        if (ok && cors) corsOk = true;
        // a hiányzó i.ytimg-kép egy 120×90-es szürke helyettesítő: azt is hibának vesszük, ahogy a fekete képet is
        if (ok && im.naturalWidth > 120 && !(cors && isBlack(im))) { KEEP.push(im); if (KEEP.length > 40) KEEP.shift(); res(url); return; }
        if (!ok && cors && !corsOk) {
          // még egy CORS-os kép sem jött le: lehet, hogy a CORS a gond — próbáljuk nélküle
          loadOne(url, true).then((u) => { if (u && !corsOk) corsOff = true; res(u); });
          return;
        }
        res(null);
      };
      const t = setTimeout(() => fin(false), IMG_TIMEOUT_MS);
      im.onload = () => fin(true); im.onerror = () => fin(false);
      im.src = url;
    });
  }
  // Egy képkocka: ha nem jön le, ugyanaz a kocka kisebb felbontásban (maxresN -> sdN -> hqN).
  async function loadFrame(path) {
    for (const u of E.frameUrls(path)) { const r = await loadOne(u); if (r) return r; }
    return null;
  }
  // A film képkockái (5–6 közül az első 5 sikeres, a véletlen sorrendet megtartva).
  function preload(id, fr, onStep) {
    if (PRE.has(id)) { const p = PRE.get(id); if (onStep) p.then(() => onStep(fr.length)); return p; }
    let n = 0;
    const p = Promise.all(fr.map((path) => loadFrame(path).then((u) => { n++; if (u) gotImage(); if (onStep && PRE.get(id) === p) onStep(n); return u; })))
      .then((list) => {
        const urls = list.filter(Boolean).slice(0, E.FRAMES);
        if (!urls.length) PRE.delete(id); // lehet, hogy csak a net akadt el: legközelebb újrapróbáljuk
        return { urls, tried: list.length };
      });
    PRE.set(id, p);
    if (PRE.size > 12) PRE.delete(PRE.keys().next().value);
    return p;
  }
  function gotImage() {
    if (netOk) return;
    netOk = true;
    suspects.forEach(markBad); suspects = [];
  }
  const xo = () => (corsOff ? '' : ' crossorigin="anonymous"'); // a DOM-képek is ugyanabból a gyorsítótárból jöjjenek
  const prefetch = () => { if (S && S.film && S.fr && S.fr.length) preload(S.film.id, S.fr); };

  // =====================================================================
  // Diavetítés
  // =====================================================================
  // SL: a futó kör képei (nem mentjük; újratöltéskor újra előtöltünk).
  const SL = { id: null, urls: [], el: 0, last: 0, iv: null, view: -1 };
  let LD = null;     // előtöltés folyamatban: { id, n, tot, tk }
  let loadTk = 0;
  let skips = 0;

  const nFrames = () => (SL.id === (S && S.film && S.film.id) ? SL.urls.length : 0);
  const showDone = () => S && S.phase === 'guess' && nFrames() > 0 && S.seen >= nFrames();

  function resetShow() {
    stopTick();
    SL.id = null; SL.urls = []; SL.el = 0; SL.view = -1;
    LD = null; loadTk++;
    $('frames').innerHTML = '';
    $('strip').innerHTML = '';
  }
  function stopTick() { if (SL.iv) { clearInterval(SL.iv); SL.iv = null; } }

  // Képek beállítása a kijelzőhöz és a csíkhoz.
  function setFrames(id, urls) {
    SL.id = id; SL.urls = urls.slice(); SL.view = -1;
    $('frames').innerHTML = urls.map((u, i) => '<img class="fimg" alt="" draggable="false"' + xo() + ' data-i="' + i + '" src="' + esc(u) + '">').join('');
    renderFrames(true);
  }

  // „Indítás”: előtöltés, aztán indul a vetítés. (Folytatásnál from = a már látott kép.)
  function startShow() {
    if (!S || !S.film || S.phase !== 'ready' || LD || anyOverlay()) return;
    ac(); sfx.tap();
    loadAndRun();
  }
  function loadAndRun() {
    const id = S.film.id, tk = ++loadTk;
    LD = { id, n: 0, tot: S.fr.length, tk };
    render();
    preload(id, S.fr, (n) => { if (LD && LD.tk === tk) { LD.n = n; renderScreen(); } }).then((r) => {
      if (tk !== loadTk || !S || !S.film || S.film.id !== id) return;
      LD = null;
      if (r.urls.length >= E.MIN_FRAMES) {
        skips = 0;
        setFrames(id, r.urls);
        if (S.phase === 'ready') { S.phase = 'guess'; S.seen = 1; save(); sfx.tick(); }
        S.seen = Math.max(1, Math.min(S.seen, r.urls.length));
        SL.el = 0; SL.last = performance.now();
        if (S.phase === 'guess' && !showDone()) { stopTick(); SL.iv = setInterval(tick, 50); }
        render();
      } else filmFailed(id, r.urls.length > 0);
    });
  }
  // Futó vetítés: menü / háttérbe kerülés alatt áll az óra.
  function tick() {
    const now = performance.now(), dt = now - SL.last;
    SL.last = now;
    if (!S || S.phase !== 'guess' || SL.id !== S.film.id) { stopTick(); return; }
    if (anyOverlay() || document.hidden) return;
    SL.el += Math.min(dt, 250);
    if (SL.el >= ivMs()) advanceFrame(false);
    else renderProgress();
  }
  function advanceFrame(manual) {
    if (!S || S.phase !== 'guess' || showDone()) return;
    S.seen++; SL.el = 0; SL.last = performance.now(); SL.view = -1;
    save();
    if (manual) sfx.tap(); else sfx.tick();
    if (showDone()) stopTick();
    render();
  }
  // A film képei nem jöttek le: megjelöljük, és csendben jön a következő (a játékosnak ez nem kerül semmibe).
  // Ha még egyetlen kép sem jött le ebben a munkamenetben, lehet, hogy a net a gond: ilyenkor csak „gyanús”
  // a film, és csak akkor jelöljük rossznak, ha később más képek betöltődnek.
  function filmFailed(id, some) {
    if (!S || S.over || !S.film || S.film.id !== id) { render(); return; }
    if (netOk || some) markBad(id); else suspects.push(id);
    skips++;
    if (skips >= (netOk ? MAX_SKIPS : 3)) {
      skips = 0;
      toast('Nem töltődtek be a képek. Ellenőrizd a netet, és próbáld újra!', 'bad');
      render(); return;
    }
    newFilm();
    if (!S.film) { render(); return; }
    toast('Ennek a filmnek most nem érhetők el a képei – jön a következő');
    loadAndRun();
  }

  // =====================================================================
  // Játékmenet
  // =====================================================================
  function newFilm() {
    resetShow();
    const f = E.pickFilm(S, ctx());
    if (!f) { S.film = null; return; }
    E.setFilm(S, f, ctx());
    save();
    prefetch();
  }

  function startGame(o) {
    resetShow();
    S = E.newGame({ mode: o.mode, names: o.names, rounds: o.rounds, ans: o.ans || set.ans, set: { from: set.from, to: set.to, src: set.src } });
    newFilm();
    if (!S.film) { S = null; toast('Nincs a beállításoknak megfelelő film.', 'bad'); return; }
    only(null);
    if (S.mode === 'party') { S.hand = true; save(); }
    render();
    if (S.hand) openHand();
  }

  function choose(id) {
    if (!S || S.phase !== 'guess' || S.ans !== 'choice' || !nFrames()) return;
    stopTick();
    const ok = id === S.film.id;
    E.answer(S, ok, id);
    afterAnswer(ok);
  }
  function honorReveal() {
    if (!S || S.phase !== 'guess' || S.ans !== 'honor' || !nFrames()) return;
    stopTick();
    sfx.tap();
    S.phase = 'judge'; save(); render();
  }
  function judge(ok) {
    if (!S || S.phase !== 'judge') return;
    E.answer(S, ok, null);
    afterAnswer(ok);
  }
  function afterAnswer(ok) {
    recent = E.pushRecent(recent, S.film.id); store.set('recent', recent);
    if (ok) sfx.good(); else sfx.bad();
    save(); render();
    if (ok) { const ch = $('top-sc'); ch.classList.remove('bump'); void ch.offsetWidth; ch.classList.add('bump'); }
  }
  function next() {
    if (!S || S.phase !== 'reveal') return;
    sfx.tap();
    const over = E.advance(S);
    if (over) { finish(); return; }
    newFilm();
    if (S.mode === 'party') { S.hand = true; save(); render(); openHand(); }
    else render();
  }

  function finish() {
    resetShow();
    store.del('save');
    let rec = false;
    if (S.mode === 'solo') {
      const best = store.get('best', 0);
      if (S.players[0].sc > best) { store.set('best', S.players[0].sc); rec = best > 0 || S.players[0].sc > 0; }
    }
    showEnd(rec);
    sfx.win();
  }

  // ---------- átadás ----------
  function openHand() {
    const p = P();
    $('hand-dot').style.setProperty('--pc', p.color);
    $('hand-dot').textContent = (p.name || '?').trim().charAt(0).toUpperCase();
    $('hand-name').textContent = p.name;
    $('hand-sub').textContent = (S.round + 1) + '. kör / ' + S.rounds + ' · ' + p.sc + ' pont';
    only('ov-hand');
  }
  $('hand-go').onclick = () => { sfx.tap(); if (S) { S.hand = false; save(); } only(null); render(); };
  $('hand-menu').onclick = () => openMenu();

  // =====================================================================
  // Kirajzolás
  // =====================================================================
  const modeLabel = () => (S.ans === 'honor' ? 'Becsületből' : 'Választós');
  const secs = () => Math.round(ivMs() / 1000);

  function renderTop() {
    if (!S) return;
    const p = P();
    if (S.mode === 'solo') {
      $('top-t').textContent = (S.turn + 1) + '. film / ' + S.rounds;
      $('top-s').textContent = 'Egyedül · ' + modeLabel();
    } else {
      $('top-t').textContent = p.name;
      $('top-s').textContent = (S.round + 1) + '. kör / ' + S.rounds + ' · ' + modeLabel();
    }
    $('top-scv').textContent = p.sc;
    $('top-sc').style.boxShadow = S.mode === 'party' ? 'inset 0 0 0 2px ' + p.color : '';
  }
  function renderPbar() {
    const b = $('pbar');
    if (!S || S.mode !== 'party') { b.hidden = true; return; }
    b.hidden = false;
    b.innerHTML = S.players.map((p, i) =>
      '<div class="pc' + (i === S.cur ? ' cur' : '') + '" style="--pc:' + p.color + '"><span class="pc-nm">' + esc(p.name) + '</span><div class="pc-row"><span class="pc-c">' + p.sc + ' <small>p</small></span></div></div>').join('');
    const cur = b.querySelector('.pc.cur');
    if (cur && cur.scrollIntoView) { try { cur.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (e) {} }
  }
  // A nagy képen látszó kocka indexe: vetítés alatt a legutóbbi, utána a kiválasztott.
  const viewIdx = () => { const n = nFrames(); if (!n) return -1; return SL.view >= 0 && SL.view < n ? SL.view : Math.max(0, Math.min(n, S.seen || n) - 1); };
  // Csak a látott képek nézhetők vissza; vetítés közben nem (az óra megy tovább).
  const canBrowse = () => S && (S.phase === 'judge' || S.phase === 'reveal' || showDone());

  function renderFrames(instant) {
    const v = viewIdx();
    $('frames').querySelectorAll('.fimg').forEach((im, i) => {
      im.classList.toggle('on', i === v);
      if (instant) im.classList.add('nofade');
    });
    if (instant) requestAnimationFrame(() => requestAnimationFrame(() => $('frames').querySelectorAll('.fimg').forEach((im) => im.classList.remove('nofade'))));
    // csík
    const n = nFrames(), st = $('strip');
    const cells = n || E.FRAMES;
    const browse = canBrowse();
    const all = S.phase === 'judge' || S.phase === 'reveal';
    let h = '';
    for (let i = 0; i < cells; i++) {
      const vis = n && (all || i < S.seen);
      h += '<button class="th' + (vis ? ' vis' : '') + (vis && i === v ? ' cur' : '') + '" data-i="' + i + '"' + (browse && vis ? '' : ' disabled') + ' aria-label="' + (i + 1) + '. kép">' +
        (vis ? '<img alt="" draggable="false"' + xo() + ' src="' + esc(SL.urls[i]) + '">' : '<span>' + (i + 1) + '</span>') + '</button>';
    }
    st.innerHTML = h;
    st.classList.toggle('browse', browse);
  }
  function renderProgress() {
    const n = nFrames(), segs = $('sbar').children;
    const run = S.phase === 'guess' && n && !showDone();
    for (let i = 0; i < segs.length; i++) {
      segs[i].hidden = i >= (n || E.FRAMES);
      let w = 0;
      if (n) w = i < S.seen - 1 ? 100 : i === S.seen - 1 ? (run ? Math.min(100, SL.el / ivMs() * 100) : 100) : 0;
      segs[i].firstChild.style.width = w.toFixed(1) + '%';
    }
  }
  function renderScreen() {
    const f = S.film, n = nFrames();
    const rv = S.phase === 'judge' || S.phase === 'reveal';
    const idle = S.phase === 'ready' || (S.phase === 'guess' && !n);
    $('ph').hidden = !idle;
    $('ph-rv').hidden = !rv;
    $('screen').classList.toggle('live', S.phase === 'guess' && n > 0);
    $('screen').classList.toggle('rv', rv);
    if (idle) {
      const pb = $('play-btn');
      pb.classList.toggle('loading', !!LD);
      pb.classList.toggle('pulse', !LD);
      pb.setAttribute('aria-label', 'Indítás');
      $('ph-l').innerHTML = LD ? 'Képek betöltése… ' + Math.min(LD.n, E.FRAMES) + '/' + Math.min(LD.tot, E.FRAMES)
        : S.phase === 'guess' ? 'Koppints a folytatáshoz' : 'Koppints: <b>5 képkocka</b> a filmből';
    }
    if (rv) {
      $('rv-year').textContent = f.y;
      $('rv-t').textContent = f.f;
      $('rv-t').classList.toggle('lg', f.f.length > 30);
      $('rv-o').textContent = E.showsOrig(f) ? f.fo : '';
      $('rv-link').href = 'https://www.youtube.com/watch?v=' + f.id;
    }
    const live = S.phase === 'guess' && n > 0;
    $('fcnt').hidden = !live;
    $('fpts').hidden = !live;
    $('fnext').hidden = !live || showDone();
    $('sbar').hidden = !(live || S.phase === 'ready');
    if (live) {
      $('fcnt').textContent = S.seen + '/' + n;
      $('fpts').innerHTML = '<b>' + E.pointsFor(S.seen) + '</b> pont';
      $('fnext').innerHTML = 'Következő kép ›<small>' + E.pointsFor(S.seen + 1) + ' pont</small>';
    }
    renderProgress();
  }
  function optHtml(o, cls, dis) {
    const len = o.f.length;
    if (len > 50) cls = (cls ? cls + ' ' : '') + 'xl'; else if (len > 24) cls = (cls ? cls + ' ' : '') + 'lg';
    return '<button class="ob' + (cls ? ' ' + cls : '') + '" data-id="' + esc(o.id) + '"' + (dis ? ' disabled' : '') + '><b>' + esc(o.f) + '</b>' + (E.showsOrig(o) ? '<small>' + esc(o.fo) + '</small>' : '') + '</button>';
  }
  const PTS_T = { 5: 'Telitalálat!', 4: 'Nagyon gyors!', 3: 'Eltalálta!', 2: 'Meglett!', 1: 'Épphogy!' };
  const seenTxt = () => S.seen + '. képnél';
  function resultHtml(chip) {
    const f = S.film;
    const cls = chip ? 'res-chip' : 'res';
    if (S.ok) {
      const t = PTS_T[S.pts] || 'Eltalálta!';
      return chip ? '<div class="' + cls + ' good"><b>' + t + '</b><small>+' + S.pts + ' pont · ' + seenTxt() + '</small></div>'
        : '<div class="' + cls + ' good">' + t + ' +' + S.pts + ' pont<small>' + seenTxt() + '</small></div>';
    }
    return chip ? '<div class="' + cls + ' bad"><b>Nem talált</b><small>0 pont</small></div>'
      : '<div class="' + cls + ' bad">Nem talált — 0 pont<small>A film: ' + esc(f.f) + ' (' + f.y + ')</small></div>';
  }
  function renderStage() {
    const st = $('stage'), n = nFrames();
    let h = '';
    if (S.phase === 'ready' || (S.phase === 'guess' && !n)) {
      h = '<p class="hint"><span class="ico">🎞️</span><b>5 képkocka</b> jön a filmből, ' + secs() + ' másodpercenként. ' +
        (S.ans === 'honor' ? 'Amint felismered, <b>mondd ki hangosan</b> a címét!' : 'Amint felismered, <b>válaszd ki</b> a címét!') + '<br><span class="sm">Minél korábban, annál több pont.</span></p>';
    } else if (S.phase === 'guess' && S.ans === 'choice') {
      h = '<p class="q">' + (showDone() ? 'Nézd vissza a képeket, és válassz!' : 'Melyik film ez?') + '</p><div class="opts">' + S.opts.map((o) => optHtml(o, '', false)).join('') + '</div>';
    } else if (S.phase === 'guess') {
      h = '<p class="hint"><span class="ico">🗣️</span>' + (showDone() ? 'Nincs több kép. ' : '') + '<b>Mondd ki hangosan</b> a film címét, aztán fedd fel!</p>';
    } else if (S.phase === 'judge') {
      h = '<p class="hint">' + (S.mode === 'party' ? '<b>' + esc(P().name) + '</b> kimondta a helyes címet?' : 'Kimondtad a helyes címet?') + ' <span class="sm">(' + E.pointsFor(S.seen) + ' pont jár érte)</span></p>' +
        '<div class="judge"><button class="btn btn-good" id="j-yes">' + (S.mode === 'party' ? 'Eltalálta' : 'Eltaláltam') + '</button><button class="btn btn-bad" id="j-no">' + (S.mode === 'party' ? 'Nem találta' : 'Nem találtam') + '</button></div>';
    } else if (S.phase === 'reveal') {
      if (S.ans === 'choice') {
        h = '<p class="q">' + (S.ok ? 'Helyes válasz' : 'A helyes válasz zölddel') + '</p><div class="opts done">' + S.opts.map((o) => optHtml(o, o.id === S.film.id ? 'right' : (o.id === S.pick ? 'wrong' : ''), true)).join('') + '</div>';
      } else h = resultHtml(false);
    }
    st.innerHTML = h;
  }
  function renderBar() {
    const b = $('bar'), n = nFrames();
    let h = '';
    if (S.phase === 'ready' || (S.phase === 'guess' && !n)) {
      h = '<button class="btn btn-primary" id="b-play"' + (LD ? ' disabled' : '') + '>' + (LD ? 'Képek betöltése…' : (S.phase === 'guess' ? '▶ Folytatás' : '▶ Indítás')) + '</button>';
    } else if (S.phase === 'guess') {
      if (S.ans === 'honor') h = '<button class="btn btn-primary" id="b-reveal">Felfedés<small>' + E.pointsFor(S.seen) + ' pont jár, ha eltaláltad</small></button>';
    } else if (S.phase === 'reveal') {
      const last = S.turn + 1 >= E.turnsTotal(S);
      h = (S.ans === 'choice' ? resultHtml(true) : '') + '<button class="btn btn-primary" id="b-next">' + (last ? 'Eredmény' : 'Tovább') + '</button>';
    }
    b.innerHTML = h;
  }
  function render() {
    if (!S || !S.film) return;
    renderTop(); renderPbar(); renderScreen(); renderFrames(false); renderStage(); renderBar();
  }

  // ---------- események ----------
  $('play-btn').onclick = () => { if (S && S.phase === 'guess' && !nFrames()) { if (!LD) { ac(); loadAndRun(); } } else startShow(); };
  $('fnext').onclick = (e) => { e.stopPropagation(); advanceFrame(true); };
  $('strip').addEventListener('click', (e) => {
    const t = e.target.closest('button.th'); if (!t || t.disabled || !canBrowse()) return;
    SL.view = +t.dataset.i; sfx.tap(); renderFrames(false);
  });
  $('bar').addEventListener('click', (e) => {
    const t = e.target.closest('button'); if (!t || t.disabled) return;
    if (t.id === 'b-play') $('play-btn').onclick();
    else if (t.id === 'b-reveal') honorReveal();
    else if (t.id === 'b-next') next();
  });
  $('stage').addEventListener('click', (e) => {
    const t = e.target.closest('button'); if (!t || t.disabled) return;
    if (t.classList.contains('ob')) choose(t.dataset.id);
    else if (t.id === 'j-yes') judge(true);
    else if (t.id === 'j-no') judge(false);
  });
  document.addEventListener('visibilitychange', () => { SL.last = performance.now(); });

  // ---------- menü ----------
  function scoreRows(list, endMode) {
    return list.map((p) => '<div class="srow' + (endMode && p.rank === 0 ? ' win' : '') + '" style="--pc:' + p.color + '">' +
      (endMode ? '<span class="rk">' + (p.rank + 1) + '.</span>' : '') + '<i></i><span>' + esc(p.name) + '</span>' +
      '<small>' + p.t5 + '× 5p</small><b>' + p.sc + ' p</b></div>').join('');
  }
  function openMenu() {
    if (!S) return; // a vetítés órája áll, amíg a menü nyitva van
    $('menu-table').innerHTML = S.mode === 'party' ? scoreRows(E.standings(S), false)
      : '<div class="srow" style="--pc:#F97316"><i></i><span>' + (S.turn + 1) + '. film / ' + S.rounds + '</span><b>' + S.players[0].sc + ' pont</b></div>';
    save();
    show('ov-menu');
  }
  $('menu-btn').onclick = () => { sfx.tap(); openMenu(); };
  $('resume-btn').onclick = () => { hide('ov-menu'); if (S && S.hand && $('ov-hand').hidden) openHand(); };
  $('quit-btn').onclick = () => { save(); resetShow(); S = null; showStart(); };
  document.querySelectorAll('.rules-open').forEach((b) => { b.onclick = () => show('ov-rules'); });
  $('rules-close').onclick = () => hide('ov-rules');

  // ---------- vége ----------
  const TROPHY = '<svg viewBox="0 0 64 64"><defs><linearGradient id="tg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FDE68A"/><stop offset="1" stop-color="#F59E0B"/></linearGradient></defs><path d="M18 8h28v12a14 14 0 0 1-28 0z" fill="url(#tg)"/><path d="M18 12H8v4a10 10 0 0 0 10 10M46 12h10v4a10 10 0 0 1-10 10" fill="none" stroke="#F59E0B" stroke-width="4"/><rect x="28" y="34" width="8" height="12" fill="#F59E0B"/><rect x="18" y="46" width="28" height="8" rx="3" fill="url(#tg)"/></svg>';
  let lastGame = null;
  function showEnd(rec) {
    lastGame = { mode: S.mode, names: S.players.map((p) => p.name), rounds: S.rounds, ans: S.ans };
    $('end-icon').innerHTML = TROPHY;
    if (S.mode === 'solo') {
      const sc = S.players[0].sc;
      $('end-title').textContent = sc + ' pont';
      $('end-sub').textContent = rec ? 'Új rekord! 🎉' : 'Rekord: ' + store.get('best', 0) + ' pont · legfeljebb ' + (S.rounds * E.FRAMES) + ' pont';
      $('end-table').innerHTML = '<div class="srow" style="--pc:#F97316"><i></i><span>Eltalált filmek</span><b>' + S.players[0].hits + ' / ' + S.rounds + '</b></div>' +
        '<div class="srow" style="--pc:#FACC15"><i></i><span>Telitalálat (első képre, 5 pont)</span><b>' + S.players[0].t5 + '</b></div>';
      $('again-btn').textContent = 'Új játék';
    } else {
      const st = E.standings(S);
      const winners = st.filter((p) => p.rank === 0);
      $('end-title').textContent = winners.length > 1 ? 'Döntetlen!' : winners[0].name + ' nyert!';
      $('end-sub').textContent = winners.length > 1 ? winners.map((p) => p.name).join(', ') + ' holtversenyben' : winners[0].sc + ' pont' + (st[1] && st[1].sc === winners[0].sc ? ' · több 5 pontos találattal' : '');
      $('end-table').innerHTML = scoreRows(st, true);
      $('again-btn').textContent = 'Visszavágó';
    }
    only('ov-end');
  }
  $('again-btn').onclick = () => { if (lastGame) startGame(lastGame); };
  $('end-menu').onclick = () => { S = null; showStart(); };

  // ---------- kezdőképernyő ----------
  const validSave = (sv) => sv && sv.v === 2 && !sv.over && sv.film && Array.isArray(sv.fr) && sv.players && sv.players.length;
  function showStart() {
    resetShow();
    const sv = store.get('save', null);
    const ok = validSave(sv);
    $('continue-btn').hidden = !ok;
    if (ok) {
      $('continue-sub').textContent = sv.mode === 'solo' ? 'Egyedül · ' + (sv.turn + 1) + '. film · ' + sv.players[0].sc + ' pont'
        : sv.players.map((p) => p.name).join(', ') + ' · ' + (sv.round + 1) + '. kör';
    }
    const best = store.get('best', 0);
    $('best').textContent = best ? 'Rekord (egyedül): ' + best + ' pont' : '';
    only('ov-start');
  }
  $('continue-btn').onclick = () => {
    const sv = store.get('save', null);
    if (!validSave(sv)) { showStart(); return; }
    S = sv;
    resetShow();
    if (S.phase === 'judge' && S.ans !== 'honor') S.phase = 'guess';
    if (S.phase === 'guess' && !(S.seen >= 1)) S.phase = 'ready';
    only(null);
    if (S.phase === 'guess') loadAndRun(); // a vetítés a már látott képtől folytatódik, előtöltés után
    else if (S.phase === 'judge' || S.phase === 'reveal') {
      const id = S.film.id;
      preload(id, S.fr).then((r) => { if (S && S.film && S.film.id === id && !SL.id && r.urls.length) { setFrames(id, r.urls); render(); } });
    } else prefetch();
    render();
    if (S.mode === 'party' && S.hand) openHand();
  };
  function confirmNew(cb) {
    if (validSave(store.get('save', null))) confirmBox('Új játék?', 'A mentett játék elvész.', 'Új játék', cb);
    else cb();
  }
  $('solo-btn').onclick = () => { sfx.tap(); confirmNew(() => startGame({ mode: 'solo' })); };
  $('party-btn').onclick = () => { sfx.tap(); openSetup(); };

  // ---------- társas beállítás ----------
  function readNames() { return Array.from(document.querySelectorAll('#names input')).map((i) => i.value); }
  function renderNames() {
    const n = prefs.names;
    $('names').innerHTML = n.map((v, i) =>
      '<div class="nm" style="--pc:' + E.COLORS[i] + '"><i></i><input maxlength="14" value="' + esc(v) + '" placeholder="' + (i + 1) + '. játékos" data-i="' + i + '" autocomplete="off" enterkeyhint="done"><button data-x="' + i + '" aria-label="Törlés"' + (n.length <= 2 ? ' disabled' : '') + '>×</button></div>').join('');
    $('add-name').hidden = n.length >= 8;
  }
  function setupInfo() {
    const n = E.pool(FILMS, set).length;
    const need = prefs.rounds * prefs.names.length;
    const el = $('setup-info');
    el.classList.toggle('warn', n === 0 || n < need);
    el.textContent = n === 0 ? 'Nincs a beállításoknak megfelelő film — nézd meg a Beállításokat.'
      : (set.ans === 'honor' ? 'Becsületből' : 'Választós') + ' · ' + n + ' film elérhető' + (n < need ? ' — kevés, lesz ismétlés' : '');
    $('go-btn').disabled = n === 0;
  }
  function openSetup() {
    if (prefs.names.length < 2) prefs.names = prefs.names.concat(['', '']).slice(0, 2);
    renderNames(); syncSegs(); setupInfo(); show('ov-setup');
  }
  $('names').addEventListener('input', () => { prefs.names = readNames(); savePrefs(); setupInfo(); });
  $('names').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-x]'); if (!b) return;
    prefs.names = readNames(); prefs.names.splice(+b.dataset.x, 1); savePrefs(); renderNames(); setupInfo();
  });
  $('add-name').onclick = () => {
    prefs.names = readNames(); if (prefs.names.length >= 8) return;
    prefs.names.push(''); savePrefs(); renderNames(); setupInfo();
    const ins = document.querySelectorAll('#names input'); ins[ins.length - 1].focus();
  };
  $('setup-back').onclick = () => hide('ov-setup');
  $('go-btn').onclick = () => {
    prefs.names = readNames(); savePrefs();
    const names = prefs.names.map((v, i) => v.trim() || (i + 1) + '. játékos');
    confirmNew(() => startGame({ mode: 'party', names, rounds: prefs.rounds }));
  };

  // ---------- beállítások ----------
  function syncSegs() {
    document.querySelectorAll('.seg[data-opt]').forEach((sg) => {
      const k = sg.dataset.opt, v = String(k === 'rounds' ? prefs.rounds : set[k]);
      sg.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.v === v));
    });
    document.querySelectorAll('.step[data-step]').forEach((st) => {
      const k = st.dataset.step;
      st.querySelector('b').textContent = set[k];
      const [dn, up] = st.querySelectorAll('button');
      dn.disabled = k === 'from' ? set.from <= YEAR_MIN : set.to - 5 < set.from;
      up.disabled = k === 'from' ? set.from + 5 > set.to : set.to >= YEAR_MAX;
    });
    $('sfx-tgl').classList.toggle('on', !!set.sfx);
    $('ans-help').textContent = set.ans === 'honor' ? 'Hangosan mondod, a társaság dönt' : '4 cím közül választasz';
    $('iv-help').textContent = 'Ennyi ideig látszik egy kép';
    const n = E.pool(FILMS, set).length;
    const el = $('settings-info');
    el.classList.toggle('warn', n < 10);
    el.textContent = n === 0 ? 'Nincs ilyen film a pakliban.' : n + ' film felel meg' + (n < 10 ? ' — kevés, ismétlődhetnek' : '');
  }
  document.querySelectorAll('.seg[data-opt]').forEach((sg) => {
    sg.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      const k = sg.dataset.opt;
      if (k === 'rounds') { prefs.rounds = +b.dataset.v; savePrefs(); }
      else { set[k] = b.dataset.v; saveSet(); }
      sfx.tap(); syncSegs(); setupInfo();
    });
  });
  document.querySelectorAll('.step[data-step]').forEach((st) => {
    st.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b || b.disabled) return;
      const k = st.dataset.step, d = +b.dataset.d;
      set[k] = Math.max(YEAR_MIN, Math.min(YEAR_MAX, set[k] + d));
      if (set.from > set.to) { if (k === 'from') set.to = set.from; else set.from = set.to; }
      saveSet(); syncSegs();
    });
  });
  $('sfx-tgl').onclick = () => { set.sfx = !set.sfx; saveSet(); syncSegs(); sfx.tap(); };
  $('settings-btn').onclick = () => { syncSegs(); show('ov-settings'); };
  $('settings-close').onclick = () => { hide('ov-settings'); setupInfo(); };

  // ---------- indulás ----------
  ready.then(() => {
    if (!FILMS.length) { $('best').textContent = 'A filmpakli nem töltődött be.'; }
    showStart();
  });

  // tesztekhez
  window.__fp = {
    get state() { return S; },
    get S() { return S; },
    get films() { return FILMS; },
    get all() { return ALL; },
    sl: SL,
    get loading() { return LD; },
    E,
    ready,
    start(o) { return ready.then(() => startGame(Object.assign({ mode: 'solo' }, o || {}))); },
    render,
    badMap,
  };
})();
