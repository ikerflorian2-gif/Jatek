#!/usr/bin/env python3
"""Filmpillanat pakli, 2. lépés: képkockák a filmekhez -> ../../filmpillanat/deck.js (fr mező).

A YouTube minden videóhoz automatikusan kivág 3 képkockát a hossz kb. 25/50/75%-ánál:
  https://i.ytimg.com/vi/<ID>/maxres1..3.jpg (1280×720), tartalék: sd1..3 (640×480), hq1..3 (480×360).
(Az egyedi bélyegképet – hqdefault/maxresdefault – NEM használjuk: gyakran rajta a cím.)

Menet filmenként (a resolve.py által elfogadott filmekre, resolved.json alapján):
 1. a fő előzetes (yt) mellé 1–2 (ha kell, legfeljebb 3) további hivatalos videó ugyanarról a filmről
    (második előzetes, teaser, nemzetközi előzetes, hivatalos jelenet/részlet) – a resolve.py szabályaival
    (resolve.evaluate(..., extra=True)); előbb a meglévő keresési találatokból, ha kevés, egy új kereséssel
    ("<eredeti cím> <év> movie clip", magyarnál "<cím> <év> részlet"); mindegyik oEmbed-ellenőrzött (200).
    Remake/folytatás ellen: 2010 előtti filmnél a kiegészítő videó címében szerepelnie kell az évnek
    (vagy a Movieclips/Rotten Tomatoes Classic Trailers csatornáról való); a folytatás-szűrő a resolve.py-é.
 2. videónként a 3 kocka a legjobb elérhető felbontásban (FP_FRAMES mappába, alapból ./frames/).
 3. szűrés (PIL + numpy; ha van tesseract, OCR is):
    - fekete sávok levágása (letterbox/pillarbox), utána a tartalomra:
    - sötét / lapos: átlagos fényesség < 22, szórás < 14, vagy > 80% közel fekete pixel
    - felirat (tesseract OCR, ha telepítve van): a film címének egy szava olvasható a képen; csupa nagybetűs
      magabiztos szó (név, cím, szlogen, stúdiólogó); ≥ 3 magabiztos szó; nagy számjegyek. A Movieclips stb.
      vízjelek szavai nem számítanak. (Egy egyszerű "sötét háttér + világos sáv" címkártya-heurisztika túl sok
      sötét filmjelenetet dobott el, ezért helyette az OCR szűr.)
    - közel-duplikátum: dHash (64 bit) Hamming-távolság ≤ 12, vagy a 12×12-es kicsinyítések korrelációja ≥ 0,9
      egy már megtartott kockával (ugyanannál a filmnél)
 4. a film akkor marad, ha ≥ 5 jó kocka van; legfeljebb 6-ot tárolunk, a legkevésbé árulkodó
    (sötétebb, kontrasztszegényebb, színtelenebb) elöl, a legjellegzetesebb a végén.
 5. a pakli: az eredeti (nem tartalék) filmek, a kiesettek helyére tartalékok (azonos magyar/külföldi
    kategóriából, films.csv sorrendben), hogy a méret és a magyar arány megmaradjon.

Kimenet: ../../filmpillanat/deck.js ({f, fo, y, hu, yt, fr}), frames.json (diagnosztika), report.md.
Futtatás: python3 resolve.py && python3 frames.py
  (FP_YT_CACHE: YouTube-válaszok gyorsítótára; FP_FRAMES: letöltött kockák; mindkettő újrafuttatáskor újrahasznosul)
"""
import collections, hashlib, io, json, os, re, shutil, subprocess, sys, time, urllib.error, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor

import numpy as np
from PIL import Image

import resolve
import yt
from resolve import norm

HERE = os.path.dirname(os.path.abspath(__file__))
FRAMES = os.environ.get('FP_FRAMES') or os.path.join(HERE, 'frames')
OUT = resolve.OUT
IMG_DELAY = 0.55          # ≤ 2 kérés/s az i.ytimg.com felé
MIN_FRAMES, MAX_FRAMES = 5, 6
MAX_EXTRAS = 3
HASH_DIST = 12
THUMB_CORR = 0.9
RES = ['maxres', 'sd', 'hq']
CLASSIC_CH = ['classic trailers', 'movieclips', 'park circus', 'criterion', 'janus films', 'arrow video', 'kino lorber',
              'bfi', 'turner classic movies', 'nemzeti filmintezet', 'mtva', 'filmarchivum', 'warner bros rewind']
