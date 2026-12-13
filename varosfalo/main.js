// Városfaló – főprogram: menük, játékmenet, irányítás, hang, közös játék.
import { generateCity, cityInfo, clamp, TYPE_NAME } from './city.js';
import { World, LEVELS, RESPAWN, PROTECT, BOOST, speedFor } from './sim.js?v=2';
import { View } from './render.js?v=3';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const LS = 'vf:';
function load(k, def) { try { const v = JSON.parse(localStorage.getItem(LS + k)); return v == null ? def : v; } catch (e) { return def; } }
function save(k, v) { try { localStorage.setItem(LS + k, JSON.stringify(v)); } catch (e) { /* tele */ } }
const NS = 'varosfalo-h7q2/v1';
const NAME_KEY = 'vf:name';
const IS_TOUCH = (window.matchMedia && matchMedia('(pointer: coarse)').matches) || ('ontouchstart' in window);
const nowMs = () => performance.now();
const fmtNum = (v) => String(Math.round(v * 100) / 100).replace('.', ',');
const fmtInt = (v) => Math.round(v).toLocaleString('hu-HU');
const mmss = (s) => { s = Math.max(0, Math.ceil(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

const DEF = { mapScale: 1, density: 1, bots: 8, level: 1, minutes: 2, mode: 'time' };
const LIM = { mapScale: [0.5, 6], density: [0.2, 5], bots: [0, 30], minutes: [1, 10] };
const settings = Object.assign({}, DEF, load('settings', {}));
for (const k in LIM) settings[k] = clamp(+settings[k] || DEF[k], LIM[k][0], LIM[k][1]);
const prefs = Object.assign({ sound: true }, load('prefs', {}));
const records = Object.assign({ best: 0, bestPct: 0, wins: 0, games: 0 }, load('records', {}));

const COLORS = [0x7C5CFF, 0xFF5D73, 0xFFB238, 0x4ADE80, 0x38BDF8, 0xF472B6, 0xFACC15, 0x2DD4BF, 0xFB923C, 0x60A5FA, 0xE879F9, 0xA3E635, 0xF87171, 0x34D399, 0xC084FC, 0xFDBA74];
const BOT_NAMES = ['Gödör Géza', 'Kráter Kata', 'Örvény Ödön', 'Mélység Míra', 'Akna Aladár', 'Szakadék Szonja', 'Tölcsér Tibor', 'Nyelő Noémi', 'Bendő Béla', 'Falánk Flóra',
  'Zsomboly Zsolt', 'Kút Kristóf', 'Űr Ubul', 'Barlang Boglár', 'Torok Tamás', 'Pöttöm Panni', 'Mamut Marci', 'Csiga Csaba', 'Bálna Bence', 'Hörpi Hanna',
  'Lyukas Lili', 'Szippantó Szilvi', 'Habzsi Hugó', 'Nassoló Nóri', 'Morzsa Máté', 'Gyomor Gergő', 'Feneketlen Fanni', 'Kotró Kornél', 'Mohó Mira', 'Tátongó Tódor'];

// ================= Hang =================
const Snd = (() => {
  let ctx = null, master = null, noiseBuf = null, lastPop = 0;
  function init() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume().catch(() => {}); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    try {
      ctx = new AC(); master = ctx.createGain(); master.gain.value = 0.5; master.connect(ctx.destination);
      noiseBuf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.8), ctx.sampleRate);
      const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    } catch (e) { ctx = null; }
  }
  const ok = () => ctx && prefs.sound && ctx.state === 'running';
  function tone(t, dur, f0, f1, vol, type) {
    const o = ctx.createOscillator(); o.type = type || 'sine';
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.03);
  }
  function noise(t, dur, freq, q, vol, type) {
    const s = ctx.createBufferSource(); s.buffer = noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = type || 'lowpass'; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(master); s.start(t); s.stop(t + dur + 0.03);
  }
  return {
    init,
    // elnyelés: minél nagyobb, annál mélyebb
    pop(size) {
      if (!ok()) return;
      const t = ctx.currentTime;
      if (t - lastPop < 0.045 && size < 3) return;
      lastPop = t;
      const s = Math.max(0.2, size);
      const f = 1100 / (1 + s * 0.9) + 90;
      tone(t, 0.09 + Math.min(0.3, s * 0.03), f * 1.4, f * 0.55, Math.min(0.32, 0.12 + s * 0.02), 'sine');
      if (s > 2.5) { noise(t, 0.25 + Math.min(0.8, s * 0.06), 220 + 600 / s, 0.8, Math.min(0.45, 0.1 + s * 0.025)); tone(t, 0.3 + Math.min(0.5, s * 0.04), 110, 40, Math.min(0.4, 0.1 + s * 0.02), 'triangle'); }
    },
    gulp() { if (!ok()) return; const t = ctx.currentTime; tone(t, 0.35, 320, 70, 0.4, 'sine'); tone(t + 0.12, 0.3, 200, 60, 0.3, 'triangle'); noise(t, 0.4, 400, 1, 0.3); },
    hurt() { if (!ok()) return; const t = ctx.currentTime; tone(t, 0.5, 260, 50, 0.4, 'sawtooth'); noise(t, 0.3, 900, 1, 0.2); },
    boost() { if (!ok()) return; const t = ctx.currentTime; noise(t, 0.4, 1800, 0.7, 0.25, 'bandpass'); tone(t, 0.25, 300, 700, 0.12, 'triangle'); },
    tick() { if (!ok()) return; tone(ctx.currentTime, 0.06, 1300, 1300, 0.12, 'square'); },
    end(win) { if (!ok()) return; const t = ctx.currentTime; const n = win ? [523, 659, 784, 1046] : [440, 392, 330]; n.forEach((f, i) => tone(t + i * 0.13, 0.25, f, f, 0.2, 'triangle')); },
  };
})();

// ================= Megjelenítés =================
let view;
try { view = new View($('cv')); } catch (e) { $('gl-error').hidden = false; throw e; }
const DPR_CAP = Math.min(window.devicePixelRatio || 1, 2);
let dpr = Math.min(DPR_CAP, IS_TOUCH ? 2 : 2);
function resize() { view.resize(innerWidth, innerHeight, dpr); }
addEventListener('resize', resize);
resize();

// ================= Állapot =================
let state = 'menu';          // menu | loading | play | end
let paused = false;
let city = null, world = null, cfg = null, me = null, myIdx = 0;
let room = null, net = null;
let spectate = -1;
const perf = { frames: 0, acc: 0, js: 0, worstJs: 0, fps: 0, frameMs: 0, jsMs: 0, hist: [] };

