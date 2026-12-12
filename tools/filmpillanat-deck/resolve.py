#!/usr/bin/env python3
"""Filmpillanat pakli: films.csv -> ../../filmpillanat/deck.js (YouTube hivatalos előzetesek).

Bemenet: films.csv (pontosvesszővel tagolt, UTF-8)
  f   magyar cím (ahogy Magyarországon ismert)   fo  eredeti cím
  y   bemutató éve                                hu  1 = magyar film
  q   egyedi keresőkifejezés(ek) '|'-lel (üres: "<fo> <y> official trailer", magyarnál "<f> <y> előzetes")
  yt  kézi felülbírálás: videoId (kézzel ellenőrzött), vagy "skip" (kihagyás, ok a note-ban)
  note megjegyzés

Menet: a keresési találatoldal (ytInitialData) jelöltjeit pontozza (csatorna, cím, év, hossz),
a legjobbat oEmbeddel ellenőrzi (200 = beágyazható; 401/404 -> következő jelölt).
Kimenet: ../../filmpillanat/deck.js, resolved.json (diagnosztika), report.md.
Futtatás: python3 resolve.py   (a válaszok a cache/ mappában maradnak; újrafuttatás gyors)
"""
import csv, json, os, re, sys, unicodedata, collections
import yt

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.normpath(os.path.join(HERE, '..', '..', 'filmpillanat', 'deck.js'))


def norm(s):
    s = unicodedata.normalize('NFKD', s.lower())
    s = ''.join(ch for ch in s if not unicodedata.combining(ch))
    s = s.replace('&', ' and ').replace('·', ' ')
    s = re.sub(r'[^a-z0-9]+', ' ', s)
    return ' '.join(s.split())


OFFICIAL = [  # normalizált csatornanév-részletek: hivatalos stúdió / forgalmazó / archívum
    'youtube movies', 'warner bros', 'universal pictures', 'universal studios', 'sony pictures', 'paramount',
    '20th century', 'disney', 'pixar', 'lionsgate', 'movieclips', 'rotten tomatoes', 'netflix', 'a24',
    'marvel entertainment', 'dreamworks', 'illumination', 'mgm', 'focus features', 'searchlight', 'studiocanal',
    'miramax', 'amazon mgm', 'prime video', 'apple tv', 'legendary', 'pathe', 'gaumont', 'gkids', 'magnolia pictures',
    'neon', 'criterion', 'park circus', 'kino lorber', 'arrow video', 'bfi', 'janus films', 'james bond 007',
    'star wars', 'jurassic world', 'harry potter', 'dc', 'imax', 'columbia pictures', 'mubi', 'entertainment one',
    'eone', 'stx', 'orion', 'new line', 'hbo', 'blumhouse', 'shout factory', 'studio ghibli', 'toho', 'constantin film',
    'eagle pictures', 'rai cinema', 'the walt disney', 'wild bunch', 'curzon', 'vertigo releasing', 'universal uk',
    'sony pictures classics', 'altitude', 'signature entertainment', 'umbrella entertainment', 'kinowelt',
    'studio 100', 'filmnation', 'tf1', 'snd films', 'mk2', 'le pacte', 'diaphana', 'arp selection', 'nexo',
    # magyar forgalmazók, gyártók, archívumok
    'intercom', 'uip duna', 'forum hungary', 'vertigo media', 'nemzeti filmintezet', 'nfi', 'filmarchivum',
    'mtva', 'mozinet', 'cirko film', 'budapest film', 'pannonia', 'big bang media', 'ads service', 'magyar nemzeti filmalap',
    'filmalap', 'rtl', 'hbo max magyarorszag', 'max magyarorszag', 'laokoon', 'proton cinema', 'mafilm',
    'filmio', 'magyar filmakademia', 'nemzeti filmintezet filmarchivum', 'hungarian national film', 'kecskemetfilm',
]
AGGREGATOR = ['filmisnow', 'kinocheck', 'movie trailers source', 'trailer vault', 'flickdirect', 'ign', 'fandango',
              'screen rant', 'joblo', 'collider', 'trailers', 'ft depot', 'movie coverage', 'film trailer zone']
