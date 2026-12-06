// Römi — szabálymotor és gépi játékosok (DOM nélkül, Node-ban is fut a tesztekhez).
// Lap: { id, r, s }  r: 1=Ász … 13=Király, 0=Joker;  s: 0..3, joker: 4.  Sorban levő lapnál v: a pozíció (1..14, 14 = magas ász)
'use strict';
(function (root) {
  const OPEN_MIN = 51;
  const JOKER_PEN = 25;
  const isJ = (c) => c.r === 0;
  const penalty = (c) => (c.r === 0 ? JOKER_PEN : c.r === 1 ? 11 : c.r >= 10 ? 10 : c.r);
  const posVal = (v) => (v === 1 ? 1 : v === 14 ? 11 : v >= 10 ? 10 : v);
  const setVal = (r) => (r === 1 ? 11 : r >= 10 ? 10 : r);
  const sortBySuit = (a, b) => (a.r === 0 ? 1 : 0) - (b.r === 0 ? 1 : 0) || a.s - b.s || ((a.r === 1 ? 14 : a.r) - (b.r === 1 ? 14 : b.r)) || a.id - b.id;
  const sortByRank = (a, b) => (a.r === 0 ? 1 : 0) - (b.r === 0 ? 1 : 0) || ((a.r === 1 ? 14 : a.r) - (b.r === 1 ? 14 : b.r)) || a.s - b.s || a.id - b.id;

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

  /* ───── kombinációk elemzése ───── */
  // sor: naturals (nem joker), fixed: jokerek rögzített v-vel, free: szabad jokerek száma
  function analyzeRun(naturals, fixed, free) {
    const nJ = fixed.length + free;
    if (naturals.length < 2 || nJ > naturals.length) return null;
    const s = naturals[0].s;
    if (naturals.some((c) => c.s !== s)) return null;
    let best = null;
    for (const aceHigh of [false, true]) {
      const occ = new Map();
      let bad = false;
      for (const c of naturals) {
        const v = c.r === 1 ? (aceHigh ? 14 : 1) : c.r;
        if (occ.has(v)) { bad = true; break; }
        occ.set(v, c);
      }
      if (bad) continue;
      for (const j of fixed) { if (occ.has(j.v)) { bad = true; break; } occ.set(j.v, j); }
      if (bad) continue;
      const keys = [...occ.keys()];
      let lo = Math.min(...keys), hi = Math.max(...keys);
      const len = hi - lo + 1;
      const gaps = len - occ.size;
      if (gaps > free) continue;
      let extra = free - gaps;
      const total = len + extra;
      if (total > 13 || total < 3) continue;
      while (extra > 0 && hi < 14) { hi++; extra--; }
      while (extra > 0 && lo > 1) { lo--; extra--; }
      if (extra > 0 || hi - lo + 1 > 13) continue;
      const out = []; let pts = 0;
      for (let v = lo; v <= hi; v++) {
        const c = occ.get(v);
        out.push(c ? { c, v, fill: false } : { c: null, v, fill: true });
        pts += posVal(v);
      }
      if (!best || pts > best.pts) best = { type: 'run', s, slots: out, pts };
    }
    return best;
  }
  function analyzeSet(naturals, nJ) {
    if (!naturals.length) return null;
    const r = naturals[0].r;
    if (naturals.some((c) => c.r !== r)) return null;
    if (new Set(naturals.map((c) => c.s)).size !== naturals.length) return null;
    const n = naturals.length + nJ;
    if (n < 3 || n > 4 || nJ > naturals.length) return null;
    return { type: 'set', r, pts: setVal(r) * n };
  }
  // új kombináció lapokból → { type, cards (rendezve, jokereken v), pts } vagy null
  function buildMeld(cards) {
    const nat = cards.filter((c) => !isJ(c));
    const js = cards.filter(isJ);
    if (cards.length < 3) return null;
    const set = analyzeSet(nat, js.length);
    if (set) return { type: 'set', r: set.r, cards: nat.slice().sort((a, b) => a.s - b.s).concat(js).map(strip), pts: set.pts };
    const run = analyzeRun(nat, [], js.length);
    if (run) return { type: 'run', s: run.s, cards: fillRun(run, js), pts: run.pts };
    return null;
  }
  const strip = (c) => ({ id: c.id, r: c.r, s: c.s });
  function fillRun(run, freeJokers) {
    let k = 0;
    return run.slots.map((sl) => {
      if (sl.c) return Object.assign(strip(sl.c), { v: sl.v });
      return Object.assign(strip(freeJokers[k++]), { v: sl.v });
    });
  }
  function meldPoints(m) {
    if (m.type === 'set') return setVal(m.r) * m.cards.length;
    return m.cards.reduce((a, c) => a + posVal(c.v), 0);
  }
  // lapok hozzáadása meglévő kombinációhoz → új kártyalista vagy null
  function extendMeld(m, add) {
    const nat = add.filter((c) => !isJ(c));
    const js = add.filter(isJ);
    if (m.type === 'set') {
      const allNat = m.cards.filter((c) => !isJ(c)).concat(nat);
      const nJ = m.cards.filter(isJ).length + js.length;
      const a = analyzeSet(allNat, nJ);
      if (!a) return null;
      return allNat.slice().sort((a, b) => a.s - b.s).map(strip).concat(m.cards.filter(isJ).map(strip), js.map(strip));
    }
    const allNat = m.cards.filter((c) => !isJ(c)).concat(nat);
    const fixed = m.cards.filter(isJ).map((c) => ({ id: c.id, r: 0, s: 4, v: c.v, fixedJ: true }));
    // a meglévő természetes lapok pozíciója sem változhat (ász!)
    const run = analyzeRun(allNat, fixed, js.length);
    if (!run) return null;
    const oldPos = new Map(m.cards.map((c) => [c.id, c.v]));
    let k = 0;
    const out = run.slots.map((sl) => {
      if (sl.c) return Object.assign(strip(sl.c), { v: sl.v });
      return Object.assign(strip(js[k++]), { v: sl.v });
    });
    for (const c of out) if (oldPos.has(c.id) && oldPos.get(c.id) !== c.v) return null;
    return out;
  }
  // a kártya kicserélheti-e a kombináció egyik jokerét → a joker indexe vagy -1
  function swapIndex(m, card) {
    if (isJ(card)) return -1;
    if (m.type === 'set') {
      if (card.r !== m.r) return -1;
      if (m.cards.some((c) => !isJ(c) && c.s === card.s)) return -1;
      return m.cards.findIndex(isJ);
    }
    if (card.s !== m.s) return -1;
    return m.cards.findIndex((c) => isJ(c) && (c.v === card.r || (card.r === 1 && (c.v === 1 || c.v === 14))));
  }

  /* ───── játék ───── */
  const NAMES = ['Te', 'Bence', 'Dóri', 'Zoli'];
  function newGame(opts) {
    opts = opts || {};
    const nP = Math.max(2, Math.min(4, opts.players || 2));
    const st = {
      v: 1, nP, names: opts.names ? opts.names.slice(0, nP) : NAMES.slice(0, nP), limit: opts.limit || 500,
      scores: new Array(nP).fill(0), history: [], round: 0, starter: nP - 1,
      phase: 'idle', winner: null, nextMeldId: 1,
    };
    startRound(st, opts.rng || Math.random);
    return st;
  }
  function newTI(st, drew) {
    return { openedAtStart: st.opened[st.turn], pts: 0, drew: drew || null, mustUse: [], snap: null, newMelds: [], aiNoPile: false, aiNoSwap: false, aiPlan: null };
  }
  function startRound(st, rng) {
    rng = rng || Math.random;
    st.round++;
    st.starter = (st.starter + 1) % st.nP;
    st.stock = shuffle(newDeck(), rng);
    st.pile = [];
    st.hands = [];
    for (let p = 0; p < st.nP; p++) st.hands.push([]);
    for (let i = 0; i < 14; i++) for (let p = 0; p < st.nP; p++) st.hands[p].push(st.stock.pop());
    st.hands[st.starter].push(st.stock.pop());
    st.melds = [];
    st.opened = new Array(st.nP).fill(false);
    st.turn = st.starter;
    st.phase = 'play';
    st.reshuffles = 0;
    st.summary = null;
    st.lastAction = null;
    st.ti = newTI(st, 'start');
    st.ti.snap = snapshot(st);
  }

  const fail = (err) => ({ ok: false, err });
  const OK = { ok: true };
  const cloneState = (st) => JSON.parse(JSON.stringify(st));
  function restore(st, json) { const o = JSON.parse(json); for (const k of Object.keys(st)) delete st[k]; Object.assign(st, o); }
  function snapshot(st) { const s = st.ti.snap; st.ti.snap = null; const j = JSON.stringify(st); st.ti.snap = s; return j; }
  const pileTop = (st) => (st.pile.length ? st.pile[st.pile.length - 1] : null);
  const takeFromHand = (hand, ids) => {
    const out = [];
    for (const id of ids) { const i = hand.findIndex((c) => c.id === id); if (i < 0) return null; out.push(hand.splice(i, 1)[0]); }
    return out;
  };

  function drawStock(st, p) {
    if (st.phase !== 'draw' || st.turn !== p) return fail('Most nem húzhatsz.');
    if (st.stock.length === 0) {
      if (st.pile.length <= 1 || st.reshuffles >= 3) { endRound(st, null); return OK; }
      const top = st.pile.pop();
      st.stock = shuffle(st.pile, Math.random);
      st.pile = [top];
      st.reshuffles++;
    }
    const c = st.stock.pop();
    st.hands[p].push(c);
    st.phase = 'play';
    st.ti.drew = 'stock';
    st.lastAction = { p, type: 'draw', id: c.id };
    st.ti.snap = snapshot(st);
    return OK;
  }
  function takeDiscard(st, p) {
    if (st.phase !== 'draw' || st.turn !== p) return fail('Most nem vehetsz fel lapot.');
    if (!st.pile.length) return fail('Nincs dobott lap.');
    const snap = snapshot(st);
    const c = st.pile.pop();
    st.hands[p].push(c);
    st.ti.mustUse.push(c.id);
    st.ti.drew = 'pile';
    st.phase = 'play';
    st.ti.snap = snap;
    st.lastAction = { p, type: 'take', card: strip(c) };
    return OK;
  }
  function layMeld(st, p, ids) {
    if (st.phase !== 'play' || st.turn !== p) return fail('Most nem rakhatsz le.');
    const hand = st.hands[p];
    const cards = ids.map((id) => hand.find((c) => c.id === id));
    if (cards.some((c) => !c)) return fail('Hibás lapok.');
    if (cards.length < 3) return fail('Legalább 3 lap kell egy kombinációhoz.');
    const m = buildMeld(cards);
    if (!m) return fail(meldError(cards));
    const left = hand.length - cards.length;
    if (!st.opened[p] && st.ti.pts + m.pts < OPEN_MIN && left === 0) return fail('Az első lerakásnak legalább ' + OPEN_MIN + ' pontot kell érnie.');
    takeFromHand(hand, ids);
    const meld = { id: st.nextMeldId++, owner: p, type: m.type, r: m.r, s: m.s, cards: m.cards };
    st.melds.push(meld);
    st.ti.newMelds.push(meld.id);
    st.ti.mustUse = st.ti.mustUse.filter((id) => !ids.includes(id));
    if (!st.opened[p]) {
      st.ti.pts += m.pts;
      if (st.ti.pts >= OPEN_MIN) st.opened[p] = true;
    }
    st.lastAction = { p, type: 'meld', mid: meld.id, ids: ids.slice(), pts: m.pts };
    if (hand.length === 0) endRound(st, p);
    return OK;
  }
  function meldError(cards) {
    const nat = cards.filter((c) => !isJ(c));
    const nJ = cards.length - nat.length;
    if (nJ > nat.length) return 'Egy kombinációban a jokerek nem lehetnek többen a valódi lapoknál.';
    const sameR = nat.every((c) => c.r === nat[0].r);
    if (sameR) {
      if (new Set(nat.map((c) => c.s)).size !== nat.length) return 'Egy csoportban minden lap más színű (♠♥♦♣) legyen.';
      if (cards.length > 4) return 'Egy csoport legfeljebb 4 lapból állhat.';
    }
    const sameS = nat.every((c) => c.s === nat[0].s);
    if (sameS && !sameR) return 'Ez nem sor: egymást követő, azonos színű lapok kellenek (a jokerek kitölthetik a hézagot, körbe nem lehet menni).';
    return 'Ez nem érvényes kombináció: azonos értékű, különböző színű lapok (csoport), vagy azonos színű, egymást követő lapok (sor) kellenek.';
  }
  function addToMeld(st, p, mid, ids) {
    if (st.phase !== 'play' || st.turn !== p) return fail('Most nem rakhatsz le.');
    if (!st.opened[p]) return fail('Asztali kombinációhoz csak az első (legalább ' + OPEN_MIN + ' pontos) lerakásod után tehetsz lapot.');
    const m = st.melds.find((x) => x.id === mid);
    if (!m) return fail('Nincs ilyen kombináció.');
    const hand = st.hands[p];
    const cards = ids.map((id) => hand.find((c) => c.id === id));
    if (!cards.length || cards.some((c) => !c)) return fail('Jelölj ki lapot a kezedből.');
    const out = extendMeld(m, cards);
    if (!out) return fail('Ezek a lapok nem illenek ehhez a kombinációhoz.');
    takeFromHand(hand, ids);
    m.cards = out;
    st.ti.mustUse = st.ti.mustUse.filter((id) => !ids.includes(id));
    st.lastAction = { p, type: 'add', mid, ids: ids.slice(), owner: m.owner };
    if (hand.length === 0) endRound(st, p);
    return OK;
  }
  function swapJoker(st, p, mid, id) {
    if (st.phase !== 'play' || st.turn !== p) return fail('Most nem cserélhetsz.');
    if (!st.opened[p]) return fail('Jokert csak az első lerakásod után cserélhetsz.');
    const m = st.melds.find((x) => x.id === mid);
    if (!m) return fail('Nincs ilyen kombináció.');
    const hand = st.hands[p];
    const hi = hand.findIndex((c) => c.id === id);
    if (hi < 0) return fail('Jelölj ki egy lapot.');
    const card = hand[hi];
    const ji = swapIndex(m, card);
    if (ji < 0) return fail('Ezzel a lappal nem cserélhető ki joker ebben a kombinációban.');
    const j = m.cards[ji];
    hand.splice(hi, 1);
    const nc = strip(card);
    if (m.type === 'run') nc.v = j.v;
    m.cards[ji] = nc;
    if (m.type === 'set') m.cards = m.cards.filter((c) => !isJ(c)).sort((a, b) => a.s - b.s).concat(m.cards.filter(isJ));
    hand.push(strip(j));
    st.ti.mustUse = st.ti.mustUse.filter((x) => x !== id);
    st.ti.mustUse.push(j.id);
    st.lastAction = { p, type: 'swap', mid, id, jid: j.id };
    if (hand.length === 0) endRound(st, p);
    return OK;
  }
  function discard(st, p, id) {
    if (st.phase !== 'play' || st.turn !== p) return fail('Most nem dobhatsz.');
    const hand = st.hands[p];
    const i = hand.findIndex((c) => c.id === id);
    if (i < 0) return fail('Jelölj ki egy lapot a dobáshoz.');
    const pend = st.ti.mustUse.filter((x) => hand.some((c) => c.id === x));
    if (pend.length) {
      const c = hand.find((x) => x.id === pend[0]);
      return fail(isJ(c) ? 'A kicserélt jokert ebben a körben le kell raknod.' : 'A felvett lapot (' + label(c) + ') ebben a körben le kell raknod — vagy nyomd meg a Visszavon gombot.');
    }
    if (!st.opened[p] && st.ti.pts > 0) return fail('Az első lerakáshoz legalább ' + OPEN_MIN + ' pont kell (most ' + st.ti.pts + '). Rakj le még, vagy vond vissza.');
    const c = hand.splice(i, 1)[0];
    st.pile.push(c);
    st.lastAction = { p, type: 'discard', card: strip(c) };
    if (hand.length === 0) { endRound(st, p); return OK; }
    nextTurn(st);
    return OK;
  }
  function undo(st, p) {
    if (st.turn !== p || st.phase !== 'play' || !st.ti.snap) return fail('Nincs mit visszavonni.');
    restore(st, st.ti.snap);
    return OK;
  }
  function nextTurn(st) {
    st.turn = (st.turn + 1) % st.nP;
    st.phase = 'draw';
    st.ti = newTI(st);
  }
  function label(c) {
    if (c.r === 0) return 'Joker';
    return (c.r === 1 ? 'A' : c.r === 11 ? 'B' : c.r === 12 ? 'D' : c.r === 13 ? 'K' : c.r) + ['♠', '♥', '♦', '♣'][c.s];
  }
  function endRound(st, winner) {
    const fromHand = winner != null && !st.ti.openedAtStart;
    const pens = [];
    for (let p = 0; p < st.nP; p++) {
      let pen = p === winner ? 0 : st.hands[p].reduce((a, c) => a + penalty(c), 0);
      if (fromHand && p !== winner) pen *= 2;
      pens.push(pen);
      st.scores[p] += pen;
    }
    st.history.push(pens);
    st.summary = { winner, fromHand, pens, scores: st.scores.slice(), round: st.round, hands: st.hands.map((h) => h.map(strip)) };
    const maxS = Math.max(...st.scores);
    if (maxS >= st.limit) {
      st.phase = 'gameEnd';
      const minS = Math.min(...st.scores);
      const ws = st.scores.map((s, i) => (s === minS ? i : -1)).filter((i) => i >= 0);
      st.winner = ws.length === 1 ? ws[0] : -1;
      st.winners = ws;
    } else st.phase = 'roundEnd';
  }

  /* ───── gépi játékos ───── */
  const key = (c) => c.r * 4 + c.s;
  // jelölt kombinációk a kézből (kulcsokkal + jokerszámmal)
  function candidates(hand) {
    const nJ = hand.filter(isJ).length;
    const cnt = new Map();
    for (const c of hand) if (!isJ(c)) cnt.set(key(c), (cnt.get(key(c)) || 0) + 1);
    const cands = [];
    for (let s = 0; s < 4; s++) {
      const present = [];
      for (let v = 1; v <= 14; v++) { const r = v === 14 ? 1 : v; if (cnt.get(r * 4 + s)) present.push(v); }
      for (let i = 0; i < present.length; i++) for (let k = i + 1; k < present.length; k++) {
        const lo = present[i], hi = present[k];
        const len = hi - lo + 1;
        if (len > 13) continue;
        const keys = [];
        for (let v = lo; v <= hi; v++) { const r = v === 14 ? 1 : v; if (cnt.get(r * 4 + s)) keys.push(r * 4 + s); }
        if (new Set(keys).size !== keys.length) continue; // ász kétszer
        const missing = len - keys.length;
        const need = missing + Math.max(0, 3 - len);
        if (need > nJ || need > keys.length || missing > 2) continue;
        let pts = 0;
        let lo2 = lo, hi2 = hi;
        for (let e = Math.max(0, 3 - len); e > 0; e--) { if (hi2 < 14) hi2++; else lo2--; }
        for (let v = lo2; v <= hi2; v++) pts += posVal(v);
        cands.push({ keys, j: need, pts, n: keys.length + need });
      }
    }
    for (let r = 1; r <= 13; r++) {
      const suits = [0, 1, 2, 3].filter((s) => cnt.get(r * 4 + s));
      const m = suits.length;
      if (m < 2 && !(m >= 1 && nJ >= 2)) continue;
      for (let mask = 1; mask < 16; mask++) {
        const sub = suits.filter((s, i) => mask & (1 << i));
        if (!sub.length || mask >= (1 << m)) continue;
        const k = sub.length;
        for (let j = 0; j <= Math.min(nJ, 2); j++) {
          const n = k + j;
          if (n < 3 || n > 4 || j > k) continue;
          cands.push({ keys: sub.map((s) => r * 4 + s), j, pts: setVal(r) * n, n });
        }
      }
    }
    return { cands, cnt, nJ };
  }
  // legjobb felbontás: elsődlegesen a lerakott lapok száma (mode 'cards') vagy pontja (mode 'pts')
  function bestPartition(hand, mode, mustKeys) {
    const { cands, cnt, nJ } = candidates(hand);
    cands.sort((a, b) => b.n - a.n || b.pts - a.pts);
    let best = { list: [], n: 0, pts: 0 };
    let nodes = 0;
    const chosen = [];
    const score = (n, pts) => (mode === 'pts' ? pts * 100 + n : n * 1000 + pts);
    function rec(start, jLeft, n, pts) {
      if (++nodes > 25000) return;
      if (score(n, pts) > score(best.n, best.pts)) best = { list: chosen.slice(), n, pts };
      for (let i = start; i < cands.length; i++) {
        const c = cands[i];
        if (c.j > jLeft) continue;
        let ok = true;
        for (const k of c.keys) if (!cnt.get(k)) { ok = false; break; }
        if (!ok) continue;
        for (const k of c.keys) cnt.set(k, cnt.get(k) - 1);
        chosen.push(c);
        rec(i, jLeft - c.j, n + c.n, pts + c.pts);
        chosen.pop();
        for (const k of c.keys) cnt.set(k, cnt.get(k) + 1);
      }
    }
    rec(0, nJ, 0, 0);
    // vissza lap-azonosítókra
    const pool = hand.slice();
    const melds = [];
    for (const c of best.list) {
      const ids = [];
      for (const k of c.keys) { const i = pool.findIndex((x) => !isJ(x) && key(x) === k); ids.push(pool[i].id); pool.splice(i, 1); }
      for (let j = 0; j < c.j; j++) { const i = pool.findIndex(isJ); ids.push(pool[i].id); pool.splice(i, 1); }
      melds.push(ids);
    }
    return { melds, n: best.n, pts: best.pts, left: pool };
  }
  function meldPts(hand, ids) { const m = buildMeld(ids.map((id) => hand.find((c) => c.id === id))); return m ? m.pts : 0; }

  function canAddAnywhere(st, card) {
    for (const m of st.melds) if (extendMeld(m, [card])) return m.id;
    return null;
  }

  function aiDiscardChoice(st, p) {
    const hand = st.hands[p];
    const nonJ = hand.filter((c) => !isJ(c));
    const pool = nonJ.length ? nonJ : hand;
    let best = null, bestS = Infinity;
    for (const c of pool) {
      let u = 0;
      for (const o of hand) {
        if (o === c || isJ(o)) continue;
        if (o.r === c.r && o.s !== c.s) u += 3;
        else if (o.s === c.s) {
          const d = Math.min(Math.abs(o.r - c.r), Math.abs((o.r === 1 ? 14 : o.r) - (c.r === 1 ? 14 : c.r)));
          if (d === 1) u += 3; else if (d === 2) u += 1.5; else if (d === 0) u -= 1;
        }
      }
      let s = u * 5 - penalty(c);
      if (st.melds.length && canAddAnywhere(st, c) != null) s += 12;
      s += Math.random() * 2;
      if (s < bestS) { bestS = s; best = c; }
    }
    return best.id;
  }

  function aiStep(st) {
    const p = st.turn;
    const hand = st.hands[p];
    if (st.phase === 'draw') {
      const top = pileTop(st);
      if (top && !st.ti.aiNoPile && aiWantsPile(st, p, top)) { takeDiscard(st, p); return 'take'; }
      drawStock(st, p);
      return 'draw';
    }
    if (st.phase !== 'play') return null;
    // kötelezően felhasználandó lap (felvett / kicserélt joker)
    const must = st.ti.mustUse.filter((id) => hand.some((c) => c.id === id));
    if (must.length) {
      const id = must[0];
      const card = hand.find((c) => c.id === id);
      if (st.opened[p] && !isJ(card)) { const mid = canAddAnywhere(st, card); if (mid != null && addToMeld(st, p, mid, [id]).ok) return 'add'; }
      const part = bestPartition(hand, st.opened[p] ? 'cards' : 'pts');
      const g = part.melds.find((ids) => ids.includes(id));
      const enough = st.opened[p] || st.ti.pts + part.pts >= OPEN_MIN;
      if (g && enough && layMeld(st, p, g).ok) return 'meld';
      if (st.opened[p] && isJ(card)) { for (const m of st.melds) if (addToMeld(st, p, m.id, [id]).ok) return 'add'; }
      const tookPile = st.ti.drew === 'pile';
      if (st.ti.snap) { restore(st, st.ti.snap); if (tookPile) st.ti.aiNoPile = true; else st.ti.aiNoSwap = true; return 'undo'; }
    }
    if (!st.opened[p]) {
      const part = bestPartition(hand, 'pts');
      if (part.melds.length && st.ti.pts + part.pts >= OPEN_MIN) {
        // ne rakjunk le mindent, ha nem lehet kimenni: a felbontás úgyis hagy lapot, vagy kimegyünk
        if (layMeld(st, p, part.melds[0]).ok) return 'meld';
      }
      if (st.ti.pts > 0 && !st.opened[p] && st.ti.snap) { restore(st, st.ti.snap); st.ti.aiNoPile = true; return 'undo'; }
    } else {
      const part = bestPartition(hand, 'cards');
      for (const g of part.melds) if (layMeld(st, p, g).ok) return 'meld';
      // joker kiváltása
      if (!st.ti.aiNoSwap) {
        for (const m of st.melds) {
          if (!m.cards.some(isJ)) continue;
          for (const c of hand) {
            if (isJ(c) || swapIndex(m, c) < 0) continue;
            const cl = cloneState(st); cl.ti.snap = null;
            if (!swapJoker(cl, p, m.id, c.id).ok) continue;
            const h2 = cl.hands[p];
            const pt = bestPartition(h2, 'cards');
            const jid = cl.lastAction.jid;
            if (pt.melds.some((ids) => ids.includes(jid))) { swapJoker(st, p, m.id, c.id); return 'swap'; }
          }
        }
      }
      // lapok az asztalra
      const nonJ = hand.filter((c) => !isJ(c));
      for (const c of nonJ) {
        const mid = canAddAnywhere(st, c);
        if (mid != null && addToMeld(st, p, mid, [c.id]).ok) return 'add';
      }
      if (nonJ.length <= 1) {
        for (const c of hand.filter(isJ)) for (const m of st.melds) if (addToMeld(st, p, m.id, [c.id]).ok) return 'add';
      }
    }
    if (st.phase !== 'play') return 'out';
    const id = aiDiscardChoice(st, p);
    if (discard(st, p, id).ok) return 'discard';
    for (const c of hand.slice()) if (discard(st, p, c.id).ok) return 'discard';
    if (st.ti.snap) { restore(st, st.ti.snap); st.ti.aiNoPile = true; st.ti.aiNoSwap = true; return 'undo'; }
    return null;
  }
  function aiWantsPile(st, p, top) {
    const hand = st.hands[p];
    if (st.opened[p]) {
      if (!isJ(top) && canAddAnywhere(st, top) != null) return true;
      const a = bestPartition(hand, 'cards');
      const b = bestPartition(hand.concat([top]), 'cards');
      return b.n > a.n && b.melds.some((ids) => ids.includes(top.id));
    }
    const b = bestPartition(hand.concat([top]), 'pts');
    return b.pts >= OPEN_MIN && b.melds.some((ids) => ids.includes(top.id));
  }

  /* ───── ellenőrzés ───── */
  function countCards(st) {
    const all = [].concat(st.stock, st.pile, ...st.hands, ...st.melds.map((m) => m.cards));
    return { n: all.length, unique: new Set(all.map((c) => c.id)).size };
  }
  function checkInvariants(st) {
    const errs = [];
    const cc = countCards(st);
    if (cc.n !== 108 || cc.unique !== 108) errs.push('lapszám ' + cc.n + '/' + cc.unique);
    for (const m of st.melds) {
      const nat = m.cards.filter((c) => !isJ(c));
      const nJ = m.cards.length - nat.length;
      if (m.type === 'set') { if (!analyzeSet(nat, nJ)) errs.push('hibás csoport ' + m.cards.map(label).join(' ')); }
      else {
        if (m.cards.length < 3 || nJ > nat.length) errs.push('hibás sor');
        for (let i = 1; i < m.cards.length; i++) if (m.cards[i].v !== m.cards[i - 1].v + 1) errs.push('sor-pozíció ' + m.cards.map((c) => label(c) + ':' + c.v).join(' '));
        for (const c of nat) if (c.s !== m.s || !(c.v === c.r || (c.r === 1 && (c.v === 1 || c.v === 14)))) errs.push('sor-lap ' + label(c) + ':' + c.v);
        if (m.cards[m.cards.length - 1].v > 14 || m.cards[0].v < 1) errs.push('sor-határ');
      }
    }
    return errs;
  }
  function simulate(n, opts) {
    opts = opts || {};
    const rng = mulberry(opts.seed || 4242);
    const realRandom = Math.random;
    Math.random = rng;
    const res = { games: 0, rounds: 0, errors: [], deadlocks: 0, wins: [0, 0, 0, 0], ties: 0, maxSteps: 0, stockEnds: 0, fromHand: 0, scoreMismatch: 0, swaps: 0, takes: 0, avgRoundsPerGame: 0 };
    try {
      for (let g = 0; g < n; g++) {
        const st = newGame({ players: opts.players || 2 + (g % 3), limit: opts.limit || 500, rng });
        let steps = 0;
        while (st.phase !== 'gameEnd') {
          if (st.phase === 'roundEnd') {
            res.rounds++;
            if (st.summary.winner == null) res.stockEnds++;
            if (st.summary.fromHand) res.fromHand++;
            startRound(st, rng);
            continue;
          }
          const r = aiStep(st);
          steps++;
          if (r === 'swap') res.swaps++;
          if (r === 'take') res.takes++;
          if (r === null) { res.errors.push('aiStep null g' + g); break; }
          const errs = checkInvariants(st);
          if (errs.length) { res.errors.push('g' + g + ' s' + steps + ': ' + errs.join(', ')); break; }
          if (steps > 50000) { res.deadlocks++; break; }
        }
        if (st.phase === 'gameEnd') {
          res.rounds++;
          const sum = st.history.reduce((a, h) => a.map((x, i) => x + h[i]), new Array(st.nP).fill(0));
          if (sum.some((x, i) => x !== st.scores[i])) res.scoreMismatch++;
          if (st.winner === -1) res.ties++; else res.wins[st.winner]++;
        }
        res.maxSteps = Math.max(res.maxSteps, steps);
        res.games++;
      }
    } finally { Math.random = realRandom; }
    res.avgRoundsPerGame = res.rounds / res.games;
    return res;
  }

  const api = {
    OPEN_MIN, JOKER_PEN, isJ, penalty, posVal, setVal, sortBySuit, sortByRank, newGame, startRound, drawStock, takeDiscard, layMeld,
    addToMeld, swapJoker, discard, undo, aiStep, buildMeld, meldError, extendMeld, swapIndex, meldPoints, bestPartition, canAddAnywhere,
    checkInvariants, countCards, simulate, mulberry, label, pileTop,
  };
  root.RomiEngine = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
