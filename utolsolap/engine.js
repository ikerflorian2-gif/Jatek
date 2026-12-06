// Utolsó lap — szabálymotor (UI nélkül). Böngészőben és node-ban is fut.
// Színek: r = piros, y = sárga, g = zöld, b = kék. Lapfajták (k):
//   n (szám 1–9), skip (Kimaradás), rev (Irányváltás), d2 (Húzz kettőt),
//   wild (Színválasztó), d4 (+4), swap (Pakli csere), rot (Körbe csere), col (Színlap).
'use strict';

(function (root) {
  const COLORS = ['r', 'y', 'g', 'b'];
  const COLOR_NAMES = { r: 'piros', y: 'sárga', g: 'zöld', b: 'kék' };

  function shuffle(a, rnd) {
    for (let i = a.length - 1; i > 0; i--) {
      const j = (rnd() * (i + 1)) | 0;
      const t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  function makeDeck(opts) {
    const d = [];
    let id = 0;
    for (const c of COLORS) {
      for (let n = 1; n <= 9; n++) for (let k = 0; k < 2; k++) d.push({ id: id++, c, k: 'n', n });
      for (const k of ['skip', 'rev', 'd2']) for (let i = 0; i < 2; i++) d.push({ id: id++, c, k });
      d.push({ id: id++, c, k: 'col' });
    }
    for (let i = 0; i < 4; i++) d.push({ id: id++, c: null, k: 'wild' });
    for (let i = 0; i < 4; i++) d.push({ id: id++, c: null, k: 'd4' });
    if (opts.swap) for (let i = 0; i < 2; i++) d.push({ id: id++, c: null, k: 'swap' });
    if (opts.rot) for (let i = 0; i < 2; i++) d.push({ id: id++, c: null, k: 'rot' });
    return d;
  }

  function cardPoints(c) {
    if (c.k === 'n') return c.n;
    if (c.k === 'col') return 30;
    if (c.c) return 20;
    if (c.k === 'swap' || c.k === 'rot') return 40;
    return 50;
  }

  function newMatch(opts, names) {
    const o = Object.assign({ nOpp: 2, target: 500, stack: true, swap: true, rot: true }, opts || {});
    const n = o.nOpp + 1;
    const players = [];
    for (let i = 0; i < n; i++) players.push({ name: (names && names[i]) || ('Játékos ' + (i + 1)), hand: [], score: 0, declared: false, human: i === 0 });
    return {
      opts: o, players, round: 0, dealer: (Math.random() * n) | 0, matchOver: false, matchWinner: -1,
      deck: [], discard: [], color: null, dir: 1, cur: 0, pending: 0, pendType: null,
      phase: 'play', drawn: null, vuln: -1, stall: 0, roundOver: true, last: null, total: 0, turnNo: 0,
      rnd: Math.random,
    };
  }

  function nextIdx(G, from, steps) {
    const n = G.players.length;
    return (((from + G.dir * (steps == null ? 1 : steps)) % n) + n) % n;
  }

  function top(G) { return G.discard[G.discard.length - 1]; }

  function newRound(G) {
    const n = G.players.length;
    G.round++;
    G.dealer = (G.dealer + 1) % n;
    G.deck = shuffle(makeDeck(G.opts), G.rnd);
    G.total = G.deck.length;
    G.discard = [];
    for (const p of G.players) { p.hand = []; p.declared = false; }
    for (let r = 0; r < 7; r++) for (const p of G.players) p.hand.push(G.deck.pop());
    // Kezdőlap: az első számlap a pakliból.
    let i = G.deck.length - 1;
    while (G.deck[i].k !== 'n') i--;
    const first = G.deck.splice(i, 1)[0];
    G.discard.push(first);
    G.color = first.c;
    G.dir = 1;
    G.cur = nextIdx(G, G.dealer, 1);
    G.pending = 0; G.pendType = null;
    G.phase = 'play'; G.drawn = null; G.vuln = -1; G.stall = 0;
    G.roundOver = false; G.last = null; G.turnNo = 0;
    return [{ t: 'deal' }];
  }

  function legal(G, pi, card) {
    if (G.roundOver || pi !== G.cur) return false;
    if (G.phase === 'drawn' && card !== G.drawn) return false;
    if (G.pending > 0) return !!(G.opts.stack && G.pendType === 'd2' && card.k === 'd2');
    if (!card.c) return true;
    if (card.c === G.color) return true;
    const t = top(G);
    if (card.k === 'n') return t.k === 'n' && t.n === card.n;
    return t.c !== null && t.k === card.k;
  }

  function legalCards(G, pi) { return G.players[pi].hand.filter((c) => legal(G, pi, c)); }

  function refill(G, ev) {
    if (G.deck.length || G.discard.length <= 1) return;
    const t = G.discard.pop();
    G.deck = shuffle(G.discard, G.rnd);
    G.discard = [t];
    ev.push({ t: 'reshuffle' });
  }

  function drawCards(G, pi, n, ev) {
    const got = [];
    for (let i = 0; i < n; i++) {
      refill(G, ev);
      if (!G.deck.length) break;
      got.push(G.deck.pop());
    }
    const p = G.players[pi];
    for (const c of got) p.hand.push(c);
    if (p.hand.length > 2) p.declared = false;
    ev.push({ t: 'draw', p: pi, n: got.length, cards: got });
    return got;
  }

  function advance(G, steps) {
    G.cur = nextIdx(G, G.cur, steps);
    G.phase = 'play'; G.drawn = null; G.turnNo++;
  }

  function checkStall(G, ev) {
    if (G.stall >= G.players.length * 2) {
      // Senki nem tud lapot tenni és húzni sem lehet: a legkevesebb pontot tartó nyer.
      let best = 0, bv = Infinity;
      G.players.forEach((p, i) => { const v = p.hand.reduce((s, c) => s + cardPoints(c), 0); if (v < bv) { bv = v; best = i; } });
      endRound(G, best, ev, true);
    }
  }

  function endRound(G, w, ev, blocked) {
    G.roundOver = true;
    let total = 0;
    const pts = G.players.map((p, i) => {
      if (i === w) return 0;
      const v = p.hand.reduce((s, c) => s + cardPoints(c), 0);
      total += v;
      return v;
    });
    G.players[w].score += total;
    G.last = { winner: w, pts, total, blocked: !!blocked };
    if (G.players[w].score >= G.opts.target) { G.matchOver = true; G.matchWinner = w; }
    ev.push({ t: 'roundEnd', p: w, total });
  }

  // ---- Akciók ----
  // extra: Színlapnál a vele együtt lerakott azonos színű lapok id-i, sorrendben (az utolsó kerül felülre).
  function play(G, pi, cardId, color, target, extra) {
    const ev = [];
    const p = G.players[pi];
    let card = p.hand.find((c) => c.id === cardId);
    if (!card || !legal(G, pi, card)) return null;
    const cards = [card];
    if (extra && extra.length) {
      if (card.k !== 'col') return null;
      const seen = new Set([card.id]);
      for (const id of extra) {
        const c = p.hand.find((x) => x.id === id);
        if (!c || seen.has(id) || c.c !== card.c) return null;
        seen.add(id);
        cards.push(c);
      }
    }
    const last = cards[cards.length - 1];
    if (!last.c && COLORS.indexOf(color) < 0) return null;
    G.vuln = -1;
    G.stall = 0;
    for (const c of cards) {
      p.hand.splice(p.hand.indexOf(c), 1);
      G.discard.push(c);
      ev.push({ t: 'play', p: pi, card: c, multi: cards.length > 1 });
    }
    const wasDeclared = p.declared;
    p.declared = false;
    G.color = last.c || color;
    if (!last.c) ev.push({ t: 'color', c: G.color });
    card = last; // a hatást mindig az utolsó lerakott lap adja

    if (p.hand.length === 0) {
      if (card.k === 'd2' || card.k === 'd4') {
        const add = card.k === 'd2' ? 2 : 4;
        const victim = nextIdx(G, pi, 1);
        drawCards(G, victim, G.pending + add, ev);
        G.pending = 0; G.pendType = null;
      }
      endRound(G, pi, ev);
      return ev;
    }
    if (p.hand.length === 1 && !wasDeclared) G.vuln = pi;
    if (p.hand.length === 1 && wasDeclared) ev.push({ t: 'safe', p: pi });

    const n = G.players.length;
    switch (card.k) {
      case 'n': case 'wild': case 'col': advance(G, 1); break;
      case 'skip': ev.push({ t: 'skip', p: nextIdx(G, pi, 1) }); advance(G, 2); break;
      case 'rev':
        G.dir = -G.dir;
        ev.push({ t: 'rev', dir: G.dir });
        if (n === 2) { ev.push({ t: 'skip', p: nextIdx(G, pi, 1) }); advance(G, 2); } else advance(G, 1);
        break;
      case 'd2': G.pending += 2; G.pendType = 'd2'; advance(G, 1); break;
      case 'd4': G.pending += 4; G.pendType = 'd4'; advance(G, 1); break;
      case 'swap': {
        let t = target;
        if (t == null || t === pi || t < 0 || t >= n) t = nextIdx(G, pi, 1);
        const tp = G.players[t];
        const tmp = p.hand; p.hand = tp.hand; tp.hand = tmp;
        p.declared = false; tp.declared = false;
        G.vuln = -1;
        ev.push({ t: 'swap', a: pi, b: t });
        advance(G, 1);
        break;
      }
      case 'rot': {
        const hands = G.players.map((x) => x.hand);
        for (let i = 0; i < n; i++) G.players[nextIdx(G, i, 1)].hand = hands[i];
        for (const x of G.players) x.declared = false;
        G.vuln = -1;
        ev.push({ t: 'rot', dir: G.dir });
        advance(G, 1);
        break;
      }
    }
    return ev;
  }

  function draw(G, pi) {
    if (G.roundOver || pi !== G.cur || G.phase !== 'play' || G.pending > 0) return null;
    const ev = [];
    G.vuln = -1;
    const got = drawCards(G, pi, 1, ev);
    if (!got.length) {
      G.stall++;
      ev.push({ t: 'pass', p: pi, empty: true });
      advance(G, 1);
      checkStall(G, ev);
      return ev;
    }
    G.stall = 0;
    if (legal(G, pi, got[0])) {
      G.phase = 'drawn'; G.drawn = got[0];
    } else {
      ev.push({ t: 'pass', p: pi });
      advance(G, 1);
    }
    return ev;
  }

  function pass(G, pi) {
    if (G.roundOver || pi !== G.cur || G.phase !== 'drawn') return null;
    advance(G, 1);
    return [{ t: 'pass', p: pi }];
  }

  function takePenalty(G, pi) {
    if (G.roundOver || pi !== G.cur || G.pending <= 0) return null;
    const ev = [];
    G.vuln = -1;
    const n = G.pending;
    const got = drawCards(G, pi, n, ev);
    if (got.length) G.stall = 0; else G.stall++;
    G.pending = 0; G.pendType = null;
    ev.push({ t: 'skip', p: pi, penalty: n });
    advance(G, 1);
    checkStall(G, ev);
    return ev;
  }

  function canDeclare(G, pi) {
    if (G.roundOver) return false;
    const p = G.players[pi];
    if (G.vuln === pi) return true;
    return G.cur === pi && p.hand.length >= 2 && !p.declared;
  }

  function declare(G, pi) {
    if (!canDeclare(G, pi)) return null;
    if (G.vuln === pi) G.vuln = -1;
    else G.players[pi].declared = true;
    return [{ t: 'declare', p: pi }];
  }

  function catchPlayer(G, by, victim) {
    if (G.roundOver || G.vuln !== victim || by === victim) return null;
    const ev = [{ t: 'caught', p: victim, by }];
    G.vuln = -1;
    drawCards(G, victim, 2, ev);
    return ev;
  }

  // ---- Gépi stratégia ----
  function colorCounts(hand, except) {
    const cnt = { r: 0, y: 0, g: 0, b: 0 };
    for (const c of hand) if (c !== except && c.c) cnt[c.c] += 1 + (c.k !== 'n' ? 0.3 : c.n / 30);
    return cnt;
  }

  function bestColor(G, hand, except) {
    const cnt = colorCounts(hand, except);
    let best = null, bv = -1;
    for (const c of COLORS) { const v = cnt[c] + G.rnd() * 0.01; if (v > bv) { bv = v; best = c; } }
    return best;
  }

  function threat(G, pi) {
    // Mennyire veszélyes egy játékos: kevés lap + magas pontszám.
    const p = G.players[pi];
    return (8 - Math.min(8, p.hand.length)) * 2 + p.score / Math.max(1, G.opts.target) * 6;
  }

  function leaderOf(G, me) {
    let best = -1, bv = -Infinity;
    G.players.forEach((p, i) => { if (i !== me) { const v = threat(G, i); if (v > bv) { bv = v; best = i; } } });
    return best;
  }

  function aiChoose(G, pi) {
    const p = G.players[pi];
    if (G.pending > 0) {
      const st = legalCards(G, pi);
      if (st.length) return { type: 'play', card: st[0], color: null };
      return { type: 'penalty' };
    }
    const legalC = legalCards(G, pi);
    if (G.phase === 'drawn') {
      if (!legalC.length) return { type: 'pass' };
      const c = legalC[0];
      if (!c.c && p.hand.length > 4 && c.k !== 'd4') return { type: 'pass' }; // a színválasztót megtartja későbbre
      return { type: 'play', card: c, color: c.c ? null : bestColor(G, p.hand, c), target: swapTarget(G, pi), extra: c.k === 'col' ? colExtras(G, pi, c) : null };
    }
    if (!legalC.length) return { type: 'draw' };

    const n = G.players.length;
    const nxt = nextIdx(G, pi, 1);
    const prv = nextIdx(G, pi, -1);
    const leader = leaderOf(G, pi);
    const nxtCards = G.players[nxt].hand.length;
    const nxtDanger = nxtCards <= 2 || (nxt === leader && nxtCards <= 4);
    const cnt = colorCounts(p.hand, null);
    const left = p.hand.length - 1;
    let best = null, bv = -Infinity;
    for (const c of legalC) {
      let v = 0;
      if (c.c) {
        v += 10;
        v += (cnt[c.c] - 1) * 1.6;              // olyan színt hagy, amiből sok van nála
        if (c.k === 'n') v += c.n * 0.25;        // nagy számokat előbb szór el
        else if (c.k === 'd2') v += nxtDanger ? 14 : (nxt === leader ? 5 : 1.5);
        else if (c.k === 'skip') v += nxtDanger ? 10 : (nxt === leader ? 4 : 1);
        else if (c.k === 'rev') {
          if (n === 2) v += nxtDanger ? 10 : 1;
          else {
            const pc = G.players[prv].hand.length;
            v += (nxtCards < pc ? 6 : pc <= 2 ? -10 : 0) + (nxtDanger && pc > 2 ? 6 : 0);
          }
        }
      } else if (c.k === 'wild') {
        v = left <= 2 ? 14 : 1;
      } else if (c.k === 'd4') {
        v = nxtDanger ? 26 : (left <= 2 ? 13 : (nxt === leader ? 3 : -2));
      } else if (c.k === 'swap') {
        const t = swapTarget(G, pi);
        const diff = left - G.players[t].hand.length;
        v = diff >= 3 ? 8 + diff * 2 : -20;
      } else if (c.k === 'rot') {
        // a saját kezét a következő kapja, ő az előzőét
        const diff = left - G.players[prv].hand.length;
        v = diff >= 2 ? 6 + diff * 2 + (nxtDanger ? 4 : 0) : (nxtDanger && left >= nxtCards + 2 ? 8 : -18);
      }
      if (c.k === 'col') {
        const more = p.hand.filter((x) => x !== c && x.c === c.c).length;
        v += 4 + more * 3.5;
      }
      v += G.rnd() * 0.8;
      if (v > bv) { bv = v; best = c; }
    }
    return { type: 'play', card: best, color: best.c ? null : bestColor(G, p.hand, best), target: best.k === 'swap' ? swapTarget(G, pi) : null,
      extra: best.k === 'col' ? colExtras(G, pi, best) : null };
  }

  // Színlap: minden azonos színű lapot letesz; utolsónak (felülre) a legjobb hatású kerül.
  function colExtras(G, pi, col) {
    const p = G.players[pi];
    const same = p.hand.filter((x) => x !== col && x.c === col.c);
    if (!same.length) return [];
    const nxt = nextIdx(G, pi, 1);
    const nxtCards = G.players[nxt].hand.length;
    const danger = nxtCards <= 3 || nxt === leaderOf(G, pi);
    // olyan számlap jó a tetejére, amelyikből más színben is van nála (színváltás a következő körben)
    const numOther = (x) => x.k === 'n' && p.hand.some((y) => y.c !== col.c && y.k === 'n' && y.n === x.n);
    const score = (x) => {
      if (x.k === 'd2') return danger ? 30 : 8;
      if (x.k === 'skip') return danger ? 24 : 6;
      if (x.k === 'rev') return G.players.length === 2 ? (danger ? 22 : 5) : 2;
      return (numOther(x) ? 10 : 0) + x.n * 0.3;
    };
    same.sort((a, b) => score(a) - score(b));
    return same.map((x) => x.id);
  }

  function swapTarget(G, pi) {
    let best = -1, bv = Infinity;
    G.players.forEach((p, i) => { if (i !== pi && p.hand.length + G.rnd() * 0.1 < bv) { bv = p.hand.length; best = i; } });
    return best;
  }

  function conserved(G) {
    let s = G.deck.length + G.discard.length;
    for (const p of G.players) s += p.hand.length;
    if (s !== G.total) return false;
    const ids = new Set();
    for (const c of G.deck) ids.add(c.id);
    for (const c of G.discard) ids.add(c.id);
    for (const p of G.players) for (const c of p.hand) ids.add(c.id);
    return ids.size === G.total;
  }

  // Gyors gép-gép szimuláció ellenőrzésekkel.
  function simulate(nMatches, opts) {
    const stats = { matches: 0, rounds: 0, turns: 0, errors: [], maxTurns: 0, blocked: 0, catches: 0, wins: [0, 0, 0, 0], reshuffles: 0 };
    for (let m = 0; m < nMatches; m++) {
      const o = Object.assign({ nOpp: 1 + (m % 3), target: [200, 300, 500][m % 3], stack: m % 2 === 0, swap: m % 4 < 2, rot: (m >> 1) % 2 === 0 }, opts || {});
      const G = newMatch(o);
      let guard = 0;
      while (!G.matchOver && guard++ < 200) {
        newRound(G);
        stats.rounds++;
        const before = G.players.map((p) => p.score);
        let turns = 0;
        while (!G.roundOver) {
          if (++turns > 5000) { stats.errors.push('túl hosszú kör'); G.roundOver = true; break; }
          // fogás
          if (G.vuln >= 0 && G.vuln !== G.cur && G.rnd() < 0.6) { const e = catchPlayer(G, G.cur, G.vuln); if (e) stats.catches++; }
          const pi = G.cur;
          const ch = aiChoose(G, pi);
          let ev;
          if (ch.type === 'play') {
            const willHave = G.players[pi].hand.length - 1 - (ch.extra ? ch.extra.length : 0);
            if (willHave === 1 && G.rnd() < 0.85) declare(G, pi);
            ev = play(G, pi, ch.card.id, ch.color, ch.target, ch.extra);
            if (ev && ch.extra && ch.extra.length) stats.multi = (stats.multi || 0) + 1;
            if (ev && ch.card.k === 'rot') stats.rot = (stats.rot || 0) + 1;
            if (ev && ch.card.k === 'swap') stats.swap = (stats.swap || 0) + 1;
          } else if (ch.type === 'draw') ev = draw(G, pi);
          else if (ch.type === 'pass') ev = pass(G, pi);
          else ev = takePenalty(G, pi);
          if (!ev) { stats.errors.push('érvénytelen lépés: ' + ch.type + ' fázis=' + G.phase + ' pending=' + G.pending); G.roundOver = true; break; }
          for (const e of ev) if (e.t === 'reshuffle') stats.reshuffles++;
          if (G.vuln >= 0 && G.rnd() < 0.5) declare(G, G.vuln); // késői bemondás
          if (!conserved(G)) { stats.errors.push('lapszám hiba'); G.roundOver = true; break; }
          if (G.players.some((p) => p.hand.length === 0) && !G.roundOver) { stats.errors.push('üres kéz, de nincs vége'); G.roundOver = true; break; }
        }
        stats.turns += turns;
        stats.maxTurns = Math.max(stats.maxTurns, turns);
        if (G.last) {
          if (G.last.blocked) stats.blocked++;
          const w = G.last.winner;
          if (G.players[w].hand.length !== 0 && !G.last.blocked) stats.errors.push('a győztesnek maradt lapja');
          const sumPts = G.last.pts.reduce((a, b) => a + b, 0);
          if (sumPts !== G.last.total) stats.errors.push('pontösszeg eltér');
          G.players.forEach((p, i) => {
            const exp = before[i] + (i === w ? G.last.total : 0);
            if (p.score !== exp) stats.errors.push('pontozás hiba');
          });
        }
      }
      if (!G.matchOver) stats.errors.push('a meccs nem ért véget');
      else {
        if (G.players[G.matchWinner].score < G.opts.target) stats.errors.push('győztes a cél alatt');
        stats.wins[G.matchWinner]++;
      }
      stats.matches++;
    }
    stats.avgTurnsPerRound = +(stats.turns / Math.max(1, stats.rounds)).toFixed(1);
    stats.errorCount = stats.errors.length;
    stats.errors = stats.errors.slice(0, 20);
    return stats;
  }

  const api = { COLORS, COLOR_NAMES, makeDeck, cardPoints, newMatch, newRound, nextIdx, top, legal, legalCards, play, draw, pass, takePenalty, canDeclare, declare, catchPlayer, aiChoose, colExtras, bestColor, leaderOf, conserved, simulate };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ULEngine = api;
})(typeof window !== 'undefined' ? window : globalThis);
