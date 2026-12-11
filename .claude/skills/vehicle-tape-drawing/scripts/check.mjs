// Offline check for a vehicle design and its recipes. Run before every send:
//   node scripts/check.mjs scripts/designs/<car>.json [recipes-dir] [--final]
// Exit code 1 and a FAIL line for each problem. With a recipes dir, it also runs every recipe against a mock of
// the Spline DSL, counting loop iterations against run_code's budget (1M per call), and checks that the recipes
// are what emit.mjs produces from this design and library today (a stale or hand-edited recipe fails).
import fs from 'node:fs';
import path from 'node:path';
import * as L from './lib.mjs';
import { recipe, PACKS, partialRecipes } from './emit.mjs';
import { shaderDocument, shaderParts } from './shaders.mjs';

const args = process.argv.slice(2), final = args.includes('--final');
const [designFile, recipesDir] = args.filter(a => !a.startsWith('--'));
if (!designFile) { console.error('usage: node scripts/check.mjs design.json [recipes-dir] [--final]'); process.exit(2); }
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL ' + msg); } else console.log('ok   ' + msg); };
const D = L.deepFreeze(JSON.parse(fs.readFileSync(designFile, 'utf8')));
const range = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n);

// Exercise the exact recipe sent to the editor, including two parts sharing an edge.
{
  const source = fs.readFileSync(new URL('./probe-surface.js', import.meta.url), 'utf8');
  const run = new Function('probe', 'getGeometry', 'report', source);
  const section = { point: [0, 0, 0], owner: 'skin' };
  const probe = { meshes: ['lining', 'skin'], towardView: [0, 2, 0], reach: 3, tolerance: 0.02,
    samples: [section, { point: [4, 0, 0] }] };
  function measure(liningHeight) {
    let rows;
    run(probe, (id, opts) => {
      if (opts.space !== 'world') throw Error('Body sections require world coordinates');
      const y = id === 'skin' ? 0 : liningHeight;
      return { name: id, vertices: [-1,y,-1, 1,y,-1, 1,y,1, -1,y,1], indices: [0,1,2, 0,2,3] };
    }, result => { rows = result; });
    return rows;
  }
  const [clean, outside] = measure(-1);
  ok(clean.status === 'hit' && clean.hits[1]?.offset === -1 && outside.status === 'miss',
    'surface probe resolves a recessed lining, a shared triangle edge and a miss');
  const [crossed] = measure(0.5);
  ok(crossed.status === 'wrong owner' && crossed.hits[0].offset === 0.5 &&
    measure(-0.01)[0].status === 'close surfaces', 'surface probe detects a protruding or nearly coincident lining');
}

// --- the interpolation never bulges: between two stations, every column stays within their values ------------
for (const [tabName, tab] of [['body', D.body], ['cabin', D.cabin]]) {
  const T = L.stationTable(tab);
  let worst = 0, where = '';
  for (let c = 1; c < tab.cols.length; c++) for (let i = 0; i < tab.rows.length - 1; i++) {
    const a = tab.rows[i], b = tab.rows[i + 1], lo = Math.min(a[c], b[c]), hi = Math.max(a[c], b[c]);
    for (const x of range(a[0], b[0], 40)) {
      const v = T[tab.cols[c]](x), over = Math.max(lo - v, v - hi, 0);
      if (over > worst) { worst = over; where = `${tab.cols[c]} at x=${x.toFixed(3)}`; }
    }
  }
  ok(worst < 1e-9, `${tabName} table: no overshoot between stations (worst ${(worst * 1000).toFixed(2)} mm ${where})`);
  ok(tab.rows.every((r, i) => i === 0 || r[0] > tab.rows[i - 1][0]), `${tabName} table: stations in increasing x`);
}

