// Városfaló – játéklogika (lyukak, elnyelés, gépi ellenfelek). three.js nélkül, Node-ban is fut.
import { pathPos, rngFrom, T } from './city.js';

export const FIT = 0.98;            // a tárgy „sugara” legfeljebb ennyiszerese lehet a lyukénak
export const EAT_RATIO = 1.12;       // ennyivel nagyobb lyuk nyel el egy kisebbet
export const R0 = 1.3;
export const RESPAWN = 3;
export const PROTECT = 2.5;
export const BOOST = { dur: 1.2, mul: 1.75, cd: 5 };
// Növekedés: nincs felső korlát. Nagy méretnél a sebesség a sugárral arányosan nő (a képernyőn
// ugyanolyan gyorsnak tűnik), és egy falat a mérettel arányosan többet ér – így a tömeg nagyjából
// ugyanannyi idő alatt duplázódik kicsiként és óriásként is, egészen a pálya kitöltéséig.
// (A söpört terület ∝ r·v, a tömeg ∝ r², ezért a szorzó ∝ r / v – így a relatív növekedés állandó.)
export const GROW = { spdR: 32, spdK: 0.3, mul: 1, covK: 0.85, covMax: 0.8 };
export function radiusFor(mass) { return R0 + 0.17 * Math.sqrt(Math.max(0, mass)); }
export function speedFor(r) { return 8.2 + 0.32 * Math.min(r, GROW.spdR) + GROW.spdK * Math.max(0, r - GROW.spdR); }
// S: pálya oldala – ha a lyuk már a pálya nagy részét takarja, a maradék falatok többet érnek,
// hogy a végső kitöltés se lassuljon be (a szabad terület ∝ 1 − lefedettség).
export function gainMul(mass, S) {
  const r = radiusFor(mass);
  const cov = S ? Math.min(GROW.covMax, GROW.covK * Math.PI * r * r / (S * S)) : 0;
  return Math.max(1, GROW.mul * r / speedFor(r)) / (1 - cov);
}
// Elnyelt tárgyak visszanövése (mp): kicsik gyorsan, nagy épületek kicsit lassabban; ha épp lyuk van
// a helyén, megvárja, amíg elmegy.
export const REGROW = { base: 3.5, k: 1.6, jit: 0.35, blockedRetry: 0.7 };
export function regrowDelay(rad, u) { return (REGROW.base + REGROW.k * Math.sqrt(rad)) * (1 - REGROW.jit + 2 * REGROW.jit * u); }

export const LEVELS = [
  { name: 'Könnyű', react: 0.95, spd: 0.8, scan: 22, preyScan: 14, noise: 0.55, hunt: 0.15, huntRatio: 1.6, flee: 0.35, fleeDist: 5, boost: 0, topK: 5, lead: 0, cluster: 0 },
  { name: 'Normál', react: 0.55, spd: 0.9, scan: 34, preyScan: 36, noise: 0.28, hunt: 0.55, huntRatio: 1.3, flee: 0.75, fleeDist: 11, boost: 0.3, topK: 3, lead: 0.25, cluster: 0 },
  { name: 'Nehéz', react: 0.3, spd: 0.97, scan: 48, preyScan: 60, noise: 0.1, hunt: 0.85, huntRatio: 1.18, flee: 0.95, fleeDist: 18, boost: 0.7, topK: 1, lead: 0.6, cluster: 0.5 },
  { name: 'Profi', react: 0.14, spd: 1.04, scan: 64, preyScan: 120, noise: 0.03, hunt: 1, huntRatio: 1.13, flee: 1, fleeDist: 26, boost: 1, topK: 1, lead: 1, cluster: 1 },
];

