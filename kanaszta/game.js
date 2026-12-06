// Kanászta — felület (érintés elsődleges). Szabálymotor: engine.js, lapok: cards.js, online: ../shared/online.js
// A felület mindig egy „nézetből” (V) rajzol: nyilvános állás + a saját kéz. Gép elleni módban a nézet
// a helyi motorállásból készül, online módban a házigazdától érkezik (a házigazdánál is így).
'use strict';
(() => {
  const E = window.KanasztaEngine;
  const C = window.Cards;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const LS = { save: 'kan:save', mode: 'kan:mode', speed: 'kan:speed', stats: 'kan:stats', onl: 'kan:onl:' };
  const NS = 'kanaszta-q7tz/v1';
  const lsGet = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* tele / tiltott */ } };
  const lsDel = (k) => { try { localStorage.removeItem(k); } catch (e) { /* */ } };

  const AV_COLORS = ['#F2B84B', '#7DB4FF', '#4ADE80', '#F9A8D4'];
  const live = (s) => s && (s.phase === 'draw' || s.phase === 'play');

  let st = null;          // motorállás (gép elleni módban, illetve online a házigazdánál)
  let V = null;           // a kirajzolt nézet
  let ME = 0, MYT = 0;    // saját hely és csapat
  let mode = 'local';     // 'local' | 'online'
  let room = null;
  let seq = 0;            // változásszámláló (a nézetekben)
  const onl = { seats: null, cfg: null, pub: null, priv: null, errN: 0, okN: 0, msgs: {}, awaySince: {}, away: [], opts: { seats: 4, pair: 'across' },
    kp: null, hostPub: null, keys: {}, guestPubs: {}, chain: Promise.resolve(), decChain: Promise.resolve(), hk: null, gkey: null, rawPriv: null };
  const sel = new Set();
  let newIds = new Set();
  let gameMode = lsGet(LS.mode, 4) === 2 ? 2 : 4;
  let speed = lsGet(LS.speed, 1) === 2 ? 2 : 1;
  let aiRunning = false, paused = false;
  let lastText = '';
  let flashMeld = null;
  let shownSummary = null;
  const auto = { on: false, delay: 0, aiDelay: null };

  /* ───── nézetek ───── */
  function publicView(s) {
    const top = E.pileTop(s);
    const fw = s.pile.slice(0, -1).reverse().find((c) => E.isWild(c) || E.isRed3(c));
    let la = s.lastAction ? Object.assign({}, s.lastAction) : null;
    if (la && la.type === 'draw') delete la.ids; // a húzott lapok titkosak
    return JSON.parse(JSON.stringify({
      v: 1, gid: s.gid, seq: s.seq || 0, mode: s.mode, nP: s.nP, names: s.names, teams: s.teams, teamOf: s.teamOf,
      scores: s.scores, history: s.history, handNo: s.handNo, phase: s.phase, winner: s.winner, turn: s.turn,
      minReq: s.minReq, melds: s.melds, red3: s.red3, playerMelded: s.playerMelded,
      stockN: s.stock.length, pile: fw ? [fw, top] : top ? [top] : [], pileN: s.pile.length,
      handN: s.hands.map((h) => h.length), pendingN: s.pendingPile ? s.pendingPile.length : null,
      ti: { meldedAtStart: s.ti.meldedAtStart, playerMeldedBefore: s.ti.playerMeldedBefore, pts: s.ti.pts, tookPile: s.ti.tookPile, canUndo: !!s.ti.snap },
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
    v.pendingPile = pub.pendingN == null ? null : new Array(pub.pendingN);
    v.mySeat = priv ? priv.seat : 0;
    return v;
  }

  /* ───── akciók (a motor tulajdonosánál) ───── */
  function whyNoPickup(s, seat) {
    const top = E.pileTop(s);
    if (!top) return 'Nincs dobott lap.';
    if (E.isWild(top)) return 'Vad lap van felül — nem vehető fel.';
    if (E.isBlack3(top)) return 'Fekete hármas zárja a paklit — most nem vehető fel.';
    if (top.r === 3) return 'Ez a lap nem vehető fel.';
    if (!s.ti.meldedAtStart) return `Felvételhez 2 db ${C.rankLabel(top.r)} kell a kezedben (kezdő kirakás előtt a pakli fagyott).`;
    if (E.pileFrozenByWild(s)) return `Fagyott a pakli: 2 db természetes ${C.rankLabel(top.r)} kell a kezedben.`;
    return `Nem tudod felhasználni a felső lapot (${C.label(top)}).`;
  }
  const NOT_TURN = { ok: false, err: 'Most nem te jössz.' };
  function applyAct(s, seat, a) {
    if (!a || typeof a.t !== 'string') return { ok: false, err: 'Hibás lépés.' };
    if (s.turn !== seat || !live(s)) return NOT_TURN;
    const t = s.teamOf[seat];
    const cb = E.canastaCount(s, t);
    const ids = Array.isArray(a.ids) ? a.ids.filter((x) => typeof x === 'number').slice(0, 40) : [];
    let r, okText = null;
    switch (a.t) {
      case 'draw': r = E.drawStock(s, seat); break;
      case 'pile': {
        if (s.phase !== 'draw') { r = { ok: false, err: 'Már húztál ebben a körben.' }; break; }
        if (ids.length) r = E.takePile(s, seat, ids);
        else {
          r = { ok: false, err: whyNoPickup(s, seat) };
          for (const o of E.pickupOptions(s, seat)) { r = E.takePile(s, seat, o); if (r.ok) break; }
        }
        if (r.ok) okText = s.pendingPile ? 'Felvetted — most rakd ki a minimumot!' : 'Felvetted a paklit!';
        break;
      }
      case 'meld': {
        if (ids.length >= 3) { r = E.meldNew(s, seat, ids); break; }
        const cards = ids.map((id) => s.hands[seat].find((c) => c.id === id)).filter(Boolean);
        if (!cards.length) { r = { ok: false, err: 'Jelölj ki lapokat.' }; break; }
        const nat = cards.find((c) => !E.isWild(c));
        const mi = nat ? s.melds[t].findIndex((m) => m.rank === nat.r && !m.black3) : -1;
        if (mi < 0) r = { ok: false, err: nat ? 'Új kirakáshoz legalább 3 lap kell.' : 'Koppints arra a kirakásra, amelyhez a vad lapot tennéd.' };
        else r = E.addToMeld(s, seat, mi, ids);
        break;
      }
      case 'add': r = E.addToMeld(s, seat, a.mi | 0, ids); break;
      case 'disc': r = E.discard(s, seat, a.id); break;
      case 'undo': r = E.undo(s, seat); if (r.ok) okText = 'Visszavontad a lépéseidet.'; break;
      default: r = { ok: false, err: 'Ismeretlen lépés.' };
    }
    if (r.ok && a.t !== 'undo' && E.canastaCount(s, t) > cb) okText = 'Kanászta kész!';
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
  function proceed() {
    if (st && live(st) && isAISeat(st.turn)) runAI();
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
  function localDo(a) {
    if (a.t === 'next') { if (st.phase === 'handEnd') { E.startHand(st); afterChange(); } return; }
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
    MYT = nv.teamOf[ME];
    const hand = nv.hands[ME] || [];
    const ids = new Set(hand.map((c) => c.id));
    for (const id of [...sel]) if (!ids.has(id)) sel.delete(id);
    const fresh = !prev || prev.gid !== nv.gid || prev.handNo !== nv.handNo;
    if (fresh) { sel.clear(); newIds.clear(); lastText = ''; flashMeld = null; }
    if (prev && !fresh && nv.seq !== prev.seq) {
      const la = nv.lastAction;
      if (la) {
        lastText = describe(la);
        flashMeld = (la.type === 'meld' || la.type === 'add' || la.type === 'take') ? nv.teamOf[la.p] + ':' + la.rank : null;
        if (la.p === ME && (la.type === 'draw' || la.type === 'take')) {
          const old = new Set((prev.hands[ME] || []).map((c) => c.id));
          newIds = new Set(hand.filter((c) => !old.has(c.id)).map((c) => c.id));
        } else if (la.p === ME) newIds.clear();
        if (la.p !== ME && nv.teamOf[la.p] === MYT && E.canastaCount(nv, MYT) > E.canastaCount(prev, MYT) && !auto.on) toast(nm(la.p) + ': kanászta kész!', true);
      }
    }
    render();
    if (nv.phase === 'handEnd' || nv.phase === 'gameEnd') {
      const key = nv.gid + ':' + nv.handNo;
      if (shownSummary !== key) { shownSummary = key; setTimeout(showHandEnd, auto.on ? auto.delay : 800); }
    } else {
      hide('ov-hand');
      if (mode === 'online') hide('ov-end');
    }
  }

  /* ───── méretezés ───── */
  function layout() {
    const W = Math.min(window.innerWidth, 560) - 16;
    const H = window.innerHeight;
    let cw = Math.max(50, Math.min(76, W * (H >= 760 ? 0.175 : 0.155)));
    if (H < 700) cw = Math.min(cw, 54);
    document.documentElement.style.setProperty('--cw', cw + 'px');
    const mw = Math.max(30, Math.min(40, W * 0.09));
    document.documentElement.style.setProperty('--mw', mw + 'px');
    if (V) renderHand();
  }

  /* ───── szövegek ───── */
  const nm = (p) => V.names[p];
  const isAway = (p) => !!(V.away && V.away[p]);
  const partnerOf = (p) => (V.mode === 4 ? V.teams[V.teamOf[p]].find((x) => x !== p) : null);
  function describe(la) {
    if (!la) return '';
    const me = la.p === ME;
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
    const turn = V.turn === p && live(V);
    const label = p === ME ? 'Te' : nm(p) + (p === partnerOf(ME) ? ' · társ' : '') + (isAway(p) ? ' · gép' : '');
    const title = isAway(p) ? ' title="(gép játszik helyette)"' : '';
    return `<div class="pl${turn ? ' turn' + (p !== ME ? ' think' : '') : ''}"${title}><span class="av" style="background:${AV_COLORS[p]}">${p === ME ? '★' : esc(nm(p)[0])}</span>${esc(label)}<span class="cnt"><i></i>${V.hands[p].length}</span></div>`;
  }
  function r3HTML(t) {
    const cs = V.red3[t];
    if (!cs.length) return '';
    return `<span class="lbl">+${cs.length === 4 ? 800 : cs.length * 100}</span>` + cs.map((c) => C.miniHTML(c)).join('');
  }
  const rankOrder = (r) => (r === 3 ? 0 : r === 1 ? 14 : r);
  function myHandCards(ids) { return ids.map((id) => V.hands[ME].find((c) => c.id === id)).filter(Boolean); }
  function meldsHTML(t) {
    const ms = V.melds[t];
    if (!ms.length) {
      return `<div class="empty">${t === MYT ? 'Még nincs kirakás' + (V.mode === 4 ? 'otok.' : 'od.') : 'Még nem ' + (V.mode === 4 ? 'raktak' : 'rakott') + ' ki.'} Kezdő minimum: ${V.minReq[t]} pont.</div>`;
    }
    const staged = t === V.teamOf[V.turn] && !V.ti.meldedAtStart && live(V);
    const selCards = myHandCards([...sel]);
    const canAdd = V.turn === ME && V.phase === 'play' && t === MYT && selCards.length > 0;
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
      const cls = ['meld', can ? (nat ? 'can-nat' : 'can-mix') : '', staged ? 'staged' : '', addable ? 'addable' : '', flashMeld === t + ':' + m.rank ? 'flash' : ''].join(' ');
      const ghosts = (m.cards.length >= 5 ? '<div class="ghost g2"></div>' : '') + (m.cards.length >= 3 ? '<div class="ghost g1"></div>' : '');
      return `<div class="${cls}" data-t="${t}" data-mi="${i}"><div class="stack">${ghosts}${C.miniHTML(rep)}</div><div class="n">${m.cards.length}</div>` +
        `<div class="w">${wild ? '★' + wild : ''}</div>${can ? `<div class="ribbon">${nat ? 'TISZTA' : 'VEGYES'}</div>` : ''}</div>`;
    }).join('');
  }

  function renderCenter() {
    const s = V.stockN;
    let h = '';
    if (s === 0) h = '<div class="slot">Üres</div>';
    else for (let i = 0; i < Math.min(3, Math.ceil(s / 20)); i++) h += C.backHTML();
    h += `<span class="badge">${s}</span>`;
    const myDraw = V.turn === ME && V.phase === 'draw' && !auto.on;
    $('stock').innerHTML = h;
    $('stock').classList.toggle('hint', myDraw && s > 0);
    const top = E.pileTop(V);
    let p = '';
    if (!top) p = '<div class="slot">Dobott</div>';
    else {
      if (V.pile.length > 1) p += C.html(V.pile[0], 'under');
      p += C.html(top);
      if (E.pileFrozenByWild(V)) p += '<span class="frz" title="Fagyott">❄</span>';
      else if (E.isBlack3(top)) p += '<span class="frz lock" title="Zárva">⊘</span>';
    }
    p += `<span class="badge">${V.pileN}</span>`;
    $('pile').innerHTML = p;
    $('pile').classList.toggle('hint', myDraw && !!top && E.pickupOptions(V, ME).length > 0);
  }

  function renderMsg() {
    let h = '';
    if (V.phase === 'handEnd' || V.phase === 'gameEnd') h = '<b>A leosztás véget ért.</b>';
    else if (V.turn !== ME) {
      h = `<span class="who">${esc(nm(V.turn))}</span> következik…` + (isAway(V.turn) ? ' <b>(gép játszik helyette)</b>' : '');
    } else if (auto.on) h = 'Automata játék…';
    else if (V.phase === 'draw') {
      if (V.stockN === 0) h = '<b>Elfogyott a pakli!</b> Fel kell venned a dobott lapokat.';
      else h = `<b>Te jössz!</b> Húzz a pakliból${V.mode === 2 ? ' (2 lap)' : ''}, vagy koppints a dobott paklira.`;
    } else {
      const req = V.minReq[MYT];
      if (V.pendingPile) {
        h = `Rakd ki a kezdő kirakást: <b>${V.ti.pts} / ${req}</b> pont. A felvett ${V.pendingPile.length} lap ezután kerül a kezedbe.`;
        h += `<div class="prog"><i style="width:${Math.min(100, V.ti.pts / req * 100)}%"></i></div>`;
      } else if (!E.initialMet(V) && V.ti.pts > 0) {
        h = `Kezdő kirakás: <b>${V.ti.pts} / ${req}</b> pont. Rakj ki még, vagy vond vissza.`;
        h += `<div class="prog"><i style="width:${Math.min(100, V.ti.pts / req * 100)}%"></i></div>`;
      } else if (!V.ti.meldedAtStart && V.ti.pts === 0) {
        h = `Kezdő kirakáshoz legalább <b>${req}</b> pont kell. Jelöld ki a lapokat → <b>Kirak</b>. Végül dobj egy lapot.`;
      } else {
        h = 'Rakj ki vagy tegyél lapot a kirakásaitokhoz, aztán <b>dobj el egy lapot</b>.';
      }
    }
    h = '<div>' + h.replace('<div class="prog">', '</div><div class="prog">') + (h.includes('<div class="prog">') ? '' : '</div>');
    if (lastText) h += `<div class="last">${esc(lastText)}</div>`;
    $('msg').innerHTML = h;
  }

  function sortedHand() { return (V.hands[ME] || []).slice().sort((a, b) => E.sortKey(a) - E.sortKey(b)); }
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
    el.classList.toggle('dim', V.turn !== ME && live(V));
  }

  function renderButtons() {
    const play = V.turn === ME && !auto.on && V.phase === 'play';
    $('b-undo').disabled = !(play && V.ti.canUndo && (V.ti.tookPile || V.ti.pts > 0));
    $('b-meld').disabled = !(play && sel.size > 0);
    $('b-disc').disabled = !(play && sel.size === 1 && !V.pendingPile);
    $('b-clear').disabled = sel.size === 0;
  }

  function render() {
    if (!V) return;
    const ot = 1 - MYT;
    document.querySelector('.sc.us small').textContent = V.mode === 2 ? 'Te' : 'Mi';
    document.querySelector('.sc.them small').textContent = V.mode === 2 ? nm(V.teams[ot][0]) : 'Ők';
    $('sc-us').textContent = V.scores[MYT];
    $('sc-them').textContent = V.scores[ot];
    const rot = (p) => (p - ME + V.nP) % V.nP;
    const opp = V.teams[ot].slice().sort((a, b) => rot(a) - rot(b));
    const us = V.teams[MYT].slice().sort((a, b) => rot(a) - rot(b));
    $('opp-players').innerHTML = opp.map(playerChip).join('');
    $('us-players').innerHTML = us.map(playerChip).join('');
    $('opp-r3').innerHTML = r3HTML(ot);
    $('us-r3').innerHTML = r3HTML(MYT);
    $('opp-melds').innerHTML = meldsHTML(ot);
    $('us-melds').innerHTML = meldsHTML(MYT);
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

  function saveLocal() {
    if (!st || mode !== 'local') return;
    if (st.phase === 'gameEnd') lsDel(LS.save);
    else lsSet(LS.save, st);
  }

  /* ───── emberi lépések ───── */
  const myTurn = () => V && V.turn === ME && live(V) && !auto.on;
  function onCard(id) {
    if (sel.has(id)) sel.delete(id); else sel.add(id);
    newIds.clear();
    renderHand(); renderButtons();
    $('us-melds').innerHTML = meldsHTML(MYT);
  }
  function onStock() {
    if (!myTurn()) return toast('Most nem te jössz.');
    if (V.phase !== 'draw') return toast('Már húztál ebben a körben. Rakj ki, majd dobj egy lapot.');
    doAct({ t: 'draw' });
  }
  function onPile() {
    if (!myTurn()) return toast('Most nem te jössz.');
    if (V.phase === 'play') {
      if (sel.size === 1) return onDiscard();
      return toast('Dobáshoz jelölj ki egy lapot, majd koppints ide vagy a Dob gombra.');
    }
    doAct({ t: 'pile', ids: [...sel] });
  }
  function onMeld() {
    if (!myTurn() || V.phase !== 'play' || !sel.size) return;
    doAct({ t: 'meld', ids: [...sel] });
  }
  function onMeldTap(t, mi) {
    const m = V.melds[t][mi];
    if (!m) return;
    if (t !== MYT || !myTurn() || V.phase !== 'play' || !sel.size) {
      const w = m.cards.filter(E.isWild).length;
      const can = E.isCanasta(m);
      return toast(`${C.rankLabel(m.rank)}: ${m.cards.length} lap${w ? `, ebből ${w} vad` : ''}${can ? (w ? ' — vegyes kanászta' : ' — tiszta kanászta') : ''}.`, true);
    }
    doAct({ t: 'add', mi, ids: [...sel] });
  }
  function onDiscard() {
    if (!myTurn() || V.phase !== 'play') return;
    if (sel.size !== 1) return toast('Pontosan egy lapot jelölj ki a dobáshoz.');
    doAct({ t: 'disc', id: [...sel][0] });
  }
  function onUndo() { if (myTurn()) doAct({ t: 'undo' }); }

  /* ───── leosztás vége, játék vége ───── */
  function showHandEnd() {
    if (!V || !V.summary || !(V.phase === 'handEnd' || V.phase === 'gameEnd')) return;
    const s = V.summary;
    const ot = 1 - MYT;
    const title = s.reason === 'out'
      ? (s.outP === ME ? 'Kimentél!' : nm(s.outP) + ' kiment' + (s.concealed ? ' — rejtve!' : '!'))
      : 'Elfogyott a pakli';
    $('hand-title').textContent = title;
    const diff = s.rows[MYT].total - s.rows[ot].total;
    const oppName = nm(V.teams[ot][0]);
    $('hand-sub').textContent = `${s.handNo}. leosztás · ` + (diff === 0 ? 'Döntetlen leosztás.' : V.mode === 2 ? (diff > 0 ? `${diff} ponttal jobb voltál.` : `${-diff} ponttal jobb volt ${oppName}.`) : diff > 0 ? `${diff} ponttal jobbak voltatok.` : `${-diff} ponttal jobbak voltak.`);
    const f = (v) => `<span class="${v < 0 ? 'neg' : ''}">${v > 0 ? '+' : ''}${v}</span>`;
    const r = [s.rows[MYT], s.rows[ot]];
    const row = (label, a, b, cls) => `<tr class="${cls || ''}"><td>${label}</td><td class="us">${a}</td><td>${b}</td></tr>`;
    let h = V.mode === 2 ? `<tr><th></th><th>Te</th><th>${esc(oppName)}</th></tr>` : `<tr><th></th><th>Mi</th><th>Ők</th></tr>`;
    const canTxt = (x) => (x.nat || x.mix ? `${f(x.canasta)}<br><small>${x.nat ? x.nat + ' tiszta' : ''}${x.nat && x.mix ? ', ' : ''}${x.mix ? x.mix + ' vegyes' : ''}</small>` : '0');
    h += row('Kanászták', canTxt(r[0]), canTxt(r[1]));
    h += row('Piros hármasok', f(r[0].r3), f(r[1].r3));
    h += row('Kimenés', f(r[0].out), f(r[1].out));
    h += row('Kirakott lapok', f(r[0].melded), f(r[1].melded));
    h += row('Kézben maradt', f(-r[0].inHand), f(-r[1].inHand));
    h += row('Leosztás', f(r[0].total), f(r[1].total), 'tot');
    h += row('Összesen', s.scores[MYT], s.scores[ot], 'grand');
    $('hand-table').innerHTML = h;
    $('b-next').textContent = V.phase === 'gameEnd' ? 'Eredmény' : 'Következő leosztás';
    $('b-hand-menu').hidden = mode === 'online';
    show('ov-hand');
    if (auto.on) setTimeout(() => { if (!$('ov-hand').hidden) $('b-next').click(); }, auto.delay);
  }
  function onNext() {
    if (!V) return;
    if (V.phase === 'gameEnd') { hide('ov-hand'); return showEnd(); }
    if (V.phase !== 'handEnd') { hide('ov-hand'); return; }
    hide('ov-hand');
    doAct({ t: 'next' });
  }
  function showEnd() {
    const w = V.winner;
    const won = w === MYT;
    if (mode === 'local' && st && !st.counted) {
      st.counted = true;
      const stats = lsGet(LS.stats, { games: 0, wins: 0 });
      stats.games++; if (w === 0) stats.wins++;
      lsSet(LS.stats, stats);
      lsDel(LS.save);
    }
    const ot = 1 - MYT;
    const pn = partnerOf(ME);
    $('end-title').textContent = won ? 'Győzelem!' : w === -1 ? 'Döntetlen' : 'Vereség';
    $('end-sub').textContent = won ? (V.mode === 4 ? `${nm(pn)} és te nyertétek a játszmát.` : mode === 'online' ? 'Megnyerted a játszmát!' : 'Megverted a gépet!') : w === -1 ? 'Hajszálpontosan egyforma!' : 'Most az ellenfél volt jobb — visszavágó?';
    $('end-us-l').textContent = V.mode === 2 ? 'Te' : 'Mi';
    $('end-them-l').textContent = V.mode === 2 ? nm(V.teams[ot][0]) : 'Ők';
    $('end-us').textContent = V.scores[MYT];
    $('end-them').textContent = V.scores[ot];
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
    if (auto.on && mode === 'local') setTimeout(() => { if (!$('ov-end').hidden && auto.on) { hide('ov-end'); startLocal(st.mode); } }, auto.delay);
  }

  /* ───── helyi játék ───── */
  function startLocal(m) {
    leaveOnline(true);
    gameMode = m; lsSet(LS.mode, m);
    st = E.newGame({ mode: m });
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
  const PAIRS = { across: [[0, 2], [1, 3]], next: [[0, 1], [2, 3]], last: [[0, 3], [1, 2]] };
  function seatPlan(r) {
    const humans = r.players.map((p) => ({ pid: p.pid, name: p.name }));
    const n = humans.length > 2 ? 4 : onl.opts.seats;
    const seats = humans.slice(0, n).map((h) => ({ pid: h.pid, name: h.name, bot: false }));
    let k = 1;
    while (seats.length < n) seats.push({ pid: null, name: 'Gép ' + k++, bot: true });
    return seats;
  }
  function lobbyNote(r) {
    if (!r.isHost) {
      return '<p class="lobby-info">A házigazda választja ki az asztalt és a párokat. Az üres helyekre gépi játékos ül.</p>';
    }
    const seats = seatPlan(r);
    const many = r.players.length > 2;
    const n = seats.length;
    let h = `<div class="lopt"><div class="lt">Asztal</div><div class="seg" data-k="seats">
      <button data-v="4" class="${n === 4 ? 'on' : ''}">4 fő · párok</button><button data-v="2" class="${n === 2 ? 'on' : ''}"${many ? ' disabled' : ''}>2 fő</button></div>`;
    if (n === 4) {
      const nmS = (i) => esc(seats[i].name);
      h += '<div class="lt">Párok</div><div class="seg col" data-k="pair">';
      for (const k of ['across', 'next', 'last']) {
        const [a, b] = PAIRS[k];
        h += `<button data-v="${k}" class="${onl.opts.pair === k ? 'on' : ''}">${nmS(a[0])} + ${nmS(a[1])} <i>vs</i> ${nmS(b[0])} + ${nmS(b[1])}</button>`;
      }
      h += '</div>';
    }
    h += `<p class="lobby-info">${seats.some((s) => s.bot) ? 'Az üres helyekre gépi játékos ül. ' : ''}A sorrend: ${seats.map((s) => esc(s.name)).join(' → ')}.</p></div>`;
    return h;
  }
  function openOnline() {
    hideAll();
    show('ov-online');
    Online.menu($('onl-box'), { ns: NS, title: 'Kanászta online', max: 4, accent: '#F2B84B', onText: '#2D1C00', onRoom, onBack: openStart });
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
    if (Seal.ok) Seal.cleanup('kan:ek:');
    onl.kp = Seal.ok ? Seal.keyPair('kan:ek:' + r.code).catch(() => null) : Promise.resolve(null);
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
    Online.lobby($('onl-box'), r, { min: 2, title: 'Kanászta — szoba', accent: '#F2B84B', onText: '#2D1C00', note: lobbyNote, onStart: hostStart, onLeave: () => { leaveOnline(true); openStart(); } });
  }
  function hostStart(r) {
    const seats = seatPlan(r);
    const m = seats.length;
    const pair = m === 4 ? onl.opts.pair : 'across';
    const cfg = { mode: m, pair, seats: seats.map((s) => ({ pid: s.pid, name: s.name, bot: s.bot })) };
    onl.seats = cfg.seats; onl.cfg = cfg; onl.away = onl.seats.map(() => false); onl.msgs = {};
    st = E.newGame({ mode: m, names: seats.map((s) => s.name), teams: PAIRS[pair], target: onl.testTarget });
    st.gid = Math.random().toString(36).slice(2, 9);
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
    if (!a.k) onl.keys[pid] = Promise.resolve('plain'); // a vendég telefonja nem tud titkosítani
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
    if (!a) return;
    if (a.t === 'key') { if (a.k === undefined || typeof a.k === 'string' || a.k === null) { hostSetKey(pid, a); if (st) { hostPublish(); hostSave(); } } return; }
    if (!st || !onl.seats) return;
    const seat = onl.seats.findIndex((s) => !s.bot && s.pid === pid);
    if (seat < 0) return;
    if (a.t === 'next') { if (st.phase === 'handEnd') { E.startHand(st); afterChange(); } return; }
    if (a.t === 'rematch') {
      if (pid !== room.me || st.phase !== 'gameEnd') return;
      st = E.newGame({ mode: onl.cfg.mode, names: onl.seats.map((s) => s.name), teams: PAIRS[onl.cfg.pair], target: onl.testTarget });
      st.gid = Math.random().toString(36).slice(2, 9);
      onl.msgs = {};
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
    const ot = 1 - MYT;
    const oppName = nm(V.teams[ot][0]);
    let h = V.mode === 2 ? `<tr><th>#</th><th>Te</th><th>${esc(oppName)}</th></tr>` : '<tr><th>#</th><th>Mi</th><th>Ők</th></tr>';
    V.history.forEach((x, i) => { h += `<tr><td>${i + 1}.</td><td class="us">${x[MYT]}</td><td>${x[ot]}</td></tr>`; });
    h += `<tr class="grand"><td>Össz.</td><td>${V.scores[MYT]}</td><td>${V.scores[ot]}</td></tr>`;
    if (!V.history.length) h += '<tr><td colspan="3" style="text-align:center;color:#A1A1AA">Még nincs lezárt leosztás.</td></tr>';
    $('hist-table').innerHTML = h;
    show('ov-scores');
  }

  /* ───── overlay-kezelés ───── */
  const OVS = ['ov-start', 'ov-menu', 'ov-hand', 'ov-scores', 'ov-rules', 'ov-end', 'ov-online'];
  let rulesBack = null;
  function show(id) { $(id).hidden = false; }
  function hide(id) { $(id).hidden = true; }
  function hideAll() { OVS.forEach(hide); }
  function openStart(note) {
    hideAll();
    const saved = lsGet(LS.save, null);
    $('b-continue').hidden = !(saved && saved.v === 1 && saved.phase !== 'gameEnd');
    setSeg('mode-seg', 'mode', gameMode);
    $('start-note').textContent = note || '';
    $('start-note').hidden = !note;
    show('ov-start');
  }
  function setSeg(id, attr, v) {
    for (const b of $(id).querySelectorAll('button')) b.classList.toggle('on', +b.dataset[attr] === v);
  }
  function startFan() {
    const cards = [{ id: 1, r: 1, s: 1 }, { id: 2, r: 13, s: 0 }, { id: 105, r: 0, s: 4 }, { id: 3, r: 12, s: 2 }, { id: 4, r: 2, s: 3 }];
    $('start-fan').innerHTML = cards.map((c, i) => C.html(c, '', ` style="transform: translateX(-50%) rotate(${(i - 2) * 13}deg)"`)).join('');
  }
  function openMenu() {
    paused = true;
    setSeg('speed-seg', 'speed', speed);
    const on = mode === 'online';
    $('b-quit').textContent = on ? 'Kilépés a szobából' : 'Új játék / főmenü';
    $('menu-title').textContent = on ? 'Menü' : 'Szünet';
    $('menu-room').textContent = on && room ? `Szoba: ${room.code}` + (room.isHost ? ' · te vagy a házigazda' : '') : '';
    $('speed-seg').hidden = on && !(room && room.isHost);
    show('ov-menu');
  }

  /* ───── események ───── */
  function bind() {
    $('hand').addEventListener('click', (e) => { const el = e.target.closest('.card'); if (el) onCard(+el.dataset.id); });
    $('stock').addEventListener('click', onStock);
    $('pile').addEventListener('click', onPile);
    const meldClick = (e) => { const el = e.target.closest('.meld'); if (el) onMeldTap(+el.dataset.t, +el.dataset.mi); };
    $('us-melds').addEventListener('click', meldClick);
    $('opp-melds').addEventListener('click', meldClick);
    $('b-meld').addEventListener('click', onMeld);
    $('b-disc').addEventListener('click', onDiscard);
    $('b-undo').addEventListener('click', onUndo);
    $('b-clear').addEventListener('click', () => { sel.clear(); render(); });
    $('b-menu').addEventListener('click', openMenu);
    $('b-resume').addEventListener('click', () => { hide('ov-menu'); paused = false; });
    $('b-help').addEventListener('click', () => { paused = true; rulesBack = null; show('ov-rules'); $('ov-rules').scrollTop = 0; });
    $('b-rules').addEventListener('click', () => { rulesBack = 'ov-start'; hide('ov-start'); show('ov-rules'); $('ov-rules').scrollTop = 0; });
    $('b-rules2').addEventListener('click', () => { rulesBack = 'ov-menu'; hide('ov-menu'); show('ov-rules'); $('ov-rules').scrollTop = 0; });
    $('b-rules-close').addEventListener('click', () => { hide('ov-rules'); if (rulesBack) show(rulesBack); else paused = false; });
    $('scorebar').addEventListener('click', () => { if (V) { rulesBack = null; scoresTable(); } });
    $('b-scores').addEventListener('click', () => { hide('ov-menu'); rulesBack = 'ov-menu'; scoresTable(); });
    $('b-scores-close').addEventListener('click', () => { hide('ov-scores'); if (rulesBack === 'ov-menu') show('ov-menu'); rulesBack = null; });
    $('b-quit').addEventListener('click', () => { paused = false; if (mode === 'online') leaveOnline(); else { saveLocal(); openStart(); } });
    $('b-new').addEventListener('click', () => { paused = false; startLocal(gameMode); });
    $('b-online').addEventListener('click', openOnline);
    $('b-continue').addEventListener('click', () => { const s = lsGet(LS.save, null); paused = false; if (s) resumeLocal(s); else startLocal(gameMode); });
    $('mode-seg').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; gameMode = +b.dataset.mode; lsSet(LS.mode, gameMode); setSeg('mode-seg', 'mode', gameMode); });
    $('speed-seg').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; speed = +b.dataset.speed; lsSet(LS.speed, speed); setSeg('speed-seg', 'speed', speed); });
    $('b-next').addEventListener('click', onNext);
    $('b-hand-menu').addEventListener('click', () => { saveLocal(); openStart(); });
    $('b-again').addEventListener('click', () => {
      if (mode === 'online') { if (room && room.isHost) { hide('ov-end'); room.act({ t: 'rematch' }); } return; }
      startLocal(V ? V.mode : gameMode);
    });
    $('b-end-menu').addEventListener('click', () => { if (mode === 'online') leaveOnline(); else openStart(); });
    // a lobby saját beállításai (házigazda)
    $('onl-box').addEventListener('click', (e) => {
      const b = e.target.closest('.seg[data-k] button');
      if (!b || b.disabled || !room) return;
      const k = b.parentElement.dataset.k;
      onl.opts[k] = k === 'seats' ? +b.dataset.v : b.dataset.v;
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
      if (e.key === 'Enter') onMeld();
      else if (e.key === 'd' || e.key === 'D') onDiscard();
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
    start: (m) => startLocal(m || 4),
    setAuto(on, delay) { auto.on = !!on; auto.delay = delay == null ? 0 : delay; if (st && on && mode === 'local') proceed(); if (V) render(); },
    setAIDelay(ms) { auto.aiDelay = ms; },
    setTestTarget(n) { onl.testTarget = n; },
    select(ids) { sel.clear(); ids.forEach((i) => sel.add(i)); render(); },
    act: (a) => doAct(a),
    refresh() { if (st) commit(); },
    render,
  };

  C.setBack({ a: '#6B1C2A', b: '#8E2A3B', line: '#E9B44C' });
  bind();
  layout();
  startFan();
  if (Online.urlCode()) openOnline(); else openStart();
})();
