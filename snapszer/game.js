// Snapszer — felület és játékvezérlés (a szabályok az engine.js-ben).
'use strict';

(() => {
  const E = window.SZEngine;
  const $ = (id) => document.getElementById(id);
  const LS = 'sz:';
  const store = {
    get(k, d) { try { const v = localStorage.getItem(LS + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(LS + k, JSON.stringify(v)); } catch (e) {} },
    del(k) { try { localStorage.removeItem(LS + k); } catch (e) {} },
  };
  const opts = Object.assign({ showPts: true, quick: false }, store.get('opts', {}));

  // ---------- rajzok ----------
  const SUIT_SVG = {
    p: '<svg viewBox="0 0 100 100"><path d="M50 90C22 68 6 50 6 31 6 17 17 7 30 7c9 0 16 5 20 12 4-7 11-12 20-12 13 0 24 10 24 24 0 19-16 37-44 59z" fill="#DC2626" stroke="#7F1D1D" stroke-width="4" stroke-linejoin="round"/><path d="M24 22c-6 3-9 9-8 16" stroke="#fff" stroke-opacity=".45" stroke-width="5" fill="none" stroke-linecap="round"/></svg>',
    t: '<svg viewBox="0 0 100 100"><circle cx="50" cy="18" r="7" fill="none" stroke="#92400E" stroke-width="4"/><circle cx="50" cy="57" r="35" fill="#F59E0B" stroke="#92400E" stroke-width="4"/><path d="M16 50q34 14 68 0" fill="none" stroke="#92400E" stroke-width="5"/><path d="M18 58q32 13 64 0" fill="none" stroke="#92400E" stroke-width="2.5"/><circle cx="50" cy="76" r="6" fill="#78350F"/><path d="M50 81v11" stroke="#78350F" stroke-width="4.5" stroke-linecap="round"/><path d="M30 36c4-6 10-9 16-10" stroke="#fff" stroke-opacity=".5" stroke-width="5" fill="none" stroke-linecap="round"/></svg>',
    z: '<svg viewBox="0 0 100 100"><path d="M50 4C80 20 92 48 74 72 66 83 57 86 50 90 43 86 34 83 26 72 8 48 20 20 50 4z" fill="#22A04B" stroke="#14532D" stroke-width="4" stroke-linejoin="round"/><path d="M50 14v84" stroke="#14532D" stroke-width="4" stroke-linecap="round"/><path d="M50 36L35 26M50 36l15-10M50 54L31 43M50 54l19-11M50 70l-14-8M50 70l14-8" stroke="#14532D" stroke-width="3" stroke-linecap="round"/></svg>',
    m: '<svg viewBox="0 0 100 100"><path d="M29 46c0 26 11 43 21 47 10-4 21-21 21-47z" fill="#C2711E" stroke="#78350F" stroke-width="4" stroke-linejoin="round"/><path d="M40 56c0 12 4 22 8 27" stroke="#fff" stroke-opacity=".35" stroke-width="5" fill="none" stroke-linecap="round"/><path d="M17 49c0-21 14-32 33-32s33 11 33 32z" fill="#6B3410" stroke="#3B1806" stroke-width="4" stroke-linejoin="round"/><path d="M26 41l8-12M38 44l7-17M50 45V25M62 44l-7-17M74 41l-8-12" stroke="#3B1806" stroke-width="2.5" stroke-linecap="round" opacity=".7"/><path d="M50 17c0-6 4-11 11-13" stroke="#3B1806" stroke-width="5" fill="none" stroke-linecap="round"/></svg>',
  };
  const MARK = {
    4: '<svg viewBox="0 0 60 32"><path d="M6 28L4 8l13 10L30 3l13 15L56 8l-2 20z" fill="currentColor"/><circle cx="4" cy="7" r="3" fill="currentColor"/><circle cx="30" cy="3" r="3" fill="currentColor"/><circle cx="56" cy="7" r="3" fill="currentColor"/></svg>',
    3: '<svg viewBox="0 0 60 32"><path d="M30 2l20 26H10z" fill="currentColor"/></svg>',
    2: '<svg viewBox="0 0 60 32"><path d="M30 30L10 4h40z" fill="currentColor"/></svg>',
  };
  const RANK_LABEL = { 11: 'Á', 10: 'X', 4: 'K', 3: 'F', 2: 'A' };
  const RANK_NM = { 11: 'Ász', 10: 'Tízes', 4: 'Király', 3: 'Felső', 2: 'Alsó' };

  function cardHTML(c, extra) {
    if (!c) return '<div class="card back' + (extra ? ' ' + extra : '') + '"><span class="emb"></span></div>';
    const sym = '<span class="sym">' + SUIT_SVG[c.s] + '</span>';
    let ctr;
    if (c.v === 11) ctr = sym;
    else if (c.v === 10) ctr = '<span class="two">' + sym + sym + '</span>';
    else if (c.v === 4 || c.v === 3) ctr = '<span class="mark">' + MARK[c.v] + '</span>' + sym;
    else ctr = sym + '<span class="mark">' + MARK[2] + '</span>';
    const corner = '<b>' + RANK_LABEL[c.v] + '</b><i>' + SUIT_SVG[c.s] + '</i>';
    return '<div class="card s-' + c.s + ' r-' + c.v + (extra ? ' ' + extra : '') + '"><span class="cn tl">' + corner + '</span><span class="ctr">' + ctr + '<span class="nm">' + RANK_NM[c.v] + '</span></span><span class="cn br">' + corner + '</span><span class="pv">' + c.v + '</span></div>';
  }

  document.querySelectorAll('.si').forEach((el) => { el.innerHTML = SUIT_SVG[el.dataset.s]; });
  $('logo').innerHTML = [{ s: 'p', v: 4 }, { s: 'm', v: 11 }, { s: 'z', v: 3 }].map((c, i) =>
    '<div style="position:absolute;left:50%;top:4px;transform:translateX(' + (-50 + (i - 1) * 62) + '%) rotate(' + ((i - 1) * 14) + 'deg)">' + cardHTML(c) + '</div>').join('');

  // ---------- állapot ----------
  let M = null, S = null;
  let busy = false, paused = true, timer = 0, fast = false;
  let shownTrick = [];      // {p, c} az asztalon látható lapok
  let pendingDraw = [];     // húzott, de még nem animált lapok
  let annMode = null;
  let closeArm = 0;
  const handEls = new Map();
  let prevIds = new Set();
  // online
  let ON = false, R = null, waitAct = false, waitT = 0, mySeat = 0;
  let oppInfo = { name: 'Gép', auto: false, offline: false };
  const OppA = () => (ON ? oppInfo.name : 'A gép');   // mondat elején
  const oppN = () => (ON ? oppInfo.name : 'a gép');   // mondat közben
  const OppShort = () => (ON ? oppInfo.name : 'Gép');
  const isGuest = () => ON && !!R && !R.isHost;
  const esc = (x) => String(x).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  const wait = (ms) => new Promise((r) => setTimeout(r, fast ? 0 : ms));
  function toast(text, cls) {
    if (fast) return;
    const el = document.createElement('div');
    el.className = 'toast' + (cls ? ' ' + cls : '');
    el.textContent = text;
    $('toasts').appendChild(el);
    setTimeout(() => el.remove(), 1850);
  }
  function bubble(text) {
    if (fast) return;
    const el = $('opp-bubble');
    el.textContent = text;
    el.classList.add('show');
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.remove('show'), 1600);
  }
  function rectOf(el) { const r = el.getBoundingClientRect(); return { left: r.left, top: r.top, width: r.width, height: r.height }; }
  function cssW(v) {
    const t = document.createElement('div');
    t.style.cssText = 'position:absolute;visibility:hidden;width:var(' + v + ')';
    document.body.appendChild(t);
    const w = t.offsetWidth; t.remove();
    return w;
  }
  function fly(from, to, html, dur, rot) {
    if (fast) return Promise.resolve();
    dur = dur || 380;
    return new Promise((res) => {
      const el = document.createElement('div');
      el.className = 'fly';
      el.style.setProperty('--w', from.width + 'px');
      el.style.transformOrigin = '0 0';
      el.style.transform = 'translate(' + from.left + 'px,' + from.top + 'px)';
      el.innerHTML = html;
      document.body.appendChild(el);
      el.getBoundingClientRect();
      el.style.transition = 'transform ' + dur + 'ms cubic-bezier(.3,.7,.3,1)';
      el.style.transform = 'translate(' + to.left + 'px,' + to.top + 'px) scale(' + (to.width / from.width) + ') rotate(' + (rot || 0) + 'deg)';
      let done = false;
      const fin = () => { if (done) return; done = true; el.remove(); res(); };
      el.addEventListener('transitionend', fin);
      setTimeout(fin, dur + 80);
    });
  }
  const cardRect = (el, w) => { const r = rectOf(el); return { left: r.left + r.width / 2 - w / 2, top: r.top + r.height / 2 - w * 0.775, width: w, height: w * 1.55 }; };
  const oppRect = () => cardRect($('opp-hand'), cssW('--ow'));
  const myHandRect = () => cardRect($('hand'), cssW('--w'));
  const talonRect = () => cardRect($('talon-stack').firstElementChild || $('talon'), cssW('--tw'));
  const slotRect = (p) => { const el = $(p === 0 ? 't-me' : 't-opp'); const r = rectOf(el); const w = cssW('--tw'); return { left: r.left, top: r.top, width: w, height: w * 1.55 }; };
  const pileRect = (p) => cardRect($(p === 0 ? 'my-pile' : 'opp-pile'), 34);

  // ---------- megjelenítés ----------
  function sortHand(h) {
    const order = E.SUITS.filter((s) => s !== S.trump).concat([S.trump]);
    return h.slice().sort((a, b) => order.indexOf(a.s) - order.indexOf(b.s) || b.v - a.v);
  }
  const hiddenSet = () => new Set(pendingDraw.map((c) => c.id));

  function renderOpp() {
    const hid = hiddenSet();
    const h = S.hands[1].filter((c) => !hid.has(c.id));
    const known = new Set(S.known[0]);
    const box = $('opp-hand');
    const W = box.clientWidth, w = cssW('--ow');
    const n = h.length;
    const step = n > 1 ? Math.min(w * 0.75, (W - w) / (n - 1)) : 0;
    const start = (W - (w + step * Math.max(0, n - 1))) / 2;
    // ismert lapok felfordítva, a többi hátlappal
    const sorted = h.slice().sort((a, b) => (known.has(a.id) ? 1 : 0) - (known.has(b.id) ? 1 : 0));
    box.innerHTML = sorted.map((c, i) => '<div class="oc" style="left:' + (start + i * step) + 'px;transform:rotate(' + ((i - (n - 1) / 2) * 4) + 'deg) translateY(' + Math.abs(i - (n - 1) / 2) * 2 + 'px)">' + (known.has(c.id) ? cardHTML(c, 'known') : cardHTML(null)) + '</div>').join('');
    $('opp-tricks').innerHTML = S.tricks[1] + ' ütés' + (ON && oppInfo.auto ? ' · <span class="auto">gép játszik</span>' : ON && oppInfo.offline ? ' · nem elérhető' : '');
    $('opp').classList.toggle('active', S.turn === 1 && !S.over);
    renderPile($('opp-pile'), S.tricks[1]);
    renderPile($('my-pile'), S.tricks[0]);
  }
  function renderPile(el, n) {
    el.innerHTML = n ? '<span class="pm" style="transform:rotate(-6deg)"></span><span class="pm" style="transform:rotate(4deg)"></span><span class="pm-n">' + n + '</span>' : '';
  }

  function renderTalon() {
    const visualN = S.talon.length + pendingDraw.length;
    const ts = $('trump-slot');
    let trumpCard = S.talon.length ? S.talon[0] : null;
    if (!trumpCard && pendingDraw.length) trumpCard = pendingDraw[pendingDraw.length - 1];
    if (trumpCard && visualN > 0) ts.innerHTML = S.closed ? cardHTML(null) : cardHTML(trumpCard);
    else ts.innerHTML = '';
    const stackN = Math.max(0, visualN - 1);
    let h = '';
    for (let i = 0; i < Math.min(stackN, 5); i++) h += '<div class="card back" style="transform:translate(' + (-i * 1.5) + 'px,' + (-i * 1.5) + 'px)"><span class="emb"></span></div>';
    $('talon-stack').innerHTML = h;
    $('talon-n').textContent = visualN ? (visualN + ' lap') : 'Talon üres';
    $('closed-tag').hidden = !S.closed;
  }

  function renderTrick() {
    const me = shownTrick.find((x) => x.p === 0), op = shownTrick.find((x) => x.p === 1);
    $('t-me').innerHTML = me ? cardHTML(me.c) : '';
    $('t-opp').innerHTML = op ? cardHTML(op.c) : '';
  }

  function renderInfo() {
    $('trump-chip').innerHTML = '<span class="suit-i">' + SUIT_SVG[S.trump] + '</span><span>Adu: ' + E.SUIT_NAME[S.trump] + '</span>';
    const pc = $('pts-chip');
    pc.classList.toggle('hidden-pts', !opts.showPts);
    $('my-pts').textContent = opts.showPts ? E.credited(S, 0) : '??';
    $('my-pend').textContent = opts.showPts && S.tricks[0] === 0 && S.ann[0] ? '(+' + S.ann[0] + ')' : '';
    $('my-tricks').textContent = S.tricks[0];
    $('match-score').textContent = M.gp[0] + ' : ' + M.gp[1];
    $('deal-info').textContent = M.dealNo + '. leosztás · ' + M.opts.target + ' pontig';
    $('opp-name').textContent = OppShort();
    $('opp-ava').textContent = OppShort().charAt(0).toUpperCase();
    $('match-names').textContent = 'Te : ' + OppShort();
  }

  function myTurnNow() { return S && !S.over && S.turn === 0 && !busy && !paused && !waitAct; }

  function renderActions() {
    const can = myTurnNow() && S.phase === 'lead';
    const anns = can ? E.announceable(S, 0) : [];
    const btns = document.querySelectorAll('.act-ann');
    btns.forEach((b, i) => {
      const s = anns[i];
      b.hidden = !s;
      if (s) {
        b.dataset.s = s;
        b.innerHTML = '<span class="suit-i">' + SUIT_SVG[s] + '</span>' + (s === S.trump ? '40' : '20') + ' bemondás';
        b.classList.toggle('on', annMode === s);
      }
    });
    if (annMode && anns.indexOf(annMode) < 0) annMode = null;
    $('swap-btn').hidden = !(can && E.canExchange(S, 0));
    $('close-btn').hidden = !(can && E.canClose(S, 0));
    $('close-btn').textContent = closeArm > Date.now() ? 'Biztosan takarsz?' : 'Takarás';
    const st = $('status');
    let t = '';
    if (S.over) t = '';
    else if (S.turn === 0) {
      if (S.phase === 'lead') t = annMode ? 'Hívd ki a királyt vagy a felsőt!' : 'Te hívsz — válassz egy lapot';
      else t = E.strict(S) ? 'Színt adj, üss felül, vagy aduzz!' : 'Tégy rá egy lapot';
    } else t = (S.phase === 'lead' ? OppA() + ' hív…' : OppA() + ' következik…') + (ON && oppInfo.auto ? ' (gép játszik helyette)' : '');
    st.textContent = t || ' ';
    st.classList.toggle('mine', S.turn === 0 && !S.over);
  }

  function renderHand() {
    const handEl = $('hand');
    const hid = hiddenSet();
    const cards = sortHand(S.hands[0].filter((c) => !hid.has(c.id)));
    const ids = new Set(cards.map((c) => c.id));
    for (const [id, el] of handEls) if (!ids.has(id)) { el.remove(); handEls.delete(id); }
    const W = handEl.clientWidth, cw = cssW('--w');
    const n = cards.length;
    const step = n > 1 ? Math.min(cw * 1.04, (W - 30 - cw) / (n - 1)) : 0;
    const start = (W - (cw + step * Math.max(0, n - 1))) / 2;
    const my = myTurnNow();
    const legal = my ? E.legalCards(S, 0) : [];
    cards.forEach((c, i) => {
      let el = handEls.get(c.id);
      if (!el) {
        el = document.createElement('div');
        el.className = 'slot';
        el.dataset.id = c.id;
        el.innerHTML = cardHTML(c);
        handEl.appendChild(el);
        handEls.set(c.id, el);
        if (prevIds.size && !prevIds.has(c.id)) { el.classList.add('new'); setTimeout(() => el.classList.remove('new'), 400); }
      }
      el.style.left = (start + i * step) + 'px';
      el.style.zIndex = i + 1;
      const off = i - (n - 1) / 2;
      const rot = off * 3;
      const dy = Math.abs(off) * Math.abs(off) * 1.6;
      let ok = my && legal.indexOf(c) >= 0;
      if (ok && annMode) ok = c.s === annMode && (c.v === 4 || c.v === 3);
      el.style.transform = 'translateY(' + (dy - (ok && (E.strict(S) && S.phase === 'follow' || annMode) ? 12 : 0)) + 'px) rotate(' + rot + 'deg)';
      el.classList.toggle('ok', !!(ok && ((E.strict(S) && S.phase === 'follow') || annMode)));
      el.classList.toggle('dim', my && !ok);
      el.style.visibility = '';
    });
    prevIds = ids;
  }

  function renderAll() {
    if (!S) return;
    renderOpp(); renderTalon(); renderTrick(); renderInfo(); renderActions(); renderHand();
  }

  // ---------- események animálása ----------
  async function animate(ev, srcRect) {
    // a húzott lapok csak az animáció után jelennek meg
    pendingDraw = ev.filter((e) => e.t === 'draw').map((e) => e.card);
    for (const e of ev) {
      switch (e.t) {
        case 'exchange': {
          if (e.p === 1) { bubble('Csere!'); toast(OppA() + ' kicserélte az adut az alsóval', 'gold'); }
          else toast('Kicserélted az adut', 'gold');
          renderAll();
          await wait(500);
          break;
        }
        case 'close': {
          if (e.p === 1) { bubble('Takarok!'); toast(OppA() + ' betakarta a talont!', 'gold'); }
          else toast('Betakartad a talont', 'gold');
          renderAll();
          await wait(600);
          break;
        }
        case 'ann': {
          const txt = e.v + ' — ' + E.SUIT_NAME[e.s];
          if (e.p === 1) { bubble('Bemondom: ' + e.v + '!'); toast(OppA() + ' bemondta: ' + txt, 'gold'); }
          else toast('Bemondás: ' + txt + (S.tricks[0] ? '' : ' (az első ütésednél számít)'), 'gold');
          renderOpp();
          await wait(e.p === 1 ? 900 : 300);
          break;
        }
        case 'lead': case 'follow': {
          const from = e.p === 0 ? (srcRect || myHandRect()) : oppRect();
          const el = handEls.get(e.card.id);
          if (el) el.style.visibility = 'hidden';
          await fly(from, slotRect(e.p), cardHTML(e.card), 360, e.p === 0 ? 6 : -7);
          shownTrick.push({ p: e.p, c: e.card });
          renderTrick(); renderOpp(); renderHand();
          if (e.t === 'follow') await wait(opts.quick ? 550 : 900);
          break;
        }
        case 'trick': {
          const to = pileRect(e.w);
          if (!fast) {
            const fr = [0, 1].map((p) => slotRect(p));
            const htmls = shownTrick.map((x) => ({ p: x.p, h: cardHTML(x.c) }));
            shownTrick = [];
            renderTrick();
            await Promise.all(htmls.map((x) => fly(fr[x.p], to, x.h, 380)));
          } else shownTrick = [];
          renderOpp(); renderInfo();
          break;
        }
        case 'draw': {
          const from = talonRect();
          const to = e.p === 0 ? myHandRect() : oppRect();
          const showFace = e.p === 0 || (e.trump && !S.closed);
          await fly(from, to, showFace ? cardHTML(e.card) : cardHTML(null), 320);
          pendingDraw = pendingDraw.filter((c) => c !== e.card);
          renderOpp(); renderTalon(); renderHand();
          break;
        }
        case 'dealEnd': break;
      }
    }
    pendingDraw = [];
  }

  // ---------- vezérlés ----------
  function save() {
    if (!M || ON) return;
    const o = JSON.parse(JSON.stringify(M, (k, v) => (k === 'rnd' ? undefined : v)));
    store.set('save', o);
  }
  function load() {
    const o = store.get('save', null);
    if (!o || o.matchOver || !o.S) return null;
    o.rnd = Math.random; o.S.rnd = Math.random;
    const all = [].concat(o.S.hands[0], o.S.hands[1], o.S.talon, o.S.won[0], o.S.won[1]);
    if (o.S.trumpCard) o.S.trumpCard = all.find((c) => c.id === o.S.trumpCard.id) || o.S.trumpCard;
    if (o.S.trick && o.S.trick.length) { /* félbehagyott ütés: a vezető lap marad */ }
    return o;
  }

  function aiDelay() { return fast ? 0 : (opts.quick ? 380 : 850) + Math.random() * 300; }

  function schedule() {
    clearTimeout(timer);
    if (!S || ON) return;
    renderAll();
    save();
    if (S.over) { showDeal(); return; }
    if (paused || busy) return;
    if (S.turn === 1) timer = setTimeout(aiStep, aiDelay());
  }

  async function aiStep() {
    if (ON || paused || busy || !S || S.over || S.turn !== 1) return;
    busy = true;
    try {
      const ch = E.aiChoose(S, 1, { samples: 16 });
      const ev = E.applyAI(S, M, 1, ch);
      if (ev) await animate(ev);
      else console.warn('AI hibás lépés', ch);
    } finally { busy = false; }
    schedule();
  }

  async function humanPlay(card, announce) {
    if (ON) { annMode = null; onlineAct({ t: 'play', id: card.id, announce: !!announce }); return; }
    const el = handEls.get(card.id);
    const src = el ? rectOf(el.querySelector('.card')) : null;
    busy = true;
    annMode = null;
    const ev = E.play(S, M, 0, card.id, announce);
    if (!ev) { busy = false; renderAll(); return; }
    try { await animate(ev, src); } finally { busy = false; }
    schedule();
  }

  function onCardTap(id) {
    if (!myTurnNow()) return;
    const card = S.hands[0].find((c) => c.id === id);
    if (!card) return;
    const legal = E.legalCards(S, 0);
    if (legal.indexOf(card) < 0) {
      const led = shownTrick.length ? shownTrick[0].c : null;
      const el = handEls.get(id);
      if (el) el.animate([{ translate: '0 0' }, { translate: '-6px 0' }, { translate: '6px 0' }, { translate: '0 0' }], { duration: 260 });
      if (led && S.hands[0].some((c) => c.s === led.s)) toast(S.hands[0].some((c) => c.s === led.s && c.v > led.v) ? 'Felül kell ütnöd: ' + E.SUIT_NAME[led.s] + ' nagyobbal' : 'Színt kell adnod: ' + E.SUIT_NAME[led.s]);
      else toast('Nincs ' + (led ? E.SUIT_NAME[led.s] : '') + ' lapod — adut kell adnod');
      return;
    }
    if (S.phase === 'lead') {
      if (annMode) {
        if (card.s !== annMode || (card.v !== 4 && card.v !== 3)) { toast('Bemondásnál a királyt vagy a felsőt kell kihívni'); return; }
        humanPlay(card, true);
        return;
      }
      const anns = E.announceable(S, 0);
      if ((card.v === 4 || card.v === 3) && anns.indexOf(card.s) >= 0) { humanPlay(card, true); return; }
    }
    humanPlay(card, false);
  }

  $('hand').addEventListener('click', (e) => { const s = e.target.closest('.slot'); if (s) onCardTap(+s.dataset.id); });
  document.querySelectorAll('.act-ann').forEach((b) => b.addEventListener('click', () => {
    if (!myTurnNow()) return;
    annMode = annMode === b.dataset.s ? null : b.dataset.s;
    renderActions(); renderHand();
  }));
  $('swap-btn').addEventListener('click', async () => {
    if (!myTurnNow()) return;
    if (ON) { onlineAct({ t: 'exchange' }); return; }
    const ev = E.exchange(S, 0);
    if (!ev) return;
    busy = true;
    try { await animate(ev); } finally { busy = false; }
    schedule();
  });
  $('close-btn').addEventListener('click', async () => {
    if (!myTurnNow()) return;
    if (closeArm < Date.now()) { closeArm = Date.now() + 2500; renderActions(); setTimeout(() => S && renderActions(), 2600); return; }
    closeArm = 0;
    if (ON) { onlineAct({ t: 'close' }); return; }
    const ev = E.close(S, 0);
    if (!ev) return;
    busy = true;
    try { await animate(ev); } finally { busy = false; }
    schedule();
  });

  // ---------- leosztás, parti ----------
  async function dealAnim() {
    if (fast) return;
    busy = true;
    const keep = [S.hands[0], S.hands[1], S.talon];
    const nd = 1 - S.dealer;
    S.hands = [[], []]; S.talon = [];
    renderAll();
    const from = { left: innerWidth / 2 - 30, top: rectOf($('table')).top + 20, width: 60, height: 93 };
    const seq = [];
    for (let i = 0; i < 3; i++) seq.push(nd);
    for (let i = 0; i < 3; i++) seq.push(1 - nd);
    seq.push(-1);
    for (let i = 0; i < 2; i++) seq.push(nd);
    for (let i = 0; i < 2; i++) seq.push(1 - nd);
    const ps = [];
    seq.forEach((p, k) => {
      ps.push(wait(k * 70).then(() => fly(from, p === 0 ? myHandRect() : p === 1 ? oppRect() : talonRect(), cardHTML(null), 320)));
    });
    await Promise.all(ps);
    S.hands = [keep[0], keep[1]]; S.talon = keep[2];
    busy = false;
  }

  async function nextDeal() {
    E.newDeal(M);
    S = M.S;
    shownTrick = []; pendingDraw = []; annMode = null;
    handEls.forEach((el) => el.remove()); handEls.clear(); prevIds = new Set();
    await dealAnim();
    prevIds = new Set();
    schedule();
    if (!fast) toast(S.leader === 0 ? 'Te hívsz először' : OppA() + ' hív először');
  }

  function dots(n, cls) { let h = '<div class="match-dots ' + (cls || '') + '">'; for (let i = 0; i < M.opts.target; i++) h += '<i class="' + (i < n ? 'on' : '') + '"></i>'; return h + '</div>'; }

  function showDeal() {
    const R = S.result;
    if (!R) return;
    const won = R.winner === 0;
    const gpName = R.gp === 3 ? ' (svarc)' : R.gp === 2 ? ' (snájder)' : '';
    let reason = '';
    const closedOk = S.closer >= 0 && R.winner === S.closer;
    switch (R.reason) {
      case 'reach66': reason = (closedOk ? 'Sikeres takarás — ' : '') + (won ? 'elérted a 66 pontot.' : oppN() + ' elérte a 66 pontot.'); break;
      case 'ann66': reason = (closedOk ? 'Sikeres takarás — ' : '') + (won ? 'bemondással elérted a 66-ot.' : oppN() + ' bemondással elérte a 66-ot.'); break;
      case 'last': reason = 'Senki sem érte el a 66-ot — az utolsó ütés döntött.'; break;
      case 'closeFail': reason = S.closer === 0 ? 'A takarásod nem sikerült.' : OppA() + ' takarása nem sikerült.'; break;
    }
    const guest = isGuest();
    $('next-deal').hidden = guest;
    $('deal-wait').hidden = !guest;
    if (M.matchOver) {
      $('deal-title').textContent = M.winner === 0 ? 'Megnyerted a partit!' : OppA() + ' nyerte a partit';
      $('next-deal').textContent = ON ? 'Visszavágó' : 'Új parti';
      if (ON) { /* online parti nem kerül a helyi statisztikába */ } else if (!M._counted) {
        M._counted = true;
        const s = store.get('stats', { played: 0, won: 0 });
        s.played++; if (M.winner === 0) s.won++;
        store.set('stats', s);
        store.del('save');
      }
    } else {
      $('deal-title').textContent = won ? 'Nyertél! +' + R.gp + ' pont' : OppA() + ' nyert: +' + R.gp + ' pont';
      $('next-deal').textContent = 'Következő leosztás';
    }
    reason = reason.charAt(0).toUpperCase() + reason.slice(1);
    $('deal-sub').textContent = reason + ' ' + (won ? 'Te kapsz ' : OppA() + ' kap ') + R.gp + ' játékpontot' + gpName + '.';
    const annSum = (p) => S.annList.filter((a) => a.p === p).reduce((s, a) => s + a.v, 0);
    $('deal-grid').innerHTML = '<span class="h"></span><span class="h n">Te</span><span class="h n">' + esc(OppShort()) + '</span>' +
      '<span>Pontok</span><span class="n">' + R.credited[0] + '</span><span class="n">' + R.credited[1] + '</span>' +
      '<span>Ütések</span><span class="n">' + R.tricks[0] + '</span><span class="n">' + R.tricks[1] + '</span>' +
      '<span>Bemondások</span><span class="n">' + annSum(0) + '</span><span class="n">' + annSum(1) + '</span>';
    $('deal-match').innerHTML = M.gp[0] + ' : ' + M.gp[1] + '<small>Te : ' + esc(OppShort()) + ' — ' + M.opts.target + ' pontig</small>';
    setTimeout(() => { if (S && S.over) $('ov-deal').hidden = false; }, fast ? 0 : 650);
  }
  $('next-deal').addEventListener('click', () => {
    $('ov-deal').hidden = true;
    if (ON) { if (R.isHost) R.act({ t: 'next' }); return; }
    if (M.matchOver) { startMatch(); return; }
    nextDeal();
  });

  function startMatch() {
    store.set('opts', opts);
    M = E.newMatch();
    paused = false;
    $('ov-start').hidden = true;
    nextDeal();
  }

  // ---------- menük ----------
  function syncOpts() {
    document.querySelectorAll('.tgl').forEach((t) => t.classList.toggle('on', !!opts[t.dataset.opt]));
    const s = store.get('stats', { played: 0, won: 0 });
    $('best').textContent = s.played ? 'Partik: ' + s.played + ' · megnyert: ' + s.won : '';
    $('pts-toggle').textContent = 'Pontjaim: ' + (opts.showPts ? 'látszanak' : 'rejtve');
  }
  document.querySelectorAll('.tgl').forEach((t) => t.addEventListener('click', () => { opts[t.dataset.opt] = !opts[t.dataset.opt]; store.set('opts', opts); syncOpts(); }));
  $('start-btn').addEventListener('click', () => { ON = false; startMatch(); });
  $('continue-btn').addEventListener('click', () => {
    const o = load();
    if (!o) { startMatch(); return; }
    M = o; S = M.S;
    paused = false;
    $('ov-start').hidden = true;
    shownTrick = S.trick.slice();
    if (S.over) { if (M.matchOver) startMatch(); else nextDeal(); return; }
    schedule();
  });
  let rulesFrom = null;
  document.querySelectorAll('.rules-open').forEach((b) => b.addEventListener('click', () => {
    rulesFrom = b.closest('.overlay');
    if (rulesFrom) rulesFrom.hidden = true;
    $('ov-rules').hidden = false;
  }));
  $('rules-close').addEventListener('click', () => { $('ov-rules').hidden = true; if (rulesFrom) rulesFrom.hidden = false; });
  function openMenu() {
    if (!M) return;
    if (!ON) { paused = true; clearTimeout(timer); }
    $('new-match-btn').hidden = ON;
    $('leave-btn').hidden = !ON;
    $('leave-btn').textContent = ON && R && R.isHost ? 'Szoba bezárása (kilépés)' : 'Kilépés a szobából';
    $('menu-match').innerHTML = M.gp[0] + ' : ' + M.gp[1] + '<small>Te : ' + esc(OppShort()) + ' — ' + M.opts.target + ' pontig</small>';
    const RN = { reach66: '66 pont', ann66: 'bemondással 66', last: 'utolsó ütés', closeFail: 'sikertelen takarás' };
    $('menu-history').innerHTML = M.history.slice().reverse().map((h) => '<div>' + h.deal + '. leosztás: ' + (h.winner === 0 ? 'Te' : esc(OppShort())) + ' +' + h.gp + ' (' + RN[h.reason] + ')</div>').join('');
    syncOpts();
    $('ov-menu').hidden = false;
  }
  $('menu-btn').addEventListener('click', openMenu);
  $('score-btn').addEventListener('click', openMenu);
  $('resume-btn').addEventListener('click', () => { $('ov-menu').hidden = true; if (ON) return; paused = false; if (!busy) schedule(); });
  $('leave-btn').addEventListener('click', () => { $('ov-menu').hidden = true; leaveOnline(); });
  $('pts-toggle').addEventListener('click', () => { opts.showPts = !opts.showPts; store.set('opts', opts); syncOpts(); if (S) renderInfo(); });
  $('new-match-btn').addEventListener('click', () => {
    $('ov-menu').hidden = true;
    store.del('save');
    M = null; S = null; paused = true;
    $('continue-btn').hidden = true;
    syncOpts();
    $('ov-start').hidden = false;
  });
  window.addEventListener('resize', () => { if (S) { handEls.forEach((el) => el.remove()); handEls.clear(); renderAll(); } });
  document.addEventListener('visibilitychange', () => { if (document.hidden && M && !ON) save(); });
  document.addEventListener('keydown', (e) => {
    if (!myTurnNow()) return;
    const n = +e.key;
    if (n >= 1 && n <= 5) { const h = sortHand(S.hands[0]); if (h[n - 1]) onCardTap(h[n - 1].id); }
  });

  syncOpts();
  if (load()) $('continue-btn').hidden = false;

  // =====================================================================
  // ONLINE MÓD — két ember, a házigazda telefonja futtatja a szabálymotort.
  // Nyilvános állás: setState; a kéz, a saját pontok és az ismert ellenfél-lapok: setPrivate.
  // =====================================================================
  const NS = 'snapszer-r4w8/v1';
  const AUTO_MS = 30000;
  let H = null, lastPub = null, myPriv = null, Q = [], qBusy = false;

  function onlineAct(a) {
    waitAct = true;
    clearTimeout(waitT);
    waitT = setTimeout(() => { waitAct = false; if (S) renderAll(); }, 5000);
    renderAll();
    R.act(a);
  }

  // ---------- házigazda ----------
  function hostSave() {
    if (!H) return;
    store.set('onl:' + R.code, JSON.parse(JSON.stringify({ M: H.M, seats: H.seats, seq: H.seq }, (k, v) => (k === 'rnd' ? undefined : v))));
  }
  function hostLoad() {
    const o = store.get('onl:' + R.code, null);
    if (!o || !o.M || !o.M.S) return false;
    const M2 = o.M; M2.rnd = Math.random; M2.S.rnd = Math.random;
    const all = [].concat(M2.S.hands[0], M2.S.hands[1], M2.S.talon, M2.S.won[0], M2.S.won[1], M2.S.trick.map((x) => x.c));
    if (M2.S.trumpCard) M2.S.trumpCard = all.find((c) => c.id === M2.S.trumpCard.id) || M2.S.trumpCard;
    H = { M: M2, seats: o.seats, seq: o.seq || 0, offSince: {}, auto: {}, t: 0 };
    return true;
  }
  function hostStart() {
    const seats = R.players.slice(0, 2).map((p) => ({ pid: p.pid, name: p.name }));
    H = { M: E.newMatch(), seats, seq: H ? H.seq : 0, offSince: {}, auto: {}, t: 0 };
    E.newDeal(H.M);
    hostBroadcast([{ t: 'deal' }]);
  }
  function hostPub(ev) {
    const M2 = H.M, S2 = M2.S;
    return {
      v: 1, seq: H.seq, code: R.code,
      seats: H.seats.map((x, i) => ({ name: x.name, pid: x.pid, auto: !!H.auto[i], offline: !!H.offSince[x.pid] })),
      gp: M2.gp, dealNo: M2.dealNo, target: M2.opts.target, matchOver: M2.matchOver, winner: M2.winner, history: M2.history,
      S: {
        trump: S2.trump, trumpCard: S2.talon.length ? S2.talon[0] : null, talonN: S2.talon.length, closed: S2.closed, closer: S2.closer,
        handN: [S2.hands[0].length, S2.hands[1].length], tricks: S2.tricks, trick: S2.trick, phase: S2.phase, turn: S2.turn, leader: S2.leader,
        over: S2.over, result: S2.result, annList: S2.annList, dealer: S2.dealer,
      },
      ev: (ev || []).map((e) => {
        const c = Object.assign({}, e);
        if (c.t === 'draw' && !c.trump) c.card = null;   // a húzott lap titkos (kivéve a felfordított adut)
        return c;
      }),
    };
  }
  function hostPriv(i, ev, rej) {
    const S2 = H.M.S;
    const known = new Set(S2.known[i]);
    return { seq: H.seq, seat: i, hand: S2.hands[i], pts: S2.pts[i], ann: S2.ann[i],
      oppKnown: S2.hands[1 - i].filter((c) => known.has(c.id)),
      drawn: (ev || []).filter((e) => e.t === 'draw' && e.p === i).map((e) => e.card.id), rej: rej || 0 };
  }
  function hostBroadcast(ev) {
    H.seq++;
    H.seats.forEach((x, i) => R.setPrivate(x.pid, hostPriv(i, ev)));
    R.setState(hostPub(ev));
    hostSave();
    hostSchedule();
  }
  function hostAction(pid, a) {
    if (!H || !a) return;
    const M2 = H.M, S2 = M2.S;
    if (a.t === 'next') {
      if (pid !== R.me || !S2.over) return;
      if (M2.matchOver) { hostStart(); return; }
      E.newDeal(M2);
      hostBroadcast([{ t: 'deal' }]);
      return;
    }
    const seat = H.seats.findIndex((x) => x.pid === pid);
    if (seat < 0) return;
    if (H.auto[seat]) { H.auto[seat] = false; delete H.offSince[pid]; }
    let ev = null;
    if (a.t === 'play') ev = E.play(S2, M2, seat, a.id, !!a.announce);
    else if (a.t === 'exchange') ev = E.exchange(S2, seat);
    else if (a.t === 'close') ev = E.close(S2, seat);
    if (!ev) { H.rejects = (H.rejects || 0) + 1; H.rej = (H.rej || 0) + 1; R.setPrivate(pid, hostPriv(seat, [], H.rej)); return; }
    hostBroadcast(ev);
  }
  function hostAI() {
    if (!H) return;
    const S2 = H.M.S;
    if (S2.over || !H.auto[S2.turn]) return;
    const ev = E.applyAI(S2, H.M, S2.turn, E.aiChoose(S2, S2.turn, { samples: 12 }));
    if (ev) hostBroadcast(ev);
  }
  function hostSchedule() {
    if (!H) return;
    clearTimeout(H.t);
    const S2 = H.M.S;
    if (S2.over) return;
    const seat = S2.turn, x = H.seats[seat];
    if (H.auto[seat]) { H.t = setTimeout(hostAI, 1100); return; }
    const off = H.offSince[x.pid];
    if (off) H.t = setTimeout(() => { if (H && H.offSince[x.pid] && H.M.S.turn === seat) { H.auto[seat] = true; hostBroadcast([]); } }, Math.max(0, off + AUTO_MS - Date.now()));
  }
  function hostPlayers(list) {
    if (!H) return;
    let ch = false;
    H.seats.forEach((x, i) => {
      const p = list.find((y) => y.pid === x.pid);
      const on = !!(p && p.online);
      if (!on && !H.offSince[x.pid]) { H.offSince[x.pid] = Date.now(); ch = true; }
      if (on && H.offSince[x.pid]) { delete H.offSince[x.pid]; H.auto[i] = false; ch = true; }
    });
    if (ch) hostBroadcast([]);
  }

  // ---------- kliens ----------
  let viewPriv = null;
  function buildView(pub, priv) {
    viewPriv = priv;
    if (!pub || !pub.S) return null;
    mySeat = priv && typeof priv.seat === 'number' ? priv.seat : pub.seats.findIndex((x) => x.pid === R.me);
    if (mySeat < 0) mySeat = 0;
    const L = (a) => (a < 0 ? -1 : (a === mySeat ? 0 : 1));
    const A = (k) => (k === 0 ? mySeat : 1 - mySeat);
    const P = pub.S;
    const opp = pub.seats[1 - mySeat] || { name: 'Ellenfél' };
    oppInfo = { name: opp.name, auto: !!opp.auto, offline: !!opp.offline };
    const myHand = priv && priv.seat === mySeat ? priv.hand.slice() : [];
    const oppKnown = priv && priv.seat === mySeat ? priv.oppKnown : [];
    const oppHand = oppKnown.slice();
    while (oppHand.length < P.handN[A(1)]) oppHand.push({ id: 100 + oppHand.length, s: 'x', v: 0 });
    const talon = [];
    if (P.talonN > 0) { talon.push(P.trumpCard); for (let i = 1; i < P.talonN; i++) talon.push({ id: 200 + i, s: 'x', v: 0 }); }
    const oppAnn = P.annList.filter((x) => x.p === A(1)).reduce((t, x) => t + x.v, 0);
    const S2 = {
      hands: [myHand, oppHand], talon, trump: P.trump, trumpCard: P.trumpCard, closed: P.closed, closer: L(P.closer),
      leader: L(P.leader), turn: L(P.turn), phase: P.phase, trick: P.trick.map((x) => ({ p: L(x.p), c: x.c })),
      pts: [priv ? priv.pts : 0, 0], ann: [priv ? priv.ann : 0, oppAnn], tricks: [P.tricks[A(0)], P.tricks[A(1)]], won: [[], []],
      annList: P.annList.map((x) => Object.assign({}, x, { p: L(x.p) })), played: [], known: [oppKnown.map((c) => c.id), []],
      over: P.over, dealer: L(P.dealer), lastWinner: -1,
      result: P.result ? Object.assign({}, P.result, { winner: L(P.result.winner), closer: L(P.result.closer),
        credited: [P.result.credited[A(0)], P.result.credited[A(1)]], tricks: [P.result.tricks[A(0)], P.result.tricks[A(1)]] }) : null,
    };
    const M2 = { gp: [pub.gp[A(0)], pub.gp[A(1)]], dealNo: pub.dealNo, opts: { target: pub.target }, matchOver: pub.matchOver, winner: L(pub.winner),
      history: pub.history.map((h) => Object.assign({}, h, { winner: L(h.winner) })), S: S2, online: true };
    return M2;
  }
  function rotEv(evs, priv) {
    const L = (a) => (a === mySeat ? 0 : 1);
    const myDrawn = priv && priv.drawn ? priv.drawn.slice() : [];
    let ph = 0;
    return (evs || []).map((e) => {
      const c = Object.assign({}, e);
      for (const k of ['p', 'w', 'winner']) if (typeof c[k] === 'number') c[k] = L(c[k]);
      if (c.t === 'draw' && !c.card) {
        if (c.p === 0 && myDrawn.length) { const id = myDrawn.shift(); c.card = S.hands[0].find((x) => x.id === id) || { id: -1 - ph++, s: 'x', v: 0 }; }
        else c.card = { id: -1 - ph++, s: 'x', v: 0 };
      }
      return c;
    });
  }
  async function showPub(st, animateIt) {
    const first = !M || !M.online;
    lastPub = st;
    const V = buildView(st, myPriv);
    if (!V) return;
    M = V; S = V.S;
    waitAct = false; clearTimeout(waitT);
    if (!S.over) $('ov-deal').hidden = true;
    const evs = animateIt ? rotEv(st.ev, myPriv) : [];
    const deal = evs.some((e) => e.t === 'deal');
    if (first || deal) {
      shownTrick = S.trick.slice(); pendingDraw = []; annMode = null;
      handEls.forEach((el) => el.remove()); handEls.clear(); prevIds = new Set();
      if (deal && !fast) { await dealAnim(); prevIds = new Set(); if (!fast) toast(S.leader === 0 ? 'Te hívsz először' : OppA() + ' hív először'); }
    } else if (evs.length) {
      busy = true;
      try { await animate(evs); } finally { busy = false; }
    }
    shownTrick = S.trick.slice();
    renderAll();
    if (S.over) showDeal();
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
      if (V) { M = V; S = V.S; waitAct = false; renderAll(); }
    }
  }
  function enterOnlineGame() {
    ON = true; paused = false; busy = false; annMode = null;
    M = null; S = null; lastPub = null;
    ['ov-online', 'ov-start', 'ov-menu', 'ov-deal'].forEach((id) => { $(id).hidden = true; });
    handEls.forEach((el) => el.remove()); handEls.clear();
    $('status').textContent = 'Várakozás a házigazdára…';
  }
  function attachRoom(room) {
    R = room;
    Online.autoBanner(room);
    room.on('start', () => {
      enterOnlineGame();
      if (room.isHost && !H) { if (!hostLoad()) hostStart(); else hostBroadcast([]); }
    });
    room.on('state', (st) => { if (!ON || !st || st.v !== 1) return; Q.push(st); pump(); });
    room.on('private', (d) => {
      if (!d) return;
      myPriv = d;
      if (!ON) return;
      if (d.rej) { waitAct = false; toast('Ezt most nem lehet', 'bad'); }
      if (!qBusy && lastPub && d.seq <= lastPub.seq) { const V = buildView(lastPub, myPriv); if (V) { M = V; S = V.S; waitAct = false; renderAll(); } }
    });
    if (room.isHost) {
      room.on('action', (pid, a) => hostAction(pid, a));
      room.on('players', (list) => hostPlayers(list));
    }
    room.on('closed', () => { if (!room.isHost) closedByHost(); });
    room.on('kicked', (why) => { if (ON && why === 'removed') closedByHost('A házigazda eltávolított a szobából.'); });
    if (room.isHost && room.started) {
      enterOnlineGame();
      // (megvárjuk a titkosító kulcsok betöltését, hogy a kezek ne menjenek ki titkosítatlanul)
      Promise.resolve(room._kready).then(() => { if (R !== room || H) return; if (!hostLoad()) hostStart(); else hostBroadcast([]); });
      return;
    }
    Online.lobby($('onl-box'), room, {
      min: 2, title: 'Snapszer — szoba', accent: '#F5B83D', onText: '#2A1702',
      onStart: (r) => r.startGame({}),
      onLeave: () => { R = null; ON = false; openOnlineMenu(); },
      note: () => '<p class="sub" style="margin:4px 0 0">Pontosan 2 játékos. 7 játékpontig tart a parti.</p>',
    });
  }
  function openOnlineMenu() {
    $('ov-start').hidden = true;
    $('ov-online').hidden = false;
    Online.menu($('onl-box'), {
      ns: NS, title: 'Snapszer — online', max: 2, accent: '#F5B83D', onText: '#2A1702',
      onRoom: (room) => attachRoom(room),
      onBack: () => { $('ov-online').hidden = true; $('ov-start').hidden = false; },
    });
  }
  function resetToStart(msg) {
    ON = false; R = null; H = null; M = null; S = null; lastPub = null; myPriv = null; Q = []; waitAct = false;
    oppInfo = { name: 'Gép', auto: false, offline: false };
    Online.banner('');
    handEls.forEach((el) => el.remove()); handEls.clear();
    ['ov-deal', 'ov-menu', 'ov-online'].forEach((id) => { $(id).hidden = true; });
    paused = true;
    syncOpts();
    $('continue-btn').hidden = !load();
    $('ov-start').hidden = false;
    if (msg) toast(msg, 'bad');
  }
  function leaveOnline() {
    if (R) { try { R.leave(); } catch (e) {} if (H) store.del('onl:' + R.code); }
    resetToStart();
  }
  function closedByHost(msg) {
    if (!ON && !R) return;
    if (R) { try { R.leave(); } catch (e) {} }
    resetToStart(msg || 'A házigazda bezárta a szobát.');
  }
  $('online-btn').addEventListener('click', openOnlineMenu);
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
  window.__sim = (n, o) => E.simulate(n || 100, o);
  window.__game = {
    get M() { return M; }, get S() { return S; }, get busy() { return busy; }, E,
    setFast(v) { fast = !!v; },
    tap: onCardTap,
    start() { ON = false; startMatch(); },
    get online() { return { ON, R, H, lastPub, myPriv, mySeat, waitAct }; },
    sorted() { return S ? sortHand(S.hands[0]) : []; },
  };
})();
