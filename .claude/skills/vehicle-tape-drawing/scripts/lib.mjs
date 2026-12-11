// Geometry library for procedural vehicles. Pure functions, no imports: emit.mjs pastes these exact sources into
// every run_code recipe, so the recipes and the offline check run the same code.
// Units: metres. Axes: +Y up, +X to the nose, +Z to the car's right. Spline units = metres * design.unit.

function deepFreeze(o) {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.freeze(o);
    for (const k of Object.keys(o)) deepFreeze(o[k]);
  }
  return o;
}

// Shape-preserving (Fritsch-Carlson) cubic through (xs, ys): never overshoots between stations, so no bulge.
function monotone(xs, ys) {
  const n = xs.length, d = [], m = [];
  for (let i = 0; i < n - 1; i++) d.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]));
  for (let i = 0; i < n; i++) {
    if (i === 0) m.push(d[0]);
    else if (i === n - 1) m.push(d[n - 2]);
    else m.push(d[i - 1] * d[i] <= 0 ? 0 : 2 / (1 / d[i - 1] + 1 / d[i]));
  }
  return function (x) {
    if (x <= xs[0]) return ys[0];
    if (x >= xs[n - 1]) return ys[n - 1];
    let i = 0, j = n - 1;
    while (j - i > 1) { const k = (i + j) >> 1; if (xs[k] <= x) i = k; else j = k; }
    const h = xs[i + 1] - xs[i], t = (x - xs[i]) / h, s = 1 - t;
    return s * s * (1 + 2 * t) * ys[i] + t * t * (3 - 2 * t) * ys[i + 1] + h * (s * s * t * m[i] - s * t * t * m[i + 1]);
  };
}

// A station table {cols:[...], rows:[[x, ...], ...]} -> one monotone function per column, by column name.
function stationTable(tab) {
  const xs = tab.rows.map(r => r[0]), out = { x0: xs[0], x1: xs[xs.length - 1] };
  for (let c = 1; c < tab.cols.length; c++) out[tab.cols[c]] = monotone(xs, tab.rows.map(r => r[c]));
  return out;
}

// Half-section sampler. corners: [[z, y], ...] from the top centre (z = 0) outwards and down. Segment 0 is a crown
// parabola; every inner corner k has a fillet of size fillets[k] (0 = sharp) drawn as a quadratic Bezier.
// counts[k] = samples added for segment k, fc = samples added per fillet. The number of samples is fixed by the
// layout, so sample j sits on the same feature line (crease, seam) at every station.
function sectionSamples(corners, fillets, counts, fc, chamfer) {
  const pts = [[corners[0][0], corners[0][1]]];
  const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  const toward = (a, b, dist) => { const dz = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dz, dy) || 1; return [a[0] + dz / l * dist, a[1] + dy / l * dist]; };
  const crown = corners[0][1] - corners[1][1], zc = corners[1][0];
  let start = corners[0];
  for (let k = 0; k < corners.length - 1; k++) {
    const a = start, b = corners[k + 1], f = fillets[k + 1] || 0;
    const end = (f > 0 && k + 2 < corners.length) ? toward(b, a, f) : b;
    for (let i = 1; i <= counts[k]; i++) {
      const t = i / counts[k];
      if (k === 0) { const z = a[0] + (end[0] - a[0]) * t; pts.push([z, corners[0][1] - crown * (z / zc) * (z / zc)]); }
      else pts.push(lerp(a, end, t));
    }
    if (f > 0 && k + 2 < corners.length) {
      const exit = toward(b, corners[k + 2], f);
      for (let i = 1; i <= fc; i++) {
        const t = i / fc, s = 1 - t;
        // chamfer: a flat facet between the two tangent points (a crisp folded edge); otherwise a round fillet
        pts.push(chamfer ? [end[0] + (exit[0] - end[0]) * t, end[1] + (exit[1] - end[1]) * t] : [s * s * end[0] + 2 * s * t * b[0] + t * t * exit[0], s * s * end[1] + 2 * s * t * b[1] + t * t * exit[1]]);
      }
      start = exit;
    } else start = b;
  }
  return pts;
}

// Named sample indices of a layout (where each corner, or the middle of its fillet, lands).
function sectionIndex(names, fillets, counts, fc) {
  const idx = {};
  let j = 0;
  idx[names[0]] = 0;
  for (let k = 0; k < counts.length; k++) {
    j += counts[k];
    const f = fillets[k + 1] || 0, inner = k + 2 <= counts.length;
    if (f > 0 && inner) { idx[names[k + 1]] = j + fc / 2; j += fc; }
    else idx[names[k + 1]] = j;
  }
  idx.last = j;
  return idx;
}

// A section parameter from a design: a number, or a feature name with an optional sign and offset, read as plain
// arithmetic: "deckEdge", "-deckEdge", "roofEdge+1.2", "-roofEdge+1.5" (= -roofEdge + 1.5).
function sValue(idx, v) {
  if (typeof v === 'number') return v;
  let t = String(v), sign = 1, off = 0;
  if (t[0] === '-') { sign = -1; t = t.slice(1); }
  let k = 0;
  while (k < t.length && t[k] !== '+' && t[k] !== '-') k++;
  const name = t.slice(0, k);
  if (k < t.length) off = parseFloat(t.slice(k));
  if (idx[name] === undefined || isNaN(off)) throw new Error('Unknown section parameter "' + v + '"');
  return sign * idx[name] + off;
}

// Height of the opening cut over each axle (wheel arch or spat), or -1 where there is none.
function openingCut(axles, x) {
  let cut = -1;
  for (const a of axles) {
    const o = a.opening, R = a.radius + o.clearance, dx = Math.abs(x - a.x);
    if (dx >= R) continue;
    let h;
    if (o.type === 'arch') h = a.hub + Math.sqrt(R * R - dx * dx);
    else { const c = o.corner, e = R - c; h = dx <= e ? o.height : o.height - c + Math.sqrt(Math.max(0, c * c - (dx - e) * (dx - e))); }
    cut = Math.max(cut, h);
  }
  return cut;
}

