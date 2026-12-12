#!/usr/bin/env python3
"""Összefésüli a raw/*.json és a fixes.json kérdéseit -> terkepharc/questions-kozelet.js.
A forrás (s), az év (y) és az indoklás (n) itt marad a tools mappában ellenőrzéshez;
a játékba csak a kérdés kerül. A drop.txt-ben felsorolt kérdésszövegek kimaradnak."""
import json, glob, os, re
MIN_YEAR = 2021  # a társaság kérése: csak 2021-től
# Évenkénti arány a játékban (%): 2026 a fele, 2021 5%, a többi egyenlően 2022–2025 között
YW = {2021: 5, 2022: 11.25, 2023: 11.25, 2024: 11.25, 2025: 11.25, 2026: 50}
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', '..', 'terkepharc', 'questions-kozelet.js')
drop = set()
dp = os.path.join(HERE, 'drop.txt')
if os.path.exists(dp):
    drop = {l.strip() for l in open(dp, encoding='utf-8') if l.strip() and not l.startswith('#')}
ch, tp, seen = [], [], set()
def norm(q): return re.sub(r'\W+', ' ', q.lower()).strip()
for f in sorted(glob.glob(os.path.join(HERE, 'raw', '*.json'))):
    d = json.load(open(f, encoding='utf-8'))
    # a k*-fájlok (5x bővítés) csak a második ellenőrzés (v3) után kerülnek a játékba
    need3 = os.path.basename(f).startswith('k')
    for q in d.get('choice', []):
        k = norm(q['q'])
        if q['q'] in drop or k in seen or q.get('y', 0) < MIN_YEAR or (need3 and not q.get('v3')): continue
        a = q['a']
        assert len(a) == 4 and len(set(a)) == 4, (f, q['q'])
        seen.add(k); ch.append({'q': q['q'], 'a': a, 'c': 'pol', 'm': 'hu', 'y': q['y']})
    for q in d.get('tip', []):
        k = norm(q['q'])
        if q['q'] in drop or k in seen or q.get('y', 0) < MIN_YEAR or (need3 and not q.get('v3')): continue
        v = q['v']; assert isinstance(v, (int, float)), (f, q['q'])
        seen.add(k); tp.append({'q': q['q'], 'v': v, 'u': q.get('u', ''), 'c': 'pol', 'm': 'hu', 'y': q['y']})
with open(OUT, 'w', encoding='utf-8') as o:
    o.write('// Térképharc – Közélet 2021–2026 kérdéscsomag. Generált fájl (tools/terkepharc-kozelet/build.py).\n')
    o.write('// Az első válasz a helyes. Források: tools/terkepharc-kozelet/raw/*.json\n')
    o.write('window.TH_QPOL = {\n  yw: ' + json.dumps({str(k): v for k, v in YW.items()}) + ',\n  choice: [\n')
    o.write(',\n'.join('    ' + json.dumps(q, ensure_ascii=False) for q in ch))
    o.write('\n  ],\n  tip: [\n')
    o.write(',\n'.join('    ' + json.dumps(q, ensure_ascii=False) for q in tp))
    o.write('\n  ],\n};\n')
print(len(ch), 'choice,', len(tp), 'tip ->', os.path.normpath(OUT))
