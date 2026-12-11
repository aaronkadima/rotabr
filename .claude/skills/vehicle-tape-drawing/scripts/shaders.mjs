// The car's HTML-content document: custom TSL materials for the painted panels (brushed metal), the glass (with a
// ray-cast fake interior) and the lamp emitters, plus the play camera's rest pose. Generated from the design, so the
// part names always match the recipes. Send it with set_html_content; it runs in Play, the Preview tab and exports.
//
// Why custom shaders at all: a custom (createCustomMaterial) material does NOT receive Spline's environment
// reflections, so a metal custom material reads black. These shaders reflect a small procedural studio instead
// (graded wall, floor below the horizon, two softboxes) from the reflected view vector, which is also what makes the
// panels' creases catch light the way a studio photo does. paint.mode "pbr" (opt-in) makes the panels a real metal lit by
// the scene and by its own studio baked from look.env.
import * as L from './lib.mjs';
import { driveMarkup, driveScript } from './drive.mjs';

export function shaderParts(D) {
  const parts = { paint: [], paintHi: [], nose: [], tail: [], roof: [], glass: [], glassSide: [], lampWhite: [], lampRed: [] };
  const add = (key, name) => { if (parts[key]) parts[key].push(name); };
  const metals = D.shaders.look.metals || {};
  for (const m of Object.keys(metals)) parts['metal_' + m] = [];
  for (const p of D.panels.body) {
    const key = p.material === 'paint' && p.lift ? 'paintHi' : p.material;
    for (const tag of p.mirror ? [' R', ' L'] : ['']) add(key, p.name + tag);
  }
  // The tail cap has its own key: under the HDRI's scene lighting a PBR tail turns cyan (findings, Shaders).
  if (D.panels.capMaterial === 'paint') { add('nose', 'Nose Cap'); add('tail', 'Tail Cap'); }
  for (const p of D.panels.cabin) for (const tag of p.mirror ? [' R', ' L'] : ['']) add(p.material === 'trim' ? 'roof' : p.material, p.name + tag);
  add('roof', 'Cabin Front Cap'); add('roof', 'Cabin Rear Cap');
  for (const l of L.lampList(D)) { add(l.material, l.name + ' Emitter'); if (l.glow) parts['glow_' + l.name.replace(/\W/g, '')] = [l.name + ' Glow']; }
  // look.metals: parts of these recipe materials (rim lips, spokes...) become custom metals on the PBR studio.
  // Detail parts in the body material (vent blades) take the paint shader too.
  const named = new Set(Object.values(parts).flat());
  for (const p of D.parts) for (const it of L.partItems(D, p)) {
    if (metals[it.material]) add('metal_' + it.material, it.name);
    else if (it.material === 'paint' && !named.has(it.name) && !/Cap$/.test(it.name)) add('paint', it.name);
  }
  if (D.studio.contactShadow) parts.shadow = ['Contact Shadow'];
  return parts;
}

