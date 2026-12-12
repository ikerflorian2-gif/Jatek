// Városfaló – megjelenítés three.js-szel.
import * as THREE from './vendor/three.module.min.js';
import { T, rasterize } from './city.js';
import { Geo, ShadowGeo, buildStatic, buildMover, buildShadow, lin } from './geom.js';

const CHUNK = 80;
// LOD: a darabokon belül a tárgyak méret szerint csökkenő sorrendben vannak, így messziről a
// rajzolási tartomány levágja az apróságokat. [kameratávolság, ennél kisebb sugarú tárgy elmarad]
const LOD = [[0, 0], [650, 0.5], [1500, 2.5]];
const LOD_PEOPLE = 650, LOD_CARS = 1500;
const MAXH = 40;          // legfeljebb ennyi lyuk a talaj-shaderben
const ALIVE_W = 1024;
// élő-textúra értékei: 255 = áll, 0 = elnyelve, 128 = billeg (külön mesh-ben), 1..100 = visszanő (méret = v / GROW_V)
const GROW_V = 85, GROW_DUR = 0.5;
const easeBack = (t) => { const c = 1.9; t -= 1; return 1 + (c + 1) * t * t * t + c * t * t; };
const MOVER_KINDS = [T.PERSON, T.CAR, T.TAXI, T.VAN, T.BUS];
const CAR_COL = [0xE63946, 0xF1FAEE, 0x457B9D, 0x1D3557, 0x2A9D8F, 0xE9C46A, 0xF4A261, 0x264653, 0x8D99AE, 0xD62828, 0xFFFFFF, 0x3A86FF, 0x6A994E, 0xB5838D, 0x9B5DE5, 0x222831, 0xC0C5CC, 0xF7F7F2];
const SHIRT = [0xE63946, 0x3A86FF, 0xFFBE0B, 0x2A9D8F, 0xFB5607, 0x8338EC, 0xFF006E, 0x06D6A0, 0xF1FAEE, 0x118AB2, 0xEF476F, 0x73D2DE, 0x264653, 0xF4A261];
const BUS_COL = [0x1E88E5, 0x43A047, 0xF4511E, 0x8E24AA];

const HOLE_GLSL = `
uniform vec4 uHoles[${MAXH}];
uniform int uNH;
float holeAO(vec2 p) {
  float ao = 1.0;
  for (int i = 0; i < ${MAXH}; i++) {
    if (i >= uNH) break;
    vec4 h = uHoles[i];
    vec2 d = p - h.xy;
    float dd = dot(d, d);
    if (dd < h.z * h.z) discard;
    if (dd < h.z * h.z * 2.5 + 6.0) ao = min(ao, 0.42 + 0.58 * smoothstep(h.z, h.z * 1.22 + 0.6, sqrt(dd)));
  }
  return ao;
}`;