REJECT_WORDS = ['reaction', 'react', 'review', 'fan made', 'fanmade', 'fan trailer', 'concept', 'parody', 'recut',
                're cut', 'modern trailer', 'honest trailer', 'pitch meeting', 'explained', 'breakdown', 'full movie',
                'teljes film', 'featurette', 'behind the scenes', 'interview', 'making of', 'soundtrack', 'ost',
                'music video', 'deleted', 'ai trailer', 'ai generated', 'sweded', 'lego', 'reimagined', 'comparison',
                'everything wrong', 'cinemasins', 'top 10', 'easter egg', 'analysis', 'theory', 'best scenes',
                'trailer 2 0', 'unofficial', 'parodia', 'paroda', 'kritika', 'elemzes', 'mashup', 'trailer mix', 'remake',
                'reboot', 'style', 'animated version', 'opening scene', 'opening credits', 'title sequence',
                'vs', 'side by side', 'tribute', 'super bowl', 'sneak peek', 'first look', 'shorts', 'short film',
                'video game', 'game trailer', 'gameplay', 'musical trailer', 'broadway', 'stage', 'tv series',
                'series trailer', 'season', 'documentary', 'dokumentumfilm', 'audio description', 'lyric', 'reakciok', 'reakcio', 'szinhaz', 'eloadas', 'musical',
                'premier', 'kulisszak', 'forgatas', 'werbung']
CLIP_WORDS = ['scene', 'clip', 'jelenet', 'reszlet', 'movie clip']
SEQUEL = {'2', '3', '4', '5', '6', 'ii', 'iii', 'iv', 'v', 'part', 'returns', 'revenge', 'reloaded', 'revolutions',
          'resurrection', 'rises', 'legacy', 'origins', 'covenant', 'prometheus', 'romulus', 'genisys', 'salvation',
          'awakening', 'judgment', 'evolution', 'kezdodik', 'folytatas', 'meg', 'harmadik', 'masodik', 'rebirth',
          'dominion', 'fallen', 'kingdom', 'lost', 'world', 'unleashed', 'beyond', 'forever', 'darkness', 'wolverine',
          'way', 'water', 'endgame', 'infinity', 'sequel', 'tokyo', 'reckoning', 'dead', 'fallout', 'ghost', 'protocol'}
TRAILER_WORDS = ['trailer', 'elozetes', 'teaser', 'trailler', 'trailor']


def secs(length):
    if not length:
        return None
    p = [int(x) for x in re.findall(r'\d+', length)]
    t = 0
    for x in p:
        t = t * 60 + x
    return t


def has(words, text):
    t = ' ' + text + ' '
    return [w for w in words if ' ' + w + ' ' in t]


GENERIC = set('''official trailer trailers teaser theatrical original hd hq 4k fhd uhd 1080p 720p movie movies film the a
new final international us uk re release rerelease reissue remastered restored remaster classic main full version
edition special diamond anniversary th 50th 40th 30th 25th 20th 10th tbt english eng hungarian magyar elozetes
szinkronos feliratos hivatalos digitalisan felujitva felujitott imax in 1 2 3 4 5 6 7 8 9 10 trailer1 trailer2
no nr number official2 cinema premiere exclusive teaser1 extended 70mm presented'''.split())


def title_match(names, raw):
    """A film neve a cím egy szegmensében (| - – : ( ) [ ] mentén tagolva) szerepel, és a szegmens
    többi szava csak általános szó (official, trailer, évszám, ...)."""
    segs = [norm(x) for x in re.split(r'[|:()\[\]\u2013\u2014\u2502/"]|\s-\s|\s-|-\s', raw)]
    whole = norm(raw)
    for seg in segs + [whole]:
        for n in names:
            p = (' ' + seg + ' ').find(' ' + n + ' ')
            if p < 0:
                continue
            rest = (' ' + seg + ' ').replace(' ' + n + ' ', ' ', 1).split()
            if all(w in GENERIC or re.fullmatch(r'(19|20)\d\d', w) for w in rest):
                return True
    return False