// ================= Beállítások felület =================
function cityEstimate(v) {
  const info = cityInfo(v.mapScale);
  const objs = Math.min(17000, Math.round(1900 * v.mapScale * Math.pow(v.density, 0.85)));
  return `≈ <b>${fmtNum(info.km2)} km²</b> · ~${info.blocks} háztömb · ~${fmtInt(objs)} tárgy`;
}
function numField(k, label, v, unit, min, max, step, im) {
  return `<label class="field"><span class="field-label">${label}</span><span class="unit"><input class="num" type="number" inputmode="${im || 'decimal'}" data-k="${k}" min="${min}" max="${max}" step="${step}" value="${v}"><em>${unit}</em></span></label>`;
}
function renderSettings(el, v, opts) {
  const ro = !!opts.ro;
  const modes = opts.online ? [['time', 'Időre'], ['last', 'Az utolsó lyuk']] : [['time', 'Időre'], ['last', 'Az utolsó lyuk'], ['endless', 'Végtelen']];
  const lastOK = opts.online || v.bots > 0;
  el.innerHTML = `<div class="set">
    ${ro ? '<div class="set-ro-note">A házigazda beállításai (csak ő módosíthatja)</div>' : ''}
    <div class="field"><span class="field-label">Játékmód</span><div class="seg${ro ? ' ro' : ''}" data-seg="mode">${modes.map(([k, l]) => `<button type="button" data-v="${k}" class="${v.mode === k ? 'sel' : ''}"${!ro && k === 'last' && !lastOK ? ' disabled' : ''}>${l}</button>`).join('')}</div></div>
    <div class="set-grid">
      ${numField('mapScale', 'Pálya mérete', v.mapScale, '×', 0.5, 6, 0.1)}
      ${numField('density', 'Tárgyak', v.density, '×', 0.2, 5, 0.1)}
      ${numField('bots', 'Gépi ellenfelek', v.bots, 'db', 0, 30, 1, 'numeric')}
      ${numField('minutes', 'Idő', v.minutes, 'perc', 1, 10, 0.5)}
    </div>
    <div class="field" style="margin:8px 0 0"><span class="field-label">Gépek erőssége</span><div class="seg${ro ? ' ro' : ''}" data-seg="level">${LEVELS.map((L, i) => `<button type="button" data-v="${i}" class="${v.level === i ? 'sel' : ''}">${L.name}</button>`).join('')}</div></div>
    <div class="set-info"></div>
  </div>`;
  const info = el.querySelector('.set-info');
  const upd = () => {
    info.innerHTML = cityEstimate(v) + (v.mode === 'endless' ? ' · óra nélkül' : v.mode === 'time' ? ` · ${fmtNum(v.minutes)} perc` : '') + (v.bots === 0 ? ' · egyedül' : ` · ${v.bots} gépi ellenfél`);
    const mi = el.querySelector('[data-k=minutes]'); if (mi) mi.disabled = ro || v.mode !== 'time';
    const lb = el.querySelector('[data-seg=mode] [data-v=last]'); if (lb && !ro) lb.disabled = !(opts.online || v.bots > 0);
    el.querySelectorAll('[data-seg] button').forEach((b) => b.classList.toggle('sel', String(v[b.parentNode.dataset.seg]) === b.dataset.v));
  };
  el.querySelectorAll('input.num').forEach((inp) => {
    inp.disabled = ro;
    const commit = () => {
      const k = inp.dataset.k;
      let x = parseFloat(String(inp.value).replace(',', '.'));
      if (!isFinite(x)) x = v[k];
      x = clamp(x, LIM[k][0], LIM[k][1]);
      x = k === 'bots' ? Math.round(x) : Math.round(x * 10) / 10;
      v[k] = x; inp.value = x;
      if (k === 'bots' && x === 0 && v.mode === 'last' && !opts.online) v.mode = 'time';
      upd(); if (opts.onChange) opts.onChange(v);
    };
    inp.addEventListener('change', commit);
    inp.addEventListener('blur', commit);
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') inp.blur(); });
  });
  if (!ro) el.querySelectorAll('[data-seg] button').forEach((b) => b.addEventListener('click', () => {
    if (b.disabled) return;
    const k = b.parentNode.dataset.seg;
    v[k] = k === 'level' ? +b.dataset.v : b.dataset.v;
    upd(); if (opts.onChange) opts.onChange(v);
  }));
  upd();
}

// ================= Menük =================
const overlays = ['ov-menu', 'ov-online', 'ov-help', 'ov-pause', 'ov-share', 'ov-end'];
function show(id) { for (const o of overlays) $(o).hidden = o !== id; }
function showMenu() {
  state = 'menu'; paused = false;
  $('hud').hidden = true; $('joy').hidden = true; clearLabels();
  show('ov-menu');
  $('m-name').value = localStorage.getItem(NAME_KEY) || '';
  renderSettings($('m-settings'), settings, { online: false, onChange: () => save('settings', settings) });
  $('best').innerHTML = records.games ? `Rekord: <b>${fmtInt(records.best)}</b> pont · ${records.wins} győzelem · ${records.games} játék` + (records.bestPct ? ` · a város <b>${fmtPct(records.bestPct)}</b>-a egyszerre` : '') : '';
  syncSoundToggles();
  Online.banner('');
}
function syncSoundToggles() { for (const id of ['m-sound', 'p-sound']) { $(id).classList.toggle('on', !!prefs.sound); $(id).setAttribute('aria-checked', prefs.sound ? 'true' : 'false'); } }
for (const id of ['m-sound', 'p-sound']) $(id).addEventListener('click', () => { prefs.sound = !prefs.sound; save('prefs', prefs); syncSoundToggles(); Snd.init(); });
let helpBack = 'ov-menu';
$('m-help').onclick = () => { helpBack = 'ov-menu'; show('ov-help'); };
$('p-help').onclick = () => { helpBack = 'ov-pause'; show('ov-help'); };
$('help-close').onclick = () => show(helpBack);
$('m-name').addEventListener('input', () => { try { localStorage.setItem(NAME_KEY, $('m-name').value.trim()); } catch (e) {} });
$('m-play').onclick = () => { Snd.init(); startSolo(); };
$('m-online').onclick = () => { Snd.init(); openOnline(); };
$('btn-pause').onclick = () => openPause();
$('p-resume').onclick = () => closePause();
$('p-menu').onclick = () => quitToMenu();
$('p-finish').onclick = () => { paused = false; show(null); finish(); };
$('p-share').onclick = () => openShare();
$('share-close').onclick = () => show(state === 'play' ? 'ov-pause' : 'ov-online');
$('e-menu').onclick = () => quitToMenu();
$('e-again').onclick = () => rematch();

function myName() { return (localStorage.getItem(NAME_KEY) || '').trim().slice(0, 14) || 'Te'; }

function openPause() {
  if (state !== 'play') return;
  if (!net) paused = true;
  $('pause-sub').textContent = net ? 'Közös játékban nincs szünet – a lyukad addig egy helyben áll.' : 'A játék megállt.';
  $('p-share').hidden = !room;
  $('p-finish').hidden = !(!net && cfg && cfg.mode === 'endless');
  show('ov-pause');
}
function closePause() { paused = false; show(null); }
function quitToMenu() {
  if (room) { try { room.leave(); } catch (e) {} room = null; }
  net = null;
  Online.banner('');
  showMenu();
}

