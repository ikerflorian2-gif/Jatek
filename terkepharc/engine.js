// Térképharc — szabálymotor (DOM nélkül; a böngészőben és Node-ban is fut).
// Az állapot (G) egyszerű JSON: a házigazda (vagy egyjátékos módban a saját telefon) tartja,
// és ebből készít nyilvános nézetet (E.view) — a helyes válasz csak a felfedéskor kerül bele.
(function (root) {
  'use strict';

  const DUR = { intro: 3200, tq: 15000, trev: 5200, pick: 10000, phase: 3000, atk: 10000, cq: 12000, crev: 3800, res: 2800 };
  const RULES = {
    hu: { picks: [2, 1, 0], battleRounds: 4, freeVal: 200, castleVal: 500, capBonus: 100, defBonus: 100, towers: 3 },
    us: { picks: [4, 2, 0], battleRounds: 5, freeVal: 200, castleVal: 500, capBonus: 100, defBonus: 100, towers: 3 },
  };
  const NO_CASTLE = { us: ['AK', 'HI'] };
  // gépi játékosok: [könnyű, közepes, nehéz]
  const LV = [
    { p: 0.46, sig: 0.32, ys: 55, sp: 1.2 },
    { p: 0.63, sig: 0.16, ys: 22, sp: 1.0 },
    { p: 0.8, sig: 0.07, ys: 7, sp: 0.82 },
  ];
  const LV_NAMES = ['Könnyű', 'Közepes', 'Nehéz'];

  let MAPS = null;
  function setMaps(m) { MAPS = m; }
  const M = (G) => MAPS[G.map];
  const adj = (G, r) => M(G).regions[r].adj;

  function rng0() { return Math.random(); }
  function mulberry(seed) {
    let a = seed >>> 0;
    return function () { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  function gauss(rng) { let u = 0, v = 0; while (u === 0) u = rng(); while (v === 0) v = rng(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
  function shuffle(a, rng) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

  // ---------- térkép-segédek ----------
  function bfs(G, from) {
    const n = G.n, d = new Array(n).fill(1e9), q = [from];
    d[from] = 0;
    while (q.length) { const x = q.shift(); for (const y of adj(G, x)) if (d[y] > d[x] + 1) { d[y] = d[x] + 1; q.push(y); } }
    return d;
  }
  function pickCastles(G, k, rng) {
    const R = M(G).regions;
    const bad = new Set(NO_CASTLE[G.map] || []);
    const cand = [];
    for (let i = 0; i < G.n; i++) if (R[i].adj.length >= 3 && !bad.has(R[i].id)) cand.push(i);
    const dist = {};
    for (const c of cand) dist[c] = bfs(G, c);
    let best = null, bestS = -1;
    for (let t = 0; t < 400; t++) {
      const s = shuffle(cand.slice(), rng).slice(0, k);
      let mn = 1e9, sum = 0;
      for (let i = 0; i < k; i++) for (let j = i + 1; j < k; j++) { const d = dist[s[i]][s[j]]; mn = Math.min(mn, d); sum += d; }
      const sc = mn * 100 + sum + rng() * 3;
      if (sc > bestS) { bestS = sc; best = s; }
    }
    return best;
  }

  // ---------- új játék ----------
  // opts: { map:'hu'|'us', players:[{name, kind:'human'|'bot', lvl, pid}], seed }
  function newGame(opts, rng) {
    rng = rng || rng0;
    const map = opts.map === 'us' ? 'us' : 'hu';
    const n = MAPS[map].regions.length;
    const rules = RULES[map];
    const G = {
      v: 1, map, n, rules,
      players: opts.players.map((p, i) => ({
        name: p.name, kind: p.kind, lvl: p.lvl == null ? 1 : p.lvl, pid: p.pid || null, col: i,
        castle: -1, towers: rules.towers, out: false, def: 0, auto: false,
        st: { chT: 0, chOk: 0, streak: 0, best: 0, tipT: 0, tipW: 0, take: 0, atk: 0, atkW: 0 },
      })),
      own: new Array(n).fill(-1), val: new Array(n).fill(0), cap: new Array(n).fill(0),
      phase: 'expand', st: 'intro', t0: 0, dur: DUR.intro,
      round: 0, rounds: 0, final: false,
      bRound: 0, bRounds: Math.max(3, Math.min(10, (opts.bRounds | 0) || rules.battleRounds)), order: [], bi: 0,
      q: null, qn: 0, who: [], ans: {}, rank: null, pq: [], cur: -1, tgt: -1, duel: null, res: null,
      used: { tip: [], ch: [] }, ev: [], eseq: 0, seq: 0, ended: false,
    };
    const cs = pickCastles(G, G.players.length, rng);
    cs.forEach((r, p) => { G.players[p].castle = r; G.own[r] = p; G.val[r] = rules.castleVal; });
    const free = n - cs.length, per = rules.picks.reduce((a, b) => a + b, 0);
    G.rounds = Math.ceil(free / per);
    return G;
  }

  // ---------- lekérdezések ----------
  const alive = (G) => G.players.map((p, i) => i).filter((i) => !G.players[i].out);
  const freeList = (G) => { const a = []; for (let i = 0; i < G.n; i++) if (G.own[i] < 0) a.push(i); return a; };
  function owned(G, p) { const a = []; for (let i = 0; i < G.n; i++) if (G.own[i] === p) a.push(i); return a; }
  function score(G, p) { let s = G.players[p].def; for (let i = 0; i < G.n; i++) if (G.own[i] === p) s += G.val[i]; return s; }
  function legalPicks(G, p) {
    const fr = freeList(G);
    const near = fr.filter((r) => adj(G, r).some((x) => G.own[x] === p));
    return near.length ? near : fr;
  }
  function legalTargets(G, p) {
    const s = new Set();
    for (let i = 0; i < G.n; i++) if (G.own[i] === p) for (const x of adj(G, i)) if (G.own[x] >= 0 && G.own[x] !== p) s.add(x);
    return [...s].sort((a, b) => a - b);
  }
  const castleOf = (G, r) => G.players.findIndex((pl) => !pl.out && pl.castle === r);

  function emit(G, e) { G.ev.push(e); }

  // ---------- állapotváltások ----------
  function setSt(G, st, now, dur) { G.st = st; G.t0 = now; G.dur = dur == null ? DUR[st] : dur; G.seq++; }

  function startTip(G, who, now, Q) {
    const q = Q.tip(G);
    G.qn++;
    G.q = { k: 'tip', text: q.q, unit: q.u || '', cat: q.c || 'alt', v: q.v, id: q.id, d: q.d };
    G.who = who.slice(); G.ans = {}; G.rank = null;
    setSt(G, 'tq', now);
  }
  function startChoice(G, who, now, Q) {
    const q = Q.choice(G);
    G.qn++;
    G.q = { k: 'ch', text: q.q, a: q.a, c: q.c, cat: q.cat || 'alt', id: q.id, d: q.d };
    G.who = who.slice(); G.ans = {};
    setSt(G, 'cq', now);
  }
  function startExpRound(G, now, Q) {
    const fr = freeList(G).length;
    if (!fr) { setSt(G, 'phase', now); G.phase = 'battle'; return; }
    G.round++;
    G.final = fr <= G.rules.picks.reduce((a, b) => a + b, 0);
    startTip(G, alive(G), now, Q);
  }
  function rankTip(G) {
    const v = G.q.v;
    const list = G.who.map((p) => {
      const a = G.ans[p];
      return { p, v: a ? a.v : null, t: a ? a.t : null, d: a ? Math.abs(a.v - v) : Infinity };
    });
    list.sort((x, y) => (x.d - y.d) || ((x.t == null ? 1e9 : x.t) - (y.t == null ? 1e9 : y.t)) || (x.p - y.p));
    return list;
  }
  function take(G, p, r, how) {
    const prev = G.own[r];
    G.own[r] = p;
    if (prev < 0) { G.val[r] = G.rules.freeVal; G.players[p].st.take++; }
    else { G.val[r] += G.rules.capBonus; G.cap[r]++; }
    emit(G, { t: 'take', p, r, from: prev, how: how || 'pick', val: G.val[r] });
  }
  function nextPick(G, now, Q) {
    while (G.pq.length) {
      const h = G.pq[0];
      if (h.n <= 0 || !freeList(G).length) { G.pq.shift(); continue; }
      G.cur = h.p;
      setSt(G, 'pick', now);
      return;
    }
    G.cur = -1;
    if (!freeList(G).length) { G.phase = 'battle'; setSt(G, 'phase', now); return; }
    startExpRound(G, now, Q);
  }
  function doPick(G, p, r, now, Q, auto) {
    take(G, p, r, auto ? 'auto' : 'pick');
    const h = G.pq[0];
    h.n--; h.done++;
    if (h.n <= 0) G.pq.shift();
    nextPick(G, now, Q);
  }
  function battleOrder(G) {
    const al = alive(G);
    const k = (G.bRound - 1) % G.players.length;
    // forgó kezdőjátékos
    const all = G.players.map((_, i) => (i + k) % G.players.length);
    return all.filter((i) => al.includes(i));
  }
  function beginTurn(G, now) {
    for (;;) {
      if (alive(G).length < 2) return endGame(G, now);
      if (G.bi >= G.order.length) {
        G.bRound++;
        if (G.bRound > G.bRounds) return endGame(G, now);
        G.order = battleOrder(G); G.bi = 0;
        emit(G, { t: 'bround', n: G.bRound });
      }
      const p = G.order[G.bi];
      if (G.players[p].out) { G.bi++; continue; }
      if (!legalTargets(G, p).length) { G.bi++; continue; }
      G.cur = p; G.tgt = -1; G.duel = null; G.res = null; G.q = null;
      setSt(G, 'atk', now);
      return;
    }
  }
  function startAttack(G, r, now, Q, auto) {
    const a = G.cur, d = G.own[r];
    G.tgt = r;
    G.duel = { a, d, r, aOk: null, dOk: null, tb: null, auto: !!auto, castle: castleOf(G, r) === d };
    G.players[a].st.atk++;
    emit(G, { t: 'attack', p: a, d, r });
    startChoice(G, [a, d], now, Q);
  }
  function resolveDuel(G, now) {
    const D = G.duel, R = G.rules;
    let win = -1;
    if (D.aOk && !D.dOk) win = D.a;
    else if (!D.aOk && D.dOk) win = D.d;
    else if (D.aOk && D.dOk) win = D.tb != null ? D.tb : -1;
    let kind = 'none';
    if (win === D.a) {
      G.players[D.a].st.atkW++;
      const cp = castleOf(G, D.r);
      if (cp === D.d) {
        const pl = G.players[D.d];
        pl.towers--;
        emit(G, { t: 'tower', p: D.d, r: D.r, left: pl.towers, by: D.a });
        kind = 'tower';
        if (pl.towers <= 0) {
          kind = 'castle';
          take(G, D.a, D.r, 'castle');
          for (let i = 0; i < G.n; i++) if (G.own[i] === D.d) { G.own[i] = D.a; emit(G, { t: 'take', p: D.a, r: i, from: D.d, how: 'annex', val: G.val[i] }); }
          pl.out = true;
          emit(G, { t: 'out', p: D.d, by: D.a });
        }
      } else {
        take(G, D.a, D.r, 'attack');
        kind = 'take';
      }
    } else if (win === D.d) {
      G.players[D.d].def += R.defBonus;
      emit(G, { t: 'defend', p: D.d, r: D.r, pts: R.defBonus });
      kind = 'defend';
    } else emit(G, { t: 'none', r: D.r });
    // várostrom: ha ledőlt egy torony, a támadás folytatódik, amíg a védő meg nem védi magát
    G.res = { kind, a: D.a, d: D.d, r: D.r, win, cont: kind === 'tower', sn: D.n || 1 };
    setSt(G, 'res', now);
  }
  function endGame(G, now) {
    G.phase = 'end'; G.ended = true; G.cur = -1; G.q = null;
    setSt(G, 'end', now, 0);
    emit(G, { t: 'end' });
  }

  // ---------- akciók ----------
  // a: {t:'ans', v} (tipp: szám, választós: 0..3) | {t:'pick', r}
  function act(G, p, a, now, Q) {
    if (!a || G.ended) return false;
    if (a.t === 'ans' && (G.st === 'tq' || G.st === 'cq')) {
      if (!G.who.includes(p) || G.ans[p]) return false;
      let v = a.v;
      if (G.st === 'tq') { v = Number(v); if (!isFinite(v)) return false; v = Math.round(v * 10) / 10; if (Math.abs(v) > 1e12) return false; }
      else { v = v | 0; if (v < 0 || v > 3) return false; }
      G.ans[p] = { v, t: Math.max(0, Math.min(G.dur, now - G.t0)) };
      G.seq++;
      return true;
    }
    if (a.t === 'pick' && G.st === 'pick' && p === G.cur) {
      const r = a.r | 0;
      if (!legalPicks(G, p).includes(r)) return false;
      doPick(G, p, r, now, Q, false);
      return true;
    }
    if (a.t === 'pick' && G.st === 'atk' && p === G.cur) {
      const r = a.r | 0;
      if (!legalTargets(G, p).includes(r)) return false;
      startAttack(G, r, now, Q, false);
      return true;
    }
    return false;
  }
  const allIn = (G) => (G.st === 'tq' || G.st === 'cq') && G.who.every((p) => G.ans[p]);

  // Időtúllépés / továbblépés. rng: gépi automatikus választáshoz.
  function next(G, now, Q, rng) {
    rng = rng || rng0;
    switch (G.st) {
      case 'intro': startExpRound(G, now, Q); break;
      case 'tq': {
        const list = rankTip(G);
        G.rank = list;
        list.forEach((x, i) => { const pl = G.players[x.p]; pl.st.tipT++; if (i === 0 && x.v != null) pl.st.tipW++; });
        if (G.phase === 'expand') {
          const fr = freeList(G).length;
          let left = fr;
          G.pq = [];
          list.forEach((x, i) => {
            const n = Math.min(left, G.rules.picks[i] || 0);
            x.picks = n; left -= n;
            if (n > 0) G.pq.push({ p: x.p, n, done: 0 });
          });
        } else {
          // csata döntetlen-feloldó: a közelebbi nyer
          const w = list[0];
          G.duel.tb = w.v != null ? w.p : -1;
          list.forEach((x, i) => { x.win = i === 0 && x.v != null; });
        }
        setSt(G, 'trev', now);
        break;
      }
      case 'trev':
        if (G.phase === 'expand') nextPick(G, now, Q);
        else resolveDuel(G, now);
        break;
      case 'pick': {
        const r = Bot.pick(G, G.cur, rng);
        if (r < 0) { G.pq.shift(); nextPick(G, now, Q); } else doPick(G, G.cur, r, now, Q, true);
        break;
      }
      case 'phase':
        G.phase = 'battle'; G.bRound = 1; G.order = battleOrder(G); G.bi = 0;
        emit(G, { t: 'bround', n: 1 });
        beginTurn(G, now);
        break;
      case 'atk': {
        const r = Bot.target(G, G.cur, rng);
        if (r < 0) { G.bi++; beginTurn(G, now); } else startAttack(G, r, now, Q, true);
        break;
      }
      case 'cq': {
        const D = G.duel, c = G.q.c;
        for (const p of G.who) {
          const ok = !!G.ans[p] && G.ans[p].v === c;
          const s = G.players[p].st;
          s.chT++;
          if (ok) { s.chOk++; s.streak++; s.best = Math.max(s.best, s.streak); } else s.streak = 0;
          if (p === D.a) D.aOk = ok; else D.dOk = ok;
        }
        setSt(G, 'crev', now);
        break;
      }
      case 'crev': {
        const D = G.duel;
        if (D.aOk && D.dOk) startTip(G, [D.a, D.d], now, Q);
        else resolveDuel(G, now);
        break;
      }
      case 'res': {
        const D = G.duel;
        if (G.res && G.res.cont && D && !G.players[D.d].out && !G.players[D.a].out && G.own[D.r] === D.d) {
          G.duel = { a: D.a, d: D.d, r: D.r, aOk: null, dOk: null, tb: null, auto: D.auto, castle: true, n: (D.n || 1) + 1 };
          G.res = null;
          emit(G, { t: 'siege', p: D.a, d: D.d, r: D.r, n: G.duel.n });
          startChoice(G, [D.a, D.d], now, Q);
          break;
        }
        G.bi++;
        beginTurn(G, now);
        break;
      }
      default: return false;
    }
    return true;
  }

  // ---------- nyilvános nézet ----------
  // A helyes választ (G.q.v / G.q.c) csak a felfedés lépéseiben tartalmazza.
  function view(G, now) {
    const P = G.players.map((p, i) => ({
      n: p.name, k: p.kind === 'bot' ? 'b' : 'h', lvl: p.lvl, pid: p.pid, sc: score(G, i), def: p.def, tw: p.towers, out: p.out,
      ca: p.castle, auto: p.auto, off: !!p.off, reg: owned(G, i).length,
    }));
    const V = {
      v: 1, map: G.map, seq: G.seq, eseq: G.eseq, ev: G.lastEv || [], phase: G.phase, st: G.st,
      rem: Math.max(0, G.t0 + G.dur - now), dur: G.dur,
      round: G.round, rounds: G.rounds, final: G.final, bRound: G.bRound, bRounds: G.bRounds, bi: G.bi, order: G.order,
      ps: P, own: G.own, val: G.val, cap: G.cap, cur: G.cur, tgt: G.tgt, who: G.who,
      ansd: G.who.map((p) => !!G.ans[p]), qn: G.qn,
    };
    if (G.q && (G.st === 'tq' || G.st === 'trev' || G.st === 'cq' || G.st === 'crev')) {
      V.q = { k: G.q.k, text: G.q.text, cat: G.q.cat };
      if (G.q.k === 'tip') V.q.unit = G.q.unit; else V.q.a = G.q.a;
      if (G.st === 'trev') {
        V.q.v = G.q.v;
        V.rank = G.rank.map((x) => ({ p: x.p, v: x.v, t: x.t, d: x.d === Infinity ? null : x.d, picks: x.picks, win: x.win }));
      }
      if (G.st === 'crev') { V.q.c = G.q.c; V.ans = {}; for (const p of G.who) V.ans[p] = G.ans[p] ? G.ans[p].v : null; }
    }
    if (G.st === 'pick') { V.picks = G.pq.length ? { n: G.pq[0].n, done: G.pq[0].done } : null; V.pq = G.pq.map((x) => ({ p: x.p, n: x.n })); V.legal = legalPicks(G, G.cur); }
    if (G.st === 'atk') V.legal = legalTargets(G, G.cur);
    if (G.duel) V.duel = { a: G.duel.a, d: G.duel.d, r: G.duel.r, castle: G.duel.castle, n: G.duel.n || 1, aOk: G.st === 'cq' ? null : G.duel.aOk, dOk: G.st === 'cq' ? null : G.duel.dOk, tb: G.st === 'trev' || G.st === 'res' ? G.duel.tb : null };
    if (G.res) V.res = G.res;
    if (G.st === 'end') V.final = finalStats(G);
    return V;
  }
  function finalStats(G) {
    const list = G.players.map((pl, i) => ({
      p: i, sc: score(G, i), reg: owned(G, i).length, out: pl.out, def: pl.def,
      pct: pl.st.chT ? Math.round((100 * pl.st.chOk) / pl.st.chT) : null, chT: pl.st.chT, chOk: pl.st.chOk, best: pl.st.best,
      tipW: pl.st.tipW, tipT: pl.st.tipT, atk: pl.st.atk, atkW: pl.st.atkW,
    }));
    list.sort((a, b) => (b.sc - a.sc) || (b.reg - a.reg) || (a.p - b.p));
    return list;
  }

  // ---------- kérdésválasztó (a házigazdánál) ----------
  function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967296; }
  function makeQ(bank, rng) {
    rng = rng || rng0;
    const pools = {};
    function pool(kind, map) {
      const k = kind + map;
      if (pools[k]) return pools[k];
      const src = (kind === 'tip' ? bank.tip : bank.choice) || [];
      const idx = [];
      const usOnly = [];
      src.forEach((q, i) => {
        const m = q.m || '*';
        if (map === 'hu' && m === 'us') return;
        if (map === 'us' && m === 'hu') return;
        if (map === 'us' && m === 'us') usOnly.push(i); else idx.push(i);
      });
      return (pools[k] = { gen: idx, us: usOnly });
    }
    function draw(G, kind) {
      const P = pool(kind, G.map);
      const used = G.used[kind === 'tip' ? 'tip' : 'ch'];
      const usedS = new Set(used);
      const src = (kind === 'tip' ? bank.tip : bank.choice) || [];
      const pickFrom = (arr) => {
        const f = arr.filter((i) => !usedS.has(i));
        if (!f.length) return -1;
        // évenkénti súlyozás (pl. Közélet-csomag: bank.yw = { 2026: 50, 2021: 5, ... })
        if (bank.yw) {
          const by = {};
          f.forEach((i) => { const y = src[i].y; if (bank.yw[y] > 0) (by[y] = by[y] || []).push(i); });
          const ys = Object.keys(by);
          if (ys.length) {
            const tot = ys.reduce((a, y) => a + bank.yw[y], 0);
            let r = rng() * tot, y = ys[ys.length - 1];
            for (const k of ys) { r -= bank.yw[k]; if (r < 0) { y = k; break; } }
            const g = by[y];
            return g[Math.floor(rng() * g.length)];
          }
        }
        return f[Math.floor(rng() * f.length)];
      };
      let i = -1;
      if (G.map === 'us' && P.us.length && rng() < 0.45) i = pickFrom(P.us);
      if (i < 0) i = pickFrom(P.gen);
      if (i < 0) i = pickFrom(P.us);
      if (i < 0) { used.length = 0; const all = P.gen.concat(P.us); i = all[Math.floor(rng() * all.length)]; }
      used.push(i);
      return i;
    }
    return {
      tip(G) { const i = draw(G, 'tip'); const q = bank.tip[i]; return { q: q.q, v: q.v, u: q.u, c: q.c, d: q.d, id: 't' + i }; },
      choice(G) {
        const i = draw(G, 'ch'); const q = bank.choice[i];
        const order = shuffle([0, 1, 2, 3], rng);
        return { q: q.q, a: order.map((k) => q.a[k]), c: order.indexOf(0), cat: q.c, d: q.d, id: 'c' + i };
      },
    };
  }

  // ---------- gépi játékos ----------
  const Bot = {
    ease(q) { if (q.d) return Math.max(0, Math.min(1, (3 - q.d) / 2)); return hash(q.text || ''); },
    // választós kérdés: {v: index, t: ms}
    choice(q, lvl, rng) {
      rng = rng || rng0;
      const L = LV[lvl] || LV[1];
      const e = Bot.ease(q);
      const p = Math.max(0.08, Math.min(0.97, L.p + (e - 0.5) * 0.36));
      const ok = rng() < p;
      let v = q.c;
      if (!ok) { const w = [0, 1, 2, 3].filter((x) => x !== q.c); v = w[Math.floor(rng() * 3)]; }
      const t = (1900 + rng() * 4200 + (ok ? 0 : rng() * 2500) + (1 - e) * 1800) * L.sp;
      return { v, t: Math.min(t, DUR.cq - 400) };
    },
    tip(q, lvl, rng) {
      rng = rng || rng0;
      const L = LV[lvl] || LV[1];
      const e = Bot.ease(q);
      const v = q.v;
      const year = Number.isInteger(v) && v >= 1000 && v <= 2030 && !q.unit;
      let g = v;
      const k = 1.45 - e * 0.9;
      if (year) g = Math.round(v + gauss(rng) * L.ys * k);
      else {
        g = v + gauss(rng) * Math.max(Math.abs(v), 1) * L.sig * k;
        if (v > 0 && g < 0) g = Math.abs(g) * 0.3;
        if (Number.isInteger(v)) g = Math.round(g);
        else g = Math.round(g * 10) / 10;
        // kerek számok, mint egy ember
        if (Math.abs(g) >= 200 && rng() < 0.55) { const m = Math.pow(10, Math.floor(Math.log10(Math.abs(g))) - 1); g = Math.round(g / m) * m; }
      }
      const t = (3600 + rng() * 6200 + (1 - e) * 2000) * L.sp;
      return { v: g, t: Math.min(t, DUR.tq - 500) };
    },
    pick(G, p, rng) {
      rng = rng || rng0;
      const L = legalPicks(G, p);
      if (!L.length) return -1;
      const cs = G.players[p].castle;
      const dc = cs >= 0 ? bfs(G, cs) : null;
      let best = -1, bs = -1e9;
      for (const r of L) {
        let s = 0;
        for (const x of adj(G, r)) { if (G.own[x] === p) s += 10; else if (G.own[x] < 0) s += 3; else s -= 4; }
        if (dc) s -= dc[r] * 2;
        s += rng() * 7;
        if (s > bs) { bs = s; best = r; }
      }
      return best;
    },
    target(G, p, rng) {
      rng = rng || rng0;
      const L = legalTargets(G, p);
      if (!L.length) return -1;
      let best = -1, bs = -1e9;
      for (const r of L) {
        const d = G.own[r], dp = G.players[d];
        let s = G.val[r] / 50;
        if (castleOf(G, r) === d) s += dp.towers === 1 ? 14 : dp.towers === 2 ? 3 : -2;
        const rate = dp.st.chT ? dp.st.chOk / dp.st.chT : 0.6;
        s += (0.65 - rate) * 8;
        if (dp.kind === 'bot') s += (1 - dp.lvl) * 1.5;
        for (const x of adj(G, r)) if (G.own[x] === p) s += 1.2;
        s += rng() * 5;
        if (s > bs) { bs = s; best = r; }
      }
      return best;
    },
  };

  // ---------- gyors szimuláció (teszthez): gép-gép játszmák ----------
  function simulate(opts) {
    const rng = mulberry(opts.seed || 1);
    const lv = opts.lvls || [0, 1, 2];
    const G = newGame({ map: opts.map, bRounds: opts.bRounds, players: lv.map((l, i) => ({ name: 'Gép ' + (i + 1), kind: 'bot', lvl: l })) }, rng);
    const Q = makeQ(opts.bank, rng);
    let now = 0, steps = 0;
    const errors = [];
    while (!G.ended && steps < 5000) {
      steps++;
      if (G.st === 'tq' || G.st === 'cq') {
        for (const p of G.who) {
          if (rng() < (opts.skip || 0)) continue; // néha nem válaszol
          const a = G.st === 'tq' ? Bot.tip(G.q, G.players[p].lvl, rng) : Bot.choice(G.q, G.players[p].lvl, rng);
          act(G, p, { t: 'ans', v: a.v }, now + a.t, Q);
        }
      } else if ((G.st === 'pick' || G.st === 'atk') && rng() < 0.85) {
        const r = G.st === 'pick' ? Bot.pick(G, G.cur, rng) : Bot.target(G, G.cur, rng);
        if (!act(G, G.cur, { t: 'pick', r }, now, Q)) errors.push('illegal bot pick ' + G.st);
        G.ev.length = 0;
        continue;
      }
      now += G.dur || 1;
      next(G, now, Q, rng);
      G.ev.length = 0;
      // invariánsok
      const al = alive(G);
      for (const p of al) if (G.own[G.players[p].castle] !== p) errors.push('castle owner mismatch');
      for (let i = 0; i < G.n; i++) if (G.own[i] >= 0 && G.players[G.own[i]].out) errors.push('out player owns region');
      if (G.phase === 'battle' && freeList(G).length) errors.push('free region in battle');
    }
    if (!G.ended) errors.push('did not end in ' + steps + ' steps');
    const fin = finalStats(G);
    const tot = fin.reduce((a, x) => a + x.sc, 0);
    const sumVal = G.val.reduce((a, b) => a + b, 0) + G.players.reduce((a, p) => a + p.def, 0);
    if (tot !== sumVal) errors.push('score mismatch');
    return { G, fin, steps, errors, now };
  }

  const E = { DUR, RULES, LV, LV_NAMES, setMaps, newGame, act, next, allIn, view, legalPicks, legalTargets, score, owned, freeList, alive, castleOf, finalStats, makeQ, Bot, simulate, mulberry, shuffle };
  if (typeof module !== 'undefined' && module.exports) module.exports = E; else root.TH_E = E;
})(this);
