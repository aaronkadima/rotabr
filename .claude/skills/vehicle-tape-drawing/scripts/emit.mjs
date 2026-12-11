// Write the run_code recipes for one car design: one self-contained file per part (library + frozen design +
// a short runner), plus a finishing call (group, studio, camera). Send each file's content as ONE run_code call,
// in order. Re-emit after any change to the design or the library; never hand-edit a recipe.
//
//   node scripts/emit.mjs scripts/designs/neo-retro-gt.json out-dir [--origin x,y,z] [--pack | --only "Name|Name"]
//
// --pack: 3 calls + finish instead of 6 + finish (two parts per call, the library sent once per call).
// --only: a partial rebuild of the parts whose names start with these (remove, rebuild, finish; see partialRecipes).
//
// --origin: the build anchor from get_scene_mcp, in Spline units (default 0,0,0); the car's ground centre.
import fs from 'node:fs';
import path from 'node:path';
import * as L from './lib.mjs';
import { shaderDocument } from './shaders.mjs';

export const LIB_FUNCTIONS = ['deepFreeze', 'monotone', 'stationTable', 'sectionSamples', 'sectionIndex', 'sValue', 'openingCut',
  'makeLoft', 'bodyLoft', 'cabinLoft', 'panelMesh', 'capMesh', 'revolve', 'frameMesh', 'bezelMesh', 'lampList', 'toUnits', 'moveMesh', 'surfaceAt',
  'panelItems', 'wheelLiner', 'wheelItems', 'lampItems', 'ventItems', 'louvreItems', 'handleItems', 'chinItems',
  'bodyTopPart', 'bodySidesPart', 'bodyInnerPart', 'cabinPart', 'wheelsPart', 'detailsPart'];

// Function sources without comment lines or indentation: same code, fewer characters to send.
export function libSource(names = LIB_FUNCTIONS) {
  return LIB_FUNCTIONS.filter(n => names.includes(n)).map(name => L[name].toString().split('\n')
    .map(l => l.trim()).filter(l => l && !l.startsWith('//')).join('\n')).join('\n');
}

const RUNNER = `function useMat(key) {
const m = D.materials[key], name = D.prefix + ' ' + key;
try { applyMaterial(name); return; } catch (e) { }
color(m.color);
if (m.emissive) shading({ category: 'phong', emissive: m.color });
else shading({ category: 'physical', roughness: m.roughness, metalness: m.metalness });
if (m.opacity !== undefined) opacity(m.opacity);
createMaterial(name);
}
const items = [].concat(...PART_FNS.map(f => f(D))).filter(it => !ONLY || ONLY.test(it.name));
let verts = 0;
for (const it of items) {
if (it.mesh) { const m = toUnits(it.mesh, D, ORIGIN); customMesh(m); position({ x: 0, y: 0, z: 0 }); verts += m.vertices.length / 3; }
else {
const p = {};
for (const k of Object.keys(it.params)) p[k] = it.params[k] * D.unit;
if (it.prim === 'Cube' || it.prim === 'Cylinder') p.cornerRadius = 0;
mesh(it.prim, p);
position({ x: ORIGIN[0] + it.at[0] * D.unit, y: ORIGIN[1] + it.at[1] * D.unit, z: ORIGIN[2] + it.at[2] * D.unit });
if (it.rot) rotation(it.rot);
}
rename(D.prefix + ' ' + it.name);
useMat(it.material);
}
report({ part: PART, objects: items.length, vertices: verts });`;