// ================= Játék indítása =================
function botName(k, seed) {
  const i = (k * 7 + (seed % 30)) % BOT_NAMES.length;
  return k < BOT_NAMES.length ? BOT_NAMES[i] : BOT_NAMES[i] + ' ' + (Math.floor(k / BOT_NAMES.length) + 1);
}
function startSolo(over) {
  const v = Object.assign({}, settings, over || {});
  if (v.mode === 'last' && v.bots === 0) v.mode = 'time';
  const c = { seed: (Math.random() * 2 ** 31) | 0, mapScale: v.mapScale, density: v.density, bots: v.bots, level: v.level, minutes: v.minutes, mode: v.mode, round: 1, humans: [{ pid: 'me', name: myName() }] };
  net = null; room = null;
  buildGame(c, 'me');
}
function buildGame(c, myPid, after) {
  state = 'loading'; paused = false;
  show(null); $('loading').hidden = false; $('hud').hidden = true;
  setTimeout(() => {
    try { buildGameNow(c, myPid); } catch (e) { console.error(e); $('loading').hidden = true; showMenu(); return; }
    $('loading').hidden = true;
    if (after) after();
  }, 40);
}
function buildGameNow(c, myPid) {
  cfg = c;
  const t0 = nowMs();
  city = generateCity(c.seed, c.mapScale, c.density);
  const auth = !net || net.isHost;
  world = new World(city, { auth, mode: c.mode, seed: c.seed }); lastEatToast = -9;
  const H = c.humans.length;
  myIdx = Math.max(-1, c.humans.findIndex((h) => h.pid === myPid));
  c.humans.forEach((hm, i) => world.addHole({ name: hm.name, color: COLORS[i % COLORS.length], kind: 'human', pid: hm.pid, local: i === myIdx }));
  for (let k = 0; k < c.bots; k++) world.addHole({ name: botName(k, c.seed), color: COLORS[(H + k) % COLORS.length], kind: 'bot', level: c.level, alive: auth });
  for (const h of world.holes) {
    if (h.local || (auth && h.kind === 'bot')) { const [x, z] = world.spawnPoint(); h.x = x; h.z = z; h.prot = PROTECT; }
    if (h.local) h.life = 1;
    if (!h.local && !(auth && h.kind === 'bot') && net) h.alive = false;   // a hálózatról jön
  }
  me = myIdx >= 0 ? world.holes[myIdx] : null;
  spectate = -1;
  world.onEat = onEat;
  world.onKill = onKill;
  world.onRegrow = onRegrow;
  view.setCity(city, world);
  view.camX = me ? me.x : city.S / 2; view.camZ = me ? me.z : city.S / 2;
  view.camD = 60;
  buildMs = nowMs() - t0;
  $('hud').hidden = false;
  $('btn-boost').hidden = false;
  $('chip-pct').hidden = !(c.bots === 0 && H === 1);
  $('code-chip').hidden = !room;
  if (room) $('code-txt').textContent = room.code;
  $('minimap').getContext('2d');
  toastsClear();
  state = 'play';
  lastHud = 0;
  resetInput();
}
let buildMs = 0;

let lastEatToast = -9;
function onEat(g, idx, fromNet) {
  const h = world.holes[idx];
  const shown = view.eat(g, h);
  if (net && net.isHost && world.auth) { net.grants.set(g, [idx, 0]); net.regrows.delete(g); }
  if (idx === myIdx && me) {
    Snd.pop(world.rad[g]);
    view.gulp(idx, Math.min(0.1, 0.015 + world.rad[g] / Math.max(1, me.r) * 0.05));
    // csak a saját méretünkhöz képest nagy falatokat írjuk ki, és nem túl sűrűn
    if (world.rad[g] > 6 && world.rad[g] > me.r * 0.5 && world.T - lastEatToast > 0.8) { lastEatToast = world.T; toast(`+ ${TYPE_NAME[g < world.nS ? city.st.t[g] : city.mv.t[g - world.nS]]}`, 'good', 1); }
  } else if (shown && h && world.rad[g] > 4) {
    view.gulp(idx, 0.04);
  }
  void fromNet;
}
// visszanőtt tárgy (a házigazda / egyjátékos döntése)
function onRegrow(g) {
  view.regrow(g);
  if (net && net.isHost && world.auth) { net.regrows.set(g, 0); net.grants.delete(g); }
}
function onKill(victim, eater) {
  if (net && net.isHost) net.kills.push([victim.idx, eater.idx, victim.life, nowMs()]);
  handleKill(victim.idx, eater.idx);
}
const seenKill = new Set();
function handleKill(v, e) {
  const V = world.holes[v], E = world.holes[e];
  if (!V || !E) return;
  if (v === myIdx) {
    Snd.hurt();
    toast(`${E.name} elnyelt!`, 'bad');
    if (world.mode === 'last') { V.respawnAt = Infinity; spectate = e; }
    else V.respawnAt = world.T + RESPAWN;
    view.gulp(e, 0.12);
  } else if (e === myIdx) {
    Snd.gulp();
    toast(`Elnyelted: ${V.name}!`, 'good');
    view.gulp(e, 0.12);
  } else if (view.inView(V.x, V.z, 10)) {
    view.gulp(e, 0.1);
  }
}

// ================= Irányítás =================
const keys = new Set();
const joy = { id: null, ox: 0, oy: 0, dx: 0, dy: 0, on: false };
let mouse = { x: 0, y: 0, on: false, t: 0 };
function resetInput() { keys.clear(); joy.id = null; joy.on = false; $('joy').hidden = true; mouse.on = false; }
function uiTarget(e) { return e.target.closest && e.target.closest('button, a, input, .overlay, .lb'); }
addEventListener('pointerdown', (e) => {
  Snd.init();
  if (state !== 'play' || paused || uiTarget(e)) return;
  if (e.pointerType === 'mouse') { mouse.on = true; mouse.x = e.clientX; mouse.y = e.clientY; return; }
  if (joy.id !== null) return;
  joy.id = e.pointerId; joy.ox = e.clientX; joy.oy = e.clientY; joy.dx = joy.dy = 0; joy.on = true;
  const j = $('joy'); j.style.left = joy.ox + 'px'; j.style.top = joy.oy + 'px'; j.hidden = false;
  $('joy-knob').style.transform = '';
}, { passive: true });
addEventListener('pointermove', (e) => {
  if (e.pointerType === 'mouse') { mouse.x = e.clientX; mouse.y = e.clientY; mouse.on = state === 'play'; mouse.t = nowMs(); return; }
  if (e.pointerId !== joy.id) return;
  let dx = e.clientX - joy.ox, dy = e.clientY - joy.oy;
  const l = Math.hypot(dx, dy), R = 56;
  joy.dx = dx; joy.dy = dy;
  const kl = Math.min(R, Math.hypot(dx, dy)), a = Math.atan2(dy, dx);
  $('joy-knob').style.transform = `translate(${Math.cos(a) * kl}px, ${Math.sin(a) * kl}px)`;
}, { passive: true });
const joyEnd = (e) => { if (e.pointerId === joy.id) { joy.id = null; joy.on = false; $('joy').hidden = true; } };
addEventListener('pointerup', joyEnd); addEventListener('pointercancel', joyEnd);
// iOS: húzás közben se görgessen / rugózzon az oldal (a kör a helyén marad)
document.addEventListener('touchmove', (e) => { if (state === 'play' && !(e.target.closest && e.target.closest('.overlay, .panel-scroll'))) e.preventDefault(); }, { passive: false });
document.addEventListener('mouseleave', () => { mouse.on = false; });
addEventListener('keydown', (e) => {
  if (e.target && e.target.tagName === 'INPUT') return;
  const k = e.key.toLowerCase();
  if (k === 'escape' || k === 'p') { if (state === 'play') { if ($('ov-pause').hidden) openPause(); else closePause(); } return; }
  if (k === ' ' || k === 'shift') { doBoost(); e.preventDefault(); return; }
  keys.add(k);
  if (k.startsWith('arrow')) e.preventDefault();
});
addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
addEventListener('blur', () => { keys.clear(); mouse.on = false; });
$('btn-boost').addEventListener('pointerdown', (e) => { e.stopPropagation(); doBoost(); });
function doBoost() {
  Snd.init();
  if (state !== 'play' || paused || !me || !me.alive) return;
  if (world.boost(me)) Snd.boost();
}
const _sp = [0, 0, 0];
const testInput = { on: false, dx: 0, dz: 0, mag: 0 };
function readInput() {
  if (!me) return;
  if (testInput.on) { me.dx = testInput.dx; me.dz = testInput.dz; me.mag = testInput.mag; return; }
  let kx = 0, kz = 0;
  if (keys.has('w') || keys.has('arrowup')) kz -= 1;
  if (keys.has('s') || keys.has('arrowdown')) kz += 1;
  if (keys.has('a') || keys.has('arrowleft')) kx -= 1;
  if (keys.has('d') || keys.has('arrowright')) kx += 1;
  if (kx || kz) { const l = Math.hypot(kx, kz); me.dx = kx / l; me.dz = kz / l; me.mag = 1; return; }
  if (joy.on) {
    const l = Math.hypot(joy.dx, joy.dy);
    if (l < 6) { me.mag = 0; return; }
    me.dx = joy.dx / l; me.dz = joy.dy / l; me.mag = Math.min(1, (l - 4) / 48);
    return;
  }
  if (mouse.on && !IS_TOUCH) {
    view.toScreen(me.x, 0, me.z, _sp);
    const dx = mouse.x - _sp[0], dy = mouse.y - _sp[1], l = Math.hypot(dx, dy);
    if (l < 14) { me.mag = 0; return; }
    me.dx = dx / l; me.dz = dy / l; me.mag = Math.min(1, (l - 10) / 130);
    return;
  }
  me.mag = 0;
}

