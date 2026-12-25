// 开发用：模拟照着折。把每一步的开始图、折好图和说明文字并排放，方便逐句核对。用法：node scripts/walk.cjs crane boat
const path = require('path'), fs = require('fs'), { pathToFileURL } = require('url');
const { chromium } = require('playwright-core');
const root = path.join(__dirname, '..'), out = path.join(root, 'tests/output');
fs.mkdirSync(out, { recursive: true });
(async () => {
  const b = await chromium.launch({ channel: 'msedge' });
  const p = await b.newPage({ viewport: { width: 1290, height: 600 } });
  await p.goto(pathToFileURL(path.join(root, 'index.html')).href);
  await p.evaluate(ids => {
    const o = { w: 480, h: 360 };
    document.body.innerHTML = '<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px;padding:6px;font:12px/1.4 sans-serif">' + ids.map(id => { const m = Fold.compile(PaperModels.find(x => x.id === id)); return m.steps.map((s, i) => `<div style="background:#fff"><img src="${Viewer.snapshot(m, i, 0, { ...o, cues: true })}" width="208" style="background:#dfeaff"><img src="${Viewer.snapshot(m, i, 1, o)}" width="208" style="background:#dff5e8"><br><b>${m.name} ${i + 1} ${s.title}</b> ${s.text}<br>${(Fold.cues(s,m.steps[i-1]).marks||[]).map(k=>k.from+(k.on?'→':'≈')+k.to).join(' ')} ✔${s.check}${s.tip ? '<br>※' + s.tip : ''}</div>`).join(''); }).join('') + '</div>';
  }, process.argv.slice(2));
  await p.screenshot({ path: path.join(out, `walk-${process.argv[2]}.png`), fullPage: true });
  await b.close();
})();