// A loft: half-sections along X, mirrored to the left side through a signed sample parameter s in [-last, last].
// Sections are built once on a fixed grid along X (spec.grid metres, lazily, cached) and interpolated between:
// the cost of a call is bounded by the car's length, not by its vertex count (run_code allows 1M loop iterations).
// spec: { stations: fn(x) -> corners, layout: {names, fillets, counts, fc}, axles (or null), lip, x0, x1, grid }
function makeLoft(spec) {
  const L = spec.layout, idx = sectionIndex(L.names, L.fillets, L.counts, L.fc), cache = {}, G = spec.grid || 0.005;
  const K = Math.ceil((spec.x1 - spec.x0) / G - 1e-9);
  function gridColumn(k, cutOn) {
    const key = (cutOn ? 'c' : 'u') + k;
    if (cache[key]) return cache[key];
    const x = Math.min(spec.x0 + k * G, spec.x1), pts = sectionSamples(spec.stations(x), L.fillets, L.counts, L.fc, L.chamfer);
    const cut = cutOn && spec.axles ? openingCut(spec.axles, x) : -1;
    if (cut > pts[pts.length - 1][1]) {
      let m = 1;
      while (m < pts.length && pts[m][1] >= cut) m++;
      if (m < pts.length) {
        const a = pts[m - 1], b = pts[m], t = (a[1] - cut) / (a[1] - b[1]);
        const c = [a[0] + (b[0] - a[0]) * t, cut];
        for (let j = m; j < pts.length; j++) pts[j] = j === m ? c : [c[0] - spec.lip, c[1]];
      }
    }
    cache[key] = pts;
    return pts;
  }
  function locate(x) {
    const u = Math.max(0, Math.min(K, (x - spec.x0) / G)), k = Math.min(K - 1, Math.floor(u));
    return [k, u - k];
  }
  function column(x, cutOn) {
    const [k, f] = locate(x), a = gridColumn(k, cutOn), b = gridColumn(k + 1, cutOn), out = [];
    for (let j = 0; j < a.length; j++) out.push([a[j][0] + (b[j][0] - a[j][0]) * f, a[j][1] + (b[j][1] - a[j][1]) * f]);
    return out;
  }
  function point(x, s, cutOn) {
    const [k, f] = locate(x), A = gridColumn(k, cutOn), B = gridColumn(k + 1, cutOn);
    const a = Math.abs(s), j = Math.min(Math.floor(a), idx.last - 1), t = a - j;
    const z0 = A[j][0] + (A[j + 1][0] - A[j][0]) * t, y0 = A[j][1] + (A[j + 1][1] - A[j][1]) * t;
    const z1 = B[j][0] + (B[j + 1][0] - B[j][0]) * t, y1 = B[j][1] + (B[j + 1][1] - B[j][1]) * t;
    const z = z0 + (z1 - z0) * f, y = y0 + (y1 - y0) * f;
    return [x, y, s < 0 ? -z : z];
  }
  // Outward normal of the UNCUT surface: cut edges keep the panel's shading (no dark seams at the arches).
  function normal(x, s) {
    const e = G, ds = 0.2;
    const px0 = point(x - e, s, false), px1 = point(x + e, s, false);
    const ps0 = point(x, s - ds, false), ps1 = point(x, s + ds, false);
    const dx = [2 * e, px1[1] - px0[1], px1[2] - px0[2]], dS = [ps1[0] - ps0[0], ps1[1] - ps0[1], ps1[2] - ps0[2]];
    const n = [dS[1] * dx[2] - dS[2] * dx[1], dS[2] * dx[0] - dS[0] * dx[2], dS[0] * dx[1] - dS[1] * dx[0]];
    const l = Math.hypot(n[0], n[1], n[2]) || 1;
    return [n[0] / l, n[1] / l, n[2] / l];
  }
  return { idx, column, point, normal, x0: spec.x0, x1: spec.x1 };
}

// Body loft from a design: corners top centre, deck edge, shoulder, lower edge (metal ends), bottom (sill ends).
function bodyLoft(D) {
  const T = stationTable(D.body), B = D.bodyLayout;
  const stations = x => [
    [0, T.deck(x)],
    [T.deckHalf(x), T.deck(x) - D.crown],
    [T.half(x), T.shoulder(x)],
    [T.lowerHalf(x), T.lower(x)],
    [T.bottomHalf(x), T.bottom(x)],
  ];
  return makeLoft({ stations, layout: B, axles: D.axles, lip: D.panels.archLip, x0: T.x0, x1: T.x1 });
}

// Cabin (greenhouse) loft: top centre, roof edge, belt. The belt sits on the body deck, sunk by cabin.sink.
function cabinLoft(D) {
  const T = stationTable(D.cabin), body = stationTable(D.body), C = D.cabinLayout;
  const stations = x => {
    const deckAt = z => body.deck(x) - D.crown * (z / body.deckHalf(x)) * (z / body.deckHalf(x));
    const bh = T.beltHalf(x), belt = deckAt(bh) - D.cabinSink, top = Math.max(T.top(x), belt + 0.002);
    const th = Math.min(T.topHalf(x), bh);
    return [[0, top], [th, top - Math.min(D.cabinCrown, (top - belt) * 0.3)], [bh, belt]];
  };
  return makeLoft({ stations, layout: C, axles: null, lip: 0, x0: T.x0, x1: T.x1 });
}

