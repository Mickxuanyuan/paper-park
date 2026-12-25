/* 页面逻辑：作品列表、筛选、存档和分步教程 */
(function () {
'use strict';
const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)];
const models = window.PaperModels, LEVELS = ['', '启蒙', '入门', '进阶', '挑战', '大师'];
const CATS = [['全部', 'apps'], ['动物', 'pets'], ['植物', 'kid_star'], ['交通', 'train'], ['玩具', 'toys'], ['生活', 'category'], ['节日', 'celebration']];
const RANKS = ['折纸新芽', '小小折纸手', '折纸能手', '折纸达人', '折纸大师'];
const stars = n => `<i aria-hidden="true">${'★'.repeat(n)}</i>`;
const byId = id => models.find(m => m.id === id);
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- 存档：只放在当前浏览器 ---------- */
const KEY = 'paper-park:v1';
let save = { liked: [], done: {}, at: {} };
try { const s = JSON.parse(localStorage.getItem(KEY)); if (s) save = { liked: s.liked || [], done: s.done || {}, at: s.at || {}, last: s.last }; } catch (e) { /* 存档损坏或被禁用时从头开始 */ }
const store = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) { /* 隐私模式下不保存 */ } };
const xp = () => models.reduce((s, m) => s + (save.done[m.id] ? m.level * 10 : 0), 0);
const rank = () => { const total = models.reduce((s, m) => s + m.level * 10, 0), steps = [0, 30, 100, 200, total]; let i = 0; while (i < 4 && xp() >= steps[i + 1]) i++; return { i, now: xp(), next: steps[i + 1] }; };

/* ---------- 图片：需要时才编译和绘制 ---------- */
const compiled = {}, pics = {};
const build = m => compiled[m.id] || (compiled[m.id] = Fold.compile(m));
function pic(m, no, t, o = {}) {
  const k = [m.id, no, t, JSON.stringify(o)].join();
  return pics[k] || (pics[k] = Viewer.snapshot(build(m), no, t, o));
}
const queue = [];
let busy = false;
function pump() {
  if (busy) return; busy = true;
  requestAnimationFrame(() => {
    busy = false; const j = queue.shift(); if (!j) return;
    if (j.img.isConnected) { try { j.img.src = j.make(); j.img.classList.add('ready'); } catch (e) { fail(e); queue.length = 0; } }
    if (queue.length) pump();
  });
}
const seen = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { seen.unobserve(e.target); queue.push({ img: e.target, make: e.target.make }); pump(); } }), { rootMargin: '300px' });
function lazy(img, make) { img.make = make; seen.observe(img); }
let failed = false;
function fail(e) {
  console.error(e); if (failed) return; failed = true;
  const n = $('#notice'); n.hidden = false; n.textContent = '这台设备的浏览器没能打开 3D 画面。请更新浏览器，或在设置里开启“硬件加速”后再试。';
}

