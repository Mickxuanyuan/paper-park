// 开发用：把一个或几个作品的每一步画成一张总览图，方便用眼睛检查。
// 用法：node scripts/sheets.cjs crane boat    （不写名字则画全部作品的成品）
const path = require('path'), fs = require('fs'), { pathToFileURL } = require('url');
const { chromium } = require('playwright-core');
const root = path.join(__dirname, '..'), out = path.join(root, 'tests/output');
fs.mkdirSync(out, { recursive: true });
(async () => {
  const b = await chromium.launch({ channel: 'msedge' });
  const p = await b.newPage({ viewport: { width: 1240, height: 900 } });
  p.on('pageerror', e => console.log('页面错误：', e.message));
  await p.goto(pathToFileURL(path.join(root, 'index.html')).href);
  const ids = process.argv.slice(2);
  for (const id of ids.length ? ids : ['all']) {
    await p.evaluate(id => {
      const o = { w: 300, h: 225 }, box = (src, t) => `<div style="width:300px;font:12px sans-serif"><img src="${src}" style="background:#dfeaff;display:block">${t}</div>`;
      const html = id === 'all'
        ? PaperModels.map(m => box(Viewer.snapshot(Fold.compile(m), m.steps.length - 1, 1, o), m.name)).join('')
        : (m => m.steps.map((s, i) => box(Viewer.snapshot(m, i, 0, { ...o, cues: true }), `${i + 1} 开始 ${s.title}`) + (s.ops.length ? box(Viewer.snapshot(m, i, 0.5, o), '一半') : '')).join('') + box(Viewer.snapshot(m, m.steps.length - 1, 1, o), '完成'))(Fold.compile(PaperModels.find(m => m.id === id)));
      document.body.innerHTML = `<div style="display:flex;flex-wrap:wrap;gap:6px;padding:6px">${html}</div>`;
    }, id);
    await p.screenshot({ path: path.join(out, `sheet-${id}.png`), fullPage: true });
    await p.reload();
  }
  await b.close();
})();
