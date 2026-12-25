// 页面流程测试：用本机的 Microsoft Edge 直接打开 index.html
const path = require('path'), assert = require('assert'), { pathToFileURL } = require('url');
const { chromium } = require('playwright-core');
const url = pathToFileURL(path.join(__dirname, '..', 'index.html')).href;
const tests = {
  async '列表、筛选、搜索、收藏'(p) {
    await p.goto(url);
    assert.equal(await p.locator('.card').count(), 22);
    await p.waitForSelector('.card img.ready');
    await p.click('[data-cat="交通"]'); assert.equal(await p.locator('.card').count(), 3);
    await p.click('[data-level="4"]'); assert.equal(await p.locator('.card').count(), 1);
    await p.click('#clear'); await p.fill('#search input', '鹤'); assert.equal(await p.locator('.card').count(), 1);
    await p.click('.card .heart'); await p.fill('#search input', '');
    await p.reload(); await p.click('[data-tab=liked]'); assert.equal(await p.locator('.card .name').innerText(), '千纸鹤');
    await p.fill('#search input', '没有这个'); assert.ok(await p.locator('.empty').isVisible());
  },
  async '每个作品的每一步都能播放到底'(p) {
    await p.goto(url);
    const bad = await p.evaluate(() => {
      const out = [], stage = new Viewer.Stage(document.createElement('canvas'), { interactive: false, ratio: 1 });
      stage.resize(320, 240);
      for (const def of PaperModels) {
        const m = Fold.compile(def); stage.setPaper(m.color, m.colorUp);
        m.steps.forEach((s, i) => {
          stage.setStep(s, m.steps[i - 1]); stage.look();
          for (const t of [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1]) {
            stage.setTime(t); stage.render();
            stage.scene.updateMatrixWorld();
            const pos = stage.geo.attributes.position, v = new THREE.Vector3(); let off = 0;
            for (let k = 0; k < pos.count; k++) { v.fromBufferAttribute(pos, k).applyMatrix4(stage.model.matrixWorld).project(stage.camera); off = Math.max(off, Math.abs(v.x), Math.abs(v.y)); }
            if (!(off <= 1.001)) out.push(`${m.name} 第 ${i + 1} 步 进度 ${t} 超出画面 ${off.toFixed(2)}`);
          }
        });
      }
      return out;
    });
    assert.deepEqual(bad, []);
  },
  async '教程：自动播放、拖动进度、旋转、翻步、完成'(p) {
    await p.goto(url); await p.click('.card[data-id=tulip] .open');
    await p.waitForFunction(() => app.state.time > 0.2); await p.waitForFunction(() => app.state.time === 1);
    const shot = () => p.locator('.scene canvas').screenshot();
    const before = await shot(), box = await p.locator('.scene canvas').boundingBox();
    await p.mouse.move(box.x + 200, box.y + 150); await p.mouse.down(); await p.mouse.move(box.x + 400, box.y + 200, { steps: 6 }); await p.mouse.up(); await p.waitForTimeout(400);
    assert.ok(!before.equals(await shot()), '拖动后画面没有变化');
    await p.click('[data-view=back]'); await p.waitForTimeout(900); assert.ok(await p.locator('[data-view=back].on').count());
    await p.locator('#seek').fill('500'); assert.equal(await p.evaluate(() => app.state.time), 0.5);
    await p.click('#next'); assert.equal(await p.locator('#stepTitle').innerText(), '右边花瓣'); assert.match(p.url(), /#tulip\/2$/);
    await p.click('#prev'); await p.click('#rail button:nth-child(3)'); await p.click('#next');
    assert.match(await p.locator('#cheer').innerText(), /郁金香折好啦[\s\S]*10 经验/);
    await p.click('#home2'); await p.waitForSelector('#rank:has-text("10/30")');
    await p.click('[data-tab=done]'); assert.equal(await p.locator('.card').count(), 1);
  },
  async '链接直达、续折、课堂'(p) {
    await p.goto(url + '#crane/7'); assert.equal(await p.locator('#stepTitle').innerText(), '掀起前面的尖角');
    assert.ok(await p.locator('#rail button').count() === 17);
    await p.keyboard.press('Escape'); await p.waitForSelector('#resume:has-text("千纸鹤 · 第 7 步")');
    await p.click('#resume'); assert.match(await p.locator('#count2').innerText(), /第 7 步/); await p.click('#quit');
    await p.click('[data-tab=learn]'); assert.equal(await p.locator('.lesson').count(), 8);
    await p.locator('.lesson').nth(7).click(); assert.equal(await p.locator('#stepTitle').innerText(), '翻出脖子和尾巴');
  },
  async '手机布局不横向溢出，按钮够大'(p) {
    await p.setViewportSize({ width: 360, height: 740 });
    for (const hash of ['', '#boat/7', '#cup/3', '#crane/17']) {
      await p.goto('about:blank'); await p.goto(url + hash); await p.waitForTimeout(500);
      const wide = await p.evaluate(() => { const d = document.querySelector('dialog[open]') || document.documentElement; return d.scrollWidth - d.clientWidth; });
      assert.ok(wide <= 0, `${hash || '首页'} 横向溢出 ${wide}px`);
    }
    const small = await p.evaluate(() => [...document.querySelectorAll('dialog button')].filter(b => b.offsetParent && b.getBoundingClientRect().height < 43).map(b => b.id || b.textContent));
    assert.deepEqual(small, []);
    const [a, b] = await p.evaluate(() => [document.querySelector('.scene').getBoundingClientRect().top, document.querySelector('#next').getBoundingClientRect().bottom]);
    assert.ok(a > 0 && b <= 740, '演示和“下一步”应该同时在屏幕里');
  }
};
(async () => {
  const browser = await chromium.launch({ channel: 'msedge' });
  const results = await Promise.all(Object.entries(tests).map(async ([name, run]) => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } }), p = await ctx.newPage(), errors = [];
    p.setDefaultTimeout(20000);
    p.on('pageerror', e => errors.push(e.message)); p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    try { await run(p); assert.deepEqual(errors, [], '页面报错'); console.log('✓', name); return true; } catch (e) { console.log('✗', name, '\n   ', e.message.slice(0, 1500)); return false; } finally { await ctx.close(); }
  }));
  await browser.close();
  process.exit(results.every(Boolean) ? 0 : 1);
})();
