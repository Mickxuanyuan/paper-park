// 逐个作品、逐步检查：纸不能拉长、不能撕开、不能穿过别的纸层，面积不变，前后两步要接得上
const Fold = require('../src/core/fold.js'), models = require('../src/data/models.js');
const only = process.argv[2], T = Fold.THICK;
let bad = 0;
for (const def of models) {
  if (only && def.id !== only) continue;
  const errs = [], t0 = Date.now();
  let worst = 0, gapMid = 0, model;
  try { model = Fold.compile(def); } catch (e) { console.log('✗', e.message); if (only) console.log(e.stack); bad++; continue; }
  const area = ps => Math.abs(ps.reduce((s, p, i) => { const q = ps[(i + 1) % ps.length]; return s + p[0] * q[1] - p[1] * q[0]; }, 0) / 2);
  const total = area(def.sheet);
  let prev = null;
  model.steps.forEach((s, no) => {
    const at = `第 ${no + 1} 步「${s.title}」`, S = s.facets, say = x => errs.push(`${at} ${x}`);
    if (!s.title || !s.text || !s.check) say('缺少说明');
    if (Math.abs(S.reduce((a, f) => a + area(f.uv), 0) - total) > 1e-6) say('纸的面积变了');
    if (s.do && !S.some(f => f.ops.length)) say('没有任何纸动');
    const max = Math.max(...S.map(f => Math.max(...[...f.uv.keys()].flatMap(i => f.uv.map((q, j) => Math.abs(Fold.len(Fold.sub(f.p[i], f.p[j])) - Fold.len(Fold.sub(q, f.uv[i]))))))));
    if (max > 1e-5) say(`折好后纸被拉长 ${max.toFixed(5)}`);
    if (s.flat) { const c = Fold.conflicts(S); if (c.length) say(`层次穿插 ${c.length} 处 ${JSON.stringify(c.slice(0, 3))}`); }
    // 相邻小面的共用边，在起点、终点和途中都要连着
    const pairs = [];
    S.forEach((A, i) => S.forEach((B, j) => { if (j > i) { const e = Fold.sharedEdge(A, B); if (e) pairs.push([i, j]); } }));
    const layers = Math.max(...S.map(f => Math.max(f.d, f.d0))) + 2;
    for (const t of [0, 0.15, 0.35, 0.5, 0.65, 0.85, 1]) {
      const P = s.pose(t);
      if (P.some(ps => ps.some(p => p.some(v => !Number.isFinite(v))))) { say(`进度 ${t} 出现无效坐标`); break; }
      let g = 0, st = 0;
      for (const [i, j] of pairs) S[i].uv.forEach((u, a) => S[j].uv.forEach((w, b) => { if (Fold.near(u, w)) g = Math.max(g, Fold.len(Fold.sub(P[i][a], P[j][b]))); }));
      P.forEach((ps, k) => ps.forEach((p, i) => ps.forEach((q, j) => { if (j > i) st = Math.max(st, Math.abs(Fold.len(Fold.sub(p, q)) - Fold.len(Fold.sub(S[k].uv[i], S[k].uv[j])))); })));
      const allow = layers * 2.2 * T;
      if (g > allow) say(`进度 ${t} 纸面裂开 ${g.toFixed(3)}（允许 ${allow.toFixed(3)}）`);
      if (st > 0.1) // 内翻折时真纸会弯一下，这里允许少量形变
        say(`进度 ${t} 纸被拉长 ${st.toFixed(3)}`);
      worst = Math.max(worst, st); gapMid = Math.max(gapMid, g);
    }
    // 上一步的终点就是这一步的起点
    if (prev) { const box = ps => [0, 1, 2].flatMap(k => [Math.min(...ps.flat().map(p => p[k])), Math.max(...ps.flat().map(p => p[k]))]), a = box(prev), b = box(s.pose(0)); if (a.some((v, i) => Math.abs(v - b[i]) > 1e-6)) say('和上一步接不上'); }
    prev = s.pose(1);
    const c = Fold.cues(s);
    if (s.do && !c.flip && !c.arrows.length) say('没有箭头');
    if (s.ops.some(o => o.kind === 'fold') && !c.lines.length) say('没有折痕线');
  });
  if (errs.length) bad++;
  console.log(errs.length ? '✗' : '✓', def.name.padEnd(7, '　'), `${model.steps.length} 步`, `小面 ${model.steps.at(-1).facets.length}`, `途中最大形变 ${(worst * 50).toFixed(1)}%`, `${Date.now() - t0}ms`);
  errs.slice(0, 12).forEach(e => console.log('    ', e));
}
console.log(bad ? `${bad} 个作品有问题` : '全部通过');
process.exit(bad ? 1 : 0);
