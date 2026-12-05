// Snapszer — szabálymotor és gépi játékos (UI nélkül). Böngészőben és node-ban is fut.
// Színek: p = piros, t = tök, z = zöld, m = makk.
// Lapok értéke egyben az erősségük: Ász 11 > Tízes 10 > Király 4 > Felső 3 > Alsó 2.
'use strict';

(function (root) {
  const SUITS = ['p', 't', 'z', 'm'];
  const SUIT_NAME = { p: 'piros', t: 'tök', z: 'zöld', m: 'makk' };
  const VALUES = [11, 10, 4, 3, 2];
  const RANK = { 11: 'Á', 10: 'X', 4: 'K', 3: 'F', 2: 'A' };
  const RANK_NAME = { 11: 'ász', 10: 'tízes', 4: 'király', 3: 'felső', 2: 'alsó' };
  const TARGET_GP = 7;
  const MIN_TALON_EXCHANGE = 4;   // csere: legalább ennyi lap legyen még a talonban (az adut is beleértve)
  const MIN_TALON_CLOSE = 2;      // takarás: amíg a talon nyitott és van benne lap

  function shuffle(a, rnd) {
    for (let i = a.length - 1; i > 0; i--) { const j = (rnd() * (i + 1)) | 0; const t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  function makeDeck() {
    const d = [];
    let id = 0;
    for (const s of SUITS) for (const v of VALUES) d.push({ id: id++, s, v });
    return d;
  }
  function cardName(c) { return SUIT_NAME[c.s] + ' ' + RANK_NAME[c.v]; }

  function newMatch(opts) {
    return { opts: Object.assign({ target: TARGET_GP }, opts || {}), gp: [0, 0], dealer: Math.random() < 0.5 ? 0 : 1, dealNo: 0, matchOver: false, winner: -1, S: null, history: [], rnd: Math.random };
  }

  function newDeal(M) {
    M.dealNo++;
    M.dealer = 1 - M.dealer;
    const rnd = M.rnd;
    const deck = shuffle(makeDeck(), rnd);
    const nd = 1 - M.dealer, d = M.dealer;
    const hands = [[], []];
    for (let i = 0; i < 3; i++) hands[nd].push(deck.pop());
    for (let i = 0; i < 3; i++) hands[d].push(deck.pop());
    const trumpCard = deck.pop();
    for (let i = 0; i < 2; i++) hands[nd].push(deck.pop());
    for (let i = 0; i < 2; i++) hands[d].push(deck.pop());
    const talon = [trumpCard].concat(deck); // talon[0] = felfordított adu (alul), húzás a végéről
    const S = {
      hands, talon, trump: trumpCard.s, trumpCard,
      closed: false, closer: -1, closeOppTricks: 0, closeOppPts: 0,
      leader: nd, turn: nd, phase: 'lead', trick: [],
      pts: [0, 0], ann: [0, 0], tricks: [0, 0], won: [[], []], annList: [],
      played: [], known: [[], []], // known[p]: az ellenfél kezéből p által ismert lapok id-i
      lastWinner: -1, over: false, result: null, rnd, dealer: d,
    };
    M.S = S;
    return S;
  }

  const other = (p) => 1 - p;
  function credited(S, p) { return S.pts[p] + (S.tricks[p] > 0 ? S.ann[p] : 0); }
  function strict(S) { return S.closed || S.talon.length === 0; }
  function findCard(S, p, id) { return S.hands[p].find((c) => c.id === id); }

  function canExchange(S, p) {
    return !S.over && S.phase === 'lead' && S.turn === p && !S.closed && S.talon.length >= MIN_TALON_EXCHANGE &&
      S.hands[p].some((c) => c.s === S.trump && c.v === 2);
  }
  function exchange(S, p) {
    if (!canExchange(S, p)) return null;
    const h = S.hands[p];
    const j = h.findIndex((c) => c.s === S.trump && c.v === 2);
    const jack = h[j];
    const tc = S.talon[0];
    h[j] = tc;
    S.talon[0] = jack;
    S.trumpCard = jack;
    // Az ellenfél látja, hogy p-hez került a korábbi adu.
    S.known[other(p)].push(tc.id);
    return [{ t: 'exchange', p, got: tc, gave: jack }];
  }

  function canClose(S, p) {
    return !S.over && S.phase === 'lead' && S.turn === p && !S.closed && S.talon.length >= MIN_TALON_CLOSE;
  }
  function close(S, p) {
    if (!canClose(S, p)) return null;
    S.closed = true;
    S.closer = p;
    S.closeOppTricks = S.tricks[other(p)];
    S.closeOppPts = credited(S, other(p));
    return [{ t: 'close', p }];
  }

  function announceable(S, p) {
    if (S.over || S.phase !== 'lead' || S.turn !== p) return [];
    const h = S.hands[p];
    return SUITS.filter((s) => h.some((c) => c.s === s && c.v === 4) && h.some((c) => c.s === s && c.v === 3));
  }

  function legalCards(S, p) {
    if (S.over || S.turn !== p) return [];
    const h = S.hands[p];
    if (S.phase === 'lead' || !strict(S)) return h.slice();
    return strictFollow(h, S.trick[0].c, S.trump);
  }
  function strictFollow(h, led, trump) {
    const same = h.filter((c) => c.s === led.s);
    if (same.length) {
      const hi = same.filter((c) => c.v > led.v);
      return hi.length ? hi : same;
    }
    const tr = h.filter((c) => c.s === trump);
    return tr.length ? tr : h.slice();
  }
  function beats(f, l, trump) { return (f.s === l.s && f.v > l.v) || (f.s === trump && l.s !== trump); }

  function gpFor(S, loser) {
    if (S.tricks[loser] === 0) return 3;
    if (credited(S, loser) < 33) return 2;
    return 1;
  }

  function finish(S, M, winner, reason, ev) {
    let gp;
    const loser = other(winner);
    if (S.closed) {
      if (winner === S.closer) gp = S.closeOppTricks === 0 ? 3 : (S.closeOppPts < 33 ? 2 : 1);
      else { gp = S.closeOppTricks === 0 ? 3 : 2; if (reason !== 'closeFail') reason = 'closeFail'; }
    } else gp = gpFor(S, loser);
    S.over = true;
    S.phase = 'over';
    S.result = { winner, gp, reason, credited: [credited(S, 0), credited(S, 1)], tricks: S.tricks.slice(), closer: S.closer };
    if (M) {
      M.gp[winner] += gp;
      M.history.push({ deal: M.dealNo, winner, gp, reason });
      if (M.gp[winner] >= M.opts.target) { M.matchOver = true; M.winner = winner; }
    }
    ev.push({ t: 'dealEnd', winner, gp, reason });
  }

  // Lap kijátszása. Hívásnál announce=true: bemondás (a kijátszott király/felső párjával).
  function play(S, M, p, id, announce) {
    if (S.over || S.turn !== p) return null;
    const c = findCard(S, p, id);
    if (!c) return null;
    if (legalCards(S, p).indexOf(c) < 0) return null;
    const ev = [];
    if (S.phase === 'lead') {
      if (announce) {
        if (!(c.v === 4 || c.v === 3) || announceable(S, p).indexOf(c.s) < 0) return null;
        const val = c.s === S.trump ? 40 : 20;
        S.ann[p] += val;
        S.annList.push({ p, s: c.s, v: val });
        const partner = S.hands[p].find((x) => x.s === c.s && x.v === (c.v === 4 ? 3 : 4));
        S.known[other(p)].push(partner.id);
        ev.push({ t: 'ann', p, s: c.s, v: val, partner });
        if (S.tricks[p] > 0 && credited(S, p) >= 66) { finish(S, M, p, 'ann66', ev); return ev; }
      }
      S.hands[p].splice(S.hands[p].indexOf(c), 1);
      S.trick = [{ p, c }];
      S.phase = 'follow';
      S.turn = other(p);
      ev.push({ t: 'lead', p, card: c });
      return ev;
    }
    // ráadás
    S.hands[p].splice(S.hands[p].indexOf(c), 1);
    S.trick.push({ p, c });
    ev.push({ t: 'follow', p, card: c });
    const L = S.trick[0], F = S.trick[1];
    const w = beats(F.c, L.c, S.trump) ? F.p : L.p;
    S.pts[w] += L.c.v + F.c.v;
    S.tricks[w]++;
    S.won[w].push(L.c, F.c);
    S.played.push(L.c, F.c);
    for (const k of [0, 1]) S.known[k] = S.known[k].filter((x) => x !== L.c.id && x !== F.c.id);
    S.trick = [];
    S.lastWinner = w;
    ev.push({ t: 'trick', w, cards: [L.c, F.c], pts: L.c.v + F.c.v });
    if (credited(S, w) >= 66) { finish(S, M, w, 'reach66', ev); return ev; }
    if (!S.closed && S.talon.length) {
      const a = S.talon.pop(); S.hands[w].push(a);
      const b = S.talon.pop(); S.hands[other(w)].push(b);
      ev.push({ t: 'draw', p: w, card: a }, { t: 'draw', p: other(w), card: b, trump: S.talon.length === 0 });
    }
    if (!S.hands[0].length && !S.hands[1].length) {
      if (S.closed) finish(S, M, other(S.closer), 'closeFail', ev);
      else finish(S, M, w, 'last', ev);
      return ev;
    }
    S.leader = w; S.turn = w; S.phase = 'lead';
    return ev;
  }

  function conserved(S) {
    const all = [].concat(S.hands[0], S.hands[1], S.talon, S.won[0], S.won[1], S.trick.map((x) => x.c));
    if (all.length !== 20) return false;
    return new Set(all.map((c) => c.id)).size === 20;
  }

  // ================= Gépi játékos =================
  // Kompakt állapot a kereséshez: lapok kódja = id (0..19), suit = id/5|0, érték VALUES[id%5]
  const CS = (id) => SUITS[(id / 5) | 0];
  const CV = (id) => VALUES[id % 5];

  function unseenFor(S, p) {
    const out = [];
    const mine = new Set(S.hands[p].map((c) => c.id));
    const gone = new Set(S.played.map((c) => c.id));
    for (const t of S.trick) gone.add(t.c.id);
    if (S.talon.length) gone.add(S.talon[0].id); // a (felfordított) adu ismert, a talon alján van
    for (let id = 0; id < 20; id++) if (!mine.has(id) && !gone.has(id)) out.push(id);
    return out;
  }

  // Lehetséges ellenfél-kezek mintavételezése
  function sampleOpp(S, p, n) {
    const q = other(p);
    const size = S.hands[q].length;
    const unseen = unseenFor(S, p);
    const known = S.known[p].filter((id) => unseen.indexOf(id) >= 0);
    const rest = unseen.filter((id) => known.indexOf(id) < 0);
    if (unseen.length === size) return [unseen];
    const res = [];
    for (let i = 0; i < n; i++) {
      const r = shuffle(rest.slice(), S.rnd);
      res.push(known.concat(r.slice(0, size - known.length)));
    }
    return res;
  }

  // Minimax szigorú játékra (zárt vagy kifogyott talon). st: tömbök, mutálva és visszaállítva.
  function mmValue(st, me) {
    // végső értékelés me szemszögéből
    const w = st.winner;
    let gp;
    const loser = 1 - w;
    const cr = (k) => st.pts[k] + (st.tr[k] > 0 ? st.ann[k] : 0);
    if (st.closed) {
      if (w === st.closer) gp = st.cOppTr === 0 ? 3 : (st.cOppPts < 33 ? 2 : 1);
      else gp = st.cOppTr === 0 ? 3 : 2;
    } else gp = st.tr[loser] === 0 ? 3 : (cr(loser) < 33 ? 2 : 1);
    const margin = (cr(me) - cr(1 - me)) / 1000;
    return (w === me ? gp : -gp) + margin;
  }

  function mmSearch(st, me, alpha, beta) {
    const L = st.lead;
    const hl = st.h[L];
    const maxing = L === me;
    let best = maxing ? -Infinity : Infinity;
    const order = hl.slice().sort((a, b) => CV(b) - CV(a));
    for (const c of order) {
      // bemondás automatikusan, ha király/felső párral
      let annV = 0;
      const v = CV(c), s = CS(c);
      if (v === 4 || v === 3) {
        const partner = (c - (c % 5)) + (v === 4 ? 3 : 2); // index: 0=Á,1=X,2=K,3=F,4=A
        if (hl.indexOf(partner) >= 0) annV = s === st.trump ? 40 : 20;
      }
      st.ann[L] += annV;
      let val;
      const crL = st.pts[L] + (st.tr[L] > 0 ? st.ann[L] : 0);
      hl.splice(hl.indexOf(c), 1);
      if (annV && st.tr[L] > 0 && crL >= 66) {
        st.winner = L; val = mmValue(st, me);
      } else {
        val = followSearch(st, me, c, alpha, beta);
      }
      hl.push(c);
      st.ann[L] -= annV;
      if (maxing) { if (val > best) best = val; if (best > alpha) alpha = best; }
      else { if (val < best) best = val; if (best < beta) beta = best; }
      if (alpha >= beta) break;
    }
    return best;
  }

  function followSearch(st, me, lc, alpha, beta) {
    const L = st.lead, F = 1 - L;
    const hf = st.h[F];
    const led = { s: CS(lc), v: CV(lc) };
    const legal = strictFollowIds(hf, led, st.trump);
    const maxing = F === me;
    let best = maxing ? -Infinity : Infinity;
    for (const fc of legal) {
      const f = { s: CS(fc), v: CV(fc) };
      const w = ((f.s === led.s && f.v > led.v) || (f.s === st.trump && led.s !== st.trump)) ? F : L;
      const gain = led.v + f.v;
      hf.splice(hf.indexOf(fc), 1);
      st.pts[w] += gain; st.tr[w]++;
      const oldLead = st.lead;
      let val;
      const crW = st.pts[w] + (st.tr[w] > 0 ? st.ann[w] : 0);
      if (crW >= 66) { st.winner = w; val = mmValue(st, me); }
      else if (!st.h[0].length && !st.h[1].length) { st.winner = st.closed ? 1 - st.closer : w; val = mmValue(st, me); }
      else { st.lead = w; val = mmSearch(st, me, alpha, beta); }
      st.lead = oldLead;
      st.pts[w] -= gain; st.tr[w]--;
      hf.push(fc);
      if (maxing) { if (val > best) best = val; if (best > alpha) alpha = best; }
      else { if (val < best) best = val; if (best < beta) beta = best; }
      if (alpha >= beta) break;
    }
    return best;
  }
  function strictFollowIds(h, led, trump) {
    const same = h.filter((c) => CS(c) === led.s);
    if (same.length) { const hi = same.filter((c) => CV(c) > led.v); return hi.length ? hi : same; }
    const tr = h.filter((c) => CS(c) === trump);
    return tr.length ? tr : h.slice();
  }

  function makeSt(S, p, oppHand, overrides) {
    const h = [];
    h[p] = S.hands[p].map((c) => c.id);
    h[other(p)] = oppHand.slice();
    return Object.assign({ h, pts: S.pts.slice(), ann: S.ann.slice(), tr: S.tricks.slice(), lead: S.leader, trump: S.trump,
      closed: S.closed, closer: S.closer, cOppTr: S.closeOppTricks, cOppPts: S.closeOppPts, winner: -1 }, overrides || {});
  }

  // Szigorú fázisban a legjobb lap (minimax mintavételezett ellenfél-kezekkel)
  function strictChoice(S, p, samples) {
    const legal = legalCards(S, p);
    if (legal.length === 1) return { card: legal[0], val: 0 };
    const opps = sampleOpp(S, p, samples);
    const score = new Map(legal.map((c) => [c.id, 0]));
    for (const oh of opps) {
      if (S.phase === 'lead') {
        for (const c of legal) {
          const st = makeSt(S, p, oh);
          // egyetlen kezdőlap kiértékelése: a vezető lapot rögzítjük
          const hl = st.h[p];
          let annV = 0;
          if ((c.v === 4 || c.v === 3) && hl.indexOf(c.id - (c.id % 5) + (c.v === 4 ? 3 : 2)) >= 0) annV = c.s === S.trump ? 40 : 20;
          st.ann[p] += annV;
          hl.splice(hl.indexOf(c.id), 1);
          let v;
          if (annV && st.tr[p] > 0 && st.pts[p] + st.ann[p] >= 66) { st.winner = p; v = mmValue(st, p); }
          else v = followSearch(st, p, c.id, -Infinity, Infinity);
          score.set(c.id, score.get(c.id) + v);
        }
      } else {
        const lc = S.trick[0].c;
        for (const c of legal) {
          const st = makeSt(S, p, oh, { lead: other(p) });
          // a vezető lap már kint van; az ellenfél kezében nincs
          const w = beats(c, lc, S.trump) ? p : other(p);
          const gain = lc.v + c.v;
          st.h[p].splice(st.h[p].indexOf(c.id), 1);
          st.pts[w] += gain; st.tr[w]++;
          let v;
          const crW = st.pts[w] + (st.tr[w] > 0 ? st.ann[w] : 0);
          if (crW >= 66) { st.winner = w; v = mmValue(st, p); }
          else if (!st.h[0].length && !st.h[1].length) { st.winner = st.closed ? other(st.closer) : w; v = mmValue(st, p); }
          else { st.lead = w; v = mmSearch(st, p, -Infinity, Infinity); }
          score.set(c.id, score.get(c.id) + v);
        }
      }
    }
    let best = null, bv = -Infinity;
    for (const c of legal) { const v = score.get(c.id) / opps.length + S.rnd() * 1e-6; if (v > bv) { bv = v; best = c; } }
    return { card: best, val: bv };
  }

  function inMarriage(h, c) {
    if (c.v !== 4 && c.v !== 3) return false;
    return h.some((x) => x.s === c.s && x.v === (c.v === 4 ? 3 : 4));
  }
  function seenSet(S, p) {
    const s = new Set(S.played.map((c) => c.id));
    for (const c of S.hands[p]) s.add(c.id);
    if (!S.closed && S.talon.length) s.add(S.talon[0].id);
    return s;
  }
  function discardScore(S, h, c) {
    let v = c.v;
    if (c.s === S.trump) v += 14;
    if (inMarriage(h, c)) v += c.s === S.trump ? 30 : 12;
    if (c.v >= 10) v += 4;
    return v;
  }

  function shouldClose(S, p, samples) {
    if (!canClose(S, p)) return false;
    const h = S.hands[p];
    const trumps = h.filter((c) => c.s === S.trump).length;
    const strong = h.reduce((s, c) => s + (c.v >= 10 || c.s === S.trump ? c.v : 0), 0);
    const ann = announceable(S, p).reduce((s, x) => s + (x === S.trump ? 40 : 20), 0);
    if (credited(S, p) + strong + ann < 52 && trumps < 3) return false;
    const opps = sampleOpp(S, p, samples);
    let sum = 0, wins = 0;
    for (const oh of opps) {
      const st = makeSt(S, p, oh, { closed: true, closer: p, cOppTr: S.tricks[other(p)], cOppPts: credited(S, other(p)), lead: p });
      const v = mmSearch(st, p, -Infinity, Infinity);
      sum += v; if (v > 0) wins++;
    }
    const avg = sum / opps.length;
    return wins / opps.length >= 0.85 && avg > 1.1;
  }

  // A gép döntése. Visszaad: {type:'exchange'} | {type:'close'} | {type:'play', card, announce}
  function aiChoose(S, p, opt) {
    const samples = (opt && opt.samples) || 10;
    const h = S.hands[p];
    if (S.phase === 'lead') {
      if (canExchange(S, p)) return { type: 'exchange' };
      const anns = announceable(S, p);
      // azonnali győzelem bemondással
      if (S.tricks[p] > 0) for (const s of anns) {
        const v = s === S.trump ? 40 : 20;
        if (credited(S, p) + v >= 66) return { type: 'play', card: h.find((c) => c.s === s && c.v === 3), announce: true };
      }
      if (!S.closed && shouldClose(S, p, samples)) return { type: 'close' };
      if (strict(S)) {
        const ch = strictChoice(S, p, samples);
        return { type: 'play', card: ch.card, announce: inMarriage(h, ch.card) };
      }
      if (anns.length) {
        const s = anns.indexOf(S.trump) >= 0 ? S.trump : anns[0];
        return { type: 'play', card: h.find((c) => c.s === s && c.v === 3), announce: true };
      }
      // nyitott talon: alacsony, nem adu lapot hív
      let best = null, bv = Infinity;
      for (const c of h) {
        let v = discardScore(S, h, c);
        if (c.v === 11 && c.s !== S.trump) v -= 3; // ász hívása néha jó pontbiztosítás
        v += S.rnd() * 0.5;
        if (v < bv) { bv = v; best = c; }
      }
      return { type: 'play', card: best, announce: false };
    }
    // ráadás
    if (strict(S)) return { type: 'play', card: strictChoice(S, p, samples).card, announce: false };
    const L = S.trick[0].c;
    const winners = h.filter((c) => beats(c, L, S.trump));
    const sameWin = winners.filter((c) => c.s === L.s).sort((a, b) => a.v - b.v);
    const trumpWin = winners.filter((c) => c.s === S.trump && L.s !== S.trump).sort((a, b) => discardScore(S, h, a) - discardScore(S, h, b));
    const myCr = credited(S, p) + (S.tricks[p] === 0 ? S.ann[p] : 0);
    // ha ezzel eléri a 66-ot
    for (const c of sameWin.concat(trumpWin)) if (myCr + L.v + c.v >= 66) return { type: 'play', card: c };
    const lowDiscard = () => h.slice().sort((a, b) => discardScore(S, h, a) - discardScore(S, h, b))[0];
    if (L.s !== S.trump) {
      if (sameWin.length) {
        const top = sameWin[sameWin.length - 1];
        if (L.v >= 10 || top.v >= 10) return { type: 'play', card: L.v >= 10 ? sameWin[0] : top };
        if (L.v >= 3 && !inMarriage(h, sameWin[0])) return { type: 'play', card: sameWin[0] };
      }
      if (L.v >= 10 && trumpWin.length) {
        const t = trumpWin[0];
        if (t.v <= 4 || S.talon.length <= 4) return { type: 'play', card: t };
      }
      const d = lowDiscard();
      // ha a dobott lap is értékes lenne, inkább üss meg olcsó aduval
      if (trumpWin.length && discardScore(S, h, d) >= 10 && trumpWin[0].v <= 3 && !inMarriage(h, trumpWin[0])) return { type: 'play', card: trumpWin[0] };
      return { type: 'play', card: d };
    }
    // adut hívtak
    if (sameWin.length && (L.v >= 10 || sameWin[0].v >= 10)) return { type: 'play', card: sameWin[0] };
    return { type: 'play', card: lowDiscard() };
  }

  function applyAI(S, M, p, ch) {
    if (ch.type === 'exchange') return exchange(S, p);
    if (ch.type === 'close') return close(S, p);
    return play(S, M, p, ch.card.id, !!ch.announce);
  }

  // ================= Szimuláció =================
  function simulate(nMatches, opt) {
    const st = { matches: 0, deals: 0, errors: [], reasons: {}, gp: { 1: 0, 2: 0, 3: 0 }, closes: 0, closeWins: 0, exchanges: 0, anns: 0, wins: [0, 0], ms: 0 };
    const t0 = Date.now();
    const samples = (opt && opt.samples) || 6;
    for (let m = 0; m < nMatches; m++) {
      const M = newMatch();
      let guard = 0;
      while (!M.matchOver && guard++ < 100) {
        const S = newDeal(M);
        st.deals++;
        const before = M.gp.slice();
        let steps = 0;
        while (!S.over) {
          if (++steps > 200) { st.errors.push('elakadt leosztás'); break; }
          const p = S.turn;
          const ch = aiChoose(S, p, { samples });
          if (ch.type === 'play' && legalCards(S, p).indexOf(ch.card) < 0) { st.errors.push('szabálytalan lap'); break; }
          const ev = applyAI(S, M, p, ch);
          if (!ev) { st.errors.push('érvénytelen lépés ' + ch.type + ' ' + S.phase); break; }
          if (ch.type === 'close') st.closes++;
          if (ch.type === 'exchange') st.exchanges++;
          for (const e of ev) if (e.t === 'ann') st.anns++;
          if (!conserved(S)) { st.errors.push('lapszám hiba'); break; }
          if (S.hands[0].length !== S.hands[1].length && S.phase === 'lead') { st.errors.push('eltérő kézméret'); break; }
          if (!S.over && S.phase === 'lead' && S.hands[S.turn].length === 0) { st.errors.push('üres kéz vezetéskor'); break; }
        }
        if (!S.over) break;
        const R = S.result;
        st.reasons[R.reason] = (st.reasons[R.reason] || 0) + 1;
        st.gp[R.gp] = (st.gp[R.gp] || 0) + 1;
        if (S.closer >= 0 && R.winner === S.closer) st.closeWins++;
        if (M.gp[R.winner] - before[R.winner] !== R.gp || M.gp[1 - R.winner] !== before[1 - R.winner]) st.errors.push('játékpont hiba');
        if (R.gp < 1 || R.gp > 3) st.errors.push('rossz játékpont');
        const tot = S.pts[0] + S.pts[1];
        if (!S.hands[0].length && !S.hands[1].length && !S.talon.length && tot !== 120) st.errors.push('ütéspont összeg ' + tot);
        if (tot > 120) st.errors.push('120 feletti pont');
        if (R.reason === 'reach66' || R.reason === 'ann66') { if (credited(S, R.winner) < 66) st.errors.push('66 alatti győzelem'); }
        if (R.reason === 'last' && (credited(S, 0) >= 66 || credited(S, 1) >= 66)) st.errors.push('66 megvolt, mégis utolsó ütés');
        if (S.won[0].length / 2 !== S.tricks[0] || S.won[1].length / 2 !== S.tricks[1]) st.errors.push('ütésszám hiba');
        const sumWon = (k) => S.won[k].reduce((s, c) => s + c.v, 0);
        if (sumWon(0) !== S.pts[0] || sumWon(1) !== S.pts[1]) st.errors.push('ütéspont hiba');
      }
      if (!M.matchOver) st.errors.push('a parti nem ért véget');
      else { st.wins[M.winner]++; if (M.gp[M.winner] < 7) st.errors.push('7 alatti győzelem'); }
      st.matches++;
    }
    st.ms = Date.now() - t0;
    st.errorCount = st.errors.length;
    st.errors = st.errors.slice(0, 20);
    return st;
  }

  const api = { SUITS, SUIT_NAME, VALUES, RANK, RANK_NAME, TARGET_GP, MIN_TALON_EXCHANGE, MIN_TALON_CLOSE, makeDeck, cardName, newMatch, newDeal, credited, strict,
    canExchange, exchange, canClose, close, announceable, legalCards, play, beats, conserved, aiChoose, applyAI, unseenFor, simulate };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.SZEngine = api;
})(typeof window !== 'undefined' ? window : globalThis);
