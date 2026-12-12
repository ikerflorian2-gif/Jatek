// Városfaló – low-poly geometria a tárgyakhoz (three.js nélkül: csak tömbök).
// Statikus tárgyak: darabokra (chunk) összevont geometria, csúcsonként tárgyazonosítóval,
// így egy tárgy elrejtése egyetlen bájt egy textúrában.
import { T, rngFrom } from './city.js';

export const SUN = { x: 0.55, z: 0.38 };   // árnyék eltolás / méter magasság
export const WIN = { NONE: 0, HOUSE: 1, GLASS: 2, SHOP: 3, PANEL: 4, CHURCH: 5 };

// sRGB hex -> lineáris 0..255
const colCache = new Map();
export function lin(hex, mul = 1) {
  const k = hex + '|' + mul;
  let c = colCache.get(k);
  if (c) return c;
  const f = (v) => { v /= 255; v = v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); return Math.min(255, Math.round(v * mul * 255)); };
  c = [f((hex >> 16) & 255), f((hex >> 8) & 255), f(hex & 255)];
  colCache.set(k, c);
  return c;
}

export class Geo {
  constructor(cap = 4096, icap = 6144, withUv = true) {
    this.withUv = withUv;
    this.alloc(cap, icap);
    this.nv = 0; this.ni = 0;
    this.xf(0, 0, 0);
    this.code = 0; this.mask = 255;
  }
  alloc(cap, icap) {
    const g = (A, n, old) => { const a = new A(n); if (old) a.set(old.subarray(0, Math.min(old.length, n))); return a; };
    this.pos = g(Float32Array, cap * 3, this.pos);
    this.nor = g(Int8Array, cap * 4, this.nor);
    this.col = g(Uint8Array, cap * 4, this.col);
    if (this.withUv) { this.uv = g(Int16Array, cap * 2, this.uv); this.oid = g(Float32Array, cap, this.oid); }
    this.idx = g(Uint32Array, icap, this.idx);
    this.cap = cap; this.icap = icap;
  }
  ensure(nv, ni) {
    if (this.nv + nv > this.cap || this.ni + ni > this.icap) {
      let c = this.cap, ic = this.icap;
      while (this.nv + nv > c) c *= 2;
      while (this.ni + ni > ic) ic *= 2;
      this.alloc(c, ic);
    }
  }
  xf(x, z, ang, y = 0) { this.tx = x; this.tz = z; this.ty = y; this.c = Math.cos(ang); this.s = Math.sin(ang); }
  // pts: [[x,y,z],...] lokális koordinátákban, konvex sokszög, CCW kívülről nézve
  face(pts, col, aw = 0, uvs = null, mul = null) {
    const n = pts.length;
    this.ensure(n, (n - 2) * 3);
    const c = this.c, s = this.s;
    // normál a lokális pontokból, majd elforgatva
    const [ax, ay, az] = pts[0], [bx, by, bz] = pts[1], [cx, cy, cz] = pts[2];
    let nx = (by - ay) * (cz - az) - (bz - az) * (cy - ay);
    let ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
    let nz = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
    nx /= l; ny /= l; nz /= l;
    const wnx = nx * c + nz * s, wnz = -nx * s + nz * c;
    const base = this.nv;
    for (let k = 0; k < n; k++) {
      const p = pts[k];
      const i = this.nv++;
      this.pos[i * 3] = this.tx + p[0] * c + p[2] * s;
      this.pos[i * 3 + 1] = this.ty + p[1];
      this.pos[i * 3 + 2] = this.tz - p[0] * s + p[2] * c;
      this.nor[i * 4] = Math.round(wnx * 127); this.nor[i * 4 + 1] = Math.round(ny * 127); this.nor[i * 4 + 2] = Math.round(wnz * 127); this.nor[i * 4 + 3] = 0;
      const m = mul ? mul[k] : 1;
      this.col[i * 4] = Math.min(255, col[0] * m); this.col[i * 4 + 1] = Math.min(255, col[1] * m); this.col[i * 4 + 2] = Math.min(255, col[2] * m); this.col[i * 4 + 3] = this.mask;
      if (this.withUv) {
        this.oid[i] = this.code + aw;
        if (uvs) { this.uv[i * 2] = Math.round(uvs[k][0] * 16); this.uv[i * 2 + 1] = Math.round(uvs[k][1] * 16); } else { this.uv[i * 2] = 0; this.uv[i * 2 + 1] = 0; }
      }
    }
    for (let k = 1; k < n - 1; k++) { this.idx[this.ni++] = base; this.idx[this.ni++] = base + k; this.idx[this.ni++] = base + k + 1; }
  }
  // doboz: x0..x1, y0..y1, z0..z1 (lokális), falszín, tetőszín; opt: {aw, fh (emelet), ww (ablak), ao, gy (ablakrács kezdete), bottom}
  box(x0, y0, z0, x1, y1, z1, col, top, o) {
    const aw = o && o.aw || 0;
    const ao = o && o.ao !== undefined ? o.ao : (y0 < 0.05 ? 0.74 : 1);
    const mul = [ao, ao, 1, 1];
    const fh = o && o.fh || 3, ww = o && o.ww || 2.6, gy = o && o.gy !== undefined ? o.gy : y0;
    const wall = (p, len) => {
      if (!aw) { this.face(p, col, 0, null, mul); return; }
      const nw = Math.max(1, Math.round(len / ww));
      const v0 = (y0 - gy) / fh, v1 = (y1 - gy) / fh;
      this.face(p, col, aw, [[0, v0], [nw, v0], [nw, v1], [0, v1]], mul);
    };
    wall([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], x1 - x0);
    wall([[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], x1 - x0);
    wall([[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], z1 - z0);
    wall([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], z1 - z0);
    this.face([[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], top || col);
    if (o && o.bottom) this.face([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], col);
  }
  // nyeregtető: gerinc x irányban
  gable(x0, y0, z0, x1, z1, rh, col, endCol) {
    const zm = (z0 + z1) / 2, yr = y0 + rh;
    this.face([[x0, y0, z1], [x1, y0, z1], [x1, yr, zm], [x0, yr, zm]], col);
    this.face([[x1, y0, z0], [x0, y0, z0], [x0, yr, zm], [x1, yr, zm]], col);
    this.face([[x1, y0, z1], [x1, y0, z0], [x1, yr, zm]], endCol || col);
    this.face([[x0, y0, z0], [x0, y0, z1], [x0, yr, zm]], endCol || col);
  }
  pyramid(x0, y0, z0, x1, z1, h, col) {
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, yt = y0 + h;
    this.face([[x0, y0, z1], [x1, y0, z1], [cx, yt, cz]], col);
    this.face([[x1, y0, z1], [x1, y0, z0], [cx, yt, cz]], col);
    this.face([[x1, y0, z0], [x0, y0, z0], [cx, yt, cz]], col);
    this.face([[x0, y0, z0], [x0, y0, z1], [cx, yt, cz]], col);
  }
  cyl(cx, cz, r, y0, y1, n, col, top, r2) {
    const rt = r2 === undefined ? r : r2;
    const ring = [];
    for (let k = 0; k < n; k++) { const a = (k / n) * Math.PI * 2; ring.push([Math.cos(a), Math.sin(a)]); }
    const ao = y0 < 0.05 ? 0.78 : 1;
    for (let k = 0; k < n; k++) {
      const [c0, s0] = ring[k], [c1, s1] = ring[(k + 1) % n];
      this.face([[cx + c1 * r, y0, cz + s1 * r], [cx + c0 * r, y0, cz + s0 * r], [cx + c0 * rt, y1, cz + s0 * rt], [cx + c1 * rt, y1, cz + s1 * rt]], col, 0, null, [ao, ao, 1, 1]);
    }
    if (top !== null && rt > 0.001) {
      const p = [];
      for (let k = n - 1; k >= 0; k--) p.push([cx + ring[k][0] * rt, y1, cz + ring[k][1] * rt]);
      this.face(p, top || col);
    }
  }
  cone(cx, cz, r, y0, h, n, col) {
    for (let k = 0; k < n; k++) {
      const a0 = (k / n) * Math.PI * 2, a1 = ((k + 1) / n) * Math.PI * 2;
      this.face([[cx + Math.cos(a1) * r, y0, cz + Math.sin(a1) * r], [cx + Math.cos(a0) * r, y0, cz + Math.sin(a0) * r], [cx, y0 + h, cz]], col);
    }
  }
  // low-poly gömb (ikozaéder), sx/sy/sz sugarak
  blob(cx, cy, cz, sx, sy, sz, col, rot, col2) {
    const cr = Math.cos(rot || 0), sr = Math.sin(rot || 0);
    for (let f = 0; f < ICO_F.length; f += 3) {
      const p = [];
      for (let k = 0; k < 3; k++) {
        const v = ICO_V[ICO_F[f + k]];
        const x = v[0] * cr + v[2] * sr, z = -v[0] * sr + v[2] * cr;
        p.push([cx + x * sx, cy + v[1] * sy, cz + z * sz]);
      }
      const shade = col2 && (ICO_V[ICO_F[f]][1] + ICO_V[ICO_F[f + 1]][1] + ICO_V[ICO_F[f + 2]][1]) < -0.3 ? col2 : col;
      this.face(p, shade);
    }
  }
  // tetszőleges szögben elforgatott doboz (lokális xz-ben)
  rbox(cx, cz, ang, hw, hd, y0, y1, col, top, h1) {
    const c = Math.cos(ang), s = Math.sin(ang);
    const P = (x, z) => [cx + x * c + z * s, cz - x * s + z * c];
    const a = P(-hw, hd), b = P(hw, hd), d = P(hw, -hd), e = P(-hw, -hd);
    const yA = y1, yB = h1 === undefined ? y1 : h1;   // h1: a hátsó (−z) él magassága (lejtős lelátóhoz)
    this.face([[a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], yA, b[1]], [a[0], yA, a[1]]], col);
    this.face([[d[0], y0, d[1]], [e[0], y0, e[1]], [e[0], yB, e[1]], [d[0], yB, d[1]]], col);
    this.face([[b[0], y0, b[1]], [d[0], y0, d[1]], [d[0], yB, d[1]], [b[0], yA, b[1]]], col);
    this.face([[e[0], y0, e[1]], [a[0], y0, a[1]], [a[0], yA, a[1]], [e[0], yB, e[1]]], col);
    this.face([[a[0], yA, a[1]], [b[0], yA, b[1]], [d[0], yB, d[1]], [e[0], yB, e[1]]], top || col);
  }
}

const ICO_V = (() => {
  const t = (1 + Math.sqrt(5)) / 2;
  const v = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]];
  return v.map(([x, y, z]) => { const l = Math.sqrt(x * x + y * y + z * z); return [x / l, y / l, z / l]; });
})();
const ICO_F = [0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11, 1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1, 8, 3, 9, 4, 3, 4, 2, 3, 2, 6, 3, 6, 8, 3, 8, 9, 4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1];

