"""iTunes Search API kliens lemezes gyorsítótárral és lassítással (kb. 1 kérés/s).

A gyorsítótár helye: $IDO_CACHE vagy ~/.cache/idoszalag-itunes. Ugyanaz a kérés
másodszorra nem megy ki a hálózatra, így a resolve.py olcsón újrafuttatható.
"""
import hashlib, json, os, time
import requests

CACHE = os.environ.get('IDO_CACHE', os.path.expanduser('~/.cache/idoszalag-itunes'))
os.makedirs(CACHE, exist_ok=True)
MIN_GAP = 3.2  # másodperc két hálózati kérés között (az iTunes kb. 20 kérés/perc felett 403/429-cel válaszol)
_last = [0.0]
_sess = requests.Session()
_sess.headers['User-Agent'] = 'idoszalag-deck-builder/1.0'


def _get(url, params):
    key = hashlib.sha1((url + json.dumps(params, sort_keys=True)).encode()).hexdigest()
    path = os.path.join(CACHE, key + '.json')
    if os.path.exists(path):
        with open(path, encoding='utf-8') as f:
            return json.load(f)
    backoff = 60
    for attempt in range(8):
        wait = _last[0] + MIN_GAP - time.time()
        if wait > 0:
            time.sleep(wait)
        _last[0] = time.time()
        try:
            r = _sess.get(url, params=params, timeout=30)
        except requests.RequestException as e:
            print('  ! hálózati hiba:', e, '- várok', backoff, 's', flush=True)
            time.sleep(backoff); backoff = min(backoff * 2, 300)
            continue
        if r.status_code in (403, 429) or r.status_code >= 500:
            print('  ! HTTP', r.status_code, '- várok', backoff, 's', flush=True)
            time.sleep(backoff); backoff = min(backoff * 2, 300)
            continue
        r.raise_for_status()
        data = r.json()
        with open(path, 'w', encoding='utf-8') as f:
            json.dump(data, f, ensure_ascii=False)
        return data
    raise RuntimeError('iTunes: túl sok sikertelen próbálkozás: %s %s' % (url, params))


def search(term, limit=50, country='hu', attribute=None):
    p = {'term': term, 'entity': 'song', 'country': country, 'limit': limit}
    if attribute:
        p['attribute'] = attribute
    return _get('https://itunes.apple.com/search', p).get('results', [])


def lookup(ids, country='hu'):
    return _get('https://itunes.apple.com/lookup',
                {'id': ','.join(str(i) for i in ids), 'country': country}).get('results', [])