// One panel of a loft as customMesh data (metres). p: {x0, x1, s0, s1, slant0?, slant1?} where a slant
// {k, h} makes that x-border a line x = x0 + k * (height - h) (door shut lines). opt: {step, gap, lip, inset, cut}.
// Internal borders shrink by gap/2 and fold inward by `lip` (the return lip over a recessed gasket).
function panelMesh(loft, p, opt) {
  const cut = opt.cut !== false, gap = opt.gap || 0, lip = opt.lip || 0, inset = opt.inset || 0, bevel = opt.bevel || 0;
  const xa = p.x0 > loft.x0 + 1e-6 ? gap / 2 : 0, xb = p.x1 < loft.x1 - 1e-6 ? gap / 2 : 0;
  const mid = (p.x0 + p.x1) / 2;
  const segLen = s => { const a = loft.point(mid, s, false), b = loft.point(mid, s + (s < loft.idx.last - 1 ? 1 : -1), false); return Math.hypot(a[1] - b[1], a[2] - b[2]) || 1; };
  const sa = p.s0 > -loft.idx.last + 1e-6 ? (gap / 2) / segLen(p.s0) : 0, sb = p.s1 < loft.idx.last - 1e-6 ? (gap / 2) / segLen(p.s1) : 0;
  const s0 = p.s0 + sa, s1 = p.s1 - sb;
  const vs = [s0];
  for (let j = Math.floor(s0) + 1; j < s1; j++) vs.push(j);
  vs.push(s1);
  // A slanted border: x = base + k * (height - h), solved by fixed-point iteration, then moved by the gap.
  const border = (b, base, shift, s) => {
    let x = base;
    for (let it = 0; it < 4; it++) x = base + b.k * (loft.point(x, s, false)[1] - b.h);
    return x + shift;
  };
  const nu = Math.max(1, Math.ceil((p.x1 - p.x0) / opt.step));
  const ends = s => [p.slant0 ? border(p.slant0, p.x0, xa, s) : p.x0 + xa, p.slant1 ? border(p.slant1, p.x1, -xb, s) : p.x1 - xb];
  // A wrap crease gets a column of its own in every row (column nf), so no triangle straddles it: crossing the grid
  // diagonally, the fold showed as a staircase.
  const fold = opt.flat && opt.wrap ? s => Math.min(Math.max(border(opt.wrap, opt.wrap.x, 0, s), ends(s)[0]), ends(s)[1]) : null;
  const sm = vs[vs.length >> 1], nf = fold ? Math.max(1, Math.min(nu - 1, Math.round(nu * (fold(sm) - ends(sm)[0]) / (ends(sm)[1] - ends(sm)[0])))) : 0;
  const core = [];
  for (let j = 0; j < vs.length; j++) {
    const s = vs[j], [xl, xr] = ends(s), xf = fold ? fold(s) : 0;
    const row = [];
    for (let i = 0; i <= nu; i++) {
      const x = !fold ? xl + (xr - xl) * i / nu : i <= nf ? xl + (xf - xl) * i / nf : xf + (xr - xf) * (i - nf) / (nu - nf);
      const q = loft.point(x, s, cut), n = loft.normal(x, s);
      row.push({ q: [q[0] - n[0] * inset, q[1] - n[1] * inset, q[2] - n[2] * inset], n });
    }
    core.push(row);
  }
  // flat: the panel's outer face becomes one vertical plane at its widest point (a slab standing off the body, like a
  // haunch pod), with its return lip hidden inside the body. Per column, so slanted edges keep their lean.
  // wrap {x, k, h, t}: the flat face is one plane for the whole panel, folded along a slanted crease
  // (x + k * (y - h), as a slant) into a facet that turns in by t per unit length behind it: a pod that wraps round
  // the tail corner. The body's stations must taper at the same rate behind the same crease (the check compares them).
  if (opt.flat && opt.wrap) {
    const w = opt.wrap, nl = Math.hypot(w.t, w.t * w.k, 1);
    let zf = 0;
    for (const row of core) for (const c of row) zf = Math.max(zf, Math.abs(c.q[2]));
    for (const row of core) row.forEach((c, i) => {
      const sg = c.q[2] < 0 ? -1 : 1, behind = i < nf ? Math.max(0, w.x + w.k * (c.q[1] - w.h) - c.q[0]) : 0;
      c.q = [c.q[0], c.q[1], sg * (zf - w.t * behind)];
      c.n = i < nf ? [-w.t / nl, w.t * w.k / nl, sg / nl] : [0, 0, sg];
    });
  } else if (opt.flat) for (let i = 0; i < core[0].length; i++) {
    let zf = 0;
    for (const row of core) zf = Math.max(zf, Math.abs(row[i].q[2]));
    for (const row of core) { const c = row[i], sg = c.q[2] < 0 ? -1 : 1; c.q = [c.q[0], c.q[1], sg * zf]; c.n = [0, 0, sg]; }
  }
  // The return ring around the panel: one row of vertices pushed in by lip. With bevel, two rows: a copy of the edge
  // carrying the chamfer's normal, then the bevelled return, so the chamfer is a flat facet with a crisp edge (one
  // shared row blended the face's normal into it and the edge read soft, like a cushion).
  const J = vs.length, I = nu + 1, ring = lip > 0 ? (bevel ? 2 : 1) : 0, W = I + 2 * ring, H = J + 2 * ring;
  const V = [], N = [], X = [];
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const ci = Math.min(I - 1, Math.max(0, i - ring)), cj = Math.min(J - 1, Math.max(0, j - ring)), c = core[cj][ci];
    const dI = i < ring ? ring - i : i >= W - ring ? i - (W - ring - 1) : 0, dJ = j < ring ? ring - j : j >= H - ring ? j - (H - ring - 1) : 0;
    const d = Math.max(dI, dJ);
    if (!d) { V.push(c.q[0], c.q[1], c.q[2]); N.push(c.n[0], c.n[1], c.n[2]); continue; }
    const inI = Math.min(I - 1, Math.max(0, ci + (i < ring ? 1 : i >= W - ring ? -1 : 0))), inJ = Math.min(J - 1, Math.max(0, cj + (j < ring ? 1 : j >= H - ring ? -1 : 0)));
    const m = core[inJ][inI].q, t = [c.q[0] - m[0], c.q[1] - m[1], c.q[2] - m[2]], tl = Math.hypot(t[0], t[1], t[2]) || 1, u = t.map(v => v / tl);
    // bevel (m): the return leans out by that much as it goes in, a chamfer that catches a highlight; not on the bottom
    // edge (over a wheel opening it would hang towards the tyre). Without it the return is square and reads as no edge.
    const bv = bevel && j < H - ring ? bevel : 0;
    const bn = bv ? [u[0] * lip + c.n[0] * bv, u[1] * lip + c.n[1] * bv, u[2] * lip + c.n[2] * bv] : u, bl = Math.hypot(...bn) || 1;
    if (d < ring) V.push(c.q[0], c.q[1], c.q[2]);
    else V.push(c.q[0] + u[0] * bv - c.n[0] * lip, c.q[1] + u[1] * bv - c.n[1] * lip, c.q[2] + u[2] * bv - c.n[2] * lip);
    N.push(bn[0] / bl, bn[1] / bl, bn[2] / bl);
  }
  for (let j = 0; j < H - 1; j++) for (let i = 0; i < W - 1; i++) {
    const a = j * W + i, b = a + 1, c = a + W, d = c + 1;
    X.push(a, c, b, b, c, d);
  }
  return { vertices: V, normals: N, indices: X };
}

// Flat end cap (nose or tail face) closing a loft's full section at x, facing +X (dir 1) or -X (dir -1).
function capMesh(loft, x, dir, cut) {
  const last = loft.idx.last, V = [], N = [], X = [];
  let cy = 0, cnt = 0;
  for (let s = -last; s <= last; s++) { const q = loft.point(x, s, cut); V.push(q[0], q[1], q[2]); N.push(dir, 0, 0); cy += q[1]; cnt++; }
  V.push(x, cy / cnt, 0); N.push(dir, 0, 0);
  for (let i = 0; i < cnt - 1; i++) dir > 0 ? X.push(cnt, i, i + 1) : X.push(cnt, i + 1, i);
  dir > 0 ? X.push(cnt, cnt - 1, 0) : X.push(cnt, 0, cnt - 1);
  return { vertices: V, normals: N, indices: X };
}

// Surface of revolution around the Z axis (a wheel's axle). profile: [[r, z], ...] walked from the outer face
// (+z) outwards, over the rim of the part, back to the inner face. side +1 faces +Z (right wheel), -1 mirrors it
// for the left wheel (winding flipped so normals stay outward).
function revolve(profile, segs, side) {
  const V = [], X = [], P = profile.length;
  for (let k = 0; k <= segs; k++) {
    const a = k / segs * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    for (const [r, z] of profile) V.push(r * c, r * s, z * side);
  }
  for (let k = 0; k < segs; k++) for (let i = 0; i < P - 1; i++) {
    const a = k * P + i, b = a + 1, c = a + P, d = c + 1;
    side > 0 ? X.push(a, b, c, b, d, c) : X.push(a, c, b, b, c, d);
  }
  return { vertices: V, indices: X };
}

// Rectangular frame (a lamp housing or a vent surround) in the YZ plane at x, facing +X (dir 1) or -X.
// outer/inner: [halfWidthZ, halfHeightY]; depth: how far it reaches back into the body.
function frameMesh(x, cy, cz, outer, inner, depth, dir) {
  const V = [], X = [];
  const ring = (hw, hh, xx) => [[xx, cy - hh, cz - hw], [xx, cy - hh, cz + hw], [xx, cy + hh, cz + hw], [xx, cy + hh, cz - hw]];
  const rings = [ring(outer[0], outer[1], x), ring(inner[0], inner[1], x), ring(inner[0], inner[1], x - dir * depth)];
  for (const r of rings) for (const p of r) V.push(p[0], p[1], p[2]);
  const quad = (a, b, c, d) => dir > 0 ? X.push(a, b, c, a, c, d) : X.push(a, c, b, a, d, c);
  for (let i = 0; i < 4; i++) {
    const n = (i + 1) % 4;
    quad(i, n, 4 + n, 4 + i);
    quad(4 + i, 4 + n, 8 + n, 8 + i);
  }
  return { vertices: V, indices: X };
}

