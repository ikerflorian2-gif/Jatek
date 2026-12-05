import { WORDS, CATS, PATTERN } from './words.js';
import { Net, newer } from './net.js';

/* ───────────── Alapok ───────────── */

const $app = document.getElementById('app');
const $modal = document.getElementById('modal-root');

const TEAM_PRESETS = [
  { name: 'Lila', color: '#7C3AED' },
  { name: 'Zöld', color: '#0E9F6E' },
  { name: 'Pink', color: '#DB2777' },
  { name: 'Türkiz', color: '#0891B2' },
  { name: 'Fekete', color: '#27272A' },
  { name: 'Barna', color: '#A16207' },
];
const LENGTHS = [
  { len: 35, label: 'Rövid' },
  { len: 47, label: 'Közepes' },
  { len: 59, label: 'Hosszú' },
];
const TIMERS = [45, 60, 90, 120];
const COLS = 6;
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

const DEVICE = (() => {
  let id = localStorage.getItem('tipi:device');
  if (!id) {
    id = Math.random().toString(36).slice(2, 10);
    localStorage.setItem('tipi:device', id);
  }
  return id;
})();

const ICON = {
  draw: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4L19 9a2.83 2.83 0 0 0-4-4L4 16v4Z"/><path d="m13.5 6.5 4 4"/></svg>',
  talk: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12Z"/><path d="M8.5 12h.01M12 12h.01M15.5 12h.01" stroke-width="2.6"/></svg>',
  mime: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 11V6a2 2 0 0 0-4 0v0M14 10V4a2 2 0 0 0-4 0v2M10 10.5V6a2 2 0 0 0-4 0v8"/><path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.9-6-2.4l-3.6-3.6a2 2 0 0 1 2.8-2.8L7 15"/></svg>',
  star: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="m12 2.5 2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5L2.5 9.4l6.6-.9z"/></svg>',
  flag: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 22V4m0 0s1.5-1 4-1 4.5 2 7 2 4-1 4-1v11s-1.5 1-4 1-4.5-2-7-2-4 1-4 1"/></svg>',
  menu: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="3.2"/></svg>',
  back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg>',
  close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  swap: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 2l4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14M7 22l-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/></svg>',
  eye: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>',
  share: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7M16 6l-4-4-4 4M12 2v13"/></svg>',
  undo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>',
};

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rand = (n) => Math.floor(Math.random() * n);
const clone = (o) => JSON.parse(JSON.stringify(o));

/* ───────────── Állapot ───────────── */

const S = {
  screen: 'home',
  setup: null,
  code: null,
  game: null,
  net: null,
  netStatus: { online: 0, total: 0 },
  joinError: '',
  searching: false,
  revealed: {},
  beeped: null,
  lastSeenResult: null,
  scrolledFor: null,
};

const storeKey = (code) => 'tipi:g:' + code;
function saveLocal(g) {
  try {
    localStorage.setItem(storeKey(g.code), JSON.stringify(g));
    localStorage.setItem('tipi:last', g.code);
  } catch {}
}
function loadLocal(code) {
  try { return JSON.parse(localStorage.getItem(storeKey(code))); } catch { return null; }
}

/* ───────────── Játékszabályok / segédek ───────────── */

const fieldCat = (i, len) => (i <= 0 || i >= len ? null : PATTERN[(i - 1) % 6]);
const fieldRow = (i, len) => (i <= 0 || i >= len ? null : (i - 1) % 6);
const isStar = (i, len) => i > 0 && i < len && i % 7 === 0;

function makeCode() {
  let c = '';
  for (let i = 0; i < 5; i++) c += CODE_CHARS[rand(CODE_CHARS.length)];
  return c;
}

function makeRows(g) {
  const used = new Set(g.used || []);
  const rows = PATTERN.map((cat) => {
    const pts = 3 + rand(4);
    const pool = WORDS[cat][pts];
    let free = pool.map((_, i) => i).filter((i) => !used.has(`${cat}${pts}:${i}`));
    if (!free.length) {
      // elfogyott ez a csomag — újrakeverjük
      for (let i = 0; i < pool.length; i++) used.delete(`${cat}${pts}:${i}`);
      free = pool.map((_, i) => i);
    }
    const i = free[rand(free.length)];
    used.add(`${cat}${pts}:${i}`);
    return { cat, pts, w: pool[i] };
  });
  g.used = [...used];
  return rows;
}

function newGame(setup) {
  const code = makeCode();
  return {
    v: 1, ts: Date.now(), by: DEVICE,
    code,
    settings: { len: setup.len, timer: setup.timer, teams: setup.teams.map((t) => ({ name: t.name.trim() || 'Csapat', color: t.color })) },
    pos: setup.teams.map(() => 0),
    turn: 0,
    round: 1,
    phase: 'ready',
    card: null,
    timerStart: null,
    last: null,
    winner: null,
    used: [],
    prev: null,
  };
}

