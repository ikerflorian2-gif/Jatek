// Csillagraj — eredeti, rögzített képernyős űrlövöldözős játék.
// Az idegen raj íves pályán berepül, felsorakozik a képernyő tetején, majd egyenként
// vagy csoportosan lecsap a játékosra. Minden 4. hullám „Csillageső" bónuszhullám.
'use strict';

(() => {
  const $ = (id) => document.getElementById(id);
  const cv = $('cv');
  const ctx = cv.getContext('2d');
  const TAU = Math.PI * 2;
  const rand = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const pick = (a) => a[(Math.random() * a.length) | 0];
  const lerp = (a, b, t) => a + (b - a) * t;

  /* ───── Tárolás ───── */
  const store = {
    get(k, d) { try { const v = localStorage.getItem('csr:' + k); return v == null ? d : v; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('csr:' + k, String(v)); } catch (e) { /* privát mód */ } },
  };
  let best = parseInt(store.get('best', '0'), 10) || 0;
  let muted = store.get('mute', '0') === '1';

  /* ───── Elrendezés: logikai játéktér 360 egység széles ───── */
  const LW = 360;
  let LH = 640, S = 1, FX = 0, FY = 0, W = 0, H = 0, DPR = 1;
  let formTop = 70;
  const safe = { t: 0, r: 0, b: 0, l: 0 };

  function layout() {
    DPR = Math.min(2, window.devicePixelRatio || 1);
    W = window.innerWidth; H = window.innerHeight;
    cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
    const sr = $('safe').getBoundingClientRect();
    safe.t = sr.top; safe.l = sr.left; safe.r = Math.max(0, W - sr.right); safe.b = Math.max(0, H - sr.bottom);
    const aw = W - safe.l - safe.r, ah = H - safe.t - safe.b;
    S = aw / LW; LH = ah / S;
    if (LH < 560) { LH = 560; S = ah / LH; }
    if (LH > 800) { LH = 800; }
    FX = safe.l + (aw - LW * S) / 2;
    FY = safe.t + (ah - LH * S) / 2;
    const hud = $('hud');
    const hw = Math.min(LW * S, 560) - 16;
    hud.style.left = (FX + (LW * S - hw) / 2) + 'px';
    hud.style.width = hw + 'px';
    hud.style.top = (FY + 8) + 'px';
    formTop = Math.max(62, (8 + 44) / S + 16);
    if (player) player.y = LH - 46;
  }

  /* ───── Pixel-sprite-ok (saját rajz) ───── */
  const PX = 2;
  function sprite(rows, pal) {
    const h = rows.length, w = rows[0].length;
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d');
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const ch = rows[y][x];
      if (ch !== '.' && pal[ch]) { g.fillStyle = pal[ch]; g.fillRect(x, y, 1, 1); }
    }
    return c;
  }
  const WHITE = new Proxy({}, { get: () => '#FFFFFF' });

  const ROWS = {
    ship: [
      '......c......',
      '.....cbc.....',
      '.....bdb.....',
      '....abdba....',
      '....abbba....',
      '...aabcbaa...',
      '.a.abbcbba.a.',
      '.b.abbbbba.b.',
      '.babbcbcbbab.',
      'abbbbbbbbbbba',
      'aab.aabaa.baa',
      'aa...a.a...aa',
    ],
    L: [[
      '...aaaaa...',
      '..abbbbba..',
      '.abbbbbbba.',
      '.bccbbbccb.',
      '.bcdbbbcdb.',
      '.bbbbbbbbb.',
      '..b.b.b.b..',
      '.b..b.b..b.',
      'b..b...b..b',
    ], [
      '...aaaaa...',
      '..abbbbba..',
      '.abbbbbbba.',
      '.bccbbbccb.',
      '.bcdbbbcdb.',
      '.bbbbbbbbb.',
      '..b.b.b.b..',
      '..b.b.b.b..',
      '.b.b...b.b.',
    ]],
    K: [[
      'b.........b',
      'bb.......bb',
      '.bb.aaa.bb.',
      '..babcbab..',
      '...bcdcb...',
      '..babcbab..',
      '.bb.aba.bb.',
      'bb...a...bb',
      '...........',
    ], [
      '...........',
      '...........',
      '....aaa....',
      'bbbabcbabbb',
      'bb.bcdcb.bb',
      'b.babcbab.b',
      'b..b.a.b..b',
      '....a.a....',
      '...........',
    ]],
    P: [[
      '..a.......a..',
      '...a.....a...',
      '...aaaaaaa...',
      '..abbcccbba..',
      '.abdbcccbdba.',
      'abbbbbbbbbbba',
      'abcbcbcbcbcba',
      'abbbbbbbbbbba',
      '.ab.ab.ba.ba.',
      '.a..a...a..a.',
    ], [
      '...a.....a...',
      '..a.......a..',
      '...aaaaaaa...',
      '..abbcccbba..',
      '.abdbcccbdba.',
      'abbbbbbbbbbba',
      'abcbcbcbcbcba',
      'abbbbbbbbbbba',
      '.ba.ab.ba.ab.',
      'a..a.....a..a',
    ]],
    S: [[
      '....a....',
      '...aba...',
      '..abcba..',
      'aabcccbaa',
      '.abcccba.',
      'aabcccbaa',
      '..abcba..',
      '...aba...',
      '....a....',
    ], [
      'a.......a',
      '.ab...ba.',
      '..abcba..',
      '..bcccb..',
      '..bcccb..',
      '..bcccb..',
      '..abcba..',
      '.ab...ba.',
      'a.......a',
    ]],
  };
  const PAL = {
    ship: { a: '#0E7490', b: '#22D3EE', c: '#E0F2FE', d: '#F472B6' },
    L: { a: '#15803D', b: '#4ADE80', c: '#F0FDF4', d: '#052E16' },
    K: { a: '#9A3412', b: '#FB923C', c: '#FDE68A', d: '#DC2626' },
    P: { a: '#1E40AF', b: '#3B82F6', c: '#BFDBFE', d: '#FACC15' },
    P2: { a: '#6B21A8', b: '#C084FC', c: '#F3E8FF', d: '#FACC15' },
    S: { a: '#B45309', b: '#FACC15', c: '#FEF9C3' },
  };
  const SPR = {
    ship: sprite(ROWS.ship, PAL.ship),
    L: ROWS.L.map((r) => sprite(r, PAL.L)),
    K: ROWS.K.map((r) => sprite(r, PAL.K)),
    P: ROWS.P.map((r) => sprite(r, PAL.P)),
    P2: ROWS.P.map((r) => sprite(r, PAL.P2)),
    S: ROWS.S.map((r) => sprite(r, PAL.S)),
  };
  const FLASH = {
    L: ROWS.L.map((r) => sprite(r, WHITE)), K: ROWS.K.map((r) => sprite(r, WHITE)),
    P: ROWS.P.map((r) => sprite(r, WHITE)), S: ROWS.S.map((r) => sprite(r, WHITE)),
  };

  const TYPES = {
    L: { hp: 1, pts: 50, dpts: 100, r: 10, color: '#4ADE80' },
    K: { hp: 1, pts: 80, dpts: 160, r: 10, color: '#FB923C' },
    P: { hp: 2, pts: 150, dpts: 400, r: 12, color: '#60A5FA' },
    S: { hp: 1, pts: 100, dpts: 100, r: 9, color: '#FACC15' },
  };

  /* ───── Hang (WebAudio szintetizátor) ───── */
  let AC = null, master = null, noiseBuf = null;
  function unlockAudio() {
    if (!AC) {
      try {
        AC = new (window.AudioContext || window.webkitAudioContext)();
        master = AC.createGain(); master.gain.value = 0.55; master.connect(AC.destination);
        noiseBuf = AC.createBuffer(1, AC.sampleRate | 0, AC.sampleRate);
        const d = noiseBuf.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      } catch (e) { AC = null; }
    }
    if (AC && AC.state === 'suspended') AC.resume().catch(() => {});
  }
  function tone(f0, f1, dur, type, vol, delay) {
    if (!AC || muted) return;
    const t = AC.currentTime + (delay || 0);
    const o = AC.createOscillator(), g = AC.createGain();
    o.type = type || 'square';
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(master);
    o.start(t); o.stop(t + dur + 0.03);
  }
  function noise(dur, vol, f0, f1, delay) {
    if (!AC || muted) return;
    const t = AC.currentTime + (delay || 0);
    const src = AC.createBufferSource(); src.buffer = noiseBuf;
    const f = AC.createBiquadFilter(); f.type = 'lowpass';
    f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t + dur);
    const g = AC.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(master);
    src.start(t, Math.random() * 0.5); src.stop(t + dur + 0.03);
  }
  const SFX = {
    shoot() { tone(1500, 520, 0.075, 'square', 0.035); },
    hit() { tone(700, 1400, 0.06, 'triangle', 0.12); },
    boom() { noise(0.28, 0.3, 3200, 160); tone(260, 55, 0.2, 'square', 0.04); },
    pboom() { noise(1.0, 0.45, 2600, 60); tone(240, 35, 0.8, 'sawtooth', 0.1); },
    power() { [523, 659, 784, 1046].forEach((f, i) => tone(f, f * 1.01, 0.09, 'square', 0.05, i * 0.06)); },
    life() { [660, 880, 990, 1320, 1760].forEach((f, i) => tone(f, f, 0.1, 'triangle', 0.12, i * 0.07)); },
    stage() { [440, 554, 659, 554, 740, 880].forEach((f, i) => tone(f, f, 0.12, 'triangle', 0.1, i * 0.1)); },
    shieldOff() { tone(900, 200, 0.3, 'sawtooth', 0.06); },
    dive() { tone(900, 300, 0.4, 'sine', 0.035); },
    eshot() { tone(380, 240, 0.08, 'triangle', 0.04); },
    perfect() { [523, 659, 784, 1046, 784, 1046, 1318].forEach((f, i) => tone(f, f, 0.12, 'square', 0.06, i * 0.09)); },
  };

  /* ───── Pályák (Catmull–Rom spline-ok) ───── */
  function buildPath(pts) {
    const P = [pts[0]].concat(pts, [pts[pts.length - 1]]);
    const xs = [], ys = [];
    for (let i = 1; i < P.length - 2; i++) {
      const p0 = P[i - 1], p1 = P[i], p2 = P[i + 1], p3 = P[i + 2];
      const N = 14;
      for (let j = 0; j < N; j++) {
        const t = j / N, t2 = t * t, t3 = t2 * t;
        xs.push(0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3));
        ys.push(0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3));
      }
    }
    const last = pts[pts.length - 1];
    xs.push(last[0]); ys.push(last[1]);
    const ls = [0];
    for (let i = 1; i < xs.length; i++) ls.push(ls[i - 1] + Math.hypot(xs[i] - xs[i - 1], ys[i] - ys[i - 1]));
    return { xs, ys, ls, total: ls[ls.length - 1] };
  }
  function followPath(e) {
    const p = e.path;
    if (e.d <= 0) { e.x = p.xs[0]; e.y = p.ys[0]; return false; }
    if (e.d >= p.total) { e.x = p.xs[p.xs.length - 1]; e.y = p.ys[p.ys.length - 1]; return true; }
    while (e.pi < p.ls.length - 2 && p.ls[e.pi + 1] < e.d) e.pi++;
    const seg = p.ls[e.pi + 1] - p.ls[e.pi] || 1;
    const t = (e.d - p.ls[e.pi]) / seg;
    e.x = lerp(p.xs[e.pi], p.xs[e.pi + 1], t);
    e.y = lerp(p.ys[e.pi], p.ys[e.pi + 1], t);
    return false;
  }

  // Berepülő pályák (bal oldali változat; a jobb oldali tükrözött). y referencia: 640 magas tér.
  const ENTRY = [
    [[-24, 40], [60, 90], [150, 190], [230, 260], [262, 200], [212, 150], [150, 170]],
    [[130, -24], [130, 80], [92, 220], [72, 318], [122, 368], [182, 328], [170, 250]],
    [[-24, 330], [90, 300], [170, 240], [182, 160], [122, 128], [80, 178], [122, 220]],
    [[96, -24], [60, 60], [80, 140], [200, 180], [282, 250], [232, 310], [160, 280]],
    [[-24, 180], [110, 200], [210, 120], [260, 60], [300, 140], [220, 260], [140, 230]],
  ];
  // Csillageső: átrepülő pályák, a képernyőn kívül érnek véget
  const FLY = [
    [[-24, 60], [80, 120], [180, 260], [262, 200], [202, 120], [120, 200], [180, 330], [390, 300]],
    [[180, -24], [180, 120], [100, 220], [140, 300], [240, 260], [222, 160], [100, 120], [-34, 180]],
    [[-24, 360], [120, 300], [200, 200], [150, 120], [90, 170], [160, 250], [262, 160], [300, -34]],
    [[60, -24], [90, 100], [262, 140], [300, 240], [200, 320], [90, 260], [150, 160], [394, 80]],
    [[-24, 210], [292, 210], [300, 110], [64, 100], [56, 300], [300, 310], [394, 390]],
  ];
  function scalePath(tpl, mirror) {
    const ky = clamp((LH - 120) / 520, 0.85, 1.22);
    return tpl.map((p) => [mirror ? LW - p[0] : p[0], p[1] * ky]);
  }

  // Alakzatok (saját): P = Páncélos, K = Kaszás, L = Lebegő
  const PATTERNS = [
    ['...PP...', '..KKKK..', '.KKKKKK.', 'LLLLLLLL', '.LLLLLL.'],
    ['P......P', '.PK..KP.', 'KKKKKKKK', 'LLLLLLLL', 'LLL..LLL'],
    ['..PPPP..', '.KKKKKK.', 'KKKKKKKK', 'LLLLLLLL', 'LLLLLLLL'],
    ['P.P..P.P', 'KKKKKKKK', '.KKKKKK.', 'LLLLLLLL', '.LL..LL.'],
    ['.P.PP.P.', 'KKK..KKK', 'KKKKKKKK', 'LLLLLLLL', 'LLLLLLLL'],
  ];
  const COLS = 8, DX = 34, DY = 28;

  /* ───── Játékállapot ───── */
  let state = 'menu';           // menu | play | paused | over
  let player = null;
  let enemies = [], pBullets = [], eBullets = [], parts = [], rings = [], texts = [], caps = [];
  let score = 0, lives = 3, stage = 0, stageT = 0, challenge = false;
  let phase = 'intro', phaseT = 0;     // intro | fight | clear | result
  let diveTimer = 3, formFireTimer = 4, swayT = 0, breath = 0, breathT = 0, formCX = LW / 2;
  let challengeHits = 0, challengeTotal = 0, resultInfo = null;
  let nextLifeIdx = 0; const LIFE_AT = [20000, 70000, 150000, 300000];
  let warp = 1, shake = 0, animT = 0, overT = -1, timeScale = 1, god = false;
  let introText = '';
  const keys = { left: false, right: false, fire: false };
  let ptr = null;
  const GAIN = 1.35;

  function newPlayer() {
    return { x: LW / 2, y: LH - 46, alive: true, inv: 2, deadT: 0, cd: 0, shield: 0, shieldT: 0, dbl: 0, rapid: 0, tilt: 0 };
  }

  function startGame() {
    unlockAudio();
    score = 0; lives = 3; stage = 0; nextLifeIdx = 0; overT = -1;
    player = newPlayer();
    pBullets = []; eBullets = []; parts = []; rings = []; texts = []; caps = [];
    nextStage();
    setState('play');
    updateHud(true);
  }

  function nextStage() {
    stage++;
    enemies = []; eBullets = []; stageT = 0;
    challenge = stage % 4 === 3;
    phase = 'intro'; phaseT = 0; warp = 5;
    breath = 0; breathT = 0; swayT = 0;
    diveTimer = 2.5; formFireTimer = 5;
    introText = challenge ? 'CSILLAGESŐ' : stage + '. HULLÁM';
    SFX.stage();
    const T0 = 1.9;
    if (challenge) {
      challengeHits = 0; challengeTotal = 0;
      const spd = Math.min(300, 225 + stage * 4);
      for (let g = 0; g < 5; g++) {
        const tpl = FLY[(g + stage) % FLY.length];
        const twin = g % 2 === 1;
        for (let i = 0; i < 8; i++) {
          const mirror = twin ? i >= 4 : g % 4 === 2;
          const k = twin ? i % 4 : i;
          const e = makeEnemy('S', 0, 0);
          e.path = buildPath(scalePath(tpl, mirror));
          e.start = T0 + g * 2.7 + k * 0.15;
          e.spd = spd; e.after = 'exit';
          enemies.push(e); challengeTotal++;
        }
      }
      return;
    }
    const pat = PATTERNS[(stage - 1 - Math.floor((stage + 1) / 4)) % PATTERNS.length];
    const rowsGroups = [[0, 1], [2], [3], [4]];
    const groups = [];
    for (const rg of rowsGroups) {
      let g = [];
      for (const r of rg) for (let c = 0; c < COLS; c++) { const t = pat[r][c]; if (t !== '.') g.push({ c, r, t }); }
      while (g.length > 8) { groups.push(g.slice(0, 8)); g = g.slice(8); }
      if (g.length) groups.push(g);
    }
    const spd = Math.min(290, 200 + stage * 6);
    const gap = Math.max(1.55, 2.35 - stage * 0.06);
    const shotChance = stage >= 2 ? Math.min(0.4, 0.06 * stage) : 0;
    groups.forEach((g, gi) => {
      const tpl = ENTRY[(gi + stage * 2) % ENTRY.length];
      const twin = g.length >= 6;
      const left = g.filter((s) => s.c < COLS / 2), right = g.filter((s) => s.c >= COLS / 2);
      const trains = twin ? [[left, false], [right, true]] : [[g, gi % 2 === 1]];
      for (const [list, mirror] of trains) {
        const path = scalePath(tpl, mirror);
        list.forEach((s, k) => {
          const e = makeEnemy(s.t, s.c, s.r);
          e.path = buildPath(path);
          e.start = T0 + gi * gap + k * 0.13;
          e.spd = spd; e.after = 'home';
          e.entryShot = Math.random() < shotChance;
          enemies.push(e);
        });
      }
    });
  }

  function makeEnemy(type, c, r) {
    const T = TYPES[type];
    return { type, c, r, hp: T.hp, state: 'wait', x: -100, y: -100, ang: 0, path: null, d: 0, pi: 0, spd: 200,
      start: 0, after: 'home', shots: 0, nextShot: 0, flash: 0, entryShot: false, escorts: null, leader: null, ph: Math.random() * TAU };
  }

  function slotPos(e) {
    const sp = 1 + breath * 0.1 * (0.5 - 0.5 * Math.cos(breathT));
    return [formCX + (e.c - (COLS - 1) / 2) * DX * sp, formTop + e.r * DY * (1 + (sp - 1) * 0.7)];
  }

  /* ───── Lövések ───── */
  function fireEnemy(e, aimed) {
    if (!player.alive || eBullets.length > 14) return;
    const dy = player.y - e.y;
    if (dy < 50) return;
    const vy = Math.min(250, 150 + stage * 7);
    let vx = 0;
    if (aimed) vx = clamp((player.x + rand(-14, 14) - e.x) / dy * vy, -vy * 0.55, vy * 0.55);
    eBullets.push({ x: e.x, y: e.y + 8, vx, vy });
    SFX.eshot();
  }
  function firePlayer() {
    const max = player.rapid > 0 ? 6 : 3;
    if (pBullets.length >= (player.dbl > 0 ? max * 2 : max)) return;
    const vy = -540;
    if (player.dbl > 0) {
      pBullets.push({ x: player.x - 7, y: player.y - 8, vy });
      pBullets.push({ x: player.x + 7, y: player.y - 8, vy });
    } else pBullets.push({ x: player.x, y: player.y - 14, vy });
    player.cd = player.rapid > 0 ? 0.12 : 0.24;
    SFX.shoot();
  }

  /* ───── Lecsapás ───── */
  function startDive(e) {
    const sg = e.x < LW / 2 ? -1 : 1;
    const px = player.x;
    const cx = (x) => clamp(x, 16, LW - 16);
    let pts;
    if (e.type === 'L') {
      pts = [[e.x, e.y], [e.x + sg * 20, e.y - 24], [e.x + sg * 44, e.y], [cx(lerp(e.x, px, 0.6)), LH * 0.5],
        [cx(px + rand(-30, 30)), LH * 0.75], [cx(px - sg * rand(40, 90)), LH * 0.62], [cx(px - sg * rand(60, 120)), LH * 0.36]];
      e.after = 'home';
    } else if (e.type === 'K') {
      const z = rand(50, 75);
      pts = [[e.x, e.y], [e.x + sg * 20, e.y - 24], [e.x + sg * 44, e.y], [cx(px + z), LH * 0.4],
        [cx(px - z), LH * 0.56], [cx(px + z * 0.7), LH * 0.72], [cx(px + rand(-50, 50)), LH * 0.88], [cx(px + rand(-80, 80)), LH + 40]];
      e.after = 'wrap';
    } else {
      pts = [[e.x, e.y], [e.x + sg * 22, e.y - 26], [e.x + sg * 46, e.y + 4], [cx(lerp(e.x, px, 0.5)), LH * 0.45],
        [cx(px + rand(-24, 24)), LH * 0.8], [cx(px + rand(-80, 80)), LH + 40]];
      e.after = 'wrap';
    }
    const dSpd = Math.min(265, 165 + stage * 8);
    e.path = buildPath(pts); e.d = 0; e.pi = 0; e.state = 'dive';
    e.spd = dSpd * (e.type === 'K' ? 1.12 : e.type === 'P' ? 0.92 : 1);
    e.shots = (e.type === 'L' ? 1 : 2) + (stage >= 5 ? 1 : 0) + (stage >= 9 ? 1 : 0);
    e.nextShot = rand(0.35, 0.9);
    e.escorts = null;
    if (e.type === 'P') {
      // a Páncélost az alatta lévő sorból legfeljebb két Kaszás kíséri
      const cand = enemies.filter((o) => o.state === 'form' && o.type === 'K' && Math.abs(o.c - e.c) <= 1 && o.r <= e.r + 2);
      cand.sort((a, b) => Math.abs(a.c - e.c) - Math.abs(b.c - e.c));
      e.escorts = [];
      cand.slice(0, 2).forEach((o, i) => {
        const ox = (i === 0 ? -1 : 1) * 22;
        o.path = buildPath(pts.map((p, j) => (j === 0 ? [o.x, o.y] : [p[0] + ox, p[1] + (j > 2 ? 6 : 0)])));
        o.d = 0; o.pi = 0; o.state = 'dive'; o.spd = e.spd; o.after = 'wrap';
        o.shots = 1; o.nextShot = rand(0.5, 1.1); o.leader = e;
        e.escorts.push(o);
      });
      e.escortsTotal = e.escorts.length;
    }
    SFX.dive();
  }

  /* ───── Találatok ───── */
  function addScore(n) {
    score += n;
    if (nextLifeIdx < LIFE_AT.length && score >= LIFE_AT[nextLifeIdx]) {
      nextLifeIdx++; lives++; SFX.life();
      texts.push({ x: LW / 2, y: LH * 0.55, txt: '+1 ÉLET', life: 1.6, max: 1.6, big: true, color: '#F472B6' });
    }
    updateHud();
  }
  function explode(x, y, color, n, big) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, sp = rand(30, big ? 190 : 140);
      parts.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: rand(0.35, big ? 1.1 : 0.7), max: 1, c: Math.random() < 0.35 ? '#FFFFFF' : color, s: Math.random() < 0.3 ? 3 : 2 });
    }
    rings.push({ x, y, r: 4, life: 0.35, max: 0.35, c: color });
  }
  function hitEnemy(e) {
    e.hp--;
    if (e.hp > 0) { e.flash = 0.12; SFX.hit(); addScore(10); return; }
    const T = TYPES[e.type];
    let pts = e.state === 'form' ? T.pts : T.dpts;
    if (e.type === 'P' && e.state === 'dive' && e.escortsTotal && e.escorts.every((o) => o.state === 'dead')) pts = 1000;
    if (e.type === 'S') { challengeHits++; pts = 100; }
    e.state = 'dead';
    if (e.escorts) e.escorts.forEach((o) => { o.leader = null; });
    addScore(pts);
    explode(e.x, e.y, T.color, e.type === 'P' ? 26 : 16, e.type === 'P');
    SFX.boom();
    shake = Math.max(shake, e.type === 'P' ? 3 : 1.5);
    if (pts >= 100 && e.type !== 'S') texts.push({ x: e.x, y: e.y, txt: String(pts), life: 0.9, max: 0.9, color: pts >= 1000 ? '#FACC15' : '#E4E4E7' });
    if (!challenge && caps.length === 0) {
      const ch = e.type === 'P' ? 0.3 : e.state === 'dive' ? 0.07 : 0.045;
      if (Math.random() < ch) {
        const r = Math.random();
        const kind = r < 0.35 ? 'dbl' : r < 0.65 ? 'shield' : r < 0.92 ? 'rapid' : 'life';
        caps.push({ x: clamp(e.x, 20, LW - 20), y: e.y, kind, t: 0 });
      }
    }
  }
  function killPlayer() {
    if (god) return;
    if (player.shield) {
      player.shield = 0; player.shieldT = 0; player.inv = 1.2; SFX.shieldOff();
      rings.push({ x: player.x, y: player.y, r: 10, life: 0.5, max: 0.5, c: '#38BDF8' });
      return;
    }
    player.alive = false; player.deadT = 0; player.dbl = 0; player.rapid = 0;
    lives--;
    explode(player.x, player.y, '#22D3EE', 40, true);
    explode(player.x, player.y, '#F472B6', 20, true);
    shake = 8;
    SFX.pboom();
    updateHud();
  }

  /* ───── Frissítés ───── */
  function update(dt) {
    animT += dt; stageT += dt; phaseT += dt;
    warp = Math.max(1, warp - dt * 3);
    shake = Math.max(0, shake - dt * 20);

    // játékos
    const pl = player;
    pl.y = LH - 46;
    if (pl.alive) {
      const kd = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
      const ox = pl.x;
      if (kd) pl.x = clamp(pl.x + kd * 230 * dt, 14, LW - 14);
      pl.inv = Math.max(0, pl.inv - dt);
      pl.cd -= dt;
      if ((ptr || keys.fire) && pl.cd <= 0 && phase !== 'result') firePlayer();
      pl.dbl = Math.max(0, pl.dbl - dt);
      pl.rapid = Math.max(0, pl.rapid - dt);
      if (pl.shield) { pl.shieldT -= dt; if (pl.shieldT <= 0) { pl.shield = 0; SFX.shieldOff(); } }
      pl.tilt = lerp(pl.tilt, clamp((pl.x - (pl.lastX == null ? pl.x : pl.lastX)) / Math.max(dt, 0.001) / 400, -1, 1), Math.min(1, dt * 12));
      pl.lastX = pl.x;
      void ox;
    } else {
      pl.deadT += dt;
      if (lives <= 0) {
        if (pl.deadT > 2 && overT < 0) { overT = 0; gameOver(); return; }
      } else {
        const calm = !enemies.some((e) => e.state === 'dive') && eBullets.length === 0;
        if ((pl.deadT > 2 && calm) || pl.deadT > 4.5) {
          pl.alive = true; pl.inv = 2.2; pl.x = LW / 2; pl.lastX = pl.x; pl.cd = 0.3;
        }
      }
    }

    // raj mozgása
    swayT += dt;
    const entering = enemies.some((e) => e.state === 'wait' || e.state === 'path');
    if (!entering && !challenge) breath = Math.min(1, breath + dt * 0.5);
    if (breath > 0) breathT += dt * 1.25;
    formCX = LW / 2 + Math.sin(swayT * 0.55) * 26 * (1 - breath * 0.45);

    for (const e of enemies) updateEnemy(e, dt);

    // lecsapások ütemezése
    if (!challenge && phase === 'fight' && pl.alive && !entering) {
      const inForm = enemies.filter((e) => e.state === 'form');
      const divers = enemies.filter((e) => e.state === 'dive').length;
      const alive = enemies.filter((e) => e.state !== 'dead').length;
      const maxD = Math.min(1 + Math.ceil(stage / 2), 5) + (alive <= 6 ? 2 : 0);
      diveTimer -= dt;
      if (diveTimer <= 0 && inForm.length && divers < maxD) {
        let e = pick(inForm);
        if (Math.random() < 0.3) { const ps = inForm.filter((o) => o.type === 'P'); if (ps.length) e = pick(ps); }
        startDive(e);
        const base = Math.max(0.55, 2.1 - stage * 0.12);
        diveTimer = base * rand(0.6, 1.25) * (alive <= 6 ? 0.5 : 1);
      }
      if (stage >= 4) {
        formFireTimer -= dt;
        if (formFireTimer <= 0 && inForm.length) {
          fireEnemy(pick(inForm), false);
          formFireTimer = Math.max(0.9, 3.4 - stage * 0.15) * rand(0.6, 1.3);
        }
      }
    }

    // lövedékek
    for (const b of pBullets) b.y += b.vy * dt;
    pBullets = pBullets.filter((b) => b.y > -20);
    for (const b of eBullets) { b.x += b.vx * dt; b.y += b.vy * dt; }
    eBullets = eBullets.filter((b) => b.y < LH + 20 && b.x > -20 && b.x < LW + 20);

    // ütközések: játékos lövedéke ↔ ellenség
    for (const b of pBullets) {
      for (const e of enemies) {
        if (e.state === 'wait' || e.state === 'dead' || e.state === 'gone') continue;
        const r = TYPES[e.type].r;
        if (Math.abs(b.x - e.x) < r * 0.85 + 2 && b.y - 7 < e.y + r * 0.8 && b.y + 7 + 9 > e.y - r * 0.8) {
          b.y = -999; hitEnemy(e); break;
        }
      }
    }
    pBullets = pBullets.filter((b) => b.y > -900);

    if (pl.alive && pl.inv <= 0) {
      for (const b of eBullets) {
        if (Math.abs(b.x - pl.x) < 7 && Math.abs(b.y - (pl.y + 2)) < 10) { b.y = LH + 999; killPlayer(); break; }
      }
      if (pl.alive) {
        for (const e of enemies) {
          if (e.state !== 'dive' && e.state !== 'path' && e.state !== 'home') continue;
          if (Math.hypot(e.x - pl.x, e.y - pl.y) < TYPES[e.type].r + 7) {
            const hp = e.hp; e.hp = 1; hitEnemy(e); void hp;
            killPlayer(); break;
          }
        }
      }
    }

    // kapszulák
    for (const c of caps) {
      c.t += dt; c.y += 72 * dt;
      if (pl.alive && Math.abs(c.x - pl.x) < 20 && Math.abs(c.y - pl.y) < 18) {
        c.y = LH + 999;
        SFX.power();
        let label = '';
        if (c.kind === 'dbl') { pl.dbl = 18; label = 'DUPLA LÖVÉS'; }
        else if (c.kind === 'rapid') { pl.rapid = 15; label = 'GYORSTÜZELÉS'; }
        else if (c.kind === 'shield') { pl.shield = 1; pl.shieldT = 20; label = 'PAJZS'; }
        else { lives++; label = '+1 ÉLET'; updateHud(); }
        texts.push({ x: pl.x, y: pl.y - 30, txt: label, life: 1.2, max: 1.2, color: POW[c.kind].c });
      }
    }
    caps = caps.filter((c) => c.y < LH + 30);

    // részecskék
    for (const p of parts) { p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.97; p.vy *= 0.97; p.life -= dt; }
    parts = parts.filter((p) => p.life > 0);
    for (const r of rings) { r.r += 120 * dt; r.life -= dt; }
    rings = rings.filter((r) => r.life > 0);
    for (const t of texts) { t.y -= 22 * dt; t.life -= dt; }
    texts = texts.filter((t) => t.life > 0);

    // fázisok
    if (phase === 'intro' && phaseT > 1.8) { phase = 'fight'; phaseT = 0; }
    const remaining = enemies.some((e) => e.state !== 'dead' && e.state !== 'gone');
    if (phase === 'fight' && !remaining) {
      if (challenge) {
        phase = 'result'; phaseT = 0;
        const perfect = challengeHits === challengeTotal;
        const bonus = challengeHits * 100 + (perfect ? 5000 : 0);
        resultInfo = { hits: challengeHits, total: challengeTotal, bonus, perfect };
        if (perfect) SFX.perfect();
        addScore(bonus);
      } else { phase = 'clear'; phaseT = 0; }
    }
    if ((phase === 'clear' && phaseT > 1.6) || (phase === 'result' && phaseT > 3.2)) {
      if (pl.alive || lives > 0) nextStage();
    }
  }

  function angTo(a, b, k) {
    let d = b - a;
    while (d > Math.PI) d -= TAU;
    while (d < -Math.PI) d += TAU;
    return a + d * k;
  }

  function updateEnemy(e, dt) {
    if (e.flash > 0) e.flash -= dt;
    if (e.state === 'dead' || e.state === 'gone') return;
    const ox = e.x, oy = e.y;
    if (e.state === 'wait') {
      if (stageT >= e.start) { e.state = 'path'; e.d = 0; e.pi = 0; followPath(e); }
      return;
    }
    if (e.state === 'path' || e.state === 'dive') {
      e.d += e.spd * dt;
      const done = followPath(e);
      if (e.state === 'path' && e.entryShot && e.d > e.path.total * 0.35 && player.alive) { e.entryShot = false; fireEnemy(e, true); }
      if (e.state === 'dive' && e.shots > 0 && e.y > formTop + 30 && e.y < LH * 0.64) {
        e.nextShot -= dt;
        if (e.nextShot <= 0) { e.shots--; e.nextShot = rand(0.25, 0.6); fireEnemy(e, true); }
      }
      if (done) {
        if (e.after === 'exit') { e.state = 'gone'; return; }
        if (e.after === 'wrap') {
          const sp = slotPos(e); e.x = sp[0]; e.y = -26; e.ang = Math.PI;
          e.leader = null;
        }
        e.state = 'home';
      }
    } else if (e.state === 'home') {
      const sp = slotPos(e);
      const dx = sp[0] - e.x, dy = sp[1] - e.y, dd = Math.hypot(dx, dy);
      const step = e.spd * dt;
      if (dd <= step || dd < 1) { e.x = sp[0]; e.y = sp[1]; e.state = 'form'; }
      else { e.x += dx / dd * step; e.y += dy / dd * step; }
    } else if (e.state === 'form') {
      const sp = slotPos(e); e.x = sp[0]; e.y = sp[1];
    }
    const mx = e.x - ox, my = e.y - oy;
    if (e.state === 'form') e.ang = angTo(e.ang, 0, Math.min(1, dt * 8));
    else if (mx * mx + my * my > 0.0004) e.ang = angTo(e.ang, Math.atan2(my, mx) + Math.PI / 2, Math.min(1, dt * 14));
  }

  /* ───── Rajzolás ───── */
  const stars = [];
  for (let i = 0; i < 110; i++) stars.push({ x: Math.random() * LW, y: Math.random() * 800, z: Math.random() < 0.6 ? 1 : Math.random() < 0.7 ? 2 : 3, tw: Math.random() * TAU });
  const STAR_C = ['', '#52525B', '#A1A1AA', '#E4E4E7'];
  function updateStars(dt) {
    for (const s of stars) {
      s.y += (8 + s.z * 14) * warp * dt;
      if (s.y > LH) { s.y -= LH + 4; s.x = Math.random() * LW; }
      s.tw += dt * 3;
    }
  }

  const POW = {
    dbl: { c: '#E879F9', d: '#701A75' },
    shield: { c: '#38BDF8', d: '#0C4A6E' },
    rapid: { c: '#FACC15', d: '#713F12' },
    life: { c: '#F472B6', d: '#831843' },
  };
  function drawCapsule(g, kind, x, y, sc) {
    const p = POW[kind];
    g.save(); g.translate(x, y); g.scale(sc, sc);
    g.fillStyle = p.d; roundRect(g, -11, -6.5, 22, 13, 6.5); g.fill();
    g.strokeStyle = p.c; g.lineWidth = 1.5; roundRect(g, -11, -6.5, 22, 13, 6.5); g.stroke();
    g.fillStyle = p.c; g.strokeStyle = p.c;
    if (kind === 'dbl') { g.fillRect(-4, -4, 2, 8); g.fillRect(2, -4, 2, 8); }
    else if (kind === 'shield') { g.beginPath(); g.moveTo(-4, -4); g.lineTo(4, -4); g.lineTo(4, 0); g.quadraticCurveTo(4, 3.5, 0, 4.5); g.quadraticCurveTo(-4, 3.5, -4, 0); g.closePath(); g.fill(); }
    else if (kind === 'rapid') { g.beginPath(); g.moveTo(1.5, -5); g.lineTo(-3.5, 0.8); g.lineTo(-0.2, 0.8); g.lineTo(-1.5, 5); g.lineTo(3.5, -0.8); g.lineTo(0.2, -0.8); g.closePath(); g.fill(); }
    else { g.beginPath(); g.moveTo(0, 4); g.bezierCurveTo(-6, 0, -4, -5, 0, -2); g.bezierCurveTo(4, -5, 6, 0, 0, 4); g.fill(); }
    g.restore();
  }
  function roundRect(g, x, y, w, h, r) {
    g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
  }
  function drawSprite(img, x, y, ang) {
    const w = img.width * PX, h = img.height * PX;
    if (ang) { ctx.save(); ctx.translate(x, y); ctx.rotate(ang); ctx.drawImage(img, -w / 2, -h / 2, w, h); ctx.restore(); }
    else ctx.drawImage(img, Math.round((x - w / 2) * 2) / 2, Math.round((y - h / 2) * 2) / 2, w, h);
  }

  function render() {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.fillStyle = '#050509'; ctx.fillRect(0, 0, W, H);
    const sx = shake ? rand(-shake, shake) : 0, sy = shake ? rand(-shake, shake) : 0;
    ctx.setTransform(DPR * S, 0, 0, DPR * S, DPR * (FX + sx), DPR * (FY + sy));
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, LW, LH); ctx.clip();
    const bg = ctx.createLinearGradient(0, 0, 0, LH);
    bg.addColorStop(0, '#0B0B16'); bg.addColorStop(1, '#0F0F13');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, LW, LH);
    ctx.imageSmoothingEnabled = false;

    for (const s of stars) {
      if (s.y > LH) continue;
      ctx.globalAlpha = s.z === 3 ? 0.6 + 0.4 * Math.sin(s.tw) : 1;
      ctx.fillStyle = STAR_C[s.z];
      const len = warp > 1.3 ? s.z * warp * 1.4 : 0;
      ctx.fillRect(s.x, s.y - len, s.z === 3 ? 1.6 : 1.1, (s.z === 3 ? 1.6 : 1.1) + len);
    }
    ctx.globalAlpha = 1;

    if (state !== 'menu' && player) {
      // ellenségek
      for (const e of enemies) {
        if (e.state === 'wait' || e.state === 'dead' || e.state === 'gone') continue;
        const fast = e.state !== 'form';
        const fr = ((animT + e.ph) * (fast ? 6 : 2.4) | 0) % 2;
        let img;
        if (e.flash > 0) img = FLASH[e.type][fr];
        else if (e.type === 'P' && e.hp < 2) img = SPR.P2[fr];
        else img = SPR[e.type][fr];
        drawSprite(img, e.x, e.y, Math.abs(e.ang) > 0.02 ? e.ang : 0);
      }
      // kapszulák
      for (const c of caps) drawCapsule(ctx, c.kind, c.x + Math.sin(c.t * 4) * 3, c.y, 1);
      // lövedékek
      for (const b of pBullets) {
        ctx.fillStyle = 'rgba(34,211,238,.35)'; ctx.fillRect(b.x - 2.5, b.y - 1, 5, 12);
        ctx.fillStyle = '#E0F2FE'; ctx.fillRect(b.x - 1, b.y, 2, 10);
      }
      for (const b of eBullets) {
        ctx.fillStyle = 'rgba(244,63,94,.4)'; ctx.fillRect(b.x - 3, b.y - 3, 6, 6);
        ctx.fillStyle = '#FDA4AF'; ctx.fillRect(b.x - 1.5, b.y - 1.5, 3, 3);
      }
      // játékos
      const pl = player;
      if (pl.alive && !(pl.inv > 0 && ((animT * 12) | 0) % 2)) {
        const fl = 3 + Math.sin(animT * 40) * 1.5 + (Math.random() * 1.5);
        ctx.fillStyle = '#FDBA74';
        ctx.fillRect(pl.x - 5, pl.y + 11, 2, fl); ctx.fillRect(pl.x + 3, pl.y + 11, 2, fl);
        ctx.fillStyle = '#FEF3C7';
        ctx.fillRect(pl.x - 5, pl.y + 11, 2, fl * 0.45); ctx.fillRect(pl.x + 3, pl.y + 11, 2, fl * 0.45);
        drawSprite(SPR.ship, pl.x, pl.y, pl.tilt * 0.12);
        if (pl.shield) {
          const blink = pl.shieldT < 3 && ((animT * 8) | 0) % 2;
          if (!blink) {
            ctx.strokeStyle = 'rgba(56,189,248,' + (0.55 + 0.25 * Math.sin(animT * 6)) + ')';
            ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(pl.x, pl.y + 1, 19, 0, TAU); ctx.stroke();
            ctx.fillStyle = 'rgba(56,189,248,.08)'; ctx.fill();
          }
        }
      }
      // részecskék
      for (const p of parts) { ctx.globalAlpha = clamp(p.life * 2, 0, 1); ctx.fillStyle = p.c; ctx.fillRect(p.x - p.s / 2, p.y - p.s / 2, p.s, p.s); }
      ctx.globalAlpha = 1;
      for (const r of rings) {
        ctx.globalAlpha = r.life / r.max; ctx.strokeStyle = r.c; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(r.x, r.y, r.r, 0, TAU); ctx.stroke();
      }
      ctx.globalAlpha = 1;
      // szövegek
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (const t of texts) {
        ctx.globalAlpha = clamp(t.life / t.max * 2, 0, 1);
        ctx.font = (t.big ? '800 18px ' : '700 11px ') + FONT;
        ctx.fillStyle = t.color; ctx.fillText(t.txt, t.x, t.y);
      }
      ctx.globalAlpha = 1;
      drawBanner();
      drawBottomBar();
    }
    ctx.restore();
  }
  const FONT = '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Inter", "Segoe UI", Roboto, sans-serif';

  function drawBanner() {
    const cy = LH * 0.5;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    if (phase === 'intro') {
      const a = clamp(Math.min(phaseT * 4, (1.8 - phaseT) * 3), 0, 1);
      ctx.globalAlpha = a;
      ctx.font = '900 30px ' + FONT;
      ctx.fillStyle = challenge ? '#FACC15' : '#F4F4F5';
      ctx.fillText(introText, LW / 2, cy);
      ctx.font = '600 13px ' + FONT; ctx.fillStyle = '#A1A1AA';
      ctx.fillText(challenge ? 'A szikrák nem lőnek — szedd le mindet!' : (stage === 1 ? 'Jön a raj!' : 'Készülj!'), LW / 2, cy + 28);
      ctx.globalAlpha = 1;
    } else if (phase === 'result' && resultInfo) {
      ctx.globalAlpha = clamp(phaseT * 4, 0, 1);
      ctx.font = '900 26px ' + FONT; ctx.fillStyle = resultInfo.perfect ? '#FACC15' : '#F4F4F5';
      ctx.fillText(resultInfo.perfect ? 'TÖKÉLETES!' : 'CSILLAGESŐ VÉGE', LW / 2, cy - 22);
      ctx.font = '700 15px ' + FONT; ctx.fillStyle = '#E4E4E7';
      ctx.fillText('Találat: ' + resultInfo.hits + ' / ' + resultInfo.total, LW / 2, cy + 8);
      ctx.fillStyle = '#FACC15';
      ctx.fillText('Bónusz: ' + resultInfo.bonus.toLocaleString('hu-HU'), LW / 2, cy + 30);
      ctx.globalAlpha = 1;
    } else if (phase === 'clear') {
      ctx.globalAlpha = clamp(Math.min(phaseT * 4, (1.6 - phaseT) * 3), 0, 1);
      ctx.font = '800 20px ' + FONT; ctx.fillStyle = '#4ADE80';
      ctx.fillText('Hullám teljesítve!', LW / 2, cy);
      ctx.globalAlpha = 1;
    }
    if (player && !player.alive && lives > 0 && player.deadT > 0.6) {
      ctx.font = '700 15px ' + FONT; ctx.fillStyle = '#A1A1AA';
      ctx.fillText('Készülj… ' + (lives === 1 ? 'utolsó hajó!' : lives + ' hajó maradt'), LW / 2, LH * 0.66);
    }
  }

  function drawBottomBar() {
    const y = LH - 11;
    // tartalék hajók
    const reserve = Math.max(0, lives - (player.alive ? 1 : 0));
    const shown = Math.min(reserve, 5);
    for (let i = 0; i < shown; i++) ctx.drawImage(SPR.ship, 8 + i * 15, y - 6, 13, 12);
    if (reserve > 5) { ctx.font = '700 10px ' + FONT; ctx.fillStyle = '#A1A1AA'; ctx.textAlign = 'left'; ctx.fillText('+' + (reserve - 5), 8 + 5 * 15, y); }
    // hullám
    ctx.textAlign = 'right'; ctx.textBaseline = 'middle'; ctx.font = '700 11px ' + FONT; ctx.fillStyle = '#71717A';
    ctx.fillText(stage + '. hullám', LW - 8, y);
    // aktív erősítések
    const act = [];
    if (player.dbl > 0) act.push(['dbl', player.dbl / 18]);
    if (player.rapid > 0) act.push(['rapid', player.rapid / 15]);
    if (player.shield) act.push(['shield', player.shieldT / 20]);
    let x = LW / 2 - (act.length * 46) / 2 + 12;
    for (const [k, f] of act) {
      drawCapsule(ctx, k, x, y, 0.75);
      ctx.fillStyle = '#25252E'; ctx.fillRect(x + 11, y - 1.5, 20, 3);
      ctx.fillStyle = POW[k].c; ctx.fillRect(x + 11, y - 1.5, 20 * clamp(f, 0, 1), 3);
      x += 46;
    }
  }

  /* ───── Képernyők / HUD ───── */
  const ovs = ['ov-start', 'ov-help', 'ov-pause', 'ov-over'];
  function show(id) { for (const o of ovs) $(o).hidden = o !== id; }
  let helpReturn = 'ov-start';
  function setState(s) {
    state = s;
    $('hud').hidden = !(s === 'play' || s === 'paused');
    if (s === 'play') show(null);
    else if (s === 'paused') { show('ov-pause'); $('pause-sub').textContent = stage + '. hullám · ' + score.toLocaleString('hu-HU') + ' pont'; }
    else if (s === 'menu') { show('ov-start'); renderBest(); }
    else if (s === 'over') show('ov-over');
    keys.left = keys.right = keys.fire = false; ptr = null;
  }
  function renderBest() { $('best').textContent = best > 0 ? 'Rekordod: ' + best.toLocaleString('hu-HU') + ' pont' : 'Még nincs rekordod — itt az ideje!'; }
  let lastHudScore = -1;
  function updateHud(force) {
    if (score !== lastHudScore || force) {
      $('score').textContent = score.toLocaleString('hu-HU');
      $('hbest').textContent = Math.max(best, score).toLocaleString('hu-HU');
      lastHudScore = score;
    }
  }
  function renderMute() {
    $('mute').innerHTML = muted
      ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H3v6h3l5 4z" fill="currentColor"/><path d="m22 9-6 6M16 9l6 6"/></svg>'
      : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H3v6h3l5 4z" fill="currentColor"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/></svg>';
    $('mute').setAttribute('aria-label', muted ? 'Hang bekapcsolása' : 'Hang kikapcsolása');
  }
  function toggleMute() { muted = !muted; store.set('mute', muted ? '1' : '0'); renderMute(); unlockAudio(); }
  function gameOver() {
    const rec = score > best;
    if (rec) { best = score; store.set('best', best); }
    $('over-score').textContent = score.toLocaleString('hu-HU');
    $('over-stage').textContent = stage;
    $('over-best').textContent = best.toLocaleString('hu-HU');
    $('over-sub').innerHTML = rec && score > 0 ? '<span class="newrec">Új rekord!</span>' : (score > 0 ? 'Szép próbálkozás!' : 'Legközelebb jobb lesz!');
    setState('over');
  }
  function pauseGame() { if (state === 'play') { setState('paused'); } }
  function resumeGame() { if (state === 'paused') { unlockAudio(); setState('play'); } }

  $('start').addEventListener('click', startGame);
  $('again').addEventListener('click', startGame);
  $('restart').addEventListener('click', startGame);
  $('resume').addEventListener('click', resumeGame);
  $('pause').addEventListener('click', pauseGame);
  $('mute').addEventListener('click', toggleMute);
  $('help-btn').addEventListener('click', () => { helpReturn = 'ov-start'; show('ov-help'); });
  $('pause-help').addEventListener('click', () => { helpReturn = 'ov-pause'; show('ov-help'); });
  $('help-close').addEventListener('click', () => show(helpReturn));

  // súgó-képek
  $('img-L').src = SPR.L[0].toDataURL();
  $('img-K').src = SPR.K[0].toDataURL();
  $('img-P').src = SPR.P[0].toDataURL();
  [['pw-dbl', 'dbl'], ['pw-shield', 'shield'], ['pw-rapid', 'rapid'], ['pw-life', 'life']].forEach(([id, k]) => {
    const c = $(id), g = c.getContext('2d'); drawCapsule(g, k, 22, 12, 1.7);
  });

  /* ───── Bevitel ───── */
  cv.addEventListener('pointerdown', (e) => {
    if (state !== 'play') return;
    e.preventDefault();
    unlockAudio();
    ptr = { id: e.pointerId, x: e.clientX };
    try { cv.setPointerCapture(e.pointerId); } catch (err) { /* nem baj */ }
  });
  cv.addEventListener('pointermove', (e) => {
    if (!ptr || e.pointerId !== ptr.id) return;
    const dx = (e.clientX - ptr.x) / S * GAIN;
    ptr.x = e.clientX;
    if (state === 'play' && player && player.alive) player.x = clamp(player.x + dx, 14, LW - 14);
  });
  const release = (e) => { if (ptr && e.pointerId === ptr.id) ptr = null; };
  cv.addEventListener('pointerup', release);
  cv.addEventListener('pointercancel', release);
  cv.addEventListener('lostpointercapture', release);
  cv.addEventListener('contextmenu', (e) => e.preventDefault());
  document.addEventListener('gesturestart', (e) => e.preventDefault());

  const KEYMAP = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', Space: 'fire', ArrowUp: 'fire', KeyW: 'fire' };
  window.addEventListener('keydown', (e) => {
    const k = KEYMAP[e.code];
    if (k && state === 'play') { keys[k] = true; e.preventDefault(); unlockAudio(); return; }
    if (e.code === 'KeyP' || e.code === 'Escape') { if (state === 'play') pauseGame(); else if (state === 'paused') resumeGame(); e.preventDefault(); }
    else if (e.code === 'KeyM') toggleMute();
    else if ((e.code === 'Enter' || e.code === 'Space') && (state === 'menu' || state === 'over') && $('ov-help').hidden) { e.preventDefault(); startGame(); }
  });
  window.addEventListener('keyup', (e) => { const k = KEYMAP[e.code]; if (k) keys[k] = false; });
  window.addEventListener('blur', () => { keys.left = keys.right = keys.fire = false; });
  document.addEventListener('visibilitychange', () => { if (document.hidden) pauseGame(); });
  window.addEventListener('resize', layout);
  window.addEventListener('orientationchange', () => setTimeout(layout, 200));

  /* ───── Fő ciklus ───── */
  let last = performance.now();
  function frame(t) {
    requestAnimationFrame(frame);
    let dt = (t - last) / 1000; last = t;
    if (!(dt > 0)) dt = 0;
    if (dt > 0.1) dt = 0.1;
    if (state === 'play') {
      let rem = dt * timeScale;
      while (rem > 1e-6 && state === 'play') { const h = Math.min(rem, 1 / 60); update(h); updateStars(h); rem -= h; }
    } else if (state !== 'paused') updateStars(dt);
    render();
  }

  layout();
  renderMute();
  renderBest();
  setState('menu');
  requestAnimationFrame(frame);

  // Teszteléshez
  window.__game = {
    get state() { return state; }, get score() { return score; }, get lives() { return lives; }, get stage() { return stage; },
    get phase() { return phase; }, get player() { return player; }, get enemies() { return enemies; },
    get touching() { return !!ptr; }, get eBullets() { return eBullets; },
    get layout() { return { LW, LH, S, FX, FY, formTop }; }, get caps() { return caps; },
    set speed(v) { timeScale = v; }, set god(v) { god = !!v; },
    start: startGame,
    killAll() { for (const e of enemies) if (e.state !== 'dead' && e.state !== 'gone') { e.hp = 1; if (e.state === 'wait') { e.state = 'path'; e.x = LW / 2; e.y = 100; } hitEnemy(e); } },
    giveCap(kind) { caps.push({ x: player.x, y: player.y - 40, kind, t: 0 }); },
    killPlayer() { const g = god; god = false; player.inv = 0; player.shield = 0; killPlayer(); god = g; },
  };
})();
