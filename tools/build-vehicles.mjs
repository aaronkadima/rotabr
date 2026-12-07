// Splits the CC-BY passenger-car pack into per-vehicle web GLBs: body at origin on the ground, metres, long axis on Z.
import {NodeIO} from '@gltf-transform/core';
import {cloneDocument, prune, dedup, textureCompress, flatten, weld} from '@gltf-transform/functions';
import sharp from 'sharp';
import {mat4, vec3} from 'gl-matrix';
const [src, outDir, flipsArg] = process.argv.slice(2);
const flips = JSON.parse(flipsArg || '{}');
const io = new NodeIO();
const base = await io.read(src);
const bodies = base.getRoot().listNodes().filter(n => / body$/i.test(n.getName()));
const wheelNodes = base.getRoot().listNodes().filter(n => /^Wheel_/i.test(n.getName()) && !n.getMesh());
const worldPos = n => { const m = n.getWorldMatrix(); return [m[12], m[13], m[14]]; };
for (const b of bodies) {
  const name = b.getName().replace(/ body$/i, '').toLowerCase();
  const bp = worldPos(b);
  const dist = w => { const p = worldPos(w); return Math.hypot(p[0]-bp[0], p[2]-bp[2]); }; const mine = wheelNodes.slice().sort((a, c) => dist(a) - dist(c)).slice(0, 4);
  const doc = cloneDocument(base), root = doc.getRoot();
  const keepNames = new Set([b.getName(), ...mine.map(w => w.getName())]);
  const wantedPos = mine.map(worldPos);
  // Keep the body and the wheels closest to it (names repeat across cars, so match by position).
  const keepNodes = root.listNodes().filter(n => {
    if (n.getName() === b.getName()) return true;
    if (!/^Wheel_/i.test(n.getName()) || n.getMesh()) return false;
    const p = worldPos(n); return wantedPos.some(q => Math.hypot(p[0]-q[0], p[1]-q[1], p[2]-q[2]) < 1e-3);
  });
  const bodyNode = keepNodes.find(n => n.getName() === b.getName());
  const bw = bodyNode.getWorldMatrix(), inv = mat4.fromTranslation(mat4.create(), [-bw[12], -bw[13], -bw[14]]);
  const fix = mat4.create();
  const scene = root.listScenes()[0];
  const top = doc.createNode('vehicle');
  const holder = doc.createNode('body');
  top.addChild(holder);
  const place = (n, target) => {
    const wm = n.getWorldMatrix(), local = mat4.multiply(mat4.create(), fix, mat4.multiply(mat4.create(), inv, wm));
    n.setMatrix(local);
    for (const p of n.listParents()) if (p !== root && p.removeChild) p.removeChild(n);
    target.addChild(n);
  };
  place(bodyNode, holder);
  mine.length && keepNodes.filter(n => n !== bodyNode).forEach((w, i) => { place(w, top); w.setName('wheel_' + i); });
  for (const c of scene.listChildren()) scene.removeChild(c);
  scene.addChild(top);
  // Orient: long axis to Z (from wheel layout), optional manual 180° flip, then rest on the ground at the origin.
  const wp = top.listChildren().filter(n => n.getName().startsWith('wheel_')).map(n => n.getTranslation());
  let rot = mat4.create();
  if (wp.length === 4) {
    // Principal axis of the wheel layout in XZ = vehicle length direction.
    const cx = wp.reduce((a, p) => a + p[0], 0) / 4, cz = wp.reduce((a, p) => a + p[2], 0) / 4;
    let sxx = 0, szz = 0, sxz = 0;
    for (const p of wp) { const x = p[0] - cx, z = p[2] - cz; sxx += x * x; szz += z * z; sxz += x * z; }
    const theta = 0.5 * Math.atan2(2 * sxz, sxx - szz); // angle of major axis from +X
    mat4.fromYRotation(rot, theta - Math.PI / 2);
  }
  if (flips[name]) mat4.multiply(rot, mat4.fromYRotation(mat4.create(), Math.PI), rot);
  top.setMatrix(rot);
  await doc.transform(flatten());
  // Re-centre on the ground under the body's footprint.
  let mn = [1e9,1e9,1e9], mx = [-1e9,-1e9,-1e9];
  for (const n of root.listNodes()) { const m = n.getMesh(); if (!m) continue; const w = n.getWorldMatrix();
    for (const p of m.listPrimitives()) { const a = p.getAttribute('POSITION'); const v = [0,0,0];
      for (let i = 0; i < a.getCount(); i++) { a.getElement(i, v); const t = vec3.transformMat4([0,0,0], v, w); for (let k=0;k<3;k++){mn[k]=Math.min(mn[k],t[k]);mx[k]=Math.max(mx[k],t[k]);} } } }
  const off = mat4.fromTranslation(mat4.create(), [-(mn[0]+mx[0])/2, -mn[1], -(mn[2]+mx[2])/2]);
  for (const n of scene.listChildren()) n.setMatrix(mat4.multiply(mat4.create(), off, n.getMatrix()));
  await doc.transform(prune(), dedup(), weld(), textureCompress({encoder: sharp, targetFormat: 'webp', resize: [1024, 1024], quality: 82}));
  await io.write(`${outDir}/${name}.glb`, doc);
  console.log(name, 'wheels', mine.length, 'size', (mx[0]-mn[0]).toFixed(2), (mx[1]-mn[1]).toFixed(2), (mx[2]-mn[2]).toFixed(2));
}
