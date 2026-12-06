// Römi — felület (érintés elsődleges). Szabálymotor: engine.js, lapok: cards.js
// Gép elleni és online (barátokkal) mód. A felület mindig nézetből (nyilvános + saját rész) rajzol;
// a motor gép elleni módban helyben, online a házigazdánál fut.
'use strict';
(() => {
  const E = window.RomiEngine;
  const C = window.Cards;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const LS = { save: 'romi:save', pl: 'romi:players', lim: 'romi:limit', speed: 'romi:speed', sort: 'romi:sort', stats: 'romi:stats', onl: 'romi:onl:' };
  const NS = 'romi-k3vd/v1';
  const lsGet = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* */ } };
  const lsDel = (k) => { try { localStorage.removeItem(k); } catch (e) { /* */ } };

  const AV_COLORS = ['#6CB8FF', '#F2B84B', '#4ADE80', '#F9A8D4'];
  const live = (s) => s && (s.phase === 'draw' || s.phase === 'play');

  let st = null;          // motorállás (gép ellen, illetve online a házigazdánál)
  let V = null;           // a kirajzolt nézet
  let ME = 0;             // saját hely
  let mode = 'local';     // 'local' | 'online'
  let room = null;
  let seq = 0;
  const onl = { seats: null, cfg: null, pub: null, priv: null, errN: 0, okN: 0, msgs: {}, awaySince: {}, away: [], opts: { bots: 0, limit: 250 },
    kp: null, hostPub: null, keys: {}, guestPubs: {}, chain: Promise.resolve(), decChain: Promise.resolve(), hk: null, gkey: null, rawPriv: null, timer: null };
  const sel = new Set();
  let newIds = new Set();
  let players = [2, 3, 4].includes(lsGet(LS.pl, 2)) ? lsGet(LS.pl, 2) : 2;
  let limit = [100, 250, 500].includes(lsGet(LS.lim, 250)) ? lsGet(LS.lim, 250) : 250;
  let speed = lsGet(LS.speed, 1) === 2 ? 2 : 1;
  let sortMode = lsGet(LS.sort, 'suit') === 'rank' ? 'rank' : 'suit';
  let aiRunning = false, paused = false;
  let lastText = '';
  let flashMid = null;
  let shownSummary = null;
  const auto = { on: false, delay: 0, aiDelay: null };

  /* ───── nézetek ───── */
  function canUndo(s) {
    const la = s.lastAction;
    return !!s.ti.snap && (s.ti.drew === 'pile' || s.ti.newMelds.length > 0 || !!(la && la.p === s.turn && ['add', 'swap', 'meld'].includes(la.type)));
  }
  function publicView(s) {
    let la = s.lastAction ? Object.assign({}, s.lastAction) : null;
    if (la && la.type === 'draw') delete la.id; // a húzott lap titkos
    return JSON.parse(JSON.stringify({
      v: 1, gid: s.gid, seq: s.seq || 0, nP: s.nP, names: s.names, limit: s.limit, scores: s.scores, history: s.history,
      round: s.round, phase: s.phase, winner: s.winner, winners: s.winners || null, turn: s.turn, opened: s.opened, melds: s.melds,
      stockN: s.stock.length, pile: s.pile.slice(-2), pileN: s.pile.length, handN: s.hands.map((h) => h.length),
      ti: { openedAtStart: s.ti.openedAtStart, pts: s.ti.pts, drew: s.ti.drew, mustUse: s.ti.mustUse, newMelds: s.ti.newMelds, canUndo: canUndo(s) },
      lastAction: la, summary: s.summary,
      away: mode === 'online' ? onl.away.slice() : [], bots: mode === 'online' && onl.seats ? onl.seats.map((x) => !!x.bot) : [],
      hk: mode === 'online' ? onl.hostPub : null,
    }));
  }
  function privateView(s, seat) {
    const m = onl.msgs[seat] || {};
    return JSON.parse(JSON.stringify({ seat, seq: s.seq || 0, hand: s.hands[seat], err: m.err || null, ok: m.ok || null }));
  }
  function makeView(pub, priv) {
    const v = Object.assign({}, pub);
    v.hands = pub.handN.map((n, i) => (priv && i === priv.seat ? priv.hand : new Array(n)));
    v.mySeat = priv ? priv.seat : 0;
    return v;
  }

  /* ───── akciók (a motor tulajdonosánál) ───── */
  const NOT_TURN = { ok: false, err: 'Most nem te jössz.' };
  const idList = (x) => (Array.isArray(x) ? x.filter((v) => typeof v === 'number').slice(0, 30) : []);
  function applyAct(s, seat, a) {
    if (!a || typeof a.t !== 'string') return { ok: false, err: 'Hibás lépés.' };
    if (s.turn !== seat || !live(s)) return NOT_TURN;
    const ids = idList(a.ids);
    let r, okText = null;
    switch (a.t) {
      case 'draw':
        if (s.phase !== 'draw') r = { ok: false, err: s.ti.drew === 'start' ? 'Kezdőként nem húzol: rakj le, majd dobj egy lapot.' : 'Már húztál ebben a körben.' };
        else r = E.drawStock(s, seat);
        break;
      case 'take':
        if (s.phase !== 'draw') r = { ok: false, err: s.ti.drew === 'start' ? 'Kezdőként nem veszel fel lapot: rakj le, majd dobj egy lapot.' : 'Már húztál ebben a körben.' };
        else if (!s.pile.length) r = { ok: false, err: 'Még nincs dobott lap — húzz a pakliból.' };
        else { r = E.takeDiscard(s, seat); if (r.ok) okText = 'Felvetted — ebben a körben le kell raknod!'; }
        break;
      case 'lay': {
        const was = s.opened[seat];
        r = E.layMeld(s, seat, ids);
        if (r.ok && !was && s.opened[seat]) okText = `Megvan az első lerakás (${s.ti.pts} pont)!`;
        break;
      }
      case 'add': {
        const mid = a.mid | 0;
        r = E.addToMeld(s, seat, mid, ids);
        const m = s.melds.find((x) => x.id === mid);
        const c = ids.length === 1 && s.hands[seat].find((x) => x.id === ids[0]);
        if (!r.ok && m && c && s.opened[seat] && E.swapIndex(m, c) >= 0) {
          r = E.swapJoker(s, seat, mid, c.id);
          if (r.ok) okText = 'Kicserélted a jokert — ebben a körben le kell raknod!';
        }
        break;
      }
      case 'disc': r = E.discard(s, seat, a.id); break;
      case 'undo': r = E.undo(s, seat); if (r.ok) okText = 'Visszavontad a lépéseidet.'; break;
      default: r = { ok: false, err: 'Ismeretlen lépés.' };
    }
    return { ok: r.ok, err: r.err, okText };
  }

  /* ───── a motor futtatása (helyi / házigazda) ───── */
  function isAISeat(seat) {
    if (mode === 'local') return seat !== 0 || auto.on;
    return !!(onl.seats && (onl.seats[seat].bot || onl.away[seat]));
  }
  function commit() {
    seq = Math.max(seq, st.seq || 0) + 1;
    st.seq = seq;
    if (mode === 'local') { onView(makeView(publicView(st), privateView(st, 0))); saveLocal(); }
    else { hostPublish(); hostSave(); }
  }
  function afterChange() { commit(); proceed(); }
  function proceed() { if (st && live(st) && isAISeat(st.turn)) runAI(); }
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
      while (st && live(st) && isAISeat(st.turn)) {
        await sleep(stepDelay());
        while (paused && mode === 'local') await sleep(150);
        if (!st || !live(st) || !isAISeat(st.turn)) break;
        const r = E.aiStep(st);
        if (r == null) { console.warn('aiStep: nincs lépés'); break; }
        commit();
      }
    } finally { aiRunning = false; }
  }
  function nextRoundEngine() {
    if (st && st.phase === 'roundEnd') { E.startRound(st); afterChange(); }
  }
  function localDo(a) {
    if (a.t === 'next') { nextRoundEngine(); return; }
    const r = applyAct(st, 0, a);
    if (!r.ok) { toast(r.err); render(); return; }
    if (r.okText) toast(r.okText, true);
    afterChange();
  }
  function doAct(a) {
    if (mode === 'local') localDo(a);
    else if (room) room.act(a);
  }

  /* ───── nézet fogadása ───── */
  function onView(nv) {
    const prev = V;
    V = nv;
    ME = nv.mySeat;
    const hand = nv.hands[ME] || [];
    const ids = new Set(hand.map((c) => c.id));
    for (const id of [...sel]) if (!ids.has(id)) sel.delete(id);
    const fresh = !prev || prev.gid !== nv.gid || prev.round !== nv.round;
    if (fresh) { sel.clear(); newIds.clear(); lastText = ''; flashMid = null; }
    if (prev && !fresh && nv.seq !== prev.seq) {
      const la = nv.lastAction;
      flashMid = null;
      if (la) {
        lastText = describe(la);
        if (la.mid && ['meld', 'add', 'swap'].includes(la.type)) flashMid = la.mid;
        if (la.p === ME && ['draw', 'take', 'swap'].includes(la.type)) {
          const old = new Set((prev.hands[ME] || []).map((c) => c.id));
          newIds = new Set(hand.filter((c) => !old.has(c.id)).map((c) => c.id));
        } else if (la.p === ME) newIds.clear();
      } else lastText = '';
    }
    render();
    if (nv.phase === 'roundEnd' || nv.phase === 'gameEnd') {
      const key = nv.gid + ':' + nv.round;
      if (shownSummary !== key) { shownSummary = key; setTimeout(showRoundEnd, auto.on ? auto.delay : 800); }
    } else {
      hide('ov-round');
      if (mode === 'online') hide('ov-end');
    }
  }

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
    if (V) renderHand();
  }

  /* ───── szövegek ───── */
  const nm = (p) => V.names[p];
  const isAway = (p) => !!(V.away && V.away[p]);
  const L = (c) => C.label(c);
  function meldText(m) {
    if (!m) return '';
    return m.cards.map((c) => (c.r === 0 ? 'Joker' : L(c))).join(' ');
  }
  function describe(la) {
    if (!la) return '';
    const me = la.p === ME;
    const who = me ? 'Te' : nm(la.p);
    const m = la.mid ? V.melds.find((x) => x.id === la.mid) : null;
    switch (la.type) {
      case 'draw': return me ? 'Húztál a pakliból.' : `${who} húzott a pakliból.`;
      case 'take': return me ? `Felvetted: ${L(la.card)}.` : `${who} felvette: ${L(la.card)}.`;
      case 'meld': return `${who} ${me ? 'leraktál' : 'lerakott'}: ${meldText(m)} (${la.pts} pont).`;
      case 'add': {
        const whose = la.owner === la.p ? (me ? 'a saját kombinációdhoz' : 'a saját kombinációjához') : la.owner === ME ? 'a te kombinációdhoz' : nm(la.owner) + ' kombinációjához';
        const cards = la.ids.map((id) => m && m.cards.find((c) => c.id === id)).filter(Boolean).map((c) => (c.r === 0 ? 'Joker' : L(c))).join(', ');
        return `${who} ${me ? 'tettél' : 'tett'} ${whose}: ${cards}.`;
      }
      case 'swap': return `${who} ${me ? 'kicseréltél' : 'kicserélt'} egy jokert az asztalon.`;
      case 'discard': return `${who} ${me ? 'eldobtad' : 'eldobta'}: ${L(la.card)}.`;
    }
    return '';
  }

  /* ───── kirajzolás ───── */
  function oppChip(p) {
    const turn = live(V) && V.turn === p;
    const away = isAway(p);
    const title = (V.opened[p] ? 'Már lerakott' : 'Még nem rakott le') + (away ? ' · (gép játszik helyette)' : '');
    return `<div class="pl opp${turn ? ' turn think' : ''}${V.opened[p] ? ' opened' : ''}${away ? ' away' : ''}" title="${title}"><span class="av" style="background:${AV_COLORS[p]}">${esc(nm(p)[0])}</span>` +
      `<span class="txt"><span class="nm">${esc(nm(p))}${away ? ' · gép' : ''}</span><span class="sub2"><span class="cnt"><i></i>${V.hands[p].length}</span><span class="scr">${V.scores[p]} p</span></span></span></div>`;
  }
  const myHand = () => V.hands[ME] || [];
  function selCards() { return [...sel].map((id) => myHand().find((c) => c.id === id)).filter(Boolean); }
  const myTurn = () => V && V.turn === ME && live(V) && !auto.on;
  function renderTable() {
    const ms = V.melds;
    const myPlay = myTurn() && V.phase === 'play';
    const sc = selCards();
    const staged = new Set(V.ti.openedAtStart ? [] : V.ti.newMelds);
    if (!ms.length) {
      $('tmelds').innerHTML = `<div class="empty">Még üres az asztal. Az első lerakásnak legalább ${E.OPEN_MIN} pontot kell érnie.</div>`;
    } else {
      $('tmelds').innerHTML = ms.map((m) => {
        let cls = 'tm';
        const stg = staged.has(m.id) && V.turn === m.owner;
        if (stg) cls += ' staged';
        if (myPlay && sc.length && V.opened[ME]) {
          if (E.extendMeld(m, sc)) cls += ' addable';
          else if (sc.length === 1 && E.swapIndex(m, sc[0]) >= 0) cls += ' swappable';
        }
        if (flashMid === m.id) cls += ' flash';
        const cards = m.cards.map((c) => C.miniHTML(c, c.r === 0 ? 'jk' : '')).join('');
        const pts = stg ? `<span class="pts">${E.meldPoints(m)}</span>` : '';
        return `<div class="${cls}" data-mid="${m.id}" style="--oc:${AV_COLORS[m.owner]}">${cards}${pts}</div>`;
      }).join('');
    }
    $('table-hint').textContent = myPlay && V.opened[ME] && sc.length ? 'koppints egy kombinációra' : '';
  }
  function renderCenter() {
    const s = V.stockN;
    let h = '';
    if (s === 0) h = '<div class="slot">Üres</div>';
    else for (let i = 0; i < Math.min(3, Math.ceil(s / 20)); i++) h += C.backHTML();
    h += `<span class="badge">${s}</span>`;
    $('stock').innerHTML = h;
    $('stock').classList.toggle('hint', myTurn() && V.phase === 'draw');
    const pl = V.pile;
    let p = '';
    if (!pl.length) p = '<div class="slot">Dobott</div>';
    else {
      if (pl.length > 1) p += C.html(pl[pl.length - 2], '', ' style="transform:rotate(-7deg) translate(-3px,1px)"');
      p += C.html(pl[pl.length - 1]);
    }
    p += `<span class="badge">${V.pileN}</span>`;
    $('pile').innerHTML = p;
  }
  function selFeedback() {
    const sc = selCards();
    if (!myTurn() || V.phase !== 'play' || !sc.length) return '';
    if (sc.length >= 3) {
      const m = E.buildMeld(sc);
      if (m) return `<div class="selinfo good">✓ Érvényes ${m.type === 'set' ? 'csoport' : 'sor'} · ${m.pts} pont</div>`;
      return `<div class="selinfo bad">✕ ${esc(shortErr(sc))}</div>`;
    }
    if (sc.length === 1 && V.opened[ME]) return '<div class="selinfo">Dobás, vagy koppints egy kombinációra.</div>';
    return `<div class="selinfo">${sc.length} lap kijelölve${V.opened[ME] ? ' — koppints egy kombinációra, vagy jelölj ki még' : ' — kombinációhoz legalább 3 kell'}.</div>`;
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
    if (!live(V)) h = '<b>A kör véget ért.</b>';
    else if (V.turn !== ME) h = `<span class="who">${esc(nm(V.turn))}</span> következik…` + (isAway(V.turn) ? ' <b>(gép játszik helyette)</b>' : '');
    else if (auto.on) h = 'Automata játék…';
    else if (V.phase === 'draw') {
      h = '<b>Te jössz!</b> Húzz a pakliból, vagy vedd fel a dobott lapot — de csak ha még ebben a körben le is rakod.';
    } else {
      const must = V.ti.mustUse.map((id) => myHand().find((c) => c.id === id)).filter(Boolean);
      const op = V.opened[ME];
      if (must.length) {
        h = must[0].r === 0 ? 'A kicserélt <b>jokert</b> ebben a körben le kell raknod.' : `A felvett lapot (<b>${L(must[0])}</b>) ebben a körben le kell raknod.`;
        if (!op) h += ` Kell még: ${Math.max(0, E.OPEN_MIN - V.ti.pts)} pont.`;
      } else if (!op && V.ti.pts > 0) {
        h = `Első lerakás: <b>${V.ti.pts} / ${E.OPEN_MIN}</b> pont. Rakj le még, vagy vond vissza.`;
      } else if (!op) {
        h = V.ti.drew === 'start' ? `<b>Te kezdesz</b> (15 lap): rakj le, ha megvan az ${E.OPEN_MIN} pont, aztán dobj egy lapot.` : `Első lerakás: legalább <b>${E.OPEN_MIN}</b> pont. Ha nincs meg, csak <b>dobj</b> egy lapot.`;
      } else h = 'Rakj le, tegyél lapot a kombinációkhoz, végül <b>dobj</b> egy lapot.';
      if (!op && V.ti.pts > 0) h += `<div class="prog"><i style="width:${Math.min(100, V.ti.pts / E.OPEN_MIN * 100)}%"></i></div>`;
    }
    const fb = selFeedback();
    let out = '<div>' + h.replace('<div class="prog">', '</div><div class="prog">') + (h.includes('<div class="prog">') ? '' : '</div>');
    if (fb) out += fb;
    else if (lastText) out += `<div class="last">${esc(lastText)}</div>`;
    $('msg').innerHTML = out;
  }
  function sortedHand() { return myHand().slice().sort(sortMode === 'suit' ? E.sortBySuit : E.sortByRank); }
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
    el.classList.toggle('dim', live(V) && V.turn !== ME);
  }
  function renderButtons() {
    const play = myTurn() && V.phase === 'play';
    $('b-undo').disabled = !(play && V.ti.canUndo);
    $('b-lay').disabled = !(play && sel.size >= 3);
    $('b-disc').disabled = !(play && sel.size === 1);
    $('b-sort').innerHTML = sortMode === 'suit' ? '⇅<br>szín' : '⇅<br>érték';
  }
  function renderInfo() {
    $('info').innerHTML = `<span>${V.round}. kör</span><span>határ: <b>${V.limit}</b></span><span class="me">Te: <b>${V.scores[ME]}</b></span>`;
  }
  function render() {
    if (!V) return;
    renderInfo();
    const opp = [];
    for (let k = 1; k < V.nP; k++) opp.push((ME + k) % V.nP);
    $('opps').innerHTML = opp.map(oppChip).join('');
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
  function saveLocal() {
    if (!st || mode !== 'local') return;
    if (st.phase === 'gameEnd') lsDel(LS.save); else lsSet(LS.save, st);
  }

  /* ───── emberi lépések ───── */
  function onCard(id) {
    if (sel.has(id)) sel.delete(id); else sel.add(id);
    newIds.clear();
    renderHand(); renderButtons(); renderTable(); renderMsg();
  }
  function onStock() {
    if (!myTurn()) return toast('Most nem te jössz.');
    if (V.phase !== 'draw') return toast(V.ti.drew === 'start' ? 'Kezdőként nem húzol: rakj le, majd dobj egy lapot.' : 'Már húztál ebben a körben.');
    doAct({ t: 'draw' });
  }
  function onPile() {
    if (!myTurn()) return toast('Most nem te jössz.');
    if (V.phase === 'play') {
      if (sel.size === 1) return onDiscard();
      return toast('Dobáshoz jelölj ki egy lapot, majd koppints ide vagy a Dobás gombra.');
    }
    if (!V.pile.length) return toast('Még nincs dobott lap — húzz a pakliból.');
    doAct({ t: 'take' });
  }
  function onLay() {
    if (!myTurn() || V.phase !== 'play') return;
    doAct({ t: 'lay', ids: [...sel] });
  }
  function onMeldTap(mid) {
    const m = V.melds.find((x) => x.id === mid);
    if (!m) return;
    if (!myTurn() || V.phase !== 'play' || !sel.size) {
      return toast(`${m.owner === ME ? 'Saját' : nm(m.owner) + ':'} ${meldText(m)} (${E.meldPoints(m)} pont)`, true);
    }
    doAct({ t: 'add', mid, ids: [...sel] });
  }
  function onDiscard() {
    if (!myTurn() || V.phase !== 'play') return;
    if (sel.size !== 1) return toast('Pontosan egy lapot jelölj ki a dobáshoz.');
    doAct({ t: 'disc', id: [...sel][0] });
  }
  function onUndo() { if (myTurn() && V.phase === 'play') doAct({ t: 'undo' }); }
  function onSort() {
    sortMode = sortMode === 'suit' ? 'rank' : 'suit';
    lsSet(LS.sort, sortMode);
    if (V) { renderHand(); renderButtons(); }
  }

  /* ───── kör vége, játék vége ───── */
  function showRoundEnd() {
    if (!V || !V.summary || !(V.phase === 'roundEnd' || V.phase === 'gameEnd')) return;
    const s = V.summary;
    $('round-title').textContent = s.winner == null ? 'Elfogyott a pakli' : s.winner === ME ? 'Kimentél!' : nm(s.winner) + ' kiment!';
    $('round-sub').textContent = `${s.round}. kör` + (s.fromHand ? ' · Kézből römi — dupla büntetés!' : '') + (s.winner == null ? ' · mindenki büntetőpontot kap.' : '');
    let h = '<tr><th>Játékos</th><th>Kézben</th><th>Büntetés</th><th>Össz.</th></tr>';
    for (let p = 0; p < V.nP; p++) {
      const left = s.hands[p].slice().sort(E.sortBySuit).map((c) => C.miniHTML(c)).join('');
      h += `<tr class="${p === s.winner ? 'win' : ''}"><td class="${p === ME ? 'me' : ''}">${esc(nm(p))}</td><td><div class="leftover">${left || '—'}</div></td><td>${s.pens[p] ? '+' + s.pens[p] : '0'}</td><td><b>${s.scores[p]}</b></td></tr>`;
    }
    $('round-table').innerHTML = h;
    $('b-next').textContent = V.phase === 'gameEnd' ? 'Eredmény' : 'Következő kör';
    $('b-round-menu').hidden = mode === 'online';
    $('round-note').textContent = mode === 'online' && V.phase === 'roundEnd' ? 'Bárki elindíthatja a következő kört.' : '';
    show('ov-round');
    if (auto.on) setTimeout(() => { if (!$('ov-round').hidden) $('b-next').click(); }, auto.delay);
  }
  function onNext() {
    if (!V) return;
    hide('ov-round');
    if (V.phase === 'gameEnd') return showEnd();
    if (V.phase === 'roundEnd') doAct({ t: 'next' });
  }
  function showEnd() {
    const won = V.winners && V.winners.includes(ME);
    if (mode === 'local' && st && !st.counted) {
      st.counted = true;
      const stats = lsGet(LS.stats, { games: 0, wins: 0 });
      stats.games++; if (won) stats.wins++;
      lsSet(LS.stats, stats);
      lsDel(LS.save);
    }
    const ws = V.winners || [];
    $('end-title').textContent = V.winner === ME ? 'Győzelem!' : won ? 'Holtverseny!' : 'Vége a játéknak';
    const loser = V.scores.indexOf(Math.max(...V.scores));
    $('end-sub').textContent = (V.winner === ME ? 'Neked lett a legkevesebb büntetőpontod. ' : won ? 'Megosztott első hely. ' : `${ws.map(nm).join(' és ')} nyert. `) +
      `${loser === ME ? 'Te érted' : nm(loser) + ' érte'} el a ${V.limit} pontos határt.`;
    const order = V.scores.map((s, p) => p).sort((a, b) => V.scores[a] - V.scores[b]);
    let h = '<tr><th>#</th><th>Játékos</th><th>Pont</th></tr>';
    order.forEach((p, i) => { h += `<tr class="${ws.includes(p) ? 'win' : ''}"><td>${i + 1}.</td><td class="${p === ME ? 'me' : ''}">${esc(nm(p))}</td><td><b>${V.scores[p]}</b></td></tr>`; });
    $('end-table').innerHTML = h;
    if (mode === 'local') {
      const stats = lsGet(LS.stats, { games: 0, wins: 0 });
      $('end-record').textContent = `Győzelmeid: ${stats.wins} / ${stats.games} játszma`;
      $('b-again').textContent = 'Új játék'; $('b-again').disabled = false; $('b-again').hidden = false;
      $('b-end-menu').textContent = 'Főmenü';
    } else {
      $('end-record').textContent = room && room.isHost ? 'Visszavágó ugyanebben a szobában?' : 'A házigazda indíthat visszavágót.';
      $('b-again').textContent = 'Visszavágó';
      $('b-again').disabled = !(room && room.isHost);
      $('b-again').hidden = !(room && room.isHost);
      $('b-end-menu').textContent = 'Kilépés a szobából';
    }
    show('ov-end');
    if (auto.on && mode === 'local') setTimeout(() => { if (!$('ov-end').hidden && auto.on) { hide('ov-end'); startLocal(); } }, auto.delay);
  }

  /* ───── helyi játék ───── */
  function startLocal() {
    leaveOnline(true);
    st = E.newGame({ players, limit });
    st.gid = Math.random().toString(36).slice(2, 9);
    V = null; shownSummary = null;
    $('app').hidden = false;
    hideAll();
    commit();
    proceed();
  }
  function resumeLocal(saved) {
    leaveOnline(true);
    st = saved;
    if (!st.gid) st.gid = Math.random().toString(36).slice(2, 9);
    V = null; shownSummary = null;
    $('app').hidden = false;
    hideAll();
    commit();
    proceed();
  }

  /* ───── online ───── */
  function seatPlan(r) {
    const humans = r.players.slice(0, 4).map((p) => ({ pid: p.pid, name: p.name, bot: false }));
    const nb = Math.max(0, Math.min(onl.opts.bots, 4 - humans.length));
    const seats = humans.slice();
    for (let k = 1; k <= nb; k++) seats.push({ pid: null, name: 'Gép ' + k, bot: true });
    return seats;
  }
  function lobbyNote(r) {
    if (!r.isHost) {
      return '<p class="lobby-info">A házigazda állítja be a ponthatárt, és azt, hogy üljön-e gépi játékos az asztalhoz.</p>';
    }
    const hum = Math.min(4, r.players.length);
    const maxB = 4 - hum;
    if (onl.opts.bots > maxB) onl.opts.bots = maxB;
    const seats = seatPlan(r);
    let h = '<div class="lopt"><div class="lt">Gépi játékosok</div><div class="seg" data-k="bots">';
    for (let b = 0; b <= 3; b++) h += `<button data-v="${b}" class="${onl.opts.bots === b ? 'on' : ''}"${b > maxB ? ' disabled' : ''}>${b === 0 ? 'Nincs' : b}</button>`;
    h += '</div><div class="lt">Ponthatár</div><div class="seg" data-k="limit">';
    for (const l of [100, 250, 500]) h += `<button data-v="${l}" class="${onl.opts.limit === l ? 'on' : ''}">${l} pont</button>`;
    h += `</div><p class="lobby-info">${seats.length} játékos az asztalnál. A sorrend: ${seats.map((s) => esc(s.name)).join(' → ')}.</p></div>`;
    return h;
  }
  function openOnline() {
    hideAll();
    show('ov-online');
    Online.menu($('onl-box'), { ns: NS, title: 'Römi online', max: 4, accent: '#6CB8FF', onText: '#06213D', onRoom, onBack: () => openStart() });
  }
  function onRoom(r) {
    room = r;
    mode = 'online';
    st = null; V = null; onl.pub = null; onl.priv = null; onl.seats = null; onl.away = []; onl.awaySince = {}; onl.msgs = {};
    shownSummary = null;
    Online.autoBanner(r);
    // online.js hiba megkerülése: újratöltés után az üzenetszámláló 1-ről indul, és a többiek a régi
    // sorszámokat ismétlésnek nézik (eldobják) — ezért időbélyeggel folytatjuk a számozást
    if (typeof r._seq === 'number') r._seq = Math.max(r._seq, Date.now());
    if (Seal.ok) Seal.cleanup('romi:ek:');
    onl.kp = Seal.ok ? Seal.keyPair('romi:ek:' + r.code).catch(() => null) : Promise.resolve(null);
    onl.keys = {}; onl.guestPubs = {}; onl.hostPub = null; onl.hk = null; onl.gkey = null; onl.rawPriv = null;
    onl.chain = Promise.resolve(); onl.decChain = Promise.resolve(); onl.errN = 0; onl.okN = 0;
    const sendKey = () => onl.kp.then((kp) => { if (room === r) r.act({ t: 'key', k: kp ? kp.pub : null }); });
    if (r.isHost) onl.kp.then((kp) => { onl.hostPub = kp ? kp.pub : null; if (room === r && st) hostPublish(); });
    else sendKey();
    const handlePriv = (d) => {
      if (room !== r) return;
      const first = !onl.priv;
      onl.priv = d;
      if (d.err && d.err.n > onl.errN) { onl.errN = d.err.n; if (!first) toast(d.err.msg); }
      if (d.ok && d.ok.n > onl.okN) { onl.okN = d.ok.n; if (!first) toast(d.ok.msg, true); }
      if (onl.pub && onl.pub.seq === d.seq) onView(makeView(onl.pub, d));
    };
    const processPriv = (d) => {
      onl.decChain = onl.decChain.then(async () => {
        if (room !== r || !d || d.wait) return;
        let v = d;
        if (d.e) {
          if (!onl.gkey) return;
          const key = await onl.gkey;
          if (!key) return;
          try { v = await Seal.open(key, d); } catch (e) { return; }
        }
        handlePriv(v);
      }).catch((e) => console.error(e));
    };
    r.on('state', (pub) => {
      if (room !== r) return;
      onl.pub = pub;
      if (!r.isHost && pub.hk && pub.hk !== onl.hk) {
        onl.hk = pub.hk;
        onl.gkey = onl.kp.then((kp) => (kp ? Seal.derive(kp.priv, pub.hk) : null)).catch(() => null);
        sendKey();
        if (onl.rawPriv) processPriv(onl.rawPriv);
      }
      if (onl.priv && onl.priv.seq === pub.seq) onView(makeView(pub, onl.priv));
    });
    onl.selfPriv = r.isHost ? handlePriv : null;
    r.on('private', (d) => {
      if (room !== r) return;
      if (r.isHost) { handlePriv(d); return; }
      onl.rawPriv = d;
      processPriv(d);
    });
    r.on('start', () => { if (room === r) enterOnlineGame(); });
    r.on('closed', () => { if (room !== r) return; leaveOnline(true); openStart('A szoba bezárult — a házigazda kilépett.'); });
    r.on('kicked', (why) => { if (room !== r || !r.started) return; leaveOnline(true); openStart(why === 'removed' ? 'A házigazda eltávolított a szobából.' : 'Nem sikerült belépni a szobába.'); });
    if (r.isHost) {
      r.on('action', (pid, a) => hostAction(pid, a));
      r.on('players', () => hostPresence());
      onl.timer = setInterval(hostPresence, 1000);
    }
    if (r.isHost && r.started) {
      const sv = lsGet(LS.onl + r.code, null);
      if (sv && sv.st) {
        st = sv.st; onl.seats = sv.seats; onl.cfg = sv.cfg; onl.msgs = sv.msgs || {}; seq = st.seq || 0;
        for (const pid in sv.guestPubs || {}) hostSetKey(pid, { k: sv.guestPubs[pid] });
        onl.away = onl.seats.map(() => false);
        enterOnlineGame();
        commit();
        proceed();
        return;
      }
    }
    Online.lobby($('onl-box'), r, { min: 2, title: 'Römi — szoba', accent: '#6CB8FF', onText: '#06213D', note: lobbyNote, onStart: hostStart, onLeave: () => { leaveOnline(true); openStart(); } });
  }
  function newOnlineEngine() {
    st = E.newGame({ players: onl.seats.length, names: onl.seats.map((s) => s.name), limit: onl.cfg.limit });
    st.gid = Math.random().toString(36).slice(2, 9);
    onl.msgs = {};
  }
  function hostStart(r) {
    const seats = seatPlan(r);
    if (seats.length < 2) return;
    const cfg = { limit: onl.opts.limit, seats: seats.map((s) => ({ pid: s.pid, name: s.name, bot: s.bot })) };
    onl.seats = cfg.seats; onl.cfg = cfg; onl.away = onl.seats.map(() => false);
    newOnlineEngine();
    r.startGame(cfg);
    commit();
    proceed();
  }
  function enterOnlineGame() {
    hideAll();
    $('app').hidden = false;
    if (V) render();
  }
  // a nézetek most készülnek, a titkosítás és a küldés sorban (aszinkron) történik
  function hostPublish() {
    if (!room || !st) return;
    const r = room;
    const privs = [];
    onl.seats.forEach((s, i) => { if (!s.bot && s.pid) privs.push({ pid: s.pid, v: privateView(st, i) }); });
    const pub = publicView(st);
    onl.chain = onl.chain.then(async () => {
      await onl.kp;
      if (room !== r) return;
      pub.hk = onl.hostPub;
      for (const { pid, v } of privs) {
        // a saját nézet nem megy át az online.js-en: az kapcsolódáskor minden setPrivate-adatot
        // (a házigazdáét is) újraküld a relére, titkosítatlanul
        if (pid === r.me) { if (onl.selfPriv) onl.selfPriv(v); continue; }
        const key = await (onl.keys[pid] || null);
        if (key === 'plain' || !onl.hostPub) r.setPrivate(pid, v);
        else if (!key) r.setPrivate(pid, { wait: 1, seq: v.seq });
        else r.setPrivate(pid, Object.assign({ seq: v.seq }, await Seal.seal(key, v)));
      }
      r.setState(pub);
    }).catch((e) => console.error(e));
  }
  function hostSetKey(pid, a) {
    if (!a.k) onl.keys[pid] = Promise.resolve('plain'); // a vendég böngészője nem tud titkosítani
    else {
      onl.guestPubs[pid] = a.k;
      onl.keys[pid] = onl.kp.then((kp) => (kp ? Seal.derive(kp.priv, a.k) : 'plain')).catch(() => null);
    }
  }
  function hostSave() { if (room && st) lsSet(LS.onl + room.code, { st, seats: onl.seats, cfg: onl.cfg, msgs: onl.msgs, guestPubs: onl.guestPubs }); }
  function hostMsg(seat, kind, msg) {
    const m = onl.msgs[seat] || (onl.msgs[seat] = {});
    const n = Math.max(m.err ? m.err.n : 0, m.ok ? m.ok.n : 0) + 1;
    m[kind] = { n, msg };
  }
  function hostAction(pid, a) {
    if (!a || typeof a !== 'object') return;
    if (a.t === 'key') { if (typeof a.k === 'string' || a.k === null) { hostSetKey(pid, a); if (st) { hostPublish(); hostSave(); } } return; }
    if (!st || !onl.seats) return;
    const seat = onl.seats.findIndex((s) => !s.bot && s.pid === pid);
    if (seat < 0) return;
    if (a.t === 'next') { nextRoundEngine(); return; }
    if (a.t === 'rematch') {
      if (pid !== room.me || st.phase !== 'gameEnd') return;
      newOnlineEngine();
      afterChange();
      return;
    }
    if (onl.away[seat]) { onl.away[seat] = false; delete onl.awaySince[seat]; }
    const r = applyAct(st, seat, a);
    if (!r.ok) { hostMsg(seat, 'err', r.err); hostPublish(); return; }
    if (r.okText) hostMsg(seat, 'ok', r.okText);
    afterChange();
  }
  function hostPresence() {
    if (!room || !room.isHost || !st || !onl.seats) return;
    const now = Date.now();
    let ch = false;
    onl.seats.forEach((s, i) => {
      if (s.bot || s.pid === room.me) return;
      const p = room.players.find((x) => x.pid === s.pid);
      const off = !p || !p.online;
      if (off) {
        if (!onl.awaySince[i]) onl.awaySince[i] = now;
        if (!onl.away[i] && now - onl.awaySince[i] > 30000) { onl.away[i] = true; ch = true; }
      } else {
        delete onl.awaySince[i];
        if (onl.away[i]) { onl.away[i] = false; ch = true; }
      }
    });
    if (ch) { commit(); proceed(); }
  }
  function leaveOnline(silent) {
    if (onl.timer) { clearInterval(onl.timer); onl.timer = null; }
    if (room) {
      const r = room;
      room = null;
      try { if (r.isHost) lsDel(LS.onl + r.code); r.leave(); } catch (e) { /* */ }
      Online.banner('');
      if (mode === 'online') { st = null; V = null; }
    }
    mode = 'local';
    if (!silent) openStart();
  }

  function scoresTable() {
    if (!V) return;
    let h = '<tr><th>Kör</th>' + V.names.map((n, p) => `<th>${esc(p === ME ? 'Te' : n)}</th>`).join('') + '</tr>';
    V.history.forEach((row, i) => { h += `<tr><td>${i + 1}.</td>${row.map((v, p) => `<td class="${p === ME ? 'me' : ''}">${v ? '+' + v : '0'}</td>`).join('')}</tr>`; });
    if (!V.history.length) h += `<tr><td colspan="${V.nP + 1}" style="text-align:center;color:#A1A1AA">Még nincs lezárt kör.</td></tr>`;
    h += '<tr class="grand"><td>Össz.</td>' + V.scores.map((v) => `<td>${v}</td>`).join('') + '</tr>';
    $('hist-table').innerHTML = h;
    $('scores-sub').textContent = `Büntetőpontok · a játék ${V.limit} pontnál ér véget, a legkevesebb pont nyer.`;
    show('ov-scores');
  }

  /* ───── overlay-kezelés ───── */
  const OVS = ['ov-start', 'ov-menu', 'ov-round', 'ov-scores', 'ov-rules', 'ov-end', 'ov-online'];
  let back = null;
  function show(id) { $(id).hidden = false; }
  function hide(id) { $(id).hidden = true; }
  function hideAll() { OVS.forEach(hide); }
  function setSeg(id, attr, v) { for (const b of $(id).querySelectorAll('button')) b.classList.toggle('on', +b.dataset[attr] === v); }
  function openStart(note) {
    hideAll();
    const saved = lsGet(LS.save, null);
    $('b-continue').hidden = !(saved && saved.v === 1 && saved.phase !== 'gameEnd');
    setSeg('pl-seg', 'pl', players);
    setSeg('lim-seg', 'lim', limit);
    $('start-note').textContent = note || '';
    $('start-note').hidden = !note;
    show('ov-start');
  }
  function openMenu() {
    paused = true;
    setSeg('speed-seg', 'speed', speed);
    const on = mode === 'online';
    $('b-quit').textContent = on ? 'Kilépés a szobából' : 'Új játék / főmenü';
    $('menu-title').textContent = on ? 'Menü' : 'Szünet';
    $('menu-room').textContent = on && room ? `Szoba: ${room.code}` + (room.isHost ? ' · te vagy a házigazda' : '') : '';
    $('menu-room').hidden = !on;
    $('speed-seg').hidden = on && !(room && room.isHost);
    show('ov-menu');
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
    $('b-menu').addEventListener('click', openMenu);
    $('b-resume').addEventListener('click', () => { hide('ov-menu'); paused = false; });
    $('b-help').addEventListener('click', () => { paused = true; back = null; show('ov-rules'); $('ov-rules').scrollTop = 0; });
    $('b-rules').addEventListener('click', () => { back = 'ov-start'; hide('ov-start'); show('ov-rules'); $('ov-rules').scrollTop = 0; });
    $('b-rules2').addEventListener('click', () => { back = 'ov-menu'; hide('ov-menu'); show('ov-rules'); $('ov-rules').scrollTop = 0; });
    $('b-rules-close').addEventListener('click', () => { hide('ov-rules'); if (back) show(back); else paused = false; });
    $('info').addEventListener('click', () => { if (V) { back = null; scoresTable(); } });
    $('b-scores').addEventListener('click', () => { hide('ov-menu'); back = 'ov-menu'; scoresTable(); });
    $('b-scores-close').addEventListener('click', () => { hide('ov-scores'); if (back === 'ov-menu') show('ov-menu'); back = null; });
    $('b-quit').addEventListener('click', () => { paused = false; if (mode === 'online') leaveOnline(); else { saveLocal(); openStart(); } });
    $('b-new').addEventListener('click', () => { paused = false; startLocal(); });
    $('b-online').addEventListener('click', openOnline);
    $('b-continue').addEventListener('click', () => { const s = lsGet(LS.save, null); paused = false; if (s) resumeLocal(s); else startLocal(); });
    $('pl-seg').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; players = +b.dataset.pl; lsSet(LS.pl, players); setSeg('pl-seg', 'pl', players); });
    $('lim-seg').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; limit = +b.dataset.lim; lsSet(LS.lim, limit); setSeg('lim-seg', 'lim', limit); });
    $('speed-seg').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; speed = +b.dataset.speed; lsSet(LS.speed, speed); setSeg('speed-seg', 'speed', speed); });
    $('b-next').addEventListener('click', onNext);
    $('b-round-menu').addEventListener('click', () => { saveLocal(); openStart(); });
    $('b-again').addEventListener('click', () => {
      if (mode === 'online') { if (room && room.isHost) { hide('ov-end'); room.act({ t: 'rematch' }); } return; }
      startLocal();
    });
    $('b-end-menu').addEventListener('click', () => { if (mode === 'online') leaveOnline(); else openStart(); });
    // a lobby saját beállításai (házigazda)
    $('onl-box').addEventListener('click', (e) => {
      const b = e.target.closest('.seg[data-k] button');
      if (!b || b.disabled || !room) return;
      const k = b.parentElement.dataset.k;
      onl.opts[k] = +b.dataset.v;
      const note = $('onl-box').querySelector('.note');
      if (note) note.innerHTML = lobbyNote(room);
    });
    // vissza a játékválasztóhoz: online módban előbb kilépés a szobából
    document.addEventListener('click', (e) => {
      const a = e.target.closest('a[href="../"]');
      if (!a || !room) return;
      e.preventDefault();
      leaveOnline(true);
      setTimeout(() => { location.href = '../'; }, 450);
    });
    window.addEventListener('resize', layout);
    document.addEventListener('keydown', (e) => {
      if (!V || $('app').hidden) return;
      if (e.key === 'Enter') onLay();
      else if (e.key === 'd' || e.key === 'D') onDiscard();
      else if (e.key === 's' || e.key === 'S') onSort();
      else if (e.key === ' ') { e.preventDefault(); if (V.phase === 'draw') onStock(); }
      else if (e.key === 'Escape') { sel.clear(); render(); }
    });
    document.addEventListener('gesturestart', (e) => e.preventDefault());
  }

  // tesztekhez
  window.__game = {
    get state() { return st; },
    get view() { return V; },
    get room() { return room; },
    get seat() { return ME; },
    engine: E,
    simulate: (n, opts) => E.simulate(n, opts),
    start(pl, lim) { if (pl) players = pl; if (lim) limit = lim; startLocal(); },
    setAuto(on, delay) { auto.on = !!on; auto.delay = delay == null ? 0 : delay; if (st && on && mode === 'local') proceed(); if (V) render(); },
    setAIDelay(ms) { auto.aiDelay = ms; },
    select(ids) { sel.clear(); ids.forEach((i) => sel.add(i)); render(); },
    act: (a) => doAct(a),
    refresh() { if (st) commit(); },
    render,
  };

  C.setBack({ a: '#1F3B73', b: '#2D4F8E', line: '#A9C8FF' });
  bind();
  layout();
  startFan();
  if (Online.urlCode()) openOnline(); else openStart();
})();
