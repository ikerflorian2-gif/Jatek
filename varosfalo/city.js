// Városfaló – véletlen város generálása egy magból.
// Csak számol (three.js nélkül), így a szimulációk Node-ban is futtathatók.
// Fontos: minden döntés csak az RNG-n és alapműveleteken múlik (nincs sin/cos/pow döntésben),
// hogy minden telefon pontosan ugyanazt a várost (és tárgysorrendet) kapja.

export const BASE_SIZE = 440;           // az 1× pálya oldala méterben (≈ 0,19 km²)
export const LIMITS = { static: 17000, cars: 520, people: 820 };
export const SW = 3;                     // járda szélessége
export const ROAD_W = 11, AVE_W = 16;

export function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
export function rngFrom(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function citySize(scale) { return Math.round(BASE_SIZE * Math.sqrt(clamp(scale, 0.5, 6))); }
export function cityInfo(scale) {
  const S = citySize(scale);
  return { S, km2: (S * S) / 1e6, blocks: Math.max(4, Math.round((S / 62) * (S / 62))) };
}

// ---------- Tárgytípusok ----------
export const T = {
  PERSON: 0, CAR: 1, TAXI: 2, VAN: 3, BUS: 4,
  HYDRANT: 5, CONE: 6, BIN: 7, BENCH: 8, LAMP: 9, SIGN: 10, MAILBOX: 11, KIOSK: 12, BUSSTOP: 13,
  BUSH: 14, TREE: 15, PINE: 16, FOUNTAIN: 17, STATUE: 18, SIGNAL: 19, PUMP: 20, CANOPY: 21,
  HOUSE: 22, SHOP: 23, FLATS: 24, OFFICE: 25, TOWER: 26, CHURCH: 27, STADIUM: 28, PETROLSHOP: 29,
  DUMPSTER: 30, CAFE: 31, PLAYGROUND: 32,
};
export const NTYPES = 33;
export const MOVER_TYPES = [T.PERSON, T.CAR, T.TAXI, T.VAN, T.BUS];
export const BUILDING = new Set([T.HOUSE, T.SHOP, T.FLATS, T.OFFICE, T.TOWER, T.CHURCH, T.STADIUM, T.PETROLSHOP, T.CANOPY]);
export const TYPE_NAME = ['ember', 'autó', 'taxi', 'kisbusz', 'busz', 'tűzcsap', 'bója', 'kuka', 'pad', 'lámpa', 'tábla', 'postaláda', 'trafik', 'buszmegálló',
  'bokor', 'fa', 'fenyő', 'szökőkút', 'szobor', 'jelzőlámpa', 'kút', 'benzinkút', 'ház', 'bolt', 'panelház', 'irodaház', 'felhőkarcoló', 'templom', 'stadion', 'shop',
  'konténer', 'kávézó', 'játszótér'];

export function fitRad(w, d) { const a = Math.max(w, d), b = Math.min(w, d); return 0.5 * (0.65 * a + 0.35 * b); }
export function ptsFor(type, w, d, h) {
  if (type === T.PERSON) return 1.2;
  let p = w * d * (1 + 0.28 * Math.sqrt(Math.max(h, 0.5)));
  if (type === T.STADIUM) p *= 0.6;
  return Math.max(0.6, p);
}

// ---------- Generátor ----------
export function generateCity(seed, mapScale, density) {
  const rng = rngFrom(seed);
  const R = (a, b) => a + (b - a) * rng();
  const RI = (a, b) => a + Math.floor(rng() * (b - a + 1));
  const pick = (arr) => arr[Math.floor(rng() * arr.length)];
  const S = citySize(mapScale);
  const dens = clamp(+density || 1, 0.2, 5);
  const style = RI(0, 2);
  const [bmin, bmax] = [[36, 52], [42, 64], [50, 76]][style];
  const aveEvery = RI(3, 4);

  function makeLines(aveOff, riverW) {
    const w = [ROAD_W], blocks = [];
    let used = ROAD_W;
    for (;;) {
      const b = R(bmin, bmax);
      const k = w.length;
      const ww = (k % aveEvery === aveOff) ? AVE_W : ROAD_W;
      if (used + b + ww > S && blocks.length >= 2) break;
      blocks.push(b); w.push(ww); used += b + ww;
      if (blocks.length > 60) break;
    }
    w[w.length - 1] = ROAD_W;
    let river = -1;
    if (riverW && blocks.length >= 4) {
      river = RI(2, blocks.length - 2);
      w[river] = riverW;
    }
    let sumW = 0; for (const x of w) sumW += x;
    let sumB = 0; for (const x of blocks) sumB += x;
    const sc = (S - sumW) / sumB;
    if (river >= 0 && bmin * sc < 30) { w[river] = (river % aveEvery === aveOff) ? AVE_W : ROAD_W; river = -1; sumW = 0; for (const x of w) sumW += x; }
    const sc2 = (S - sumW) / sumB;
    const c = [w[0] / 2];
    for (let i = 1; i < w.length; i++) c.push(c[i - 1] + w[i - 1] / 2 + blocks[i - 1] * sc2 + w[i] / 2);
    const ave = w.map((x, i) => x === AVE_W && i !== river);
    return { c, w, ave, river, n: blocks.length };
  }

  const hasRiver = S >= 300 && rng() < 0.55;
  const riverW = hasRiver ? Math.round(R(22, 32)) : 0;
  const bankW = 7;
  const X = makeLines(RI(1, aveEvery - 1), 0);
  const Z = makeLines(RI(1, aveEvery - 1), hasRiver ? riverW + bankW * 2 : 0);
  const nx = X.n, nz = Z.n;
  const jr = Z.river;   // a folyó ezen a Z-vonalon fut (x irányban)

  // tömbök
  const blk = [];
  for (let i = 0; i < nx; i++) {
    blk.push([]);
    for (let j = 0; j < nz; j++) {
      blk[i].push({ i, j, g: i * 1000 + j, x0: X.c[i] + X.w[i] / 2, x1: X.c[i + 1] - X.w[i + 1] / 2, z0: Z.c[j] + Z.w[j] / 2, z1: Z.c[j + 1] - Z.w[j + 1] / 2, kind: null });
    }
  }
  const cx0 = S * (0.5 + R(-0.14, 0.14)), cz0 = S * (0.5 + R(-0.14, 0.14));
  const bias = R(-0.1, 0.12);
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const b = blk[i][j];
    const mx = (b.x0 + b.x1) / 2 - cx0, mz = (b.z0 + b.z1) / 2 - cz0;
    const d = Math.sqrt(mx * mx + mz * mz) / (S * 0.5);
    b.u = 1 - d + R(-0.13, 0.13) + bias;
    b.kind = b.u > 0.6 ? 'down' : b.u > 0.3 ? 'mid' : 'res';
  }
  const groups = new Map();   // gid -> {blocks, x0,x1,z0,z1, kind}
  const free = (i, j) => i >= 0 && j >= 0 && i < nx && j < nz && !blk[i][j].used;
  const crossesRiver = (j1, j2) => jr >= 0 && ((j1 < jr && j2 >= jr) || (j2 < jr && j1 >= jr));
  function merge(cells, kind) {
    const g = cells[0][0] * 1000 + cells[0][1];
    for (const [i, j] of cells) { blk[i][j].g = g; blk[i][j].used = true; blk[i][j].kind = kind; }
    return g;
  }
  // tér (a központhoz legközelebbi tömb)
  let best = null, bd = 1e9;
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const b = blk[i][j]; const mx = (b.x0 + b.x1) / 2 - cx0, mz = (b.z0 + b.z1) / 2 - cz0; const d = mx * mx + mz * mz;
    if (d < bd) { bd = d; best = b; }
  }
  if (best && rng() < 0.75) {
    const cells = [[best.i, best.j]];
    if (rng() < 0.4 && free(best.i + 1, best.j)) cells.push([best.i + 1, best.j]);
    merge(cells, 'plaza');
  }
  // nagy park 2×2
  if (nx >= 4 && nz >= 4 && rng() < 0.55) {
    for (let t = 0; t < 30; t++) {
      const i = RI(0, nx - 2), j = RI(0, nz - 2);
      if (crossesRiver(j, j + 1)) continue;
      if (!free(i, j) || !free(i + 1, j) || !free(i, j + 1) || !free(i + 1, j + 1)) continue;
      merge([[i, j], [i + 1, j], [i, j + 1], [i + 1, j + 1]], 'park');
      break;
    }
  }
  // stadion (2 tömb a szélső gyűrűn)
  if (S >= 380 && rng() < 0.6) {
    for (let t = 0; t < 40; t++) {
      const horiz = rng() < 0.5;
      const i = RI(0, nx - (horiz ? 2 : 1)), j = RI(0, nz - (horiz ? 1 : 2));
      const i2 = horiz ? i + 1 : i, j2 = horiz ? j : j + 1;
      if (!(i === 0 || j === 0 || i2 === nx - 1 || j2 === nz - 1)) continue;
      if (crossesRiver(j, j2) || !free(i, j) || !free(i2, j2)) continue;
      const w = blk[i2][j2].x1 - blk[i][j].x0, d = blk[i2][j2].z1 - blk[i][j].z0;
      if (Math.min(w, d) < 44) continue;
      merge([[i, j], [i2, j2]], 'stadium');
      break;
    }
  }
  // templom a tér mellett, ha van
  if (rng() < 0.75) {
    const cand = [];
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) if (free(i, j) && blk[i][j].kind !== 'down') {
      let adj = 0;
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const n = blk[i + a] && blk[i + a][j + b]; if (n && n.kind === 'plaza') adj = 1; }
      cand.push([i, j, adj]);
    }
    const near = cand.filter((c) => c[2]);
    const c = near.length ? pick(near) : (cand.length ? pick(cand) : null);
    if (c) merge([[c[0], c[1]]], 'church');
  }
  // benzinkút sugárút mellett
  const nPetrol = S > 700 ? 2 : 1;
  for (let k = 0; k < nPetrol; k++) {
    if (rng() > 0.75) continue;
    for (let t = 0; t < 30; t++) {
      const i = RI(0, nx - 1), j = RI(0, nz - 1);
      if (!free(i, j) || blk[i][j].kind === 'down') continue;
      if (!(X.ave[i] || X.ave[i + 1] || Z.ave[j] || Z.ave[j + 1])) continue;
      blk[i][j].petrol = true; break;
    }
  }
  // kis parkok
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const b = blk[i][j];
    if (b.used) continue;
    if (b.kind !== 'down' && rng() < 0.09 && !b.petrol) { b.kind = 'park'; }
  }
  // csoportok
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const b = blk[i][j];
    let g = groups.get(b.g);
    if (!g) { g = { kind: b.kind, x0: b.x0, x1: b.x1, z0: b.z0, z1: b.z1, cells: [], petrol: !!b.petrol, u: b.u }; groups.set(b.g, g); }
    g.cells.push(b);
    g.x0 = Math.min(g.x0, b.x0); g.x1 = Math.max(g.x1, b.x1); g.z0 = Math.min(g.z0, b.z0); g.z1 = Math.max(g.z1, b.z1);
  }
  const sameG = (i1, j1, i2, j2) => blk[i1] && blk[i2] && blk[i1][j1] && blk[i2][j2] && blk[i1][j1].g === blk[i2][j2].g;
  // utcaszakaszok
  const segV = [];   // segV[i][j]: X-vonal i, Z j..j+1 között
  for (let i = 0; i <= nx; i++) { segV.push([]); for (let j = 0; j < nz; j++) segV[i].push(!(i > 0 && i < nx && sameG(i - 1, j, i, j))); }
  const segH = [];   // segH[j][i]: Z-vonal j, X i..i+1 között
  for (let j = 0; j <= nz; j++) { segH.push([]); for (let i = 0; i < nx; i++) segH[j].push(j !== jr && !(j > 0 && j < nz && sameG(i, j - 1, i, j))); }
  const bridged = [];
  for (let i = 0; i <= nx; i++) bridged.push(jr >= 0 && (i === 0 || i === nx || X.ave[i] || rng() < 0.38));
  const interOK = (i, j) => {
    if (j === jr) return bridged[i] && segV[i][j - 1] && segV[i][j];
    return (i > 0 && segH[j][i - 1]) || (i < nx && segH[j][i]) || (j > 0 && segV[i][j - 1]) || (j < nz && segV[i][j]);
  };

  // ---------- Talaj raszter (utólag forgatva) ----------
  const ops = [];   // ['r', x0,z0,x1,z1, code] | ['c', cx,cz,r, code]
  const C = { LOT: 0, GRASS: 1, PAVE: 2, ROAD: 3, WATER: 4, PATH: 5, PARK: 6 };
  const rect = (x0, z0, x1, z1, code) => ops.push(['r', x0, z0, x1, z1, code]);
  const circ = (cx, cz, r, code) => ops.push(['c', cx, cz, r, code]);
  const marks = [];   // [cx, cz, hx, hz, colorIdx]  0 fehér, 1 sárga, 2 szürke korlát
  const mark = (cx, cz, hx, hz, c) => marks.push([cx, cz, hx, hz, c]);

  // ---------- Tárgyak ----------
  const objs = [];   // {t,x,z,a,w,d,h,v,ess}
  const add = (t, x, z, a, w, d, h, ess) => { objs.push({ t, x, z, a, w, d, h, v: (rng() * 1e9) | 0, ess: !!ess }); };
  const prob = (p) => rng() < Math.min(0.95, p * dens);

  // utak
  for (let i = 0; i <= nx; i++) for (let j = 0; j < nz; j++) if (segV[i][j]) {
    let z0 = Z.c[j], z1 = Z.c[j + 1];
    if (j === jr) z0 = Z.c[j] + Z.w[j] / 2;
    if (j + 1 === jr) z1 = Z.c[j + 1] - Z.w[j + 1] / 2;
    rect(X.c[i] - X.w[i] / 2, z0, X.c[i] + X.w[i] / 2, z1, C.ROAD);
  }
  for (let j = 0; j <= nz; j++) for (let i = 0; i < nx; i++) if (segH[j][i]) rect(X.c[i], Z.c[j] - Z.w[j] / 2, X.c[i + 1], Z.c[j] + Z.w[j] / 2, C.ROAD);
  // folyó
  if (jr >= 0) {
    const zc = Z.c[jr], hw = Z.w[jr] / 2;
    rect(0, zc - hw, S, zc + hw, C.GRASS);
    rect(0, zc - hw + 1.2, S, zc - hw + 4.6, C.PATH);
    rect(0, zc + hw - 4.6, S, zc + hw - 1.2, C.PATH);
    rect(0, zc - riverW / 2, S, zc + riverW / 2, C.WATER);
    for (let i = 0; i <= nx; i++) if (bridged[i] && segV[i][jr - 1] && segV[i][jr]) {
      const w = X.w[i];
      rect(X.c[i] - w / 2 - 2, zc - hw, X.c[i] + w / 2 + 2, zc + hw, C.PAVE);
      rect(X.c[i] - w / 2, zc - hw, X.c[i] + w / 2, zc + hw, C.ROAD);
      mark(X.c[i] - w / 2 - 2.1, zc, 0.22, riverW / 2 + 1, 2);
      mark(X.c[i] + w / 2 + 2.1, zc, 0.22, riverW / 2 + 1, 2);
    }
  }
  // útburkolati jelek
  const dashes = (ax, az, bx, bz, ave, horiz) => {
    const L = horiz ? bx - ax : bz - az;
    if (L < 6) return;
    if (ave) {
      if (horiz) { mark((ax + bx) / 2, az - 0.3, L / 2, 0.11, 1); mark((ax + bx) / 2, az + 0.3, L / 2, 0.11, 1); }
      else { mark(ax - 0.3, (az + bz) / 2, 0.11, L / 2, 1); mark(ax + 0.3, (az + bz) / 2, 0.11, L / 2, 1); }
      return;
    }
    const n = Math.floor(L / 6);
    const off = (L - n * 6) / 2 + 1.5;
    for (let k = 0; k < n; k++) {
      const s = off + k * 6 + 0.75;
      if (horiz) mark(ax + s, az, 1.5, 0.12, 0); else mark(ax, az + s, 0.12, 1.5, 0);
    }
  };
  const zebra = (cx, cz, roadW, horizRoad) => {
    // gyalogátkelő: csíkok a úttal párhuzamosan
    const n = Math.floor((roadW - 1.2) / 1.1);
    for (let k = 0; k < n; k++) {
      const o = -((n - 1) * 1.1) / 2 + k * 1.1;
      if (horizRoad) mark(cx, cz + o, 1.3, 0.26, 0); else mark(cx + o, cz, 0.26, 1.3, 0);
    }
  };
  for (let j = 0; j <= nz; j++) for (let i = 0; i < nx; i++) if (segH[j][i]) {
    const a = X.c[i] + X.w[i] / 2, b = X.c[i + 1] - X.w[i + 1] / 2;
    dashes(a + 3.2, Z.c[j], b - 3.2, Z.c[j], Z.ave[j], true);
    if (interOK(i, j)) zebra(a + 1.6, Z.c[j], Z.w[j], true);
    if (interOK(i + 1, j)) zebra(b - 1.6, Z.c[j], Z.w[j], true);
  }
  for (let i = 0; i <= nx; i++) for (let j = 0; j < nz; j++) if (segV[i][j]) {
    let a = Z.c[j] + Z.w[j] / 2, b = Z.c[j + 1] - Z.w[j + 1] / 2;
    dashes(X.c[i], a + 3.2, X.c[i], b - 3.2, X.ave[i], false);
    if (j !== jr && interOK(i, j)) zebra(X.c[i], a + 1.6, X.w[i], false);
    if (j + 1 !== jr && interOK(i, j + 1)) zebra(X.c[i], b - 1.6, X.w[i], false);
  }
  if (jr >= 0) for (let i = 0; i <= nx; i++) if (bridged[i] && segV[i][jr - 1] && segV[i][jr]) dashes(X.c[i], Z.c[jr] - Z.w[jr] / 2 - 2, X.c[i], Z.c[jr] + Z.w[jr] / 2 + 2, X.ave[i], false);

  // ---------- Tömbök tartalma ----------
  const lineAve = (side, g) => {
    // az adott oldalon sugárút van-e
    const c = g.cells[0];
    if (side === 0) return Z.ave[c.j];
    if (side === 1) return Z.ave[g.cells[g.cells.length - 1].j + 1];
    if (side === 2) return X.ave[c.i];
    return X.ave[g.cells[g.cells.length - 1].i + 1];
  };
  // utcai bútor egy tömb körül
  function sidewalk(g) {
    const x0 = g.x0, x1 = g.x1, z0 = g.z0, z1 = g.z1;
    const res = g.kind === 'res', down = g.kind === 'down';
    const treeLine = g.kind === 'mid' ? rng() < 0.6 : res ? rng() < 0.45 : rng() < 0.3;
    for (let side = 0; side < 4; side++) {
      // side 0: felső (z0), 1: alsó (z1), 2: bal (x0), 3: jobb (x1)
      const horiz = side < 2;
      const a0 = (horiz ? x0 : z0) + 3.5, a1 = (horiz ? x1 : z1) - 3.5;
      const ave = lineAve(side, g);
      const P = (along, off) => {
        // off: a járda belső szélétől (0 = úttest széle)
        if (side === 0) return [along, z0 + off];
        if (side === 1) return [along, z1 - off];
        if (side === 2) return [x0 + off, along];
        return [x1 - off, along];
      };
      const ang = side === 0 ? Math.PI : side === 1 ? 0 : side === 2 ? -Math.PI / 2 : Math.PI / 2; // út felé néz
      let lastLamp = -99, lastTree = -99;
      let busStop = ave && rng() < 0.55 && (a1 - a0) > 30;
      const busAt = busStop ? a0 + (a1 - a0) * R(0.3, 0.7) : -999;
      // sarok: jelzőlámpa / tábla
      for (const t of [a0 - 1.8, a1 + 1.8]) {
        if (ave && rng() < 0.55) { const [x, z] = P(t, 0.6); add(T.SIGNAL, x, z, ang, 0.4, 0.4, 4.2); }
        else if (rng() < 0.3) { const [x, z] = P(t, 0.5); add(T.SIGN, x, z, ang, 0.5, 0.12, 2.6); }
      }
      for (let t = a0; t < a1; t += 3) {
        if (Math.abs(t - busAt) < 3) { if (t - busAt > -3 && t - busAt <= 0) { const [x, z] = P(busAt, 1.6); add(T.BUSSTOP, x, z, ang + Math.PI, 3.6, 1.4, 2.6); } continue; }
        if (t - lastLamp >= 26) { lastLamp = t; const [x, z] = P(t, 0.5); add(T.LAMP, x, z, ang, 0.35, 0.35, 5.6); continue; }
        if (treeLine && t - lastTree >= 10 / Math.min(1.6, Math.sqrt(dens)) && t - lastLamp > 3) { lastTree = t; const [x, z] = P(t, 1.0); const r = R(2.4, 3.4); add(T.TREE, x, z, R(0, 6.28), r, r, R(5, 7.5)); continue; }
        const r = rng() / dens;
        if (r < 0.05) { const [x, z] = P(t, 0.55); add(T.HYDRANT, x, z, ang, 0.45, 0.45, 0.8); }
        else if (r < 0.12) { const [x, z] = P(t, SW - 0.5); add(T.BIN, x, z, ang, 0.6, 0.6, 1.0); }
        else if (r < 0.16 && !res) { const [x, z] = P(t, SW - 0.55); add(T.BENCH, x, z, ang + Math.PI, 1.8, 0.6, 0.9); }
        else if (r < 0.18) { const [x, z] = P(t, SW - 0.45); add(T.MAILBOX, x, z, ang, 0.5, 0.4, 1.1); }
        else if (r < 0.2 && down) { const [x, z] = P(t, SW - 1.2); add(T.CAFE, x, z, R(0, 6.28), 1.8, 1.8, 2.4); }
      }
      // parkoló autók a nem-sugárutak szélén
      if (!ave && !g.noPark) {
        const roadW = ROAD_W;
        const offRoad = -(roadW / 2 - (roadW / 2 - 1.3));   // járdaszéltől kifelé
        for (let t = a0 + 4; t < a1 - 5; t += R(5.6, 7.2)) {
          if (!prob(0.38)) continue;
          const [x, z] = P(t, -1.25);
          const ty = rng() < 0.12 ? T.VAN : T.CAR;
          add(ty, x, z, ang + Math.PI / 2 + (rng() < 0.5 ? Math.PI : 0), ty === T.VAN ? 2.1 : 1.9, ty === T.VAN ? 5.2 : 4.3, ty === T.VAN ? 2.3 : 1.5);
          void offRoad;
        }
        // útépítés: bóják
        if (rng() < 0.06 * Math.min(2, dens)) {
          const t0 = a0 + R(4, Math.max(5, a1 - a0 - 10));
          for (let k = 0; k < RI(3, 6); k++) { const [x, z] = P(t0 + k * 1.6, -0.8); add(T.CONE, x, z, 0, 0.45, 0.45, 0.75); }
        }
      }
    }
  }

  // épület elhelyezése egy telken: (lx0..lx1, lz0..lz1), a front a side felé néz
  function frontAng(side) { return side === 0 ? Math.PI : side === 1 ? 0 : side === 2 ? -Math.PI / 2 : Math.PI / 2; }
  // telek: along-hossz, mélység; visszaadja a telek középpontját és a homlokzat irányát
  function perimeterLots(x0, z0, x1, z1, depth, wmin, wmax, cb) {
    const W = x1 - x0, D = z1 - z0;
    const dz = Math.min(depth, D / 2), dx = Math.min(depth, W / 2);
    const row = (a0, a1, cbLot) => {
      let a = a0;
      while (a1 - a > wmin * 0.7) {
        let w = R(wmin, wmax);
        if (a1 - a - w < wmin * 0.8) w = a1 - a;
        cbLot(a, a + w);
        a += w;
      }
    };
    row(x0, x1, (a, b) => cb((a + b) / 2, z0 + dz / 2, b - a, dz, 0));
    row(x0, x1, (a, b) => cb((a + b) / 2, z1 - dz / 2, b - a, dz, 1));
    if (D - 2 * dz > wmin * 0.8) {
      row(z0 + dz, z1 - dz, (a, b) => cb(x0 + dx / 2, (a + b) / 2, b - a, dx, 2));
      row(z0 + dz, z1 - dz, (a, b) => cb(x1 - dx / 2, (a + b) / 2, b - a, dx, 3));
    }
    return { ix0: x0 + dx, ix1: x1 - dx, iz0: z0 + dz, iz1: z1 - dz };
  }
  // épület a telken: lotW az utca mentén, lotD mélyen; a front a side felé
  function placeBld(t, cx, cz, side, bw, bd, h, setback, lotD) {
    // bw: utca menti szélesség, bd: mélység
    const ang = frontAng(side);
    const shift = -(lotD / 2) + setback + bd / 2;   // a telek közepéből az utca felé
    let x = cx, z = cz;
    if (side === 0) z += shift; else if (side === 1) z -= shift; else if (side === 2) x += shift; else x -= shift;
    add(t, x, z, ang, bw, bd, h, true);
    return [x, z];
  }
  function scatterTrees(x0, z0, x1, z1, cell, p, kinds) {
    for (let x = x0 + cell / 2; x < x1 - 1; x += cell) for (let z = z0 + cell / 2; z < z1 - 1; z += cell) {
      if (!prob(p)) continue;
      const k = kinds[Math.floor(rng() * kinds.length)];
      const px = x + R(-cell * 0.3, cell * 0.3), pz = z + R(-cell * 0.3, cell * 0.3);
      if (k === T.BUSH) { const r = R(1.3, 2.1); add(T.BUSH, px, pz, R(0, 6.28), r, r, r * 0.7); }
      else if (k === T.PINE) { const r = R(2.2, 3.0); add(T.PINE, px, pz, 0, r, r, R(6, 9)); }
      else { const r = R(2.6, 4.2); add(T.TREE, px, pz, R(0, 6.28), r, r, R(5, 8)); }
    }
  }

  function fillRes(g, ix0, iz0, ix1, iz1) {
    rect(ix0, iz0, ix1, iz1, C.GRASS);
    const inner = perimeterLots(ix0, iz0, ix1, iz1, R(16, 20), 12, 17, (cx, cz, lw, ld, side) => {
      if (lw < 8) { if (prob(0.5)) scatterTrees(cx - lw / 2, cz - 2, cx + lw / 2, cz + 2, 4, 0.5, [T.BUSH]); return; }
      const bw = Math.min(lw - 3, R(7.5, 10.5)), bd = Math.min(ld - 4, R(7.5, 11));
      const floors = rng() < 0.35 ? 2 : 1;
      const h = floors * 3 + 0.6;
      const [hx, hz] = placeBld(T.HOUSE, cx, cz, side, bw, bd, h, R(3, 4.5), ld);
      // kerti fa / bokor / autó a ház mellett
      const ox = (side < 2) ? (lw / 2 - 1.6) : 0, oz = (side >= 2) ? (lw / 2 - 1.6) : 0;
      if (lw - bw > 4.5 && prob(0.5)) { const r = R(2.6, 3.8); add(rng() < 0.2 ? T.PINE : T.TREE, cx + ox, cz + oz, R(0, 6.28), r, r, R(5, 7.5)); }
      else if (prob(0.35)) { const r = R(1.2, 1.8); add(T.BUSH, cx - ox * 0.9, cz - oz * 0.9, 0, r, r, r * 0.7); }
      void hx; void hz;
    });
    // hátsó kertek
    if (inner.ix1 - inner.ix0 > 4 && inner.iz1 - inner.iz0 > 4) {
      scatterTrees(inner.ix0, inner.iz0, inner.ix1, inner.iz1, 7.5, 0.4, [T.TREE, T.TREE, T.BUSH, T.PINE]);
      if (inner.ix1 - inner.ix0 > 14 && inner.iz1 - inner.iz0 > 14 && rng() < 0.3) add(T.PLAYGROUND, (inner.ix0 + inner.ix1) / 2, (inner.iz0 + inner.iz1) / 2, 0, 6, 5, 2.4);
    }
  }
  function fillMid(g, ix0, iz0, ix1, iz1) {
    rect(ix0, iz0, ix1, iz1, C.LOT);
    const inner = perimeterLots(ix0, iz0, ix1, iz1, R(13, 16), 16, 26, (cx, cz, lw, ld, side) => {
      if (lw < 9) return;
      const r = rng();
      if (r < 0.28) {
        const bw = lw - R(0.5, 2), bd = Math.min(ld - 1, R(9, 13));
        placeBld(T.SHOP, cx, cz, side, bw, bd, R(4.2, 6), 0.4, ld);
      } else {
        const bw = lw - R(1, 3), bd = Math.min(ld - 1, R(10, 14));
        const floors = RI(4, g.u > 0.5 ? 10 : 7);
        placeBld(T.FLATS, cx, cz, side, bw, bd, floors * 2.9 + 1.2, 0.6, ld);
      }
    });
    const w = inner.ix1 - inner.ix0, d = inner.iz1 - inner.iz0;
    if (w > 8 && d > 8) {
      if (rng() < 0.5) {
        // parkoló
        rect(inner.ix0 + 1, inner.iz0 + 1, inner.ix1 - 1, inner.iz1 - 1, C.ROAD);
        for (let x = inner.ix0 + 3; x < inner.ix1 - 2.5; x += 2.8) for (const z of [inner.iz0 + 3.4, inner.iz1 - 3.4]) {
          if (!prob(0.55)) continue;
          add(rng() < 0.1 ? T.VAN : T.CAR, x, z, z < (inner.iz0 + inner.iz1) / 2 ? 0 : Math.PI, 1.9, 4.3, 1.5);
        }
        if (prob(0.6)) add(T.DUMPSTER, inner.ix0 + 2.2, (inner.iz0 + inner.iz1) / 2, Math.PI / 2, 1.8, 1.1, 1.4);
      } else {
        rect(inner.ix0, inner.iz0, inner.ix1, inner.iz1, C.GRASS);
        scatterTrees(inner.ix0, inner.iz0, inner.ix1, inner.iz1, 7, 0.45, [T.TREE, T.BUSH]);
        if (w > 12 && d > 12 && rng() < 0.45) add(T.PLAYGROUND, (inner.ix0 + inner.ix1) / 2, (inner.iz0 + inner.iz1) / 2, 0, 6, 5, 2.4);
        for (let k = 0; k < RI(1, 3); k++) if (prob(0.5)) add(T.BENCH, R(inner.ix0 + 2, inner.ix1 - 2), R(inner.iz0 + 2, inner.iz1 - 2), R(0, 6.28), 1.8, 0.6, 0.9);
      }
    }
  }
  function fillDown(g, ix0, iz0, ix1, iz1) {
    rect(ix0, iz0, ix1, iz1, C.PAVE);
    // BSP telkek
    const lots = [];
    const split = (x0, z0, x1, z1, depth) => {
      const w = x1 - x0, d = z1 - z0;
      if (depth > 2 || (w < 46 && d < 46) || (depth > 0 && rng() < 0.3)) { lots.push([x0, z0, x1, z1]); return; }
      if (w >= d) { const m = x0 + w * R(0.4, 0.6); split(x0, z0, m, z1, depth + 1); split(m, z0, x1, z1, depth + 1); }
      else { const m = z0 + d * R(0.4, 0.6); split(x0, z0, x1, m, depth + 1); split(x0, m, x1, z1, depth + 1); }
    };
    split(ix0, iz0, ix1, iz1, 0);
    for (const [x0, z0, x1, z1] of lots) {
      const w = x1 - x0, d = z1 - z0;
      const m = R(2.5, 4.5);
      let bw = w - 2 * m, bd = d - 2 * m;
      if (bw < 8 || bd < 8) continue;
      const tall = g.u > 0.85 && rng() < 0.7;
      const sq = Math.min(bw, bd);
      if (tall) { bw = Math.min(bw, sq * R(1, 1.3), 26); bd = Math.min(bd, sq * R(1, 1.3), 26); }
      else { bw = Math.min(bw, 34); bd = Math.min(bd, 34); }
      const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
      const h = tall ? R(48, 92) : R(18, 44);
      add(tall ? T.TOWER : T.OFFICE, cx, cz, RI(0, 3) * Math.PI / 2, bw, bd, h, true);
      // díszfák / padok körben
      const ex = (w - bw) / 2, ez = (d - bd) / 2;
      if (ex > 2.4) for (let z = z0 + 3; z < z1 - 2; z += 7 / Math.min(1.8, Math.sqrt(dens))) { if (prob(0.45)) { const r = R(2.2, 3); add(T.TREE, x0 + ex / 2, z, R(0, 6.28), r, r, R(5, 7)); } }
      if (ez > 2.4) for (let x = x0 + 3; x < x1 - 2; x += 8 / Math.min(1.8, Math.sqrt(dens))) { const r = rng(); if (r < 0.25 * dens) add(T.BENCH, x, z1 - ez / 2, 0, 1.8, 0.6, 0.9); else if (r < 0.4 * dens) add(T.BIN, x, z1 - ez / 2, 0, 0.6, 0.6, 1); }
    }
  }
  function fillPark(g, ix0, iz0, ix1, iz1, isPlaza) {
    const cx = (ix0 + ix1) / 2, cz = (iz0 + iz1) / 2;
    const w = ix1 - ix0, d = iz1 - iz0;
    if (isPlaza) {
      rect(ix0, iz0, ix1, iz1, C.PAVE);
      const fr = Math.min(w, d) * 0.12 + 2;
      circ(cx, cz, fr + 4, C.PATH);
      add(T.FOUNTAIN, cx, cz, 0, fr * 2, fr * 2, 2.6, true);
      // fasorok a szélén
      for (let x = ix0 + 4; x < ix1 - 3; x += 8 / Math.min(1.8, Math.sqrt(dens))) for (const z of [iz0 + 4, iz1 - 4]) { const r = R(2.4, 3.2); add(T.TREE, x, z, R(0, 6.28), r, r, R(5, 7)); }
      // padok a szökőkút körül
      const nb = Math.round(8 * Math.min(2, dens));
      for (let k = 0; k < nb; k++) { const a = (k / nb) * Math.PI * 2; add(T.BENCH, cx + Math.cos(a) * (fr + 5.5), cz + Math.sin(a) * (fr + 5.5), -a + Math.PI / 2, 1.8, 0.6, 0.9); }
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        add(T.LAMP, cx + sx * (fr + 8), cz + sz * (fr + 8), 0, 0.35, 0.35, 5.6);
        if (prob(0.5)) add(T.KIOSK, cx + sx * (w / 2 - 9), cz + sz * (d / 2 - 10), sx > 0 ? Math.PI / 2 : -Math.PI / 2, 2.6, 2.2, 2.8);
        else if (prob(0.6)) add(T.CAFE, cx + sx * (w / 2 - 9), cz + sz * (d / 2 - 10), 0, 1.8, 1.8, 2.4);
      }
      if (w > 50 || d > 50) add(T.STATUE, cx + (w > d ? w * 0.3 : 0), cz + (w > d ? 0 : d * 0.3), 0, 2.2, 2.2, 4.6, true);
      return;
    }
    rect(ix0, iz0, ix1, iz1, C.PARK);
    // ösvények: kereszt + kör
    rect(cx - 1.6, iz0, cx + 1.6, iz1, C.PATH);
    rect(ix0, cz - 1.6, ix1, cz + 1.6, C.PATH);
    const big = Math.min(w, d) > 44;
    const pondR = big && rng() < 0.45 ? Math.min(w, d) * 0.16 : 0;
    const ringR = Math.min(w, d) * 0.3;
    if (big) circ(cx, cz, ringR + 5, C.PATH), circ(cx, cz, ringR - 1, C.PARK);
    let pondX = cx, pondZ = cz;
    if (pondR) {
      pondX = cx + (rng() < 0.5 ? -1 : 1) * w * 0.25; pondZ = cz + (rng() < 0.5 ? -1 : 1) * d * 0.25;
      circ(pondX, pondZ, pondR, C.WATER);
    } else if (big) add(T.FOUNTAIN, cx, cz, 0, 7, 7, 2.4, true);
    // fák (az ösvényektől és a tótól távol)
    const cell = 8.5 / Math.min(2, Math.sqrt(dens));
    for (let x = ix0 + cell / 2; x < ix1 - 1; x += cell) for (let z = iz0 + cell / 2; z < iz1 - 1; z += cell) {
      const px = x + R(-cell * 0.3, cell * 0.3), pz = z + R(-cell * 0.3, cell * 0.3);
      if (Math.abs(px - cx) < 4.5 || Math.abs(pz - cz) < 4.5) continue;
      const dx = px - cx, dz = pz - cz, dd = dx * dx + dz * dz;
      if (big && dd > (ringR - 4) * (ringR - 4) && dd < (ringR + 8) * (ringR + 8)) continue;
      if (pondR) { const ex = px - pondX, ez = pz - pondZ; if (ex * ex + ez * ez < (pondR + 4) * (pondR + 4)) continue; }
      const r = rng();
      if (r < 0.5) { const s = R(2.8, 4.6); add(T.TREE, px, pz, R(0, 6.28), s, s, R(5.5, 8.5)); }
      else if (r < 0.66) { const s = R(2.2, 3.1); add(T.PINE, px, pz, 0, s, s, R(6, 9.5)); }
      else if (r < 0.8) { const s = R(1.3, 2.2); add(T.BUSH, px, pz, R(0, 6.28), s, s, s * 0.7); }
    }
    // padok és lámpák az ösvények mentén
    for (let x = ix0 + 6; x < ix1 - 5; x += 13) {
      if (Math.abs(x - cx) < 6) continue;
      if (prob(0.6)) add(T.BENCH, x, cz - 2.6, 0, 1.8, 0.6, 0.9);
      if (prob(0.4)) add(T.BIN, x + 2.2, cz + 2.5, 0, 0.6, 0.6, 1);
      if (Math.abs(x - cx) % 26 < 13) add(T.LAMP, x + 3, cz + 2.5, 0, 0.35, 0.35, 5.6);
    }
    for (let z = iz0 + 6; z < iz1 - 5; z += 13) {
      if (Math.abs(z - cz) < 6) continue;
      if (prob(0.6)) add(T.BENCH, cx + 2.6, z, -Math.PI / 2, 1.8, 0.6, 0.9);
      if (Math.abs(z - cz) % 26 < 13) add(T.LAMP, cx - 2.5, z + 3, 0, 0.35, 0.35, 5.6);
    }
    if (big && rng() < 0.6) add(T.PLAYGROUND, cx + w * 0.22, cz - d * 0.22, 0, 7, 6, 2.6);
    if (big && rng() < 0.6) add(T.KIOSK, cx - 6, cz + 6, 0, 2.6, 2.2, 2.8);
  }
  function fillChurch(g, ix0, iz0, ix1, iz1) {
    rect(ix0, iz0, ix1, iz1, C.GRASS);
    const w = ix1 - ix0, d = iz1 - iz0;
    const horiz = w > d;
    const L = Math.min(horiz ? w : d, 44) * 0.75, Wd = Math.min(horiz ? d : w, 26) * 0.6;
    const cx = (ix0 + ix1) / 2, cz = (iz0 + iz1) / 2;
    rect(cx - (horiz ? L / 2 + 3 : Wd / 2 + 3), cz - (horiz ? Wd / 2 + 3 : L / 2 + 3), cx + (horiz ? L / 2 + 3 : Wd / 2 + 3), cz + (horiz ? Wd / 2 + 3 : L / 2 + 3), C.PATH);
    add(T.CHURCH, cx, cz, horiz ? Math.PI / 2 : 0, Wd, L, Math.min(24, Wd * 0.9 + 6), true);
    scatterTrees(ix0, iz0, ix1, iz1, 8, 0.35, [T.TREE, T.PINE]);
    // a templom helyéről töröljük a fákat
    for (let k = objs.length - 1; k >= 0 && objs[k].t !== T.CHURCH; k--) {
      const o = objs[k]; const hx = (horiz ? L : Wd) / 2 + 4, hz = (horiz ? Wd : L) / 2 + 4;
      if (Math.abs(o.x - cx) < hx && Math.abs(o.z - cz) < hz) objs.splice(k, 1);
    }
  }
  function fillStadium(g, ix0, iz0, ix1, iz1) {
    rect(ix0, iz0, ix1, iz1, C.PAVE);
    const w = ix1 - ix0, d = iz1 - iz0;
    const sw = w - 8, sd = d - 8;
    add(T.STADIUM, (ix0 + ix1) / 2, (iz0 + iz1) / 2, sw > sd ? Math.PI / 2 : 0, Math.min(sw, sd), Math.max(sw, sd), 15, true);
    for (const [x, z] of [[ix0 + 2, iz0 + 2], [ix1 - 2, iz0 + 2], [ix0 + 2, iz1 - 2], [ix1 - 2, iz1 - 2]]) add(T.LAMP, x, z, 0, 0.35, 0.35, 5.6);
  }
  function fillPetrol(g, ix0, iz0, ix1, iz1) {
    // a sugárút felőli sarokban
    let side = 0;
    for (let s = 0; s < 4; s++) if (lineAve(s, g)) { side = s; break; }
    const w = ix1 - ix0, d = iz1 - iz0;
    const pw = Math.min(w, 34), pd = Math.min(d, 26);
    let x0, z0;
    if (side === 0) { x0 = ix0; z0 = iz0; } else if (side === 1) { x0 = ix0; z0 = iz1 - pd; } else if (side === 2) { x0 = ix0; z0 = iz0; } else { x0 = ix1 - pw; z0 = iz0; }
    rect(x0, z0, x0 + pw, z0 + pd, C.ROAD);
    const cx = x0 + pw / 2, cz = z0 + pd / 2;
    const ang = frontAng(side);
    const along = side < 2;
    add(T.CANOPY, cx, cz, ang, along ? 15 : 10, along ? 10 : 15, 5.2, true);
    for (const o of [-4.5, -1.5, 1.5, 4.5]) add(T.PUMP, cx + (along ? o : 0), cz + (along ? 0 : o), ang + Math.PI / 2, 0.8, 0.6, 1.6);
    const bx = side === 2 ? x0 + pw - 5 : side === 3 ? x0 + 5 : cx, bz = side === 0 ? z0 + pd - 4 : side === 1 ? z0 + 4 : cz;
    add(T.PETROLSHOP, along ? cx + pw * 0.33 : bx, along ? bz : cz + pd * 0.3, ang, 9, 6, 3.6, true);
    return [x0, z0, x0 + pw, z0 + pd];
  }

  for (const g of groups.values()) {
    // járda
    rect(g.x0, g.z0, g.x1, g.z1, C.PAVE);
    const ix0 = g.x0 + SW, iz0 = g.z0 + SW, ix1 = g.x1 - SW, iz1 = g.z1 - SW;
    if (g.kind === 'stadium' || g.kind === 'plaza') g.noPark = true;
    sidewalk(g);
    if (g.kind === 'plaza') fillPark(g, ix0, iz0, ix1, iz1, true);
    else if (g.kind === 'park') fillPark(g, ix0, iz0, ix1, iz1, false);
    else if (g.kind === 'church') fillChurch(g, ix0, iz0, ix1, iz1);
    else if (g.kind === 'stadium') fillStadium(g, ix0, iz0, ix1, iz1);
    else {
      let pr = null;
      if (g.petrol) pr = fillPetrol(g, ix0, iz0, ix1, iz1);
      const start = objs.length;
      if (g.kind === 'down') fillDown(g, ix0, iz0, ix1, iz1);
      else if (g.kind === 'mid') fillMid(g, ix0, iz0, ix1, iz1);
      else fillRes(g, ix0, iz0, ix1, iz1);
      if (pr) {
        // a benzinkút területére eső tárgyak törlése (és a talaj visszaállítása)
        for (let k = objs.length - 1; k >= start; k--) {
          const o = objs[k]; const e = fitRad(o.w, o.d) + 1;
          if (o.x + e > pr[0] && o.x - e < pr[2] && o.z + e > pr[1] && o.z - e < pr[3]) objs.splice(k, 1);
        }
        rect(pr[0], pr[1], pr[2], pr[3], C.ROAD);
      }
    }
  }
  // folyópart: fák, padok, lámpák
  if (jr >= 0) {
    const zc = Z.c[jr], hw = Z.w[jr] / 2;
    for (const sgn of [-1, 1]) {
      const zl = zc + sgn * (hw - 5.6), zt = zc + sgn * (riverW / 2 + 0.8);
      for (let x = 4; x < S - 4; x += 9 / Math.min(1.6, Math.sqrt(dens))) {
        let onBridge = false;
        for (let i = 0; i <= nx; i++) if (Math.abs(x - X.c[i]) < X.w[i] / 2 + 4) onBridge = true;
        if (onBridge) continue;
        const r = rng();
        if (r < 0.45) { const s = R(2.6, 3.8); add(T.TREE, x, zl + sgn * 0.6, R(0, 6.28), s, s, R(5, 7.5)); }
        else if (r < 0.6) add(T.BENCH, x, zt, sgn > 0 ? 0 : Math.PI, 1.8, 0.6, 0.9);
        else if (r < 0.7) add(T.LAMP, x, zt, 0, 0.35, 0.35, 5.6);
      }
    }
  }

  // ---------- Mozgók: autók és emberek ----------
  const paths = [];   // {k:'l', ax,az,bx,bz,lane,L,len} | {k:'r', x0,z0,x1,z1,len}
  const movers = [];  // {t, p, s0, v, v2(szín)}
  const addLine = (ax, az, bx, bz, lane) => {
    const L = Math.abs(bx - ax) + Math.abs(bz - az);
    paths.push({ k: 'l', ax, az, bx, bz, lane, L, len: 2 * L + 2 * Math.PI * lane });
    return paths.length - 1;
  };
  const addRect = (x0, z0, x1, z1) => { paths.push({ k: 'r', x0, z0, x1, z1, len: 2 * (x1 - x0 + z1 - z0) }); return paths.length - 1; };
  const carDens = 0.016 * Math.min(dens, 3.5);
  const fillCars = (pi, ave) => {
    const p = paths[pi];
    if (p.L < 30) return;
    let n = Math.round(p.L * carDens * (ave ? 1.3 : 1));
    n = Math.min(n, Math.floor(p.len / 15));
    if (n < 1) return;
    const v = R(7.5, 11.5);
    const step = p.len / n;
    const bus = ave && rng() < 0.85 ? RI(0, n - 1) : -1;
    for (let k = 0; k < n; k++) {
      const r = rng();
      const t = k === bus ? T.BUS : r < 0.08 ? T.TAXI : r < 0.17 ? T.VAN : T.CAR;
      movers.push({ t, p: pi, s0: (k + R(0, 0.35)) * step, v, c: (rng() * 1e9) | 0 });
    }
  };
  // függőleges vonalak (X): folytonos szakaszok
  const runs = (segs, cs, ws, isZ) => {
    const out = [];
    let cur = null;
    for (let j = 0; j < segs.length; j++) {
      if (!segs[j]) { if (cur) { out.push(cur); cur = null; } continue; }
      let a = cs[j], b = cs[j + 1];
      if (isZ && j === jr) a = cs[j] + ws[j] / 2;
      if (isZ && j + 1 === jr) b = cs[j + 1] - ws[j + 1] / 2;
      if (cur && Math.abs(cur[1] - a) < 0.01) cur[1] = b; else { if (cur) out.push(cur); cur = [a, b]; }
    }
    if (cur) out.push(cur);
    return out;
  };
  for (let i = 0; i <= nx; i++) {
    let rs = runs(segV[i], Z.c, Z.w, true);
    if (jr >= 0 && bridged[i] && segV[i][jr - 1] && segV[i][jr]) {
      // a híd összeköti a két partot
      const zc = Z.c[jr], hw = Z.w[jr] / 2;
      const m = []; for (const r of rs) m.push(r);
      const out = []; let cur = null;
      for (const r of m) {
        if (cur && Math.abs(cur[1] - (zc - hw)) < 0.01 && Math.abs(r[0] - (zc + hw)) < 0.01) { cur[1] = r[1]; continue; }
        if (cur) out.push(cur); cur = [r[0], r[1]];
      }
      if (cur) out.push(cur);
      rs = out;
    }
    const lane = X.ave[i] ? 3.6 : 2.4;
    for (const [a, b] of rs) fillCars(addLine(X.c[i], a, X.c[i], b, lane), X.ave[i]);
  }
  for (let j = 0; j <= nz; j++) {
    if (j === jr) continue;
    const rs = runs(segH[j], X.c, X.w, false);
    const lane = Z.ave[j] ? 3.6 : 2.4;
    for (const [a, b] of rs) fillCars(addLine(a, Z.c[j], b, Z.c[j], lane), Z.ave[j]);
  }
  // gyalogosok a tömbök körül
  const pplDens = 0.022 * Math.min(dens, 4);
  for (const g of groups.values()) {
    const pi = addRect(g.x0 + 1.5, g.z0 + 1.5, g.x1 - 1.5, g.z1 - 1.5);
    const p = paths[pi];
    let n = Math.round(p.len * pplDens * (g.kind === 'down' || g.kind === 'plaza' ? 1.5 : g.kind === 'res' ? 0.7 : 1));
    for (let k = 0; k < n; k++) movers.push({ t: T.PERSON, p: pi, s0: R(0, p.len), v: R(1.1, 1.8) * (rng() < 0.5 ? 1 : -1), c: (rng() * 1e9) | 0 });
    if (g.kind === 'park' || g.kind === 'plaza') {
      const cx = (g.x0 + g.x1) / 2, cz = (g.z0 + g.z1) / 2;
      const pj = g.kind === 'park' ? addLine(g.x0 + SW + 2, cz, g.x1 - SW - 2, cz, 0.9) : addRect(cx - 14, cz - 12, cx + 14, cz + 12);
      const pk = g.kind === 'park' ? addLine(cx, g.z0 + SW + 2, cx, g.z1 - SW - 2, 0.9) : -1;
      for (const q of [pj, pk]) {
        if (q < 0) continue;
        const nn = Math.round(paths[q].len * pplDens * 1.4);
        for (let k = 0; k < nn; k++) movers.push({ t: T.PERSON, p: q, s0: R(0, paths[q].len), v: R(1.0, 1.6), c: (rng() * 1e9) | 0 });
      }
    }
  }
  if (jr >= 0) {
    const zc = Z.c[jr], hw = Z.w[jr] / 2;
    for (const sgn of [-1, 1]) {
      const q = addLine(3, zc + sgn * (hw - 2.9), S - 3, zc + sgn * (hw - 2.9), 0.8);
      const nn = Math.round(paths[q].len * pplDens);
      for (let k = 0; k < nn; k++) movers.push({ t: T.PERSON, p: q, s0: R(0, paths[q].len), v: R(1.0, 1.7), c: (rng() * 1e9) | 0 });
    }
  }

  // ---------- Korlátok (ritkítás) ----------
  const thin = (arr, keepFn, cap) => {
    const ess = arr.filter((o) => keepFn(o)).length;
    if (arr.length <= cap) return arr;
    const p = Math.max(0, (cap - ess) / (arr.length - ess));
    return arr.filter((o) => keepFn(o) || rng() < p);
  };
  let statics = objs.filter((o) => o.x > 0.5 && o.z > 0.5 && o.x < S - 0.5 && o.z < S - 0.5);
  statics = thin(statics, (o) => o.ess, LIMITS.static);
  let cars = movers.filter((m) => m.t !== T.PERSON), ppl = movers.filter((m) => m.t === T.PERSON);
  cars = thin(cars, (m) => m.t === T.BUS, LIMITS.cars);
  ppl = thin(ppl, () => false, LIMITS.people);

  // ---------- Végső forgatás / tükrözés (változatosság) ----------
  const swap = rng() < 0.5, mirX = rng() < 0.5, mirZ = rng() < 0.5;
  const tf = (x, z) => { if (swap) { const t = x; x = z; z = t; } if (mirX) x = S - x; if (mirZ) z = S - z; return [x, z]; };
  const tfa = (a) => { if (swap) a = Math.PI / 2 - a; if (mirX) a = -a; if (mirZ) a = Math.PI - a; return a; };
  const tfr = (x0, z0, x1, z1) => { const [a, b] = tf(x0, z0), [c, d] = tf(x1, z1); return [Math.min(a, c), Math.min(b, d), Math.max(a, c), Math.max(b, d)]; };

  // statikus tárgyak tömbjei
  const n = statics.length;
  const st = {
    n, t: new Uint8Array(n), x: new Float32Array(n), z: new Float32Array(n), a: new Float32Array(n),
    w: new Float32Array(n), d: new Float32Array(n), h: new Float32Array(n), rad: new Float32Array(n), pts: new Float32Array(n), v: new Uint32Array(n),
  };
  let totalPts = 0;
  statics.forEach((o, k) => {
    const [x, z] = tf(o.x, o.z);
    st.t[k] = o.t; st.x[k] = x; st.z[k] = z; st.a[k] = tfa(o.a); st.w[k] = o.w; st.d[k] = o.d; st.h[k] = o.h;
    st.rad[k] = o.t === T.STADIUM ? 0.5 * Math.max(o.w, o.d) : fitRad(o.w, o.d); st.pts[k] = ptsFor(o.t, o.w, o.d, o.h); st.v[k] = o.v >>> 0;
    totalPts += st.pts[k];
  });
  // mozgók
  const tPaths = paths.map((p) => {
    if (p.k === 'l') { const [ax, az] = tf(p.ax, p.az), [bx, bz] = tf(p.bx, p.bz); return { k: 'l', ax, az, bx, bz, lane: p.lane, L: p.L, len: p.len }; }
    const [x0, z0, x1, z1] = tfr(p.x0, p.z0, p.x1, p.z1); return { k: 'r', x0, z0, x1, z1, len: p.len };
  });
  const allM = cars.concat(ppl);
  const nm = allM.length;
  const mv = { n: nm, t: new Uint8Array(nm), p: new Uint16Array(nm), s0: new Float32Array(nm), v: new Float32Array(nm), c: new Uint32Array(nm), w: new Float32Array(nm), d: new Float32Array(nm), h: new Float32Array(nm), rad: new Float32Array(nm), pts: new Float32Array(nm) };
  const MD = { [T.PERSON]: [0.5, 0.36, 1.75], [T.CAR]: [1.9, 4.3, 1.5], [T.TAXI]: [1.9, 4.3, 1.5], [T.VAN]: [2.1, 5.2, 2.3], [T.BUS]: [2.6, 11.5, 3.2] };
  allM.forEach((m, k) => {
    mv.t[k] = m.t; mv.p[k] = m.p; mv.s0[k] = m.s0; mv.v[k] = m.v; mv.c[k] = m.c >>> 0;
    const [w, d, h] = MD[m.t];
    mv.w[k] = w; mv.d[k] = d; mv.h[k] = h; mv.rad[k] = fitRad(w, d); mv.pts[k] = ptsFor(m.t, w, d, h);
    totalPts += mv.pts[k];
  });
  // talaj és jelek
  const tOps = ops.map((o) => {
    if (o[0] === 'r') { const r = tfr(o[1], o[2], o[3], o[4]); return ['r', r[0], r[1], r[2], r[3], o[5]]; }
    const [x, z] = tf(o[1], o[2]); return ['c', x, z, o[3], o[4]];
  });
  const tMarks = marks.map((m) => { const [x, z] = tf(m[0], m[1]); return swap ? [x, z, m[3], m[2], m[4]] : [x, z, m[2], m[3], m[4]]; });
  return { seed, S, dens, mapScale, st, mv, paths: tPaths, ops: tOps, marks: tMarks, totalPts, C, river: jr >= 0, blocks: groups.size };
}

