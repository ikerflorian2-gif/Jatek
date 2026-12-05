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
  const SORT_K = { n: 0, skip: 1, rev: 2, d2: 3, wild: 4, d4: 5, swap: 6 };

  const store = {
    get(k, d) { try { const v = localStorage.getItem(LS + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(LS + k, JSON.stringify(v)); } catch (e) {} },
    del(k) { try { localStorage.removeItem(LS + k); } catch (e) {} },
  };

  const opts = Object.assign({ nOpp: 2, target: 500, stack: true, swap: false }, store.get('opts', {}));
  let G = null;
  let busy = false;
  let paused = true;
  let timer = 0;
  let fast = false;
  const handEls = new Map();
  let prevHandIds = new Set();

  // ---------- lapok rajzolása ----------
  const SVG = {
    skip: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><circle cx="12" cy="12" r="8.5"/><path d="M6 18L18 6"/></svg>',
    rev: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9h14M14 4.5L18.5 9 14 13.5"/><path d="M20 15H6M10 10.5L5.5 15l4.5 4.5"/></svg>',
    wild: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 1.5l2.6 7.9 7.9 2.6-7.9 2.6L12 22.5l-2.6-7.9L1.5 12l7.9-2.6z"/></svg>',
    swap: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><path d="M8 20V4M3.5 8.5L8 4l4.5 4.5"/><path d="M16 4v16M11.5 15.5L16 20l4.5-4.5"/></svg>',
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
  const KIND_NAME = { n: '', skip: 'Kimaradás', rev: 'Irányváltás', d2: 'Húzz kettőt', wild: 'Színválasztó', d4: 'Színválasztó +4', swap: 'Csere' };
  function cardName(c) {
    if (c.k === 'n') return E.COLOR_NAMES[c.c] + ' ' + c.n;
    return (c.c ? E.COLOR_NAMES[c.c] + ' ' : '') + KIND_NAME[c.k];
  }

  // Szabálylap-ikonok
  document.querySelectorAll('.legend .mini').forEach((el) => {
    const k = el.dataset.k;
    el.innerHTML = cardHTML({ k, c: (k === 'wild' || k === 'd4' || k === 'swap') ? null : { d2: 'r', skip: 'b', rev: 'g' }[k] });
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
      d.querySelector('.opp-pts').textContent = p.score + ' pont';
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
    const myTurn = G.cur === 0 && !G.roundOver && !busy;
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
      const ok = myTurn && E.legal(G, 0, c);
      el.classList.toggle('ok', ok);
      if (ok) el.style.transform = 'translateY(' + (dy - 12) + 'px) rotate(' + rot + 'deg)';
      el.classList.toggle('dim', myTurn && !ok);
      el.style.visibility = '';
    });
    // DOM sorrend a z-index miatt nem számít, de a kattinthatóság igen
    prevHandIds = ids;
  }

  function renderControls() {
    const me = G.players[0];
    const myTurn = G.cur === 0 && !G.roundOver;
    const last = $('last-btn');
    const can = !busy && E.canDeclare(G, 0);
    last.disabled = !can && !me.declared;
    last.classList.toggle('done', me.declared && me.hand.length === 2);
    last.textContent = me.declared && me.hand.length === 2 ? 'Bemondva ✓' : 'Utolsó!';
    last.classList.toggle('hot', can && (G.vuln === 0 || E.legalCards(G, 0).length > 0));
    $('pass-btn').hidden = !(myTurn && G.phase === 'drawn' && !busy);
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
      if (G.pending > 0) txt = stackable ? 'Rakj rá +2-t, vagy húzz fel ' + G.pending + ' lapot!' : 'Húzz fel ' + G.pending + ' lapot!';
      else if (G.phase === 'drawn') txt = 'Lerakod a húzott lapot? Vagy passz.';
      else if (E.legalCards(G, 0).length) txt = 'Te jössz!';
      else txt = 'Nincs rakható lapod — húzz a pakliból!';
    } else txt = G.players[G.cur].name + ' következik…';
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
          const from = e.p === 0 ? (srcRect || handTargetRect()) : oppRect(e.p);
          const to = rectOf($('discard'));
          const el = handEls.get(e.card.id);
          if (el) el.style.visibility = 'hidden';
          await fly(from, to, cardHTML(e.card), 380, (e.card.id * 37) % 10 - 5);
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
        case 'swap': toast(G.players[e.a].name + (e.a === 0 ? ' kezet cseréltél: ' : ' kezet cserélt: ') + G.players[e.b].name); renderAll(); await wait(400); break;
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
    if (!G) return;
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
    if (paused || busy || !G || G.roundOver || G.cur === 0) return;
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
        if (G.players[pi].hand.length === 2 && Math.random() < 0.88) { const d = E.declare(G, pi); if (d) pre.push(...d); }
        if (pre.length) await animate(pre);
        ev = E.play(G, pi, ch.card.id, ch.color, ch.target);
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

  async function humanPlay(card, color, target) {
    const el = handEls.get(card.id);
    const src = el ? rectOf(el.querySelector('.card')) : null;
    busy = true;
    const ev = E.play(G, 0, card.id, color, target);
    if (!ev) { busy = false; renderAll(); return; }
    try { await animate(ev, src); } finally { busy = false; }
    schedule();
  }

  function onCardTap(id) {
    if (busy || paused || !G || G.roundOver || G.cur !== 0) return;
    const card = G.players[0].hand.find((c) => c.id === id);
    if (!card) return;
    if (!E.legal(G, 0, card)) {
      const el = handEls.get(id);
      if (el) { el.animate([{ transform: el.style.transform }, { transform: el.style.transform + ' translateX(-6px)' }, { transform: el.style.transform + ' translateX(6px)' }, { transform: el.style.transform }], { duration: 260 }); }
      if (G.pending > 0) toast(G.opts.stack && G.pendType === 'd2' ? 'Csak +2-t rakhatsz rá, vagy húzz!' : 'Most húznod kell!');
      else if (G.phase === 'drawn') toast('Csak a húzott lapot rakhatod le');
      else toast('Ez nem illik: ' + E.COLOR_NAMES[G.color] + ' szín vagy ' + topLabel() + ' kell');
      return;
    }
    if (!card.c) { askColor(card); return; }
    humanPlay(card, null, null);
  }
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
      $('color-title').textContent = 'Kivel cserélsz, és milyen szín legyen?';
      pickTarget = 1;
      tl.querySelector('button').classList.add('on');
    } else {
      tl.hidden = true;
      $('color-title').textContent = card.k === 'd4' ? 'Színválasztó +4 — milyen szín?' : card.k === 'swap' ? 'Csere — milyen szín legyen?' : 'Válassz színt';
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
    if (busy || paused || !G || G.roundOver || G.cur !== 0) return;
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
    if (busy || !G || G.cur !== 0) return;
    const ev = E.pass(G, 0);
    if (ev) schedule();
  });
  $('last-btn').addEventListener('click', () => {
    if (!G || busy) return;
    const ev = E.declare(G, 0);
    if (ev) { toast('Utolsó!', 'good'); renderControls(); save(); }
  });
  $('catch-btn').addEventListener('click', async () => {
    if (!G || busy || G.vuln <= 0) return;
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
    if (G.matchOver) {
      const won = G.matchWinner === 0;
      $('round-title').textContent = won ? 'Megnyerted a meccset!' : w.name + ' nyerte a meccset';
      $('round-sub').textContent = (won ? 'Gratulálok! ' : '') + 'Utolsó kör: +' + L.total + ' pont.';
      $('next-round').textContent = 'Új meccs';
      $('round-back').hidden = false;
      if (!G._counted) {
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
      $('round-back').hidden = true;
    }
    scoreTable($('round-table'), true);
    setTimeout(() => { if (G && G.roundOver) $('ov-round').hidden = false; }, fast ? 0 : 700);
  }

  $('next-round').addEventListener('click', () => {
    $('ov-round').hidden = true;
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
  $('start-btn').addEventListener('click', startMatch);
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
    paused = true;
    clearTimeout(timer);
    scoreTable($('menu-table'), false);
    $('ov-menu').hidden = false;
  }
  $('resume-btn').addEventListener('click', () => { $('ov-menu').hidden = true; paused = false; if (!busy) schedule(); });
  $('new-match-btn').addEventListener('click', () => {
    $('ov-menu').hidden = true;
    store.del('save');
    G = null;
    paused = true;
    $('continue-btn').hidden = true;
    syncOpts();
    $('ov-start').hidden = false;
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden && G) save(); });
  window.addEventListener('resize', () => { if (G) { handEls.forEach((el) => el.remove()); handEls.clear(); document.querySelectorAll('.opp-fan').forEach((f) => { f.innerHTML = ''; }); renderAll(); } });
  document.addEventListener('keydown', (e) => {
    if (!G || paused) return;
    if (e.key === ' ' || e.key === 'd') humanDraw();
    else if (e.key === 'u') $('last-btn').click();
    else if (e.key === 'p') $('pass-btn').click();
  });

  syncOpts();
  if (load()) $('continue-btn').hidden = false;

  // ---------- teszthook ----------
  window.__sim = (n, o) => E.simulate(n || 200, o);
  window.__game = {
    get G() { return G; },
    get busy() { return busy; },
    E,
    setFast(v) { fast = !!v; },
    tap: onCardTap,
    draw: humanDraw,
    start(o) { Object.assign(opts, o || {}); startMatch(); },
  };
})();