// A surround standing proud of an end face: outer wall from the face out by depth, a front face, an inner wall back
// to the face. Set round a lamp, it makes the lamp read recessed under a lip of body colour.
function bezelMesh(x, cy, cz, outer, inner, depth, dir) {
  const V = [], X = [];
  const ring = (hw, hh, xx) => [[xx, cy - hh, cz - hw], [xx, cy - hh, cz + hw], [xx, cy + hh, cz + hw], [xx, cy + hh, cz - hw]];
  const xb = x - dir * depth, rings = [ring(outer[0], outer[1], xb), ring(outer[0], outer[1], x), ring(inner[0], inner[1], x), ring(inner[0], inner[1], xb)];
  for (const r of rings) for (const p of r) V.push(p[0], p[1], p[2]);
  const quad = (a, b, c, d) => dir > 0 ? X.push(a, b, c, a, c, d) : X.push(a, c, b, a, d, c);
  for (let r = 0; r < 3; r++) for (let i = 0; i < 4; i++) { const n = (i + 1) % 4, a = 4 * r, b = 4 * (r + 1); quad(a + i, a + n, b + n, b + i); }
  return { vertices: V, indices: X };
}

// Lamps as built: one with mirror: true becomes a right and a left copy at +z and -z (a pair of vents).
function lampList(D) {
  return D.lamps.flatMap(l => l.mirror ? [Object.assign({}, l, { name: l.name + ' R', z: l.z }), Object.assign({}, l, { name: l.name + ' L', z: -l.z })] : [l]);
}

// Scale metres to Spline units and move to the build origin; returns customMesh-ready arrays.
function toUnits(m, D, origin) {
  const u = D.unit, V = [];
  for (let i = 0; i < m.vertices.length; i += 3) V.push(origin[0] + m.vertices[i] * u, origin[1] + m.vertices[i + 1] * u, origin[2] + m.vertices[i + 2] * u);
  const out = { vertices: V, indices: m.indices };
  if (m.normals) out.normals = m.normals;
  return out;
}

// ---- Part builders: pure, return items {name, material, mesh} or {name, material, prim, params, at, rot}. ----

function moveMesh(m, dx, dy, dz) {
  const V = m.vertices.slice();
  for (let i = 0; i < V.length; i += 3) { V[i] += dx; V[i + 1] += dy; V[i + 2] += dz; }
  const out = { vertices: V, indices: m.indices };
  if (m.normals) out.normals = m.normals;
  return out;
}

// The point on a loft's right side at height h for station x, searching s in [sa, sb] (height falls with s).
function surfaceAt(loft, x, h, sa, sb) {
  let a = sa, b = sb;
  for (let it = 0; it < 14; it++) { const m = (a + b) / 2; if (loft.point(x, m, true)[1] > h) a = m; else b = m; }
  return (a + b) / 2;
}

function panelItems(loft, list, P, cut) {
  const items = [];
  for (const p of list) {
    const s0 = sValue(loft.idx, p.s0), s1 = sValue(loft.idx, p.s1);
    const opt = { step: P.step, gap: p.gap !== undefined ? p.gap : P.gap, lip: p.lip !== undefined ? p.lip : P.lip, inset: -(p.lift || 0), cut, flat: !!p.flat, bevel: p.bevel || 0, wrap: p.wrap };
    const sides = p.mirror ? [['R', s0, s1], ['L', -s1, -s0]] : [['', s0, s1]];
    for (const [tag, a, b] of sides) {
      const spec = { x0: p.x0, x1: p.x1, s0: a, s1: b, slant0: p.slant0, slant1: p.slant1 };
      items.push({ name: p.name + (tag ? ' ' + tag : ''), material: p.material, mesh: panelMesh(loft, spec, opt) });
    }
  }
  return items;
}

function wheelLiner(D, body, a, side) {
  const R = a.radius + a.opening.clearance + 0.005, col = body.column(a.x, false);
  let zo = 9;
  for (const q of col) if (q[1] >= a.hub && q[1] <= a.hub + R) zo = Math.min(zo, q[0]);
  zo -= 0.012;
  const zi = a.halfTrack - a.width / 2 - 0.04, V = [], X = [], n = 24;
  // Under a spat the body stops at the opening height: an arc running below it hung out as dark fangs, so it starts there.
  const t0 = a.opening.type === 'spat' ? Math.asin(Math.max(-1, Math.min(1, (a.opening.height - 0.01 - a.hub) / R))) * 180 / Math.PI : -15;
  for (let k = 0; k <= n; k++) {
    const t = (t0 + (180 - 2 * t0) * k / n) * Math.PI / 180, x = a.x + R * Math.cos(t), y = a.hub + R * Math.sin(t);
    V.push(x, y, side * zi, x, y, side * zo);
  }
  // Both windings: the liner is a thin open shell, seen from inside the arch and from below.
  for (let k = 0; k < n; k++) { const i = 2 * k; X.push(i, i + 1, i + 2, i + 2, i + 1, i + 3, i, i + 2, i + 1, i + 2, i + 3, i + 1); }
  return { vertices: V, indices: X };
}