// ---------- Talaj raszter ----------
// RGBA: R=aszfalt, G=burkolat, B=fű, A=víz (G+B = sétány, R+G = parkoló/világos aszfalt)
export function rasterize(city) {
  const res = city.S <= 640 ? 2 : 1;
  const N = Math.ceil(city.S * res);
  const px = new Uint8Array(N * N * 4);
  const C = city.C;
  const COL = {
    [C.LOT]: [0, 0, 0, 0], [C.GRASS]: [0, 0, 255, 0], [C.PAVE]: [0, 255, 0, 0], [C.ROAD]: [255, 0, 0, 0],
    [C.WATER]: [0, 0, 0, 255], [C.PATH]: [0, 255, 255, 0], [C.PARK]: [0, 0, 255, 0],
  };
  for (const o of city.ops) {
    const col = COL[o[5] !== undefined && o[0] === 'r' ? o[5] : o[4]];
    if (o[0] === 'r') {
      const x0 = Math.max(0, Math.round(o[1] * res)), x1 = Math.min(N, Math.round(o[3] * res));
      const z0 = Math.max(0, Math.round(o[2] * res)), z1 = Math.min(N, Math.round(o[4] * res));
      for (let z = z0; z < z1; z++) {
        let i = (z * N + x0) * 4;
        for (let x = x0; x < x1; x++, i += 4) { px[i] = col[0]; px[i + 1] = col[1]; px[i + 2] = col[2]; px[i + 3] = col[3]; }
      }
    } else {
      const cx = o[1] * res, cz = o[2] * res, r = o[3] * res;
      const x0 = Math.max(0, Math.floor(cx - r - 1)), x1 = Math.min(N, Math.ceil(cx + r + 1));
      const z0 = Math.max(0, Math.floor(cz - r - 1)), z1 = Math.min(N, Math.ceil(cz + r + 1));
      for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) {
        const dx = x + 0.5 - cx, dz = z + 0.5 - cz;
        const cov = Math.min(1, Math.max(0, r + 0.5 - Math.sqrt(dx * dx + dz * dz)));
        if (cov <= 0) continue;
        const i = (z * N + x) * 4;
        for (let c = 0; c < 4; c++) px[i + c] = Math.round(px[i + c] * (1 - cov) + col[c] * cov);
      }
    }
  }
  return { N, res, px };
}

