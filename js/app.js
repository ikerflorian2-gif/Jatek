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
// szakaszhossz: ennyi mező jut egy-egy részre (6 rész: rajz, beszéd, mutogatás, beszéd, mutogatás, rajz)
const SECTIONS = [
  { sec: 6, label: 'Rövid' },
  { sec: 9, label: 'Közepes' },
  { sec: 12, label: 'Normál' },
];
const TIMERS = [45, 60, 90, 120];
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
  users: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
  skip: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m5 4 10 8-10 8V4ZM19 5v14"/></svg>',
  crown: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m2 7 5 5 5-8 5 8 5-5-2 12H4L2 7Z"/></svg>',
  plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
};

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rand = (n) => Math.floor(Math.random() * n);
const clone = (o) => JSON.parse(JSON.stringify(o));
const uid = () => Math.random().toString(36).slice(2, 10);

/* ───────────── Állapot ───────────── */

const S = {
  screen: 'home',
  setup: null,
  code: null,
  game: null,
  players: {},
  net: null,
  netStatus: { online: 0, total: 0 },
  joinError: '',
  pickError: '',
  searching: false,
  picking: false,
  hidden: {},
  beeped: null,
  scrolledFor: null,
};

const storeKey = (code) => 'tipi:g:' + code;
function saveLocal() {
  if (!S.code) return;
  try {
    localStorage.setItem(storeKey(S.code), JSON.stringify({ game: S.game, players: S.players }));
    localStorage.setItem('tipi:last', S.code);
  } catch {}
}
function loadLocal(code) {
  try {
    const d = JSON.parse(localStorage.getItem(storeKey(code)));
    if (d && d.game) return d;
  } catch {}
  return null;
}

/* ───────────── Tábla / szabályok ───────────── */

const finishOf = (g) => g.settings.sec * 6 + 1;
const sectionOf = (g, i) => Math.min(5, Math.max(0, Math.floor((i - 1) / g.settings.sec)));
const fieldCat = (g, i) => PATTERN[sectionOf(g, i)];
const isStar = (g, i) => i > 0 && i < finishOf(g) && i % 10 === 0;

/* ───────────── Játékosok ───────────── */

const activePlayers = () => Object.values(S.players).filter((p) => !p.deleted);
function teamPlayers(team) {
  return activePlayers()
    .filter((p) => p.team === team)
    .sort((a, b) => a.teamAt - b.teamAt || (a.id < b.id ? -1 : 1));
}
const me = () => { const p = S.players[DEVICE]; return p && !p.deleted ? p : null; };
const isHost = () => S.game && S.game.host === DEVICE;
const controllerOf = (p) => (p ? (p.manual ? S.game.host : p.id) : null);
const iControl = (p) => !!p && controllerOf(p) === DEVICE;

// Melyik csapatokba lehet belépni: csak oda, ahol most a legkevesebben vannak
// (így a csapatok létszáma között legfeljebb 1 fő a különbség).
function allowedTeams(selfId) {
  const n = S.game.settings.teams.length;
  const sizes = Array(n).fill(0);
  activePlayers().forEach((p) => { if (p.id !== selfId && p.team < n) sizes[p.team] += 1; });
  const min = Math.min(...sizes);
  return sizes.map((s) => s === min);
}

// A csapat következő játékosa: körbe sorban, mindig más.
function performerFor(g, team) {
  const list = teamPlayers(team);
  if (!list.length) return null;
  const last = g.lastPerf?.[team];
  if (!last) return list[0];
  return list.find((p) => p.teamAt > last.at) || list[0];
}
function currentPerformer(g) {
  if (g.card && g.card.performer) return S.players[g.card.performer] || null;
  return performerFor(g, g.turn);
}

function savePlayer(p) {
  p.ts = Date.now();
  S.players[p.id] = p;
  saveLocal();
  S.net?.publishPlayer(p);
  render();
}

/* ───────────── Kártyák ───────────── */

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
  return {
    v: 1, ts: Date.now(), by: DEVICE,
    code: makeCode(),
    host: DEVICE,
    settings: { sec: setup.sec, timer: setup.timer, teams: setup.teams.map((t) => ({ name: t.name.trim() || 'Csapat', color: t.color })) },
    pos: setup.teams.map(() => 0),
    turn: 0,
    round: 1,
    phase: 'lobby',
    card: null,
    timerStart: null,
    last: null,
    winner: null,
    lastPerf: {},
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
  saveLocal();
  S.net?.publish(g);
  render();
}

function act(fn) {
  if (!S.game) return;
  const g = clone(S.game);
  if (fn(g) === false) return;
  commit(g);
}

function nextTurn(g) {
  g.turn = (g.turn + 1) % g.settings.teams.length;
  if (g.turn === 0) g.round += 1;
  g.phase = 'ready';
  g.card = null;
  g.timerStart = null;
}