/* ---------- 首页 ---------- */
let tab = 'explore', cat = '全部', level = 0, word = '';
const TABS = [['explore', '探索', 'explore'], ['liked', '收藏', 'favorite'], ['done', '已完成', 'emoji_events'], ['learn', '折法课堂', 'psychology']];
/* 折法课堂：每种基本折法配一个作品里的真实步骤。最后一项是缩略图取动作的哪一刻 */
const LESSONS = [
  ['朝前折', '蓝色虚线。纸朝着自己这面折过来，也叫谷折。', 'tulip', 1, 0],
  ['往后折', '红色点划线。纸往背后折过去，也叫山折。', 'whale', 3, 0],
  ['折一下再打开', '两头都有箭头。压出折痕就打开，留着给后面对齐用。', 'dart', 0, 0],
  ['翻面', '把整个折纸翻过来，像翻书一样，左右交换。', 'kitty', 3, 0],
  ['塞进口袋', '折过来的角不盖在外面，而是藏进两层纸中间。', 'cup', 4, 0.6],
  ['撑开压平', '手指伸进口袋撑开，再把立起来的部分压平。', 'house', 3, 0.5],
  ['花瓣折', '尖角往上掀，两边跟着往中间收，像花瓣张开。', 'crane', 6, 0.5],
  ['内翻折', '尖角从两层纸中间往里推，换一个方向伸出来。', 'crane', 14, 0]
];
/* 国际通用的折纸图解符号（吉泽章与兰德列特整理），各国的折纸书都看得懂 */
const line = (c, d) => `<path d="M3 20h90" stroke="${c}" stroke-width="4" stroke-dasharray="${d}"/>`, B = '#2563eb', R = '#dc2f4b', P = '#724e98';
const SYMBOLS = [
  ['谷折线', '朝自己这面折', line(B, '11 6')],
  ['山折线', '往背后折', line(R, '15 5 3 5 3 5')],
  ['谷折箭头', '实心。尾巴是手捏的地方，尖头是要去的地方', `<path d="M8 32Q44-6 78 20" stroke="${B}" stroke-width="4"/><path d="m88 30-16-5 9-11z" fill="${B}"/>`],
  ['山折箭头', '空心、只有半边。纸要绕到背后去', `<path d="M8 32Q44-6 80 22" stroke="${R}" stroke-width="4"/><path d="m88 30-17-4 10-12z" fill="#fff" stroke="${R}" stroke-width="3"/>`],
  ['折一下再打开', '实心头是折过去，空心头是打开回来', `<path d="M16 26Q48-2 80 24" stroke="${B}" stroke-width="4"/><path d="m90 32-16-4 9-12z" fill="${B}"/><path d="m6 32 7-16 9 12z" fill="#fff" stroke="${B}" stroke-width="3"/>`],
  ['翻面', '箭头绕一个圈：整个翻过来', `<path d="M90 26H48a11 11 0 1 1 11-11q0 11-20 11H18" stroke="${P}" stroke-width="4"/><path d="m4 26 15-8v16z" fill="${P}"/>`],
  ['对齐标记', '把实心圆的点，对准空心圆的点', `<circle cx="24" cy="20" r="14" fill="#1d3f9e"/><text x="24" y="26" fill="#fff">A</text><path d="M44 20h12" stroke="${B}" stroke-width="3"/><circle cx="74" cy="20" r="13" fill="#fff" stroke="#1d3f9e" stroke-width="3"/><text x="74" y="26" fill="#1d3f9e">B</text>`],
  ['旧折痕', '很淡的细线。之前压好的，用来对齐', '<path d="M8 4h80v32H8z" fill="#fff" stroke="#8a7a72" stroke-width="2"/><path d="M48 4v32" stroke="#c9bdb6" stroke-width="2"/>']
];
const HABITS = [
  ['纸', '用 15 厘米见方、一面有颜色的折纸专用纸。太厚的卡纸折几层就压不平。'],
  ['桌面', '在平整的硬桌面上折，不要拿在空中折。'],
  ['先对齐，再压', '角和边先对准、按住不动，再从中间往两头压。第一道折痕最重要，歪一点，后面会越来越歪。'],
  ['压实', '用指甲或尺子把折痕刮一遍，折痕越利落，后面越好折。'],
  ['往前看一步', '折之前先看一眼“折好后的样子”，知道要变成什么，手就不会慌。'],
  ['卡住了', '退回上一步，转一转 3D 模型，比一比手里的纸有几层、开口朝哪边。']
];
/* 按常用纸的大小算出成品尺寸 */
function size(m) {
  const k = m.paper ? 14.85 : m.sheet[0][0] ? 7.5 : 15 * Math.SQRT1_2, s = build(m).steps, ps = s[s.length - 1].pose(1).flat();
  const [a, b] = [0, 1, 2].map(i => (Math.max(...ps.map(p => p[i])) - Math.min(...ps.map(p => p[i]))) * k).sort((x, y) => y - x);
  return `${m.paper ? 'A4 纸' : '15 厘米的正方形纸'}，折好约 ${Math.round(a)}×${Math.round(b)} 厘米`;
}
/* 折痕图：把折好的作品整个摊平，看到每一道山折和谷折 */
function creaseMap(m) {
  const { sheet, lines } = Fold.pattern(build(m)), xy = p => `${(p[0] * 100).toFixed(1)} ${(-p[1] * 100).toFixed(1)}`;
  const path = d => lines.filter(l => l.dir === d).map(l => `M${xy(l.a)}L${xy(l.b)}`).join('');
  return `<svg class="map" viewBox="-106 -106 212 212" role="img" aria-label="${m.name}的折痕图"><path d="M${sheet.map(xy).join('L')}Z" fill="#fff" stroke="#5b4a42" stroke-width="1.6"/><path d="${path('v')}" stroke="${B}" stroke-width="1.5" stroke-dasharray="5 2.5"/><path d="${path('m')}" stroke="${R}" stroke-width="1.5" stroke-dasharray="7 2 1.4 2 1.4 2"/></svg>`;
}
/* 对齐标记配的一句话 */
function aim(s) {
  const k = s.cue.marks; if (!k.length) return '';
  return '看图上的字母：' + k.map(m => m.on === 'point' ? `${m.from} 对准 ${m.to}` : m.on ? `${m.from} 落在线上的 ${m.to}` : `${m.from} 大约到 ${m.to}`).join('，') + '。';
}
const lesson = name => LESSONS.find(l => l[0] === name);
function skills(s) {
  const out = new Set();
  s.ops.forEach((o, i) => {
    const d = s.do[i];
    if (o.kind === 'flip') out.add('翻面');
    else if (o.kind === 'reverse') out.add('内翻折');
    else if (o.kind === 'morph' && d.solid) return; /* 拉开成形，不属于基本折法 */
    else if (o.kind === 'morph') out.add(o.frames && d.to.length === 3 ? '花瓣折' : '撑开压平');
    else if (o.crease) out.add('折一下再打开');
    else { out.add(o.dir === 'm' ? '往后折' : '朝前折'); if (d.tuck) out.add('塞进口袋'); }
  });
  return [...out];
}

