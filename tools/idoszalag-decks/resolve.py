#!/usr/bin/env python3
"""Időszalag paklik: a kézzel válogatott listákból iTunes-adatokkal kiegészített decks.js.

Bemenet (pontosvesszővel tagolt CSV, UTF-8):
  zene_hu.csv, zene_intl.csv  oszlopok: t;a;y;c;q;m;x;note
  film.csv                    oszlopok: f;fo;y;t;a;c;q;m;x;note
    t   dal címe            a   előadó (film.csv-ben több változat is lehet '|'-lel elválasztva)
    y   eredeti megjelenési év (filmnél a film bemutatójának éve)
    f   a film magyar címe  fo  eredeti cím
    c   mennyire biztos az év: 2 = biztos, 1 = valószínű, 0 = bizonytalan
        (0-s tételt csak akkor tartunk meg, ha az iTunes legkorábbi dátuma pontosan egyezik)
    q   egyedi keresőkifejezés (ha üres: "előadó cím")
    m   cím-töredékek '|'-lel; ha megadva, a találat címének (normalizálva) ezek
        valamelyikét kell tartalmaznia, különben a zárójelek nélküli címnek kell egyeznie
    x   pre    = filmnél a dal régebbi a filmnél (szándékos, pl. Ponyvaregény – Misirlou)
        early  = az iTunes korábbi évet mutat, de az ismerten hibás (indoklás a note-ban)
        skip   = kihagyva (indoklás a note-ban)
        reserve = tartalék: működő tétel, de a pakliméret miatt most kimarad
    note megjegyzés / évjavítás indoklása

Kimenet:
  ../../idoszalag/decks.js   a játék paklijai
  resolved.json             minden tétel diagnosztikával (választott kiadás, legkorábbi iTunes-év)
  report.md                 kiesett és megjelölt tételek

Futtatás: python3 resolve.py   (az iTunes-válaszok gyorsítótárban maradnak, lásd itunes.py)
"""
import csv, json, os, re, sys, unicodedata, collections
import itunes

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.normpath(os.path.join(HERE, '..', '..', 'idoszalag', 'decks.js'))


def norm(s):
    s = unicodedata.normalize('NFKD', s.lower())
    s = ''.join(ch for ch in s if not unicodedata.combining(ch))
    s = s.replace('&', ' and ')
    s = re.sub(r'[^a-z0-9]+', ' ', s)
    return ' '.join(s.split())


def clean_title(s):
    s = re.sub(r'\([^)]*\)|\[[^\]]*\]', ' ', s)
    s = re.split(r'\s+[-–]\s+', s)[0]
    n = norm(s)
    return n[4:] if n.startswith('the ') else n


SEP = re.compile(r'\s*(?:&|,|\bfeat\.?|\bft\.?|\bwith\b|\band\b|\bes\b|\bx\b|\bvs\.?)\s*', re.I)


def artist_ok(target_alts, got):
    g = ' ' + norm(got) + ' '
    g2 = g.replace(' the ', ' ')
    for alt in target_alts:
        first = norm(SEP.split(alt)[0]) or norm(alt)
        for cand in {norm(alt), first}:
            c2 = (' ' + cand + ' ').replace(' the ', ' ')
            if c2.strip() and (c2 in g2):
                return alt
    return None


BAD = [  # (regex a cím+album normalizált szövegére, büntetés)
    (r'\bkaraoke\b|\bin the style of\b|\bmade famous\b|\boriginally performed\b|\btribute\b|\bkidz bop\b|\blullaby\b', 1000),
    (r'\bdolgozzatok fel\b|\bfeldolgozas\w*|\bcover\w*\b', 1000),
    (r'\bremake\b|\b(19|20)\d\d (eb )?(video )?(edit|version|verzio|mix)\b|\bvideo edit\b', 50),
    (r'\blive\b|\bunplugged\b|\bkoncert\b|\bconcert\b|\belo\b|\bmtv\b|\bon stage\b', 60),
    (r'\breloaded\b|\bre recorded\b|\brerecorded\b|\btaylor s version\b|\bnew version\b|\b20\d\d version\b|\buj verzio\b', 50),
    (r'\bremix\w*|\bmixes\b|\bre eq\b|\bre touch\b|\bedit 9\d\b|\batomix\b|\bdj tracks\b|\brmx\b|\bclub mix\b|\bextended mix\b|\bdub\b|\bsped up\b|\bslowed\b|\bnightcore\b', 40),
    (r'\bmedley\b|\bmegamix\b|\bmashup\b', 40),
    (r'\binstrumental\b|\bkaraoke version\b|\boff vocal\b|\bplayback\b', 30),
    (r'\bacoustic\b|\bakusztik\b|\bdemo\b|\bpiano version\b|\borchestral version\b|\bsymphonic\b|\bszimfonikus\b', 30),
    (r'\bmix\b', 15),
    (r'\breprise\b|\bfinale\b|\bend credits\b|\balternat\w* take\b|\blong version\b', 12),
    (r'\blibrary\b|\bmovie themes\b|\bfilm themes\b|\bplays\b|\bspanglish\b|\bthe voice\b|\bperformance\b', 30),
    (r'\b(swedish|svensk|german|deutsche|french|spanish|italian|japanese|english|hungarian|magyar) (version|versio|verzio)\b', 40),
    (r'\bdisco version\b|\bsingle edit\b', 8),
    (r'\bextended\b|\b12 inch\b', 5),
    (r'\bmono\b', 2),
    (r'\bbest of\b|\bgreatest hits\b|\bgold\b|\bcollection\b|\bvalogatas\b|\blegnagyobb\b|\bslagerei\b|\bhits\b|\bessential\b|\bplatinum\b|\banthology\b|\barany\b', 3),
]