// --- every section is a valid, ordered outline --------------------------------------------------------------
{
  const T = L.stationTable(D.body), F = D.bodyLayout.fillets;
  const bad = [];
  for (const x of range(T.x0, T.x1, 200)) {
    const deckEdge = T.deck(x) - D.crown;
    if (!(deckEdge > T.shoulder(x))) bad.push(`deck edge not above shoulder at x=${x.toFixed(2)}`);
    if (!(Math.hypot(T.half(x) - T.deckHalf(x), deckEdge - T.shoulder(x)) > F[1] + F[2])) bad.push(`upper flank shorter than its two fillets at x=${x.toFixed(2)}`);
    if (!(T.shoulder(x) > T.lower(x)) || !(Math.hypot(T.half(x) - T.lowerHalf(x), T.shoulder(x) - T.lower(x)) > F[2])) bad.push(`lower flank too short at x=${x.toFixed(2)}`);
    if (!(T.lower(x) > T.bottom(x))) bad.push(`lower edge not above bottom at x=${x.toFixed(2)}`);
    // Behind a wrap crease the facet is one plane leaning back: its lower line may stand out of the shoulder by the
    // crease's slant (t * k * height), no more.
    const lean = Math.max(0, ...(D.panels.body || []).filter(p => p.wrap).map(p => p.wrap.t * p.wrap.k * (T.shoulder(x) - T.lower(x)) + 0.005));
    if (!(T.deckHalf(x) < T.half(x) && T.lowerHalf(x) <= T.half(x) + lean && T.bottomHalf(x) <= T.lowerHalf(x)))
      bad.push(`half-widths not ordered (deck < shoulder >= lower >= bottom) at x=${x.toFixed(2)}`);
  }
  ok(bad.length === 0, 'body sections ordered top to bottom and inside the shoulder' + (bad.length ? ': ' + bad.slice(0, 3).join('; ') : ''));
  // Lamps (bezels and mirrored pairs included) sit inside their end face: within its half-width at their height and
  // between its bottom and deck. A bezel corner outside the face hangs in the air beside the tail.
  {
    const out = [];
    for (const l of L.lampList(D)) {
      const xe = l.end === 'nose' ? T.x1 : T.x0, w = l.bezel ? l.bezel.width : 0, top = l.y + l.halfHeight + w, low = l.y - l.halfHeight - w;
      const reach = Math.abs(l.z || 0) + l.halfWidth + w;
      // the face's half-width at a height: deck edge -> shoulder -> lower -> bottom, linear between them
      const pts = [[T.deck(xe), T.deckHalf(xe)], [T.shoulder(xe), T.half(xe)], [T.lower(xe), T.lowerHalf(xe)], [T.bottom(xe), T.bottomHalf(xe)]];
      const halfAt = y => { for (let i = 0; i < 3; i++) { const [y0, h0] = pts[i], [y1, h1] = pts[i + 1]; if (y <= y0 && y >= y1) return h0 + (h1 - h0) * (y0 - y) / (y0 - y1); } return 0; };
      if (!(top <= T.deck(xe) + 1e-6 && low >= T.bottom(xe) - 1e-6)) out.push(`${l.name} spans ${low.toFixed(3)}..${top.toFixed(3)} m, face ${T.bottom(xe).toFixed(3)}..${T.deck(xe).toFixed(3)}`);
      else if (!(reach <= Math.min(halfAt(top), halfAt(low)) + 1e-6)) out.push(`${l.name} reaches ${reach.toFixed(3)} m, face half-width ${Math.min(halfAt(top), halfAt(low)).toFixed(3)}`);
    }
    ok(out.length === 0, 'lamps and bezels fit inside their end face' + (out.length ? ': ' + out.slice(0, 3).join('; ') : ''));
  }
  // A wrapped pod (flat + wrap) folds along its crease; the body under it must turn in with it: the pod's face stays
  // outside the body (no skin poking through) and within its return lip (no open gap), at the shoulder and lower lines.
  for (const p of (D.panels.body || []).filter(q => q.wrap)) {
    const w = p.wrap, lift = p.lift || 0, lip = p.lip !== undefined ? p.lip : D.panels.lip, out = [];
    let zf = 0;
    for (const x of range(Math.max(p.x0, T.x0), Math.min(p.x1, T.x1), 100)) zf = Math.max(zf, T.half(x) + lift, T.lowerHalf(x) + lift);
    for (const x of range(Math.max(p.x0, T.x0), Math.min(p.x1, T.x1), 200)) for (const [y, z] of [[T.shoulder(x), T.half(x)], [T.lower(x) + 0.03, T.lowerHalf(x)]]) {
      const gap = zf - w.t * Math.max(0, w.x + w.k * (y - w.h) - x) - z;
      if (!(gap > 0.005 && gap < lip + lift)) out.push(`gap ${(gap * 100).toFixed(1)} cm at x=${x.toFixed(2)} y=${y.toFixed(2)}`);
    }
    ok(out.length === 0, `${p.name}: wrapped pod stays outside the body and within its lip` + (out.length ? ': ' + out.slice(0, 3).join('; ') : ''));
  }
  const body = L.bodyLoft(D);
  let mono = true;
  for (const x of range(T.x0, T.x1, 100)) { const c = body.column(x, false); for (let j = 1; j < c.length; j++) if (c[j][1] > c[j - 1][1] + 1e-9) mono = false; }
  ok(mono, 'section samples fall monotonically from the top centre (needed to cut the openings)');
}