function wheelItems(D, a, side, tag) {
  const R = a.radius, rr = a.rimRadius, w = a.width / 2, sh = 0.035, items = [];
  const hub = [a.x, a.hub, side * a.halfTrack], z = v => side * v;
  const tyre = [[rr + 0.005, w - 0.018], [rr + 0.02, w - 0.004], [rr + 0.05, w + 0.004], [R - 0.08, w + 0.006], [R - sh - 0.004, w + 0.002]];
  for (let i = 0; i <= 4; i++) { const t = i / 4 * Math.PI / 2; tyre.push([R - sh + sh * Math.sin(t), w - sh + sh * Math.cos(t)]); }
  tyre.push([R, w * 0.4], [R, 0], [R, -w * 0.4]);
  const half = tyre.slice().reverse().map(([r, zz]) => [r, -zz]);
  // Closed loops (the last point returns to the first along the rim seat): watertight solids.
  const tyreProfile = tyre.concat(half.slice(half.findIndex(p => p[1] < -w * 0.4 - 1e-9)), [tyre[0]]);
  // dish (m): a deep-dish rim, a wide polished lip face, then a conical barrel down to spokes set dish metres in.
  // faceTo: where the spoke face ends with darkBarrel (measured on the reference: 0.64 of the rim radius, then a
  // near-black step to the lip at 0.74; that black ring is what makes a wide polished lip read as a rim, not a whitewall).
  const dish = a.dish || 0, rs = dish ? rr * (a.darkBarrel ? a.faceTo || 0.64 : 0.74) : rr * 0.79;
  const lip = dish
    ? [[rs, w - dish - 0.012], [rs + 0.004, w - dish], [rr * 0.86, w + 0.004], [rr * 0.88, w + 0.010], [rr + 0.002, w + 0.010], [rr + 0.008, w + 0.002], [rr + 0.004, w - 0.012], [rr - 0.012, w - 0.03], [rs + 0.01, w - dish - 0.02]]
    : [[rr * 0.78, w - 0.05], [rr * 0.80, w - 0.045], [rr - 0.03, w - 0.004], [rr - 0.012, w + 0.008], [rr + 0.002, w + 0.010], [rr + 0.008, w + 0.002], [rr + 0.004, w - 0.012], [rr - 0.012, w - 0.03]];
  // darkBarrel: the dish's cone in the spokes' dark finish, only the outer lip polished (the reference's wheels read
  // as a thin bright ring around a dark face; an all-polished dish read as a big silver disc).
  // The polished lip spans lipFrom..1 of the rim radius (default 0.8; the reference measures 0.74), its face dished down
  // into the black step and rolled at the edge, so it reflects bands of the studio (a flat face read as a whitewall); inside it the dark barrel drops almost
  // straight down to the spokes, a deep step.
  const lf = a.lipFrom || 0.8;
  const barrel = dish && a.darkBarrel ? [[rs, w - dish - 0.012], [rs + 0.004, w - dish], [rr * (lf - 0.02), w - 0.002], [rr * (lf - 0.01), w - 0.012], [rs + 0.01, w - dish - 0.02]] : null;
  const lipRing = barrel ? [[rr * (lf - 0.02), w - 0.002], [rr * lf, w], [rr * (lf + 1) / 2, w + 0.008], [rr * 0.97, w + 0.012], [rr + 0.002, w + 0.009], [rr + 0.008, w + 0.002], [rr + 0.004, w - 0.012], [rr - 0.012, w - 0.03], [rr * (lf - 0.01), w - 0.012]] : lip;
  lipRing.push(lipRing[0]);
  if (barrel) barrel.push(barrel[0]);
  // With darkBarrel the back closes only outside the brake disc, which then shows between the spokes.
  const back = [[barrel ? 0.185 : 0.03, w - 0.12], [rr - 0.005, w - 0.12]];
  items.push({ name: 'Wheel ' + tag + ' Tyre', material: 'rubber', mesh: moveMesh(revolve(tyreProfile, 72, side), hub[0], hub[1], hub[2]) });
  items.push({ name: 'Wheel ' + tag + ' Rim Lip', material: 'rimLip', mesh: moveMesh(revolve(lipRing, 72, side), hub[0], hub[1], hub[2]) });
  if (barrel) items.push({ name: 'Wheel ' + tag + ' Rim Barrel', material: 'gasket', mesh: moveMesh(revolve(barrel, 72, side), hub[0], hub[1], hub[2]) });
  items.push({ name: 'Wheel ' + tag + ' Rim Back', material: 'gasket', mesh: moveMesh(revolve(back, 48, side), hub[0], hub[1], hub[2]) });
  const r0 = 0.05, r1 = rs, rm = (r0 + r1) / 2, sz = dish ? w - dish - 0.004 : w - 0.062;
  // With darkBarrel the spokes fan out: narrow at the hub, wide at the rim (the reference's five-spoke), as a prism
  // with one normal per face so each facet catches the studio on its own.
  const spoke = (t) => {
    const sw = a.spokeWidth || 0.062, hw0 = sw * 0.33, hw1 = sw * 0.6, d = 0.0175, c = Math.cos(t), s = Math.sin(t);
    const P = (r, h, zz) => [hub[0] + r * c - h * s, hub[1] + r * s + h * c, hub[2] + z(sz + zz)];
    const q = [P(r0, -hw0, d), P(r1, -hw1, d), P(r1, hw1, d), P(r0, hw0, d), P(r0, -hw0, -d), P(r1, -hw1, -d), P(r1, hw1, -d), P(r0, hw0, -d)];
    const V = [], N = [], X = [], ctr = P(rm, 0, 0);
    for (const f of [[0, 1, 2, 3], [7, 6, 5, 4], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]]) {
      const [a0, b0, c0] = f.map(i => q[i]), u = b0.map((v, i) => v - a0[i]), w2 = c0.map((v, i) => v - a0[i]);
      let n = [u[1] * w2[2] - u[2] * w2[1], u[2] * w2[0] - u[0] * w2[2], u[0] * w2[1] - u[1] * w2[0]];
      const m = f.reduce((acc, i) => acc.map((v, j) => v + q[i][j] / 4), [0, 0, 0]), l = Math.hypot(...n) || 1;
      const out = n[0] * (m[0] - ctr[0]) + n[1] * (m[1] - ctr[1]) + n[2] * (m[2] - ctr[2]) >= 0;
      n = n.map(v => (out ? v : -v) / l);
      const base = V.length / 3;
      for (const i of f) { V.push(...q[i]); N.push(...n); }
      out ? X.push(base, base + 1, base + 2, base, base + 2, base + 3) : X.push(base, base + 2, base + 1, base, base + 3, base + 2);
    }
    return { vertices: V, normals: N, indices: X };
  };
  for (let k = 0; k < 5; k++) {
    const ang = 90 + k * 72, t = ang * Math.PI / 180;
    if (barrel) items.push({ name: 'Wheel ' + tag + ' Spoke ' + (k + 1), material: 'rimFace', mesh: spoke(t) });
    else items.push({ name: 'Wheel ' + tag + ' Spoke ' + (k + 1), material: 'rimFace', prim: 'Cube', params: { width: r1 - r0, height: a.spokeWidth || 0.062, depth: 0.035 },
      at: [hub[0] + rm * Math.cos(t), hub[1] + rm * Math.sin(t), hub[2] + z(sz)], rot: { z: ang } });
  }
  // With darkBarrel the hub is dark too, with five polished lug nuts and a small centre cap (a white disc read as a
  // hole in the wheel).
  items.push({ name: 'Wheel ' + tag + ' Hub Cap', material: barrel ? 'rimFace' : 'rimLip', prim: 'Cylinder', params: { radius: 0.05, height: 0.03 }, at: [hub[0], hub[1], hub[2] + z(sz + 0.017)], rot: { x: 90 } });
  if (barrel) {
    items.push({ name: 'Wheel ' + tag + ' Centre Cap', material: 'rimLip', prim: 'Cylinder', params: { radius: 0.02, height: 0.01 }, at: [hub[0], hub[1], hub[2] + z(sz + 0.036)], rot: { x: 90 } });
    for (let k = 0; k < 5; k++) {
      const t = (126 + k * 72) * Math.PI / 180;
      items.push({ name: 'Wheel ' + tag + ' Lug ' + (k + 1), material: 'rimLip', prim: 'Cylinder', params: { radius: 0.008, height: 0.012 }, at: [hub[0] + 0.034 * Math.cos(t), hub[1] + 0.034 * Math.sin(t), hub[2] + z(sz + 0.036)], rot: { x: 90 } });
    }
  }
  items.push({ name: 'Wheel ' + tag + ' Brake Disc', material: 'brake', prim: 'Cylinder', params: { radius: 0.175, height: 0.028 }, at: [hub[0], hub[1], hub[2] + z(w - 0.15)], rot: { x: 90 } });
  const ct = 125 * Math.PI / 180;
  items.push({ name: 'Wheel ' + tag + ' Caliper', material: 'trim', prim: 'Cube', params: { width: 0.11, height: 0.07, depth: 0.06 },
    at: [hub[0] + 0.165 * Math.cos(ct) * (a.x > 0 ? 1 : -1), hub[1] + 0.165 * Math.sin(ct), hub[2] + z(w - 0.13)], rot: { z: a.x > 0 ? -35 : 35 } });
  return items;
}