// ================= HUD =================
let lastHud = 0, lastMini = 0;
function scoreOf(h) {
  if (h === me && !world.auth) { let p = 0; for (const v of world.pending.values()) p += v; return h.score + p; }
  return h.score;
}
function standings() {
  const hs = world.holes.slice();
  if (world.mode === 'last') hs.sort((a, b) => (b.alive - a.alive) || (a.alive ? b.r - a.r : b.outAt - a.outAt) || scoreOf(b) - scoreOf(a));
  else hs.sort((a, b) => scoreOf(b) - scoreOf(a));
  return hs;
}
function hud(t) {
  if (t - lastHud < 120) return;
  lastHud = t;
  const T0 = world.T;
  const ch = $('chip-time');
  if (cfg.mode === 'time') { $('time-lbl').textContent = 'Idő'; $('time').textContent = mmss(cfg.minutes * 60 - T0); ch.classList.toggle('low', cfg.minutes * 60 - T0 < 15); }
  else if (cfg.mode === 'last') { $('time-lbl').textContent = 'Életben'; $('time').textContent = world.aliveCount() + '/' + world.holes.length; ch.classList.remove('low'); }
  else { $('time-lbl').textContent = 'Eltelt'; $('time').textContent = mmss(T0); ch.classList.remove('low'); }
  $('score').textContent = me ? fmtInt(scoreOf(me)) : '–';
  // a város most elnyelt része (a tárgyak visszanőnek, így ez a pillanatnyi állapot)
  if (!$('chip-pct').hidden) $('pct').textContent = fmtPct(100 * world.eatenPts / city.totalPts);
  // ranglista
  const st = standings();
  const rows = [];
  const top = st.slice(0, 5);
  const row = (h, i) => `<div class="lb-row${h === me ? ' me' : ''}${!h.alive && world.mode === 'last' ? ' dead' : ''}"><span class="n">${i + 1}</span><span class="dot" style="background:#${h.color.toString(16).padStart(6, '0')}"></span><span class="nm">${esc(h.name)}</span><span class="v">${world.mode === 'last' ? (h.alive ? fmtNum(h.r) + ' m' : '✕') : fmtInt(scoreOf(h))}</span></div>`;
  top.forEach((h, i) => rows.push(row(h, i)));
  if (me && !top.includes(me)) { rows.push('<div class="lb-sep"></div>'); rows.push(row(me, st.indexOf(me))); }
  $('lb').innerHTML = rows.join('');
  $('lb').hidden = world.holes.length < 2;
  // gyorsítás gomb
  if (me) {
    const cd = Math.max(0, me.boostReady - T0), on = T0 < me.boostUntil;
    const b = $('btn-boost');
    b.classList.toggle('cd', cd > 0 && !on); b.classList.toggle('on', on);
    $('boost-ring').style.strokeDashoffset = String(182.2 * (on ? 0 : cd / BOOST.cd));
  }
  // középső üzenet
  const cm = $('center-msg'); let cmHtml = '';
  if (me && !me.alive) {
    if (world.mode === 'last' || me.respawnAt === Infinity) {
      const sp = world.holes[spectate];
      cmHtml = `Kiestél<small>${sp && sp.alive ? 'Nézőként követed: ' + esc(sp.name) : 'Nézőként figyeled a játékot'}</small>`;
    } else cmHtml = `Elnyeltek!<small>Újraéledés: ${Math.max(1, Math.ceil(me.respawnAt - T0))}</small>`;
  } else if (me && T0 < 2.2 && state === 'play') cmHtml = `Rajta!<small>${cfg.mode === 'time' ? mmss(cfg.minutes * 60) + ' a kör' : cfg.mode === 'last' ? 'Az utolsó lyuk nyer' : 'Óra nélkül – nyeld el a várost!'}</small>`;
  else cmHtml = '';
  if (cm._h !== cmHtml) { cm._h = cmHtml; cm.innerHTML = cmHtml; }
  if (room) $('net-dot').className = 'net-dot' + (room.online ? ' on' : '');
  if (t - lastMini > 220) { lastMini = t; drawMinimap(); }
}
function drawMinimap() {
  const cv = $('minimap'), ctx = cv.getContext('2d');
  const M = cv.width, S = city.S;
  ctx.drawImage(view.minimapImg, 0, 0, M, M);
  for (const h of world.holes) {
    if (!h.alive) continue;
    const r = Math.max(2.2, (h.r / S) * M * 1.4);
    ctx.beginPath(); ctx.arc((h.x / S) * M, (h.z / S) * M, r, 0, Math.PI * 2);
    ctx.fillStyle = h === me ? '#ffffff' : '#' + h.color.toString(16).padStart(6, '0');
    ctx.fill();
    if (h === me) { ctx.lineWidth = 2; ctx.strokeStyle = '#7C5CFF'; ctx.stroke(); }
  }
}
// névcímkék
const lblPool = new Map();
function clearLabels() { for (const [, el] of lblPool) el.remove(); lblPool.clear(); }
const _ls = [0, 0, 0];
function labels() {
  const box = $('labels');
  const used = new Set();
  let leader = null, best = -1;
  if (world.holes.length > 1) for (const h of world.holes) { const s = world.mode === 'last' ? h.r : scoreOf(h); if (h.alive && s > best) { best = s; leader = h; } }
  let n = 0;
  for (const h of world.holes) {
    if (!h.alive || n > 16 || !view.inView(h.x, h.z, h.r)) continue;
    view.toScreen(h.x, 0, h.z - h.r - 0.4, _ls);
    if (_ls[2] > 1 || _ls[0] < -60 || _ls[0] > innerWidth + 60 || _ls[1] < -20 || _ls[1] > innerHeight + 40) continue;
    n++;
    let el = lblPool.get(h.idx);
    if (!el) { el = document.createElement('div'); el.className = 'lbl'; box.appendChild(el); lblPool.set(h.idx, el); el._t = ''; }
    const txt = (h === leader ? '<span class="cr">♛</span>' : '') + esc(h.name);
    if (el._t !== txt) { el.innerHTML = txt; el._t = txt; el.classList.toggle('me', h === me); }
    el.style.transform = `translate(${_ls[0].toFixed(1)}px, ${(_ls[1] - 4).toFixed(1)}px) translate(-50%, -100%)`;
    el.style.display = '';
    used.add(h.idx);
  }
  for (const [k, el] of lblPool) if (!used.has(k)) el.style.display = 'none';
}
let toastN = 0;
function toast(text, cls, prio) {
  const box = $('toasts');
  if (box.children.length > 3) box.firstChild.remove();
  const el = document.createElement('div'); el.className = 'toast ' + (cls || ''); el.textContent = text;
  box.appendChild(el);
  const id = ++toastN;
  setTimeout(() => { el.remove(); }, 2400);
  void prio; void id;
}
function toastsClear() { $('toasts').innerHTML = ''; }