function home() {
  $('nav').innerHTML = TABS.map(([k, n, i]) => `<button data-tab="${k}" class="${tab === k ? 'on' : ''}" ${tab === k ? 'aria-current="page"' : ''}>${icon(i)}${n}</button>`).join('');
  $('#home').hidden = tab !== 'explore' || !!word;
  $('#learnPage').hidden = tab !== 'learn'; $('#catalog').hidden = tab === 'learn';
  if (tab === 'explore') hub();
  banner(); if (tab === 'learn') lessons(); else catalog();
}
function hub() {
  const r = rank(), next = models.find(m => !save.done[m.id]), last = save.last && byId(save.last), going = last && !save.done[last.id] && save.at[last.id];
  $('#hub').innerHTML = `
  <button id="rank"><span class="bubble">${icon('workspace_premium')}</span><span class="hubText"><b>Lv.${r.i + 1} ${RANKS[r.i]}</b><em>${r.next ? `${r.now}/${r.next} XP` : '满级'}</em><span class="meter"><span style="width:${r.next ? r.now / r.next * 100 : 100}%"></span></span><small>${r.next ? `再得 ${r.next - r.now} 经验升级` : '所有作品都折完啦'}</small></span></button>
  <button id="resume"><span class="bubble">${icon('replay')}</span><span class="hubText"><b>接着折</b><small>${going ? `${last.name} · 第 ${save.at[last.id] + 1} 步` : '还没有折到一半的作品'}</small></span></button>
  <button id="quest"><span class="bubble">${icon('flag')}</span><span class="hubText"><b>折纸闯关</b><small>${next ? `下一关：${next.name}` : '全部通关！'}</small></span></button>
  <button id="learn"><span class="bubble">${icon('psychology')}</span><span class="hubText"><b>折法课堂</b><small>8 种基本折法，先看懂再动手</small></span></button>`;
  $('#resume').disabled = !going;
  $('#rank').onclick = () => go('done'); $('#learn').onclick = () => go('learn');
  $('#resume').onclick = () => open(last.id); $('#quest').onclick = () => next ? open(next.id) : go('done');
  const day = new Date(), pick = models[Math.floor(Date.UTC(day.getFullYear(), day.getMonth(), day.getDate()) / 864e5) % models.length];
  if ($('#pick').dataset.id !== pick.id) {
    $('#pick').dataset.id = pick.id;
    $('#pick').innerHTML = `<img alt="${pick.name}折好后的样子" width="960" height="540"><span class="pickInfo"><span class="tag">今日主打</span><b>${pick.name}</b><em>${pick.steps.length} 步 · 约 ${pick.minutes} 分钟</em></span>`;
    lazy($('#pick img'), () => pic(pick, pick.steps.length - 1, 1, { w: 960, h: 540 }));
    $('#pick').onclick = () => open(pick.id);
  }
}
function banner() {
  const b = $('#banner'), n = Object.keys(save.done).filter(byId).length; b.hidden = tab === 'explore'; if (b.hidden) return;
  const text = {
    liked: ['我的收藏', '点作品右上角的爱心，就会放到这里。', 'favorite'],
    done: ['我折好的作品', n ? `已经折好 ${n} 个，还有 ${models.length - n} 个等着你。` : '折完一个作品，它就会出现在这里。', 'emoji_events'],
    learn: ['折法课堂', '先认识折痕和箭头，再难的作品也只是把它们连起来。点一张卡片就能看 3D 演示。', 'psychology']
  }[tab];
  b.className = 'banner' + (tab === 'done' ? ' trophy' : ''); b.innerHTML = `<span class="bubble">${icon(text[2])}</span><div><h2>${text[0]}</h2><p>${text[1]}</p></div>`;
}
function lessons() {
  const el = $('#learnPage');
  el.innerHTML = `<h2 class="sub">先认识 8 个符号</h2><p class="lead">线和箭头的画法跟国际通用的折纸图解一致，学会了，外国的折纸书也看得懂。颜色是我们加的，为了更好认。</p><div class="symbols">${SYMBOLS.map(x => `<div><svg viewBox="0 0 96 40" fill="none" aria-hidden="true">${x[2]}</svg><span><b>${x[0]}</b>${x[1]}</span></div>`).join('')}</div>
  <h2 class="sub">再练 8 种基本折法</h2>
  <div class="lessons">${LESSONS.map((l, i) => `<button class="lesson t${i % 6}" data-i="${i}"><img alt="${l[0]}的演示" width="480" height="360"><span><b>${l[0]}</b><small>${l[1]}</small><em>${icon('play_arrow')}看演示（${byId(l[2]).name}第 ${l[3] + 1} 步）</em></span></button>`).join('')}</div>
  <h2 class="sub">折得又准又挺的 6 个习惯</h2><ol class="habits">${HABITS.map(h => `<li><b>${h[0]}</b>${h[1]}</li>`).join('')}</ol>`;
  $$('.lesson', el).forEach(b => { const l = LESSONS[b.dataset.i]; lazy($('img', b), () => pic(byId(l[2]), l[3], l[4], { cues: true })); b.onclick = () => open(l[2], l[3]); });
}
function catalog() {
  const list = models.filter(m => (tab !== 'liked' || save.liked.includes(m.id)) && (tab !== 'done' || save.done[m.id]) && (cat === '全部' || m.cat === cat) && (!level || m.level === level)
    && (!word || (m.name + m.desc + m.cat + LEVELS[m.level]).toLowerCase().includes(word.toLowerCase())));
  $('#title').textContent = word ? `“${word}”的搜索结果` : { explore: '折纸作品', liked: '收藏的作品', done: '折好的作品' }[tab];
  $('#count').textContent = `共 ${list.length} 个`;
  $('#clear').hidden = cat === '全部' && !level && !word;
  $('#level').innerHTML = LEVELS.map((n, i) => `<button data-level="${i}" class="${i === level ? 'on' : ''}" aria-pressed="${i === level}">${i ? `${n} ${stars(i)}` : '全部难度'}</button>`).join('');
  $('#cats').innerHTML = CATS.map(([n, i]) => `<button data-cat="${n}" class="${n === cat ? 'on' : ''}" aria-pressed="${n === cat}">${icon(i)}${n}</button>`).join('');
  const none = tab === 'liked' && !save.liked.length ? '还没有收藏的作品。' : tab === 'done' && !Object.keys(save.done).length ? '还没有折好的作品，先从最简单的郁金香开始吧。' : '没有找到符合条件的作品，换个词或清除筛选试试。';
  $('#grid').innerHTML = list.map((m, i) => `<article class="card t${i % 6}" data-id="${m.id}"><button class="open"><span class="pic"><img alt="${m.name}折好后的样子" width="480" height="360"><em>${m.cat}</em></span><span class="info"><span class="line"><b class="name">${m.name}${save.done[m.id] ? icon('check_circle') : ''}</b><span class="tag d${m.level}">${LEVELS[m.level]} ${stars(m.level)}</span></span><span class="meta">${m.steps.length} 步 · 约 ${m.minutes} 分钟 · ${m.paper || '正方形纸'}</span><span class="foot"><span class="feature">${m.desc}</span><span class="go">${save.at[m.id] && !save.done[m.id] ? `第 ${save.at[m.id] + 1} 步` : '开始折'}${icon('arrow_forward')}</span></span></span></button>${heart(m)}</article>`).join('')
    || `<div class="empty"><p>${none}</p><button class="primary" id="back">看看全部作品</button></div>`;
  $$('.card').forEach(c => { const m = byId(c.dataset.id); lazy($('img', c), () => pic(m, m.steps.length - 1, 1)); $('.open', c).onclick = () => open(m.id); });
  if ($('#back')) $('#back').onclick = () => { reset(); go('explore'); };
}
const reset = () => { cat = '全部'; level = 0; word = ''; $('#search input').value = ''; };
const heart = m => { const on = save.liked.includes(m.id); return `<button class="heart ${on ? 'liked' : ''}" data-heart="${m.id}" aria-pressed="${on}" aria-label="收藏${m.name}">${icon(on ? 'favorite' : 'favorite_line')}</button>`; };
function go(t) { tab = t; home(); scrollTo(0, 0); }
function like(id, btn) {
  const i = save.liked.indexOf(id), inside = !!btn.closest('dialog'); if (i < 0) save.liked.push(id); else save.liked.splice(i, 1); store();
  const box = document.createElement('div');
  $$(`[data-heart="${id}"]`).forEach(x => { box.innerHTML = heart(byId(id)); x.replaceWith(box.firstChild); });
  if (tab === 'liked') catalog();
  const again = $(`${inside ? 'dialog' : '#grid'} [data-heart="${id}"]`); if (again) again.focus();
}
document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
  if (d.tab) go(d.tab); else if (d.cat) { cat = d.cat; catalog(); } else if (d.level) { level = +d.level; catalog(); } else if (d.heart) like(d.heart, b);
});
$('#clear').onclick = () => { reset(); home(); };
$('#search button').innerHTML = icon('search');
$('#search').onsubmit = e => { e.preventDefault(); $('#catalog').scrollIntoView({ behavior: calm ? 'auto' : 'smooth' }); };
$('#search input').oninput = e => { word = e.target.value.trim(); if (tab === 'learn') tab = 'explore'; home(); };
$('#random').innerHTML = icon('casino') + '随机惊喜'; $('#starter').innerHTML = icon('kid_star') + '从郁金香开始';
$('#daily').innerHTML = icon('auto_awesome') + '每天换一个主打作品';
$('#safety').innerHTML = icon('shield_with_heart') + '用到剪刀、图钉时请让大人帮忙。进度只保存在这台设备的浏览器里。';
$('#random').onclick = () => open(models[Math.floor(Math.random() * models.length)].id);
$('#starter').onclick = () => open('tulip');
$('.brand').onclick = e => { e.preventDefault(); go('explore'); };

