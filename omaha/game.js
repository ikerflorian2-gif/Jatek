/* Omaha póker – felület és játékmenet */
(function () {
  'use strict';
  const E = window.OmahaEngine;
  const $ = (id) => document.getElementById(id);
  const LS = { settings: 'omp:settings', save: 'omp:save', stats: 'omp:stats' };
  const DEFAULTS = { variant: 'plo', numOpp: 4, blindEvery: 0, speed: 'normal', reveal: 'all', hint: '1' };
  const SPEEDS = { slow: { ai: 1350, deal: 1000 }, normal: { ai: 780, deal: 650 }, fast: { ai: 300, deal: 330 } };
  const NUM_KEYS = { numOpp: 1, blindEvery: 1 };

  function lsGet(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
  function lsSet(k, v) { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* tárhely nem elérhető */ } }

  const S = Object.assign({}, DEFAULTS, lsGet(LS.settings, {}));
  let stats = Object.assign({ games: 0, wins: 0 }, lsGet(LS.stats, {}));
  let g = null;
  let timer = null;
  let paused = false;
  let history = [];
  let biggestPot = 0;
  let raiseOpen = false, raiseTo = 0;
  let shownBoard = 0;
  let seatEls = [];
  let seatPos = [];
  let betPos = [];
  let flipped = new Set();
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
    const W = Math.min(app.clientWidth, 560), H = window.innerHeight;
    const root = document.documentElement.style;
    const plo = !g || g.variant === 'plo';
    const hw = plo ? Math.min(W * 0.21, H * 0.124, 100) : Math.min(W * 0.25, H * 0.13, 104);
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
    const W = ta.clientWidth, H = ta.clientHeight;
    const cx = W / 2, cy = H * 0.48;
    seatPos = []; betPos = [];
    seatEls.forEach((el, i) => {
      if (!el) return;
      const [px, py] = el._pos;
      const sw = el.offsetWidth || 80, sh = el.offsetHeight || 80;
      const x = Math.max(sw / 2 + 3, Math.min(W - sw / 2 - 3, px / 100 * W));
      const y = Math.max(sh / 2 + 2, Math.min(H - sh / 2 - 2, py / 100 * H));
      el.style.left = x + 'px'; el.style.top = y + 'px';
      el.classList.toggle('left', px < 35);
      el.classList.toggle('right', px > 65);
      seatPos[i] = [x, y];
      if (py < 20) betPos[i] = [x + sw / 2 + 26, y + sh * 0.15];
      else { const f = 0.46; betPos[i] = [x + (cx - x) * f, y + (cy - y) * f]; }
    });
    betPos[0] = [W / 2, H - 14];
  }
  function buildSeats() {
    const box = $('seats');
    box.innerHTML = '';
    seatEls = [null];
    const n = g.players.length - 1;
    const pos = POS[n];
    for (let i = 1; i <= n; i++) {
      const el = document.createElement('div');
      el.className = 'seat' + (pos[i - 1][1] < 20 ? ' below' : '');
      el.innerHTML = '<div class="mcards"></div><div class="sbox"><div class="sname"></div><div class="schips"></div><div class="sstat"></div><span class="dbtn" hidden>D</span></div>';
      el._pos = pos[i - 1];
      box.appendChild(el);
      seatEls.push(el);
    }
    $('hand').classList.toggle('nlhe', g.variant === 'nlhe');
    $('table-area').className = 'table-area k' + n;
    setSizes();
  }

  // ---------- Megjelenítés ----------
  function revealSet() {
    const set = new Set();
    if (!g) return set;
    const live = g.players.filter(E.inHand);
    if (g.phase === 'done' && g.result && !g.result.byFold) {
      if (S.reveal === 'all') g.result.shown.forEach((id) => set.add(id));
      else g.result.pots.forEach((pt) => pt.winners.forEach((id) => set.add(id)));
    } else if (S.reveal === 'all' && g.phase !== 'done' && live.length > 1 && live.filter((p) => !p.allIn).length <= 1 && g.phase === 'deal') {
      live.forEach((p) => set.add(p.id));
    }
    return set;
  }
  function highlightHand() {
    if (!g || g.phase !== 'done' || !g.result || g.result.byFold) return null;
    const r = g.result;
    let id = r.pots[0].winners[0];
    for (const pt of r.pots) if (pt.winners.includes(0)) id = 0;
    return { id, cards: r.hands[id].cards };
  }

  function render() {
    if (!g) return;
    const me = g.players[0];
    // felső sáv
    $('tb-variant').textContent = (g.variant === 'plo' ? 'Omaha PL' : "Hold'em NL") + ' · #' + g.handNo;
    let bl = `Vakok ${g.sb}/${g.bb}`;
    if (g.blindEvery && g.level < E.BLIND_LEVELS.length - 1) {
      const left = g.blindEvery - ((g.handNo - 1) % g.blindEvery) - 1;
      bl += left === 0 ? ' · <span class="up">emelés jön</span>' : ` · <span class="long">emelés ${left} leosztás múlva</span><span class="short">↑ ${left} múlva</span>`;
    }
    $('tb-blinds').innerHTML = bl;

    const rev = revealSet();
    const hl = highlightHand();
    const hlSet = new Set(hl ? hl.cards : []);
    const done = g.phase === 'done';

    // ülések
    for (let i = 1; i < g.players.length; i++) {
      const p = g.players[i], el = seatEls[i];
      if (!el) continue;
      const won = done && g.result && g.result.payouts[p.id] > 0;
      el.classList.toggle('out', p.out);
      el.classList.toggle('folded', p.folded && !p.out);
      el.classList.toggle('active', g.phase === 'bet' && g.toAct === i);
      el.classList.toggle('winner', !!won);
      const show = rev.has(i) && p.hole.length;
      el.classList.toggle('reveal', !!show);
      el.querySelector('.sname').textContent = p.name;
      el.querySelector('.schips').textContent = p.out ? '–' : p.chips;
      const st = el.querySelector('.sstat');
      let txt = '', cls = 'sstat';
      if (p.out) { txt = 'Kiesett'; cls += ' fold'; }
      else if (won) { txt = '+' + (g.result.payouts[p.id] - p.committed > 0 ? g.result.payouts[p.id] - p.committed : g.result.payouts[p.id]); cls += ' win'; if (show && g.result.hands[p.id]) txt = g.result.hands[p.id] ? E.handName(g.result.hands[p.id].score) + ' ' + txt : txt; }
      else if (done && show && g.result.hands[p.id]) { txt = E.handName(g.result.hands[p.id].score); }
      else if (p.folded) { txt = 'Dobott'; cls += ' fold'; }
      else if (p.allIn) { txt = 'All-in'; cls += ' allin'; }
      else if (g.phase === 'bet' && g.toAct === i) { txt = 'gondolkodik'; cls += ' thinking'; }
      else if (p.lastAction) { txt = p.lastAction; if (/^(Emel|Tét)/.test(p.lastAction)) cls += ' raise'; }
      else { txt = p.pers ? p.pers.label : ''; cls += ' pers'; }
      st.className = cls; st.textContent = txt;
      el.querySelector('.dbtn').hidden = g.dealer !== i || p.out;
      const mc = el.querySelector('.mcards');
      let html = '';
      if (!p.out && p.hole.length && (!p.folded || show)) {
        if (show) {
          const fresh = !flipped.has(i);
          html = p.hole.map((c) => cardHTML(c, (fresh ? 'flip ' : '') + (hl && hl.id === i ? (hlSet.has(c) ? 'win' : 'dim') : ''), true)).join('');
          flipped.add(i);
        } else html = p.hole.map(() => cardHTML(null)).join('');
      }
      if (mc._html !== html) { mc.innerHTML = html; mc._html = html; }
    }
    if (!rev.size) flipped.clear();

    // közös lapok
    const board = $('board');
    if (g.board.length < shownBoard || board.children.length !== 5) shownBoard = 0;
    let bh = '';
    for (let i = 0; i < 5; i++) {
      const c = g.board[i];
      if (c === undefined) bh += '<div class="slot"></div>';
      else bh += cardHTML(c, (i >= shownBoard ? 'deal ' : '') + (hl ? (hlSet.has(c) ? 'win' : 'dim') : ''));
    }
    if (board._html !== bh || shownBoard !== g.board.length) { board.innerHTML = bh; board._html = bh; }
    shownBoard = g.board.length;

    // kasszák
    const total = E.potTotal(g);
    let ph = '';
    if (!done && total > 0) {
      ph = `<span class="pot"><i class="chip"></i>Kassza <b>${total}</b></span>`;
      const pots = E.displayPots(g);
      if (pots.length > 1) pots.forEach((pt, i) => { ph += `<span class="pot side"><i class="chip ${i ? 'c3' : 'c2'}"></i><small>${i === 0 ? 'Fő' : i + '. mellék'}</small> ${pt.amount}</span>`; });
    }
    $('pots').innerHTML = ph;

    // tétek
    let bets = '';
    g.players.forEach((p, i) => {
      if (p.bet > 0 && betPos[i]) bets += `<div class="bet" style="left:${betPos[i][0]}px;top:${betPos[i][1]}px"><i class="chip ${p.allIn ? 'c2' : ''}"></i>${p.bet}</div>`;
    });
    $('bets').innerHTML = bets;

    // saját rész
    $('me').classList.toggle('active', g.phase === 'bet' && g.toAct === 0);
    $('me-chips').textContent = me.chips;
    $('me-d').hidden = g.dealer !== 0;
    const ms = $('me-stat');
    let mt = '';
    if (me.out) mt = 'Kiestél';
    else if (done && g.result && g.result.net[0] !== undefined && g.result.payouts[0] > 0) mt = '+' + Math.max(0, g.result.net[0]);
    else if (me.folded) mt = 'Dobtál';
    else if (me.allIn) mt = 'All-in';
    else if (me.lastAction) mt = me.lastAction;
    ms.textContent = mt;
    ms.className = 'me-stat' + (me.allIn && !done ? ' allin' : '');
    let hint = '';
    if (S.hint === '1' && !me.out && !me.folded && g.board.length >= 3 && me.hole.length) {
      const b = E.bestHand(g.variant, me.hole, g.board);
      if (b) hint = E.handName(b.score);
    }
    $('me-hand').textContent = hint;
    const hand = $('hand');
    hand.classList.toggle('folded', me.folded);
    let hh = '';
    if (!me.out) hh = me.hole.map((c) => cardHTML(c, hl && hl.id === 0 ? (hlSet.has(c) ? 'win' : 'dim') : '')).join('');
    if (hand._html !== hh) { hand.innerHTML = hh; hand._html = hh; }

    renderActions();
    renderBanner();
  }

  function renderBanner() {
    const bn = $('banner');
    if (!g || g.phase !== 'done' || !g.result) { bn.hidden = true; bn._k = null; return; }
    const key = 'h' + g.handNo;
    if (bn._k === key) return;
    bn._k = key;
    bn.innerHTML = bannerHTML(g);
    bn.className = 'banner' + ((g.result.payouts[0] || 0) > 0 ? ' good' : '');
    bn.hidden = false;
  }
  function bannerHTML(gg) {
    const r = gg.result, P = gg.players;
    const nm = (id) => id === 0 ? 'Te' : P[id].name;
    const myNet = r.net[0] || 0;
    if (r.byFold) {
      const w = r.pots[0].winners[0];
      const net = r.net[w];
      return w === 0
        ? `<div class="bt">Tiéd a kassza! +${net}</div><div class="bl">Mindenki más dobott</div>`
        : `<div class="bt">${esc(nm(w))} viszi a kasszát</div><div class="bl">Mindenki más dobott · ${r.pots[0].amount} zseton</div>`;
    }
    const main = r.pots[0];
    let title;
    const iWon = (r.payouts[0] || 0) > 0;
    if (iWon) title = myNet > 0 ? `Nyertél! +${myNet}` : 'Visszanyerted a téted egy részét';
    else if (main.winners.length > 1) title = 'Osztott kassza: ' + main.winners.map(nm).join(', ');
    else title = `${esc(nm(main.winners[0]))} nyert`;
    if (iWon && main.winners.length > 1 && r.pots.length === 1) title = `Osztott kassza! +${Math.max(0, myNet)}`;
    let hand = main.name;
    if (iWon) { const mine = r.pots.find((pt) => pt.winners.includes(0)); hand = mine.name; }
    const dt = r.hands[iWon ? 0 : main.winners[0]] ? E.handDetail(r.hands[iWon ? 0 : main.winners[0]].score) : '';
    let lines = '';
    if (r.pots.length > 1 || main.winners.length > 1) {
      lines = r.pots.map((pt, i) => {
        const label = r.pots.length > 1 ? (i === 0 ? 'Főkassza' : i + '. mellékkassza') : 'Kassza';
        return `<div class="bl">${label} ${pt.amount}: ${pt.winners.map((id) => esc(nm(id))).join(' + ')}${pt.uncontested ? ' (egyedül jogosult)' : ' – ' + pt.name}</div>`;
      }).join('');
    }
    return `<div class="bt">${title}</div><div class="bh">${hand}${dt ? ' <span style="font-weight:600;color:#D4D4D8">(' + dt + ')</span>' : ''}</div>${lines}`;
  }

  function isHumanTurn() { return g && g.phase === 'bet' && g.toAct === 0 && !paused; }

  function renderActions() {
    const main = $('act-main'), next = $('act-next'), wait = $('act-wait');
    if (!g) { main.hidden = next.hidden = true; wait.textContent = ''; return; }
    if (g.phase === 'done') {
      main.hidden = true; closeRaise(true);
      next.hidden = E.isGameOver(g);
      wait.textContent = E.isGameOver(g) ? 'A játszmának vége' : '';
      return;
    }
    next.hidden = true;
    if (g.phase === 'bet' && g.toAct === 0) {
      main.hidden = false; wait.textContent = '';
      const L = E.legal(g);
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
    } else {
      main.hidden = true; closeRaise(true);
      const live = g.players.filter(E.inHand).length;
      if (g.phase === 'bet') wait.innerHTML = `<span class="thinking">${esc(g.players[g.toAct].name)} gondolkodik</span>`;
      else if (g.players[0].folded && live > 1) wait.textContent = 'Kimaradtál ebből a leosztásból';
      else wait.textContent = g.street >= 3 ? 'Leszámolás…' : 'Osztás…';
    }
  }

  // ---------- Emelés panel ----------
  function roundStep(v, L) {
    const st = g.sb;
    let r = Math.round(v / st) * st;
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
    const L = E.legal(g);
    if (!L || !L.canRaise) return;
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
      if (q === 'pot') b.textContent = g.variant === 'plo' ? 'Kassza (max)' : 'Kassza';
    });
    const word = L.isBet ? 'Tét' : 'Emelés';
    const lim = g.variant === 'plo' ? `pot-limit max: ${L.maxTo}` : `max: ${L.maxTo}`;
    $('rp-info').innerHTML = `${word} összesen <b>${raiseTo}</b>-ra · min ${L.minTo} · ${lim}`;
  }
  function onRange() {
    const L = E.legal(g);
    if (!L || !L.canRaise) return;
    const t = +$('rp-range').value / 1000;
    raiseTo = t >= 1 ? L.maxTo : t <= 0 ? L.minTo : roundStep(L.minTo + (L.maxTo - L.minTo) * t, L);
    renderActions();
  }
  function stepRaise(dir) {
    const L = E.legal(g);
    if (!L || !L.canRaise) return;
    const st = g.bb;
    let v = raiseTo + dir * st;
    v = Math.round(v / st) * st;
    raiseTo = Math.max(L.minTo, Math.min(L.maxTo, v));
    renderActions();
  }

  // ---------- Játékmenet ----------
  function schedule(fn, ms) {
    clearTimeout(timer);
    timer = setTimeout(() => { timer = null; if (!paused) fn(); }, ms);
  }
  function step() {
    render();
    clearTimeout(timer);
    if (!g || paused) return;
    if (g.phase === 'bet') {
      if (g.toAct !== 0) schedule(aiMove, sp().ai);
    } else if (g.phase === 'deal') {
      schedule(() => { E.advance(g); step(); }, sp().deal);
    } else if (g.phase === 'done') handDone();
  }
  function aiMove() {
    if (!g || g.phase !== 'bet' || g.toAct === 0) return;
    let d;
    try { d = E.aiDecide(g, Math.random, { iters: 300, budget: 30 }); E.act(g, d.type, d.amount); }
    catch (e) { console.warn('AI hiba', e); const L = E.legal(g); E.act(g, L.canCheck ? 'check' : 'fold'); }
    step();
  }
  function humanAct(type, amount) {
    if (!isHumanTurn()) return false;
    raiseOpen = false; $('raise-panel').hidden = true;
    try { E.act(g, type, amount); } catch (e) { console.warn(e.message); return false; }
    step();
    return true;
  }
  function handDone() {
    if (g._handled === g.handNo) return;
    g._handled = g.handNo;
    const r = g.result;
    const pot = r.pots.reduce((s, p) => s + p.amount, 0);
    biggestPot = Math.max(biggestPot, pot);
    addHistory();
    if (E.isGameOver(g)) {
      lsSet(LS.save, null);
      const won = g.players[0].chips > 0;
      stats.games++; if (won) stats.wins++;
      lsSet(LS.stats, stats);
      setTimeout(() => showGameOver(won), 1800);
    } else saveGame();
  }
  function nextHand() {
    if (!g || g.phase !== 'done' || E.isGameOver(g)) return;
    closeRaise(true);
    E.startHand(g);
    shownBoard = 0; flipped.clear();
    step();
  }
  function newGame() {
    clearTimeout(timer);
    g = E.newGame({ variant: S.variant, numOpp: +S.numOpp, blindEvery: +S.blindEvery });
    history = []; biggestPot = 0;
    buildSeats();
    hideAll();
    paused = false;
    E.startHand(g);
    shownBoard = 0; flipped.clear();
    step();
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
    clearTimeout(timer);
    g = E.newGame({ variant: s.variant, numOpp: s.players.length - 1, blindEvery: s.blindEvery });
    s.players.forEach((sp2, i) => {
      const p = g.players[i];
      p.name = i === 0 ? 'Te' : sp2.name; p.chips = sp2.chips;
      p.pers = sp2.pers ? E.PERSONAS.find((x) => x.key === sp2.pers) || null : null;
    });
    g.totalChips = g.players.reduce((a, p) => a + p.chips, 0);
    g.handNo = s.handNo; g.dealer = s.dealer;
    history = s.history || []; biggestPot = s.biggestPot || 0;
    if (E.isGameOver(g)) { lsSet(LS.save, null); return false; }
    buildSeats();
    hideAll(); paused = false;
    E.startHand(g);
    shownBoard = 0; flipped.clear();
    step();
    return true;
  }

  // ---------- Előzmények ----------
  function addHistory() {
    const r = g.result;
    const shows = [];
    if (!r.byFold) {
      const rev = revealSet();
      for (const id of r.shown) if (id === 0 || rev.has(id)) shows.push({ name: g.players[id].name, cards: g.players[id].hole.map(E.cardStr), hand: E.handName(r.hands[id].score) });
    }
    history.unshift({
      no: g.handNo, variant: g.variant, sb: g.sb, bb: g.bb,
      board: g.board.map(E.cardStr), mine: g.players[0].hole.map(E.cardStr),
      net: r.net[0] || 0, log: g.log.map((l) => [l.street, l.text]), shows,
      banner: bannerHTML(g).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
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

  // ---------- Overlay-ek ----------
  const OVS = ['ov-start', 'ov-menu', 'ov-settings', 'ov-hist', 'ov-rules', 'ov-over'];
  let ovStack = [];
  function showOv(id) {
    if (ovStack[ovStack.length - 1] !== id) ovStack.push(id);
    OVS.forEach((o) => { $(o).hidden = o !== id; });
    paused = true; clearTimeout(timer);
  }
  function backOv() {
    ovStack.pop();
    const prev = ovStack[ovStack.length - 1];
    if (prev) { OVS.forEach((o) => { $(o).hidden = o !== prev; }); return; }
    hideAll();
    if (g) { paused = false; step(); }
  }
  function hideAll() { OVS.forEach((o) => { $(o).hidden = true; }); ovStack = []; }
  function showGameOver(won) {
    $('over-title').textContent = won ? 'Győzelem!' : 'Elfogytak a zsetonjaid';
    $('over-sub').textContent = won ? 'Minden zseton a tiéd – te maradtál az asztalnál utolsóként.' : 'Ezúttal a gép volt a jobb. Kezdj új játszmát!';
    $('over-hands').textContent = g.handNo;
    $('over-pot').textContent = biggestPot;
    ovStack = [];
    showOv('ov-over');
  }
  function refreshSegs() {
    document.querySelectorAll('.seg').forEach((seg) => {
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
    refreshSegs();
    $('btn-continue').hidden = !(g && !E.isGameOver(g)) && !lsGet(LS.save, null);
    $('stats-line').textContent = stats.games ? `Megnyert játszmák: ${stats.wins} / ${stats.games}` : '';
    ovStack = [];
    showOv('ov-start');
  }

  // ---------- Események ----------
  function tap(el, fn) {
    el.addEventListener('click', (e) => { e.preventDefault(); fn(e); });
  }
  function init() {
    document.querySelectorAll('.seg').forEach((seg) => {
      seg.addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        const k = seg.dataset.key;
        S[k] = NUM_KEYS[k] ? +b.dataset.v : b.dataset.v;
        lsSet(LS.settings, S);
        refreshSegs();
        if (g && k === 'reveal') render();
        if (g && k === 'hint') render();
      });
    });
    document.querySelectorAll('.ex-cards').forEach((el) => {
      el.innerHTML = E.parseCards(el.dataset.cards).map((c) => cardHTML(c, '', true)).join('');
    });
    tap($('btn-new'), () => newGame());
    tap($('btn-continue'), () => {
      if (g && !E.isGameOver(g)) { hideAll(); paused = false; step(); return; } // a futó játszma folytatása
      if (!loadGame()) newGame();
    });
    tap($('btn-settings'), () => showOv('ov-settings'));
    tap($('btn-rules2'), () => showOv('ov-rules'));
    tap($('btn-menu'), () => {
      if (!g) return;
      const me = g.players[0];
      $('menu-sub').textContent = `#${g.handNo}. leosztás · zsetonjaid: ${me.chips + (g.phase === 'done' ? 0 : me.committed)}`;
      showOv('ov-menu');
    });
    tap($('btn-rules'), () => showOv('ov-rules'));
    tap($('btn-hist'), () => { renderHistory(); showOv('ov-hist'); });
    tap($('m-resume'), backOv);
    tap($('m-settings'), () => showOv('ov-settings'));
    tap($('m-rules'), () => showOv('ov-rules'));
    tap($('m-hist'), () => { renderHistory(); showOv('ov-hist'); });
    tap($('m-new'), () => showStart());
    tap($('s-close'), backOv);
    tap($('h-close'), backOv);
    tap($('r-close'), backOv);
    tap($('o-again'), () => newGame());
    tap($('o-menu'), () => showStart());

    tap($('b-fold'), () => humanAct('fold'));
    tap($('b-call'), () => { const L = E.legal(g); if (L) humanAct(L.canCheck ? 'check' : 'call'); });
    tap($('b-raise'), () => {
      if (!isHumanTurn()) return;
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
      const L = E.legal(g);
      if (!L) return;
      raiseTo = quickVal(b.dataset.q, L);
      renderActions();
    });
    // a felület üres részére koppintva bezáródik az emelés panel
    $('table-area').addEventListener('click', (e) => { if (raiseOpen && !e.target.closest('#raise-panel')) closeRaise(); });

    document.addEventListener('keydown', (e) => {
      if (ovStack.length) { if (e.key === 'Escape') backOv(); return; }
      const k = e.key.toLowerCase();
      if (g && g.phase === 'done' && (k === 'enter' || k === ' ')) { e.preventDefault(); nextHand(); return; }
      if (!isHumanTurn()) return;
      const L = E.legal(g);
      if (k === 'f') humanAct('fold');
      else if (k === 'c' || k === 'k') humanAct(L.canCheck ? 'check' : 'call');
      else if (k === 'r') { if (!raiseOpen) openRaise(); else humanAct('raise', raiseTo); }
      else if (k === 'enter' && raiseOpen) humanAct('raise', raiseTo);
      else if (k === 'escape') closeRaise();
      else if (raiseOpen && (k === 'arrowup' || k === 'arrowright')) stepRaise(1);
      else if (raiseOpen && (k === 'arrowdown' || k === 'arrowleft')) stepRaise(-1);
    });
    // görgetés/zoom tiltása játék közben (panelek görgethetők maradnak)
    document.addEventListener('touchmove', (e) => { if (!e.target.closest('.panel') && e.target.type !== 'range') e.preventDefault(); }, { passive: false });
    document.addEventListener('gesturestart', (e) => e.preventDefault());
    window.addEventListener('resize', () => { setSizes(); render(); });
    document.addEventListener('visibilitychange', () => { if (document.hidden && g && !ovStack.length) { $('btn-menu').click(); } });

    setSizes();
    showStart();
  }

  // ---------- Teszt-hook ----------
  window.__omaha = {
    engine: E,
    get game() { return g; },
    get settings() { return S; },
    simulate: (opts) => E.simulate(opts),
    act: humanAct, nextHand, newGame, render,
    legal: () => (g ? E.legal(g) : null),
    openRaise, quick: (q) => { const L = E.legal(g); raiseTo = quickVal(q, L); renderActions(); return raiseTo; },
    setSpeed: (ms) => { SPEEDS.test = { ai: ms, deal: ms }; S.speed = 'test'; },
    isHumanTurn
  };

  init();
})();