/* ───────────── Akciók ───────────── */

function commit(g) {
  g.v = (S.game?.v || 0) + 1;
  g.ts = Date.now();
  g.by = DEVICE;
  S.game = g;
  saveLocal(g);
  S.net?.publish(g);
  render();
}

function act(fn) {
  if (!S.game) return;
  const g = clone(S.game);
  if (fn(g) === false) return;
  commit(g);
}

const actions = {
  draw() {
    act((g) => {
      if (g.phase !== 'ready') return false;
      const p = g.pos[g.turn];
      g.card = { id: Math.random().toString(36).slice(2, 8), rows: makeRows(g), row: fieldRow(p, g.settings.len), drawnBy: DEVICE, swaps: 1 };
      g.phase = 'card';
    });
  },
  swap() {
    act((g) => {
      if (g.phase !== 'card' || !g.card || g.card.swaps < 1) return false;
      g.card.rows = makeRows(g);
      g.card.swaps -= 1;
      g.card.id = Math.random().toString(36).slice(2, 8);
    });
  },
  pickRow(el) {
    const i = +el.dataset.i;
    act((g) => {
      if (g.phase !== 'card' || g.pos[g.turn] !== 0) return false;
      g.card.row = i;
    });
  },
  cancelCard() {
    act((g) => {
      if (g.phase !== 'card') return false;
      g.phase = 'ready';
      g.card = null;
    });
  },
  startTimer() {
    unlockAudio();
    act((g) => {
      if (g.phase !== 'card' || g.card.row == null) return false;
      g.phase = 'timing';
      g.timerStart = Date.now();
    });
  },
  result(el) {
    const who = el.dataset.team === '' ? null : +el.dataset.team;
    act((g) => {
      if (g.phase !== 'timing' && g.phase !== 'card') return false;
      if (!g.card || g.card.row == null) return false;
      const snap = clone(g);
      snap.prev = null;
      g.prev = snap;
      const row = g.card.rows[g.card.row];
      const len = g.settings.len;
      if (who != null) {
        const from = g.pos[who];
        g.pos[who] = Math.min(len, from + row.pts);
        g.last = { id: g.card.id, team: who, active: g.turn, pts: row.pts, ok: true, from, to: g.pos[who], w: row.w };
        if (g.pos[who] >= len) {
          g.winner = who;
          g.phase = 'over';
          g.card = null;
          g.timerStart = null;
          return;
        }
      } else {
        g.last = { id: g.card.id, team: g.turn, active: g.turn, pts: 0, ok: false, w: row.w };
      }
      g.turn = (g.turn + 1) % g.settings.teams.length;
      if (g.turn === 0) g.round += 1;
      g.phase = 'ready';
      g.card = null;
      g.timerStart = null;
    });
  },
  undo() {
    closeModal();
    act((g) => {
      if (!g.prev) return false;
      const p = g.prev;
      Object.keys(g).forEach((k) => delete g[k]);
      Object.assign(g, p, { prev: null });
    });
  },
  rematch() {
    closeModal();
    if (!confirm('Új parti ugyanezekkel a csapatokkal?')) return;
    act((g) => {
      g.pos = g.settings.teams.map(() => 0);
      g.turn = 0; g.round = 1; g.phase = 'ready'; g.card = null; g.timerStart = null;
      g.last = null; g.winner = null; g.prev = null;
    });
  },
  reveal() {
    if (!S.game?.card) return;
    if (!confirm('Biztosan megnézed a kártyát ezen a telefonon?')) return;
    S.revealed[S.game.card.id] = true;
    render();
  },
  hideCard() {
    if (S.game?.card) S.revealed[S.game.card.id] = 'hidden';
    render();
  },
  showMyCard() {
    if (S.game?.card) delete S.revealed[S.game.card.id];
    render();
  },

  // navigáció
  goHome() { leaveGame(); S.screen = 'home'; render(); },
  goSetup() {
    S.setup = S.setup || { teams: TEAM_PRESETS.slice(0, 2).map((t) => ({ name: t.name, color: t.color })), len: 47, timer: 60 };
    S.screen = 'setup'; render();
  },
  goJoin() { S.joinError = ''; S.screen = 'join'; render(); setTimeout(() => document.getElementById('join-code')?.focus(), 50); },
  goRules() { S.screen = 'rules'; render(); },
  continueLast() { const c = localStorage.getItem('tipi:last'); if (c) enterGame(c); },
  teamPlus() { const t = S.setup.teams; if (t.length < 6) { const p = TEAM_PRESETS.find((x) => !t.some((y) => y.color === x.color)); t.push({ name: p.name, color: p.color }); render(); } },
  teamMinus() { if (S.setup.teams.length > 2) { S.setup.teams.pop(); render(); } },
  setLen(el) { S.setup.len = +el.dataset.v; render(); },
  setTimer(el) { S.setup.timer = +el.dataset.v; render(); },
  create() {
    unlockAudio();
    const g = newGame(S.setup);
    saveLocal(g);
    enterGame(g.code, g);
    setTimeout(openShare, 250);
  },
  join() {
    unlockAudio();
    const inp = document.getElementById('join-code');
    const code = (inp?.value || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (code.length !== 5) { S.joinError = 'A kód 5 karakterből áll.'; render(); return; }
    enterGame(code);
  },
  retryJoin() { if (S.code) enterGame(S.code); },

  // modálok
  openMenu() { openMenu(); },
  openShare() { openShare(); },
  closeModal() { closeModal(); },
  copyLink() {
    const url = joinUrl(S.code);
    const done = () => { const b = document.querySelector('[data-action="copyLink"]'); if (b) b.textContent = 'Másolva ✓'; };
    if (navigator.share) navigator.share({ title: 'Think it · Play it', text: `Csatlakozz a játékhoz! Kód: ${S.code}`, url }).catch(() => {});
    else navigator.clipboard?.writeText(url).then(done, done);
  },
  rulesFromMenu() { closeModal(); openRules(); },
  leave() { closeModal(); actions.goHome(); },
};

/* ───────────── Játékba lépés / hálózat ───────────── */

function joinUrl(code) {
  const u = new URL(location.href);
  u.search = '';
  u.hash = '';
  const b = new URLSearchParams(location.search).getAll('broker');
  b.forEach((x) => u.searchParams.append('broker', x));
  u.searchParams.set('g', code);
  return u.toString();
}

function enterGame(code, initial) {
  leaveGame();
  S.code = code;
  S.game = initial || loadLocal(code);
  S.searching = !S.game;
  S.joinError = '';
  S.screen = 'game';
  S.scrolledFor = null;
  history.replaceState(null, '', joinUrl(code));
  S.net = new Net(code, {
    getLocal: () => S.game,
    onState: (s) => {
      if (s.code && s.code !== S.code) return;
      if (!newer(s, S.game)) return;
      S.game = s;
      S.searching = false;
      saveLocal(s);
      render();
    },
    onStatus: (st) => { S.netStatus = st; updateStatusDot(); },
  });
  S.net.start();
  requestWakeLock();
  render();
  if (S.searching) {
    setTimeout(() => {
      if (S.code === code && !S.game) {
        S.searching = false;
        render();
      }
    }, 8000);
  }
}

function leaveGame() {
  S.net?.stop();
  S.net = null;
  S.game = null;
  S.code = null;
  S.netStatus = { online: 0, total: 0 };
  closeModal();
  if (location.search.includes('g=')) {
    const u = new URL(location.href);
    u.searchParams.delete('g');
    history.replaceState(null, '', u.toString());
  }
}

let wakeLock = null;
async function requestWakeLock() {
  try {
    if ('wakeLock' in navigator && document.visibilityState === 'visible' && S.screen === 'game') {
      wakeLock = await navigator.wakeLock.request('screen');
    }
  } catch {}
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') requestWakeLock(); });

/* ───────────── Hang ───────────── */

let audio = null;
function unlockAudio() {
  try {
    if (!audio) audio = new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state === 'suspended') audio.resume();
  } catch {}
}
function beep(freq = 880, dur = 0.12, vol = 0.15) {
  if (!audio) return;
  try {
    const o = audio.createOscillator();
    const g = audio.createGain();
    o.type = 'sine';
    o.frequency.value = freq;
    g.gain.setValueAtTime(vol, audio.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + dur);
    o.connect(g).connect(audio.destination);
    o.start();
    o.stop(audio.currentTime + dur + 0.02);
  } catch {}
}
function timeUpAlarm() {
  beep(660, 0.18, 0.25);
  setTimeout(() => beep(660, 0.18, 0.25), 220);
  setTimeout(() => beep(440, 0.45, 0.25), 440);
  navigator.vibrate?.([200, 100, 200, 100, 400]);
}

/* ───────────── Render ───────────── */

function render() {
  const fn = { home: viewHome, setup: viewSetup, join: viewJoin, rules: viewRules, game: viewGame }[S.screen];
  $app.innerHTML = fn();
  $app.dataset.screen = S.screen;
  afterRender();
}

function afterRender() {
  if (S.screen === 'setup') {
    document.querySelectorAll('[data-team-name]').forEach((inp) => {
      inp.addEventListener('input', () => { S.setup.teams[+inp.dataset.teamName].name = inp.value; });
    });
  }
  if (S.screen === 'join') {
    const inp = document.getElementById('join-code');
    inp?.addEventListener('input', () => { inp.value = inp.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5); });
    inp?.addEventListener('keydown', (e) => { if (e.key === 'Enter') actions.join(); });
  }
  if (S.screen === 'game' && S.game) {
    const g = S.game;
    // aktív bábu látótérbe görgetése
    const key = `${g.turn}:${g.pos.join(',')}`;
    if (S.scrolledFor !== key) {
      S.scrolledFor = key;
      const tile = document.querySelector('.tile.is-active');
      tile?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
    if (g.last && S.lastSeenResult !== g.last.id) {
      if (S.lastSeenResult !== null && g.last.ok) navigator.vibrate?.(60);
      S.lastSeenResult = g.last.id;
    }
  }
  tick();
}

function viewHome() {
  const last = localStorage.getItem('tipi:last');
  const lastGame = last && loadLocal(last);
  const canContinue = lastGame && lastGame.phase !== 'over';
  return `
  <main class="home">
    <div class="home-hero">
      <div class="logo-mark">
        <span class="lm lm-draw">${ICON.draw}</span>
        <span class="lm lm-talk">${ICON.talk}</span>
        <span class="lm lm-mime">${ICON.mime}</span>
      </div>
      <h1 class="logo">Think it<span class="dot">·</span>Play it</h1>
      <p class="tagline">Rajzold le. Mondd el. Mutasd meg.</p>
    </div>
    <div class="home-actions">
      <button class="btn btn-primary btn-xl" data-action="goSetup">Új játék</button>
      <button class="btn btn-secondary btn-xl" data-action="goJoin">Csatlakozás</button>
      ${canContinue ? `<button class="btn btn-ghost" data-action="continueLast">Folytatás · <b>${esc(last)}</b></button>` : ''}
      <button class="btn btn-link" data-action="goRules">Játékszabály</button>
    </div>
  </main>`;
}

function topbar(title, extra = '') {
  return `<header class="topbar">
    <button class="icon-btn" data-action="goHome" aria-label="Vissza">${ICON.back}</button>
    <div class="topbar-title">${title}</div>
    ${extra || '<span class="icon-btn-placeholder"></span>'}
  </header>`;
}

function viewSetup() {
  const s = S.setup;
  return `
  ${topbar('Új játék')}
  <main class="page">
    <section class="field">
      <div class="field-head">
        <label>Csapatok</label>
        <div class="stepper">
          <button class="step" data-action="teamMinus" ${s.teams.length <= 2 ? 'disabled' : ''}>−</button>
          <span>${s.teams.length}</span>
          <button class="step" data-action="teamPlus" ${s.teams.length >= 6 ? 'disabled' : ''}>+</button>
        </div>
      </div>
      <div class="team-inputs">
        ${s.teams.map((t, i) => `
          <div class="team-input" style="--c:${t.color}">
            <span class="swatch"></span>
            <input data-team-name="${i}" value="${esc(t.name)}" maxlength="16" autocomplete="off" aria-label="${i + 1}. csapat neve">
          </div>`).join('')}
      </div>
    </section>
    <section class="field">
      <label>Tábla hossza</label>
      <div class="segmented">
        ${LENGTHS.map((l) => `<button class="${s.len === l.len ? 'on' : ''}" data-action="setLen" data-v="${l.len}">${l.label}<small>${l.len + 1} mező</small></button>`).join('')}
      </div>
    </section>
    <section class="field">
      <label>Idő körönként</label>
      <div class="segmented">
        ${TIMERS.map((t) => `<button class="${s.timer === t ? 'on' : ''}" data-action="setTimer" data-v="${t}">${t}<small>mp</small></button>`).join('')}
      </div>
    </section>
    <div class="page-foot">
      <button class="btn btn-primary btn-xl" data-action="create">Játék indítása</button>
    </div>
  </main>`;
}

function viewJoin() {
  return `
  ${topbar('Csatlakozás')}
  <main class="page page-center">
    <p class="muted center">Írd be a játék 5 karakteres kódját, amit a játékot indító telefonon látsz.</p>
    <input id="join-code" class="code-input" inputmode="text" autocapitalize="characters" autocomplete="off" spellcheck="false" placeholder="ABCDE" maxlength="5" value="${esc(S.code || '')}">
    ${S.joinError ? `<p class="error">${esc(S.joinError)}</p>` : ''}
    <button class="btn btn-primary btn-xl" data-action="join">Csatlakozás</button>
  </main>`;
}

function rulesHtml() {
  return `
    <ol class="rules">
      <li><b>Csapatok.</b> 2–6 csapat játszik, mindenki a <b>START</b> mezőről indul. A csapatok felváltva jönnek.</li>
      <li><b>Kártyahúzás.</b> A soron lévő csapatból valaki húz egy kártyát. A kártyán 6 feladat van, mindig ebben a sorrendben: <span class="chip c-draw">Rajz</span> <span class="chip c-talk">Beszéd</span> <span class="chip c-mime">Mutogatás</span> <span class="chip c-talk">Beszéd</span> <span class="chip c-mime">Mutogatás</span> <span class="chip c-draw">Rajz</span></li>
      <li><b>Melyik sor?</b> Azt a sort kell eljátszani, amelyik mezőn a csapat bábuja áll — a tábla mezői ugyanebben a 6-os ritmusban ismétlődnek. A START mezőről a csapat szabadon választ.</li>
      <li><b>Hogyan?</b><br><span class="chip c-draw">Rajz</span> papírra rajzolod — betű, szám, jel nélkül.<br><span class="chip c-talk">Beszéd</span> körülírod — a szót és a szótövét nem mondhatod ki.<br><span class="chip c-mime">Mutogatás</span> hang nélkül, csak mozdulatokkal.</li>
      <li><b>Idő.</b> Az időzítő indítása után a csapatod tippel. Ha kitalálják, annyi mezőt léptek, amennyi pont a soron áll (<b>3–6</b>, a nehézségtől függően).</li>
      <li><b>${ICON.star.replace('<svg', '<svg class="inline-star"')} Mindenki játszik.</b> Csillagos mezőn minden csapat tippelhet — aki először kitalálja, az a csapat lép.</li>
      <li><b>Csere.</b> Körönként egyszer cserélhetsz kártyát.</li>
      <li><b>Győzelem.</b> Aki elsőként beér a <b>CÉL</b>-ba, nyer.</li>
    </ol>
    <p class="muted small">Több telefon: az egyik indítja a játékot, a többiek a kóddal csatlakoznak. A kártyát csak az látja, aki húzta.</p>`;
}

function viewRules() {
  return `${topbar('Játékszabály')}<main class="page">${rulesHtml()}</main>`;
}

/* ───── Játék képernyő ───── */

function viewGame() {
  const g = S.game;
  if (!g) {
    return `${topbar('Csatlakozás')}
      <main class="page page-center">
        ${S.searching
          ? `<div class="spinner"></div><p class="muted center">Játék keresése: <b>${esc(S.code)}</b>…</p>`
          : `<p class="center big">Nem található ilyen kódú játék.</p>
             <p class="muted center">Ellenőrizd a kódot, vagy hogy az indító telefon online-e.</p>
             <button class="btn btn-primary" data-action="retryJoin">Újrapróbálom</button>
             <button class="btn btn-ghost" data-action="goJoin">Másik kód</button>`}
      </main>`;
  }
  const t = g.settings.teams;
  return `
  <div class="game">
    <header class="topbar game-top">
      <button class="icon-btn" data-action="goHome" aria-label="Főmenü">${ICON.back}</button>
      <button class="code-chip" data-action="openShare"><span id="net-dot" class="net-dot ${netClass()}"></span>${esc(g.code)}</button>
      <button class="icon-btn" data-action="openMenu" aria-label="Menü">${ICON.menu}</button>
    </header>
    <div class="scores">
      ${t.map((tm, i) => `
        <div class="score ${i === g.turn && g.phase !== 'over' ? 'on' : ''}" style="--c:${tm.color}">
          <span class="pawn-dot"></span>
          <span class="score-name">${esc(tm.name)}</span>
          <span class="score-pos">${g.pos[i]}</span>
        </div>`).join('')}
    </div>
    <div class="board-wrap">${viewBoard(g)}</div>
    ${viewPanel(g)}
  </div>
  ${g.phase === 'card' && canSeeCard(g) ? viewCardSheet(g) : ''}
  ${g.phase === 'timing' && g.card ? viewPeekLayer(g) : ''}
  ${g.phase === 'over' ? viewWinner(g) : ''}`;
}

function netClass() {
  const st = S.netStatus;
  if (!st.total) return 'off';
  return st.online ? 'on' : 'wait';
}
function updateStatusDot() {
  const d = document.getElementById('net-dot');
  if (d) d.className = 'net-dot ' + netClass();
  const m = document.getElementById('net-text');
  if (m) m.textContent = netText();
}
function netText() {
  const st = S.netStatus;
  if (!st.total) return 'Offline mód — csak ezen a telefonon';
  return st.online ? 'Online · a telefonok szinkronban vannak' : 'Kapcsolódás…';
}

function viewBoard(g) {
  const len = g.settings.len;
  const cells = len + 1;
  const rows = Math.ceil(cells / COLS);
  const posOf = (i) => {
    const r = Math.floor(i / COLS);
    const c = r % 2 === 0 ? i % COLS : COLS - 1 - (i % COLS);
    return { r, c };
  };
  const pts = [];
  for (let i = 0; i < cells; i++) {
    const { r, c } = posOf(i);
    pts.push(`${c + 0.5},${r + 0.5}`);
  }
  const activePos = g.phase !== 'over' ? g.pos[g.turn] : -1;
  const tiles = [];
  for (let i = 0; i < cells; i++) {
    const { r, c } = posOf(i);
    const cat = fieldCat(i, len);
    const star = isStar(i, len);
    const here = g.settings.teams.map((tm, ti) => ({ tm, ti })).filter(({ ti }) => g.pos[ti] === i);
    const cls = ['tile', cat ? 'c-' + cat : i === 0 ? 'is-start' : 'is-finish'];
    if (i === activePos) cls.push('is-active');
    const inner = i === 0
      ? '<span class="tile-label">START</span>'
      : i === len
        ? `<span class="tile-ico">${ICON.flag}</span><span class="tile-label">CÉL</span>`
        : `<span class="tile-num">${i}</span><span class="tile-ico">${ICON[cat]}</span>${star ? `<span class="tile-star">${ICON.star}</span>` : ''}`;
    const pawns = here.length
      ? `<span class="pawns">${here.map(({ tm, ti }) => `<span class="pawn ${ti === g.turn && g.phase !== 'over' ? 'pawn-turn' : ''} ${g.last && g.last.ok && g.last.team === ti && g.last.to === i ? 'pawn-moved' : ''}" style="--c:${tm.color}"></span>`).join('')}</span>`
      : '';
    tiles.push(`<div class="${cls.join(' ')}" style="left:${(c / COLS) * 100}%;top:${(r / rows) * 100}%;width:${100 / COLS}%;height:${100 / rows}%"><div class="tile-in">${inner}${pawns}</div></div>`);
  }
  return `<div class="board" style="aspect-ratio:${COLS}/${rows}">
    <svg class="board-path" viewBox="0 0 ${COLS} ${rows}" preserveAspectRatio="none"><polyline points="${pts.join(' ')}" vector-effect="non-scaling-stroke"/></svg>
    ${tiles.join('')}
  </div>`;
}

function canSeeCard(g) {
  if (!g.card) return false;
  const r = S.revealed[g.card.id];
  if (r === 'hidden') return false;
  return g.card.drawnBy === DEVICE || r === true;
}

function catBadge(cat) {
  return `<span class="cat-badge c-${cat}">${ICON[cat]}${CATS[cat].label}</span>`;
}

function viewPanel(g) {
  const tm = g.settings.teams[g.turn];
  const len = g.settings.len;
  const p = g.pos[g.turn];
  const cat = fieldCat(p, len);
  const star = isStar(p, len);
  const teamTag = `<span class="team-tag" style="--c:${tm.color}"><span class="pawn-dot"></span>${esc(tm.name)}</span>`;

  if (g.phase === 'ready') {
    const last = g.last;
    const lastLine = last
      ? last.ok
        ? `<div class="last ok"><span class="pawn-dot" style="--c:${g.settings.teams[last.team].color}"></span><b>${esc(g.settings.teams[last.team].name)}</b> kitalálta: „${esc(last.w)}” · <b>+${last.pts}</b></div>`
        : `<div class="last"><span class="pawn-dot" style="--c:${g.settings.teams[last.team].color}"></span><b>${esc(g.settings.teams[last.team].name)}</b> nem találta ki: „${esc(last.w)}”</div>`
      : '';
    return `<section class="panel">
      ${lastLine}
      <div class="panel-row">
        <div>
          <div class="eyebrow">${g.round}. kör · Következik</div>
          ${teamTag}
        </div>
        <div class="panel-cat">${cat ? catBadge(cat) : '<span class="cat-badge c-free">Szabad választás</span>'}${star ? `<span class="star-badge">${ICON.star}Mindenki játszik</span>` : ''}</div>
      </div>
      <button class="btn btn-primary btn-xl" data-action="draw">Kártyahúzás</button>
    </section>`;
  }

  if (g.phase === 'card') {
    const mine = g.card.drawnBy === DEVICE;
    const seen = canSeeCard(g);
    return `<section class="panel">
      <div class="panel-row">
        <div><div class="eyebrow">Kártya húzva</div>${teamTag}</div>
        <div class="panel-cat">${g.card.row != null ? catBadge(g.card.rows[g.card.row].cat) : ''}</div>
      </div>
      <div class="waiting">
        <div class="card-back">${ICON.eye}</div>
        <div>${mine ? 'Elrejtetted a kártyát.' : 'Egy másik telefon húzta a kártyát. Várjuk az indítást…'}</div>
      </div>
      <div class="btn-row">
        ${mine && !seen ? '<button class="btn btn-secondary" data-action="showMyCard">Kártya mutatása</button>' : ''}
        ${!mine ? '<button class="btn btn-ghost" data-action="reveal">Megnézem itt</button>' : ''}
        ${g.card.row != null ? `<button class="btn btn-primary" data-action="startTimer">Idő indítása</button>` : ''}
      </div>
    </section>`;
  }

  if (g.phase === 'timing') {
    const row = g.card.rows[g.card.row];
    const mine = g.card.drawnBy === DEVICE || S.revealed[g.card.id] === true;
    const resultBtns = star
      ? `<div class="eyebrow center">Ki találta ki?</div>
         <div class="team-grid">
           ${g.settings.teams.map((t, i) => `<button class="btn team-btn" style="--c:${t.color}" data-action="result" data-team="${i}"><span class="pawn-dot"></span>${esc(t.name)}</button>`).join('')}
           <button class="btn btn-ghost team-btn" data-action="result" data-team="">Senki</button>
         </div>`
      : `<div class="btn-row">
           <button class="btn btn-fail" data-action="result" data-team="">Nem sikerült</button>
           <button class="btn btn-ok" data-action="result" data-team="${g.turn}">${ICON.check}Sikerült</button>
         </div>`;
    return `<section class="panel panel-timing">
      <div class="timing-head">
        <div>
          <div class="eyebrow">${star ? 'Mindenki játszik' : 'Játszik'}</div>
          ${teamTag}
          <div class="timing-meta">${catBadge(row.cat)}<span class="pts-badge">${row.pts} pont</span></div>
        </div>
        <div class="timer" id="timer">
          <svg viewBox="0 0 100 100"><circle class="timer-track" cx="50" cy="50" r="44"/><circle id="timer-ring" class="timer-ring" cx="50" cy="50" r="44" pathLength="100"/></svg>
          <span id="timer-num">${g.settings.timer}</span>
        </div>
      </div>
      ${mine ? `<button class="btn btn-peek" data-peek>${ICON.eye}Tartsd nyomva a kártyához</button>` : ''}
      ${resultBtns}
    </section>`;
  }

  return '<section class="panel"></section>';
}

function viewCard(g, { interactive }) {
  const c = g.card;
  const atStart = g.pos[g.turn] === 0;
  return `<div class="card">
    <div class="card-head">
      <span class="card-brand">Think it<span class="dot">·</span>Play it</span>
      ${atStart && interactive ? '<span class="card-hint">Válassz egy sort!</span>' : ''}
    </div>
    <div class="card-rows">
      ${c.rows.map((r, i) => {
        const on = c.row === i;
        const dim = c.row != null && !on;
        const tag = atStart && interactive ? `button data-action="pickRow" data-i="${i}"` : 'div';
        return `<${tag} class="card-row c-${r.cat} ${on ? 'on' : ''} ${dim ? 'dim' : ''}">
          <span class="cr-ico">${ICON[r.cat]}</span>
          <span class="cr-text"><small>${CATS[r.cat].label}</small><span class="cr-word">${esc(r.w)}</span></span>
          <span class="cr-pts">${r.pts}</span>
        </${atStart && interactive ? 'button' : 'div'}>`;
      }).join('')}
    </div>
  </div>`;
}

function viewCardSheet(g) {
  const mine = g.card.drawnBy === DEVICE;
  return `<div class="sheet-backdrop">
    <div class="sheet">
      ${viewCard(g, { interactive: true })}
      <div class="sheet-actions">
        <div class="btn-row">
          ${mine && g.card.swaps > 0 ? `<button class="btn btn-secondary" data-action="swap">${ICON.swap}Csere</button>` : ''}
          <button class="btn btn-secondary" data-action="hideCard">${ICON.eye}Elrejt</button>
        </div>
        <button class="btn btn-primary btn-xl" data-action="startTimer" ${g.card.row == null ? 'disabled' : ''}>Idő indítása · ${g.settings.timer} mp</button>
        ${mine ? '<button class="btn btn-link" data-action="cancelCard">Mégse, visszateszem</button>' : ''}
      </div>
    </div>
  </div>`;
}

function viewPeekLayer(g) {
  return `<div class="peek-layer" id="peek-layer"><div class="peek-inner">${viewCard(g, { interactive: false })}</div></div>`;
}

function viewWinner(g) {
  const w = g.settings.teams[g.winner];
  const order = g.settings.teams.map((t, i) => ({ t, i, p: g.pos[i] })).sort((a, b) => b.p - a.p);
  return `<div class="sheet-backdrop">
    <div class="sheet winner" style="--c:${w.color}">
      <div class="confetti">${Array.from({ length: 24 }, (_, i) => `<i style="--i:${i};--x:${rand(100)};--d:${(rand(20) / 10 + 2).toFixed(1)}s;--h:${['#4F6BFF', '#FFB020', '#FF5470', w.color][i % 4]}"></i>`).join('')}</div>
      <div class="trophy">${ICON.star}</div>
      <div class="eyebrow center">Győztes</div>
      <h2 class="winner-name">${esc(w.name)}</h2>
      <ol class="ranking">${order.map((o) => `<li style="--c:${o.t.color}"><span class="pawn-dot"></span>${esc(o.t.name)}<b>${o.p}</b></li>`).join('')}</ol>
      <button class="btn btn-primary btn-xl" data-action="rematch">Új parti</button>
      <button class="btn btn-link" data-action="goHome">Főmenü</button>
    </div>
  </div>`;
}

/* ───── Modálok ───── */

function openModal(html) {
  $modal.innerHTML = `<div class="modal-backdrop" data-action="closeModal"><div class="modal" data-stop>${html}</div></div>`;
}
function closeModal() { $modal.innerHTML = ''; }

function openShare() {
  if (!S.code) return;
  const url = joinUrl(S.code);
  let qr = '';
  try {
    const q = qrcode(0, 'M');
    q.addData(url);
    q.make();
    qr = q.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
  } catch {}
  openModal(`
    <button class="icon-btn modal-close" data-action="closeModal">${ICON.close}</button>
    <div class="eyebrow center">Játékkód</div>
    <div class="share-code">${esc(S.code)}</div>
    <div class="qr">${qr}</div>
    <p class="muted center small">A többiek a főoldalon a <b>Csatlakozás</b> gombbal és ezzel a kóddal, vagy a QR-kód beolvasásával léphetnek be.</p>
    <p class="muted center small" id="net-text">${netText()}</p>
    <button class="btn btn-secondary" data-action="copyLink">${ICON.share}Link megosztása</button>
  `);
}

function openMenu() {
  const g = S.game;
  openModal(`
    <button class="icon-btn modal-close" data-action="closeModal">${ICON.close}</button>
    <div class="menu-title">Menü</div>
    <div class="menu">
      <button class="menu-item" data-action="openShare">${ICON.share}Játékkód megosztása</button>
      ${g?.prev ? `<button class="menu-item" data-action="undo">${ICON.undo}Utolsó lépés visszavonása</button>` : ''}
      <button class="menu-item" data-action="rulesFromMenu">${ICON.talk}Játékszabály</button>
      <button class="menu-item" data-action="rematch">${ICON.flag}Új parti ugyanígy</button>
      <button class="menu-item danger" data-action="leave">${ICON.back}Kilépés a főmenübe</button>
    </div>
    <p class="muted small center" id="net-text">${netText()}</p>
  `);
}

function openRules() {
  openModal(`<button class="icon-btn modal-close" data-action="closeModal">${ICON.close}</button><div class="menu-title">Játékszabály</div><div class="modal-scroll">${rulesHtml()}</div>`);
}

/* ───── Időzítő ───── */

function tick() {
  const g = S.game;
  if (S.screen !== 'game' || !g || g.phase !== 'timing' || !g.timerStart) return;
  const total = g.settings.timer;
  const left = Math.max(0, total - (Date.now() - g.timerStart) / 1000);
  const num = document.getElementById('timer-num');
  const ring = document.getElementById('timer-ring');
  const box = document.getElementById('timer');
  if (num) num.textContent = left > 0 ? Math.ceil(left) : '0';
  if (ring) ring.style.strokeDashoffset = String(100 - (left / total) * 100);
  if (box) {
    box.classList.toggle('low', left <= 10 && left > 0);
    box.classList.toggle('done', left <= 0);
  }
  const key = g.timerStart;
  if (left <= 0 && S.beeped !== key) {
    S.beeped = key;
    // csak akkor szól, ha élőben láttuk lejárni (nem régi állapot betöltésekor)
    if (Date.now() - g.timerStart - total * 1000 < 3000) timeUpAlarm();
    const lbl = document.querySelector('.panel-timing .eyebrow');
    if (lbl) lbl.textContent = 'Lejárt az idő!';
  } else if (left > 0 && left <= 5) {
    const sec = Math.ceil(left);
    if (S._lastTickSec !== sec) { S._lastTickSec = sec; beep(1000, 0.05, 0.08); }
  }
  if (left <= 0) {
    const lbl = document.querySelector('.panel-timing .eyebrow');
    if (lbl) lbl.textContent = 'Lejárt az idő!';
  }
}
setInterval(tick, 200);

/* ───── Események ───── */

document.addEventListener('click', (e) => {
  const stop = e.target.closest('[data-stop]');
  const el = e.target.closest('[data-action]');
  if (!el) return;
  if (stop && el.classList.contains('modal-backdrop')) return; // a modal belsejére kattintás ne zárja be
  const fn = actions[el.dataset.action];
  if (fn && !el.disabled) {
    e.preventDefault();
    fn(el);
  }
});

const peekOn = (e) => {
  if (!e.target.closest('[data-peek]')) return;
  e.preventDefault();
  document.body.classList.add('peeking');
};
const peekOff = () => document.body.classList.remove('peeking');
document.addEventListener('pointerdown', peekOn);
document.addEventListener('pointerup', peekOff);
document.addEventListener('pointercancel', peekOff);
document.addEventListener('contextmenu', (e) => { if (e.target.closest('[data-peek]')) e.preventDefault(); });

/* ───── Indulás ───── */

const params = new URLSearchParams(location.search);
const startCode = (params.get('g') || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
if (startCode.length === 5) enterGame(startCode);
else render();

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