const actions = {
  /* — játékmenet — */
  draw() {
    act((g) => {
      if (g.phase !== 'ready') return false;
      const p = performerFor(g, g.turn);
      if (!iControl(p)) return false;
      g.card = { id: uid(), rows: makeRows(g), row: sectionOf(g, g.pos[g.turn]), performer: p.id, swaps: 1 };
      g.phase = 'card';
    });
  },
  swap() {
    act((g) => {
      if (g.phase !== 'card' || !g.card || g.card.swaps < 1) return false;
      g.card.rows = makeRows(g);
      g.card.swaps -= 1;
      g.card.id = uid();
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
      if (g.phase !== 'card' || !g.card) return false;
      g.phase = 'timing';
      g.timerStart = Date.now();
    });
  },
  result(el) {
    const who = el.dataset.team === '' ? null : +el.dataset.team;
    act((g) => {
      if ((g.phase !== 'timing' && g.phase !== 'card') || !g.card) return false;
      const snap = clone(g);
      snap.prev = null;
      g.prev = snap;
      const perf = S.players[g.card.performer];
      g.lastPerf = g.lastPerf || {};
      g.lastPerf[g.turn] = { id: g.card.performer, at: perf ? perf.teamAt : Date.now() };
      const row = g.card.rows[g.card.row];
      const fin = finishOf(g);
      if (who != null) {
        const from = g.pos[who];
        g.pos[who] = Math.min(fin, from + row.pts);
        g.last = { id: g.card.id, team: who, pts: row.pts, ok: true, to: g.pos[who], w: row.w, by: perf?.name };
        if (g.pos[who] >= fin) {
          g.winner = who;
          g.phase = 'over';
          g.card = null;
          g.timerStart = null;
          return;
        }
      } else {
        g.last = { id: g.card.id, team: g.turn, pts: 0, ok: false, w: row.w, by: perf?.name };
      }
      nextTurn(g);
    });
  },
  skip() {
    closeModal();
    act((g) => {
      if (g.phase === 'lobby' || g.phase === 'over') return false;
      const p = currentPerformer(g);
      if (p) {
        g.lastPerf = g.lastPerf || {};
        g.lastPerf[g.turn] = { id: p.id, at: p.teamAt };
      }
      g.phase = 'ready';
      g.card = null;
      g.timerStart = null;
    });
  },
  skipTeam() {
    act((g) => { nextTurn(g); });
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
  startGame() {
    act((g) => {
      if (g.phase !== 'lobby') return false;
      if (g.settings.teams.some((_, i) => !teamPlayers(i).length)) return false;
      g.phase = 'ready';
    });
  },
  becomeHost() {
    closeModal();
    if (!confirm('Átveszed a házigazda szerepét ezen a telefonon?')) return;
    act((g) => { g.host = DEVICE; });
  },
  hideCard() { if (S.game?.card) S.hidden[S.game.card.id] = true; render(); },
  showMyCard() { if (S.game?.card) delete S.hidden[S.game.card.id]; render(); },

  /* — csapatválasztás — */
  pickTeam(el) {
    const team = +el.dataset.team;
    const nameInp = document.getElementById('my-name');
    const name = (nameInp?.value || '').trim();
    if (!name) { S.pickError = 'Írd be a neved!'; render(); document.getElementById('my-name')?.focus(); return; }
    localStorage.setItem('tipi:name', name);
    const cur = me();
    if (cur && cur.team === team) { S.picking = false; S.nameDraft = undefined; savePlayer({ ...cur, name }); return; }
    if (!allowedTeams(DEVICE)[team]) { S.pickError = 'Ebbe a csapatba most nem léphetsz: előbb a kisebb csapatok teljenek fel.'; render(); return; }
    S.pickError = '';
    S.picking = false;
    S.nameDraft = undefined;
    savePlayer({ id: DEVICE, name, team, teamAt: Date.now(), manual: false });
  },
  changeTeam() { closeModal(); S.picking = true; S.pickError = ''; render(); },
  cancelPick() { S.picking = false; render(); },
  addManual() {
    const allowed = allowedTeams(null);
    openModal(`
      <button class="icon-btn modal-close" data-action="closeModal">${ICON.close}</button>
      <div class="menu-title">Játékos telefon nélkül</div>
      <p class="muted small">Neki a házigazda telefonja mutatja a kártyát.</p>
      <input id="manual-name" class="text-input" placeholder="Név" maxlength="18" autocomplete="off">
      <div class="team-pick">
        ${S.game.settings.teams.map((t, i) => `
          <button class="team-pick-btn" style="--c:${t.color}" data-action="addManualTo" data-team="${i}" ${allowed[i] ? '' : 'disabled'}>
            <span class="pawn-dot"></span><span>${esc(t.name)}</span><small>${teamPlayers(i).length} fő</small>
          </button>`).join('')}
      </div>`);
    setTimeout(() => document.getElementById('manual-name')?.focus(), 50);
  },
  addManualTo(el) {
    const name = (document.getElementById('manual-name')?.value || '').trim();
    if (!name) { document.getElementById('manual-name')?.focus(); return; }
    const team = +el.dataset.team;
    if (!allowedTeams(null)[team]) return;
    closeModal();
    savePlayer({ id: 'm_' + uid(), name, team, teamAt: Date.now(), manual: true });
  },
  removePlayer(el) {
    const p = S.players[el.dataset.id];
    if (!p) return;
    if (!confirm(`Eltávolítod: ${p.name}?`)) return;
    savePlayer({ ...p, deleted: true });
    if (S.game.phase !== 'lobby') openPlayers();
  },

  /* — navigáció — */
  goHome() { leaveGame(); S.screen = 'home'; render(); },
  goSetup() {
    S.setup = S.setup || { teams: TEAM_PRESETS.slice(0, 2).map((t) => ({ name: t.name, color: t.color })), sec: 12, timer: 60 };
    S.screen = 'setup'; render();
  },
  goJoin() { S.joinError = ''; S.screen = 'join'; render(); setTimeout(() => document.getElementById('join-code')?.focus(), 50); },
  goRules() { S.screen = 'rules'; render(); },
  continueLast() { const c = localStorage.getItem('tipi:last'); if (c) enterGame(c); },
  teamPlus() { const t = S.setup.teams; if (t.length < 6) { const p = TEAM_PRESETS.find((x) => !t.some((y) => y.color === x.color)); t.push({ name: p.name, color: p.color }); render(); } },
  teamMinus() { if (S.setup.teams.length > 2) { S.setup.teams.pop(); render(); } },
  setSec(el) { S.setup.sec = +el.dataset.v; render(); },
  setTimer(el) { S.setup.timer = +el.dataset.v; render(); },
  create() {
    unlockAudio();
    const g = newGame(S.setup);
    enterGame(g.code, { game: g, players: {} });
  },
  join() {
    unlockAudio();
    const inp = document.getElementById('join-code');
    const code = (inp?.value || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (code.length !== 5) { S.joinError = 'A kód 5 karakterből áll.'; render(); return; }
    enterGame(code);
  },
  retryJoin() { if (S.code) enterGame(S.code); },

  /* — modálok — */
  openMenu() { openMenu(); },
  openShare() { openShare(); },
  openPlayers() { openPlayers(); },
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
  new URLSearchParams(location.search).getAll('broker').forEach((x) => u.searchParams.append('broker', x));
  u.searchParams.set('g', code);
  return u.toString();
}

function enterGame(code, initial) {
  leaveGame();
  const local = initial || loadLocal(code);
  S.code = code;
  S.game = local?.game || null;
  S.players = local?.players || {};
  S.searching = !S.game;
  S.picking = false;
  S.pickError = '';
  S.screen = 'game';
  S.scrolledFor = null;
  history.replaceState(null, '', joinUrl(code));
  saveLocal();
  S.net = new Net(code, {
    getLocal: () => S.game,
    getPlayers: () => S.players,
    onState: (s) => {
      if (s.code && s.code !== S.code) return;
      if (!newer(s, S.game)) return;
      S.game = s;
      S.searching = false;
      saveLocal();
      render();
    },
    onPlayer: (p) => {
      const cur = S.players[p.id];
      if (cur && cur.ts >= p.ts) return;
      S.players[p.id] = p;
      saveLocal();
      render();
    },
    onStatus: (st) => { S.netStatus = st; updateStatusDot(); },
  });
  S.net.start();
  if (S.game) S.net.publish(S.game);
  requestWakeLock();
  render();
  if (S.searching) {
    setTimeout(() => {
      if (S.code === code && !S.game) { S.searching = false; render(); }
    }, 8000);
  }
}

function leaveGame() {
  S.net?.stop();
  S.net = null;
  S.game = null;
  S.players = {};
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
// Hajókürt: mély, fűrészfogas hangok egy lassan nyíló szűrőn át.
function shipHorn() {
  if (!audio) return;
  try {
    const t0 = audio.currentTime + 0.02;
    const dur = 2.6;
    const master = audio.createGain();
    master.gain.setValueAtTime(0.0001, t0);
    master.gain.exponentialRampToValueAtTime(0.4, t0 + 0.18);
    master.gain.setValueAtTime(0.4, t0 + dur - 0.5);
    master.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    const lp = audio.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 2;
    lp.frequency.setValueAtTime(250, t0);
    lp.frequency.exponentialRampToValueAtTime(900, t0 + 0.35);
    lp.frequency.setValueAtTime(900, t0 + dur - 0.6);
    lp.frequency.exponentialRampToValueAtTime(300, t0 + dur);
    lp.connect(master).connect(audio.destination);
    const lfo = audio.createOscillator();
    const lfoGain = audio.createGain();
    lfo.frequency.value = 5;
    lfoGain.gain.value = 0.6;
    lfo.connect(lfoGain);
    [[73, 0.5], [73.6, 0.4], [110, 0.28], [146, 0.12]].forEach(([f, v]) => {
      const o = audio.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = f;
      lfoGain.connect(o.frequency);
      const g = audio.createGain();
      g.gain.value = v;
      o.connect(g).connect(lp);
      o.start(t0);
      o.stop(t0 + dur + 0.05);
    });
    lfo.start(t0);
    lfo.stop(t0 + dur + 0.05);
  } catch {}
}
function timeUpAlarm() {
  shipHorn();
  navigator.vibrate?.([600, 150, 600]);
}
document.addEventListener('pointerdown', unlockAudio, { passive: true });

/* ───────────── Render ───────────── */

function render() {
  const fn = { home: viewHome, setup: viewSetup, join: viewJoin, rules: viewRules, game: viewGameScreen }[S.screen];
  // gépelés közben érkező frissítés ne vigye el a fókuszt / a beírt szöveget
  const ae = document.activeElement;
  const focus = ae && ae.id && $app.contains(ae) ? { id: ae.id, a: ae.selectionStart, b: ae.selectionEnd } : null;
  const boardScroll = document.querySelector('.board-wrap')?.scrollTop;
  $app.innerHTML = fn();
  if (focus) {
    const el = document.getElementById(focus.id);
    if (el) { el.focus({ preventScroll: true }); try { el.setSelectionRange(focus.a, focus.b); } catch {} }
  }
  const bw = document.querySelector('.board-wrap');
  if (bw && boardScroll != null) bw.scrollTop = boardScroll;
  $app.dataset.screen = S.screen;
  afterRender();
}

function afterRender() {
  if (S.screen === 'setup') {
    document.querySelectorAll('[data-team-name]').forEach((inp) => {
      inp.addEventListener('input', () => { S.setup.teams[+inp.dataset.teamName].name = inp.value; });
    });
  }
  const nameInp = document.getElementById('my-name');
  nameInp?.addEventListener('input', () => { S.nameDraft = nameInp.value; });
  if (S.screen === 'join') {
    const inp = document.getElementById('join-code');
    inp?.addEventListener('input', () => { inp.value = inp.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5); });
    inp?.addEventListener('keydown', (e) => { if (e.key === 'Enter') actions.join(); });
  }
  const g = S.game;
  if (S.screen === 'game' && g && document.querySelector('.board')) {
    const key = `${g.turn}:${g.pos.join(',')}:${g.phase}`;
    if (S.scrolledFor !== key) {
      S.scrolledFor = key;
      const wrap = document.querySelector('.board-wrap');
      const target = document.querySelector('.active-ring') || document.querySelector('.start-field');
      if (wrap && target) {
        const wr = wrap.getBoundingClientRect();
        const tr = target.getBoundingClientRect();
        wrap.scrollTo({ top: wrap.scrollTop + tr.top - wr.top - wr.height / 2 + tr.height / 2, behavior: 'smooth' });
      }
    }
  }
  tick();
}

function viewHome() {
  const last = localStorage.getItem('tipi:last');
  const lastGame = last && loadLocal(last);
  const canContinue = lastGame && lastGame.game.phase !== 'over';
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

function topbar(title, extra = '', backAction = 'goHome') {
  return `<header class="topbar">
    <button class="icon-btn" data-action="${backAction}" aria-label="Vissza">${ICON.back}</button>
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
        ${SECTIONS.map((l) => `<button class="${s.sec === l.sec ? 'on' : ''}" data-action="setSec" data-v="${l.sec}">${l.label}<small>6 × ${l.sec} mező</small></button>`).join('')}
      </div>
    </section>
    <section class="field">
      <label>Idő körönként</label>
      <div class="segmented">
        ${TIMERS.map((t) => `<button class="${s.timer === t ? 'on' : ''}" data-action="setTimer" data-v="${t}">${t}<small>mp</small></button>`).join('')}
      </div>
    </section>
    <div class="page-foot">
      <button class="btn btn-primary btn-xl" data-action="create">Játék létrehozása</button>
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
      <li><b>Csapatok.</b> Mindenki a saját telefonjával lép be a kóddal, és csapatot választ. A csapatok létszáma között legfeljebb 1 fő lehet a különbség — üres vagy kisebb csapat mellett nagyobbikba nem lehet belépni.</li>
      <li><b>Pálya.</b> A kígyó 6 szakaszból áll, mindegyik ugyanolyan hosszú: <span class="chip c-draw">Rajz</span> <span class="chip c-talk">Beszéd</span> <span class="chip c-mime">Mutogatás</span> <span class="chip c-talk">Beszéd</span> <span class="chip c-mime">Mutogatás</span> <span class="chip c-draw">Rajz</span></li>
      <li><b>Ki jön?</b> A csapatok felváltva jönnek, a csapaton belül pedig minden körben más játékos a soron — sorban, körbe. A játék kiírja, kinek kell teljesíteni.</li>
      <li><b>Kártya.</b> A soron lévő játékos húz a saját telefonján — csak ő látja. A kártyán 6 sor van, ugyanabban a sorrendben, mint a pálya szakaszai. Azt a sort kell teljesíteni, amelyik szakaszon a csapat bábuja áll.</li>
      <li><b>Hogyan?</b><br><span class="chip c-draw">Rajz</span> papírra rajzolod — betű, szám, jel nélkül.<br><span class="chip c-talk">Beszéd</span> körülírod — a szót és a szótövét nem mondhatod ki.<br><span class="chip c-mime">Mutogatás</span> hang nélkül, csak mozdulatokkal.</li>
      <li><b>Idő.</b> Az idő indítása után a csapatod tippel. Ha kitalálják, annyi mezőt léptek, amennyi pont a soron áll (<b>3–6</b>, a nehézségtől függően). Ha lejár az idő, megszólal a hajókürt.</li>
      <li><b>${ICON.star.replace('<svg', '<svg class="inline-star"')} Mindenki játszik.</b> Csillagos mezőn minden csapat tippelhet — aki először kitalálja, az a csapat lép.</li>
      <li><b>Csere.</b> Körönként egyszer cserélhetsz kártyát.</li>
      <li><b>Győzelem.</b> Aki elsőként beér a kígyó fejéhez (CÉL), nyer.</li>
    </ol>
    <p class="muted small">Akinek nincs telefonja, azt a házigazda is felveheti — neki a házigazda telefonja mutatja a kártyát.</p>`;
}

function viewRules() {
  return `${topbar('Játékszabály')}<main class="page">${rulesHtml()}</main>`;
}

/* ───── Játék képernyők ───── */

function viewGameScreen() {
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
  if (!me() || S.picking) return viewPickTeam();
  if (g.phase === 'lobby') return viewLobby();
  return viewGame();
}

function gameTop() {
  return `<header class="topbar game-top">
    <button class="icon-btn" data-action="goHome" aria-label="Főmenü">${ICON.back}</button>
    <button class="code-chip" data-action="openShare"><span id="net-dot" class="net-dot ${netClass()}"></span>${esc(S.game.code)}</button>
    <button class="icon-btn" data-action="openMenu" aria-label="Menü">${ICON.menu}</button>
  </header>`;
}

function viewPickTeam() {
  const g = S.game;
  const cur = me();
  const allowed = allowedTeams(DEVICE);
  const name = S.nameDraft ?? (cur?.name || localStorage.getItem('tipi:name') || '');
  return `
  ${topbar(cur ? 'Csapatcsere' : 'Csatlakozás', `<button class="code-chip" data-action="openShare"><span id="net-dot" class="net-dot ${netClass()}"></span>${esc(g.code)}</button>`, cur ? 'cancelPick' : 'goHome')}
  <main class="page">
    <section class="field">
      <label for="my-name">A neved</label>
      <input id="my-name" class="text-input" value="${esc(name)}" maxlength="18" autocomplete="off" placeholder="pl. Iker">
    </section>
    <section class="field">
      <label>Válassz csapatot</label>
      <div class="team-pick">
        ${g.settings.teams.map((t, i) => {
          const list = teamPlayers(i);
          const mine = cur && cur.team === i;
          const ok = allowed[i] || mine;
          return `<button class="team-pick-btn ${mine ? 'on' : ''}" style="--c:${t.color}" data-action="pickTeam" data-team="${i}" ${ok ? '' : 'disabled'}>
            <span class="pawn-dot"></span>
            <span class="tp-main"><span>${esc(t.name)}</span><small>${list.length ? list.map((p) => esc(p.name)).join(', ') : 'még üres'}</small></span>
            <span class="tp-count">${list.length}</span>
          </button>`;
        }).join('')}
      </div>
      <p class="muted small">A csapatok létszáma között legfeljebb 1 fő lehet a különbség, ezért csak a legkisebb csapat(ok)ba léphetsz be.</p>
      ${S.pickError ? `<p class="error">${esc(S.pickError)}</p>` : ''}
    </section>
  </main>`;
}

function teamList({ removable }) {
  const g = S.game;
  return `<div class="teams">
    ${g.settings.teams.map((t, i) => {
      const list = teamPlayers(i);
      return `<div class="team-card" style="--c:${t.color}">
        <div class="team-card-head"><span class="pawn-dot"></span><b>${esc(t.name)}</b><span class="tp-count">${list.length} fő</span></div>
        ${list.length ? `<ul>${list.map((p) => `<li>
            <span>${esc(p.name)}</span>
            ${p.id === DEVICE ? '<em class="tag">te</em>' : ''}
            ${p.manual ? '<em class="tag tag-muted">vendég</em>' : ''}
            ${p.id === g.host ? `<em class="tag tag-muted">${ICON.crown}</em>` : ''}
            ${removable && p.id !== DEVICE ? `<button class="mini-x" data-action="removePlayer" data-id="${esc(p.id)}" aria-label="Eltávolítás">${ICON.close}</button>` : ''}
          </li>`).join('')}</ul>` : '<p class="empty">Még senki</p>'}
      </div>`;
    }).join('')}
  </div>`;
}

function qrSvg(url) {
  try {
    const q = qrcode(0, 'M');
    q.addData(url);
    q.make();
    return q.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
  } catch { return ''; }
}

function viewLobby() {
  const g = S.game;
  const host = isHost();
  const missing = g.settings.teams.filter((_, i) => !teamPlayers(i).length).length;
  return `
  <div class="lobby">
    ${gameTop()}
    <main class="page">
      <section class="lobby-code">
        <div class="qr qr-sm">${qrSvg(joinUrl(g.code))}</div>
        <div>
          <div class="eyebrow">Játékkód</div>
          <div class="share-code left">${esc(g.code)}</div>
          <p class="muted small">Csatlakozás a főoldalon, vagy olvasd be a QR-kódot.</p>
        </div>
      </section>
      ${teamList({ removable: host })}
      <div class="btn-row">
        <button class="btn btn-secondary" data-action="changeTeam">${ICON.users}Csapatcsere</button>
        ${host ? `<button class="btn btn-secondary" data-action="addManual">${ICON.plus}Új játékos</button>` : ''}
      </div>
      <div class="page-foot">
        ${host
          ? `<button class="btn btn-primary btn-xl" data-action="startGame" ${missing ? 'disabled' : ''}>Játék indítása</button>
             ${missing ? '<p class="muted small center">Minden csapatba kell legalább 1 játékos.</p>' : ''}`
          : `<div class="waiting-host"><div class="spinner spinner-sm"></div>Várjuk, hogy a házigazda elindítsa a játékot…</div>`}
      </div>
    </main>
  </div>`;
}

function viewGame() {
  const g = S.game;
  const t = g.settings.teams;
  return `
  <div class="game">
    ${gameTop()}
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
  ${g.phase === 'timing' && g.card && iControl(currentPerformer(g)) ? viewPeekLayer(g) : ''}
  ${g.phase === 'over' ? viewWinner(g) : ''}`;
}

function netClass() {
  const st = S.netStatus;
  if (!st.total) return 'off';
  return st.online ? 'on' : 'wait';
}
function updateStatusDot() {
  document.querySelectorAll('#net-dot').forEach((d) => { d.className = 'net-dot ' + netClass(); });
  const m = document.getElementById('net-text');
  if (m) m.textContent = netText();
}
function netText() {
  const st = S.netStatus;
  if (!st.total) return 'Offline mód — csak ezen a telefonon';
  return st.online ? 'Online · a telefonok szinkronban vannak' : 'Kapcsolódás…';
}

/* ───── Kígyós tábla ───── */

const BW = 360;          // a tábla szélessége (SVG egység)
const MARGIN = 22;       // oldalsó margó
const TURN_R = 38;       // kanyar sugara (sortávolság = 2 × sugár)
const STEP = 36;         // mezők távolsága a kígyó mentén
const FIELD_R = 14.5;
const TOP = 36;

function snakeGeom(n) {
  const x0 = MARGIN + TURN_R;
  const x1 = BW - MARGIN - TURN_R;
  const rowLen = x1 - x0;
  const turnLen = Math.PI * TURN_R;
  const lap = rowLen + turnLen;
  const at = (t) => {
    const k = Math.floor(t / lap);
    let u = t - k * lap;
    const y = TOP + k * 2 * TURN_R;
    const ltr = k % 2 === 0;
    if (u <= rowLen) return { x: ltr ? x0 + u : x1 - u, y };
    const th = (u - rowLen) / TURN_R;
    return ltr
      ? { x: x1 + TURN_R * Math.sin(th), y: y + TURN_R - TURN_R * Math.cos(th) }
      : { x: x0 - TURN_R * Math.sin(th), y: y + TURN_R - TURN_R * Math.cos(th) };
  };
  const total = n * STEP;
  const height = at(total).y + TOP + 10;
  return { at, total, height };
}

function viewBoard(g) {
  const fin = finishOf(g);
  const sec = g.settings.sec;
  const { at, total, height } = snakeGeom(fin);
  const poly = (t0, t1) => {
    const pts = [];
    for (let t = t0; t < t1; t += 4) { const p = at(t); pts.push(`${p.x.toFixed(1)},${p.y.toFixed(1)}`); }
    const p = at(t1); pts.push(`${p.x.toFixed(1)},${p.y.toFixed(1)}`);
    return pts.join(' ');
  };
  // test: alap + színes szakaszok
  let body = `<polyline class="snake-outline" points="${poly(0, total)}"/>`;
  body += `<polyline class="snake-seg" style="stroke:var(--draw-t)" points="${poly(0, STEP * 0.5)}"/>`;
  for (let s = 0; s < 6; s++) {
    const a = (s * sec + 0.5) * STEP;
    const b = Math.min(total, ((s + 1) * sec + 0.5) * STEP);
    body += `<polyline class="snake-seg c-${PATTERN[s]}" points="${poly(a, b)}"/>`;
  }
  // mezők
  let fields = '';
  for (let i = 1; i < fin; i++) {
    const p = at(i * STEP);
    const cat = fieldCat(g, i);
    const star = isStar(g, i);
    const first = (i - 1) % sec === 0;
    fields += `<g class="field c-${cat}" transform="translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})">
      <circle r="${FIELD_R}" class="field-dot ${first ? 'first' : ''}"/>
      ${star
        ? `<g transform="translate(-8 -8) scale(.667)" class="field-star">${ICON.star.replace(/<\/?svg[^>]*>/g, '')}</g>`
        : `<g transform="translate(-6.5 -6.5) scale(.54)" class="field-ico">${ICON[cat].replace(/<\/?svg[^>]*>/g, '')}</g>`}
    </g>`;
  }
  // szakaszcímkék
  let labels = '';
  for (let s = 0; s < 6; s++) {
    const i = s * sec + 1;
    const p = at(i * STEP);
    const anchor = p.x > BW - 50 ? 'end' : p.x < 50 ? 'start' : 'middle';
    const lx = anchor === 'end' ? Math.min(BW - 4, p.x + FIELD_R) : anchor === 'start' ? Math.max(4, p.x - FIELD_R) : p.x;
    labels += `<text class="sec-label c-${PATTERN[s]}" text-anchor="${anchor}" x="${lx.toFixed(1)}" y="${(p.y - FIELD_R - 6).toFixed(1)}">${s * sec + 1}–${(s + 1) * sec}</text>`;
  }
  // start (farok) és cél (fej)
  const ps = at(0);
  const start = `<g class="start-field" transform="translate(${ps.x} ${ps.y})"><circle r="17"/><circle r="6" fill="#fff"/><text y="31">START</text></g>`;
  const ph = at(total);
  const pb = at(total - 6);
  const ang = (Math.atan2(ph.y - pb.y, ph.x - pb.x) * 180) / Math.PI;
  const head = `<g class="snake-head" transform="translate(${ph.x.toFixed(1)} ${ph.y.toFixed(1)}) rotate(${ang.toFixed(1)})">
      <path class="tongue" d="M20 0 h9 l4 -4 M29 0 l4 4"/>
      <ellipse rx="23" ry="19"/>
      <circle cx="8" cy="-8" r="5" class="eye"/><circle cx="8" cy="8" r="5" class="eye"/>
      <circle cx="9.5" cy="-8" r="2.4" class="pupil"/><circle cx="9.5" cy="8" r="2.4" class="pupil"/>
    </g>
    <text class="finish-label" x="${ph.x.toFixed(1)}" y="${(ph.y + 34).toFixed(1)}">CÉL</text>`;
  // bábuk
  let pawns = '';
  let ring = '';
  const groups = {};
  g.pos.forEach((p, ti) => { (groups[p] = groups[p] || []).push(ti); });
  for (const [posStr, list] of Object.entries(groups)) {
    const pos = +posStr;
    const c = at(Math.min(pos, fin) * STEP);
    list.forEach((ti, j) => {
      const k = list.length;
      const rr = k === 1 ? 0 : k <= 3 ? 7 : 9;
      const a = (j / k) * Math.PI * 2 - Math.PI / 2;
      const x = c.x + rr * Math.cos(a);
      const y = c.y + rr * Math.sin(a);
      const turn = ti === g.turn && g.phase !== 'over';
      const moved = g.last && g.last.ok && g.last.team === ti && g.last.to === pos;
      pawns += `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)})"><circle r="${k > 3 ? 5.5 : 7}" class="pawn ${turn ? 'pawn-turn' : ''} ${moved ? 'pawn-moved' : ''}" style="--c:${g.settings.teams[ti].color}"/></g>`;
    });
  }
  if (g.phase !== 'over') {
    const c = at(Math.min(g.pos[g.turn], fin) * STEP);
    ring = `<circle class="active-ring" cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="${g.pos[g.turn] === 0 ? 22 : 19}" style="--c:${g.settings.teams[g.turn].color}"/>`;
  }
  return `<svg class="board" viewBox="0 0 ${BW} ${height.toFixed(0)}">${body}${fields}${labels}${start}${head}${ring}${pawns}</svg>`;
}

/* ───── Panel ───── */

function canSeeCard(g) {
  if (!g.card) return false;
  if (S.hidden[g.card.id]) return false;
  return iControl(S.players[g.card.performer]);
}

function catBadge(cat) {
  return `<span class="cat-badge c-${cat}">${ICON[cat]}${CATS[cat].label}</span>`;
}

function performerLine(g, p) {
  const tm = g.settings.teams[g.turn];
  if (!p) return `<span class="team-tag" style="--c:${tm.color}"><span class="pawn-dot"></span>${esc(tm.name)}</span>`;
  return `<div class="performer">
      <span class="perf-name">${esc(p.name)}${p.id === DEVICE ? ' <em class="tag">te</em>' : ''}</span>
      <span class="team-tag sm" style="--c:${tm.color}"><span class="pawn-dot"></span>${esc(tm.name)}</span>
    </div>`;
}

function viewPanel(g) {
  const fin = finishOf(g);
  const p0 = g.pos[g.turn];
  const cat = fieldCat(g, p0);
  const star = isStar(g, p0);
  const perf = currentPerformer(g);
  const mine = iControl(perf);
  const host = isHost();
  const forOther = mine && perf && perf.manual ? ` (${esc(perf.name)} helyett)` : '';

  if (g.phase === 'ready') {
    const last = g.last;
    const lt = last && g.settings.teams[last.team];
    const lastLine = last
      ? `<div class="last ${last.ok ? 'ok' : ''}"><span class="pawn-dot" style="--c:${lt.color}"></span><span>${last.ok
          ? `<b>${esc(lt.name)}</b> kitalálta: „${esc(last.w)}” <b class="plus">+${last.pts}</b>`
          : `<b>${esc(lt.name)}</b> nem találta ki: „${esc(last.w)}”`}</span></div>`
      : '';
    if (!perf) {
      return `<section class="panel">
        <div class="panel-row"><div><div class="eyebrow">${g.round}. kör · Soron</div>${performerLine(g, null)}</div></div>
        <p class="muted">Ebben a csapatban most nincs játékos.</p>
        <button class="btn btn-secondary" data-action="skipTeam">${ICON.skip}Csapat kihagyása</button>
      </section>`;
    }
    return `<section class="panel">
      ${lastLine}
      <div class="panel-row">
        <div><div class="eyebrow">${g.round}. kör · Soron</div>${performerLine(g, perf)}</div>
        <div class="panel-cat">${catBadge(cat)}${star ? `<span class="star-badge">${ICON.star}Mindenki játszik</span>` : ''}</div>
      </div>
      ${mine
        ? `<button class="btn btn-primary btn-xl" data-action="draw">${perf.manual ? 'Kártyahúzás' + forOther : 'Te jössz — Kártyahúzás'}</button>`
        : `<div class="waiting-host"><div class="card-back mini">${ICON.eye}</div><span><b>${esc(perf.name)}</b> húz kártyát a saját telefonján…</span></div>`}
    </section>`;
  }

  if (g.phase === 'card') {
    const seen = canSeeCard(g);
    return `<section class="panel">
      <div class="panel-row">
        <div><div class="eyebrow">Kártya húzva</div>${performerLine(g, perf)}</div>
        <div class="panel-cat">${catBadge(g.card.rows[g.card.row].cat)}</div>
      </div>
      <div class="waiting">
        <div class="card-back">${ICON.eye}</div>
        <div>${mine ? 'Elrejtetted a kártyát.' : `<b>${esc(perf?.name || '')}</b> nézi a kártyát. Mindjárt indul az idő…`}</div>
      </div>
      <div class="btn-row">
        ${mine && !seen ? '<button class="btn btn-secondary" data-action="showMyCard">Kártya mutatása</button>' : ''}
        ${mine ? '<button class="btn btn-primary" data-action="startTimer">Idő indítása</button>' : ''}
        ${!mine && host ? '<button class="btn btn-ghost" data-action="cancelCard">Kártya visszavonása</button>' : ''}
      </div>
    </section>`;
  }

  if (g.phase === 'timing') {
    const row = g.card.rows[g.card.row];
    const canResult = mine || host;
    const resultBtns = !canResult
      ? `<div class="waiting-host small">Az eredményt <b>${esc(perf?.name || '')}</b> rögzíti.</div>`
      : star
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
          <div class="eyebrow" id="timing-label">${star ? 'Mindenki játszik' : 'Játszik'}</div>
          ${performerLine(g, perf)}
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

function viewCard(g) {
  const c = g.card;
  return `<div class="card">
    <div class="card-head">
      <span class="card-brand">Think it<span class="dot">·</span>Play it</span>
      <span class="card-hint">${c.row + 1}. sor</span>
    </div>
    <div class="card-rows">
      ${c.rows.map((r, i) => {
        const on = c.row === i;
        return `<div class="card-row c-${r.cat} ${on ? 'on' : 'dim'}">
          <span class="cr-ico">${ICON[r.cat]}</span>
          <span class="cr-text"><small>${CATS[r.cat].label}</small><span class="cr-word">${esc(r.w)}</span></span>
          <span class="cr-pts">${r.pts}</span>
        </div>`;
      }).join('')}
    </div>
  </div>`;
}

function viewCardSheet(g) {
  const perf = S.players[g.card.performer];
  return `<div class="sheet-backdrop">
    <div class="sheet">
      ${perf && perf.manual ? `<div class="sheet-note">Add oda a telefont: <b>${esc(perf.name)}</b></div>` : ''}
      ${viewCard(g)}
      <div class="sheet-actions">
        <div class="btn-row">
          ${g.card.swaps > 0 ? `<button class="btn btn-secondary" data-action="swap">${ICON.swap}Csere</button>` : ''}
          <button class="btn btn-secondary" data-action="hideCard">${ICON.eye}Elrejt</button>
        </div>
        <button class="btn btn-primary btn-xl" data-action="startTimer">Idő indítása · ${g.settings.timer} mp</button>
      </div>
    </div>
  </div>`;
}

function viewPeekLayer(g) {
  return `<div class="peek-layer" id="peek-layer"><div class="peek-inner">${viewCard(g)}</div></div>`;
}

function viewWinner(g) {
  const w = g.settings.teams[g.winner];
  const order = g.settings.teams.map((t, i) => ({ t, i, p: g.pos[i] })).sort((a, b) => b.p - a.p);
  return `<div class="sheet-backdrop">
    <div class="sheet winner" style="--c:${w.color}">
      <div class="confetti">${Array.from({ length: 24 }, (_, i) => `<i style="--i:${i};--x:${rand(100)};--d:${(rand(20) / 10 + 2).toFixed(1)}s;--h:${['#4F6BFF', '#F5A524', '#FF5470', w.color][i % 4]}"></i>`).join('')}</div>
      <div class="trophy">${ICON.star}</div>
      <div class="eyebrow center">Győztes</div>
      <h2 class="winner-name">${esc(w.name)}</h2>
      <p class="muted center small">${teamPlayers(g.winner).map((p) => esc(p.name)).join(' · ')}</p>
      <ol class="ranking">${order.map((o) => `<li style="--c:${o.t.color}"><span class="pawn-dot"></span>${esc(o.t.name)}<b>${o.p}</b></li>`).join('')}</ol>
      ${isHost() ? '<button class="btn btn-primary btn-xl" data-action="rematch">Új parti</button>' : ''}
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
  openModal(`
    <button class="icon-btn modal-close" data-action="closeModal">${ICON.close}</button>
    <div class="eyebrow center">Játékkód</div>
    <div class="share-code">${esc(S.code)}</div>
    <div class="qr">${qrSvg(joinUrl(S.code))}</div>
    <p class="muted center small">A többiek a főoldalon a <b>Csatlakozás</b> gombbal és ezzel a kóddal, vagy a QR-kód beolvasásával léphetnek be.</p>
    <p class="muted center small" id="net-text">${netText()}</p>
    <button class="btn btn-secondary" data-action="copyLink">${ICON.share}Link megosztása</button>
  `);
}

function openPlayers() {
  openModal(`
    <button class="icon-btn modal-close" data-action="closeModal">${ICON.close}</button>
    <div class="menu-title">Csapatok</div>
    <div class="modal-scroll">${teamList({ removable: isHost() })}</div>
    <div class="btn-row">
      <button class="btn btn-secondary" data-action="changeTeam">${ICON.users}Csapatcsere</button>
      ${isHost() ? `<button class="btn btn-secondary" data-action="addManual">${ICON.plus}Új játékos</button>` : ''}
    </div>`);
}

function openMenu() {
  const g = S.game;
  const host = isHost();
  const playing = g && g.phase !== 'lobby' && g.phase !== 'over';
  openModal(`
    <button class="icon-btn modal-close" data-action="closeModal">${ICON.close}</button>
    <div class="menu-title">Menü</div>
    <div class="menu">
      <button class="menu-item" data-action="openShare">${ICON.share}Játékkód megosztása</button>
      <button class="menu-item" data-action="openPlayers">${ICON.users}Csapatok és játékosok</button>
      ${host && playing ? `<button class="menu-item" data-action="skip">${ICON.skip}Soron lévő játékos kihagyása</button>` : ''}
      ${host && g?.prev ? `<button class="menu-item" data-action="undo">${ICON.undo}Utolsó lépés visszavonása</button>` : ''}
      ${host && g?.phase !== 'lobby' ? `<button class="menu-item" data-action="rematch">${ICON.flag}Új parti ugyanígy</button>` : ''}
      ${!host ? `<button class="menu-item" data-action="becomeHost">${ICON.crown}Házigazda leszek</button>` : ''}
      <button class="menu-item" data-action="rulesFromMenu">${ICON.talk}Játékszabály</button>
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
  // A hang a soron lévő játékos telefonján és a házigazdánál szól.
  const loud = iControl(currentPerformer(g)) || isHost();
  if (left <= 0) {
    const lbl = document.getElementById('timing-label');
    if (lbl) lbl.textContent = 'Lejárt az idő!';
    if (S.beeped !== g.timerStart) {
      S.beeped = g.timerStart;
      // csak akkor szól, ha élőben láttuk lejárni (nem régi állapot betöltésekor)
      if (loud && Date.now() - g.timerStart - total * 1000 < 3000) timeUpAlarm();
    }
  } else if (left <= 5 && loud) {
    const sec = Math.ceil(left);
    if (S._lastTickSec !== sec) { S._lastTickSec = sec; beep(1000, 0.05, 0.08); }
  }
}
setInterval(tick, 200);

/* ───── Események ───── */

document.addEventListener('click', (e) => {
  const stop = e.target.closest('[data-stop]');
  const el = e.target.closest('[data-action]');
  if (!el) return;
  if (stop && el.classList.contains('modal-backdrop')) return;
  const fn = actions[el.dataset.action];
  if (fn && !el.disabled) {
    e.preventDefault();
    fn(el);
  }
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.id === 'manual-name') {
    const b = document.querySelector('[data-action="addManualTo"]:not([disabled])');
    b?.click();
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