// ---------- Mozgók helyzete ----------
// out: [x, z, irányszög]
export function pathPos(p, s, out) {
  if (p.k === 'r') {
    const w = p.x1 - p.x0, d = p.z1 - p.z0;
    s = ((s % p.len) + p.len) % p.len;
    if (s < w) { out[0] = p.x0 + s; out[1] = p.z0; out[2] = Math.PI / 2; }
    else if (s < w + d) { out[0] = p.x1; out[1] = p.z0 + s - w; out[2] = 0; }
    else if (s < 2 * w + d) { out[0] = p.x1 - (s - w - d); out[1] = p.z1; out[2] = -Math.PI / 2; }
    else { out[0] = p.x0; out[1] = p.z1 - (s - 2 * w - d); out[2] = Math.PI; }
    return out;
  }
  s = ((s % p.len) + p.len) % p.len;
  const L = p.L, lane = p.lane;
  const dx = (p.bx - p.ax) / L, dz = (p.bz - p.az) / L;
  // jobbra tartás: a menetirány jobb oldala (-dz, dx)
  const nx = -dz, nz = dx;
  const arc = Math.PI * lane;
  if (s < L) {
    out[0] = p.ax + dx * s + nx * lane; out[1] = p.az + dz * s + nz * lane; out[2] = Math.atan2(dx, dz);
  } else if (s < L + arc) {
    const a = (s - L) / lane;   // 0..π
    const cx = p.bx, cz = p.bz;
    const c = Math.cos(a), sn = Math.sin(a);
    // a jobb oldali sávból (n) fordul át a bal oldaliba (-n), előre kifelé ívelve
    out[0] = cx + nx * lane * c + dx * lane * sn; out[1] = cz + nz * lane * c + dz * lane * sn;
    const tx = -nx * sn + dx * c, tz = -nz * sn + dz * c;
    out[2] = Math.atan2(tx, tz);
  } else if (s < 2 * L + arc) {
    const q = s - L - arc;
    out[0] = p.bx - dx * q - nx * lane; out[1] = p.bz - dz * q - nz * lane; out[2] = Math.atan2(-dx, -dz);
  } else {
    const a = (s - 2 * L - arc) / lane;
    const c = Math.cos(a), sn = Math.sin(a);
    out[0] = p.ax - nx * lane * c - dx * lane * sn; out[1] = p.az - nz * lane * c - dz * lane * sn;
    const tx = nx * sn - dx * c, tz = nz * sn - dz * c;
    out[2] = Math.atan2(tx, tz);
  }
  return out;
}