// --- wheels: openings clear the tyres (front at steering lock), tyres stay inside the skin under a spat --------
{
  const body = L.bodyLoft(D), LOCK = 28 * Math.PI / 180;
  for (const a of D.axles) {
    const steer = a.opening.type === 'arch' && a.x > 0 ? LOCK : 0;
    let margin = 1;
    for (const y of range(a.hub, a.hub + a.radius, 30)) {
      const half = Math.sqrt(Math.max(0, a.radius * a.radius - (y - a.hub) ** 2)) * Math.cos(steer) + a.width / 2 * Math.sin(steer);
      for (const x of [a.x - half, a.x + half]) {
        const cut = L.openingCut(D.axles, x);
        if (a.opening.type === 'arch') margin = Math.min(margin, cut - y);
        else if (y < a.opening.height) margin = Math.min(margin, cut - y);
      }
    }
    if (a.opening.type === 'arch') ok(margin >= 0, `${a.name} arch clears the tyre${steer ? ' at 28 deg steering lock' : ''} (margin ${(margin * 1000).toFixed(0)} mm)`);
    else ok(a.opening.clearance >= 0.01 && a.opening.height <= a.hub + 0.05, `${a.name} spat: 10 mm or more around the tyre, lower edge near hub height`);
    const drop = a.radius - a.hub;
    ok(drop >= 0 && drop <= 0.03 * a.radius, `${a.name} tyre sits on the ground: loaded drop ${(drop * 1000).toFixed(0)} mm (0 to 3 % of the radius; hub = radius minus it)`);
    const deckEdge = L.stationTable(D.body).deck(a.x) - D.crown;
    if (a.opening.type === 'arch') ok(a.hub + a.radius + a.opening.clearance < deckEdge - D.bodyLayout.fillets[1], `${a.name} arch top stays below the deck-edge fillet (${((deckEdge - D.bodyLayout.fillets[1] - a.hub - a.radius - a.opening.clearance) * 1000).toFixed(0)} mm)`);
    const outer = a.halfTrack + a.width / 2 + 0.008; // sidewall bulge
    let inside = 1;
    for (const y of range(Math.max(a.hub, L.openingCut(D.axles, a.x)), a.hub + a.radius, 20)) {
      const s = L.surfaceAt(body, a.x, y, 0, body.idx.last);
      inside = Math.min(inside, body.point(a.x, s, false)[2] - outer);
    }
    if (a.opening.type === 'spat') ok(inside >= 0.008, `${a.name} tyre stays 8 mm inside the spat skin (${(inside * 1000).toFixed(0)} mm)`);
    const sk = L.surfaceAt(body, a.x, a.hub, 0, body.idx.last), skin = body.point(a.x, sk, false)[2];
    ok(outer - skin < 0.03, `${a.name} tyre is not more than 30 mm proud of the body at hub height (${((outer - skin) * 1000).toFixed(0)} mm)`);
  }
}

// --- the cabin sits on the deck, inside it -------------------------------------------------------------------
{
  const C = L.stationTable(D.cabin), B = L.stationTable(D.body);
  let ok1 = true;
  for (const x of range(C.x0, C.x1, 60)) if (C.beltHalf(x) > B.deckHalf(x) - 0.02 || C.topHalf(x) > C.beltHalf(x)) ok1 = false;
  ok(ok1, 'cabin belt within the deck (20 mm margin), roof no wider than the belt');
  ok(C.x0 >= B.x0 && C.x1 <= B.x1, 'cabin within the body length');
}