CLASSIC_WORDS = (r'\b(restoration|restored|anniversary|re ?release|reissue|remaster(ed)?|classic|original|4k ultra hd|uhd|'
                 r'tbt|back in cinemas|felujitott|digitalisan)\b')
# kiegészítő videóknál hivatalosnak tekintett további csatornák (a resolve.py fő-előzetes választását nem érinti)
resolve.OFFICIAL += ['turner classic movies', 'rodgers hammerstein']
TESSERACT = shutil.which('tesseract')
STOP = set('the a an of and in on to at for is it la le el der die das az egy es a ii iii vs'.split())
_last = [0.0]


# ---------------------------------------------------------------- videók

def cached_search(q):
    url = 'https://www.youtube.com/results?search_query=' + urllib.parse.quote_plus(q)
    p = os.path.join(yt.CACHE, 'search_' + hashlib.sha1(url.encode()).hexdigest()[:16] + '.json')
    if os.path.exists(p):
        with open(p, encoding='utf-8') as fh:
            return json.load(fh)['body'] or []
    return None


def extra_queries(film):
    if film['hu']:
        return [f"{film['f']} {film['y']} részlet", f"{film['f']} {film['y']} teaser előzetes"]
    return [f"{film['fo']} {film['y']} movie clip", f"{film['fo']} {film['y']} teaser trailer"]


def secs(c):
    return resolve.secs(c.get('length')) or 0


def extra_ok(film, c, rank):
    """kiegészítő videó: A/B szint (hivatalos / ellenőrzött); C (egyéb feltöltés) csak évszámmal a címben, végső tartaléknak"""
    title = re.sub(r'\(\s*\d+\s*/\s*\d+\s*\)', ' ', c['title'])  # Movieclips "(3/10)" sorszám ne tűnjön folytatásnak
    sc, tier, why = resolve.evaluate(film, dict(c, title=title), rank, extra=True)
    if sc is None:
        return None
    has_year = re.search(r'\b%d\b' % film['y'], c['title'])
    if tier[:1] == 'C' and not has_year:
        return None
    if film['y'] < 2010 and not has_year and not any(w in norm(c['channel']) for w in CLASSIC_CH) \
            and not re.search(CLASSIC_WORDS, norm(c['title'])):
        return None  # évszám nélkül remake / más azonos című film lehet
    return dict(c, tier=tier, score=sc)


def pool(film, main_id):
    seen, out = {main_id}, []
    qs = resolve.queries(film)
    for qi, q in enumerate(qs):
        for rank, c in enumerate(cached_search(q) or []):
            if c['id'] in seen:
                continue
            seen.add(c['id'])
            e = extra_ok(film, c, rank + qi * 3)
            if e:
                out.append(e)
    return out, seen


def rank_extras(cands, main_len):
    """Különböző tartalmú videók előre: más hosszúságú előzetes / hivatalos jelenet; azonos hosszú újrafeltöltés hátra."""
    chosen, lens = [], [main_len]
    rest = list(cands)
    while rest:
        def key(c):
            distinct = 'clip' in c['tier'] or all(abs(secs(c) - L) > 5 for L in lens)
            return (c['tier'][:1] == 'C', not distinct, c['tier'][:1] != 'A', -c['score'])
        rest.sort(key=key)
        c = rest.pop(0)
        chosen.append(c)
        lens.append(secs(c))
    return chosen


def n_distinct(cands, main_len):
    lens, n = [main_len], 0
    for c in cands:
        if c['tier'][:1] != 'C' and ('clip' in c['tier'] or all(abs(secs(c) - L) > 5 for L in lens)):
            n += 1
            lens.append(secs(c))
    return n


def find_extras(film, rec):
    main = rec['chosen']
    main_len = resolve.secs(main.get('length')) or 0
    cands, seen = pool(film, main['id'])
    searched = []
    for q in extra_queries(film):
        if n_distinct(cands, main_len) >= 2:
            break
        searched.append(q)
        for rank, c in enumerate(yt.search(q)):
            if c['id'] in seen:
                continue
            seen.add(c['id'])
            e = extra_ok(film, c, rank)
            if e:
                cands.append(e)
    return rank_extras(cands, main_len), searched


