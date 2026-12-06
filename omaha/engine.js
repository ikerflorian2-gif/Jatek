/* Omaha póker – játékmotor: lapok, kézkiértékelés, licitkörök, kasszák, gépi játékosok.
   Böngészőben: window.OmahaEngine, Node-ban: module.exports. Nincs DOM-függés. */
(function (root) {
  'use strict';

  // ---------- Lapok ----------
  // Lapkód: rang*4 + szín. Rang 0..12 = 2..A, szín 0..3 = pikk, kőr, káró, treff.
  const RANKS = '23456789TJQKA';
  const SUIT_CH = 'shdc';
  const RANK_LABEL = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];

  function cardStr(c) { return RANKS[c >> 2] + SUIT_CH[c & 3]; }
  function parseCard(s) {
    s = String(s).trim();
    let r = s.slice(0, -1).toUpperCase();
    const su = s.slice(-1).toLowerCase();
    if (r === '10') r = 'T';
    const ri = RANKS.indexOf(r), si = SUIT_CH.indexOf(su);
    if (r.length !== 1 || ri < 0 || si < 0) throw new Error('Hibás lap: ' + s);
    return ri * 4 + si;
  }
  function parseCards(str) { return String(str).trim().split(/\s+/).filter(Boolean).map(parseCard); }

  // ---------- Véletlen ----------
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const now = (typeof performance !== 'undefined' && performance.now) ? () => performance.now() : () => Date.now();

  // ---------- 5 lapos kiértékelő ----------
  // Pontszám: kategória << 20 | rangok 4 bitenként (csoportok, majd kickerek csökkenő sorrendben).
  // Kategória: 0 magas lap, 1 pár, 2 két pár, 3 drill, 4 sor, 5 flush, 6 full, 7 póker, 8 színsor.
  const CNT = new Int8Array(13);
  function eval5(a, b, c, d, e) {
    const ra = a >> 2, rb = b >> 2, rc = c >> 2, rd = d >> 2, re = e >> 2;
    const s = a & 3;
    const flush = (b & 3) === s && (c & 3) === s && (d & 3) === s && (e & 3) === s;
    const mask = (1 << ra) | (1 << rb) | (1 << rc) | (1 << rd) | (1 << re);
    let m = mask, distinct = 0;
    while (m) { m &= m - 1; distinct++; }
    if (distinct === 5) {
      let high = -1;
      const low = 31 - Math.clz32(mask & -mask);
      if ((mask >> low) === 31) high = low + 4;
      else if (mask === 0x100F) high = 3; // A-2-3-4-5 ("kerék"), az 5 a legmagasabb
      if (high >= 0) return ((flush ? 8 : 4) << 20) | high;
      let k = 0;
      for (let r = 12; r >= 0; r--) if (mask & (1 << r)) k = (k << 4) | r;
      return ((flush ? 5 : 0) << 20) | k;
    }
    CNT[ra]++; CNT[rb]++; CNT[rc]++; CNT[rd]++; CNT[re]++;
    let quad = -1, trip = -1, p1 = -1, p2 = -1, kick = 0;
    for (let r = 12; r >= 0; r--) {
      const n = CNT[r];
      if (!n) continue;
      CNT[r] = 0;
      if (n === 4) quad = r;
      else if (n === 3) trip = r;
      else if (n === 2) { if (p1 < 0) p1 = r; else p2 = r; }
      else kick = (kick << 4) | r;
    }
    if (quad >= 0) return (7 << 20) | (quad << 4) | kick;
    if (trip >= 0 && p1 >= 0) return (6 << 20) | (trip << 4) | p1;
    if (trip >= 0) return (3 << 20) | (trip << 8) | kick;
    if (p2 >= 0) return (2 << 20) | (p1 << 8) | (p2 << 4) | kick;
    return (1 << 20) | (p1 << 12) | kick;
  }

  function combos(n, k) {
    const out = [], cur = [];
    (function rec(start) {
      if (cur.length === k) { out.push(cur.slice()); return; }
      for (let i = start; i < n; i++) { cur.push(i); rec(i + 1); cur.pop(); }
    })(0);
    return out;
  }
  const PAIRS = { 2: combos(2, 2), 4: combos(4, 2) };
  const TRIPLES = { 3: combos(3, 3), 4: combos(4, 3), 5: combos(5, 3) };
  const FIVES = { 5: combos(5, 5), 6: combos(6, 5), 7: combos(7, 5) };
  const OP = PAIRS[4], T5 = TRIPLES[5], H7 = FIVES[7];

  const CAT_NAMES = ['Magas lap', 'Pár', 'Két pár', 'Drill', 'Sor', 'Flush', 'Full', 'Póker', 'Színsor'];
  function category(score) { return score >> 20; }
  function handName(score) {
    const cat = score >> 20;
    if (cat === 8 && (score & 15) === 12) return 'Royal flush';
    return CAT_NAMES[cat];
  }
  const RANK_PLURAL = ['kettesek', 'hármasok', 'négyesek', 'ötösök', 'hatosok', 'hetesek', 'nyolcasok', 'kilencesek', 'tízesek', 'bubik', 'dámák', 'királyok', 'ászok'];
  const RANK_HIGH = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'bubi', 'dáma', 'király', 'ász'];
  function handDetail(score) {
    const cat = score >> 20;
    const r1 = (score >> 16) & 15;
    switch (cat) {
      case 0: return RANK_HIGH[r1] + ' a legmagasabb';
      case 1: return RANK_PLURAL[(score >> 12) & 15];
      case 2: return RANK_PLURAL[(score >> 8) & 15] + ' és ' + RANK_PLURAL[(score >> 4) & 15];
      case 3: return RANK_PLURAL[(score >> 8) & 15];
      case 4: case 8: return ((score & 15) === 12 && cat === 8) ? '' : RANK_HIGH[score & 15] + '-ig';
      case 5: return RANK_HIGH[r1] + ' a legmagasabb';
      case 6: return RANK_PLURAL[(score >> 4) & 15] + ' + ' + RANK_PLURAL[score & 15];
      case 7: return RANK_PLURAL[(score >> 4) & 15];
    }
    return '';
  }

  // Omaha: PONTOSAN 2 kézben tartott + 3 közös lap (4 lapnál 6×10 = 60 kombináció).
  function bestOmaha(hole, board) {
    if (board.length < 3) return null;
    const pairs = PAIRS[hole.length] || combos(hole.length, 2);
    const tris = TRIPLES[board.length];
    let best = -1, bi = null;
    for (const pr of pairs) {
      const x = hole[pr[0]], y = hole[pr[1]];
      for (const t of tris) {
        const s = eval5(x, y, board[t[0]], board[t[1]], board[t[2]]);
        if (s > best) { best = s; bi = [x, y, board[t[0]], board[t[1]], board[t[2]]]; }
      }
    }
    return { score: best, cards: bi, hole: bi.slice(0, 2), board: bi.slice(2) };
  }
  // Hold'em: a 7 lapból a legjobb 5 (bármennyi kézben tartott lap használható).
  function bestHoldem(hole, board) {
    const all = hole.concat(board);
    if (all.length < 5) return null;
    let best = -1, bi = null;
    for (const f of FIVES[all.length]) {
      const s = eval5(all[f[0]], all[f[1]], all[f[2]], all[f[3]], all[f[4]]);
      if (s > best) { best = s; bi = f.map(i => all[i]); }
    }
    return { score: best, cards: bi, hole: bi.filter(c => hole.includes(c)), board: bi.filter(c => board.includes(c)) };
  }
  function bestHand(variant, hole, board) { return variant === 'plo' ? bestOmaha(hole, board) : bestHoldem(hole, board); }

  // Gyors változatok Monte-Carlóhoz (5 lapos asztal).
  function fastOmaha(h, b) {
    let best = -1;
    for (let i = 0; i < 6; i++) {
      const x = h[OP[i][0]], y = h[OP[i][1]];
      for (let j = 0; j < 10; j++) {
        const t = T5[j];
        const s = eval5(x, y, b[t[0]], b[t[1]], b[t[2]]);
        if (s > best) best = s;
      }
    }
    return best;
  }
  const H7BUF = new Int32Array(7);
  function fastHoldem(h, b) {
    const a = H7BUF;
    a[0] = h[0]; a[1] = h[1]; a[2] = b[0]; a[3] = b[1]; a[4] = b[2]; a[5] = b[3]; a[6] = b[4];
    let best = -1;
    for (let i = 0; i < 21; i++) {
      const f = H7[i];
      const s = eval5(a[f[0]], a[f[1]], a[f[2]], a[f[3]], a[f[4]]);
      if (s > best) best = s;
    }
    return best;
  }

  // Monte-Carlo esély véletlen ellenfélkezek ellen (döntetlen = részarány).
  function equity(variant, hole, board, nOpp, iters, rng, budgetMs) {
    const holeN = variant === 'plo' ? 4 : 2;
    const evalF = variant === 'plo' ? fastOmaha : fastHoldem;
    const used = new Uint8Array(52);
    for (const c of hole) used[c] = 1;
    for (const c of board) used[c] = 1;
    const deck = [];
    for (let c = 0; c < 52; c++) if (!used[c]) deck.push(c);
    const D = deck.length;
    const need = (5 - board.length) + nOpp * holeN;
    if (need > D) return 1 / (nOpp + 1);
    const bd = new Int32Array(5);
    for (let i = 0; i < board.length; i++) bd[i] = board[i];
    const oh = new Int32Array(holeN);
    const hh = new Int32Array(hole);
    let score = 0, n = 0;
    const t0 = budgetMs ? now() : 0;
    for (let it = 0; it < iters; it++) {
      for (let i = 0; i < need; i++) {
        const j = i + Math.floor(rng() * (D - i));
        const tmp = deck[i]; deck[i] = deck[j]; deck[j] = tmp;
      }
      let k = 0;
      for (let i = board.length; i < 5; i++) bd[i] = deck[k++];
      const hs = evalF(hh, bd);
      let ties = 0, lost = false;
      for (let o = 0; o < nOpp; o++) {
        for (let h = 0; h < holeN; h++) oh[h] = deck[k++];
        const os = evalF(oh, bd);
        if (os > hs) { lost = true; break; }
        if (os === hs) ties++;
      }
      if (!lost) score += 1 / (ties + 1);
      n++;
      if (budgetMs && (it & 7) === 7 && now() - t0 > budgetMs) break;
    }
    return n ? score / n : 1 / (nOpp + 1);
  }

  // ---------- Játék ----------
  const BLIND_LEVELS = [[5, 10], [10, 20], [15, 30], [25, 50], [50, 100], [75, 150], [100, 200], [150, 300], [200, 400], [300, 600], [500, 1000], [1000, 2000]];
  const PERSONAS = [
    { key: 'szikla', label: 'Szikla', desc: 'szoros, passzív', tight: 0.85, aggr: 0.2, bluff: 0.03 },
    { key: 'capa', label: 'Cápa', desc: 'szoros, agresszív', tight: 0.72, aggr: 0.8, bluff: 0.1 },
    { key: 'kaloz', label: 'Kalóz', desc: 'laza, agresszív', tight: 0.25, aggr: 0.78, bluff: 0.2 },
    { key: 'horgasz', label: 'Horgász', desc: 'laza, passzív', tight: 0.18, aggr: 0.18, bluff: 0.04 },
    { key: 'roka', label: 'Róka', desc: 'kiegyensúlyozott, trükkös', tight: 0.55, aggr: 0.55, bluff: 0.15 }
  ];
  const AI_NAMES = ['Bence', 'Réka', 'Gábor', 'Zsófi', 'Tamás'];

  function newGame(opts) {
    opts = opts || {};
    const numOpp = Math.max(1, Math.min(5, opts.numOpp || 4));
    const start = opts.startChips || 1000;
    const rng = opts.rng || Math.random;
    const order = [0, 1, 2, 3, 4];
    // A személyiségek keverése, hogy minden játszmában más üljön más helyen.
    for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); const t = order[i]; order[i] = order[j]; order[j] = t; }
    const players = [{ id: 0, name: opts.humanName || 'Te', human: true, chips: start, pers: opts.humanPers || null }];
    for (let i = 0; i < numOpp; i++) {
      const pi = order[i];
      players.push({ id: i + 1, name: AI_NAMES[pi], human: false, chips: start, pers: PERSONAS[pi] });
    }
    for (const p of players) resetPlayer(p);
    return {
      variant: opts.variant === 'nlhe' ? 'nlhe' : 'plo',
      players, dealer: -1, handNo: 0,
      blindEvery: opts.blindEvery || 0, blindBase: Math.max(0, Math.min(BLIND_LEVELS.length - 1, opts.blindBase || 0)), online: !!opts.online,
      sb: BLIND_LEVELS[opts.blindBase || 0][0], bb: BLIND_LEVELS[opts.blindBase || 0][1], level: opts.blindBase || 0,
      phase: 'idle', street: 0, board: [], deck: [],
      currentBet: 0, lastRaise: 0, toAct: -1,
      log: [], result: null, totalChips: start * players.length
    };
  }
  function resetPlayer(p) {
    p.hole = []; p.bet = 0; p.committed = 0; p.folded = false; p.allIn = false;
    p.acted = false; p.actedLevel = 0; p.lastAction = ''; p.raises = 0;
    p.out = p.chips <= 0;
  }
  function inHand(p) { return !p.out && !p.folded; }
  function canAct(p) { return !p.out && !p.folded && !p.allIn; }
  function nextIdx(g, i, pred) {
    const n = g.players.length;
    for (let k = 1; k <= n; k++) {
      const j = (i + k + n) % n;
      if (pred(g.players[j])) return j;
    }
    return -1;
  }
  function activeCount(g) { return g.players.filter(p => p.chips > 0).length; }
  function isGameOver(g) {
    if (g.phase === 'bet' || g.phase === 'deal') return false; // csak leosztások között értelmezett
    if (g.online) return activeCount(g) <= 1; // online: a házigazda maga dönti el a többit
    return g.players[0].chips <= 0 || activeCount(g) <= 1;
  }
  function potTotal(g) { let s = 0; for (const p of g.players) s += p.committed; return s; }

  function addLog(g, text, pid) { g.log.push({ street: g.street, text, pid: pid === undefined ? -1 : pid }); }

  function positions(g) {
    const n = g.players.filter(p => !p.out).length;
    const sbIdx = n === 2 ? g.dealer : nextIdx(g, g.dealer, p => !p.out);
    const bbIdx = nextIdx(g, sbIdx, p => !p.out);
    return { sbIdx, bbIdx };
  }

  function startHand(g, rng) {
    rng = rng || Math.random;
    if (isGameOver(g)) throw new Error('A játszmának vége');
    g.handNo++;
    g.level = Math.min((g.blindBase || 0) + (g.blindEvery ? Math.floor((g.handNo - 1) / g.blindEvery) : 0), BLIND_LEVELS.length - 1);
    g.sb = BLIND_LEVELS[g.level][0]; g.bb = BLIND_LEVELS[g.level][1];
    for (const p of g.players) resetPlayer(p);
    g.dealer = g.dealer < 0 ? nextIdx(g, Math.floor(rng() * g.players.length) - 1, p => !p.out) : nextIdx(g, g.dealer, p => !p.out);
    g.board = []; g.street = 0; g.result = null; g.log = [];
    const deck = [];
    for (let c = 0; c < 52; c++) deck.push(c);
    for (let i = 51; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); const t = deck[i]; deck[i] = deck[j]; deck[j] = t; }
    g.deck = deck;
    const holeN = g.variant === 'plo' ? 4 : 2;
    for (let r = 0; r < holeN; r++) {
      let i = g.dealer;
      for (let k = 0; k < g.players.length; k++) {
        i = nextIdx(g, i, p => !p.out);
        if (g.players[i].hole.length > r) break;
        g.players[i].hole.push(g.deck.pop());
      }
    }
    const { sbIdx, bbIdx } = positions(g);
    g.sbIdx = sbIdx; g.bbIdx = bbIdx;
    addLog(g, '#' + g.handNo + ' leosztás · vakok ' + g.sb + '/' + g.bb + ' · osztó: ' + g.players[g.dealer].name);
    post(g, sbIdx, g.sb, 'kis vak');
    post(g, bbIdx, g.bb, 'nagy vak');
    g.currentBet = g.bb;
    g.lastRaise = g.bb;
    g.phase = 'bet';
    g.toAct = findNext(g, bbIdx);
    if (g.toAct < 0) endStreet(g);
    return g;
  }
  function post(g, idx, amt, label) {
    const p = g.players[idx];
    const a = Math.min(amt, p.chips);
    p.chips -= a; p.bet += a; p.committed += a;
    if (p.chips === 0) p.allIn = true;
    p.lastAction = (label === 'kis vak' ? 'KV ' : 'NV ') + a;
    addLog(g, p.name + ': ' + label + ' ' + a + (p.allIn ? ' (all-in)' : ''), idx);
  }

  function othersCanAct(g, p) {
    for (const q of g.players) if (q !== p && canAct(q)) return true;
    return false;
  }
  function needsAction(g, p) {
    if (!canAct(p)) return false;
    if (p.bet < g.currentBet) return true;
    return !p.acted && othersCanAct(g, p);
  }
  function findNext(g, fromIdx) { return nextIdx(g, fromIdx, p => needsAction(g, p)); }

  // A soron következő játékos lehetőségei.
  function legal(g) {
    if (g.phase !== 'bet') return null;
    const p = g.players[g.toAct];
    const toCall = Math.max(0, Math.min(g.currentBet - p.bet, p.chips));
    const stackTo = p.bet + p.chips;
    const pot = potTotal(g);
    const potAfterCall = pot + toCall;
    const reopened = !p.acted || (g.currentBet - p.actedLevel) >= g.lastRaise;
    const canRaise = stackTo > g.currentBet && othersCanAct(g, p) && reopened;
    let minTo = 0, maxTo = 0;
    if (canRaise) {
      minTo = Math.min(g.currentBet + g.lastRaise, stackTo);
      maxTo = g.variant === 'plo' ? Math.min(stackTo, g.currentBet + potAfterCall) : stackTo;
      if (maxTo < minTo) maxTo = minTo;
    }
    return {
      pid: g.toAct, toCall, canCheck: toCall === 0, callAllIn: toCall > 0 && toCall >= p.chips,
      canRaise, minTo, maxTo, isBet: g.currentBet === 0, pot, potAfterCall, stackTo,
      potLimitTo: g.currentBet + potAfterCall, currentBet: g.currentBet
    };
  }

  function act(g, type, amount) {
    if (g.phase !== 'bet') throw new Error('Most nincs licitálás');
    const idx = g.toAct, p = g.players[idx], L = legal(g);
    let text;
    if (type === 'allin') {
      if (L.canRaise && L.maxTo === L.stackTo) { type = 'raise'; amount = L.stackTo; }
      else if (L.toCall > 0 && L.callAllIn) type = 'call';
      else throw new Error('All-in most nem megengedett');
    }
    switch (type) {
      case 'fold':
        p.folded = true; p.lastAction = 'Dobott'; text = 'dob';
        break;
      case 'check':
        if (!L.canCheck) throw new Error('Passz nem lehetséges');
        p.lastAction = 'Passz'; text = 'passzol';
        break;
      case 'call': {
        if (L.toCall <= 0) throw new Error('Nincs mit megadni');
        const a = L.toCall;
        p.chips -= a; p.bet += a; p.committed += a;
        if (p.chips === 0) p.allIn = true;
        p.lastAction = p.allIn ? 'All-in ' + p.bet : 'Megad ' + a;
        text = 'megad ' + a + (p.allIn ? ' (all-in)' : '');
        break;
      }
      case 'raise': {
        if (!L.canRaise) throw new Error('Emelés nem lehetséges');
        amount = Math.round(Number(amount));
        if (!(amount >= L.minTo && amount <= L.maxTo)) throw new Error('Érvénytelen összeg: ' + amount + ' (' + L.minTo + '–' + L.maxTo + ')');
        const add = amount - p.bet;
        const isBet = g.currentBet === 0;
        const raiseSize = amount - g.currentBet;
        if (raiseSize >= g.lastRaise) g.lastRaise = raiseSize; // teljes emelés: újranyitja a licitet
        g.currentBet = amount;
        p.chips -= add; p.bet = amount; p.committed += add;
        if (p.chips === 0) p.allIn = true;
        p.raises++;
        p.lastAction = p.allIn ? 'All-in ' + amount : (isBet ? 'Tét ' + amount : 'Emel ' + amount);
        text = (isBet ? 'tét ' : 'emel ') + amount + (p.allIn ? ' (all-in)' : '');
        break;
      }
      default: throw new Error('Ismeretlen lépés: ' + type);
    }
    p.acted = true; p.actedLevel = g.currentBet;
    addLog(g, p.name + ' ' + text, idx);
    if (g.players.filter(inHand).length === 1) { finishByFold(g); return g; }
    const nx = findNext(g, idx);
    if (nx >= 0) g.toAct = nx; else endStreet(g);
    return g;
  }

  // Megadatlan tét visszajár: amennyivel valaki (akár már dobott játékos, pl. kis vak egy rövid all-in
  // nagy vak ellen) többet tett be, mint bárki más, azt senki sem adta meg, így visszakapja.
  function refundUncalled(g) {
    let top = null, topC = -1, second = 0;
    for (const p of g.players) {
      if (p.committed > topC) { second = Math.max(second, topC); topC = p.committed; top = p; }
      else second = Math.max(second, p.committed);
    }
    if (top && topC > second) {
      const r = Math.min(topC - second, top.bet);
      if (r <= 0) return 0;
      top.bet -= r; top.committed -= r; top.chips += r;
      if (top.chips > 0) top.allIn = false;
      addLog(g, top.name + ' visszakap ' + r + ' (megadatlan tét)', top.id);
      return r;
    }
    return 0;
  }

  function endStreet(g) {
    refundUncalled(g);
    for (const p of g.players) p.bet = 0;
    g.toAct = -1;
    g.phase = 'deal';
  }

  // Következő utca osztása vagy leszámolás. A felület ezt hívja egy kis szünettel.
  function advance(g) {
    if (g.phase !== 'deal') throw new Error('Most nincs osztás');
    if (g.street >= 3) { showdown(g); return g; }
    g.street++;
    g.deck.pop(); // égetett lap
    const n = g.street === 1 ? 3 : 1;
    for (let i = 0; i < n; i++) g.board.push(g.deck.pop());
    addLog(g, ['', 'Flop', 'Turn', 'River'][g.street] + ': ' + g.board.map(cardStr).join(' '));
    g.currentBet = 0; g.lastRaise = g.bb;
    for (const p of g.players) {
      p.bet = 0; p.acted = false; p.actedLevel = 0; p.raises = 0;
      if (!p.folded && !p.allIn && !p.out) p.lastAction = '';
    }
    const nx = findNext(g, g.dealer);
    if (nx >= 0) { g.toAct = nx; g.phase = 'bet'; } else { g.toAct = -1; g.phase = 'deal'; }
    return g;
  }

  // Kasszák (fő- és mellékkasszák) a befizetésekből.
  // amounts[i]: i. játékos befizetése; caps: csak ezeknél a szinteknél lesz vágás (all-in játékosok).
  function buildPots(players, amounts, capLevels) {
    const levels = Array.from(new Set(capLevels.filter(v => v > 0))).sort((a, b) => a - b);
    const maxAmt = Math.max(0, ...amounts);
    if (!levels.length || levels[levels.length - 1] < maxAmt) levels.push(maxAmt);
    const pots = [];
    let prev = 0;
    for (const L of levels) {
      let amount = 0;
      const eligible = [];
      players.forEach((p, i) => {
        const a = amounts[i];
        amount += Math.min(a, L) - Math.min(a, prev);
        if (!p.folded && !p.out && a >= L && L > prev) eligible.push(i);
      });
      if (amount > 0) pots.push({ amount, eligible });
      prev = L;
    }
    // Azonos jogosulti körű szomszédos kasszák összevonása.
    const merged = [];
    for (const pt of pots) {
      const last = merged[merged.length - 1];
      if (last && last.eligible.join() === pt.eligible.join()) last.amount += pt.amount;
      else merged.push(pt);
    }
    return merged;
  }
  // Megjelenítéshez: már begyűjtött zsetonok kasszái (az utcán kint lévő tétek nélkül).
  function displayPots(g) {
    const amounts = g.players.map(p => p.committed - p.bet);
    const caps = g.players.filter(p => !p.folded && !p.out && p.allIn && p.bet === 0).map(p => p.committed);
    return buildPots(g.players, amounts, caps);
  }
  function showdownPots(g) {
    const amounts = g.players.map(p => p.committed);
    const caps = g.players.filter(p => !p.folded && !p.out).map(p => p.committed);
    return buildPots(g.players, amounts, caps);
  }

  // Osztatlan zseton: a gombtól balra (az óramutató irányában) első nyertes kapja.
  function orderFromDealer(g, ids) {
    const n = g.players.length;
    return ids.slice().sort((a, b) => ((a - g.dealer - 1 + n) % n) - ((b - g.dealer - 1 + n) % n));
  }

  function finishByFold(g) {
    // Az utca megadatlan tétje visszajár, a többi a megmaradt játékosé.
    refundUncalled(g);
    const w = g.players.find(inHand);
    const total = potTotal(g);
    w.chips += total;
    const payouts = {}; payouts[w.id] = total;
    g.result = {
      byFold: true, payouts, hands: {}, shown: [],
      pots: [{ amount: total, winners: [w.id], name: '', eligible: [w.id] }],
      net: netOf(g, payouts)
    };
    addLog(g, w.name + ' nyeri a kasszát: ' + total + ' (mindenki dobott)', w.id);
    clearBets(g);
    g.phase = 'done'; g.toAct = -1;
  }
  function netOf(g, payouts) {
    const net = {};
    for (const p of g.players) if (p.committed > 0 || payouts[p.id]) net[p.id] = (payouts[p.id] || 0) - p.committed;
    return net;
  }
  function clearBets(g) { for (const p of g.players) p.bet = 0; }

  function showdown(g) {
    while (g.board.length < 5) g.board.push(g.deck.pop());
    const hands = {};
    for (const p of g.players) if (inHand(p)) hands[p.id] = bestHand(g.variant, p.hole, g.board);
    const pots = showdownPots(g);
    const payouts = {};
    const resPots = [];
    for (const pt of pots) {
      if (pt.eligible.length === 0) {
        // A megadatlan tétek visszajárnak (refundUncalled), így ez nem fordulhat elő.
        throw new Error('Kassza jogosult nélkül');
      }
      let best = -1;
      for (const id of pt.eligible) best = Math.max(best, hands[id].score);
      const winners = orderFromDealer(g, pt.eligible.filter(id => hands[id].score === best));
      const share = Math.floor(pt.amount / winners.length);
      let rem = pt.amount - share * winners.length;
      for (const id of winners) {
        const amt = share + (rem > 0 ? 1 : 0);
        if (rem > 0) rem--;
        payouts[id] = (payouts[id] || 0) + amt;
        g.players[id].chips += amt;
      }
      resPots.push({ amount: pt.amount, winners, eligible: pt.eligible, name: handName(best), score: best, uncontested: pt.eligible.length === 1 });
    }
    const contested = g.players.filter(inHand).length > 1;
    const shown = g.players.filter(inHand).map(p => p.id);
    g.result = { byFold: false, payouts, hands, pots: resPots, shown, net: netOf(g, payouts), contested };
    resPots.forEach((pt, i) => {
      const label = resPots.length > 1 ? (i === 0 ? 'Főkassza' : i + '. mellékkassza') : 'Kassza';
      addLog(g, label + ' (' + pt.amount + '): ' + pt.winners.map(id => g.players[id].name).join(', ') + ' – ' + pt.name);
    });
    clearBets(g);
    g.phase = 'done'; g.toAct = -1;
  }

  // ---------- Gépi játékos ----------
  function aiDecide(g, rng, opts) {
    rng = rng || Math.random;
    opts = opts || {};
    const iters = opts.iters || 300;
    const p = g.players[g.toAct];
    const L = legal(g);
    const pr = p.pers || PERSONAS[4];
    const nOpp = g.players.filter(q => q !== p && inHand(q)).length;
    const eq = equity(g.variant, p.hole, g.board, nOpp, iters, rng, opts.budget || 0);
    const base = 1 / (nOpp + 1);
    const toCall = L.toCall;
    const potOdds = toCall > 0 ? toCall / (L.pot + toCall) : 0;
    const loose = 1 - pr.tight;
    // Omahában a kezek esélyei közelebb vannak egymáshoz: kicsit felnagyítjuk az eltérést.
    const spread = g.variant === 'plo' ? 1.35 : 1;
    let adj = base + (eq - base) * spread + (loose - 0.5) * 0.07 + (rng() - 0.5) * 0.05;
    const rel = adj / base;
    p._eq = eq;
    const facingRaise = g.street === 0 && g.currentBet > g.bb;
    if (L.canRaise) {
      const strongT = (g.street === 0 ? 1.22 : 1.3) + pr.tight * 0.3 - pr.aggr * 0.35 + (p.raises >= 2 ? 0.7 : p.raises ? 0.25 : 0) + (facingRaise ? 0.25 : 0);
      const valueRaise = rel > strongT && rng() < 0.3 + pr.aggr * 0.65;
      const bluffP = pr.bluff * (nOpp <= 1 ? 1.4 : nOpp === 2 ? 0.8 : 0.3) * (g.street === 0 ? 0.35 : 1) * (p.raises ? 0.3 : 1);
      const bluff = rel < 0.95 && toCall <= L.pot * 0.5 && rng() < bluffP;
      if (valueRaise || bluff) {
        let frac = 0.45 + rng() * 0.35 + pr.aggr * 0.25;
        if (rel > 2.2) frac += 0.25;
        let to = g.currentBet + frac * L.potAfterCall;
        if (g.variant === 'nlhe' && rel > 2.6 && p.chips < L.pot * 1.2) to = L.maxTo;
        if (g.variant === 'plo' && rel > 2.2 && L.maxTo === L.stackTo && p.chips < L.pot) to = L.maxTo;
        to = Math.round(to / g.sb) * g.sb;
        to = Math.max(L.minTo, Math.min(L.maxTo, to));
        return { type: 'raise', amount: to };
      }
    }
    if (toCall === 0) return { type: 'check' };
    let need = potOdds * (0.85 + pr.tight * 0.5);
    need += (toCall / (p.chips + p.bet + 1)) * 0.12 * pr.tight;
    if (g.street === 0) {
      // Előzetes kézválogatás: a szoros játékos csak erősebb kézzel száll be.
      const enterT = 0.8 + pr.tight * 0.6 + (facingRaise ? 0.15 + 0.1 * Math.min(4, (g.currentBet / g.bb) / 3) : 0);
      const cheap = toCall <= g.bb / 2 && g.currentBet <= g.bb; // kis vak kiegészítése
      if (rel < enterT && !(cheap && rel > enterT - 0.25)) return { type: 'fold' };
    } else {
      // Tét ellen a véletlen kezek elleni esély túlbecsül: legalább átlagos kéz kell.
      need = Math.max(need, base * (0.75 + pr.tight * 0.55));
    }
    if (adj >= need) return { type: 'call' };
    return { type: 'fold' };
  }

  // ---------- Szimuláció (tesztekhez) ----------
  // Gép-gép játszmák gyorsítva; ellenőrzi a zsetonmegmaradást, a pot-limitet, a holtpontokat és a kasszaszétosztást.
  function simulate(opts) {
    opts = opts || {};
    const hands = opts.hands || 1000;
    const rng = mulberry32(opts.seed || 12345);
    const randomFrac = opts.randomFrac === undefined ? 0.35 : opts.randomFrac;
    const iters = opts.iters || 24;
    const stats = { hands: 0, games: 0, showdowns: 0, sidePotHands: 0, splitPots: 0, oddChips: 0, allIns: 0, raises: 0, potRaisesAtMax: 0, maxPLExcess: 0, errors: [], foldWins: 0, actions: 0, maxSteps: 0, busts: 0 };
    let g = null;
    const mkGame = () => {
      const variant = opts.variant || (rng() < 0.5 ? 'plo' : 'nlhe');
      const numOpp = opts.numOpp || (3 + Math.floor(rng() * 3));
      const gg = newGame({ variant, numOpp, rng, blindEvery: opts.blindEvery === undefined ? 1 + Math.floor(rng() * 12) : opts.blindEvery, humanPers: PERSONAS[Math.floor(rng() * 5)], startChips: opts.startChips || 1000 });
      stats.games++;
      return gg;
    };
    const err = (m) => { if (stats.errors.length < 30) stats.errors.push('#' + stats.hands + ' ' + m); };
    while (stats.hands < hands) {
      if (!g || isGameOver(g)) g = mkGame();
      const total = g.totalChips;
      startHand(g, rng);
      stats.hands++;
      let steps = 0;
      while (g.phase !== 'done') {
        if (++steps > 400) { err('holtpont'); break; }
        if (g.phase === 'deal') { advance(g); continue; }
        const L = legal(g);
        const p = g.players[g.toAct];
        // független pot-limit számítás
        const potNow = g.players.reduce((s, q) => s + q.committed, 0);
        const callAmt = Math.min(g.currentBet - p.bet, p.chips);
        const plLimit = g.currentBet + potNow + callAmt;
        let d;
        if (rng() < randomFrac) {
          const r = rng();
          if (r < 0.15) d = { type: 'fold' };
          else if (r < 0.5) d = { type: L.canCheck ? 'check' : 'call' };
          else if (L.canRaise) {
            const r2 = rng();
            const amt = r2 < 0.25 ? L.minTo : r2 < 0.5 ? L.maxTo : L.minTo + Math.floor(rng() * (L.maxTo - L.minTo + 1));
            d = { type: 'raise', amount: amt };
          } else d = { type: L.canCheck ? 'check' : 'call' };
          // érvénytelen összeg elutasításának ellenőrzése
          if (L.canRaise && rng() < 0.05) {
            let threw = false;
            try { const copy = JSON.parse(JSON.stringify(g)); act(copy, 'raise', L.maxTo + 1); } catch (e) { threw = true; }
            if (!threw) err('a limit feletti emelést elfogadta');
          }
        } else d = aiDecide(g, rng, { iters });
        if (d.type === 'raise') {
          stats.raises++;
          if (g.variant === 'plo') {
            const ex = d.amount - plLimit;
            if (ex > stats.maxPLExcess) stats.maxPLExcess = ex;
            if (ex > 0) err('pot-limit túllépés ' + d.amount + ' > ' + plLimit);
            if (d.amount === plLimit) stats.potRaisesAtMax++;
          }
        }
        try { act(g, d.type, d.amount); } catch (e) { err('act hiba: ' + e.message); act(g, L.canCheck ? 'check' : 'fold'); }
        stats.actions++;
        if (p.allIn) stats.allIns++;
        const sum = g.players.reduce((s, q) => s + q.chips + (g.phase === 'done' ? 0 : q.committed), 0);
        if (sum !== total) { err('zseton-eltérés licit közben: ' + sum + ' != ' + total); break; }
      }
      stats.maxSteps = Math.max(stats.maxSteps, steps);
      const r = g.result;
      if (r) {
        if (r.byFold) stats.foldWins++; else stats.showdowns++;
        if (r.pots.filter(pt => !pt.uncontested).length > 1) stats.sidePotHands++;
        for (const pt of r.pots) if (pt.winners.length > 1) { stats.splitPots++; if (pt.amount % pt.winners.length) stats.oddChips++; }
        if (opts.verify) { const v = opts.verify(g); if (v) err(v); }
      }
      const after = g.players.reduce((s, q) => s + q.chips, 0);
      if (after !== total) err('zseton-eltérés a leosztás végén: ' + after + ' != ' + total);
      if (g.players.some(q => q.chips < 0)) err('negatív zseton');
      stats.busts += g.players.filter(q => q.chips === 0 && !q.out).length;
    }
    return stats;
  }

  const API = {
    RANKS, SUIT_CH, RANK_LABEL, BLIND_LEVELS, PERSONAS,
    cardStr, parseCard, parseCards, mulberry32,
    eval5, bestOmaha, bestHoldem, bestHand, handName, handDetail, category, equity,
    newGame, startHand, legal, act, advance, aiDecide, isGameOver, potTotal,
    displayPots, showdownPots, buildPots, inHand, positions, simulate
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else root.OmahaEngine = API;
})(typeof self !== 'undefined' ? self : this);