// --- panels: parameters resolve, ranges ordered ---------------------------------------------------------------
{
  const body = L.bodyLoft(D), cabin = L.cabinLoft(D);
  let bad = [];
  for (const [loft, list] of [[body, D.panels.body], [cabin, D.panels.cabin]]) for (const p of list) {
    try {
      const s0 = L.sValue(loft.idx, p.s0), s1 = L.sValue(loft.idx, p.s1);
      if (!(s0 < s1) || Math.abs(s0) > loft.idx.last || Math.abs(s1) > loft.idx.last) bad.push(p.name + ' s range');
      if (!(p.x0 < p.x1) || p.x0 < loft.x0 - 1e-9 || p.x1 > loft.x1 + 1e-9) bad.push(p.name + ' x range');
      if (!D.materials[p.material]) bad.push(p.name + ' material ' + p.material);
    } catch (e) { bad.push(p.name + ': ' + e.message); }
  }
  ok(bad.length === 0, 'panels: section parameters, ranges and materials valid' + (bad.length ? ': ' + bad.join(', ') : ''));
}

// --- every part builds: finite numbers, under the 60k-vertex customMesh cap -------------------------------------
{
  let total = 0, bad = [];
  for (const part of D.parts) {
    for (const it of L.partItems(D, part)) {
      if (!D.materials[it.material]) bad.push(it.name + ' material');
      if (!it.mesh) continue;
      const n = it.mesh.vertices.length / 3;
      total += n;
      if (n > 60000) bad.push(it.name + ' over 60k vertices');
      if (it.mesh.vertices.some(v => !Number.isFinite(v)) || (it.mesh.normals || []).some(v => !Number.isFinite(v))) bad.push(it.name + ' non-finite');
      if (it.mesh.indices.some(i => i >= n)) bad.push(it.name + ' index out of range');
    }
  }
  ok(bad.length === 0, `all parts build (${total} vertices)` + (bad.length ? ': ' + bad.slice(0, 5).join(', ') : ''));
}