def penalty(r, row_text):
    txt = norm(r.get('trackName', '') + ' | ' + r.get('collectionName', ''))
    p = 0
    for rx, v in BAD:
        if re.search(rx, txt) and not re.search(rx, row_text):
            p += v
    if r.get('collectionArtistName', '').lower() == 'various artists':
        p += 3
    # a cél címében nem szereplő zárójeles kiegészítés (pl. "(Long Version)", "[Gabry Ponte ... Radio]")
    for grp in re.findall(r'\(([^)]*)\)|\[([^\]]*)\]', r.get('trackName', '')):
        g = norm(grp[0] or grp[1])
        if g and not re.match(r'(feat|ft|with|from|remaster|theme from|love theme|original|single|radio edit|album version|soundtrack|stereo)', g) \
                and g not in row_text and 'remaster' not in g:
            p += 6
    return p


def split_m(row):
    """m mező: cím-töredékek; a '@'-tel kezdődők az album nevére vonatkoznak."""
    parts = [x.strip() for x in (row.get('m') or '').split('|') if x.strip()]
    return [norm(x) for x in parts if not x.startswith('@')], [norm(x[1:]) for x in parts if x.startswith('@')]


def title_rank(row, r):
    tn = r.get('trackName', '')
    ct, full = clean_title(tn), norm(tn)
    target = clean_title(row['t'])
    frags, albums = split_m(row)
    if albums:
        alb = ' ' + norm(r.get('collectionName', '')) + ' '
        if not any((' ' + a + ' ') in alb for a in albums):
            return None
    if frags:
        for fr in frags:
            if fr and (' ' + fr + ' ') in (' ' + full + ' '):
                return 0 if ct == target else (1 if ct.startswith(fr) or fr.startswith(ct) else 2)
        return None
    if ct == target:
        return 0
    if ct and (ct.startswith(target + ' ') or target.startswith(ct + ' ')) and len(ct) > 3:
        return 3
    return None


def candidates(row, alts, results):
    out = []
    row_text = norm(row['t'] + ' ' + ' '.join(split_m(row)[0]))
    for r in results:
        if r.get('kind') != 'song':
            continue
        al = artist_ok(alts, r.get('artistName', ''))
        if not al:
            continue
        tr = title_rank(row, r)
        if tr is None:
            continue
        out.append((tr, penalty(r, row_text), r.get('releaseDate', '9999'), r, al))
    return out


def resolve(row, alts):
    t_clean = re.sub(r'\([^)]*\)', ' ', row['t']).strip(' .')
    queries = []
    if row.get('q'):
        queries.append((row['q'], 50))
    queries.append(('%s %s' % (alts[0], t_clean), 50))
    queries.append((t_clean, 100))
    seen, cands, tried = set(), [], []
    for q, lim in queries:
        if q.lower() in seen:
            continue
        seen.add(q.lower()); tried.append(q)
        res = itunes.search(q, limit=lim)
        cands += candidates(row, alts, res)
        good = [c for c in cands if c[1] < 30 and c[3].get('previewUrl')]
        if good:
            break
    # ugyanaz a felvétel több keresésben is szerepelhet
    uniq = {}
    for c in cands:
        uniq.setdefault(c[3]['trackId'], c)
    cands = list(uniq.values())
    return cands, tried


def year_of(d):
    """Az iTunes a csak évvel ismert dátumokat időzónától függően dec. 31-re teszi; az 1900-as
    és hasonló dátumok hibás metaadatok."""
    try:
        y = int(d[:4])
    except Exception:
        return None
    if d[5:10] == '12-31':
        y += 1
    return y if y >= 1920 else None


def load(name):
    with open(os.path.join(HERE, name), encoding='utf-8') as f:
        return [r for r in csv.DictReader(f, delimiter=';')]