// ---------- Paletták ----------
const P = {
  houseWall: [0xF3E6CF, 0xEBCFAE, 0xDCE6D3, 0xF2D5CB, 0xD3DEEA, 0xE8DDEF, 0xF6EEDC, 0xE5D2B8, 0xF0C9A0, 0xCFE3E0],
  roof: [0xB8553A, 0x9A4B3A, 0x5D6670, 0xA8683F, 0x7B4A3E, 0x4F5B66, 0xC0703E],
  flats: [0xECE7DE, 0xDCE1E6, 0xEFDCC6, 0xD0DAD0, 0xE8CDBE, 0xDAD3E8, 0xF1E2B8, 0xC9D9E6, 0xF2C6B4],
  office: [0xA9BFD0, 0x93AFC0, 0xBAC7D1, 0xB2BDB0, 0xCDBEA8, 0x9DB4C4, 0xD6CCBD],
  tower: [0x7FA2BD, 0x6E92AE, 0x8EAAB6, 0xA7B9C6, 0x5F86A6, 0x7E8FA8],
  shop: [0xF5E9D8, 0xE9D7C3, 0xF1F0EA, 0xE6E0F0, 0xDDEBE1],
  awning: [0xE4572E, 0x2E86AB, 0xF2A541, 0x4CAF7D, 0xC8553D, 0x7D5BA6, 0x1F9E89],
  leaf: [0x5FA845, 0x4E9A3F, 0x76B852, 0x3F8A44, 0x8BBF4A, 0x6BAF5B],
  leafWarm: [0xE0A43A, 0xD9773A, 0xC9B13C],
  pine: [0x2F6E4A, 0x3A7D50, 0x285F44],
  car: [0xE63946, 0xF1FAEE, 0x457B9D, 0x1D3557, 0x2A9D8F, 0xE9C46A, 0xF4A261, 0x264653, 0x8D99AE, 0xD62828, 0xFFFFFF, 0x3A86FF, 0x6A994E, 0xB5838D, 0x9B5DE5, 0x222831],
  shirt: [0xE63946, 0x3A86FF, 0xFFBE0B, 0x2A9D8F, 0xFB5607, 0x8338EC, 0xFF006E, 0x06D6A0, 0xF1FAEE, 0x118AB2, 0xEF476F, 0x73D2DE],
};
const pk = (r, arr) => arr[Math.floor(r() * arr.length)];

