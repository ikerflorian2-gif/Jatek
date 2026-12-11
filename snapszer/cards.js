// Snapszer — magyar kártya (Tell-minta, 1835 nyomán) saját vektoros újrarajzolása.
// Minden lap kétfejű: a bal felső félben a kép, a jobb alsó félben ugyanaz 180°-kal elforgatva.
// A lapokat kódból építjük újrahasznosítható részekből (színjelek, alakok), és data URI-ként tároljuk.
'use strict';

(function () {
  const OUT = '#1a1a1a';
  const SKIN = '#F6D2B0';
  const GOLD = '#F2C230';
  const RED = '#D7262E', BLUE = '#2B6CC4', GREEN = '#2E9E48', YEL = '#F2C230', PURP = '#8E3FA8';

  // ---------- színjelek (20×20-as dobozban) ----------
  const SUIT = {
    // piros: szív
    p: '<path class="o" d="M10 18.6C3 13.6 1 9.6 1 6.4 1 3.4 3.3 1.3 5.8 1.3c1.9 0 3.4 1.1 4.2 2.7.8-1.6 2.3-2.7 4.2-2.7 2.5 0 4.8 2.1 4.8 5.1 0 3.2-2 7.2-9 12.2z" fill="#E3202C"/>' +
       '<path d="M10 17.6c5.8-4.4 7.9-7.9 7.9-11 0-1.8-.9-3.2-2.3-3.9 1.2 2.6-.6 8.3-5.6 14.9z" fill="#A3121C" opacity=".55"/>' +
       '<path d="M4.2 4.2c-1.3.8-1.8 2.3-1.5 3.8" fill="none" stroke="#fff" stroke-width="1.1" stroke-linecap="round" opacity=".7"/>',
    // tök: csengő (sárga felső rész, piros öv, zöld alj, rés)
    t: '<circle class="o" cx="10" cy="2.6" r="1.5" fill="none" stroke-width=".9"/>' +
       '<path d="M2.4 10.8a7.6 7.6 0 0 1 15.2 0z" fill="#F6CB1D"/>' +
       '<path d="M2.4 10.8a7.6 7.6 0 0 0 15.2 0z" fill="#2E9E48"/>' +
       '<path d="M2.5 9.5h15v2.6h-15z" fill="#D7262E"/>' +
       '<circle class="o" cx="10" cy="10.8" r="7.6" fill="none"/>' +
       '<path class="o" d="M2.6 9.5h14.8M2.6 12.1h14.8" fill="none" stroke-width=".5"/>' +
       '<circle cx="10" cy="14.2" r="1.3" fill="#1a1a1a"/><path d="M10 14.6v3.6" stroke="#1a1a1a" stroke-width="1.1"/>' +
       '<path d="M5.4 6.3c1-1.4 2.4-2.1 3.8-2.3" fill="none" stroke="#fff" stroke-width="1" stroke-linecap="round" opacity=".75"/>',
    // zöld: levél erezettel (kétszínű)
    z: '<path class="o" d="M10 .9c4.2 3.6 8.6 6.6 7.8 11.4-.5 3-3.7 4.4-7.8 3.6-4.1.8-7.3-.6-7.8-3.6C1.4 7.5 5.8 4.5 10 .9z" fill="#2E9E48"/>' +
       '<path d="M10 1.8c3.8 3.4 7.6 6.2 6.9 10.4-.4 2.4-3.1 3.6-6.9 2.9z" fill="#9FD13B"/>' +
       '<path class="o" d="M10 2.6V19.2M10 6.2L6.8 4.4M10 6.2l3.2-1.8M10 9.2L5.2 6.9M10 9.2l4.8-2.3M10 12.2L4.6 9.9M10 12.2l5.4-2.3" fill="none" stroke-width=".55"/>',
    // makk: barna-sárga-piros csíkos sapka, olajzöld termés
    m: '<path class="o" d="M4.6 8.6c0 5 2.6 9 5.4 10 2.8-1 5.4-5 5.4-10z" fill="#9BB03A"/>' +
       '<path d="M11.8 9.4c0 4-1 6.8-2.2 8.4 2.6-1.4 4.6-4.4 4.8-8.4z" fill="#5E7A22" opacity=".6"/>' +
       '<path d="M7 10c0 2.6.6 4.8 1.6 6.2" fill="none" stroke="#F4E58A" stroke-width="1" stroke-linecap="round" opacity=".8"/>' +
       '<path class="o" d="M3.2 9.2C3 5 6 2.6 10 2.6s7 2.4 6.8 6.6z" fill="#8A4B1C"/>' +
       '<path d="M5.4 9.1c.1-3.2 1.4-5.2 3-6.2-.9 1.6-1.2 3.6-1.2 6.2zM10.9 9.1c0-3-.5-5-1.4-6.4 2 .9 3.2 3 3.4 6.4z" fill="#F6CB1D"/>' +
       '<path d="M8.1 9.1c0-2.8.4-4.9 1.4-6.4.8 1.6 1.3 3.5 1.3 6.4zM13.6 9.1c-.2-2.6-1-4.6-2.4-5.9 2.1.6 3.6 2.6 3.9 5.9z" fill="#D7262E"/>' +
       '<path class="o" d="M3.2 9.2h13.6" stroke-width=".6"/>' +
       '<path class="o" d="M10 2.6c0-1 .5-1.8 1.6-2.2" fill="none" stroke-width="1.1"/>',
  };
  const STYLE = '<style>.o{stroke:#1a1a1a;stroke-width:.7;stroke-linejoin:round;stroke-linecap:round}.t{font-family:Georgia,"Times New Roman",serif}</style>';
  const symDef = (s) => '<symbol id="S" viewBox="0 0 20 20">' + SUIT[s] + '</symbol>';
  const use = (x, y, w, rot) => '<use href="#S" xlink:href="#S" x="' + (x - w / 2) + '" y="' + (y - w / 2) + '" width="' + w + '" height="' + w + '"' + (rot ? ' transform="rotate(' + rot + ' ' + x + ' ' + y + ')"' : '') + '/>';

  // ---------- alak-részek (fej középpontja az origó) ----------
  function arm(pts, sleeve, stripe) {
    const d = 'M' + pts.map((p) => p.join(' ')).join('L');
    const h = pts[pts.length - 1];
    return '<path d="' + d + '" fill="none" stroke="' + OUT + '" stroke-width="8.2" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<path d="' + d + '" fill="none" stroke="' + sleeve + '" stroke-width="6.8" stroke-linecap="round" stroke-linejoin="round"/>' +
      (stripe ? '<path d="' + d + '" fill="none" stroke="' + stripe + '" stroke-width="1.6" stroke-dasharray="2.2 2.4" stroke-linecap="round"/>' : '') +
      '<circle class="o" cx="' + h[0] + '" cy="' + h[1] + '" r="2.7" fill="' + SKIN + '"/>';
  }
  function head(o) {
    let s = '';
    const hair = o.hair || '#5A3A1E';
    if (o.female) s += '<path class="o" d="M-7.6 -1C-8.6 8-9 14-6 17H6C9 14 8.6 8 7.6-1z" fill="' + hair + '"/>';
    s += '<ellipse class="o" cx="0" cy="-1" rx="7.4" ry="8.4" fill="' + hair + '"/>';
    s += '<path d="M-2.6 5.5h5.2v7h-5.2z" fill="' + SKIN + '" class="o"/>';
    s += '<ellipse class="o" cx="0" cy="0" rx="6.1" ry="7.5" fill="' + SKIN + '"/>';
    s += '<circle cx="-3.6" cy="2.4" r="1.5" fill="#EE9A86" opacity=".55"/><circle cx="3.6" cy="2.4" r="1.5" fill="#EE9A86" opacity=".55"/>';
    s += '<ellipse cx="-2.4" cy="-.9" rx=".8" ry=".95" fill="' + OUT + '"/><ellipse cx="2.4" cy="-.9" rx=".8" ry=".95" fill="' + OUT + '"/>';
    s += '<path d="M-3.6-2.9q1.2-.8 2.3-.2M3.6-2.9q-1.2-.8-2.3-.2" fill="none" stroke="' + OUT + '" stroke-width=".55" stroke-linecap="round"/>';
    s += '<path d="M0-.4q1.3 2.6-.3 3.2" fill="none" stroke="#8A5A3C" stroke-width=".55" stroke-linecap="round"/>';
    if (o.beard) {
      s += '<path class="o" d="M-6 1.2C-6.6 9-3 12.6 0 13.2 3 12.6 6.6 9 6 1.2 4.4 4.6 2.2 5.6 0 5.6S-4.4 4.6-6 1.2z" fill="' + o.beard + '"/>';
      s += '<path class="o" d="M-3.9 4.1Q0 2.4 3.9 4.1 0 5.1-3.9 4.1z" fill="' + o.beard + '" stroke-width=".45"/>';
      s += '<path d="M-1.3 5.6h2.6" stroke="#9B2C2C" stroke-width=".8" stroke-linecap="round"/>';
    } else {
      s += '<path d="M-1.7 4.4Q0 5.4 1.7 4.4" fill="none" stroke="#9B2C2C" stroke-width=".7" stroke-linecap="round"/>';
    }
    s += hat(o);
    return s;
  }
  function hat(o) {
    const c = o.hatC || RED, c2 = o.hatC2 || GOLD;
    switch (o.hat) {
      case 'crown':
        return '<path class="o" d="M-6.6-4.6Q0-14 6.6-4.6z" fill="#B91C1C"/>' +
          '<path class="o" d="M-7.6-3.4L-8.6-14l4 4.6L0-16.4l4.6 7 4-4.6-1 10.6z" fill="' + GOLD + '"/>' +
          '<path class="o" d="M-7.9-5.8H7.9V-2.6H-7.9z" fill="#D9A21B"/>' +
          '<circle cx="-4" cy="-4.2" r="1" fill="' + RED + '"/><circle cx="0" cy="-4.2" r="1.1" fill="' + BLUE + '"/><circle cx="4" cy="-4.2" r="1" fill="' + RED + '"/>' +
          '<circle class="o" cx="0" cy="-16.6" r="1.2" fill="' + GOLD + '" stroke-width=".5"/><circle class="o" cx="-8.6" cy="-14.4" r=".9" fill="' + GOLD + '" stroke-width=".5"/><circle class="o" cx="8.6" cy="-14.4" r=".9" fill="' + GOLD + '" stroke-width=".5"/>';
      case 'beret':
        return '<path class="o" d="M3-8.4C9-16 17-19 23-15.6 17-15 11-12 5.4-6.8z" fill="' + c2 + '"/>' +
          '<path d="M6-8.6C11-13.4 16-15.4 21-15.2" fill="none" stroke="#fff" stroke-width=".6" opacity=".7"/>' +
          '<ellipse class="o" cx="1" cy="-5.8" rx="11.2" ry="3.4" transform="rotate(-8 1 -5.8)" fill="' + c + '"/>' +
          '<path class="o" d="M-7-6.6C-7.4-13.4 7-14.6 8.2-7.6z" fill="' + c + '"/>' +
          '<path d="M-6.6-8.4Q1-10.8 8-9" fill="none" stroke="' + c2 + '" stroke-width="1.4"/>';
      case 'cap':
        return '<path class="o" d="M-7.6-3.2C-8.6-12-2-15.4 3-14.4 9-13.2 10.2-7.4 8.2-3.2z" fill="' + c + '"/>' +
          '<path class="o" d="M-8.2-4.6Q0-8 8.8-4.6V-2.4Q0-5.8-8.2-2.4z" fill="' + c2 + '"/>' +
          '<path class="o" d="M6-12C9-17 13-18 15.6-16.4 12.6-15.8 10-14 7.6-10.8z" fill="#fff"/>';
      case 'helmet':
        return '<path class="o" d="M-7.6-2.4C-8.2-12.6 8.2-12.6 7.6-2.4z" fill="#C9CED6"/>' +
          '<path class="o" d="M-8.8-3.2H8.8V-1.2H-8.8z" fill="#9AA3AE"/>' +
          '<path d="M-3-10.6Q0-11.8 3-10.6" fill="none" stroke="#fff" stroke-width=".8"/>' +
          '<path class="o" d="M0-11C3-18 10-20 14-16.4 9-16.2 6-14 3-9.6z" fill="' + c + '"/>' +
          '<path class="o" d="M-1-11C-4-17-1-20 2-20.4 0-17.4 1-14 2-10.8z" fill="' + c2 + '"/>';
      case 'straw':
        return '<ellipse class="o" cx="0" cy="-5.4" rx="12.6" ry="3.4" fill="#F3D36B"/>' +
          '<path class="o" d="M-6.4-6C-6.4-12.4 6.4-12.4 6.4-6z" fill="#F3D36B"/><path d="M-6.4-7.4H6.4" stroke="' + RED + '" stroke-width="1.4"/>';
      case 'hood':
        return '<path class="o" d="M-9.6 8C-11-4-7.6-11.8 0-11.8S11-4 9.6 8L6.4 6.4C7.4-1 5-6.6 0-6.6S-7.4-1-6.4 6.4z" fill="' + c + '"/>';
      case 'wreath':
        return '<path d="M-7-5.6Q0-10.4 7-5.6" fill="none" stroke="' + GREEN + '" stroke-width="1.6"/>' +
          [-6, -3, 0, 3, 6].map((x, i) => '<circle class="o" cx="' + x + '" cy="' + (-6.8 - (i % 2 ? 1.6 : 0) - (x === 0 ? 1 : 0)) + '" r="1.3" fill="' + (i % 2 ? '#F8A8C8' : '#fff') + '" stroke-width=".4"/>').join('');
      default: return '';
    }
  }
  // Mellkép: palást, zeke, öv, fodros gallér, karok (pose szerint), fej.
  function figure(o) {
    let s = '';
    if (o.cloak) {
      s += '<path class="o" d="M-13 15C-26 22-33 44-36 74H36C33 44 26 22 13 15z" fill="' + o.cloak + '"/>';
      if (o.ermine) {
        const e = 'M-13.6 16C-21 26-24 46-25 74M13.6 16C21 26 24 46 25 74';
        s += '<path d="' + e + '" fill="none" stroke="' + OUT + '" stroke-width="5.2"/><path d="' + e + '" fill="none" stroke="#fff" stroke-width="4"/>' +
          '<path d="' + e + '" fill="none" stroke="' + OUT + '" stroke-width="1.3" stroke-dasharray=".1 4.2" stroke-linecap="round"/>';
      } else if (o.lining) {
        s += '<path d="M-14.6 18C-22 28-26 46-28 74M14.6 18C22 28 26 46 28 74" fill="none" stroke="' + o.lining + '" stroke-width="3.2"/>';
      }
    }
    if (o.back) s += o.back;
    s += '<path class="o" d="M-13 15Q0 19 13 15L12.4 42 15.6 66H-15.6L-12.4 42z" fill="' + o.coat + '"/>';
    s += '<path d="M-8.4 18.4V40.6M8.4 18.4V40.6" stroke="' + o.coat2 + '" stroke-width="3.2"/>';
    s += '<path d="M-9.4 46-10.6 66M-3.2 46-3.6 66M3.2 46 3.6 66M9.4 46 10.6 66" stroke="' + o.coat2 + '" stroke-width="2.4"/>';
    s += '<path class="o" d="M-2.6 17.6H2.6V40.4H-2.6z" fill="' + (o.placket || o.coat2) + '"/>';
    s += [22, 28, 34].map((y) => '<circle cx="0" cy="' + y + '" r=".9" fill="' + GOLD + '" class="o" stroke-width=".4"/>').join('');
    s += '<path class="o" d="M-12.8 40.4H12.8V44.6H-12.8z" fill="#4A2A12"/><path class="o" d="M-2.2 39.8H2.2V45.2H-2.2z" fill="' + GOLD + '"/>';
    if (o.chain) s += '<path d="M-9 17Q0 30 9 17" fill="none" stroke="' + GOLD + '" stroke-width="1.5" stroke-dasharray="1.4 .6"/><circle class="o" cx="0" cy="25.6" r="1.8" fill="' + GOLD + '"/>';
    s += o.arms || '';
    s += '<path class="o" d="M-9 14.2C-9 11.2 9 11.2 9 14.2 9 17 -9 17 -9 14.2z" fill="#fff"/>';
    s += '<path d="M-6 12.6v3M-3 12.2v3.8M0 12v4M3 12.2v3.8M6 12.6v3" stroke="#B8B8B8" stroke-width=".45"/>';
    s += head(o);
    s += o.front || '';
    return '<g transform="translate(' + o.x + ' ' + o.y + ')' + (o.k ? ' scale(' + o.k + ')' : '') + '">' + s + '</g>';
  }

  // ---------- színenkénti színek, nevek ----------
  const PAL = {
    p: { coat: YEL, coat2: GREEN, sleeve: RED, cloak: RED, lining: BLUE, hat: BLUE, hat2: RED, horse: '#F2EFE9', mane: '#B5ADA0', alt: BLUE },
    t: { coat: BLUE, coat2: YEL, sleeve: RED, cloak: YEL, lining: RED, hat: RED, hat2: '#fff', horse: '#A8622F', mane: '#3B2212', alt: GREEN },
    z: { coat: GREEN, coat2: RED, sleeve: BLUE, cloak: RED, lining: YEL, hat: BLUE, hat2: GREEN, horse: '#F2EFE9', mane: '#B5ADA0', alt: YEL },
    m: { coat: RED, coat2: YEL, sleeve: GREEN, cloak: BLUE, lining: RED, hat: RED, hat2: YEL, horse: '#8C5126', mane: '#2E1A0C', alt: PURP },
  };
  const NAMES = {
    p: ['Hermann Gessler', 'Kuoni d. Hirt'], t: ['Stüssi d. Flurschütz', 'Itell Reding'],
    z: ['Ulrich Rudenz', 'Walter Fürst'], m: ['Wilhelm Tell', 'Rudolf Harras'],
  };
  const HAIR = { p: '#5A3A1E', t: '#7A4A22', z: '#3A2716', m: '#6B4423' };
  const SEASON = { p: 'Tavasz', t: 'Nyár', z: 'Ősz', m: 'Tél' };
  const RANK = { 11: 'Á', 10: 'X', 4: 'K', 3: 'F', 2: 'A' };

  function index(v) {
    return '<text class="t" x="12.4" y="21" font-size="17.5" font-weight="700" text-anchor="middle" fill="' + OUT + '">' + RANK[v] + '</text>' +
      use(12.4, 29.4, 12.5) +
      '<text x="12.4" y="43.2" font-family="system-ui,-apple-system,sans-serif" font-size="6" font-weight="700" text-anchor="middle" fill="#7A6F60">' + v + '</text>';
  }
  const nameTxt = (n) => '<text class="t" x="0" y="0" font-size="4.3" font-style="italic" fill="#3A3A3A" transform="translate(7.6 86) rotate(-90)">' + n + '</text>';

  // ---------- lapképek (a bal felső fél, kártya-koordinátákban) ----------
  function felso(s) {
    const P = PAL[s];
    const hx = 57, hy = 29.5, k = 1.2;
    let held;
    if (s === 'm') {   // Tell: számszeríj a jobb kézben
      held = '<path class="o" d="M10 36L24 22" stroke="#6B3E1E" stroke-width="2"/><path class="o" d="M17 22C21 23 24 26 25 30" fill="none" stroke="#8A8F98" stroke-width="1.6"/><path d="M17 22L25 30" stroke="#ddd" stroke-width=".5"/>';
    } else {           // kard a jobb kézben
      held = '<path class="o" d="M11 38L25 62" stroke="#C9CED6" stroke-width="2"/><path class="o" d="M7.6 37.4L14.4 33.6" stroke="' + GOLD + '" stroke-width="1.8"/>';
    }
    const arms = arm([[-12, 18], [-18, 13], [-20, 4]], P.sleeve, P.coat2) + arm([[12, 18], [18, 29], [11, 37]], P.sleeve, P.coat2);
    return figure({ x: hx, y: hy, k, coat: P.coat, coat2: P.coat2, cloak: P.alt === YEL ? BLUE : P.cloak, lining: P.lining, hat: 'beret', hatC: P.hat, hatC2: P.hat2,
      hair: HAIR[s], beard: s === 't' ? null : HAIR[s], arms, front: held }) +
      use(hx - 20 * k, hy - 8.4 * k, 18) + nameTxt(NAMES[s][0]);
  }
  function also(s) {
    const P = PAL[s];
    const hx = 56, hy = 31, k = 1.18;
    const arms = arm([[-12, 18], [-19, 30], [-22, 39]], P.coat, P.coat2) + arm([[12, 18], [19, 25], [17, 33]], P.coat, P.coat2);
    const halberd = '<path class="o" d="M17 70V-24" stroke="#7A4A22" stroke-width="1.6"/>' +
      '<path class="o" d="M17-18C22-21 25-17 24-12L17-13z" fill="#C9CED6"/><path class="o" d="M17-18C13-20 12-16 13-14L17-14.6z" fill="#C9CED6"/><path class="o" d="M17-24L18.4-30 15.6-30z" fill="#C9CED6"/>';
    const fig = figure({ x: hx, y: hy, k, coat: P.sleeve, coat2: P.coat, placket: P.coat2, cloak: null, hat: s === 'm' ? 'helmet' : 'cap', hatC: P.hat2 === '#fff' ? RED : P.hat2, hatC2: P.hat,
      hair: HAIR[s], beard: HAIR[s], arms, back: '<g transform="translate(0 0)">' + halberd.replace(/class="o" /, 'class="o" ') + '</g>' });
    return fig + use(hx - 22.6 * k, hy + 44 * k, 17) + nameTxt(NAMES[s][1]);
  }
  function horse(P) {
    const c = P.horse, m = P.mane;
    return '<path class="o" d="M60 96C56 76 50 62 42 52 40 48 38 45 36 43L30 48C33 56 34 66 34 76L33 98z" fill="' + c + '"/>' +
      '<path class="o" d="M37 41C44 46 50 54 55 64 57 70 59 78 61 88L57 90C55 79 52 69 48 61 44 54 40 49 35 45z" fill="' + m + '"/>' +
      '<path class="o" d="M36.4 43.4C35.6 40.6 34.6 38.4 34.2 34.6L31.6 39.6C28 40 25 42 22 46 19 50 15.4 54 13.6 57.6 12.2 60.4 13 63.4 15.8 64.2 18 64.8 21 63.8 23.6 62.4 26.6 60.6 29.6 58.8 32 56 34 53 36.4 48 36.4 43.4z" fill="' + c + '"/>' +
      '<path class="o" d="M31.6 39.6 30.6 34.4 29 40.4z" fill="' + c + '"/>' +
      '<ellipse cx="27.6" cy="46.6" rx="1.3" ry="1.1" fill="' + OUT + '"/><path d="M25.8 45.2q1.8-1.4 3.8-.4" fill="none" stroke="' + OUT + '" stroke-width=".5"/>' +
      '<ellipse cx="15.6" cy="60.2" rx="1" ry=".7" fill="' + OUT + '"/><path d="M14.6 62.8q2 .6 4-.4" fill="none" stroke="' + OUT + '" stroke-width=".5"/>' +
      '<path d="M17.4 53.4 22.6 62M28.8 41.8 21.4 57.2M33.2 40.6 29.4 47.6" fill="none" stroke="' + RED + '" stroke-width="1.3"/>' +
      '<circle cx="21.6" cy="57" r="1" fill="' + GOLD + '"/><circle cx="29.6" cy="47.2" r=".9" fill="' + GOLD + '"/>';
  }
  function kiraly(s) {
    const P = PAL[s];
    const hx = 63, hy = 25, k = 1.12;
    const arms = arm([[12, 18], [18, 27], [15, 33]], P.sleeve, GOLD) + arm([[-12, 18], [-17, 29], [-14, 37]], P.sleeve, GOLD);
    const scepter = '<path class="o" d="M15 36L24-12" stroke="' + GOLD + '" stroke-width="2.2"/><circle class="o" cx="24.4" cy="-13.6" r="2.4" fill="' + GOLD + '"/><path class="o" d="M24.6-16v-4.2M22.6-18.4h4" stroke="' + GOLD + '" stroke-width="1.1"/>';
    const king = figure({ x: hx, y: hy, k, coat: P.coat, coat2: P.coat2, cloak: s === 'p' || s === 'z' ? RED : BLUE, ermine: true, hat: 'crown',
      hair: HAIR[s], beard: HAIR[s], chain: true, arms, front: scepter });
    const rx = hx - 14 * k, ry = hy + 37 * k;
    const reins = '<path d="M22 60.6C30 64 ' + (rx - 8) + ' ' + (ry - 2) + ' ' + rx + ' ' + ry + '" fill="none" stroke="' + RED + '" stroke-width="1.1"/><circle class="o" cx="' + rx + '" cy="' + ry + '" r="' + (2.7 * k) + '" fill="' + SKIN + '"/>';
    return king + horse(P) + reins;
  }
  // tájkép-részlet a tízesen
  function vignette(s, x, y) {
    let v = '<path class="o" d="M' + (x - 14) + ' ' + (y + 10) + 'Q' + x + ' ' + (y - 2) + ' ' + (x + 14) + ' ' + (y + 10) + 'z" fill="' + (s === 'p' ? '#7CB342' : s === 't' ? '#9CCC65' : s === 'z' ? '#C9A35B' : '#E8EEF3') + '"/>';
    if (s === 'p') { // vár
      v += '<path class="o" d="M' + (x - 6) + ' ' + (y + 5) + 'V' + (y - 5) + 'h3v1.6h2v-1.6h2v1.6h2v-1.6h3V' + (y + 5) + 'z" fill="#D8CFC0"/><path class="o" d="M' + (x - 1.5) + ' ' + (y + 5) + 'v-3.4a1.5 1.5 0 0 1 3 0V' + (y + 5) + '" fill="#5A3A1E"/>' +
        '<path class="o" d="M' + (x + 4) + ' ' + (y - 5) + 'V' + (y - 10) + 'h4V' + (y - 5) + '" fill="#D8CFC0"/><path class="o" d="M' + (x + 3.4) + ' ' + (y - 10) + 'L' + (x + 6) + ' ' + (y - 13.6) + 'L' + (x + 8.6) + ' ' + (y - 10) + 'z" fill="' + RED + '"/>';
    } else if (s === 't') { // templom, ház
      v += '<path class="o" d="M' + (x - 8) + ' ' + (y + 5) + 'V' + (y - 1) + 'h8V' + (y + 5) + 'z" fill="#F4EBD8"/><path class="o" d="M' + (x - 9) + ' ' + (y - 1) + 'L' + (x - 4) + ' ' + (y - 5) + 'L' + (x + 1) + ' ' + (y - 1) + 'z" fill="' + RED + '"/>' +
        '<path class="o" d="M' + (x + 2) + ' ' + (y + 5) + 'V' + (y - 6) + 'h4V' + (y + 5) + 'z" fill="#F4EBD8"/><path class="o" d="M' + (x + 1.4) + ' ' + (y - 6) + 'L' + (x + 4) + ' ' + (y - 12) + 'L' + (x + 6.6) + ' ' + (y - 6) + 'z" fill="#4A6FA5"/>';
    } else { // faág
      const lc = s === 'z' ? '#B5651D' : '#5A3A1E';
      v += '<path d="M' + x + ' ' + (y + 6) + 'V' + (y - 16) + 'M' + x + ' ' + (y - 2) + 'l-6-5M' + x + ' ' + (y - 2) + 'l6-5M' + x + ' ' + (y - 8) + 'l-5-4.4M' + x + ' ' + (y - 8) + 'l5-4.4M' + x + ' ' + (y + 3) + 'l-7-4M' + x + ' ' + (y + 3) + 'l7-4" fill="none" stroke="' + lc + '" stroke-width="1" stroke-linecap="round"/>';
      if (s === 'z') v += [[-6, -7], [6, -7], [-5, -12.4], [5, -12.4], [-7, -1], [7, -1], [0, -16]].map(([a, b]) => '<circle cx="' + (x + a) + '" cy="' + (y + b) + '" r="1.5" fill="' + (a > 0 ? '#E8892B' : '#D4A62A') + '"/>').join('');
    }
    return v;
  }
  function tizes(s) {
    const pip = 15.5;
    return use(74, 20, pip) + use(74, 37.5, pip) + use(26, 49, pip) + use(26, 66.5, pip) + use(50, 20, pip) + vignette(s, 50, 52);
  }
  // ász: évszak-kép
  function asz(s) {
    const sky = { p: '#D4ECF7', t: '#BFE2F6', z: '#F4DDB0', m: '#DCE5EE' }[s];
    const g1 = { p: '#8BC34A', t: '#E8C547', z: '#C27C2C', m: '#F5F8FB' }[s];
    const g2 = { p: '#5E9E2E', t: '#C9A227', z: '#8E5A22', m: '#C9D4DE' }[s];
    let sc = '<path d="M4.5 40H95.5V110H4.5z" fill="' + sky + '"/>';
    sc += '<path class="o" d="M4.5 70Q30 58 52 66T95.5 60V110H4.5z" fill="' + g1 + '"/>';
    sc += '<path d="M4.5 84Q34 74 62 82T95.5 78V110H4.5z" fill="' + g2 + '" opacity=".8"/>';
    // háttér-elemek
    if (s === 'p') sc += '<path d="M22 70V56" stroke="#6B4423" stroke-width="1.6"/>' + [[22, 52, 6], [17, 56, 4.4], [27, 56, 4.4]].map(([x, y, r]) => '<circle class="o" cx="' + x + '" cy="' + y + '" r="' + r + '" fill="#F8C8DA" stroke-width=".5"/>').join('') +
      [[19, 51], [24, 54], [21, 57], [26, 50]].map(([x, y]) => '<circle cx="' + x + '" cy="' + y + '" r=".9" fill="#E0457B"/>').join('');
    if (s === 't') sc += '<path d="M8 72l3-9 3 9M14 71l3-10 3 10M20 72l3-9 3 9" fill="' + '#F3D36B' + '" stroke="#A07C1A" stroke-width=".6"/>' + '<circle cx="84" cy="48" r="5" fill="#FDE68A"/>';
    if (s === 'z') sc += '<path d="M20 70V58" stroke="#5A3A1E" stroke-width="1.6"/><circle class="o" cx="20" cy="54" r="6.4" fill="#E8892B" stroke-width=".5"/><circle cx="17" cy="52" r="2.6" fill="#D4A62A"/>' +
      '<path class="o" d="M70 70h12v-1l1-8-1-8v-1H70v1l-1 8 1 8z" fill="#9A5B2E"/><path d="M69.6 57h13M69.6 64.6h13" stroke="#3B2212" stroke-width="1"/>';
    if (s === 'm') sc += '<path d="M20 72V50M20 60l-6-6M20 56l5-6M20 64l6-4" fill="none" stroke="#4A3626" stroke-width="1.4" stroke-linecap="round"/>' +
      [[34, 46], [60, 44], [82, 50], [12, 46], [44, 54], [90, 62], [72, 56]].map(([x, y]) => '<circle cx="' + x + '" cy="' + y + '" r=".9" fill="#fff"/>').join('');
    // alak
    const P = PAL[s];
    let o;
    if (s === 'p') o = { female: true, hair: '#8A5A2B', hat: 'wreath', coat: '#4F8FD8', coat2: '#fff', placket: '#F8C8DA', cloak: null,
      arms: arm([[-12, 18], [-15, 30], [-8, 36]], '#4F8FD8', '#fff') + arm([[12, 18], [16, 28], [10, 34]], '#4F8FD8', '#fff'),
      front: [[-9, 31, '#E0457B'], [-5, 30, '#F8C8DA'], [-7, 27, '#fff'], [-11, 27, '#F2C230']].map(([x, y, c]) => '<circle class="o" cx="' + x + '" cy="' + y + '" r="2" fill="' + c + '" stroke-width=".4"/>').join('') };
    if (s === 't') o = { female: true, hair: '#5A3A1E', hat: 'straw', coat: RED, coat2: '#fff', placket: GREEN, cloak: null,
      arms: arm([[-12, 18], [-18, 24], [-20, 16]], '#fff', null) + arm([[12, 18], [17, 30], [12, 36]], '#fff', null),
      front: '<path class="o" d="M-20 14C-26 10-28 4-24 0" fill="none" stroke="#9AA3AE" stroke-width="1.6"/><path d="M-20 14v6" stroke="#6B3E1E" stroke-width="1.4"/>' +
        '<path d="M8 40L18 14M11 40l3-27M14 40l8-24M10 26h8" stroke="#D9A21B" stroke-width="1.2" fill="none"/>' };
    if (s === 'z') o = { hair: '#5A3A1E', beard: '#5A3A1E', hat: 'cap', hatC: GREEN, hatC2: RED, coat: '#fff', coat2: '#9A5B2E', placket: RED, cloak: null,
      arms: arm([[-12, 18], [-17, 28], [-11, 34]], '#fff', null) + arm([[12, 18], [18, 28], [14, 35]], '#fff', null),
      front: [[13, 37], [15.6, 37], [14.3, 39.4], [12, 39.6], [16.6, 39.6], [14.3, 41.8]].map(([x, y]) => '<circle class="o" cx="' + x + '" cy="' + y + '" r="1.5" fill="#6B2C91" stroke-width=".35"/>').join('') };
    if (s === 'm') o = { female: true, hair: '#9C9C9C', hat: 'hood', hatC: BLUE, coat: '#7A4A22', coat2: '#B5651D', placket: RED, cloak: BLUE,
      arms: arm([[-12, 18], [-14, 30], [-6, 34]], BLUE, null) + arm([[12, 18], [18, 28], [20, 36]], BLUE, null),
      front: '<path d="M20 34L24 62" stroke="#5A3A1E" stroke-width="1.6" stroke-linecap="round"/>' };
    sc += figure(Object.assign({ x: 52, y: 55, k: 0.9 }, o));
    // két nagy színjel, szalag
    sc += use(31, 28, 22) + use(79, 28, 22);
    sc += '<path class="o" d="M38 5.6H74L71.4 10 74 14.4H38L40.6 10z" fill="#FBF6E8"/><text class="t" x="56" y="12.4" font-size="7" font-style="italic" font-weight="700" text-anchor="middle" fill="' + OUT + '">' + SEASON[s] + '</text>';
    return sc;
  }

  function half(s, v) {
    const art = v === 11 ? asz(s) : v === 10 ? tizes(s) : v === 4 ? kiraly(s) : v === 3 ? felso(s) : also(s);
    return art + '<path d="M4.5 4.5h17v42h-17z" fill="none"/>' + index(v);
  }

  function cardSVG(s, v) {
    const bg = '#FBF6E8';
    return '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 100 155">' + STYLE +
      '<defs>' + symDef(s) + '<clipPath id="c"><path d="M4.5 4.5H95.5V52.28L4.5 102.72z"/></clipPath>' +
      '<g id="h"><g clip-path="url(#c)">' + half(s, v) + '</g></g></defs>' +
      '<rect x=".4" y=".4" width="99.2" height="154.2" rx="8" fill="' + bg + '"/>' +
      '<use href="#h" xlink:href="#h"/><use href="#h" xlink:href="#h" transform="rotate(180 50 77.5)"/>' +
      '<path d="M4.5 102.72L95.5 52.28" stroke="' + OUT + '" stroke-width=".8"/>' +
      '<rect x="4.5" y="4.5" width="91" height="146" rx="3.5" fill="none" stroke="' + OUT + '" stroke-width=".9"/></svg>';
  }
  function backSVG() {
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 155"><defs><pattern id="l" width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">' +
      '<rect width="10" height="10" fill="#1E5631"/><path d="M0 0H10M0 0V10" stroke="#3E8A50" stroke-width="1.6"/><path d="M5 3.2 6.8 5 5 6.8 3.2 5z" fill="#C9A227"/><circle cx="0" cy="0" r="1.3" fill="#B91C1C"/></pattern></defs>' +
      '<rect x=".4" y=".4" width="99.2" height="154.2" rx="8" fill="#F4EEDC"/>' +
      '<rect x="4" y="4" width="92" height="147" rx="4" fill="url(#l)" stroke="#123A20" stroke-width="1"/>' +
      '<rect x="7" y="7" width="86" height="141" rx="2.5" fill="none" stroke="#C9A227" stroke-width="1"/>' +
      '<path d="M50 60 63 77.5 50 95 37 77.5z" fill="#1E5631" stroke="#C9A227" stroke-width="1.4"/><path d="M50 68 56.6 77.5 50 87 43.4 77.5z" fill="#B91C1C" stroke="#C9A227" stroke-width="1"/></svg>';
  }

  const cache = new Map();
  const uri = (svg) => 'data:image/svg+xml,' + encodeURIComponent(svg);
  function face(s, v) {
    const k = s + v;
    if (!cache.has(k)) cache.set(k, uri(cardSVG(s, v)));
    return cache.get(k);
  }
  let backUri = null;
  function back() { return backUri || (backUri = uri(backSVG())); }
  // kis színjel a felülethez (adu-jelzés, bemondás gombok, szabályok)
  // (dokumentumba ágyazva nem használhatunk <style>-t, ezért a körvonal-stílust attribútumokká írjuk)
  const inl = (str) => str.replace(/<(\w+) class="o"([^>]*?)(\/?)>/g, (m, tag, rest, sl) => {
    let a = '';
    if (!/stroke=/.test(rest)) a += ' stroke="#1a1a1a"';
    if (!/stroke-width=/.test(rest)) a += ' stroke-width=".7"';
    return '<' + tag + a + ' stroke-linejoin="round" stroke-linecap="round"' + rest + sl + '>';
  });
  const suitCache = {};
  function suit(s) { return suitCache[s] || (suitCache[s] = '<svg viewBox="0 0 20 20" xmlns="http://www.w3.org/2000/svg">' + inl(SUIT[s]) + '</svg>'); }

  window.SZCards = { face, back, suit, cardSVG, backSVG };
})();
