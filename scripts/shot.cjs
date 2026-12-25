// 开发用：截首页和几个教程页面，输出到 tests/output/
const path = require('path'), fs = require('fs'), { pathToFileURL } = require('url');
const { chromium } = require('playwright-core');
const root = path.join(__dirname, '..'), out = path.join(root, 'tests/output'), url = pathToFileURL(path.join(root, 'index.html')).href;
fs.mkdirSync(out, { recursive: true });
(async () => {
  const b = await chromium.launch({ channel: 'msedge' });
  const shoot = async (name, size, hash, act) => {
    const p = await b.newPage({ viewport: size });
    p.on('pageerror', e => console.log(name, '页面错误：', e.message));
    p.on('console', m => { if (m.type() === 'error') console.log(name, m.text().slice(0, 200)); });
    await p.goto(url + hash); await p.waitForTimeout(1200);
    if (act) await act(p);
    await p.screenshot({ path: path.join(out, name + '.png') }); await p.close();
  };
  const pc = { width: 1280, height: 900 }, phone = { width: 390, height: 844 };
  await Promise.all([
    shoot('home', { width: 1280, height: 2000 }, '', p => p.waitForTimeout(2500)),
    shoot('learn', { width: 1280, height: 1650 }, '', async p => { await p.click('[data-tab=learn]'); await p.waitForTimeout(1500); }),
    shoot('step-crane', pc, '#crane/7'),
    shoot('step-dart', pc, '#boat/12'),
    shoot('crane-end', pc, '#crane/17', async p => { await p.evaluate(() => { app.set(1); const d = document.querySelector('#mapBox'); d.open = true; d.scrollIntoView(); }); await p.waitForTimeout(500); }),
    shoot('phone', phone, '#windmill/5', async p => { await p.evaluate(() => app.set(0.5)); await p.waitForTimeout(500); }),
    shoot('phone-heart', phone, '#windmill/4'),
    shoot('phone-home', phone, '', p => p.waitForTimeout(1200))
  ]);
  await b.close();
})();