// ================= Játék vége =================
function checkEnd() {
  if (!world.auth || state !== 'play') return;
  let over = false;
  if (cfg.mode === 'time') over = world.T >= cfg.minutes * 60;
  else if (cfg.mode === 'last') {
    const alive = world.aliveCount();
    over = alive <= 1 || (!net && me && !me.alive && world.T - me.outAt > 1.6);
  }
  if (over) finish();
}
function results() {
  return standings().map((h) => ({ i: h.idx, n: h.name, c: h.color, s: Math.round(scoreOf(h)), k: h.kills, a: h.alive ? 1 : 0, r: Math.round(h.r * 10) / 10, hu: h.kind === 'human' ? 1 : 0 }));
}
function finish() {
  const res = results();
  if (net) { net.results = res; net.ended = true; sendHost(nowMs(), true); room.setState(snapshot()); }
  showEnd(res);
}
// kis értéknél is látszódjon a haladás (0,04% → 0,04%, 12,345 → 12,3%)
function fmtPct(p) {
  if (p > 0 && p < 0.01) return '<0,01%';
  const v = p < 1 ? Math.floor(p * 100) / 100 : p < 99.95 ? Math.floor(p * 10) / 10 : Math.min(100, Math.round(p * 10) / 10);
  return String(v).replace('.', ',') + '%';
}
function showEnd(res) {
  if (state === 'end') return;
  state = 'end'; paused = false;
  $('joy').hidden = true;
  const pos = res.findIndex((r) => r.i === myIdx);
  const mine = res[pos];
  const solo0 = cfg.bots === 0 && cfg.humans.length === 1;
  // csúcs: a város legnagyobb egyszerre elnyelt része; összesen: hány városnyit nyeltél le (visszanövéssel)
  const pct = 100 * world.peakPts / city.totalPts, cities = world.totalEatenPts / city.totalPts;
  let title, sub;
  if (!mine) { title = 'Vége!'; sub = res[0] ? `Nyertes: ${res[0].n}` : ''; }
  else if (solo0) { title = cfg.mode === 'endless' ? 'Szép falatozás!' : 'Lejárt az idő!'; sub = `Egyszerre a város ${fmtPct(pct)}-át nyelted el` + (cities >= 0.05 ? ` – összesen ${fmtNum(Math.round(cities * 10) / 10)} városnyit.` : '.'); }
  else if (pos === 0) { title = 'Győzelem!'; sub = cfg.mode === 'last' ? 'Te maradtál az utolsó lyuk!' : 'Te nyelted el a legtöbbet.'; }
  else { title = `${pos + 1}. hely`; sub = `Nyertes: ${res[0].n}`; }
  $('end-title').textContent = title; $('end-sub').textContent = sub;
  const stats = [['Pont', mine ? fmtInt(mine.s) : '–'], ['Méret', mine ? fmtNum(Math.round((me ? me.r : mine.r) * 10) / 10) + ' m' : '–'], solo0 ? ['Város (csúcs)', fmtPct(pct)] : ['Elnyelt lyuk', mine ? mine.k : '–']];
  $('end-stats').innerHTML = stats.map(([a, b]) => `<div class="stat"><small>${a}</small><b>${b}</b></div>`).join('');
  $('end-body').innerHTML = res.slice(0, 12).map((r, i) => `<tr class="${r.i === myIdx ? 'me' : ''}"><td>${i + 1}</td><td class="l"><span class="dot" style="background:#${r.c.toString(16).padStart(6, '0')}"></span>${esc(r.n)}</td><td>${fmtInt(r.s)}</td><td>${r.k}</td></tr>`).join('') + (res.length > 12 && pos >= 12 ? `<tr class="me"><td>${pos + 1}</td><td class="l">${esc(mine.n)}</td><td>${fmtInt(mine.s)}</td><td>${mine.k}</td></tr>` : '');
  document.querySelector('#ov-end .end-table').hidden = solo0;
  const canAgain = !net || net.isHost;
  $('e-again').disabled = !canAgain;
  $('e-again').textContent = canAgain ? 'Visszavágó' : 'Visszavágó (a házigazda indítja)';
  show('ov-end');
  if (mine) {
    records.games++;
    if (mine.s > records.best) records.best = mine.s;
    if (pos === 0 && res.length > 1) records.wins++;
    if (solo0 && pct > records.bestPct) records.bestPct = pct;
    save('records', records);
  }
  Snd.end(pos === 0);
}
function rematch() {
  if (!net) { startSolo({ mapScale: cfg.mapScale, density: cfg.density, bots: cfg.bots, level: cfg.level, minutes: cfg.minutes, mode: cfg.mode }); return; }
  if (!net.isHost) return;
  const players = room.players.filter((p) => p.online || p.pid === room.me);
  const c = Object.assign({}, cfg, { seed: (Math.random() * 2 ** 31) | 0, round: cfg.round + 1, humans: players.map((p) => ({ pid: p.pid, name: p.name })) });
  startOnlineRound(c);
}

// ================= Fő ciklus =================
let last = nowMs();
function loop(t) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, Math.max(0.001, (t - last) / 1000));
  last = t;
  if (!world || state === 'menu' || state === 'loading') { return; }
  const j0 = nowMs();
  if (state === 'play' || state === 'end') {
    if (!paused) {
      if (state === 'play') readInput();
      if (me && ((!$('ov-pause').hidden && net) || state === 'end')) me.mag = 0;
      if (net) netInterp(dt);
      if (state === 'play' || net) world.step(dt);
      if (me && !me.alive && world.T >= me.respawnAt && state === 'play') world.respawn(me);
      if (net) netTick(t);
      checkEnd();
    }
  }
  let focus = me;
  if (me && !me.alive) {
    const sp = world.holes[spectate];
    if (world.mode === 'last' && (!sp || !sp.alive)) { const st = standings(); spectate = st[0] && st[0].alive ? st[0].idx : -1; }
    if (world.holes[spectate] && world.mode === 'last') focus = world.holes[spectate];
  }
  view.frame(dt, world, focus && (focus.alive || focus === me) ? focus : null, world.T);
  labels();
  hud(t);
  const js = nowMs() - j0;
  perf.frames++; perf.acc += dt; perf.js += js; perf.worstJs = Math.max(perf.worstJs, js);
  if (perf.acc >= 1) {
    perf.fps = perf.frames / perf.acc; perf.frameMs = 1000 * perf.acc / perf.frames; perf.jsMs = perf.js / perf.frames;
    perf.hist.push(perf.frameMs); if (perf.hist.length > 4) perf.hist.shift();
    // ha lassú, csökkentjük a felbontást
    if (perf.hist.length >= 2 && perf.hist.every((x) => x > 21) && dpr > 1 && !perf.lockDpr) { dpr = Math.max(1, dpr - 0.25); resize(); perf.hist.length = 0; }
    perf.frames = 0; perf.acc = 0; perf.js = 0;
  }
}
requestAnimationFrame(loop);
document.addEventListener('visibilitychange', () => { if (document.hidden && state === 'play' && !net) openPause(); last = nowMs(); });

