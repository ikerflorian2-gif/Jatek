// Validate questions.js independently of the builder: load it like a browser would.
const fs = require('fs'), vm = require('vm');
const src = fs.readFileSync('/home/user/jatek/terkepharc/questions.js', 'utf8');
const ctx = { window: {} }; vm.createContext(ctx); vm.runInContext(src, ctx);
const Q = ctx.window.TH_Q; const errs = [];
const CATS = ['tort','fold','tud','sport','kult','nyelv','alt','usa'], MAPS = ['*','hu','us'];
if (!Q || !Array.isArray(Q.choice) || !Array.isArray(Q.tip)) { console.log('BAD SHAPE'); process.exit(1); }
const norm = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/[^a-z0-9 ]/g,' ').replace(/\s+/g,' ').trim();
const all = [], ans = [];
Q.choice.forEach((o,i) => {
  const id = 'choice#'+i+' '+o.q;
  if (typeof o.q !== 'string' || !o.q) errs.push(id+': no q');
  if (!Array.isArray(o.a) || o.a.length !== 4) errs.push(id+': a not 4');
  else { if (new Set(o.a.map(x=>String(x).trim().toLowerCase())).size !== 4) errs.push(id+': answers not distinct'); if (o.a.some(x => typeof x !== 'string' || !x.trim())) errs.push(id+': empty answer'); }
  if (!CATS.includes(o.c)) errs.push(id+': bad c '+o.c);
  if (!MAPS.includes(o.m)) errs.push(id+': bad m '+o.m);
  if ((o.m === 'us') !== (o.c === 'usa')) errs.push(id+': us/usa mismatch');
  all.push(o.q); ans.push(norm(String(o.a[0])));
});
Q.tip.forEach((o,i) => {
  const id = 'tip#'+i+' '+o.q;
  if (typeof o.v !== 'number' || !isFinite(o.v)) errs.push(id+': v not number');
  else if (Math.round(o.v*10) !== o.v*10) errs.push(id+': more than 1 decimal');
  if (typeof o.u !== 'string') errs.push(id+': u not string');
  if (!CATS.includes(o.c)) errs.push(id+': bad c '+o.c);
  if (!MAPS.includes(o.m)) errs.push(id+': bad m '+o.m);
  if ((o.m === 'us') !== (o.c === 'usa')) errs.push(id+': us/usa mismatch');
  all.push(o.q); ans.push(String(o.v));
});
// duplicates / near-duplicates across both types
const STOP = new Set('a az es hogy melyik ki mi mit hany hanyadik evben volt van nevu cimu a ben ban rol rol nak nek egy is meg'.split(' '));
const toks = s => new Set(norm(s).split(' ').filter(w => w.length > 2 && !STOP.has(w)));
const seen = new Map(); const T = all.map(toks); let near = [], strong = [];
all.forEach((q,i) => { const n = norm(q); if (seen.has(n)) errs.push('DUPLICATE: '+q); seen.set(n,i); });
for (let i=0;i<all.length;i++) for (let j=i+1;j<all.length;j++) {
  const a=T[i], b=T[j]; if (!a.size||!b.size) continue; let inter=0; a.forEach(w=>{if(b.has(w))inter++;});
  const jac = inter/(a.size+b.size-inter); if (jac >= 0.5 && ans[i]===ans[j]) { strong.push(jac.toFixed(2)+'  '+all[i]+' ['+ans[i]+']  <->  '+all[j]); } else if (jac >= 0.7) near.push(jac.toFixed(2)+'  '+all[i]+'  <->  '+all[j]);
}
// counts
const cnt = (arr) => { const r = {}; arr.forEach(o => { const k=o.m==='us'?'us':'*/hu'; r[k]=r[k]||{total:0}; r[k].total++; r[k][o.c]=(r[k][o.c]||0)+1; }); return r; };
const maps = (arr) => { const r={}; arr.forEach(o=>r[o.m]=(r[o.m]||0)+1); return r; };
console.log('choice:', Q.choice.length, JSON.stringify(maps(Q.choice)), JSON.stringify(cnt(Q.choice)));
console.log('tip:   ', Q.tip.length, JSON.stringify(maps(Q.tip)), JSON.stringify(cnt(Q.tip)));
const ch=cnt(Q.choice), tp=cnt(Q.tip);
const tgt = [['choice total',Q.choice.length,700],['choice */hu',(ch['*/hu']||{}).total||0,500],['choice us',(ch.us||{}).total||0,200],['tip total',Q.tip.length,350],['tip */hu',(tp['*/hu']||{}).total||0,250],['tip us',(tp.us||{}).total||0,100]];
tgt.forEach(([n,v,t]) => console.log((v>=t?'OK  ':'LOW ')+n+': '+v+' (target '+t+')'));
const pct = c => { const r={}; const tot=c.total; Object.keys(c).filter(k=>k!=='total').forEach(k=>r[k]=(100*c[k]/tot).toFixed(1)+'%'); return r; };
const merged={total:0}; [...Q.choice,...Q.tip].filter(o=>o.m!=='us').forEach(o=>{merged.total++;merged[o.c]=(merged[o.c]||0)+1;});
console.log('*/hu category share (choice+tip):', JSON.stringify(pct(merged)));
console.log('template-similar questions (different answers, reviewed manually):', near.length); if (process.env.SHOWNEAR) near.forEach(x=>console.log('  '+x));
console.log('SAME-FACT near-duplicates (similar question + same answer):', strong.length); strong.forEach(x=>console.log('  '+x));
console.log(errs.length ? 'ERRORS:\n'+errs.join('\n') : 'NO ERRORS');
process.exit(errs.length?1:0);
