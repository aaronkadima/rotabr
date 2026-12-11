// Parts kit: geometry helpers for a vehicle built part by part (a cart, a wagon, a carriage, a sled, a trailer).
// Metres, +X forward, +Y up, +Z right. A part file fills meshes (mk) with these helpers, then calls emit().
// build.mjs puts this file, the design's hardpoints.js and one part file into each recipe: nothing persists
// between two run_code calls, so every recipe carries its own copy.
// Every function that calls the Spline DSL is a `function` declaration, called from the top level or from another
// declaration: inside an arrow function or an array callback the calls lose their target, without an error.
const mk = () => ({ verts: [], idx: [], uvs: [] });
const vsub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const vadd = (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const vcross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const vdot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const vnorm = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const axisY = o => p => [o[0] + p[0], o[1] + p[1], o[2] + p[2]];
const axisX = o => p => [o[0] + p[1], o[1] + p[2], o[2] + p[0]];
const axisZ = o => p => [o[0] + p[2], o[1] + p[0], o[2] + p[1]];
// grid: fn(i, j) -> [x, y, z, u, v]; the normal is du x dv (flip reverses it); skip(i, j) leaves a hole
function grid(m, nu, nv, fn, flip, skip) {
  const base = m.verts.length / 3;
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const p = fn(i, j); m.verts.push(p[0], p[1], p[2]); m.uvs.push(p[3] || 0, p[4] || 0); }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    if (skip && skip(i, j)) continue;
    const a = base + j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1;
    if (flip) m.idx.push(a, c, b, b, c, d); else m.idx.push(a, b, c, b, d, c);
  }
}
// box: centre c, half sizes h, hard edges; T maps each point
function box(m, c, h, T) {
  const q = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  for (let a = 0; a < 3; a++) for (let s = -1; s <= 1; s += 2) {
    const b = (a + 1) % 3, d = (a + 2) % 3, base = m.verts.length / 3;
    for (let k = 0; k < 4; k++) {
      const p = [0, 0, 0]; p[a] = c[a] + s * h[a]; p[b] = c[b] + q[k][0] * h[b]; p[d] = c[d] + q[k][1] * h[d];
      const w = T ? T(p) : p; m.verts.push(w[0], w[1], w[2]); m.uvs.push(p[b], p[d]);
    }
    if (s > 0) m.idx.push(base, base + 1, base + 2, base, base + 2, base + 3); else m.idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
  }
}
// beam: a box whose side faces all carry v along its longest axis (wood grain runs with the timber)
function beam(m, c, h, T) {
  const n0 = m.uvs.length, L = h.indexOf(Math.max(h[0], h[1], h[2]));
  box(m, c, h, T);
  for (let a = 0; a < 3; a++) if ((a + 1) % 3 === L) for (let k = 0; k < 8; k++) {
    const q = n0 + (a * 8 + k) * 2, u = m.uvs[q]; m.uvs[q] = m.uvs[q + 1]; m.uvs[q + 1] = u;
  }
}
// rev: profile [s, r, smooth?] turned round local Y (s along Y). Open profiles run bottom to top, closed loops
// counter-clockwise with r to the right and s up. Knots are creases unless flagged smooth. facet: flat sides.
function rev(m, prof, segs, T, facet) {
  T = T || (p => p);
  const rings = [], strips = []; let len = 0, rmax = 0;
  prof.forEach((p, j) => {
    if (j) len += Math.hypot(p[0] - prof[j - 1][0], p[1] - prof[j - 1][1]);
    rmax = Math.max(rmax, p[1]); rings.push([p[0], p[1], len]);
    if (j) strips.push(rings.length - 2);
    if (j && j < prof.length - 1 && !p[2]) rings.push([p[0], p[1], len]);
  });
  const pt = (rg, i) => { const a = i / segs * Math.PI * 2; return T([rg[1] * Math.cos(a), rg[0], rg[1] * Math.sin(a)]); };
  const put = (rg, i) => { const w = pt(rg, i); m.verts.push(w[0], w[1], w[2]); m.uvs.push(i / segs * 6.2832 * rmax, rg[2]); };
  if (facet) {
    for (const k of strips) for (let i = 0; i < segs; i++) {
      const base = m.verts.length / 3; put(rings[k], i); put(rings[k], i + 1); put(rings[k + 1], i); put(rings[k + 1], i + 1);
      if (rings[k][1] > 0) m.idx.push(base, base + 2, base + 1);
      if (rings[k + 1][1] > 0) m.idx.push(base + 1, base + 2, base + 3);
    }
    return;
  }
  const base = m.verts.length / 3, w = segs + 1;
  for (const rg of rings) for (let i = 0; i <= segs; i++) put(rg, i);
  for (const k of strips) for (let i = 0; i < segs; i++) {
    const a = base + k * w + i, b = a + 1, c = a + w, d = c + 1;
    if (rings[k][1] > 0) m.idx.push(a, c, b);
    if (rings[k + 1][1] > 0) m.idx.push(b, c, d);
  }
}
// tube: round section along a polyline; r is a number or f(0..1); closed joins the ends, else capped
function tube(m, pts, r, segs, closed) {
  const n = pts.length, base = m.verts.length / 3, w = segs + 1; let nrm = null, len = 0;
  for (let k = 0; k < n; k++) {
    const prev = pts[k ? k - 1 : (closed ? n - 1 : 0)], next = pts[k < n - 1 ? k + 1 : (closed ? 0 : n - 1)];
    const t = vnorm(vsub(next, prev));
    if (!nrm) nrm = Math.abs(t[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    nrm = vnorm(vadd(nrm, t, -vdot(nrm, t)));
    const bin = vcross(t, nrm), rk = typeof r === 'function' ? r(k / (n - 1)) : r;
    if (k) { const d = vsub(pts[k], pts[k - 1]); len += Math.hypot(d[0], d[1], d[2]); }
    for (let i = 0; i <= segs; i++) {
      const a = i / segs * Math.PI * 2, ca = Math.cos(a) * rk, sa = Math.sin(a) * rk;
      m.verts.push(pts[k][0] + nrm[0] * ca + bin[0] * sa, pts[k][1] + nrm[1] * ca + bin[1] * sa, pts[k][2] + nrm[2] * ca + bin[2] * sa);
      m.uvs.push(i / segs * 6.2832 * rk, len);
    }
  }
  const rows = closed ? n : n - 1;
  for (let k = 0; k < rows; k++) for (let i = 0; i < segs; i++) {
    const a = base + k * w + i, b = a + 1, c = base + ((k + 1) % n) * w + i, d = c + 1; m.idx.push(a, b, c, b, d, c);
  }
  if (closed) return;
  for (let e = 0; e < 2; e++) {
    const cv = m.verts.length / 3, ring = base + (e ? n - 1 : 0) * w, p = pts[e ? n - 1 : 0];
    m.verts.push(p[0], p[1], p[2]); m.uvs.push(0, 0);
    for (let i = 0; i < segs; i++) { if (e) m.idx.push(cv, ring + i, ring + i + 1); else m.idx.push(cv, ring + i + 1, ring + i); }
  }
}
// ribbon: rectangular section along a polyline, width w along wdir, thickness t (number or f(0..1)), hard edges
function ribbon(m, pts, wdir, w, t) {
  const n = pts.length, sec = [];
  for (let k = 0; k < n; k++) {
    const tan = vnorm(vsub(pts[Math.min(k + 1, n - 1)], pts[Math.max(k - 1, 0)])), nr = vnorm(vcross(tan, wdir));
    const hw = w / 2, ht = (typeof t === 'function' ? t(k / (n - 1)) : t) / 2;
    sec.push([[-hw, -ht], [hw, -ht], [hw, ht], [-hw, ht]].map(q => vadd(vadd(pts[k], wdir, q[0]), nr, q[1])));
  }
  for (let f = 0; f < 4; f++) grid(m, 1, n - 1, (i, j) => { const p = sec[j][(f + i) % 4]; return [p[0], p[1], p[2], i * (f % 2 ? 1 : w), j * 0.05]; });
  for (let e = 0; e < 2; e++) {
    const base = m.verts.length / 3, s = sec[e ? n - 1 : 0], order = e ? [0, 1, 2, 3] : [0, 3, 2, 1];
    for (const k of order) { m.verts.push(s[k][0], s[k][1], s[k][2]); m.uvs.push(0, 0); }
    m.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
}
function mirZ(m) {
  const o = mk();
  for (let k = 0; k < m.verts.length; k += 3) o.verts.push(m.verts[k], m.verts[k + 1], -m.verts[k + 2]);
  o.uvs = m.uvs.slice();
  for (let k = 0; k < m.idx.length; k += 3) o.idx.push(m.idx[k], m.idx[k + 2], m.idx[k + 1]);
  return o;
}
function join(m, o) {
  const b = m.verts.length / 3;
  for (const v of o.verts) m.verts.push(v);
  for (const v of o.uvs) m.uvs.push(v);
  for (const v of o.idx) m.idx.push(v + b);
  return m;
}
// emit: one named mesh with its shared material. at: the mesh's own origin in metres (a wheel's hub, a hinge), so the
// object can spin or swing about it. tag: its motion role (body, gear, steer, wheel <id>), used to group it.
// AT (units) and UNIT come from build.mjs; PREFIX and MATERIALS from the design's hardpoints.js.
function emit(name, mat, m, at, tag) {
  const o = at || [0, 0, 0], W = [];
  for (let k = 0; k < m.verts.length; k += 3) W.push((m.verts[k] - o[0]) * UNIT, (m.verts[k + 1] - o[1]) * UNIT, (m.verts[k + 2] - o[2]) * UNIT);
  customMesh({ vertices: W, indices: m.idx, uvs: m.uvs });
  position({ x: AT[0] + o[0] * UNIT, y: AT[1] + o[1] * UNIT, z: AT[2] + o[2] * UNIT });
  useMat(mat); rename(PREFIX + name);
  if (typeof partTag === 'function') partTag(tag || 'body'); // only build.mjs defines it: the role goes to the finish recipe
}
// The first mesh that asks for a material creates the shared asset; the others link to it.
function useMat(key) {
  const name = PREFIX + key, m = MATERIALS[key];
  try { applyMaterial(name); return; } catch (e) { }
  color(m.color); shading({ category: 'physical', roughness: m.roughness, metalness: m.metalness }); createMaterial(name);
}