const FINISH = `const P = D.prefix + ' ';
const TAGS = D.drive ? D.axles.flatMap(a => [a.name[0] + 'R', a.name[0] + 'L']) : [];
for (const n of [D.name, P + 'Body'].concat(TAGS.map(t => P + 'Hub ' + t), TAGS.map(t => P + 'Spin ' + t))) { try { select(n); ungroup(); } catch (e) { } }
for (const n of ['Studio Floor', 'Contact Shadow', 'Floor Marks']) { try { remove(P + n); } catch (e) { } }
const STUDIO = [P + 'Studio Floor', P + 'Contact Shadow', P + 'Floor Marks'];
const part = o => o.name.indexOf(P) === 0 && STUDIO.indexOf(o.name) < 0 && !o.isCamera && !o.isLight;
if (D.drive) {
// A car that drives: each wheel spins inside a hub that steers (the caliper stays with the hub), the rest is the
// sprung body. A group's pivot is its content's centre: the wheel's hub point, so it spins and steers in place.
const wheelOf = o => TAGS.find(t => o.name.indexOf(P + 'Wheel ' + t + ' ') === 0);
for (const t of TAGS) {
select(o => part(o) && wheelOf(o) === t && o.name !== P + 'Wheel ' + t + ' Caliper'); group(); rename(P + 'Spin ' + t);
select(o => o.name === P + 'Spin ' + t || o.name === P + 'Wheel ' + t + ' Caliper'); group(); rename(P + 'Hub ' + t);
}
select(o => part(o) && !wheelOf(o) && o.name.indexOf(P + 'Spin ') !== 0 && o.name.indexOf(P + 'Hub ') !== 0); group(); rename(P + 'Body');
} else {
select(part);
group();
rename(D.name);
}
mesh('Plane', { width: 30000, height: 30000 });
rotation({ x: -90 });
position({ x: ORIGIN[0], y: ORIGIN[1], z: ORIGIN[2] });
color(D.studio.floor);
shading({ category: 'physical', roughness: 0.7, metalness: 0 });
rename(P + 'Studio Floor');
if (D.studio.contactShadow) {
const CS = D.studio.contactShadow;
mesh('Plane', { width: CS[0] * D.unit, height: CS[1] * D.unit });
rotation({ x: -90 });
position({ x: ORIGIN[0], y: ORIGIN[1] + 0.5, z: ORIGIN[2] });
color(D.studio.floor);
opacity(0.02);
rename(P + 'Contact Shadow');
}
if (D.drive) {
// The contact shadow travels with the car. Tape marks on the floor give the eye something to measure speed with.
select(o => o.name === P + 'Body' || o.name === P + 'Contact Shadow' || o.name.indexOf(P + 'Hub ') === 0); group(); rename(D.name);
const M = D.drive.marks || { every: 6, reach: 90, size: 0.5 }, V = [], X = [], h = M.size * D.unit / 2, w = 0.035 * D.unit;
for (let i = -Math.floor(M.reach / M.every); i <= M.reach / M.every; i++) for (let j = -Math.floor(M.reach / M.every); j <= M.reach / M.every; j++) {
const cx = ORIGIN[0] + i * M.every * D.unit, cz = ORIGIN[2] + j * M.every * D.unit;
for (const [ax, az] of [[h, w], [w, h]]) { const b = V.length / 3; V.push(cx - ax, 0, cz - az, cx + ax, 0, cz - az, cx + ax, 0, cz + az, cx - ax, 0, cz + az); X.push(b, b + 2, b + 1, b, b + 3, b + 2); }
}
customMesh({ vertices: V, indices: X });
position({ x: 0, y: ORIGIN[1] + 0.3, z: 0 });
color(D.drive.markColor || '#b4b4ba');
shading({ category: 'physical', roughness: 0.7, metalness: 0 });
rename(P + 'Floor Marks');
}
background(D.studio.background);
environment({ ao: true });
if (D.studio.hdri) sky({ hdri: { image: D.studio.hdri, showBackground: false }, lighting: D.studio.hdriLighting !== false });
if (D.studio.bloom !== undefined) fx('bloom', { intensity: D.studio.bloom });
if (D.studio.fog) fog({ useBackgroundColor: true, near: D.studio.fog[0], far: D.studio.fog[1] });
select(o => o.isLight);
const KP = D.studio.keyPos || [250, 600, 350];
updateLight({ intensity: D.studio.key, shadows: true, shadowRadius: D.studio.shadowRadius || 4, size: 1200 });
position({ x: ORIGIN[0] + KP[0], y: ORIGIN[1] + KP[1], z: ORIGIN[2] + KP[2] });
rotation({ x: -55, y: 35, z: 0 });
if (D.studio.playCamera) {
const C = D.studio.playCamera, cp = C.pos.map((v, i) => ORIGIN[i] + v * D.unit), ct = C.at.map((v, i) => ORIGIN[i] + v * D.unit);
const d = [ct[0] - cp[0], ct[1] - cp[1], ct[2] - cp[2]], l = Math.hypot(d[0], d[1], d[2]);
const a = Math.atan2(-d[0] / l, -d[2] / l), b = Math.asin(d[1] / l), sa = Math.sin(a), ca = Math.cos(a), sb = Math.sin(b), cb = Math.cos(b), deg = r => r * 180 / Math.PI;
try { select(o => o.isCamera && o.name === P + 'Play Camera'); remove(); } catch (e) { }
// Play orbit pivots on the camera's view ray at the editor view's distance when add() runs (measured): frame the car
// from the play camera's direction and distance first, so the pivot lands on the car's centre (= playCamera.at, checked).
select(D.name);
lookFrom({ azimuth: deg(Math.atan2(-d[0], -d[2])), elevation: deg(Math.asin(-d[1] / l)), target: 'selection', distance: l });
const cam = add('PerspectiveCamera');
rename(P + 'Play Camera');
position({ x: cp[0], y: cp[1], z: cp[2] });
rotation({ x: deg(Math.atan2(sb, ca * cb)), y: deg(Math.asin(Math.max(-1, Math.min(1, sa * cb)))), z: deg(Math.atan2(-sa * sb, ca)) });
setPlayCamera(cam);
}
if (D.drive) playControls('none'); // the document drives the camera: Play's own orbit would re-aim it
else if (D.studio.playControls) playControls(D.studio.playControls);
select(D.name);
lookFrom({ azimuth: D.studio.azimuth, elevation: D.studio.elevation, target: 'selection' });`;