// ---------- Statikus tárgyak ----------
// a lokális koordinátarendszer: talpon y=0, középen, a homlokzat +z felé
export function buildStatic(g, t, w, d, h, v) {
  const r = rngFrom(v * 7 + 13);
  const hw = w / 2, hd = d / 2;
  const L = lin;
  switch (t) {
    case T.HYDRANT: {
      g.cyl(0, 0, 0.17, 0, 0.62, 6, L(0xD62828), L(0xB71C1C));
      g.cyl(0, 0, 0.11, 0.62, 0.8, 6, L(0xB71C1C));
      g.box(-0.24, 0.35, -0.06, 0.24, 0.47, 0.06, L(0xB71C1C));
      break;
    }
    case T.CONE: {
      g.box(-0.22, 0, -0.22, 0.22, 0.05, 0.22, L(0x333333));
      g.cyl(0, 0, 0.18, 0.05, 0.75, 6, L(0xFF7A1A), null, 0.03);
      g.cyl(0, 0, 0.115, 0.36, 0.46, 6, L(0xFFFFFF), null, 0.09);
      break;
    }
    case T.BIN: {
      const c = pk(r, [0x2F5D50, 0x3D4451, 0x3B6E8F]);
      g.cyl(0, 0, 0.27, 0, 0.88, 7, L(c), L(c, 0.7));
      g.cyl(0, 0, 0.3, 0.88, 0.98, 7, L(0x2B2B2B));
      break;
    }
    case T.DUMPSTER: {
      const c = pk(r, [0x2E7D4F, 0x3C5A8A, 0x6B6B6B]);
      g.box(-hw, 0.15, -hd, hw, h - 0.15, hd, L(c), L(c, 0.8));
      g.box(-hw - 0.05, h - 0.15, -hd - 0.05, hw + 0.05, h, hd + 0.05, L(0x2B2B2B));
      break;
    }
    case T.BENCH: {
      const wood = L(pk(r, [0xA0683A, 0x8C5A33, 0xB57C4A])), metal = L(0x34383F);
      g.box(-0.85, 0, -0.22, -0.75, 0.45, 0.22, metal); g.box(0.75, 0, -0.22, 0.85, 0.45, 0.22, metal);
      g.box(-0.9, 0.42, -0.25, 0.9, 0.5, 0.22, wood);
      g.box(-0.9, 0.55, -0.3, 0.9, 0.9, -0.22, wood);
      break;
    }
    case T.LAMP: {
      const m = L(0x3A3F47);
      g.box(-0.13, 0, -0.13, 0.13, 0.4, 0.13, m);
      g.box(-0.07, 0.4, -0.07, 0.07, 5.3, 0.07, m);
      g.box(-0.05, 5.2, -0.05, 0.05, 5.3, 1.0, m);
      g.box(-0.18, 5.05, 0.75, 0.18, 5.32, 1.25, L(0xFFF3C4), L(0x3A3F47));
      break;
    }
    case T.SIGN: {
      g.cyl(0, 0, 0.05, 0, 2.1, 5, L(0x9AA0A6));
      const c = pk(r, [0x1E5AA8, 0xD62828, 0x1E5AA8, 0xF2C200]);
      if (c === 0xD62828) g.cyl(0, 0.06, 0.32, 1.9, 1.96, 8, L(c));
      g.box(-0.3, 1.85, -0.04, 0.3, 2.5, 0.04, L(c));
      g.box(-0.22, 2.05, 0.04, 0.22, 2.3, 0.06, L(0xFFFFFF));
      break;
    }
    case T.SIGNAL: {
      const m = L(0x30343A);
      g.cyl(0, 0, 0.09, 0, 3.3, 5, m);
      g.box(-0.18, 3.0, -0.15, 0.18, 4.1, 0.15, m);
      g.box(-0.1, 3.85, 0.15, 0.1, 4.02, 0.2, L(0xFF3B30));
      g.box(-0.1, 3.6, 0.15, 0.1, 3.77, 0.2, L(0xFFCC00));
      g.box(-0.1, 3.35, 0.15, 0.1, 3.52, 0.2, L(0x34C759));
      break;
    }
    case T.MAILBOX: {
      g.box(-0.06, 0, -0.06, 0.06, 0.6, 0.06, L(0x3A3F47));
      g.box(-0.25, 0.6, -0.2, 0.25, 1.05, 0.2, L(0xD62828), L(0xB71C1C));
      g.box(-0.15, 0.92, 0.2, 0.15, 0.96, 0.22, L(0x222222));
      break;
    }
    case T.KIOSK: {
      const c = L(pk(r, [0x2E86AB, 0x1F9E89, 0xC8553D, 0x7D5BA6]));
      g.box(-1.2, 0, -1, 1.2, 2.3, 1, L(0xF4EFE6), L(0xDDD5C8), { aw: WIN.SHOP, fh: 2.6, ww: 1.2 });
      g.box(-1.45, 2.3, -1.25, 1.45, 2.75, 1.25, c, L(0xEDE6DA));
      break;
    }
    case T.BUSSTOP: {
      const m = L(0x5B6270);
      g.box(-1.75, 0, -0.6, -1.65, 2.4, -0.5, m); g.box(1.65, 0, -0.6, 1.75, 2.4, -0.5, m);
      g.box(-1.75, 0.3, -0.62, 1.75, 2.3, -0.56, L(0x9CC3D5));
      g.box(-1.85, 2.4, -0.7, 1.85, 2.55, 0.7, L(0xE8EDF2), L(0x4A90C2));
      g.box(-1.2, 0.42, -0.5, 1.2, 0.5, -0.1, L(0x8C5A33));
      break;
    }
    case T.BUSH: {
      const c = pk(r, P.leaf);
      g.blob(0, h * 0.5, 0, hw, h * 0.55, hd, L(c), r() * 6, L(c, 0.75));
      break;
    }
    case T.TREE: {
      const autumn = r() < 0.12;
      const c = autumn ? pk(r, P.leafWarm) : pk(r, P.leaf);
      const tr = Math.max(0.16, w * 0.06);
      g.box(-tr, 0, -tr, tr, h * 0.5, tr, L(0x7A5234));
      const cr = w / 2;
      if (r() < 0.45) {
        g.blob(0, h * 0.62, 0, cr, h * 0.3, cr, L(c), r() * 6, L(c, 0.72));
      } else {
        g.blob(-cr * 0.25, h * 0.55, cr * 0.1, cr * 0.8, h * 0.25, cr * 0.8, L(c), r() * 6, L(c, 0.72));
        g.blob(cr * 0.3, h * 0.7, -cr * 0.15, cr * 0.7, h * 0.24, cr * 0.7, L(c, 1.12), r() * 6, L(c, 0.8));
      }
      break;
    }
    case T.PINE: {
      const c = pk(r, P.pine);
      g.box(-0.18, 0, -0.18, 0.18, h * 0.3, 0.18, L(0x6B4A30));
      g.cone(0, 0, w * 0.5, h * 0.2, h * 0.45, 7, L(c));
      g.cone(0, 0, w * 0.4, h * 0.42, h * 0.4, 7, L(c, 1.1));
      g.cone(0, 0, w * 0.28, h * 0.64, h * 0.36, 7, L(c, 1.22));
      break;
    }
    case T.FOUNTAIN: {
      const R = w / 2, stone = L(0xD9D2C3);
      g.cyl(0, 0, R, 0, 0.6, 12, stone, L(0x3E9BD8));
      g.cyl(0, 0, R * 0.92, 0.55, 0.62, 12, L(0x5FB4E8));
      g.cyl(0, 0, R * 0.16, 0.6, h * 0.65, 8, stone);
      g.cyl(0, 0, R * 0.38, h * 0.62, h * 0.72, 10, stone, L(0x7CC6F0));
      g.cyl(0, 0, R * 0.08, h * 0.72, h, 6, L(0xBFE6FA), L(0xE6F6FF));
      break;
    }
    case T.STATUE: {
      g.box(-hw, 0, -hd, hw, 2, hd, L(0xCFC6B4), L(0xBDB3A0));
      const b = L(0x5E8C7A);
      g.box(-0.35, 2, -0.25, 0.35, 3.4, 0.25, b);
      g.box(-0.22, 3.4, -0.22, 0.22, 3.85, 0.22, b);
      g.box(0.35, 2.9, -0.12, 0.85, 3.05, 0.12, b);
      g.box(0.75, 3.05, -0.1, 0.9, 4.4, 0.1, b);
      break;
    }
    case T.PUMP: {
      g.box(-0.6, 0, -0.45, 0.6, 0.15, 0.45, L(0xBDBDBD));
      g.box(-0.35, 0.15, -0.25, 0.35, 1.5, 0.25, L(0xF4F4F4), L(0xE53935));
      g.box(-0.36, 1.1, -0.26, 0.36, 1.5, 0.26, L(0xE53935));
      break;
    }
    case T.CANOPY: {
      const m = L(0xD8DCE0);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.box(sx * hw * 0.6 - 0.25, 0, sz * hd * 0.55 - 0.25, sx * hw * 0.6 + 0.25, h - 0.8, sz * hd * 0.55 + 0.25, m);
      g.box(-hw, h - 0.8, -hd, hw, h, hd, L(0xF7F7F7), L(0xEDEFF2));
      g.box(-hw - 0.02, h - 0.75, -hd - 0.02, hw + 0.02, h - 0.35, hd + 0.02, L(0xE53935), L(0xF7F7F7));
      break;
    }
    case T.PETROLSHOP: {
      g.box(-hw, 0, -hd, hw, h, hd, L(0xF4F4F4), L(0xD5D9DD), { aw: WIN.SHOP, fh: 3.4, ww: 2.2 });
      g.box(-hw - 0.1, h - 0.6, -hd - 0.1, hw + 0.1, h + 0.1, hd + 0.1, L(0xE53935), L(0xE6E6E6));
      break;
    }
    case T.CAFE: {
      const c = L(pk(r, P.awning));
      g.cyl(0, 0, 0.04, 0, 2.2, 4, L(0xEEEEEE));
      g.cyl(0, 0, 0.9, 1.95, 2.4, 8, c, null, 0.05);
      g.cyl(0, 0, 0.35, 0.7, 0.76, 6, L(0xFFFFFF));
      g.box(-0.75, 0, -0.15, -0.5, 0.45, 0.15, L(0x8C5A33)); g.box(0.5, 0, -0.15, 0.75, 0.45, 0.15, L(0x8C5A33));
      break;
    }
    case T.PLAYGROUND: {
      const red = L(0xE4572E), y = L(0xF2C200), b = L(0x2E86AB);
      g.box(-hw, 0, -hd, hw, 0.12, hd, L(0xE8D49B));
      g.box(-hw * 0.7, 0, -0.5, -hw * 0.7 + 1.2, 2.0, 0.5, red, y);
      g.rbox(-hw * 0.7 + 2.5, 0, 0, 1.6, 0.45, 0.1, 0.25, b, b, 2.0);
      g.box(hw * 0.3, 0, -1.2, hw * 0.3 + 0.12, 2.4, -1.08, y); g.box(hw * 0.3, 0, 1.08, hw * 0.3 + 0.12, 2.4, 1.2, y);
      g.box(hw * 0.3 - 0.05, 2.3, -1.25, hw * 0.3 + 0.17, 2.45, 1.25, b);
      g.box(hw * 0.3 - 0.3, 0.5, -0.4, hw * 0.3 + 0.4, 0.58, 0.4, red);
      break;
    }
    case T.HOUSE: {
      const wall = L(pk(r, P.houseWall)), roof = L(pk(r, P.roof));
      const wh = h - 0.6;
      g.box(-0.08 - hw, 0, -hd - 0.08, hw + 0.08, 0.5, hd + 0.08, L(0xBDB5A6));
      g.box(-hw, 0.5, -hd, hw, wh, hd, wall, wall, { aw: WIN.HOUSE, fh: 3, ww: 2.6, gy: 0.5, ao: 0.85 });
      const rh = Math.min(w, d) * 0.42;
      if (w >= d) g.gable(-hw - 0.4, wh, -hd - 0.4, hw + 0.4, hd + 0.4, rh, roof, wall);
      else {
        // gerinc z irányban: elforgatott tető
        const zm = 0, yr = wh + rh, x0 = -hw - 0.4, x1 = hw + 0.4, z0 = -hd - 0.4, z1 = hd + 0.4;
        g.face([[x1, wh, z1], [x1, wh, z0], [zm, yr, z0], [zm, yr, z1]], roof);
        g.face([[x0, wh, z0], [x0, wh, z1], [zm, yr, z1], [zm, yr, z0]], roof);
        g.face([[x0, wh, z1], [x1, wh, z1], [zm, yr, z1]], wall);
        g.face([[x1, wh, z0], [x0, wh, z0], [zm, yr, z0]], wall);
      }
      g.box(-0.6, 0.5, hd, 0.6, 2.6, hd + 0.08, L(pk(r, [0x6B4226, 0x2F4F6F, 0x8B2E2E, 0x3E5641])));
      if (r() < 0.6) g.box(hw * 0.4, wh + rh * 0.4, -0.35, hw * 0.4 + 0.6, wh + rh + 0.5, 0.35, L(0x8E5B45));
      break;
    }
    case T.SHOP: {
      const wall = L(pk(r, P.shop)), aw = L(pk(r, P.awning));
      g.box(-hw, 0, -hd, hw, h, hd, wall, L(0xB9B4AC), { aw: WIN.SHOP, fh: Math.max(3.6, h - 1), ww: 3.2 });
      g.box(-hw, h, -hd, hw, h + 0.35, hd, L(0xD0CBC2), L(0xA9A49B));
      g.rbox(0, hd + 0.75, 0, hw - 0.3, 0.75, 2.6, 3.2, aw, aw, 3.5);
      if (r() < 0.6) g.box(-1.2, h + 0.35, -1.0, 1.2, h + 1.4, 1.0, L(0xC4C4C4));
      break;
    }
    case T.FLATS: {
      const wall = L(pk(r, P.flats));
      const top = Math.floor((h - 1.2) / 2.9) * 2.9 + 0.8;
      g.box(-hw, 0, -hd, hw, top, hd, wall, L(0x8F949B), { aw: WIN.PANEL, fh: 2.9, ww: 2.7, gy: 0.8 });
      g.box(-hw, top, -hd, hw, top + 0.6, hd, L(0xD9D6D0), L(0x7E848C));
      g.box(-hw * 0.25, top + 0.6, -hd * 0.3, hw * 0.05, top + 3.0, hd * 0.2, L(0xC9C6C0), L(0x8F949B));
      g.box(-1.3, 0, hd, 1.3, 2.6, hd + 0.9, L(0x5B6470), L(0x9AA3AD));
      break;
    }
    case T.OFFICE: {
      const wall = L(pk(r, P.office));
      const top = Math.floor((h - 0.8) / 3.6) * 3.6 + 0.6;
      g.box(-hw, 0, -hd, hw, top, hd, wall, L(0x6E7782), { aw: WIN.GLASS, fh: 3.6, ww: 3.0, gy: 0.6 });
      g.box(-hw, top, -hd, hw, top + 0.8, hd, L(0xC5CDD4), L(0x6E7782));
      g.box(-hw * 0.4, top + 0.8, -hd * 0.4, hw * 0.3, top + 3.2, hd * 0.25, L(0xB0B8C0), L(0x808890));
      if (r() < 0.5) g.box(hw * 0.45, top + 0.8, hd * 0.3, hw * 0.75, top + 2.0, hd * 0.6, L(0x9AA2AA));
      break;
    }
    case T.TOWER: {
      const wall = L(pk(r, P.tower));
      const h1 = Math.floor((h * 0.62) / 3.6) * 3.6 + 0.6;
      const top = Math.floor((h - 0.8) / 3.6) * 3.6 + 0.6;
      g.box(-hw, 0, -hd, hw, h1, hd, wall, L(0x7A8796), { aw: WIN.GLASS, fh: 3.6, ww: 3.0, gy: 0.6 });
      const s2 = r() < 0.5 ? 0.78 : 0.7;
      g.box(-hw * s2, h1, -hd * s2, hw * s2, top, hd * s2, L(pk(r, P.tower), 1.05), L(0x7A8796), { aw: WIN.GLASS, fh: 3.6, ww: 3.0, gy: 0.6 });
      const s3 = s2 * 0.6;
      g.box(-hw * s3, top, -hd * s3, hw * s3, top + 3.5, hd * s3, L(0xD5DCE3), L(0x9AA6B2));
      g.cyl(0, 0, 0.25, top + 3.5, top + 12, 5, L(0xE5E8EC), null, 0.06);
      break;
    }
    case T.CHURCH: {
      const wall = L(0xF1E9DA), roof = L(pk(r, [0x6F4E37, 0x4F6D7A, 0x8A3B2E]));
      const nh = h * 0.55;
      g.box(-hw, 0, -hd, hw, nh, hd - w * 0.9, wall, wall, { aw: WIN.CHURCH, fh: nh, ww: 4 });
      const z1 = hd - w * 0.9;
      const rz0 = -hd - 0.4;
      // nyeregtető hosszában (z irány)
      const yr = nh + hw * 0.9;
      g.face([[hw + 0.4, nh, z1], [hw + 0.4, nh, rz0], [0, yr, rz0], [0, yr, z1]], roof);
      g.face([[-hw - 0.4, nh, rz0], [-hw - 0.4, nh, z1], [0, yr, z1], [0, yr, rz0]], roof);
      g.face([[-hw - 0.4, nh, rz0], [0, yr, rz0], [hw + 0.4, nh, rz0]], wall);
      // torony elöl
      const tw = w * 0.42;
      g.box(-tw, 0, z1, tw, h, hd, wall, wall, { aw: WIN.CHURCH, fh: h * 0.5, ww: 3 });
      g.box(-tw - 0.2, h - 0.4, z1 - 0.2, tw + 0.2, h, hd + 0.2, L(0xE0D6C2));
      g.pyramid(-tw, h, z1, tw, hd, h * 0.55, roof);
      g.cyl(0, (z1 + hd) / 2, 0.06, h + h * 0.55, h + h * 0.55 + 2.2, 4, L(0xE8C547));
      g.box(-0.5, h + h * 0.55 + 1.3, (z1 + hd) / 2 - 0.06, 0.5, h + h * 0.55 + 1.45, (z1 + hd) / 2 + 0.06, L(0xE8C547));
      g.box(-1.1, 0, hd, 1.1, 3.4, hd + 0.1, L(0x6B4226));
      break;
    }
    case T.STADIUM: {
      // ovális lelátó szegmensekből, gyep, lámpatornyok
      const a = w / 2, b = d / 2;
      g.box(-a * 0.62, 0, -b * 0.66, a * 0.62, 0.12, b * 0.66, L(0x4FA34A));
      for (let k = 0; k < 6; k++) g.box(-a * 0.62, 0.12, -b * 0.66 + (k * b * 1.32) / 6, a * 0.62, 0.13, -b * 0.66 + ((k + 0.5) * b * 1.32) / 6, L(0x5DB356));
      const line = L(0xF4F4F4);
      g.box(-a * 0.55, 0.14, -0.06, a * 0.55, 0.16, 0.06, line);
      g.box(-a * 0.55, 0.14, -b * 0.6, a * 0.55, 0.16, -b * 0.6 + 0.12, line);
      g.box(-a * 0.55, 0.14, b * 0.6 - 0.12, a * 0.55, 0.16, b * 0.6, line);
      g.box(-a * 0.55, 0.14, -b * 0.6, -a * 0.55 + 0.12, 0.16, b * 0.6, line);
      g.box(a * 0.55 - 0.12, 0.14, -b * 0.6, a * 0.55, 0.16, b * 0.6, line);
      const n = 24;
      const seat = [L(0xD8DCE2), L(0x3A6EA5), L(0xC8553D)];
      const team = r() < 0.5 ? 1 : 2;
      for (let k = 0; k < n; k++) {
        const t0 = (k / n) * Math.PI * 2, t1 = ((k + 1) / n) * Math.PI * 2, tm = (t0 + t1) / 2;
        const ri = 0.74, ro = 1.0;
        const cxm = Math.cos(tm) * a * (ri + ro) / 2, czm = Math.sin(tm) * b * (ri + ro) / 2;
        const segL = Math.sqrt(Math.pow((Math.cos(t1) - Math.cos(t0)) * a, 2) + Math.pow((Math.sin(t1) - Math.sin(t0)) * b, 2));
        const nxv = Math.cos(tm) / a, nzv = Math.sin(tm) / b;
        const ang = Math.atan2(nxv, nzv);
        const depth = (ro - ri) * Math.sqrt(Math.pow(Math.cos(tm) * a, 2) + Math.pow(Math.sin(tm) * b, 2));
        g.rbox(cxm, czm, ang + Math.PI, segL / 2 + 0.6, depth / 2, 0, 2.5, seat[k % 2 ? 0 : team], seat[k % 2 ? 0 : team], h);
      }
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        const x = sx * a * 0.78, z = sz * b * 0.78;
        g.box(x - 0.3, 0, z - 0.3, x + 0.3, h + 8, z + 0.3, L(0x9AA0A6));
        g.box(x - 1.6, h + 8, z - 0.5, x + 1.6, h + 10, z + 0.5, L(0xFFF6D5), L(0x9AA0A6));
      }
      break;
    }
    case T.CAR: case T.TAXI: case T.VAN: case T.BUS:
      buildMover(g, t, L(t === T.TAXI ? 0xF7C400 : pk(r, P.car)));
      break;
    default:
      g.box(-hw, 0, -hd, hw, h, hd, L(0xFF00FF));
  }
}