export class World {
  constructor(city, opts = {}) {
    this.city = city;
    this.S = city.S;
    this.auth = opts.auth !== false;
    this.mode = opts.mode || 'time';     // 'time' | 'last' | 'endless'
    this.rng = rngFrom((opts.seed || city.seed) ^ 0x5bd1e995);
    const st = city.st, mv = city.mv;
    this.nS = st.n; this.nM = mv.n; this.N = st.n + mv.n;
    this.eaten = new Uint8Array(this.N);          // 0 = áll, 1 = elnyelve, 2 = saját igény (visszaigazolásra vár)
    this.owner = new Int16Array(this.N).fill(-1);
    this.rad = new Float32Array(this.N); this.pts = new Float32Array(this.N);
    this.rad.set(st.rad, 0); this.rad.set(mv.rad, st.n);
    this.pts.set(st.pts, 0); this.pts.set(mv.pts, st.n);
    this.eatenPts = 0;            // a város jelenleg elnyelt része (pont)
    this.peakPts = 0;             // ennek csúcsa
    this.totalEatenPts = 0;       // összesen elnyelt (a visszanőtteket újra számolva)
    this.regrowAt = new Float32Array(this.N);    // mikor nőhet vissza (0 = nincs ütemezve)
    this.regrowScan = 0;
    this.rrng = rngFrom(((opts.seed || city.seed) ^ 0x2c1b3c6d) >>> 0);
    let mr = 0; for (let g = 0; g < this.N; g++) if (this.rad[g] > mr) mr = this.rad[g];
    this.maxRad = mr;
    this.T = 0;
    // rács a statikus tárgyakhoz
    this.cell = 16;
    this.gw = Math.ceil(this.S / this.cell);
    const cnt = new Uint32Array(this.gw * this.gw + 1);
    this.big = [];
    const ci = new Int32Array(st.n);
    for (let i = 0; i < st.n; i++) {
      if (st.rad[i] > 14) { this.big.push(i); ci[i] = -1; continue; }
      const c = this.cellOf(st.x[i], st.z[i]); ci[i] = c; cnt[c + 1]++;
    }
    for (let c = 0; c < this.gw * this.gw; c++) cnt[c + 1] += cnt[c];
    this.cStart = cnt.slice();
    this.cItems = new Int32Array(cnt[this.gw * this.gw]);
    const fill = cnt.slice();
    for (let i = 0; i < st.n; i++) if (ci[i] >= 0) this.cItems[fill[ci[i]]++] = i;
    // mozgók
    this.mx = new Float32Array(mv.n); this.mz = new Float32Array(mv.n); this.ma = new Float32Array(mv.n);
    this.mcell = 24; this.mgw = Math.ceil(this.S / this.mcell);
    this.mHead = new Int32Array(this.mgw * this.mgw); this.mNext = new Int32Array(mv.n);
    this._pp = [0, 0, 0];
    this.holes = [];
    this.pending = new Map();      // gid -> pts (saját, visszaigazolatlan)
    this.onEat = null;             // (gid, holeIdx, fromNet)
    this.onKill = null;            // (victim, eater)
    this.onRespawn = null;
    this.onRegrow = null;          // (gid) – tárgy visszanőtt
    this.updateMovers();
  }
  cellOf(x, z) {
    const gx = Math.min(this.gw - 1, Math.max(0, Math.floor(x / this.cell)));
    const gz = Math.min(this.gw - 1, Math.max(0, Math.floor(z / this.cell)));
    return gz * this.gw + gx;
  }
  objX(g) { return g < this.nS ? this.city.st.x[g] : this.mx[g - this.nS]; }
  objZ(g) { return g < this.nS ? this.city.st.z[g] : this.mz[g - this.nS]; }

  updateMovers() {
    const mv = this.city.mv, paths = this.city.paths, p = this._pp, T = this.T;
    this.mHead.fill(-1);
    for (let i = 0; i < mv.n; i++) {
      if (this.eaten[this.nS + i]) continue;
      pathPos(paths[mv.p[i]], mv.s0[i] + mv.v[i] * T, p);
      this.mx[i] = p[0]; this.mz[i] = p[1]; this.ma[i] = p[2];
      const gx = Math.min(this.mgw - 1, Math.max(0, Math.floor(p[0] / this.mcell)));
      const gz = Math.min(this.mgw - 1, Math.max(0, Math.floor(p[1] / this.mcell)));
      const c = gz * this.mgw + gx;
      this.mNext[i] = this.mHead[c]; this.mHead[c] = i;
    }
  }
  // minden tárgy (gid) egy körön belül: fn(gid, x, z, d2)
  query(x, z, R, fn) {
    const st = this.city.st, c = this.cell, gw = this.gw;
    const gx0 = Math.max(0, Math.floor((x - R) / c)), gx1 = Math.min(gw - 1, Math.floor((x + R) / c));
    const gz0 = Math.max(0, Math.floor((z - R) / c)), gz1 = Math.min(gw - 1, Math.floor((z + R) / c));
    const R2 = R * R;
    for (let gz = gz0; gz <= gz1; gz++) for (let gx = gx0; gx <= gx1; gx++) {
      const cc = gz * gw + gx;
      for (let k = this.cStart[cc], e = this.cStart[cc + 1]; k < e; k++) {
        const i = this.cItems[k];
        if (this.eaten[i]) continue;
        const dx = st.x[i] - x, dz = st.z[i] - z, d2 = dx * dx + dz * dz;
        if (d2 < R2) fn(i, st.x[i], st.z[i], d2);
      }
    }
    for (const i of this.big) {
      if (this.eaten[i]) continue;
      const dx = st.x[i] - x, dz = st.z[i] - z, d2 = dx * dx + dz * dz;
      const rr = R + st.rad[i];
      if (d2 < rr * rr) fn(i, st.x[i], st.z[i], d2);
    }
    const mc = this.mcell, mgw = this.mgw;
    const mx0 = Math.max(0, Math.floor((x - R) / mc)), mx1 = Math.min(mgw - 1, Math.floor((x + R) / mc));
    const mz0 = Math.max(0, Math.floor((z - R) / mc)), mz1 = Math.min(mgw - 1, Math.floor((z + R) / mc));
    for (let gz = mz0; gz <= mz1; gz++) for (let gx = mx0; gx <= mx1; gx++) {
      for (let i = this.mHead[gz * mgw + gx]; i >= 0; i = this.mNext[i]) {
        const g = this.nS + i;
        if (this.eaten[g]) continue;
        const dx = this.mx[i] - x, dz = this.mz[i] - z, d2 = dx * dx + dz * dz;
        if (d2 < R2) fn(g, this.mx[i], this.mz[i], d2);
      }
    }
  }