# ---------------------------------------------------------------- képkockák

def _fetch(url, path):
    wait = _last[0] + IMG_DELAY - time.time()
    if wait > 0:
        time.sleep(wait)
    req = urllib.request.Request(url, headers={'User-Agent': yt.UA})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            body, st = r.read(), r.status
    except urllib.error.HTTPError as e:
        body, st = b'', e.code
    except Exception:  # hálózati hiba: nem tároljuk, legközelebb újra
        _last[0] = time.time()
        return None
    _last[0] = time.time()
    if st == 200 and body:
        with open(path, 'wb') as fh:
            fh.write(body)
    return st


class FrameStore:
    def __init__(self):
        os.makedirs(FRAMES, exist_ok=True)
        self.idx_path = os.path.join(FRAMES, 'index.json')
        self.idx = json.load(open(self.idx_path)) if os.path.exists(self.idx_path) else {}

    def save(self):
        with open(self.idx_path, 'w') as fh:
            json.dump(self.idx, fh)

    def path(self, ref):
        vid, name = ref.rsplit('/', 1)
        return os.path.join(FRAMES, vid, name + '.jpg')

    def get(self, vid, n):
        """-> (ref 'ID/maxres1', helyi útvonal) a legjobb elérhető felbontásban, vagy None"""
        d = os.path.join(FRAMES, vid)
        os.makedirs(d, exist_ok=True)
        for r in RES:
            key = f'{vid}/{r}{n}'
            path = os.path.join(d, f'{r}{n}.jpg')
            st = self.idx.get(key)
            if st is None:
                st = _fetch(f'https://i.ytimg.com/vi/{key}.jpg', path)
                if st is None:
                    return None
                self.idx[key] = st
            if st == 200 and os.path.exists(path):
                return key, path
        return None


# ---------------------------------------------------------------- szűrés

def content_box(a):
    """fekete sávok levágása: (r0, r1, c0, c1)"""
    h, w = a.shape
    rm, cm = a.mean(1), a.mean(0)
    rs = a.std(1)
    r0, r1 = 0, h
    while r0 < h // 2 and rm[r0] < 22 and rs[r0] < 14:
        r0 += 1
    while r1 > r0 + 1 and rm[r1 - 1] < 22 and rs[r1 - 1] < 14:
        r1 -= 1
    c0, c1 = 0, w
    cs = a[r0:r1].std(0) if r1 > r0 else a.std(0)
    cm = a[r0:r1].mean(0) if r1 > r0 else cm
    while c0 < w // 2 and cm[c0] < 22 and cs[c0] < 14:
        c0 += 1
    while c1 > c0 + 1 and cm[c1 - 1] < 22 and cs[c1 - 1] < 14:
        c1 -= 1
    return r0, r1, c0, c1


def dhash(img):
    g = np.asarray(img.convert('L').resize((9, 8), Image.LANCZOS), dtype=float)
    bits = (g[:, 1:] > g[:, :-1]).flatten()
    return int(''.join('1' if b else '0' for b in bits), 2)


def hamming(a, b):
    return bin(a ^ b).count('1')


def thumb_corr(a, b):
    """a 12×12-es szürke kicsinyítések korrelációja (ugyanaz a beállítás más vágással / más feltöltésben)"""
    x = np.array(a, dtype=float)
    y = np.array(b, dtype=float)
    x -= x.mean()
    y -= y.mean()
    return float((x * y).sum() / (np.sqrt((x * x).sum() * (y * y).sum()) + 1e-9))


def similar(a, b):
    return hamming(a['hash'], b['hash']) <= HASH_DIST or thumb_corr(a['thumb'], b['thumb']) >= THUMB_CORR


def ocr_words(img):
    if not TESSERACT:
        return []
    buf = io.BytesIO()
    img.convert('L').save(buf, 'PNG')
    try:
        out = subprocess.run([TESSERACT, 'stdin', 'stdout', '--psm', '11', 'tsv'], input=buf.getvalue(),
                             capture_output=True, timeout=30, env=dict(os.environ, OMP_THREAD_LIMIT='1')
                             ).stdout.decode('utf-8', 'replace')
    except subprocess.TimeoutExpired:
        return [['?ocr-timeout', 0, 0, 0]]
    words = []
    for line in out.splitlines()[1:]:
        p = line.split('\t')
        if len(p) < 12:
            continue
        try:
            conf = float(p[10])
        except ValueError:
            continue
        t = p[11].strip()
        if conf >= 0 and t:
            words.append([t, round(conf), int(p[9]), int(p[8])])  # szöveg, megbízhatóság, magasság, szélesség
    return words


