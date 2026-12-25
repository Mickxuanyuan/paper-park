/* 用折纸数学独立验证：把作品摊开成折痕图，检查每个内部交点
   前川定理：山折数和谷折数相差 2；川崎定理：相间的角加起来各是 180° */
const Fold = require('../src/core/fold.js'), models = require('../src/data/models.js');
let bad = 0;
for (const def of models) {
  const { lines, sheet } = Fold.pattern(Fold.compile(def)), errs = [], pts = [];
  lines.forEach(l => [l.a, l.b].forEach(p => { if (!pts.some(q => Fold.near(p, q, 1e-4))) pts.push(p); }));
  let n = 0;
  for (const p of pts) {
    if (!sheet.every((a, i) => Math.abs(Fold.side(p, a, sheet[(i + 1) % sheet.length])) > 1e-4)) continue;
    const rays = []; n++;
    for (const l of lines) {
      const L = Fold.len(Fold.sub(l.b, l.a)); if (L < 1e-4 || Math.abs(Fold.side(p, l.a, l.b)) > 1e-4) continue;
      const t = ((p[0] - l.a[0]) * (l.b[0] - l.a[0]) + (p[1] - l.a[1]) * (l.b[1] - l.a[1])) / L; if (t < -1e-4 || t > L + 1e-4) continue;
      const dir = Math.atan2(l.b[1] - l.a[1], l.b[0] - l.a[0]);
      const add = a => { a = (a + 4 * Math.PI) % (2 * Math.PI); if (!rays.some(r => Math.abs(r.a - a) < 1e-3 || Math.abs(Math.abs(r.a - a) - 2 * Math.PI) < 1e-3)) rays.push({ a, d: l.dir }); };
      if (t < L - 1e-4) add(dir); if (t > 1e-4) add(dir + Math.PI);
    }
    rays.sort((a, b) => a.a - b.a);
    const at = p.map(v => v.toFixed(3)).join(), mv = rays.reduce((s, r) => s + (r.d === 'v' ? 1 : -1), 0);
    if (Math.abs(mv) !== 2) errs.push(`前川定理不成立 (${at}) 山谷差 ${mv}，共 ${rays.length} 条`);
    const alt = rays.reduce((s, r, i) => s + (i % 2 ? -1 : 1) * (((rays[(i + 1) % rays.length].a - r.a) + 2 * Math.PI) % (2 * Math.PI)), 0);
    if (Math.abs(alt) > 1e-3) errs.push(`川崎定理不成立 (${at}) 差 ${alt.toFixed(3)}`);
  }
  console.log(errs.length ? '✗' : '✓', def.name, `折痕 ${lines.length} 段，内部交点 ${n} 个`); errs.forEach(e => console.log('    ', e)); if (errs.length) bad++;
}
console.log(bad ? `${bad} 个作品有问题` : '全部通过'); process.exit(bad ? 1 : 0);
