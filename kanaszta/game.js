// Kanászta — felület (érintés elsődleges). Szabálymotor: engine.js, lapok: cards.js
'use strict';
(() => {
  const E = window.KanasztaEngine;
  const C = window.Cards;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const LS = { save: 'kan:save', mode: 'kan:mode', speed: 'kan:speed', stats: 'kan:stats' };
  const lsGet = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* tele / tiltott */ } };
  const lsDel = (k) => { try { localStorage.removeItem(k); } catch (e) { /* */ } };

  const AV_COLORS = ['#F2B84B', '#7DB4FF', '#4ADE80', '#F9A8D4'];
  let st = null;
  const sel = new Set();
  let newIds = new Set();
  let mode = lsGet(LS.mode, 4) === 2 ? 2 : 4;
  let speed = lsGet(LS.speed, 1) === 2 ? 2 : 1;
  let aiRunning = false, paused = false;
  let lastText = '';
  let flashMeld = null;
  const auto = { on: false, delay: 0 };

  /* ───── méretezés ───── */
  function layout() {
    const W = Math.min(window.innerWidth, 560) - 16;
    const H = window.innerHeight;
    let cw = Math.max(50, Math.min(76, W * (H >= 760 ? 0.175 : 0.155)));
    if (H < 700) cw = Math.min(cw, 54);
    document.documentElement.style.setProperty('--cw', cw + 'px');
    const mw = Math.max(30, Math.min(40, W * 0.09));
    document.documentElement.style.setProperty('--mw', mw + 'px');
    if (st) renderHand();
  }

  /* ───── szövegek ───── */
  const nm = (p) => st.names[p];
  function describe(la) {
    if (!la) return '';
    const me = la.p === 0;
    const who = me ? 'Te' : nm(la.p);
    switch (la.type) {
      case 'draw': {
        let s = me ? 'Húztál' + (la.n > 1 ? ' ' + la.n + ' lapot' : ' egy lapot') : who + ' húzott' + (la.n > 1 ? ' ' + la.n + ' lapot' : '');
        if (la.r3) s += la.r3 > 1 ? `, és ${la.r3} piros hármast ${me ? 'tettél' : 'tett'} ki` : `, és piros hármast ${me ? 'tettél' : 'tett'} ki`;
        return s + '.';
      }
      case 'take': return `${who} ${me ? 'felvetted' : 'felvette'} a dobott paklit (${la.n} lap).`;
      case 'meld': return la.rank === 3 ? `${who} ${me ? 'kiraktad' : 'kirakta'} a fekete hármasokat.` : `${who} ${me ? 'kiraktál' : 'kirakott'}: ${la.n} × ${C.rankLabel(la.rank)}.`;
      case 'add': return `${who} ${la.n} lapot ${me ? 'tettél' : 'tett'} a(z) ${C.rankLabel(la.rank)} kirakáshoz.`;
      case 'discard': return `${who} ${me ? 'eldobtad' : 'eldobta'}: ${C.label(la.card)}.`;
    }
    return '';
  }

  /* ───── kirajzolás ───── */
  function playerChip(p) {
    const turn = st.turn === p && (st.phase === 'draw' || st.phase === 'play');
    const initial = p === 0 ? 'Te' : nm(p)[0];
    const label = p === 0 ? 'Te' : nm(p) + (st.mode === 4 && p === 2 ? ' · társ' : '');
    return `<div class="pl${turn ? ' turn' + (p !== 0 ? ' think' : '') : ''}"><span class="av" style="background:${AV_COLORS[p]}">${p === 0 ? '★' : initial}</span>${esc(label)}<span class="cnt"><i></i>${st.hands[p].length}</span></div>`;
  }
  function r3HTML(t) {
    const cs = st.red3[t];
    if (!cs.length) return '';
    return `<span class="lbl">+${cs.length === 4 ? 800 : cs.length * 100}</span>` + cs.map((c) => C.miniHTML(c)).join('');
  }
  const rankOrder = (r) => (r === 3 ? 0 : r === 1 ? 14 : r);
  function meldsHTML(t) {
    const ms = st.melds[t];
    if (!ms.length) {
      const req = st.minReq[t];
      return `<div class="empty">${t === 0 ? 'Még nincs kirakásotok.' : 'Még nem raktak ki.'} Kezdő minimum: ${req} pont.</div>`;
    }
    const myTurn = st.turn === 0 || (st.mode === 4 && st.turn === 2);
    const staged = t === st.teamOf[st.turn] && !st.ti.meldedAtStart;
    const selCards = [...sel].map((id) => st.hands[0].find((c) => c.id === id)).filter(Boolean);
    const canAdd = st.turn === 0 && st.phase === 'play' && t === 0 && selCards.length > 0;
    const idx = ms.map((m, i) => i).sort((a, b) => rankOrder(ms[a].rank) - rankOrder(ms[b].rank));
    return idx.map((i) => {
      const m = ms[i];
      const nats = m.cards.filter((c) => !E.isWild(c));
      const wild = m.cards.length - nats.length;
      const can = E.isCanasta(m);
      const nat = can && wild === 0;
      let rep = nats[0];
      if (can) rep = nats.find((c) => (nat ? C.isRed(c.s) : !C.isRed(c.s))) || rep;
      const addable = canAdd && !m.black3 && selCards.every((c) => E.isWild(c) || c.r === m.rank);
      const cls = ['meld', can ? (nat ? 'can-nat' : 'can-mix') : '', staged && myTurn ? 'staged' : '', addable ? 'addable' : '', flashMeld === t + ':' + m.rank ? 'flash' : ''].join(' ');
      const ghosts = (m.cards.length >= 5 ? '<div class="ghost g2"></div>' : '') + (m.cards.length >= 3 ? '<div class="ghost g1"></div>' : '');
      return `<div class="${cls}" data-t="${t}" data-mi="${i}"><div class="stack">${ghosts}${C.miniHTML(rep)}</div><div class="n">${m.cards.length}</div>` +
        `<div class="w">${wild ? '★' + wild : ''}</div>${can ? `<div class="ribbon">${nat ? 'TISZTA' : 'VEGYES'}</div>` : ''}</div>`;
    }).join('');
  }

  function renderCenter() {
    const s = st.stock.length;
    let h = '';
    if (s === 0) h = '<div class="slot">Üres</div>';
    else for (let i = 0; i < Math.min(3, Math.ceil(s / 20)); i++) h += C.backHTML();
    h += `<span class="badge">${s}</span>`;
    const myDraw = st.turn === 0 && st.phase === 'draw';
    $('stock').innerHTML = h;
    $('stock').classList.toggle('hint', myDraw && s > 0);
    const top = E.pileTop(st);
    let p = '';
    if (!top) p = '<div class="slot">Dobott</div>';
    else {
      const frozenWild = st.pile.slice(0, -1).reverse().find((c) => E.isWild(c) || E.isRed3(c));
      if (frozenWild) p += C.html(frozenWild, 'under');
      p += C.html(top);
      if (E.pileFrozenByWild(st)) p += '<span class="frz" title="Fagyott">❄</span>';
      else if (E.isBlack3(top)) p += '<span class="frz lock" title="Zárva">⊘</span>';
    }
    p += `<span class="badge">${st.pile.length}</span>`;
    $('pile').innerHTML = p;
    $('pile').classList.toggle('hint', myDraw && !!top && E.pickupOptions(st, 0).length > 0);
  }

  function renderMsg() {
    let h = '';
    const t0 = st.teamOf[0];
    if (st.phase === 'handEnd' || st.phase === 'gameEnd') h = '<b>A leosztás véget ért.</b>';
    else if (st.turn !== 0) {
      h = `<span class="who">${esc(nm(st.turn))}</span> következik…`;
    } else if (st.phase === 'draw') {
      if (st.stock.length === 0) h = '<b>Elfogyott a pakli!</b> Fel kell venned a dobott lapokat.';
      else h = `<b>Te jössz!</b> Húzz a pakliból${st.mode === 2 ? ' (2 lap)' : ''}, vagy koppints a dobott paklira.`;
    } else {
      const req = st.minReq[t0];
      if (st.pendingPile) {
        h = `Rakd ki a kezdő kirakást: <b>${st.ti.pts} / ${req}</b> pont. A felvett ${st.pendingPile.length} lap ezután kerül a kezedbe.`;
        h += `<div class="prog"><i style="width:${Math.min(100, st.ti.pts / req * 100)}%"></i></div>`;
      } else if (!E.initialMet(st) && st.ti.pts > 0) {
        h = `Kezdő kirakás: <b>${st.ti.pts} / ${req}</b> pont. Rakj ki még, vagy vond vissza.`;
        h += `<div class="prog"><i style="width:${Math.min(100, st.ti.pts / req * 100)}%"></i></div>`;
      } else if (!st.ti.meldedAtStart && st.ti.pts === 0) {
        h = `Kezdő kirakáshoz legalább <b>${req}</b> pont kell. Jelöld ki a lapokat → <b>Kirak</b>. Végül dobj egy lapot.`;
      } else {
        h = 'Rakj ki vagy tegyél lapot a kirakásaitokhoz, aztán <b>dobj el egy lapot</b>.';
      }
    }
    h = '<div>' + h.replace('<div class="prog">', '</div><div class="prog">') + (h.includes('<div class="prog">') ? '' : '</div>');
    if (lastText) h += `<div class="last">${esc(lastText)}</div>`;
    $('msg').innerHTML = h;
  }

  function sortedHand() { return st.hands[0].slice().sort((a, b) => E.sortKey(a) - E.sortKey(b)); }
  function renderHand() {
    const hand = sortedHand();
    const wrap = $('hand-wrap');
    const W = wrap.clientWidth - 16;
    const cw = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--cw')) || 58;
    const n = hand.length;
    let step = cw * 0.66;
    if (n > 1) step = Math.min(step, (W - cw) / (n - 1));
    step = Math.max(step, Math.max(18, cw * 0.34));
    document.documentElement.style.setProperty('--step', step + 'px');
    const el = $('hand');
    el.innerHTML = hand.map((c) => C.html(c, (sel.has(c.id) ? 'sel' : '') + (newIds.has(c.id) ? ' new' : ''))).join('');
    el.classList.toggle('dim', st.turn !== 0 && (st.phase === 'draw' || st.phase === 'play'));
  }

  function renderButtons() {
    const my = st.turn === 0 && !auto.on;
    const play = my && st.phase === 'play';
    $('b-undo').disabled = !(play && st.ti.snap && (st.ti.tookPile || st.ti.pts > 0));
    $('b-meld').disabled = !(play && sel.size > 0);
    $('b-disc').disabled = !(play && sel.size === 1 && !st.pendingPile);
    $('b-clear').disabled = sel.size === 0;
  }

  function render() {
    if (!st) return;
    document.querySelector('.sc.us small').textContent = st.mode === 2 ? 'Te' : 'Mi';
    document.querySelector('.sc.them small').textContent = st.mode === 2 ? nm(1) : 'Ők';
    $('sc-us').textContent = st.scores[0];
    $('sc-them').textContent = st.scores[1];
    const opp = st.mode === 4 ? [1, 3] : [1];
    const us = st.mode === 4 ? [0, 2] : [0];
    $('opp-players').innerHTML = opp.map(playerChip).join('');
    $('us-players').innerHTML = us.map(playerChip).join('');
    $('opp-r3').innerHTML = r3HTML(1);
    $('us-r3').innerHTML = r3HTML(0);
    $('opp-melds').innerHTML = meldsHTML(1);
    $('us-melds').innerHTML = meldsHTML(0);
    renderCenter();
    renderMsg();
    renderHand();
    renderButtons();
  }

  let toastT = 0;
  function toast(text, ok) {
    const t = $('toast');
    t.textContent = text;
    t.className = 'toast' + (ok ? ' ok' : '');
    t.hidden = false;
    clearTimeout(toastT);
    toastT = setTimeout(() => { t.hidden = true; }, ok ? 1800 : 2800);
  }

  function save() {
    if (!st) return;
    if (st.phase === 'gameEnd') lsDel(LS.save);
    else lsSet(LS.save, st);
  }

  /* ───── emberi lépések ───── */
  function afterHuman(res, okText) {
    if (!res.ok) { toast(res.err); render(); return false; }
    sel.clear();
    lastText = describe(st.lastAction);
    if (okText) toast(okText, true);
    render(); save();
    proceed();
    return true;
  }
  function canastaCheck(before) {
    const after = E.canastaCount(st, 0);
    return after > before ? 'Kanászta kész!' : null;
  }

  function onCard(id) {
    if (sel.has(id)) sel.delete(id); else sel.add(id);
    newIds.clear();
    renderHand(); renderButtons();
    $('us-melds').innerHTML = meldsHTML(0);
  }
  function onStock() {
    if (st.turn !== 0 || auto.on) return toast('Most nem te jössz.');
    if (st.phase !== 'draw') return toast('Már húztál ebben a körben. Rakj ki, majd dobj egy lapot.');
    const before = new Set(st.hands[0].map((c) => c.id));
    const r = E.drawStock(st, 0);
    if (r.ok) newIds = new Set(st.hands[0].filter((c) => !before.has(c.id)).map((c) => c.id));
    afterHuman(r);
  }
  function onPile() {
    if (st.turn !== 0 || auto.on) return toast('Most nem te jössz.');
    if (st.phase === 'play') {
      if (sel.size === 1) return onDiscard();
      return toast('Dobáshoz jelölj ki egy lapot, majd koppints ide vagy a Dob gombra.');
    }
    if (st.phase !== 'draw') return;
    const before = new Set(st.hands[0].map((c) => c.id));
    const cb = E.canastaCount(st, 0);
    let r;
    if (sel.size) r = E.takePile(st, 0, [...sel]);
    else {
      const opts = E.pickupOptions(st, 0);
      r = { ok: false, err: whyNoPickup() };
      for (const o of opts) { r = E.takePile(st, 0, o); if (r.ok) break; }
    }
    if (r.ok) newIds = new Set(st.hands[0].filter((c) => !before.has(c.id)).map((c) => c.id));
    if (r.ok) flashMeld = '0:' + st.lastAction.rank;
    afterHuman(r, r.ok ? (canastaCheck(cb) || (st.pendingPile ? 'Felvetted — most rakd ki a minimumot!' : 'Felvetted a paklit!')) : null);
  }
  function whyNoPickup() {
    const top = E.pileTop(st);
    if (!top) return 'Nincs dobott lap.';
    if (E.isWild(top)) return 'Vad lap van felül — nem vehető fel.';
    if (E.isBlack3(top)) return 'Fekete hármas zárja a paklit — most nem vehető fel.';
    if (top.r === 3) return 'Ez a lap nem vehető fel.';
    if (!st.ti.meldedAtStart) return `Felvételhez 2 db ${C.rankLabel(top.r)} kell a kezedben (kezdő kirakás előtt a pakli fagyott).`;
    if (E.pileFrozenByWild(st)) return `Fagyott a pakli: 2 db természetes ${C.rankLabel(top.r)} kell a kezedben.`;
    return `Nem tudod felhasználni a felső lapot (${C.label(top)}).`;
  }
  function onMeld() {
    if (st.turn !== 0 || st.phase !== 'play') return;
    const ids = [...sel];
    const cards = ids.map((id) => st.hands[0].find((c) => c.id === id));
    const cb = E.canastaCount(st, 0);
    let r;
    if (ids.length >= 3) r = E.meldNew(st, 0, ids);
    else {
      const nat = cards.find((c) => !E.isWild(c));
      const mi = nat ? st.melds[0].findIndex((m) => m.rank === nat.r && !m.black3) : -1;
      if (mi < 0) r = { ok: false, err: nat ? 'Új kirakáshoz legalább 3 lap kell.' : 'Koppints arra a kirakásra, amelyhez a vad lapot tennéd.' };
      else r = E.addToMeld(st, 0, mi, ids);
    }
    if (r.ok && st.lastAction) flashMeld = '0:' + st.lastAction.rank;
    afterHuman(r, r.ok ? canastaCheck(cb) : null);
  }
  function onMeldTap(t, mi) {
    const m = st.melds[t][mi];
    if (!m) return;
    if (t !== 0 || st.turn !== 0 || st.phase !== 'play' || !sel.size) {
      const w = m.cards.filter(E.isWild).length;
      const can = E.isCanasta(m);
      return toast(`${C.rankLabel(m.rank)}: ${m.cards.length} lap${w ? `, ebből ${w} vad` : ''}${can ? (w ? ' — vegyes kanászta' : ' — tiszta kanászta') : ''}.`, true);
    }
    const cb = E.canastaCount(st, 0);
    const r = E.addToMeld(st, 0, mi, [...sel]);
    if (r.ok) flashMeld = '0:' + m.rank;
    afterHuman(r, r.ok ? canastaCheck(cb) : null);
  }
  function onDiscard() {
    if (st.turn !== 0 || st.phase !== 'play') return;
    if (sel.size !== 1) return toast('Pontosan egy lapot jelölj ki a dobáshoz.');
    newIds.clear();
    afterHuman(E.discard(st, 0, [...sel][0]));
  }
  function onUndo() {
    const r = E.undo(st, 0);
    if (r.ok) { sel.clear(); lastText = 'Visszavontad a lépéseidet.'; }
    else toast(r.err);
    render(); save();
  }

  /* ───── játékmenet ───── */
  function proceed() {
    if (st.phase === 'handEnd' || st.phase === 'gameEnd') { setTimeout(showHandEnd, auto.on ? auto.delay : 700); return; }
    if (st.turn !== 0 || auto.on) runAI();
  }
  function stepDelay() {
    if (auto.on) return auto.delay;
    if (auto.aiDelay != null) return auto.aiDelay;
    const base = st.phase === 'draw' ? 650 : 780;
    return speed === 2 ? base * 0.4 : base;
  }
  async function runAI() {
    if (aiRunning) return;
    aiRunning = true;
    try {
      while (st && (st.phase === 'draw' || st.phase === 'play') && (st.turn !== 0 || auto.on)) {
        await sleep(stepDelay());
        while (paused) await sleep(150);
        if (!st || !(st.phase === 'draw' || st.phase === 'play') || (st.turn === 0 && !auto.on)) break;
        const myTeam = st.teamOf[st.turn] === 0;
        const cb = E.canastaCount(st, 0);
        const r = E.aiStep(st);
        if (r == null) { console.warn('aiStep: nincs lépés'); break; }
        if (st.lastAction && (st.lastAction.type === 'meld' || st.lastAction.type === 'add' || st.lastAction.type === 'take')) flashMeld = st.teamOf[st.lastAction.p] + ':' + st.lastAction.rank;
        else flashMeld = null;
        lastText = describe(st.lastAction);
        if (myTeam && E.canastaCount(st, 0) > cb && !auto.on) toast(nm(st.lastAction.p) + ': kanászta kész!', true);
        render(); save();
      }
    } finally { aiRunning = false; }
    flashMeld = null;
    if (st && (st.phase === 'handEnd' || st.phase === 'gameEnd')) setTimeout(showHandEnd, auto.on ? auto.delay : 900);
    else if (st) render();
  }

  function showHandEnd() {
    if (!st || !st.summary) return;
    const s = st.summary;
    const title = s.reason === 'out'
      ? (s.outP === 0 ? 'Kimentél!' : nm(s.outP) + ' kiment' + (s.concealed ? ' — rejtve!' : '!'))
      : 'Elfogyott a pakli';
    $('hand-title').textContent = title;
    const diff = s.rows[0].total - s.rows[1].total;
    $('hand-sub').textContent = `${s.handNo}. leosztás · ` + (diff === 0 ? 'Döntetlen leosztás.' : st.mode === 2 ? (diff > 0 ? `${diff} ponttal jobb voltál.` : `${-diff} ponttal jobb volt ${nm(1)}.`) : diff > 0 ? `${diff} ponttal jobbak voltatok.` : `${-diff} ponttal jobbak voltak.`);
    const f = (v) => `<span class="${v < 0 ? 'neg' : ''}">${v > 0 ? '+' : ''}${v}</span>`;
    const r = s.rows;
    const row = (label, a, b, cls) => `<tr class="${cls || ''}"><td>${label}</td><td class="us">${a}</td><td>${b}</td></tr>`;
    let h = st.mode === 2 ? `<tr><th></th><th>Te</th><th>${esc(nm(1))}</th></tr>` : `<tr><th></th><th>Mi</th><th>Ők</th></tr>`;
    const canTxt = (x) => (x.nat || x.mix ? `${f(x.canasta)}<br><small>${x.nat ? x.nat + ' tiszta' : ''}${x.nat && x.mix ? ', ' : ''}${x.mix ? x.mix + ' vegyes' : ''}</small>` : '0');
    h += row('Kanászták', canTxt(r[0]), canTxt(r[1]));
    h += row('Piros hármasok', f(r[0].r3), f(r[1].r3));
    h += row('Kimenés', f(r[0].out), f(r[1].out));
    h += row('Kirakott lapok', f(r[0].melded), f(r[1].melded));
    h += row('Kézben maradt', f(-r[0].inHand), f(-r[1].inHand));
    h += row('Leosztás', f(r[0].total), f(r[1].total), 'tot');
    h += row('Összesen', s.scores[0], s.scores[1], 'grand');
    $('hand-table').innerHTML = h;
    $('b-next').textContent = st.phase === 'gameEnd' ? 'Eredmény' : 'Következő leosztás';
    show('ov-hand');
    if (auto.on) setTimeout(() => { if (!$('ov-hand').hidden) $('b-next').click(); }, auto.delay);
  }
  function nextHand() {
    hide('ov-hand');
    if (st.phase === 'gameEnd') return showEnd();
    E.startHand(st);
    sel.clear(); newIds.clear(); lastText = '';
    render(); save();
    proceed();
  }
  function showEnd() {
    const w = st.winner;
    const stats = lsGet(LS.stats, { games: 0, wins: 0 });
    if (!st.counted) {
      st.counted = true;
      stats.games++; if (w === 0) stats.wins++;
      lsSet(LS.stats, stats);
    }
    $('end-title').textContent = w === 0 ? 'Győzelem!' : w === 1 ? 'Vereség' : 'Döntetlen';
    $('end-sub').textContent = w === 0 ? (st.mode === 4 ? 'Panni és te nyertétek a játszmát.' : 'Megverted a gépet!') : w === 1 ? 'Most az ellenfél volt jobb — visszavágó?' : 'Hajszálpontosan egyforma!';
    $('end-us-l').textContent = st.mode === 2 ? 'Te' : 'Mi';
    $('end-them-l').textContent = st.mode === 2 ? nm(1) : 'Ők';
    $('end-us').textContent = st.scores[0];
    $('end-them').textContent = st.scores[1];
    $('end-record').textContent = `Győzelmeid: ${stats.wins} / ${stats.games} játszma`;
    lsDel(LS.save);
    show('ov-end');
    if (auto.on) setTimeout(() => { if (!$('ov-end').hidden && auto.on) { hide('ov-end'); startGame(st.mode); } }, auto.delay);
  }

  function startGame(m) {
    mode = m; lsSet(LS.mode, m);
    st = E.newGame({ mode: m });
    sel.clear(); newIds.clear(); lastText = '';
    $('app').hidden = false;
    hideAll();
    render(); save();
    proceed();
  }
  function resumeGame(saved) {
    st = saved;
    sel.clear(); newIds.clear(); lastText = describe(st.lastAction);
    $('app').hidden = false;
    hideAll();
    render();
    if (st.phase === 'handEnd' || st.phase === 'gameEnd') showHandEnd();
    else proceed();
  }

  function scoresTable() {
    let h = st.mode === 2 ? `<tr><th>#</th><th>Te</th><th>${esc(nm(1))}</th></tr>` : '<tr><th>#</th><th>Mi</th><th>Ők</th></tr>';
    st.history.forEach((x, i) => { h += `<tr><td>${i + 1}.</td><td class="us">${x[0]}</td><td>${x[1]}</td></tr>`; });
    h += `<tr class="grand"><td>Össz.</td><td>${st.scores[0]}</td><td>${st.scores[1]}</td></tr>`;
    if (!st.history.length) h += '<tr><td colspan="3" style="text-align:center;color:#A1A1AA">Még nincs lezárt leosztás.</td></tr>';
    $('hist-table').innerHTML = h;
    show('ov-scores');
  }

  /* ───── overlay-kezelés ───── */
  const OVS = ['ov-start', 'ov-menu', 'ov-hand', 'ov-scores', 'ov-rules', 'ov-end'];
  let rulesBack = null;
  function show(id) { $(id).hidden = false; }
  function hide(id) { $(id).hidden = true; }
  function hideAll() { OVS.forEach(hide); }
  function openStart() {
    hideAll();
    const saved = lsGet(LS.save, null);
    $('b-continue').hidden = !(saved && saved.v === 1 && saved.phase !== 'gameEnd');
    setSeg('mode-seg', 'mode', mode);
    show('ov-start');
  }
  function setSeg(id, attr, v) {
    for (const b of $(id).querySelectorAll('button')) b.classList.toggle('on', +b.dataset[attr] === v);
  }

  function startFan() {
    const cards = [{ id: 1, r: 1, s: 1 }, { id: 2, r: 13, s: 0 }, { id: 105, r: 0, s: 4 }, { id: 3, r: 12, s: 2 }, { id: 4, r: 2, s: 3 }];
    $('start-fan').innerHTML = cards.map((c, i) => C.html(c, '', ` style="transform: translateX(-50%) rotate(${(i - 2) * 13}deg)"`)).join('');
  }

  /* ───── események ───── */
  function bind() {
    $('hand').addEventListener('click', (e) => {
      const el = e.target.closest('.card');
      if (el) onCard(+el.dataset.id);
    });
    $('stock').addEventListener('click', onStock);
    $('pile').addEventListener('click', onPile);
    const meldClick = (e) => {
      const el = e.target.closest('.meld');
      if (el) onMeldTap(+el.dataset.t, +el.dataset.mi);
    };
    $('us-melds').addEventListener('click', meldClick);
    $('opp-melds').addEventListener('click', meldClick);
    $('b-meld').addEventListener('click', onMeld);
    $('b-disc').addEventListener('click', onDiscard);
    $('b-undo').addEventListener('click', onUndo);
    $('b-clear').addEventListener('click', () => { sel.clear(); render(); });
    $('b-menu').addEventListener('click', () => { paused = true; setSeg('speed-seg', 'speed', speed); show('ov-menu'); });
    $('b-resume').addEventListener('click', () => { hide('ov-menu'); paused = false; });
    $('b-help').addEventListener('click', () => { paused = true; rulesBack = null; show('ov-rules'); $('ov-rules').scrollTop = 0; });
    $('b-rules').addEventListener('click', () => { rulesBack = 'ov-start'; hide('ov-start'); show('ov-rules'); $('ov-rules').scrollTop = 0; });
    $('b-rules2').addEventListener('click', () => { rulesBack = 'ov-menu'; hide('ov-menu'); show('ov-rules'); $('ov-rules').scrollTop = 0; });
    $('b-rules-close').addEventListener('click', () => { hide('ov-rules'); if (rulesBack) show(rulesBack); else paused = false; });
    $('scorebar').addEventListener('click', () => { if (st) scoresTable(); });
    $('b-scores').addEventListener('click', () => { hide('ov-menu'); scoresTable(); rulesBack = 'ov-menu'; });
    $('b-scores-close').addEventListener('click', () => { hide('ov-scores'); if (!$('ov-menu').hidden || rulesBack === 'ov-menu') { show('ov-menu'); rulesBack = null; } });
    $('b-quit').addEventListener('click', () => { paused = false; save(); openStart(); });
    $('b-new').addEventListener('click', () => { paused = false; startGame(mode); });
    $('b-continue').addEventListener('click', () => { const s = lsGet(LS.save, null); paused = false; if (s) resumeGame(s); else startGame(mode); });
    $('mode-seg').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; mode = +b.dataset.mode; lsSet(LS.mode, mode); setSeg('mode-seg', 'mode', mode); });
    $('speed-seg').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; speed = +b.dataset.speed; lsSet(LS.speed, speed); setSeg('speed-seg', 'speed', speed); });
    $('b-next').addEventListener('click', nextHand);
    $('b-hand-menu').addEventListener('click', () => { save(); openStart(); });
    $('b-again').addEventListener('click', () => startGame(st ? st.mode : mode));
    $('b-end-menu').addEventListener('click', openStart);
    window.addEventListener('resize', layout);
    document.addEventListener('keydown', (e) => {
      if (!st || $('app').hidden) return;
      if (e.key === 'Enter') onMeld();
      else if (e.key === 'd' || e.key === 'D') onDiscard();
      else if (e.key === ' ') { e.preventDefault(); if (st.phase === 'draw') onStock(); }
      else if (e.key === 'Escape') { sel.clear(); render(); }
    });
    document.addEventListener('gesturestart', (e) => e.preventDefault());
  }

  // tesztekhez
  window.__game = {
    get state() { return st; },
    engine: E,
    simulate: (n, opts) => E.simulate(n, opts),
    start: (m) => startGame(m || 4),
    setAuto(on, delay) { auto.on = !!on; auto.delay = delay == null ? 0 : delay; if (st && on) proceed(); render(); },
    setAIDelay(ms) { auto.aiDelay = ms; },
    select(ids) { sel.clear(); ids.forEach((i) => sel.add(i)); render(); },
    render,
  };

  C.setBack({ a: '#6B1C2A', b: '#8E2A3B', line: '#E9B44C' });
  bind();
  layout();
  startFan();
  openStart();
})();