// --- recipes: fresh, under the loop budget, runner works against a mock DSL --------------------------------------
if (recipesDir) {
  const files = fs.readdirSync(recipesDir).filter(f => f.endsWith('.js')).sort();
  const manifest = path.join(recipesDir, 'partial.json'), partial = fs.existsSync(manifest) ? JSON.parse(fs.readFileSync(manifest, 'utf8')) : null;
  const originFile = files.find(f => /const ORIGIN/.test(fs.readFileSync(path.join(recipesDir, f), 'utf8'))) || files[0];
  const originLine = fs.readFileSync(path.join(recipesDir, originFile), 'utf8').match(/const ORIGIN = Object\.freeze\(\[([^\]]*)\]\)/);
  const origin = originLine ? originLine[1].split(',').map(Number) : [0, 0, 0];
  if (partial) {
    const want = partialRecipes(D, partial.only, origin);
    ok(files.length === want.length, `partial rebuild (only ${partial.only}): ${want.length} recipes in ${recipesDir}`);
    for (const w of want) { const f = path.join(recipesDir, w.name); ok(fs.existsSync(f) && fs.readFileSync(f, 'utf8') === w.src, `${w.name}: identical to what emit.mjs makes now (re-emit after any change)`); }
  } else {
    const packed = files.length === PACKS.length + 1;
    const parts = (packed ? PACKS.map(p => p.join('+')) : D.parts).concat(['finish']);
    ok(files.length === parts.length, `${parts.length} recipes in ${recipesDir}`);
    parts.forEach((part, i) => {
      const f = files[i], src = f ? fs.readFileSync(path.join(recipesDir, f), 'utf8') : '';
      ok(src === recipe(D, part, origin), `${f || part}: identical to what emit.mjs makes now (re-emit after any change)`);
    });
  }
  const mats = new Set(); let objs = 0;
  const counter = { n: 0 };
  const instrument = s => s
    .replace(/\bfor \(((?:const|let) [^;()]*?) of ([^)]+)\)/g, 'for ($1 of __it($2))')
    .replace(/\bfor \(([^;()]*);([^;]*);/g, 'for ($1;(__c.n++, $2);')
    .replace(/\bwhile \(/g, 'while (__c.n++, ')
    .replace(/\.(map|forEach|filter|some|findIndex)\(/g, '.__$1(');
  for (const m of ['map', 'forEach', 'filter', 'some', 'findIndex'])
    if (!Array.prototype['__' + m]) Object.defineProperty(Array.prototype, '__' + m, { value(fn) { counter.n += this.length; return this[m](fn); } });
  const dsl = {
    customMesh: m => { objs++; if (m.vertices.length / 3 > 60000) throw new Error('over 60k vertices'); },
    mesh: () => { objs++; }, add: () => { objs++; return {}; }, setPlayCamera: () => {}, createMaterial: n => mats.add(n), applyMaterial: n => { if (!mats.has(n)) throw new Error('no material ' + n); },
    __c: counter, __it: a => { counter.n += a.length || 0; return a; },
  };
  for (const name of ['position', 'rotation', 'rename', 'color', 'shading', 'opacity', 'report', 'select', 'group', 'ungroup', 'remove', 'background',
    'environment', 'sky', 'fx', 'fog', 'updateLight', 'lookFrom', 'playControls']) dsl[name] = () => {};
  for (const f of files) {
    counter.n = 0;
    const before = objs;
    try {
      new Function(...Object.keys(dsl), instrument(fs.readFileSync(path.join(recipesDir, f), 'utf8')))(...Object.values(dsl));
      ok(counter.n < 700000, `${f}: creates ${objs - before} objects, ${counter.n} loop iterations (budget 1M, keep under 700k)`);
    } catch (e) { ok(false, `${f}: ${e.message}`); }
  }
  if (!partial) ok(objs > 0 && mats.size === Object.keys(D.materials).length, `recipes create ${objs} objects and all ${mats.size} materials`);
  if (D.shaders) {
    const f = path.join(recipesDir, 'shaders.html');
    ok(fs.existsSync(f) && fs.readFileSync(f, 'utf8') === shaderDocument(JSON.parse(JSON.stringify(D)), origin), 'shaders.html: identical to what shaders.mjs makes now');
    // The document is generated text: a comment that swallows the end of a line still "matches". Parse its script.
    const js = (shaderDocument(JSON.parse(JSON.stringify(D)), origin).match(/<script>\n([\s\S]*)<\/script>/) || [])[1] || '';
    let syntax = '';
    try { new Function(js); } catch (e) { syntax = e.message; }
    ok(js.length > 0 && !syntax, 'shaders.html: its script parses' + (syntax ? ': ' + syntax : ''));
  }
}

// --- shaders: every part the document restyles exists in the recipes ---------------------------------------------
if (D.shaders) {
  const names = new Set(D.parts.flatMap(p => L.partItems(D, p).map(it => it.name)));
  if (D.studio && D.studio.contactShadow) names.add('Contact Shadow'); // made by the finish recipe
  const missing = Object.values(shaderParts(D)).flat().filter(n => !names.has(n));
  ok(missing.length === 0, 'shader document targets only parts the recipes build' + (missing.length ? ': ' + missing.join(', ') : ''));
}

// --- chin: a coherent blade, clear of the front wheel opening -------------------------------------------------
if (D.chin) {
  const c = D.chin, front = D.axles.reduce((m, a) => Math.max(m, a.x + a.radius + a.opening.clearance), -9);
  ok(c.x0 < c.x1 && c.x1 < c.tip && c.bottom < c.tipY && c.tipY < c.top && c.frontHalf <= c.halfWidth, 'chin: x0 < x1 < tip, bottom < tipY < top, frontHalf <= halfWidth');
  ok(c.x0 >= front, `chin starts ahead of the front wheel opening (${c.x0} >= ${front.toFixed(3)} m)`);
  if (c.cover) ok(c.cover.x > c.x1 && c.cover.y > c.top, 'chin cover rises forward from the chin top to under the nose');
}

// --- play camera: it aims at the orbit pivot, the car's bounding-box centre (else the view jumps on the first drag) --
if (D.studio && D.studio.playCamera) {
  const rows = D.body.rows, top = Math.max(...D.cabin.rows.map(r => r[D.cabin.cols.indexOf('top')]));
  const c = [(rows[0][0] + rows[rows.length - 1][0]) / 2, top / 2, 0], at = D.studio.playCamera.at;
  const off = Math.hypot(at[0] - c[0], at[1] - c[1], at[2] - c[2]);
  ok(off < 0.08, `playCamera.at within 8 cm of the car's centre [${c.map(v => v.toFixed(2))}] (off ${off.toFixed(3)} m)`);
}

// --- drive: the wheel groups are named from the axles' initials, and the document needs its camera and shadow ---------
if (D.drive) {
  const initials = D.axles.map(a => a.name[0]);
  ok(new Set(initials).size === initials.length, 'drive: axle names start with different letters (wheel groups are named from them): ' + initials.join(', '));
  ok(!!D.shaders && !!D.studio.playCamera, 'drive: the design has shaders and studio.playCamera (the document drives that camera)');
  ok((D.drive.steerMax ?? 28) <= 28, `drive: steerMax ${D.drive.steerMax ?? 28} deg stays within the 28 deg lock the front arch is checked for`);
  const g = D.drive.grip ?? 1, t = D.drive.topSpeed ?? 45;
  ok(g > 0 && g <= 2 && t > 0 && t <= 120, `drive: grip ${g} g and topSpeed ${t} m/s are plausible`);
}

// --- shaders: a PBR paint needs its baked studio, with every field the document reads -----------------------------
if (D.shaders) {
  const look = D.shaders.look, pbr = ['paint', 'paintHi'].filter(k => look[k] && look[k].mode === 'pbr');
  if (look.metals) ok(look.env && Object.values(look.metals).every(m => Array.isArray(m.tint) && typeof m.rough === 'number'), 'look.metals: each has tint and rough, and look.env exists');
  if (pbr.length) {
    const E = look.env || {}, num = v => typeof v === 'number' && isFinite(v);
    const okEnv = ['floor', 'wall', 'tint'].every(k => Array.isArray(E[k]) && E[k].every(num)) && Array.isArray(E.top) && E.top.length === 3 &&
      num(E.rise) && num(E.blur) && E.key && Array.isArray(E.key.dir) && num(E.key.cos) && num(E.key.k) && Array.isArray(E.strips);
    ok(okEnv, 'pbr paint: look.env has floor, wall, tint, rise, top[3], key {dir, cos, k}, strips, blur');
    ok(pbr.every(k => ['metal', 'rough', 'brushRough', 'env'].every(f => num(look[k][f]))), 'pbr paint: metal, rough, brushRough, env set on ' + pbr.join(', '));
  }
}

// --- the parts kit: the example wagon builds and passes its own checks ------------------------------------------
{
  const { spawnSync } = await import('node:child_process'), os = await import('node:os');
  const kitDir = path.join(path.dirname(new URL(import.meta.url).pathname), 'parts'), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'parts-'));
  const r = spawnSync(process.execPath, [path.join(kitDir, 'build.mjs'), path.join(kitDir, 'example-wagon'), tmp], { encoding: 'utf8' });
  ok(r.status === 0, 'parts kit: the example wagon builds and passes its checks' + (r.status ? '\n' + r.stdout : ''));
  fs.rmSync(tmp, { recursive: true, force: true });
}

// --- final: nothing temporary left in the skill -------------------------------------------------------------------
if (final) {
  const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
  const hits = [], word = new RegExp('\\b' + 'TE' + 'MP' + '\\b');
  const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (/\.(mjs|js|json|md)$/.test(e.name) && word.test(fs.readFileSync(p, 'utf8'))) hits.push(path.relative(root, p)); } };
  walk(root);
  ok(hits.length === 0, 'no temporary (T-E-M-P) code left in the skill' + (hits.length ? ': ' + hits.join(', ') : ''));
}

console.log(fails ? `\n${fails} check(s) failed` : '\nall checks passed');
process.exit(fails ? 1 : 0);
