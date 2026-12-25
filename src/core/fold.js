/* 折纸引擎：纸由许多凸多边形小面组成，每个小面同时记住「在原纸上的位置 uv」和「现在的位置 p」。
   每一步都在真实的纸上切出折痕并翻折，所以中途任何一刻的形状都是算出来的，不是画出来的。
   坐标：平放时纸在 xy 平面，z 朝向看的人。l 是上下层顺序，d 是用来错开厚度的显示高度。
   浏览器里挂在全局 Fold 上，Node 里用 require。 */
(function (root) {
'use strict';
const EPS = 1e-6, THICK = 0.0032;
const near = (a, b, e = 1e-5) => Math.abs(a[0] - b[0]) < e && Math.abs(a[1] - b[1]) < e;
const lerp = (a, b, t) => a + (b - a) * t;
const mix = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));
const sub = (a, b) => a.map((v, i) => v - b[i]);
const len = a => Math.hypot(...a);
const ease = t => t < 0 ? 0 : t > 1 ? 1 : t * t * (3 - 2 * t);
const centroid = ps => ps[0].map((_, i) => ps.reduce((s, p) => s + p[i], 0) / ps.length);

/* 点到有向直线 a→b 的距离，左侧为正 */
const side = (p, a, b) => ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) / Math.hypot(b[0] - a[0], b[1] - a[1]);
const reflect = (p, a, b) => {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = [-(b[1] - a[1]) / L, (b[0] - a[0]) / L], s = side(p, a, b);
  return [p[0] - 2 * s * n[0], p[1] - 2 * s * n[1], p[2] || 0];
};
function area(ps) {
  let s = 0;
  for (let i = 0; i < ps.length; i++) { const a = ps[i], b = ps[(i + 1) % ps.length]; s += a[0] * b[1] - a[1] * b[0]; }
  return s / 2;
}
function normal(ps) {
  const n = [0, 0, 0];
  for (let i = 0; i < ps.length; i++) {
    const a = ps[i], b = ps[(i + 1) % ps.length];
    n[0] += (a[1] - b[1]) * (a[2] + b[2]); n[1] += (a[2] - b[2]) * (a[0] + b[0]); n[2] += (a[0] - b[0]) * (a[1] + b[1]);
  }
  const L = len(n) || 1;
  return n.map(v => v / L);
}
function inside(pt, ps, margin = 1e-5) {
  const s = Math.sign(area(ps));
  for (let i = 0; i < ps.length; i++) {
    const a = ps[i], b = ps[(i + 1) % ps.length];
    if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 1e-9) continue;
    if (side(pt, a, b) * s < margin) return false;
  }
  return true;
}
function overlaps(A, B) {
  for (const [P, Q] of [[A, B], [B, A]]) {
    const s = Math.sign(area(P));
    for (let i = 0; i < P.length; i++) {
      const a = P[i], b = P[(i + 1) % P.length];
      if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 1e-9) continue;
      if (Q.every(q => side(q, a, b) * s < 1e-4)) return false;
    }
  }
  return true;
}
/* 两个小面在原纸上共用的边段 [i, j, u, v]，没有则为 null */
function sharedEdge(A, B) {
  const box = f => f.box || (f.box = [Math.min(...f.uv.map(p => p[0])), Math.min(...f.uv.map(p => p[1])), Math.max(...f.uv.map(p => p[0])), Math.max(...f.uv.map(p => p[1]))]);
  const a = box(A), b = box(B);
  if (a[0] > b[2] + EPS || b[0] > a[2] + EPS || a[1] > b[3] + EPS || b[1] > a[3] + EPS) return null;
  for (let i = 0; i < A.uv.length; i++) {
    const p = A.uv[i], q = A.uv[(i + 1) % A.uv.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (L < EPS) continue;
    const dx = (q[0] - p[0]) / L, dy = (q[1] - p[1]) / L;
    for (let j = 0; j < B.uv.length; j++) {
      const r = B.uv[j], s = B.uv[(j + 1) % B.uv.length];
      if (Math.abs(side(r, p, q)) > 1e-5 || Math.abs(side(s, p, q)) > 1e-5) continue;
      const t1 = (r[0] - p[0]) * dx + (r[1] - p[1]) * dy, t2 = (s[0] - p[0]) * dx + (s[1] - p[1]) * dy;
      const lo = Math.max(0, Math.min(t1, t2)), hi = Math.min(L, Math.max(t1, t2));
      if (hi - lo > 1e-4) return { i, j, a: lo / L, b: hi / L };
    }
  }
  return null;
}
/* 沿直线把小面切成两半。key 选择用 uv 还是现在的位置来判断 */
function cut(f, a, b, key = 'p') {
  const d = f[key].map(p => { const s = side(p, a, b); return Math.abs(s) < 1e-6 ? 0 : s; });
  if (d.every(v => v >= 0) || d.every(v => v <= 0)) return null;
  const out = [[], []];
  for (let i = 0; i < d.length; i++) {
    const j = (i + 1) % d.length, v = k => ({ uv: f.uv[k], p: f.p[k], p0: f.p0[k] });
    if (d[i] >= 0) out[0].push(v(i));
    if (d[i] <= 0) out[1].push(v(i));
    if (d[i] * d[j] < 0) {
      const t = d[i] / (d[i] - d[j]), m = { uv: mix(f.uv[i], f.uv[j], t), p: mix(f.p[i], f.p[j], t), p0: mix(f.p0[i], f.p0[j], t) };
      out[0].push(m); out[1].push(m);
    }
  }
  return out.map(vs => ({ ...f, box: null, uv: vs.map(v => v.uv), p: vs.map(v => v.p), p0: vs.map(v => v.p0), ops: [...f.ops], tags: { ...f.tags } }));
}
const at2 = (f, pt) => inside(pt, f.p);
const sideOf = (f, a, b) => Math.sign(f.p.reduce((s, p) => { const v = side(p, a, b); return Math.abs(v) > Math.abs(s) ? v : s; }, 0));

/* 从种子面出发，沿没有折开的边找到所有必须一起动的面，保证纸不会被撕开 */
function flood(seeds, pool, blocked) {
  const set = new Set(seeds), queue = [...seeds];
  while (queue.length) {
    const f = queue.pop();
    for (const g of pool) {
      if (set.has(g)) continue;
      const e = sharedEdge(f, g);
      if (!e || blocked(f.p[e.i], f.p[(e.i + 1) % f.p.length])) continue;
      set.add(g); queue.push(g);
    }
  }
  return set;
}
/* 切开并挑出要动的面；没有动到的面恢复原状，不留下假折痕 */
function pick(S, a, b, pt, choose, extraBlock, whole) {
  const s = Math.sign(side(pt, a, b)), pieces = [], origin = new Map();
  for (const f of S) { const c = cut(f, a, b); if (c) c.forEach(x => { origin.set(x, f); pieces.push(x); }); else pieces.push(f); }
  const pool = pieces.filter(f => sideOf(f, a, b) === s);
  const here = pool.filter(f => whole || at2(f, pt)).sort((x, y) => y.l - x.l);
  if (!here.length) throw new Error(`没有选中任何纸层：${pt}`);
  const onLine = (p, q, u, v) => Math.abs(side(p, u, v)) < 1e-5 && Math.abs(side(q, u, v)) < 1e-5;
  const block = (p, q) => onLine(p, q, a, b) || (extraBlock && onLine(p, q, ...extraBlock));
  const sets = choose(here).map(seeds => flood(seeds, pool, block));
  const moved = new Set(sets.flatMap(x => [...x])), kept = [], used = new Set();
  for (const f of pieces) {
    const o = origin.get(f);
    if (!o) { kept.push(f); continue; }
    if (used.has(o)) continue;
    const pair = pieces.filter(g => origin.get(g) === o);
    if (pair.some(g => moved.has(g))) kept.push(...pair); else kept.push(o);
    used.add(o);
  }
  return { list: kept, sets, moved };
}

/* 层序重新编号，并计算显示高度 d */
function settle(S) {
  const vals = [...new Set(S.map(f => Math.round(f.l * 1e6) / 1e6))].sort((a, b) => a - b);
  S.forEach(f => { f.l = vals.indexOf(Math.round(f.l * 1e6) / 1e6); });
  const order = [...S].sort((a, b) => a.l - b.l), done = [];
  for (let l = 0; l < vals.length; l++) {
    const rest = new Set(order.filter(f => f.l === l));
    while (rest.size) {
      const first = rest.values().next().value;
      const group = flood([first], [...rest], () => false);
      let d = 0;
      for (const f of group) { rest.delete(f); for (const g of done) if (g.d >= d && overlaps(f.p, g.p)) d = g.d + 1; }
      group.forEach(f => { f.d = d; });
      done.push(...group);
    }
  }
  return S;
}

const OPS = {
  /* 沿直线翻折。line 是折痕，at 是要动的那一侧上的一点；n 表示只动最上面（往后折时是最下面）几层；
     tag 只动带某个标记的面，whole 表示这些面整叠一起动 */
  fold(S, o) {
    const [a, b] = o.line, up = o.dir !== 'm', angle = (o.angle || 180) * Math.PI / 180;
    const r = pick(S, a, b, o.at, here => {
      let list = o.tag ? here.filter(f => Object.keys(o.tag).every(k => f.tags[k] === o.tag[k])) : here;
      if (!up) list = [...list].reverse();
      return [list.slice(0, o.n === 'half' ? list.length / 2 : o.n || list.length)];
    }, null, o.whole);
    const moved = r.moved, rest = r.list.filter(f => !moved.has(f));
    const max = (k, fs, m) => fs.reduce((v, f) => Math[m](v, f[k]), m === 'max' ? -Infinity : Infinity);
    const pivot = k => {
      if (!rest.length) return up ? max(k, moved, 'max') : max(k, moved, 'min');
      return up ? (max(k, rest, 'max') + max(k, [...moved], 'max') + 1) / 2 : (max(k, rest, 'min') + max(k, [...moved], 'min') - 1) / 2;
    };
    const hl = pivot('l'), hd = pivot('d'), s = Math.sign(side(o.at, a, b)), L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const u = [s * (b[0] - a[0]) / L, s * (b[1] - a[1]) / L], flat = Math.abs(angle - Math.PI) < 1e-9;
    const op = { kind: 'fold', a, b, u, h: hd, angle: up ? angle : -angle, crease: !!o.crease, dir: up ? 'v' : 'm', win: o.win, deep: !!o.tuck, grab: o.grab };
    let floor = null;
    if (o.tuck) {
      const land = reflect(o.at, a, b), under = rest.filter(f => at2(f, land)).sort((x, y) => up ? y.l - x.l : x.l - y.l);
      if (under.length <= o.tuck) throw new Error('口袋的层数不对');
      floor = [under[o.tuck].l, under[o.tuck - 1].l];
    }
    const ls = [...moved].map(f => f.l), lo = Math.min(...ls), hi = Math.max(...ls);
    for (const f of moved) {
      f.ops.push(op);
      if (o.mark) Object.assign(f.tags, o.mark);
      if (o.crease) continue;
      if (flat) {
        f.p = f.p.map(p => reflect(p, a, b));
        f.l = floor ? lerp(floor[0], floor[1], (hi - f.l + 1) / (hi - lo + 2)) : 2 * hl - f.l;
        f.d = 2 * hd - f.d;
      } else { f.p = f.p.map(p => turn(p, op, op.angle)); f.bent = true; }
    }
    return { list: r.list, op, flat: flat || o.crease };
  },
  /* 整个翻面 */
  flip(S) {
    const hi = Math.max(...S.map(f => f.l)), hd = Math.max(...S.map(f => f.d));
    const op = { kind: 'flip', a: [0, 0], b: [0, 1], u: [0, 1], h: hd / 2, angle: Math.PI, dir: 'flip' };
    S.forEach(f => { f.ops.push(op); f.p = f.p.map(p => [-p[0], p[1], 0]); f.l = hi - f.l; f.d = hd - f.d; });
    return { list: S, op, flat: true };
  },
  /* 往里推折（内翻折）：尖角从两层纸中间翻过去。spine 是尖角的脊线 */
  reverse(S, o) {
    const [a, b] = o.line, [sa, sb] = o.spine;
    let mid;
    const r = pick(S, a, b, o.at, here => {
      const k = here.length / 2;
      if (k % 1) throw new Error('内翻折两侧层数不同：' + here.length);
      mid = (here[k].l + here[k - 1].l) / 2;
      return [here.slice(0, k), here.slice(k)];
    }, o.spine);
    const [front, back] = r.sets;
    if ([...front].some(f => back.has(f))) throw new Error('内翻折的前后两片连在一起了');
    const den = (b[0] - a[0]) * (sb[1] - sa[1]) - (b[1] - a[1]) * (sb[0] - sa[0]);
    const k = ((sa[0] - a[0]) * (sb[1] - sa[1]) - (sa[1] - a[1]) * (sb[0] - sa[0])) / den;
    const V = [a[0] + k * (b[0] - a[0]), a[1] + k * (b[1] - a[1])];
    let dir = sub(sb, sa); if (dir[0] * (o.at[0] - V[0]) + dir[1] * (o.at[1] - V[1]) < 0) dir = dir.map(v => -v);
    const L = len(dir), e = dir.map(v => v / L), n = [-e[1], e[0]], e2 = reflect([V[0] + e[0], V[1] + e[1]], a, b);
    const theta = Math.atan2(e[0] * (e2[1] - V[1]) - e[1] * (e2[0] - V[0]), e[0] * (e2[0] - V[0]) + e[1] * (e2[1] - V[1]));
    const op = { kind: 'reverse', a, b, V, e, n, theta, dir: 'r' };
    [front, back].forEach((set, i) => {
      const ls = [...set].map(f => f.l), lo = Math.min(...ls), hi = Math.max(...ls);
      for (const f of set) {
        const q = i ? (hi - f.l + 1) / (hi - lo + 2) - 1 : (hi - f.l + 1) / (hi - lo + 2);
        f.s0 = Math.sign(area(f.p)) * f.d;
        f.zside = i ? -1 : 1; f.ops.push(op); f.l = mid + q * 0.45; f.p = f.p.map(p => reflect(p, a, b));
      }
    });
    return { list: r.list, op, flat: true };
  },
  /* 给出每个点怎样移动的连动折法。path(顶点, 进度, 小面) 返回空间位置 */
  morph(S, o) {
    let list = S;
    for (const [a, b] of o.split || []) list = list.flatMap(f => cut(f, a, b) || [f]);
    for (const [a, b, c] of o.splitUV || []) list = list.flatMap(f => {
      const [lo, hi] = [0, 1].map(i => [Math.min(a[i], b[i]) - 1e-5, Math.max(a[i], b[i]) + 1e-5]);
      const c0 = cut(f, a, b, 'uv');
      if (!c0) return [f];
      const on = c0[0].uv.filter(p => Math.abs(side(p, a, b)) < 1e-6), m = centroid(on);
      return m[0] > lo[0] && m[0] < lo[1] && m[1] > hi[0] && m[1] < hi[1] ? c0 : [f];
    });
    weld(list);
    const op = { kind: 'morph', dir: 'o', arrows: o.arrows, a: null };
    const info = list.map(f => ({ f, uv: f.uv, from: f.p, l: f.l, d: f.d, tags: { ...f.tags } }));
    if (o.to) op.frames = relax(info, o.to);
    else op.path = o.path;
    const moves = new Set();
    info.forEach((x, k) => {
      const f = x.f, end = x.from.map((p, i) => op.frames ? op.frames[op.frames.length - 1][k][i] : o.path(p, 1, { ...x, c: centroid(x.from) }, x.uv[i]));
      if (end.some((p, i) => len(sub(p, x.from[i])) > 1e-6)) moves.add(f);
      f.info = x; f.k = k; f.s0 = Math.sign(area(x.from)) * f.d;
      f.p = end; f.ops.push(op);
    });
    const c = f => centroid(f.info.from);
    const top = Math.max(...list.map(f => f.l));
    if (o.lay) list.forEach(f => { const v = o.lay(c(f), f.l, f, centroid(f.uv), top); if (v !== undefined) f.next = v; });
    if (o.tag) list.forEach(f => Object.assign(f.tags, o.tag(c(f), f)));
    list.forEach(f => { if (f.next !== undefined) { f.l = f.next; delete f.next; } });
    op.moves = moves;
    return { list, op, flat: !o.solid };
  }
};

/* 相邻小面的边上如果有对方的角点，就补上同一个点，避免连动时出现缝隙 */
function weld(list) {
  const pts = [];
  list.forEach(f => f.uv.forEach(p => { if (!pts.some(q => near(p, q))) pts.push(p); }));
  list.forEach(f => {
    const uv = [], p = [], p0 = [];
    for (let i = 0; i < f.uv.length; i++) {
      const j = (i + 1) % f.uv.length, a = f.uv[i], b = f.uv[j], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      uv.push(a); p.push(f.p[i]); p0.push(f.p0[i]);
      pts.filter(q => Math.abs(side(q, a, b)) < 1e-6).map(q => ((q[0] - a[0]) * (b[0] - a[0]) + (q[1] - a[1]) * (b[1] - a[1])) / L / L)
        .filter(t => t > 1e-4 && t < 1 - 1e-4).sort((x, y) => x - y)
        .forEach(t => { uv.push(mix(a, b, t)); p.push(mix(f.p[i], f.p[j], t)); p0.push(mix(f.p0[i], f.p0[j], t)); });
    }
    f.uv = uv; f.p = p; f.p0 = p0; f.box = null;
  });
}
/* 已知少数点的路线，其余点按「纸不能拉长」解出来 */
function relax(info, to, N = 32) {
  const verts = [], id = info.map(x => x.uv.map((uv, i) => {
    let k = verts.findIndex(v => near(v.uv, uv));
    if (k < 0) { k = verts.length; verts.push({ uv, from: x.from[i] }); }
    return k;
  }));
  verts.forEach(v => { v.go = to.find(t => near(t.uv, v.uv)); });
  to.forEach(t => { if (!verts.some(v => v.go === t)) throw new Error('找不到要移动的点 ' + t.uv); });
  const cons = [], seen = new Set();
  id.forEach(ks => ks.forEach((a, i) => ks.slice(i + 1).forEach(b => {
    const key = a < b ? a + '-' + b : b + '-' + a;
    if (seen.has(key) || (!verts[a].go && !verts[b].go)) return;
    seen.add(key); cons.push([a, b, len(sub(verts[a].uv, verts[b].uv))]);
  })));
  const frames = [];
  for (let n = 0; n <= N; n++) {
    const t = n / N, P = verts.map(v => {
      if (!v.go) return v.from;
      const e = [...v.go.p, 0].slice(0, 3);
      if (v.go.path) return v.go.path(t);
      const D = len(sub(e, v.from)), c = (1 - Math.cos(Math.PI * t)) / 2, m = mix(v.from, e, c);
      m[2] += Math.sin(Math.PI * t) * (v.go.arc === undefined ? D / 2 : v.go.arc);
      return m;
    });
    const w = verts.map(v => v.go && !v.go.drive ? 1 : 0);
    if (n && n < N) for (let it = 0; it < 260; it++) for (const [a, b, L] of cons) {
      const W = w[a] + w[b]; if (!W) continue;
      const d = sub(P[b], P[a]), l = len(d) || 1e-9, k = (l - L) / l / W;
      if (w[a]) P[a] = P[a].map((v, i) => v + d[i] * k * w[a]);
      if (w[b]) P[b] = P[b].map((v, i) => v - d[i] * k * w[b]);
    }
    frames.push(id.map(ks => ks.map(k => P[k])));
  }
  return frames;
}

/* 绕折痕旋转一个（已经带厚度的）点 */
function turn(p, op, ang) {
  const [ux, uy] = op.u, h = op.h * THICK, x = p[0] - op.a[0], y = p[1] - op.a[1], z = p[2] - h, c = Math.cos(ang), s = Math.sin(ang), k = (ux * x + uy * y) * (1 - c);
  return [op.a[0] + x * c + uy * z * s + ux * k, op.a[1] + y * c - ux * z * s + uy * k, h + z * c + (ux * y - uy * x) * s];
}
/* 某个小面在步骤进度 t 时的顶点 */
function facetAt(f, t, step) {
  const last = f.ops[f.ops.length - 1];
  if (last && (last.kind === 'morph' || last.kind === 'reverse')) {
    let pts;
    const e = ease(t);
    if (last.kind === 'morph') {
      if (last.frames) { const x = e * (last.frames.length - 1), i = Math.min(Math.floor(x), last.frames.length - 2); pts = last.frames[i][f.k].map((p, j) => mix(p, last.frames[i + 1][f.k][j], x - i)); }
      else pts = f.info.from.map((p, i) => last.path(p, e, { ...f.info, c: f.info.c || (f.info.c = centroid(f.info.from)) }, f.info.uv[i]));
    } else pts = f.p0.map(p => {
      if (Math.abs(side(p, last.a, last.b)) < 1e-5) return p;
      const x = p[0] - last.V[0], y = p[1] - last.V[1], s = x * last.e[0] + y * last.e[1], w = x * last.n[0] + y * last.n[1], ang = last.theta * e, c = Math.cos(ang), q = Math.sin(ang), ww = w * Math.cos(Math.PI * e);
      const X = s * last.e[0] + ww * last.n[0], Y = s * last.e[1] + ww * last.n[1];
      return [last.V[0] + X * c - Y * q, last.V[1] + X * q + Y * c, f.zside * Math.abs(w) * Math.sin(Math.PI * e)];
    });
    const n = normal(pts), off = lerp(f.s0, f.s1, e) * THICK;
    return pts.map(p => p.map((v, i) => v + n[i] * off));
  }
  let pts = f.p0.map(p => [p[0], p[1], p[2] + f.d0 * THICK]), prog = t;
  f.ops.forEach(op => {
    const w = op.win || [0, 1];
    let e = ease((t - w[0]) / (w[1] - w[0]));
    if (op.crease) e = Math.sin(Math.PI * e);
    if (op.deep) prog = Math.pow(e, 6);
    if (e) pts = pts.map(p => turn(p, op, op.angle * e));
  });
  const dz = (step.flat ? f.fix : 0) * THICK * prog;
  return dz ? pts.map(p => [p[0], p[1], p[2] + dz]) : pts;
}

/* 层序检查：折痕不能从别的纸层中间穿过去 */
function conflicts(S) {
  const out = [], hinges = [];
  for (let i = 0; i < S.length; i++) for (let j = i + 1; j < S.length; j++) {
    const A = S[i], B = S[j], e = sharedEdge(A, B);
    if (!e) continue;
    const a = A.p[e.i], b = A.p[(e.i + 1) % A.p.length];
    for (const t of [0.25, 0.5, 0.75]) {
      const m = mix(a, b, lerp(e.a, e.b, t)), lo = Math.min(A.l, B.l), hi = Math.max(A.l, B.l);
      if (S.some(C => C.l > lo && C.l < hi && inside(m, C.p, 2e-3))) { out.push({ at: m.slice(0, 2).map(v => +v.toFixed(3)), layers: [lo, hi] }); break; }
    }
    const sA = sideOf(A, a, b);
    if (sA === sideOf(B, a, b)) hinges.push({ a: mix(a, b, e.a), b: mix(a, b, e.b), s: sA * Math.sign((b[0] - a[0]) || (b[1] - a[1])), lo: Math.min(A.l, B.l), hi: Math.max(A.l, B.l) });
  }
  for (let i = 0; i < hinges.length; i++) for (let j = 0; j < hinges.length; j++) {
    const x = hinges[i], y = hinges[j];
    if (!(x.lo < y.lo && y.lo < x.hi && x.hi < y.hi) || x.s !== y.s) continue;
    if (Math.abs(side(y.a, x.a, x.b)) > 1e-4 || Math.abs(side(y.b, x.a, x.b)) > 1e-4) continue;
    const L = len(sub(x.b, x.a)), pr = p => ((p[0] - x.a[0]) * (x.b[0] - x.a[0]) + (p[1] - x.a[1]) * (x.b[1] - x.a[1])) / L;
    if (Math.min(L, Math.max(pr(y.a), pr(y.b))) - Math.max(0, Math.min(pr(y.a), pr(y.b))) > 1e-3) out.push({ at: mix(x.a, x.b, 0.5).slice(0, 2).map(v => +v.toFixed(3)), cross: true });
  }
  return out;
}

/* 编译一个作品：依次执行每一步，得到可以按进度取形状的步骤 */
function compile(model) {
  let S = [{ uv: model.sheet.map(p => [...p]), p: model.sheet.map(p => [p[0], p[1], 0]), l: 0, d: 0, tags: {} }], stand = null;
  const decals = [];
  const steps = model.steps.map((def, no) => {
    try {
      S = S.map(f => ({ uv: f.uv, p: f.p, p0: f.p, l: f.l, d: f.d, d0: f.d, tags: { ...f.tags }, ops: [], bent: f.bent }));
      const ops = [];
      let flat = true;
      for (const o of def.do || []) {
        const r = OPS[o.type](S, o);
        S = r.list; ops.push(r.op); flat = flat && r.flat;
      }
      if (flat && !S.some(f => f.bent)) {
        const raw = S.map(f => f.d);
        settle(S);
        S.forEach((f, i) => { f.fix = f.d - raw[i]; f.s1 = Math.sign(area(f.p)) * f.d; });
      } else S.forEach(f => { f.fix = 0; if (f.s0 !== undefined) f.s1 = f.s0 * 0.35; }); /* 立体打开后纸层不再贴平，错开量收小，免得折边处互相穿过 */
      const from = stand; stand = def.stand || stand;
      const old = decals.length; (def.draw || []).forEach(x => decals.push(x));
      const step = { ...def, no, ops, facets: S, flat, stand: [from, stand], decals: decals.slice(), newDecals: old };
      step.pose = t => step.facets.map(f => facetAt(f, t, step));
      return step;
    } catch (e) { e.message = `${model.name} 第 ${no + 1} 步：${e.message}`; throw e; }
  });
  return { ...model, steps };
}

/* 提示用的折痕线段和箭头路线 */
function cues(step, prev) {
  const start = step.pose(0), out = { lines: [], arrows: [], moved: new Set() };
  step.facets.forEach((f, i) => {
    const op = f.ops[0];
    if (!op) return;
    if (op.kind !== 'morph' || op.moves.has(f)) out.moved.add(i);
    if (op.kind === 'flip') return;
    /* 折一下又打开的动作不改变位置，所以后面的折痕也能直接标在起始形状上 */
    f.ops.filter((o, n) => (o.kind === 'fold' || o.kind === 'reverse') && f.ops.slice(0, n).every(q => q.crease) && (n === 0 || o.crease)).forEach(o => f.p0.forEach((p, k) => {
      const j = (k + 1) % f.p0.length;
      if (Math.abs(side(p, o.a, o.b)) < 1e-5 && Math.abs(side(f.p0[j], o.a, o.b)) < 1e-5) out.lines.push({ a: start[i][k], b: start[i][j], dir: o.dir });
    }));
  });
  /* 前后两片沿同一条线分别折时，只画一条线 */
  const onto = (x, y) => Math.abs(side(x.a, y.a, y.b)) < 1e-4 && Math.abs(side(x.b, y.a, y.b)) < 1e-4;
  const kept = out.lines.filter(x => x.dir !== 'm' || !out.lines.some(y => y.dir === 'v' && onto(x, y)));
  out.twin = kept.length < out.lines.length; out.lines = kept;
  /* 连动折法：把看得见的新折痕标出来 */
  const outer = (uv, k) => { const a = uv[k], b = uv[(k + 1) % uv.length], m = mix(a, b, 0.5), L = Math.hypot(b[0] - a[0], b[1] - a[1]), s = Math.sign(area(uv)) * 1e-3 / L; return [m[0] + (b[1] - a[1]) * s, m[1] - (b[0] - a[0]) * s]; };
  step.ops.filter(op => op.kind === 'morph' && prev).forEach(op => op.moves.forEach(f => f.uv.forEach((u, k) => {
    const j = (k + 1) % f.uv.length, mid = mix(u, f.uv[j], 0.5), at = mix(f.info.from[k], f.info.from[j], 0.5);
    if (len(sub(u, f.uv[j])) < 1e-4) return;
    /* 新折痕，或者早先压好、这一步才真正折起来的折痕 */
    const g = step.facets.find(x => x !== f && inside(outer(f.uv, k), x.uv, 0));
    if (!g || (!prev.facets.some(b => inside(mid, b.uv)) && !(area(f.info.from) * area(g.info.from) > 0 && area(f.p) * area(g.p) < 0))) return;
    if (step.facets.some(g => g.info.l > f.info.l && inside(at, g.info.from, -1e-4))) return;
    const i = step.facets.indexOf(f); out.lines.push({ a: start[i][k], b: start[i][j], dir: 'o' });
  })));
  step.ops.forEach(op => {
    if (op.kind === 'flip') {
      const xs = start.flat().map(p => p[0]), ys = start.flat().map(p => p[1]), w = Math.max(...xs.map(Math.abs)) * 0.72, y = (Math.min(...ys) + Math.max(...ys)) / 2;
      out.flip = true; out.arrows.push({ dir: 'f', path: Array.from({ length: 49 }, (_, n) => { const t = n / 48, v = Math.min(1, Math.max(0, (t - 0.25) / 0.5)) * 2 * Math.PI, r = w * 0.3; return [w * (1 - 2 * t) - r * Math.sin(v), y + r * (1 - Math.cos(v)) - r, 0.12]; }) }); return;
    }
    const track = spots => Array.from({ length: 25 }, (_, n) => {
      const w = op.win || [0, 1], at = i => facetAt(step.facets[i], op.crease ? w[0] + (w[1] - w[0]) * creaseT(n / 24) : lerp(w[0], w[1], n / 24), step);
      return centroid(spots.map(([i, k]) => at(i)[k]));
    });
    if (op.kind === 'morph') {
      (op.arrows || []).forEach(uv => {
        const i = step.facets.findIndex(f => op.moves.has(f) && f.uv.some(p => near(p, uv)));
        if (i >= 0) out.arrows.push({ path: track([[i, step.facets[i].uv.findIndex(p => near(p, uv))]]), dir: 'v', plain: true, lean: centroid(start[i]) });
      });
      return;
    }
    /* 离折痕最远的点就是手要捏的地方；整条边都一样远时，取它的正中间 */
    const all = [];
    step.facets.forEach((f, i) => f.ops.includes(op) && f.p0.forEach((p, k) => all.push({ i, k, p, first: f.ops[0] === op,
      d: op.kind === 'reverse' ? Math.hypot(p[0] - op.V[0], p[1] - op.V[1]) : Math.abs(side(p, op.a, op.b)) })));
    const own = all.some(x => x.first) ? all.filter(x => x.first) : all, best = Math.max(...own.map(x => x.d)), far = [];
    own.forEach(x => { if ((op.grab ? near(x.p, op.grab, 1e-3) : x.d > best - 2e-3) && !far.some(y => near(x.p, y.p))) far.push(x); });
    out.arrows.push({ path: track(far.map(x => [x.i, x.k])), dir: op.dir, crease: op.crease });
  });
  out.marks = marks(step, prev, out.arrows);
  return out;
}
/* 对齐标记：手里捏的点标 A，要碰到的点标 B。on 表示起始图上真有角、边或折痕可以对准 */
function marks(step, prev, arrows) {
  const list = arrows.filter(w => !w.crease && w.dir !== 'f' && w.dir !== 'r'), out = [];
  const shapes = prev ? prev.facets.map(f => f.p) : step.facets.map(f => f.p0);
  if (!step.flat || !list.length || list.length > 4) return out;
  list.sort((x, y) => Math.abs(x.path[0][0] - y.path[0][0]) > 1e-3 ? x.path[0][0] - y.path[0][0] : 0);
  for (const w of list) {
    const a = w.path[0], b = w.path[w.path.length - 1];
    if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.3) return [];
    let on = '';
    for (const ps of shapes) ps.forEach((p, i) => {
      const q = ps[(i + 1) % ps.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (near(p, b, 2e-3)) on = 'point';
      else if (!on && L > 1e-4) { const t = ((b[0] - p[0]) * (q[0] - p[0]) + (b[1] - p[1]) * (q[1] - p[1])) / L / L; if (t > 0 && t < 1 && Math.abs(side(b, p, q)) < 2e-3) on = 'line'; }
    });
    if (!out.some(m => near(m.a, a, 2e-3) && near(m.b, b, 2e-3))) out.push({ a, b, on });
  }
  /* 同一个点只用一个字母 */
  const seen = [], name = p => { let i = seen.findIndex(q => near(p, q, 2e-3)); if (i < 0) i = seen.push(p) - 1; return 'ABCDEFGH'[i]; };
  out.forEach(m => { m.from = name(m.a); }); out.forEach(m => { m.to = name(m.b); });
  return out;
}
/* 展开图：把折平的作品完全摊开，算出每条折痕是山折还是谷折（从起始朝上的一面看） */
function pattern(model) {
  const step = [...model.steps].reverse().find(s => s.flat), S = step.facets, lines = [];
  S.forEach((A, i) => S.forEach((B, j) => {
    if (j <= i) return; const e = sharedEdge(A, B); if (!e) return;
    const up = area(A.p) > 0; if (up === area(B.p) > 0) return;
    const [face, other] = up ? [A, B] : [B, A], u = A.uv[e.i], w = A.uv[(e.i + 1) % A.uv.length];
    lines.push({ a: mix(u, w, e.a), b: mix(u, w, e.b), dir: other.l > face.l ? 'v' : 'm' });
  }));
  return { sheet: model.sheet, lines };
}
/* 折一下再打开：箭头只画折过去的那半程 */
const creaseT = x => { let lo = 0, hi = 1; for (let i = 0; i < 20; i++) { const m = (lo + hi) / 2; if (ease(m) < x / 2) lo = m; else hi = m; } return lo; };

root.Fold = { compile, cues, pattern, conflicts, sharedEdge, side, reflect, near, len, sub, mix, lerp, inside, normal, THICK };
if (typeof module !== 'undefined') module.exports = root.Fold;
})(typeof window !== 'undefined' ? window : globalThis);