def analyze(path):
    im = Image.open(path).convert('RGB')
    a = np.asarray(im.convert('L'), dtype=float)
    r0, r1, c0, c1 = content_box(a)
    res = {'size': im.size, 'box': [r0, r1, c0, c1]}
    if (r1 - r0) * (c1 - c0) < 0.15 * a.size:
        res.update(bad='fekete')
        return res
    c = a[r0:r1, c0:c1]
    crop = im.crop((c0, r0, c1, r1))
    rgb = np.asarray(crop, dtype=float)
    rg = rgb[..., 0] - rgb[..., 1]
    yb = 0.5 * (rgb[..., 0] + rgb[..., 1]) - rgb[..., 2]
    color = float(np.sqrt(rg.std() ** 2 + yb.std() ** 2) + 0.3 * np.sqrt(rg.mean() ** 2 + yb.mean() ** 2))
    bright = c > 170
    rows = bright.mean(1) > 0.01
    res.update(mean=float(c.mean()), std=float(c.std()), black=float((c < 24).mean()), color=color,
               med=float(np.median(c)), bright=float(bright.mean()), band=float(rows.mean()),
               hash=dhash(crop), aspect=round((c1 - c0) / max(1, r1 - r0), 2), h=int(r1 - r0),
               thumb=[int(x) for x in np.asarray(crop.convert('L').resize((12, 12), Image.BILINEAR)).flatten()])
    res['words'] = ocr_words(crop)
    return res


DARK_MEAN, DARK_STD, DARK_BLACK = 22, 14, 0.8
# vízjelek / csatornalogók szövege: nem árulkodó, nem számít feliratnak
WATERMARK = set('moviecl movieclips movieclipscom fandango com kinocheck trailers hd tm nfi mnfa rtl hbo max netflix '
                'mtva intercom'.split())


def verdict(film, a):
    """a kocka elvetésének oka, vagy None"""
    if a.get('bad'):
        return a['bad']
    if a['mean'] < DARK_MEAN or a['std'] < DARK_STD or a['black'] > DARK_BLACK:
        return 'sötét/lapos'
    return text_verdict(film, a.get('words'), a.get('h') or 720)


def title_words(film):
    ws = set()
    for n in [film['f'], film['fo']] + film['alt']:
        for w in norm(n).split():
            if len(w) >= 3 and w not in STOP:
                ws.add(w)
    return ws


def near(w, words):
    if w in words:
        return True
    if len(w) < 5:
        return False
    for t in words:
        if abs(len(t) - len(w)) <= 1 and len(t) >= 5:
            # egy betű eltérés (OCR-hiba): helyettesítés, beszúrás vagy törlés
            if len(t) == len(w) and sum(x != y for x, y in zip(t, w)) <= 1:
                return True
            if len(t) != len(w):
                lo, hi = sorted((t, w), key=len)
                if any(hi[:i] + hi[i + 1:] == lo for i in range(len(hi))):
                    return True
    return False


def text_verdict(film, words, h):
    """OCR-szavakból: cím, név/felirat (csupa nagybetűs szó), több magabiztos szó, nagy számjegyek (stúdiólogó)"""
    if not words:
        return None
    ws = []
    for w, c, hh, ww in words:
        letters = re.sub(r'[^A-Za-zÀ-ž]', '', w)
        if norm(w).replace(' ', '') in WATERMARK or w.startswith('?'):
            continue
        ws.append((w, c, hh, letters))
    tw = title_words(film)
    hits = [w for w, c, hh, L in ws if c >= 60 and len(L) >= 3 and near(norm(L), tw)]
    if hits:
        return 'cím a képen: ' + ' '.join(hits)
    caps = [w for w, c, hh, L in ws if c >= 80 and len(L) >= 3 and L.isupper()]
    if caps:
        return 'felirat: ' + ' '.join(caps[:4])
    strong = [w for w, c, hh, L in ws if c >= 75 and len(L) >= 3]
    if len(strong) >= 3:
        return 'felirat: ' + ' '.join(strong[:4])
    digits = [w for w, c, hh, L in ws if c >= 85 and re.fullmatch(r'\d{2,}\w{0,2}', w) and hh >= 0.15 * h]
    if digits:
        return 'felirat: ' + ' '.join(digits)
    return None