// ---------- Mozgók (instancolt sablonok, egységnyi méretben) ----------
// color.a: 255 = a példány színe szerint színezett, 0 = saját szín
export function buildMover(g, t, tc) {
  const L = lin;
  const tint = (c) => { g.mask = 255; return c; };
  const own = (c) => { g.mask = 0; return c; };
  const W = tc || [255, 255, 255];
  switch (t) {
    case T.PERSON: {
      own();
      g.box(-0.17, 0, -0.1, -0.03, 0.85, 0.1, L(0x34405A)); g.box(0.03, 0, -0.1, 0.17, 0.85, 0.1, L(0x34405A));
      tint(); g.box(-0.24, 0.85, -0.13, 0.24, 1.45, 0.13, W);
      own(); g.box(-0.13, 1.45, -0.12, 0.13, 1.72, 0.12, L(0xE9B996), L(0x4A3426));
      break;
    }
    case T.CAR: case T.TAXI: {
      own(); g.face([[-1.1, 0.02, 2.35], [1.1, 0.02, 2.35], [1.1, 0.02, -2.35], [-1.1, 0.02, -2.35]], L(0x2A2E35));
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.box(sx * 0.95 - 0.16, 0, sz * 1.35 - 0.33, sx * 0.95 + 0.16, 0.62, sz * 1.35 + 0.33, L(0x1E1F22));
      tint(); g.box(-0.95, 0.28, -2.15, 0.95, 0.9, 2.15, W);
      own(); g.box(-0.84, 0.9, -1.25, 0.84, 1.42, 0.95, L(0x2B3A4A), L(0x2B3A4A));
      tint(); g.box(-0.8, 1.42, -1.15, 0.8, 1.5, 0.85, W);
      own(); g.box(-0.85, 0.6, 2.14, -0.45, 0.78, 2.18, L(0xFFF6CF)); g.box(0.45, 0.6, 2.14, 0.85, 0.78, 2.18, L(0xFFF6CF));
      g.box(-0.85, 0.6, -2.18, -0.5, 0.75, -2.14, L(0xD32F2F)); g.box(0.5, 0.6, -2.18, 0.85, 0.75, -2.14, L(0xD32F2F));
      if (t === T.TAXI) g.box(-0.3, 1.5, -0.2, 0.3, 1.7, 0.1, L(0xFFF3B0));
      break;
    }
    case T.VAN: {
      own(); g.face([[-1.2, 0.02, 2.8], [1.2, 0.02, 2.8], [1.2, 0.02, -2.8], [-1.2, 0.02, -2.8]], L(0x2A2E35));
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.box(sx * 1.0 - 0.17, 0, sz * 1.75 - 0.35, sx * 1.0 + 0.17, 0.66, sz * 1.75 + 0.35, L(0x1E1F22));
      tint(); g.box(-1.05, 0.3, -2.6, 1.05, 2.3, 1.6, W);
      g.box(-1.05, 0.3, 1.6, 1.05, 1.25, 2.6, W);
      own(); g.box(-0.95, 1.25, 1.6, 0.95, 1.95, 2.25, L(0x2B3A4A), L(0x2B3A4A));
      g.box(-1.06, 1.3, 0.9, 1.06, 1.9, 1.5, L(0x2B3A4A));
      break;
    }
    case T.BUS: {
      own(); g.face([[-1.45, 0.02, 5.9], [1.45, 0.02, 5.9], [1.45, 0.02, -5.9], [-1.45, 0.02, -5.9]], L(0x2A2E35));
      for (const sz of [-3.8, 3.6]) for (const sx of [-1, 1]) g.box(sx * 1.2 - 0.2, 0, sz - 0.45, sx * 1.2 + 0.2, 0.8, sz + 0.45, L(0x1E1F22));
      tint(); g.box(-1.3, 0.35, -5.75, 1.3, 3.1, 5.75, W, L(0xE8E8E8));
      own(); g.box(-1.32, 1.55, -5.5, 1.32, 2.55, 5.3, L(0x25313D));
      g.box(-1.2, 1.1, 5.74, 1.2, 2.6, 5.8, L(0x25313D));
      g.box(-1.31, 0.9, -5.76, 1.31, 1.15, 5.76, L(0xF5F5F5));
      break;
    }
  }
  g.mask = 255;
}

