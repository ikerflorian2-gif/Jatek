// Römi — felület (érintés elsődleges). Szabálymotor: engine.js, lapok: cards.js
'use strict';
(() => {
  const E = window.RomiEngine;
  const C = window.Cards;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const LS = { save: 'romi:save', pl: 'romi:players', lim: 'romi:limit', speed: 'romi:speed', sort: 'romi:sort', stats: 'romi:stats' };
  const lsGet = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* */ } };
  const lsDel = (k) => { try { localStorage.removeItem(k); } catch (e) { /* */ } };

  const AV_COLORS = ['#6CB8FF', '#F2B84B', '#4ADE80', '#F9A8D4'];
  let st = null;
  const sel = new Set();
  let newIds = new Set();
  let players = [2, 3, 4].includes(lsGet(LS.pl, 2)) ? lsGet(LS.pl, 2) : 2;
  let limit = [100, 250, 500].includes(lsGet(LS.lim, 250)) ? lsGet(LS.lim, 250) : 250;
  let speed = lsGet(LS.speed, 1) === 2 ? 2 : 1;
  let sortMode = lsGet(LS.sort, 'suit') === 'rank' ? 'rank' : 'suit';
  let aiRunning = false, paused = false;
  let lastText = '';
  let flashMid = null;
  const auto = { on: false, delay: 0, aiDelay: null };

  /* ───── méretezés ───── */
  function layout() {
    const W = Math.min(window.innerWidth, 560) - 16;
    const H = window.innerHeight;
    let cw = Math.max(50, Math.min(76, W * (H >= 760 ? 0.17 : 0.155)));
    if (H < 700) cw = Math.min(cw, 54);
    const root = document.documentElement.style;
    root.setProperty('--cw', cw + 'px');
    const tw = H < 700 ? 27 : Math.max(28, Math.min(36, W * 0.085));
    root.setProperty('--tw', tw + 'px');
    root.setProperty('--tstep', Math.round(tw * 0.52) + 'px');
    if (st) renderHand();
  }

  /* ───── szövegek ───── */
  const nm = (p) => st.names[p];
  const L = (c) => C.label(c);
  function meldText(m) {
    if (!m) return '';
    return m.cards.map((c) => (c.r === 0 ? 'Joker' : L(c))).join(' ');
  }
  function describe(la) {
    if (!la) return '';
    const me = la.p === 0;
    const who = me ? 'Te' : nm(la.p);
    const m = la.mid ? st.melds.find((x) => x.id === la.mid) : null;
    switch (la.type) {
      case 'draw': return me ? 'Húztál a pakliból.' : `${who} húzott a pakliból.`;
      case 'take': return me ? `Felvetted: ${L(la.card)}.` : `${who} felvette: ${L(la.card)}.`;
      case 'meld': return `${who} ${me ? 'leraktál' : 'lerakott'}: ${meldText(m)} (${la.pts} pont).`;
      case 'add': {
        const whose = la.owner === la.p ? (me ? 'a saját kombinációdhoz' : 'a saját kombinációjához') : la.owner === 0 ? 'a te kombinációdhoz' : nm(la.owner) + ' kombinációjához';
        const cards = la.ids.map((id) => m && m.cards.find((c) => c.id === id)).filter(Boolean).map((c) => (c.r === 0 ? 'Joker' : L(c))).join(', ');
        return `${who} ${me ? 'tettél' : 'tett'} ${whose}: ${cards}.`;
      }
      case 'swap': return `${who} ${me ? 'kicseréltél' : 'kicserélt'} egy jokert az asztalon.`;
      case 'discard': return `${who} ${me ? 'eldobtad' : 'eldobta'}: ${L(la.card)}.`;
    }
    return '';
  }

  /* ───── kirajzolás ───── */
  const live = () => st && (st.phase === 'draw' || st.phase === 'play');
  function oppChip(p) {
    const turn = live() && st.turn === p;
    return `<div class="pl opp${turn ? ' turn think' : ''}${st.opened[p] ? ' opened' : ''}" title="${st.opened[p] ? 'Már lerakott' : 'Még nem rakott le'}"><span class="av" style="background:${AV_COLORS[p]}">${esc(nm(p)[0])}</span>` +
      `<span class="txt"><span class="nm">${esc(nm(p))}</span><span class="sub2"><span class="cnt"><i></i>${st.hands[p].length}</span><span class="scr">${st.scores[p]} p</span></span></span></div>`;
  }
  function selCards() { return [...sel].map((id) => st.hands[0].find((c) => c.id === id)).filter(Boolean); }
  function renderTable() {
    const ms = st.melds;
    const myPlay = st.turn === 0 && st.phase === 'play' && !auto.on;
    const sc = selCards();
    const staged = new Set(st.ti.openedAtStart ? [] : st.ti.newMelds);
    if (!ms.length) {
      $('tmelds').innerHTML = `<div class="empty">Még üres az asztal. Az első lerakásnak legalább ${E.OPEN_MIN} pontot kell érnie.</div>`;
    } else {
      $('tmelds').innerHTML = ms.map((m) => {
        let cls = 'tm';
        if (staged.has(m.id) && st.turn === m.owner) cls += ' staged';
        if (myPlay && sc.length && st.opened[0]) {
          if (E.extendMeld(m, sc)) cls += ' addable';
          else if (sc.length === 1 && E.swapIndex(m, sc[0]) >= 0) cls += ' swappable';
        }
        if (flashMid === m.id) cls += ' flash';
        const cards = m.cards.map((c) => C.miniHTML(c, c.r === 0 ? 'jk' : '')).join('');
        const pts = staged.has(m.id) && st.turn === m.owner ? `<span class="pts">${E.meldPoints(m)}</span>` : '';
        return `<div class="${cls}" data-mid="${m.id}" style="--oc:${AV_COLORS[m.owner]}">${cards}${pts}</div>`;
      }).join('');
    }
    $('table-hint').textContent = myPlay && st.opened[0] && sc.length ? 'koppints egy kombinációra' : '';
  }
  function renderCenter() {
    const s = st.stock.length;
    let h = '';
    if (s === 0) h = '<div class="slot">Üres</div>';
    else for (let i = 0; i < Math.min(3, Math.ceil(s / 20)); i++) h += C.backHTML();
    h += `<span class="badge">${s}</span>`;
    const myDraw = st.turn === 0 && st.phase === 'draw' && !auto.on;
    $('stock').innerHTML = h;
    $('stock').classList.toggle('hint', myDraw);
    const top = E.pileTop(st);
    let p = '';
    if (!top) p = '<div class="slot">Dobott</div>';
    else {
      if (st.pile.length > 1) p += C.html(st.pile[st.pile.length - 2], '', ' style="transform:rotate(-7deg) translate(-3px,1px)"');
      p += C.html(top);
    }
    p += `<span class="badge">${st.pile.length}</span>`;
    $('pile').innerHTML = p;
  }
  function selFeedback() {
    const sc = selCards();
    if (st.turn !== 0 || st.phase !== 'play' || !sc.length) return '';
    if (sc.length >= 3) {
      const m = E.buildMeld(sc);
      if (m) return `<div class="selinfo good">✓ Érvényes ${m.type === 'set' ? 'csoport' : 'sor'} · ${m.pts} pont</div>`;
      return `<div class="selinfo bad">✕ ${esc(shortErr(sc))}</div>`;
    }
    if (sc.length === 1 && st.opened[0]) return '<div class="selinfo">Dobás, vagy koppints egy kombinációra.</div>';
    return `<div class="selinfo">${sc.length} lap kijelölve${st.opened[0] ? ' — koppints egy kombinációra, vagy jelölj ki még' : ' — kombinációhoz legalább 3 kell'}.</div>`;
  }
  function shortErr(cards) {
    const nat = cards.filter((c) => c.r !== 0);
    if (cards.length - nat.length > nat.length) return 'Túl sok joker.';
    if (nat.every((c) => c.r === nat[0].r)) return cards.length > 4 ? 'Csoport legfeljebb 4 lapból áll.' : 'Csoportban mind más színű legyen.';
    if (nat.every((c) => c.s === nat[0].s)) return 'Nem egymást követő lapok.';
    return 'Nem sor és nem csoport.';
  }
  function renderMsg() {
    let h = '';
    if (!live()) h = '<b>A kör véget ért.</b>';
    else if (st.turn !== 0) h = `<span class="who">${esc(nm(st.turn))}</span> következik…`;
    else if (auto.on) h = 'Automata játék…';
    else if (st.phase === 'draw') {
      h = '<b>Te jössz!</b> Húzz a pakliból, vagy vedd fel a dobott lapot — de csak ha még ebben a körben le is rakod.';
    } else {
      const must = st.ti.mustUse.map((id) => st.hands[0].find((c) => c.id === id)).filter(Boolean);
      if (must.length) {
        h = must[0].r === 0 ? 'A kicserélt <b>jokert</b> ebben a körben le kell raknod.' : `A felvett lapot (<b>${L(must[0])}</b>) ebben a körben le kell raknod.`;
        if (!st.opened[0]) h += ` Kell még: ${Math.max(0, E.OPEN_MIN - st.ti.pts)} pont.`;
      } else if (!st.opened[0] && st.ti.pts > 0) {
        h = `Első lerakás: <b>${st.ti.pts} / ${E.OPEN_MIN}</b> pont. Rakj le még, vagy vond vissza.`;
      } else if (!st.opened[0]) {
        h = st.ti.drew === 'start' ? `<b>Te kezdesz</b> (15 lap): rakj le, ha megvan az ${E.OPEN_MIN} pont, aztán dobj egy lapot.` : `Első lerakás: legalább <b>${E.OPEN_MIN}</b> pont. Ha nincs meg, csak <b>dobj</b> egy lapot.`;
      } else h = 'Rakj le, tegyél lapot a kombinációkhoz, végül <b>dobj</b> egy lapot.';
      if (!st.opened[0] && st.ti.pts > 0) h += `<div class="prog"><i style="width:${Math.min(100, st.ti.pts / E.OPEN_MIN * 100)}%"></i></div>`;
    }
    const fb = selFeedback();
    let out = '<div>' + h.replace('<div class="prog">', '</div><div class="prog">') + (h.includes('<div class="prog">') ? '' : '</div>');
    if (fb) out += fb;
    else if (lastText) out += `<div class="last">${esc(lastText)}</div>`;
    $('msg').innerHTML = out;
  }
  function sortedHand() { return st.hands[0].slice().sort(sortMode === 'suit' ? E.sortBySuit : E.sortByRank); }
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
    el.classList.toggle('dim', live() && st.turn !== 0);
  }
  function renderButtons() {
    const play = st.turn === 0 && st.phase === 'play' && !auto.on;
    const changed = st.ti.drew === 'pile' || st.ti.newMelds.length > 0 || st.lastAction && st.lastAction.p === 0 && ['add', 'swap', 'meld'].includes(st.lastAction.type);
    $('b-undo').disabled = !(play && st.ti.snap && changed);
    $('b-lay').disabled = !(play && sel.size >= 3);
    $('b-disc').disabled = !(play && sel.size === 1);
    $('b-sort').innerHTML = sortMode === 'suit' ? '⇅<br>szín' : '⇅<br>érték';
  }
  function renderInfo() {
    $('info').innerHTML = `<span>${st.round}. kör</span><span>határ: <b>${st.limit}</b></span><span class="me">Te: <b>${st.scores[0]}</b></span>`;
  }
  function render() {
    if (!st) return;
    renderInfo();
    $('opps').innerHTML = st.names.map((n, p) => (p === 0 ? '' : oppChip(p))).join('');
    renderTable();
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
    toastT = setTimeout(() => { t.hidden = true; }, ok ? 1800 : 3000);
  }
  function save() {
    if (!st) return;
    if (st.phase === 'gameEnd') lsDel(LS.save); else lsSet(LS.save, st);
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
  function onCard(id) {
    if (sel.has(id)) sel.delete(id); else sel.add(id);
    newIds.clear();
    renderHand(); renderButtons(); renderTable(); renderMsg();
  }
  function onStock() {
    if (st.turn !== 0 || auto.on || !live()) return toast('Most nem te jössz.');
    if (st.phase !== 'draw') return toast(st.ti.drew === 'start' ? 'Kezdőként nem húzol: rakj le, majd dobj egy lapot.' : 'Már húztál ebben a körben.');
    const before = new Set(st.hands[0].map((c) => c.id));
    const r = E.drawStock(st, 0);
    if (r.ok) newIds = new Set(st.hands[0].filter((c) => !before.has(c.id)).map((c) => c.id));
    afterHuman(r);
  }
  function onPile() {
    if (st.turn !== 0 || auto.on || !live()) return toast('Most nem te jössz.');
    if (st.phase === 'play') {
      if (sel.size === 1) return onDiscard();
      return toast('Dobáshoz jelölj ki egy lapot, majd koppints ide vagy a Dobás gombra.');
    }
    const top = E.pileTop(st);
    if (!top) return toast('Még nincs dobott lap — húzz a pakliból.');
    const r = E.takeDiscard(st, 0);
    if (r.ok) newIds = new Set([top.id]);
    afterHuman(r, r.ok ? 'Felvetted — ebben a körben le kell raknod!' : null);
  }
  function onLay() {
    if (st.turn !== 0 || st.phase !== 'play') return;
    const wasOpen = st.opened[0];
    const r = E.layMeld(st, 0, [...sel]);
    if (r.ok) flashMid = st.lastAction.mid;
    let ok = null;
    if (r.ok && !wasOpen && st.opened[0]) ok = `Megvan az első lerakás (${st.ti.pts} pont)!`;
    afterHuman(r, ok);
  }
  function onMeldTap(mid) {
    const m = st.melds.find((x) => x.id === mid);
    if (!m) return;
    if (st.turn !== 0 || st.phase !== 'play' || !sel.size || auto.on) {
      return toast(`${m.owner === 0 ? 'Saját' : nm(m.owner) + ':'} ${meldText(m)} (${E.meldPoints(m)} pont)`, true);
    }
    const sc = selCards();
    let r = E.addToMeld(st, 0, mid, [...sel]);
    let ok = null;
    if (!r.ok && sc.length === 1 && E.swapIndex(m, sc[0]) >= 0) {
      r = E.swapJoker(st, 0, mid, sc[0].id);
      if (r.ok) { ok = 'Kicserélted a jokert — ebben a körben le kell raknod!'; newIds = new Set([st.lastAction.jid]); }
    }
    if (r.ok) flashMid = mid;
    afterHuman(r, ok);
  }
  function onDiscard() {
    if (st.turn !== 0 || st.phase !== 'play') return;
    if (sel.size !== 1) return toast('Pontosan egy lapot jelölj ki a dobáshoz.');
    newIds.clear();
    afterHuman(E.discard(st, 0, [...sel][0]));
  }
  function onUndo() {
    const r = E.undo(st, 0);
    if (r.ok) { sel.clear(); newIds.clear(); lastText = 'Visszavontad a lépéseidet.'; } else toast(r.err);
    render(); save();
  }
  function onSort() {
    sortMode = sortMode === 'suit' ? 'rank' : 'suit';
    lsSet(LS.sort, sortMode);
    renderHand(); renderButtons();
  }

  /* ───── játékmenet ───── */
  function proceed() {
    if (st.phase === 'roundEnd' || st.phase === 'gameEnd') { setTimeout(showRoundEnd, auto.on ? auto.delay : 700); return; }
    if (st.turn !== 0 || auto.on) runAI();
  }
  function stepDelay() {
    if (auto.on) return auto.delay;
    if (auto.aiDelay != null) return auto.aiDelay;
    const base = st.phase === 'draw' ? 650 : 800;
    return speed === 2 ? base * 0.4 : base;
  }
  async function runAI() {
    if (aiRunning) return;
    aiRunning = true;
    try {
      while (st && live() && (st.turn !== 0 || auto.on)) {
        await sleep(stepDelay());
        while (paused) await sleep(150);
        if (!st || !live() || (st.turn === 0 && !auto.on)) break;
        const r = E.aiStep(st);
        if (r == null) { console.warn('aiStep: nincs lépés'); break; }
        flashMid = st.lastAction && st.lastAction.mid ? st.lastAction.mid : null;
        if (r !== 'undo') lastText = describe(st.lastAction);
        render(); save();
      }
    } finally { aiRunning = false; }
    flashMid = null;
    if (st && (st.phase === 'roundEnd' || st.phase === 'gameEnd')) setTimeout(showRoundEnd, auto.on ? auto.delay : 900);
    else if (st) render();
  }

  function showRoundEnd() {
    if (!st || !st.summary) return;
    render();
    const s = st.summary;
    $('round-title').textContent = s.winner == null ? 'Elfogyott a pakli' : s.winner === 0 ? 'Kimentél!' : nm(s.winner) + ' kiment!';
    $('round-sub').textContent = `${s.round}. kör` + (s.fromHand ? ' · Kézből römi — dupla büntetés!' : '') + (s.winner == null ? ' · mindenki büntetőpontot kap.' : '');
    let h = '<tr><th>Játékos</th><th>Kézben</th><th>Büntetés</th><th>Össz.</th></tr>';
    for (let p = 0; p < st.nP; p++) {
      const left = s.hands[p].slice().sort(E.sortBySuit).map((c) => C.miniHTML(c)).join('');
      h += `<tr class="${p === s.winner ? 'win' : ''}"><td class="${p === 0 ? 'me' : ''}">${esc(nm(p))}</td><td><div class="leftover">${left || '—'}</div></td><td>${s.pens[p] ? '+' + s.pens[p] : '0'}</td><td><b>${s.scores[p]}</b></td></tr>`;
    }
    $('round-table').innerHTML = h;
    $('b-next').textContent = st.phase === 'gameEnd' ? 'Eredmény' : 'Következő kör';
    show('ov-round');
    if (auto.on) setTimeout(() => { if (!$('ov-round').hidden) $('b-next').click(); }, auto.delay);
  }
  function nextRound() {
    hide('ov-round');
    if (st.phase === 'gameEnd') return showEnd();
    E.startRound(st);
    sel.clear(); newIds.clear(); lastText = '';
    render(); save();
    proceed();
  }
  function showEnd() {
    const stats = lsGet(LS.stats, { games: 0, wins: 0 });
    const won = st.winners && st.winners.includes(0);
    if (!st.counted) { st.counted = true; stats.games++; if (won) stats.wins++; lsSet(LS.stats, stats); }
    $('end-title').textContent = st.winner === 0 ? 'Győzelem!' : won ? 'Holtverseny!' : 'Vége a játéknak';
    const loser = st.scores.indexOf(Math.max(...st.scores));
    $('end-sub').textContent = (st.winner === 0 ? 'Neked lett a legkevesebb büntetőpontod. ' : won ? 'Megosztott első hely. ' : `${st.winners.map(nm).join(' és ')} nyert. `) + `${nm(loser) === 'Te' ? 'Te' : nm(loser)} érte el a ${st.limit} pontos határt.`;
    const order = st.scores.map((s, p) => p).sort((a, b) => st.scores[a] - st.scores[b]);
    let h = '<tr><th>#</th><th>Játékos</th><th>Pont</th></tr>';
    order.forEach((p, i) => { h += `<tr class="${st.winners.includes(p) ? 'win' : ''}"><td>${i + 1}.</td><td class="${p === 0 ? 'me' : ''}">${esc(nm(p))}</td><td><b>${st.scores[p]}</b></td></tr>`; });
    $('end-table').innerHTML = h;
    $('end-record').textContent = `Győzelmeid: ${stats.wins} / ${stats.games} játszma`;
    lsDel(LS.save);
    show('ov-end');
    if (auto.on) setTimeout(() => { if (!$('ov-end').hidden && auto.on) { hide('ov-end'); startGame(); } }, auto.delay);
  }

  function startGame() {
    st = E.newGame({ players, limit });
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
    if (st.phase === 'roundEnd' || st.phase === 'gameEnd') showRoundEnd(); else proceed();
  }
  function scoresTable() {
    let h = '<tr><th>Kör</th>' + st.names.map((n, p) => `<th>${esc(p === 0 ? 'Te' : n)}</th>`).join('') + '</tr>';
    st.history.forEach((row, i) => { h += `<tr><td>${i + 1}.</td>${row.map((v, p) => `<td class="${p === 0 ? 'me' : ''}">${v ? '+' + v : '0'}</td>`).join('')}</tr>`; });
    if (!st.history.length) h += `<tr><td colspan="${st.nP + 1}" style="text-align:center;color:#A1A1AA">Még nincs lezárt kör.</td></tr>`;
    h += '<tr class="grand"><td>Össz.</td>' + st.scores.map((v) => `<td>${v}</td>`).join('') + '</tr>';
    $('hist-table').innerHTML = h;
    $('scores-sub').textContent = `Büntetőpontok · a játék ${st.limit} pontnál ér véget, a legkevesebb pont nyer.`;
    show('ov-scores');
  }

  /* ───── overlay-kezelés ───── */
  const OVS = ['ov-start', 'ov-menu', 'ov-round', 'ov-scores', 'ov-rules', 'ov-end'];
  let back = null;
  function show(id) { $(id).hidden = false; }
  function hide(id) { $(id).hidden = true; }
  function hideAll() { OVS.forEach(hide); }
  function setSeg(id, attr, v) { for (const b of $(id).querySelectorAll('button')) b.classList.toggle('on', +b.dataset[attr] === v); }
  function openStart() {
    hideAll();
    const saved = lsGet(LS.save, null);
    $('b-continue').hidden = !(saved && saved.v === 1 && saved.phase !== 'gameEnd');
    setSeg('pl-seg', 'pl', players);
    setSeg('lim-seg', 'lim', limit);
    show('ov-start');
  }
  function startFan() {
    const cards = [{ id: 1, r: 7, s: 1 }, { id: 2, r: 8, s: 1 }, { id: 105, r: 0, s: 4 }, { id: 3, r: 10, s: 1 }, { id: 4, r: 11, s: 1 }];
    $('start-fan').innerHTML = cards.map((c, i) => C.html(c, '', ` style="transform: translateX(-50%) rotate(${(i - 2) * 13}deg)"`)).join('');
  }

  function bind() {
    $('hand').addEventListener('click', (e) => { const el = e.target.closest('.card'); if (el) onCard(+el.dataset.id); });
    $('stock').addEventListener('click', onStock);
    $('pile').addEventListener('click', onPile);
    $('tmelds').addEventListener('click', (e) => { const el = e.target.closest('.tm'); if (el) onMeldTap(+el.dataset.mid); });
    $('b-lay').addEventListener('click', onLay);
    $('b-disc').addEventListener('click', onDiscard);
    $('b-undo').addEventListener('click', onUndo);
    $('b-sort').addEventListener('click', onSort);
    $('b-menu').addEventListener('click', () => { paused = true; setSeg('speed-seg', 'speed', speed); show('ov-menu'); });
    $('b-resume').addEventListener('click', () => { hide('ov-menu'); paused = false; });
    $('b-help').addEventListener('click', () => { paused = true; back = null; show('ov-rules'); $('ov-rules').scrollTop = 0; });
    $('b-rules').addEventListener('click', () => { back = 'ov-start'; hide('ov-start'); show('ov-rules'); $('ov-rules').scrollTop = 0; });
    $('b-rules2').addEventListener('click', () => { back = 'ov-menu'; hide('ov-menu'); show('ov-rules'); $('ov-rules').scrollTop = 0; });
    $('b-rules-close').addEventListener('click', () => { hide('ov-rules'); if (back) show(back); else paused = false; });
    $('info').addEventListener('click', () => { if (st) { back = null; scoresTable(); } });
    $('b-scores').addEventListener('click', () => { hide('ov-menu'); back = 'ov-menu'; scoresTable(); });
    $('b-scores-close').addEventListener('click', () => { hide('ov-scores'); if (back === 'ov-menu') show('ov-menu'); back = null; });
    $('b-quit').addEventListener('click', () => { paused = false; save(); openStart(); });
    $('b-new').addEventListener('click', () => { paused = false; startGame(); });
    $('b-continue').addEventListener('click', () => { const s = lsGet(LS.save, null); paused = false; if (s) resumeGame(s); else startGame(); });
    $('pl-seg').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; players = +b.dataset.pl; lsSet(LS.pl, players); setSeg('pl-seg', 'pl', players); });
    $('lim-seg').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; limit = +b.dataset.lim; lsSet(LS.lim, limit); setSeg('lim-seg', 'lim', limit); });
    $('speed-seg').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; speed = +b.dataset.speed; lsSet(LS.speed, speed); setSeg('speed-seg', 'speed', speed); });
    $('b-next').addEventListener('click', nextRound);
    $('b-round-menu').addEventListener('click', () => { save(); openStart(); });
    $('b-again').addEventListener('click', startGame);
    $('b-end-menu').addEventListener('click', openStart);
    window.addEventListener('resize', layout);
    document.addEventListener('keydown', (e) => {
      if (!st || $('app').hidden) return;
      if (e.key === 'Enter') onLay();
      else if (e.key === 'd' || e.key === 'D') onDiscard();
      else if (e.key === 's' || e.key === 'S') onSort();
      else if (e.key === ' ') { e.preventDefault(); if (st.phase === 'draw') onStock(); }
      else if (e.key === 'Escape') { sel.clear(); render(); }
    });
    document.addEventListener('gesturestart', (e) => e.preventDefault());
  }

  window.__game = {
    get state() { return st; },
    engine: E,
    simulate: (n, opts) => E.simulate(n, opts),
    start(pl, lim) { if (pl) players = pl; if (lim) limit = lim; startGame(); },
    setAuto(on, delay) { auto.on = !!on; auto.delay = delay == null ? 0 : delay; if (st && on) proceed(); render(); },
    setAIDelay(ms) { auto.aiDelay = ms; },
    select(ids) { sel.clear(); ids.forEach((i) => sel.add(i)); render(); },
    render,
  };

  C.setBack({ a: '#1F3B73', b: '#2D4F8E', line: '#A9C8FF' });
  bind();
  layout();
  startFan();
  openStart();
})();