// ================= Közös játék =================
function openOnline() {
  show('ov-online');
  const ls = document.getElementById('lobby-set'); if (ls) ls.remove();
  Online.menu($('online-box'), {
    ns: NS, title: 'Városfaló – barátokkal', max: 8, accent: '#7C5CFF', nameKey: NAME_KEY,
    onRoom: (r) => attachRoom(r), onBack: () => showMenu(),
  });
}
function attachRoom(r) {
  room = r;
  registerRoom(r);
  if (r.isHost && r.started) { resumeHost(); return; }
  showLobby();
}
let lobbySet = null;
function registerRoom(r) {
  Online.autoBanner(r);
  r.on('start', (c) => { if (r !== room) return; if (c && c.round) onStartCfg(c); });
  r.on('state', (st) => { if (r !== room || !st) return; onState(st); });
  r.on('fast', (pid, d) => { if (r !== room || !d) return; onFast(pid, d); });
  r.on('closed', () => { if (r !== room) return; if (net && state === 'play') { net.lastHostMsg = -1e9; } else if (!net) { /* a lobby jelzi */ } });
  r.on('kicked', () => { if (r !== room) return; if (state !== 'menu') { toast('Nem sikerült belépni a szobába.', 'bad'); } });
  r.on('players', () => { if (r !== room) return; if (r.isHost && !net) pushLobbyState(); });
}
function showLobby() {
  show('ov-online');
  Online.lobby($('online-box'), room, {
    min: 2, max: 8, title: 'Szoba – Városfaló', accent: '#7C5CFF', startLabel: 'Indítás',
    onStart: () => hostStart(),
    onLeave: () => { room = null; net = null; openOnline(); },
  });
  // a beállítások a játékoslista alá, az Indítás gomb fölé kerülnek
  let el = document.getElementById('lobby-set');
  if (!el) { el = document.createElement('div'); el.id = 'lobby-set'; }
  const box = $('online-box');
  const anchor = box.querySelector('.start') || box.querySelector('.wait');
  if (anchor) anchor.parentNode.insertBefore(el, anchor); else box.appendChild(el);
  if (room.isHost) {
    const v = Object.assign({}, settings);
    if (v.mode === 'endless') v.mode = 'time';
    lobbySet = v;
    renderSettings(el, v, { online: true, onChange: () => { Object.assign(settings, v); save('settings', settings); pushLobbyState(); } });
    pushLobbyState();
    clearInterval(lobbyTimer);
    lobbyTimer = setInterval(() => { if (!room || !room.isHost || net) { clearInterval(lobbyTimer); return; } pushLobbyState(); }, 1500);
  } else {
    el.innerHTML = '<div class="set-info">Várakozás a házigazda beállításaira…</div>';
  }
}
let lobbyTimer = 0;
function pushLobbyState() { if (room && room.isHost && lobbySet && !net) room.fast({ t: 'set', set: lobbySet }); }
function hostStart() {
  if (!room || !room.isHost) return;
  const v = lobbySet || settings;
  const players = room.players.filter((p) => p.online || p.pid === room.me);
  const c = { seed: (Math.random() * 2 ** 31) | 0, mapScale: v.mapScale, density: v.density, bots: v.bots, level: v.level, minutes: v.minutes, mode: v.mode === 'endless' ? 'time' : v.mode, round: 1, humans: players.map((p) => ({ pid: p.pid, name: p.name })) };
  room.startGame(c);
}
function onStartCfg(c) {
  if (net && net.round >= c.round && state !== 'menu') return;
  startOnlineRound(c);
}
function newNet(c) {
  return {
    isHost: room.isHost, epoch: room.isHost ? Date.now() : 0, hostPid: room.isHost ? room.me : null, round: c.round, cfg: c,
    lastHostMsg: nowMs(), joinT: nowMs(), seq: 0, lastQ: 0, peers: new Map(), grants: new Map(), regrows: new Map(), kills: [], resent: new Map(), chT: null,
    sendT: 0, hSendT: 0, snapT: 0, remote: new Map(), seenKill: new Set(), gotSnap: false, results: null, ended: false,
  };
}
function startOnlineRound(c) {
  net = newNet(c);
  if (room.isHost) { room.setState({ ph: 'game', r: c.round, cfg: c, E: net.epoch }); }
  buildGame(c, room.me, () => { if (net && net.pendingSnap) { const s = net.pendingSnap; net.pendingSnap = null; onState(s); } });
}
function onState(st) {
  if (st.ph === 'lobby') {
    if (room.isHost) return;
    const ls = document.getElementById('lobby-set');
    if (ls && state === 'menu' && !$('ov-online').hidden) renderSettings(ls, Object.assign({}, st.set), { online: true, ro: true });
    return;
  }
  if (st.ph !== 'game' || room.isHost) return;
  if (!net || st.r > net.round) { if (st.cfg) { if (net && net.round === st.r) return; startOnlineRound(st.cfg); net.pendingSnap = st; } return; }
  if (st.r !== net.round) return;
  if (state === 'loading') { net.pendingSnap = st; return; }
  applySnapshot(st);
}
// ---- pillanatkép (újracsatlakozóknak és a lemaradt evésekhez) ----
function b64bits(arr) {
  const n = arr.length, bytes = new Uint8Array((n + 7) >> 3);
  for (let i = 0; i < n; i++) if (arr[i] === 1) bytes[i >> 3] |= 1 << (i & 7);
  let s = ''; for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s);
}
function unbits(b64, n) {
  const s = atob(b64), out = new Uint8Array(n);
  for (let i = 0; i < n; i++) out[i] = (s.charCodeAt(i >> 3) >> (i & 7)) & 1;
  return out;
}
function snapshot() {
  const H = cfg.humans.length;
  return {
    ph: net.ended ? 'game' : 'game', r: net.round, cfg, E: net.epoch, T: Math.round(world.T * 100) / 100, eat: b64bits(world.eaten),
    M: world.holes.map((h) => Math.round(h.mass * 10)), S: world.holes.map((h) => Math.round(h.score * 10)), K: world.holes.map((h) => h.kills),
    L: world.holes.slice(0, H).map((h) => h.life), A: world.holes.map((h) => (h.alive ? 1 : 0)),
    B: world.holes.slice(H).map((h) => [Math.round(h.x * 10), Math.round(h.z * 10)]), end: net.ended ? net.results : undefined,
  };
}
function applySnapshot(st) {
  if (!world || !st.eat) return;
  const bits = unbits(st.eat, world.N);
  // a gyors üzenetekben már frissebb döntés jött a tárgyról → a (régebbi) pillanatkép nem írja felül
  const chT = net.chT, sT = st.T || 0;
  for (let g = 0; g < world.N; g++) {
    if (chT && chT[g] >= sT) continue;
    if (bits[g]) { if (world.eaten[g] !== 1) world.applyGrant(g, -1, myIdx); }
    else if (world.eaten[g] === 1) world.regrow(g);
  }
  const H = cfg.humans.length;
  world.holes.forEach((h, i) => {
    if (st.M) h.mass = st.M[i] / 10;
    if (st.S) h.score = st.S[i] / 10;
    if (st.K) h.kills = st.K[i];
    if (h !== me && st.A) h.alive = !!st.A[i];
    if (i >= H && st.B && st.B[i - H]) { const [x, z] = st.B[i - H]; net.remote.set(i, { tx: x / 10, tz: z / 10, vx: 0, vz: 0, t: nowMs() }); h.x = x / 10; h.z = z / 10; }
  });
  if (!net.gotSnap && me && st.L) { net.gotSnap = true; me.life = Math.max(me.life, (st.L[myIdx] || 0) + 1); }
  if (Math.abs(st.T - world.T) > 1) world.T = st.T;
  if (st.end && state === 'play') showEnd(st.end);
}
function saveSnapLocal() {
  try { localStorage.setItem(LS + 'snap:' + room.code, JSON.stringify({ t: Date.now(), s: snapshot(), bots: world.holes.slice(cfg.humans.length).map((h) => [h.x, h.z, h.mass, h.score, h.alive ? 1 : 0]) })); } catch (e) {}
}
// ---- hálózati üzenetek ----
const q1 = (v) => Math.round(v * 10) / 10;
function netTick(t) {
  if (!room || !net) return;
  if (me && t - net.sendT > 80) {
    net.sendT = t;
    const c = [];
    for (const g of world.pending.keys()) { c.push(g); if (c.length >= 150) break; }   // óriás lyuknál is győzze
    room.fast({ t: 'p', r: net.round, i: myIdx, l: me.life, a: me.alive ? 1 : 0, x: q1(me.x), z: q1(me.z), vx: q1(me.vx), vz: q1(me.vz), b: me.boosting ? 1 : 0, c });
  }
  if (net.isHost) {
    if (t - net.hSendT > 110) sendHost(t, false);
    if (t - net.snapT > 2000) { net.snapT = t; room.setState(snapshot()); saveSnapLocal(); }
  } else if (state === 'play' && t - net.lastHostMsg > 5200 && t - net.joinT > 6000) electHost(t);
}
function sendHost(t, force) {
  net.hSendT = t;
  const H = cfg.humans.length, hs = world.holes;
  while (net.kills.length && t - net.kills[0][3] > 4000) net.kills.shift();
  const B = [];
  for (let k = H; k < hs.length; k++) { const h = hs[k]; B.push(Math.round(h.x * 10), Math.round(h.z * 10), Math.round(h.vx * 10), Math.round(h.vz * 10), (h.alive ? 1 : 0) | (h.boosting ? 2 : 0)); }
  // evések és visszanövések: mindegyik 3 egymás utáni üzenetben megy ki (a pillanatkép 2 mp-enként úgyis rendbe tesz mindent)
  const g = [];
  for (const [gid, x] of net.grants) { g.push(gid, x[0]); if (++x[1] >= 3) net.grants.delete(gid); }
  const rs = [];
  for (const [gid, n] of net.regrows) { rs.push(gid); if (n >= 2) net.regrows.delete(gid); else net.regrows.set(gid, n + 1); }
  const k = []; for (const x of net.kills) k.push(x[0], x[1], x[2]);
  net.seq++;
  room.fast({
    t: 'h', E: net.epoch, q: net.seq, r: net.round, T: Math.round(world.T * 100) / 100, ph: net.ended ? 'end' : 'play',
    B, M: hs.map((h) => Math.round(h.mass * 10)), S: hs.map((h) => Math.round(h.score * 10)), K: hs.map((h) => h.kills),
    L: hs.slice(0, H).map((h) => h.life), A: hs.map((h) => (h.alive ? 1 : 0)), PR: hs.map((h) => (world.T < h.prot ? 1 : 0)), g, rs, k,
    cfg: (net.seq % 8 === 1 || force) ? cfg : undefined, res: net.ended ? net.results : undefined,
  });
}
function onFast(pid, d) {
  if (d.t === 'set') {
    const ls = document.getElementById('lobby-set');
    if (ls && room && !room.isHost && !net && !$('ov-online').hidden && d.set) renderSettings(ls, Object.assign({}, d.set), { online: true, ro: true });
    return;
  }
  if (!net || !world) return;
  const t = nowMs();
  if (d.t === 'p') {
    if (d.r !== net.round) return;
    net.peers.set(pid, t);
    const i = d.i, h = world.holes[i];
    if (!h || i === myIdx || !cfg.humans[i] || cfg.humans[i].pid !== pid) return;
    setRemote(i, d.x, d.z, d.vx || 0, d.vz || 0, t);
    h.boosting = !!d.b;
    if (net.isHost) {
      if (d.l > h.life) {
        h.life = d.l;
        if (!h.alive) { h.alive = true; h.mass = 0; h.prot = world.T + PROTECT; }
        h.x = d.x; h.z = d.z;
      }
      if (!h.alive || d.l !== h.life || state !== 'play') return;
      if (d.c) for (const g of d.c) {
        if (g < 0 || g >= world.N) continue;
        if (world.eaten[g] === 0) world.grant(g, i);
        else {
          const o = world.owner[g];
          const rt = net.resent.get(g) || 0;
          if (o >= 0 && t - rt > 600) { net.resent.set(g, t); net.grants.set(g, [o, 0]); }
        }
      }
    } else if (d.l > h.life) {
      h.life = d.l; h.alive = !!d.a; h.x = d.x; h.z = d.z;
    }
    return;
  }
  if (d.t === 'h') onHostMsg(pid, d, t);
}
function setRemote(i, x, z, vx, vz, t) {
  let R = net.remote.get(i);
  if (!R) { R = { tx: x, tz: z, vx, vz, t }; net.remote.set(i, R); const h = world.holes[i]; h.x = x; h.z = z; return; }
  R.tx = x; R.tz = z; R.vx = vx; R.vz = vz; R.t = t;
}
function netInterp(dt) {
  const t = nowMs();
  for (const [i, R] of net.remote) {
    const h = world.holes[i];
    if (!h || h.local || (world.auth && h.kind === 'bot')) continue;
    const age = Math.min(0.35, (t - R.t) / 1000);
    const px = R.tx + R.vx * age, pz = R.tz + R.vz * age;
    const dx = px - h.x, dz = pz - h.z;
    if (dx * dx + dz * dz > 900) { h.x = px; h.z = pz; } else { const k = Math.min(1, dt * 12); h.x += dx * k; h.z += dz * k; }
    h.vx = R.vx; h.vz = R.vz;
  }
}
function onHostMsg(pid, d, t) {
  if (d.E < net.epoch) return;
  if (d.E > net.epoch || pid !== net.hostPid) {
    if (net.isHost && pid !== room.me) { if (d.E > net.epoch) demote(); else return; }
    net.epoch = d.E; net.hostPid = pid; net.lastQ = 0;
  }
  if (net.isHost) return;
  if (d.q <= net.lastQ) return;
  net.lastQ = d.q;
  net.lastHostMsg = t;
  if (d.r !== net.round) { if (d.r > net.round && d.cfg) startOnlineRound(d.cfg); return; }
  if (state === 'loading' || !world) return;
  // idő
  const target = d.T + 0.06;
  const diff = target - world.T;
  if (Math.abs(diff) > 1) world.T = target; else world.T += diff * 0.15;
  const H = cfg.humans.length, hs = world.holes;
  // evések és visszanövések (a házigazda dönt)
  if (!net.chT) net.chT = new Float32Array(world.N);
  if (d.g) for (let k = 0; k < d.g.length; k += 2) { const gid = d.g[k]; if (gid >= 0 && gid < world.N) { world.applyGrant(gid, d.g[k + 1], myIdx); net.chT[gid] = d.T; } }
  if (d.rs) for (const gid of d.rs) { if (gid >= 0 && gid < world.N && world.eaten[gid] === 1) { world.regrow(gid); net.chT[gid] = d.T; } }
  // gépek
  if (d.B) for (let k = H, o = 0; k < hs.length && o < d.B.length; k++, o += 5) {
    const h = hs[k];
    setRemote(k, d.B[o] / 10, d.B[o + 1] / 10, d.B[o + 2] / 10, d.B[o + 3] / 10, t);
    h.boosting = !!(d.B[o + 4] & 2);
  }
  hs.forEach((h, i) => {
    if (d.M) h.mass = d.M[i] / 10;
    if (d.S) h.score = d.S[i] / 10;
    if (d.K) h.kills = d.K[i];
    if (d.PR) h.prot = d.PR[i] ? world.T + 0.3 : 0;
    if (h !== me && d.A) {
      const a = !!d.A[i];
      if (i < H && d.L && h.life > d.L[i]) { /* a játékos már újraéledt, a házigazda még nem tudja */ }
      else { if (a && !h.alive) { const R = net.remote.get(i); if (R) { h.x = R.tx; h.z = R.tz; } } h.alive = a; }
    }
  });
  // elnyelt lyukak
  if (d.k) for (let k = 0; k < d.k.length; k += 3) {
    const v = d.k[k], e = d.k[k + 1], vl = d.k[k + 2], key = v + ':' + vl;
    if (net.seenKill.has(key)) continue;
    net.seenKill.add(key);
    if (v === myIdx) {
      if (me && me.alive && vl === me.life) { me.alive = false; world.pending.clear(); me.outAt = world.T; handleKill(v, e); }
    } else handleKill(v, e);
  }
  if (d.ph === 'end' && d.res && state === 'play') showEnd(d.res);
}
function electHost(t) {
  const cands = [room.me];
  for (const [p, at] of net.peers) if (t - at < 3500 && p !== net.hostPid && cfg.humans.some((h) => h.pid === p)) cands.push(p);
  cands.sort();
  if (cands[0] === room.me) becomeHost();
  else net.lastHostMsg = t - 3000;
}
function becomeHost() {
  net.isHost = true; net.epoch = Date.now(); net.hostPid = room.me;
  world.auth = true;
  for (const [g, p] of world.pending) {
    if (world.eaten[g] === 2) { world.eaten[g] = 1; world.owner[g] = myIdx; world.noteEaten(g); me.mass += p; me.score += p; net.grants.set(g, [myIdx, 0]); }
  }
  world.pending.clear();
  const H = cfg.humans.length;
  for (let k = H; k < world.holes.length; k++) { const h = world.holes[k]; h.ai = null; if (!h.alive) h.respawnAt = world.T + 1; }
  for (let k = 0; k < H; k++) { const h = world.holes[k]; if (!h.alive && k !== myIdx) h.respawnAt = Infinity; }
  switchRoom(true);
  toast('A házigazda kilépett – most te viszed a játékot.', 'good');
  room.setState(snapshot());
}
function demote() {
  net.isHost = false; world.auth = false;
  for (let k = cfg.humans.length; k < world.holes.length; k++) world.holes[k].ai = null;
  switchRoom(false);
}
function switchRoom(asHost) {
  const old = room;
  const players = old.players.map((p) => ({ pid: p.pid, name: p.name }));
  if (!players.some((p) => p.pid === old.me)) players.unshift({ pid: old.me, name: old.name });
  try { old._closed = true; clearInterval(old._timer); old.net.stop(); } catch (e) {}
  try {
    localStorage.setItem('online:' + NS + ':' + old.code, JSON.stringify({ pid: old.me, host: asHost, t: Date.now(), started: asHost ? true : undefined, cfg: asHost ? cfg : undefined, players: asHost ? players : undefined }));
  } catch (e) {}
  const r = new Online.Room({ ns: NS, host: asHost, code: old.code, name: old.name, max: 8 });
  if (asHost) { r.started = true; r.cfg = cfg; }
  room = r;
  registerRoom(r);
  $('code-chip').hidden = false;
}
// a házigazda újratöltés után: ha közben más vette át, vendégként jön vissza
function resumeHost() {
  state = 'loading';
  show(null); $('loading').hidden = false; $('loading-txt').textContent = 'Visszatérés a szobába…';
  let other = null;
  const r = room;
  r.on('fast', (pid, d) => { if (d && d.t === 'h' && pid !== r.me) other = pid; });
  setTimeout(() => {
    if (r !== room) return;
    $('loading-txt').textContent = 'A város épül…';
    if (other) {
      // vendégként folytatjuk
      $('loading').hidden = true; state = 'menu';
      net = null;
      switchRoom(false);
      show('ov-online'); $('online-box').innerHTML = '<div class="onl"><h2>Visszacsatlakozás…</h2><p class="sub">Közben más vitte tovább a játékot.</p></div>';
      return;
    }
    const sv = load('snap:' + r.code, null);
    const c = (sv && sv.s && sv.s.cfg) || r.cfg;
    if (!c || !c.round) { $('loading').hidden = true; state = 'menu'; showLobby(); return; }
    net = newNet(c);
    net.isHost = true;
    buildGame(c, r.me, () => {
      if (sv && sv.s && sv.s.r === c.round) {
        const st = sv.s;
        const bits = unbits(st.eat, world.N);
        for (let g = 0; g < world.N; g++) if (bits[g]) world.grant(g, -1);
        world.holes.forEach((h, i) => { h.mass = st.M[i] / 10; h.score = st.S[i] / 10; h.kills = (st.K || [])[i] || 0; });
        const H = c.humans.length;
        (sv.bots || []).forEach((b, k) => { const h = world.holes[H + k]; if (h) { h.x = b[0]; h.z = b[1]; h.alive = !!b[4]; if (!h.alive) h.respawnAt = 0; } });
        world.T = st.T;
        if (me) { me.life = (st.L[myIdx] || 0) + 1; me.mass = st.M[myIdx] / 10; }
        for (let i = 0; i < H; i++) if (i !== myIdx) world.holes[i].life = st.L[i] || 0;
      }
      room.setState(snapshot());
    });
  }, 3200);
}
function openShare() {
  if (!room) return;
  const url = room.link();
  $('share-code').textContent = room.code;
  $('share-url').textContent = url;
  try { const q = qrcode(0, 'M'); q.addData(url); q.make(); $('share-qr').innerHTML = q.createSvgTag({ cellSize: 4, margin: 0, scalable: true }); } catch (e) { $('share-qr').innerHTML = ''; }
  show('ov-share');
}
$('code-chip').addEventListener('click', openShare);

