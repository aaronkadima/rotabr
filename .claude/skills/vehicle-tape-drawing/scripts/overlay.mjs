// Draw a design's side view over a reference image, to compare the numbers with the picture before any Spline
// call: body feature lines (red), cabin (blue), glass outlines (cyan), wheels (green), slanted shut lines (yellow). Writes an SVG.
//
//   node scripts/overlay.mjs design.json reference.png --scale <px per metre> --origin <px x of car centre>,<px y of ground> > overlay.svg
//
// Measure scale and origin on the reference's side view: scale = (nose px - tail px) / design.length,
// origin x = the midpoint between tail and nose, origin y = the ground line under the tyres.
// View the SVG in a browser, or render it to PNG with any SVG renderer.
import fs from 'node:fs';
import path from 'node:path';
import * as L from './lib.mjs';

const args = process.argv.slice(2);
const get = k => { const i = args.indexOf(k); return i > 0 ? args[i + 1] : null; };
const [file, ref] = args.filter((a, i) => !a.startsWith('--') && !args[i - 1]?.startsWith('--'));
const scale = Number(get('--scale')), origin = (get('--origin') || '').split(',').map(Number);
if (!file || !ref || !(scale > 0) || origin.length !== 2 || origin.some(v => !isFinite(v))) {
  console.error('usage: node scripts/overlay.mjs design.json reference.png --scale <px/m> --origin <x>,<y>');
  process.exit(2);
}
const D = L.deepFreeze(JSON.parse(fs.readFileSync(file, 'utf8')));
const body = L.bodyLoft(D), cabin = L.cabinLoft(D), lines = [];
const px = ([x, y]) => `${(origin[0] + x * scale).toFixed(1)},${(origin[1] - y * scale).toFixed(1)}`;
const feature = (loft, s, cut, color) => {
  const pts = [];
  for (let x = loft.x0; x < loft.x1; x += 0.01) { const p = loft.point(x, s, cut); pts.push([p[0], p[1]]); }
  const e = loft.point(loft.x1, s, cut); pts.push([e[0], e[1]]);
  lines.push(`<polyline fill="none" stroke="${color}" stroke-width="2" points="${pts.map(px).join(' ')}"/>`);
};
for (const k of D.bodyLayout.names) feature(body, body.idx[k], true, '#ff2828');
for (const k of D.cabinLayout.names) feature(cabin, cabin.idx[k], false, '#28a0ff');
for (const a of D.axles) lines.push(`<circle fill="none" stroke="#28ff50" stroke-width="2" cx="${(origin[0] + a.x * scale).toFixed(1)}" cy="${(origin[1] - a.hub * scale).toFixed(1)}" r="${(a.radius * scale).toFixed(1)}"/>`);
for (const p of D.panels.body) for (const [x, sl] of [[p.x0, p.slant0], [p.x1, p.slant1]]) {
  if (!sl) continue;
  lines.push(`<polyline fill="none" stroke="#ffdc00" stroke-width="2" points="${px([x + sl.k * (0.25 - sl.h), 0.25])} ${px([x + sl.k * (0.8 - sl.h), 0.8])}"/>`);
}
// Glass outlines (cyan) in side view: the right-hand panes (and centre ones) as built, slanted ends included, so the
// window shapes and their frames can be fitted to the reference like the body lines.
for (const p of D.panels.cabin.filter(q => /^glass/.test(q.material))) {
  const s0 = L.sValue(cabin.idx, p.s0), s1 = L.sValue(cabin.idx, p.s1), rows = [s0, s1].map(s => p.mirror ? s : Math.abs(s));
  const end = (b, base, s) => { if (!b) return base; let x = base; for (let i = 0; i < 4; i++) x = base + b.k * (cabin.point(x, s, false)[1] - b.h); return x; };
  const edge = s => { const xl = end(p.slant0, p.x0, s), xr = end(p.slant1, p.x1, s), pts = [];
    for (let i = 0; i <= 40; i++) { const q = cabin.point(xl + (xr - xl) * i / 40, s, false); pts.push([q[0], q[1]]); } return pts; };
  const top = edge(Math.min(...rows)), low = edge(Math.max(...rows)).reverse();
  lines.push(`<polyline fill="none" stroke="#00e5e5" stroke-width="2" points="${top.concat(low, [top[0]]).map(px).join(' ')}"/>`);
}
const mime = /\.jpe?g$/i.test(ref) ? 'image/jpeg' : /\.webp$/i.test(ref) ? 'image/webp' : 'image/png';
const data = fs.readFileSync(ref).toString('base64');
const W = Math.round(origin[0] * 2 + 200), H = Math.round(origin[1] + 100);
process.stdout.write(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
<image href="data:${mime};base64,${data}" x="0" y="0"/>
${lines.join('\n')}
<text x="10" y="20" font-family="monospace" font-size="14" fill="#000">${path.basename(file)}: red body lines, blue cabin, cyan glass, green wheels, yellow shut lines</text>
</svg>
`);
