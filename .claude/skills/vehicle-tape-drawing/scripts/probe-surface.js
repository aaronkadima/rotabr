// Prepend "const probe = {...};" and send both to run_code in one call.
// Mesh IDs, sample points and distances are in the live scene's world coordinates.
function vector3(value) {
  return Array.isArray(value) && value.length === 3 && value.every(Number.isFinite);
}
if (!Array.isArray(probe.meshes) || !probe.meshes.length ||
    !probe.meshes.every(id => typeof id === 'string' && id.length) ||
    new Set(probe.meshes).size !== probe.meshes.length) throw Error('Supply distinct candidate mesh IDs.');
if (!vector3(probe.towardView) || !Math.hypot(...probe.towardView)) throw Error('Supply a nonzero viewing direction.');
if (!Array.isArray(probe.samples) || !probe.samples.length || !probe.samples.every(s =>
  vector3(s.point) && (s.owner === undefined || probe.meshes.includes(s.owner)))) throw Error('Check sample points and owner IDs.');
if (!(Number.isFinite(probe.reach) && probe.reach > 0) ||
    !(Number.isFinite(probe.tolerance) && probe.tolerance >= 0 && probe.tolerance < probe.reach)) throw Error('Check reach and tolerance.');

const direction = probe.towardView.map(x => x / Math.hypot(...probe.towardView));
const hits = probe.samples.map(() => []);
let pairs = 0;
for (const id of probe.meshes) {
  const mesh = getGeometry(id, { space: 'world', channels: ['vertices', 'indices'] });
  const v = mesh.vertices, indices = mesh.indices;
  const count = indices ? indices.length : v.length / 3;
  pairs += count / 3 * probe.samples.length;
  if (pairs > 300000) throw Error('Split the samples into smaller calls; keep the same candidates.');
  const best = probe.samples.map(() => -Infinity);
  for (let i = 0; i < count; i += 3) {
    const a = 3 * (indices ? indices[i] : i);
    const b = 3 * (indices ? indices[i + 1] : i + 1);
    const c = 3 * (indices ? indices[i + 2] : i + 2);
    const ex = v[b] - v[a], ey = v[b+1] - v[a+1], ez = v[b+2] - v[a+2];
    const fx = v[c] - v[a], fy = v[c+1] - v[a+1], fz = v[c+2] - v[a+2];
    const [dx, dy, dz] = direction;
    const px = dy*fz - dz*fy, py = dz*fx - dx*fz, pz = dx*fy - dy*fx;
    const det = ex*px + ey*py + ez*pz;
    if (Math.abs(det) <= 1e-12 * Math.hypot(ex, ey, ez) * Math.hypot(fx, fy, fz)) continue;
    for (let j = 0; j < probe.samples.length; j++) {
      const p = probe.samples[j].point;
      const x = p[0] - v[a], y = p[1] - v[a+1], z = p[2] - v[a+2];
      const u = (x*px + y*py + z*pz) / det;
      const qx = y*ez - z*ey, qy = z*ex - x*ez, qz = x*ey - y*ex;
      const w = (dx*qx + dy*qy + dz*qz) / det;
      if (u < -1e-8 || w < -1e-8 || u+w > 1+1e-8) continue;
      const offset = (fx*qx + fy*qy + fz*qz) / det;
      if (Math.abs(offset) <= probe.reach) best[j] = Math.max(best[j], offset);
    }
  }
  best.forEach((offset, j) => {
    if (Number.isFinite(offset)) hits[j].push({ id, name: mesh.name, offset });
  });
}
report(hits.map((list, j) => {
  list.sort((a, b) => b.offset - a.offset);
  const [first, next] = list;
  const sample = probe.samples[j];
  let status = 'hit';
  if (!first) status = 'miss';
  else if (next && first.offset - next.offset <= probe.tolerance) status = 'close surfaces';
  else if (sample.owner && first.id !== sample.owner) status = 'wrong owner';
  else if (Math.abs(first.offset) > probe.tolerance) status = 'off section';
  return { point: sample.point, status, hits: list.slice(0, 2) };
}));
