import { WORDS, CATS, PATTERN } from './words.js?v=16';
import { Net, newer } from './net.js?v=16';

/* ───────────── Alapok ───────────── */

const $app = document.getElementById('app');
const $modal = document.getElementById('modal-root');

const TEAM_PRESETS = [
  { name: 'Lila', color: '#8B5CF6' },
  { name: 'Zöld', color: '#10B981' },
  { name: 'Pink', color: '#EC4899' },
  { name: 'Türkiz', color: '#06B6D4' },
  { name: 'Fehér', color: '#E4E4E7' },
  { name: 'Narancs', color: '#F59E0B' },
];
// szakaszhossz: ennyi mező jut egy-egy részre (6 rész: rajz, beszéd, mutogatás, beszéd, mutogatás, rajz)
const SECTIONS = [
  { sec: 5, label: 'Rövid' },
  { sec: 10, label: 'Normál' },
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
  talk: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12c2.6-3.4 5.4-5 7.4-5 1.1 0 1.9.5 2.6 1.2.7-.7 1.5-1.2 2.6-1.2 2 0 4.8 1.6 7.4 5-2.6 3.6-6 5.5-10 5.5S4.6 15.6 2 12Z"/><path d="M5 12c2.2.9 4.6 1.3 7 1.3s4.8-.4 7-1.3"/></svg>',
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
// 6 pontos feladatnál nincs idő: az elejétől bárki tippelhet
const noTimer = (g) => !!(g.card && g.card.rows[g.card.row].pts === 6);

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
    closeModal();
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
  // Időn belül a soron lévő csapat kapja a pontot; lejárat után (és 6 pontnál) az app megkérdezi, ki találta ki.
  success() {
    const g = S.game;
    if (!g || g.phase !== 'timing' || !g.card) return;
    const up = noTimer(g) || (g.timerStart && Date.now() - g.timerStart >= g.settings.timer * 1000);
    if (up) actions.askTeam();
    else actions.result({ dataset: { team: String(g.turn) } });
  },
  askTeam() {
    const g = S.game;
    if (!g || g.phase !== 'timing') return;
    openModal(`
      <button class="icon-btn modal-close" data-action="closeModal">${ICON.close}</button>
      <div class="menu-title">Melyik csapat találta ki?</div>
      <div class="team-pick">
        ${g.settings.teams.map((t, i) => `
          <button class="team-pick-btn" style="--c:${t.color}" data-action="result" data-team="${i}">
            <span class="pawn-dot"></span>
            <span class="tp-main"><span>${esc(t.name)}</span><small>${i === g.turn ? 'a soron lévő csapat' : teamPlayers(i).map((p) => esc(p.name)).join(', ')}</small></span>
            <span class="tp-count">+${g.card.rows[g.card.row].pts}</span>
          </button>`).join('')}
      </div>
      <button class="btn btn-link" data-action="result" data-team="">Senki sem találta ki</button>`);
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
    S.setup = S.setup || { teams: TEAM_PRESETS.slice(0, 2).map((t) => ({ name: t.name, color: t.color })), sec: 10, timer: 60 };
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
    if (navigator.share) navigator.share({ title: 'Active!', text: `Csatlakozz a játékhoz! Kód: ${S.code}`, url }).catch(() => {});
    else navigator.clipboard?.writeText(url).then(done, done);
  },
  rulesFromMenu() { closeModal(); openRules(); },
  leave() { closeModal(); actions.goHome(); },
  toHub() { location.href = '../'; },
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
    const dur = 1.1;
    const master = audio.createGain();
    master.gain.setValueAtTime(0.0001, t0);
    master.gain.exponentialRampToValueAtTime(0.4, t0 + 0.18);
    master.gain.setValueAtTime(0.4, t0 + dur - 0.3);
    master.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    const lp = audio.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 2;
    lp.frequency.setValueAtTime(250, t0);
    lp.frequency.exponentialRampToValueAtTime(900, t0 + 0.35);
    lp.frequency.setValueAtTime(900, t0 + dur - 0.35);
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
  navigator.vibrate?.(500);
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
      const target = document.querySelector('.board .is-active');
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
    <a class="hub-back" href="../">${ICON.back}Játékok</a>
    <div class="home-hero">
      <div class="logo-mark">
        <span class="lm lm-draw">${ICON.draw}</span>
        <span class="lm lm-mime">${ICON.mime}</span>
        <span class="lm lm-talk">${ICON.talk}</span>
      </div>
      <h1 class="logo">Active<span class="dot bang">!</span></h1>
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
      <li><b>Pálya.</b> Kis kockák, kígyózva: a bal felső sarokból 5 kocka lefelé, aztán a következő oszlopban fel, majd megint le… 6 egyforma szakaszból áll (Normál pályán 10-10 kocka, azaz 2-2 oszlop): <span class="chip c-draw">Rajz</span> <span class="chip c-mime">Mutogatás</span> <span class="chip c-talk">Beszéd</span> <span class="chip c-draw">Rajz</span> <span class="chip c-mime">Mutogatás</span> <span class="chip c-talk">Beszéd</span></li>
      <li><b>Ki jön?</b> A csapatok felváltva jönnek, a csapaton belül pedig minden körben más játékos a soron — sorban, körbe. A játék kiírja, kinek kell teljesíteni.</li>
      <li><b>Kártya.</b> A soron lévő játékos húz a saját telefonján — csak ő látja. A kártyán 6 sor van, ugyanabban a sorrendben, mint a pálya szakaszai. Azt a sort kell teljesíteni, amelyik szakaszon a csapat bábuja áll.</li>
      <li><b>Hogyan?</b><br><span class="chip c-draw">Rajz</span> papírra rajzolod — betű, szám, jel nélkül.<br><span class="chip c-talk">Beszéd</span> körülírod — a szót és a szótövét nem mondhatod ki.<br><span class="chip c-mime">Mutogatás</span> hang nélkül, csak mozdulatokkal.</li>
      <li><b>Idő (3–5 pont).</b> Az idő indítása után a saját csapatod tippel. Ha időn belül kitalálják, a „Sikerült” gombra a soron lévő csapat automatikusan lép annyit, amennyi pont a soron áll. Ha lejár az idő, röviden megszól a hajókürt — onnantól bárki tippelhet, és a „Sikerült” után az app megkérdezi, melyik csapat találta ki.</li>
      <li><b>6 pontos feladat — nyílt kör.</b> Nincs idő: az elejétől bárki tippelhet, és az a csapat lép 6-ot, amelyik kitalálja. A „Sikerült” gomb után az app megkérdezi, melyik csapat volt az.</li>
      <li><b>Csere.</b> Körönként egyszer cserélhetsz kártyát.</li>
      <li><b>Győzelem.</b> Aki elsőként beér a FINISH-be, nyer.</li>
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
  if ((g.phase === 'card' || g.phase === 'timing') && g.card) {
    return `${viewFocus(g)}
  ${g.phase === 'card' && canSeeCard(g) ? viewCardSheet(g) : ''}
  ${g.phase === 'timing' && iControl(currentPerformer(g)) ? viewPeekLayer(g) : ''}`;
  }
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

/* ───── Tábla: 5 kocka magas oszlopok, kígyózva (1. oszlop le, 2. fel, 3. le …) ─────
   Az egész tábla egyetlen SVG, így minden telefonon pontosan illeszkedik.
   Egy szakasz = 2 oszlop (10 kocka). Régi, 6/12-es mentett játékoknál 6 magas oszlop. */

const colH = (g) => (g.settings.sec % 5 === 0 ? 5 : 6);
const U = 10; // egy kocka mérete (SVG egység)
const iconBody = (name) => ICON[name].replace(/<\/?svg[^>]*>/g, '');

function svgPawns(list, cx, cy, maxW) {
  // list: [{ti, color, turn, moved}] — elrendezés a megadott középpont körül
  const k = list.length;
  if (!k) return '';
  const r = k === 1 ? 2.3 : k <= 4 ? 1.9 : 1.5;
  const perRow = k <= 2 ? k : k <= 4 ? 2 : 3;
  const rowsN = Math.ceil(k / perRow);
  const step = Math.min(r * 2.4, maxW / perRow);
  return list.map((p, j) => {
    const row = Math.floor(j / perRow);
    const inRow = Math.min(perRow, k - row * perRow);
    const col = j % perRow;
    const x = cx + (col - (inRow - 1) / 2) * step;
    const y = cy + (row - (rowsN - 1) / 2) * r * 2.4;
    return `<g class="pawn-g ${p.turn ? 'pawn-turn' : ''} ${p.moved ? 'pawn-moved' : ''}" transform="translate(${x.toFixed(2)} ${y.toFixed(2)})">
      <circle r="${(r + 0.45).toFixed(2)}" fill="#fff"/>
      <circle r="${r.toFixed(2)}" fill="${p.color}"/>
      <circle r="${(r * 0.55).toFixed(2)}" fill="#111114"/>
    </g>`;
  }).join('');
}

function viewBoard(g) {
  const fin = finishOf(g);
  const H = colH(g);
  const cols = Math.ceil((fin - 1) / H);
  const finishTop = cols % 2 === 0;
  const activePos = g.phase !== 'over' ? Math.min(g.pos[g.turn], fin) : -1;
  const M = 2.5;                    // margó
  const CORNER_H = U;               // START/FINISH doboz magassága
  const X0 = M;
  const Y0 = M + CORNER_H + 6;      // a pálya teteje
  const W = cols * U + 2 * M;
  const Hgt = Y0 + H * U + (finishTop ? M : 6 + CORNER_H + M);
  const pawnsAt = (i) => g.pos.map((p, ti) => ({ p: Math.min(p, fin), ti })).filter((x) => x.p === i).map(({ ti }) => ({
    ti,
    color: g.settings.teams[ti].color,
    turn: ti === g.turn && g.phase !== 'over',
    moved: g.last && g.last.ok && g.last.team === ti && g.last.to === i,
  }));

  // kockák
  let cells = '';
  let pawns = '';
  let active = '';
  for (let i = 1; i < fin; i++) {
    const c = Math.floor((i - 1) / H);
    const k = (i - 1) % H;
    const r = c % 2 === 0 ? k : H - 1 - k;
    const x = X0 + c * U;
    const y = Y0 + r * U;
    const cat = fieldCat(g, i);
    cells += `<g class="c-${cat}">
      <rect class="cell-bg" x="${x + 0.6}" y="${y + 0.6}" width="${U - 1.2}" height="${U - 1.2}" rx="1.3"/>
      <g transform="translate(${x + U / 2 - 2.5} ${y + U / 2 - 2.2}) scale(${(5 / 24).toFixed(4)})" class="cell-ico">${iconBody(cat)}</g>
      <text class="cell-num" x="${x + 1.5}" y="${y + 3.1}">${i}</text>
    </g>`;
    if (i === activePos) active = `<rect class="active-box is-active" x="${x + 0.1}" y="${y + 0.1}" width="${U - 0.2}" height="${U - 0.2}" rx="1.8"/>`;
    pawns += svgPawns(pawnsAt(i), x + U / 2, y + U / 2 + 0.6, U - 1.5);
  }

  // körvonal (falak) és nyilak
  const P = (x, y) => `${(X0 + x * U).toFixed(2)} ${(Y0 + y * U).toFixed(2)}`;
  let d = '';
  for (let c = 0; c < cols - 1; c++) d += c % 2 === 0 ? `M${P(c + 1, 0)}L${P(c + 1, H - 1)}` : `M${P(c + 1, 1)}L${P(c + 1, H)}`;
  const R = 0.3;
  d += finishTop
    ? `M${P(1, 0)}L${P(cols - 1, 0)}M${P(cols, 0)}L${P(cols, H - R)}Q${P(cols, H)} ${P(cols - R, H)}L${P(R, H)}Q${P(0, H)} ${P(0, H - R)}L${P(0, 0)}`
    : `M${P(1, 0)}L${P(cols - R, 0)}Q${P(cols, 0)} ${P(cols, R)}L${P(cols, H)}M${P(cols - 1, H)}L${P(R, H)}Q${P(0, H)} ${P(0, H - R)}L${P(0, 0)}`;
  let arrows = '';
  const arrow = (x, y, rot) => { arrows += `<g class="trk-arrow" transform="translate(${P(x, y)}) rotate(${rot})"><circle r="2"/><path d="M-.75 -.35L0 .45L.75 -.35"/></g>`; };
  arrow(0.5, 0, 0);
  for (let c = 0; c < cols; c++) {
    const down = c % 2 === 0;
    if (H % 2 === 0) arrow(c + 0.5, H / 2, down ? 0 : 180); // páratlan magasságnál a kockára esne
    if (c < cols - 1) arrow(c + 1, down ? H - 0.5 : 0.5, -90);
  }
  arrow(cols - 0.5, finishTop ? 0 : H, finishTop ? 180 : 0);

  // START és FINISH
  const corner = (label, x, y, pos, labelBelow) => {
    const box = `<rect class="corner-box ${activePos === pos ? 'is-active' : ''}" x="${x}" y="${y}" width="${2 * U}" height="${CORNER_H}" rx="1.8"/>`;
    const ty = labelBelow ? y + CORNER_H + 4.2 : y - 1.8;
    return `${box}<text class="corner-label" x="${x + U}" y="${ty}">${label}</text>${svgPawns(pawnsAt(pos), x + U, y + CORNER_H / 2, 2 * U - 2)}`;
  };
  const start = corner('START', X0, M, 0, false);
  const finish = finishTop
    ? corner('FINISH', X0 + (cols - 2) * U, M, fin, false)
    : corner('FINISH', X0 + (cols - 2) * U, Y0 + H * U + 6, fin, true);

  return `<svg class="board" viewBox="0 -4 ${W} ${Hgt + 4}" style="--cols:${cols}">
    ${cells}
    <path class="trk-wall" d="${d}"/>
    ${arrows}
    ${active}
    ${start}${finish}
    ${pawns}
  </svg>`;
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
        <div class="panel-cat">${catBadge(cat)}</div>
      </div>
      ${mine
        ? `<button class="btn btn-primary btn-xl" data-action="draw">${perf.manual ? 'Kártyahúzás' + forOther : 'Te jössz — Kártyahúzás'}</button>`
        : `<div class="waiting-host"><div class="card-back mini">${ICON.eye}</div><span><b>${esc(perf.name)}</b> húz kártyát a saját telefonján…</span></div>`}
    </section>`;
  }

  return '<section class="panel"></section>';
}

/* ───── Teljes képernyős óra (kártyahúzás után) ───── */

function viewFocus(g) {
  const perf = currentPerformer(g);
  const mine = iControl(perf);
  const host = isHost();
  const row = g.card.rows[g.card.row];
  const timing = g.phase === 'timing';
  const free = noTimer(g);
  let actions = '';
  if (!timing) {
    const seen = canSeeCard(g);
    actions = mine
      ? `<div class="btn-row">
           ${!seen ? '<button class="btn btn-secondary" data-action="showMyCard">Kártya mutatása</button>' : ''}
           <button class="btn btn-primary btn-xl" data-action="startTimer">${free ? 'Indítás' : 'Idő indítása'}</button>
         </div>`
      : `<div class="focus-note"><b>${esc(perf?.name || '')}</b> nézi a kártyát. Mindjárt indul az idő…</div>
         ${host ? '<button class="btn btn-link" data-action="cancelCard">Kártya visszavonása</button>' : ''}`;
  } else {
    const canResult = mine || host;
    const resultBtns = canResult
      ? (free
          ? `<button class="btn btn-ok btn-xl" data-action="success">${ICON.check}Sikerült</button>`
          : `<div class="btn-row">
               <button class="btn btn-fail btn-xl" data-action="result" data-team="">Nem sikerült</button>
               <button class="btn btn-ok btn-xl" data-action="success">${ICON.check}Sikerült</button>
             </div>`)
      : `<div class="focus-note">Az eredményt <b>${esc(perf?.name || '')}</b> rögzíti.</div>`;
    actions = `${mine ? `<button class="btn btn-peek" data-peek>${ICON.eye}Tartsd nyomva a kártyához</button>` : ''}${resultBtns}`;
  }
  return `<div class="focus c-${row.cat}">
    ${gameTop()}
    <div class="focus-who">
      <div class="eyebrow" id="timing-label">${timing ? (free ? 'Nyílt kör — bárki tippelhet!' : 'A csapat tippel') : 'Kártya húzva'}</div>
      ${performerLine(g, perf)}
    </div>
    <div class="focus-main">
      ${free
        ? `<div class="timer focus-timer no-timer">
            <svg viewBox="0 0 100 100"><circle class="timer-ring" cx="50" cy="50" r="45" pathLength="100"/></svg>
            <span class="free-text"><b>∞</b><small>nyílt kör<br>bárki tippelhet</small></span>
          </div>`
        : `<div class="timer focus-timer" id="timer">
            <svg viewBox="0 0 100 100"><circle class="timer-track" cx="50" cy="50" r="45"/><circle id="timer-ring" class="timer-ring" cx="50" cy="50" r="45" pathLength="100"/></svg>
            <span id="timer-num">${g.settings.timer}</span>
          </div>`}
      <div class="focus-pts"><b>${row.pts}</b><span>pont</span></div>
      <div class="focus-cat">${catBadge(row.cat)}</div>
    </div>
    <div class="focus-actions">${actions}</div>
  </div>`;
}

function viewCard(g) {
  const c = g.card;
  return `<div class="card">
    <div class="card-head">
      <span class="card-brand">Active<span class="dot bang">!</span></span>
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
        <button class="btn btn-primary btn-xl" data-action="startTimer">${noTimer(g) ? 'Indítás · nincs idő, bárki tippelhet' : `Idő indítása · ${g.settings.timer} mp`}</button>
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
      <div class="confetti">${Array.from({ length: 24 }, (_, i) => `<i style="--i:${i};--x:${rand(100)};--d:${(rand(20) / 10 + 2).toFixed(1)}s;--h:${['#2F6BFF', '#E5484D', '#1FA855', w.color][i % 4]}"></i>`).join('')}</div>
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
      <button class="menu-item" data-action="toHub">${ICON.back}Vissza a játékokhoz</button>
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
  if (S.screen !== 'game' || !g || g.phase !== 'timing' || !g.timerStart || noTimer(g)) return;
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
    if (lbl) lbl.textContent = 'Lejárt az idő — bárki tippelhet!';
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
  navigator.serviceWorker.register('../sw.js').catch(() => {});
}