function lampItems(D, body, lamp) {
  const dir = lamp.end === 'nose' ? 1 : -1, xe = dir > 0 ? body.x1 : body.x0, items = [], z = lamp.z || 0;
  const inner = [lamp.halfWidth - 0.012, lamp.innerHalfHeight];
  items.push({ name: lamp.name + ' Housing', material: 'trim', mesh: frameMesh(xe + dir * 0.012, lamp.y, z, [lamp.halfWidth, lamp.halfHeight], inner, 0.012, dir) });
  items.push({ name: lamp.name + ' Emitter', material: lamp.material, prim: 'Cube', params: { width: 0.003, height: 2 * inner[1], depth: 2 * inner[0] }, at: [xe + dir * 0.0025, lamp.y, z] });
  // Only a light has a lens: over an opening (a vent in gasket black) the clear lens greys the black out.
  if ((D.materials[lamp.material] || {}).emissive) items.push({ name: lamp.name + ' Lens', material: 'lens', prim: 'Cube', params: { width: 0.002, height: 2 * inner[1], depth: 2 * inner[0] }, at: [xe + dir * 0.009, lamp.y, z] });
  if (lamp.bezel) {
    const b = lamp.bezel, d = 0.012 + b.depth;
    items.push({ name: lamp.name + ' Bezel', material: b.material || 'paint', mesh: bezelMesh(xe + dir * d, lamp.y, z, [lamp.halfWidth + b.width, lamp.halfHeight + b.width], [lamp.halfWidth, lamp.halfHeight], d, dir) });
  }
  // glow (0..1): a transparent plane just in front of the housing that the shader document turns into the lamp's
  // halo on its dark panel (a real LED bar lights its surround; a bare emissive strip reads as red paint).
  if (lamp.glow) items.push({ name: lamp.name + ' Glow', material: 'lens', prim: 'Cube', params: { width: 0.002, height: 2 * lamp.halfHeight, depth: 2 * lamp.halfWidth }, at: [xe + dir * 0.014, lamp.y, z] });
  // Optional horizontal slats across the opening (an intake grille), set a few mm behind the housing's face.
  for (let k = 0; k < (lamp.slats || 0); k++) {
    const y = lamp.y - inner[1] + 2 * inner[1] * (k + 1) / (lamp.slats + 1);
    items.push({ name: lamp.name + ' Slat ' + (k + 1), material: 'trim', prim: 'Cube', params: { width: 0.02, height: 0.006, depth: 2 * inner[0] }, at: [xe + dir * 0.004, y, z] });
  }
  if (lamp.splitter) {
    const sp = lamp.splitter;
    items.push({ name: lamp.name + ' Splitter', material: 'trim', prim: 'Cube', params: { width: sp.depth, height: sp.thickness, depth: 2 * sp.halfWidth }, at: [xe + dir * (sp.depth / 2 - sp.inset), sp.y, 0] });
  }
  return items;
}

function ventItems(D, body) {
  const v = D.vents, items = [], sa = body.idx.shoulder, sb = body.idx.lower;
  for (const side of [1, -1]) {
    const V = [], X = [];
    v.heights.forEach((h, k) => {
      const xs = [], x0 = v.x0 + v.taper * k;
      for (let x = x0; x < v.x1; x += 0.02) xs.push(x);
      xs.push(v.x1);
      const base = V.length / 3;
      for (const x of xs) for (const hh of [h + v.halfHeight, h - v.halfHeight]) {
        const s = surfaceAt(body, x, hh, sa, sb), q = body.point(x, s, true), n = body.normal(x, s);
        V.push(q[0] + n[0] * 0.0015, q[1] + n[1] * 0.0015, side * (q[2] + n[2] * 0.0015));
      }
      for (let i = 0; i < xs.length - 1; i++) {
        const a = base + 2 * i, b = a + 1, c = a + 2, d = a + 3;
        side > 0 ? X.push(a, b, c, c, b, d) : X.push(a, c, b, c, d, b);
      }
    });
    items.push({ name: 'Side Vent ' + (side > 0 ? 'R' : 'L'), material: 'gasket', mesh: { vertices: V, indices: X } });
    // blade {h, out}: a body-coloured louvre under each slot, its top edge standing out from the skin, so the slot
    // reads as a deep cut with a lit lip (the reference's louvres), not as a painted line.
    if (v.blade) {
      const B = [], Y = [];
      v.heights.forEach((h, k) => {
        const xs = [], x0 = v.x0 + v.taper * k;
        for (let x = x0; x < v.x1; x += 0.02) xs.push(x);
        xs.push(v.x1);
        const base = B.length / 3, top = h - v.halfHeight;
        for (const x of xs) for (const [hh, off] of [[top, v.blade.out], [top - v.blade.h, 0.001]]) {
          const s = surfaceAt(body, x, hh, sa, sb), q = body.point(x, s, true), n = body.normal(x, s);
          B.push(q[0] + n[0] * off, q[1] + n[1] * off, side * (q[2] + n[2] * off));
        }
        for (let i = 0; i < xs.length - 1; i++) {
          const a = base + 2 * i, b = a + 1, c = a + 2, d = a + 3;
          side > 0 ? Y.push(a, b, c, c, b, d) : Y.push(a, c, b, c, d, b);
        }
      });
      items.push({ name: 'Side Vent Blades ' + (side > 0 ? 'R' : 'L'), material: 'paint', mesh: { vertices: B, indices: Y } });
    }
  }
  return items;
}

function louvreItems(D, cabin) {
  const L = D.louvres, span = sValue(cabin.idx, L.halfSpan), V = [], X = [];
  for (let k = 0; k < L.count; k++) {
    const xc = L.x0 + (L.x1 - L.x0) * k / (L.count - 1), base = V.length / 3, cols = [];
    for (let s = -span; s <= span + 1e-9; s += 1) cols.push(s);
    const rows = [[xc - L.halfDepth, 0.002], [xc - L.halfDepth, L.lift], [xc + L.halfDepth, L.lift], [xc + L.halfDepth, 0.002]];
    for (const [x, lift] of rows) for (const s of cols) { const q = cabin.point(x, s, false), n = cabin.normal(x, s); V.push(q[0] + n[0] * lift, q[1] + n[1] * lift, q[2] + n[2] * lift); }
    const C = cols.length;
    for (let r = 0; r < 3; r++) for (let i = 0; i < C - 1; i++) { const a = base + r * C + i, b = a + 1, c = a + C, d = c + 1; X.push(a, b, c, c, b, d); }
  }
  return [{ name: 'Rear Louvres', material: 'trim', mesh: { vertices: V, indices: X } }];
}