  addHole(o) {
    const h = Object.assign({
      idx: this.holes.length, name: 'Lyuk', color: 0xffffff, kind: 'bot', local: false,
      x: this.S / 2, z: this.S / 2, vx: 0, vz: 0, dx: 0, dz: 0, mag: 0,
      mass: 0, score: 0, r: R0, alive: true, life: 0, respawnAt: 0, prot: 0, boostUntil: 0, boostReady: 0, boosting: false,
      kills: 0, deaths: 0, eats: 0, place: 0, outAt: 0, level: 1, ai: null, hostMass: 0,
    }, o);
    h.r = radiusFor(h.mass);
    this.holes.push(h);
    return h;
  }
  dispMass(h) {
    if (this.auth || !h.local) return h.mass;
    let p = 0; for (const v of this.pending.values()) p += v;
    return h.mass + p;
  }
  // [x, z, safe] – safe: egyetlen élő lyuk sem takarja (óriás lyuk mellett is keres szabad sarkot)
  spawnPoint() {
    let best = null, bd = -1e9, bestSafe = false;
    const clearOf = (x, z) => { let c = 1e9; for (const h of this.holes) { if (!h.alive) continue; const d = Math.hypot(h.x - x, h.z - z) - h.r - 8 - speedFor(h.r); if (d < c) c = d; } return c; };
    for (let t = 0; t < 24; t++) {
      const x = 15 + this.rng() * (this.S - 30), z = 15 + this.rng() * (this.S - 30);
      let md = 1e9;
      for (const h of this.holes) {
        if (!h.alive) continue;
        const d = Math.hypot(h.x - x, h.z - z) - h.r * 2.5;
        if (d < md) md = d;
      }
      const safe = clearOf(x, z) > 0;
      // legyen a közelben apró falnivaló (ember, tűzcsap, pad…), hogy rögtön legyen mit enni
      let food = 0;
      const st = this.city.st, mv = this.city.mv, nS = this.nS;
      this.query(x, z, 13, (g) => { const rad = g < nS ? st.rad[g] : mv.rad[g - nS]; if (rad <= 1.25) food++; });
      const sc = Math.min(md, 55) + Math.min(food, 10) * 3 + (safe ? 1e6 : 0);
      if (sc > bd) { bd = sc; best = [x, z]; bestSafe = safe; }
      if (md > 55 && food >= 10) break;
    }
    if (!bestSafe) {
      // a pálya nagy részét lyuk takarja: a szélek és sarkok közül a legszabadabb
      const S = this.S, m = 12;
      let bc = -1e9;
      for (const [x, z] of [[m, m], [S - m, m], [m, S - m], [S - m, S - m], [S / 2, m], [S / 2, S - m], [m, S / 2], [S - m, S / 2]]) {
        const c = clearOf(x, z);
        if (c > bc) { bc = c; if (c > 0) { best = [x, z]; bestSafe = true; } }
      }
    }
    best.push(bestSafe);
    return best;
  }
  respawn(h, at) {
    const [x, z] = at || this.spawnPoint();
    h.x = x; h.z = z; h.vx = h.vz = 0; h.mass = 0; h.r = R0; h.alive = true; h.life++;
    h.prot = this.T + PROTECT; h.boostReady = this.T; h.ai = null;
    if (this.onRespawn) this.onRespawn(h);
  }
  boost(h) {
    if (!h.alive || this.T < h.boostReady) return false;
    h.boostUntil = this.T + BOOST.dur; h.boostReady = this.T + BOOST.cd;
    return true;
  }

