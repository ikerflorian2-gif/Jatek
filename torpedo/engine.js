// Torpedó — szabálymotor és gépi játékos (böngészőben window.TPEngine, Node-ban require()).
// Tábla: 10×10, mezőindex = sor * 10 + oszlop (A–J oszlopok, 1–10 sorok).
// Jelölések egy táblán (amit a lövő lát): 0 ismeretlen, 1 mellé, 2 találat, 3 elsüllyedt hajó, 4 víz (süllyedés körül automatikusan).
'use strict';
(function (root) {
  const N = 10, CELLS = 100;
  const FLEET = [
    { id: 0, len: 5, name: 'Anyahajó' },
    { id: 1, len: 4, name: 'Csatahajó' },
    { id: 2, len: 3, name: 'Cirkáló' },
    { id: 3, len: 3, name: 'Tengeralattjáró' },
    { id: 4, len: 2, name: 'Romboló' },
  ];
  const TOTAL = FLEET.reduce((t, s) => t + s.len, 0);
  const COLS = 'ABCDEFGHIJ';
  const label = (i) => COLS[i % N] + (((i / N) | 0) + 1);

  // ---- hajók ----
  // hajó: { id, len, r, c, d } — d: 0 vízszintes, 1 függőleges
  function cellsOf(s) {
    const out = [];
    for (let k = 0; k < s.len; k++) out.push(s.d ? (s.r + k) * N + s.c : s.r * N + s.c + k);
    return out;
  }
  function inBounds(s) {
    if (s.r < 0 || s.c < 0) return false;
    return s.d ? (s.r + s.len <= N && s.c < N) : (s.c + s.len <= N && s.r < N);
  }
  // 8-szomszédság (és maga a mező)
  const NB8 = [];
  const NB4 = [];
  for (let i = 0; i < CELLS; i++) {
    const r = (i / N) | 0, c = i % N, a = [], b = [];
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
      const rr = r + dr, cc = c + dc;
      if (rr < 0 || cc < 0 || rr >= N || cc >= N) continue;
      if (dr || dc) a.push(rr * N + cc);
      if ((dr === 0) !== (dc === 0)) b.push(rr * N + cc);
    }
    NB8.push(a); NB4.push(b);
  }
  // occupancy rács: hajó id+1 a mezőn, 0 üres
  function occGrid(ships, skipId) {
    const g = new Int8Array(CELLS);
    for (const s of ships) if (s && s.id !== skipId) for (const i of cellsOf(s)) g[i] = s.id + 1;
    return g;
  }
  // lerakható-e s a többi hajó mellé (touch: érintkezhetnek-e)
  function canPlace(ships, s, touch) {
    if (!inBounds(s)) return false;
    const g = occGrid(ships, s.id);
    for (const i of cellsOf(s)) {
      if (g[i]) return false;
      if (!touch) for (const j of NB8[i]) if (g[j]) return false;
    }
    return true;
  }
  // tiltott mezők (foglalt vagy szomszédos) a hajó lerakásához — a felülethez
  function blockedCells(ships, skipId, touch) {
    const g = occGrid(ships, skipId), b = new Uint8Array(CELLS);
    for (let i = 0; i < CELLS; i++) if (g[i]) { b[i] = 1; if (!touch) for (const j of NB8[i]) b[j] = 1; }
    return b;
  }
  function randomFleet(rng, touch) {
    rng = rng || Math.random;
    for (let attempt = 0; attempt < 200; attempt++) {
      const ships = [];
      let ok = true;
      for (const f of FLEET) {
        let placed = false;
        for (let t = 0; t < 300 && !placed; t++) {
          const d = rng() < 0.5 ? 0 : 1;
          const s = { id: f.id, len: f.len, d, r: (rng() * (d ? N - f.len + 1 : N)) | 0, c: (rng() * (d ? N : N - f.len + 1)) | 0 };
          if (canPlace(ships, s, touch)) { ships.push(s); placed = true; }
        }
        if (!placed) { ok = false; break; }
      }
      if (ok) return ships;
    }
    throw new Error('randomFleet failed');
  }
  function validFleet(ships, touch) {
    if (!Array.isArray(ships) || ships.length !== FLEET.length) return false;
    for (const f of FLEET) {
      const s = ships.find((x) => x && x.id === f.id);
      if (!s || s.len !== f.len || (s.d !== 0 && s.d !== 1)) return false;
      if (!canPlace(ships, s, touch)) return false;
    }
    return true;
  }
  const cleanShip = (s) => ({ id: s.id, len: s.len, r: s.r, c: s.c, d: s.d });

  // ---- lövés ----
  function newMarks() { return new Array(CELLS).fill(0); }
  // A tábla gazdája dönti el a lövés eredményét (online módban a saját telefonja).
  function resolve(ships, marks, idx) {
    const s = ships.find((x) => cellsOf(x).includes(idx));
    if (!s) return { idx, res: 'miss' };
    const cs = cellsOf(s);
    const sunk = cs.every((i) => i === idx || marks[i] === 2 || marks[i] === 3);
    if (!sunk) return { idx, res: 'hit' };
    // marad-e még hajó
    const left = ships.some((x) => x.id !== s.id && !cellsOf(x).every((i) => marks[i] === 2 || marks[i] === 3));
    return { idx, res: 'sunk', ship: cleanShip(s), all: !left };
  }
  // Az eredmény bejegyzése a jelölésekbe; visszaadja az automatikusan vízzé jelölt mezőket.
  function applyMarks(marks, r, touch) {
    const auto = [];
    if (r.res === 'miss') { marks[r.idx] = 1; return auto; }
    marks[r.idx] = 2;
    if (r.res === 'sunk' && r.ship) {
      const cs = cellsOf(r.ship);
      for (const i of cs) marks[i] = 3;
      if (!touch) for (const i of cs) for (const j of NB8[i]) if (marks[j] === 0) { marks[j] = 4; auto.push(j); }
    }
    return auto;
  }

  // ---- játszma ----
  // P[k]: a k. játékos táblája (az ő hajói és a rá leadott lövések). P[k].ships lehet null (online: a másik telefonon van).
  function newGame(opts) {
    opts = Object.assign({ again: true, touch: false }, opts || {});
    return {
      opts: { again: !!opts.again, touch: !!opts.touch },
      P: [0, 1].map(() => ({ ships: null, marks: newMarks(), sunk: [] })),
      st: [0, 1].map(() => ({ shots: 0, hits: 0, streak: 0, best: 0 })),
      turn: opts.first === 1 ? 1 : 0, over: false, winner: -1, n: 0, last: null,
    };
  }
  // shooter lő a másik táblára; r: kész eredmény (online), különben a gazda hajóiból számoljuk
  function shoot(G, idx, r) {
    if (G.over) return null;
    const by = G.turn, B = G.P[1 - by];
    if (!(idx >= 0 && idx < CELLS) || B.marks[idx] !== 0) return null;
    if (!r) { if (!B.ships) return null; r = resolve(B.ships, B.marks, idx); }
    r = { idx, res: r.res, ship: r.ship ? cleanShip(r.ship) : undefined };
    const auto = applyMarks(B.marks, r, G.opts.touch);
    const st = G.st[by];
    st.shots++;
    if (r.res !== 'miss') { st.hits++; st.streak++; st.best = Math.max(st.best, st.streak); } else st.streak = 0;
    if (r.res === 'sunk' && r.ship) B.sunk.push(r.ship);
    const win = B.sunk.length >= FLEET.length;
    const ev = { by, idx, res: r.res, ship: r.ship, auto, n: ++G.n };
    if (win) { G.over = true; G.winner = by; ev.win = true; }
    else if (r.res === 'miss' || !G.opts.again) G.turn = 1 - by;
    ev.next = G.turn;
    G.last = ev;
    return ev;
  }
  const remainingLens = (sunk) => {
    const gone = new Set((sunk || []).map((s) => s.id));
    return FLEET.filter((f) => !gone.has(f.id)).map((f) => f.len);
  };

  // ---- gépi játékos ----
  // level: 0 Könnyű (véletlen), 1 Normál (vadászat + célzás), 2 Nehéz (valószínűségi sűrűség + célzás)
  function unknownCells(marks) { const a = []; for (let i = 0; i < CELLS; i++) if (marks[i] === 0) a.push(i); return a; }
  const pickR = (a, rng) => a[(rng() * a.length) | 0];

  function aiNormal(marks, rng) {
    const hits = [];
    for (let i = 0; i < CELLS; i++) if (marks[i] === 2) hits.push(i);
    if (hits.length) {
      // összefüggő találatcsoportok
      const seen = new Set();
      const cand = [];
      for (const h of hits) {
        if (seen.has(h)) continue;
        const grp = [], st = [h]; seen.add(h);
        while (st.length) { const x = st.pop(); grp.push(x); for (const y of NB4[x]) if (marks[y] === 2 && !seen.has(y)) { seen.add(y); st.push(y); } }
        if (grp.length >= 2) {
          const rs = grp.map((i) => (i / N) | 0), cs = grp.map((i) => i % N);
          const horiz = rs.every((r) => r === rs[0]), vert = cs.every((c) => c === cs[0]);
          if (horiz) {
            const r = rs[0], c0 = Math.min(...cs) - 1, c1 = Math.max(...cs) + 1;
            if (c0 >= 0 && marks[r * N + c0] === 0) cand.push(r * N + c0);
            if (c1 < N && marks[r * N + c1] === 0) cand.push(r * N + c1);
          } else if (vert) {
            const c = cs[0], r0 = Math.min(...rs) - 1, r1 = Math.max(...rs) + 1;
            if (r0 >= 0 && marks[r0 * N + c] === 0) cand.push(r0 * N + c);
            if (r1 < N && marks[r1 * N + c] === 0) cand.push(r1 * N + c);
          }
        }
      }
      if (cand.length) return pickR(cand, rng);
      const nb = [];
      for (const h of hits) for (const y of NB4[h]) if (marks[y] === 0) nb.push(y);
      if (nb.length) return pickR(nb, rng);
    }
    return pickR(unknownCells(marks), rng);
  }

  // Valószínűségi sűrűség: minden még úszó hajó minden lehetséges helyzetét megszámoljuk,
  // ami összefér az eddigi lövésekkel. Ha vannak találatok, csak az azokat lefedő helyzetek számítanak.
  function density(marks, lens, touch) {
    const dens = new Float64Array(CELLS);
    const hitN = marks.reduce((t, m) => t + (m === 2 ? 1 : 0), 0);
    let any = false;
    for (const len of lens) {
      for (let d = 0; d < 2; d++) {
        for (let r = 0; r < (d ? N - len + 1 : N); r++) {
          for (let c = 0; c < (d ? N : N - len + 1); c++) {
            let ok = true, h = 0;
            const cs = [];
            for (let k = 0; k < len; k++) {
              const i = d ? (r + k) * N + c : r * N + c + k;
              const m = marks[i];
              if (m === 1 || m === 3 || m === 4) { ok = false; break; }
              if (m === 2) h++;
              cs.push(i);
            }
            if (!ok) continue;
            if (!touch) {
              // a hajó nem érhet másik (eltalált vagy elsüllyedt) hajót — a saját találatain kívül
              const r0 = Math.max(0, r - 1), r1 = Math.min(N - 1, d ? r + len : r + 1);
              const c0 = Math.max(0, c - 1), c1 = Math.min(N - 1, d ? c + 1 : c + len);
              for (let rr = r0; rr <= r1 && ok; rr++) for (let cc = c0; cc <= c1; cc++) {
                const inside = d ? (cc === c && rr >= r && rr < r + len) : (rr === r && cc >= c && cc < c + len);
                if (inside) continue;
                const m = marks[rr * N + cc];
                if (m === 2 || m === 3) { ok = false; break; }
              }
              if (!ok) continue;
            }
            if (hitN && !h) {
              // célzó módban a találatot nem érintő helyzetek csak kis súllyal számítanak
              for (const i of cs) dens[i] += 0.0001;
              continue;
            }
            const w = h ? Math.pow(40, h) : 1;
            for (const i of cs) if (marks[i] === 0) dens[i] += w;
            any = true;
          }
        }
      }
    }
    return { dens, any };
  }
  function aiHard(marks, lens, touch, rng) {
    const { dens } = density(marks, lens, touch);
    let best = -1, bi = [];
    for (let i = 0; i < CELLS; i++) {
      if (marks[i] !== 0) continue;
      const v = dens[i];
      if (v > best + 1e-9) { best = v; bi = [i]; } else if (Math.abs(v - best) <= 1e-9) bi.push(i);
    }
    if (!bi.length || best <= 0) return aiNormal(marks, rng);
    return pickR(bi, rng);
  }
  function aiPick(level, marks, sunk, touch, rng) {
    rng = rng || Math.random;
    if (level <= 0) return pickR(unknownCells(marks), rng);
    if (level === 1) return aiNormal(marks, rng);
    return aiHard(marks, remainingLens(sunk), touch, rng);
  }

  // ---- szimuláció (Node-ban a gép erejének méréséhez) ----
  function mulberry(seed) {
    let a = seed >>> 0;
    return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  function simulate(level, games, opts) {
    opts = opts || {};
    const rng = mulberry(opts.seed || 12345);
    const res = [];
    for (let g = 0; g < games; g++) {
      const ships = randomFleet(rng, !!opts.touch);
      const marks = newMarks(), sunk = [];
      let shots = 0;
      while (sunk.length < FLEET.length && shots < 100) {
        const idx = aiPick(level, marks, sunk, !!opts.touch, rng);
        const r = resolve(ships, marks, idx);
        applyMarks(marks, r, !!opts.touch);
        if (r.res === 'sunk') sunk.push(r.ship);
        shots++;
      }
      res.push(shots);
    }
    res.sort((a, b) => a - b);
    const avg = res.reduce((t, x) => t + x, 0) / res.length;
    return { level, games, avg: +avg.toFixed(2), median: res[res.length >> 1], min: res[0], max: res[res.length - 1] };
  }

  const E = { N, CELLS, FLEET, TOTAL, COLS, label, cellsOf, inBounds, canPlace, blockedCells, randomFleet, validFleet, cleanShip,
    newMarks, resolve, applyMarks, newGame, shoot, remainingLens, aiPick, density, simulate, mulberry, NB8, NB4 };
  if (typeof module !== 'undefined' && module.exports) module.exports = E;
  else root.TPEngine = E;
})(typeof window !== 'undefined' ? window : this);