function handleItems(D, body) {
  const h = D.handle, items = [], sa = body.idx.deckEdge, sb = body.idx.shoulder;
  for (const side of [1, -1]) {
    const V = [];
    for (const hh of [h.y + h.halfHeight, h.y - h.halfHeight]) for (const x of [h.x - h.halfLength, h.x + h.halfLength]) {
      const s = surfaceAt(body, x, hh, sa, sb), q = body.point(x, s, true), n = body.normal(x, s);
      V.push(q[0] + n[0] * 0.002, q[1] + n[1] * 0.002, side * (q[2] + n[2] * 0.002));
    }
    items.push({ name: 'Door Handle ' + (side > 0 ? 'R' : 'L'), material: 'trim', mesh: { vertices: V, indices: side > 0 ? [0, 2, 1, 1, 2, 3] : [0, 1, 2, 1, 3, 2] } });
  }
  return items;
}

// chin: the black blade under an undercut nose (the reference's splitter): a prism whose side profile runs from
// (x0, top) to (x1, top), slopes down to the tip (tip, tipY) and back along the bottom; its half width tapers from
// halfWidth to frontHalf. On the sloped face, a dark intake with vertical fins. Every face has its own vertices, so
// the edges stay crisp.
function chinItems(D) {
  const c = D.chin, items = [];
  if (!c) return items;
  const P = [[c.x0, c.top], [c.x1, c.top], [c.tip, c.tipY], [c.tip - 0.03, c.bottom], [c.x0, c.bottom]];
  const hw = x => c.halfWidth + (c.frontHalf - c.halfWidth) * Math.max(0, Math.min(1, (x - c.x0) / (c.tip - c.x0)));
  const ctr = [(c.x0 + c.tip) / 2, (c.top + c.bottom) / 2, 0], V = [], X = [];
  const face = (pts) => {
    const b = V.length / 3, a = pts[0], u = pts[1].map((v, i) => v - a[i]), w = pts[2].map((v, i) => v - a[i]);
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    const m = pts.reduce((s, q) => s.map((v, i) => v + q[i] / pts.length), [0, 0, 0]);
    const out = n[0] * (m[0] - ctr[0]) + n[1] * (m[1] - ctr[1]) + n[2] * (m[2] - ctr[2]) >= 0;
    for (const q of pts) V.push(q[0], q[1], q[2]);
    for (let k = 1; k < pts.length - 1; k++) out ? X.push(b, b + k, b + k + 1) : X.push(b, b + k + 1, b + k);
  };
  for (const sd of [1, -1]) face(P.map(([x, y]) => [x, y, sd * hw(x)]));
  for (let k = 0; k < P.length; k++) {
    const [x0, y0] = P[k], [x1, y1] = P[(k + 1) % P.length];
    face([[x0, y0, hw(x0)], [x1, y1, hw(x1)], [x1, y1, -hw(x1)], [x0, y0, -hw(x0)]]);
  }
  items.push({ name: 'Chin', material: 'trim', mesh: { vertices: V, indices: X } });
  // A flat strip on a side-profile slope from A to B (between t0 and t1 of it), |z| < zw, `off` along the outward
  // normal n, one-sided with explicit normals (a two-sided quad on shared vertices gets zero normals: fine in matte
  // black, broken in metal).
  const strip = (A, B, n, t0, t1, zw, off) => {
    const p = t => [A[0] + (B[0] - A[0]) * t + n[0] * off, A[1] + (B[1] - A[1]) * t + n[1] * off], p0 = p(t0), p1 = p(t1);
    const V = [p0[0], p0[1], zw, p1[0], p1[1], zw, p1[0], p1[1], -zw, p0[0], p0[1], -zw];
    const ax = p1[0] - p0[0], ay = p1[1] - p0[1], flip = -ay * n[0] + ax * n[1] < 0; // triangle (0,1,2) faces (-ay, ax)
    return { vertices: V, normals: [n[0], n[1], 0, n[0], n[1], 0, n[0], n[1], 0, n[0], n[1], 0], indices: flip ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3] };
  };
  const unit = (x, y) => { const l = Math.hypot(x, y); return [x / l, y / l]; };
  const top = [c.x1, c.top], tipP = [c.tip, c.tipY], dC = unit(tipP[0] - top[0], tipP[1] - top[1]), nC = [-dC[1], dC[0]];
  // cover {x, y, halfWidth, material}: a panel from the chin's top front edge up to just under the nose. It closes the
  // view under the car through an undercut nose (without it the far wheel shows below the light bar); in the body
  // material it is the fascia under the light bar, and the intake can sit in it.
  let host = { A: top, B: tipP, n: nC, zw: Math.min(hw(c.x1), hw(c.tip)) - 0.06 };
  const it = c.intake || {}, [t0, t1] = it.t || [0.12, 0.88];
  // cover {x, y, halfWidth, material}: a panel from the chin's top front edge up to just under the nose. It closes the
  // view under the car through an undercut nose (without it the far wheel shows below the light bar); in the body
  // material it is the fascia under the light bar, and the intake can sit in it.
  if (c.cover) {
    const B = [c.cover.x, c.cover.y], d = unit(B[0] - top[0], B[1] - top[1]), n = [d[1], -d[0]], h = c.cover.halfWidth || c.halfWidth;
    const mat = c.cover.material || 'gasket';
    if (it.on === 'cover') host = { A: top, B, n, zw: h - (it.inset || 0.06) };
    if (it.on === 'cover' && it.depth) {
      // A recessed intake box: the fascia keeps a band above and below the opening and cheeks at its sides; the dark
      // back face sits `depth` behind, closed by four walls, so the opening reads as a hole, not a painted slot.
      const zw = host.zw, D2 = it.depth, P0 = t => [top[0] + (B[0] - top[0]) * t, top[1] + (B[1] - top[1]) * t];
      items.push({ name: 'Chin Cover', material: mat, mesh: strip(top, B, n, t1, 1, h, 0) });
      items.push({ name: 'Chin Cover Low', material: mat, mesh: strip(top, B, n, 0, t0, h, 0) });
      const quad = (pts, nn) => ({ vertices: pts.flat(), normals: [].concat(nn, nn, nn, nn), indices: [0, 1, 2, 0, 2, 3, 0, 2, 1, 0, 3, 2] });
      for (const sd of [1, -1]) {
        const a = P0(t0), b = P0(t1);
        items.push({ name: 'Chin Cheek ' + (sd > 0 ? 'R' : 'L'), material: mat, mesh: quad([[a[0], a[1], sd * zw], [b[0], b[1], sd * zw], [b[0], b[1], sd * h], [a[0], a[1], sd * h]], [n[0], n[1], 0]) });
      }
      const back = t => { const q = P0(t); return [q[0] - n[0] * D2, q[1] - n[1] * D2]; }, W = [];
      for (const t of [t0, t1]) { const a = P0(t), b = back(t); W.push([[a[0], a[1], zw], [b[0], b[1], zw], [b[0], b[1], -zw], [a[0], a[1], -zw]]); }
      for (const sd of [1, -1]) { const a = P0(t0), b = P0(t1), c2 = back(t1), e = back(t0); W.push([[a[0], a[1], sd * zw], [b[0], b[1], sd * zw], [c2[0], c2[1], sd * zw], [e[0], e[1], sd * zw]]); }
      items.push({ name: 'Chin Intake Walls', material: 'gasket', mesh: { vertices: W.flat(2), indices: [0, 4, 8, 12].flatMap(o => [0, 1, 2, 0, 2, 3, 0, 2, 1, 0, 3, 2].map(k => k + o)) } });
      host = { A: [top[0] - n[0] * D2, top[1] - n[1] * D2], B: [B[0] - n[0] * D2, B[1] - n[1] * D2], n, zw, recessed: D2 };
    } else items.push({ name: 'Chin Cover', material: mat, mesh: strip(top, B, n, 0, 1, h, 0) });
  }
  // The intake (2 mm proud of its host, or the back of the box) with vertical fins standing on it.
  const { A, B, n, zw } = host;
  // material / finMaterial: a dark grey back face and body-coloured fins read as a grille; black on black does not.
  items.push({ name: 'Chin Intake', material: it.material || 'gasket', mesh: strip(A, B, n, t0, t1, zw, 0.002) });
  const len = Math.hypot(B[0] - A[0], B[1] - A[1]), ang = Math.atan2(B[1] - A[1], B[0] - A[0]) * 180 / Math.PI;
  const fh = host.recessed || 0.02, fw = it.finWidth || 0.014;
  const tm = (t0 + t1) / 2, mid = [A[0] + (B[0] - A[0]) * tm, A[1] + (B[1] - A[1]) * tm];
  for (let k = 0; k < (c.fins || 0); k++) {
    const z = -zw + 2 * zw * (k + 1) / (c.fins + 1);
    items.push({ name: 'Chin Fin ' + (k + 1), material: it.finMaterial || 'trim', prim: 'Cube', params: { width: len * (t1 - t0), height: fh, depth: fw },
      at: [mid[0] + n[0] * fh / 2, mid[1] + n[1] * fh / 2, z], rot: { z: ang } });
  }
  return items;
}