  // ---- lépés ----
  step(dt) {
    this.T += dt;
    this.updateMovers();
    for (const h of this.holes) {
      if (!h.alive) {
        if (this.auth && h.kind === 'bot' && this.T >= h.respawnAt) {
          // ha mindenhol óriás lyuk van, a gép kivár (nem éled újra azonnali halálba)
          const p = this.spawnPoint();
          if (p[2]) this.respawn(h, p); else h.respawnAt = this.T + 1.5;
        }
        continue;
      }
      if (h.kind === 'bot' && this.auth) this.botAI(h, dt);
      if (h.local || (h.kind === 'bot' && this.auth)) this.move(h, dt);
      const tr = radiusFor(this.dispMass(h));
      h.r += (tr - h.r) * Math.min(1, dt * 4);
    }
    for (const h of this.holes) {
      if (!h.alive) continue;
      if (h.local || (h.kind === 'bot' && this.auth)) this.eatCheck(h);
    }
    if (this.auth) {
      this.holeCheck();
      if (this.T >= this.regrowScan) { this.regrowScan = this.T + 0.2; this.regrowCheck(); }
    }
  }
  move(h, dt) {
    h.boosting = this.T < h.boostUntil;
    const sp = speedFor(h.r) * (h.kind === 'bot' ? LEVELS[h.level].spd : 1) * (h.boosting ? BOOST.mul : 1);
    const tx = h.dx * h.mag * sp, tz = h.dz * h.mag * sp;
    const k = Math.min(1, dt * (h.boosting ? 10 : 7));
    h.vx += (tx - h.vx) * k; h.vz += (tz - h.vz) * k;
    h.x += h.vx * dt; h.z += h.vz * dt;
    const m = 1;
    if (h.x < m) { h.x = m; h.vx = 0; } if (h.x > this.S - m) { h.x = this.S - m; h.vx = 0; }
    if (h.z < m) { h.z = m; h.vz = 0; } if (h.z > this.S - m) { h.z = this.S - m; h.vz = 0; }
  }
  eatCheck(h) {
    const r = h.r;
    this.query(h.x, h.z, r, (g, x, z, d2) => {
      const rad = this.rad[g];
      if (rad > r * FIT) return;
      const lim = r - rad * 0.3;
      if (d2 > lim * lim) return;
      this.tryEat(g, h);
    });
  }
  // egy falat értéke a lyuk méretével nő (gainMul)
  gain(g, h) { return this.pts[g] * gainMul(h.mass, this.S); }
  tryEat(g, h) {
    if (this.eaten[g]) return;
    if (this.auth) { this.grant(g, h.idx); return; }
    this.eaten[g] = 2;
    this.pending.set(g, this.pts[g] * gainMul(this.dispMass(h), this.S));
    if (this.onEat) this.onEat(g, h.idx, false);
  }
  grant(g, idx) {
    if (this.eaten[g] === 1) return false;
    this.eaten[g] = 1; this.owner[g] = idx;
    const h = this.holes[idx], p = this.pts[g];
    this.noteEaten(g);
    if (h && this.auth) { const v = this.gain(g, h); h.mass += v; h.score += v; h.eats++; }
    if (this.onEat) this.onEat(g, idx, false);
    return true;
  }
  noteEaten(g) {
    const p = this.pts[g];
    this.eatenPts += p; this.totalEatenPts += p;
    if (this.eatenPts > this.peakPts) this.peakPts = this.eatenPts;
    this.regrowAt[g] = this.T + regrowDelay(this.rad[g], this.rrng());
  }
  // a házigazda (vagy egyjátékos) dönt: lejárt idejű, szabad helyű tárgyak visszanőnek
  regrowCheck() {
    const T = this.T, N = this.N, nS = this.nS, eaten = this.eaten, ra = this.regrowAt, rad = this.rad;
    const hs = []; for (const h of this.holes) if (h.alive) hs.push(h);
    const st = this.city.st, mv = this.city.mv, paths = this.city.paths, p = this._pp;
    for (let g = 0; g < N; g++) {
      if (eaten[g] !== 1 || ra[g] > T) continue;
      let x, z;
      if (g < nS) { x = st.x[g]; z = st.z[g]; } else { const i = g - nS; pathPos(paths[mv.p[i]], mv.s0[i] + mv.v[i] * T, p); x = p[0]; z = p[1]; }
      let blocked = false;
      for (const h of hs) {
        const dx = h.x - x, dz = h.z - z, l = h.r + rad[g] + 1.5;
        if (dx * dx + dz * dz < l * l) { blocked = true; break; }
      }
      if (blocked) { ra[g] = T + REGROW.blockedRetry * (0.6 + 0.8 * this.rrng()); continue; }
      this.regrow(g);
    }
  }
  regrow(g) {
    if (this.eaten[g] !== 1) return false;
    this.eaten[g] = 0; this.owner[g] = -1; this.regrowAt[g] = 0;
    this.eatenPts = Math.max(0, this.eatenPts - this.pts[g]);
    if (g >= this.nS) {
      const i = g - this.nS, mv = this.city.mv, p = this._pp;
      pathPos(this.city.paths[mv.p[i]], mv.s0[i] + mv.v[i] * this.T, p);
      this.mx[i] = p[0]; this.mz[i] = p[1]; this.ma[i] = p[2];
    }
    if (this.onRegrow) this.onRegrow(g);
    return true;
  }
  // kliens: a házigazda döntése egy tárgyról
  applyGrant(g, idx, me) {
    if (g < 0 || g >= this.N) return;
    if (this.eaten[g] === 1) return;
    const wasPending = this.pending.has(g);
    this.pending.delete(g);
    this.eaten[g] = 1; this.owner[g] = idx;
    this.noteEaten(g);
    if (idx === me && this.holes[me]) this.holes[me].eats++;
    if (!wasPending && this.onEat) this.onEat(g, idx, true);
  }
  holeCheck() {
    const hs = this.holes;
    for (const a of hs) {
      if (!a.alive) continue;
      for (const b of hs) {
        if (b === a || !b.alive || this.T < b.prot) continue;
        if (a.r < b.r * EAT_RATIO) continue;
        const dx = a.x - b.x, dz = a.z - b.z, lim = a.r - b.r * 0.35;
        if (dx * dx + dz * dz < lim * lim) this.kill(b, a);
      }
    }
  }
  kill(b, a) {
    const tr = b.mass * 0.5;
    a.mass += tr; a.score += tr; a.kills++;
    b.mass = 0; b.alive = false; b.deaths++;
    b.respawnAt = this.mode === 'last' ? Infinity : this.T + RESPAWN;
    b.outAt = this.T;
    if (this.onKill) this.onKill(b, a);
  }
  aliveCount() { let n = 0; for (const h of this.holes) if (h.alive) n++; return n; }