// Interior boxes and far walls in Spline units, from the design's metres.
function interior(D, origin) {
  const u = D.unit, I = D.shaders.interior, o = origin;
  const box = (x0, x1, y0, y1, z0, z1) => [[o[0] + x0 * u, o[1] + y0 * u, o[2] + z0 * u], [o[0] + x1 * u, o[1] + y1 * u, o[2] + z1 * u]];
  return {
    seatA: box(I.seatX[0], I.seatX[1], 0.3, I.seatTop, I.seatZ[0], I.seatZ[1]),
    seatB: box(I.seatX[0], I.seatX[1], 0.3, I.seatTop, -I.seatZ[1], -I.seatZ[0]),
    dash: box(I.dashX[0], I.dashX[1], I.dashY[0], I.dashY[1], -I.dashHalf, I.dashHalf),
    // Headrests: the top of each seat back, narrowed, so the backs read as seats and not as boxes.
    headA: box(I.seatX[0] + 0.02, I.seatX[1], I.seatTop, I.seatTop + I.headrest, (I.seatZ[0] + I.seatZ[1]) / 2 - 0.12, (I.seatZ[0] + I.seatZ[1]) / 2 + 0.12),
    headB: box(I.seatX[0] + 0.02, I.seatX[1], I.seatTop, I.seatTop + I.headrest, -(I.seatZ[0] + I.seatZ[1]) / 2 - 0.12, -(I.seatZ[0] + I.seatZ[1]) / 2 + 0.12),
    // Steering wheel: a ring in the plane x = wheel.x, centred at (y, z), radii r[0]..r[1].
    wheel: I.wheel.rake !== undefined && I.seats ? null : [o[0] + I.wheel.x * u, o[1] + I.wheel.y * u, o[2] + I.wheel.z * u, I.wheel.r[0] * u, I.wheel.r[1] * u],
    farZ: I.farZ * u, farX: o[0] + I.farX * u, beltY: o[1] + I.belt * u, roofY: o[1] + I.roof * u,
    boxes: I.seats ? seatBoxes(I, o, u) : null,
  };
}

// seats {x (seat-back x), zc (seat centre |z|), halfWidth, hip, recline (deg)}: each seat as oriented boxes in Spline
// units [cx, cy, cz, hx, hy, hz, angle about z (rad)]: a reclined back with two side bolsters, a headrest, a cushion,
// plus a centre console. Shaded by face in the glass shader, they read as seats, not as a skyline of boxes.
function seatBoxes(I, o, u) {
  const S = I.seats, a = S.recline * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a), out = [];
  const box = (x, y, z, hx, hy, hz, ang) => out.push([o[0] + x * u, o[1] + y * u, o[2] + z * u, hx * u, hy * u, hz * u, ang]);
  const up = (d) => [S.x - sa * d, S.hip + ca * d]; // along the reclined back, d metres above the hip
  for (const sd of [1, -1]) {
    const zc = sd * S.zc, w = S.halfWidth, [bx, by] = up(0.27), [hx, hy] = up(0.6);
    box(bx, by, zc, 0.05, 0.27, w - 0.04, a);
    for (const e of [1, -1]) box(bx + 0.035 * ca, by, zc + e * (w - 0.035), 0.065, 0.25, 0.035, a);
    box(hx, hy, zc, 0.045, 0.07, 0.12, a);
    box(S.x + 0.26, S.hip + 0.03, zc, 0.24, 0.06, w, 0.12);
  }
  box(S.x + 0.5, S.hip + 0.05, 0, 0.32, 0.1, 0.1, 0.0);
  if (I.wheel.rake !== undefined) out.push(...steeringBoxes(I, o, u));
  return out;
}

// wheel {x, y, z, r: [inner, outer], rake (deg, top leaning forward)}: a steering wheel as boxes rotated about z by
// the rake, then about the wheel's own axis: a rim of 16 segments, 3 spokes, a hub, a column down to the dash, and a
// binnacle hood. A flat ring in a vertical plane read as a line from the side and a faint arc in three-quarters.
function steeringBoxes(I, o, u) {
  const W = I.wheel, k = -W.rake * Math.PI / 180, ck = Math.cos(k), sk = Math.sin(k), out = [];
  const r = (W.r[0] + W.r[1]) / 2, t = (W.r[1] - W.r[0]) / 2, at = (ly, lz, lx = 0) => [W.x + lx * ck - ly * sk, W.y + lx * sk + ly * ck, W.z + lz];
  const box = (p, hx, hy, hz, b) => out.push([o[0] + p[0] * u, o[1] + p[1] * u, o[2] + p[2] * u, hx * u, hy * u, hz * u, k, b]);
  for (let i = 0; i < 16; i++) { const f = i * Math.PI / 8; box(at(r * Math.cos(f), r * Math.sin(f)), 0.018, t, Math.PI * r / 16 + 0.004, f); }
  for (const f of [0, Math.PI, -Math.PI / 2]) box(at(r / 2 * Math.cos(f), r / 2 * Math.sin(f)), 0.008, 0.014, r / 2, f + Math.PI / 2);
  box(at(0, 0), 0.025, 0.045, 0.045, 0);
  box(at(0, 0, 0.16), 0.15, 0.03, 0.03, 0);
  box([W.x + 0.2, I.dashY[1] + 0.02, W.z], 0.08, 0.035, 0.15, 0);
  return out;
}