def official(channel):
    c = norm(channel)
    if re.search(r'\bfans?\b|\bfanatic', c):
        return False
    return any((' ' + w + ' ') in (' ' + c + ' ') for w in OFFICIAL)


def aggregator(channel):
    c = norm(channel)
    return any((' ' + w + ' ') in (' ' + c + ' ') for w in AGGREGATOR)


def evaluate(film, cand, rank):
    """(score, tier, reason) – score None = elutasítva"""
    t = norm(cand['title'])
    ch = cand['channel']
    hu = film['hu']
    names = {norm(film['fo']), norm(film['f'])}
    names |= {n[4:] for n in names if n.startswith('the ')}
    alt = film.get('alt') or []
    names |= {norm(a) for a in alt}
    names.discard('')
    if not title_match(names, cand['title']):
        return None, '', 'cím nem egyezik'
    if re.search(r'szinhaz|theat(re|er)|tarsulat|opera', norm(ch)):
        return None, '', 'színházi csatorna'
    bad = has(REJECT_WORDS, t)
    allowed_in_title = set()
    for n in names:
        allowed_in_title |= set(n.split())
    bad = [w for w in bad if not set(w.split()) <= allowed_in_title]
    if bad:
        return None, '', 'tiltott szó: ' + ','.join(bad)
    years = [int(x) for x in re.findall(r'\b(19[2-9]\d|20[0-3]\d)\b', cand['title'])]
    years = [x for x in years if str(x) not in ' '.join(names)]
    if years and film['y'] not in years:
        return None, '', f'év nem egyezik ({years})'
    rest = ' ' + t + ' '
    for n in sorted(names, key=len, reverse=True):
        rest = rest.replace(' ' + n + ' ', ' ')
    seq = set(rest.split()) & SEQUEL
    seq -= allowed_in_title
    seq -= {'2'} if re.search(r'trailer\s*#?\s*2\b|teaser\s*#?\s*2\b|elozetes\s*2\b|2\s*elozetes', t) else set()
    seq = {s for s in seq if not re.search(r'(official|teaser|final|international|main)\s+trailer\s+' + s + r'\b|trailer\s+' + s + r'\b', t)}
    if seq & {'2', '3', '4', '5', '6', 'ii', 'iii', 'iv', 'part', 'returns', 'revenge', 'reloaded', 'revolutions',
              'resurrection', 'rises', 'legacy', 'origins', 'covenant', 'genisys', 'salvation', 'sequel',
              'kezdodik', 'folytatas', 'reckoning', 'rebirth', 'dominion', 'fallen', 'endgame', 'infinity',
              'wolverine', 'water'}:
        return None, '', 'folytatás/más film? ' + ','.join(sorted(seq))
    s = secs(cand['length'])
    if s is None:
        return None, '', 'nincs hossz'
    is_trailer = bool(has(TRAILER_WORDS, t))
    off = official(ch)
    if not is_trailer:
        if not (hu and off and has(CLIP_WORDS + ['film', 'filmreszlet'], t)):
            return None, '', 'nem előzetes'
        if s < 30 or s > 600:
            return None, '', f'hossz {s}s'
    elif s < 25 or s > 420:
        return None, '', f'hossz {s}s'
    if not is_trailer and not off:
        return None, '', 'nem előzetes'
    if off:
        score, tier = 100, 'A'
    elif aggregator(ch) and cand['verified']:
        score, tier = 60, 'B'
    elif cand['verified']:
        score, tier = 50, 'B'
    elif aggregator(ch):
        score, tier = 40, 'C'
    else:
        score, tier = 20, 'C'
    if not is_trailer:
        score -= 30
        tier += '-clip'
    if 'official' in t or 'hivatalos' in t:
        score += 6
    if has(['clip', 'scene', 'tv spot', 'spot', 'anniversary', 're release', 'rerelease', '4k', 'remastered',
            'restoration', 'imax', 'blu ray', 'dvd', 'digital', 'own it', 'vhs'], t):
        score -= 8
    if years:
        score += 3
    score -= rank
    return score, tier, 'ok'


