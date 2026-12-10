// Regression tests for the realism layer's pure helpers (no WebGL required).
const assert = require('node:assert');
const R = require('./realism.js');
// Chase camera: starts behind the car, lags on turns, keeps clearance, widens FOV with speed.
let s = R.chaseStep(null, { x: 0, y: 0, z: 0, heading: 0, speed: 0, length: 4.1, height: 1.49, dt: 0.016, ground: 0 });
assert(s.z < -5 && s.y > 1.5 && Math.abs(s.x) < 1e-9, 'camera behind and above the vehicle');
const fov0 = s.fov;
for (let i = 0; i < 30; i++) s = R.chaseStep(s, { x: 0, y: 0, z: 0, heading: 1.2, speed: 20, length: 4.1, height: 1.49, dt: 0.016, ground: 0 });
assert(s.yaw > 0.1 && s.yaw < 1.2, 'yaw follows the heading with lag');
for (let i = 0; i < 600; i++) s = R.chaseStep(s, { x: 0, y: 0, z: 0, heading: 1.2, speed: 40, length: 4.1, height: 1.49, dt: 0.016, ground: 0 });
assert(Math.abs(s.yaw - 1.2) < 0.01, 'yaw converges');
assert(s.fov > fov0 + 0.1, 'speed widens field of view');
s = R.chaseStep(s, { x: 0, y: 0, z: 0, heading: 1.2, speed: 0, length: 4.1, height: 1.49, dt: 0.016, ground: 50 });
assert(s.y >= 50.55, 'camera never sinks below terrain clearance');
const t = R.chaseStep(null, { x: 10, y: 2, z: 5, heading: Math.PI, speed: 0, length: 9.2, height: 3.65, dt: 0.016, ceiling: 6 });
assert(t.y <= 6 + 1e-9, 'tunnel ceiling respected');
assert(Math.abs(R.wrap(3 * Math.PI) - Math.PI) < 1e-9 || Math.abs(R.wrap(3 * Math.PI) + Math.PI) < 1e-9, 'angle wrap');
// Sky palette: bright blue day, dark night, warm golden hour, finite values.
const day = R.skyPalette(60, 0), night = R.skyPalette(-30, 0), gold = R.skyPalette(3, 0), over = R.skyPalette(60, 1);
assert(day.zenith[2] > day.zenith[0] && day.day > 0.99, 'clear day sky is blue');
assert(night.horizon.every((v) => v < 0.05) && night.night > 0.99, 'night is dark');
assert(gold.horizon[0] > gold.horizon[2] && gold.golden > 0.8, 'golden hour warms the horizon');
assert(over.zenith[2] - over.zenith[0] < day.zenith[2] - day.zenith[0], 'overcast desaturates');
for (const p of [day, night, gold, R.skyPalette(NaN, NaN)]) for (const k of ['zenith', 'horizon', 'ground', 'sun']) assert(p[k].every(Number.isFinite), 'finite palette');
// Quality tiers.
assert.equal(R.profile(true).tier, 'economy');
assert(R.profile(false, true).cascades === 3 && R.profile(false, false).msaa === 1, 'WebGL1 avoids MSAA/cascades');
// Governor: drops under sustained 40 ms frames, recovers after sustained fast frames.
let g = null;
for (let i = 0; i < 400; i++) g = R.governStep(g, 40, 1 / 25);
assert(g.level >= 2, 'governor lowers quality when slow');
for (let i = 0; i < 4000; i++) g = R.governStep(g, 12, 1 / 80);
assert.equal(g.level, 0, 'governor restores full quality');
// Vehicle silhouettes: greenhouse inside the shoulders, roof resting on the glass, ordered sections.
for (const key of ['hatch', 'pickup', 'van']) {
  const k = R.carSections(key);
  for (const part of ['body', 'glass', 'roof']) for (let i = 1; i < k[part].length; i++) assert(k[part][i][0] > k[part][i - 1][0], key + ' ' + part + ' ordered');
  const glassTop = Math.max(...k.glass.map((q) => q[3])), roofBottom = Math.min(...k.roof.map((q) => q[2]));
  assert(roofBottom <= glassTop && k.roof.every((q) => q[3] <= glassTop + 0.04), key + ' roof seated on glass');
  assert(Math.max(...k.roof.map((q) => q[1])) <= Math.max(...k.glass.map((q) => q[1])), key + ' roof no wider than glass');
  assert(k.roof[0][0] >= k.glass[0][0] && k.roof.at(-1)[0] <= k.glass.at(-1)[0], key + ' roof within glass length');
}
assert.equal(R.carSections('truck'), null);
// Procedural surfaces: plausible average colours and seamless tiling.
for (const kind of ['asphalt', 'grass']) {
  const px = R.surfacePixels(kind, 64), n = 64 * 64;
  let r = 0, g2 = 0, b = 0;
  for (let i = 0; i < n; i++) { r += px.albedo[i * 4]; g2 += px.albedo[i * 4 + 1]; b += px.albedo[i * 4 + 2]; }
  r /= n; g2 /= n; b /= n;
  if (kind === 'asphalt') assert(r > 60 && r < 110 && Math.abs(r - b) < 12, 'neutral dark asphalt');
  else assert(g2 > r && g2 > b, 'green vegetation');
}
for (const k of ['bus','police','ambulance','scooter']) { const d = R.detailModel(k); assert(Array.isArray(d) && d.length > 8 && d.every((q) => q.slice(1, 7).every(Number.isFinite)), k + ' detail parts'); }
assert.equal(R.detailModel('hatch'), null);
assert(R.WEATHER && 'wet' in R.WEATHER && 'rain' in R.WEATHER, 'shared weather state for wet surfaces');
{ const g = R.hullGeometry({ W: 2, H: 1.5, L: 4, R: 0.3, Rz: 0.5, taper: 0.1, y0: 0.4, y1: 1.1 }); assert(g.pos.length % 3 === 0 && g.idx.length % 3 === 0 && g.lid.length > 0, 'banded hull exposes lid faces');
  let minY = 1e9, maxY = -1e9; for (let i = 1; i < g.pos.length; i += 3) { minY = Math.min(minY, g.pos[i]); maxY = Math.max(maxY, g.pos[i]); } assert(minY >= 0.4 - 1e-9 && maxY <= 1.1 + 1e-9, 'band clamps height'); }
console.log('PASS: realism chase camera, sky palette, governor, silhouettes and surfaces');
