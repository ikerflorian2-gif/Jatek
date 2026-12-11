import json, re, unicodedata
d = json.load(open('/tmp/claude-0/s/693358567948/scratchpad/th/all.json'))
items = [('C', o) for o in d['choice']] + [('T', o) for o in d['tip']]
STOP=set('melyik melyikben milyen hogyan nevezik nevezték hány évben volt kapta nevét közül egyik található fekszik található magyar város városban államban állam ország vármegye székhelye magas méter hegység folyó partján során után előtt között legnagyobb legmagasabb első utolsó amerikai elnöke elnök ország fővárosa király királyunk írta című regényt született komponálta festette tervezte sportágban nyert olimpiai aranyérmet egyesült államok államok'.split())
def toks(s):
    s=s.lower()
    return set(w for w in re.findall(r'[a-záéíóöőúüű]+', s) if len(w)>=5 and w not in STOP)
res=[]
for t1,o in items:
    if t1!='C': continue
    ans=o['a'][0]
    if len(ans)<4 or re.fullmatch(r'[\d\s.,–-]+',ans): continue
    at=toks(ans); qt=toks(o['q'])-at
    for t2,p in items:
        if p is o or ans.lower() not in p['q'].lower(): continue
        shared=qt & (toks(p['q'])-at)
        # stem-ish match: share first 6 chars
        stems=lambda S:{w[:6] for w in S}
        sh2=stems(qt)&stems(toks(p['q'])-at)
        if shared or sh2:
            res.append(f"{sorted(sh2)} | [{o['q']}] => {ans}  ||  [{p['q']}]")
print(len(res)); print('\n'.join(res))
