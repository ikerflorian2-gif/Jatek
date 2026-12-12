// Filmpillanat — szabálymotor (tiszta logika, DOM nélkül).
(function () {
  'use strict';
  const SOLO_FILMS = 10;
  const FRAMES = 5;      // ennyi képkockát mutatunk filmenként
  const MIN_FRAMES = 3;  // ennél kevesebb betöltött kép esetén a film „rossz”
  const RECENT_MAX = 60;
  const COLORS = ['#F87171', '#60A5FA', '#4ADE80', '#FACC15', '#C084FC', '#2DD4BF', '#FB923C', '#F472B6'];

  const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

  // Képkocka-útvonal: <11 jeles videóazonosító>/<maxres|sd|hq|mq|üres><szám>
  const FR_RE = /^[A-Za-z0-9_-]{11}\/(maxres|sd|hq|mq)?[0-9]$/;

  // Nyers pakli -> egységes filmek: { id (yt), f, fo, y, hu, fr:[...] }
  // A játszható filmekhez legalább FRAMES képkocka kell (playable); a többi csak kamu válasznak jó.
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
      const fr = Array.isArray(e.fr) ? e.fr.map((x) => String(x || '').trim()).filter((x, i, a) => FR_RE.test(x) && a.indexOf(x) === i) : [];
      out.push({ id, f, fo: String(e.fo || f).trim(), y, hu: !!e.hu, fr });
    });
    return out;
  }
  const playable = (films) => films.filter((c) => c.fr && c.fr.length >= FRAMES);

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
  // Képkocka -> URL-ek, csökkenő felbontással (maxresN -> sdN -> hqN).
  function frameUrls(path) {
    const m = /^(.{11})\/(maxres|sd|hq|mq)?([0-9])$/.exec(path || '');
    if (!m) return [];
    const order = ['maxres', 'sd', 'hq'];
    const k = m[2] ? order.indexOf(m[2]) : -1;
    const kinds = k < 0 ? [m[2] || ''] : order.slice(k);
    return kinds.map((r) => 'https://i.ytimg.com/vi/' + m[1] + '/' + r + m[3] + '.jpg');
  }

  // Új játék. o: { mode:'solo'|'party', names:[...], rounds, ans:'choice'|'honor', set:{from,to,src} }
  function newGame(o) {
    const solo = o.mode === 'solo';
    const names = solo ? ['Te'] : o.names;
    return {
      v: 2,
      mode: solo ? 'solo' : 'party',
      ans: o.ans === 'honor' ? 'honor' : 'choice',
      set: { from: o.set.from, to: o.set.to, src: o.set.src },
      rounds: solo ? SOLO_FILMS : o.rounds,
      players: names.map((n, i) => ({ name: n, color: COLORS[i % COLORS.length], sc: 0, t5: 0, hits: 0 })),
      round: 0, cur: 0, turn: 0,
      used: [],
      film: null, opts: [], fr: [], seen: 0,
      phase: 'ready', // ready | guess | judge (becsületből) | reveal | over
      pick: null, ok: null, pts: 0,
      over: false,
    };
  }

  const turnsTotal = (S) => S.rounds * S.players.length;

  // Film beállítása az aktuális körhöz. A képkockák sorrendje véletlen (5–6 közül; a 6. tartalék).
  // ctx.all: a kamu válaszokhoz használható összes film (képkocka nélküliek is).
  function setFilm(S, film, ctx) {
    S.film = brief(film);
    S.opts = shuffle([S.film].concat(distractors(film, ctx.all || ctx.films, ctx.rng).map(brief)), ctx.rng || Math.random);
    S.fr = shuffle((film.fr || []).slice(), ctx.rng || Math.random);
    S.seen = 0; S.phase = 'ready'; S.pick = null; S.ok = null; S.pts = 0;
    S.used = S.used.filter((id) => id !== film.id); S.used.push(film.id);
  }

  // k. képkocka a legutóbbi látott: 6−k pont (5, 4, 3, 2, 1).
  const pointsFor = (seen) => Math.max(1, Math.min(FRAMES, FRAMES + 1 - Math.max(1, seen)));

  // Válasz kiértékelése. ok: eltalálta-e.
  function answer(S, ok, pickId) {
    if (S.phase !== (S.ans === 'honor' ? 'judge' : 'guess')) return 0;
    const p = S.players[S.cur];
    S.ok = !!ok; S.pick = pickId == null ? null : pickId;
    S.pts = ok ? pointsFor(S.seen) : 0;
    p.sc += S.pts;
    if (ok) p.hits++;
    if (S.pts === FRAMES) p.t5++;
    S.phase = 'reveal';
    return S.pts;
  }

  // Továbblépés a következő játékosra / körre. Igaz, ha vége a játéknak.
  function advance(S) {
    S.turn++;
    if (S.turn >= turnsTotal(S)) { S.over = true; S.phase = 'over'; return true; }
    S.cur = S.turn % S.players.length;
    S.round = Math.floor(S.turn / S.players.length);
    S.film = null; S.opts = []; S.fr = []; S.seen = 0; S.phase = 'ready'; S.pick = null; S.ok = null; S.pts = 0;
    return false;
  }

  // Sorrend: pont, döntetlennél az 5 pontos (első képkockás) találatok száma.
  function standings(S) {
    const list = S.players.map((p, i) => Object.assign({ i }, p));
    list.sort((a, b) => b.sc - a.sc || b.t5 - a.t5 || a.i - b.i);
    let rank = 0;
    list.forEach((p, k) => {
      if (k === 0 || p.sc !== list[k - 1].sc || p.t5 !== list[k - 1].t5) rank = k;
      p.rank = rank;
    });
    return list;
  }

  function pushRecent(recent, id) {
    const r = recent.filter((x) => x !== id);
    r.push(id);
    return r.slice(-RECENT_MAX);
  }

  window.FP_E = {
    SOLO_FILMS, FRAMES, MIN_FRAMES, RECENT_MAX, COLORS,
    normalize, playable, frameUrls, pool, sameFilm, showsOrig, shuffle, pickFilm, distractors, newGame, setFilm,
    pointsFor, answer, advance, standings, pushRecent, turnsTotal,
  };
})();
