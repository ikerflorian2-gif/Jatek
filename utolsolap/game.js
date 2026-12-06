// Utolsó lap — felület és játékvezérlés (a szabályok az engine.js-ben).
'use strict';

(() => {
  const E = window.ULEngine;
  const $ = (id) => document.getElementById(id);
  const LS = 'ul:';
  const NAMES = ['Te', 'Bori', 'Marci', 'Zsófi'];
  const AVA = ['#A78BFA', '#F472B6', '#38BDF8', '#FACC15'];
  const COLOR_HEX = { r: '#F43F5E', y: '#FBBF24', g: '#22C55E', b: '#3B82F6' };
  const SORT_C = { r: 0, y: 1, g: 2, b: 3 };
  const SORT_K = { n: 0, skip: 1, rev: 2, d2: 3, col: 4, wild: 5, d4: 6, swap: 7, rot: 8 };

  const store = {
    get(k, d) { try { const v = localStorage.getItem(LS + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(LS + k, JSON.stringify(v)); } catch (e) {} },
    del(k) { try { localStorage.removeItem(LS + k); } catch (e) {} },
  };

  const opts = Object.assign({ nOpp: 2, target: 500, stack: true, swap: true, rot: true }, store.get('opts', {}));
  if (opts.rot === undefined) opts.rot = true;
  let G = null;
  let busy = false;
  let paused = true;
  let timer = 0;
  let fast = false;
  const handEls = new Map();
  let prevHandIds = new Set();
  // online
  let ON = false;          // online játék fut ezen a képernyőn
  let R = null;            // Online szoba
  let waitAct = false;     // elküldtük a lépést, várjuk a házigazda válaszát
  let waitT = 0;
  let mySeat = 0, nSeats = 0;
  const canInput = () => !!G && !busy && !paused && !waitAct && !G.roundOver;
  const absSeat = (k) => (mySeat + k) % nSeats;
  const locSeat = (a) => (a < 0 ? -1 : ((a - mySeat) % nSeats + nSeats) % nSeats);

  // ---------- lapok rajzolása ----------
  const SVG = {
    skip: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><circle cx="12" cy="12" r="8.5"/><path d="M6 18L18 6"/></svg>',
    rev: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9h14M14 4.5L18.5 9 14 13.5"/><path d="M20 15H6M10 10.5L5.5 15l4.5 4.5"/></svg>',
    wild: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 1.5l2.6 7.9 7.9 2.6-7.9 2.6L12 22.5l-2.6-7.9L1.5 12l7.9-2.6z"/></svg>',
    swap: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><path d="M8 20V4M3.5 8.5L8 4l4.5 4.5"/><path d="M16 4v16M11.5 15.5L16 20l4.5-4.5"/></svg>',
    rot: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M19.5 12a7.5 7.5 0 0 1-12.8 5.3"/><path d="M4.5 12a7.5 7.5 0 0 1 12.8-5.3"/><path d="M17.8 2.8l-.5 3.9-3.9-.5"/><path d="M6.2 21.2l.5-3.9 3.9.5"/><circle cx="12" cy="12" r="1.8" fill="currentColor" stroke="none"/></svg>',
    col: '<svg class="colfan" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><rect x="3.2" y="6" width="9" height="13" rx="2" transform="rotate(-18 7.7 12.5)" fill="currentColor" fill-opacity=".35"/><rect x="7.5" y="4.5" width="9" height="13" rx="2" fill="currentColor" fill-opacity=".55"/><rect x="11.8" y="6" width="9" height="13" rx="2" transform="rotate(18 16.3 12.5)" fill="currentColor" fill-opacity=".85"/></svg>',
  };
  function glyph(c, small) {
    switch (c.k) {
      case 'n': return (!small && (c.n === 6 || c.n === 9)) ? '<u>' + c.n + '</u>' : String(c.n);
      case 'd2': return '+2';
      case 'd4': return small ? '+4' : '+4';
      case 'skip': return SVG.skip;
      case 'rev': return SVG.rev;
      case 'wild': return SVG.wild;
      case 'swap': return SVG.swap;
      case 'rot': return SVG.rot;
      case 'col': return SVG.col;
    }
    return '';
  }
  function cardHTML(c) {
    if (!c) return '<div class="card back"><span class="emb"></span></div>';
    const cls = c.c ? 'col-' + c.c : 'wild';
    let big = glyph(c, false);
    if (c.k === 'd4') big = '+4';
    return '<div class="card ' + cls + ' k-' + c.k + '"><span class="cn tl">' + glyph(c, true) + '</span><span class="mid"><span class="hex"></span><span class="big">' + big + '</span></span><span class="cn br">' + glyph(c, true) + '</span></div>';
  }
  const KIND_NAME = { n: '', skip: 'Kimaradsz', rev: 'Irányváltó', d2: '+2', wild: 'Színválasztó', d4: '+4', swap: 'Pakli csere', rot: 'Körbe csere', col: 'Színlap' };
  function cardName(c) {
    if (c.k === 'n') return E.COLOR_NAMES[c.c] + ' ' + c.n;
    return (c.c ? E.COLOR_NAMES[c.c] + ' ' : '') + KIND_NAME[c.k];
  }

  // Szabálylap-ikonok
  document.querySelectorAll('.legend .mini').forEach((el) => {
    const k = el.dataset.k;
    el.innerHTML = cardHTML({ k, c: (k === 'wild' || k === 'd4' || k === 'swap' || k === 'rot') ? null : { d2: 'r', skip: 'b', rev: 'g', col: 'y' }[k] });
  });

  // ---------- segédek ----------
  const wait = (ms) => new Promise((r) => setTimeout(r, fast ? Math.min(ms, 5) : ms));
  function toast(text, cls) {
    if (fast) return;
    const el = document.createElement('div');
    el.className = 'toast' + (cls ? ' ' + cls : '');
    el.textContent = text;
    $('toasts').appendChild(el);
    setTimeout(() => el.remove(), 1550);
  }
  function bubble(pi, text, bad) {
    if (fast) return;
    if (pi === 0) { toast(text, bad ? 'bad' : ''); return; }
    const el = document.querySelector('.opp[data-i="' + pi + '"] .bubble');
    if (!el) return;
    el.textContent = text;
    el.classList.toggle('bad', !!bad);
    el.classList.add('show');
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.remove('show'), 1300);
  }
  function rectOf(el) { const r = el.getBoundingClientRect(); return { left: r.left, top: r.top, width: r.width, height: r.height }; }
  function oppRect(pi) {
    const el = document.querySelector('.opp[data-i="' + pi + '"] .opp-fan');
    const r = el ? rectOf(el) : { left: innerWidth / 2, top: 60, width: 0, height: 0 };
    const w = 34;
    return { left: r.left + r.width / 2 - w / 2, top: r.top + r.height / 2 - w * 0.74, width: w, height: w * 1.48 };
  }
  function handTargetRect() {
    const r = rectOf($('hand'));
    const w = cardW();
    return { left: r.left + r.width / 2 - w / 2, top: r.top + 16, width: w, height: w * 1.48 };
  }
  function cardW() {
    const s = getComputedStyle(document.documentElement).getPropertyValue('--w');
    const probe = $('hand').querySelector('.slot');
    if (probe) return probe.offsetWidth;
    const tmp = document.createElement('div');
    tmp.style.cssText = 'position:absolute;visibility:hidden;width:' + s;
    document.body.appendChild(tmp);
    const w = tmp.offsetWidth; tmp.remove();
    return w || 70;
  }
  function fly(from, to, html, dur, rot) {
    if (fast) return Promise.resolve();
    dur = dur || 360;
    return new Promise((res) => {
      const el = document.createElement('div');
      el.className = 'fly';
      el.style.setProperty('--w', from.width + 'px');
      el.style.width = from.width + 'px';
      el.style.transformOrigin = '0 0';
      el.style.transform = 'translate(' + from.left + 'px,' + from.top + 'px)';
      el.innerHTML = html;
      document.body.appendChild(el);
      el.getBoundingClientRect();
      el.style.transition = 'transform ' + dur + 'ms cubic-bezier(.3,.7,.3,1)';
      const s = to.width / from.width;
      el.style.transform = 'translate(' + to.left + 'px,' + to.top + 'px) scale(' + s + ') rotate(' + (rot || 0) + 'deg)';
      let done = false;
      const fin = () => { if (done) return; done = true; el.remove(); res(); };
      el.addEventListener('transitionend', fin);
      setTimeout(fin, dur + 80);
    });
  }

  // ---------- megjelenítés ----------
  function buildOpps() {
    const box = $('opps');
    box.innerHTML = '';
    for (let i = 1; i < G.players.length; i++) {
      const p = G.players[i];
      const d = document.createElement('div');
      d.className = 'opp';
      d.dataset.i = i;
      d.innerHTML = '<div class="opp-head"><span class="ava" style="background:' + AVA[i] + '">' + p.name[0] + '</span><span class="opp-meta"><span class="opp-name">' + p.name + '</span><span class="opp-pts"></span></span></div>' +
        '<div class="opp-fan"></div><span class="opp-count">0</span><span class="think">GONDOLKODIK</span><span class="bubble"></span>';
      box.appendChild(d);
    }
  }

  function renderOpps() {
    for (let i = 1; i < G.players.length; i++) {
      const p = G.players[i];
      const d = document.querySelector('.opp[data-i="' + i + '"]');
      if (!d) continue;
      d.classList.toggle('active', G.cur === i && !G.roundOver);
      d.querySelector('.opp-pts').innerHTML = p.score + ' pont' + (p.auto ? ' · <span class="auto">gép játszik helyette</span>' : p.offline ? ' · nem elérhető' : '');
      d.classList.toggle('off', !!p.offline && !p.auto);
      const cnt = d.querySelector('.opp-count');
      cnt.textContent = p.hand.length;
      cnt.classList.toggle('one', p.hand.length === 1);
      const fan = d.querySelector('.opp-fan');
      const n = Math.min(p.hand.length, 10);
      if (fan.childElementCount !== n) {
        let h = '';
        const fw = fan.clientWidth - 30;
        const mw = 22;
        const step = n > 1 ? Math.min(12, (fw - mw) / (n - 1)) : 0;
        for (let k = 0; k < n; k++) h += '<span class="mb" style="left:' + (k * step) + 'px;transform:rotate(' + ((k - (n - 1) / 2) * 3) + 'deg)"></span>';
        fan.innerHTML = h;
      }
    }
  }

  function renderPiles() {
    const t = E.top(G);
    const under = G.discard.length > 1 ? G.discard[G.discard.length - 2] : null;
    const disc = $('discard');
    disc.innerHTML = (under ? cardHTML(under).replace('class="card ', 'class="card under ') : '') + cardHTML(t);
    if (under) disc.firstElementChild.style.transform = 'rotate(' + ((under.id * 37) % 24 - 12) + 'deg)';
    const ch = COLOR_HEX[G.color];
    document.documentElement.style.setProperty('--cur', ch);
    $('color-tag').querySelector('span').textContent = 'Szín: ' + E.COLOR_NAMES[G.color];
    $('deck-n').textContent = G.deck.length;
    $('draw-pile').style.visibility = G.deck.length || G.discard.length > 1 ? 'visible' : 'hidden';
    $('dir-ring').classList.toggle('ccw', G.dir < 0);
    const myTurn = G.cur === 0 && !G.roundOver && !busy;
    const canDraw = myTurn && (G.pending > 0 || G.phase === 'play');
    $('draw-pile').classList.toggle('can', canDraw && (G.pending > 0 || !E.legalCards(G, 0).length));
    const pb = $('pen-badge');
    pb.hidden = !(G.pending > 0);
    pb.textContent = '+' + G.pending;
  }

  function sortedHand() {
    return G.players[0].hand.slice().sort((a, b) => {
      const ca = a.c ? SORT_C[a.c] : 9, cb = b.c ? SORT_C[b.c] : 9;
      if (ca !== cb) return ca - cb;
      if (SORT_K[a.k] !== SORT_K[b.k]) return SORT_K[a.k] - SORT_K[b.k];
      return (a.n || 0) - (b.n || 0);
    });
  }

  function renderHand() {
    const handEl = $('hand');
    let inner = handEl.querySelector('.inner');
    if (!inner) { inner = document.createElement('div'); inner.className = 'inner'; handEl.appendChild(inner); }
    const cards = sortedHand();
    const ids = new Set(cards.map((c) => c.id));
    for (const [id, el] of handEls) if (!ids.has(id)) { el.remove(); handEls.delete(id); }
    const W = handEl.clientWidth;
    const cw = cardW();
    const n = cards.length;
    const pad = 10;
    const avail = W - pad * 2;
    let step = n > 1 ? Math.min(cw * 0.8, (avail - cw) / (n - 1)) : 0;
    const minStep = cw * 0.42;
    const scroll = n > 1 && step < minStep;
    if (scroll) step = minStep;
    const total = cw + step * Math.max(0, n - 1);
    const start = scroll ? pad : (W - total) / 2;
    inner.style.width = scroll ? (total + pad * 2) + 'px' : '100%';
    handEl.classList.toggle('scroll', scroll);
    const myTurn = G.cur === 0 && !G.roundOver && !busy && !waitAct;
    if (szin && (!myTurn || G.players[0].hand.indexOf(szin.card) < 0)) szin = null;
    cards.forEach((c, i) => {
      let el = handEls.get(c.id);
      if (!el) {
        el = document.createElement('div');
        el.className = 'slot';
        el.dataset.id = c.id;
        el.innerHTML = cardHTML(c);
        inner.appendChild(el);
        handEls.set(c.id, el);
        if (prevHandIds.size && !prevHandIds.has(c.id)) { el.classList.add('new'); setTimeout(() => el.classList.remove('new'), 400); }
      }
      el.style.zIndex = i + 1;
      el.style.left = (start + i * step) + 'px';
      const off = i - (n - 1) / 2;
      const rot = scroll ? 0 : off * Math.min(3.5, 22 / Math.max(1, n));
      const dy = scroll ? 0 : Math.abs(off) * Math.abs(off) * Math.min(1.6, 10 / Math.max(1, n));
      el.style.setProperty('--rot', rot + 'deg');
      el.style.transform = 'translateY(' + dy + 'px) rotate(' + rot + 'deg)';
      let ok = myTurn && E.legal(G, 0, c);
      let pickN = 0, isTop = false;
      if (szin && myTurn) {
        ok = c !== szin.card && c.c === szin.card.c;
        const pi2 = szin.picks.indexOf(c.id);
        if (c === szin.card) { pickN = 1; isTop = !szin.picks.length; }
        else if (pi2 >= 0) { pickN = pi2 + 2; isTop = pi2 === szin.picks.length - 1; }
      }
      el.classList.toggle('picked', pickN > 0);
      el.classList.toggle('ok', ok && !pickN);
      if (ok && !pickN) el.style.transform = 'translateY(' + (dy - 12) + 'px) rotate(' + rot + 'deg)';
      el.classList.toggle('dim', myTurn && !ok && !pickN);
      let badge = el.querySelector('.pick-n');
      if (pickN) {
        if (!badge) { badge = document.createElement('span'); badge.className = 'pick-n'; el.appendChild(badge); }
        badge.textContent = isTop ? pickN + '▲' : pickN;
        badge.classList.toggle('top', isTop);
      } else if (badge) badge.remove();
      el.style.visibility = '';
    });
    // DOM sorrend a z-index miatt nem számít, de a kattinthatóság igen
    prevHandIds = ids;
  }

  function renderControls() {
    const me = G.players[0];
    const myTurn = G.cur === 0 && !G.roundOver;
    const last = $('last-btn');
    const remain = szin ? me.hand.length - 1 - szin.picks.length : me.hand.length - 1;
    const relevant = G.vuln === 0 || (myTurn && (szin ? remain === 1 : me.hand.length === 2));
    const can = !busy && !waitAct && relevant && E.canDeclare(G, 0);
    last.disabled = !can && !me.declared;
    last.classList.toggle('done', me.declared);
    last.textContent = me.declared ? 'Bemondva ✓' : 'Utolsó!';
    last.classList.toggle('hot', can && (G.vuln === 0 || szin || E.legalCards(G, 0).length > 0));
    const sz = !!szin && myTurn && !busy;
    $('szin-go').hidden = !sz; $('szin-all').hidden = !sz; $('szin-cancel').hidden = !sz; $('szin-go').parentNode.classList.toggle('tight', sz);
    if (sz) $('szin-go').textContent = 'Lerakom (' + (szin.picks.length + 1) + ')';
    $('pass-btn').hidden = !(myTurn && G.phase === 'drawn' && !busy && !sz);
    const stackable = myTurn && G.pending > 0 && E.legalCards(G, 0).length > 0;
    $('pen-btn').hidden = !(myTurn && G.pending > 0 && !busy);
    $('pen-btn').textContent = 'Felhúzok ' + G.pending + ' lapot';
    const cb = $('catch-btn');
    const v = G.vuln;
    cb.hidden = !(v > 0 && !G.roundOver && !busy);
    if (!cb.hidden) cb.textContent = 'Elkaptalak, ' + G.players[v].name + '!';
    // státusz
    const st = $('status');
    let txt = '';
    if (G.roundOver) txt = '';
    else if (myTurn) {
      if (szin) txt = 'Színlap: jelöld ki, mit teszel még le — a lila ▲ kerül felülre';
      else if (G.pending > 0) txt = stackable ? 'Rakj rá +2-t, vagy húzz fel ' + G.pending + ' lapot!' : 'Húzz fel ' + G.pending + ' lapot!';
      else if (G.phase === 'drawn') txt = 'Lerakod a húzott lapot? Vagy passz.';
      else if (E.legalCards(G, 0).length) txt = 'Te jössz!';
      else txt = 'Nincs rakható lapod — húzz a pakliból!';
    } else txt = G.players[G.cur].name + ' következik…' + (G.players[G.cur].auto ? ' (gép játszik helyette)' : '');
    st.textContent = txt || ' ';
    st.classList.toggle('mine', myTurn);
    $('my-score').textContent = me.score;
    $('round-info').textContent = G.round + '. kör · ' + G.opts.target + ' pontig';
  }

  function renderAll() {
    renderOpps();
    renderPiles();
    renderHand();
    renderControls();
  }

  // ---------- animált események ----------
  async function animate(ev, srcRect) {
    for (const e of ev) {
      switch (e.t) {
        case 'play': {
          const el = handEls.get(e.card.id);
          const from = e.p === 0 ? ((el && el.style.visibility !== 'hidden' && rectOf(el.querySelector('.card'))) || srcRect || handTargetRect()) : oppRect(e.p);
          srcRect = null;
          const to = rectOf($('discard'));
          if (el) el.style.visibility = 'hidden';
          await fly(from, to, cardHTML(e.card), e.multi ? 260 : 380, (e.card.id * 37) % 10 - 5);
          if (e.multi) { const d = $('discard'); d.innerHTML = cardHTML(e.card); }
          renderPiles(); renderOpps();
          break;
        }
        case 'draw': {
          if (!e.n) break;
          const from = rectOf($('draw-pile'));
          const to = e.p === 0 ? handTargetRect() : oppRect(e.p);
          const ps = [];
          for (let k = 0; k < e.n; k++) ps.push(wait(k * 110).then(() => fly(from, to, cardHTML(null), 340)));
          await Promise.all(ps);
          renderAll();
          break;
        }
        case 'color': toast('Új szín: ' + E.COLOR_NAMES[e.c]); break;
        case 'skip':
          if (e.penalty) bubble(e.p, '+' + e.penalty + ' lap', true);
          else bubble(e.p, e.p === 0 ? 'Kimaradsz!' : 'Kimarad!', true);
          await wait(250);
          break;
        case 'rev': toast(e.dir > 0 ? 'Irányváltás ↻' : 'Irányváltás ↺'); renderPiles(); break;
        case 'reshuffle': toast('Újrakeverés…'); await wait(300); break;
        case 'declare': bubble(e.p, 'Utolsó!'); break;
        case 'caught': {
          const by = G.players[e.by].name;
          if (e.p === 0) toast(by + ' elkapott! +2 lap', 'bad');
          else if (e.by === 0) toast('Elkaptad! ' + G.players[e.p].name + ' húz 2 lapot', 'good');
          else bubble(e.p, 'Elkapták! +2', true);
          await wait(350);
          break;
        }
        case 'swap': toast(e.a === 0 ? 'Kezet cseréltél vele: ' + G.players[e.b].name : G.players[e.a].name + ' kezet cserélt' + (e.b === 0 ? ' veled' : ': ' + G.players[e.b].name)); renderAll(); await wait(400); break;
        case 'rot': toast('Körbe csere! Mindenki továbbadja a lapjait ' + (e.dir > 0 ? '↻' : '↺')); renderAll(); await wait(500); break;
        case 'pass': if (e.p !== 0) bubble(e.p, e.empty ? 'Nem tud húzni' : 'Passz'); break;
      }
    }
  }

  // ---------- vezérlés ----------
  function save() {
    if (!G) return;
    const o = Object.assign({}, G);
    delete o.rnd;
    o.drawnId = G.drawn ? G.drawn.id : null;
    delete o.drawn;
    store.set('save', o);
  }
  function load() {
    const o = store.get('save', null);
    if (!o || o.matchOver || !o.players) return null;
    o.rnd = Math.random;
    o.drawn = o.drawnId != null ? (o.players[o.cur].hand.find((c) => c.id === o.drawnId) || null) : null;
    if (o.phase === 'drawn' && !o.drawn) o.phase = 'play';
    delete o.drawnId;
    return o;
  }

  function delay() { return fast ? 0 : 750 + Math.random() * 350; }

  function schedule() {
    clearTimeout(timer);
    if (!G || ON) return;
    renderAll();
    save();
    if (G.roundOver) { showRound(); return; }
    if (paused || busy) return;
    if (G.cur !== 0) {
      let d = delay();
      if (G.vuln === 0) d += 500; // időt hagyunk az „Utolsó!” megnyomására
      timer = setTimeout(aiStep, d);
    }
  }

  async function aiStep() {
    if (ON || paused || busy || !G || G.roundOver || G.cur === 0) return;
    busy = true;
    const pi = G.cur;
    try {
      if (G.vuln >= 0 && G.vuln !== pi) {
        const prob = G.vuln === 0 ? 0.85 : 0.45;
        if (Math.random() < prob) { const ev = E.catchPlayer(G, pi, G.vuln); if (ev) { renderControls(); await animate(ev); } }
      }
      const ch = E.aiChoose(G, pi);
      let ev = null;
      if (ch.type === 'play') {
        const pre = [];
        const willHave = G.players[pi].hand.length - 1 - (ch.extra ? ch.extra.length : 0);
        if (willHave === 1 && Math.random() < 0.88) { const d = E.declare(G, pi); if (d) pre.push(...d); }
        if (pre.length) await animate(pre);
        ev = E.play(G, pi, ch.card.id, ch.color, ch.target, ch.extra);
      } else if (ch.type === 'draw') ev = E.draw(G, pi);
      else if (ch.type === 'pass') ev = E.pass(G, pi);
      else ev = E.takePenalty(G, pi);
      if (ev) await animate(ev);
      else console.warn('AI hibás lépés', ch);
    } finally {
      busy = false;
    }
    if (!G.roundOver && G.cur === pi && G.phase === 'drawn') { renderAll(); clearTimeout(timer); timer = setTimeout(aiStep, fast ? 0 : 550); save(); return; }
    schedule();
  }

  async function humanPlay(card, color, target, extra) {
    szin = null;
    if (ON) { onlineAct({ t: 'play', id: card.id, color: color || null, target: target == null ? null : absSeat(target), extra: extra || null }); return; }
    const el = handEls.get(card.id);
    const src = el ? rectOf(el.querySelector('.card')) : null;
    busy = true;
    const ev = E.play(G, 0, card.id, color, target, extra);
    if (!ev) { busy = false; renderAll(); return; }
    try { await animate(ev, src); } finally { busy = false; }
    schedule();
  }

  function onCardTap(id) {
    if (!canInput() || G.cur !== 0) return;
    const card = G.players[0].hand.find((c) => c.id === id);
    if (!card) return;
    if (szin) {
      if (card === szin.card) { toast('Ez a Színlap — a többi ' + E.COLOR_NAMES[card.c] + ' lapot jelöld ki'); return; }
      if (card.c !== szin.card.c) { toast('Csak ' + E.COLOR_NAMES[szin.card.c] + ' lapot tehetsz mellé'); return; }
      const i = szin.picks.indexOf(card.id);
      if (i >= 0) szin.picks.splice(i, 1); else szin.picks.push(card.id);
      renderHand(); renderControls();
      return;
    }
    if (!E.legal(G, 0, card)) {
      const el = handEls.get(id);
      if (el) { el.animate([{ transform: el.style.transform }, { transform: el.style.transform + ' translateX(-6px)' }, { transform: el.style.transform + ' translateX(6px)' }, { transform: el.style.transform }], { duration: 260 }); }
      if (G.pending > 0) toast(G.opts.stack && G.pendType === 'd2' ? 'Csak +2-t rakhatsz rá, vagy húzz!' : 'Most húznod kell!');
      else if (G.phase === 'drawn') toast('Csak a húzott lapot rakhatod le');
      else toast('Ez nem illik: ' + E.COLOR_NAMES[G.color] + ' szín vagy ' + topLabel() + ' kell');
      return;
    }
    if (!card.c) { askColor(card); return; }
    if (card.k === 'col' && G.players[0].hand.some((x) => x !== card && x.c === card.c)) {
      szin = { card, picks: [] };
      renderHand(); renderControls();
      return;
    }
    humanPlay(card, null, null);
  }
  let szin = null;
  function szinAll() {
    if (!szin) return;
    for (const c of sortedHand()) if (c !== szin.card && c.c === szin.card.c && szin.picks.indexOf(c.id) < 0) szin.picks.push(c.id);
    renderHand(); renderControls();
  }
  $('szin-all').addEventListener('click', szinAll);
  $('szin-cancel').addEventListener('click', () => { szin = null; renderHand(); renderControls(); });
  $('szin-go').addEventListener('click', () => { if (szin && canInput()) humanPlay(szin.card, null, null, szin.picks.slice()); });
  function topLabel() {
    const t = E.top(G);
    if (t.k === 'n') return t.n + '-es';
    if (!t.c) return 'színválasztó';
    return KIND_NAME[t.k];
  }

  let pickCard = null, pickTarget = null;
  function askColor(card) {
    pickCard = card;
    pickTarget = null;
    const tl = $('target-list');
    if (card.k === 'swap' && G.players.length > 2) {
      tl.hidden = false;
      tl.innerHTML = G.players.map((p, i) => i === 0 ? '' : '<button data-t="' + i + '"><span>' + p.name + '</span><span>' + p.hand.length + ' lap</span></button>').join('');
      $('color-title').textContent = 'Pakli csere: kivel cserélsz, és milyen szín legyen?';
      pickTarget = 1;
      tl.querySelector('button').classList.add('on');
    } else {
      tl.hidden = true;
      $('color-title').textContent = card.k === 'd4' ? '+4 — milyen szín legyen?' : card.k === 'swap' ? 'Pakli csere — milyen szín legyen?' : card.k === 'rot' ? 'Körbe csere — milyen szín legyen?' : 'Válassz színt';
    }
    $('ov-color').hidden = false;
  }
  $('target-list').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    pickTarget = +b.dataset.t;
    $('target-list').querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
  });
  $('color-grid').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || !pickCard) return;
    $('ov-color').hidden = true;
    const c = pickCard; pickCard = null;
    humanPlay(c, b.dataset.c, pickTarget);
  });
  $('color-cancel').addEventListener('click', () => { pickCard = null; $('ov-color').hidden = true; });

  $('hand').addEventListener('click', (e) => {
    const s = e.target.closest('.slot');
    if (s) onCardTap(+s.dataset.id);
  });

  async function humanDraw() {
    if (!canInput() || G.cur !== 0) return;
    if (szin) return;
    if (ON) {
      if (G.pending > 0 || G.phase === 'play') onlineAct({ t: 'draw' });
      else toast('Lerakhatod a húzott lapot, vagy passz');
      return;
    }
    let ev;
    if (G.pending > 0) {
      ev = E.takePenalty(G, 0);
    } else if (G.phase === 'play') ev = E.draw(G, 0);
    else { toast('Lerakhatod a húzott lapot, vagy passz'); return; }
    if (!ev) return;
    busy = true;
    try { await animate(ev); } finally { busy = false; }
    if (!G.roundOver && G.cur === 0 && G.phase === 'drawn') {
      const c = G.drawn;
      toast('Húztál: ' + cardName(c) + ' — lerakhatod');
    } else if (ev.some((x) => x.t === 'pass' && x.p === 0)) {
      const d = ev.find((x) => x.t === 'draw');
      if (d && d.cards[0]) toast('Húztál: ' + cardName(d.cards[0]) + ' — passz');
    }
    schedule();
  }
  $('draw-pile').addEventListener('click', humanDraw);
  $('pen-btn').addEventListener('click', humanDraw);
  $('pass-btn').addEventListener('click', () => {
    if (!canInput() || G.cur !== 0) return;
    if (ON) { onlineAct({ t: 'pass' }); return; }
    const ev = E.pass(G, 0);
    if (ev) schedule();
  });
  $('last-btn').addEventListener('click', () => {
    if (!G || busy) return;
    if (ON) { if (E.canDeclare(G, 0)) { G.players[0].declared = G.vuln !== 0; if (G.vuln === 0) G.vuln = -1; R.act({ t: 'declare' }); toast('Utolsó!', 'good'); renderControls(); } return; }
    const ev = E.declare(G, 0);
    if (ev) { toast('Utolsó!', 'good'); renderControls(); save(); }
  });
  $('catch-btn').addEventListener('click', async () => {
    if (!G || busy || G.vuln <= 0) return;
    if (ON) { R.act({ t: 'catch', victim: absSeat(G.vuln) }); $('catch-btn').hidden = true; return; }
    const ev = E.catchPlayer(G, 0, G.vuln);
    if (!ev) return;
    busy = true;
    try { await animate(ev); } finally { busy = false; }
    schedule();
  });

  // ---------- körök, meccs ----------
  async function dealAnim() {
    if (fast) return;
    busy = true;
    const from = rectOf($('draw-pile'));
    const ps = [];
    let k = 0;
    for (let r = 0; r < 7; r++) for (let i = 0; i < G.players.length; i++) {
      const to = i === 0 ? handTargetRect() : oppRect(i);
      ps.push(wait(k++ * 35).then(() => fly(from, to, cardHTML(null), 300)));
    }
    await Promise.all(ps);
    busy = false;
  }

  async function nextRound() {
    E.newRound(G);
    handEls.forEach((el) => el.remove());
    handEls.clear();
    prevHandIds = new Set();
    buildOpps();
    // a lapok kiosztásáig üres kezek látszanak
    const hands = G.players.map((p) => p.hand);
    G.players.forEach((p) => { p.hand = []; });
    renderAll();
    G.players.forEach((p, i) => { p.hand = hands[i]; });
    await dealAnim();
    prevHandIds = new Set();
    schedule();
  }

  function scoreTable(el, showHand) {
    const L = G.last;
    const rows = G.players.map((p, i) => ({ p, i })).sort((a, b) => b.p.score - a.p.score);
    el.innerHTML = rows.map(({ p, i }) => {
      const hp = showHand && L ? (i === L.winner ? '+' + L.total : L.pts[i] + ' a kézben') : p.hand.length + ' lap';
      const pct = Math.min(100, p.score / G.opts.target * 100);
      return '<div class="row' + (showHand && L && L.winner === i ? ' win' : '') + '"><span class="ava" style="background:' + AVA[i] + '">' + p.name[0] + '</span><div class="grow"><div style="display:flex;gap:8px;align-items:baseline"><span class="nm">' + p.name + '</span><span class="hp">' + hp + '</span></div><div class="bar"><i style="width:' + pct + '%"></i></div></div><span class="sc">' + p.score + '</span></div>';
    }).join('');
  }

  function showRound() {
    const L = G.last;
    if (!L) return;
    const w = G.players[L.winner];
    const guest = ON && !R.isHost;
    $('next-round').hidden = guest;
    $('round-wait').hidden = !guest;
    if (G.matchOver) {
      const won = G.matchWinner === 0;
      $('round-title').textContent = won ? 'Megnyerted a meccset!' : w.name + ' nyerte a meccset';
      $('round-sub').textContent = (won ? 'Gratulálok! ' : '') + 'Utolsó kör: +' + L.total + ' pont.';
      $('next-round').textContent = ON ? 'Visszavágó' : 'Új meccs';
      if (ON) { /* online meccsek nem számítanak a helyi statisztikába */ } else if (!G._counted) {
        G._counted = true;
        const s = store.get('stats', { played: 0, won: 0 });
        s.played++; if (won) s.won++;
        store.set('stats', s);
        store.del('save');
      }
    } else {
      $('round-title').textContent = L.winner === 0 ? 'Megnyerted a kört!' : w.name + ' nyerte a kört';
      $('round-sub').textContent = (L.blocked ? 'Elakadt a játék — a legkevesebb pontot tartó nyert. ' : '') + '+' + L.total + ' pont ' + (L.winner === 0 ? 'neked' : w.name + ' számára') + '.';
      $('next-round').textContent = 'Következő kör';
    }
    scoreTable($('round-table'), true);
    setTimeout(() => { if (G && G.roundOver) $('ov-round').hidden = false; }, fast ? 0 : 700);
  }

  $('next-round').addEventListener('click', () => {
    $('ov-round').hidden = true;
    if (ON) { if (R.isHost) R.act({ t: G.matchOver ? 'rematch' : 'next' }); return; }
    if (G.matchOver) { startMatch(); return; }
    nextRound();
  });

  function startMatch() {
    store.set('opts', opts);
    G = E.newMatch(opts, NAMES);
    paused = false;
    $('ov-start').hidden = true;
    nextRound();
  }

  // ---------- menük ----------
  function syncOpts() {
    document.querySelectorAll('.seg').forEach((seg) => {
      const k = seg.dataset.opt;
      seg.querySelectorAll('button').forEach((b) => b.classList.toggle('on', +b.dataset.v === opts[k]));
    });
    document.querySelectorAll('.tgl').forEach((t) => t.classList.toggle('on', !!opts[t.dataset.opt]));
    const s = store.get('stats', { played: 0, won: 0 });
    $('best').textContent = s.played ? 'Meccsek: ' + s.played + ' · megnyert: ' + s.won : '';
  }
  document.querySelectorAll('.seg').forEach((seg) => seg.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    opts[seg.dataset.opt] = +b.dataset.v; syncOpts();
  }));
  document.querySelectorAll('.tgl').forEach((t) => t.addEventListener('click', () => { opts[t.dataset.opt] = !opts[t.dataset.opt]; syncOpts(); }));
  $('start-btn').addEventListener('click', () => { ON = false; startMatch(); });
  $('continue-btn').addEventListener('click', () => {
    const o = load();
    if (!o) { startMatch(); return; }
    G = o;
    paused = false;
    $('ov-start').hidden = true;
    buildOpps();
    if (G.roundOver) { if (G.matchOver) startMatch(); else nextRound(); return; }
    schedule();
  });
  let rulesFrom = null;
  document.querySelectorAll('.rules-open').forEach((b) => b.addEventListener('click', () => {
    rulesFrom = b.closest('.overlay');
    if (rulesFrom) rulesFrom.hidden = true;
    $('ov-rules').hidden = false;
  }));
  $('rules-close').addEventListener('click', () => { $('ov-rules').hidden = true; if (rulesFrom) rulesFrom.hidden = false; });
  $('menu-btn').addEventListener('click', openMenu);
  $('score-btn').addEventListener('click', openMenu);
  function openMenu() {
    if (!G) return;
    if (!ON) { paused = true; clearTimeout(timer); }
    scoreTable($('menu-table'), false);
    $('new-match-btn').hidden = ON;
    $('leave-btn').hidden = !ON;
    $('leave-btn').textContent = ON && R && R.isHost ? 'Szoba bezárása (kilépés)' : 'Kilépés a szobából';
    $('ov-menu').hidden = false;
  }
  $('resume-btn').addEventListener('click', () => { $('ov-menu').hidden = true; if (ON) return; paused = false; if (!busy) schedule(); });
  $('leave-btn').addEventListener('click', () => { $('ov-menu').hidden = true; leaveOnline(); });
  $('new-match-btn').addEventListener('click', () => {
    $('ov-menu').hidden = true;
    store.del('save');
    G = null;
    paused = true;
    $('continue-btn').hidden = true;
    syncOpts();
    $('ov-start').hidden = false;
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden && G && !ON) save(); });
  window.addEventListener('resize', () => { if (G) { handEls.forEach((el) => el.remove()); handEls.clear(); document.querySelectorAll('.opp-fan').forEach((f) => { f.innerHTML = ''; }); renderAll(); } });
  document.addEventListener('keydown', (e) => {
    if (!G || paused) return;
    if (e.key === ' ' || e.key === 'd') humanDraw();
    else if (e.key === 'u') $('last-btn').click();
    else if (e.key === 'p') $('pass-btn').click();
  });

  syncOpts();
  if (load()) $('continue-btn').hidden = false;

  // =====================================================================
  // ONLINE MÓD — a házigazda telefonja futtatja a szabálymotort (HG),
  // mindenki (a házigazda is) csak a nyilvános állásból + a saját kezéből rajzol.
  // =====================================================================
  const NS = 'utolsolap-k7q2/v1';
  const BOT_NAMES = ['Bori', 'Marci', 'Zsófi'];
  const WIN_MS = 3000;          // „Utolsó!” / „Elkaptalak!” ablak online
  const AUTO_MS = 30000;        // ennyi offline idő után a gép lép a játékos helyett
  const oopts = Object.assign({ target: 300, stack: true, swap: true, rot: true, bots: 0 }, store.get('oopts', {}));
  let H = null;                 // házigazda állapota
  let lastPub = null, myPriv = null, Q = [], qBusy = false;

  function onlineAct(a) {
    waitAct = true;
    clearTimeout(waitT);
    waitT = setTimeout(() => { waitAct = false; if (G) renderAll(); }, 5000);
    renderAll();
    R.act(a);
  }

  // ---------- házigazda ----------
  function hostSave() {
    if (!H || !H.G) return;
    const o = Object.assign({}, H.G); delete o.rnd;
    o.drawnId = H.G.drawn ? H.G.drawn.id : null; delete o.drawn;
    store.set('onl:' + R.code, { G: o, seats: H.seats, cfg: H.cfg, seq: H.seq });
  }
  function hostLoad() {
    const s = store.get('onl:' + R.code, null);
    if (!s || !s.G) return false;
    const o = s.G; o.rnd = Math.random;
    o.drawn = o.drawnId != null ? (o.players[o.cur].hand.find((c) => c.id === o.drawnId) || null) : null;
    if (o.phase === 'drawn' && !o.drawn) o.phase = 'play';
    delete o.drawnId;
    H = { G: o, seats: s.seats, cfg: s.cfg, seq: s.seq || 0, offSince: {}, auto: {}, win: null, t: 0, wt: 0, ct: 0 };
    return true;
  }
  function hostStart(cfg) {
    const seats = R.players.map((p) => ({ kind: 'human', pid: p.pid, name: p.name }));
    const nb = Math.max(0, Math.min(4 - seats.length, cfg.bots | 0));
    for (let i = 0; i < nb; i++) seats.push({ kind: 'bot', name: BOT_NAMES[i] + ' (gép)' });
    const o = { nOpp: seats.length - 1, target: cfg.target, stack: cfg.stack, swap: cfg.swap, rot: cfg.rot };
    H = { G: E.newMatch(o, seats.map((x) => x.name)), seats, cfg, seq: H ? H.seq : 0, offSince: {}, auto: {}, win: null, t: 0, wt: 0, ct: 0 };
    E.newRound(H.G);
    hostBroadcast([{ t: 'deal' }]);
  }
  const isAuto = (seat) => H.seats[seat].kind === 'bot' || !!H.auto[seat];
  function hostPub(ev) {
    const G2 = H.G;
    const disc = G2.discard.slice(-2);
    return {
      v: 1, seq: H.seq, code: R.code,
      seats: H.seats.map((s, i) => ({ name: s.name, kind: s.kind, pid: s.pid || null, n: G2.players[i].hand.length, score: G2.players[i].score,
        declared: G2.players[i].declared, auto: s.kind === 'human' && !!H.auto[i], offline: s.kind === 'human' && !!H.offSince[s.pid] })),
      disc, discN: G2.discard.length, deckN: G2.deck.length, color: G2.color, dir: G2.dir, cur: G2.cur, pending: G2.pending, pendType: G2.pendType,
      phase: G2.phase, vuln: G2.vuln, roundOver: G2.roundOver, last: G2.last, matchOver: G2.matchOver, matchWinner: G2.matchWinner,
      round: G2.round, opts: G2.opts, total: G2.total,
      ev: (ev || []).map((e) => { const c = Object.assign({}, e); if (c.t === 'draw') delete c.cards; return c; }),
    };
  }
  function hostBroadcast(ev) {
    H.seq++;
    const G2 = H.G;
    H.seats.forEach((s, i) => {
      if (s.kind !== 'human') return;
      R.setPrivate(s.pid, { seq: H.seq, seat: i, hand: G2.players[i].hand, drawnId: G2.cur === i && G2.drawn ? G2.drawn.id : null });
    });
    R.setState(hostPub(ev));
    hostSave();
    hostSchedule();
  }
  function hostReject(pid) {
    const i = H.seats.findIndex((s) => s.pid === pid);
    if (i < 0) return;
    H.rej = (H.rej || 0) + 1;
    R.setPrivate(pid, { seq: H.seq, seat: i, hand: H.G.players[i].hand, drawnId: H.G.cur === i && H.G.drawn ? H.G.drawn.id : null, rej: H.rej });
  }
  function windowKeep() {
    const G2 = H.G;
    return H.win && Date.now() < H.win.until && G2.vuln === H.win.v ? H.win.v : -1;
  }
  // Egy akció után: a „Utolsó!” ablak fair kezelése (online minden játékosnak WIN_MS ideje van).
  function hostAfter(ev, keep) {
    const G2 = H.G;
    if (keep >= 0 && G2.vuln === -1 && !G2.roundOver && !ev.some((e) => e.t === 'caught' || e.t === 'declare' || e.t === 'swap' || e.t === 'rot') &&
      G2.players[keep].hand.length === 1 && !G2.players[keep].declared) G2.vuln = keep;
    if (G2.vuln >= 0 && (!H.win || H.win.v !== G2.vuln || Date.now() >= H.win.until)) {
      const v = G2.vuln;
      H.win = { v, until: Date.now() + WIN_MS };
      clearTimeout(H.wt); clearTimeout(H.ct);
      H.wt = setTimeout(() => { if (H && H.G.vuln === v) { H.G.vuln = -1; H.win = null; hostBroadcast([]); } }, WIN_MS + 30);
      // gépi játékosok is „elkaphatják”
      const bots = H.seats.map((s, i) => i).filter((i) => i !== v && isAuto(i));
      if (bots.length) {
        H.ct = setTimeout(() => {
          if (!H || H.G.vuln !== v || H.G.roundOver) return;
          if (Math.random() < (H.seats[v].kind === 'human' && !H.auto[v] ? 0.7 : 0.45)) {
            const e2 = E.catchPlayer(H.G, bots[(Math.random() * bots.length) | 0], v);
            if (e2) { H.win = null; hostBroadcast(e2); }
          }
        }, 1100 + Math.random() * 1300);
      }
    } else if (G2.vuln < 0) { H.win = null; clearTimeout(H.wt); clearTimeout(H.ct); }
    hostBroadcast(ev);
  }
  function hostAction(pid, a) {
    if (!H || !H.G || !a) return;
    const G2 = H.G;
    if (a.t === 'next' || a.t === 'rematch') {
      if (pid !== R.me || !G2.roundOver) return;
      if (a.t === 'rematch' || G2.matchOver) { hostStart(H.cfg); return; }
      E.newRound(G2); H.win = null;
      hostBroadcast([{ t: 'deal' }]);
      return;
    }
    const seat = H.seats.findIndex((s) => s.pid === pid);
    if (seat < 0) return;
    if (H.auto[seat]) { H.auto[seat] = false; delete H.offSince[pid]; }
    const keep = windowKeep();
    let ev = null;
    switch (a.t) {
      case 'play': ev = E.play(G2, seat, a.id, a.color, a.target, Array.isArray(a.extra) ? a.extra : null); break;
      case 'draw': ev = G2.cur !== seat ? null : G2.pending > 0 ? E.takePenalty(G2, seat) : E.draw(G2, seat); break;
      case 'pass': ev = E.pass(G2, seat); break;
      case 'declare': ev = E.declare(G2, seat); break;
      case 'catch': ev = E.catchPlayer(G2, seat, a.victim | 0); break;
    }
    if (!ev) { H.rejects = (H.rejects || 0) + 1; hostReject(pid); return; }
    hostAfter(ev, a.t === 'declare' || a.t === 'catch' ? -1 : keep);
  }
  function hostAI() {
    if (!H || !H.G || H.G.roundOver) return;
    const G2 = H.G, seat = G2.cur;
    if (!isAuto(seat)) return;
    const keep = windowKeep();
    const ev = [];
    if (G2.vuln >= 0 && G2.vuln !== seat && Math.random() < (H.seats[G2.vuln].kind === 'human' && !H.auto[G2.vuln] ? 0.85 : 0.45)) {
      const e = E.catchPlayer(G2, seat, G2.vuln); if (e) ev.push(...e);
    }
    const ch = E.aiChoose(G2, seat);
    let e2 = null;
    if (ch.type === 'play') {
      const willHave = G2.players[seat].hand.length - 1 - (ch.extra ? ch.extra.length : 0);
      if (willHave === 1 && Math.random() < 0.88) { const d = E.declare(G2, seat); if (d) ev.push(...d); }
      e2 = E.play(G2, seat, ch.card.id, ch.color, ch.target, ch.extra);
    } else if (ch.type === 'draw') e2 = E.draw(G2, seat);
    else if (ch.type === 'pass') e2 = E.pass(G2, seat);
    else e2 = E.takePenalty(G2, seat);
    if (e2) ev.push(...e2);
    hostAfter(ev, ev.some((e) => e.t === 'caught') ? -1 : keep);
  }
  function hostSchedule() {
    if (!H) return;
    clearTimeout(H.t);
    const G2 = H.G;
    if (!G2 || G2.roundOver) return;
    const seat = G2.cur, s = H.seats[seat];
    if (isAuto(seat)) { H.t = setTimeout(hostAI, (G2.phase === 'drawn' ? 700 : 1000 + Math.random() * 500) + (G2.vuln >= 0 ? 600 : 0)); return; }
    const off = H.offSince[s.pid];
    if (off) H.t = setTimeout(() => { if (H && H.offSince[s.pid] && H.G.cur === seat) { H.auto[seat] = true; hostBroadcast([]); } }, Math.max(0, off + AUTO_MS - Date.now()));
  }
  function hostPlayers(list) {
    if (!H || !H.G) return;
    let ch = false;
    H.seats.forEach((s, i) => {
      if (s.kind !== 'human') return;
      const p = list.find((x) => x.pid === s.pid);
      const on = !!(p && p.online);
      if (!on && !H.offSince[s.pid]) { H.offSince[s.pid] = Date.now(); ch = true; }
      if (on && H.offSince[s.pid]) { delete H.offSince[s.pid]; if (H.auto[i]) H.auto[i] = false; ch = true; }
      if (p && p.name && p.name !== s.name) { s.name = p.name; H.G.players[i].name = p.name; ch = true; }
    });
    if (ch) hostBroadcast([]);
  }

  // ---------- kliens (mindenki, a házigazda is) ----------
  let viewPriv = null;
  function buildView(pub, priv) {
    viewPriv = priv;
    if (!pub || !pub.seats) return null;
    nSeats = pub.seats.length;
    mySeat = priv && typeof priv.seat === 'number' ? priv.seat : pub.seats.findIndex((x) => x.pid === R.me);
    if (mySeat < 0) mySeat = 0;
    const myHand = priv && priv.seat === mySeat ? priv.hand : [];
    const players = [];
    for (let k = 0; k < nSeats; k++) {
      const s = pub.seats[absSeat(k)];
      players.push({ name: k === 0 ? s.name : s.name, score: s.score, declared: s.declared, hand: k === 0 ? myHand.slice() : new Array(s.n).fill(null),
        human: k === 0, auto: s.auto, offline: s.offline, kind: s.kind });
    }
    const cur = locSeat(pub.cur);
    const last = pub.last ? Object.assign({}, pub.last, { winner: locSeat(pub.last.winner), pts: players.map((_, k) => pub.last.pts[absSeat(k)]) }) : null;
    const V = {
      opts: pub.opts, players, deck: { length: pub.deckN }, discard: pub.disc.slice(), color: pub.color, dir: pub.dir, cur,
      pending: pub.pending, pendType: pub.pendType, phase: pub.phase, drawn: null, vuln: locSeat(pub.vuln), roundOver: pub.roundOver,
      last, matchOver: pub.matchOver, matchWinner: locSeat(pub.matchWinner), round: pub.round, total: pub.total, online: true,
    };
    if (pub.discN > 1 && V.discard.length < 2) V.discard.unshift(V.discard[0]);
    if (cur === 0 && pub.phase === 'drawn' && priv && priv.drawnId != null) V.drawn = players[0].hand.find((c) => c.id === priv.drawnId) || null;
    return V;
  }
  function rotEv(evs) {
    return (evs || []).map((e) => {
      const c = Object.assign({}, e);
      for (const k of ['p', 'by', 'a', 'b']) if (typeof c[k] === 'number') c[k] = locSeat(c[k]);
      return c;
    });
  }
  async function showPub(st, animateIt) {
    const firstView = !G || !G.online || G.players.length !== st.seats.length;
    lastPub = st;
    const V = buildView(st, myPriv);
    if (!V) return;
    G = V;
    waitAct = false; clearTimeout(waitT);
    if (szin && G.cur !== 0) szin = null;
    const evs = animateIt ? rotEv(st.ev) : [];
    if (firstView || evs.some((e) => e.t === 'deal')) {
      handEls.forEach((el) => el.remove()); handEls.clear(); prevHandIds = new Set();
      buildOpps();
      $('ov-round').hidden = true;
      if (evs.some((e) => e.t === 'deal') && !fast) {
        const hands = G.players.map((p) => p.hand);
        G.players.forEach((p) => { p.hand = []; });
        renderAll();
        G.players.forEach((p, i) => { p.hand = hands[i]; });
        await dealAnim();
        prevHandIds = new Set();
      }
    }
    if (!firstView && evs.length) {
      busy = true;
      try { await animate(evs.filter((e) => e.t !== 'deal')); } finally { busy = false; }
      const d = evs.find((e) => e.t === 'draw' && e.p === 0);
      if (d && G.cur === 0 && G.phase === 'drawn' && G.drawn) toast('Húztál: ' + cardName(G.drawn) + ' — lerakhatod');
    }
    renderAll();
    if (G.roundOver) showRound(); else $('ov-round').hidden = true;
  }
  async function pump() {
    if (qBusy) return;
    qBusy = true;
    try {
      while (Q.length) {
        const st = Q.shift();
        if (lastPub && st.seq <= lastPub.seq && st.code === lastPub.code) continue;
        // a saját (titkosított) adat néha később ér ide, mint a nyilvános állás: rövid várakozás rá
        for (let k = 0; k < 40 && !R.isHost && (!myPriv || myPriv.seq < st.seq); k++) await new Promise((r) => setTimeout(r, 20));
        await showPub(st, Q.length < 3);
      }
    } finally { qBusy = false; }
    // ha animáció közben jött újabb saját adat, most frissítünk
    if (ON && lastPub && myPriv && myPriv !== viewPriv && myPriv.seq <= lastPub.seq) {
      const V = buildView(lastPub, myPriv);
      if (V) { G = V; waitAct = false; renderAll(); }
    }
  }

  function enterOnlineGame() {
    ON = true; paused = false; busy = false; szin = null;
    G = null; lastPub = null;
    $('ov-online').hidden = true; $('ov-start').hidden = true; $('ov-menu').hidden = true;
    $('status').textContent = 'Várakozás a házigazdára…';
    $('opps').innerHTML = '';
    handEls.forEach((el) => el.remove()); handEls.clear();
  }

  function attachRoom(room) {
    R = room;
    Online.autoBanner(room);
    room.on('start', (cfg) => {
      enterOnlineGame();
      if (room.isHost && !H) {
        if (!hostLoad()) hostStart(cfg || oopts);
        else hostBroadcast([]);
      }
    });
    room.on('state', (st) => { if (!ON || !st || st.v !== 1) return; Q.push(st); pump(); });
    room.on('private', (d) => {
      if (!d) return;
      myPriv = d;
      if (!ON) return;
      if (d.rej) { waitAct = false; toast('Ezt most nem lehet', 'bad'); }
      if (!qBusy && lastPub && d.seq <= lastPub.seq) { const V = buildView(lastPub, myPriv); if (V) { G = V; waitAct = false; renderAll(); } }
    });
    if (room.isHost) {
      room.on('action', (pid, a) => hostAction(pid, a));
      room.on('players', (list) => { hostPlayers(list); renderLobbyOpts(); });
    }
    room.on('closed', () => { if (!room.isHost) { closedByHost(); } });
    room.on('kicked', (why) => { if (ON && why === 'removed') closedByHost('A házigazda eltávolított a szobából.'); });
    if (room.isHost && room.started) {
      // házigazda újratöltése: folytatás a mentett állapotból
      enterOnlineGame();
      // (megvárjuk a titkosító kulcsok betöltését, hogy a kezek ne menjenek ki titkosítatlanul)
      Promise.resolve(room._kready).then(() => { if (R !== room || H) return; if (!hostLoad()) hostStart(room.cfg || oopts); else hostBroadcast([]); });
      return;
    }
    parkOpts();
    Online.lobby($('onl-box'), room, {
      min: 2, title: 'Utolsó lap — szoba', accent: '#A78BFA',
      onStart: (r) => { store.set('oopts', oopts); r.startGame(Object.assign({}, oopts, { bots: Math.min(oopts.bots, Math.max(0, 4 - r.players.length)) })); },
      onLeave: () => { R = null; ON = false; $('onl-opts').hidden = true; openOnlineMenu(); },
      note: (r) => r.isHost ? '' : '<p class="sub" style="margin:4px 0 0">2–4 játékos. A házigazda dönti el a beállításokat.</p>',
    });
    $('onl-opts').hidden = !room.isHost;
    // a házigazda beállításai a játékoslista alá, az Indítás gomb fölé kerülnek
    const stb = $('onl-box').querySelector('.start');
    if (stb && room.isHost) stb.parentNode.insertBefore(onlOptsEl, stb);
    renderLobbyOpts();
  }
  function renderLobbyOpts() {
    if (!R || !R.isHost || ON) return;
    const humans = R.players.length;
    const maxB = Math.max(0, 4 - humans);
    if (oopts.bots > maxB) oopts.bots = maxB;
    let h = '';
    for (let i = 0; i <= 3; i++) h += '<button data-v="' + i + '"' + (i > maxB ? ' disabled style="opacity:.35"' : '') + ' class="' + (oopts.bots === i ? 'on' : '') + '">' + i + '</button>';
    $('onl-bots').innerHTML = h;
    document.querySelectorAll('[data-oopt]').forEach((el) => {
      const k = el.dataset.oopt;
      if (el.classList.contains('seg')) el.querySelectorAll('button').forEach((b) => b.classList.toggle('on', +b.dataset.v === oopts[k]));
      else el.classList.toggle('on', !!oopts[k]);
    });
  }
  $('onl-bots').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b || b.disabled) return; oopts.bots = +b.dataset.v; renderLobbyOpts(); });
  document.querySelectorAll('[data-oopt]').forEach((el) => el.addEventListener('click', (e) => {
    const k = el.dataset.oopt;
    if (el.classList.contains('seg')) { const b = e.target.closest('button'); if (!b) return; oopts[k] = +b.dataset.v; }
    else oopts[k] = !oopts[k];
    renderLobbyOpts();
  }));

  const onlOptsEl = $('onl-opts'), onlHome = onlOptsEl.parentNode, onlNext = onlOptsEl.nextSibling;
  function parkOpts() { onlHome.insertBefore(onlOptsEl, onlNext); }
  function openOnlineMenu() {
    parkOpts();
    $('ov-start').hidden = true;
    $('ov-online').hidden = false;
    $('onl-opts').hidden = true;
    Online.menu($('onl-box'), {
      ns: NS, title: 'Utolsó lap — online', max: 4, accent: '#A78BFA',
      onRoom: (room) => attachRoom(room),
      onBack: () => { $('ov-online').hidden = true; $('ov-start').hidden = false; },
    });
  }
  function resetToStart(msg) {
    ON = false; R = null; H = null; G = null; lastPub = null; myPriv = null; Q = []; waitAct = false; szin = null;
    Online.banner('');
    handEls.forEach((el) => el.remove()); handEls.clear();
    $('opps').innerHTML = '';
    ['ov-round', 'ov-menu', 'ov-color', 'ov-online'].forEach((id) => { $(id).hidden = true; });
    paused = true;
    syncOpts();
    $('continue-btn').hidden = !load();
    $('ov-start').hidden = false;
    if (msg) toast(msg, 'bad');
  }
  function leaveOnline() {
    if (R) { try { R.leave(); } catch (e) {} }
    if (H && R) store.del('onl:' + R.code);
    resetToStart();
  }
  function closedByHost(msg) {
    if (!ON && !R) return;
    if (R) { try { R.leave(); } catch (e) {} }
    resetToStart(msg || 'A házigazda bezárta a szobát.');
    $('ov-start').hidden = false;
  }
  $('online-btn').addEventListener('click', openOnlineMenu);
  // „‹ Játékok”: online módban előbb kilépünk a szobából
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href="../"]');
    if (!a || !R) return;
    e.preventDefault();
    try { R.leave(); } catch (err) {}
    if (H) store.del('onl:' + R.code);
    setTimeout(() => { location.href = '../'; }, 450);
  }, true);
  { const sv = Online.saved(NS); if (Online.urlCode() || (sv && Date.now() - sv.t < 30 * 60000)) openOnlineMenu(); }

  // ---------- teszthook ----------
  window.__sim = (n, o) => E.simulate(n || 200, o);
  window.__game = {
    get G() { return G; },
    get busy() { return busy; },
    E,
    setFast(v) { fast = !!v; },
    tap: onCardTap,
    draw: humanDraw,
    start(o) { Object.assign(opts, o || {}); ON = false; startMatch(); },
    get online() { return { ON, R, H, lastPub, myPriv, mySeat, waitAct }; },
    szinAll, szinGo() { $('szin-go').click(); },
    oopts,
  };
})();