def process(rows, kind, hu=None):
    out = []
    for i, row in enumerate(rows):
        row = {k: (v or '').strip() for k, v in row.items()}
        alts = [a.strip() for a in row['a'].split('|') if a.strip()]
        y = int(row['y']); c = int(row.get('c') or 0); x = row.get('x', '')
        label = (row['f'] + ' / ' if kind == 'film' else '') + '%s – %s (%d)' % (alts[0], row['t'], y)
        rec = {'kind': kind, 'label': label, 'row': row, 'hu': hu, 'status': None, 'why': ''}
        out.append(rec)
        if x in ('skip', 'reserve'):
            rec['status'] = x; rec['why'] = row.get('note') or ('tartalék' if x == 'reserve' else 'kihagyva')
            continue
        cands, tried = resolve(row, alts)
        rec['queries'] = tried
        playable = [cc for cc in cands if cc[3].get('previewUrl') and cc[1] < 100]
        if not playable:
            rec['status'] = 'drop'; rec['why'] = 'nincs biztos iTunes-találat'
            print('  -', label, '-> NINCS', flush=True)
            continue
        playable.sort(key=lambda cc: (cc[0], cc[1], cc[2]))
        best = playable[0]
        if best[1] >= 30:
            rec['status'] = 'drop'
            rec['why'] = 'csak élő/remix/feldolgozás változat: %s [%s]' % (best[3]['trackName'], best[3].get('collectionName', ''))
            print('  -', label, '-> csak rossz változat', flush=True)
            continue
        r = best[3]
        # legkorábbi dátum: az összes egyező (nem karaoke) felvétel közül
        miny = min(year_of(cc[2]) for cc in cands if cc[1] < 1000 and year_of(cc[2]))
        rec.update({
            'id': r['trackId'], 'p': r['previewUrl'],
            'art': re.sub(r'/\d+x\d+bb\.', '/600x600bb.', r.get('artworkUrl100', '')),
            'it_artist': r['artistName'], 'it_title': r['trackName'], 'it_album': r.get('collectionName', ''),
            'it_date': r.get('releaseDate', '')[:10], 'min_year': miny, 'matched_alt': best[4],
            'penalty': best[1], 'title_rank': best[0],
            'min_src': sorted(((cc[2][:10], cc[3].get('collectionName', '')) for cc in cands if year_of(cc[2]) == miny))[0],
        })
        if miny < y and x not in ('pre', 'early'):
            rec['status'] = 'drop'
            rec['why'] = 'az iTunes korábbi évet mutat (%d, %s: %s), mint a listában (%d)' % (miny, rec['min_src'][0], rec['min_src'][1], y)
        elif c == 0 and miny != y:
            rec['status'] = 'drop'
            rec['why'] = 'bizonytalan év (%d), az iTunes nem erősíti meg (legkorábbi: %d, %s)' % (y, miny, rec['min_src'][1])
        else:
            rec['status'] = 'ok'
            flags = []
            if x == 'pre':
                flags.append('a dal régebbi a filmnél (%d): %s' % (miny, row.get('note', '')))
            if x == 'early' and miny < y:
                flags.append('az iTunes korábbi évet mutat (%d), de hibás: %s' % (miny, row.get('note', '')))
            if c == 0:
                flags.append('bizonytalan év, az iTunes megerősíti (%d)' % miny)
            if c == 1:
                flags.append('valószínű év; iTunes legkorábbi: %d (%s)' % (miny, rec['min_src'][1]))
            if best[0] >= 2:
                flags.append('laza címegyezés: „%s”' % r['trackName'])
            if best[1] >= 15:
                flags.append('nem tiszta stúdióváltozat: „%s” [%s]' % (r['trackName'], r.get('collectionName', '')))
            if row.get('note') and x not in ('pre', 'early'):
                flags.append(row['note'])
            rec['why'] = '; '.join(flags)
        print('  %s %s -> %s | %s [%s] %s (min %s)' % ('+' if rec['status'] == 'ok' else '-', label, r['artistName'], r['trackName'],
              r.get('collectionName', '')[:40], rec['it_date'], miny), flush=True)
    return out