// ================= Indulás =================
showMenu();
if (Online.urlCode()) openOnline();

// ================= Teszt-horog =================
window.__vf = {
  get state() { return state; }, get world() { return world; }, get view() { return view; }, get cfg() { return cfg; }, get me() { return me; },
  get net() { return net; }, get room() { return room; }, get perf() { return Object.assign({ dpr, buildMs }, perf); }, settings,
  startSolo: (o) => startSolo(o),
  setInput(dx, dz, mag) { testInput.on = true; const l = Math.hypot(dx, dz) || 1; testInput.dx = dx / l; testInput.dz = dz / l; testInput.mag = mag === undefined ? 1 : mag; },
  clearInput() { testInput.on = false; },
  boost: () => doBoost(), pause: () => openPause(), resume: () => closePause(), finish: () => finish(),
  lockDpr(v) { perf.lockDpr = true; dpr = v; resize(); },
  grow(m) { if (me) { me.mass += m; me.score += m; } },
  teleport(x, z) { if (me) { me.x = x; me.z = z; } },
  stats() {
    const info = view.renderer.info;
    return { calls: info.render.calls, tris: info.render.triangles, statics: city ? city.st.n : 0, movers: city ? city.mv.n : 0, verts: view.totalVerts, chunks: view.chunks ? view.chunks.length : 0, fallers: view.fallers ? view.fallers.length : 0, fps: perf.fps, frameMs: perf.frameMs, jsMs: perf.jsMs, dpr, buildMs };
  },
  speedFor,
};