  // ---- gépi ellenfelek ----
  botAI(h, dt) {
    const L = LEVELS[h.level];
    let ai = h.ai;
    if (!ai) ai = h.ai = { next: 0, tx: h.x, tz: h.z, tg: -1, prey: null, mode: 'food', ph: this.rng() * 10, wx: 0, wz: 0 };
    if (this.T >= ai.next || (ai.tg >= 0 && this.eaten[ai.tg]) || (ai.prey && !ai.prey.alive)) {
      ai.next = this.T + L.react * (0.8 + this.rng() * 0.4);
      this.botThink(h, ai, L);
    }
    // célpont követése
    let tx = ai.tx, tz = ai.tz;
    if (ai.mode === 'food' && ai.tg >= 0) { tx = this.objX(ai.tg); tz = this.objZ(ai.tg); }
    else if (ai.mode === 'hunt' && ai.prey) {
      const p = ai.prey, d = Math.hypot(p.x - h.x, p.z - h.z);
      const t = L.lead * d / Math.max(4, speedFor(h.r));
      tx = p.x + p.vx * t; tz = p.z + p.vz * t;
    } else if (ai.mode === 'flee' && ai.threat) {
      const q = ai.threat;
      let ax = h.x - q.x, az = h.z - q.z; const l = Math.hypot(ax, az) || 1; ax /= l; az /= l;
      // falak elkerülése: a szél felől befelé terel
      const m = 30;
      if (h.x < m) ax += (m - h.x) / m * 1.5; if (h.x > this.S - m) ax -= (h.x - this.S + m) / m * 1.5;
      if (h.z < m) az += (m - h.z) / m * 1.5; if (h.z > this.S - m) az -= (h.z - this.S + m) / m * 1.5;
      tx = h.x + ax * 20; tz = h.z + az * 20;
    }
    let dx = tx - h.x, dz = tz - h.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.3) { h.mag = 0; return; }
    dx /= d; dz /= d;
    // pontatlanság
    const n = L.noise * Math.sin(this.T * 1.7 + ai.ph) * (ai.mode === 'flee' ? 0.4 : 1);
    const c = Math.cos(n), s = Math.sin(n);
    const ndx = dx * c - dz * s, ndz = dx * s + dz * c;
    // fordulás simítása
    const turn = Math.min(1, dt * (3 + 9 * (1 - L.noise)));
    let hx = h.dx + (ndx - h.dx) * turn, hz = h.dz + (ndz - h.dz) * turn;
    const hl = Math.hypot(hx, hz) || 1;
    h.dx = hx / hl; h.dz = hz / hl;
    h.mag = ai.mode === 'food' && d < h.r * 0.5 ? Math.max(0.35, d / (h.r * 0.5)) : 1;
  }
  botThink(h, ai, L) {
    const rng = this.rng;
    // 1) veszély
    let threat = null, tg = 1e9;
    for (const o of this.holes) {
      if (o === h || !o.alive || o.r < h.r * EAT_RATIO) continue;
      const gap = Math.hypot(o.x - h.x, o.z - h.z) - o.r;
      if (gap < tg) { tg = gap; threat = o; }
    }
    if (threat && tg < L.fleeDist + h.r * 1.5 && rng() < L.flee) {
      ai.mode = 'flee'; ai.threat = threat; ai.tg = -1; ai.prey = null;
      if (L.boost && tg < h.r + 6 && rng() < L.boost) this.boost(h);
      return;
    }
    // 2) préda
    if (rng() < L.hunt) {
      let prey = null, pd = 1e9;
      for (const o of this.holes) {
        if (o === h || !o.alive || this.T < o.prot || h.r < o.r * L.huntRatio) continue;
        const d = Math.hypot(o.x - h.x, o.z - h.z);
        // közelebbi és nagyobb préda többet ér
        const sc = d - o.r * 3;
        if (d < L.preyScan + h.r * 2 && sc < pd) { pd = sc; prey = o; }
      }
      if (prey) {
        ai.mode = 'hunt'; ai.prey = prey; ai.tg = -1;
        const pdd = Math.hypot(prey.x - h.x, prey.z - h.z);
        if (L.boost && pdd < h.r * 2 + 10 && rng() < L.boost) this.boost(h);
        return;
      }
    }
    // 3) étel
    // a lyuk alatti rész úgyis elfogy: a pereme körül keresünk (óriás méretnél sem az egész pályát)
    const scan = h.r + L.scan + Math.min(h.r * 0.5, 90);
    const lim = h.r * FIT;
    const top = [];
    const K = L.topK;
    const cl = L.cluster;
    let cellSum = null;
    if (cl) {
      cellSum = new Map();
      this.query(h.x, h.z, scan, (g, x, z) => {
        if (this.rad[g] > lim) return;
        const c = this.cellOf(x, z);
        cellSum.set(c, (cellSum.get(c) || 0) + this.pts[g]);
      });
    }
    this.query(h.x, h.z, scan, (g, x, z, d2) => {
      if (this.rad[g] > lim) return;
      let v = this.pts[g];
      if (cellSum) v += cl * 0.35 * cellSum.get(this.cellOf(x, z));
      // a túl kicsi falatok kevésbé érdekesek a nagy lyuknak
      const sc = v / (Math.sqrt(d2) + 6 + h.r * 0.5);
      if (top.length < K) { top.push([sc, g]); top.sort((a, b) => b[0] - a[0]); }
      else if (sc > top[K - 1][0]) { top[K - 1] = [sc, g]; top.sort((a, b) => b[0] - a[0]); }
    });
    if (top.length) {
      ai.mode = 'food'; ai.prey = null;
      ai.tg = top[Math.floor(rng() * top.length)][1];
      return;
    }
    // 4) kóborlás
    ai.mode = 'wander'; ai.tg = -1; ai.prey = null;
    if (Math.hypot(ai.tx - h.x, ai.tz - h.z) < 8 || rng() < 0.2) {
      ai.tx = 20 + rng() * (this.S - 40); ai.tz = 20 + rng() * (this.S - 40);
    }
  }
}
void T;