# ---------------------------------------------------------------- filmenként

POOL = ThreadPoolExecutor(max_workers=3)


def dedup(frames):
    """jó kockák prioritási sorrendben (felbontás, videó, sorszám); a közel-duplikátumokat megjelöli"""
    good = []
    for fr in sorted(frames, key=lambda x: (RES.index(x['res']) if x.get('res') in RES else 9, x['video'], x['n'])):
        if fr.get('bad', '').startswith('duplikátum'):
            del fr['bad']
        if fr.get('bad'):
            continue
        dup = next((g for g in good if similar(g, fr)), None)
        if dup:
            fr['bad'] = f"duplikátum ({dup['ref']})"
            continue
        good.append(fr)
    return good


def process(film, rec, store, cache):
    main = rec['chosen']
    extras, searched = find_extras(film, rec)
    videos = [dict(id=main['id'], title=main.get('title'), channel=main.get('channel') or main.get('author'),
                   length=main.get('length'), tier=main.get('tier'), role='main')]
    frames = []  # {'ref','video','n','res', ...analysis}
    used_extras = 0
    ei = 0

    def add_video(v, vi):
        got = [(n, store.get(v['id'], n)) for n in (1, 2, 3)]
        todo = [g[0] for n, g in got if g and g[0] not in cache]
        for ref, a in zip(todo, POOL.map(lambda ref: analyze(store.path(ref)), todo)):
            cache[ref] = a
        for n, g in got:
            if not g:
                frames.append({'video': vi, 'n': n, 'ref': None, 'bad': 'nincs kocka'})
                continue
            ref = g[0]
            a = dict(cache[ref])
            a.update(video=vi, n=n, ref=ref, res=ref.split('/')[1][:-1])
            a['bad'] = verdict(film, a)
            if not a['bad']:
                del a['bad']
            frames.append(a)

    add_video(videos[0], 0)
    good = dedup(frames)
    while len(good) < MAX_FRAMES and used_extras < MAX_EXTRAS and ei < len(extras):
        c = extras[ei]
        ei += 1
        st, body = yt.oembed(c['id'])
        if st != 200:
            continue
        videos.append(dict(id=c['id'], title=c['title'], channel=c['channel'], length=c['length'],
                           tier=c['tier'], role='extra'))
        used_extras += 1
        add_video(videos[-1], len(videos) - 1)
        good = dedup(frames)
    # kiválasztás: körforgásos keverés a videók között, a jobb felbontás előnyben
    picked = []
    for r in RES:
        rr = [g for g in good if g['res'] == r]
        rounds = collections.defaultdict(list)
        cnt = collections.Counter()
        for g in sorted(rr, key=lambda x: (x['video'], x['n'])):
            rounds[cnt[g['video']]].append(g)
            cnt[g['video']] += 1
        for k in sorted(rounds):
            picked += rounds[k]
    picked = picked[:MAX_FRAMES]
    # sorrend: legkevésbé árulkodó elöl
    picked.sort(key=lambda g: g['std'] * 0.6 + g['color'] + g['mean'] * 0.3)
    return {'videos': videos, 'frames': frames, 'good': [g['ref'] for g in good], 'fr': [g['ref'] for g in picked],
            'searched': searched, 'n_extra_cands': len(extras)}


# ---------------------------------------------------------------- pakli + jelentés

