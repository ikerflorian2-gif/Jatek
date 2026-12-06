/* Omaha póker – felület és játékmenet (gép elleni és online mód) */
(function () {
  'use strict';
  const E = window.OmahaEngine;
  const $ = (id) => document.getElementById(id);
  const LS = { settings: 'omp:settings', save: 'omp:save', stats: 'omp:stats', onlOpts: 'omp:onlopts' };
  const DEFAULTS = { variant: 'plo', numOpp: 4, blindEvery: 0, speed: 'normal', reveal: 'all', hint: '1' };
  const SPEEDS = { slow: { ai: 1350, deal: 1000 }, normal: { ai: 780, deal: 650 }, fast: { ai: 300, deal: 330 } };
  const NUM_KEYS = { numOpp: 1, blindEvery: 1 };
  const ONLINE_NS = 'omaha-q7x3/v1';
  const MAX_SEATS = 6;
  let NEXT_MS = 7000; // online: ennyi idő után indul magától a következő leosztás

  function lsGet(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
  function lsSet(k, v) { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* tárhely nem elérhető */ } }

  const S = Object.assign({}, DEFAULTS, lsGet(LS.settings, {}));
  let stats = Object.assign({ games: 0, wins: 0 }, lsGet(LS.stats, {}));
  // Gép elleni mód állapota
  let g = null;
  let timer = null;
  let paused = false;
  let biggestPot = 0;
  // Megjelenítés: minden a V nézetből rajzolódik (gép elleni módban helyben készül, online a házigazdától jön)
  let V = null, mySeat = 0, myHole = [];
  let history = [];
  let raiseOpen = false, raiseTo = 0;
  let shownBoard = 0, shownHand = -1;
  let seatEls = [], betPos = [], seatSig = '', layoutH = -1;
  let flipped = new Set();
  // Online
  let ON = null;   // { room, recvAt, priv, sentTurn, lastRej, histHand, ... }
  let H = null;    // házigazda motorállapota
  const sp = () => SPEEDS[S.speed] || SPEEDS.normal;

  // ---------- Kártyagrafika (saját SVG) ----------
  const FONT = "-apple-system,BlinkMacSystemFont,'SF Pro Text','Segoe UI',Roboto,Arial,sans-serif";
  const SUIT_SVG = [
    // pikk
    '<path d="M50 5C38 24 8 38 8 60c0 15 11 24 23 24 8 0 14-4 17-10-1 9-5 16-13 22h30c-8-6-12-13-13-22 3 6 9 10 17 10 12 0 23-9 23-24C92 38 62 24 50 5z"/>',
    // kőr
    '<path d="M50 92C46 86 6 62 6 33 6 16 18 6 31 6c9 0 16 6 19 14 3-8 10-14 19-14 13 0 25 10 25 27 0 29-40 53-44 59z"/>',
    // káró
    '<path d="M50 3c10 17 24 33 40 47-16 14-30 30-40 47-10-17-24-33-40-47C26 36 40 20 50 3z"/>',
    // treff
    '<circle cx="50" cy="29" r="21"/><circle cx="27" cy="59" r="21"/><circle cx="73" cy="59" r="21"/><path d="M40 44h20v20H40z"/><path d="M45 60c0 18-5 28-13 36h36c-8-8-13-18-13-36z"/>'
  ];
  const SUIT_COL = ['#1C1C22', '#D61F45', '#D61F45', '#1C1C22'];
  const suitG = (s, x, y, size) => `<g transform="translate(${x} ${y}) scale(${size / 100})" fill="${SUIT_COL[s]}">${SUIT_SVG[s]}</g>`;
  const faceCache = {}, miniCache = {};
  function faceSVG(c) {
    if (faceCache[c]) return faceCache[c];
    const r = c >> 2, s = c & 3, col = SUIT_COL[s], lab = E.RANK_LABEL[r];
    const ten = lab === '10';
    let court = '';
    if (r >= 9 && r <= 11) {
      court = `<rect x="20.5" y="34.5" width="35" height="44" rx="5" fill="${col}" fill-opacity=".07" stroke="${col}" stroke-opacity=".45" stroke-width="1.2"/>` +
        `<path d="M27 40l3 4 3-5 3 5 3-4v5H27z" fill="${col}" fill-opacity=".55" transform="translate(${r === 9 ? 2 : r === 10 ? 5 : 8} 0)"/>`;
    }
    const pipY = r >= 9 && r <= 11 ? 47 : 41, pipS = r >= 9 && r <= 11 ? 28 : 32;
    const svg = `<svg viewBox="0 0 60 84" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">` +
      `<rect x=".75" y=".75" width="58.5" height="82.5" rx="6.5" fill="#FBFAF6" stroke="#C9C9CF" stroke-width="1.5"/>` +
      `<text x="4.5" y="23" font-family="${FONT}" font-size="${ten ? 21 : 23}" font-weight="800" fill="${col}"${ten ? ' textLength="25" lengthAdjust="spacingAndGlyphs"' : ''}>${lab}</text>` +
      suitG(s, 5.5, 27, 13) + court + suitG(s, 56 - pipS - (r >= 9 && r <= 11 ? 4 : 2), pipY, pipS) + `</svg>`;
    return (faceCache[c] = svg);
  }
  function miniSVG(c) {
    if (miniCache[c]) return miniCache[c];
    const r = c >> 2, s = c & 3, col = SUIT_COL[s], lab = E.RANK_LABEL[r];
    const ten = lab === '10';
    const svg = `<svg viewBox="0 0 40 56" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">` +
      `<rect x=".75" y=".75" width="38.5" height="54.5" rx="5" fill="#FBFAF6" stroke="#C9C9CF" stroke-width="1.5"/>` +
      `<text x="20" y="26" text-anchor="middle" font-family="${FONT}" font-size="${ten ? 22 : 25}" font-weight="800" fill="${col}"${ten ? ' textLength="30" lengthAdjust="spacingAndGlyphs"' : ''}>${lab}</text>` +
      suitG(s, 9.5, 30, 21) + `</svg>`;
    return (miniCache[c] = svg);
  }
  const BACK_SVG = (function () {
    let d = '';
    for (let y = 11; y <= 74; y += 7) for (let x = 11 + ((y - 11) / 7 % 2) * 3.5; x <= 50; x += 7) d += `M${x} ${y - 2.6}l2.6 2.6-2.6 2.6-2.6-2.6z`;
    return `<svg viewBox="0 0 60 84" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">` +
      `<rect x=".75" y=".75" width="58.5" height="82.5" rx="6.5" fill="#20235A" stroke="#0E1030" stroke-width="1.5"/>` +
      `<rect x="4.5" y="4.5" width="51" height="75" rx="4" fill="#262A6B" stroke="#F5B544" stroke-opacity=".6" stroke-width="1.2"/>` +
      `<path d="${d}" fill="#3A3F94"/>` +
      `<circle cx="30" cy="42" r="11" fill="#20235A" stroke="#F5B544" stroke-width="1.6"/>` +
      `<path d="M30 35.5l4.2 6.5-4.2 6.5-4.2-6.5z" fill="#F5B544"/></svg>`;
  })();
  function cardHTML(c, cls, mini) {
    if (c === null || c === undefined) return `<div class="card back ${cls || ''}">${BACK_SVG}</div>`;
    return `<div class="card ${cls || ''}" data-c="${E.cardStr(c)}">${mini ? miniSVG(c) : faceSVG(c)}</div>`;
  }
  function prettyCards(text) {
    return text.replace(/\b([2-9TJQKA])([shdc])\b/g, (m, r, s) => {
      const si = 'shdc'.indexOf(s);
      return `<span class="cs ${si === 1 || si === 2 ? 'r' : 'b'}">${r === 'T' ? '10' : r}<svg class="si" viewBox="0 0 100 100" fill="currentColor">${SUIT_SVG[si]}</svg></span>`;
    });
  }
  const esc = (t) => String(t).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));

  // ---------- Elrendezés ----------
  const POS = {
    1: [[50, 9]],
    2: [[16, 30], [84, 30]],
    3: [[10, 50], [50, 9], [90, 50]],
    4: [[10, 66], [20, 15], [80, 15], [90, 66]],
    5: [[10, 72], [11, 29], [50, 9], [89, 29], [90, 72]]
  };
  function setSizes() {
    const app = $('app');
    const W = Math.min(app.clientWidth, 560), Hh = window.innerHeight;
    const root = document.documentElement.style;
    const plo = !V || V.variant === 'plo';
    const hw = plo ? Math.min(W * 0.21, Hh * 0.124, 100) : Math.min(W * 0.25, Hh * 0.13, 104);
    root.setProperty('--hw', hw.toFixed(1) + 'px');
    root.setProperty('--sw', (W < 360 ? 74 : 84) + 'px');
    const ta = $('table-area');
    const TH = ta.clientHeight, TW = ta.clientWidth;
    root.setProperty('--cw', Math.min(TW * 0.13, TH * 0.155, 62).toFixed(1) + 'px');
    root.setProperty('--mw', Math.min(TW * 0.068, TH * 0.075, 30).toFixed(1) + 'px');
    root.setProperty('--potw', Math.max(140, TW - 2 * (W < 360 ? 74 : 84) - 14) + 'px');
    layoutSeats();
  }
  function layoutSeats() {
    const ta = $('table-area');
    const W = ta.clientWidth, Hh = ta.clientHeight;
    const cx = W / 2, cy = Hh * 0.48;
    layoutH = Hh;
    betPos = [];
    seatEls.forEach((el, i) => {
      if (!el) return;
      const [px, py] = el._pos;
      const sw = el.offsetWidth || 80, sh = el.offsetHeight || 80;
      const x = Math.max(sw / 2 + 3, Math.min(W - sw / 2 - 3, px / 100 * W));
      const y = Math.max(sh / 2 + 2, Math.min(Hh - sh / 2 - 2, py / 100 * Hh));
      el.style.left = x + 'px'; el.style.top = y + 'px';
      el.classList.toggle('left', px < 35);
      el.classList.toggle('right', px > 65);
      if (py < 20) betPos[i] = [x + sw / 2 + 26, y + sh * 0.15];
      else { const f = 0.46; betPos[i] = [x + (cx - x) * f, y + (cy - y) * f]; }
    });
    betPos[0] = [W / 2, Hh - 14];
  }
  // A saját hely mindig alul van; a többiek az óramutató járása szerint körben.
  const baseSeat = () => (mySeat >= 0 ? mySeat : 0);
  const visOf = (id) => (id - baseSeat() + V.seats.length) % V.seats.length;
  function ensureSeats() {
    const n = V.seats.length - 1;
    const sig = n + ':' + baseSeat() + ':' + V.variant;
    if (sig === seatSig) return;
    seatSig = sig;
    const box = $('seats');
    box.innerHTML = '';
    seatEls = [null];
    const pos = POS[n] || [];
    for (let i = 1; i <= n; i++) {
      const el = document.createElement('div');
      el.className = 'seat' + (pos[i - 1][1] < 20 ? ' below' : '');
      el.innerHTML = '<div class="mcards"></div><div class="sbox"><div class="sname"></div><div class="schips"></div><div class="sstat"></div><span class="dbtn" hidden>D</span></div>';
      el._pos = pos[i - 1];
      box.appendChild(el);
      seatEls.push(el);
    }
    $('hand').classList.toggle('nlhe', V.variant === 'nlhe');
    $('table-area').className = 'table-area k' + n;
    flipped.clear();
    setSizes();
  }

  // ---------- Nyilvános nézet (ebből rajzol mindenki) ----------
  // Csak azt tartalmazza, amit bárki láthat: a lapok csak felfedéskor (shown) kerülnek bele.
  function revealIds(gg, reveal) {
    const set = new Set();
    const live = gg.players.filter(E.inHand);
    if (gg.phase === 'done' && gg.result && !gg.result.byFold) {
      if (reveal === 'all') gg.result.shown.forEach((id) => set.add(id));
      else gg.result.pots.forEach((pt) => pt.winners.forEach((id) => set.add(id)));
    } else if (reveal === 'all' && gg.phase === 'deal' && live.length > 1 && live.filter((p) => !p.allIn).length <= 1) {
      live.forEach((p) => set.add(p.id));
    }
    return set;
  }
  function buildView(gg, o) {
    o = o || {};
    const rev = revealIds(gg, o.reveal || 'all');
    const r = gg.result;
    let result = null, hl = null;
    if (gg.phase === 'done' && r) {
      const hands = {};
      rev.forEach((id) => { if (r.hands[id]) hands[id] = { score: r.hands[id].score, cards: r.hands[id].cards.slice() }; });
      result = {
        byFold: r.byFold, payouts: Object.assign({}, r.payouts), net: Object.assign({}, r.net), hands,
        pots: r.pots.map((pt) => ({ amount: pt.amount, winners: pt.winners.slice(), name: pt.name, uncontested: !!pt.uncontested }))
      };
      if (!r.byFold) { const id = r.pots[0].winners[0]; if (hands[id]) hl = { id, cards: hands[id].cards }; }
    }
    return {
      variant: gg.variant, sb: gg.sb, bb: gg.bb, level: gg.level, blindEvery: gg.blindEvery, topLevel: gg.level >= E.BLIND_LEVELS.length - 1,
      handNo: gg.handNo, phase: gg.phase, street: gg.street, board: gg.board.slice(), dealer: gg.dealer, toAct: gg.toAct,
      total: E.potTotal(gg), pots: gg.phase === 'done' ? [] : E.displayPots(gg).map((p) => p.amount),
      legal: gg.phase === 'bet' ? E.legal(gg) : null,
      seats: gg.players.map((p, i) => Object.assign({
        id: i, name: p.name, chips: p.chips, bet: p.bet, committed: p.committed, folded: p.folded, allIn: p.allIn, out: !!p.out,
        lastAction: p.lastAction, pers: p.pers ? p.pers.label : '', hasCards: p.hole.length > 0, shown: rev.has(i) ? p.hole.slice() : null
      }, o.meta ? o.meta[i] : null)),
      result, hl, log: gg.log.map((l) => [l.street, l.text])
    };
  }

  // ---------- Megjelenítés ----------
  const isOnline = () => !!ON;
  function myTurn() {
    if (!V || V.phase !== 'bet' || mySeat < 0 || V.toAct !== mySeat) return false;
    if (ON) return ON.sentTurn !== V.turn && !V.over;
    return !paused;
  }
  function countdownLeft() {
    if (!ON || !V || !V.turnLeft) return 0;
    return Math.max(0, V.turnLeft - (Date.now() - ON.recvAt));
  }
  function nextLeft() {
    if (!ON || !V || !V.nextLeft) return 0;
    return Math.max(0, V.nextLeft - (Date.now() - ON.recvAt));
  }
  function nm(id) { return id === mySeat ? 'Te' : (V.seats[id] ? V.seats[id].name : '?'); }

  function render() {
    if (!V) return;
    ensureSeats();
    const n = V.seats.length, base = baseSeat();
    const me = V.seats[base];
    const done = V.phase === 'done';
    $('tb-variant').textContent = (V.variant === 'plo' ? 'Omaha PL' : "Hold'em NL") + ' · #' + V.handNo;
    let bl = `Vakok ${V.sb}/${V.bb}`;
    if (V.blindEvery && !V.topLevel) {
      const left = V.blindEvery - ((V.handNo - 1) % V.blindEvery) - 1;
      bl += left === 0 ? ' · <span class="up">emelés jön</span>' : ` · <span class="long">emelés ${left} leosztás múlva</span><span class="short">↑ ${left} múlva</span>`;
    }
    $('tb-blinds').innerHTML = bl;

    // kiemelés: a saját nyertes kezem, különben a főkassza nyertese
    let hl = V.hl;
    if (V.result && !V.result.byFold && mySeat >= 0 && myHole.length && V.result.pots.some((pt) => pt.winners.includes(mySeat))) {
      const b = E.bestHand(V.variant, myHole, V.board);
      if (b) hl = { id: mySeat, cards: b.cards };
    }
    const hlSet = new Set(hl ? hl.cards : []);
    const cd = countdownLeft();

    for (let k = 1; k < n; k++) {
      const id = (base + k) % n, p = V.seats[id], el = seatEls[k];
      if (!el) continue;
      const won = done && V.result && V.result.payouts[id] > 0;
      const show = p.shown && p.shown.length;
      const active = V.phase === 'bet' && V.toAct === id;
      el.classList.toggle('out', p.out);
      el.classList.toggle('folded', p.folded && !p.out);
      el.classList.toggle('active', active);
      el.classList.toggle('winner', !!won);
      el.classList.toggle('reveal', !!show);
      el.classList.toggle('offline', !!p.offline);
      el.querySelector('.sname').textContent = p.name;
      el.querySelector('.schips').textContent = p.out ? '–' : p.chips;
      const st = el.querySelector('.sstat');
      let txt = '', cls = 'sstat';
      const hand = V.result && V.result.hands[id];
      if (p.out) { txt = 'Kiesett'; cls += ' fold'; }
      else if (won) { const net = V.result.payouts[id] - p.committed; txt = (show && hand ? E.handName(hand.score) + ' ' : '') + '+' + (net > 0 ? net : V.result.payouts[id]); cls += ' win'; }
      else if (done && show && hand) txt = E.handName(hand.score);
      else if (p.folded) { txt = 'Dobott'; cls += ' fold'; }
      else if (p.allIn) { txt = 'All-in'; cls += ' allin'; }
      else if (p.takeover) { txt = '(gép játszik helyette)'; cls += ' tk'; }
      else if (active) { txt = cd ? Math.ceil(cd / 1000) + ' mp' : 'gondolkodik'; cls += cd ? ' timer' : ' thinking'; }
      else if (p.offline) { txt = 'nem elérhető'; cls += ' fold'; }
      else if (p.lastAction) { txt = p.lastAction; if (/^(Emel|Tét)/.test(p.lastAction)) cls += ' raise'; }
      else { txt = p.pers || ''; cls += ' pers'; }
      st.className = cls; st.textContent = txt;
      el.querySelector('.dbtn').hidden = V.dealer !== id || p.out;
      const mc = el.querySelector('.mcards');
      let html = '';
      if (!p.out && p.hasCards && (!p.folded || show)) {
        if (show) {
          const fresh = !flipped.has(id);
          html = p.shown.map((c) => cardHTML(c, (fresh ? 'flip ' : '') + (hl && hl.id === id ? (hlSet.has(c) ? 'win' : 'dim') : ''), true)).join('');
          flipped.add(id);
        } else html = p.shown === null ? Array.from({ length: V.variant === 'plo' ? 4 : 2 }, () => cardHTML(null)).join('') : '';
      }
      if (mc._html !== html) { mc.innerHTML = html; mc._html = html; }
    }
    if (!V.seats.some((p) => p.shown)) flipped.clear();

    // közös lapok
    const board = $('board');
    if (V.handNo !== shownHand) { shownBoard = 0; shownHand = V.handNo; }
    if (V.board.length < shownBoard || board.children.length !== 5) shownBoard = 0;
    let bh = '';
    for (let i = 0; i < 5; i++) {
      const c = V.board[i];
      if (c === undefined) bh += '<div class="slot"></div>';
      else bh += cardHTML(c, (i >= shownBoard ? 'deal ' : '') + (hl ? (hlSet.has(c) ? 'win' : 'dim') : ''));
    }
    if (board._html !== bh || shownBoard !== V.board.length) { board.innerHTML = bh; board._html = bh; }
    shownBoard = V.board.length;

    // kasszák
    let ph = '';
    if (!done && V.total > 0) {
      ph = `<span class="pot"><i class="chip"></i>Kassza <b>${V.total}</b></span>`;
      if (V.pots.length > 1) V.pots.forEach((amt, i) => { ph += `<span class="pot side"><i class="chip ${i ? 'c3' : 'c2'}"></i><small>${i === 0 ? 'Fő' : i + '. mellék'}</small> ${amt}</span>`; });
    }
    $('pots').innerHTML = ph;

    // tétek
    let bets = '';
    V.seats.forEach((p, id) => {
      const v = visOf(id);
      if (p.bet > 0 && betPos[v]) bets += `<div class="bet" style="left:${betPos[v][0]}px;top:${betPos[v][1]}px"><i class="chip ${p.allIn ? 'c2' : ''}"></i>${p.bet}</div>`;
    });
    $('bets').innerHTML = bets;

    // saját rész
    const spectator = mySeat < 0;
    $('me').classList.toggle('active', V.phase === 'bet' && V.toAct === base && !spectator);
    $('me-name').textContent = spectator ? me.name : 'Te';
    $('me-chips').textContent = me.out ? '–' : me.chips;
    $('me-d').hidden = V.dealer !== base;
    const ms = $('me-stat');
    let mt = '';
    if (me.out) mt = spectator ? 'Kiesett' : 'Kiestél';
    else if (done && V.result && V.result.payouts[base] > 0) mt = '+' + Math.max(0, V.result.net[base] || 0);
    else if (me.folded) mt = spectator ? 'Dobott' : 'Dobtál';
    else if (me.allIn) mt = 'All-in';
    else if (me.takeover && !spectator) mt = '(gép játszik helyetted)';
    else if (me.lastAction) mt = me.lastAction;
    ms.textContent = mt;
    ms.className = 'me-stat' + (me.allIn && !done ? ' allin' : '');
    let hint = '';
    if (S.hint === '1' && !spectator && !me.out && !me.folded && V.board.length >= 3 && myHole.length) {
      const b = E.bestHand(V.variant, myHole, V.board);
      if (b) hint = E.handName(b.score);
    }
    $('me-hand').textContent = hint;
    const handEl = $('hand');
    handEl.classList.toggle('folded', me.folded);
    let hh = '';
    const cards = spectator ? (me.shown || (me.hasCards ? Array.from({ length: V.variant === 'plo' ? 4 : 2 }, () => null) : [])) : (myHole.length ? myHole : (me.hasCards && !me.out ? Array.from({ length: V.variant === 'plo' ? 4 : 2 }, () => null) : []));
    if (!me.out) hh = cards.map((c) => cardHTML(c, c !== null && hl && hl.id === base ? (hlSet.has(c) ? 'win' : 'dim') : '')).join('');
    if (handEl._html !== hh) { handEl.innerHTML = hh; handEl._html = hh; }

    renderActions();
    renderBanner();
    // ha a lépésidő-sáv megjelenése/eltűnése átméretezte az asztalt, azonnal igazítjuk a helyeket és a téteket
    if (!render._again && $('table-area').clientHeight !== layoutH) { render._again = true; setSizes(); render(); render._again = false; }
  }

  function renderBanner() {
    const bn = $('banner');
    if (!V || V.phase !== 'done' || !V.result) { bn.hidden = true; bn._k = null; return; }
    const key = 'h' + V.handNo + ':' + mySeat;
    if (bn._k === key) return;
    bn._k = key;
    bn.innerHTML = bannerHTML(V);
    bn.className = 'banner' + (mySeat >= 0 && (V.result.payouts[mySeat] || 0) > 0 ? ' good' : '');
    bn.hidden = false;
  }
  function bannerHTML(v) {
    const r = v.result;
    const me = mySeat;
    const myNet = me >= 0 ? (r.net[me] || 0) : 0;
    if (r.byFold) {
      const w = r.pots[0].winners[0];
      const net = r.net[w];
      return w === me
        ? `<div class="bt">Tiéd a kassza! +${net}</div><div class="bl">Mindenki más dobott</div>`
        : `<div class="bt">${esc(nm(w))} viszi a kasszát</div><div class="bl">Mindenki más dobott · ${r.pots[0].amount} zseton</div>`;
    }
    const main = r.pots[0];
    let title;
    const iWon = me >= 0 && (r.payouts[me] || 0) > 0;
    if (iWon) title = myNet > 0 ? `Nyertél! +${myNet}` : 'Visszanyerted a téted egy részét';
    else if (main.winners.length > 1) title = 'Osztott kassza: ' + main.winners.map((id) => esc(nm(id))).join(', ');
    else title = `${esc(nm(main.winners[0]))} nyert`;
    if (iWon && main.winners.length > 1 && r.pots.length === 1) title = `Osztott kassza! +${Math.max(0, myNet)}`;
    let hand = main.name;
    let who = main.winners[0];
    if (iWon) { const mine = r.pots.find((pt) => pt.winners.includes(me)); hand = mine.name; who = me; }
    let sc = r.hands[who] ? r.hands[who].score : null;
    if (who === me && sc === null && myHole.length) { const b = E.bestHand(v.variant, myHole, v.board); if (b) sc = b.score; }
    const dt = sc !== null ? E.handDetail(sc) : '';
    let lines = '';
    if (r.pots.length > 1 || main.winners.length > 1) {
      lines = r.pots.map((pt, i) => {
        const label = r.pots.length > 1 ? (i === 0 ? 'Főkassza' : i + '. mellékkassza') : 'Kassza';
        return `<div class="bl">${label} ${pt.amount}: ${pt.winners.map((id) => esc(nm(id))).join(' + ')}${pt.uncontested ? ' (egyedül jogosult)' : ' – ' + pt.name}</div>`;
      }).join('');
    }
    return `<div class="bt">${title}</div><div class="bh">${hand}${dt ? ' <span style="font-weight:600;color:#D4D4D8">(' + dt + ')</span>' : ''}</div>${lines}`;
  }

  function renderActions() {
    const main = $('act-main'), next = $('act-next'), wait = $('act-wait'), tb = $('turn-bar');
    if (!V) { main.hidden = next.hidden = tb.hidden = true; wait.textContent = ''; return; }
    tb.hidden = true;
    if (V.phase === 'done') {
      main.hidden = true; closeRaise(true);
      if (ON) {
        const left = Math.ceil(nextLeft() / 1000);
        const host = ON.room.isHost;
        next.hidden = !host || !!V.over;
        if (host) $('b-next').innerHTML = 'Következő leosztás' + (left ? `<small>${left} mp</small>` : '');
        wait.textContent = V.over ? 'A játszmának vége' : host ? '' : (left ? `Következő leosztás ${left} mp múlva` : 'Következő leosztás…');
      } else {
        $('b-next').innerHTML = 'Következő leosztás';
        next.hidden = !g || E.isGameOver(g);
        wait.textContent = g && E.isGameOver(g) ? 'A játszmának vége' : '';
      }
      return;
    }
    next.hidden = true;
    if (myTurn()) {
      main.hidden = false; wait.textContent = '';
      const L = V.legal;
      const bf = $('b-fold'), bc = $('b-call'), br = $('b-raise');
      bf.innerHTML = 'Dobás';
      if (L.canCheck) bc.innerHTML = 'Passz';
      else bc.innerHTML = (L.callAllIn ? 'All-in' : 'Megadás') + `<small>${L.toCall}</small>`;
      br.disabled = !L.canRaise;
      br.classList.toggle('confirm', raiseOpen);
      const word = L.isBet ? 'Tét' : 'Emelés';
      if (!L.canRaise) br.innerHTML = word;
      else if (raiseOpen) br.innerHTML = (raiseTo === L.stackTo ? 'All-in' : word) + `<small>${raiseTo} ✓</small>`;
      else br.innerHTML = word + '<small>' + L.minTo + (L.maxTo > L.minTo ? '–' + L.maxTo : '') + '</small>';
      if (raiseOpen) updateRaisePanel(L);
      const cd = countdownLeft();
      if (ON && V.turnTotal && cd > 0) {
        tb.hidden = false;
        tb.querySelector('i').style.width = (cd / V.turnTotal * 100).toFixed(1) + '%';
        tb.querySelector('span').textContent = `Te jössz · ${Math.ceil(cd / 1000)} mp`;
        tb.classList.toggle('low', cd < 8000);
      }
    } else {
      main.hidden = true; closeRaise(true);
      const live = V.seats.filter((p) => !p.out && !p.folded).length;
      const cd = countdownLeft();
      const meSeat = mySeat >= 0 ? V.seats[mySeat] : null;
      if (V.phase === 'bet' && V.toAct === mySeat && ON) wait.textContent = 'Lépés elküldve…';
      else if (V.phase === 'bet') {
        const p = V.seats[V.toAct];
        wait.innerHTML = `<span class="${cd ? '' : 'thinking'}">${esc(p.name)} ${p.takeover ? '(gép játszik helyette)' : cd ? 'köre · ' + Math.ceil(cd / 1000) + ' mp' : 'gondolkodik'}</span>`;
      } else if (meSeat && meSeat.folded && live > 1) wait.textContent = 'Kimaradtál ebből a leosztásból';
      else wait.textContent = V.street >= 3 ? 'Leszámolás…' : 'Osztás…';
      if (ON && mySeat < 0) wait.textContent = (V.waiting || []).includes(ON.room.me) ? 'Beültél – a következő leosztástól játszol' : 'Nézőként követed a játékot';
    }
  }

  // ---------- Emelés panel ----------
  function roundStep(v, L) {
    const r = Math.round(v / V.sb) * V.sb;
    return Math.max(L.minTo, Math.min(L.maxTo, r));
  }
  function quickVal(q, L) {
    if (q === 'min') return L.minTo;
    if (q === 'half') return roundStep(L.currentBet + L.potAfterCall / 2, L);
    if (q === 'pot') return Math.max(L.minTo, Math.min(L.maxTo, L.currentBet + L.potAfterCall));
    if (q === 'allin') return L.stackTo;
    return L.minTo;
  }
  function openRaise() {
    const L = V && V.legal;
    if (!L || !L.canRaise || !myTurn()) return;
    raiseOpen = true;
    raiseTo = L.minTo === L.maxTo ? L.minTo : quickVal('half', L);
    $('raise-panel').hidden = false;
    renderActions();
  }
  function closeRaise(silent) {
    if (!raiseOpen && $('raise-panel').hidden) return;
    raiseOpen = false;
    $('raise-panel').hidden = true;
    if (!silent) renderActions();
  }
  function updateRaisePanel(L) {
    const rng = $('rp-range');
    const span = L.maxTo - L.minTo;
    const t = span > 0 ? Math.round((raiseTo - L.minTo) / span * 1000) : 1000;
    rng.value = t;
    rng.disabled = span <= 0;
    rng.style.setProperty('--p', (t / 10) + '%');
    $('rp-quick').querySelectorAll('button').forEach((b) => {
      const q = b.dataset.q;
      const v = quickVal(q, L);
      b.disabled = q === 'allin' ? L.maxTo !== L.stackTo : (q !== 'min' && v === L.minTo && span > 0 && q !== 'pot');
      b.classList.toggle('on', v === raiseTo && !b.disabled);
      if (q === 'pot') b.textContent = V.variant === 'plo' ? 'Kassza (max)' : 'Kassza';
    });
    const word = L.isBet ? 'Tét' : 'Emelés';
    const lim = V.variant === 'plo' ? `pot-limit max: ${L.maxTo}` : `max: ${L.maxTo}`;
    $('rp-info').innerHTML = `${word} összesen <b>${raiseTo}</b>-ra · min ${L.minTo} · ${lim}`;
  }
  function onRange() {
    const L = V && V.legal;
    if (!L || !L.canRaise) return;
    const t = +$('rp-range').value / 1000;
    raiseTo = t >= 1 ? L.maxTo : t <= 0 ? L.minTo : roundStep(L.minTo + (L.maxTo - L.minTo) * t, L);
    renderActions();
  }
  function stepRaise(dir) {
    const L = V && V.legal;
    if (!L || !L.canRaise) return;
    const st = V.bb;
    const v = Math.round((raiseTo + dir * st) / st) * st;
    raiseTo = Math.max(L.minTo, Math.min(L.maxTo, v));
    renderActions();
  }

  // Saját lépés: gép elleni módban közvetlenül a motorba, online a házigazdának.
  function humanAct(type, amount) {
    if (!myTurn()) return false;
    raiseOpen = false; $('raise-panel').hidden = true;
    if (ON) {
      ON.sentTurn = V.turn;
      ON.room.act({ t: 'act', type, amount, turn: V.turn, hand: V.handNo });
      render();
      return true;
    }
    try { E.act(g, type, amount); } catch (e) { console.warn(e.message); return false; }
    step();
    return true;
  }

  // ---------- Gép elleni játékmenet ----------
  function soloSync() {
    V = buildView(g, { reveal: S.reveal });
    mySeat = 0; myHole = g.players[0].hole.slice();
  }
  function schedule(fn, ms) {
    clearTimeout(timer);
    timer = setTimeout(() => { timer = null; if (!paused) fn(); }, ms);
  }
  function step() {
    if (!g) return;
    soloSync();
    render();
    clearTimeout(timer);
    if (paused) return;
    if (g.phase === 'bet') {
      if (g.toAct !== 0) schedule(aiMove, sp().ai);
    } else if (g.phase === 'deal') {
      schedule(() => { E.advance(g); step(); }, sp().deal);
    } else if (g.phase === 'done') handDone();
  }
  function aiMove() {
    if (!g || g.phase !== 'bet' || g.toAct === 0) return;
    try { const d = E.aiDecide(g, Math.random, { iters: 300, budget: 30 }); E.act(g, d.type, d.amount); }
    catch (e) { console.warn('AI hiba', e); const L = E.legal(g); E.act(g, L.canCheck ? 'check' : 'fold'); }
    step();
  }
  function handDone() {
    if (g._handled === g.handNo) return;
    g._handled = g.handNo;
    const pot = g.result.pots.reduce((s, p) => s + p.amount, 0);
    biggestPot = Math.max(biggestPot, pot);
    addHistory();
    if (E.isGameOver(g)) {
      lsSet(LS.save, null);
      const won = g.players[0].chips > 0;
      stats.games++; if (won) stats.wins++;
      lsSet(LS.stats, stats);
      setTimeout(() => { if (g && !ON) showGameOver(won); }, 1800);
    } else saveGame();
  }
  function nextHand() {
    if (ON) { if (ON.room.isHost && V && V.phase === 'done' && !V.over) ON.room.act({ t: 'next', hand: V.handNo }); return; }
    if (!g || g.phase !== 'done' || E.isGameOver(g)) return;
    closeRaise(true);
    E.startHand(g);
    flipped.clear();
    step();
  }
  function startSolo(gg) {
    clearTimeout(timer);
    if (ON) leaveOnline(true);
    g = gg;
    seatSig = '';
    hideAll();
    paused = false;
    setOnlineUI(false);
    E.startHand(g);
    flipped.clear();
    step();
  }
  function newGame() {
    history = []; biggestPot = 0;
    startSolo(E.newGame({ variant: S.variant, numOpp: +S.numOpp, blindEvery: +S.blindEvery }));
  }
  function saveGame() {
    lsSet(LS.save, {
      v: 1, variant: g.variant, blindEvery: g.blindEvery, handNo: g.handNo, dealer: g.dealer, biggestPot,
      players: g.players.map((p) => ({ name: p.name, chips: p.chips, pers: p.pers ? p.pers.key : null })),
      history: history.slice(0, 12)
    });
  }
  function loadGame() {
    const s = lsGet(LS.save, null);
    if (!s || !s.players || s.players.length < 2) return false;
    const gg = E.newGame({ variant: s.variant, numOpp: s.players.length - 1, blindEvery: s.blindEvery });
    s.players.forEach((sp2, i) => {
      const p = gg.players[i];
      p.name = i === 0 ? 'Te' : sp2.name; p.chips = sp2.chips;
      p.pers = sp2.pers ? E.PERSONAS.find((x) => x.key === sp2.pers) || null : null;
    });
    gg.totalChips = gg.players.reduce((a, p) => a + p.chips, 0);
    gg.handNo = s.handNo; gg.dealer = s.dealer;
    if (E.isGameOver(gg)) { lsSet(LS.save, null); return false; }
    history = s.history || []; biggestPot = s.biggestPot || 0;
    startSolo(gg);
    return true;
  }

  // ---------- Előzmények (a nézetből, így online is csak a látható lapok kerülnek bele) ----------
  function addHistory() {
    const r = V.result;
    if (!r) return;
    const shows = [];
    if (!r.byFold) V.seats.forEach((p, id) => { if (p.shown && id !== mySeat && r.hands[id]) shows.push({ name: p.name, cards: p.shown.map(E.cardStr), hand: E.handName(r.hands[id].score) }); });
    history.unshift({
      no: V.handNo, variant: V.variant, sb: V.sb, bb: V.bb,
      board: V.board.map(E.cardStr), mine: mySeat >= 0 ? myHole.map(E.cardStr) : [],
      net: mySeat >= 0 ? (r.net[mySeat] || 0) : 0, log: V.log.slice(), shows,
      banner: bannerHTML(V).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
    });
    history = history.slice(0, 12);
  }
  function renderHistory() {
    const box = $('hist-list');
    if (!history.length) { box.innerHTML = '<div class="empty">Még nincs befejezett leosztás.</div>'; return; }
    const mini = (arr) => `<span class="hcards">${arr.map((s) => cardHTML(E.parseCard(s), '', true)).join('')}</span>`;
    box.innerHTML = history.map((h) => {
      const cls = h.net > 0 ? 'plus' : h.net < 0 ? 'minus' : 'zero';
      const net = h.net > 0 ? '+' + h.net : h.net < 0 ? '−' + (-h.net) : '±0';
      let s = `<div class="hitem"><div class="hhead"><span>#${h.no} · ${h.variant === 'plo' ? 'Omaha' : "Hold'em"} ${h.sb}/${h.bb}</span><span class="${cls}">${net}</span></div>`;
      s += `<div class="hshow">${h.mine.length ? `<span>Te: ${mini(h.mine)}</span>` : ''}${h.board.length ? `<span>Asztal: ${mini(h.board)}</span>` : ''}</div>`;
      if (h.shows.length) s += `<div class="hshow">${h.shows.filter((x) => x.name !== 'Te').map((x) => `<span>${esc(x.name)}: ${mini(x.cards)} ${esc(x.hand)}</span>`).join('')}</div>`;
      const groups = [];
      h.log.slice(1).forEach((l) => {
        const [st, text] = Array.isArray(l) ? l : [0, l];
        if (/^(Flop|Turn|River):/.test(text)) groups.push({ head: text, acts: [] });
        else if (/^(Kassza|Főkassza|\d+\. mellékkassza)|nyeri a kasszát/.test(text)) groups.push({ res: text });
        else { if (!groups.length || groups[groups.length - 1].res) groups.push({ head: st ? '' : 'Preflop:', acts: [] }); groups[groups.length - 1].acts.push(text); }
      });
      s += groups.map((gr) => gr.res ? `<div class="hline res">${prettyCards(esc(gr.res))}</div>`
        : `<div class="hline">${gr.head ? `<span class="st">${prettyCards(esc(gr.head))}</span> ` : ''}${gr.acts.map(esc).join(' · ')}</div>`).join('');
      return s + '</div>';
    }).join('');
  }

  // ======================================================================
  // ---------- Online mód ----------
  // ======================================================================
  const ONL_DEFAULT = { variant: 'plo', stack: 1000, blindBase: 0, blindEvery: 0, bots: 0, turnSec: 30, reveal: 'all' };
  const OO = Object.assign({}, ONL_DEFAULT, lsGet(LS.onlOpts, {}));
  const BOT_PERS = ['capa', 'kaloz', 'roka', 'szikla', 'horgasz'];
  const BOT_NAMES = ['Bence', 'Réka', 'Gábor', 'Zsófi', 'Tamás'];

  function setOnlineUI(on) {
    document.body.classList.toggle('online', on);
    $('m-new').hidden = on;
    $('m-leave').hidden = !on;
    $('opt-speed').hidden = on;
    $('opt-reveal').hidden = on;
  }
  function showOnlineMenu() {
    clearTimeout(timer);
    paused = true;
    ovStack = [];
    showOv('ov-online');
    Online.menu($('onl-box'), {
      ns: ONLINE_NS, title: 'Omaha póker – online', max: MAX_SEATS, accent: '#F5B544', onText: '#2B1A02', allowLate: true,
      onRoom: setupRoom, onBack: () => showStart()
    });
  }

  function lobbyNote(room) {
    if (!room.isHost) return '<p class="onl-note">A házigazda állítja be a változatot, a vakokat és a gépi játékosokat.</p>';
    const humans = room.players.length;
    const maxBots = Math.max(0, MAX_SEATS - humans);
    if (OO.bots > maxBots) OO.bots = maxBots;
    const seg = (key, items) => `<div class="seg oseg" data-ok="${key}">${items.map(([v, l]) => `<button data-v="${v}" class="${String(OO[key]) === String(v) ? 'on' : ''}">${l}</button>`).join('')}</div>`;
    const bots = []; for (let i = 0; i <= Math.min(4, maxBots); i++) bots.push([i, String(i)]);
    return `<div class="opts onl-opts">
      <div class="opt"><span>Változat</span>${seg('variant', [['plo', 'Omaha PL'], ['nlhe', "Hold'em NL"]])}</div>
      <div class="opt"><span>Kezdő zseton</span>${seg('stack', [[500, '500'], [1000, '1000'], [2000, '2000']])}</div>
      <div class="opt"><span>Vakok</span>${seg('blindBase', [[0, '5/10'], [1, '10/20'], [3, '25/50']])}</div>
      <div class="opt"><span>Vakemelés</span>${seg('blindEvery', [[0, 'Nincs'], [8, '8'], [15, '15']])}</div>
      <div class="opt"><span>Gépi játékos</span>${seg('bots', bots)}</div>
      <div class="opt"><span>Lépésidő</span>${seg('turnSec', [[20, '20 mp'], [30, '30 mp'], [45, '45 mp']])}</div>
      <div class="opt"><span>Leszámoláskor</span>${seg('reveal', [['all', 'Minden lap'], ['win', 'Csak nyertes']])}</div>
      <div class="opt-hint">Asztal: ${humans} ember + ${OO.bots} gép (max. ${MAX_SEATS} hely). Később érkezők a következő leosztástól ülnek be.</div>
    </div>`;
  }

  function setupRoom(room) {
    if (ON && ON.room !== room) leaveOnline(true);
    ON = { room, recvAt: Date.now(), priv: null, sentTurn: null, lastRej: 0, histHand: 0, overShown: false };
    V = null; history = []; seatSig = '';
    Online.autoBanner(room);
    room.on('state', (st) => { if (ON && ON.room === room) onState(st); });
    room.on('private', (d) => { if (ON && ON.room === room) onPrivate(d); });
    room.on('start', (cfg) => { if (ON && ON.room === room) onStart(cfg); });
    room.on('closed', () => { if (ON && ON.room === room) roomGone('A házigazda bezárta a szobát.'); });
    room.on('kicked', (why) => { if (ON && ON.room === room && room.started) roomGone(why === 'removed' ? 'A házigazda eltávolított a szobából.' : 'Nem sikerült belépni a szobába.'); });
    if (room.isHost) {
      room.on('action', (pid, a) => { if (ON && ON.room === room) hostAction(pid, a); });
      room.on('players', () => { if (ON && ON.room === room) hostPlayers(); });
    }
    if (room.isHost && room.started) { onStart(room.cfg || {}); return; }
    const box = $('onl-box');
    Online.lobby(box, room, {
      min: 2, title: 'Omaha póker – szoba', accent: '#F5B544', onText: '#2B1A02',
      note: lobbyNote,
      onStart: (r) => {
        lsSet(LS.onlOpts, OO);
        r.startGame(Object.assign({}, OO));
      },
      onLeave: () => { ON = null; Online.banner(''); showStart(); }
    });
    // a beállítások gombjai (csak a házigazdánál látszanak)
    box.onclick = (e) => {
      const b = e.target.closest('.oseg button');
      if (!b) return;
      const key = b.parentNode.dataset.ok;
      OO[key] = /^\d+$/.test(b.dataset.v) ? +b.dataset.v : b.dataset.v;
      lsSet(LS.onlOpts, OO);
      const note = box.querySelector('.note');
      if (note) note.innerHTML = lobbyNote(room);
    };
  }

  function onStart(cfg) {
    const room = ON.room;
    hideAll();
    setOnlineUI(true);
    clearTimeout(timer); g = null; paused = false;
    if (room.isHost && !H) hostBegin(cfg);
    if (V) render();
    else { $('act-wait').textContent = 'Kapcsolódás az asztalhoz…'; }
  }

  function onState(st) {
    if (!st || !st.seats) return;
    const room = ON.room;
    const prevTurn = V ? V.turn : null;
    V = st; ON.recvAt = Date.now();
    mySeat = st.seats.findIndex((s) => s.pid === room.me);
    const pv = ON.priv;
    myHole = pv && pv.seat === mySeat && pv.hand === st.handNo && mySeat >= 0 ? pv.hole.slice() : [];
    if (st.turn !== ON.sentTurn) ON.sentTurn = null;
    if (st.rej && st.rej.pid === room.me && st.rej.n !== ON.lastRej) {
      ON.lastRej = st.rej.n;
      if (ON.sentTurn !== null) ON.sentTurn = null;
      toast(st.rej.text);
    }
    if (st.phase === 'done' && st.result && ON.histHand !== st.handNo) { ON.histHand = st.handNo; addHistory(); }
    if (myTurn() && prevTurn !== st.turn) { try { navigator.vibrate && navigator.vibrate(40); } catch (e) { /* nem támogatott */ } }
    if (st.over && !ON.overShown) { ON.overShown = true; showOnlineOver(); }
    if (!st.over && ON.overShown) { ON.overShown = false; if (ovStack[ovStack.length - 1] === 'ov-over') hideAll(); }
    if (!$('ov-start').hidden || !$('ov-online').hidden) hideAll();
    render();
  }
  function onPrivate(d) {
    if (!d) return;
    ON.priv = d;
    if (V) onState(V);
  }

  function toast(text) {
    const t = $('toast');
    t.textContent = text; t.hidden = false;
    clearTimeout(t._t);
    t._t = setTimeout(() => { t.hidden = true; }, 2200);
  }
  function showOnlineOver() {
    const o = V.over;
    $('over-title').textContent = o.winner ? (o.winnerPid === ON.room.me ? 'Győzelem!' : o.winner + ' nyert!') : 'Vége a játszmának';
    $('over-sub').innerHTML = o.standings.map((s, i) => `${i + 1}. ${esc(s.name)} – ${s.chips}`).join('<br>');
    $('over-hands').textContent = V.handNo;
    $('over-pot').textContent = o.biggest || 0;
    $('o-again').hidden = !ON.room.isHost;
    $('o-again').textContent = ON.room.isHost ? 'Visszavágó' : 'Új játék';
    $('o-menu').textContent = 'Kilépés a szobából';
    $('o-wait').hidden = ON.room.isHost;
    ovStack = [];
    showOv('ov-over', true);
  }
  function roomGone(msg) {
    leaveOnline(true);
    $('gone-sub').textContent = msg;
    ovStack = [];
    showOv('ov-gone');
  }
  // Kilépés az online játékból (a házigazdánál ez bezárja a szobát mindenki számára).
  function leaveOnline(callLeave) {
    if (!ON) return;
    const room = ON.room;
    if (H) { hostStopTimers(); lsSet('omp:onl:' + room.code, null); H = null; }
    clearInterval(ON.tick);
    if (callLeave !== false) { try { room.leave(); } catch (e) { /* már zárva */ } }
    ON = null; V = null; myHole = []; mySeat = 0; seatSig = '';
    Online.banner('');
    setOnlineUI(false);
  }

  // ---------- Házigazda: a valódi játék ----------
  function seatOfPid(pid) { return H ? H.meta.findIndex((m) => m.pid === pid) : -1; }
  function pidOnline(pid) {
    if (!pid) return true;
    if (pid === ON.room.me) return true;
    const p = ON.room.players.find((x) => x.pid === pid);
    return !!(p && p.online);
  }
  function makeBot(i, stack) {
    const pers = E.PERSONAS.find((x) => x.key === BOT_PERS[i % BOT_PERS.length]);
    return { player: { id: 0, name: BOT_NAMES[i % BOT_NAMES.length] + ' (gép)', human: false, chips: stack, pers }, meta: { pid: null, bot: true } };
  }
  function hostBegin(cfg) {
    const room = ON.room;
    const saved = lsGet('omp:onl:' + room.code, null);
    if (saved && saved.g && room.started) {
      H = { g: saved.g, meta: saved.meta, cfg: saved.cfg, turn: saved.turn + 1, takeover: saved.takeover || {}, pending: saved.pending || [], over: saved.over || null, biggest: saved.biggest || 0, privCache: {}, rej: null, rejN: 0 };
      hostPlayers(true);
      hostStep();
      return;
    }
    hostNewGame(Object.assign({}, ONL_DEFAULT, cfg));
  }
  function hostNewGame(cfg) {
    const room = ON.room;
    const humans = room.players.slice(0, MAX_SEATS);
    const bots = Math.max(humans.length < 2 ? 1 : 0, Math.min(cfg.bots || 0, MAX_SEATS - humans.length));
    const gg = E.newGame({ variant: cfg.variant, numOpp: 1, startChips: cfg.stack, blindEvery: cfg.blindEvery, blindBase: cfg.blindBase, online: true });
    const players = [], meta = [];
    humans.forEach((p) => { players.push({ id: 0, name: p.name, human: true, chips: cfg.stack, pers: null }); meta.push({ pid: p.pid, bot: false }); });
    for (let i = 0; i < bots; i++) { const b = makeBot(i, cfg.stack); players.push(b.player); meta.push(b.meta); }
    // a helyek sorrendjének keverése
    const order = players.map((_, i) => i);
    for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    gg.players = order.map((i, k) => Object.assign(players[i], { id: k, hole: [], bet: 0, committed: 0, folded: false, allIn: false, out: false, lastAction: '' }));
    H = { g: gg, meta: order.map((i) => meta[i]), cfg, turn: 1, takeover: {}, pending: [], over: null, biggest: 0, privCache: {}, rej: null, rejN: 0 };
    gg.totalChips = cfg.stack * gg.players.length;
    E.startHand(gg);
    hostStep();
  }
  function hostStopTimers() { if (H) clearTimeout(H.t); }
  function hostStep() {
    if (!H) return;
    clearTimeout(H.t);
    const gg = H.g, sp2 = SPEEDS.normal;
    if (!H.over && gg.phase === 'bet') {
      const s = gg.toAct, m = H.meta[s];
      if (m.bot || H.takeover[s]) { H.deadline = 0; H.t = setTimeout(hostAI, sp2.ai); }
      else {
        const key = gg.handNo + ':' + H.turn;
        if (H.deadlineKey !== key) { H.deadlineKey = key; H.deadline = Date.now() + H.cfg.turnSec * 1000; }
        H.t = setTimeout(hostTimeout, Math.max(0, H.deadline - Date.now()) + 60);
      }
    } else if (!H.over && gg.phase === 'deal') {
      H.t = setTimeout(() => { if (!H) return; E.advance(H.g); H.turn++; hostStep(); }, sp2.deal);
    } else if (gg.phase === 'done') {
      if (H.doneHand !== gg.handNo) {
        H.doneHand = gg.handNo;
        H.biggest = Math.max(H.biggest, gg.result.pots.reduce((a, p) => a + p.amount, 0));
        hostCheckOver();
        H.nextAt = Date.now() + NEXT_MS;
      }
      if (!H.over) H.t = setTimeout(hostNext, Math.max(0, H.nextAt - Date.now()));
    }
    hostPublish();
  }
  function hostAI() {
    if (!H) return;
    const gg = H.g;
    if (gg.phase !== 'bet') return hostStep();
    const s = gg.toAct;
    if (!H.meta[s].bot && !H.takeover[s]) return hostStep();
    try { const d = E.aiDecide(gg, Math.random, { iters: 300, budget: 30 }); E.act(gg, d.type, d.amount); }
    catch (e) { const L = E.legal(gg); E.act(gg, L.canCheck ? 'check' : 'fold'); }
    H.turn++;
    hostStep();
  }
  function hostTimeout() {
    if (!H) return;
    const gg = H.g;
    if (gg.phase !== 'bet') return hostStep();
    const s = gg.toAct, m = H.meta[s];
    if (m.bot || H.takeover[s]) return hostStep();
    if (Date.now() < H.deadline) return hostStep();
    if (!pidOnline(m.pid)) {
      H.takeover[s] = true; // nem elérhető: a gép veszi át, amíg vissza nem jön
    } else {
      const L = E.legal(gg);
      E.act(gg, L.canCheck ? 'check' : 'fold');
      gg.players[s].lastAction = L.canCheck ? 'Passz (idő)' : 'Dobott (idő)';
      gg.log.push({ street: gg.street, text: gg.players[s].name + ': lejárt az idő', pid: s });
      H.turn++;
    }
    hostStep();
  }
  function hostCheckOver() {
    const gg = H.g;
    const alive = gg.players.filter((p) => p.chips > 0);
    const humansAlive = alive.filter((p) => !H.meta[p.id].bot);
    if (alive.length <= 1 || humansAlive.length === 0) {
      const w = alive.length === 1 ? alive[0] : null;
      H.over = {
        winner: w ? w.name : null, winnerPid: w ? H.meta[w.id].pid : null, biggest: H.biggest,
        standings: gg.players.slice().sort((a, b) => b.chips - a.chips).map((p) => ({ name: p.name, chips: p.chips }))
      };
    }
  }
  function hostNext() {
    if (!H || H.over) return;
    const gg = H.g;
    if (gg.phase !== 'done') return;
    // később érkezők beültetése
    H.pending = H.pending.filter((pid) => {
      if (seatOfPid(pid) >= 0) return false;
      const rp = ON.room.players.find((p) => p.pid === pid);
      if (!rp) return false;
      let idx = gg.players.findIndex((p, i) => H.meta[i].bot && p.chips <= 0);
      if (idx < 0 && gg.players.length < MAX_SEATS) {
        idx = gg.players.length;
        gg.players.push({ id: idx, hole: [], bet: 0, committed: 0, folded: false, allIn: false, out: false, lastAction: '' });
        H.meta.push({});
      }
      if (idx < 0) return true; // tele az asztal: vár
      Object.assign(gg.players[idx], { name: rp.name, human: true, chips: H.cfg.stack, pers: null });
      H.meta[idx] = { pid, bot: false };
      H.takeover[idx] = false;
      gg.totalChips += H.cfg.stack;
      return false;
    });
    E.startHand(gg);
    H.turn++;
    hostStep();
  }
  function hostRematch() {
    if (!H) return;
    clearTimeout(H.t);
    const cfg = H.cfg;
    hostNewGame(cfg);
  }
  function hostPlayers(silent) {
    if (!H) return;
    const room = ON.room;
    for (const p of room.players) {
      const s = seatOfPid(p.pid);
      if (s >= 0) { if (p.online && H.takeover[s]) H.takeover[s] = false; }
      else if (!H.pending.includes(p.pid)) H.pending.push(p.pid);
    }
    if (!silent) hostPublish();
  }
  function hostReject(pid, text) {
    H.rej = { pid, text, n: ++H.rejN };
    hostPublish();
  }
  function hostAction(pid, a) {
    if (!H || !a) return;
    const gg = H.g;
    if (a.t === 'act') {
      const s = seatOfPid(pid);
      if (s < 0 || H.over || gg.phase !== 'bet' || gg.toAct !== s || a.turn !== H.turn || a.hand !== gg.handNo) { hostReject(pid, 'Most nem te következel.'); return; }
      if (!['fold', 'check', 'call', 'raise', 'allin'].includes(a.type)) { hostReject(pid, 'Érvénytelen lépés.'); return; }
      try { E.act(gg, a.type, a.amount); } catch (e) { hostReject(pid, 'Érvénytelen lépés: ' + e.message); return; }
      H.takeover[s] = false;
      H.turn++;
      hostStep();
      return;
    }
    if (pid !== ON.room.me) return; // a többi parancs csak a házigazdától
    if (a.t === 'next' && gg.phase === 'done' && a.hand === gg.handNo) hostNext();
    if (a.t === 'rematch' && H.over) hostRematch();
  }
  function hostPublish() {
    if (!H || !ON) return;
    const room = ON.room, gg = H.g;
    const meta = H.meta.map((m, i) => ({ pid: m.pid, bot: !!m.bot, offline: !m.bot && !pidOnline(m.pid), takeover: !!H.takeover[i] }));
    const v = buildView(gg, { reveal: H.cfg.reveal, meta });
    const now = Date.now();
    v.turn = H.turn;
    v.turnTotal = H.cfg.turnSec * 1000;
    v.turnLeft = gg.phase === 'bet' && !H.over && H.deadline && !H.meta[gg.toAct].bot && !H.takeover[gg.toAct] ? Math.max(0, H.deadline - now) : 0;
    v.nextLeft = gg.phase === 'done' && !H.over ? Math.max(0, (H.nextAt || now) - now) : 0;
    v.over = H.over;
    v.waiting = H.pending.slice();
    v.rej = H.rej;
    v.code = room.code;
    room.setState(v);
    hostSendPrivates();
    lsSet('omp:onl:' + room.code, { g: gg, meta: H.meta, cfg: H.cfg, turn: H.turn, takeover: H.takeover, pending: H.pending, over: H.over, biggest: H.biggest });
  }
  // Minden ember csak a saját lapjait kapja meg (a room.setPrivate végponttól végpontig titkosít,
  // a házigazda saját adata pedig nem megy ki a relére).
  function hostSendPrivates() {
    const room = ON.room, gg = H.g;
    for (const p of room.players) {
      const s = seatOfPid(p.pid);
      const data = { seat: s, hand: gg.handNo, hole: s >= 0 ? gg.players[s].hole.slice() : [] };
      const js = JSON.stringify(data);
      if (H.privCache[p.pid] === js) continue;
      H.privCache[p.pid] = js;
      room.setPrivate(p.pid, data);
    }
  }

  // ---------- Overlay-ek ----------
  const OVS = ['ov-start', 'ov-menu', 'ov-settings', 'ov-hist', 'ov-rules', 'ov-over', 'ov-online', 'ov-gone'];
  let ovStack = [];
  function showOv(id) {
    if (ovStack[ovStack.length - 1] !== id) ovStack.push(id);
    OVS.forEach((o) => { $(o).hidden = o !== id; });
    if (!ON) { paused = true; clearTimeout(timer); }
  }
  function backOv() {
    ovStack.pop();
    const prev = ovStack[ovStack.length - 1];
    if (prev) { OVS.forEach((o) => { $(o).hidden = o !== prev; }); return; }
    hideAll();
    if (ON) render();
    else if (g) { paused = false; step(); }
  }
  function hideAll() { OVS.forEach((o) => { $(o).hidden = true; }); ovStack = []; }
  function showGameOver(won) {
    $('over-title').textContent = won ? 'Győzelem!' : 'Elfogytak a zsetonjaid';
    $('over-sub').textContent = won ? 'Minden zseton a tiéd – te maradtál az asztalnál utolsóként.' : 'Ezúttal a gép volt a jobb. Kezdj új játszmát!';
    $('over-hands').textContent = g.handNo;
    $('over-pot').textContent = biggestPot;
    $('o-again').hidden = false; $('o-again').textContent = 'Új játék';
    $('o-menu').textContent = 'Kezdőképernyő';
    $('o-wait').hidden = true;
    ovStack = [];
    showOv('ov-over');
  }
  function refreshSegs() {
    document.querySelectorAll('.seg[data-key]').forEach((seg) => {
      const k = seg.dataset.key;
      seg.querySelectorAll('button').forEach((b) => b.classList.toggle('on', String(S[k]) === b.dataset.v));
    });
    $('hint-blinds').textContent = +S.blindEvery ? `a vakok ${S.blindEvery} leosztásonként emelkednek` : 'a vakok végig 5/10 maradnak';
    document.querySelector('#ov-start .sub').innerHTML = S.variant === 'plo'
      ? 'Te a gép ellen – 4 lap a kezedben,<br>ebből pontosan 2-t használhatsz.'
      : 'Te a gép ellen – 2 lap a kezedben,<br>a 7 lapból a legjobb 5 számít.';
  }
  function showStart() {
    clearTimeout(timer);
    if (ON) leaveOnline(true);
    refreshSegs();
    $('btn-continue').hidden = !(g && !E.isGameOver(g)) && !lsGet(LS.save, null);
    $('stats-line').textContent = stats.games ? `Megnyert játszmák: ${stats.wins} / ${stats.games}` : '';
    ovStack = [];
    showOv('ov-start');
  }
  // Vissza a játékválasztóhoz (online előbb kilép a szobából).
  function goHub(e) {
    if (e) e.preventDefault();
    const was = !!ON;
    if (was) leaveOnline(true);
    setTimeout(() => { location.href = '../'; }, was ? 450 : 0);
  }

  // ---------- Események ----------
  function tap(el, fn) { el.addEventListener('click', (e) => { e.preventDefault(); fn(e); }); }
  function init() {
    document.querySelectorAll('.seg[data-key]').forEach((seg) => {
      seg.addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        const k = seg.dataset.key;
        S[k] = NUM_KEYS[k] ? +b.dataset.v : b.dataset.v;
        lsSet(LS.settings, S);
        refreshSegs();
        if (k === 'reveal' && g && !ON) soloSync();
        if (V) render();
      });
    });
    document.querySelectorAll('.ex-cards').forEach((el) => {
      el.innerHTML = E.parseCards(el.dataset.cards).map((c) => cardHTML(c, '', true)).join('');
    });
    tap($('btn-new'), () => newGame());
    tap($('btn-online'), () => showOnlineMenu());
    tap($('btn-continue'), () => {
      if (g && !E.isGameOver(g)) { hideAll(); paused = false; step(); return; } // a futó játszma folytatása
      if (!loadGame()) newGame();
    });
    tap($('btn-settings'), () => showOv('ov-settings'));
    tap($('btn-rules2'), () => showOv('ov-rules'));
    tap($('btn-menu'), () => {
      if (!V) return;
      if (ON) $('menu-sub').textContent = `Online szoba: ${ON.room.code}` + (ON.room.isHost ? ' · te vagy a házigazda' : '');
      else { const me = g.players[0]; $('menu-sub').textContent = `#${g.handNo}. leosztás · zsetonjaid: ${me.chips + (g.phase === 'done' ? 0 : me.committed)}`; }
      showOv('ov-menu');
    });
    tap($('btn-rules'), () => showOv('ov-rules'));
    tap($('btn-hist'), () => { renderHistory(); showOv('ov-hist'); });
    tap($('m-resume'), backOv);
    tap($('m-settings'), () => showOv('ov-settings'));
    tap($('m-rules'), () => showOv('ov-rules'));
    tap($('m-hist'), () => { renderHistory(); showOv('ov-hist'); });
    tap($('m-new'), () => showStart());
    tap($('m-leave'), () => showStart());
    tap($('m-hub'), goHub);
    tap($('o-hub'), goHub);
    tap($('g-hub'), goHub);
    tap($('g-start'), () => showStart());
    tap($('s-close'), backOv);
    tap($('h-close'), backOv);
    tap($('r-close'), backOv);
    tap($('o-again'), () => {
      if (ON) { if (ON.room.isHost) ON.room.act({ t: 'rematch' }); return; }
      newGame();
    });
    tap($('o-menu'), () => showStart());

    tap($('b-fold'), () => humanAct('fold'));
    tap($('b-call'), () => { const L = V && V.legal; if (L) humanAct(L.canCheck ? 'check' : 'call'); });
    tap($('b-raise'), () => {
      if (!myTurn()) return;
      if (!raiseOpen) openRaise();
      else humanAct('raise', raiseTo);
    });
    tap($('b-next'), nextHand);
    $('rp-range').addEventListener('input', onRange);
    tap($('rp-minus'), () => stepRaise(-1));
    tap($('rp-plus'), () => stepRaise(1));
    $('rp-quick').addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b || b.disabled) return;
      const L = V && V.legal;
      if (!L) return;
      raiseTo = quickVal(b.dataset.q, L);
      renderActions();
    });
    $('table-area').addEventListener('click', (e) => { if (raiseOpen && !e.target.closest('#raise-panel')) closeRaise(); });

    document.addEventListener('keydown', (e) => {
      if (ovStack.length) { if (e.key === 'Escape' && $('ov-online').hidden && $('ov-start').hidden && $('ov-gone').hidden) backOv(); return; }
      const k = e.key.toLowerCase();
      if (V && V.phase === 'done' && (k === 'enter' || k === ' ')) { e.preventDefault(); nextHand(); return; }
      if (!myTurn()) return;
      const L = V.legal;
      if (k === 'f') humanAct('fold');
      else if (k === 'c' || k === 'k') humanAct(L.canCheck ? 'check' : 'call');
      else if (k === 'r') { if (!raiseOpen) openRaise(); else humanAct('raise', raiseTo); }
      else if (k === 'enter' && raiseOpen) humanAct('raise', raiseTo);
      else if (k === 'escape') closeRaise();
      else if (raiseOpen && (k === 'arrowup' || k === 'arrowright')) stepRaise(1);
      else if (raiseOpen && (k === 'arrowdown' || k === 'arrowleft')) stepRaise(-1);
    });
    // görgetés/zoom tiltása játék közben (panelek és űrlapmezők kivételével)
    document.addEventListener('touchmove', (e) => { if (!e.target.closest('.panel') && e.target.type !== 'range') e.preventDefault(); }, { passive: false });
    document.addEventListener('gesturestart', (e) => e.preventDefault());
    window.addEventListener('resize', () => { setSizes(); render(); });
    // az asztal mérete akkor is változhat, ha pl. megjelenik a lépésidő-sáv: a tétjelölők helye ehhez igazodik
    if (window.ResizeObserver) {
      let lastH = 0, lastW = 0;
      new ResizeObserver(() => {
        const ta = $('table-area'), h = ta.clientHeight, w = ta.clientWidth;
        if (h === lastH && w === lastW) return;
        lastH = h; lastW = w;
        requestAnimationFrame(() => { setSizes(); if (V) render(); });
      }).observe($('table-area'));
    }
    document.addEventListener('visibilitychange', () => { if (document.hidden && g && !ON && !ovStack.length) $('btn-menu').click(); });
    // visszaszámlálók frissítése online
    setInterval(() => { if (ON && V && (V.turnLeft || V.nextLeft)) render(); }, 500);

    setSizes();
    if (typeof Online !== 'undefined' && Online.urlCode()) showOnlineMenu();
    else showStart();
  }

  // ---------- Teszt-hook ----------
  window.__omaha = {
    engine: E,
    get game() { return g; },
    get view() { return V; },
    get mySeat() { return mySeat; },
    get myHole() { return myHole; },
    get room() { return ON ? ON.room : null; },
    get host() { return H; },
    get settings() { return S; },
    simulate: (opts) => E.simulate(opts),
    act: humanAct, nextHand, newGame, render,
    legal: () => (V ? V.legal : null),
    openRaise, quick: (q) => { const L = V.legal; raiseTo = quickVal(q, L); renderActions(); return raiseTo; },
    setSpeed: (ms) => { SPEEDS.test = { ai: ms, deal: ms }; S.speed = 'test'; },
    setHostSpeed: (ms, next) => { SPEEDS.normal = { ai: ms, deal: ms }; if (next) NEXT_MS = next; },
    hostStep: () => hostStep(),
    isHumanTurn: myTurn
  };

  init();
})();
