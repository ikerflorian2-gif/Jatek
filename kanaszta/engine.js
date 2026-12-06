// Kanászta — szabálymotor és gépi játékosok (DOM nélkül, Node-ban is fut a tesztekhez).
// Lap: { id, r, s }  r: 1=Ász … 13=Király, 0=Joker;  s: 0..3, joker: 4
'use strict';
(function (root) {
  const TARGET = 5000;
  const isWild = (c) => c.r === 0 || c.r === 2;
  const isRed3 = (c) => c.r === 3 && (c.s === 1 || c.s === 2);
  const isBlack3 = (c) => c.r === 3 && (c.s === 0 || c.s === 3);
  const val = (c) => (c.r === 0 ? 50 : c.r === 2 || c.r === 1 ? 20 : c.r >= 8 ? 10 : c.r >= 4 ? 5 : c.r === 3 ? (isRed3(c) ? 100 : 5) : 0);
  const sumVal = (cs) => cs.reduce((a, c) => a + val(c), 0);
  const minReqFor = (score) => (score < 0 ? 15 : score < 1500 ? 50 : score < 3000 ? 90 : 120);
  // rendezési kulcs a kézhez: fekete 3, 4..K, A, 2, Joker
  const sortKey = (c) => (c.r === 3 ? 0 : c.r === 0 ? 17 : c.r === 2 ? 16 : c.r === 1 ? 14 : c.r) * 10 + c.s;

  function mulberry(seed) {
    let a = seed >>> 0;
    return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  function newDeck() {
    const d = []; let id = 0;
    for (let k = 0; k < 2; k++) for (let s = 0; s < 4; s++) for (let r = 1; r <= 13; r++) d.push({ id: id++, r, s });
    for (let j = 0; j < 4; j++) d.push({ id: id++, r: 0, s: 4 });
    return d;
  }
  function shuffle(a, rng) {
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }

  const NAMES4 = ['Te', 'Bence', 'Panni', 'Dóri'];
  const NAMES2 = ['Te', 'Bence'];

  function newGame(opts) {
    opts = opts || {};
    const mode = opts.mode === 2 ? 2 : 4;
    const st = {
      v: 1, mode, nP: mode,
      names: opts.names ? opts.names.slice(0, mode) : mode === 4 ? NAMES4.slice() : NAMES2.slice(),
      teams: mode === 4 ? (opts.teams || [[0, 2], [1, 3]]).map((t) => t.slice()) : [[0], [1]],
      teamOf: [],
      scores: [0, 0], history: [], handNo: 0, dealer: mode - 1,
      phase: 'idle', winner: null, target: opts.target || TARGET,
    };
    st.teams.forEach((t, i) => t.forEach((p) => { st.teamOf[p] = i; }));
    if (opts.dealer != null) st.dealer = opts.dealer;
    startHand(st, opts.rng || Math.random);
    return st;
  }

  function newTI(st) {
    const t = st.teamOf[st.turn];
    return { meldedAtStart: st.melds[t].length > 0, playerMeldedBefore: st.playerMelded[st.turn], pts: 0, tookPile: false, snap: null, aiNoPile: false, aiOut: null };
  }

  function startHand(st, rng) {
    rng = rng || Math.random;
    st.handNo++;
    st.dealer = (st.dealer + 1) % st.nP;
    const deck = shuffle(newDeck(), rng);
    st.stock = deck; st.pile = [];
    st.hands = []; for (let p = 0; p < st.nP; p++) st.hands.push([]);
    st.melds = [[], []]; st.red3 = [[], []];
    st.playerMelded = new Array(st.nP).fill(false);
    st.minReq = [minReqFor(st.scores[0]), minReqFor(st.scores[1])];
    const n = st.mode === 4 ? 11 : 15;
    for (let i = 0; i < n; i++) for (let p = 0; p < st.nP; p++) st.hands[p].push(st.stock.pop());
    // piros hármasok lerakása, pótlás
    for (let p = 0; p < st.nP; p++) {
      const t = st.teamOf[p];
      let i;
      while ((i = st.hands[p].findIndex(isRed3)) >= 0) {
        st.red3[t].push(st.hands[p].splice(i, 1)[0]);
        st.hands[p].push(st.stock.pop());
      }
    }
    // felcsapott lap; vad lap vagy piros 3 esetén újabb lap kerül rá (a dobott pakli fagyott)
    let c;
    do { c = st.stock.pop(); st.pile.push(c); } while (isWild(c) || isRed3(c));
    st.turn = (st.dealer + 1) % st.nP;
    st.phase = 'draw';
    st.lastAction = null;
    st.summary = null;
    st.ti = newTI(st);
  }

  /* ───── segédek ───── */
  const fail = (err) => ({ ok: false, err });
  const OK = { ok: true };
  const cloneState = (st) => JSON.parse(JSON.stringify(st));
  function restore(st, json) { const o = JSON.parse(json); for (const k of Object.keys(st)) delete st[k]; Object.assign(st, o); }
  function snapshot(st) { const s = st.ti.snap; st.ti.snap = null; const j = JSON.stringify(st); st.ti.snap = s; return j; }
  const teamOf = (st, p) => st.teamOf[p];
  const needCanastas = (st) => (st.mode === 2 ? 2 : 1);
  const isCanasta = (m) => m.cards.length >= 7;
  const canastaCount = (st, t) => st.melds[t].filter(isCanasta).length;
  const canGoOut = (st, t) => canastaCount(st, t) >= needCanastas(st);
  const pileFrozenByWild = (st) => st.pile.some((c) => isWild(c) || isRed3(c));
  const initialMet = (st) => st.ti.meldedAtStart || st.ti.pts >= st.minReq[st.teamOf[st.turn]];
  const takeFromHand = (hand, ids) => {
    const out = [];
    for (const id of ids) { const i = hand.findIndex((c) => c.id === id); if (i < 0) return null; out.push(hand.splice(i, 1)[0]); }
    return out;
  };
  const meldOk = (cards) => {
    // kanászta-kirakás érvényessége (nem fekete hármas)
    const nat = cards.filter((c) => !isWild(c));
    const w = cards.length - nat.length;
    if (nat.length < 2) return 'Legalább 2 természetes lap kell egy kirakásba.';
    const r = nat[0].r;
    if (nat.some((c) => c.r !== r)) return 'Egy kirakásban csak azonos értékű lapok lehetnek.';
    if (r === 3) return 'Hármast így nem lehet kirakni.';
    if (w > 3) return 'Egy kirakásban legfeljebb 3 vad lap lehet.';
    if (w > nat.length) return 'A vad lapok nem lehetnek többen, mint a természetesek.';
    if (cards.length < 3) return 'Legalább 3 lap kell.';
    return null;
  };
  function releasePending(st) {
    if (!st.pendingPile) return;
    const p = st.turn, t = st.teamOf[p];
    for (const c of st.pendingPile) (isRed3(c) ? st.red3[t] : st.hands[p]).push(c);
    st.pendingPile = null;
  }
  // akció utáni ellenőrzés: kevés lap marad-e a kézben
  function checkAfter(st) {
    const p = st.turn, t = st.teamOf[p];
    const left = st.hands[p].length + (st.pendingPile ? st.pendingPile.length : 0);
    if (left <= 1 && !canGoOut(st, t)) {
      return needCanastas(st) === 2
        ? 'Nem maradhatsz egy lapnál kevesebbel a dobáshoz: kimenni csak 2 kanásztával lehet.'
        : 'Nem maradhatsz egy lapnál kevesebbel a dobáshoz: kimenni csak kanásztával lehet.';
    }
    if (left === 0 && !initialMet(st) && !(st.ti.meldedAtStart === false && !st.ti.tookPile)) return 'Nincs meg a kezdő kirakás minimuma.';
    return null;
  }

  /* ───── akciók ───── */
  function drawStock(st, p) {
    if (st.phase !== 'draw' || st.turn !== p) return fail('Most nem húzhatsz.');
    if (st.stock.length === 0) {
      if (canTakeAny(st, p)) return fail('Elfogyott a pakli — fel kell venned a dobott lapokat.');
      endHand(st, null); return OK;
    }
    const t = st.teamOf[p];
    const n = st.mode === 2 ? 2 : 1;
    const drawn = []; let r3 = 0;
    for (let i = 0; i < n; i++) {
      if (st.stock.length === 0) break;
      let c = st.stock.pop();
      while (isRed3(c)) {
        st.red3[t].push(c); r3++;
        if (st.stock.length === 0) { st.lastAction = { p, type: 'draw', n: drawn.length, r3 }; endHand(st, null); return OK; }
        c = st.stock.pop();
      }
      st.hands[p].push(c); drawn.push(c.id);
    }
    st.phase = 'play';
    st.lastAction = { p, type: 'draw', n: drawn.length, r3, ids: drawn };
    st.ti.snap = snapshot(st);
    return OK;
  }

  function pileTop(st) { return st.pile.length ? st.pile[st.pile.length - 1] : null; }

  // a dobott pakli felvétele; ids: a kézből a felső laphoz tett lapok
  function takePile(st, p, ids) {
    if (st.phase !== 'draw' || st.turn !== p) return fail('Most nem veheted fel a dobott lapokat.');
    if (st.ti.aiNoPile) return fail('—');
    const top = pileTop(st);
    if (!top) return fail('Nincs dobott lap.');
    if (isWild(top)) return fail('Vad lap van felül — a pakli nem vehető fel.');
    if (isBlack3(top)) return fail('Fekete hármas zárja a paklit — most nem vehető fel.');
    if (top.r === 3) return fail('Ez a lap nem vehető fel.');
    const t = st.teamOf[p];
    const frozen = !st.ti.meldedAtStart || pileFrozenByWild(st);
    const hand = st.hands[p];
    const sel = ids.map((id) => hand.find((c) => c.id === id));
    if (sel.some((c) => !c)) return fail('Hibás lapok.');
    const nat = sel.filter((c) => !isWild(c));
    if (nat.some((c) => c.r !== top.r)) return fail('A felvételhez csak a felső lappal azonos értékű (vagy vad) lapot használhatsz.');
    const existing = st.melds[t].find((m) => m.rank === top.r);
    if (frozen) {
      if (nat.length < 2) return fail(!st.ti.meldedAtStart
        ? 'Kezdő kirakás előtt a felvételhez 2 azonos természetes lap kell a kezedből.'
        : 'Fagyott a pakli: a felvételhez 2 azonos természetes lap kell a kezedből.');
    } else if (!existing && nat.length < 1) return fail('Kell legalább egy azonos értékű lap a kezedből (meg egy vad), vagy egy meglévő kirakás.');
    const before = snapshot(st);
    const json = JSON.stringify(st);
    const used = takeFromHand(hand, ids);
    st.pile.pop();
    const cards = [top].concat(used);
    if (existing) {
      const err = meldOk(existing.cards.concat(cards));
      if (err) { restore(st, json); return fail(err); }
      existing.cards.push(...cards);
    } else {
      const err = meldOk(cards);
      if (err) { restore(st, json); return fail(err); }
      st.melds[t].push({ rank: top.r, cards });
    }
    st.ti.pts += sumVal(cards);
    st.ti.tookPile = true;
    st.ti.snap = before;
    const rest = st.pile; st.pile = [];
    st.pendingPile = rest;
    if (initialMet(st)) releasePending(st);
    const err = checkAfter(st);
    if (err) { restore(st, json); return fail(err); }
    st.playerMelded[p] = true;
    st.phase = 'play';
    st.lastAction = { p, type: 'take', n: rest.length + 1, rank: top.r, ids: ids.slice() };
    if (st.hands[p].length === 0 && !st.pendingPile) goOut(st, p);
    return OK;
  }

  function meldNew(st, p, ids) {
    if (st.phase !== 'play' || st.turn !== p) return fail('Most nem rakhatsz ki.');
    const hand = st.hands[p];
    const sel = ids.map((id) => hand.find((c) => c.id === id));
    if (sel.some((c) => !c)) return fail('Hibás lapok.');
    if (sel.length < 3) return fail('Új kirakáshoz legalább 3 lapot jelölj ki.');
    const t = st.teamOf[p];
    const nat = sel.filter((c) => !isWild(c));
    if (nat.some(isRed3)) return fail('Piros hármast nem lehet kirakni.');
    // fekete hármasok csak kimenéskor
    if (nat.length && nat.every(isBlack3)) {
      if (nat.length !== sel.length) return fail('Fekete hármasok mellé nem tehető vad lap.');
      if (sel.length > 4) return fail('Legfeljebb 4 fekete hármas rakható ki.');
      const left = hand.length - sel.length + (st.pendingPile ? st.pendingPile.length : 0);
      if (left > 1 || !canGoOut(st, t)) return fail('Fekete hármasokat csak a kimenéskor lehet kirakni.');
    } else {
      const err = meldOk(sel);
      if (err) return fail(err);
      const ex = st.melds[t].find((m) => m.rank === nat[0].r);
      if (ex) return addToMeld(st, p, st.melds[t].indexOf(ex), ids);
    }
    const json = JSON.stringify(st);
    const used = takeFromHand(hand, ids);
    st.melds[t].push({ rank: nat.length ? nat[0].r : 0, cards: used, black3: nat.every(isBlack3) });
    st.ti.pts += sumVal(used);
    if (initialMet(st)) releasePending(st);
    const err = checkAfter(st);
    if (err) { restore(st, json); return fail(err); }
    st.playerMelded[p] = true;
    st.lastAction = { p, type: 'meld', rank: used[0].r, n: used.length, ids: ids.slice() };
    if (st.hands[p].length === 0 && !st.pendingPile) goOut(st, p);
    return OK;
  }

  function addToMeld(st, p, mi, ids) {
    if (st.phase !== 'play' || st.turn !== p) return fail('Most nem rakhatsz ki.');
    const t = st.teamOf[p];
    const m = st.melds[t][mi];
    if (!m) return fail('Nincs ilyen kirakás.');
    if (m.black3) return fail('Ehhez nem tehetsz lapot.');
    const hand = st.hands[p];
    const sel = ids.map((id) => hand.find((c) => c.id === id));
    if (!sel.length || sel.some((c) => !c)) return fail('Jelölj ki lapot a kezedből.');
    if (sel.some((c) => !isWild(c) && c.r !== m.rank)) return fail('Csak ' + rankWord(m.rank) + ' vagy vad lap tehető ehhez a kirakáshoz.');
    const err0 = meldOk(m.cards.concat(sel));
    if (err0) return fail(err0);
    const json = JSON.stringify(st);
    const used = takeFromHand(hand, ids);
    m.cards.push(...used);
    st.ti.pts += sumVal(used);
    if (initialMet(st)) releasePending(st);
    const err = checkAfter(st);
    if (err) { restore(st, json); return fail(err); }
    st.playerMelded[p] = true;
    st.lastAction = { p, type: 'add', rank: m.rank, n: used.length, ids: ids.slice(), mi };
    if (st.hands[p].length === 0 && !st.pendingPile) goOut(st, p);
    return OK;
  }

  function discard(st, p, id) {
    if (st.phase !== 'play' || st.turn !== p) return fail('Most nem dobhatsz.');
    if (st.pendingPile) return fail('Előbb fejezd be a kezdő kirakást (' + st.ti.pts + '/' + st.minReq[st.teamOf[p]] + ' pont), vagy vond vissza a felvételt.');
    const hand = st.hands[p];
    const i = hand.findIndex((c) => c.id === id);
    if (i < 0) return fail('Válassz egy lapot a dobáshoz.');
    const t = st.teamOf[p];
    const concealedOk = !st.ti.meldedAtStart && !st.ti.tookPile;
    if (hand.length === 1) {
      if (!canGoOut(st, t)) return fail('Az utolsó lapod eldobásával kimennél — ehhez ' + (needCanastas(st) === 2 ? '2 kanászta' : 'kanászta') + ' kell.');
      if (!initialMet(st) && !concealedOk) return fail('Nincs meg a kezdő kirakás minimuma.');
    } else if (!initialMet(st) && st.ti.pts > 0) {
      return fail('A kezdő kirakáshoz legalább ' + st.minReq[t] + ' pont kell (most ' + st.ti.pts + '). Rakj ki még, vagy nyomd meg a Visszavon gombot.');
    }
    const c = hand.splice(i, 1)[0];
    st.pile.push(c);
    st.lastAction = { p, type: 'discard', card: c };
    if (hand.length === 0) { goOut(st, p); return OK; }
    nextTurn(st);
    return OK;
  }

  function undo(st, p) {
    if (st.turn !== p || st.phase !== 'play' || !st.ti.snap) return fail('Nincs mit visszavonni.');
    restore(st, st.ti.snap);
    return OK;
  }

  function goOut(st, p) { endHand(st, p); }

  function nextTurn(st) {
    st.turn = (st.turn + 1) % st.nP;
    st.phase = 'draw';
    st.pendingPile = null;
    st.ti = newTI(st);
    if (st.stock.length === 0 && !canTakeAny(st, st.turn)) endHand(st, null);
  }

  function rankWord(r) { return r === 1 ? 'ász' : r === 11 ? 'bubi' : r === 12 ? 'dáma' : r === 13 ? 'király' : r + '-es'; }

  function endHand(st, outP) {
    const rows = [];
    const concealed = outP != null && !st.ti.playerMeldedBefore;
    for (let t = 0; t < 2; t++) {
      const ms = st.melds[t];
      let nat = 0, mix = 0, melded = 0;
      for (const m of ms) {
        melded += sumVal(m.cards);
        if (isCanasta(m)) { if (m.cards.some(isWild)) mix++; else nat++; }
      }
      const r3n = st.red3[t].length;
      let r3 = r3n === 4 ? 800 : r3n * 100;
      if (ms.length === 0) r3 = -r3;
      const out = outP != null && st.teamOf[outP] === t ? (concealed ? 200 : 100) : 0;
      let inHand = 0;
      for (const p of st.teams[t]) inHand += sumVal(st.hands[p]);
      const total = nat * 500 + mix * 300 + r3 + out + melded - inHand;
      rows.push({ nat, mix, canasta: nat * 500 + mix * 300, r3n, r3, out, melded, inHand, total, before: st.scores[t] });
      st.scores[t] += total;
    }
    st.summary = { outP, concealed, rows, scores: st.scores.slice(), handNo: st.handNo, reason: outP == null ? 'stock' : 'out' };
    st.history.push([rows[0].total, rows[1].total]);
    st.pendingPile = null;
    if (st.scores[0] >= (st.target || TARGET) || st.scores[1] >= (st.target || TARGET)) {
      st.phase = 'gameEnd';
      st.winner = st.scores[0] === st.scores[1] ? -1 : st.scores[0] > st.scores[1] ? 0 : 1;
    } else st.phase = 'handEnd';
  }

  // a legegyszerűbb érvényes felvétel (lapok a kézből), vagy null
  function pickupOptions(st, p) {
    const top = pileTop(st);
    if (!top || isWild(top) || top.r === 3) return [];
    const t = st.teamOf[p];
    const frozen = !st.ti.meldedAtStart || pileFrozenByWild(st);
    const hand = st.hands[p];
    const nats = hand.filter((c) => !isWild(c) && c.r === top.r);
    const wilds = hand.filter(isWild).sort((a, b) => b.r - a.r);
    const existing = st.melds[t].find((m) => m.rank === top.r);
    const opts = [];
    if (!frozen && existing) opts.push([]);
    if (nats.length >= 2) opts.push([nats[0].id, nats[1].id]);
    if (!frozen && nats.length >= 1 && wilds.length) opts.push([nats[0].id, wilds[0].id]);
    return opts;
  }
  function autoPickup(st, p) {
    for (const o of pickupOptions(st, p)) {
      const c = cloneState(st);
      c.ti.snap = null;
      if (takePile(c, p, o).ok && (!c.pendingPile || planInitial(c.hands[p], c.minReq[c.teamOf[p]] - c.ti.pts, c, p))) return o;
    }
    return null;
  }
  function canTakeAny(st, p) { return st.pile.length > 0 && autoPickup(st, p) !== null; }

  /* ───── gépi játékos ───── */
  // kezdő kirakás terve: csoportok (id-listák), amelyek összértéke >= need
  function planInitial(hand, need, st, p) {
    if (need <= 0) return [];
    const byRank = {};
    for (const c of hand) if (!isWild(c) && c.r !== 3) (byRank[c.r] = byRank[c.r] || []).push(c);
    const wilds = hand.filter(isWild).sort((a, b) => a.r === b.r ? 0 : a.r === 2 ? -1 : 1); // kettesek előre
    const groups = []; let pts = 0;
    const ranks = Object.keys(byRank).map(Number).sort((a, b) => val(byRank[b][0]) - val(byRank[a][0]));
    for (const r of ranks) if (byRank[r].length >= 3) { groups.push(byRank[r].slice()); pts += sumVal(byRank[r]); }
    let wi = 0;
    if (pts < need) for (const r of ranks) {
      if (pts >= need) break;
      if (byRank[r].length === 2 && wi < wilds.length) { const g = byRank[r].concat([wilds[wi++]]); groups.push(g); pts += sumVal(g); }
    }
    // további vad lapok a meglévő csoportokhoz (jokerek a végén: sok pont)
    let guard = 0;
    while (pts < need && wi < wilds.length && guard++ < 10) {
      const g = groups.find((g) => !meldOk(g.concat([wilds[wi]])));
      if (!g) break;
      g.push(wilds[wi]); pts += val(wilds[wi]); wi++;
    }
    if (pts < need) return null;
    const used = groups.reduce((a, g) => a + g.length, 0);
    const left = hand.length - used;
    if (left < 2) {
      if (!(st && left <= 1)) return null;
      // kimenés esetén is csak kanásztával
      const t = st.teamOf[p];
      const can = st.melds[t].filter(isCanasta).length + groups.filter((g) => g.length >= 7).length;
      if (can < needCanastas(st)) return null;
    }
    return groups;
  }

  function aiGenActions(st, p, aggressive) {
    const t = st.teamOf[p];
    const hand = st.hands[p];
    const acts = [];
    const ms = st.melds[t];
    const byRank = {};
    for (const c of hand) if (!isWild(c)) (byRank[c.r] = byRank[c.r] || []).push(c);
    const wilds = hand.filter(isWild).sort((a, b) => (a.r === b.r ? 0 : a.r === 2 ? -1 : 1));
    // természetes lapok meglévő kirakásokhoz
    const order = ms.map((m, i) => i).sort((a, b) => ms[b].cards.length - ms[a].cards.length);
    for (const i of order) {
      const m = ms[i];
      if (m.black3) continue;
      if (byRank[m.rank]) acts.push(['add', i, byRank[m.rank].map((c) => c.id)]);
    }
    // új kirakás 3+ természetes lapból
    for (const r in byRank) {
      const g = byRank[r];
      if (+r === 3) continue;
      if (g.length >= 3 && !ms.find((m) => m.rank === +r)) acts.push(['meld', g.map((c) => c.id)]);
    }
    // vad lap kanászta befejezéséhez
    if (wilds.length) {
      for (const i of order) {
        const m = ms[i];
        if (m.black3 || isCanasta(m)) continue;
        const need = 7 - m.cards.length;
        if (need <= wilds.length && need <= 2) acts.push(['add', i, wilds.slice(0, need).map((c) => c.id)]);
      }
    }
    if (aggressive || wilds.length >= 3) {
      for (const r in byRank) {
        if (+r === 3) continue;
        if (byRank[r].length === 2 && wilds.length && !ms.find((m) => m.rank === +r)) acts.push(['meld', byRank[r].map((c) => c.id).concat([wilds[0].id])]);
      }
    }
    if (aggressive) {
      for (const w of wilds) for (const i of order) acts.push(['add', i, [w.id]]);
      const b3 = hand.filter(isBlack3);
      if (b3.length >= 3) acts.push(['meld', b3.map((c) => c.id)]);
    }
    return acts;
  }
  function tryAct(st, p, a) {
    if (a[0] === 'add') return addToMeld(st, p, a[1], a[2]).ok;
    return meldNew(st, p, a[1]).ok;
  }
  function aiCanGoOut(st, p) {
    const c = cloneState(st); c.ti.snap = null;
    let guard = 0;
    while (c.phase === 'play' && guard++ < 40) {
      const acts = aiGenActions(c, p, true);
      let did = false;
      for (const a of acts) if (tryAct(c, p, a)) { did = true; break; }
      if (!did) break;
    }
    if (c.phase !== 'play') return true; // kiment lerakással
    return c.hands[p].length <= 1 && canGoOut(c, c.teamOf[p]);
  }

  function aiDiscardChoice(st, p) {
    const hand = st.hands[p];
    if (hand.length === 1) return hand[0].id;
    const t = st.teamOf[p], o = 1 - t;
    const oppMelded = st.melds[o].length > 0;
    const frozen = pileFrozenByWild(st);
    const pileRanks = {};
    for (const c of st.pile) pileRanks[c.r] = (pileRanks[c.r] || 0) + 1;
    const cnt = {};
    for (const c of hand) cnt[c.r] = (cnt[c.r] || 0) + 1;
    let best = null, bestS = Infinity;
    for (const c of hand) {
      let s = 0;
      if (isWild(c)) s += 1000 + val(c);
      else if (isBlack3(c)) s -= 60;
      else {
        s += (cnt[c.r] - 1) * 35;
        if (st.melds[t].find((m) => m.rank === c.r)) s += 50;
        const oppHas = st.melds[o].find((m) => m.rank === c.r);
        if (oppHas && oppMelded && !frozen) s += 150 + st.pile.length * 8;
        if (pileRanks[c.r]) s -= 8 * pileRanks[c.r];
        if (!oppMelded || frozen) s += 0; // fagyott pakli: bármi mehet, csak párokat ne
        if (cnt[c.r] >= 2 && (st.pile.length >= 4)) s += 30; // nagy paklinál ne adjunk párt
        s -= val(c) / 4;
      }
      s += Math.random() * 3;
      if (s < bestS) { bestS = s; best = c; }
    }
    return best.id;
  }

  // egy lépés a soron levő gépi játékosnak; visszaadja, történt-e valami
  function aiStep(st) {
    const p = st.turn;
    if (st.phase === 'draw') {
      if (!st.ti.aiNoPile) {
        const o = autoPickup(st, p);
        if (o && takePile(st, p, o).ok) return 'take';
      }
      if (st.stock.length === 0) { endHand(st, null); return 'end'; }
      drawStock(st, p);
      return 'draw';
    }
    if (st.phase !== 'play') return null;
    const t = st.teamOf[p];
    const hand = st.hands[p];
    if (!initialMet(st)) {
      const plan = planInitial(hand, st.minReq[t] - st.ti.pts, st, p);
      if (plan && plan.length) {
        const g = plan[0];
        const nat = g.find((c) => !isWild(c));
        const ex = st.melds[t].findIndex((m) => m.rank === nat.r);
        const r = ex >= 0 ? addToMeld(st, p, ex, g.map((c) => c.id)) : meldNew(st, p, g.map((c) => c.id));
        if (r.ok) return 'meld';
      }
      if (st.pendingPile || st.ti.pts > 0) {
        // nem sikerült: visszavonás
        const tookPile = st.ti.tookPile;
        if (st.ti.snap) { restore(st, st.ti.snap); if (tookPile) st.ti.aiNoPile = true; return 'undo'; }
      }
    } else {
      if (st.ti.aiOut == null) st.ti.aiOut = aiCanGoOut(st, p);
      const acts = aiGenActions(st, p, st.ti.aiOut);
      for (const a of acts) if (tryAct(st, p, a)) return 'meld';
    }
    if (st.phase !== 'play') return 'out';
    const id = aiDiscardChoice(st, p);
    if (discard(st, p, id).ok) return 'discard';
    for (const c of hand.slice()) if (!isWild(c) && discard(st, p, c.id).ok) return 'discard';
    for (const c of hand.slice()) if (discard(st, p, c.id).ok) return 'discard';
    if (st.ti.snap) { restore(st, st.ti.snap); st.ti.aiNoPile = true; return 'undo'; }
    return null;
  }

  /* ───── ellenőrzés a tesztekhez ───── */
  function countCards(st) {
    const all = [].concat(st.stock, st.pile, st.pendingPile || [], ...st.hands, ...st.melds[0].map((m) => m.cards), ...st.melds[1].map((m) => m.cards), st.red3[0], st.red3[1]);
    const ids = new Set(all.map((c) => c.id));
    return { n: all.length, unique: ids.size };
  }
  function checkInvariants(st) {
    const errs = [];
    const cc = countCards(st);
    if (cc.n !== 108 || cc.unique !== 108) errs.push('lapszám ' + cc.n + '/' + cc.unique);
    for (let t = 0; t < 2; t++) for (const m of st.melds[t]) {
      if (m.black3) continue;
      const e = meldOk(m.cards);
      if (e) errs.push('hibás kirakás: ' + e);
      if (m.cards.find((c) => !isWild(c)).r !== m.rank) errs.push('rang');
    }
    for (let t = 0; t < 2; t++) {
      const ranks = st.melds[t].filter((m) => !m.black3).map((m) => m.rank);
      if (new Set(ranks).size !== ranks.length) errs.push('dupla rang');
    }
    for (const h of st.hands) if (h.some(isRed3)) errs.push('piros 3 a kézben');
    return errs;
  }

  function simulate(n, opts) {
    opts = opts || {};
    const rng = mulberry(opts.seed || 12345);
    const realRandom = Math.random;
    Math.random = rng;
    const res = { games: 0, hands: 0, errors: [], deadlocks: 0, winners: [0, 0, 0], maxSteps: 0, outs: 0, stockEnds: 0, avgHandsPerGame: 0, scoreMismatch: 0, canastas: 0 };
    try {
      for (let g = 0; g < n; g++) {
        const st = newGame({ mode: opts.mode || (g % 3 === 2 ? 2 : 4), rng });
        let steps = 0;
        while (st.phase !== 'gameEnd') {
          if (st.phase === 'handEnd') {
            res.hands++;
            if (st.summary.reason === 'out') res.outs++; else res.stockEnds++;
            res.canastas += st.summary.rows[0].nat + st.summary.rows[0].mix + st.summary.rows[1].nat + st.summary.rows[1].mix;
            startHand(st, rng);
            continue;
          }
          const r = aiStep(st);
          steps++;
          if (r === null) { res.errors.push('aiStep null g' + g); break; }
          const errs = checkInvariants(st);
          if (errs.length) { res.errors.push('g' + g + ' s' + steps + ': ' + errs.join(', ')); break; }
          if (steps > 60000) { res.deadlocks++; break; }
        }
        if (st.phase === 'gameEnd') {
          res.hands++;
          const sum = st.history.reduce((a, h) => [a[0] + h[0], a[1] + h[1]], [0, 0]);
          if (sum[0] !== st.scores[0] || sum[1] !== st.scores[1]) res.scoreMismatch++;
          res.winners[st.winner === -1 ? 2 : st.winner]++;
        }
        res.maxSteps = Math.max(res.maxSteps, steps);
        res.games++;
      }
    } finally { Math.random = realRandom; }
    res.avgHandsPerGame = res.hands / res.games;
    return res;
  }

  const api = {
    TARGET, isWild, isRed3, isBlack3, val, sumVal, minReqFor, sortKey, newGame, startHand, drawStock, takePile, meldNew, addToMeld,
    discard, undo, aiStep, autoPickup, pickupOptions, canTakeAny, canGoOut, canastaCount, needCanastas, initialMet, pileFrozenByWild,
    pileTop, isCanasta, meldOk, checkInvariants, countCards, simulate, mulberry, rankWord,
  };
  root.KanasztaEngine = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