// ---------- Árnyékok ----------
function hull(pts) {
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for (const p of pts) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
  for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
  up.pop(); lo.pop();
  return lo.concat(up);
}
export class ShadowGeo {
  constructor() { this.pos = []; this.oid = []; this.idx = []; this.nv = 0; }
  poly(pts, code) {
    const base = this.nv;
    for (const p of pts) { this.pos.push(p[0], 0.03, p[1]); this.oid.push(code); this.nv++; }
    for (let k = 1; k < pts.length - 1; k++) this.idx.push(base, base + k, base + k + 1);
  }
}
// árnyék egy tárgyhoz (világkoordinátában)
export function buildShadow(sg, code, t, x, z, a, w, d, h) {
  const c = Math.cos(a), s = Math.sin(a);
  const P = (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c];
  const ox = SUN.x, oz = SUN.z;
  switch (t) {
    case T.TREE: case T.PINE: case T.BUSH: {
      const cr = (t === T.BUSH ? w * 0.5 : w * 0.45), hc = t === T.BUSH ? h * 0.4 : h * 0.6;
      const cx = x + ox * hc, cz = z + oz * hc;
      const pts = [];
      for (let k = 0; k < 8; k++) { const q = (k / 8) * Math.PI * 2; pts.push([cx + Math.cos(q) * cr * 1.1, cz + Math.sin(q) * cr * 0.95]); }
      pts.push([x - 0.3, z - 0.3], [x + 0.3, z + 0.3]);
      sg.poly(hull(pts), code);
      return;
    }
    case T.LAMP: case T.SIGN: case T.SIGNAL: {
      const hh = h * 0.95;
      sg.poly([[x - 0.1, z + 0.1], [x + 0.1, z - 0.1], [x + ox * hh + 0.1, z + oz * hh - 0.1], [x + ox * hh - 0.1, z + oz * hh + 0.1]], code);
      return;
    }
    case T.HYDRANT: case T.CONE: case T.MAILBOX: case T.PUMP: return;
    case T.STADIUM: case T.FOUNTAIN: {
      const pts = [];
      const hh = t === T.STADIUM ? h * 0.6 : 0.6;
      for (let k = 0; k < 16; k++) { const q = (k / 16) * Math.PI * 2; const p = P(Math.cos(q) * w / 2, Math.sin(q) * d / 2); pts.push(p, [p[0] + ox * hh, p[1] + oz * hh]); }
      sg.poly(hull(pts), code);
      return;
    }
    default: {
      let hh = h;
      if (t === T.HOUSE) hh = h + Math.min(w, d) * 0.3;
      if (t === T.CHURCH) hh = h * 1.2;
      if (t === T.TOWER) hh = h + 2;
      const hw = w / 2 + (t === T.HOUSE ? 0.3 : 0), hd = d / 2 + (t === T.HOUSE ? 0.3 : 0);
      const cs = [P(-hw, -hd), P(hw, -hd), P(hw, hd), P(-hw, hd)];
      const pts = [];
      for (const p of cs) { pts.push(p, [p[0] + ox * hh, p[1] + oz * hh]); }
      sg.poly(hull(pts), code);
    }
  }
}