export function shaderDocument(D, origin = [0, 0, 0]) {
  L.deepFreeze(D);
  const S = D.shaders, look = JSON.parse(JSON.stringify(S.look));
  look.glassSide = Object.assign(look.glassSide, interior(D, origin));
  // The nose face goes black below its lowest opening's band (the splitter zone); above it stays titanium, so the
  // nose reads as a blunt face with the light bar and the intake set into it, not as a blade over a black void.
  const low = D.lamps.filter(l => l.end === 'nose').sort((a, b) => (a.y - a.halfHeight) - (b.y - b.halfHeight))[0];
  look.tail = D.studio.hdriLighting === false ? look.paint : Object.assign({}, look.paint, { mode: 'studio' });
  // The tail face goes black up to the top of its lowest band (the diffuser): a dark bumper under a titanium tail.
  const lowT = D.lamps.filter(l => l.end === 'tail').sort((a, b) => a.y - b.y)[0];
  // tailBumper: true (up to that band) or { height (m), tone (0 black .. 1 titanium) }: a bumper in dark metal keeps
  // the black vents set into it readable.
  const TB = D.tailBumper, tbH = TB && TB.height !== undefined ? TB.height : lowT ? lowT.y + lowT.halfHeight : 0;
  if (TB) look.tail = Object.assign({}, look.tail, { blackBelow: origin[1] + tbH * D.unit, belowTone: TB.tone || 0 });
  look.nose = Object.assign({}, look.paint, { blackBelow: origin[1] + (low ? low.y - low.halfHeight : 0) * D.unit });
  // Lamps: the emitter's hot core needs its centre line and half height; a lamp with `glow` gets a halo material.
  look.glows = {};
  for (const l of L.lampList(D)) {
    const lk = look[l.material];
    if (!lk || !Array.isArray(lk.color)) continue;
    if (lk.core && lk.hh === undefined) lk.hh = l.innerHalfHeight * D.unit;
    if (l.glow) look.glows['glow_' + l.name.replace(/\W/g, '')] = { color: lk.color, hh: l.halfHeight * D.unit, hz: l.halfWidth * D.unit, strength: l.glow };
  }
  // Contact shadow: a soft rounded rectangle under the car (the key light's shadow alone leaves it floating).
  if (D.studio.contactShadow) { const sh = look.shadow; look.shadow = { half: sh.half.map(h => h * D.unit), soft: sh.soft * D.unit, strength: sh.strength }; }
  const u = D.unit, c = D.studio.playCamera, at = [origin[0] + c.at[0] * u, origin[1] + c.at[1] * u, origin[2] + c.at[2] * u];
  const pos = [origin[0] + c.pos[0] * u, origin[1] + c.pos[1] * u, origin[2] + c.pos[2] * u];
  return `<!doctype html>
<html>
<head><meta charset="utf-8"></head>
<body>
${D.drive ? driveMarkup() : ''}<div id="gt-error" style="display:none;position:fixed;left:12px;top:12px;padding:8px 12px;border-radius:8px;background:#b3261e;color:#fff;font:12px system-ui"></div>
<script>
// ${D.name}: custom TSL materials (brushed metal, glass with a fake interior, lamp emitters) and the play camera.
// Generated by shaders.mjs from the design; re-generate instead of editing. Custom materials get no environment
// reflections, so each shader reflects a procedural studio computed from the reflected view vector.
const PREFIX = ${JSON.stringify(D.prefix + ' ')}, CAMERA = ${JSON.stringify(D.prefix + ' Play Camera')};
const LOOK = Object.freeze({
${Object.entries(look).map(([k, v]) => '  ' + JSON.stringify(k) + ': ' + JSON.stringify(v)).join(',\n')},
});
const CAR = { pose: null, rest: null }; // uniforms of the car's pose, made by the glass material, driven by the drive loop
const PARTS = Object.freeze(${JSON.stringify(shaderParts(D))});
const REST = Object.freeze({ pos: ${JSON.stringify(pos)}, at: ${JSON.stringify(at)} });
const fail = (msg) => { const e = document.getElementById('gt-error'); e.style.display = 'block'; e.textContent += msg + ' '; console.warn(msg); };

function studio(T, R) {
  const S = LOOK.studio, up = T.smoothstep(-0.03, 0.03, R.y);
  const wall = T.mix(T.vec3(...S.wallLow), T.vec3(...S.wallHigh), T.smoothstep(0.0, S.rise, R.y)); // rise: how fast tops brighten
  const c = T.mix(T.vec3(...S.floor), wall, up);
  // Top softbox: what the tumblehome of the upper flanks reflects in a side view; too strong, they turn white.
  const box1 = T.pow(T.max(T.dot(R, T.normalize(T.vec3(0.25, 0.92, 0.3))), 0.0), 24.0).mul(S.top);
  const box2 = T.smoothstep(0.975, 0.995, T.dot(R, T.normalize(T.vec3(-0.55, 0.30, 0.78)))).mul(1.2);
  // A thin horizon line; strong, it whitens every near-vertical flank (their reflection sits on the horizon).
  const rim = T.smoothstep(0.0, 0.02, R.y).mul(T.smoothstep(0.06, 0.02, R.y)).mul(S.rim);
  // Long horizontal strip lights: thin bright bands in the reflection, the highlight lines a studio car shows.
  let strips = T.float(0.0);
  for (const [y, w, k] of S.strips || []) strips = strips.add(T.smoothstep(w, 0.0, T.abs(R.y.sub(y))).mul(k));
  return c.add(T.vec3(box1.add(box2).add(rim).add(strips)));
}
function views(T) {
  const V = T.normalize(T.positionWorld.sub(T.cameraPosition)), N = T.normalize(T.normalWorld), R = T.reflect(V, N);
  const fres = T.pow(T.float(1.0).sub(T.clamp(T.dot(N, V.negate()), 0.0, 1.0)), 5.0);
  return { V, N, R, fres };
}
// The PBR paint's environment: an HDR equirectangular studio baked on the CPU from LOOK.env (floor, graded wall, an
// overhead softbox long along the car, a key softbox, horizontal strip lights). As the material's envMap it is
// blurred by roughness (mip levels), so a facet reflects a blurred studio the way a real metal panel does, and the
// metal keeps the scene's lights and shadows. Directions follow three's equirect mapping: u from atan2(z, x), v from y.
let studioTexture = null;
function bakeStudio(three) {
  if (studioTexture) return studioTexture;
  // Half floats: WebGPU cannot filter 32-bit float textures, and the prefilter samples this one linearly.
  const E = LOOK.env, W = 512, H = 256, data = new Uint16Array(W * H * 4), f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer);
  const half = (v) => { f32[0] = v; const x = u32[0], e = ((x >> 23) & 0xff) - 112; return e <= 0 ? 0 : e >= 31 ? 0x7bff : (e << 10) | ((x >> 13) & 0x3ff); };
  const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const kl = Math.hypot(...E.key.dir), kd = E.key.dir.map(v => v / kl);
  for (let j = 0; j < H; j++) {
    const lat = ((j + 0.5) / H - 0.5) * Math.PI, y = Math.sin(lat), cl = Math.cos(lat);
    for (let i = 0; i < W; i++) {
      const lon = ((i + 0.5) / W - 0.5) * 2 * Math.PI, x = cl * Math.cos(lon), z = cl * Math.sin(lon);
      let v = y < 0 ? E.floor[0] + (E.floor[1] - E.floor[0]) * sm(0, 0.5, -y) : E.wall[0] + (E.wall[1] - E.wall[0]) * sm(0, E.rise, y);
      if (y > 0.05) { // overhead softbox: |x/y| < top[1], |z/y| < top[2], soft edges
        const ax = Math.abs(x / y), az = Math.abs(z / y);
        v += E.top[0] * (1 - sm(E.top[1], E.top[1] * 1.2, ax)) * (1 - sm(E.top[2], E.top[2] * 1.2, az));
      }
      v += E.key.k * sm(E.key.cos, E.key.cos + 0.02, x * kd[0] + y * kd[1] + z * kd[2]);
      for (const [sy, w, k] of E.strips) v += k * (1 - sm(0, w, Math.abs(y - sy)));
      const o = 4 * (j * W + i);
      data[o] = half(v * E.tint[0]); data[o + 1] = half(v * E.tint[1]); data[o + 2] = half(v * E.tint[2]); data[o + 3] = 0x3c00;
    }
  }
  const t = new three.DataTexture(data, W, H, three.RGBAFormat ?? 1023, three.HalfFloatType ?? 1016);
  t.mapping = three.EquirectangularReflectionMapping ?? 303;
  t.magFilter = three.LinearFilter ?? 1006;
  t.minFilter = three.LinearMipmapLinearFilter ?? 1008;
  t.generateMipmaps = true; // the mip chain is the roughness blur (see the paint's envNode)
  t.colorSpace = three.LinearSRGBColorSpace ?? 'srgb-linear';
  t.needsUpdate = true;
  return (studioTexture = t);
}
function hash(T, v) { return T.fract(T.sin(v.mul(12.9898)).mul(43758.5453)); }
function vnoise(T, t) { const i = T.floor(t), f = T.fract(t); return T.mix(hash(T, i), hash(T, i.add(1.0)), T.smoothstep(0.0, 1.0, f)); }

async function makeMaterials() {
  const out = {};
  for (const key of ['paint', 'paintHi', 'nose', 'tail']) out[key] = await spline.createCustomMaterial((three) => {
    const T = three.tsl, L = LOOK[key], m = new three.MeshStandardNodeMaterial();
    const { N, R, fres } = views(T), p = T.positionLocal; // car space: the meshes are baked in it, so the car can move
    // Brushed along the car's length: the streak coordinate runs across the panel (z on top surfaces, y on the sides).
    const band = T.mix(p.y, p.z, T.step(0.5, T.abs(N.y)));
    // Streak frequencies (cycles per unit) stay under the pixel rate at viewing distance, or they alias into wood grain.
    const s = vnoise(T, band.mul(L.brush[0])).mul(0.6).add(vnoise(T, band.mul(L.brush[1]).add(17.0)).mul(0.4)); // straight: no drift along x
    const streak = T.float(1.0 - L.streak / 2).add(s.mul(L.streak)), tint = T.vec3(...L.tint);
    if (L.mode === 'pbr') {
      // Real metal: the baked studio as the environment, plus the scene lights and shadows. The studio is sampled here,
      // blurred by its mip chain at the brushed roughness (.rgb keeps it from being a texture node, which the
      // environment would prefilter again). Brushing varies colour and roughness along the car.
      const rough = T.float(L.rough).add(s.sub(0.5).mul(L.brushRough));
      m.envNode = T.texture(bakeStudio(three), T.equirectUV(R)).level(rough.mul(LOOK.env.blur)).rgb.mul(L.env);
      m.colorNode = tint.mul(streak);
      m.metalnessNode = T.float(L.metal);
      m.roughnessNode = rough;
      if (L.blackBelow) m.colorNode = m.colorNode.mul(T.mix(T.float(L.belowTone || 0), T.float(1.0), T.step(L.blackBelow, p.y)));
      m.side = three.DoubleSide;
      return m;
    }
    m.colorNode = tint.mul(L.diffuse);
    m.roughnessNode = T.float(L.rough || 0.55); // rougher = a softer key-light highlight on the flanks
    m.metalnessNode = T.float(0.0);
    // Top fill: faces that look up (bonnet, deck, upper flanks) brighter than the sides, as under a studio's overhead light.
    const fill = T.pow(T.max(N.y, 0.0), 2.0).mul(LOOK.studio.topFill || 0);
    m.emissiveNode = studio(T, R).mul(T.float(L.reflect).add(fres.mul(0.4))).add(fill).mul(tint).mul(streak);
    if (L.blackBelow) { const up = T.mix(T.float(L.belowTone || 0), T.float(1.0), T.step(L.blackBelow, p.y)); m.colorNode = m.colorNode.mul(up); m.emissiveNode = m.emissiveNode.mul(up.mul(0.95).add(0.05)); }
    m.side = three.DoubleSide; // the tail face is seen from its back side: double-sided, or it vanishes
    return m;
  });
  for (const key of ['glass', 'glassSide', 'roof']) out[key] = await spline.createCustomMaterial((three) => {
    const T = three.tsl, L = LOOK[key], m = new three.MeshStandardNodeMaterial();
    const { R, fres } = views(T);
    let through = T.vec3(...L.tint);
    if (L.seatA) {
      // Fake interior by ray casting: seat backs and dash (boxes), then the far side: door below the belt, studio above.
      // Rays in car space (the meshes' own coordinates), so the interior follows a car that moves or turns: the camera
      // is brought into car space with the car's pose (CAR.pose: world x, y, z of the car's group and its yaw; CAR.rest:
      // the group's rest position). Both stay zero for a parked car, where car space is world space.
      CAR.pose = CAR.pose || T.uniform(new three.Vector4(0, 0, 0, 0)); CAR.rest = CAR.rest || T.uniform(new three.Vector3(0, 0, 0));
      const cw = T.cameraPosition.sub(CAR.pose.xyz), cy = T.cos(CAR.pose.w), sy = T.sin(CAR.pose.w);
      const camL = T.vec3(cw.x.mul(cy).sub(cw.z.mul(sy)), cw.y, cw.x.mul(sy).add(cw.z.mul(cy))).add(CAR.rest);
      const ro = T.positionLocal, rd = T.normalize(ro.sub(camL));
      const hit = (b) => { const t1 = T.vec3(...b[0]).sub(ro).div(rd), t2 = T.vec3(...b[1]).sub(ro).div(rd), tn = T.min(t1, t2), tf = T.max(t1, t2);
        const near = T.max(T.max(tn.x, tn.y), tn.z), far = T.min(T.min(tf.x, tf.y), tf.z); return T.step(near, far).mul(T.step(0.0, far)); };
      const pos = (t) => T.mix(t, T.float(1e6), T.step(t, 0.0));
      const tz = pos(T.sign(rd.z).mul(L.farZ).sub(ro.z).div(rd.z)), tx = pos(T.float(L.farX).sub(ro.x).div(rd.x));
      const yh = ro.y.add(rd.y.mul(T.min(tz, tx)));
      const tr = pos(T.float(L.roofY).sub(ro.y).div(rd.y));
      const farC = T.mix(T.mix(T.vec3(...L.door), T.vec3(...L.through), T.step(L.beltY, yh)), T.vec3(...L.headliner), T.step(tr, T.min(tz, tx)));
      let ring = T.float(0.0);
      if (L.wheel) {
        const W = L.wheel, tw = T.float(W[0]).sub(ro.x).div(rd.x), pw = ro.add(rd.mul(tw));
        const dw = T.length(T.vec2(pw.y.sub(W[1]), pw.z.sub(W[2])));
        ring = T.step(W[3], dw).mul(T.step(dw, W[4])).mul(T.step(0.0, tw));
      }
      if (L.boxes) {
        // Oriented boxes, rotated about z by ang then about their own x by b; the nearest hit wins and its face normal
        // shades it: tops light, sides darker.
        let tBest = T.float(1e6), shade = T.float(0.0);
        for (const [cx, cy, cz, hx, hy, hz, ang, b = 0] of L.boxes) {
          const c = Math.cos(ang), s2 = Math.sin(ang), cb = Math.cos(b), sb = Math.sin(b), o2 = ro.sub(T.vec3(cx, cy, cz));
          const ax = [[c, s2, 0], [-s2 * cb, c * cb, sb], [s2 * sb, -c * sb, cb]]; // the box's local axes in world space
          const loc = (v) => T.vec3(...ax.map((a) => v.x.mul(a[0]).add(v.y.mul(a[1])).add(v.z.mul(a[2]))));
          const ol = loc(o2), dl = loc(rd);
          const t1 = T.vec3(-hx, -hy, -hz).sub(ol).div(dl), t2 = T.vec3(hx, hy, hz).sub(ol).div(dl), tn = T.min(t1, t2), tf = T.max(t1, t2);
          const near = T.max(T.max(tn.x, tn.y), tn.z), far = T.min(T.min(tf.x, tf.y), tf.z);
          const ok = T.step(near, far).mul(T.step(0.0, near)).mul(T.step(near, tBest));
          const isX = T.step(T.max(tn.y, tn.z), tn.x), isY = T.step(T.max(tn.x, tn.z), tn.y).mul(T.float(1.0).sub(isX));
          const side = T.float(1.0).sub(isX).sub(isY);
          const ny = isX.mul(T.sign(dl.x).negate()).mul(ax[0][1]).add(isY.mul(T.sign(dl.y).negate()).mul(ax[1][1])).add(side.mul(T.sign(dl.z).negate()).mul(ax[2][1]));
          const sh = T.float(0.55).add(T.max(ny, 0.0).mul(0.6)).add(side.mul(0.12));
          tBest = T.mix(tBest, near, ok); shade = T.mix(shade, sh, ok);
        }
        const solid = T.max(T.step(tBest, 1e5), T.max(hit(L.dash), ring));
        through = T.mix(farC, T.vec3(...L.seat).mul(T.max(shade, 0.7)), solid);
      } else {
        const solid = T.max(T.max(T.max(hit(L.seatA), hit(L.seatB)), T.max(hit(L.headA), hit(L.headB))), T.max(hit(L.dash), ring));
        through = T.mix(farC, T.vec3(...L.seat), solid);
      }
    }
    m.colorNode = through.mul(0.25);
    m.roughnessNode = T.float(0.15);
    m.metalnessNode = T.float(0.0);
    m.emissiveNode = studio(T, R).mul(T.float(L.base).add(fres.mul(L.reflect))).add(through.mul(T.float(0.85).sub(fres.mul(0.6))));
    m.side = three.DoubleSide;
    return m;
  });
  // Plain metals (wheels, brakes): the same baked studio, blurred at their roughness. Spline's own layered metals
  // need the HDRI's scene lighting, which tints the custom paint (findings): these replace them.
  for (const [name, M] of Object.entries(LOOK.metals || {})) out['metal_' + name] = await spline.createCustomMaterial((three) => {
    const T = three.tsl, m = new three.MeshStandardNodeMaterial(), { R } = views(T);
    // contrast (> 1) raises the reflection to a power: the studio's even walls go dark, its lights stay bright, and
    // a polished lip reads as chrome (thin bright streaks on dark) instead of a flat light band, a whitewall.
    const env = T.texture(bakeStudio(three), T.equirectUV(R)).level(T.float(M.rough * LOOK.env.blur)).rgb;
    m.envNode = M.contrast ? T.pow(env, T.vec3(M.contrast)) : env;
    m.colorNode = T.vec3(...M.tint);
    m.metalnessNode = T.float(M.metal ?? 1);
    m.roughnessNode = T.float(M.rough);
    m.side = three.DoubleSide;
    return m;
  });
  if (LOOK.shadow) out.shadow = await spline.createCustomMaterial((three) => {
    const T = three.tsl, L = LOOK.shadow, m = new three.MeshBasicNodeMaterial(), p = T.positionLocal;
    const q = T.abs(T.vec2(p.x, p.y)).sub(T.vec2(...L.half)); // the plane's own x, y: it travels with the car
    const d = T.length(T.max(q, 0.0)).add(T.min(T.max(q.x, q.y), 0.0));
    m.colorNode = T.vec3(0.0);
    m.opacityNode = T.float(1.0).sub(T.smoothstep(0.0, L.soft, d)).mul(L.strength);
    m.transparent = true;
    m.depthWrite = false;
    return m;
  });
  for (const key of ['lampWhite', 'lampRed']) out[key] = await spline.createCustomMaterial((three) => {
    const T = three.tsl, L = LOOK[key], m = new three.MeshBasicNodeMaterial();
    const f = T.fract(T.positionLocal.z.mul(L.cells || 1)), cell = T.smoothstep(0.08, 0.25, f).mul(T.smoothstep(0.92, 0.75, f));
    let col = L.cells > 0 ? T.vec3(...L.color).mul(T.float(0.55).add(cell.mul(0.45))) : T.vec3(...L.color);
    // core (0..1): a hot, almost white centre line fading to the lamp's colour at the edges, as an LED strip does.
    if (L.core) { const d = T.abs(T.positionLocal.y).div(L.hh); col = T.mix(col.add(T.vec3(L.core * 6.0)), col, T.smoothstep(0.15, 0.85, d)); }
    m.colorNode = col;
    return m;
  });
  // Halo of a lamp on its housing: brightest at the lamp's line, gone at the housing's edges.
  for (const key of Object.keys(LOOK.glows || {})) out[key] = await spline.createCustomMaterial((three) => {
    const T = three.tsl, L = LOOK.glows[key], m = new three.MeshBasicNodeMaterial(), p = T.positionLocal;
    const dy = T.abs(p.y).div(L.hh), dz = T.abs(p.z).div(L.hz);
    const g = T.exp(dy.mul(dy).mul(-5.0)).mul(T.float(1.0).sub(T.smoothstep(0.86, 1.0, dz)));
    const mx = Math.max(...L.color);
    m.colorNode = T.vec3(...L.color.map((v) => v / mx));
    m.opacityNode = g.mul(L.strength);
    m.transparent = true;
    m.depthWrite = false;
    return m;
  });
  return out;
}

// Camera rotation (degrees, XYZ order) that looks from pos at a target.
function aim(pos, at) {
  const d = [at[0] - pos[0], at[1] - pos[1], at[2] - pos[2]], l = Math.hypot(...d);
  const a = Math.atan2(-d[0] / l, -d[2] / l), b = Math.asin(d[1] / l), sa = Math.sin(a), ca = Math.cos(a), sb = Math.sin(b), cb = Math.cos(b);
  const deg = (r) => r * 180 / Math.PI;
  return { x: deg(Math.atan2(sb, ca * cb)), y: deg(Math.asin(Math.max(-1, Math.min(1, sa * cb)))), z: deg(Math.atan2(-sa * sb, ca)) };
}
${D.drive ? driveScript(D) : ''}
(async () => {
  await spline.ready;
  spline.updateObject(CAMERA, { position: { x: REST.pos[0], y: REST.pos[1], z: REST.pos[2] }, rotation: aim(REST.pos, REST.at) });
  let mats;
  try { mats = await makeMaterials(); } catch (e) { fail('Car shaders unavailable here (' + e + '); layered materials stay.'); return; }
  for (const key of Object.keys(PARTS)) for (const n of PARTS[key]) {
    try { await spline.setMaterial(PREFIX + n, mats[key]); } catch (e) { fail('No material on ' + PREFIX + n + '.'); }
  }${D.drive ? "\n  startDrive().catch((e) => fail('Drive failed: ' + e));" : ''}
})();
</script>
</body>
</html>
`;
}
