# Build questions.js from batch files. Line format:
# C|cat|map|question|correct|wrong1|wrong2|wrong3
# T|cat|map|question|value|unit
import glob, json, sys, os
B = '/tmp/claude-0/s/693358567948/scratchpad/th/b/*.txt'
choice, tip, errs = [], [], []
for f in sorted(glob.glob(B)):
    for n, line in enumerate(open(f, encoding='utf-8'), 1):
        line = line.rstrip('\n')
        if not line.strip() or line.startswith('#'):
            continue
        p = [x.strip() for x in line.split('|')]
        src = f'{os.path.basename(f)}:{n}'
        if p[0] == 'C':
            if len(p) != 8: errs.append(f'{src} bad field count {len(p)}'); continue
            choice.append({'q': p[3], 'a': p[4:8], 'c': p[1], 'm': p[2], '_src': src})
        elif p[0] == 'T':
            if len(p) != 6: errs.append(f'{src} bad field count {len(p)}'); continue
            v = float(p[4].replace(',', '.'))
            if v == int(v): v = int(v)
            tip.append({'q': p[3], 'v': v, 'u': p[5], 'c': p[1], 'm': p[2], '_src': src})
        else:
            errs.append(f'{src} bad type')
if errs:
    print('\n'.join(errs)); sys.exit(1)
def js(o):
    return json.dumps({k: v for k, v in o.items() if k != '_src'}, ensure_ascii=False)
out = ['// Térképharc kérdésbank. Generated; the first answer in `a` is the correct one.',
       'window.TH_Q = {', '  choice: [']
out += ['    ' + js(o) + ',' for o in choice]
out += ['  ],', '  tip: [']
out += ['    ' + js(o) + ',' for o in tip]
out += ['  ],', '};', '']
open('/home/user/jatek/terkepharc/questions.js', 'w', encoding='utf-8').write('\n'.join(out))
json.dump({'choice': choice, 'tip': tip}, open('/tmp/claude-0/s/693358567948/scratchpad/th/all.json', 'w'), ensure_ascii=False)
print(f'built: {len(choice)} choice, {len(tip)} tip')