def main():
    films = resolve.load()
    with open(os.path.join(HERE, 'resolved.json'), encoding='utf-8') as fh:
        resolved = {(r['f'], r['y']): r for r in json.load(fh)}
    store = FrameStore()
    cache_path = os.path.join(FRAMES, 'analysis.json')
    cache = json.load(open(cache_path)) if os.path.exists(cache_path) else {}
    only = sys.argv[1:]
    out = []
    seen_ids = {}
    for i, film in enumerate(films):
        if only and film['f'] not in only:
            continue
        rec = dict(resolved[(film['f'], film['y'])])
        rec.update(film)
        if rec['status'] != 'ok':
            out.append(rec)
            continue
        vid = rec['chosen']['id']
        if vid in seen_ids:
            rec['status'], rec['reason'] = 'drop', f'ugyanaz a videó, mint: {seen_ids[vid]}'
            out.append(rec)
            continue
        seen_ids[vid] = rec['f']
        r = process(film, rec, store, cache)
        rec['frames'] = r
        if len(r['good']) < MIN_FRAMES:
            rec['status'] = 'drop'
            rec['reason'] = f"kevés jó képkocka ({len(r['good'])} jó / {sum(1 for f in r['frames'] if f.get('ref'))} letöltött, {len(r['videos'])} videó)"
        out.append(rec)
        store.save()
        with open(cache_path, 'w') as fh:
            json.dump(cache, fh)
        print(f"{i + 1:3d} {rec['status']:4s} {film['f']} ({film['y']}) videók={len(r['videos'])} jó={len(r['good'])} "
              f"fr={len(r['fr'])} {'keresés' if r['searched'] else ''}", flush=True)
    if only:
        write_diag(out, [], os.path.join(FRAMES, 'diag.json'))
        return
    build(out)


def write_diag(out, deck, path):
    diag = []
    for r in out:
        if 'frames' not in r:
            continue
        fr = r['frames']
        diag.append({'f': r['f'], 'y': r['y'], 'hu': r['hu'], 'status': r['status'], 'in_deck': r in deck,
                     'videos': fr['videos'], 'fr': fr['fr'], 'good': fr['good'], 'searched': fr['searched'],
                     'frames': [{k: (round(v, 1) if isinstance(v, float) else v) for k, v in f.items()
                                 if k in ('ref', 'video', 'bad', 'mean', 'std', 'black', 'color', 'words', 'aspect', 'h')}
                                for f in fr['frames']]})
    with open(path, 'w', encoding='utf-8') as fh:
        json.dump(diag, fh, ensure_ascii=False, indent=1)


def build(out):
    ok = [r for r in out if r['status'] == 'ok']
    dropped = [r for r in out if r['status'] != 'ok']
    main_ok = [r for r in ok if r.get('x') != 'reserve']
    reserve = [r for r in ok if r.get('x') == 'reserve']
    orig = [r for r in out if r.get('x') != 'reserve' and r['status'] != 'skip']
    # cél: az eredeti pakli mérete és magyar aránya (resolve.py szerint: a nem-tartalék, működő filmek)
    target_hu = sum(1 for r in orig if r['hu'] and (r['status'] == 'ok' or 'képkocka' in r.get('reason', '')))
    target_all = sum(1 for r in orig if r['status'] == 'ok' or 'képkocka' in r.get('reason', ''))
    deck = list(main_ok)
    promoted = []
    for want_hu, target in ((True, target_hu), (False, target_all - target_hu)):
        have = sum(1 for r in deck if r['hu'] == want_hu)
        for r in reserve:
            if have >= target:
                break
            if r['hu'] == want_hu and r not in deck:
                deck.append(r)
                promoted.append(r)
                have += 1
    reserve = [r for r in reserve if r not in deck]
    deck.sort(key=lambda r: (r['y'], r['f']))
    lines = ['// Filmpillanat pakli – generálta: tools/filmpillanat-deck/resolve.py + frames.py (films.csv alapján).',
             '// f: magyar cím, fo: eredeti cím, y: bemutató éve, hu: magyar film, yt: hivatalos előzetes YouTube-azonosítója',
             '// fr: 5–6 képkocka (a YouTube automatikus kockái), útvonal a https://i.ytimg.com/vi/ alatt, .jpg nélkül;',
             '//     a legkevésbé árulkodó elöl. maxresN = 1280×720, sdN = 640×480, hqN = 480×360 (a két utóbbi 4:3,',
             '//     széles filmnél fekete sávokkal).',
             'window.FP_DECK = [']
    for i, r in enumerate(deck):
        e = {'f': r['f'], 'fo': r['fo'], 'y': r['y'], 'hu': r['hu'], 'yt': r['chosen']['id'], 'fr': r['frames']['fr']}
        lines.append('  ' + json.dumps(e, ensure_ascii=False) + (',' if i < len(deck) - 1 else ''))
    lines.append('];')
    with open(OUT, 'w', encoding='utf-8') as fh:
        fh.write('\n'.join(lines) + '\n')
    write_diag(out, deck, os.path.join(HERE, 'frames.json'))
    resolve.report(out, deck, dropped, reserve)
    report_frames(out, deck, dropped, promoted)
    print(f'deck.js: {len(deck)} film ({sum(r["hu"] for r in deck)} magyar), tartalékból behozva {len(promoted)}, '
          f'képkocka miatt kiesett {sum(1 for r in dropped if "képkocka" in r.get("reason", ""))}')


