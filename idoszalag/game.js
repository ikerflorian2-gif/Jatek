// Időszalag — felület: társasjáték egy telefonon (1–8 fő) és egyjátékos mód.
(function () {
  'use strict';
  const E = window.IDO_E;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const store = {
    get(k, d) { try { const v = localStorage.getItem('ido:' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('ido:' + k, JSON.stringify(v)); } catch (e) {} },
    del(k) { try { localStorage.removeItem('ido:' + k); } catch (e) {} },
  };
  const MODE_NAME = { zene: 'Zene', film: 'Filmzene', mix: 'Vegyes' };
  const YEAR_MIN = 1930, YEAR_NOW = 2029;

  // ---------- pakli ----------
  let NORM = { z: [], f: [] };
  const ready = new Promise((res) => {
    if (window.IDO_DECKS) return res();
    const s = document.createElement('script');
    s.src = 'decks.sample.js?v=1';
    s.onload = () => res(); s.onerror = () => res();
    document.head.appendChild(s);
  }).then(() => { NORM = E.normalize(window.IDO_DECKS || {}); });

  // ---------- beállítások ----------
  const set = Object.assign({ from: 1950, to: YEAR_NOW, src: 'mix', sfx: true }, store.get('set', {}));
  const prefs = Object.assign({ mode: 'zene', target: 10, names: ['', '', ''], smode: 'zene' }, store.get('prefs', {}));
  const saveSet = () => store.set('set', set);
  const savePrefs = () => store.set('prefs', prefs);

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
    place() { tone(330, 0.08, 'triangle', 0.08); tone(495, 0.1, 'triangle', 0.07, null, 0.06); },
    good() { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.18, 'triangle', 0.09, null, i * 0.08)); },
    bad() { tone(220, 0.35, 'sawtooth', 0.06, 110); },
    coin() { tone(988, 0.08, 'square', 0.04); tone(1319, 0.22, 'square', 0.04, null, 0.07); },
    win() { [523, 659, 784, 659, 784, 1047].forEach((f, i) => tone(f, 0.22, 'triangle', 0.09, null, i * 0.11)); },
  };

  // ---------- állapot ----------
  let S = null; // engine-állapot (mentve)
  const ui = { sel: null, chp: null, chsel: null, failed: false, fresh: null };
  const save = () => { if (S && !S.over) store.set('save', S); };
  const P = () => S.players[S.cur];
  const kindOf = (c) => (c && c.k === 'f' ? 'f' : 'z');

  // ---------- toast ----------
  function toast(msg, cls) {
    const t = document.createElement('div');
    t.className = 'toast' + (cls ? ' ' + cls : '');
    t.textContent = msg;
    $('toasts').appendChild(t);
    setTimeout(() => t.remove(), 2900);
  }

  // ---------- overlay-ek ----------
  const OVS = ['ov-start', 'ov-setup', 'ov-settings', 'ov-rules', 'ov-menu', 'ov-hand', 'ov-ch', 'ov-all', 'ov-confirm', 'ov-end'];
  const stack = [];
  let zTop = 100;
  function show(id) { const el = $(id); el.hidden = false; el.style.zIndex = ++zTop; if (stack[stack.length - 1] !== id) stack.push(id); }
  function hide(id) { $(id).hidden = true; const i = stack.lastIndexOf(id); if (i >= 0) stack.splice(i, 1); }
  function only(id) { OVS.forEach((o) => { if (o !== id) $(o).hidden = true; }); stack.length = 0; if (id) show(id); }
  let cfCb = null;
  function confirmBox(title, sub, yes, cb) {
    $('cf-title').textContent = title; $('cf-sub').textContent = sub; $('cf-yes').textContent = yes;
    cfCb = cb; show('ov-confirm');
  }
  $('cf-yes').onclick = () => { hide('ov-confirm'); const f = cfCb; cfCb = null; if (f) f(); };
  $('cf-no').onclick = () => { hide('ov-confirm'); cfCb = null; };

  // ---------- hang lejátszása ----------
  const aud = $('aud');
  let audKey = null, audTried = false, rafId = 0;
  const cardKey = (c) => c ? E.keyOf(c) : null;
  const playBtn = $('play-btn'), disc = $('disc');

  function setPlayUI() {
    const playing = !aud.paused && !aud.ended;
    playBtn.classList.toggle('playing', playing && !playBtn.classList.contains('loading'));
    disc.classList.toggle('spin', playing);
    if (playing) playBtn.classList.remove('pulse');
  }
  function setLoading(on) { playBtn.classList.toggle('loading', !!on); setPlayUI(); }
  function tick() {
    const d = isFinite(aud.duration) && aud.duration > 0 ? aud.duration : 30;
    const t = Math.min(aud.currentTime || 0, d);
    $('tbar-fill').style.width = (t / d * 100).toFixed(2) + '%';
    const left = Math.max(0, Math.ceil(d - t));
    $('tnum').textContent = '0:' + String(left).padStart(2, '0');
    if (!aud.paused && !aud.ended) rafId = requestAnimationFrame(tick); else rafId = 0;
  }
  function startTick() { if (!rafId) rafId = requestAnimationFrame(tick); }
  function resetTimer() { $('tbar-fill').style.width = '0%'; $('tnum').textContent = '0:30'; }

  function loadCard(c) {
    audKey = cardKey(c); audTried = false; ui.failed = false; errSrc = null;
    if (c.p) aud.src = c.p; else aud.removeAttribute('src');
    resetTimer();
  }
  function playCurrent(fromStart) {
    const c = S && S.card; if (!c) return;
    ac();
    if (audKey !== cardKey(c)) loadCard(c);
    if (!c.p) { refreshUrl(c); return; }
    if (fromStart || aud.ended) { try { aud.currentTime = 0; } catch (e) {} }
    setLoading(aud.readyState < 3);
    const pr = aud.play();
    if (pr && pr.catch) pr.catch((err) => {
      if (err && err.name === 'AbortError') return;
      if (err && err.name === 'NotAllowedError') { setLoading(false); toast('Koppints a ▶ gombra a lejátszáshoz.'); return; }
      onAudError();
    });
    startTick();
  }
  function stopAudio() { try { aud.pause(); } catch (e) {} setLoading(false); setPlayUI(); }
  let errSrc = null;
  function onAudError() {
    const c = S && S.card;
    if (!c || audKey !== cardKey(c)) return;
    // ugyanarra a forrásra a hibaesemény és a play() elutasítása is jöhet: csak egyszer kezeljük
    const src = aud.getAttribute('src') || '';
    if (src && src === errSrc) return;
    errSrc = src;
    if (!audTried && c.id) { audTried = true; refreshUrl(c); return; }
    failed();
  }
  function refreshUrl(c) {
    audTried = true; setLoading(true);
    const key = cardKey(c);
    fetch('https://itunes.apple.com/lookup?id=' + encodeURIComponent(c.id) + '&country=hu')
      .then((r) => r.json())
      .then((d) => {
        if (!S || !S.card || cardKey(S.card) !== key) return;
        const r = d && d.results && d.results.find((x) => x.previewUrl);
        if (!r) throw new Error('nincs előnézet');
        S.card.p = r.previewUrl; save();
        aud.src = r.previewUrl;
        const pr = aud.play();
        if (pr && pr.catch) pr.catch((err) => {
          if (err && err.name === 'NotAllowedError') { setLoading(false); toast('Koppints a ▶ gombra a lejátszáshoz.'); }
          else if (!err || err.name !== 'AbortError') failed();
        });
        startTick();
      })
      .catch(() => { if (S && S.card && cardKey(S.card) === key) failed(); });
  }
  function failed() {
    setLoading(false); setPlayUI();
    if (ui.failed) return;
    ui.failed = true;
    toast('Ez a dal most nem tölthető be. Kérj helyette másikat (ingyen).', 'bad');
    renderStage();
  }
  aud.addEventListener('playing', () => { setLoading(false); setPlayUI(); startTick(); if (ui.failed && S && S.phase === 'listen') { ui.failed = false; renderStage(); } });
  aud.addEventListener('waiting', () => setLoading(true));
  aud.addEventListener('pause', setPlayUI);
  aud.addEventListener('ended', () => { setPlayUI(); tick(); });
  aud.addEventListener('timeupdate', () => { if (!rafId) tick(); });
  aud.addEventListener('error', () => { if (aud.getAttribute('src')) onAudError(); });

  playBtn.onclick = () => {
    if (!S || !S.card) return;
    if (!aud.paused && !aud.ended && audKey === cardKey(S.card)) { stopAudio(); return; }
    playCurrent(false);
  };
  $('replay-btn').onclick = () => { if (S && S.card) playCurrent(true); };

  // ---------- méretezés ----------
  function fit() {
    const st = $('stage');
    const h = st.clientHeight, w = st.clientWidth;
    const pv = $('pview'), dw = $('disc-wrap');
    if (!pv.hidden) {
      const other = pv.offsetHeight - dw.offsetHeight;
      const d = Math.max(72, Math.min(230, h - other - 10, w - 60));
      document.documentElement.style.setProperty('--disc', Math.floor(d) + 'px');
    }
    const a = Math.max(76, Math.min(160, h - 70, (w - 28) * 0.42));
    document.documentElement.style.setProperty('--art', Math.floor(a) + 'px');
  }
  window.addEventListener('resize', fit);

  // ---------- megjelenítés ----------
  const hue = (y) => ((Math.floor(y / 10) - 195) * 47 + 210 + 3600) % 360;
  const ICO_NOTE = '<svg class="ico" viewBox="0 0 24 24"><path d="M9 4v11.3A3.5 3.5 0 1 0 11 18V8.5l8-2v7.8A3.5 3.5 0 1 0 21 17V2z" fill="currentColor"/></svg>';
  const ICO_FILM = '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="7.5" r="1.8" fill="currentColor"/><circle cx="12" cy="16.5" r="1.8" fill="currentColor"/><circle cx="7.5" cy="12" r="1.8" fill="currentColor"/><circle cx="16.5" cy="12" r="1.8" fill="currentColor"/></svg>';
  const coins = (n) => '<span class="pc-t"><i class="coin"></i>' + n + '</span>';
  const HEART = '<svg class="heart" viewBox="0 0 24 24"><path d="M12 21s-7.5-4.6-9.6-9.3C.9 8.2 3 4.5 6.6 4.5c2.2 0 3.7 1.2 5.4 3.1 1.7-1.9 3.2-3.1 5.4-3.1 3.6 0 5.7 3.7 4.2 7.2C19.5 16.4 12 21 12 21z" fill="currentColor"/></svg>';
  const hearts = (n) => '<span class="lives">' + [0, 1, 2].map((i) => HEART.replace('class="heart"', 'class="heart' + (i < n ? '' : ' off') + '"')).join('') + '</span>';

  function cardHTML(c, cls) {
    const film = c.k === 'f';
    const title = film ? c.f : c.t;
    const sub = film ? (c.fo && c.fo !== c.f ? c.fo : 'film') : c.a;
    return '<div class="tc' + (cls ? ' ' + cls : '') + '" style="--h:' + hue(c.y) + '">' + (film ? ICO_FILM : ICO_NOTE) +
      '<div class="y">' + c.y + '</div><div class="t">' + esc(title) + '</div><div class="a">' + esc(sub) + '</div></div>';
  }

  function renderTop() {
    if (!S) return;
    if (S.solo) {
      $('top-t').textContent = 'Egyedül · ' + MODE_NAME[S.mode];
      const best = store.get('best:' + S.mode, 0);
      $('top-s').textContent = best ? 'Rekord: ' + best + ' pont' : 'Építsd a leghosszabb idővonalat!';
    } else {
      $('top-t').textContent = P().name + ' köre';
      $('top-s').textContent = MODE_NAME[S.mode] + ' · ' + S.target + ' kártyáig';
    }
  }
  function renderPbar() {
    const b = $('pbar');
    if (S.solo) {
      const p = S.players[0];
      b.innerHTML =
        '<div class="pc" style="--pc:#C084FC"><span class="pc-nm">Pont</span><div class="pc-row"><span class="pc-c">' + S.score + '</span></div></div>' +
        '<div class="pc" style="--pc:#F87171"><span class="pc-nm">Élet</span><div class="pc-row">' + hearts(S.lives) + '</div></div>' +
        '<div class="pc" style="--pc:#FBBF24"><span class="pc-nm">Zseton</span><div class="pc-row">' + coins(p.tok) + '</div></div>';
      return;
    }
    const chs = new Set(S.ch.map((c) => c.p));
    b.innerHTML = S.players.map((p, i) =>
      '<button class="pc' + (i === S.cur ? ' cur' : '') + '" data-p="' + i + '" style="--pc:' + p.color + '">' +
      (chs.has(i) ? '<span class="chf">támad</span>' : '') +
      '<span class="pc-nm">' + esc(p.name) + '</span><div class="pc-row"><span class="pc-c">' + p.tl.length + '<small>/' + S.target + '</small></span>' + coins(p.tok) + '</div></button>').join('');
    const cur = b.querySelector('.pc.cur');
    if (cur) { const l = cur.offsetLeft - (b.clientWidth - cur.offsetWidth) / 2; b.scrollLeft = Math.max(0, l); }
  }
  $('pbar').addEventListener('click', (e) => { if (e.target.closest('.pc[data-p]')) openAll(); });

  function renderStage() {
    const rv = S.phase === 'reveal';
    $('pview').hidden = rv; $('rview').hidden = !rv;
    if (rv) return renderReveal();
    const c = S.card;
    const film = kindOf(c) === 'f';
    disc.classList.toggle('film', film);
    playBtn.setAttribute('aria-label', 'Lejátszás');
    $('kind').innerHTML = film ? '<b>Filmzene</b> · mikor mutatták be a filmet?' : '<b>Dal</b> · mikor jelent meg?';
    const listen = S.phase === 'listen';
    const sk = $('skip-btn'), by = $('buy-btn');
    $('tok-row').hidden = !listen;
    if (ui.failed) {
      sk.innerHTML = '<span>Másik dalt kérek</span><em class="cost">ingyen</em>';
      sk.disabled = false;
    } else {
      sk.innerHTML = '<span>Kihagyom</span><em class="cost">−1<i class="coin"></i></em>';
      sk.disabled = !E.canSkip(S);
    }
    by.hidden = S.solo;
    by.disabled = !E.canBuy(S);
    if (listen && aud.paused) playBtn.classList.add('pulse');
    fit();
  }

  function renderReveal() {
    const c = S.card, r = S.res, film = c.k === 'f';
    const url = c.u || (c.id ? 'https://music.apple.com/hu/song/' + c.id : '');
    const a = $('rv-art');
    if (url) a.href = url; else a.removeAttribute('href');
    const img = $('rv-img');
    if (img.dataset.src !== (c.art || '')) {
      img.dataset.src = c.art || '';
      img.style.opacity = '0';
      img.onload = () => { img.style.opacity = '1'; };
      img.onerror = () => { img.style.opacity = '0'; };
      img.removeAttribute('src');
      if (c.art) img.src = c.art;
    }
    $('rv-year').textContent = c.y;
    if (film) {
      $('rv-t').textContent = c.f;
      $('rv-a').textContent = c.fo && c.fo !== c.f ? c.fo : 'film';
      $('rv-x').textContent = '♪ ' + c.t + (c.a ? ' – ' + c.a : '');
    } else {
      $('rv-t').textContent = c.t;
      $('rv-a').textContent = c.a;
      $('rv-x').textContent = '';
    }
    const res = $('rv-res');
    let txt, cls;
    if (S.solo) {
      if (r.ok) { txt = '✓ Jó helyre tetted! +1 pont'; cls = 'good'; }
      else { txt = S.lives > 0 ? '✗ Nem jó hely. −1 élet' : '✗ Nem jó hely. Elfogyott az életed!'; cls = 'bad'; }
    } else if (r.ok) { txt = '✓ Jó helyen van! ' + P().name + ' megtartja.'; cls = 'good'; }
    else if (r.to >= 0) { txt = '⚔ ' + S.players[r.to].name + ' eltalálta, és elnyerte a kártyát!'; cls = 'steal'; }
    else { txt = '✗ Nem jó hely. A kártya kiesik.'; cls = 'bad'; }
    res.textContent = txt; res.className = 'rv-res ' + cls;
    fit();
  }

  function gapEl(g, cls, inner) {
    return '<button class="gap' + (cls ? ' ' + cls : '') + '" data-g="' + g + '" aria-label="Hely ' + (g + 1) + '">' + (inner || '') + '</button>';
  }
  function flagFor(g) {
    const x = S.ch.find((c) => c.g === g); if (!x) return '';
    const p = S.players[x.p];
    return '<span class="flag" style="--fc:' + p.color + '">' + esc(p.name.slice(0, 1).toUpperCase()) + '</span>';
  }
  function renderTL() {
    const me = P(), tl = me.tl, ph = S.phase;
    const box = $('tl');
    let h = '';
    const mystery = '<div class="tc mystery"><div class="q">?</div><div class="ql">' + (ph === 'placed' || ph === 'chgap' ? 'lerakva' : '') + '</div></div>';
    let title = S.solo ? 'Idővonalad' : me.name + ' idővonala';
    let hint = '';
    if (ph === 'reveal' && !S.res.ok) {
      const good = new Set(S.res.good);
      for (let g = 0; g <= tl.length; g++) {
        if (g === S.res.gap) h += '<span class="gap off"></span>' + cardHTML(S.card, 'wrong') + '<span class="gap off"></span>';
        else if (good.has(g)) h += '<span class="gap good-hint off">' + flagFor(g) + '</span>';
        else h += '<span class="gap off">' + flagFor(g) + '</span>';
        if (g < tl.length) h += cardHTML(tl[g]);
      }
      hint = 'A zöld jel mutatja a jó helyet';
    } else if (ph === 'reveal') {
      for (let i = 0; i < tl.length; i++) {
        h += '<span class="gap off"></span>' + cardHTML(tl[i], i === S.res.gap ? 'right new' : '');
      }
      h += '<span class="gap off"></span>';
      hint = tl.length + ' kártya';
    } else {
      const chmode = ph === 'chgap';
      const free = chmode ? new Set(E.freeChallengeGaps(S)) : null;
      for (let g = 0; g <= tl.length; g++) {
        if (ph === 'listen') {
          h += g === ui.sel ? gapEl(g, 'sel', '<span class="slot">?</span>') : gapEl(g, '');
        } else if (g === S.gap) {
          h += '<span class="gap off"></span>' + mystery + '<span class="gap off"></span>';
        } else if (chmode) {
          const fc = S.players[ui.chp].color;
          if (!free.has(g)) h += '<span class="gap off chg" style="--fc:' + (S.players[(S.ch.find((c) => c.g === g) || {}).p] || {}).color + '">' + flagFor(g) + '</span>';
          else if (g === ui.chsel) h += gapEl(g, 'sel chg', '<span class="slot">?</span>').replace('class="gap', 'style="--fc:' + fc + '" class="gap');
          else h += gapEl(g, '');
        } else {
          const f = flagFor(g);
          h += f ? '<span class="gap off chg" style="--fc:' + S.players[S.ch.find((c) => c.g === g).p].color + '">' + f + '</span>' : '<span class="gap off"></span>';
        }
        if (g < tl.length) h += cardHTML(tl[g], ui.fresh && E.keyOf(tl[g]) === ui.fresh ? 'new' : '');
      }
      if (ph === 'listen') hint = ui.sel == null ? 'Koppints egy + helyre' : 'Ide kerül? Erősítsd meg lent';
      if (ph === 'placed') hint = S.solo ? '' : (S.ch.length ? S.ch.length + ' támadás' : 'Most lehet támadni');
      if (ph === 'chgap') { title = S.players[ui.chp].name + ' tippje'; hint = 'Válassz egy másik helyet'; }
    }
    box.innerHTML = h;
    $('tl-title').textContent = title;
    $('tl-hint').textContent = hint;
    ui.fresh = null;
    // a lényeges elem középre görgetése
    const focus = box.querySelector('.gap.sel, .tc.mystery, .tc.wrong, .tc.right');
    if (focus) {
      const prev = box.style.scrollBehavior; box.style.scrollBehavior = 'auto';
      box.scrollLeft = Math.max(0, focus.offsetLeft - (box.clientWidth - focus.offsetWidth) / 2);
      box.style.scrollBehavior = prev;
    }
  }
  $('tl').addEventListener('click', (e) => {
    const g = e.target.closest('button.gap'); if (!g || !S) return;
    const n = +g.dataset.g;
    if (S.phase === 'listen') { ui.sel = ui.sel === n ? null : n; sfx.tap(); renderTL(); renderBar(); }
    else if (S.phase === 'chgap') { ui.chsel = ui.chsel === n ? null : n; sfx.tap(); renderTL(); renderBar(); }
  });

  function renderBar() {
    const b = $('bar');
    b.className = 'bar';
    const ph = S.phase;
    if (ph === 'listen') {
      b.innerHTML = '<button class="btn btn-primary" id="b-place"' + (ui.sel == null ? ' disabled' : '') + '>Ide teszem</button>';
      $('b-place').onclick = doPlace;
    } else if (ph === 'placed') {
      const can = E.challengers(S).length > 0 && E.freeChallengeGaps(S).length > 0;
      b.innerHTML = (S.players.length > 1 ? '<button class="btn btn-secondary" id="b-ch"' + (can ? '' : ' disabled') + '>Megtámadom<small>1 zseton</small></button>' : '') +
        '<button class="btn btn-primary" id="b-rev">Felfedés</button>';
      if ($('b-ch')) $('b-ch').onclick = openChallenge;
      $('b-rev').onclick = doReveal;
    } else if (ph === 'chgap') {
      const p = S.players[ui.chp];
      b.innerHTML = '<button class="btn btn-secondary" id="b-chx">Mégse</button><button class="btn btn-primary" id="b-chok"' + (ui.chsel == null ? ' disabled' : '') + ' style="' + (ui.chsel == null ? '' : 'background:' + p.color + ';color:#0F0F13;text-shadow:none') + '">Ide tippelek</button>';
      $('b-chx').onclick = () => { S.phase = 'placed'; ui.chp = null; ui.chsel = null; render(); };
      $('b-chok').onclick = doChallenge;
    } else if (ph === 'reveal') {
      const film = S.card.k === 'f';
      const who = S.solo ? 'Kitaláltad' : 'Kimondta';
      const what = film ? 'a film címét' : 'a címet és az előadót';
      b.className = 'bar wrap';
      const full = P().tok >= E.TOK_MAX;
      b.innerHTML = '<p class="bar-q">' + who + ' felfedés előtt ' + what + '?</p>' +
        '<button class="btn btn-secondary" id="b-no">Nem</button>' +
        '<button class="btn btn-good" id="b-yes">' + (S.solo ? 'Igen' : 'Kitalálta') + '<small>' + (full ? 'max. 5 zseton' : '+1 zseton') + '</small></button>';
      $('b-no').onclick = () => doBonus(false);
      $('b-yes').onclick = () => doBonus(true);
    } else b.innerHTML = '';
    b.querySelectorAll('.btn').forEach((x) => { x.style.flex = '1'; });
  }

  function render() {
    if (!S) return;
    renderTop(); renderPbar(); renderStage(); renderTL(); renderBar();
    fit();
  }

  // ---------- akciók ----------
  function doPlace() {
    if (ui.sel == null) return;
    if (!E.place(S, ui.sel)) return;
    ui.sel = null; sfx.place();
    if (S.solo || S.players.length === 1) { doReveal(); return; }
    save(); render();
  }
  function openChallenge() {
    const cs = E.challengers(S);
    if (!cs.length) return;
    $('ch-list').innerHTML = cs.map((i) => {
      const p = S.players[i];
      return '<button data-p="' + i + '" style="--pc:' + p.color + '"><i></i><span>' + esc(p.name) + '</span><em><i class="coin"></i>' + p.tok + '</em></button>';
    }).join('');
    show('ov-ch');
  }
  $('ch-list').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-p]'); if (!b) return;
    hide('ov-ch');
    ui.chp = +b.dataset.p; ui.chsel = null;
    S.phase = 'chgap'; sfx.tap();
    render();
  });
  $('ch-cancel').onclick = () => hide('ov-ch');
  function doChallenge() {
    if (ui.chsel == null) return;
    S.phase = 'placed';
    if (E.challenge(S, ui.chp, ui.chsel)) { sfx.coin(); toast(S.players[ui.chp].name + ' megtámadta a lerakást!'); }
    ui.chp = null; ui.chsel = null;
    save(); render();
  }
  function doReveal() {
    const r = E.reveal(S); if (!r) return;
    if (r.ok) sfx.good(); else if (r.to >= 0) { sfx.coin(); sfx.good(); } else sfx.bad();
    if (!r.ok && r.to >= 0) { ui.fresh = null; }
    save(); render();
    if (!S.solo && !r.ok && r.to >= 0) setTimeout(() => { const pc = $('pbar').querySelector('[data-p="' + r.to + '"]'); if (pc) pc.classList.add('bump'); }, 50);
  }
  function doBonus(yes) {
    if (!E.bonus(S, yes)) return;
    if (yes) sfx.coin();
    stopAudio();
    E.endTurn(S);
    if (S.over) return gameOver();
    save();
    if (S.solo || S.players.length === 1) { nextTurn(); return; }
    handoff();
  }
  function doSkip() {
    if (S.phase !== 'listen') return;
    const free = ui.failed;
    if (!free && !E.canSkip(S)) return;
    stopAudio();
    const old = E.skip(S, free);
    if (!old) return;
    if (!free) sfx.coin();
    toast((free ? 'Új dal jön. ' : 'Kihagyva: ') + (free ? '' : (old.k === 'f' ? old.f : old.t + ' – ' + old.a) + ' (' + old.y + ')'));
    if (S.over) return gameOver();
    ui.sel = null; loadCard(S.card);
    save(); render();
  }
  $('skip-btn').onclick = doSkip;
  $('buy-btn').onclick = () => {
    if (!E.canBuy(S)) return;
    confirmBox('Kártyát veszel?', '3 zsetonért egy új kártya magától a helyére kerül az idővonaladon. A mostani dalt ettől még le kell raknod.', 'Megveszem', () => {
      const r = E.buy(S); if (!r) return;
      sfx.coin(); sfx.good();
      ui.fresh = E.keyOf(r.card);
      if (ui.sel != null && ui.sel > r.index) ui.sel++;
      else if (ui.sel === r.index) ui.sel = null;
      const c = r.card;
      toast('Megvetted: ' + (c.k === 'f' ? c.f : c.t + ' – ' + c.a) + ' (' + c.y + ')', 'good');
      save(); render();
    });
  };

  function nextTurn() {
    ui.sel = null; ui.chp = null; ui.chsel = null; ui.failed = false;
    if (!E.startTurn(S)) return gameOver();
    loadCard(S.card);
    save(); render();
  }
  function handoff() {
    stopAudio();
    const p = P();
    renderTop(); renderPbar();
    $('hand-dot').style.setProperty('--pc', p.color);
    $('hand-dot').textContent = p.name.slice(0, 1).toUpperCase();
    $('hand-name').textContent = p.name;
    $('hand-sub').innerHTML = 'Kártyák: <b>' + p.tl.length + ' / ' + S.target + '</b> · Zseton: <b>' + p.tok + '</b>' + (S.turn === 0 ? '<br>Mindenki kapott egy felfordított kezdőkártyát.' : '');
    only('ov-hand');
  }
  $('hand-go').onclick = () => { hide('ov-hand'); if (S.phase === 'handoff') nextTurn(); else render(); };
  $('hand-menu').onclick = () => openMenu();

  function gameOver() {
    stopAudio();
    store.del('save');
    sfx.win();
    const t = $('end-table');
    const TROPHY = '<svg viewBox="0 0 64 64"><defs><linearGradient id="tg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FDE68A"/><stop offset="1" stop-color="#F59E0B"/></linearGradient></defs><path d="M18 8h28v12a14 14 0 0 1-28 0z" fill="url(#tg)"/><path d="M18 12H8v4a10 10 0 0 0 10 10M46 12h10v4a10 10 0 0 1-10 10" fill="none" stroke="#F59E0B" stroke-width="4"/><rect x="28" y="34" width="8" height="12" fill="#F59E0B"/><rect x="18" y="46" width="28" height="8" rx="3" fill="url(#tg)"/></svg>';
    $('end-icon').innerHTML = TROPHY;
    if (S.solo) {
      const k = 'best:' + S.mode;
      const best = store.get(k, 0);
      const rec = S.score > best;
      if (rec) store.set(k, S.score);
      $('end-title').textContent = S.score + ' pont';
      $('end-sub').textContent = (S.empty ? 'Elfogyott a pakli. ' : 'Elfogyott az életed. ') + (rec ? 'Új rekord!' : 'Rekord: ' + best + ' pont');
      t.innerHTML = '<div class="srow" style="--pc:#C084FC"><i></i><span>Idővonalad</span><b>' + S.players[0].tl.length + ' kártya</b></div>';
    } else {
      const w = S.winners.map((i) => S.players[i].name);
      $('end-title').textContent = S.players.length === 1 ? w[0] + ' célba ért!' : w.length === 1 ? w[0] + ' nyert!' : 'Döntetlen!';
      $('end-sub').textContent = (S.empty ? 'Elfogyott a pakli. ' : '') + (w.length === 1 ? S.players[S.winners[0]].tl.length + ' kártyával.' : w.join(', ') + ' holtversenyben.');
      const order = S.players.map((p, i) => i).sort((a, b) => S.players[b].tl.length - S.players[a].tl.length || S.players[b].tok - S.players[a].tok);
      t.innerHTML = order.map((i) => {
        const p = S.players[i];
        return '<div class="srow' + (S.winners.indexOf(i) >= 0 ? ' win' : '') + '" style="--pc:' + p.color + '"><i></i><span>' + esc(p.name) + '</span><b>' + p.tl.length + ' kártya</b><em><i class="coin"></i>' + p.tok + '</em></div>';
      }).join('');
    }
    render();
    only('ov-end');
  }
  $('again-btn').onclick = () => { const o = S; startGame(o.solo, o.players.map((p) => p.name), o.mode, o.target); };
  $('end-all').onclick = () => openAll();
  $('end-menu').onclick = () => goStart();

  // ---------- idővonalak ----------
  function openAll() {
    if (!S) return;
    $('all-list').innerHTML = S.players.map((p, i) =>
      '<div class="all-p" style="--pc:' + p.color + '"><h3><i></i>' + esc(S.solo ? 'Idővonalad' : p.name) + '<small>' + p.tl.length + ' kártya ' + coins(p.tok) + '</small></h3>' +
      '<div class="tl">' + p.tl.map((c) => cardHTML(c)).join('') + '</div></div>').join('');
    show('ov-all');
  }
  $('all-btn').onclick = openAll;
  $('all-close').onclick = () => hide('ov-all');

  // ---------- menü ----------
  function openMenu() {
    stopAudio();
    if (!S) return;
    $('menu-table').innerHTML = S.solo
      ? '<div class="srow" style="--pc:#C084FC"><i></i><span>Pont: ' + S.score + '</span>' + hearts(S.lives) + '</div>'
      : S.players.map((p, i) => '<div class="srow" style="--pc:' + p.color + '"><i></i><span>' + esc(p.name) + (i === S.cur ? ' ◂' : '') + '</span><b>' + p.tl.length + '/' + S.target + '</b><em><i class="coin"></i>' + p.tok + '</em></div>').join('');
    show('ov-menu');
  }
  $('menu-btn').onclick = openMenu;
  $('resume-btn').onclick = () => hide('ov-menu');
  $('quit-btn').onclick = () => { save(); goStart(); };
  document.querySelectorAll('.rules-open').forEach((b) => { b.onclick = () => show('ov-rules'); });
  $('rules-close').onclick = () => hide('ov-rules');

  // ---------- kezdőképernyő ----------
  function savedGame() {
    const s = store.get('save', null);
    if (!s || s.v !== 1 || s.over || !Array.isArray(s.players) || !s.players.length) return null;
    return s;
  }
  function goStart() {
    stopAudio();
    const s = savedGame();
    $('continue-btn').hidden = !s;
    if (s) $('continue-sub').textContent = s.solo
      ? 'Egyedül · ' + MODE_NAME[s.mode] + ' · ' + s.score + ' pont'
      : s.players.length + ' játékos · ' + MODE_NAME[s.mode] + ' · ' + s.target + ' kártyáig';
    const b = ['zene', 'film', 'mix'].map((m) => [m, store.get('best:' + m, 0)]).filter((x) => x[1] > 0);
    $('best').innerHTML = b.length ? 'Egyéni rekord: ' + b.map((x) => MODE_NAME[x[0]] + ' <b>' + x[1] + '</b>').join(' · ') : '';
    only('ov-start');
  }
  $('continue-btn').onclick = () => {
    const s = savedGame(); if (!s) return goStart();
    S = s;
    ui.sel = null; ui.chp = null; ui.chsel = null; ui.failed = false;
    if (S.phase === 'chgap') S.phase = 'placed';
    if (S.card) loadCard(S.card);
    only(null);
    render();
    if (S.phase === 'handoff') handoff();
  };

  // ---------- új játék ----------
  let setupSolo = false;
  function openSetup(solo) {
    setupSolo = solo;
    $('setup-title').textContent = solo ? 'Egyedül' : 'Társasjáték';
    $('names-box').hidden = solo;
    $('target-opt').hidden = solo;
    renderNames(); syncSegs(); updateInfo();
    show('ov-setup');
  }
  function renderNames() {
    const n = prefs.names;
    $('names').innerHTML = n.map((v, i) =>
      '<div class="nm" style="--pc:' + E.COLORS[i] + '"><i></i><input maxlength="14" value="' + esc(v) + '" placeholder="' + (i + 1) + '. játékos" data-i="' + i + '" autocomplete="off" enterkeyhint="done"><button data-x="' + i + '" aria-label="Törlés"' + (n.length <= 1 ? ' disabled' : '') + '>×</button></div>').join('');
    $('add-name').hidden = n.length >= 8;
  }
  $('names').addEventListener('input', (e) => { const i = e.target.dataset.i; if (i != null) { prefs.names[+i] = e.target.value; savePrefs(); } });
  $('names').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-x]'); if (!b || prefs.names.length <= 1) return;
    prefs.names.splice(+b.dataset.x, 1); savePrefs(); renderNames(); updateInfo();
  });
  $('names').addEventListener('keydown', (e) => { if (e.key === 'Enter') e.target.blur(); });
  $('add-name').onclick = () => {
    if (prefs.names.length >= 8) return;
    prefs.names.push(''); savePrefs(); renderNames(); updateInfo();
    const ins = $('names').querySelectorAll('input'); ins[ins.length - 1].focus();
  };
  function syncSegs() {
    const mode = setupSolo ? prefs.smode : prefs.mode;
    document.querySelectorAll('.seg[data-opt]').forEach((sg) => {
      const k = sg.dataset.opt;
      const v = k === 'mode' ? mode : k === 'target' ? String(prefs.target) : set[k];
      sg.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.v === String(v)));
    });
    $('sfx-tgl').classList.toggle('on', !!set.sfx);
    document.querySelectorAll('.step[data-step]').forEach((st) => {
      const k = st.dataset.step, v = set[k];
      st.querySelector('b').textContent = k === 'to' && v >= YEAR_NOW ? 'ma' : v;
      const bs = st.querySelectorAll('button');
      if (k === 'from') { bs[0].disabled = v <= YEAR_MIN; bs[1].disabled = v + 10 > set.to; }
      else { bs[0].disabled = v - 10 < set.from; bs[1].disabled = v >= YEAR_NOW; }
    });
  }
  document.querySelectorAll('.seg[data-opt]').forEach((sg) => sg.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-v]'); if (!b) return;
    const k = sg.dataset.opt, v = b.dataset.v;
    if (k === 'mode') { if (setupSolo) prefs.smode = v; else prefs.mode = v; savePrefs(); }
    else if (k === 'target') { prefs.target = +v; savePrefs(); }
    else { set[k] = v; saveSet(); }
    sfx.tap(); syncSegs(); updateInfo();
  }));
  document.querySelectorAll('.step[data-step]').forEach((st) => st.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-d]'); if (!b || b.disabled) return;
    const k = st.dataset.step, d = +b.dataset.d;
    if (k === 'from') set.from = Math.max(YEAR_MIN, Math.min(set.to - 9, set.from + d));
    else {
      // „évekig”: évtized vége (…9); a legutolsó érték (YEAR_NOW) jelentése „ma”
      const v = Math.min(YEAR_NOW, set.to + d);
      set.to = Math.max(set.from + 9, v);
    }
    saveSet(); sfx.tap(); syncSegs(); updateInfo();
  }));
  $('sfx-tgl').onclick = () => { set.sfx = !set.sfx; saveSet(); syncSegs(); if (set.sfx) sfx.tap(); };

  const opts = (mode) => ({ mode, from: set.from, to: set.to, src: set.src });
  const needFor = (n) => n + 12;
  function updateInfo() {
    const z = E.pool(NORM, opts('zene')).length, f = E.pool(NORM, opts('film')).length;
    const rangeTxt = set.from + '–' + (set.to >= YEAR_NOW ? 'napjainkig' : set.to);
    $('settings-info').textContent = 'Elérhető: ' + z + ' dal · ' + f + ' filmzene (' + rangeTxt + ')';
    $('settings-info').className = 'setup-info';
    const mode = setupSolo ? prefs.smode : prefs.mode;
    const n = E.pool(NORM, opts(mode)).length;
    const np = setupSolo ? 1 : prefs.names.length;
    const ok = n >= needFor(np);
    const srcTxt = mode === 'film' ? '' : set.src === 'hu' ? ' · magyar dalok' : set.src === 'int' ? ' · külföldi dalok' : '';
    $('setup-info').textContent = ok
      ? n + ' kártya a pakliban · ' + rangeTxt + srcTxt
      : 'Túl kevés kártya (' + n + ') ezekkel a beállításokkal. Bővítsd az éveket a Beállításokban!';
    $('setup-info').className = 'setup-info' + (ok ? '' : ' warn');
    $('go-btn').disabled = !ok;
  }
  $('party-btn').onclick = () => openSetup(false);
  $('solo-btn').onclick = () => openSetup(true);
  $('setup-back').onclick = () => hide('ov-setup');
  $('settings-btn').onclick = () => { syncSegs(); updateInfo(); show('ov-settings'); };
  $('settings-close').onclick = () => hide('ov-settings');
  $('go-btn').onclick = () => {
    const names = setupSolo ? ['Te'] : prefs.names.map((v, i) => (v || '').trim() || (i + 1) + '. játékos');
    const mode = setupSolo ? prefs.smode : prefs.mode;
    const go = () => startGame(setupSolo, names, mode, prefs.target);
    if (savedGame()) confirmBox('Új játékot kezdesz?', 'A mentett, félbehagyott játék elvész.', 'Új játék', go);
    else go();
  };

  function startGame(solo, names, mode, target) {
    ac();
    S = E.newGame({ norm: NORM, names, mode, target, solo, from: set.from, to: set.to, src: set.src });
    ui.sel = null; ui.chp = null; ui.chsel = null; ui.failed = false;
    only(null);
    if (solo || names.length === 1) { nextTurn(); return; }
    save();
    render();
    handoff();
  }

  // billentyűzet (asztali gép)
  document.addEventListener('keydown', (e) => {
    if (!S || stack.length || e.target.tagName === 'INPUT') return;
    if (e.key === ' ') { e.preventDefault(); playBtn.click(); }
    else if (e.key === 'Enter') { const b = $('bar').querySelector('.btn-primary:not(:disabled)'); if (b) b.click(); }
    else if (S.phase === 'listen' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      const n = P().tl.length;
      ui.sel = ui.sel == null ? (e.key === 'ArrowLeft' ? 0 : n) : Math.max(0, Math.min(n, ui.sel + (e.key === 'ArrowLeft' ? -1 : 1)));
      renderTL(); renderBar();
    }
  });

  // tesztekhez
  window.__ido = {
    get S() { return S; }, ui, E, aud, ready,
    get norm() { return NORM; },
    start: startGame, render, goStart,
  };

  ready.then(() => { goStart(); updateInfo(); });
})();
