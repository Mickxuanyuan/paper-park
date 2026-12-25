/* 3D 展示：把折纸引擎算出的形状画出来，负责光影、折痕提示、箭头和镜头。依赖全局 THREE 与 Fold。 */
(function () {
'use strict';
const T3 = THREE, V3 = (a) => new T3.Vector3(a[0], a[1], a[2]);
const BLUE = '#2563eb', RED = '#dc2f4b', PLUM = '#724e98', PAPER = '#fffdf8';
/* 摆放姿势：平放在桌上，或者立起来 */
const basis = (x, y, z) => new T3.Quaternion().setFromRotationMatrix(new T3.Matrix4().makeBasis(V3(x), V3(y), V3(z)));
const STAND = {
  flat: basis([1, 0, 0], [0, 0, -1], [0, 1, 0]),
  y: new T3.Quaternion(),
  '-x': basis([0, -1, 0], [-1, 0, 0], [0, 0, -1])
};
const VIEW = { flat: [0, 64], y: [26, 22], '-x': [38, 32] };
const smooth = t => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };

class Stage {
  constructor(canvas, { interactive = true, ratio } = {}) {
    this.canvas = canvas;
    this.renderer = new T3.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: !interactive });
    this.renderer.setPixelRatio(ratio || Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = T3.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = T3.PCFSoftShadowMap;
    this.scene = new T3.Scene();
    this.camera = new T3.PerspectiveCamera(30, 1, 0.5, 30);
    this.scene.add(new T3.HemisphereLight('#ffffff', '#e9dccb', 1.9));
    const sun = this.sun = new T3.DirectionalLight('#fff6e8', 2.1);
    sun.position.set(-2.2, 5, 2.4); sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048); sun.shadow.radius = 5; sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.012;
    Object.assign(sun.shadow.camera, { left: -2, right: 2, top: 2, bottom: -2, near: 1, far: 11 });
    this.scene.add(sun);
    const floor = new T3.Mesh(new T3.PlaneGeometry(14, 14), new T3.ShadowMaterial({ color: '#5a3b52', opacity: 0.17 }));
    floor.rotation.x = -Math.PI / 2; floor.position.y = -0.012; floor.receiveShadow = true; this.scene.add(floor);

    this.model = new T3.Group(); this.scene.add(this.model);
    this.geo = new T3.BufferGeometry();
    const mat = (side, color) => new T3.MeshStandardMaterial({ side, color, vertexColors: true, roughness: 0.86, flatShading: true, polygonOffset: true, polygonOffsetFactor: 0.4, polygonOffsetUnits: 1 });
    this.inner = mat(T3.FrontSide, PAPER); this.outer = mat(T3.BackSide, '#ff9a62');
    for (const m of [this.inner, this.outer]) { m.shadowSide = T3.DoubleSide; const mesh = new T3.Mesh(this.geo, m); mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; this.model.add(mesh); }
    this.edgeGeo = new T3.BufferGeometry();
    const edges = new T3.LineSegments(this.edgeGeo, new T3.LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false }));
    edges.frustumCulled = false; this.model.add(edges);
    this.cues = new T3.Group(); this.model.add(this.cues);
    this.decals = new T3.Group(); this.model.add(this.decals);
    this.dimAmount = 0; this.time = 0; this.showCues = true;
    if (interactive) {
      const c = this.controls = new T3.OrbitControls(this.camera, canvas);
      c.enableDamping = true; c.dampingFactor = 0.12; c.enablePan = false; c.minPolarAngle = 0.02; c.maxPolarAngle = Math.PI - 0.02; c.rotateSpeed = 0.9;
      c.addEventListener('start', () => { this.tween = null; this.onTouch && this.onTouch(); });
      this.observer = new ResizeObserver(() => this.resize()); this.observer.observe(canvas.parentElement);
    }
  }
  resize(w = this.canvas.parentElement.clientWidth, h = this.canvas.parentElement.clientHeight) {
    if (!w || !h) return;
    this.renderer.setSize(w, h, false); this.camera.aspect = w / h;
    if (this.controls) this.camera.setViewOffset(w, h, 0, 7, w, h); /* 给上面的标签和下面的视角按钮让出位置 */
    this.camera.updateProjectionMatrix();
    if (this.step && this.controls) { this.look(null, true); if (this.onResize) this.onResize(); }
  }
  setPaper(color, up) { this.outer.color.set(up ? PAPER : color); this.inner.color.set(up ? color : PAPER); }

  setStep(step, prev) {
    this.step = step;
    this.cue = step.cue || (step.cue = Fold.cues(step, prev));
    this.edges = step.edges || (step.edges = edgeKinds(step, prev));
    /* 立体的步骤一开始就立起来，折痕才看得清 */
    this.quat = STAND[step.stand[1] || 'flat'];
    this.frame(); this.buildCues(); this.buildMarks(); this.buildDecals(); this.setTime(0);
  }
  /* 计算整个动作占用的空间，镜头据此取景 */
  frame() {
    const pts = [];
    for (const t of [0, 0.12, 0.25, 0.38, 0.5, 0.62, 0.75, 0.88, 1]) {
      const q = this.quat, ps = this.step.pose(t).flat().map(p => V3(p).applyQuaternion(q)), y = Math.min(...ps.map(p => p.y));
      ps.forEach(p => { p.y -= y; pts.push({ p, main: t === 0 || t === 1 }); });
    }
    /* 给对齐字母留出位置 */
    const base = this.step.pose(0).flat(), low = Math.min(...base.map(p => V3(p).applyQuaternion(this.quat).y));
    for (const m of this.cue.marks) for (const p of [m.a, m.b]) { const s = spot(p, base, 0.17), e = V3([p[0] + (s[0] - p[0]) * 1.5, p[1] + (s[1] - p[1]) * 1.5, p[2]]).applyQuaternion(this.quat); e.y -= low; pts.push({ p: e, main: true }); }
    for (const w of this.cue.arrows) for (const p of arrowPath(w, this.step)) { const e = V3(p).applyQuaternion(this.quat); e.y -= low; pts.push({ p: e }); }
    const lo = new T3.Vector3(9, 9, 9), hi = new T3.Vector3(-9, -9, -9);
    pts.forEach(({ p, main }) => { if (main) { lo.min(p); hi.max(p); } });
    this.points = pts.map(x => x.p);
    this.center = lo.clone().add(hi).multiplyScalar(0.5);
    this.radius = Math.max(0.55, ...pts.map(({ p, main }) => p.distanceTo(this.center) * (main ? 1 : 1.06)));
  }
  goal(view) {
    const k = this.step.stand[1] || 'flat', [az, el] = view || this.step.view || VIEW[k], a = az * Math.PI / 180, e = el * Math.PI / 180;
    const f = this.camera.fov * Math.PI / 360, clear = this.controls ? Math.max(0.55, 1 - 108 / this.canvas.clientHeight) : 1, center = this.center.clone();
    /* 按这个视角下纸实际占的画面来定远近，每个点刚好都在画面里 */
    const dir = new T3.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)), right = new T3.Vector3(Math.cos(a), 0, -Math.sin(a)), up = dir.clone().cross(right), th = Math.tan(f) * this.camera.aspect, tv = Math.tan(f) * clear;
    const need = this.points.map(p => { const q = p.clone().sub(center); return q.dot(dir) + 1.07 * Math.max(Math.abs(q.dot(right)) / th, Math.abs(q.dot(up)) / tv); });
    return { center, pos: center.clone().add(dir.multiplyScalar(Math.max(this.radius * 1.25, ...need))) };
  }
  look(view, now) {
    const g = this.goal(view);
    if (now || !this.controls) {
      this.camera.position.copy(g.pos); this.tween = null;
      if (this.controls) { this.controls.target.copy(g.center); this.controls.minDistance = this.radius * 1.2; this.controls.maxDistance = this.radius * 9; this.controls.update(); } else this.camera.lookAt(g.center);
    } else {
      this.controls.minDistance = this.radius * 1.2; this.controls.maxDistance = this.radius * 9;
      this.tween = { t: 0, from: this.camera.position.clone(), c0: this.controls.target.clone(), ...g };
    }
  }

  setTime(t) {
    this.time = t;
    const s = this.step, pose = s.pose(t), dim = this.dimAmount;
    this.model.quaternion.copy(this.quat);
    const pos = [], col = [], lp = [], lc = [], q = this.model.quaternion, tmp = new T3.Vector3();
    let low = Infinity;
    pose.forEach((ps, i) => {
      const moved = this.cue.moved.has(i), c = dim && !moved ? 1 - 0.13 * dim : 1;
      for (let k = 1; k < ps.length - 1; k++) for (const p of [ps[0], ps[k], ps[k + 1]]) { pos.push(p[0], p[1], p[2]); col.push(c, c, c); }
      ps.forEach((p, k) => {
        low = Math.min(low, tmp.set(p[0], p[1], p[2]).applyQuaternion(q).y);
        const [a0, a1] = this.edges[i][k], a = a0 + (a1 - a0) * Math.min(1, t * 5);
        if (a < 0.02) return;
        const n = ps[(k + 1) % ps.length];
        lp.push(...p, ...n); lc.push(0.2, 0.12, 0.09, a, 0.2, 0.12, 0.09, a);
      });
    });
    const put = (g, name, arr, n) => g.setAttribute(name, new T3.Float32BufferAttribute(arr, n));
    put(this.geo, 'position', pos, 3); put(this.geo, 'color', col, 3); this.geo.computeVertexNormals();
    put(this.edgeGeo, 'position', lp, 3); put(this.edgeGeo, 'color', lc, 4);
    this.model.position.y = -low;
    const seen = this.showCues ? Math.max(0, 1 - t * 14) : 0;
    this.cues.visible = seen > 0; this.cues.traverse(o => { if (o.material) o.material.opacity = seen * (o.userData.a || 1); });
    this.decals.children.forEach(d => {
      const fresh = d.userData.fresh, v = !fresh ? 1 : s.ops.length ? smooth((t - 0.88) / 0.12) : smooth(t);
      d.visible = v > 0.01; d.scale.setScalar(Math.max(0.01, v));
    });
  }

  clear(group) { group.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); group.clear(); }
  buildCues() {
    this.clear(this.cues);
    const paint = (color, a) => new T3.MeshBasicMaterial({ color, transparent: true, depthTest: false, opacity: a });
    const add = (geo, color, order, a = 1) => { const m = new T3.Mesh(geo, paint(color, a)); m.userData.a = a; m.renderOrder = order; m.frustumCulled = false; this.cues.add(m); return m; };
    const rod = (a, b, r, color, order, al) => {
      const A = V3(a), B = V3(b), d = B.clone().sub(A), L = d.length(); if (L < 1e-4) return;
      const m = add(new T3.CylinderGeometry(r, r, L, 8), color, order, al);
      m.position.copy(A).addScaledVector(d, 0.5); m.quaternion.setFromUnitVectors(new T3.Vector3(0, 1, 0), d.normalize());
    };
    /* 同一条直线上的折痕合并成一条，虚线才整齐 */
    const lines = [];
    for (const l of this.cue.lines) {
      let a = l.a, b = l.b; if (a[0] > b[0] + 1e-6 || (Math.abs(a[0] - b[0]) < 1e-6 && a[1] > b[1])) [a, b] = [b, a];
      const same = lines.find(x => x.dir === l.dir && Math.abs(Fold.side(a, x.a, x.b)) < 1e-4 && Math.abs(Fold.side(b, x.a, x.b)) < 1e-4 && overlap(x, a, b));
      if (same) { if (less(a, same.a)) same.a = a; if (less(same.b, b)) same.b = b; same.z = Math.max(same.z, a[2]); } else lines.push({ a, b, dir: l.dir, z: a[2] });
    }
    for (const l of lines) {
      const a = [l.a[0], l.a[1], l.z + 0.006], b = [l.b[0], l.b[1], l.z + 0.006], L = Fold.len(Fold.sub(b, a)), back = l.dir === 'm';
      const color = back ? RED : BLUE, cell = back ? 0.16 : 0.085, n = Math.max(2, Math.round(L / cell)), u = 1 / n;
      rod(a, b, 0.018, '#ffffff', 9, 0.8); /* 白边：同色的纸上也看得清 */
      for (let i = 0; i < n; i++) {
        const s = i * u, seg = (x, y) => rod(Fold.mix(a, b, s + x * u), Fold.mix(a, b, s + y * u), 0.0105, color, 10);
        if (back) { seg(0.04, 0.48); seg(0.6, 0.67); seg(0.79, 0.86); } else seg(0.2, 0.8);
      }
    }
    for (const w of this.cue.arrows) {
      const color = w.dir === 'm' ? RED : w.dir === 'f' ? PLUM : BLUE;
      const pts = arrowPath(w, this.step).map(V3), total = pts.reduce((s, p, i) => i ? s + p.distanceTo(pts[i - 1]) : 0, 0);
      if (total < 0.02) continue;
      const curve = new T3.CatmullRomCurve3(pts), slim = Math.min(1, Math.max(0.55, total / 0.6)), head = Math.min(0.15, total * 0.35), from = Math.min(0.05, 0.03 / total), to = 1 - head / total;
      const eye = this.goal().pos.sub(this.center).applyQuaternion(this.quat.clone().invert()).normalize();
      const inner = Array.from({ length: 28 }, (_, i) => curve.getPointAt(from + (to - from) * i / 27));
      const tube = (r, c, o, a) => add(new T3.TubeGeometry(new T3.CatmullRomCurve3(inner), 40, r, 8), c, o, a);
      const cone = (p, dir, r, c, o) => { const m = add(new T3.ConeGeometry(r, head * (r > 0.05 ? 1.25 : 1), 18), c, o); m.position.copy(p); m.quaternion.setFromUnitVectors(new T3.Vector3(0, 1, 0), dir.normalize()); return m; };
      tube(0.024 * slim, '#ffffff', 20); tube(0.0145 * slim, color, 22);
      const p1 = curve.getPointAt(1 - head / total / 2), d1 = curve.getPointAt(1).sub(inner[27]);
      /* 国际通用画法：谷折实心箭头；山折只有半边、空心；折一下再打开，回来的那头空心 */
      const hollow = (p, d) => { cone(p, d.clone(), 0.056, color, 22); const s = cone(p.clone().addScaledVector(d.clone().normalize(), -head * 0.06), d.clone(), 0.03, '#ffffff', 24); s.scale.setScalar(0.82); };
      if (w.dir === 'm') {
        const n = d1.clone().normalize(), side = n.clone().cross(eye).normalize(), tip = curve.getPointAt(1), tri = (k, c, o) => {
          const A = tip.clone().addScaledVector(n, 0.02 * k), B = tip.clone().addScaledVector(n, -head * 1.25 - 0.02 * k).addScaledVector(side, (0.085 + 0.02 * k) * slim), C = tip.clone().addScaledVector(n, -head - 0.012 * k).addScaledVector(side, -0.0145 * (k > 0 ? 2 : k < 0 ? -0.2 : 1));
          const g = new T3.BufferGeometry(); g.setAttribute('position', new T3.Float32BufferAttribute([...A.toArray(), ...B.toArray(), ...C.toArray()], 3)); add(g, c, o).material.side = T3.DoubleSide;
        };
        tri(1, '#ffffff', 20); tri(0, color, 22); tri(-1, '#ffffff', 24);
      } else { cone(p1, d1.clone(), 0.056 * slim, '#ffffff', 20); cone(p1, d1.clone(), 0.043 * slim, color, 22); }
      if (w.crease) { const h = head / total, d0 = curve.getPointAt(from).sub(curve.getPointAt(from + h)); hollow(inner[0], d0); }
    }
  }
  /* A、B 对齐标记：实心圆是手捏的点，空心圆是要对准的地方 */
  buildMarks() {
    const seen = {};
    for (const m of this.cue.marks) for (const [p, t, solid] of [[m.a, m.from, true], [m.b, m.to, false]]) {
      if (seen[t]) continue; seen[t] = true;
      const s = new T3.Sprite(new T3.SpriteMaterial({ map: letter(t, solid), depthTest: false, transparent: true }));
      const k = Math.min(0.17, 0.13 * this.radius + 0.03), at = spot(p, this.step.pose(0).flat(), k);
      s.position.set(at[0], at[1], p[2] + 0.03); s.scale.setScalar(k); s.renderOrder = 30; this.cues.add(s);
    }
  }
  buildDecals() {
    this.clear(this.decals);
    const S = this.step.facets;
    this.step.decals.forEach((d, i) => {
      const top = Math.max(0, ...S.filter(f => Fold.inside([d.x, d.y], f.p, -1e-4)).map(f => f.d)), pts = outline(d), pos = [];
      pts.forEach((p, k) => { const n = pts[(k + 1) % pts.length]; pos.push(0, 0, 0, p[0], p[1], 0, n[0], n[1], 0); });
      const g = new T3.BufferGeometry(); g.setAttribute('position', new T3.Float32BufferAttribute(pos, 3));
      const m = new T3.Mesh(g, new T3.MeshBasicMaterial({ color: d.c || '#3b2a22', polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
      m.position.set(d.x, d.y, top * Fold.THICK + 0.004 + i * 0.0004); m.userData.fresh = i >= this.step.newDecals; this.decals.add(m);
    });
  }
  tick(dt) {
    if (this.tween) {
      const w = this.tween; w.t = Math.min(1, w.t + dt / 0.7); const e = smooth(w.t);
      this.controls.target.lerpVectors(w.c0, w.center, e);
      /* 沿球面移动，镜头不会从模型中间穿过去 */
      const a = w.from.clone().sub(w.c0), b = w.pos.clone().sub(w.center), L = a.length() + (b.length() - a.length()) * e;
      const q = new T3.Quaternion().setFromUnitVectors(a.clone().normalize(), b.clone().normalize());
      this.camera.position.copy(a.normalize().applyQuaternion(new T3.Quaternion().slerp(q, e)).multiplyScalar(L).add(this.controls.target));
      if (w.t >= 1) this.tween = null;
    }
    if (this.controls) this.controls.update();
  }
  zoom(k) { this.tween = null; const c = this.controls, d = this.camera.position.clone().sub(c.target); d.setLength(Math.min(c.maxDistance, Math.max(c.minDistance, d.length() * k))); this.camera.position.copy(c.target).add(d); }
  render() { this.renderer.render(this.scene, this.camera); }
}
/* 字母放在点的外侧，不挡住尖角和箭头 */
function spot(p, all, k) {
  const c = all.reduce((v, q) => [v[0] + q[0] / all.length, v[1] + q[1] / all.length], [0, 0]), d = [p[0] - c[0], p[1] - c[1]], L = Math.hypot(...d), u = L > 0.12 ? [d[0] / L, d[1] / L] : [0.8, -0.6];
  return [p[0] + u[0] * k * 0.72, p[1] + u[1] * k * 0.72];
}
const letters = {};
function letter(t, solid) {
  const key = t + solid; if (letters[key]) return letters[key];
  const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = c.height = 128;
  g.beginPath(); g.arc(64, 64, 52, 0, 7); g.fillStyle = solid ? '#1d3f9e' : '#ffffff'; g.fill(); g.lineWidth = 9; g.strokeStyle = solid ? '#ffffff' : '#1d3f9e'; g.stroke();
  g.fillStyle = solid ? '#ffffff' : '#1d3f9e'; g.font = 'bold 74px Arial,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, 64, 69);
  const x = letters[key] = new T3.CanvasTexture(c); x.colorSpace = T3.SRGBColorSpace; return x;
}
const arrowPath = (w, step) => w.dir === 'f' ? w.path : bend(w.path, step, w.plain ? 0 : 0.14, w.lean);
/* 箭头照着真实路线走，但压低一些、往旁边弯一点，从上面看也是清楚的弧线 */
function bend(path, step, lift, lean) {
  const a = path[0], b = path[path.length - 1], n = path.length - 1, d = Fold.sub(b, a), D = Math.hypot(d[0], d[1]);
  if (D < 0.02) return path;
  const all = step.pose(0).flat(), c = [0, 1].map(k => (Math.min(...all.map(p => p[k])) + Math.max(...all.map(p => p[k]))) / 2);
  let q = [d[1] / D, -d[0] / D]; const m = [(a[0] + b[0]) / 2 - c[0], (a[1] + b[1]) / 2 - c[1]];
  /* 弧线朝被拉动的那片纸一侧弯，几根箭头才不会叠在一起 */
  const mid = Math.hypot(m[0], m[1]) > 0.02 * D && Math.abs(m[0] * q[0] + m[1] * q[1]) > 1e-3;
  if (!mid && lean) { m[0] = lean[0] - a[0]; m[1] = lean[1] - a[1]; }
  if (m[0] * q[0] + m[1] * q[1] < -1e-3) q = [-q[0], -q[1]];
  return path.map((p, i) => { const t = i / n, l = Fold.mix(a, b, t), s = Math.sin(Math.PI * t); return l.map((v, k) => v + (p[k] - v) * lift + (k === 2 ? 0.03 : 0) + (k < 2 ? q[k] * s * D * 0.2 : 0)); });
}
const less = (a, b) => a[0] < b[0] - 1e-6 || (Math.abs(a[0] - b[0]) < 1e-6 && a[1] < b[1]);
const overlap = (x, a, b) => !(less(b, x.a) || less(x.b, a));
function outline(d) {
  const r = d.r || 0.05, a = d.a || 0, c = Math.cos(a), s = Math.sin(a);
  if (d.s === 'line' || d.s === 'box') return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => [x * d.w / 2 * c - y * d.h / 2 * s, x * d.w / 2 * s + y * d.h / 2 * c]);
  return Array.from({ length: 40 }, (_, i) => {
    const t = i / 40 * Math.PI * 2;
    if (d.s === 'heart') return [r * Math.pow(Math.sin(t), 3) * -1, r * (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 16];
    return [r * Math.cos(t), r * Math.sin(t) * (d.s === 'oval' ? 0.72 : 1)];
  });
}
/* 每条边在开始和结束时画多深：纸边和折边深，摊平的旧折痕浅，还没折出来的不画 */
function edgeKinds(step, prev) {
  const S = step.facets, before = prev && prev.facets;
  const flat = (f, g, ps) => Math.sign(area(ps(f))) === Math.sign(area(ps(g)));
  return S.map(f => f.uv.map((u, k) => {
    const w = f.uv[(k + 1) % f.uv.length], mid = Fold.mix(u, w, 0.5), d = Fold.sub(w, u), L = Fold.len(d);
    if (L < 1e-6) return [0, 0];
    const n = [-d[1] / L * 1e-3, d[0] / L * 1e-3], out = [[mid[0] + n[0], mid[1] + n[1]], [mid[0] - n[0], mid[1] - n[1]]].find(p => !Fold.inside(p, f.uv, 0));
    const g = S.find(x => x !== f && Fold.inside(out, x.uv, 0));
    if (!g) return [0.8, 0.8];
    const fresh = !before || before.some(b => Fold.inside(mid, b.uv));
    const a0 = fresh ? 0 : flat(f, g, x => x.p0) ? 0.22 : 0.8;
    return [a0, step.flat && flat(f, g, x => x.p) ? 0.22 : 0.8];
  }));
}
function area(ps) { return ps.reduce((s, p, i) => { const q = ps[(i + 1) % ps.length]; return s + p[0] * q[1] - p[1] * q[0]; }, 0); }

/* 缩略图共用一个离屏画布 */
let shot;
function snapshot(model, no, t, { w = 480, h = 360, cues = false, view } = {}) {
  if (!shot) shot = new Stage(document.createElement('canvas'), { interactive: false, ratio: 1 });
  shot.setPaper(model.color, model.colorUp); shot.showCues = cues; shot.dimAmount = 0;
  /* 很小的图先画大一倍再缩小，线条才清楚 */
  const big = w < 300 ? 2 : 1;
  shot.renderer.setSize(w * big, h * big, false); shot.camera.aspect = w / h; shot.camera.updateProjectionMatrix();
  shot.setStep(model.steps[no], model.steps[no - 1]);
  if (t === 1 && !cues) { const s = model.steps[no]; tight(shot, s); }
  shot.setTime(t); shot.look(view, true); shot.render();
  let src = shot.canvas, k = big;
  while (k > 1) {
    const n = Math.max(1, k / 2), c = document.createElement('canvas'), g = c.getContext('2d');
    c.width = Math.round(w * n); c.height = Math.round(h * n); g.imageSmoothingQuality = 'high'; g.drawImage(src, 0, 0, c.width, c.height); src = c; k = n;
  }
  return src.toDataURL('image/webp', 0.9);
}
function tight(stage, s) {
  const ps = s.pose(1).flat().map(p => V3(p).applyQuaternion(stage.quat)), y = Math.min(...ps.map(p => p.y)), lo = new T3.Vector3(9, 9, 9), hi = new T3.Vector3(-9, -9, -9);
  ps.forEach(p => { p.y -= y; lo.min(p); hi.max(p); });
  stage.points = ps;
  stage.center = lo.clone().add(hi).multiplyScalar(0.5); stage.radius = Math.max(0.3, ...ps.map(p => p.distanceTo(stage.center))) * 1.04;
}
window.Viewer = { Stage, snapshot, VIEW };
})();