def report_frames(out, deck, dropped, promoted):
    withf = [r for r in out if 'frames' in r]
    reasons = collections.Counter()
    for r in withf:
        for f in r['frames']['frames']:
            b = f.get('bad')
            if b:
                reasons[b.split(':')[0].split(' (')[0]] += 1
    nvid = collections.Counter(len(r['frames']['videos']) for r in deck)
    nfr = collections.Counter(len(r['frames']['fr']) for r in deck)
    resc = collections.Counter(f.split('/')[1].rstrip('123') for r in deck for f in r['frames']['fr'])
    total = sum(sum(1 for f in r['frames']['frames'] if f.get('ref')) for r in withf)
    L = ['', '## Képkockák (frames.py)', '',
         'A játék videó helyett 5–6 állóképet mutat. Forrás: a YouTube automatikus kockái (a videó kb. 25/50/75%-ánál), '
         '`https://i.ytimg.com/vi/<ID>/{maxres,sd,hq}{1,2,3}.jpg`; az egyedi bélyegképet nem használjuk. '
         'A fő előzetes mellé filmenként 1–3 további hivatalos videó (előzetes, teaser, hivatalos jelenet/részlet) '
         'került, oEmbed-ellenőrzéssel.', '',
         f'- vizsgált film: {len(withf)}, letöltött kocka: {total}',
         f'- a pakliban: **{len(deck)}** film, **{sum(r["hu"] for r in deck)} magyar** '
         f'({100 * sum(r["hu"] for r in deck) / max(1, len(deck)):.0f}%)',
         '- videók száma filmenként (pakli): ' + ', '.join(f'{k}: {v}' for k, v in sorted(nvid.items())),
         '- tárolt kockák filmenként: ' + ', '.join(f'{k}: {v}' for k, v in sorted(nfr.items())),
         '- felbontás: ' + ', '.join(f'{k}: {v}' for k, v in resc.most_common()), '',
         '### Szűrés', '',
         f'- fekete sávok levágása után: átlagos fényesség < {DARK_MEAN}, szórás < {DARK_STD} vagy > {DARK_BLACK:.0%} '
         'közel fekete pixel → *sötét/lapos*',
         '- tesseract OCR (a Movieclips/Fandango stb. vízjelek szavai nem számítanak): a film címének szava '
         '(1 betű OCR-tűréssel) → *cím a képen*; csupa nagybetűs ≥ 3 betűs magabiztos szó (név, cím, szlogen), '
         '≥ 3 magabiztos szó, vagy nagy számjegyek (stúdiólogó) → *felirat*',
         f'- dHash Hamming-távolság ≤ {HASH_DIST} vagy a 12×12-es kicsinyítések korrelációja ≥ {THUMB_CORR} '
         'egy már megtartott kockával → *duplikátum*',
         '- sorrend: a kevésbé árulkodó (sötétebb, kontrasztszegényebb, színtelenebb) kockák elöl', '',
         'Elvetett kockák okai: ' + ', '.join(f'{k}: {v}' for k, v in reasons.most_common()), '']
    fd = [r for r in dropped if 'képkocka' in r.get('reason', '')]
    L += [f'### Kevés jó kocka miatt kiesett filmek ({len(fd)})', '']
    for r in sorted(fd, key=lambda r: (not r['hu'], r['y'])):
        L.append(f"- {r['f']} ({r['y']}{', magyar' if r['hu'] else ''}) – {r['reason']}")
    if promoted:
        L += ['', f'### Tartalékból a pakliba ({len(promoted)})', '']
        for r in sorted(promoted, key=lambda r: r['y']):
            L.append(f"- {r['f']} ({r['y']}{', magyar' if r['hu'] else ''})")
    with open(os.path.join(HERE, 'report.md'), 'a', encoding='utf-8') as fh:
        fh.write('\n'.join(L) + '\n')


if __name__ == '__main__':
    main()
