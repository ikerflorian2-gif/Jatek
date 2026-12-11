import json, re
d = json.load(open('/tmp/claude-0/s/693358567948/scratchpad/th/all.json'))
items = [('C', o) for o in d['choice']] + [('T', o) for o in d['tip']]
def low(s): return s.lower()
out = []
# 1) a choice's correct answer appears in another question's text
for t1, o in items:
    if t1 != 'C': continue
    ans = o['a'][0]
    if len(ans) < 4 or re.fullmatch(r'[\d\s.,–-]+', ans): continue
    key = low(ans)
    for t2, p in items:
        if p is o: continue
        if key in low(p['q']):
            out.append(f"ANS '{ans}' of [{o['q']}] appears in [{p['q']}]")
# 2) a tip year appears in another question text (as a 3-4 digit number), same subject words
for t1, o in items:
    if t1 != 'T': continue
    v = o['v']
    if not (isinstance(v, int) and 100 <= v <= 2100): continue
    for t2, p in items:
        if p is o: continue
        txt = p['q'] + (' ' + p['a'][0] if t2 == 'C' else '')
        if re.search(r'(?<!\d)%d(?!\d)' % v, txt):
            out.append(f"YEAR {v} of [{o['q']}] appears in [{txt}]")
print(len(out)); print('\n'.join(out))
