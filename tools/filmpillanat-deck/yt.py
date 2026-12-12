"""Udvarias YouTube-lekérések lemezes gyorsítótárral (cache/).

search(q)      -> [{id,title,channel,length,verified}]   a keresési találatoldal ytInitialData-jából
oembed(id)     -> (http_status, json|None)               200 = beágyazható, 401 = tiltott, 404 = nincs
watch(id)      -> {status, embed, countries, author, title, seconds}  a nézőoldal ytInitialPlayerResponse-ából
"""
import hashlib, json, os, re, time, urllib.parse, urllib.request, urllib.error

HERE = os.path.dirname(os.path.abspath(__file__))
CACHE = os.environ.get('FP_YT_CACHE') or os.path.join(HERE, 'cache')
DELAY = {'search': 3.0, 'watch': 3.0, 'oembed': 0.6}  # mp két kérés között (keresés: ≤ 1 / 3 s)
UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36'
_last = [0.0]


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *a, **k):
        return None


_opener = urllib.request.build_opener(_NoRedirect)


def _get(url, kind):
    os.makedirs(CACHE, exist_ok=True)
    key = hashlib.sha1(url.encode()).hexdigest()[:16]
    path = os.path.join(CACHE, f'{kind}_{key}.json')
    if os.path.exists(path):
        with open(path, encoding='utf-8') as fh:
            return json.load(fh)
    wait = _last[0] + DELAY.get(kind, 3.0) - time.time()
    if wait > 0:
        time.sleep(wait)
    req = urllib.request.Request(url, headers={'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9,hu;q=0.8'})
    try:
        with _opener.open(req, timeout=30) as r:
            status, body = r.status, r.read().decode('utf-8', 'replace')
    except urllib.error.HTTPError as e:
        status, body = e.code, ''
    _last[0] = time.time()
    rec = {'url': url, 'status': status, 'body': body}
    if kind != 'oembed':
        rec['body'] = _extract(kind, body)
    if status in (200, 401, 403, 404) and not (kind == 'search' and not rec['body']):
        with open(path, 'w', encoding='utf-8') as fh:
            json.dump(rec, fh, ensure_ascii=False)
    return rec


def _json_after(html, marker):
    i = html.find(marker)
    if i < 0:
        return None
    i = html.find('{', i)
    try:
        obj, _ = json.JSONDecoder().raw_decode(html[i:])
        return obj
    except ValueError:
        return None


def _text(o):
    if not o:
        return ''
    if 'simpleText' in o:
        return o['simpleText']
    return ''.join(r.get('text', '') for r in o.get('runs', []))


def _extract(kind, html):
    if kind == 'search':
        d = _json_after(html, 'var ytInitialData = ')
        out = []

        def walk(o):
            if isinstance(o, dict):
                if 'videoRenderer' in o:
                    v = o['videoRenderer']
                    out.append({'id': v.get('videoId'), 'title': _text(v.get('title')),
                                'channel': _text(v.get('ownerText')), 'length': _text(v.get('lengthText')),
                                'verified': any('VERIFIED' in str(b) for b in v.get('ownerBadges', []))})
                    return
                for x in o.values():
                    walk(x)
            elif isinstance(o, list):
                for x in o:
                    walk(x)
        if d:
            walk(d)
        return out
    if kind == 'watch':
        p = _json_after(html, 'var ytInitialPlayerResponse = ')
        if not p:
            return None
        ps = p.get('playabilityStatus', {})
        vd = p.get('videoDetails', {})
        mf = p.get('microformat', {}).get('playerMicroformatRenderer', {})
        return {'status': ps.get('status'), 'reason': ps.get('reason'), 'embed': ps.get('playableInEmbed'),
                'countries': mf.get('availableCountries'), 'family': mf.get('isFamilySafe'),
                'author': vd.get('author'), 'title': vd.get('title'), 'seconds': int(vd.get('lengthSeconds') or 0)}
    return html


def search(q):
    url = 'https://www.youtube.com/results?search_query=' + urllib.parse.quote_plus(q)
    rec = _get(url, 'search')
    return rec['body'] or []


def oembed(vid):
    url = f'https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v={vid}&format=json'
    rec = _get(url, 'oembed')
    body = None
    if rec['status'] == 200:
        try:
            body = json.loads(rec['body'])
        except ValueError:
            pass
    return rec['status'], body


def watch(vid):
    rec = _get(f'https://www.youtube.com/watch?v={vid}', 'watch')
    return rec['body']