// What each call needs, found from the code: the part's builder, every library function it reaches (a call by name
// in its source, recursively) and every design key those functions read (`D.key`). Nothing is listed by hand, so a
// recipe never carries code it does not run (the wheels used to carry the whole body loft) and never misses one
// (the check runs every trimmed recipe and compares its geometry with the full library's).
const ROOTS = { 'body-top': 'bodyTopPart', 'body-sides': 'bodySidesPart', 'body-inner': 'bodyInnerPart', 'cabin': 'cabinPart', 'wheels': 'wheelsPart', 'details': 'detailsPart' };
function closure(roots) {
  const seen = new Set(), visit = n => {
    if (seen.has(n)) return;
    seen.add(n);
    const src = L[n].toString();
    for (const m of LIB_FUNCTIONS) if (m !== n && new RegExp('\\b' + m + '\\(').test(src)) visit(m);
  };
  roots.forEach(visit);
  return LIB_FUNCTIONS.filter(n => seen.has(n));
}
function keysRead(fns, extra) {
  const keys = new Set(['name', 'prefix', 'unit']);
  for (const src of fns.map(n => L[n].toString()).concat(extra)) for (const m of src.matchAll(/\bD\.(\w+)/g)) keys.add(m[1]);
  return [...keys];
}
export const NEEDS = {};
for (const [part, root] of Object.entries(ROOTS)) {
  const fns = closure(['deepFreeze', 'toUnits', root]);
  NEEDS[part] = { fns, keys: keysRead(fns, RUNNER) };
}
NEEDS.finish = { fns: ['deepFreeze'], keys: ['name', 'prefix', 'unit', 'studio', 'axles', 'drive'] };

// A packed recipe builds several parts in one call ("body-top+body-sides"): the library is sent once.
function needsOf(part) {
  const parts = part.split('+'), fns = new Set(), keys = new Set();
  for (const p of parts) { if (!NEEDS[p]) throw new Error('No recipe for part ' + p); NEEDS[p].fns.forEach(f => fns.add(f)); NEEDS[p].keys.forEach(k => keys.add(k)); }
  return { parts, fns: [...fns], keys: [...keys] };
}
export const PACKS = [['body-top', 'body-sides'], ['body-inner', 'cabin'], ['wheels', 'details']];

export function trimmedDesign(D, part) {
  const need = needsOf(part), out = {};
  for (const k of need.keys) out[k] = D[k];
  if (out.panels) {
    // Only the panel lists these parts read.
    const lists = need.parts.map(p => ({ 'body-top': 'body', 'body-sides': 'body', 'cabin': 'cabin' }[p]));
    out.panels = Object.assign({}, out.panels, { body: lists.includes('body') ? out.panels.body : [], cabin: lists.includes('cabin') ? out.panels.cabin : [] });
  }
  if (part !== 'finish') {
    const used = new Set(need.parts.flatMap(p => L.partItems(D, p).map(it => it.material)));
    out.materials = {};
    for (const k of Object.keys(D.materials)) if (used.has(k)) out.materials[k] = D.materials[k];
  }
  return out;
}