// The parts of a car: each function is what one run_code call builds.
function bodyTopPart(D) {
  const body = bodyLoft(D), items = panelItems(body, D.panels.body.filter(p => !p.mirror), D.panels, true);
  items.push({ name: 'Nose Cap', material: D.panels.capMaterial, mesh: capMesh(body, body.x1, 1, true) });
  items.push({ name: 'Tail Cap', material: D.panels.capMaterial, mesh: capMesh(body, body.x0, -1, true) });
  return items;
}
function bodySidesPart(D) {
  return panelItems(bodyLoft(D), D.panels.body.filter(p => p.mirror), D.panels, true);
}
function bodyInnerPart(D) {
  const body = bodyLoft(D), P = D.panels, lw = body.idx.lower, items = [];
  items.push({ name: 'Gasket', material: 'gasket', mesh: panelMesh(body, { x0: body.x0, x1: body.x1, s0: -lw, s1: lw }, { step: P.step, inset: P.gasketInset, cut: true }) });
  for (const a of D.axles) for (const side of [1, -1]) items.push({ name: 'Wheel Liner ' + a.name + (side > 0 ? ' R' : ' L'), material: 'gasket', mesh: wheelLiner(D, body, a, side) });
  const fl = Math.min.apply(null, D.axles.map(a => a.halfTrack - a.width / 2)) - 0.03;
  // The floor stays inside the body's plan (ends 0.45 m short of each end), so it never shows past the bumpers.
  // rearTray: behind a rear spat the sill is a skin with nothing behind it, and from three-quarters it read as a blade
  // hanging under the haunch. A floor between the two sills along the bottom line and a bulkhead behind the wheel
  // close it into the dark box a real lower bumper is.
  if (D.rearTray) {
    const T = stationTable(D.body), a = D.axles.reduce((m, q) => (q.x < m.x ? q : m)), xb = a.x - a.radius - a.opening.clearance - 0.005;
    const V = [], X = [], n = Math.max(2, Math.ceil((xb - T.x0) / 0.05));
    for (let i = 0; i <= n; i++) { const x = T.x0 + (xb - T.x0) * i / n; V.push(x, T.bottom(x), T.bottomHalf(x), x, T.bottom(x), -T.bottomHalf(x)); }
    for (let i = 0; i < n; i++) { const k = 2 * i; X.push(k, k + 1, k + 2, k + 2, k + 1, k + 3, k, k + 2, k + 1, k + 2, k + 3, k + 1); }
    const b = V.length / 3;
    V.push(xb, T.bottom(xb), T.bottomHalf(xb), xb, T.bottom(xb), -T.bottomHalf(xb), xb, T.lower(xb), T.lowerHalf(xb), xb, T.lower(xb), -T.lowerHalf(xb));
    X.push(b, b + 1, b + 2, b + 2, b + 1, b + 3, b, b + 2, b + 1, b + 2, b + 3, b + 1);
    items.push({ name: 'Rear Undertray', material: 'trim', mesh: { vertices: V, indices: X } });
  }
  items.push({ name: 'Underbody', material: 'gasket', prim: 'Cube', params: { width: body.x1 - body.x0 - 0.9, height: 0.02, depth: 2 * fl }, at: [(body.x0 + body.x1) / 2, 0.15, 0] });
  return items;
}
function cabinPart(D) {
  const cabin = cabinLoft(D), items = panelItems(cabin, D.panels.cabin, D.panels, false);
  items.push({ name: 'Cabin Front Cap', material: 'trim', mesh: capMesh(cabin, cabin.x1, 1, false) });
  items.push({ name: 'Cabin Rear Cap', material: 'trim', mesh: capMesh(cabin, cabin.x0, -1, false) });
  return items;
}
function wheelsPart(D) {
  let items = [];
  for (const a of D.axles) for (const side of [1, -1]) items = items.concat(wheelItems(D, a, side, a.name[0] + (side > 0 ? 'R' : 'L')));
  return items;
}
function detailsPart(D) {
  const body = bodyLoft(D);
  let items = [];
  for (const l of lampList(D)) items = items.concat(lampItems(D, body, l));
  return items.concat(ventItems(D, body), louvreItems(D, cabinLoft(D)), handleItems(D, body), chinItems(D));
}
const PARTS = { 'body-top': bodyTopPart, 'body-sides': bodySidesPart, 'body-inner': bodyInnerPart, 'cabin': cabinPart, 'wheels': wheelsPart, 'details': detailsPart };
function partItems(D, part) {
  if (!PARTS[part]) throw new Error('Unknown part "' + part + '"');
  return PARTS[part](D);
}

export { PARTS, chinItems, bodyTopPart, bodySidesPart, bodyInnerPart, cabinPart, wheelsPart, detailsPart, moveMesh, surfaceAt, panelItems, wheelLiner, wheelItems, lampItems, ventItems, louvreItems, handleItems, partItems, deepFreeze, monotone, sValue, stationTable, sectionSamples, sectionIndex, openingCut, makeLoft, bodyLoft, cabinLoft, panelMesh, capMesh, revolve, frameMesh, bezelMesh, lampList, toUnits };
