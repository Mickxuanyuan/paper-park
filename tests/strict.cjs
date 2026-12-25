/* 更严的检查，和引擎自带的检查互相独立：
   1. 折叠途中（每步 41 个时刻）纸面不能互相穿过（15 厘米的纸上 1 毫米以内算显示纸厚的接触）
   2. 文字说“对齐”的地方，图上要真有东西可以对
   3. 几条折边叠在同一条线上时，层次也必须成立 */
const Fold = require('../src/core/fold.js'), models = require('../src/data/models.js');
const only = process.argv[2], sub = (a, b) => a.map((v, i) => v - b[i]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], len = a => Math.hypot(...a);
const INSET = 0.03;
/* 小面往里缩一圈，只留下真正穿过去的情况，不算折边处的正常接触 */
function shrink(ps) {
  const n = Fold.normal(ps), c = ps[0].map((_, i) => ps.reduce((s, p) => s + p[i], 0) / ps.length), e = [];
  ps.forEach((p, i) => { const d = sub(ps[(i + 1) % ps.length], p), L = len(d); if (L < 1e-6) return; let m = cross(n, d).map(v => v / L); if (dot(m, sub(c, p)) < 0) m = m.map(v => -v); e.push([p, m]); });
  let out = ps;
  for (const [p, m] of e) {
    const d = out.map(q => dot(sub(q, p), m) - INSET), next = [];
    out.forEach((q, i) => { const j = (i + 1) % out.length; if (d[i] >= 0) next.push(q); if (d[i] * d[j] < 0) next.push(Fold.mix(q, out[j], d[i] / (d[i] - d[j]))); });
    out = next; if (out.length < 3) return null;
  }
  return { ps: out, n, c: dot(n, out[0]) };
}
/* 两个平面多边形相交线段的长度 */
function hit(A, B) {
  const u = cross(A.n, B.n), U = len(u); if (U < 1e-4) return 0;
  const span = (P, Q) => { const d = P.ps.map(p => dot(p, Q.n) - Q.c), r = []; P.ps.forEach((p, i) => { const j = (i + 1) % d.length; if (d[i] * d[j] < 0) r.push(dot(Fold.mix(p, P.ps[j], d[i] / (d[i] - d[j])), u) / U); }); return r.length > 1 ? [Math.min(...r), Math.max(...r)] : null; };
  const a = span(A, B), b = a && span(B, A);
  if (!b || Math.min(a[1], b[1]) - Math.max(a[0], b[0]) < 0.02) return 0;
  /* 穿过去多深：两边都露出来的部分取小的 */
  const deep = (P, Q) => { const d = P.ps.map(p => dot(p, Q.n) - Q.c); return Math.min(Math.max(...d), -Math.min(...d)); };
  return Math.min(deep(A, B), deep(B, A));
}
function stacked(S) {
  const E = [], bad = [];
  S.forEach((A, i) => S.forEach((B, j) => {
    if (j <= i) return; const e = Fold.sharedEdge(A, B); if (!e) return;
    const a = A.p[e.i], b = A.p[(e.i + 1) % A.p.length], sd = f => Math.sign(f.p.reduce((s, p) => { const v = Fold.side(p, a, b); return Math.abs(v) > Math.abs(s) ? v : s; }, 0));
    E.push({ a: Fold.mix(a, b, e.a), b: Fold.mix(a, b, e.b), A, B, sA: sd(A), sB: sd(B) });
  }));
  E.forEach((x, i) => E.forEach((y, j) => {
    if (j === i) return;
    if (Math.abs(Fold.side(y.a, x.a, x.b)) > 1e-4 || Math.abs(Fold.side(y.b, x.a, x.b)) > 1e-4) return;
    const L = len(sub(x.b, x.a)), d = sub(x.b, x.a), pr = p => dot([...sub(p, x.a), 0, 0], [...d, 0, 0]) / L, k = Math.sign(d[0] * (y.b[0] - y.a[0]) + d[1] * (y.b[1] - y.a[1])) || 1;
    if (Math.min(L, Math.max(pr(y.a), pr(y.b))) - Math.max(0, Math.min(pr(y.a), pr(y.b))) < 1e-3) return;
    const ys = f => k * (f === y.A ? y.sA : y.sB), xf = x.sA === x.sB, yf = y.sA === y.sB, at = Fold.mix(x.a, x.b, 0.5).slice(0, 2).map(v => +v.toFixed(2)).join();
    if (xf && !yf) { const g = ys(y.A) === x.sA ? y.A : y.B; if (g.l > Math.min(x.A.l, x.B.l) && g.l < Math.max(x.A.l, x.B.l)) bad.push('平面被夹在折边里 ' + at); }
    if (!xf && !yf && j > i) { const s = ys(y.A) === x.sA ? [y.A, y.B] : [y.B, y.A]; if (Math.sign(x.A.l - s[0].l) * Math.sign(x.B.l - s[1].l) < 0) bad.push('两张平面交叉 ' + at); }
    if (xf && yf && j > i && ys(y.A) === x.sA) { const [a, b] = [x.A.l, x.B.l].sort((p, q) => p - q), [c, e] = [y.A.l, y.B.l].sort((p, q) => p - q); if ((a < c && c < b && b < e) || (c < a && a < e && e < b)) bad.push('两条折边互相咬住 ' + at); }
  }));
  return [...new Set(bad)];
}
let fail = 0;
for (const def of models) {
  if (only && def.id !== only) continue;
  const m = Fold.compile(def), errs = [];
  m.steps.forEach((s, no) => {
    if (s.flat) stacked(s.facets).forEach(e => errs.push(`${no + 1} ${s.title}: ${e}`));
    if (!s.ops.length) return;
    /* 文字说了对齐到哪里，起始图上就必须真有角、边或折痕可以对 */
    const cue = Fold.cues(s, m.steps[no - 1]);
    if (s.flat && s.ops.every(o => o.kind === 'fold' && !o.crease) && /对齐|碰到|折到.*(中心|折痕|中线)|落在/.test(s.text) && cue.marks.some(k => !k.on)) errs.push(`${no + 1} ${s.title}: 文字说要对齐，图上却没有可以对的点或线`);
    /* 没写只动几层的翻折，折边正好压在折痕上的纸也要一起动（part 表示它们本来就是分开的两片） */
    s.do.forEach((o, k) => { if (o.type === 'fold' && !o.n && !o.tag && !o.part) { const op = s.ops[k], sg = Math.sign(Fold.side(o.at, ...o.line)); s.facets.forEach((f, i) => { const here = g => g.p0.every(p => Fold.side(p, ...o.line) * sg > -1e-5); if (o.crease && !f.ops.includes(op) && here(f)) errs.push(`${no + 1} ${s.title}: 压折痕时小面 ${i} 没跟着动`); else if (!f.ops.includes(op) && here(f) && s.facets.some(g => { if (!g.ops.includes(op) || !here(g)) return false; const e = Fold.sharedEdge(f, g); return e && [f.p0[e.i], f.p0[(e.i + 1) % f.p0.length]].every(p => Math.abs(Fold.side(p, ...o.line)) < 1e-4); })) errs.push(`${no + 1} ${s.title}: 小面 ${i} 没跟着动`); }); } });
    let worst = 0, when = [], who;
    for (let n = 0; n <= 40; n++) {
      const P = s.pose(n / 40).map(shrink); let w = 0;
      for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) if (P[i] && P[j]) { const h = hit(P[i], P[j]); if (h > 0.0125) { if (h > worst) { worst = h; who = [i, j]; } w = Math.max(w, h); } }
      if (w) when.push(n / 40);
    }
    if (worst) errs.push(`${no + 1} ${s.title}: 途中纸面穿过，进度 ${when[0]}~${when.at(-1)}（${when.length} 个时刻），最深 ${(worst * 100).toFixed(2)}%，小面 ${who}`);
  });
  console.log(errs.length ? '✗' : '✓', def.name); errs.forEach(e => console.log('    ', e)); if (errs.length) fail++;
}
console.log(fail ? `${fail} 个作品有问题` : '全部通过'); process.exit(fail ? 1 : 0);
