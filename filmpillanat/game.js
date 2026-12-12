// Filmpillanat — felület: egyjátékos mód és társasjáték egy telefonon (2–8 fő).
// Videó: hivatalos előzetesek a YouTube IFrame Player API-val. A lejátszót SOHA nem takarjuk le
// és nem vágjuk meg: rejtve van (visibility:hidden), és csak a részlet lejátszása alatt látszik.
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
  const CLIP_MS = 5000;          // egy részlet hossza
  const FALLBACK_MS = 3000;      // ennyi után látható lejátszó (iOS: a YouTube saját ▶ gombja)
  const LOAD_TIMEOUT_MS = 15000; // ennyi után a részlet „nem elérhető”
  const BAD_DAYS = 30;
  const YT_ERR = { 2: 1, 5: 1, 100: 1, 101: 1, 150: 1, 153: 1 };

  // ---------- pakli ----------
  let FILMS = [];
  const ready = new Promise((res) => {
    if (window.FP_DECK) return res();
    const s = document.createElement('script');
    s.src = 'deck.sample.js?v=1';
    s.onload = () => res(); s.onerror = () => res();
    document.head.appendChild(s);
  }).then(() => { FILMS = E.normalize(window.FP_DECK || []); });

  // ---------- beállítások ----------
  const set = Object.assign({ from: YEAR_MIN, to: YEAR_MAX, src: 'mix', ans: 'choice', sfx: true }, store.get('set', {}));
  const prefs = Object.assign({ names: ['', '', ''], rounds: 5 }, store.get('prefs', {}));
  const saveSet = () => store.set('set', set);
  const savePrefs = () => store.set('prefs', prefs);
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
  const ctx = () => ({ films: FILMS, recent, bad: badMap() });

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
  // YouTube-lejátszó
  // =====================================================================
  // Szabály: a #ytbox visibility:hidden, amíg a lejátszó nem jelez PLAYING-et a kezdőpontra ugrás
  // után. Csak a részlet alatt látszik; a végén stopVideo() és újra rejtve. Semmi nincs fölötte:
  // amikor látszik, a saját képünk (#ph) is visibility:hidden.
  const YTV = {
    api: false, apiFailed: false, apiLoading: false,
    player: null, ready: false, state: -1,
    cued: null,  // a lejátszóba töltött videó
    want: null,  // ezt kell betölteni, amint kész a lejátszó
    clip: null,  // a futó részlet
    vis: false,
    log: [],     // tesztekhez: láthatóság-váltások
  };
  const PS = { UNSTARTED: -1, ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3, CUED: 5 };

  function setVideoVisible(on) {
    on = !!on;
    if (YTV.vis === on) return;
    YTV.vis = on;
    $('ytbox').classList.toggle('on', on);
    $('screen').classList.toggle('vid', on);
    YTV.log.push({ t: Date.now(), on, state: YTV.state });
  }

  function loadApi() {
    if (window.YT && window.YT.Player) { onApi(); return; }
    if (YTV.apiLoading) return;
    YTV.apiLoading = true; YTV.apiFailed = false;
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = function () { if (typeof prev === 'function') { try { prev(); } catch (e) {} } onApi(); };
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    s.async = true;
    s.onerror = () => { YTV.apiLoading = false; YTV.apiFailed = true; s.remove(); render(); };
    document.head.appendChild(s);
  }
  function onApi() {
    if (YTV.api) return;
    YTV.api = true; YTV.apiLoading = false; YTV.apiFailed = false;
    if (YTV.want) createPlayer(YTV.want);
  }
  function createPlayer(id) {
    if (YTV.player || !YTV.api) return;
    YTV.cued = id;
    const pv = { controls: 0, playsinline: 1, rel: 0, disablekb: 1, fs: 0, iv_load_policy: 3, modestbranding: 1, autoplay: 0 };
    if (/^https?:$/.test(location.protocol)) pv.origin = location.origin;
    try {
      YTV.player = new window.YT.Player('yt-player', {
        host: 'https://www.youtube-nocookie.com',
        width: '100%', height: '100%',
        videoId: id,
        playerVars: pv,
        events: { onReady: onPlayerReady, onStateChange: onPlayerState, onError: onPlayerError },
      });
    } catch (e) { YTV.player = null; YTV.apiFailed = true; }
  }
  // Betöltés (cue) előre, amíg a ▶ gomb látszik — így a koppintáskor azonnal indulhat (iOS).
  function cue(id) {
    if (!id) return;
    YTV.want = id;
    if (!YTV.api) { loadApi(); return; }
    if (!YTV.player) { createPlayer(id); return; }
    if (!YTV.ready || YTV.cued === id) return;
    YTV.cued = id;
    try { YTV.player.cueVideoById(id); } catch (e) {}
  }
  function onPlayerReady() {
    YTV.ready = true;
    if (YTV.want && YTV.want !== YTV.cued) { YTV.cued = YTV.want; try { YTV.player.cueVideoById(YTV.want); } catch (e) {} }
    else if (YTV.clip && YTV.clip.pending && YTV.cued === YTV.clip.id) startClipNow();
    render();
  }
  const pcall = (fn, d) => { try { const v = fn(); return v == null ? d : v; } catch (e) { return d; } };

  // Koppintásra (▶ / Még egy részlet): seekTo + playVideo ugyanabban a kezelőben.
  function playClip() {
    if (!S || !S.film || YTV.clip || anyOverlay()) return;
    if (!(S.phase === 'ready' || (S.phase === 'guess' && S.clips < E.MAX_CLIPS))) return;
    ac(); sfx.tap();
    if (YTV.apiFailed && !YTV.api) {
      toast('A YouTube lejátszó nem töltődött be. Ellenőrizd a netet!', 'bad');
      loadApi(); return;
    }
    const c = YTV.clip = { id: S.film.id, start: null, began: false, el: 0, last: 0, fb: false, pending: true, seeks: 0, muted: false };
    c.fbT = setTimeout(showFallback, FALLBACK_MS);
    c.toT = setTimeout(clipTimeout, LOAD_TIMEOUT_MS);
    if (YTV.ready && YTV.cued === c.id) startClipNow();
    else cue(c.id);
    render();
  }
  function startClipNow() {
    const c = YTV.clip, p = YTV.player;
    if (!c || !p) return;
    c.pending = false;
    const d = pcall(() => p.getDuration(), 0);
    if (d > 0) {
      c.start = E.pickStart(d, S.starts || []);
      pcall(() => p.seekTo(c.start, true));
    } else {
      // még nem ismert a hossz: némítva indul (rejtve), PLAYING-nél ugrunk a véletlen pontra
      c.muted = true; pcall(() => p.mute());
    }
    pcall(() => p.playVideo());
  }
  function onPlayerState(e) {
    const st = e && typeof e.data === 'number' ? e.data : -1;
    YTV.state = st;
    const c = YTV.clip, p = YTV.player;
    if (!c) {
      // nincs futó részlet: ha mégis elindulna (pl. a YouTube saját gombjával), leállítjuk és rejtjük
      if (st === PS.PLAYING || st === PS.BUFFERING) { pcall(() => p.stopVideo()); setVideoVisible(false); }
      return;
    }
    if (st === PS.CUED) { if (c.pending && YTV.cued === c.id) startClipNow(); return; }
    if (st === PS.PLAYING) {
      if (!c.began) {
        if (c.start == null) {
          const d = pcall(() => p.getDuration(), 0);
          c.start = d > 0 ? E.pickStart(d, S.starts || []) : pcall(() => p.getCurrentTime(), 0);
          if (d > 0) { pcall(() => p.seekTo(c.start, true)); return; }
        }
        const ct = pcall(() => p.getCurrentTime(), c.start);
        if (Math.abs(ct - c.start) > 3 && c.seeks < 3) { c.seeks++; pcall(() => p.seekTo(c.start, true)); return; }
        c.began = true;
        clearTimeout(c.fbT); clearTimeout(c.toT);
        if (c.muted) { pcall(() => p.unMute()); c.muted = false; }
        c.last = performance.now();
        setVideoVisible(true);
        $('fb-hint').hidden = true;
        c.iv = setInterval(tickClip, 100);
        render();
      } else c.last = performance.now();
      return;
    }
    if (st === PS.ENDED && c.began) endClip(true);
  }
  function tickClip() {
    const c = YTV.clip; if (!c || !c.began) return;
    const now = performance.now();
    if (YTV.state === PS.PLAYING) c.el += now - c.last;
    c.last = now;
    $('cbar-fill').style.width = Math.min(100, c.el / CLIP_MS * 100).toFixed(1) + '%';
    if (c.el >= CLIP_MS) endClip(true);
  }
  function clearClip() {
    const c = YTV.clip; if (!c) return;
    clearTimeout(c.fbT); clearTimeout(c.toT); clearInterval(c.iv);
    YTV.clip = null;
    $('fb-hint').hidden = true;
  }
  function endClip(done) {
    const c = YTV.clip; if (!c) return;
    clearClip();
    pcall(() => YTV.player.stopVideo());
    if (c.muted) pcall(() => YTV.player.unMute());
    setVideoVisible(false);
    if (done && S && S.film && S.film.id === c.id) {
      S.clips++;
      S.starts.push(c.start);
      if (S.phase === 'ready') S.phase = 'guess';
      save();
    }
    $('cbar-fill').style.width = done ? '100%' : '0%';
    render();
  }
  const abortClip = () => { if (YTV.clip) endClip(false); };

  // iOS: ha ~3 mp alatt nem indul, megmutatjuk a lejátszót, hogy a YouTube saját ▶ gombjára lehessen koppintani.
  function showFallback() {
    const c = YTV.clip; if (!c || c.began) return;
    c.fb = true;
    if (YTV.ready && YTV.cued === c.id) {
      setVideoVisible(true);
      $('fb-hint').hidden = false;
    }
    render();
  }
  function clipTimeout() {
    const c = YTV.clip; if (!c || c.began) return;
    if (!YTV.ready) {
      // maga a lejátszó nem töltődött be: nem a film hibája
      endClip(false);
      toast('A YouTube lejátszó nem töltődött be. Próbáld újra!', 'bad');
      return;
    }
    if (c.fb && (YTV.state === PS.CUED || YTV.state === PS.PAUSED || YTV.state === PS.UNSTARTED)) {
      // betöltődött, csak a koppintásra vár (iOS) — várunk tovább
      c.toT = setTimeout(clipTimeout, LOAD_TIMEOUT_MS);
      return;
    }
    filmFailed(c.id);
  }
  function onPlayerError(e) {
    const code = e && e.data;
    const id = YTV.cued;
    if (!YT_ERR[code] && code != null) { /* ismeretlen kód: ugyanúgy kezeljük */ }
    if (!S || !S.film || S.film.id !== id) { markBad(id); return; }
    if (S.phase === 'ready' || YTV.clip) filmFailed(id);
    else markBad(id);
  }
  // A film nem játszható le: megjelöljük, és jön a következő — a játékosnak ez nem kerül semmibe.
  function filmFailed(id) {
    markBad(id);
    clearClip();
    pcall(() => YTV.player.stopVideo());
    setVideoVisible(false);
    toast('Ez a részlet most nem elérhető – jön a következő');
    if (!S || S.over || !S.film || S.film.id !== id) { render(); return; }
    YTV.cued = YTV.cued === id ? null : YTV.cued; // újra kell tölteni, ha mégis visszajönne
    newFilm();
    render();
  }

  // =====================================================================
  // Játékmenet
  // =====================================================================
  function newFilm() {
    const f = E.pickFilm(S, ctx());
    if (!f) { S.film = null; return; }
    E.setFilm(S, f, ctx());
    save();
    cue(S.film.id);
  }

  function startGame(o) {
    abortClip();
    S = E.newGame({ mode: o.mode, names: o.names, rounds: o.rounds, ans: o.ans || set.ans, set: { from: set.from, to: set.to, src: set.src } });
    newFilm();
    if (!S.film) { S = null; toast('Nincs a beállításoknak megfelelő film.', 'bad'); return; }
    only(null);
    if (S.mode === 'party') { S.hand = true; save(); }
    render();
    if (S.hand) openHand();
  }

  function choose(id) {
    if (!S || S.phase !== 'guess' || S.ans !== 'choice' || YTV.clip) return;
    const ok = id === S.film.id;
    E.answer(S, ok, id);
    afterAnswer(ok);
  }
  function honorReveal() {
    if (!S || S.phase !== 'guess' || S.ans !== 'honor' || YTV.clip) return;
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
    abortClip();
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
  function renderScreen() {
    const f = S.film, c = YTV.clip;
    const rv = S.phase === 'judge' || S.phase === 'reveal';
    $('ph-idle').hidden = rv;
    $('ph-rv').hidden = !rv;
    if (rv) {
      $('rv-year').textContent = f.y;
      $('rv-t').textContent = f.f;
      $('rv-t').classList.toggle('lg', f.f.length > 30);
      $('rv-o').textContent = E.showsOrig(f) ? f.fo : '';
      $('rv-bg').style.backgroundImage = 'url("https://i.ytimg.com/vi/' + f.id + '/mqdefault.jpg")';
      $('rv-link').href = 'https://www.youtube.com/watch?v=' + f.id;
      return;
    }
    const pb = $('play-btn');
    const canMore = S.phase === 'guess' && S.clips < E.MAX_CLIPS;
    pb.hidden = !(S.phase === 'ready' || canMore || c);
    pb.classList.toggle('loading', !!c);
    pb.classList.toggle('small', S.phase === 'guess');
    pb.classList.toggle('pulse', S.phase === 'ready' && !c);
    pb.setAttribute('aria-label', S.phase === 'guess' ? 'Még egy részlet' : 'Részlet lejátszása');
    let l;
    if (c) l = c.fb ? 'Indítsd el a videót…' : 'Betöltés…';
    else if (S.phase === 'ready') l = YTV.apiFailed && !YTV.api ? 'A lejátszó nem érhető el — koppints az újrapróbáláshoz' : 'Koppints: <b>5 másodperc</b> a filmből';
    else if (canMore) l = 'Még egy részlet: <b>' + E.pointsFor(S.clips + 1) + ' pont</b> jár érte';
    else l = 'Elfogyott a 3 részlet';
    $('ph-l').innerHTML = l;
  }
  function renderClipRow() {
    const pips = $('pips').children, c = YTV.clip;
    for (let i = 0; i < 3; i++) {
      pips[i].className = i < S.clips ? 'on' : (c && i === S.clips ? 'now' : '');
    }
    if (!c) $('cbar-fill').style.width = S.clips > 0 ? '100%' : '0%';
    let v;
    if (S.phase === 'reveal') v = S.ok ? '<b>+' + S.pts + '</b> pont' : '0 pont';
    else if (S.phase === 'judge') v = '<b>' + E.pointsFor(S.clips) + '</b> pont';
    else if (c) v = (S.clips + 1) + '. részlet';
    else if (S.phase === 'ready') v = '<b>3</b> pont';
    else v = '<b>' + E.pointsFor(S.clips) + '</b> pont';
    $('cval').innerHTML = v;
  }
  function optHtml(o, cls, dis) {
    const len = o.f.length;
    if (len > 50) cls = (cls ? cls + ' ' : '') + 'xl'; else if (len > 24) cls = (cls ? cls + ' ' : '') + 'lg';
    return '<button class="ob' + (cls ? ' ' + cls : '') + '" data-id="' + esc(o.id) + '"' + (dis ? ' disabled' : '') + '><b>' + esc(o.f) + '</b>' + (E.showsOrig(o) ? '<small>' + esc(o.fo) + '</small>' : '') + '</button>';
  }
  function resultHtml(chip) {
    const f = S.film;
    const cls = chip ? 'res-chip' : 'res';
    if (S.ok) {
      const t = S.pts === 3 ? 'Telitalálat!' : S.pts === 2 ? 'Eltalálta!' : 'Meglett!';
      return chip ? '<div class="' + cls + ' good"><b>' + t + '</b><small>+' + S.pts + ' pont · ' + S.clips + ' részletből</small></div>'
        : '<div class="' + cls + ' good">' + t + ' +' + S.pts + ' pont<small>' + S.clips + ' részletből</small></div>';
    }
    return chip ? '<div class="' + cls + ' bad"><b>Nem talált</b><small>0 pont</small></div>'
      : '<div class="' + cls + ' bad">Nem talált — 0 pont<small>A film: ' + esc(f.f) + ' (' + f.y + ')</small></div>';
  }
  function renderStage() {
    const st = $('stage'), c = YTV.clip;
    let h = '';
    if (S.phase === 'ready') {
      h = '<p class="hint"><span class="ico">🎬</span>Nézd meg az <b>5 másodperces</b> részletet, aztán ' +
        (S.ans === 'honor' ? '<b>mondd ki hangosan</b> a film címét!' : 'válaszd ki, <b>melyik film</b> ez!') + '</p>';
    } else if (S.phase === 'guess' && S.ans === 'choice') {
      h = '<p class="q">' + (c ? 'Figyelj…' : 'Melyik film ez?') + '</p><div class="opts' + (c ? ' wait' : '') + '">' + S.opts.map((o) => optHtml(o, '', !!c)).join('') + '</div>';
    } else if (S.phase === 'guess') {
      h = '<p class="hint"><span class="ico">🗣️</span><b>Mondd ki hangosan</b> a film címét, aztán fedd fel!</p>';
    } else if (S.phase === 'judge') {
      h = '<p class="hint">' + (S.mode === 'party' ? '<b>' + esc(P().name) + '</b> kimondta a helyes címet?' : 'Kimondtad a helyes címet?') + '</p>' +
        '<div class="judge"><button class="btn btn-good" id="j-yes">' + (S.mode === 'party' ? 'Eltalálta' : 'Eltaláltam') + '</button><button class="btn btn-bad" id="j-no">' + (S.mode === 'party' ? 'Nem találta' : 'Nem találtam') + '</button></div>';
    } else if (S.phase === 'reveal') {
      if (S.ans === 'choice') {
        // választós: a zöld/piros eredmény a gombok mellett, az alsó sávban (így kis kijelzőn is elfér)
        h = '<p class="q">' + (S.ok ? 'Helyes válasz' : 'A helyes válasz zölddel') + '</p><div class="opts done">' + S.opts.map((o) => optHtml(o, o.id === S.film.id ? 'right' : (o.id === S.pick ? 'wrong' : ''), true)).join('') + '</div>';
      } else h = resultHtml(false);
    }
    st.innerHTML = h;
  }
  function renderBar() {
    const b = $('bar'), c = YTV.clip;
    let h = '';
    if (c && c.fb && !c.began) {
      // iOS-tartalék: ha a YouTube saját gombjával sem indul, ingyen lehet továbblépni
      h = '<button class="btn btn-secondary" id="b-skip"><span>Nem indul?</span><small>Következő film — nem kerül pontba</small></button>';
    } else if (S.phase === 'ready') {
      h = '<button class="btn btn-primary" id="b-play"' + (c ? ' disabled' : '') + '>' + (c ? 'Lejátszás…' : '▶ Részlet lejátszása') + '</button>';
    } else if (S.phase === 'guess') {
      const more = S.clips < E.MAX_CLIPS;
      const lab = more ? '<span>Még egy részlet</span><small>' + (S.clips + 1) + '/3 · ezután ' + E.pointsFor(S.clips + 1) + ' pont jár</small>' : '<span>Nincs több részlet</span><small>3/3</small>';
      h = '<button class="btn btn-secondary" id="b-more"' + (more && !c ? '' : ' disabled') + '>' + lab + '</button>';
      if (S.ans === 'honor') h += '<button class="btn btn-primary" id="b-reveal"' + (c ? ' disabled' : '') + '>Felfedés</button>';
    } else if (S.phase === 'reveal') {
      const last = S.turn + 1 >= E.turnsTotal(S);
      h = (S.ans === 'choice' ? resultHtml(true) : '') + '<button class="btn btn-primary" id="b-next">' + (last ? 'Eredmény' : 'Tovább') + '</button>';
    }
    b.innerHTML = h;
  }
  function render() {
    if (!S || !S.film) return;
    renderTop(); renderPbar(); renderScreen(); renderClipRow(); renderStage(); renderBar();
  }

  // ---------- események ----------
  $('play-btn').onclick = () => { if (YTV.apiFailed && !YTV.api && !YTV.clip) { loadApi(); toast('Újrapróbálom…'); return; } playClip(); };
  $('bar').addEventListener('click', (e) => {
    const t = e.target.closest('button'); if (!t || t.disabled) return;
    if (t.id === 'b-play' || t.id === 'b-more') playClip();
    else if (t.id === 'b-reveal') honorReveal();
    else if (t.id === 'b-next') next();
    else if (t.id === 'b-skip' && YTV.clip) filmFailed(YTV.clip.id);
  });
  $('stage').addEventListener('click', (e) => {
    const t = e.target.closest('button'); if (!t || t.disabled) return;
    if (t.classList.contains('ob')) choose(t.dataset.id);
    else if (t.id === 'j-yes') judge(true);
    else if (t.id === 'j-no') judge(false);
  });
  $('rv-link').addEventListener('click', () => { abortClip(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) abortClip(); });

  // ---------- menü ----------
  function scoreRows(list, endMode) {
    return list.map((p) => '<div class="srow' + (endMode && p.rank === 0 ? ' win' : '') + '" style="--pc:' + p.color + '">' +
      (endMode ? '<span class="rk">' + (p.rank + 1) + '.</span>' : '') + '<i></i><span>' + esc(p.name) + '</span>' +
      '<small>' + p.t3 + '× 3p</small><b>' + p.sc + ' p</b></div>').join('');
  }
  function openMenu() {
    abortClip();
    if (!S) return;
    $('menu-table').innerHTML = S.mode === 'party' ? scoreRows(E.standings(S), false)
      : '<div class="srow" style="--pc:#F97316"><i></i><span>' + (S.turn + 1) + '. film / ' + S.rounds + '</span><b>' + S.players[0].sc + ' pont</b></div>';
    save();
    show('ov-menu');
  }
  $('menu-btn').onclick = () => { sfx.tap(); openMenu(); };
  $('resume-btn').onclick = () => { hide('ov-menu'); if (S && S.hand && $('ov-hand').hidden) openHand(); };
  $('quit-btn').onclick = () => { abortClip(); save(); S = null; showStart(); };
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
      $('end-sub').textContent = rec ? 'Új rekord! 🎉' : 'Rekord: ' + store.get('best', 0) + ' pont · legfeljebb ' + (S.rounds * 3) + ' pont';
      $('end-table').innerHTML = '<div class="srow" style="--pc:#F97316"><i></i><span>Eltalált filmek</span><b>' + S.players[0].hits + ' / ' + S.rounds + '</b></div>' +
        '<div class="srow" style="--pc:#FACC15"><i></i><span>Telitalálat (3 pont)</span><b>' + S.players[0].t3 + '</b></div>';
      $('again-btn').textContent = 'Új játék';
    } else {
      const st = E.standings(S);
      const winners = st.filter((p) => p.rank === 0);
      $('end-title').textContent = winners.length > 1 ? 'Döntetlen!' : winners[0].name + ' nyert!';
      $('end-sub').textContent = winners.length > 1 ? winners.map((p) => p.name).join(', ') + ' holtversenyben' : winners[0].sc + ' pont' + (st[1] && st[1].sc === winners[0].sc ? ' · több telitalálattal' : '');
      $('end-table').innerHTML = scoreRows(st, true);
      $('again-btn').textContent = 'Visszavágó';
    }
    only('ov-end');
  }
  $('again-btn').onclick = () => { if (lastGame) startGame(lastGame); };
  $('end-menu').onclick = () => { S = null; showStart(); };

  // ---------- kezdőképernyő ----------
  function showStart() {
    abortClip();
    const sv = store.get('save', null);
    const ok = sv && sv.v === 1 && !sv.over && sv.film && sv.players && sv.players.length;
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
    if (!sv || !sv.film) { showStart(); return; }
    S = sv;
    if (!Array.isArray(S.starts)) S.starts = [];
    if (S.phase === 'judge' && S.ans !== 'honor') S.phase = 'guess';
    only(null);
    if (S.phase === 'ready' || S.phase === 'guess') cue(S.film.id);
    render();
    if (S.mode === 'party' && S.hand) openHand();
  };
  function confirmNew(cb) {
    if (store.get('save', null)) confirmBox('Új játék?', 'A mentett játék elvész.', 'Új játék', cb);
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
    loadApi(); // előre betöltjük az API-t, hogy az első ▶ gyors legyen
  });

  // tesztekhez
  window.__fp = {
    get state() { return S; },
    get S() { return S; },
    get films() { return FILMS; },
    yt: YTV,
    E,
    ready,
    start(o) { return ready.then(() => startGame(Object.assign({ mode: 'solo' }, o || {}))); },
    render,
    playClip,
    badMap,
  };
})();