def decade(y):
    return '%ds' % (y // 10 * 10)


def main():
    recs = []
    print('== Zene (magyar)'); recs += process(load('zene_hu.csv'), 'zene', hu=True)
    print('== Zene (külföldi)'); recs += process(load('zene_intl.csv'), 'zene', hu=False)
    print('== Film'); recs += process(load('film.csv'), 'film')

    # ugyanaz a felvétel ne szerepeljen kétszer
    seen = {}
    for r in recs:
        if r['status'] == 'ok':
            if r['id'] in seen:
                r['status'] = 'drop'; r['why'] = 'ismétlődő felvétel: ' + seen[r['id']]
            else:
                seen[r['id']] = r['label']

    zene, film = [], []
    for r in recs:
        if r['status'] != 'ok':
            continue
        row = r['row']
        if r['kind'] == 'zene':
            zene.append({'t': row['t'], 'a': row['a'].split('|')[0], 'y': int(row['y']), 'hu': r['hu'],
                         'id': r['id'], 'p': r['p'], 'art': r['art']})
        else:
            film.append({'f': row['f'], 'fo': row['fo'], 'y': int(row['y']), 't': row['t'], 'a': r['matched_alt'],
                         'id': r['id'], 'p': r['p'], 'art': r['art']})
    zene.sort(key=lambda d: (d['y'], d['a'], d['t']))
    film.sort(key=lambda d: (d['y'], d['f']))

    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, 'w', encoding='utf-8') as o:
        o.write('// Időszalag – paklik. Generált fájl: tools/idoszalag-decks/resolve.py\n')
        o.write('// Zenei előnézetek: Apple iTunes Search API (30 mp-es előnézetek). y = eredeti megjelenési év / a film bemutatójának éve.\n')
        o.write('window.IDO_DECKS = {\n  zene: [\n')
        o.write(',\n'.join('    ' + json.dumps(d, ensure_ascii=False) for d in zene))
        o.write('\n  ],\n  film: [\n')
        o.write(',\n'.join('    ' + json.dumps(d, ensure_ascii=False) for d in film))
        o.write('\n  ],\n};\n')

    with open(os.path.join(HERE, 'resolved.json'), 'w', encoding='utf-8') as o:
        json.dump(recs, o, ensure_ascii=False, indent=1)

    # jelentés
    L = []
    L.append('# Időszalag paklik – jelentés\n')
    L.append('Generálta: `resolve.py`. Forrás: `zene_hu.csv`, `zene_intl.csv`, `film.csv`; iTunes Search API, `country=hu`.\n')
    L.append('## Végső darabszámok\n')
    L.append('- Zene: **%d** dal (magyar: %d, külföldi: %d)' % (len(zene), sum(d['hu'] for d in zene), sum(not d['hu'] for d in zene)))
    L.append('- Film: **%d** film\n' % len(film))
    decs = sorted({decade(d['y']) for d in zene + film})
    L.append('| Évtized | Zene – magyar | Zene – külföldi | Film |')
    L.append('|---|---:|---:|---:|')
    for dc in decs:
        L.append('| %s | %d | %d | %d |' % (dc, sum(1 for d in zene if d['hu'] and decade(d['y']) == dc),
                                          sum(1 for d in zene if not d['hu'] and decade(d['y']) == dc),
                                          sum(1 for d in film if decade(d['y']) == dc)))
    L.append('')
    groups = collections.OrderedDict([('drop', 'Kiesett tételek'), ('skip', 'Kézzel kihagyott tételek'),
                                      ('reserve', 'Tartalék (a pakliméret miatt kihagyva, x=reserve)')])
    for st, title in groups.items():
        items = [r for r in recs if r['status'] == st]
        L.append('## %s (%d)\n' % (title, len(items)))
        for r in items:
            L.append('- %s%s — %s' % ('[film] ' if r['kind'] == 'film' else ('[HU] ' if r['hu'] else ''), r['label'], r['why']))
        L.append('')
    fl = [r for r in recs if r['status'] == 'ok' and r['why']]
    L.append('## Megjelölt, de megtartott tételek (%d)\n' % len(fl))
    L.append('Ezeknél az év nem „biztos” kategóriájú, vagy a felvétel/egyezés különleges. Mindegyiket átnéztem.\n')
    for r in fl:
        L.append('- %s%s — %s' % ('[film] ' if r['kind'] == 'film' else ('[HU] ' if r['hu'] else ''), r['label'], r['why']))
    L.append('')
    later = [r for r in recs if r['status'] == 'ok' and r['min_year'] > int(r['row']['y']) + 1]
    L.append('## Tájékoztató: az iTunes csak későbbi évet ismer (%d)\n' % len(later))
    L.append('Ez általában válogatás vagy újrakiadás; az év a saját ismeretem szerinti eredeti megjelenés.\n')
    for r in later:
        L.append('- %s — iTunes legkorábbi: %d (%s)' % (r['label'], r['min_year'], r['min_src'][1]))
    with open(os.path.join(HERE, 'report.md'), 'w', encoding='utf-8') as o:
        o.write('\n'.join(L) + '\n')
    print('zene %d (hu %d), film %d -> %s' % (len(zene), sum(d['hu'] for d in zene), len(film), OUT))


if __name__ == '__main__':
    main()