def load():
    films = []
    with open(os.path.join(HERE, 'films.csv'), encoding='utf-8') as fh:
        for r in csv.DictReader(fh, delimiter=';'):
            films.append({'f': r['f'].strip(), 'fo': r['fo'].strip(), 'y': int(r['y']), 'hu': r['hu'].strip() == '1',
                          'q': (r.get('q') or '').strip(), 'yt': (r.get('yt') or '').strip(),
                          'note': (r.get('note') or '').strip(),
                          'alt': [a for a in (r.get('alt') or '').split('|') if a.strip()]})
    return films


def queries(film):
    if film['q']:
        return [q for q in film['q'].split('|') if q.strip()]
    if film['hu']:
        return [f"{film['f']} {film['y']} előzetes", f"{film['f']} film {film['y']} trailer"]
    return [f"{film['fo']} {film['y']} official trailer", f"{film['fo']} trailer"]


def resolve(film):
    rec = dict(film)
    rec['cands'] = []
    if film['yt'].lower() == 'skip':
        rec['status'] = 'skip'
        rec['reason'] = film['note'] or 'kézzel kihagyva'
        return rec
    if film['yt']:
        st, body = yt.oembed(film['yt'])
        rec['chosen'] = {'id': film['yt'], 'title': (body or {}).get('title'), 'channel': (body or {}).get('author_name'),
                         'tier': 'manual', 'oembed': st}
        rec['status'] = 'ok' if st == 200 else 'drop'
        rec['reason'] = 'kézi választás' if st == 200 else f'kézi id oEmbed {st}'
        return rec
    seen = set()
    scored = []
    for qi, q in enumerate(queries(film)):
        for rank, c in enumerate(yt.search(q)):
            if c['id'] in seen:
                continue
            seen.add(c['id'])
            sc, tier, why = evaluate(film, c, rank + qi * 3)
            rec['cands'].append(dict(c, score=sc, tier=tier, why=why, q=qi))
            if sc is not None:
                scored.append((sc, tier, c))
        if any(t.startswith('A') for _, t, _ in scored):
            break
    scored.sort(key=lambda x: -x[0])
    for sc, tier, c in scored[:6]:
        st, body = yt.oembed(c['id'])
        if st == 200:
            rec['chosen'] = dict(c, tier=tier, score=sc, oembed=st, author=(body or {}).get('author_name'))
            rec['status'] = 'ok'
            rec['reason'] = ''
            return rec
        rec.setdefault('embed_fail', []).append({'id': c['id'], 'title': c['title'], 'oembed': st})
    rec['status'] = 'drop'
    if rec.get('embed_fail'):
        rec['reason'] = 'a jelöltek nem ágyazhatók be (oEmbed ' + ','.join(str(e['oembed']) for e in rec['embed_fail']) + ')'
    else:
        rec['reason'] = 'nincs megbízható hivatalos előzetes a találatok között'
    return rec


def main():
    films = load()
    only = sys.argv[1:]
    out = []
    for i, film in enumerate(films):
        if only and film['f'] not in only:
            continue
        r = resolve(film)
        out.append(r)
        ch = r.get('chosen') or {}
        print(f"{i+1:3d} {r['status']:4s} {ch.get('tier',''):7s} {film['f']} ({film['y']}) -> {ch.get('id','')} | {ch.get('channel','')} | {ch.get('title','')}", flush=True)
    if only:
        return
    with open(os.path.join(HERE, 'resolved.json'), 'w', encoding='utf-8') as fh:
        json.dump(out, fh, ensure_ascii=False, indent=1)


if __name__ == '__main__':
    main()
