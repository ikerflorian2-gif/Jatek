// Időszalag — szabálymotor (tiszta logika, DOM nélkül).
(function () {
  'use strict';
  const TOK_MAX = 5;
  const TOK_START = 2;
  const SKIP_COST = 1, BUY_COST = 3, CH_COST = 1;
  const SOLO_LIVES = 3;

  let CARDS = new Map(); // kulcs -> kártya

  const keyOf = (c) => c.k + ':' + c.id + ':' + c.y;

  // A nyers pakliból egységes kártyák: { k:'z'|'f', id, t, a, y, hu, p, art, f, fo }
  function normalize(decks) {
    const out = { z: [], f: [] };
    const seen = new Set();
    const add = (k, e) => {
      if (!e || typeof e !== 'object') return;
      const y = parseInt(e.y, 10);
      if (!isFinite(y) || y < 1800 || y > 2100) return;
      if (!e.p && !e.id) return;
      const c = {
        k, id: e.id || 0, y,
        t: String(e.t || ''), a: String(e.a || ''),
        hu: !!e.hu, p: e.p || '', art: e.art || '',
      };
      if (k === 'f') { c.f = String(e.f || e.fo || ''); c.fo = String(e.fo || e.f || ''); if (!c.f) return; }
      else if (!c.t) return;
      if (e.u) c.u = String(e.u);
      const key = keyOf(c);
      if (seen.has(key)) return;
      seen.add(key);
      out[k].push(c);
    };
    if (decks) {
      (decks.zene || []).forEach((e) => add('z', e));
      (decks.film || []).forEach((e) => add('f', e));
    }
    CARDS = new Map();
    out.z.concat(out.f).forEach((c) => CARDS.set(keyOf(c), c));
    return out;
  }

  // Beállítások szerinti szűrés. opts: { mode:'zene'|'film'|'mix', from, to, src:'hu'|'int'|'mix' }
  function pool(norm, opts) {
    const from = opts.from || 0, to = opts.to || 9999;
    const inRange = (c) => c.y >= from && c.y <= to;
    // a „magyar / külföldi” szűrő csak a dalokra vonatkozik (a filmzenék mindig mehetnek)
    const srcOk = (c) => c.k !== 'z' || !opts.src || opts.src === 'mix' || (opts.src === 'hu' ? c.hu : !c.hu);
    let list = [];
    if (opts.mode !== 'film') list = list.concat(norm.z.filter((c) => inRange(c) && srcOk(c)));
    if (opts.mode !== 'zene') list = list.concat(norm.f.filter(inRange));
    return list;
  }

  function shuffle(a, rng) {
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }

  const card = (key) => CARDS.get(key) || null;
  const copy = (c) => JSON.parse(JSON.stringify(c));

  // ---------- idővonal ----------
  // gap: 0..n (0 = az első kártya elé, n = az utolsó után)
  function fits(tl, gap, y) {
    if (gap < 0 || gap > tl.length) return false;
    if (gap > 0 && tl[gap - 1].y > y) return false;
    if (gap < tl.length && tl[gap].y < y) return false;
    return true;
  }
  function goodGaps(tl, y) { const r = []; for (let g = 0; g <= tl.length; g++) if (fits(tl, g, y)) r.push(g); return r; }
  function insertSorted(tl, c) {
    let i = 0; while (i < tl.length && tl[i].y <= c.y) i++;
    tl.splice(i, 0, c); return i;
  }

  // ---------- játék ----------
  const COLORS = ['#F87171', '#60A5FA', '#4ADE80', '#FACC15', '#C084FC', '#2DD4BF', '#FB923C', '#F472B6'];

  function newGame(o, rng) {
    rng = rng || Math.random;
    const list = shuffle(pool(o.norm, o).slice(), rng);
    const s = {
      v: 1, solo: !!o.solo, mode: o.mode, target: o.target || 10,
      from: o.from, to: o.to, src: o.src,
      players: o.names.map((n, i) => ({ name: n, color: COLORS[i % COLORS.length], tl: [], tok: TOK_START })),
      cur: 0, turn: 0, deck: list.map(keyOf), used: 0,
      phase: 'handoff', card: null, gap: null, ch: [], chp: null, res: null,
      lives: o.solo ? SOLO_LIVES : 0, score: 0, over: false, winners: [],
    };
    // kezdőkártyák
    s.players.forEach((p) => {
      const c = draw(s); if (c) p.tl.push(c);
    });
    s.cur = o.solo ? 0 : Math.floor(rng() * s.players.length);
    return s;
  }

  function draw(s) {
    while (s.deck.length) {
      const k = s.deck.shift(); const c = card(k);
      s.used++;
      if (c) return copy(c);
    }
    return null;
  }

  const P = (s) => s.players[s.cur];

  function startTurn(s) {
    s.card = draw(s);
    s.gap = null; s.ch = []; s.chp = null; s.res = null;
    if (!s.card) { finish(s, true); return false; }
    s.phase = 'listen';
    return true;
  }

  function canSkip(s) { return s.phase === 'listen' && P(s).tok >= SKIP_COST; }
  function skip(s, free) {
    if (s.phase !== 'listen') return null;
    if (!free) { if (P(s).tok < SKIP_COST) return null; P(s).tok -= SKIP_COST; }
    const old = s.card;
    s.card = draw(s); s.gap = null;
    if (!s.card) finish(s, true);
    return old;
  }
  function canBuy(s) { return !s.solo && s.phase === 'listen' && P(s).tok >= BUY_COST && s.deck.length > 0; }
  function buy(s) {
    if (!canBuy(s)) return null;
    const c = draw(s); if (!c) return null;
    P(s).tok -= BUY_COST;
    const i = insertSorted(P(s).tl, c);
    return { card: c, index: i };
  }

  function place(s, gap) {
    if (s.phase !== 'listen' || gap == null || gap < 0 || gap > P(s).tl.length) return false;
    s.gap = gap; s.phase = 'placed';
    return true;
  }

  function challengers(s) {
    if (s.solo || s.phase !== 'placed') return [];
    const taken = new Set(s.ch.map((c) => c.p));
    return s.players.map((p, i) => i).filter((i) => i !== s.cur && s.players[i].tok >= CH_COST && !taken.has(i));
  }
  function freeChallengeGaps(s) {
    const used = new Set([s.gap].concat(s.ch.map((c) => c.g)));
    const r = []; for (let g = 0; g <= P(s).tl.length; g++) if (!used.has(g)) r.push(g);
    return r;
  }
  function challenge(s, p, gap) {
    if (challengers(s).indexOf(p) < 0) return false;
    if (freeChallengeGaps(s).indexOf(gap) < 0) return false;
    s.players[p].tok -= CH_COST;
    s.ch.push({ p, g: gap });
    return true;
  }

  // Felfedés: az eredmény alkalmazása
  function reveal(s) {
    if (s.phase !== 'placed') return null;
    const me = P(s), c = s.card;
    const ok = fits(me.tl, s.gap, c.y);
    const good = goodGaps(me.tl, c.y);
    let to = -1;
    if (ok) { to = s.cur; me.tl.splice(s.gap, 0, c); }
    else {
      const win = s.ch.find((x) => fits(me.tl, x.g, c.y));
      if (win) { to = win.p; insertSorted(s.players[win.p].tl, c); }
    }
    if (s.solo) { if (ok) s.score++; else s.lives--; }
    s.res = { ok, to, good, gap: s.gap, bonus: null };
    s.phase = 'reveal';
    return s.res;
  }

  function bonus(s, yes) {
    if (s.phase !== 'reveal' || !s.res || s.res.bonus != null) return false;
    s.res.bonus = !!yes;
    if (yes) P(s).tok = Math.min(TOK_MAX, P(s).tok + 1);
    return true;
  }

  // A kör vége: győzelem ellenőrzése, következő játékos.
  function endTurn(s) {
    if (s.phase !== 'reveal') return false;
    s.turn++;
    if (s.solo) {
      if (s.lives <= 0) { finish(s, false); return true; }
    } else {
      const best = Math.max.apply(null, s.players.map((p) => p.tl.length));
      if (best >= s.target) { finish(s, false); return true; }
      s.cur = (s.cur + 1) % s.players.length;
    }
    s.card = null; s.gap = null; s.ch = []; s.res = null;
    if (!s.deck.length) { finish(s, true); return true; }
    s.phase = 'handoff';
    return true;
  }

  function finish(s, empty) {
    s.over = true; s.phase = 'over'; s.empty = !!empty;
    const best = Math.max.apply(null, s.players.map((p) => p.tl.length));
    s.winners = s.solo ? [] : s.players.map((p, i) => i).filter((i) => s.players[i].tl.length === best);
  }

  // Gép-gép szimuláció (teszteléshez): véletlen döntésekkel végigjátszik egy játszmát.
  function simulate(norm, o, rng) {
    rng = rng || Math.random;
    const s = newGame(Object.assign({ norm }, o), rng);
    let guard = 0;
    while (!s.over && guard++ < 5000) {
      if (s.phase === 'handoff') { startTurn(s); continue; }
      if (s.phase === 'listen') {
        if (canBuy(s) && rng() < 0.3) buy(s);
        if (canSkip(s) && rng() < 0.1) { skip(s); if (s.over) break; }
        const n = P(s).tl.length;
        const smart = rng() < 0.6 ? goodGaps(P(s).tl, s.card.y) : null;
        place(s, smart ? smart[0] : Math.floor(rng() * (n + 1)));
        continue;
      }
      if (s.phase === 'placed') {
        const cs = challengers(s);
        if (cs.length && rng() < 0.4) {
          const fg = freeChallengeGaps(s);
          if (fg.length) challenge(s, cs[Math.floor(rng() * cs.length)], fg[Math.floor(rng() * fg.length)]);
        }
        reveal(s); continue;
      }
      if (s.phase === 'reveal') { bonus(s, rng() < 0.3); endTurn(s); continue; }
    }
    return s;
  }

  // Konzisztencia-ellenőrzés: minden idővonal rendezett, zsetonok 0..5.
  function check(s) {
    const errs = [];
    s.players.forEach((p, i) => {
      for (let j = 1; j < p.tl.length; j++) if (p.tl[j - 1].y > p.tl[j].y) errs.push('rendezetlen idővonal: ' + i);
      if (p.tok < 0 || p.tok > TOK_MAX) errs.push('zseton: ' + i + '=' + p.tok);
    });
    return errs;
  }

  window.IDO_E = {
    TOK_MAX, TOK_START, SKIP_COST, BUY_COST, CH_COST, SOLO_LIVES, COLORS,
    normalize, pool, shuffle, keyOf, card, fits, goodGaps, insertSorted,
    newGame, draw, startTurn, canSkip, skip, canBuy, buy, place, challengers, freeChallengeGaps,
    challenge, reveal, bonus, endTurn, finish, simulate, check,
  };
})();