export class View {
  constructor(canvas) {
    this.canvas = canvas;
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: (window.devicePixelRatio || 1) < 1.5, powerPreference: 'high-performance', stencil: true });
    r.setClearColor(0xBFD3E2);
    r.info.autoReset = true;
    this.scene = new THREE.Scene();
    this.fogCol = new THREE.Color(0xC9D9E5);
    this.scene.fog = new THREE.Fog(this.fogCol, 200, 600);
    this.scene.background = this.fogCol;
    this.camera = new THREE.PerspectiveCamera(38, 1, 1, 2000);
    this.scene.add(new THREE.HemisphereLight(0xEAF2FF, 0x8C8170, 1.35));
    const sun = new THREE.DirectionalLight(0xFFF1DA, 2.0);
    sun.position.set(-0.55, 1, -0.38);
    this.scene.add(sun);
    this.holeU = []; for (let i = 0; i < MAXH; i++) this.holeU.push(new THREE.Vector4(0, 0, 0, 0));
    this.uHoles = { value: this.holeU };
    this.uNH = { value: 0 };
    this.uTime = { value: 0 };
    this.uFocus = { value: new THREE.Vector4(-1e4, -1e4, 0, 0) };
    this.uCam = { value: new THREE.Vector3() };
    this.camX = 0; this.camZ = 0; this.camD = 80;
    this.labels = new Map();
    this.labelBox = null;
    this.tmpM = new THREE.Matrix4(); this.tmpM2 = new THREE.Matrix4(); this.tmpQ = new THREE.Quaternion(); this.tmpV = new THREE.Vector3(); this.tmpA = new THREE.Vector3();
    this.city = null;
    this.makeMaterials();
  }

  makeMaterials() {
    const self = this;
    const objPatch = (anim, focus) => (sh) => {
      sh.uniforms.uAlive = { get value() { return self.aliveTex; } };
      sh.uniforms.uCenter = { get value() { return self.centerTex; } };
      sh.uniforms.uFocus = self.uFocus;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>
attribute float aOid; attribute vec2 aUv;
uniform sampler2D uAlive; uniform sampler2D uCenter;
varying vec2 vWuv; varying float vAw; varying vec3 vWp;`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
float oidC = floor(aOid / 8.0 + 0.01); vAw = aOid - oidC * 8.0; vWuv = aUv / 16.0;
${anim ? '' : `ivec2 aTc = ivec2(int(mod(oidC, ${ALIVE_W}.0)), int(oidC / ${ALIVE_W}.0));
float alive = texelFetch(uAlive, aTc, 0).r * 255.0;
if (alive < 0.5 || (alive > 100.5 && alive < 200.0)) transformed = vec3(0.0, -9000.0, 0.0);
else if (alive < 100.5) { vec2 oc = texelFetch(uCenter, aTc, 0).rg; float gs = alive / ${GROW_V}.0; transformed.xz = oc + (transformed.xz - oc) * gs; transformed.y *= gs; }`}`)
        .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
vWp = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
varying vec2 vWuv; varying float vAw; varying vec3 vWp;
uniform vec4 uFocus;
float winMask(vec2 c, vec4 r, vec2 e) {
  vec2 a = smoothstep(r.xy - e, r.xy + e, c) - smoothstep(r.zw - e, r.zw + e, c);
  return a.x * a.y;
}`)
        .replace('#include <color_fragment>', `#include <color_fragment>
${!focus ? '' : `if (uFocus.z > 0.0 && vWp.y > 2.5) {
  vec2 dp = gl_FragCoord.xy - uFocus.xy;
  if (dot(dp, dp) < uFocus.z * uFocus.z && distance(vWp, cameraPosition) < uFocus.w) {
    vec2 q = mod(floor(gl_FragCoord.xy), 2.0);
    if (q.x + q.y != 1.0) discard;
  }
}`}
if (vAw > 0.5) {
  vec2 c = fract(vWuv);
  vec2 fw = fwidth(vWuv);
  float far = smoothstep(0.18, 0.45, max(fw.x, fw.y));
  vec2 e = fw * 0.75 + 0.01;
  vec4 r = vec4(0.3, 0.3, 0.7, 0.72); float cov = 0.17; vec3 glass = vec3(0.055, 0.085, 0.13) + c.y * 0.06;
  if (vAw > 1.5 && vAw < 2.5) { r = vec4(0.05, 0.16, 0.95, 0.9); cov = 0.66; glass = mix(vec3(0.10, 0.17, 0.26), vec3(0.24, 0.36, 0.48), c.y) * 0.85; }
  else if (vAw > 2.5 && vAw < 3.5) { r = vec4(0.07, 0.04, 0.93, 0.78); cov = 0.64; if (vWuv.y > 1.0) { r = vec4(2.0); cov = 0.0; } glass = vec3(0.09, 0.13, 0.17) + c.y * 0.08; }
  else if (vAw > 3.5 && vAw < 4.5) { r = vec4(0.2, 0.34, 0.8, 0.76); cov = 0.26; }
  else if (vAw > 4.5) { r = vec4(0.4, 0.22, 0.6, 0.8); cov = 0.12; glass = vec3(0.12, 0.16, 0.3); }
  float m = winMask(c, r, e);
  if (vWuv.y < 0.0) m = 0.0;
  m = mix(m, cov, far);
  diffuseColor.rgb = mix(diffuseColor.rgb, glass, m);
}`);
    };
    this.objMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    this.objMat.onBeforeCompile = objPatch(false, true);
    this.objMat.customProgramCacheKey = () => 'vf-obj';
    this.animMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    this.animMat.onBeforeCompile = objPatch(true, false);
    this.animMat.customProgramCacheKey = () => 'vf-anim';
    // a lyuk fölött billegő (túl nagy) épület is legyen átlátszó, hogy a saját lyuk látszódjon
    this.wobMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    this.wobMat.onBeforeCompile = objPatch(true, true);
    this.wobMat.customProgramCacheKey = () => 'vf-wob';
    this.moverMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    this.moverMat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <color_vertex>', `vColor = vec4(color.rgb, 1.0);
#ifdef USE_INSTANCING_COLOR
vColor.rgb = mix(color.rgb, color.rgb * instanceColor.rgb, color.a);
#endif`);
    };
    this.moverMat.customProgramCacheKey = () => 'vf-mover';

    const fogU = THREE.UniformsUtils.clone(THREE.UniformsLib.fog);
    this.groundMat = new THREE.ShaderMaterial({
      fog: true,
      uniforms: Object.assign(fogU, {
        uMap: { value: null }, uS: { value: 1 }, uHoles: this.uHoles, uNH: this.uNH, uTime: this.uTime,
        cLot: { value: new THREE.Color(0xC9C1B0) }, cGrass: { value: new THREE.Color(0x86BF5E) }, cGrass2: { value: new THREE.Color(0x73AE52) },
        cPave: { value: new THREE.Color(0xD8D2C6) }, cRoad: { value: new THREE.Color(0x5A606B) }, cWater: { value: new THREE.Color(0x4C9BD6) },
        cPath: { value: new THREE.Color(0xE6D7B0) }, cOut: { value: new THREE.Color(0x7DAE5B) }, cOut2: { value: new THREE.Color(0x9CC06A) },
      }),
      vertexShader: `
varying vec3 vW;
#include <fog_pars_vertex>
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz;
  vec4 mvPosition = viewMatrix * w;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`,
      fragmentShader: `
uniform sampler2D uMap; uniform float uS; uniform float uTime;
uniform vec3 cLot, cGrass, cGrass2, cPave, cRoad, cWater, cPath, cOut, cOut2;
varying vec3 vW;
${HOLE_GLSL}
#include <common>
#include <fog_pars_fragment>
float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + 1.0), f.x), f.y); }
void main() {
  float ao = holeAO(vW.xz);
  vec2 uv = vW.xz / uS;
  float n = vnoise(vW.xz * 0.21) * 0.6 + vnoise(vW.xz * 1.3) * 0.4;
  vec3 col;
  float out1 = max(max(-uv.x, -uv.y), max(uv.x - 1.0, uv.y - 1.0)) * uS;
  if (out1 > 0.0) {
    col = mix(cOut, cOut2, vnoise(vW.xz * 0.05)) * (0.9 + 0.16 * n);
    col = mix(cPave, col, smoothstep(0.0, 2.5, out1));
  } else {
    vec4 m = texture2D(uMap, uv);
    vec4 s = smoothstep(0.3, 0.7, m);
    col = cLot * (0.94 + 0.1 * n);
    col = mix(col, mix(cGrass, cGrass2, n), s.b * (1.0 - s.g));
    col = mix(col, cPave * (0.95 + 0.08 * n), s.g * (1.0 - s.b) * (1.0 - s.r));
    col = mix(col, cPath * (0.95 + 0.07 * n), s.g * s.b);
    col = mix(col, cRoad * (0.93 + 0.12 * n), s.r * (1.0 - s.g));
    col = mix(col, cRoad * 1.35, s.r * s.g);
    float wv = sin(vW.x * 0.45 + uTime * 1.1) * sin(vW.z * 0.37 - uTime * 0.8);
    vec3 water = cWater * (0.92 + 0.1 * n) + vec3(0.06, 0.08, 0.1) * smoothstep(0.55, 0.95, wv);
    col = mix(col, water, s.a);
  }
  gl_FragColor = vec4(col * ao, 1.0);
  #include <colorspace_fragment>
  #include <fog_fragment>
}`,
    });
    this.shadowMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { uAlive: { get value() { return self.aliveTex; } }, uCenter: { get value() { return self.centerTex; } }, uHoles: this.uHoles, uNH: this.uNH },
      vertexShader: `
attribute float aOid; uniform sampler2D uAlive; uniform sampler2D uCenter; varying vec3 vW;
void main() {
  float o = floor(aOid / 8.0 + 0.01);
  ivec2 aTc = ivec2(int(mod(o, ${ALIVE_W}.0)), int(o / ${ALIVE_W}.0));
  float alive = texelFetch(uAlive, aTc, 0).r * 255.0;
  vec3 p = position;
  if (alive < 0.5) p = vec3(0.0, -9000.0, 0.0);
  else if (alive < 100.5) { vec2 oc = texelFetch(uCenter, aTc, 0).rg; p.xz = oc + (p.xz - oc) * (alive / ${GROW_V}.0); }
  vec4 w = modelMatrix * vec4(p, 1.0); vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`,
      fragmentShader: `
varying vec3 vW;
${HOLE_GLSL}
void main() { holeAO(vW.xz); gl_FragColor = vec4(0.10, 0.12, 0.2, 0.26); }`,
    });
    this.shadowMat.stencilWrite = true;
    this.shadowMat.stencilRef = 1;
    this.shadowMat.stencilFunc = THREE.NotEqualStencilFunc;
    this.shadowMat.stencilZPass = THREE.ReplaceStencilOp;
    this.markMat = new THREE.ShaderMaterial({
      fog: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      uniforms: Object.assign(THREE.UniformsUtils.clone(THREE.UniformsLib.fog), { uHoles: this.uHoles, uNH: this.uNH }),
      vertexColors: true,
      vertexShader: `
varying vec3 vW; varying vec3 vC;
#include <fog_pars_vertex>
void main() { vC = color; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vec4 mvPosition = viewMatrix * w; gl_Position = projectionMatrix * mvPosition;
#include <fog_vertex>
}`,
      fragmentShader: `
varying vec3 vW; varying vec3 vC;
${HOLE_GLSL}
#include <common>
#include <fog_pars_fragment>
void main() { float ao = holeAO(vW.xz); gl_FragColor = vec4(vC * ao, 1.0);
#include <colorspace_fragment>
#include <fog_fragment>
}`,
    });
    // lyuk belseje: zárt henger belülről (BackSide), sötét átmenettel
    const cg = new THREE.CylinderGeometry(1, 1, 1, 40, 4, false);
    const cols = [];
    const pa = cg.attributes.position;
    for (let i = 0; i < pa.count; i++) {
      const y = pa.getY(i) + 0.5;   // 0 alul, 1 felül
      const k = Math.pow(y, 2.2);
      cols.push(k, k, k);
    }
    cg.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    cg.translate(0, -0.5, 0);
    this.holeGeo = cg;
    this.rimGeo = new THREE.RingGeometry(1, 1.075, 56, 1).rotateX(-Math.PI / 2);
    this.glowGeo = (() => {
      const g = new THREE.RingGeometry(1.06, 1.32, 56, 1).rotateX(-Math.PI / 2);
      const p = g.attributes.position, c = [];
      for (let i = 0; i < p.count; i++) { const d = Math.hypot(p.getX(i), p.getZ(i)); const a = 1 - (d - 1.06) / 0.26; c.push(a, a, a); }
      g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
      return g;
    })();
  }

  resize(w, h, dpr) {
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.W = w; this.H = h; this.dpr = dpr;
  }

  // ---------- Város felépítése ----------
  setCity(city, world) {
    this.clear();
    this.city = city; this.world = world;
    const S = city.S, st = city.st;
    const root = this.root = new THREE.Group();
    this.scene.add(root);
    // talaj
    const ras = rasterize(city);
    const tex = new THREE.DataTexture(ras.px, ras.N, ras.N, THREE.RGBAFormat, THREE.UnsignedByteType);
    tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false;
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping; tex.flipY = false; tex.needsUpdate = true;
    this.groundTex = tex;
    this.groundMat.uniforms.uMap.value = tex;
    this.groundMat.uniforms.uS.value = S;
    const E = Math.max(700, S * 4);   // óriás lyuknál messzire látunk
    const gg = new THREE.PlaneGeometry(S + 2 * E, S + 2 * E, 1, 1).rotateX(-Math.PI / 2).translate(S / 2, 0, S / 2);
    const ground = new THREE.Mesh(gg, this.groundMat);
    ground.frustumCulled = false; ground.renderOrder = -2;
    root.add(ground);
    this.minimapImg = this.makeMinimap(ras);
    // útburkolati jelek
    {
      const n = city.marks.length;
      const pos = new Float32Array(n * 12), col = new Uint8Array(n * 12), idx = new Uint32Array(n * 6);
      const MC = [[236, 236, 230], [232, 196, 72], [190, 194, 200]];
      city.marks.forEach((m, k) => {
        const [x, z, hx, hz, c] = m;
        const p = [[x - hx, z + hz], [x + hx, z + hz], [x + hx, z - hz], [x - hx, z - hz]];
        for (let v = 0; v < 4; v++) {
          pos[k * 12 + v * 3] = p[v][0]; pos[k * 12 + v * 3 + 1] = 0.02; pos[k * 12 + v * 3 + 2] = p[v][1];
          const cc = MC[c]; col[k * 12 + v * 3] = cc[0]; col[k * 12 + v * 3 + 1] = cc[1]; col[k * 12 + v * 3 + 2] = cc[2];
        }
        idx.set([k * 4, k * 4 + 1, k * 4 + 2, k * 4, k * 4 + 2, k * 4 + 3], k * 6);
      });
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.BufferAttribute(col, 3, true));
      g.setIndex(new THREE.BufferAttribute(idx, 1));
      const m = new THREE.Mesh(g, this.markMat);
      m.frustumCulled = false; m.renderOrder = -1;
      root.add(m);
    }
    // statikus tárgyak darabokban
    const cw = Math.ceil(S / CHUNK);
    const lists = new Map();
    for (let i = 0; i < st.n; i++) {
      const c = Math.min(cw - 1, Math.floor(st.x[i] / CHUNK)) + Math.min(cw - 1, Math.floor(st.z[i] / CHUNK)) * cw;
      let l = lists.get(c); if (!l) { l = []; lists.set(c, l); } l.push(i);
    }
    this.objChunk = new Int32Array(st.n); this.objVs = new Uint32Array(st.n); this.objVc = new Uint32Array(st.n);
    this.objIs = new Uint32Array(st.n); this.objIc = new Uint32Array(st.n);
    this.chunks = [];
    let totalV = 0;
    for (const [, l] of lists) {
      const g = new Geo(4096, 6144, true), sg = new ShadowGeo();
      const ci = this.chunks.length;
      l.sort((a, b) => st.rad[b] - st.rad[a]);
      // lodI[k] / lodS[k]: az index-szám, ameddig a k. LOD-szint rajzol (a nagyobb tárgyak elöl)
      const lodI = LOD.map(() => 0), lodS = LOD.map(() => 0);
      const markLod = (rad) => { for (let k = 0; k < LOD.length; k++) if (rad >= LOD[k][1]) { lodI[k] = g.ni; lodS[k] = sg.idx.length; } };
      for (const i of l) {
        g.code = i * 8;
        g.xf(st.x[i], st.z[i], st.a[i]);
        const vs = g.nv, is = g.ni;
        buildStatic(g, st.t[i], st.w[i], st.d[i], st.h[i], st.v[i]);
        this.objChunk[i] = ci; this.objVs[i] = vs; this.objVc[i] = g.nv - vs; this.objIs[i] = is; this.objIc[i] = g.ni - is;
        buildShadow(sg, i * 8, st.t[i], st.x[i], st.z[i], st.a[i], st.w[i], st.d[i], st.h[i]);
        markLod(st.rad[i]);
      }
      totalV += g.nv;
      // pontos méretű tömbök (a növekvő puffer fölöslegét eldobjuk)
      const ga = { pos: g.pos.slice(0, g.nv * 3), nor: g.nor.slice(0, g.nv * 4), col: g.col.slice(0, g.nv * 4), uv: g.uv.slice(0, g.nv * 2), oid: g.oid.slice(0, g.nv), idx: g.nv < 65535 ? new Uint16Array(g.idx.subarray(0, g.ni)) : g.idx.slice(0, g.ni) };
      const bg = new THREE.BufferGeometry();
      bg.setAttribute('position', new THREE.BufferAttribute(ga.pos, 3));
      bg.setAttribute('normal', new THREE.BufferAttribute(ga.nor, 4, true));
      bg.setAttribute('color', new THREE.BufferAttribute(ga.col, 4, true));
      bg.setAttribute('aUv', new THREE.BufferAttribute(ga.uv, 2, false));
      bg.setAttribute('aOid', new THREE.BufferAttribute(ga.oid, 1));
      bg.setIndex(new THREE.BufferAttribute(ga.idx, 1));
      bg.computeBoundingSphere();
      const mesh = new THREE.Mesh(bg, this.objMat);
      root.add(mesh);
      let smesh = null;
      if (sg.nv) {
        const sgg = new THREE.BufferGeometry();
        sgg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(sg.pos), 3));
        sgg.setAttribute('aOid', new THREE.BufferAttribute(new Float32Array(sg.oid), 1));
        sgg.setIndex(sg.nv < 65535 ? new THREE.BufferAttribute(new Uint16Array(sg.idx), 1) : new THREE.BufferAttribute(new Uint32Array(sg.idx), 1));
        sgg.computeBoundingSphere();
        smesh = new THREE.Mesh(sgg, this.shadowMat);
        smesh.renderOrder = 2;
        root.add(smesh);
      }
      this.chunks.push({ g: ga, mesh, smesh, lodI, lodS });
    }
    this.totalVerts = totalV;
    // élő/elrejtett állapot textúra
    const ah = Math.max(1, Math.ceil(st.n / ALIVE_W));
    this.aliveData = new Uint8Array(ALIVE_W * ah).fill(255);
    this.aliveTex = new THREE.DataTexture(this.aliveData, ALIVE_W, ah, THREE.RedFormat, THREE.UnsignedByteType);
    this.aliveTex.magFilter = this.aliveTex.minFilter = THREE.NearestFilter; this.aliveTex.generateMipmaps = false; this.aliveTex.needsUpdate = true;
    this.aliveDirty = false;
    // a tárgyak középpontja (a visszanövés a közepükből indul)
    const cd = new Float32Array(ALIVE_W * ah * 2);
    for (let i = 0; i < st.n; i++) { cd[i * 2] = st.x[i]; cd[i * 2 + 1] = st.z[i]; }
    this.centerTex = new THREE.DataTexture(cd, ALIVE_W, ah, THREE.RGFormat, THREE.FloatType);
    this.centerTex.magFilter = this.centerTex.minFilter = THREE.NearestFilter; this.centerTex.generateMipmaps = false; this.centerTex.needsUpdate = true;
    this.growing = new Map();       // statikus gid -> kezdés (óra)
    this.clock = 0;
    // mozgók: típusonként egy InstancedMesh
    const mv = city.mv;
    this.moverGeo = {}; this.moverMesh = {}; this.moverSlot = new Int32Array(mv.n); this.fallMesh = {};
    this.moverBorn = new Float32Array(mv.n).fill(-1e9);
    const counts = {};
    for (let i = 0; i < mv.n; i++) counts[mv.t[i]] = (counts[mv.t[i]] || 0) + 1;
    const col = new THREE.Color();
    for (const t of MOVER_KINDS) {
      const g = new Geo(512, 768, false);
      buildMover(g, t);
      const bg = new THREE.BufferGeometry();
      bg.setAttribute('position', new THREE.BufferAttribute(g.pos.slice(0, g.nv * 3), 3));
      bg.setAttribute('normal', new THREE.BufferAttribute(g.nor.slice(0, g.nv * 4), 4, true));
      bg.setAttribute('color', new THREE.BufferAttribute(g.col.slice(0, g.nv * 4), 4, true));
      bg.setIndex(new THREE.BufferAttribute(new Uint16Array(g.idx.subarray(0, g.ni)), 1));
      this.moverGeo[t] = bg;
      const n = counts[t] || 0;
      if (n) {
        const im = new THREE.InstancedMesh(bg, this.moverMat, n);
        im.frustumCulled = false;
        im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        root.add(im);
        im.userData.n = 0;
        this.moverMesh[t] = im;
      }
      const fm = new THREE.InstancedMesh(bg, this.moverMat, 48);
      fm.frustumCulled = false; fm.count = 0;
      fm.setColorAt(0, col.set(0xffffff));
      root.add(fm);
      fm.userData.free = []; for (let k = 47; k >= 0; k--) fm.userData.free.push(k);
      fm.userData.used = 0;
      this.fallMesh[t] = fm;
      // a nem használt helyek nullázása
      const z = new THREE.Matrix4().makeScale(0, 0, 0);
      for (let k = 0; k < 48; k++) fm.setMatrixAt(k, z);
    }
    for (let i = 0; i < mv.n; i++) {
      const im = this.moverMesh[mv.t[i]];
      const s = im.userData.n++;
      this.moverSlot[i] = s;
      const c = mv.c[i];
      col.setHex(mv.t[i] === T.PERSON ? SHIRT[c % SHIRT.length] : mv.t[i] === T.TAXI ? 0xF7C400 : mv.t[i] === T.BUS ? BUS_COL[c % BUS_COL.length] : CAR_COL[c % CAR_COL.length]);
      im.setColorAt(s, col);
    }
    for (const t of MOVER_KINDS) if (this.moverMesh[t]) this.moverMesh[t].instanceColor.needsUpdate = true;
    this.moverCol = col;
    // lyukak
    this.holeObjs = [];
    this.lod = -1;
    this.fallers = [];
    this.wobblers = new Map();
    this.warmup();
  }
  // a később először használt shaderek előfordítása, hogy az első falatnál ne akadjon meg a kép
  warmup() {
    try {
      const n = this.chunks.length ? this.objVs.length : 0;
      if (!n) return;
      const tmp = [this.sliceStatic(0), this.sliceStatic(0, this.wobMat)];
      this.renderer.compile(this.scene, this.camera);
      for (const m of tmp) { this.root.remove(m); m.geometry.dispose(); }
    } catch (e) { console.warn('warmup', e); }
  }
  clear() {
    if (this.root) {
      this.root.traverse((o) => { if (o.geometry && o.geometry !== this.holeGeo && o.geometry !== this.rimGeo && o.geometry !== this.glowGeo) o.geometry.dispose(); });
      this.scene.remove(this.root);
      if (this.groundTex) this.groundTex.dispose();
      if (this.aliveTex) this.aliveTex.dispose();
      if (this.centerTex) this.centerTex.dispose();
      for (const ho of this.holeObjs || []) { ho.inMat.dispose(); ho.rimMat.dispose(); ho.glowMat.dispose(); }
    }
    for (const [, el] of this.labels) el.remove();
    this.labels.clear();
    this.root = null;
  }
  makeMinimap(ras) {
    const M = 128;
    const cv = document.createElement('canvas'); cv.width = cv.height = M;
    const ctx = cv.getContext('2d');
    const img = ctx.createImageData(M, M);
    const N = ras.N, px = ras.px;
    for (let y = 0; y < M; y++) for (let x = 0; x < M; x++) {
      const sx = Math.floor((x + 0.5) / M * N), sy = Math.floor((y + 0.5) / M * N);
      const i = (sy * N + sx) * 4;
      let c = [176, 168, 152];
      if (px[i + 3] > 127) c = [76, 155, 214]; else if (px[i] > 127 && px[i + 1] < 128) c = [86, 92, 104]; else if (px[i + 2] > 127 && px[i + 1] < 128) c = [124, 178, 88]; else if (px[i + 1] > 127) c = [205, 199, 188];
      const o = (y * M + x) * 4; img.data[o] = c[0]; img.data[o + 1] = c[1]; img.data[o + 2] = c[2]; img.data[o + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    // épületek
    const st = this.city.st, S = this.city.S;
    ctx.fillStyle = 'rgba(70,74,92,.85)';
    for (let i = 0; i < st.n; i++) {
      const t = st.t[i];
      if (t < T.HOUSE) continue;
      const w = Math.max(1, (Math.max(st.w[i], st.d[i]) / S) * M * 0.8);
      ctx.fillRect((st.x[i] / S) * M - w / 2, (st.z[i] / S) * M - w / 2, w, w);
    }
    return cv;
  }

  // ---------- Tárgy állapotok ----------
  setAlive(i, v) { if (i < this.city.st.n && this.aliveData[i] !== v) { this.aliveData[i] = v; this.aliveDirty = true; } }
  hideMover(i) {
    const t = this.city.mv.t[i], im = this.moverMesh[t];
    if (!im) return;
    const a = im.instanceMatrix.array, o = this.moverSlot[i] * 16;
    for (let k = 0; k < 16; k++) a[o + k] = 0;
    im.instanceMatrix.needsUpdate = true;
  }
  // a statikus tárgy geometriájának kivágása egy önálló meshbe (világkoordinátában)
  sliceStatic(i, mat) {
    const ch = this.chunks[this.objChunk[i]], g = ch.g;
    const vs = this.objVs[i], vc = this.objVc[i], is = this.objIs[i], ic = this.objIc[i];
    const bg = new THREE.BufferGeometry();
    bg.setAttribute('position', new THREE.BufferAttribute(g.pos.slice(vs * 3, (vs + vc) * 3), 3));
    bg.setAttribute('normal', new THREE.BufferAttribute(g.nor.slice(vs * 4, (vs + vc) * 4), 4, true));
    bg.setAttribute('color', new THREE.BufferAttribute(g.col.slice(vs * 4, (vs + vc) * 4), 4, true));
    bg.setAttribute('aUv', new THREE.BufferAttribute(g.uv.slice(vs * 2, (vs + vc) * 2), 2, false));
    bg.setAttribute('aOid', new THREE.BufferAttribute(g.oid.slice(vs, vs + vc), 1));
    const idx = new Uint16Array(ic);
    for (let k = 0; k < ic; k++) idx[k] = g.idx[is + k] - vs;
    bg.setIndex(new THREE.BufferAttribute(idx, 1));
    const m = new THREE.Mesh(bg, mat || this.animMat);
    m.matrixAutoUpdate = false;
    m.frustumCulled = false;
    this.root.add(m);
    return m;
  }
  inView(x, z, pad) {
    const dx = x - this.camX, dz = z - this.camZ, R = this.viewR + (pad || 0);
    return dx * dx + dz * dz < R * R;
  }
  // tárgy elnyelése: zuhanó animáció (ha látszik), különben csak eltűnik
  eat(g, hole) {
    const w = this.world, nS = this.city.st.n;
    const x = w.objX(g), z = w.objZ(g);
    if (g < nS) { this.setAlive(g, 0); this.growing.delete(g); } else this.hideMover(g - nS);
    const wb = this.wobblers.get(g);
    if (wb) { this.wobblers.delete(g); wb.mesh.geometry.dispose(); this.root.remove(wb.mesh); }
    if (!hole || !this.inView(x, z, 30) || this.fallers.length > 70) return false;
    // LOD: messziről a pár pixeles tárgyak zuhanása nem látszik – nem is animáljuk
    if (w.rad[g] < this.camD * 0.0012) return false;
    const st = this.city.st, mv = this.city.mv;
    const f = { g, x, z, ox: x, oz: z, y: 0, vy: 0, tilt: 0, hole, t: 0, rad: w.rad[g] };
    if (g < nS) {
      f.mesh = this.sliceStatic(g);
      f.h = st.h[g];
      f.a = 0;
    } else {
      const i = g - nS, t = mv.t[i], fm = this.fallMesh[t];
      if (!fm.userData.free.length) return false;
      f.slot = fm.userData.free.pop(); f.fm = fm; f.a = w.ma[i]; f.h = mv.h[i];
      const im = this.moverMesh[t];
      if (im && im.instanceColor) { fm.instanceColor.array.set(im.instanceColor.array.subarray(this.moverSlot[i] * 3, this.moverSlot[i] * 3 + 3), f.slot * 3); fm.instanceColor.needsUpdate = true; }
      fm.count = 48;
    }
    // a lyuk közepe felé dől
    const dx = hole.x - x, dz = hole.z - z, d = Math.hypot(dx, dz) || 1;
    f.axX = dz / d; f.axZ = -dx / d;
    f.grav = 26 / Math.sqrt(Math.max(0.5, f.rad));
    this.fallers.push(f);
    return true;
  }
  // tárgy visszanőtt: gyors „kinövés” animáció
  regrow(g) {
    const nS = this.city.st.n;
    if (g < nS) {
      const wb = this.wobblers.get(g);
      if (wb) { this.wobblers.delete(g); wb.mesh.geometry.dispose(); this.root.remove(wb.mesh); }
      if (this.inView(this.city.st.x[g], this.city.st.z[g], 20)) { this.setAlive(g, 1); this.growing.set(g, this.clock); }
      else { this.growing.delete(g); this.setAlive(g, 255); }
    } else this.moverBorn[g - nS] = this.clock;
  }
  updateGrowing() {
    if (!this.growing.size) return;
    const c = this.clock;
    for (const [g, t0] of this.growing) {
      const t = (c - t0) / GROW_DUR;
      if (t >= 1 || this.wobblers.has(g)) { this.growing.delete(g); if (!this.wobblers.has(g)) this.setAlive(g, 255); continue; }
      this.setAlive(g, Math.max(1, Math.min(100, Math.round(easeBack(t) * GROW_V))));
    }
  }
  updateFallers(dt) {
    const M = this.tmpM, M2 = this.tmpM2, Q = this.tmpQ, A = this.tmpA;
    for (let k = this.fallers.length - 1; k >= 0; k--) {
      const f = this.fallers[k];
      f.t += dt;
      const h = f.hole;
      const hx = h.alive !== false ? h.x : f.x, hz = h.alive !== false ? h.z : f.z, hr = h.r || 2;
      // húzás a középpont felé, dőlés, süllyedés
      const pull = Math.min(1, dt * (2.2 + f.t * 3));
      f.x += (hx - f.x) * pull; f.z += (hz - f.z) * pull;
      // a lyuk szélén belül tartjuk
      const ddx = f.x - hx, ddz = f.z - hz, dd = Math.hypot(ddx, ddz), lim = Math.max(0, hr - f.rad * 0.6);
      if (dd > lim && dd > 0) { f.x = hx + ddx / dd * lim; f.z = hz + ddz / dd * lim; }
      f.vy += f.grav * dt * (f.t < 0.12 ? 0.3 : 1);
      f.y -= f.vy * dt;
      f.tilt = Math.min(1.25, f.tilt + dt * (2.6 + f.t * 2));
      const done = f.y < -(f.h + f.rad * 2 + 3) || f.t > 4;
      if (done) {
        if (f.mesh) { this.root.remove(f.mesh); f.mesh.geometry.dispose(); }
        else { const z = f.fm.instanceMatrix.array; for (let q = 0; q < 16; q++) z[f.slot * 16 + q] = 0; f.fm.instanceMatrix.needsUpdate = true; f.fm.userData.free.push(f.slot); }
        this.fallers.splice(k, 1);
        continue;
      }
      A.set(f.axX, 0, f.axZ);
      Q.setFromAxisAngle(A, f.tilt);
      if (f.mesh) {
        // M = T(pos) * R * T(-pivot)
        M.makeRotationFromQuaternion(Q);
        M.setPosition(f.x, f.y, f.z);
        M2.makeTranslation(-f.ox, 0, -f.oz);
        f.mesh.matrix.multiplyMatrices(M, M2);
        f.mesh.matrixWorld.copy(f.mesh.matrix);
      } else {
        M.makeRotationFromQuaternion(Q);
        M2.makeRotationY(f.a);
        M.multiply(M2);
        M.setPosition(f.x, f.y, f.z);
        f.fm.setMatrixAt(f.slot, M);
        f.fm.instanceMatrix.needsUpdate = true;
      }
    }
  }
  // túl nagy tárgyak billegése a lyuk szélén
  updateWobble(holes, T0) {
    const w = this.world, st = this.city.st, seen = new Set();
    let budget = 26;
    for (const h of holes) {
      if (!h.alive || !this.inView(h.x, h.z, h.r)) continue;
      if (h.r * 0.98 >= w.maxRad) continue;     // már minden belefér: nincs mi billegjen
      w.query(h.x, h.z, h.r + 14, (g, x, z, d2) => {
        if (g >= w.nS || budget <= 0) return;
        const rad = w.rad[g];
        if (rad <= h.r * 0.98) return;
        const lim = h.r + rad * 0.55;
        if (d2 > lim * lim) return;
        const d = Math.sqrt(d2);
        seen.add(g);
        let wb = this.wobblers.get(g);
        if (!wb) {
          budget--;
          wb = { mesh: this.sliceStatic(g, this.wobMat), ph: (g * 1.37) % 6.28, amt: 0 };
          this.wobblers.set(g, wb);
          this.setAlive(g, 128);
        }
        const over = Math.min(1, (lim - d) / Math.max(1, rad * 0.6));
        wb.amt += (over - wb.amt) * 0.2;
        const dx = h.x - x, dz = h.z - z, dl = d || 1;
        wb.ax = dz / dl; wb.az = -dx / dl;
        const bigK = 1 / Math.sqrt(Math.max(1, st.h[g] / 6));
        wb.tilt = (0.035 + 0.045 * Math.sin(T0 * 15 + wb.ph)) * wb.amt * bigK + 0.04 * wb.amt * bigK;
        wb.px = x - (dx / dl) * rad * 0.55; wb.pz = z - (dz / dl) * rad * 0.55;
      });
    }
    const M = this.tmpM, M2 = this.tmpM2, Q = this.tmpQ, A = this.tmpA;
    for (const [g, wb] of this.wobblers) {
      if (!seen.has(g) || w.eaten[g]) {
        this.root.remove(wb.mesh); wb.mesh.geometry.dispose(); this.wobblers.delete(g);
        if (!w.eaten[g]) this.setAlive(g, 255);
        continue;
      }
      A.set(wb.ax, 0, wb.az);
      Q.setFromAxisAngle(A, wb.tilt);
      M.makeRotationFromQuaternion(Q);
      M.setPosition(wb.px, 0, wb.pz);
      M2.makeTranslation(-wb.px, 0, -wb.pz);
      wb.mesh.matrix.multiplyMatrices(M, M2);
      wb.mesh.matrixWorld.copy(wb.mesh.matrix);
    }
  }
  applyLod() {
    const cd = this.camD;
    let lv = 0; for (let k = 1; k < LOD.length; k++) if (cd > LOD[k][0]) lv = k;
    if (lv !== this.lod) {
      this.lod = lv;
      for (const ch of this.chunks) {
        ch.mesh.geometry.setDrawRange(0, ch.lodI[lv]);
        ch.mesh.visible = ch.lodI[lv] > 0;
        // a legtávolabbi szinten árnyék sincs (sok rajzolási hívást spórol)
        if (ch.smesh) { ch.smesh.geometry.setDrawRange(0, ch.lodS[lv]); ch.smesh.visible = ch.lodS[lv] > 0 && lv < LOD.length - 1; }
      }
    }
    // mozgók: messziről az emberek, még messzebbről az autók sem látszanak
    for (const t of MOVER_KINDS) {
      const im = this.moverMesh[t]; if (!im) continue;
      const vis = cd < (t === T.PERSON ? LOD_PEOPLE : LOD_CARS);
      im.visible = vis;
    }
  }
  updateMovers() {
    const w = this.world, mv = this.city.mv, nS = this.city.st.n;
    const R = this.viewR + 30, R2 = R * R;
    const dirty = new Set();
    for (let i = 0; i < mv.n; i++) {
      if (w.eaten[nS + i]) continue;
      if (!this.moverMesh[mv.t[i]].visible) continue;
      const x = w.mx[i], z = w.mz[i];
      const dx = x - this.camX, dz = z - this.camZ;
      if (dx * dx + dz * dz > R2) continue;
      const im = this.moverMesh[mv.t[i]];
      const a = im.instanceMatrix.array, o = this.moverSlot[i] * 16;
      const gt = (this.clock - this.moverBorn[i]) / GROW_DUR;
      const k = gt >= 1 ? 1 : Math.max(0.01, easeBack(Math.max(0, gt)));
      const c = Math.cos(w.ma[i]) * k, s = Math.sin(w.ma[i]) * k;
      a[o] = c; a[o + 1] = 0; a[o + 2] = -s; a[o + 3] = 0;
      a[o + 4] = 0; a[o + 5] = k; a[o + 6] = 0; a[o + 7] = 0;
      a[o + 8] = s; a[o + 9] = 0; a[o + 10] = c; a[o + 11] = 0;
      a[o + 12] = x; a[o + 13] = 0; a[o + 14] = z; a[o + 15] = 1;
      dirty.add(im);
    }
    for (const im of dirty) im.instanceMatrix.needsUpdate = true;
  }

  // ---------- Lyukak ----------
  syncHoles(holes) {
    while (this.holeObjs.length < holes.length) {
      const h = holes[this.holeObjs.length];
      const inMat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false });
      const tint = new THREE.Color(h.color).multiplyScalar(0.28);
      inMat.color.setRGB(0.1 + tint.r, 0.1 + tint.g, 0.12 + tint.b);
      const inner = new THREE.Mesh(this.holeGeo, inMat);
      const rimMat = new THREE.MeshBasicMaterial({ color: h.color, fog: true });
      const rim = new THREE.Mesh(this.rimGeo, rimMat);
      rim.renderOrder = 3;
      const glowMat = new THREE.MeshBasicMaterial({ color: h.color, vertexColors: true, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false });
      const glow = new THREE.Mesh(this.glowGeo, glowMat);
      glow.renderOrder = 3;
      this.root.add(inner); this.root.add(rim); this.root.add(glow);
      this.holeObjs.push({ inner, rim, glow, inMat, rimMat, glowMat, pulse: 0 });
    }
  }
  gulp(idx, amt) { const o = this.holeObjs[idx]; if (o) o.pulse = Math.min(0.12, o.pulse + amt); }

  // ---------- Képkocka ----------
  frame(dt, world, me, T0) {
    const cam = this.camera;
    this.uTime.value = T0;
    this.clock += dt;
    const holes = world.holes;
    this.syncHoles(holes);
    // kamera
    const r = me ? me.r : 6;
    const aspect = this.W / this.H;
    // nagy lyuknál a kép nem nő tovább a pálya (és a lyuk) méreténél jobban
    const S = this.city ? this.city.S : 400;
    // a kamera lassabban távolodik, mint ahogy a lyuk nő, így a lyuk a képernyőn is láthatóan nagyobb lesz
    const base = r <= 8 ? 30 + r * 7.2 : 87.6 * Math.pow(r / 8, 0.62);
    const span = Math.min(Math.max(base, r * 2.4 + 40), Math.max(S * 1.5, r * 2.4 + 40));
    const tanH = Math.tan((cam.fov * Math.PI) / 360);
    const D = span / (2 * tanH * Math.min(1, aspect)) * (aspect < 1 ? 1 : 0.95);
    this.camD += (D - this.camD) * Math.min(1, dt * 2.2);
    if (me) { this.camX += (me.x - this.camX) * Math.min(1, dt * 9); this.camZ += (me.z - this.camZ) * Math.min(1, dt * 9); }
    const pitch = 1.06;   // ~61°
    const cd = this.camD;
    cam.position.set(this.camX, Math.sin(pitch) * cd, this.camZ + Math.cos(pitch) * cd);
    cam.lookAt(this.camX, 0, this.camZ - cd * 0.04);
    cam.near = Math.max(1, cd * 0.2); cam.far = cd * 4.5;
    cam.updateProjectionMatrix();
    this.scene.fog.near = cd * 1.25; this.scene.fog.far = cd * 3.2;
    this.viewR = cd * 1.35 * Math.max(1, aspect);
    // lyukak a shadereknek (a láthatók, közelség szerint)
    let n = 0;
    const vis = [];
    for (const h of holes) if (h.alive && this.inView(h.x, h.z, h.r + 10)) vis.push(h);
    if (vis.length > MAXH) vis.sort((a, b) => Math.hypot(a.x - this.camX, a.z - this.camZ) - Math.hypot(b.x - this.camX, b.z - this.camZ));
    for (const h of vis) { if (n >= MAXH) break; this.holeU[n++].set(h.x, h.z, h.r, 0); }
    this.uNH.value = n;
    for (let i = 0; i < holes.length; i++) {
      const h = holes[i], o = this.holeObjs[i];
      const show = h.alive && this.inView(h.x, h.z, h.r + 10);
      o.inner.visible = o.rim.visible = o.glow.visible = show;
      if (!show) continue;
      o.pulse *= Math.pow(0.02, dt);
      const rr = h.r * (1 + o.pulse);
      const depth = Math.max(4, h.r * 1.7 + 3);
      o.inner.scale.set(h.r, depth, h.r); o.inner.position.set(h.x, -0.005, h.z);
      o.rim.scale.set(rr, 1, rr); o.rim.position.set(h.x, 0.035, h.z);
      o.glow.scale.set(rr, 1, rr); o.glow.position.set(h.x, 0.03, h.z);
      const prot = world.T < h.prot;
      o.rimMat.opacity = 1;
      o.rim.visible = !prot || Math.floor(world.T * 6) % 2 === 0;
      o.glowMat.opacity = h.boosting ? 0.95 : 0.5;
    }
    this.applyLod();
    this.updateMovers();
    this.updateFallers(dt);
    this.updateWobble(holes, T0);
    this.updateGrowing();
    if (this.aliveDirty) { this.aliveTex.needsUpdate = true; this.aliveDirty = false; }
    // saját lyuk átlátszósága a takaró épületeken
    if (me && me.alive) {
      const v = this.tmpV.set(me.x, 0, me.z).project(cam);
      const sx = (v.x * 0.5 + 0.5) * this.W * this.dpr, sy = (v.y * 0.5 + 0.5) * this.H * this.dpr;
      const v2 = this.tmpA.set(me.x + me.r * 1.2 + 1.5, 0, me.z).project(cam);
      const rad = Math.abs(v2.x - v.x) * 0.5 * this.W * this.dpr;
      const camDist = cam.position.distanceTo(this.tmpV.set(me.x, 0, me.z)) - me.r;
      this.uFocus.value.set(sx, sy, rad, camDist);
    } else this.uFocus.value.set(-1e4, -1e4, 0, 0);
    this.renderer.render(this.scene, cam);
  }
  // képernyő koordináta (CSS px)
  toScreen(x, y, z, out) {
    const v = this.tmpV.set(x, y, z).project(this.camera);
    out[0] = (v.x * 0.5 + 0.5) * this.W; out[1] = (-v.y * 0.5 + 0.5) * this.H; out[2] = v.z;
    return out;
  }
}
