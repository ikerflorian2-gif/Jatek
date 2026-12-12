// Filmpillanat — szabálymotor (tiszta logika, DOM nélkül).
(function () {
  'use strict';
  const SOLO_FILMS = 10;
  const MAX_CLIPS = 3;
  const RECENT_MAX = 60;
  const COLORS = ['#F87171', '#60A5FA', '#4ADE80', '#FACC15', '#C084FC', '#2DD4BF', '#FB923C', '#F472B6'];

  const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

  // Nyers pakli -> egységes filmek: { id (yt), f, fo, y, hu }
  function normalize(deck) {
    const out = [];
    const seenId = new Set(), seenT = new Set();
    (Array.isArray(deck) ? deck : []).forEach((e) => {
      if (!e || typeof e !== 'object') return;
      const id = String(e.yt || '').trim();
      const y = parseInt(e.y, 10);
      const f = String(e.f || e.fo || '').trim();
      if (!/^[A-Za-z0-9_-]{11}$/.test(id) || !f || !isFinite(y)) return;
      const tk = norm(f) + '|' + y;
      if (seenId.has(id) || seenT.has(tk)) return;
      seenId.add(id); seenT.add(tk);
      out.push({ id, f, fo: String(e.fo || f).trim(), y, hu: !!e.hu });
    });
    return out;
  }

  // Ugyanaz a film? (azonos videó, vagy azonos cím)
  function sameFilm(a, b) {
    if (!a || !b) return false;
    if (a.id === b.id) return true;
    const af = norm(a.f), bf = norm(b.f), ao = norm(a.fo), bo = norm(b.fo);
    return af === bf || (ao && ao === bo) || af === bo || ao === bf;
  }
  const showsOrig = (c) => !!c.fo && norm(c.fo) !== norm(c.f);

  // Beállítások szerinti szűrés. set: { from, to, src:'hu'|'int'|'mix' }
  function pool(films, set) {
    const from = set.from || 0, to = set.to || 9999;
    return films.filter((c) => c.y >= from && c.y <= to && (set.src === 'hu' ? c.hu : set.src === 'int' ? !c.hu : true));
  }

  function shuffle(a, rng) {
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }

  // Következő film: nem volt még ebben a játékban, nem rossz, lehetőleg nem volt mostanában.
  // ctx: { films, set, recent:[id], bad:{id:true}, rng }
  function pickFilm(S, ctx) {
    const rng = ctx.rng || Math.random;
    const bad = ctx.bad || {};
    let cand = pool(ctx.films, S.set).filter((c) => !bad[c.id]);
    if (!cand.length) cand = pool(ctx.films, S.set);
    if (!cand.length) return null;
    const used = new Set(S.used);
    let fresh = cand.filter((c) => !used.has(c.id));
    if (!fresh.length) {
      // elfogyott: az ebben a játékban legrégebben látottak jöhetnek újra
      const order = new Map(S.used.map((id, i) => [id, i]));
      fresh = cand.filter((c) => !S.film || c.id !== S.film.id);
      if (!fresh.length) fresh = cand;
      fresh = fresh.sort((a, b) => (order.has(a.id) ? order.get(a.id) : -1) - (order.has(b.id) ? order.get(b.id) : -1)).slice(0, Math.max(1, Math.ceil(fresh.length / 2)));
      return shuffle(fresh, rng)[0];
    }
    const rpos = new Map((ctx.recent || []).map((id, i) => [id, i]));
    const notRecent = fresh.filter((c) => !rpos.has(c.id));
    if (notRecent.length) return shuffle(notRecent.slice(), rng)[0];
    // mind volt mostanában: a legrégebben látottak közül sorsolunk
    const sorted = fresh.slice().sort((a, b) => rpos.get(a.id) - rpos.get(b.id));
    const head = sorted.slice(0, Math.max(1, Math.ceil(sorted.length / 3)));
    return shuffle(head, rng)[0];
  }

  // 3 kamu válasz: lehetőleg ±10 év és azonos eredet (magyar / külföldi).
  function distractors(film, films, rng) {
    rng = rng || Math.random;
    const tiers = [[], [], [], []];
    films.forEach((c) => {
      if (sameFilm(c, film)) return;
      const near = Math.abs(c.y - film.y) <= 10, orig = c.hu === film.hu;
      tiers[near && orig ? 0 : orig ? 1 : near ? 2 : 3].push(c);
    });
    const out = [];
    tiers.forEach((t) => {
      shuffle(t, rng).forEach((c) => {
        if (out.length >= 3) return;
        if (out.some((o) => sameFilm(o, c))) return;
        out.push(c);
      });
    });
    return out;
  }

  const brief = (c) => ({ id: c.id, f: c.f, fo: c.fo, y: c.y, hu: c.hu });

  // Új játék. o: { mode:'solo'|'party', names:[...], rounds, ans:'choice'|'honor', set:{from,to,src} }
  function newGame(o) {
    const solo = o.mode === 'solo';
    const names = solo ? ['Te'] : o.names;
    return {
      v: 1,
      mode: solo ? 'solo' : 'party',
      ans: o.ans === 'honor' ? 'honor' : 'choice',
      set: { from: o.set.from, to: o.set.to, src: o.set.src },
      rounds: solo ? SOLO_FILMS : o.rounds,
      players: names.map((n, i) => ({ name: n, color: COLORS[i % COLORS.length], sc: 0, t3: 0, hits: 0 })),
      round: 0, cur: 0, turn: 0,
      used: [],
      film: null, opts: [], clips: 0, starts: [],
      phase: 'ready', // ready | guess | judge (becsületből) | reveal | over
      pick: null, ok: null, pts: 0,
      over: false,
    };
  }

  const turnsTotal = (S) => S.rounds * S.players.length;

  // Film beállítása az aktuális körhöz.
  function setFilm(S, film, ctx) {
    S.film = brief(film);
    S.opts = shuffle([S.film].concat(distractors(film, ctx.films, ctx.rng).map(brief)), ctx.rng || Math.random);
    S.clips = 0; S.starts = []; S.phase = 'ready'; S.pick = null; S.ok = null; S.pts = 0;
    S.used = S.used.filter((id) => id !== film.id); S.used.push(film.id);
  }

  const pointsFor = (clips) => Math.max(1, Math.min(MAX_CLIPS, 4 - Math.max(1, clips)));

  // Válasz kiértékelése. ok: eltalálta-e.
  function answer(S, ok, pickId) {
    if (S.phase !== (S.ans === 'honor' ? 'judge' : 'guess')) return 0;
    const p = S.players[S.cur];
    S.ok = !!ok; S.pick = pickId == null ? null : pickId;
    S.pts = ok ? pointsFor(S.clips) : 0;
    p.sc += S.pts;
    if (ok) p.hits++;
    if (S.pts === 3) p.t3++;
    S.phase = 'reveal';
    return S.pts;
  }

  // Továbblépés a következő játékosra / körre. Igaz, ha vége a játéknak.
  function advance(S) {
    S.turn++;
    if (S.turn >= turnsTotal(S)) { S.over = true; S.phase = 'over'; return true; }
    S.cur = S.turn % S.players.length;
    S.round = Math.floor(S.turn / S.players.length);
    S.film = null; S.opts = []; S.clips = 0; S.starts = []; S.phase = 'ready'; S.pick = null; S.ok = null; S.pts = 0;
    return false;
  }

  // Sorrend: pont, döntetlennél a 3 pontos találatok száma.
  function standings(S) {
    const list = S.players.map((p, i) => Object.assign({ i }, p));
    list.sort((a, b) => b.sc - a.sc || b.t3 - a.t3 || a.i - b.i);
    let rank = 0;
    list.forEach((p, k) => {
      if (k === 0 || p.sc !== list[k - 1].sc || p.t3 !== list[k - 1].t3) rank = k;
      p.rank = rank;
    });
    return list;
  }

  // Véletlen kezdőpont a videó 20–70%-a között, lehetőleg távol a korábbiaktól.
  function pickStart(dur, prev, rng) {
    rng = rng || Math.random;
    const lo = dur * 0.2, hi = Math.max(lo, Math.min(dur * 0.7, dur - 6));
    let best = lo + rng() * (hi - lo), bestGap = -1;
    for (let k = 0; k < 12; k++) {
      const t = lo + rng() * (hi - lo);
      const gap = prev.length ? Math.min.apply(null, prev.map((p) => Math.abs(p - t))) : 999;
      if (gap >= 10) return Math.round(t * 10) / 10;
      if (gap > bestGap) { bestGap = gap; best = t; }
    }
    return Math.round(best * 10) / 10;
  }

  function pushRecent(recent, id) {
    const r = recent.filter((x) => x !== id);
    r.push(id);
    return r.slice(-RECENT_MAX);
  }

  window.FP_E = {
    SOLO_FILMS, MAX_CLIPS, RECENT_MAX, COLORS,
    normalize, pool, sameFilm, showsOrig, shuffle, pickFilm, distractors, newGame, setFilm,
    pointsFor, answer, advance, standings, pickStart, pushRecent, turnsTotal,
  };
})();