/* ---------- 分步教程 ---------- */
const dlg = $('#tutorial');
let stage, cur, model, no = 0, time = 0, playing = false, wait = 0, slow = false, raf = 0, lastT = 0, dirty = true, lock = null, shown = '';
const SPEEDS = { fold: 1.7, flip: 1.4, morph: 3.6, reverse: 2.6 };
/* 几个动作先后进行时，总时间也相应变长 */
function duration(s) {
  if (!s.ops.length) return 0.7;
  const parts = new Set(s.ops.map(o => o.win ? o.win[0] : 0)).size;
  return Math.max(...s.ops.map(o => SPEEDS[o.kind] * (o.crease ? 1.5 : 1))) * parts * (slow ? 2.4 : 1);
}
function open(id, at) {
  cur = byId(id); if (!cur) return;
  try { model = build(cur); } catch (e) { fail(e); return; }
  if (!dlg.open) dlg.showModal();
  if (!shell()) return;
  no = Math.min(cur.steps.length - 1, at !== undefined ? at : save.done[id] ? 0 : save.at[id] || 0);
  $('#modelName').textContent = cur.name; $('#modelLevel').className = `tag d${cur.level}`; $('#modelLevel').innerHTML = `${LEVELS[cur.level]} ${stars(cur.level)}`;
  $('#likeBox').innerHTML = heart(cur); $('#paperInfo').textContent = size(cur); $('#mapBox').open = false; $('#map').innerHTML = creaseMap(cur);
  rail(); stage.setPaper(cur.color, cur.colorUp); show(no, true); wake(true);
  cancelAnimationFrame(raf); lastT = 0; raf = requestAnimationFrame(loop);
}
function shell() {
  if (stage) { stage.resize(); return true; }
  dlg.innerHTML = `
  <div class="bar"><button class="close" id="quit" aria-label="返回">${icon('arrow_back')}<span>返回</span></button><div class="barTitle"><h2 id="modelName"></h2><span id="modelLevel"></span><small id="paperInfo"></small></div><div class="barSide"><button class="round" id="printBtn" aria-label="打印图解">${icon('print')}</button><span id="likeBox"></span></div></div>
  <div class="guide">
    <div class="work">
      <div class="stage">
        <div class="scene"><canvas tabindex="0" aria-label="3D 折纸演示。拖动可以旋转，滚轮或双指可以缩放"></canvas>
          <div class="key" id="key"></div><p class="hint" id="hint">按住拖动，可以转着看</p>
          <div class="views" role="group" aria-label="切换视角"><button data-view="front">正面</button><button data-view="side">斜着看</button><button data-view="back">背面</button><span></span><button data-zoom="0.8" aria-label="放大">＋</button><button data-zoom="1.25" aria-label="缩小">－</button></div>
        </div>
        <div class="player"><button id="play" class="round big"></button><input id="seek" type="range" min="0" max="1000" value="0" aria-label="这一步的折叠进度"><button id="slow" aria-pressed="false">慢放</button></div>
      </div>
      <aside class="need">
        <div class="lineUp"><p class="count" id="count2"></p><button id="speak">读给我听</button></div><h3 id="stepTitle" aria-live="polite"></h3><p id="stepText"></p><p id="aim"></p>
        <div class="skills" id="skills"></div>
        <div class="goal"><img id="goalImg" alt="这一步折好后的样子" width="480" height="360"><div><b>${icon('check_circle')}折好后应该是这样</b><p id="stepCheck"></p></div></div>
        <p class="tip" id="tip"></p>
        <details id="mapBox"><summary>整张纸的折痕图</summary><div id="map"></div><p>把折好的作品完全摊平，就能看到这些折痕。蓝色朝自己折，红色往背后折。折纸高手会先看它。</p></details>
      </aside>
    </div>
    <div class="steps" id="rail" role="group" aria-label="全部步骤"></div>
    <section class="move"><button id="prev">${icon('arrow_back')}上一步</button><progress id="bar" aria-label="总进度"></progress><button id="next" class="primary"></button></section>
  </div>
  <div id="cheer" hidden></div>`;
  try { stage = new Viewer.Stage($('canvas', dlg)); } catch (e) { dlg.close(); fail(e); return false; }
  stage.resize();
  stage.onTouch = () => { $('#hint').classList.add('gone'); $$('[data-view]').forEach(b => b.classList.remove('on')); dirty = true; };
  stage.onResize = () => { dirty = true; };
  stage.controls.addEventListener('change', () => { dirty = true; });
  $('#quit').onclick = () => dlg.close();
  $('#prev').onclick = () => show(no - 1); $('#next').onclick = next;
  $('#play').onclick = toggle;
  $('#seek').oninput = e => { playing = false; set(e.target.value / 1000); paint(); };
  $('#slow').onclick = () => { slow = !slow; $('#slow').setAttribute('aria-pressed', slow); $('#slow').classList.toggle('on', slow); };
  $('#speak').onclick = speak; $('#printBtn').onclick = print;
  $$('[data-view]').forEach(b => { b.onclick = () => view(b.dataset.view); });
  $$('[data-zoom]').forEach(b => { b.onclick = () => { stage.zoom(+b.dataset.zoom); dirty = true; }; });
  if (!('speechSynthesis' in window)) $('#speak').hidden = true;
  return true;
}
function view(v, now) {
  const up = model.steps[no].stand[1];
  stage.look(v === 'side' ? null : v === 'front' ? (up ? [0, 6] : [0, 88]) : up ? [180, 6] : [0, -88], now || calm);
  $$('[data-view]').forEach(b => b.classList.toggle('on', b.dataset.view === v)); dirty = true;
}
function rail() {
  $('#rail').innerHTML = model.steps.map((s, i) => `<button data-step="${i}" aria-label="第 ${i + 1} 步：${s.title}"><img alt="" width="160" height="120"><span>${i + 1}</span></button>`).join('');
  $$('#rail button').forEach((b, i) => { const m = cur; b.onclick = () => show(i); lazy($('img', b), () => pic(m, i, 1, { w: 200, h: 150 })); });
}
function show(i, first) {
  if (i < 0 || i >= model.steps.length) return;
  no = i; const s = model.steps[i], last = i === model.steps.length - 1;
  if (window.speechSynthesis) speechSynthesis.cancel();
  stage.setStep(s, model.steps[i - 1]); view('side', first);
  save.at[cur.id] = i; save.last = cur.id; store();
  history.replaceState(null, '', `#${cur.id}/${i + 1}`);
  $('#count2').textContent = `第 ${i + 1} 步 / 共 ${model.steps.length} 步`; $('#stepTitle').textContent = s.title; $('#stepText').textContent = s.text; $('#aim').textContent = aim(s); $('#aim').hidden = !s.cue.marks.length; $('#stepCheck').textContent = s.check;
  $('#tip').hidden = !s.tip; $('#tip').innerHTML = s.tip ? icon('tips_and_updates') + `<span>${s.tip}</span>` : '';
  $('#skills').innerHTML = skills(s).map(k => `<span><b>${k}</b>${lesson(k)[1]}</span>`).join('');
  $('#goalImg').src = pic(cur, i, 1, { w: 560, h: 350 });
  const dirs = new Set(s.cue.lines.map(l => l.dir));
  $('#key').innerHTML = (dirs.has('v') && !s.cue.twin ? '<span class="kv">蓝色虚线：朝前折</span>' : '') + (dirs.has('o') ? '<span class="kv">蓝色虚线：这些地方会一起折</span>' : '') + (dirs.has('r') ? '<span class="kv">蓝色虚线：沿这里往里翻</span>' : '') + (dirs.has('m') ? '<span class="km">红色点划线：往后折</span>' : '') + (s.cue.twin ? '<span class="kv">前后两片沿这条线各折一次</span>' : '') + (s.cue.flip ? `<span class="kf">${icon('replay')}整个翻过来</span>` : '');
  $('#prev').disabled = !i; $('#next').innerHTML = last ? icon('celebration') + '我折好了' : '下一步' + icon('arrow_forward');
  $('#bar').max = model.steps.length; $('#bar').value = i + 1;
  $$('#rail button').forEach((b, k) => {
    b.classList.toggle('on', k === i); b.classList.toggle('past', k < i);
    if (k !== i) { b.removeAttribute('aria-current'); return; }
    b.setAttribute('aria-current', 'step'); const r = $('#rail'); r.scrollTo({ left: b.offsetLeft - r.clientWidth / 2 + b.clientWidth / 2, behavior: first || calm ? 'auto' : 'smooth' });
  });
  $('#cheer').hidden = true; set(0); playing = !calm; wait = s.ops.length ? 1.5 : 0.3; paint();
}
function set(t) { time = t; stage.dimAmount = model.steps[no].ops.length && t < 0.02 ? 1 : 0; stage.setTime(t); dirty = true; }
function toggle() { if (playing) playing = false; else { if (time >= 0.999) set(0); wait = time < 0.01 ? 0.35 : 0; playing = true; } paint(); }
const PAUSE = '<svg class="icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="5" y="4" width="5" height="16" rx="1.6"/><rect x="14" y="4" width="5" height="16" rx="1.6"/></svg>';
function paint() {
  const mode = playing ? 'pause' : time >= 0.999 ? 'again' : 'play', b = $('#play');
  if (shown !== mode) { shown = mode; b.innerHTML = mode === 'pause' ? PAUSE : icon(mode === 'again' ? 'replay' : 'play_arrow'); b.setAttribute('aria-label', { pause: '暂停', again: '再看一遍', play: '播放' }[mode]); }
  $('#seek').value = time * 1000; $('#seek').style.setProperty('--v', time * 100 + '%');
}
function loop(now) {
  if (!dlg.open) return; raf = requestAnimationFrame(loop);
  const dt = Math.min(0.05, lastT ? (now - lastT) / 1000 : 0); lastT = now;
  if (playing) { if (wait > 0) wait -= dt; else { set(Math.min(1, time + dt / duration(model.steps[no]))); if (time >= 1) playing = false; paint(); } }
  if (stage.tween) dirty = true;
  stage.tick(dt);
  if (dirty) { dirty = false; stage.render(); }
}
function next() {
  if (no < model.steps.length - 1) { show(no + 1); return; }
  const again = save.done[cur.id], lv = rank().i; if (!again) save.done[cur.id] = Date.now();
  delete save.at[cur.id]; store(); playing = false; set(1); paint();
  const up = rank().i > lv, nx = models.find(m => !save.done[m.id]);
  $('#cheer').innerHTML = `<div role="alertdialog" aria-label="完成"><img src="${pic(cur, no, 1)}" alt="折好的${cur.name}"><h3>${cur.name}折好啦！</h3><p>${again ? '又熟练了一点，真棒。' : `获得 ${cur.level * 10} 经验${up ? `，升级为“${RANKS[rank().i]}”` : ''}。`}</p><div class="cta"><button id="home2">返回列表</button>${nx ? `<button id="nx" class="primary">下一个：${nx.name}</button>` : ''}</div></div>`;
  $('#cheer').hidden = false; $('#home2').onclick = () => dlg.close(); if (nx) $('#nx').onclick = () => open(nx.id, 0);
  ($('#nx') || $('#home2')).focus();
}
function speak() {
  const s = model.steps[no]; speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(`第${no + 1}步，${s.title}。${s.text}${aim(s)}折好后，${s.check}`); u.lang = 'zh-CN'; u.rate = 0.9; speechSynthesis.speak(u);
}
function print() {
  const figs = model.steps.map((s, i) => `<figure><img src="${pic(cur, i, s.ops.length ? 0 : 1, { cues: true })}" alt=""><figcaption><b>${i + 1}. ${s.title}</b><br>${s.text}${s.cue && s.cue.marks.length ? '<br>' + aim(s) : ''}</figcaption></figure>`).join('');
  $('#printSheet').innerHTML = `<h1>${cur.name} · 折纸图解</h1><p>折纸乐园 · ${cur.paper || '正方形纸'} · 蓝色虚线朝前折，红色点划线往后折；字母是对齐标记</p><p>${size(cur)}</p><div>${figs}<figure><img src="${pic(cur, model.steps.length - 1, 1)}" alt=""><figcaption><b>折好的样子</b></figcaption></figure><figure>${creaseMap(cur)}<figcaption><b>整张纸的折痕图</b></figcaption></figure></div>`;
  Promise.all($$('#printSheet img').map(i => i.decode().catch(() => {}))).then(() => window.print());
}
/* 折的时候手不方便碰屏幕，别让屏幕自己熄灭 */
async function wake(on) {
  try {
    if (!on) { if (lock) await lock.release(); return; }
    if (lock || !navigator.wakeLock) return;
    lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; });
  } catch (e) { /* 设备不支持时忽略 */ }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && dlg.open) wake(true); });
dlg.addEventListener('close', () => {
  cancelAnimationFrame(raf); playing = false; if (window.speechSynthesis) speechSynthesis.cancel(); wake(false);
  history.replaceState(null, '', location.pathname + location.search); home();
});
dlg.addEventListener('keydown', e => {
  if (e.target.matches('input') || !$('#cheer').hidden) return;
  if (e.key === 'ArrowRight') show(no + 1); else if (e.key === 'ArrowLeft') show(no - 1);
  else if (e.key === ' ' && !e.target.matches('button')) { e.preventDefault(); toggle(); }
});
function route() { const x = /^#([a-z-]+)(?:\/(\d+))?$/.exec(location.hash); if (x && byId(x[1])) open(x[1], x[2] ? Math.max(0, x[2] - 1) : undefined); }
addEventListener('hashchange', route);
home(); route();
window.app = { open, show, set: t => { playing = false; set(t); paint(); }, get state() { return { id: cur && cur.id, no, time, playing }; } };
})();
