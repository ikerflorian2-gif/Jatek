// Francia kártyalapok rajzolása SVG-vel (saját, egyszerű grafika).
// Lap: { id, r, s }  r: 1=Ász, 2..10, 11=Bubi, 12=Dáma, 13=Király, 0=Joker;  s: 0=♠ 1=♥ 2=♦ 3=♣ 4=joker
'use strict';
(function (root) {
  const SUIT_PATH = [
    // pikk
    'M5 0C5 0 0 3.9 0 6.4C0 7.9 1.2 8.9 2.5 8.9C3.4 8.9 4.1 8.5 4.5 7.8C4.4 8.8 3.9 9.5 3.1 10H6.9C6.1 9.5 5.6 8.8 5.5 7.8C5.9 8.5 6.6 8.9 7.5 8.9C8.8 8.9 10 7.9 10 6.4C10 3.9 5 0 5 0Z',
    // kőr
    'M5 9.6C5 9.6 0 6.1 0 3.1C0 1.4 1.3 0.2 2.7 0.2C3.7 0.2 4.5 0.8 5 1.7C5.5 0.8 6.3 0.2 7.3 0.2C8.7 0.2 10 1.4 10 3.1C10 6.1 5 9.6 5 9.6Z',
    // káró
    'M5 0L9 5L5 10L1 5Z',
    // treff
    'M5 0.2A2.35 2.35 0 0 1 7.2 3.4A2.35 2.35 0 1 1 6.1 7.6C6.2 8.6 6.6 9.4 7.2 10H2.8C3.4 9.4 3.8 8.6 3.9 7.6A2.35 2.35 0 1 1 2.8 3.4A2.35 2.35 0 0 1 5 0.2Z',
  ];
  const SUIT_CHAR = ['♠', '♥', '♦', '♣', '★'];
  const SUIT_NAME = ['pikk', 'kőr', 'káró', 'treff', 'joker'];
  const RED = '#D2343F', BLACK = '#1E2230', JOKER_C = '#7C3AED';
  const isRed = (s) => s === 1 || s === 2;
  const color = (c) => (c.r === 0 ? (c.id % 2 ? RED : BLACK) : isRed(c.s) ? RED : BLACK);
  const rankLabel = (r) => (r === 0 ? '★' : r === 1 ? 'A' : r === 11 ? 'B' : r === 12 ? 'D' : r === 13 ? 'K' : String(r));
  const rankName = (r) => (r === 0 ? 'joker' : r === 1 ? 'ász' : r === 11 ? 'bubi' : r === 12 ? 'dáma' : r === 13 ? 'király' : String(r));
  const label = (c) => (c.r === 0 ? 'Joker' : rankLabel(c.r) + SUIT_CHAR[c.s]);

  const pip = (s, x, y, size, fill, flip) =>
    `<path d="${SUIT_PATH[s]}" fill="${fill}" transform="translate(${x} ${y})${flip ? ' rotate(180)' : ''} scale(${size / 10}) translate(-5 -5)"/>`;

  const PIPS = {
    2: [[50, 30], [50, 110]],
    3: [[50, 30], [50, 70], [50, 110]],
    4: [[35, 30], [65, 30], [35, 110], [65, 110]],
    5: [[35, 30], [65, 30], [50, 70], [35, 110], [65, 110]],
    6: [[35, 30], [65, 30], [35, 70], [65, 70], [35, 110], [65, 110]],
    7: [[35, 30], [65, 30], [50, 50], [35, 70], [65, 70], [35, 110], [65, 110]],
    8: [[35, 30], [65, 30], [50, 50], [35, 70], [65, 70], [50, 90], [35, 110], [65, 110]],
    9: [[35, 30], [65, 30], [35, 56.7], [65, 56.7], [50, 70], [35, 83.3], [65, 83.3], [35, 110], [65, 110]],
    10: [[35, 30], [65, 30], [50, 43], [35, 56.7], [65, 56.7], [35, 83.3], [65, 83.3], [50, 97], [35, 110], [65, 110]],
  };

  function corner(c, fill) {
    const rl = rankLabel(c.r);
    const fs = rl.length > 1 ? 21 : 25;
    const t = `<text x="14" y="27" text-anchor="middle" font-size="${fs}" font-weight="800" fill="${fill}" font-family="-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif" letter-spacing="-1.5">${rl}</text>`;
    const s = c.r === 0 ? '' : pip(c.s, 14, 40, 13, fill);
    return t + s;
  }

  function court(c, fill) {
    const tint = isRed(c.s) ? '#FCE9E6' : '#E7EAF4';
    const acc = c.r === 11 ? '#2F9E6B' : c.r === 12 ? '#8B5CF6' : '#E0A526';
    let hat;
    if (c.r === 11) hat = `<ellipse cx="50" cy="34.5" rx="12.5" ry="5" fill="${acc}"/><path d="M58 33 C64 26 69 25 71 27 C66 28 63 31 60 34Z" fill="${fill}"/>`;
    else if (c.r === 12) hat = `<path d="M40 37 L42 29 L46 33 L50 26 L54 33 L58 29 L60 37Z" fill="${acc}"/><circle cx="50" cy="26" r="1.8" fill="#fff"/><circle cx="42" cy="29" r="1.4" fill="#fff"/><circle cx="58" cy="29" r="1.4" fill="#fff"/>`;
    else hat = `<path d="M39 38 L39 27 L44.5 32 L50 24 L55.5 32 L61 27 L61 38Z" fill="${acc}" stroke="#9A6B08" stroke-width=".8"/><rect x="39" y="35.5" width="22" height="3" fill="#C88A12"/>`;
    const fig = `<g>
      <path d="M27 70 C29 58 38 53 50 52 C62 53 71 58 73 70Z" fill="${fill}"/>
      <path d="M44 53 L50 64 L56 53" fill="none" stroke="#fff" stroke-width="1.6" opacity=".85"/>
      ${pip(c.s, 64, 63, 7, '#fff')}
      <circle cx="50" cy="43" r="8.6" fill="#F3D2AC" stroke="${fill}" stroke-width="1"/>
      <circle cx="47" cy="42.5" r="1" fill="#2B2B33"/><circle cx="53" cy="42.5" r="1" fill="#2B2B33"/>
      <path d="M47.3 46.6 Q50 48.4 52.7 46.6" fill="none" stroke="#B4553E" stroke-width="1"/>
      ${c.r === 13 ? `<path d="M44.5 48 Q50 56 55.5 48 Q50 51 44.5 48Z" fill="#8A5A2B"/>` : ''}
      ${hat}</g>`;
    return `<rect x="23" y="18" width="54" height="104" rx="5" fill="${tint}" stroke="${fill}" stroke-width="1.4"/>
      <clipPath id="cc${c.r}${c.s}"><rect x="23.7" y="18.7" width="52.6" height="102.6" rx="4.5"/></clipPath>
      <g clip-path="url(#cc${c.r}${c.s})">${fig}<g transform="rotate(180 50 70)">${fig}</g></g>
      <line x1="23" y1="70" x2="77" y2="70" stroke="${fill}" stroke-width="1" opacity=".5"/>`;
  }

  function joker(c, fill) {
    const a = c.id % 2 ? '#F59E0B' : '#22C55E';
    return `<g transform="translate(0 2)">
      <path d="M33 58 L28 30 L44 46 L50 22 L56 46 L72 30 L67 58Z" fill="${fill}"/>
      <path d="M44 46 L50 22 L56 46 L50 52Z" fill="${a}"/>
      <circle cx="28" cy="30" r="3.5" fill="${a}"/><circle cx="50" cy="22" r="3.5" fill="${JOKER_C}"/><circle cx="72" cy="30" r="3.5" fill="${a}"/>
      <circle cx="50" cy="70" r="13" fill="#F3D2AC" stroke="${fill}" stroke-width="1.2"/>
      <circle cx="45.5" cy="67.5" r="1.4" fill="#2B2B33"/><circle cx="54.5" cy="67.5" r="1.4" fill="#2B2B33"/>
      <path d="M43 74 Q50 81 57 74" fill="none" stroke="#B4553E" stroke-width="1.6"/>
      <path d="M36 85 L42 82 L46 88 L50 82 L54 88 L58 82 L64 85 L60 92 L40 92Z" fill="${JOKER_C}"/>
      <text x="50" y="112" text-anchor="middle" font-size="13" font-weight="900" letter-spacing="2" fill="${fill}" font-family="-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif">JOKER</text></g>`;
  }

  const cache = new Map();
  function faceSVG(c) {
    const key = c.r === 0 ? 'j' + (c.id % 2) : c.r + '_' + c.s;
    let v = cache.get(key);
    if (v) return v;
    const fill = color(c);
    let center = '';
    if (c.r === 0) center = joker(c, fill);
    else if (c.r === 1) center = pip(c.s, 50, 72, 40, fill) + `<circle cx="50" cy="72" r="27" fill="none" stroke="${fill}" stroke-width="1" opacity=".25"/>`;
    else if (c.r >= 11) center = court(c, fill);
    else center = PIPS[c.r].map(([x, y]) => pip(c.s, x, y, 15, fill, y > 72)).join('');
    const cornerTL = corner(c, fill);
    v = `<svg viewBox="0 0 100 140" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="0.5" y="0.5" width="99" height="139" rx="9" fill="#FBFAF6" stroke="#C9C6BC"/>
      ${center}<g>${cornerTL}</g><g transform="rotate(180 50 70)">${cornerTL}</g></svg>`;
    cache.set(key, v);
    return v;
  }

  // Kis lap (kirakásokhoz): nagy index, kevés részlet.
  function miniSVG(c) {
    const key = 'm' + (c.r === 0 ? 'j' + (c.id % 2) : c.r + '_' + c.s);
    let v = cache.get(key);
    if (v) return v;
    const fill = color(c);
    const rl = rankLabel(c.r);
    const fs = rl.length > 1 ? 21 : 25;
    const body = c.r === 0
      ? `<text x="30" y="62" text-anchor="middle" font-size="30" fill="${JOKER_C}">★</text>`
      : pip(c.s, 40, 62, 24, fill) + pip(c.s, 12, 39, 13, fill);
    v = `<svg viewBox="0 0 60 84" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="0.5" y="0.5" width="59" height="83" rx="7" fill="#FBFAF6" stroke="#C9C6BC"/>
      <text x="${c.r === 0 ? 13 : 12}" y="26" text-anchor="middle" font-size="${c.r === 0 ? 22 : fs}" font-weight="800" letter-spacing="-1.5" fill="${c.r === 0 ? JOKER_C : fill}" font-family="-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif">${c.r === 0 ? 'JK' : rl}</text>
      ${body}</svg>`;
    cache.set(key, v);
    return v;
  }

  let BACK = { a: '#6B1C2A', b: '#8E2A3B', line: '#E9B44C' };
  function backSVG() {
    const key = 'back';
    let v = cache.get(key);
    if (v) return v;
    v = `<svg viewBox="0 0 100 140" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <defs><pattern id="bkp" width="12" height="12" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <rect width="12" height="12" fill="${BACK.a}"/><path d="M0 6H12M6 0V12" stroke="${BACK.b}" stroke-width="3"/></pattern></defs>
      <rect x="0.5" y="0.5" width="99" height="139" rx="9" fill="#FBFAF6" stroke="#C9C6BC"/>
      <rect x="6" y="6" width="88" height="128" rx="6" fill="url(#bkp)"/>
      <rect x="6" y="6" width="88" height="128" rx="6" fill="none" stroke="${BACK.line}" stroke-width="1.5" opacity=".8"/>
      <path d="M50 46 L68 70 L50 94 L32 70Z" fill="${BACK.a}" stroke="${BACK.line}" stroke-width="2"/>
      <path d="M50 58 L59 70 L50 82 L41 70Z" fill="${BACK.line}"/></svg>`;
    cache.set(key, v);
    return v;
  }
  function setBack(b) { BACK = b; cache.delete('back'); }

  function html(c, cls, extra) {
    return `<div class="card${cls ? ' ' + cls : ''}" data-id="${c.id}"${extra || ''}>${faceSVG(c)}</div>`;
  }
  function miniHTML(c, cls, extra) {
    return `<div class="mcard${cls ? ' ' + cls : ''}" data-id="${c.id}"${extra || ''}>${miniSVG(c)}</div>`;
  }
  function backHTML(cls, extra) {
    return `<div class="card back${cls ? ' ' + cls : ''}"${extra || ''}>${backSVG()}</div>`;
  }

  const api = { SUIT_PATH, SUIT_CHAR, SUIT_NAME, isRed, color, rankLabel, rankName, label, faceSVG, miniSVG, backSVG, setBack, html, miniHTML, backHTML };
  root.Cards = api;
})(typeof window !== 'undefined' ? window : globalThis);