export function recipe(D, part, origin, only = null) {
  const need = needsOf(part);
  const head = `// ${D.name}: ${part}${only ? ' (only ' + only + ')' : ''}. Generated by emit.mjs, do not edit; re-emit instead.\n`;
  const data = `const D = deepFreeze(${JSON.stringify(trimmedDesign(D, part))});\nconst ORIGIN = Object.freeze([${origin.join(', ')}]);\n`;
  const lib = libSource(need.fns) + '\n';
  if (part === 'finish') return head + lib + data + FINISH + '\n';
  const fns = need.parts.map(p => L.PARTS[p].name).join(', ');
  const filter = `const ONLY = ${only ? onlyRegex(only).toString() : 'null'};\n`;
  return head + lib + data + filter + `const PART = '${part}', PART_FNS = [${fns}];\n` + RUNNER + '\n';
}

// A partial rebuild (--only "Canopy|Side Window|Rear Louvres"): the parts whose names start with one of these, by
// the same builders. Three calls: remove exactly those objects (names computed here, so a prefix another part shares,
// "Wheel " and "Wheel Liner", cannot catch it), rebuild them, then finish (it regroups). Shaders: diff the document.
export const onlyRegex = only => new RegExp('^(?:' + only + ')');
export function partialRecipes(D, only, origin) {
  const re = onlyRegex(only), hits = {};
  for (const part of Object.keys(ROOTS)) { const n = L.partItems(D, part).filter(it => re.test(it.name)).map(it => it.name); if (n.length) hits[part] = n; }
  const parts = Object.keys(hits), names = parts.flatMap(p => hits[p].map(n => D.prefix + ' ' + n));
  if (!parts.length) throw new Error('--only ' + only + ' matches no part');
  const remove = `// ${D.name}: remove ${names.length} objects before their partial rebuild. Generated by emit.mjs.\n` +
    `const NAMES = ${JSON.stringify(names)};\nselect(o => NAMES.indexOf(o.name) >= 0);\nremove();\nreport({ removed: NAMES.length });\n`;
  return [{ name: '1-remove.js', src: remove }, { name: '2-rebuild.js', src: recipe(D, parts.join('+'), origin, only) }, { name: '3-finish.js', src: recipe(D, 'finish', origin) }];
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [file, out] = process.argv.slice(2).filter(a => !a.startsWith('--'));
  const oi = process.argv.indexOf('--origin');
  const origin = oi > 0 ? process.argv[oi + 1].split(',').map(Number) : [0, 0, 0];
  if (!file || !out || origin.length !== 3 || origin.some(v => !isFinite(v))) {
    console.error('usage: node scripts/emit.mjs design.json out-dir [--origin x,y,z] [--pack | --only "Name|Name"]');
    process.exit(2);
  }
  const D = L.deepFreeze(JSON.parse(fs.readFileSync(file, 'utf8')));
  fs.mkdirSync(out, { recursive: true });
  const qi = process.argv.indexOf('--only');
  if (qi > 0) {
    const only = process.argv[qi + 1];
    for (const r of partialRecipes(D, only, origin)) { fs.writeFileSync(path.join(out, r.name), r.src); console.log(`${r.name}  ${r.src.length} chars`); }
    fs.writeFileSync(path.join(out, 'partial.json'), JSON.stringify({ only }) + '\n');
  } else {
    const parts = (process.argv.includes('--pack') ? PACKS.map(p => p.join('+')) : D.parts).concat(['finish']);
    parts.forEach((part, i) => {
      const name = `${i + 1}-${part}.js`, src = recipe(D, part, origin);
      fs.writeFileSync(path.join(out, name), src);
      console.log(`${name}  ${src.length} chars`);
    });
  }
  if (D.shaders) {
    const html = shaderDocument(JSON.parse(JSON.stringify(D)), origin);
    fs.writeFileSync(path.join(out, 'shaders.html'), html);
    console.log(`shaders.html  ${html.length} chars (set_html_content, after the recipes)`);
  }
}
