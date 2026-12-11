/* ROTA BR realism layer (DEV 0.97).
 * Rendering pipeline, atmospheric sky, cascaded shadows, surface macro-variation,
 * foliage crowns, vehicle draw-call batching and a spring-damped chase camera.
 * World units are metres; Babylon left-handed axes, +Z forward, +Y up.
 * Pure helpers (chaseStep, skyPalette, profile) run in Node for regression tests. */
(function (root) {
  "use strict";
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const mix = (a, b, t) => a + (b - a) * t;
  const smooth = (e0, e1, x) => {
    const t = clamp((x - e0) / (e1 - e0), 0, 1);
    return t * t * (3 - 2 * t);
  };
  const wrap = (a) => {
    while (a > Math.PI) a -= 2 * Math.PI;
    while (a < -Math.PI) a += 2 * Math.PI;
    return a;
  };

  /* Quality tiers. "low" is the existing economy/mobile flag. */
  function profile(low, webgl2 = true) {
    return low
      ? { tier: "economy", shadowSize: 1024, cascades: 2, shadowDistance: 120, msaa: 1, fxaa: true, bloom: false, sharpen: false, grain: false, crownSubdiv: 2, probeSize: 64, probeEvery: 240 }
      : { tier: "full", shadowSize: 2048, cascades: webgl2 ? 3 : 1, shadowDistance: 220, msaa: webgl2 ? 4 : 1, fxaa: true, bloom: true, sharpen: true, grain: true, crownSubdiv: 3, probeSize: 128, probeEvery: 90 };
  }

  /* Adaptive quality governor: lowers costly effects when frame time stays high,
   * restores them after a sustained margin. Pure state machine; levels 0 (full) .. 3. */
  function governStep(state, frameMs, dt) {
    const s = state ? { ...state } : { level: 0, slow: 0, fast: 0, avg: 16.7 };
    const ms = Number.isFinite(frameMs) && frameMs > 0 ? Math.min(frameMs, 250) : s.avg;
    s.avg += (ms - s.avg) * Math.min(1, dt * 2);
    s.changed = false;
    if (s.avg > 24) { s.slow += dt; s.fast = 0; }
    else if (s.avg < 17.5) { s.fast += dt; s.slow = 0; }
    else { s.slow = Math.max(0, s.slow - dt); s.fast = Math.max(0, s.fast - dt); }
    if (s.slow > 2.5 && s.level < 3) { s.level++; s.slow = 0; s.changed = true; }
    else if (s.fast > 14 && s.level > 0) { s.level--; s.fast = 0; s.changed = true; }
    return s;
  }

  /* Sky palette in linear HDR-ish units, from solar altitude (deg) and cloud cover 0..1.
   * Artistic approximation of Rayleigh/Mie appearance, not a radiative-transfer model. */
  function skyPalette(altitude, cloud = 0) {
    const alt = Number.isFinite(altitude) ? clamp(altitude, -90, 90) : -90,
      c = clamp(Number.isFinite(cloud) ? cloud : 0, 0, 1),
      day = smooth(-6, 12, alt),
      golden = clamp(1 - Math.abs(alt - 3) / 13, 0, 1) * (1 - c * 0.7),
      night = 1 - smooth(-14, -2, alt);
    const zenithDay = [0.07, 0.22, 0.62],
      zenithNight = [0.004, 0.007, 0.018],
      horizonDay = [0.52, 0.68, 0.88],
      horizonNight = [0.016, 0.022, 0.04],
      overcast = [0.5, 0.53, 0.56];
    const out = { zenith: [], horizon: [], ground: [], sun: [], day, golden, night };
    for (let i = 0; i < 3; i++) {
      let z = mix(zenithNight[i], zenithDay[i], day),
        h = mix(horizonNight[i], horizonDay[i], day);
      h += [0.55, 0.2, -0.08][i] * golden * 0.9;
      z += [0.06, 0.02, -0.04][i] * golden * 0.4;
      z = mix(z, overcast[i] * 0.85 * Math.max(day, 0.05), c * 0.8);
      h = mix(h, overcast[i] * Math.max(day, 0.05), c * 0.75);
      out.zenith[i] = Math.max(0, z);
      out.horizon[i] = Math.max(0, h);
      out.ground[i] = out.horizon[i] * [0.34, 0.32, 0.26][i];
      out.sun[i] = [1, 0.93 - 0.35 * golden, 0.84 - 0.55 * golden][i];
    }
    out.sunIntensity = (0.12 + 2.9 * day) * (1 - c * 0.55);
    out.ambient = 0.18 + 0.62 * day;
    return out;
  }

  /* Spring-damped third-person rig in the spirit of open-world driving games.
   * state: {yaw, x,y,z, fov, ready}; input: car pose, speed (m/s), dims, dt, orbit. */
  function chaseStep(state, input) {
    const dt = clamp(Number.isFinite(input.dt) ? input.dt : 0.016, 0, 0.1),
      speed = Number.isFinite(input.speed) ? input.speed : 0,
      v = Math.abs(speed),
      l = input.length || 4.2,
      h = input.height || 1.5,
      orbitYaw = input.orbitYaw || 0,
      orbitPitch = input.orbitPitch || 0,
      zoom = clamp(input.zoom || 1, 0.65, 1.8),
      reverse = speed < -1.5;
    const s = state && state.ready ? { ...state } : null;
    const desiredYaw = input.heading + (reverse && !orbitYaw ? 0 : 0) + orbitYaw;
    const out = s || { yaw: desiredYaw, x: 0, y: 0, z: 0, fov: input.baseFov || 0.86, ready: true, shake: 0 };
    // Yaw lags behind the vehicle: the player sees the flank when turning.
    const yawRate = (orbitYaw ? 9 : 2.6 + clamp(v / 30, 0, 1) * 2.2) * (input.snap ? 100 : 1);
    out.yaw = wrap(out.yaw + wrap(desiredYaw - out.yaw) * (1 - Math.exp(-dt * yawRate)));
    const speedPull = clamp(v / 38, 0, 1),
      dist = (Math.max(6.4, l * 1.45 + 2.2) + speedPull * 1.8) * zoom,
      lift = (h * 0.7 + 1.45 + speedPull * 0.2) * zoom + orbitPitch * dist * 0.55;
    const fx = Math.sin(out.yaw), fz = Math.cos(out.yaw);
    const gx = input.x - fx * dist, gz = input.z - fz * dist;
    let gy = input.y + lift;
    if (Number.isFinite(input.ground)) gy = Math.max(gy, input.ground + 0.7);
    if (Number.isFinite(input.ceiling)) gy = Math.min(gy, input.ceiling);
    if (!s || input.snap) {
      out.x = gx; out.y = gy; out.z = gz;
    } else {
      const kh = 1 - Math.exp(-dt * 16), kv = 1 - Math.exp(-dt * 7.5);
      out.x += (gx - out.x) * kh;
      out.z += (gz - out.z) * kh;
      out.y += (gy - out.y) * kv;
      if (Number.isFinite(input.ground)) out.y = Math.max(out.y, input.ground + 0.55);
    }
    const ahead = clamp(v * 0.18, 0, 6) * (reverse ? -0.4 : 1),
      hx = Math.sin(input.heading), hz = Math.cos(input.heading);
    out.tx = input.x + hx * ahead;
    out.ty = input.y + h * 0.42 + 0.15 - clamp(v * 0.012, 0, 0.35);
    out.tz = input.z + hz * ahead;
    const fovGoal = (input.baseFov || 0.86) + smooth(10, 42, v) * 0.16;
    out.fov += (fovGoal - out.fov) * (1 - Math.exp(-dt * 2.5));
    // Subtle high-speed vibration, bounded to a few centimetres.
    out.shake = smooth(22, 45, v) * 0.018;
    return out;
  }

  const SKY_VERTEX = `precision highp float;
attribute vec3 position;
uniform mat4 worldViewProjection;
varying vec3 vDir;
void main(){vDir=position;gl_Position=worldViewProjection*vec4(position,1.0);}`;
  const SKY_FRAGMENT = `precision highp float;
varying vec3 vDir;
uniform vec3 sunDir,zenith,horizon,groundCol,sunCol;
uniform float cloud,time,night,golden,sunVisible;
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);
return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=0.5,s=0.0;for(int i=0;i<5;i++){s+=a*noise(p);p=p*2.03+vec2(17.1,9.2);a*=0.5;}return s;}
void main(){
vec3 d=normalize(vDir);float h=d.y;
float up=clamp(h,0.0,1.0);
vec3 col=mix(horizon,zenith,pow(up,0.42));
col=mix(col,groundCol,smoothstep(0.0,-0.08,h));
float mu=max(dot(d,sunDir),0.0);
vec3 glow=sunCol*(pow(mu,6.0)*0.22*(0.4+golden)+pow(mu,48.0)*0.55+pow(mu,900.0)*3.0)*sunVisible;
float haze=exp(-abs(h)*9.0);
col+=sunCol*haze*pow(mu,3.0)*0.35*golden*sunVisible;
col+=glow;
float disk=smoothstep(0.99955,0.99975,mu)*sunVisible;
if(h>0.0){
 vec2 uv=d.xz/(h+0.09)*0.55+vec2(time*0.004,time*0.0015);
 float n=fbm(uv*1.6);
 float cover=mix(0.42,0.9,cloud);
 float dens=smoothstep(1.0-cover,1.0-cover+0.32,n)*smoothstep(0.0,0.16,h);
 float lit=0.55+0.45*pow(mu,2.0);
 vec3 cc=mix(horizon*0.9,vec3(1.0)*max(0.05,1.0-night),0.55)*lit+sunCol*golden*0.25;
 cc=mix(cc,cc*0.62,cloud*0.6);
 col=mix(col,cc,dens*0.88);
 disk*=1.0-dens;
 vec2 sp=floor(d.xz/(h+0.25)*260.0);
 float star=step(0.9975,hash(sp))*night*(1.0-dens)*smoothstep(0.05,0.3,h);
 col+=vec3(star)*0.8;
}
col+=sunCol*disk*18.0;
gl_FragColor=vec4(col,1.0);
}`;

  function createSky(B, scene, low) {
    B.Effect.ShadersStore.rotaSkyVertexShader = SKY_VERTEX;
    B.Effect.ShadersStore.rotaSkyFragmentShader = SKY_FRAGMENT;
    const m = new B.ShaderMaterial("atmospheric sky", scene, { vertex: "rotaSky", fragment: "rotaSky" }, {
      attributes: ["position"],
      uniforms: ["worldViewProjection", "sunDir", "zenith", "horizon", "groundCol", "sunCol", "cloud", "time", "night", "golden", "sunVisible"],
    });
    m.backFaceCulling = false;
    m.disableDepthWrite = true;
    const dome = B.MeshBuilder.CreateSphere("sky dome", { diameter: 3600, segments: low ? 16 : 32, sideOrientation: B.Mesh.BACKSIDE }, scene);
    dome.material = m;
    dome.infiniteDistance = true;
    dome.isPickable = false;
    dome.applyFog = false;
    dome.renderingGroupId = 0;
    dome.alwaysSelectAsActiveMesh = true;
    dome.doNotSyncBoundingInfo = true;
    return { dome, material: m };
  }

  /* Cascaded shadows follow the camera frustum; a tight orthographic fallback keeps
   * the single-map path usable on WebGL1/economy. Returns a ShadowGenerator-compatible object. */
  function createShadows(B, sun, camera, prof, webgl2) {
    let g;
    if (webgl2 && B.CascadedShadowGenerator && prof.cascades > 1) {
      g = new B.CascadedShadowGenerator(prof.shadowSize, sun, true, camera);
      g.numCascades = prof.cascades;
      g.shadowMaxZ = prof.shadowDistance;
      g.lambda = 0.82;
      g.stabilizeCascades = true;
      g.cascadeBlendPercentage = 0.08;
      g.depthClamp = true;
      g.autoCalcDepthBounds = false;
      g.filteringQuality = prof.tier === "full" ? B.ShadowGenerator.QUALITY_MEDIUM : B.ShadowGenerator.QUALITY_LOW;
      g.bias = 0.0016;
      g.normalBias = 0.018;
      g.darkness = 0.12;
    } else {
      g = new B.ShadowGenerator(prof.shadowSize, sun, true, camera);
      g.usePercentageCloserFiltering = true;
      g.filteringQuality = B.ShadowGenerator.QUALITY_LOW;
      g.bias = 0.0025;
      g.normalBias = 0.02;
      g.darkness = 0.15;
      sun.autoUpdateExtends = false;
      sun.autoCalcShadowZBounds = false;
      sun.orthoLeft = -70; sun.orthoRight = 70; sun.orthoTop = 70; sun.orthoBottom = -70;
      sun.shadowMinZ = 1; sun.shadowMaxZ = 260;
    }
    return g;
  }

  /* Shared weather state for surface response (threejs-precipitation-surfaces contract: roughness responds early,
   * puddle mask + ripple normals arrive as rain becomes heavy). wet/rain 0..1, time in seconds. */
  const WEATHER = { wet: 0, rain: 0, time: 0 };
  /* World-space macro variation breaks texture tiling on terrain, verges and asphalt. */
  function macroPlugin(B) {
    if (!B.MaterialPluginBase) return null;
    if (macroPlugin.cls) return macroPlugin.cls;
    class RotaMacroVariation extends B.MaterialPluginBase {
      constructor(material, opts) {
        super(material, "RotaMacroVariation", 210, { ROTAMACRO: false });
        this.opts = opts;
        this._enable(true);
      }
      prepareDefines(defines) { defines.ROTAMACRO = true; }
      getClassName() { return "RotaMacroVariationPlugin"; }
      getUniforms() {
        return {
          ubo: [
            { name: "rmTintA", size: 3, type: "vec3" },
            { name: "rmTintB", size: 3, type: "vec3" },
            { name: "rmScale", size: 3, type: "vec3" },
            { name: "rmWet", size: 4, type: "vec4" },
          ],
          fragment: "#ifdef ROTAMACRO\nuniform vec3 rmTintA;\nuniform vec3 rmTintB;\nuniform vec3 rmScale;\nuniform vec4 rmWet;\n#endif\n",
        };
      }
      bindForSubMesh(ubo) {
        const o = this.opts;
        ubo.updateFloat3("rmTintA", o.a[0], o.a[1], o.a[2]);
        ubo.updateFloat3("rmTintB", o.b[0], o.b[1], o.b[2]);
        ubo.updateFloat3("rmScale", o.scale, o.strength, o.lane || 0);
        ubo.updateFloat4("rmWet", WEATHER.wet * (o.wetness ?? 1), WEATHER.rain, WEATHER.time % 1000, o.puddles ? 1 : 0);
      }
      getCustomCode(type) {
        if (type !== "fragment") return null;
        return {
          CUSTOM_FRAGMENT_DEFINITIONS: `#ifdef ROTAMACRO
float rmHash(vec2 p){p=fract(p*vec2(233.34,851.73));p+=dot(p,p+23.45);return fract(p.x*p.y);}
float rmNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(rmHash(i),rmHash(i+vec2(1,0)),f.x),mix(rmHash(i+vec2(0,1)),rmHash(i+vec2(1,1)),f.x),f.y);}
float rmFbm(vec2 p){return rmNoise(p)*0.55+rmNoise(p*2.7+3.1)*0.3+rmNoise(p*7.3+11.7)*0.15;}
float rmPuddle=0.0;
// Analytic rain ripples: each 0.55 m cell emits an expanding ring with its own phase; slope by finite differences.
float rmRing(vec2 p,float t){vec2 c=floor(p);float h=0.0;for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){vec2 k=c+vec2(float(i),float(j));float r0=rmHash(k);vec2 o=k+vec2(rmHash(k+3.7),rmHash(k+9.1));float age=fract(t*0.9+r0);float d=length(p-o);float w=d-age*1.25;h+=sin(w*31.4)*exp(-w*w*90.0)*(1.0-age)*step(0.0,age);}return h;}
#endif
`,
          CUSTOM_FRAGMENT_UPDATE_ALBEDO: `#ifdef ROTAMACRO
{vec2 wp=vPositionW.xz*rmScale.x;
float m1=rmFbm(wp);float m2=rmNoise(wp*0.21+7.0);
vec3 tint=mix(rmTintA,rmTintB,smoothstep(0.25,0.8,m1*0.7+m2*0.5));
surfaceAlbedo.rgb*=mix(vec3(1.0),tint,rmScale.y);
float wet=clamp(rmWet.x,0.0,1.0);
if(wet>0.001){vec2 pp=vPositionW.xz;
 float field=rmFbm(pp*0.16+vec2(3.0,7.0))*0.85+rmNoise(pp*0.85)*0.3+(rmScale.z>0.5?0.0:0.0);
 rmPuddle=rmWet.w*smoothstep(0.58,0.7,field)*smoothstep(0.3,0.8,wet);
 surfaceAlbedo.rgb*=mix(1.0,0.58,wet)*mix(1.0,0.7,rmPuddle);
 }}
#endif
`,
          CUSTOM_FRAGMENT_UPDATE_ALPHA: `#ifdef ROTAMACRO
{float wet=clamp(rmWet.x,0.0,1.0);
if(wet>0.001){float rr=rmWet.y*smoothstep(0.3,1.0,wet);vec3 up=vec3(0.0,1.0,0.0);
 if(rr>0.01){vec2 q=vPositionW.xz/0.55;float e=0.04,t=rmWet.z;float h0=rmRing(q,t),hx=rmRing(q+vec2(e,0.0),t),hz=rmRing(q+vec2(0.0,e),t);
  float fade=1.0-smoothstep(8.0,35.0,length(vEyePosition.xyz-vPositionW));vec3 rip=vec3(-(hx-h0)/e,0.0,-(hz-h0)/e)*0.012*rr*(0.15+0.85*rmPuddle)*fade;
  normalW=normalize(mix(normalW,up,rmPuddle*0.85)+rip);}
 else normalW=normalize(mix(normalW,up,rmPuddle*0.85));}}
#endif
`,
          CUSTOM_FRAGMENT_UPDATE_METALLICROUGHNESS: `#ifdef ROTAMACRO
{float wet=clamp(rmWet.x,0.0,1.0);metallicRoughness.g=mix(metallicRoughness.g,metallicRoughness.g*0.42,smoothstep(0.0,0.75,wet));metallicRoughness.g=mix(metallicRoughness.g,0.05,rmPuddle);}
#endif
`,
        };
      }
    }
    macroPlugin.cls = RotaMacroVariation;
    return RotaMacroVariation;
  }

  const SURFACES = {
    ground: { a: [1.12, 1.04, 0.82], b: [0.8, 0.96, 0.78], scale: 0.035, strength: 0.75 },
    verge: { a: [1.18, 1.06, 0.78], b: [0.78, 0.95, 0.74], scale: 0.06, strength: 0.8 },
    "outer terrain": { a: [1.15, 1.05, 0.8], b: [0.74, 0.92, 0.72], scale: 0.03, strength: 0.85 },
    asphalt: { a: [1.1, 1.09, 1.07], b: [0.82, 0.83, 0.85], scale: 0.09, strength: 0.6, puddles: true },
    "OSM street asphalt": { a: [1.08, 1.07, 1.05], b: [0.86, 0.87, 0.88], scale: 0.09, strength: 0.5, puddles: true },
    "bay asphalt": { a: [1.08, 1.07, 1.05], b: [0.86, 0.87, 0.88], scale: 0.09, strength: 0.5, puddles: true },
    shoulder: { a: [1.08, 1.06, 1.02], b: [0.86, 0.86, 0.85], scale: 0.07, strength: 0.6, puddles: true },
  };

  function enhanceSurfaces(B, scene) {
    const Cls = macroPlugin(B);
    let count = 0;
    for (const m of scene.materials) {
      const opts = SURFACES[m.name];
      if (!opts || !Cls || m.__rotaMacro) continue;
      try {
        m.__rotaMacro = new Cls(m, opts);
        count++;
      } catch (e) {
        console.warn("Macro variation unavailable", e);
      }
      if (m.albedoTexture) m.albedoTexture.anisotropicFilteringLevel = 8;
      if (m.bumpTexture) m.bumpTexture.anisotropicFilteringLevel = 8;
      if (m.name === "asphalt") {
        m.metallic = 0;
        m.specularIntensity = 0.6;
      }
    }
    return count;
  }

  /* Tileable value-noise fbm (period in lattice cells) for seamless procedural textures. */
  function tileNoise(size, period, seed) {
    const lat = new Float32Array(period * period);
    let st = seed >>> 0;
    for (let i = 0; i < lat.length; i++) { st = (st * 1664525 + 1013904223) >>> 0; lat[i] = st / 4294967296; }
    const at = (x, y) => lat[((y % period + period) % period) * period + ((x % period + period) % period)];
    return (px, py) => {
      const x = (px / size) * period, y = (py / size) * period, xi = Math.floor(x), yi = Math.floor(y);
      let fx = x - xi, fy = y - yi; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
      return mix(mix(at(xi, yi), at(xi + 1, yi), fx), mix(at(xi, yi + 1), at(xi + 1, yi + 1), fx), fy);
    };
  }
  function surfacePixels(kind, size = 512, palette = null) {
    const data = new Uint8ClampedArray(size * size * 4), height = new Float32Array(size * size);
    const o = [tileNoise(size, 4, 11), tileNoise(size, 9, 23), tileNoise(size, 23, 37), tileNoise(size, 61, 41), tileNoise(size, 151, 53)];
    let st = 977;
    const rnd = () => ((st = (st * 1664525 + 1013904223) >>> 0) / 4294967296);
    const base = palette || (kind === "asphalt" ? [86, 88, 90] : [92, 118, 64]);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const i = y * size + x, k = i * 4;
      const lowF = o[0](x, y) * 0.45 + o[1](x, y) * 0.35 + o[2](x, y) * 0.2,
        hi = o[3](x, y) * 0.6 + o[4](x, y) * 0.4, grain = rnd();
      let r, g, b, hgt;
      if (kind === "concrete") {
        const slab = 128, jx = x % slab, jy = y % slab, joint = jx < 2 || jy < 2 ? -30 : 0;
        const stain = (lowF - 0.5) * 26 + (hi - 0.5) * 10 + (grain - 0.5) * 8;
        r = 128 + stain + joint; g = 127 + stain + joint; b = 121 + stain * 0.9 + joint;
        hgt = 0.5 + hi * 0.2 + (joint ? -0.5 : 0);
      } else if (kind === "asphalt") {
        const stone = grain > 0.93 ? 26 * (grain - 0.93) / 0.07 : grain < 0.05 ? -22 : 0;
        const v = (lowF - 0.5) * 18 + (hi - 0.5) * 22 + stone;
        r = base[0] + v; g = base[1] + v; b = base[2] + v * 1.05;
        hgt = hi * 0.6 + (stone > 0 ? 0.4 : 0);
      } else {
        const dry = Math.max(0, lowF - 0.52) * 2.2, soil = Math.max(0, 0.3 - o[2](x, y)) * 2.4;
        const blade = (hi - 0.5) * 36 + (grain - 0.5) * 30;
        r = base[0] + blade * 0.7 + dry * 46 + soil * 34;
        g = base[1] + blade + dry * 30 - soil * 8;
        b = base[2] + blade * 0.45 + dry * 6 + soil * 6;
        hgt = hi * 0.7 + grain * 0.3;
      }
      data[k] = clamp(r, 0, 255); data[k + 1] = clamp(g, 0, 255); data[k + 2] = clamp(b, 0, 255); data[k + 3] = 255;
      height[i] = hgt;
    }
    const nrm = new Uint8ClampedArray(size * size * 4), H = (x, y) => height[((y + size) % size) * size + ((x + size) % size)];
    const strength = kind === "asphalt" ? 3.2 : kind === "concrete" ? 1.6 : 2.2;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const dx = (H(x - 1, y) - H(x + 1, y)) * strength, dy = (H(x, y - 1) - H(x, y + 1)) * strength, l = Math.hypot(dx, dy, 1), k = (y * size + x) * 4;
      nrm[k] = 127.5 * (dx / l + 1); nrm[k + 1] = 127.5 * (dy / l + 1); nrm[k + 2] = 127.5 * (1 / l + 1); nrm[k + 3] = 255;
    }
    return { size, albedo: data, normal: nrm };
  }
  function applySurfaceTextures(B, scene, low) {
    const size = low ? 256 : 512, cache = {};
    const make = (name, px, scale) => {
      const t = new B.DynamicTexture(name, { width: size, height: size }, scene, true);
      t.getContext().putImageData(new ImageData(px, size, size), 0, 0);
      t.update(false);
      t.wrapU = t.wrapV = B.Texture.WRAP_ADDRESSMODE;
      t.anisotropicFilteringLevel = low ? 4 : 8;
      return t;
    };
    let n = 0;
    for (const m of scene.materials) {
      const kind = m.name === "asphalt" ? "asphalt" : ["ground", "verge", "outer terrain"].includes(m.name) ? "grass" : ["port ground", "warehouse yard", "apron"].includes(m.name) ? "concrete" : null;
      if (!kind || m.__rotaTex) continue;
      let us, vs;
      if (!m.albedoTexture) {
        // Untextured world ground box: scale texture to its metric size (~14 m per tile).
        const g = scene.meshes.find((x) => x.material === m && (x.name === "world ground" || kind === "concrete"));
        if (!g) continue;
        const e = g.getBoundingInfo().boundingBox.extendSizeWorld, tile = kind === "concrete" ? 8 : 14;
        us = (2 * e.z) / tile / 0.42; vs = (2 * e.x) / tile / 0.42;
        const c = m.albedoColor, base = kind === "concrete" ? [0.5, 0.5, 0.47] : [0.373, 0.467, 0.255];
        m.albedoColor = new B.Color3(clamp(c.r / base[0], 0.6, 1.7), clamp(c.g / base[1], 0.6, 1.5), clamp(c.b / base[2], 0.6, 1.8));
      } else { us = m.albedoTexture.uScale; vs = m.albedoTexture.vScale; }
      const old = m.albedoTexture, oldBump = m.bumpTexture;
      if (!cache[kind]) cache[kind] = surfacePixels(kind, size);
      const a = make("rota " + kind + " albedo", cache[kind].albedo), b = make("rota " + kind + " normal", cache[kind].normal);
      const k = kind === "grass" ? 0.42 : 0.5;
      a.uScale = b.uScale = Math.max(1, us * k); a.vScale = b.vScale = Math.max(1, vs * k);
      m.albedoTexture = a; m.bumpTexture = b; b.level = kind === "asphalt" ? 0.55 : 0.4;
      m.__rotaTex = true; n++;
      old?.dispose(); oldBump?.dispose();
    }
    return n;
  }

  /* Smooth, lumpy foliage crown: replaces faceted icospheres. Radius 0.5 like the original prototype. */
  function crown(B, scene, name, subdiv, seed = 1) {
    const mesh = B.MeshBuilder.CreateIcoSphere(name, { radius: 0.5, subdivisions: subdiv, flat: false, updatable: true }, scene);
    const pos = mesh.getVerticesData(B.VertexBuffer.PositionKind),
      colors = new Float32Array((pos.length / 3) * 4);
    const n3 = (x, y, z) => Math.sin(x * 5.3 + seed) * Math.sin(y * 4.9 + seed * 1.7) * Math.sin(z * 5.8 + seed * 0.3) + 0.35 * Math.sin(x * 9.1 - z * 8.3 + y * 3.0 + seed);
    for (let i = 0, j = 0; i < pos.length; i += 3, j += 4) {
      const x = pos[i], y = pos[i + 1], z = pos[i + 2],
        r = 1 + 0.16 * n3(x, y, z) - (y < 0 ? 0.16 * -y : 0);
      pos[i] = x * r; pos[i + 1] = y * r * (y < 0 ? 0.82 : 1); pos[i + 2] = z * r;
      // Baked occlusion: darker underside and creases, lighter crown tips.
      const ao = clamp(0.58 + (y + 0.5) * 0.55 + 0.12 * n3(z, x, y), 0.42, 1.08);
      colors[j] = ao * 0.97; colors[j + 1] = ao; colors[j + 2] = ao * 0.93; colors[j + 3] = 1;
    }
    mesh.updateVerticesData(B.VertexBuffer.PositionKind, pos);
    // Weld coincident vertices so the crown shades smoothly instead of faceted.
    const idx = mesh.getIndices(), weld = new Map(), remap = new Int32Array(pos.length / 3), wpos = [];
    for (let v = 0; v < remap.length; v++) {
      const key = Math.round(pos[v * 3] * 1e4) + "," + Math.round(pos[v * 3 + 1] * 1e4) + "," + Math.round(pos[v * 3 + 2] * 1e4);
      let w = weld.get(key);
      if (w === undefined) { w = wpos.length / 3; weld.set(key, w); wpos.push(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]); }
      remap[v] = w;
    }
    const widx = Array.from(idx, (i) => remap[i]), wn = [];
    B.VertexData.ComputeNormals(wpos, widx, wn);
    const nrm = new Float32Array(pos.length);
    for (let v = 0; v < remap.length; v++) { const w = remap[v] * 3; nrm[v * 3] = wn[w]; nrm[v * 3 + 1] = wn[w + 1]; nrm[v * 3 + 2] = wn[w + 2]; }
    mesh.updateVerticesData(B.VertexBuffer.NormalKind, nrm);
    mesh.setVerticesData(B.VertexBuffer.ColorKind, colors);
    mesh.useVertexColors = true;
    return mesh;
  }

  /* Merge the direct mesh children of `node` that share a material into one mesh each.
   * Geometry is expressed in node space, so node animation (suspension, wheel spin, pose) still applies.
   * Materials are preserved, so per-material lamp/emissive updates keep working. */
  function batchChildren(B, node, shadow) {
    node.computeWorldMatrix(true);
    const inv = node.getWorldMatrix().clone().invert(), buckets = new Map();
    let removed = 0;
    for (const m of node.getChildren(undefined, true)) {
      if (!(m instanceof B.Mesh) || m.getClassName() !== "Mesh" || !m.material || !m.isEnabled() || !m.getTotalVertices() || m.skeleton || m.morphTargetManager || m.getChildren().length || m.physicsBody || m.metadata?.keep) continue;
      if (!m.isVerticesDataPresent(B.VertexBuffer.UVKind)) m.setVerticesData(B.VertexBuffer.UVKind, new Float32Array(m.getTotalVertices() * 2));
      const kinds = m.getVerticesDataKinds().slice().sort().join(","),
        key = m.material.uniqueId + "|" + kinds + "|" + m.isVisible + "|" + m.receiveShadows;
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key).push(m);
    }
    const casters = shadow ? new Set(shadow.getShadowMap().renderList) : null;
    for (const list of buckets.values()) {
      if (list.length < 2) continue;
      for (const m of list) m.computeWorldMatrix(true);
      const material = list[0].material, visible = list[0].isVisible, casts = casters && list.some((m) => casters.has(m)), receives = list[0].receiveShadows;
      const merged = B.Mesh.MergeMeshes(list, true, true, undefined, false, false);
      if (!merged) continue;
      merged.bakeTransformIntoVertices(inv);
      merged.parent = node;
      merged.material = material;
      merged.isVisible = visible;
      merged.name = "merged " + material.name;
      merged.receiveShadows = receives;
      if (casts) shadow.addShadowCaster(merged, false);
      removed += list.length - 1;
    }
    return removed;
  }
  /* Temporarily place `root` at the origin so merged vertices are computed in a stable space. */
  function atOrigin(B, root, fn) {
    const savedPos = root.position.clone(), q = root.rotationQuaternion, savedRot = q ? q.clone() : null, savedEuler = root.rotation.clone(), parent = root.parent;
    root.parent = null;
    root.position.setAll(0);
    if (q) q.copyFrom(B.Quaternion.Identity());
    else root.rotation.setAll(0);
    root.computeWorldMatrix(true);
    try { return fn(); } catch (e) { console.warn("Batching skipped", e); return 0; }
    finally {
      root.parent = parent;
      root.position.copyFrom(savedPos);
      if (savedRot) root.rotationQuaternion.copyFrom(savedRot);
      else root.rotation.copyFrom(savedEuler);
      root.computeWorldMatrix(true);
    }
  }
  /* Vehicles: ~70 parts become ~20 draws; identical appearance. */
  function optimizeVehicle(B, car, shadow) {
    if (!car || !car.root || car.__rotaMerged) return 0;
    car.__rotaMerged = true;
    return atOrigin(B, car.root, () => {
      const nodes = new Set();
      for (const m of car.root.getChildMeshes(false)) if (m.parent && m.parent !== car.root) nodes.add(m.parent);
      let n = 0;
      for (const node of nodes) n += batchChildren(B, node, shadow);
      return n;
    });
  }
  function optimizeModel(B, model, shadow) {
    if (!model || !model.root) return 0;
    return atOrigin(B, model.root, () => batchChildren(B, model.root, shadow));
  }

  /* Coherent passenger-vehicle silhouettes for the procedural loft: [z/L, width/W, bottom/h, top/h].
   * Greenhouse sits inside the shoulder line, roof cap rests on the glass, no protruding pillars.
   * Original artistic proportions, not manufacturer data. Returns null for bodies kept as-is. */
  const CAR_SECTIONS = {
    hatch: {
      // Modern five-door hatch: rising beltline, raked windscreen, long roof falling to a short tilted tailgate.
      body: [[-0.5, 0.88, 0.22, 0.56], [-0.465, 0.98, 0.17, 0.605], [-0.3, 1, 0.16, 0.6], [0.1, 1, 0.16, 0.58], [0.28, 0.99, 0.17, 0.56], [0.43, 0.95, 0.19, 0.52], [0.5, 0.88, 0.22, 0.47]],
      glass: [[-0.44, 0.78, 0.6, 0.64], [-0.38, 0.765, 0.6, 0.86], [-0.3, 0.765, 0.595, 0.95], [0.06, 0.765, 0.58, 0.965], [0.29, 0.83, 0.56, 0.58]],
      roof: [[-0.37, 0.68, 0.83, 0.86], [-0.33, 0.73, 0.885, 0.925], [-0.2, 0.745, 0.935, 0.975], [0.04, 0.745, 0.94, 0.972], [0.075, 0.7, 0.93, 0.955]],
      mirror: [0.255, 0.62],
    },
    pickup: {
      body: [[-0.5, 0.9, 0.2, 0.5], [-0.47, 0.98, 0.17, 0.56], [-0.2, 1, 0.16, 0.575], [0.16, 1, 0.16, 0.57], [0.27, 0.99, 0.17, 0.56], [0.45, 0.96, 0.18, 0.52], [0.5, 0.92, 0.2, 0.48]],
      glass: [[-0.135, 0.8, 0.555, 0.6], [-0.12, 0.79, 0.56, 0.95], [0.1, 0.78, 0.56, 0.96], [0.255, 0.83, 0.55, 0.585]],
      roof: [[-0.122, 0.72, 0.935, 0.955], [-0.105, 0.755, 0.95, 0.98], [0.08, 0.755, 0.955, 0.985], [0.1, 0.72, 0.94, 0.96]],
      mirror: [0.22, 0.61],
    },
    van: {
      body: [[-0.5, 0.92, 0.17, 0.5], [-0.48, 0.99, 0.15, 0.53], [0.3, 1, 0.15, 0.53], [0.41, 0.98, 0.16, 0.5], [0.48, 0.94, 0.18, 0.42], [0.5, 0.88, 0.2, 0.38]],
      glass: [[-0.475, 0.86, 0.5, 0.55], [-0.46, 0.85, 0.505, 0.95], [0.25, 0.84, 0.505, 0.96], [0.415, 0.87, 0.48, 0.52]],
      roof: [[-0.466, 0.79, 0.94, 0.96], [-0.45, 0.815, 0.955, 0.995], [0.225, 0.815, 0.96, 0.995], [0.25, 0.79, 0.945, 0.965]],
      mirror: [0.36, 0.55],
    },
  };
  function carSections(key) {
    return Object.hasOwn(CAR_SECTIONS, key) ? CAR_SECTIONS[key] : null;
  }

  /* Distant hill silhouettes: a camera-centred ring at ~2.4 km, hazed by scene fog. One draw call. */
  function createHills(B, scene, low, baseY = 0) {
    const seg = low ? 96 : 192, rows = 4, pos = [], col = [], idx = [], R0 = 2100, R1 = 2900;
    const h = (a, k) => {
      const n = Math.sin(a * 3 + k) * 0.5 + Math.sin(a * 7.3 + 2.1 * k) * 0.3 + Math.sin(a * 17.1 + k * 0.7) * 0.15 + Math.sin(a * 41 + k) * 0.05;
      return Math.max(0, 40 + 150 * (n * 0.5 + 0.5) * (0.55 + 0.45 * Math.sin(a * 2 + k * 1.3)));
    };
    for (let r = 0; r < rows; r++) {
      const t = r / (rows - 1), R = mix(R0, R1, t), k = r * 1.7;
      for (let i = 0; i <= seg; i++) {
        const a = (i / seg) * Math.PI * 2, top = h(a, k) * (0.6 + 0.6 * t);
        pos.push(Math.sin(a) * R, -30, Math.cos(a) * R, Math.sin(a) * R * 1.01, top, Math.cos(a) * R * 1.01);
        const shade = 0.6 + 0.4 * t;
        col.push(0.2 * shade, 0.27 * shade, 0.17 * shade, 1, 0.33 * shade, 0.4 * shade, 0.27 * shade, 1);
        if (i) { const b = pos.length / 3 - 4; idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3); }
      }
    }
    const nrm = [];
    B.VertexData.ComputeNormals(pos, idx, nrm);
    for (let i = 1; i < nrm.length; i += 3) nrm[i] = Math.abs(nrm[i]) + 0.6;
    const vd = new B.VertexData();
    vd.positions = pos; vd.indices = idx; vd.normals = nrm; vd.colors = col;
    const mesh = new B.Mesh("horizon hills", scene);
    vd.applyToMesh(mesh);
    const m = new B.PBRMaterial("horizon hills", scene);
    m.albedoColor = B.Color3.White();
    m.roughness = 1; m.metallic = 0; m.backFaceCulling = false;
    m.environmentIntensity = 0.3;
    mesh.material = m;
    mesh.isPickable = false;
    mesh.position.y = baseY;
    mesh.alwaysSelectAsActiveMesh = true;
    return mesh;
  }

  /* Grass tuft: crossed, outward-leaning blades with upward-biased normals (reads as lit grass, not a cone). */
  function tuftMesh(B, scene, blades = 7) {
    const pos = [], nrm = [], col = [], idx = [];
    for (let i = 0; i < blades; i++) {
      const a = (i / blades) * Math.PI * 2 + (i % 2) * 0.4, lean = 0.28 + (i % 3) * 0.12, w = 0.07, h = 0.75 + (i % 4) * 0.12;
      const cx = Math.cos(a), cz = Math.sin(a), px = -cz * w, pz = cx * w, b = pos.length / 3;
      pos.push(px, 0, pz, -px, 0, -pz, cx * lean, h, cz * lean);
      for (let k = 0; k < 3; k++) nrm.push(cx * 0.35, 0.94, cz * 0.35);
      col.push(0.55, 0.55, 0.55, 1, 0.55, 0.55, 0.55, 1, 1.25, 1.2, 1.05, 1);
      idx.push(b, b + 1, b + 2);
    }
    const vd = new B.VertexData();
    vd.positions = pos; vd.normals = nrm; vd.colors = col; vd.indices = idx;
    const mesh = new B.Mesh("roadside tuft", scene);
    vd.applyToMesh(mesh);
    return mesh;
  }

  /* Roadside grass tufts and shrubs as thin instances: thousands of clumps in two draw calls.
   * samples: [{x,y,z,nx,nz,s}] along the road centre; skip(s) excludes junctions/structures. */
  function scatterVegetation(B, scene, samples, roadHalf, options = {}) {
    if (!samples || samples.length < 2) return null;
    const low = !!options.low, step = low ? 6 : 2.6, skip = options.skip || (() => false);
    const tuft = tuftMesh(B, scene), shrub = crown(B, scene, "roadside shrub", low ? 1 : 2, 7);
    const grass = new B.PBRMaterial("roadside grass", scene);
    grass.albedoColor = B.Color3.White(); grass.roughness = 0.9; grass.metallic = 0; grass.backFaceCulling = false; grass.environmentIntensity = 0.4;
    const leaf = new B.PBRMaterial("roadside shrub", scene);
    leaf.albedoColor = B.Color3.White(); leaf.roughness = 0.92; leaf.metallic = 0; leaf.environmentIntensity = 0.5;
    tuft.material = grass; shrub.material = leaf;
    for (const m of [tuft, shrub]) { m.isPickable = false; m.receiveShadows = true; }
    let st = options.seed || 4242;
    const rnd = () => ((st = (st * 1664525 + 1013904223) >>> 0) / 4294967296);
    const out = { t: [], tc: [], s: [], sc: [] }, tmp = new B.Matrix(), q = new B.Quaternion(), sc = new B.Vector3(), tr = new B.Vector3();
    let acc = 0;
    for (let i = 1; i < samples.length; i++) {
      const a = samples[i - 1], b = samples[i], seg = Math.hypot(b.x - a.x, b.z - a.z);
      acc += seg;
      while (acc >= step) {
        acc -= step;
        const t = seg > 0 ? 1 - acc / seg : 0, sx = mix(a.x, b.x, t), sz = mix(a.z, b.z, t), sy = mix(a.y, b.y, t), ss = mix(a.s ?? 0, b.s ?? 0, t);
        if (skip(ss)) continue;
        const tx = b.x - a.x, tz = b.z - a.z, tl = Math.hypot(tx, tz) || 1;
        for (const side of [-1, 1]) {
          const count = 1 + Math.floor(rnd() * 3);
          for (let c = 0; c < count; c++) {
            const off = roadHalf + 2.6 + Math.pow(rnd(), 1.7) * 36, jitter = (rnd() - 0.5) * step;
            tr.set(sx + side * a.nx * off + (tx / tl) * jitter, sy - 0.13, sz + side * a.nz * off + (tz / tl) * jitter);
            const isShrub = off > roadHalf + 5 && rnd() < 0.1, dry = rnd();
            if (isShrub) {
              const w = 0.9 + rnd() * 1.4;
              sc.set(w, w * (0.55 + rnd() * 0.3), w * (0.8 + rnd() * 0.4));
              tr.y += sc.y * 0.32;
              B.Quaternion.RotationYawPitchRollToRef(rnd() * 6.28, 0, 0, q);
              B.Matrix.ComposeToRef(sc, q, tr, tmp);
              for (let k = 0; k < 16; k++) out.s.push(tmp.m[k]);
              out.sc.push(0.07 + dry * 0.05, 0.14 + dry * 0.05, 0.05, 1);
            } else {
              const hgt = 0.28 + rnd() * 0.5, wid = 0.55 + rnd() * 0.7;
              sc.set(wid, hgt, wid);
              B.Quaternion.RotationYawPitchRollToRef(rnd() * 6.28, (rnd() - 0.5) * 0.2, (rnd() - 0.5) * 0.2, q);
              B.Matrix.ComposeToRef(sc, q, tr, tmp);
              for (let k = 0; k < 16; k++) out.t.push(tmp.m[k]);
              out.tc.push(0.085 + dry * 0.1, 0.14 + dry * 0.06, 0.04 + dry * 0.02, 1);
            }
          }
        }
      }
    }
    const fill = (mesh, m, c) => {
      if (!m.length) { mesh.dispose(); return 0; }
      mesh.thinInstanceSetBuffer("matrix", new Float32Array(m), 16, true);
      mesh.thinInstanceSetBuffer("color", new Float32Array(c), 4, true);
      mesh.thinInstanceRefreshBoundingInfo(false);
      mesh.alwaysSelectAsActiveMesh = true;
      return m.length / 16;
    };
    const tufts = fill(tuft, out.t, out.tc), shrubs = fill(shrub, out.s, out.sc);
    if (shrubs && options.shadow && !low) options.shadow.addShadowCaster(shrub, false);
    return { count: tufts + shrubs, tufts, shrubs };
  }

  /* Terrain material for embankments and hills: the seamless grass texture plus vertex tint (earth/rock on steep faces). */
  function terrainMaterial(B, scene, low) {
    const existing = scene.getMaterialByName("rota hill terrain");
    if (existing) return existing;
    const m = new B.PBRMaterial("rota hill terrain", scene), size = low ? 128 : 256, px = surfacePixels("grass", size);
    const t = new B.DynamicTexture("rota hill albedo", { width: size, height: size }, scene, true);
    t.getContext().putImageData(new ImageData(px.albedo, size, size), 0, 0);
    t.update(false);
    t.wrapU = t.wrapV = B.Texture.WRAP_ADDRESSMODE;
    t.anisotropicFilteringLevel = 4;
    m.albedoTexture = t; m.albedoColor = B.Color3.White(); m.roughness = 0.95; m.metallic = 0; m.environmentIntensity = 0.5;
    try { const C = macroPlugin(B); if (C) m.__rotaMacro = new C(m, SURFACES["outer terrain"]); } catch {}
    return m;
  }
  /* nu/nv: cell counts (uniform 0..1) or explicit sorted parameter arrays; skip(i,j) leaves a cell open. */
  function gridMesh(B, scene, name, nu, nv, at, material, skip = null) {
    const us = Array.isArray(nu) ? nu : Array.from({ length: nu + 1 }, (_, i) => i / nu),
      vs = Array.isArray(nv) ? nv : Array.from({ length: nv + 1 }, (_, i) => i / nv), NU = us.length - 1;
    const pos = [], col = [], uv = [], idx = [];
    for (let j = 0; j < vs.length; j++) for (let i = 0; i < us.length; i++) {
      const q = at(us[i], vs[j]);
      pos.push(q.x, q.y, q.z); uv.push(q.tu ?? q.x / 6, q.tv ?? q.z / 6);
      col.push(q.c ? q.c[0] : 1, q.c ? q.c[1] : 1, q.c ? q.c[2] : 1, 1);
      if (i && j && !(skip && skip(i - 1, j - 1))) { const a = j * (NU + 1) + i, b = a - 1, c = a - (NU + 1), d = c - 1; idx.push(d, b, a, d, a, c); }
    }
    const nrm = [];
    B.VertexData.ComputeNormals(pos, idx, nrm);
    let up = 0;
    for (let i = 1; i < nrm.length; i += 3) up += nrm[i];
    if (up < 0) { for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; } for (let i = 0; i < nrm.length; i++) nrm[i] = -nrm[i]; }
    // Tint steep faces as exposed earth/rock.
    for (let v = 0; v < pos.length / 3; v++) {
      const ny = Math.abs(nrm[v * 3 + 1]), steep = clamp((0.86 - ny) / 0.3, 0, 1);
      col[v * 4] *= mix(1, 1.55, steep); col[v * 4 + 1] *= mix(1, 1.08, steep); col[v * 4 + 2] *= mix(1, 1.45, steep);
    }
    const vd = new B.VertexData();
    vd.positions = pos; vd.indices = idx; vd.normals = nrm; vd.uvs = uv; vd.colors = col;
    const mesh = new B.Mesh(name, scene);
    vd.applyToMesh(mesh);
    mesh.material = material;
    mesh.receiveShadows = true;
    return mesh;
  }

  /* Covering hill with cut approaches, headwalls, wing walls and cornice for any tunnel range.
   * t: {start, end, halfWidth, clearance}; pose(s, x) -> {p:{x,y,z}}. Used by the training circuits and OSM tunnels. */
  function tunnelEnvelope(B, scene, t, lanePose, o) {
    const root = o.root, concrete = o.concrete, dark = o.dark || concrete, grass = o.grass || terrainMaterial(B, scene, o.low), low = !!o.low;
    const seg = (name, w, h, l, s, x, y, m) => {
      const q = lanePose(s, x), b = B.MeshBuilder.CreateBox(name, { width: w, height: h, depth: l }, scene);
      b.position.set(q.p.x, q.p.y + y, q.p.z); b.rotation.y = q.yaw ?? 0; b.material = m; b.parent = root;
      return b;
    };
    const L = (t.end - t.start) / 2, mid = (t.start + t.end) / 2, hw = t.halfWidth, cl = t.clearance, ext = Math.min(75, 30 + L), W = o.width || 115;
    if (o.floor) for (let s = t.start; s < t.end; s += 4) seg("tunnel floor", 2 * hw + 0.4, 0.12, 4.05, s + 2, 0, -0.05, dark);
    const noise = (a, b2) => Math.sin(a * 0.09 + b2 * 0.05) * 0.5 + Math.sin(a * 0.031 - b2 * 0.12 + 1.3) * 0.35 + Math.sin(a * 0.21 + b2 * 0.17) * 0.15;
    const step = low ? 6 : 3, topH = cl + 5.2, us = [], vs = [];
    for (let u = -L - ext; u <= L + ext + 1e-6; u += step) us.push(u);
    us.push(-L, L, -L - 1.4, L + 1.4);
    us.sort((a, b) => a - b);
    for (let v = -W; v <= W + 1e-6; v += low ? 6 : 3) vs.push(v);
    vs.push(-(hw + 1.5), hw + 1.5);
    vs.sort((a, b) => a - b);
    const shoulder = (av) => topH + Math.max(0, av - (hw + 10)) * 0.9;
    const height = (u, v) => {
      const av = Math.abs(v), au = Math.abs(u);
      const dome = cl + 1.6 + 17 * Math.pow(clamp(1 - av / W, 0, 1), 0.75) + 3 * noise(u, v);
      const edge = smooth(0, 38, W - av) * smooth(0, 45, L + ext - au);
      if (au <= L) return { h: Math.min(dome * edge, shoulder(av) + (L - au) * 0.75), edge };
      const d = au - L, cut = av < hw + 1.5 ? 0 : smooth(hw + 1.5, hw + 11 + d * 0.15, av);
      return { h: Math.min(dome, shoulder(av)) * edge * Math.exp(-d / 42) * cut - (1 - cut) * 0.6, edge };
    };
    const at = (u, v) => {
      const s = mid + u, q = lanePose(s, v), r = height(u, v), shade = 0.88 + 0.12 * noise(v * 1.7, u * 1.3);
      return { x: q.p.x, y: q.p.y + r.h - 0.32 * (1 - r.edge), z: q.p.z, c: [shade, shade * 1.02, shade * 0.95] };
    };
    const skip = (i, j) => {
      const u0 = us[i], u1 = us[i + 1], v0 = vs[j], v1 = vs[j + 1];
      const corridor = Math.max(Math.abs(v0), Math.abs(v1)) <= hw + 1.5 + 1e-6 || (v0 < 0 && v1 > 0);
      return corridor && Math.min(Math.abs(u0), Math.abs(u1)) >= L - 1e-6 && Math.max(Math.abs(u0), Math.abs(u1)) <= L + 1.4 + 1e-6;
    };
    const hill = gridMesh(B, scene, "tunnel hill", us, vs, at, grass, skip);
    hill.parent = root;
    for (const [s, dir] of [[t.start, -1], [t.end, 1]]) {
      const sw = s + dir * 0.7;
      seg("portal headwall", 2 * hw + 2.6, topH - cl - 1, 1.3, sw, 0, cl + 1 + (topH - cl - 1) / 2, concrete);
      for (const side of [-1, 1]) {
        seg("portal wing wall", 9, topH, 1.3, sw, side * (hw + 1.3 + 4.5), topH / 2 - 0.2, concrete);
        seg("portal wing wall", 1.2, topH * 0.8, 10, s + dir * 5.5, side * (hw + 1.1), topH * 0.4 - 0.2, concrete);
      }
      seg("portal cornice", 2 * hw + 20.6, 0.45, 1.7, sw, 0, topH + 0.15, dark);
    }
    return hill;
  }
  /* OSM tunnels: envelope built into a chunk bucket and merged by material. pose(s,x) like lanePose. */
  function mappedTunnelEnvelope(B, scene, t, pose, opts = {}) {
    const root = new B.TransformNode("osm tunnel envelope", scene);
    const concrete = scene.getMaterialByName("mapped tunnel concrete") || new B.PBRMaterial("mapped tunnel concrete", scene);
    tunnelEnvelope(B, scene, t, pose, { root, concrete, low: opts.low, width: 95 });
    atOrigin(B, root, () => batchChildren(B, root, null));
    const meshes = root.getChildMeshes(false);
    for (const m of meshes) { m.receiveShadows = true; m.isPickable = false; }
    return { root, meshes };
  }

  /* Training structures: approach embankments, regularly spaced twin-column piers with caps and footings,
   * edge girders and handrails on the viaduct; a covering hill with cut approaches, concrete headwalls and
   * a full-width floor slab for the tunnel. ctx: {S, lanePose(s,x), roadHalf, shadow, concrete, lining, low}. */
  function enhanceStructures(B, scene, ctx) {
    const { S, lanePose, shadow } = ctx, rh = ctx.roadHalf, low = !!ctx.low;
    const root = new B.TransformNode("structure detail", scene);
    const concrete = ctx.concrete, dark = ctx.darkConcrete || concrete,
      rail = ctx.rail || concrete, grass = terrainMaterial(B, scene, low);
    const out = { piers: 0, embankment: 0, hill: 0 };
    const seg = (name, w, h, l, s, x, y, m, rot = true) => {
      const q = lanePose(s, x), o = B.MeshBuilder.CreateBox(name, { width: w, height: h, depth: l }, scene);
      o.position.set(q.p.x, q.p.y + y, q.p.z);
      o.rotation.set(rot ? q.pitch : 0, q.yaw, 0);
      o.material = m; o.parent = root;
      return o;
    };
    const ground = ctx.groundY ?? 0;
    // ---------- Viaduct ----------
    const b = S.bridge;
    if (b) {
      const mid = (b.deckStart + b.deckEnd) / 2, H = (s) => lanePose(s, 0).p.y - ground;
      // Approach embankments where the road is low; trapezoidal earth fill with 1:1.6 slopes.
      for (const side of [-1, 1]) {
        const s0 = b.start - 4, s1 = b.end + 4, n = Math.max(8, Math.round((s1 - s0) / 2));
        const at = (u, v) => {
          const s = s0 + (s1 - s0) * u, h = H(s), fill = h <= 3.4 ? h : 0, top = rh + 1.25, toe = top + fill * 1.6 + 0.3;
          const x = side * mix(top, toe, v), q = lanePose(s, x);
          return { x: q.p.x, y: mix(ground + fill - 0.08, ground - 0.25, v) + (fill > 0.05 ? 0 : -0.6), z: q.p.z, c: [0.95, 1, 0.92] };
        };
        gridMesh(B, scene, "approach embankment", n, 3, at, grass).parent = root;
        out.embankment++;
      }
      // Abutments where the fill gives way to the open span.
      let prev = H(b.start);
      for (let s = b.start; s <= b.end; s += 1) {
        const h = H(s);
        if ((prev <= 3.4) !== (h <= 3.4) && h > 2.5) {
          const a = seg("viaduct abutment", 2 * rh + 3.4, h - 0.5, 1.6, s, 0, 0, concrete, false);
          a.position.y = ground + (h - 0.5) / 2;
        }
        prev = h;
      }
      // Piers: twin round columns, cap beam and footing every ~22 m where clearance allows.
      const colMat = concrete;
      for (let s = b.start + 11; s < b.end - 5; s += 22) {
        const h = H(s);
        if (h <= 3.4 || Math.abs(s - mid) < 9) continue;
        const q = lanePose(s, 0), colH = h - 1.75;
        for (const x of [-rh * 0.55, rh * 0.55]) {
          const c = lanePose(s, x).p, col = B.MeshBuilder.CreateCylinder("viaduct column", { height: colH, diameter: 1.25, tessellation: low ? 10 : 18 }, scene);
          col.position.set(c.x, ground + colH / 2, c.z); col.material = colMat; col.parent = root;
          const f = B.MeshBuilder.CreateBox("pier footing", { width: 2.6, height: 0.5, depth: 2.6 }, scene);
          f.position.set(c.x, ground + 0.15, c.z); f.rotation.y = q.yaw; f.material = dark; f.parent = root;
        }
        const cap = B.MeshBuilder.CreateBox("pier cap", { width: 2 * rh + 0.8, height: 1.05, depth: 1.7 }, scene);
        cap.position.set(q.p.x, ground + colH + 0.45, q.p.z); cap.rotation.y = q.yaw; cap.material = concrete; cap.parent = root;
        out.piers++;
      }
      // Edge girders and fascia under the deck, metal handrail over the parapets.
      for (let s = b.start + 2; s < b.end; s += 4) {
        const h = H(s);
        if (h < 2.2) continue;
        for (const x of [-(rh - 0.25), 0, rh - 0.25]) seg("viaduct girder", x ? 0.55 : 0.7, 1.05, 4.08, s, x, -1.02, dark);
        for (const side of [-1, 1]) seg("viaduct handrail", 0.09, 0.09, 4.08, s, side * (rh + 0.35), 1.02, rail);
      }
    }
    // ---------- Tunnel ----------
    if (S.tunnel) { tunnelEnvelope(B, scene, S.tunnel, lanePose, { root, concrete, dark, grass, low, floor: true }); out.hill = 1; }
    // Merge by material: hundreds of segments become a handful of draw calls.
    const merged = atOrigin(B, root, () => batchChildren(B, root, null));
    for (const m of root.getChildMeshes(false)) {
      m.receiveShadows = true;
      if (shadow && !/hill|embankment|floor/.test(m.name)) shadow.addShadowCaster(m, false);
      m.freezeWorldMatrix();
    }
    out.merged = merged;
    return out;
  }

  const WATER_VERTEX = `precision highp float;
attribute vec3 position;
uniform mat4 world,viewProjection;
varying vec3 vW;
void main(){vec4 w=world*vec4(position,1.0);vW=w.xyz;gl_Position=viewProjection*w;}`;
  /* Water: 9 directional swells with irrational ratios + 2 octaves of gradient noise for breakup. Each octave fades with its
   * projected pixel footprint (distance-based LOD), which removes the moiré stripes the regular sinusoids produced far away. */
  const WATER_FRAGMENT = `precision highp float;
varying vec3 vW;
uniform vec3 cam,sunDir,sunCol,zenith,horizon,deep,fogCol;
uniform float time,wind,fogDensity,daylight;
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
vec2 grad(vec2 p){float a=6.2831*hash(p);return vec2(cos(a),sin(a));}
vec3 gnoise(vec2 p){vec2 i=floor(p),f=fract(p),u=f*f*f*(f*(f*6.0-15.0)+10.0),du=30.0*f*f*(f*(f-2.0)+1.0);
 vec2 ga=grad(i),gb=grad(i+vec2(1,0)),gc=grad(i+vec2(0,1)),gd=grad(i+vec2(1,1));
 float va=dot(ga,f),vb=dot(gb,f-vec2(1,0)),vc=dot(gc,f-vec2(0,1)),vd=dot(gd,f-vec2(1,1));
 return vec3(va+u.x*(vb-va)+u.y*(vc-va)+u.x*u.y*(va-vb-vc+vd),ga+u.x*(gb-ga)+u.y*(gc-ga)+u.x*u.y*(ga-gb-gc+gd)+du*(u.yx*(va-vb-vc+vd)+vec2(vb,vc)-va));}
vec2 wave(vec2 p,float ang,float f,float a,float s,float fp){vec2 d=vec2(cos(ang),sin(ang));float lod=1.0-smoothstep(0.18,0.55,f*fp);float ph=dot(p,d)*f+time*s;return d*cos(ph)*a*f*lod;}
void main(){
 vec2 p=vW.xz;float dist=length(cam-vW);float fp=dist*0.0022+0.002;float w=0.45+wind*0.035;
 vec2 g=vec2(0.0);
 g+=wave(p,0.29,0.115,0.42*w,0.95,fp);g+=wave(p,1.93,0.173,0.30*w,1.17,fp);g+=wave(p,-0.71,0.251,0.20*w,1.41,fp);
 g+=wave(p,2.61,0.389,0.12*w,1.76,fp);g+=wave(p,0.97,0.613,0.07*w,2.21,fp);g+=wave(p,-1.88,0.947,0.045*w,2.73,fp);
 g+=wave(p,1.37,1.531,0.026*w,3.47,fp);g+=wave(p,-0.33,2.417,0.015*w,4.31,fp);g+=wave(p,2.23,3.761,0.008*w,5.37,fp);
 vec2 q=p*0.11+vec2(time*0.031,-time*0.017);vec3 n1=gnoise(q);vec3 n2=gnoise(q*2.71+vec2(-time*0.05,time*0.04));
 g+=n1.yz*0.11*(1.0-smoothstep(0.25,0.7,0.11*fp*8.0))*w*1.6+n2.yz*0.30*(1.0-smoothstep(0.25,0.7,0.3*fp*8.0))*w*0.9;
 vec3 n=normalize(vec3(-g.x,1.0,-g.y));
 n=normalize(mix(n,vec3(0,1,0),smoothstep(250.0,1400.0,dist)*0.75));
 vec3 v=normalize(cam-vW);
 float ndv=max(dot(n,v),0.0),fres=0.02+0.98*pow(1.0-ndv,5.0);fres=clamp(fres,0.0,0.8);
 vec3 r=reflect(-v,n);r.y=max(r.y,0.0);
 vec3 sky=mix(horizon,zenith,pow(clamp(r.y,0.0,1.0),0.45));
 vec3 h=normalize(sunDir+v);float nh=max(dot(n,h),0.0);float spec=pow(nh,700.0)*70.0+pow(nh,90.0)*0.5;
 float crest=clamp(length(g)*1.6-0.12,0.0,1.0);
 vec3 shallow=vec3(0.05,0.20,0.20);
 vec3 body=mix(deep,shallow,0.35*crest+0.25*pow(1.0-ndv,2.0))*(0.32+0.68*daylight);
 vec3 col=mix(body,sky*(0.55+0.45*daylight),fres)+sunCol*spec*daylight*(1.0-smoothstep(600.0,2000.0,dist)*0.6);
 col+=vec3(0.9,0.95,1.0)*smoothstep(0.55,0.95,crest)*0.08*(1.0-smoothstep(60.0,260.0,dist));
 float f=exp(-pow(dist*fogDensity,2.0));
 gl_FragColor=vec4(mix(fogCol,col,f),1.0);
}`;
  function waterMaterial(B, scene) {
    B.Effect.ShadersStore.rotaWaterVertexShader = WATER_VERTEX;
    B.Effect.ShadersStore.rotaWaterFragmentShader = WATER_FRAGMENT;
    const m = new B.ShaderMaterial("rota water", scene, { vertex: "rotaWater", fragment: "rotaWater" }, {
      attributes: ["position"],
      uniforms: ["world", "viewProjection", "cam", "sunDir", "sunCol", "zenith", "horizon", "deep", "fogCol", "time", "wind", "fogDensity", "daylight"],
    });
    m.backFaceCulling = false;
    m.setColor3("deep", new B.Color3(0.01, 0.06, 0.075));
    return m;
  }
  /* Concrete quay walls with fenders and bollards wherever a land slab meets the navigable canal. */
  function buildQuays(B, scene, shadow) {
    const canal = scene.getMeshByName("canal navegável");
    if (!canal) return 0;
    canal.computeWorldMatrix(true);
    canal.refreshBoundingInfo();
    const cb = canal.getBoundingInfo().boundingBox, root = new B.TransformNode("quay detail", scene);
    const wallM = new B.PBRMaterial("quay concrete", scene), fender = new B.PBRMaterial("quay fender", scene), steel = new B.PBRMaterial("quay bollard", scene);
    wallM.albedoColor = B.Color3.FromHexString("#77756e"); wallM.roughness = 0.9; wallM.metallic = 0;
    fender.albedoColor = B.Color3.FromHexString("#1d1f20"); fender.roughness = 0.85; fender.metallic = 0;
    steel.albedoColor = B.Color3.FromHexString("#c9b23a"); steel.roughness = 0.5; steel.metallic = 0.4;
    let n = 0;
    const box = (w, h, d, x, y, z, m) => { const o = B.MeshBuilder.CreateBox("quay part", { width: w, height: h, depth: d }, scene); o.position.set(x, y, z); o.material = m; o.parent = root; return o; };
    const w = cb.extendSizeWorld.x * 2, cx = cb.centerWorld.x, top = -0.1, bottom = cb.minimumWorld.y - 1.5;
    for (const [z, dir] of [[cb.minimumWorld.z, -1], [cb.maximumWorld.z, 1]]) {
      box(w, top - bottom, 1.2, cx, (top + bottom) / 2, z + dir * 0.6, wallM);
      box(w, 0.25, 1.5, cx, top + 0.05, z + dir * 0.75, wallM);
      for (let x = cx - w / 2 + 6; x < cx + w / 2 - 4; x += 12) {
        if (Math.abs(x) < 8) continue; // keep the ramp/vehicle lane clear
        box(0.5, 1.6, 0.35, x, top - 0.9, z - dir * 0.18, fender);
        const b2 = B.MeshBuilder.CreateCylinder("quay part", { height: 0.55, diameterTop: 0.32, diameterBottom: 0.42, tessellation: 10 }, scene);
        b2.position.set(x + 3, top + 0.42, z + dir * 1.0); b2.material = steel; b2.parent = root;
      }
      n++;
    }
    atOrigin(B, root, () => batchChildren(B, root, null));
    for (const m of root.getChildMeshes(false)) { m.receiveShadows = true; shadow?.addShadowCaster(m, false); m.freezeWorldMatrix(); }
    return n;
  }

  /* Sea-mode land pads: when the whole world plane is water (bay crossing), mapped land objects
   * (warehouses, buildings, terminals, lamps) get a quay-edged ground pad instead of floating. */
  function landPads(B, scene) {
    const pad = B.MeshBuilder.CreateBox("land pad", { size: 1 }, scene), seen = new WeakSet(), mats = [];
    const m = new B.PBRMaterial("land pad", scene);
    m.albedoColor = B.Color3.FromHexString("#7f7d75"); m.roughness = 0.92; m.metallic = 0;
    try { const C = macroPlugin(B); if (C) m.__rotaMacro = new C(m, SURFACES.shoulder); } catch {}
    pad.material = m; pad.receiveShadows = true; pad.isPickable = false; pad.setEnabled(false);
    const pattern = /^(OSM (warehouse body|building|terminal illustrative base|streetlamp pole)|osm facade)/;
    return function scan(waterY) {
      let added = 0;
      for (const o of scene.meshes) {
        if (seen.has(o) || !pattern.test(o.name) || !o.isEnabled()) continue;
        seen.add(o);
        o.computeWorldMatrix(true); o.refreshBoundingInfo();
        const bb = o.getBoundingInfo().boundingBox, e = bb.extendSizeWorld;
        if (e.x > 150 || e.z > 150) continue;
        const top = Math.max(waterY + 0.6, bb.minimumWorld.y - 0.06), bottom = waterY - 3, grow = o.name.includes("streetlamp") ? 6 : 14;
        const mtx = B.Matrix.Compose(new B.Vector3(2 * e.x + grow, top - bottom, 2 * e.z + grow), B.Quaternion.Identity(), new B.Vector3(bb.centerWorld.x, (top + bottom) / 2, bb.centerWorld.z));
        for (let k = 0; k < 16; k++) mats.push(mtx.m[k]);
        added++;
      }
      if (added) {
        pad.setEnabled(true);
        pad.thinInstanceSetBuffer("matrix", new Float32Array(mats), 16, false);
        pad.thinInstanceRefreshBoundingInfo(false);
        pad.alwaysSelectAsActiveMesh = true;
      }
      return mats.length / 16;
    };
  }

  /* Continuous concrete barrier (New Jersey profile) following the road samples; curves stay curved. */
  function barrierRibbon(B, scene, runs, offset, material) {
    const prof = [[0.0, 0.0], [0.08, 0.0], [0.12, 0.08], [0.2, 0.33], [0.25, 0.81], [0.15, 0.81], [0.15, 0.81]];
    const pos = [], idx = [], uvs = [], N = 6;
    const P = [[-0.3, 0], [-0.24, 0.08], [-0.1, 0.33], [-0.08, 0.81], [0.08, 0.81], [0.1, 0.33], [0.24, 0.08], [0.3, 0]];
    let count = 0;
    for (const run of runs) for (const side of [-1, 1]) {
      if (!run || run.length < 2) continue;
      const base = pos.length / 3;
      let dist = 0, prev = null;
      for (const q of run) {
        const cx = q.x + side * q.nx * offset, cz = q.z + side * q.nz * offset, cy = q.y + (q.bank || 0) * clamp(side * offset, -5.2, 5.2);
        if (prev) dist += Math.hypot(cx - prev[0], cz - prev[1]);
        prev = [cx, cz];
        P.forEach(([dx, dy], k) => { pos.push(cx + q.nx * dx, cy + dy, cz + q.nz * dx); uvs.push(dist / 6, k / (P.length - 1)); });
      }
      const R = P.length;
      for (let i = 1; i < run.length; i++) for (let k = 0; k < R - 1; k++) {
        const a = base + (i - 1) * R + k, b = a + 1, c = a + R, d = c + 1;
        idx.push(a, b, c, b, d, c);
      }
      count++;
    }
    if (!count) return null;
    const nrm = [];
    B.VertexData.ComputeNormals(pos, idx, nrm);
    const vd = new B.VertexData();
    vd.positions = pos; vd.indices = idx; vd.normals = nrm; vd.uvs = uvs;
    const mesh = new B.Mesh("continuous barrier", scene);
    if (!material.albedoTexture && material.getClassName?.() === "PBRMaterial") {
      // Weathered precast concrete: panel joints every 6 m, rain streaks from the top, darker splash band at the base.
      material.albedoTexture = canvasTexture(B, scene, "barrier concrete", 256, (c, S) => {
        c.fillStyle = "#c9c8c2"; c.fillRect(0, 0, S, S);
        let st = 4242; const rnd = () => ((st = (st * 1664525 + 1013904223) >>> 0) / 4294967296);
        for (let i = 0; i < 90; i++) { const x = rnd() * S, w = 1 + rnd() * 4, h = S * (0.2 + rnd() * 0.6); const g = c.createLinearGradient(0, S, 0, S - h); g.addColorStop(0, "rgba(70,68,60,0.22)"); g.addColorStop(1, "rgba(70,68,60,0)"); c.fillStyle = g; c.fillRect(x, S - h, w, h); }
        const g2 = c.createLinearGradient(0, 0, 0, S * 0.3); g2.addColorStop(0, "rgba(40,38,34,0.45)"); g2.addColorStop(1, "rgba(40,38,34,0)"); c.fillStyle = g2; c.fillRect(0, 0, S, S * 0.3);
        c.fillStyle = "rgba(30,30,28,0.55)"; c.fillRect(0, 0, 2, S); c.fillRect(S - 1, 0, 1, S);
        speckle(c, S, 0.1, 17);
      });
      material.albedoColor = B.Color3.White();
      material.roughness = 0.88;
    }
    vd.applyToMesh(mesh);
    material.backFaceCulling = false;
    mesh.material = material; mesh.receiveShadows = true;
    return mesh;
  }
  /* Bridge dressing for mapped sea crossings: lamp posts (central-reserve doubles), expansion joints and anchored ships
   * in the bay. Everything is instanced so a 13 km crossing stays inside the draw budget. */
  function bridgeKit(B, scene, runs, half, waterY, shadow, low) {
    const steel = new B.PBRMaterial("bridge lamp steel", scene); steel.albedoColor = B.Color3.FromHexString("#8d949a"); steel.metallic = 0.6; steel.roughness = 0.42;
    const glow = new B.PBRMaterial("bridge lamp head", scene); glow.albedoColor = B.Color3.FromHexString("#e9e4d2"); glow.emissiveColor = new B.Color3(1, 0.82, 0.55); glow.roughness = 0.3;
    const joint = new B.PBRMaterial("bridge joint", scene); joint.albedoColor = B.Color3.FromHexString("#202224"); joint.metallic = 0.5; joint.roughness = 0.5;
    const pole = B.MeshBuilder.CreateCylinder("bridge lamp pole", { height: 11, diameterTop: 0.16, diameterBottom: 0.3, tessellation: 8 }, scene); pole.material = steel;
    const arm = B.MeshBuilder.CreateBox("bridge lamp arm", { width: 0.1, height: 0.1, depth: 2.4 }, scene); arm.material = steel;
    const head = B.MeshBuilder.CreateBox("bridge lamp head", { width: 0.42, height: 0.14, depth: 0.9 }, scene); head.material = glow;
    const strip = B.MeshBuilder.CreateBox("bridge joint", { width: 1, height: 0.03, depth: 0.12 }, scene); strip.material = joint;
    const P = [], A = [], H = [], J = [], PR = [], GD = [];
    const pierM = new B.PBRMaterial("bridge pier", scene); pierM.albedoColor = B.Color3.FromHexString("#9c9b94"); pierM.roughness = 0.9;
    const pier = B.MeshBuilder.CreateBox("bridge pier", { size: 1 }, scene); pier.material = pierM;
    const girder = B.MeshBuilder.CreateBox("bridge girder", { width: 1, height: 1.6, depth: 1 }, scene); girder.material = pierM;
    const M = (sx, sy, sz, yaw, x, y, z) => B.Matrix.Compose(new B.Vector3(sx, sy, sz), B.Quaternion.FromEulerAngles(0, yaw, 0), new B.Vector3(x, y, z));
    let n = 0;
    for (const run of runs) {
      if (!run || run.length < 2) continue;
      let acc = 0, nextLamp = 20, nextJoint = 30;
      for (let i = 1; i < run.length; i++) {
        const a = run[i - 1], b = run[i], d = Math.hypot(b.x - a.x, b.z - a.z); if (d < 1e-3) continue;
        const yaw = Math.atan2(b.x - a.x, b.z - a.z);
        while (nextLamp <= acc + d) {
          const f = (nextLamp - acc) / d, x = a.x + (b.x - a.x) * f, y = a.y + (b.y - a.y) * f, z = a.z + (b.z - a.z) * f, nx = a.nx, nz = a.nz;
          for (const side of [-1, 1]) {
            const px = x + nx * side * (half + 0.95), pz = z + nz * side * (half + 0.95), ay = side > 0 ? yaw - Math.PI / 2 : yaw + Math.PI / 2;
            P.push(M(1, 1, 1, 0, px, y + 5.5, pz));
            A.push(M(1, 1, 1, ay, px - nx * side * 1.15, y + 10.9, pz - nz * side * 1.15));
            H.push(M(1, 1, 1, ay, px - nx * side * 2.25, y + 10.8, pz - nz * side * 2.25));
            n++;
          }
          nextLamp += low ? 70 : 45;
        }
        while (nextJoint <= acc + d) {
          const f = (nextJoint - acc) / d, jy = a.y + (b.y - a.y) * f, jx = a.x + (b.x - a.x) * f, jz = a.z + (b.z - a.z) * f;
          J.push(M(half * 2, 1, 1, yaw, jx, jy + 0.035, jz));
          // twin piers under every joint (beam/box-girder crossing), from the girder soffit into the water
          const g = jy - 1.4 - (waterY - 4);
          if (g > 2) for (const sd of [-1, 1]) PR.push(M(2.2, g, 2.2, yaw, jx + a.nx * sd * half * 0.55, jy - 1.4 - g / 2, jz + a.nz * sd * half * 0.55));
          GD.push(M(half * 2 + 1.2, 1, 60, yaw, jx, jy - 0.9, jz));
          nextJoint += 60;
        }
        acc += d;
      }
    }
    const put = (mesh, list) => { if (!list.length) { mesh.dispose(); return; } const buf = new Float32Array(list.length * 16); list.forEach((m, k) => m.copyToArray(buf, k * 16)); mesh.thinInstanceSetBuffer("matrix", buf, 16, true); mesh.thinInstanceRefreshBoundingInfo(false); mesh.alwaysSelectAsActiveMesh = true; mesh.isPickable = false; };
    put(pole, P); put(arm, A); put(head, H); put(strip, J); put(pier, PR); put(girder, GD);
    if (shadow && P.length) shadow.addShadowCaster(pole, false);
    // anchored ships: bulk carriers / tankers / supply boats scattered 250 m–3 km off the deck (Guanabara-like bay traffic)
    const hullM = new B.PBRMaterial("ship hull", scene); hullM.albedoColor = B.Color3.FromHexString("#2c3a46"); hullM.roughness = 0.6; hullM.metallic = 0.2;
    const redM = new B.PBRMaterial("ship boot", scene); redM.albedoColor = B.Color3.FromHexString("#8c2f27"); redM.roughness = 0.7;
    const whiteM = new B.PBRMaterial("ship house", scene); whiteM.albedoColor = B.Color3.FromHexString("#e6e6e1"); whiteM.roughness = 0.6;
    const deckM = new B.PBRMaterial("ship deck", scene); deckM.albedoColor = B.Color3.FromHexString("#6b5a46"); deckM.roughness = 0.8;
    let st = 777; const rnd = () => ((st = (st * 1664525 + 1013904223) >>> 0) / 4294967296);
    const pts = runs.flat(); if (!pts.length) return { lamps: n, joints: J.length, ships: 0 };
    let ships = 0; const want = low ? 6 : 14, parts = [];
    for (let k = 0; k < want * 4 && ships < want; k++) {
      const q = pts[Math.floor(rnd() * pts.length)], side = rnd() < 0.5 ? -1 : 1, dist = 250 + rnd() * 2800;
      const x = q.x + q.nx * side * dist, z = q.z + q.nz * side * dist;
      if (pts.some((r) => Math.hypot(r.x - x, r.z - z) < 200)) continue;
      const L = 60 + rnd() * 130, W = L * 0.15, yaw = rnd() * Math.PI * 2, root = new B.TransformNode("anchored ship", scene);
      root.position.set(x, waterY - 1.2, z); root.rotation.y = yaw;
      const hull = hullMesh(B, scene, "ship hull", { W, H: W * 0.62, L, R: W * 0.22, Rz: W * 0.55, taper: 0.08, nz: 14, y0: 0.25 * W * 0.62 }); hull.material = hullM; hull.parent = root;
      const boot = hullMesh(B, scene, "ship boot", { W: W * 1.005, H: W * 0.62, L: L * 1.003, R: W * 0.22, Rz: W * 0.55, nz: 14, y0: 0, y1: 0.25 * W * 0.62 }); boot.material = redM; boot.parent = root;
      const deck = B.MeshBuilder.CreateBox("ship deck", { width: W * 0.86, height: 0.3, depth: L * 0.7 }, scene); deck.material = deckM; deck.parent = root; deck.position.set(0, W * 0.62, L * 0.05);
      const hs = W * (0.5 + rnd() * 0.3), house = B.MeshBuilder.CreateBox("ship house", { width: W * 0.8, height: hs, depth: L * 0.1 }, scene); house.material = whiteM; house.parent = root; house.position.set(0, W * 0.62 + hs / 2, -L * 0.38);
      const funnel = B.MeshBuilder.CreateCylinder("ship funnel", { height: hs * 0.5, diameter: W * 0.22, tessellation: 10 }, scene); funnel.material = redM; funnel.parent = root; funnel.position.set(0, W * 0.62 + hs + hs * 0.25, -L * 0.43);
      for (let c = 0; c < 4 && rnd() < 0.75; c++) { const cr = B.MeshBuilder.CreateBox("ship crane", { width: 0.6, height: W * 0.9, depth: 0.6 }, scene); cr.material = whiteM; cr.parent = root; cr.position.set(0, W * 0.62 + W * 0.45, -L * 0.2 + c * L * 0.17); }
      parts.push(root); ships++;
    }
    for (const r of parts) atOrigin(B, r, () => batchChildren(B, r, null));
    return { lamps: n, joints: J.length, ships };
  }
  /* Bay water band across a bridge span A→B: ends exactly at the span ends so land continues beyond them. */
  function bayWaterMesh(B, scene, A, Bp, level, halfWidth = 4500) {
    const dx = Bp.x - A.x, dz = Bp.z - A.z, l = Math.hypot(dx, dz) || 1, nx = -dz / l, nz = dx / l;
    const pts = [[A.x + nx * halfWidth, A.z + nz * halfWidth], [A.x - nx * halfWidth, A.z - nz * halfWidth], [Bp.x - nx * halfWidth, Bp.z - nz * halfWidth], [Bp.x + nx * halfWidth, Bp.z + nz * halfWidth]];
    const vd = new B.VertexData();
    vd.positions = pts.flatMap(([x, z]) => [x, level, z]);
    vd.indices = [0, 1, 2, 0, 2, 3];
    const nrm = []; B.VertexData.ComputeNormals(vd.positions, vd.indices, nrm);
    if (nrm[1] < 0) vd.indices = [0, 2, 1, 0, 3, 2];
    vd.normals = [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0];
    const mesh = new B.Mesh("bay water", scene);
    vd.applyToMesh(mesh);
    let m = scene.getMaterialByName("water");
    if (!m) { m = new B.PBRMaterial("water", scene); m.albedoColor = B.Color3.FromHexString("#4b7987"); }
    mesh.material = m; mesh.isPickable = false;
    return mesh;
  }

  /* ---------- Building kit: archetypes, facades per floor/bay, roofs, sidewalks, walls ---------- */
  function archetype(kind, tags = {}, height = 6, area = 100) {
    const t = String(tags.building || "yes");
    if (kind === "industrial" || /^(warehouse|industrial|hangar|factory|shed|garage|garages)$/.test(t)) return "industrial";
    if (/^(house|detached|semidetached_house|terrace|bungalow|cabin|farm)$/.test(t)) return "house";
    if (kind === "residential") return height <= 7.5 && area < 320 ? "house" : "apartment";
    if (kind === "commercial") return height >= 18 ? "office" : "shop";
    if (kind === "institutional") return "civic";
    if (height >= 22) return "office";
    return height <= 7.5 && area < 260 ? "house" : "apartment";
  }
  const PAINT = {
    house: ["#f1ead8", "#f3dfa2", "#cfe0e8", "#f0c9b4", "#d8e6c3", "#ffffff", "#e9d3c6", "#c9d3e6"],
    apartment: ["#efebe3", "#e2ddd3", "#d9d6d0", "#f2eee6", "#e8dcc8", "#d6dde0"],
    shop: ["#f3efe6", "#e8e1d0", "#dfe7ea", "#f4e1c9", "#e6e6e6"],
    office: ["#ffffff"],
    industrial: ["#ffffff", "#e8ecef", "#dfe7e9", "#f0ede6"],
    civic: ["#efe6cf", "#f3eee2", "#e3dccb"],
  };
  /* Facade variants per archetype (index 0 is the original tile). Picked per building from OSM building:material or the id seed. */
  const VARIANTS = { house: ["plain", "grille", "shutters", "brick"], apartment: ["balcony", "pastilha", "glassrail", "brise", "brick", "band"], shop: ["plain", "rollup", "awning", "brick"], office: ["curtain", "green", "concrete", "bronze"], industrial: ["plain", "block"], civic: ["plain", "arches"] };
  const FLOOR = { house: 3.0, apartment: 2.9, shop: 3.2, office: 3.6, industrial: 3.0, civic: 3.6 };
  const BAY = { house: 3.2, apartment: 3.0, shop: 3.4, office: 3.0, industrial: 3.0, civic: 3.6 };
  function canvasTexture(B, scene, name, size, draw, opts = {}) {
    const t = new B.DynamicTexture(name, { width: size, height: size }, scene, true);
    const c = t.getContext();
    draw(c, size);
    t.update(false);
    t.wrapU = t.wrapV = B.Texture.WRAP_ADDRESSMODE;
    t.anisotropicFilteringLevel = opts.aniso || 4;
    return t;
  }
  function speckle(c, S, alpha = 0.06, seed = 1) {
    let st = seed * 9973;
    const rnd = () => ((st = (st * 1664525 + 1013904223) >>> 0) / 4294967296);
    for (let i = 0; i < S * S * 0.08; i++) {
      c.fillStyle = rnd() < 0.5 ? `rgba(0,0,0,${alpha * rnd()})` : `rgba(255,255,255,${alpha * rnd()})`;
      c.fillRect(rnd() * S, rnd() * S, 1 + rnd() * 2, 1 + rnd() * 2);
    }
  }
  /* Draws a 4x4 (bays x floors) facade tile; `lit` draws the night emissive variant. */
  function drawFacade(type, ground, lit, variant = 0) {
    const vname = (VARIANTS[type] || ["plain"])[variant] || "plain";
    if (variant > 0) return drawVariant(type, ground, lit, vname);
    return (c, S) => {
      const cell = S / 4;
      let st = (type.length * 131 + (ground ? 7 : 3)) >>> 0;
      const rnd = () => ((st = (st * 1664525 + 1013904223) >>> 0) / 4294967296);
      c.fillStyle = lit ? "#000" : type === "office" ? "#4a5c6b" : type === "industrial" ? "#b9bdbf" : "#e9e5dc";
      c.fillRect(0, 0, S, S);
      if (!lit) speckle(c, S, type === "office" ? 0.03 : 0.07, type.length);
      const glass = (x, y, w, h, on, warm = true) => {
        if (lit) { if (on) { c.fillStyle = warm ? "#ffcf86" : "#a9c3d9"; c.fillRect(x + 1, y + 1, w - 2, h - 2); } return; }
        const g = c.createLinearGradient(x, y, x + w, y + h);
        g.addColorStop(0, "#334552"); g.addColorStop(0.5, "#5d7484"); g.addColorStop(1, "#2a3640");
        c.fillStyle = g; c.fillRect(x, y, w, h);
      };
      const frame = (x, y, w, h, col = "#f4f4f2", t = 2) => { if (lit) return; c.strokeStyle = col; c.lineWidth = t; c.strokeRect(x, y, w, h); };
      for (let fy = 0; fy < 4; fy++) for (let bx = 0; bx < 4; bx++) {
        const x = bx * cell, y = fy * cell, on = rnd() < 0.32;
        if (type === "industrial") {
          if (!lit) for (let r = 0; r < cell; r += 5) { c.fillStyle = r % 10 ? "rgba(0,0,0,0.10)" : "rgba(255,255,255,0.10)"; c.fillRect(x + r, y, 2, cell); }
          if (ground && (bx === 1 || bx === 2)) {
            if (!lit) { c.fillStyle = "#8c9194"; c.fillRect(x + cell * 0.08, y + cell * 0.08, cell * 0.84, cell * 0.92); for (let r = 0; r < cell; r += 4) { c.fillStyle = "rgba(0,0,0,0.18)"; c.fillRect(x + cell * 0.08, y + cell * 0.08 + r, cell * 0.84, 1); } }
          } else if (!ground && fy === 0 && bx % 2 === 0) glass(x + cell * 0.1, y + cell * 0.25, cell * 0.8, cell * 0.22, on, true);
          continue;
        }
        if (type === "office") {
          glass(x + 2, y + 6, cell - 4, cell - 12, on, false);
          if (!lit) { c.fillStyle = "#9aa6ae"; c.fillRect(x, y, 2, cell); c.fillRect(x + cell / 2, y, 1, cell); c.fillStyle = "#283038"; c.fillRect(x, y + cell - 7, cell, 7); }
          continue;
        }
        if (ground) {
          if (!lit) { c.fillStyle = "rgba(0,0,0,0.10)"; c.fillRect(x, y + cell * 0.82, cell, cell * 0.18); }
          if (type === "shop") {
            if (!lit) { c.fillStyle = ["#2f6f8f", "#b0413e", "#3b7d4a", "#c08a2c"][bx]; c.fillRect(x, y + cell * 0.04, cell, cell * 0.14); }
            if (bx === 3) { if (!lit) { c.fillStyle = "#9da2a4"; c.fillRect(x + 4, y + cell * 0.2, cell - 8, cell * 0.8); for (let r = 0; r < cell * 0.8; r += 3) { c.fillStyle = "rgba(0,0,0,0.15)"; c.fillRect(x + 4, y + cell * 0.2 + r, cell - 8, 1); } } }
            else { glass(x + 3, y + cell * 0.22, cell - 6, cell * 0.76, true, true); frame(x + 3, y + cell * 0.22, cell - 6, cell * 0.76, "#3c3f41", 2); }
          } else if (type === "house") {
            if (bx === 1) { if (!lit) { c.fillStyle = "#6b4a2f"; c.fillRect(x + cell * 0.3, y + cell * 0.25, cell * 0.4, cell * 0.75); c.fillStyle = "#c9a640"; c.fillRect(x + cell * 0.62, y + cell * 0.62, 3, 3); } }
            else if (bx === 3) { if (!lit) { c.fillStyle = "#4b5154"; c.fillRect(x + 3, y + cell * 0.28, cell - 6, cell * 0.72); for (let r = 6; r < cell - 6; r += 6) { c.fillStyle = "#2f3335"; c.fillRect(x + r, y + cell * 0.28, 2, cell * 0.72); } } }
            else { glass(x + cell * 0.25, y + cell * 0.32, cell * 0.5, cell * 0.38, on); frame(x + cell * 0.25, y + cell * 0.32, cell * 0.5, cell * 0.38, "#fafafa", 3); if (!lit) for (let r = 4; r < cell * 0.5; r += 6) { c.fillStyle = "#2b2b2b"; c.fillRect(x + cell * 0.25 + r, y + cell * 0.32, 1, cell * 0.38); } }
          } else {
            if (bx === 1) { glass(x + cell * 0.12, y + cell * 0.2, cell * 0.76, cell * 0.8, true, true); frame(x + cell * 0.12, y + cell * 0.2, cell * 0.76, cell * 0.8, "#2f3437", 3); }
            else { glass(x + cell * 0.2, y + cell * 0.25, cell * 0.6, cell * 0.3, on); frame(x + cell * 0.2, y + cell * 0.25, cell * 0.6, cell * 0.3, "#f4f4f2", 2); }
          }
          continue;
        }
        if (type === "house") { glass(x + cell * 0.28, y + cell * 0.3, cell * 0.44, cell * 0.42, on); frame(x + cell * 0.28, y + cell * 0.3, cell * 0.44, cell * 0.42, "#fafafa", 3); if (!lit) { c.fillStyle = "rgba(0,0,0,0.18)"; c.fillRect(x + cell * 0.25, y + cell * 0.73, cell * 0.5, 3); } }
        else if (type === "civic") { glass(x + cell * 0.2, y + cell * 0.18, cell * 0.6, cell * 0.62, on); frame(x + cell * 0.2, y + cell * 0.18, cell * 0.6, cell * 0.62, "#f4f1e8", 3); }
        else {
          glass(x + cell * 0.14, y + cell * 0.3, cell * 0.72, cell * 0.42, on);
          frame(x + cell * 0.14, y + cell * 0.3, cell * 0.72, cell * 0.42, "#f4f4f2", 2);
          if (!lit) {
            c.fillStyle = "rgba(0,0,0,0.12)"; c.fillRect(x, y + cell - 4, cell, 4);
            if ((bx + fy) % 2 === 0 && type === "apartment") { c.strokeStyle = "#5b6266"; c.lineWidth = 2; c.strokeRect(x + cell * 0.1, y + cell * 0.62, cell * 0.8, cell * 0.33); for (let r = 0; r < cell * 0.8; r += 5) c.fillRect(x + cell * 0.1 + r, y + cell * 0.62, 1, cell * 0.33); }
          }
        }
      }
    };
  }
  function drawVariant(type, ground, lit, v) {
    return (c, S) => {
      const cell = S / 4;
      let st = (type.length * 977 + v.length * 131 + (ground ? 11 : 5)) >>> 0;
      const rnd = () => ((st = (st * 1664525 + 1013904223) >>> 0) / 4294967296);
      const bg = { brick: "#a65a3e", pastilha: "#d9dcd8", concrete: "#a9a8a2", block: "#c2c0b8", green: "#3c5d55", bronze: "#4a3e33", band: "#ecebe6", brise: "#e6e2d8", glassrail: "#efede8", arches: "#efe4c8", grille: "#ece6d6", shutters: "#f0e7cf", rollup: "#e7e2d6", awning: "#eee8db" }[v] || "#e9e5dc";
      c.fillStyle = lit ? "#000" : bg; c.fillRect(0, 0, S, S);
      if (!lit) {
        if (v === "brick") for (let y = 0; y < S; y += 6) for (let x = (y / 6) % 2 ? -6 : 0; x < S; x += 12) { const k = 150 + ((x * 7 + y * 3) % 40); c.fillStyle = `rgb(${k},${k * 0.52},${k * 0.38})`; c.fillRect(x + 1, y + 1, 10, 4); }
        else if (v === "pastilha") for (let y = 0; y < S; y += 4) for (let x = 0; x < S; x += 4) { const k = 200 + ((x * 13 + y * 7) % 30); c.fillStyle = `rgb(${k - 8},${k},${k + 4})`; c.fillRect(x, y, 3, 3); }
        else if (v === "block") for (let y = 0; y < S; y += 10) for (let x = (y / 10) % 2 ? -10 : 0; x < S; x += 20) { c.strokeStyle = "rgba(0,0,0,0.18)"; c.strokeRect(x + 0.5, y + 0.5, 20, 10); }
        speckle(c, S, 0.06, v.length * 7);
      }
      const glass = (x, y, w, h, on, warm = true, tintG) => {
        if (lit) { if (on) { c.fillStyle = warm ? "#ffcf86" : "#a9c3d9"; c.fillRect(x + 1, y + 1, w - 2, h - 2); } return; }
        const g = c.createLinearGradient(x, y, x + w, y + h);
        const t = tintG || ["#334552", "#5d7484", "#2a3640"];
        g.addColorStop(0, t[0]); g.addColorStop(0.5, t[1]); g.addColorStop(1, t[2]);
        c.fillStyle = g; c.fillRect(x, y, w, h);
      };
      const frame = (x, y, w, h, col = "#f4f4f2", t = 2) => { if (lit) return; c.strokeStyle = col; c.lineWidth = t; c.strokeRect(x, y, w, h); };
      const fill = (col, x, y, w, h) => { if (!lit) { c.fillStyle = col; c.fillRect(x, y, w, h); } };
      for (let fy = 0; fy < 4; fy++) for (let bx = 0; bx < 4; bx++) {
        const x = bx * cell, y = fy * cell, on = rnd() < 0.34;
        if (ground) {
          fill("rgba(0,0,0,0.12)", x, y + cell * 0.84, cell, cell * 0.16);
          if (type === "shop" || v === "rollup" || v === "awning") {
            const sign = ["#c0392b", "#1f6fb2", "#2e8b57", "#d4a017", "#6c3483", "#e67e22"][(bx + v.length) % 6];
            fill(sign, x, y + cell * 0.04, cell, cell * 0.15);
            if (!lit) { c.fillStyle = "rgba(255,255,255,0.85)"; for (let k = 0; k < 4; k++) c.fillRect(x + cell * (0.15 + k * 0.18), y + cell * 0.09, cell * 0.12, cell * 0.04); }
            if (v === "rollup" && bx % 2 === 0) { fill("#a3a8aa", x + 3, y + cell * 0.22, cell - 6, cell * 0.78); if (!lit) for (let r = 0; r < cell * 0.78; r += 3) { c.fillStyle = "rgba(0,0,0,0.18)"; c.fillRect(x + 3, y + cell * 0.22 + r, cell - 6, 1); } }
            else { glass(x + 3, y + cell * 0.24, cell - 6, cell * 0.74, true, true); frame(x + 3, y + cell * 0.24, cell - 6, cell * 0.74, "#3c3f41", 2); }
            if (v === "awning" && !lit) for (let k = 0; k < 6; k++) { c.fillStyle = k % 2 ? "#ffffff" : sign; c.fillRect(x + (k * cell) / 6, y + cell * 0.19, cell / 6, cell * 0.07); }
          } else if (type === "house") {
            if (bx === 1) { fill("#5a3d27", x + cell * 0.3, y + cell * 0.25, cell * 0.4, cell * 0.75); }
            else if (bx === 3) { fill("#3f4447", x + 3, y + cell * 0.28, cell - 6, cell * 0.72); if (!lit) for (let r = 5; r < cell - 6; r += 5) { c.fillStyle = "#24282a"; c.fillRect(x + r, y + cell * 0.28, 2, cell * 0.72); } }
            else { glass(x + cell * 0.22, y + cell * 0.3, cell * 0.56, cell * 0.4, on); if (!lit) for (let r = 0; r < cell * 0.56; r += 5) { c.fillStyle = "#1f2224"; c.fillRect(x + cell * 0.22 + r, y + cell * 0.3, 1.5, cell * 0.4); } }
          } else if (bx === 1) { glass(x + cell * 0.1, y + cell * 0.18, cell * 0.8, cell * 0.82, true, true); frame(x + cell * 0.1, y + cell * 0.18, cell * 0.8, cell * 0.82, "#2b2f31", 3); }
          else { glass(x + cell * 0.18, y + cell * 0.28, cell * 0.64, cell * 0.32, on); frame(x + cell * 0.18, y + cell * 0.28, cell * 0.64, cell * 0.32, "#f0f0ee", 2); }
          continue;
        }
        if (v === "curtain" || v === "green" || v === "bronze") {
          const tg = v === "green" ? ["#284a44", "#4f7d72", "#21403a"] : v === "bronze" ? ["#3b3029", "#6d5b4b", "#2c241f"] : undefined;
          glass(x + 1, y + 2, cell - 2, cell - 4, on, false, tg);
          fill(v === "bronze" ? "#2a221c" : "#9aa6ae", x, y, 2, cell); fill(v === "green" ? "#cfd8d4" : "#7f8a91", x, y + cell - 5, cell, 5);
          continue;
        }
        if (v === "concrete") { glass(x + cell * 0.18, y + cell * 0.2, cell * 0.64, cell * 0.56, on, false); fill("rgba(0,0,0,0.25)", x + cell * 0.18, y + cell * 0.2, cell * 0.64, 4); continue; }
        if (v === "glassrail") {
          glass(x + cell * 0.08, y + cell * 0.12, cell * 0.84, cell * 0.62, on);
          fill("rgba(225,235,240,0.55)", x, y + cell * 0.62, cell, cell * 0.3); fill("#d8dcdc", x, y + cell * 0.6, cell, 3); fill("rgba(0,0,0,0.25)", x, y + cell * 0.92, cell, cell * 0.08);
          continue;
        }
        if (v === "brise") {
          glass(x + cell * 0.14, y + cell * 0.22, cell * 0.72, cell * 0.5, on);
          if (!lit) for (let k = 0; k < 6; k++) { c.fillStyle = "#cfc9bc"; c.fillRect(x + (k * cell) / 6, y, cell * 0.06, cell); c.fillStyle = "rgba(0,0,0,0.18)"; c.fillRect(x + (k * cell) / 6 + cell * 0.06, y, 2, cell); }
          continue;
        }
        if (v === "band") {
          fill(["#2f6f8f", "#3b7d4a", "#a3473b", "#c08a2c"][fy % 4], x, y + cell * 0.78, cell, cell * 0.22);
          glass(x + cell * 0.12, y + cell * 0.2, cell * 0.76, cell * 0.48, on); frame(x + cell * 0.12, y + cell * 0.2, cell * 0.76, cell * 0.48, "#f4f4f2", 2);
          continue;
        }
        if (v === "arches") {
          if (!lit) { c.fillStyle = "#dccfae"; c.fillRect(x, y, 4, cell); }
          glass(x + cell * 0.25, y + cell * 0.3, cell * 0.5, cell * 0.55, on);
          if (!lit) { c.fillStyle = bg; c.beginPath(); c.moveTo(x + cell * 0.25, y + cell * 0.3); c.lineTo(x + cell * 0.25, y + cell * 0.42); c.quadraticCurveTo(x + cell * 0.5, y + cell * 0.12, x + cell * 0.75, y + cell * 0.42); c.lineTo(x + cell * 0.75, y + cell * 0.3); c.closePath(); c.fill(); c.strokeStyle = "#f6f0de"; c.lineWidth = 4; c.beginPath(); c.moveTo(x + cell * 0.23, y + cell * 0.44); c.quadraticCurveTo(x + cell * 0.5, y + cell * 0.1, x + cell * 0.77, y + cell * 0.44); c.stroke(); }
          continue;
        }
        if (v === "shutters") {
          glass(x + cell * 0.3, y + cell * 0.3, cell * 0.4, cell * 0.42, on);
          if (!lit) for (const sx of [0.14, 0.7]) { c.fillStyle = ["#2f6b4a", "#2b5d8a", "#7a3b2e"][fy % 3]; c.fillRect(x + cell * sx, y + cell * 0.3, cell * 0.16, cell * 0.42); for (let r = 2; r < cell * 0.42; r += 4) { c.fillStyle = "rgba(0,0,0,0.25)"; c.fillRect(x + cell * sx, y + cell * 0.3 + r, cell * 0.16, 1); } }
          continue;
        }
        // grille / pastilha / brick / block / rollup / awning upper floors: framed windows with bars or plain
        glass(x + cell * 0.2, y + cell * 0.28, cell * 0.6, cell * 0.44, on); frame(x + cell * 0.2, y + cell * 0.28, cell * 0.6, cell * 0.44, v === "brick" ? "#e9e3d6" : "#f4f4f2", 3);
        if (!lit && (v === "grille" || v === "rollup")) for (let r = 4; r < cell * 0.6; r += 6) { c.fillStyle = "#2b2b2b"; c.fillRect(x + cell * 0.2 + r, y + cell * 0.28, 1.5, cell * 0.44); }
        if (!lit && v === "pastilha" && bx % 2 === 1) { c.fillStyle = "rgba(80,90,96,0.35)"; c.fillRect(x + cell * 0.08, y + cell * 0.74, cell * 0.84, cell * 0.2); }
      }
    };
  }
  function drawRoof(kind) {
    return (c, S) => {
      if (kind === "tile") {
        c.fillStyle = "#a4552f"; c.fillRect(0, 0, S, S);
        const row = S / 8, w = S / 8;
        for (let r = 0; r < 8; r++) for (let k = 0; k < 9; k++) {
          const x = k * w - (r % 2 ? w / 2 : 0), y = r * row, g = c.createLinearGradient(x, 0, x + w, 0);
          const base = 140 + ((r * 7 + k * 13) % 30);
          g.addColorStop(0, `rgb(${base - 40},${base * 0.42 - 20},${base * 0.25 - 10})`); g.addColorStop(0.5, `rgb(${base + 25},${base * 0.5},${base * 0.3})`); g.addColorStop(1, `rgb(${base - 30},${base * 0.4 - 15},${base * 0.22})`);
          c.fillStyle = g; c.fillRect(x + 1, y + 1, w - 2, row - 1);
          c.fillStyle = "rgba(0,0,0,0.35)"; c.fillRect(x, y + row - 3, w, 3);
        }
        speckle(c, S, 0.1, 3);
      } else if (kind === "metal") {
        c.fillStyle = "#9ea4a8"; c.fillRect(0, 0, S, S);
        for (let x = 0; x < S; x += 8) { c.fillStyle = "rgba(255,255,255,0.18)"; c.fillRect(x, 0, 2, S); c.fillStyle = "rgba(0,0,0,0.2)"; c.fillRect(x + 4, 0, 2, S); }
        speckle(c, S, 0.08, 5);
      } else if (kind === "paver") {
        c.fillStyle = "#bdbab2"; c.fillRect(0, 0, S, S);
        const q = S / 8;
        for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { const v = 175 + ((x * 31 + y * 17) % 22); c.fillStyle = `rgb(${v},${v - 3},${v - 9})`; c.fillRect(x * q + 1, y * q + 1, q - 2, q - 2); }
        speckle(c, S, 0.1, 9);
      } else {
        c.fillStyle = "#8f908b"; c.fillRect(0, 0, S, S);
        speckle(c, S, 0.14, 7);
        c.fillStyle = "rgba(40,40,40,0.12)";
        for (let i = 0; i < 6; i++) c.fillRect((i * 53) % S, (i * 97) % S, S * 0.3, S * 0.2);
      }
    };
  }
  function buildingMaterials(B, scene, low) {
    if (scene.__rotaBuildingMats) return scene.__rotaBuildingMats;
    const size = low ? 256 : 512, mats = { facade: {}, ground: {} };
    mats.facadeV = {}; mats.groundV = {};
    for (const type of Object.keys(PAINT)) for (const ground of [false, true]) {
      const list = [], nv = low ? Math.min(2, VARIANTS[type].length) : VARIANTS[type].length;
      for (let vi = 0; vi < nv; vi++) {
        const vn = VARIANTS[type][vi], name = "rota facade " + type + (vi ? " " + vn : "") + (ground ? " ground" : "");
        const m = new B.PBRMaterial(name, scene);
        m.albedoTexture = canvasTexture(B, scene, name + " albedo", ground ? Math.min(size, 256) : size, drawFacade(type, ground, false, vi));
        m.emissiveTexture = canvasTexture(B, scene, name + " lit", low ? 128 : 256, drawFacade(type, ground, true, vi));
        m.emissiveColor = new B.Color3(0, 0, 0);
        m.albedoColor = B.Color3.White();
        const glassy = type === "office" && vn !== "concrete";
        m.metallic = glassy ? 0.4 : 0;
        m.roughness = glassy ? 0.2 : type === "industrial" ? 0.55 : vn === "pastilha" ? 0.5 : 0.82;
        m.backFaceCulling = false;
        list.push(m);
      }
      (ground ? mats.groundV : mats.facadeV)[type] = list;
      (ground ? mats.ground : mats.facade)[type] = list[0];
    }
    const mk = (name, kind, rough, metal = 0, scale = 1) => {
      const m = new B.PBRMaterial(name, scene);
      m.albedoTexture = canvasTexture(B, scene, name + " albedo", low ? 128 : 256, drawRoof(kind));
      m.albedoColor = B.Color3.White(); m.roughness = rough; m.metallic = metal; m.backFaceCulling = false;
      return m;
    };
    mats.tile = mk("rota roof tile", "tile", 0.7);
    mats.metal = mk("rota roof metal", "metal", 0.45, 0.55);
    mats.flat = mk("rota roof flat", "flat", 0.92);
    mats.paver = mk("rota sidewalk", "paver", 0.88);
    mats.wall = new B.PBRMaterial("rota plot wall", scene);
    mats.wall.albedoColor = B.Color3.FromHexString("#e8e2d6"); mats.wall.roughness = 0.9; mats.wall.metallic = 0;
    mats.gate = new B.PBRMaterial("rota gate", scene);
    mats.gate.albedoColor = B.Color3.FromHexString("#2d3133"); mats.gate.roughness = 0.5; mats.gate.metallic = 0.6;
    mats.wall.backFaceCulling = false; mats.gate.backFaceCulling = false;
    mats.tank = new B.PBRMaterial("rota water tank", scene);
    mats.tank.albedoColor = B.Color3.FromHexString("#3d6fa8"); mats.tank.roughness = 0.4; mats.tank.metallic = 0;
    mats.unit = new B.PBRMaterial("rota rooftop unit", scene);
    mats.unit.albedoColor = B.Color3.FromHexString("#c9ccc9"); mats.unit.roughness = 0.6; mats.unit.metallic = 0.3;
    scene.__rotaBuildingMats = mats;
    return mats;
  }
  function earClip(pts) {
    const n = pts.length, idx = pts.map((_, i) => i), tri = [];
    const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    const inside = (p, a, b, c) => cross(a, b, p) >= -1e-9 && cross(b, c, p) >= -1e-9 && cross(c, a, p) >= -1e-9;
    let guard = 0;
    while (idx.length > 3 && guard++ < n * n) {
      let clipped = false;
      for (let j = 0; j < idx.length; j++) {
        const a = idx[(j + idx.length - 1) % idx.length], b = idx[j], c = idx[(j + 1) % idx.length];
        if (cross(pts[a], pts[b], pts[c]) <= 1e-9) continue;
        if (idx.some((i) => i !== a && i !== b && i !== c && inside(pts[i], pts[a], pts[b], pts[c]))) continue;
        tri.push([a, b, c]); idx.splice(j, 1); clipped = true; break;
      }
      if (!clipped) break;
    }
    if (idx.length === 3) tri.push([idx[0], idx[1], idx[2]]);
    return tri;
  }
  /* Assembles flat triangles with explicit outward normals; winding is fixed to match the normals. */
  function meshFrom(B, scene, name, tris, material, color) {
    const pos = [], nrm = [], uv = [], col = [], idx = [];
    for (const t of tris) {
      const [a, b, c] = t.p, ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      const want = t.n, flip = nx * want[0] + ny * want[1] + nz * want[2] < 0, base = pos.length / 3, order = flip ? [0, 2, 1] : [0, 1, 2];
      for (const k of order) { pos.push(...t.p[k]); nrm.push(...want); uv.push(...t.uv[k]); col.push(...(t.c || color || [1, 1, 1]), 1); }
      // Babylon is left-handed: reverse so the front face matches the outward normal.
      idx.push(base, base + 2, base + 1);
    }
    if (!pos.length) return null;
    const vd = new B.VertexData();
    vd.positions = pos; vd.normals = nrm; vd.uvs = uv; vd.colors = col; vd.indices = idx;
    const m = new B.Mesh(name, scene);
    vd.applyToMesh(m);
    m.material = material;
    return m;
  }
  /* opts: {id, pts:[{x,z}], base (absolute y), height, kind, tags, roadDist(x,z)->m, low, seed}. Returns meshes. */
  const NAMED_COLOURS = { white: "#f2f2ee", beige: "#e3d6b8", cream: "#efe6cc", grey: "#a9aaa6", gray: "#a9aaa6", lightgrey: "#c8c8c4", darkgrey: "#6d6e6b", red: "#b2493c", brown: "#8a5c3c", yellow: "#ecd27a", orange: "#e39a4e", pink: "#e7b3b0", blue: "#7fa3c8", lightblue: "#b6cfe3", green: "#8fb38a", lightgreen: "#c2dcb4", black: "#3a3b3c", tan: "#d2b48c", salmon: "#ee9e86", maroon: "#7d3a33" };
  function colourOf(v) {
    if (!v || typeof BABYLON === "undefined") return null;
    const k = String(v).trim().toLowerCase().replace(/[\s_-]/g, "");
    const hex = NAMED_COLOURS[k] || (/^#?[0-9a-f]{6}$/.test(k) ? (k[0] === "#" ? k : "#" + k) : /^#?[0-9a-f]{3}$/.test(k) ? "#" + k.replace("#", "").split("").map((q) => q + q).join("") : null);
    try { return hex ? BABYLON.Color3.FromHexString(hex) : null; } catch (e) { return null; }
  }
  function buildingKit(B, scene, opts) {
    const mats = buildingMaterials(B, scene, !!opts.low);
    let pts = opts.pts.map((p) => [p.x, p.z]);
    let area = 0;
    for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; area += a[0] * b[1] - b[0] * a[1]; }
    if (area < 0) pts = pts.reverse();
    area = Math.abs(area) / 2;
    const H = opts.height, y0 = opts.base, type = archetype(opts.kind, opts.tags, H, area);
    let st = (Number(String(opts.id).replace(/\D/g, "").slice(-8)) || 1) * 2654435761 >>> 0;
    const rnd = () => ((st = (st * 1664525 + 1013904223) >>> 0) / 4294967296);
    const tg = opts.tags || {}, mat = String(tg["building:material"] || tg["building:facade:material"] || "").toLowerCase();
    const fv = mats.facadeV[type], gv = mats.groundV[type], names = VARIANTS[type].slice(0, fv.length);
    let vi = Math.floor(rnd() * fv.length);
    if (/brick/.test(mat) && names.includes("brick")) vi = names.indexOf("brick");
    else if (/glass/.test(mat) && names.includes("curtain")) vi = names.indexOf("curtain");
    else if (/concrete/.test(mat) && names.includes("concrete")) vi = names.indexOf("concrete");
    else if (/tile|ceramic/.test(mat) && names.includes("pastilha")) vi = names.indexOf("pastilha");
    const hasShop = !!(tg.shop || tg.amenity || tg.office || /^(retail|commercial)$/.test(String(tg.building || "")));
    let gi = hasShop && gv.length > 1 ? 1 + Math.floor(rnd() * (gv.length - 1)) : Math.min(vi, gv.length - 1);
    const named = colourOf(tg["building:colour"]);
    const paint = named || B.Color3.FromHexString(PAINT[type][Math.floor(rnd() * PAINT[type].length)]);
    const bright = 0.9 + rnd() * 0.16, tint = ["brick", "green", "bronze", "curtain", "concrete"].includes(names[vi]) && !named ? [bright, bright, bright] : [paint.r * bright, paint.g * bright, paint.b * bright].map((q) => Math.min(1.1, q));
    const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length, cz = pts.reduce((s, p) => s + p[1], 0) / pts.length;
    const out = [], fl = FLOOR[type], bay = BAY[type];
    const groundH = type === "industrial" ? Math.min(H, 4.5) : Math.min(H, type === "house" ? fl : fl + 0.4);
    const walls = { up: [], gr: [] };
    let run = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (L < 0.05) continue;
      let nx = (b[1] - a[1]) / L, nz = -(b[0] - a[0]) / L;
      const mx = (a[0] + b[0]) / 2 - cx, mz = (a[1] + b[1]) / 2 - cz;
      if (nx * mx + nz * mz < 0) { nx = -nx; nz = -nz; }
      const u0 = run / (4 * bay), u1 = (run + L) / (4 * bay);
      run += L;
      const quad = (list, ya, yb, va, vb) => {
        const P = [[a[0], ya, a[1]], [b[0], ya, b[1]], [b[0], yb, b[1]], [a[0], yb, a[1]]], U = [[u0, va], [u1, va], [u1, vb], [u0, vb]], n = [nx, 0, nz];
        list.push({ p: [P[0], P[1], P[2]], uv: [U[0], U[1], U[2]], n }, { p: [P[0], P[2], P[3]], uv: [U[0], U[2], U[3]], n });
      };
      quad(walls.gr, y0, y0 + groundH, 0, 0.25 * (groundH / fl));
      if (H > groundH + 0.05) quad(walls.up, y0 + groundH, y0 + H, (groundH / fl) / 4, (H / fl) / 4);
    }
    const name = "OSM building " + opts.id;
    const wg = meshFrom(B, scene, name, walls.gr, gv[gi] || mats.ground[type], tint); if (wg) out.push(wg);
    const wu = meshFrom(B, scene, name, walls.up, fv[vi] || mats.facade[type], tint); if (wu) out.push(wu);
    // Roof.
    const top = y0 + H, roofTris = [];
    const convexFromCentre = pts.every((a, i) => { const b = pts[(i + 1) % pts.length]; return (b[0] - a[0]) * (cz - a[1]) - (b[1] - a[1]) * (cx - a[0]) > 0; });
    const shape = String(tg["roof:shape"] || ""), pitched = /^(gabled|hipped|pyramidal|half-hipped)$/.test(shape);
    if ((type === "house" || pitched) && shape !== "flat" && convexFromCentre && pts.length <= 14 && area < (pitched ? 900 : 450)) {
      const rise = clamp(0.2 * Math.sqrt(area), 1.1, 3.4), eave = 0.45;
      const ex = pts.map(([x, z]) => { const dx = x - cx, dz = z - cz, l = Math.hypot(dx, dz) || 1; return [x + (dx / l) * eave, z + (dz / l) * eave]; });
      const apex = [cx, top + rise, cz];
      for (let i = 0; i < ex.length; i++) {
        const a = ex[i], b = ex[(i + 1) % ex.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const A = [a[0], top - 0.12, a[1]], Bv = [b[0], top - 0.12, b[1]];
        const ux = A[0] - apex[0], uy = A[1] - apex[1], uz = A[2] - apex[2], vx = Bv[0] - apex[0], vy = Bv[1] - apex[1], vz = Bv[2] - apex[2];
        let n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
        const l = Math.hypot(...n) || 1; n = n.map((q) => q / l); if (n[1] < 0) n = n.map((q) => -q);
        const slant = Math.hypot((a[0] + b[0]) / 2 - cx, (a[1] + b[1]) / 2 - cz, rise);
        roofTris.push({ p: [A, Bv, apex], uv: [[0, 0], [L / 1.6, 0], [L / 3.2, slant / 1.6]], n });
      }
      const rc = colourOf(tg["roof:colour"]), rt = rc ? [rc.r / 0.64, rc.g / 0.33, rc.b / 0.2].map((q) => clamp(q, 0.3, 1.6)) : [[1, 1, 1], [0.9, 0.86, 0.84], [1.05, 0.98, 0.92], [0.62, 0.74, 0.92], [0.78, 0.72, 0.7]][Math.floor(rnd() * 5)];
      const r = meshFrom(B, scene, "OSM roof " + opts.id, roofTris, mats.tile, rt); if (r) out.push(r);
    } else {
      const roofMat = type === "industrial" ? mats.metal : mats.flat, sc = type === "industrial" ? 6 : 8;
      const rcf = colourOf(tg["roof:colour"]);
      for (const [a, b, c] of earClip(pts)) roofTris.push({ p: [[pts[a][0], top + 0.02, pts[a][1]], [pts[b][0], top + 0.02, pts[b][1]], [pts[c][0], top + 0.02, pts[c][1]]], uv: [[pts[a][0] / sc, pts[a][1] / sc], [pts[b][0] / sc, pts[b][1] / sc], [pts[c][0] / sc, pts[c][1] / sc]], n: [0, 1, 0] });
      const r = meshFrom(B, scene, "OSM roof " + opts.id, roofTris, roofMat, rcf ? [rcf.r / 0.56, rcf.g / 0.56, rcf.b / 0.55].map((q) => clamp(q, 0.3, 1.6)) : [0.85 + rnd() * 0.25, 0.85 + rnd() * 0.25, 0.85 + rnd() * 0.25]); if (r) out.push(r);
      if (type !== "industrial" && type !== "office") {
        // Parapet (platibanda) around the flat roof, painted like the facade.
        const par = [];
        for (let i = 0; i < pts.length; i++) {
          const a = pts[i], b = pts[(i + 1) % pts.length];
          let nx = (b[1] - a[1]), nz = -(b[0] - a[0]); const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
          if (nx * ((a[0] + b[0]) / 2 - cx) + nz * ((a[1] + b[1]) / 2 - cz) < 0) { nx = -nx; nz = -nz; }
          const P = [[a[0], top, a[1]], [b[0], top, b[1]], [b[0], top + 0.9, b[1]], [a[0], top + 0.9, a[1]]];
          par.push({ p: [P[0], P[1], P[2]], uv: [[0, 0], [1, 0], [1, 1]], n: [nx, 0, nz] }, { p: [P[0], P[2], P[3]], uv: [[0, 0], [1, 1], [0, 1]], n: [nx, 0, nz] });
          par.push({ p: [P[3], P[2], [b[0] - nx * 0.2, top + 0.9, b[1] - nz * 0.2]], uv: [[0, 0], [1, 0], [1, 1]], n: [0, 1, 0] });
        }
        const pm = meshFrom(B, scene, "OSM roof " + opts.id, par, mats.wall, tint); if (pm) out.push(pm);
      }
      // Rooftop water tank (caixa d'água) or mechanical units.
      if (area > 40 && rnd() < (type === "industrial" ? 0.25 : 0.7)) {
        const tank = B.MeshBuilder.CreateCylinder("OSM roof " + opts.id, { diameter: type === "apartment" || type === "civic" ? 2.4 : 1.5, height: type === "apartment" ? 1.8 : 1.1, tessellation: 12 }, scene);
        tank.position.set(cx + (rnd() - 0.5) * 2, top + (type === "apartment" ? 0.9 : 0.55), cz + (rnd() - 0.5) * 2);
        tank.material = type === "apartment" ? mats.wall : mats.tank; out.push(tank);
      }
      if ((type === "shop" || type === "office") && area > 60) for (let k = 0; k < 2; k++) {
        const u = B.MeshBuilder.CreateBox("OSM roof " + opts.id, { width: 1.6, height: 1.1, depth: 1.1 }, scene);
        u.position.set(cx + (rnd() - 0.5) * 6, top + 0.55, cz + (rnd() - 0.5) * 6); u.material = mats.unit; out.push(u);
      }
    }
    // Sidewalk (calçada) ring, kept clear of the carriageway.
    const ring = [], roadDist = opts.roadDist || (() => 99), ground = opts.groundY ?? y0;
    const off = pts.map(([x, z], i) => {
      const p0 = pts[(i + pts.length - 1) % pts.length], p1 = pts[(i + 1) % pts.length];
      let dx = (x - p0[0]) / (Math.hypot(x - p0[0], z - p0[1]) || 1) - (p1[0] - x) / (Math.hypot(p1[0] - x, p1[1] - z) || 1),
        dz = (z - p0[1]) / (Math.hypot(x - p0[0], z - p0[1]) || 1) - (p1[1] - z) / (Math.hypot(p1[0] - x, p1[1] - z) || 1);
      let bx = x - cx, bz = z - cz; const bl = Math.hypot(bx, bz) || 1; bx /= bl; bz /= bl;
      const room = clamp(roadDist(x, z) - 4.2, 0, 1.6), w = Math.min(room, 1.6);
      return [x + bx * w, z + bz * w];
    });
    for (let i = 0; i < pts.length; i++) {
      const j = (i + 1) % pts.length, a = pts[i], b = pts[j], c = off[j], d = off[i], y = ground + 0.07;
      ring.push({ p: [[a[0], y, a[1]], [b[0], y, b[1]], [c[0], y, c[1]]], uv: [[a[0] / 2, a[1] / 2], [b[0] / 2, b[1] / 2], [c[0] / 2, c[1] / 2]], n: [0, 1, 0] });
      ring.push({ p: [[a[0], y, a[1]], [c[0], y, c[1]], [d[0], y, d[1]]], uv: [[a[0] / 2, a[1] / 2], [c[0] / 2, c[1] / 2], [d[0] / 2, d[1] / 2]], n: [0, 1, 0] });
    }
    const sw = meshFrom(B, scene, "OSM building " + opts.id + " sidewalk", ring, mats.paver, [1, 1, 1]); if (sw) out.push(sw);
    // Plot wall (muro) with a gate for houses, on an oriented rectangle around the footprint.
    if (type === "house" && area < 300 && !opts.low) {
      let best = 0, ang = 0;
      for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L > best) { best = L; ang = Math.atan2(b[1] - a[1], b[0] - a[0]); } }
      const ca = Math.cos(ang), sa = Math.sin(ang);
      let minU = 1e9, maxU = -1e9, minV = 1e9, maxV = -1e9;
      for (const [x, z] of pts) { const u = (x - cx) * ca + (z - cz) * sa, v = -(x - cx) * sa + (z - cz) * ca; minU = Math.min(minU, u); maxU = Math.max(maxU, u); minV = Math.min(minV, v); maxV = Math.max(maxV, v); }
      const g = 2.2; minU -= g; maxU += g; minV -= g; maxV += g;
      const W = (u, v) => [cx + u * ca - v * sa, cz + u * sa + v * ca];
      const corners = [W(minU, minV), W(maxU, minV), W(maxU, maxV), W(minU, maxV)];
      let gateSide = 0, gd = 1e9;
      corners.forEach((a, i) => { const b = corners[(i + 1) % 4], d = roadDist((a[0] + b[0]) / 2, (a[1] + b[1]) / 2); if (d < gd) { gd = d; gateSide = i; } });
      const wallTris = [], gateTris = [], wh = 1.9;
      const panel = (list, a, b, h, n) => { const P = [[a[0], ground, a[1]], [b[0], ground, b[1]], [b[0], ground + h, b[1]], [a[0], ground + h, a[1]]]; const L = Math.hypot(b[0] - a[0], b[1] - a[1]); list.push({ p: [P[0], P[1], P[2]], uv: [[0, 0], [L, 0], [L, h]], n }, { p: [P[0], P[2], P[3]], uv: [[0, 0], [L, h], [0, h]], n }); };
      for (let i = 0; i < 4; i++) {
        const a = corners[i], b = corners[(i + 1) % 4], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
        let nx = (b[1] - a[1]) / L, nz = -(b[0] - a[0]) / L; if (nx * ((a[0] + b[0]) / 2 - cx) + nz * ((a[1] + b[1]) / 2 - cz) < 0) { nx = -nx; nz = -nz; }
        const steps = Math.max(1, Math.ceil(L / 2));
        for (let k = 0; k < steps; k++) {
          const t0 = k / steps, t1 = (k + 1) / steps, p0 = [a[0] + (b[0] - a[0]) * t0, a[1] + (b[1] - a[1]) * t0], p1 = [a[0] + (b[0] - a[0]) * t1, a[1] + (b[1] - a[1]) * t1];
          const mid = (t0 + t1) / 2;
          if (roadDist((p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2) < 4.8) continue;
          const isGate = i === gateSide && Math.abs(mid - 0.5) < 1.6 / L;
          for (const s of [1, -1]) panel(isGate ? gateTris : wallTris, p0, p1, isGate ? 1.8 : wh, [nx * s, 0, nz * s]);
        }
      }
      const wm = meshFrom(B, scene, "OSM building " + opts.id + " wall", wallTris, mats.wall, tint); if (wm) out.push(wm);
      const gm = meshFrom(B, scene, "OSM building " + opts.id + " gate", gateTris, mats.gate, [1, 1, 1]); if (gm) out.push(gm);
    }
    for (const m of out) { m.receiveShadows = true; m.isPickable = false; m.metadata = { ...(m.metadata || {}), rotaBuilding: type }; }
    return { meshes: out, type };
  }
  /* Merge per-chunk building meshes by material to keep draw calls low. */
  function mergeBuildings(B, meshes) {
    const keep = [], groups = new Map();
    for (const m of meshes) {
      if (!m.metadata?.rotaBuilding || !m.material || m.isDisposed()) { keep.push(m); continue; }
      if (!m.isVerticesDataPresent(B.VertexBuffer.ColorKind)) m.setVerticesData(B.VertexBuffer.ColorKind, new Float32Array(m.getTotalVertices() * 4).fill(1));
      if (!m.isVerticesDataPresent(B.VertexBuffer.UVKind)) m.setVerticesData(B.VertexBuffer.UVKind, new Float32Array(m.getTotalVertices() * 2));
      const k = m.material.uniqueId;
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(m);
    }
    for (const list of groups.values()) {
      if (list.length === 1) { keep.push(list[0]); continue; }
      for (const m of list) m.computeWorldMatrix(true);
      const mat = list[0].material, merged = B.Mesh.MergeMeshes(list, true, true, undefined, false, false);
      if (merged) { merged.name = "OSM building merged " + mat.name; merged.material = mat; merged.receiveShadows = true; merged.isPickable = false; merged.freezeWorldMatrix(); keep.push(merged); }
    }
    return keep;
  }

  /* ---------- Licensed GLB vehicles (CC-BY-4.0, see assets/vehicles/CREDITS.md) ---------- */
  const MODEL_SETS = { hatch: ["hatchback", "compact", "sedan", "wagon", "coupe"], van: ["minivan"], pickup: ["pickup", "suv", "offroad"], bus: ["bus"] };
  function pickModel(key, variant = 0, ai = false) {
    const set = MODEL_SETS[key];
    if (!set) return null;
    return ai ? set[Math.abs(variant | 0) % set.length] : set[0];
  }
  const modelCache = new WeakMap();
  function loadModel(B, scene, name, base) {
    let per = modelCache.get(scene);
    if (!per) modelCache.set(scene, (per = new Map()));
    if (!per.has(name)) per.set(name, B.SceneLoader.LoadAssetContainerAsync(base, name + ".glb", scene).catch((e) => { per.delete(name); throw e; }));
    return per.get(name);
  }
  /* Replaces the procedural body with the GLB while keeping suspension sway (parented to the shell)
   * and binding GLB wheels to the simulated steer/spin. Returns null when the vehicle keeps its own body. */
  async function attachModel(B, scene, car, key, opts = {}) {
    const name = pickModel(key, opts.variant, opts.ai);
    if (!name || !car || !car.root || !B.SceneLoader) return null;
    const container = await loadModel(B, scene, name, opts.base || "./assets/vehicles/");
    if (car.root.isDisposed() || car.kind === "ambulance" || car.kind === "police" || car.external || car.__glb) return null;
    const inst = container.instantiateModelsToScene((n) => n + " (" + name + ")", false);
    const group = new B.TransformNode("glb vehicle " + name, scene);
    for (const r of inst.rootNodes) r.parent = group;
    const meshes = group.getChildMeshes(false).filter((m) => m.getTotalVertices() > 0);
    const isWheel = (m) => /wheel|wheek/i.test(m.name) && name !== "bus";
    let mn = new B.Vector3(1e9, 1e9, 1e9), mx = new B.Vector3(-1e9, -1e9, -1e9);
    group.computeWorldMatrix(true);
    for (const m of meshes) {
      m.computeWorldMatrix(true); m.refreshBoundingInfo();
      const bb = m.getBoundingInfo().boundingBox;
      if (!isWheel(m) || name === "bus") { mn = B.Vector3.Minimize(mn, bb.minimumWorld); mx = B.Vector3.Maximize(mx, bb.maximumWorld); }
      else mn.y = Math.min(mn.y, bb.minimumWorld.y);
    }
    const dx = mx.x - mn.x, dz = mx.z - mn.z;
    if (!(dx > 0.1 && dz > 0.1)) { group.dispose(); return null; }
    const k = Math.min(car.v.l / dz, (car.v.w * 1.04) / dx);
    group.scaling.setAll(k);
    group.parent = car.shell || car.root;
    group.position.set(-((mn.x + mx.x) / 2) * k, -mn.y * k - (car.y || 0), -((mn.z + mx.z) / 2) * k);
    group.computeWorldMatrix(true);
    // Hide the procedural body and wheels; lamp materials stay alive for brake/indicator logic.
    for (const m of (car.shell || car.root).getChildMeshes(false)) if (!m.isDescendantOf(group)) m.setEnabled(false);
    for (const w of car.wheels || []) for (const m of w.spin.getChildMeshes(false)) m.setEnabled(false);
    // Bind GLB wheels to the simulated wheels by quadrant.
    const binds = [];
    for (const m of meshes.filter(isWheel)) {
      const c = m.getBoundingInfo().boundingBox.centerWorld.clone(), local = B.Vector3.TransformCoordinates(c, B.Matrix.Invert(car.root.getWorldMatrix()));
      const w = (car.wheels || []).reduce((best, q) => { const d = Math.sign(q.x) === Math.sign(local.x) && Math.sign(q.z) === Math.sign(local.z) ? Math.abs(q.z - local.z) : 99; return d < best.d ? { d, q } : best; }, { d: 98, q: null }).q;
      if (!w) continue;
      const steer = new B.TransformNode("glb wheel steer", scene), spin = new B.TransformNode("glb wheel spin", scene);
      steer.parent = group.parent; steer.position = B.Vector3.TransformCoordinates(c, B.Matrix.Invert(group.parent.getWorldMatrix()));
      spin.parent = steer; spin.rotationQuaternion = B.Quaternion.Identity();
      m.setParent(spin);
      binds.push({ steer, spin, w, rest: w.pivot.position.y });
    }
    for (const m of meshes) { m.receiveShadows = true; m.isPickable = false; if (opts.shadow && (!opts.ai || opts.castAI)) opts.shadow.addShadowCaster(m, false); }
    car.__glb = { name, group, binds, sync() {
      for (const b of binds) {
        if (b.steer.isDisposed()) continue;
        b.steer.rotation.y = b.w.pivot.rotation.y;
        b.steer.rotation.z = b.w.pivot.rotation.z;
        b.steer.position.y += ((b.w.pivot.position.y - b.rest) - (b.dy || 0));
        b.dy = b.w.pivot.position.y - b.rest;
        const q = b.w.spin.rotationQuaternion;
        if (q) b.spin.rotationQuaternion.copyFrom(q); else b.spin.rotationQuaternion = B.Quaternion.FromEulerAngles(b.w.spin.rotation.x, 0, 0);
      }
    } };
    return car.__glb;
  }

  /* Rounded hull: rounded-rectangle cross-section (corner R, tumblehome taper) extruded along Z with rounded plan corners (Rz).
   * A band [y0,y1] clamps the same section so stacked liveries share one continuous curved surface. */
  function hullGeometry(o) {
    const W = o.W, H = o.H, L = o.L, R = Math.min(o.R ?? 0.25, W / 2 - 0.01, H / 2 - 0.01), Rz = Math.min(o.Rz ?? 0.4, L / 2 - 0.01, W / 2 - 0.01);
    const y0 = clamp(o.y0 ?? 0, 0, H), y1 = clamp(o.y1 ?? H, y0 + 0.001, H), taper = o.taper || 0, seg = o.seg || 6, nz = o.nz || 16;
    const loop = [];
    const corner = (cx, cy, a0) => { for (let i = 0; i <= seg; i++) { const a = a0 + (i / seg) * Math.PI / 2; loop.push([cx + R * Math.cos(a), cy + R * Math.sin(a)]); } };
    corner(W / 2 - R, R, -Math.PI / 2); corner(W / 2 - R, H - R, 0); corner(-W / 2 + R, H - R, Math.PI / 2); corner(-W / 2 + R, R, Math.PI);
    const prof = loop.map(([x, y]) => { const yc = clamp(y, y0, y1); return [x * (1 - taper * smooth(0.45, 1, yc / H)), yc]; });
    const zs = [];
    for (let i = 0; i <= nz; i++) { const t = i / nz; zs.push(-L / 2 + Rz * (1 - Math.cos((t * Math.PI) / 2)) * (i <= nz / 2 ? 1 : 0)); }
    const stations = [];
    const capN = Math.max(3, Math.ceil(nz / 4));
    for (let i = 0; i <= capN; i++) stations.push(-L / 2 + Rz * (1 - Math.cos((i / capN) * Math.PI / 2)));
    for (let i = 1; i < nz - 2 * capN; i++) stations.push(-L / 2 + Rz + ((L - 2 * Rz) * i) / (nz - 2 * capN));
    for (let i = capN; i >= 0; i--) stations.push(L / 2 - Rz * (1 - Math.cos((i / capN) * Math.PI / 2)));
    const pos = [], idx = [], P = prof.length;
    for (const z of stations) {
      const d = Math.max(0, Math.abs(z) - (L / 2 - Rz)), hw = W / 2 - Rz + Math.sqrt(Math.max(0, Rz * Rz - d * d)), k = hw / (W / 2);
      const hk = o.heightAt ? o.heightAt(z) : 1;
      for (const [x, y] of prof) pos.push(x * k, y * hk, z);
    }
    const S = stations.length, lid = [];
    const flat = (j) => { const ya = prof[j][1], yb = prof[(j + 1) % P][1]; return ya === yb && (ya === y1 && y1 < H || ya === y0 && y0 > 0); };
    for (let i = 1; i < S; i++) for (let j = 0; j < P; j++) {
      const a = (i - 1) * P + j, b = (i - 1) * P + ((j + 1) % P), c = i * P + j, d = i * P + ((j + 1) % P);
      (flat(j) ? lid : idx).push(a, c, b, b, c, d);
    }
    for (const [st, flip] of [[0, false], [S - 1, true]]) {
      let cx = 0, cy = 0;
      for (let j = 0; j < P; j++) { cx += pos[(st * P + j) * 3]; cy += pos[(st * P + j) * 3 + 1]; }
      const c = pos.length / 3; pos.push(cx / P, cy / P, stations[st]);
      for (let j = 0; j < P; j++) { const a = st * P + j, b = st * P + ((j + 1) % P); if (flip) idx.push(c, a, b); else idx.push(c, b, a); }
    }
    return { pos, idx, lid };
  }
  function hullMesh(B, scene, name, o) {
    const g = hullGeometry(o), nrm = [];
    B.VertexData.ComputeNormals(g.pos, g.idx, nrm);
    // Ensure outward orientation (Babylon left-handed winding).
    let dot = 0; for (let i = 0; i < nrm.length; i += 3) dot += nrm[i] * g.pos[i] + nrm[i + 1] * (g.pos[i + 1] - (o.H || 1) / 2);
    if (dot < 0) { for (let i = 0; i < g.idx.length; i += 3) { const t = g.idx[i + 1]; g.idx[i + 1] = g.idx[i + 2]; g.idx[i + 2] = t; } for (let i = 0; i < nrm.length; i++) nrm[i] = -nrm[i]; }
    const vd = new B.VertexData(); vd.positions = g.pos; vd.indices = g.idx; vd.normals = nrm;
    const m = new B.Mesh(name, scene); vd.applyToMesh(m);
    if (g.lid.length && o.lidMat !== undefined) {
      const lv = new B.VertexData(), ln = []; lv.positions = g.pos; lv.indices = g.lid; B.VertexData.ComputeNormals(g.pos, g.lid, ln); lv.normals = ln;
      const l = new B.Mesh(name + " lid", scene); lv.applyToMesh(l); l.parent = m; l.material = o.lidMat; l.isPickable = false; m.__lid = l;
    }
    return m;
  }
  /* Rounded human figure built from joints (capsules between joints, so limbs always connect).
   * pose: drive | ride | stand. Local origin = hip centre on the seat/deck; +Z forward. */
  const POSES = {
    //        pelvis      neck            head            shoulderX  elbow            hand            knee            foot
    drive: { neck: [0, 0.6, -0.1], head: [0, 0.8, -0.08], elbow: [0.24, 0.32, 0.2], hand: [0.17, 0.46, 0.46], knee: [0.12, 0.12, 0.46], foot: [0.13, -0.3, 0.6] },
    ride:  { neck: [0, 0.58, 0.18], head: [0, 0.76, 0.27], elbow: [0.27, 0.3, 0.4], hand: [0.3, 0.33, 0.64], knee: [0.17, 0.08, 0.4], foot: [0.16, -0.38, 0.32] },
    bike:  { neck: [0, 0.56, 0.2], head: [0, 0.74, 0.3], elbow: [0.22, 0.34, 0.38], hand: [0.21, 0.26, 0.6], knee: [0.13, 0.12, 0.32], foot: [0.12, -0.42, 0.18] },
    walk:  { neck: [0, 0.62, 0.03], head: [0, 0.81, 0.05], elbow: [0.24, 0.32, -0.04], hand: [0.25, 0.06, 0.06], knee: [0.11, -0.42, 0.1], foot: [0.12, -0.84, -0.05] },
    stand: { neck: [0, 0.62, 0.06], head: [0, 0.81, 0.09], elbow: [0.23, 0.3, 0.2], hand: [0.22, 0.17, 0.37], knee: [0.11, -0.4, 0.06], foot: [0.12, -0.84, 0.02] },
  };
  function humanFigure(B, scene, parent, o = {}) {
    const root = new B.TransformNode("person", scene);
    root.parent = parent; root.position.set(o.x || 0, o.y || 0, o.z || 0);
    const k = o.scale || 1, env = o.env, P = POSES[o.pose] || POSES.drive;
    const M = (c, r = 0.75, m = 0.02) => env.mat("figure " + c, c, m, r);
    const jacket = M(o.jacket || "#2f3d4a"), pants = M(o.pants || "#25292e"), skin = M(o.skin || "#b98a63", 0.7), hair = M("#231a14", 0.85);
    const V = (a, sx = 1) => new B.Vector3(a[0] * sx * k, a[1] * k, a[2] * k);
    const parts = [];
    const limb = (n, a, b, r, mat) => {
      const d = b.subtract(a), len = d.length();
      const c = B.MeshBuilder.CreateCapsule("person " + n, { radius: r * k, height: len + 2 * r * k, tessellation: 10, subdivisions: 1, capSubdivisions: 3 }, scene);
      c.parent = root; c.position = a.add(b).scale(0.5); c.material = mat;
      const up = B.Vector3.Up(), dn = d.normalize(), axis = B.Vector3.Cross(up, dn), ang = Math.acos(clamp(B.Vector3.Dot(up, dn), -1, 1));
      if (axis.length() > 1e-5) c.rotationQuaternion = B.Quaternion.RotationAxis(axis.normalize(), ang);
      parts.push(c); return c;
    };
    const ball = (n, p, d, mat, sc) => { const m = B.MeshBuilder.CreateSphere("person " + n, { diameter: d * k, segments: 12 }, scene); m.parent = root; m.position = p; if (sc) m.scaling.set(...sc); m.material = mat; parts.push(m); return m; };
    const neck = V(P.neck), head = V(P.head), pelvis = V([0, 0.05, 0]);
    // torso: tapered (chest wider than waist) via two capsules
    {
      // Torso: flattened capsule (abdomen) + wider elliptical chest, so the silhouette tapers from shoulders to waist.
      const top = neck.add(new B.Vector3(0, -0.03 * k, 0)), d = top.subtract(pelvis), len = d.length(), dn = d.normalize();
      const t = limb("abdomen", pelvis, top.subtract(dn.scale(0.12 * k)), 0.14, jacket); t.scaling.set(1.2, 1, 0.82);
      const chest = ball("chest", pelvis.add(dn.scale(len * 0.66)), 0.36, jacket, [1.12, 0.95, 0.68]);
      const axis = B.Vector3.Cross(B.Vector3.Up(), dn), ang = Math.acos(clamp(B.Vector3.Dot(B.Vector3.Up(), dn), -1, 1));
      if (axis.length() > 1e-5) chest.rotationQuaternion = B.Quaternion.RotationAxis(axis.normalize(), ang);
      ball("collar", top.add(new B.Vector3(0, -0.02 * k, 0)), 0.2, jacket, [1.5, 0.45, 1.1]);
    }
    ball("hips", V([0, 0.02, 0]), 0.3, pants, [1.25, 0.7, 0.9]);
    for (const sx of [-1, 1]) {
      const sh = V([0.19, P.neck[1] - 0.07, P.neck[2] - 0.02], sx), hip = V([0.1, 0, 0.02], sx);
      ball("shoulder", sh, 0.15, jacket);
      limb("upper arm", sh, V(P.elbow, sx), 0.052, jacket);
      limb("forearm", V(P.elbow, sx), V(P.hand, sx), 0.045, jacket);
      ball("hand", V(P.hand, sx), 0.085, skin);
      limb("thigh", hip, V(P.knee, sx), 0.07, pants);
      limb("shin", V(P.knee, sx), V(P.foot, sx), 0.058, pants);
      ball("shoe", V(P.foot, sx).add(new B.Vector3(0, -0.02 * k, 0.05 * k)), 0.12, M("#141618", 0.6), [0.9, 0.6, 1.7]);
    }
    limb("neck", neck.add(new B.Vector3(0, -0.04 * k, 0)), head.add(new B.Vector3(0, -0.06 * k, 0)), 0.05, skin);
    ball("head", head, 0.22, skin, [0.92, 1.06, 1]);
    if (o.helmet) {
      ball("helmet", head.add(new B.Vector3(0, 0.025 * k, -0.01 * k)), 0.3, M(o.helmet, 0.3, 0.2), [1, 0.96, 1.1]);
      const v = ball("visor", head.add(new B.Vector3(0, 0.005 * k, 0.085 * k)), 0.24, M(o.visor || "#22303a", 0.12, 0.5), [0.95, 0.55, 0.6]);
      v.material.alpha = 1;
    } else ball("hair", head.add(new B.Vector3(0, 0.035 * k, -0.02 * k)), 0.235, hair, [0.98, 0.9, 1.02]);
    if (o.wheel) {
      const w = B.MeshBuilder.CreateTorus("person steering wheel", { diameter: 0.38 * k, thickness: 0.035 * k, tessellation: 20 }, scene);
      w.parent = root; w.position = V([0, P.hand[1] - 0.02, P.hand[2] - 0.02]); w.rotation.x = -1.1; w.material = M("#16181a", 0.5); parts.push(w);
    }
    for (const m of parts) m.isPickable = false;
    return { root, meshes: parts };
  }
  /* Seats a rounded driver in the procedural cars (hatch/van/pickup). Seat derived from the cabin layout in game.js:
   * local y(f) = f*h - 0.48h; Brazil drives on the right so the driver sits on the left (-X). */
  const SEATS = { hatch: [0.3, -0.075], van: [0.31, 0.13], pickup: [0.32, -0.005] };
  const JACKETS = ["#2f3d4a", "#6a2f2f", "#3d5a3a", "#d8d6cf", "#24272b", "#7a6a4a", "#40507a"];
  let seatN = 0;
  /* Cabin and running-gear detail for the procedural cars (model-procedural-3d-cars / vehicle-tape-drawing skills):
   * dashboard with cluster hood, seats front and rear, console, interior mirror; brake rotor on the spinning hub
   * and a caliper on the upright that does not spin. Batched per material. */
  const CABIN = { hatch: { dash: 0.12, front: -0.075, rear: -0.29, f: 0.3 }, van: { dash: 0.3, front: 0.13, rear: -0.1, f: 0.31 }, pickup: { dash: 0.17, front: -0.005, rear: null, f: 0.32 } };
  function carDetail(B, scene, car, key, env, low) {
    const c = CABIN[key];
    if (!c || !car.shell) return 0;
    const v = car.v, y = (f) => f * v.h - 0.48 * v.h, root = new B.TransformNode("cabin detail", scene);
    root.parent = car.shell;
    const dark = env.mat("cabin dark", "#24262a", 0, 0.7), fabric = env.mat("cabin fabric", "#3a3e45", 0, 0.95), trimM = env.mat("cabin trim", "#8f959a", 0.6, 0.35), screen = env.mat("cabin screen", "#0d1a24", 0.2, 0.2);
    const add = (m, mat) => { m.parent = root; m.material = mat; m.isPickable = false; return m; };
    const box = (w, h, l, x, yy, z, mat) => { const m = add(B.MeshBuilder.CreateBox("cabin part", { width: w, height: h, depth: l }, scene), mat); m.position.set(x, yy, z); return m; };
    const hull = (o, x, yy, z, mat, rx = 0) => { const m = add(hullMesh(B, scene, "cabin hull", o), mat); m.position.set(x, yy, z); m.rotation.x = rx; return m; };
    // dashboard with instrument hood and centre screen
    hull({ W: v.w * 0.84, H: 0.24, L: 0.5, R: 0.09, Rz: 0.14, taper: 0.1, nz: 8 }, 0, y(0.5), c.dash * v.l, dark);
    hull({ W: 0.44, H: 0.1, L: 0.2, R: 0.05, Rz: 0.06, nz: 6 }, -0.215 * v.w, y(0.5) + 0.22, c.dash * v.l - 0.1, dark);
    box(0.26, 0.15, 0.02, 0, y(0.5) + 0.2, c.dash * v.l - 0.26, screen).rotation.x = -0.35;
    box(0.06, 0.04, 0.16, 0, y(0.92), c.dash * v.l + 0.1, dark); // interior mirror
    box(0.16, 0.18, 0.62, 0, y(c.f) - 0.02, c.front * v.l + 0.15, dark); // console
    box(v.w * 0.84, 0.02, 0.04, 0, y(0.5) + 0.12, c.dash * v.l - 0.25, trimM); // trim strip
    // front seats: cushion + reclined backrest + headrest
    for (const sx of [-1, 1]) {
      const x = sx * 0.215 * v.w, z = c.front * v.l;
      hull({ W: 0.5, H: 0.14, L: 0.52, R: 0.06, Rz: 0.08, nz: 6 }, x, y(c.f) - 0.12, z + 0.08, fabric);
      hull({ W: 0.5, H: 0.66, L: 0.13, R: 0.06, Rz: 0.05, taper: 0.12, nz: 4 }, x, y(c.f) - 0.04, z - 0.2, fabric, -0.22);
      hull({ W: 0.26, H: 0.18, L: 0.1, R: 0.06, Rz: 0.04, nz: 4 }, x, y(c.f) + 0.62, z - 0.34, fabric, -0.22);
    }
    if (c.rear !== null) {
      const z = c.rear * v.l;
      hull({ W: v.w * 0.82, H: 0.14, L: 0.5, R: 0.06, Rz: 0.08, nz: 6 }, 0, y(c.f) - 0.1, z + 0.06, fabric);
      hull({ W: v.w * 0.82, H: 0.6, L: 0.13, R: 0.06, Rz: 0.05, nz: 4 }, 0, y(c.f) - 0.02, z - 0.22, fabric, -0.18);
    }
    let n = 0;
    if (!low && car.wheels) {
      const rotorM = env.mat("brake rotor", "#7b7f82", 0.8, 0.45), calM = env.mat("brake caliper", "#b3302a", 0.3, 0.45);
      for (const w of car.wheels) {
        if (!w.spin || !w.pivot) continue;
        const r = Math.max(0.2, w.rest + 0.48 * v.h), inward = -Math.sign(w.x || 1) * 0.06;
        const rot = B.MeshBuilder.CreateCylinder("brake rotor", { diameter: r * 1.2, height: 0.025, tessellation: 20 }, scene);
        rot.parent = w.spin; rot.rotation.z = Math.PI / 2; rot.position.x = inward; rot.material = rotorM; rot.isPickable = false;
        const cal = B.MeshBuilder.CreateBox("brake caliper", { width: 0.06, height: r * 0.42, depth: r * 0.32 }, scene);
        cal.parent = w.pivot; cal.position.set(inward, r * 0.36, -r * 0.32); cal.rotation.x = 0.7; cal.material = calM; cal.isPickable = false;
        n += 2;
      }
    }
    atOrigin(B, car.root, () => batchChildren(B, root, null));
    for (const m of root.getChildMeshes(false)) { m.isPickable = false; m.receiveShadows = true; }
    return n + 1;
  }
  function seatDriver(B, scene, car, key, env) {
    const seat = SEATS[key];
    if (!seat || !car.shell) return null;
    const v = car.v, n = seatN++;
    const f = humanFigure(B, scene, car.shell, { env, pose: "drive", wheel: true, x: -0.215 * v.w, y: seat[0] * v.h - 0.48 * v.h, z: seat[1] * v.l, jacket: JACKETS[n % JACKETS.length], skin: ["#b98a63", "#8a5a3c", "#e0b896", "#5e3b26"][n % 4], scale: key === "van" ? 1.02 : 0.97 });
    atOrigin(B, car.root, () => batchChildren(B, f.root, null));
    for (const m of f.root.getChildMeshes(false)) { m.isPickable = false; m.receiveShadows = true; }
    return f.root;
  }
  /* ---------- Detailed procedural fleet (original generic designs inspired by reference photos; no brands) ----------
   * Part: [shape, w, h, l, x, y, z, color, tag, extra]. y from the ground, +Z forward, +X right (door side in Brazil).
   * shapes: box, glass, chrome, cyl (axis Z), wheel (axis X), sphere, lamp (tag: head|brake|turnL|turnR|flash|glow), text. */
  const H_ = (W, H, L, x, y, z, color, o = {}, tag = "") => ["hull", W, H, L, x, y, z, color, tag, o];
  const PERSON = (x, y, z, jacket, pose = "drive", o = {}) => ["person", o.scale || 1, 0, 0, x, y, z, jacket, pose, o];
  function wells(list, W, wheels, r) { for (const [x, z] of wheels) list.push(["disc", r * 1.18, 0, 0, Math.sign(x) * (W / 2 + 0.012), r, z, "#0b0d0e", "", { face: x > 0 ? "+x" : "-x" }]); }
  function busParts() {
    const P = [], W = 2.55, L = 11.7, hz = L / 2, Y = "#f2c318", V = "#6b2f8f", base = { R: 0.3, Rz: 0.5, taper: 0.05, nz: 22 }, y0 = 0.32, H = 2.85;
    P.push(H_(W, H, L, 0, y0, 0, Y, { ...base, y0: 0, y1: 0.46 }));
    P.push(H_(W, H, L, 0, y0, 0, V, { ...base, y0: 0.46, y1: 1.06 }));
    P.push(H_(W + 0.012, H, L + 0.012, 0, y0, 0, "#1b262e", { ...base, y0: 1.06, y1: 2.32 }, "glass"));
    P.push(H_(W, H, L, 0, y0, 0, Y, { ...base, y0: 2.32, y1: H }));
    P.push(H_(1.75, 0.34, 2.7, 0, y0 + H - 0.06, 0.8, "#dcd9cf", { R: 0.14, Rz: 0.3 }));                  // roof A/C pod
    for (let z = -hz + 1.25; z < hz - 1.8; z += 1.5) for (const sx of [-1, 1]) P.push(["box", 0.02, 1.2, 0.08, sx * (W / 2 - 0.02), y0 + 1.69, z, Y]);
    P.push(["box", W - 0.5, 0.32, 0.04, 0, y0 + 2.58, hz + 0.01, "#101214"]);
    P.push(["text", W - 0.7, 0.22, 0, 0, y0 + 2.58, hz + 0.035, "#ffb21c", "", { face: "+z", text: "000  ROTA BR", fg: "#ffb21c", bg: "#101214" }]);
    P.push(H_(W + 0.03, 0.38, 0.3, 0, 0.3, hz - 0.1, "#1b1e21", { R: 0.12, Rz: 0.14 }));
    P.push(H_(W + 0.03, 0.38, 0.3, 0, 0.3, -hz + 0.1, "#1b1e21", { R: 0.12, Rz: 0.14 }));
    for (const sx of [-1, 1]) {
      P.push(["lamp", 0.34, 0.15, 0.05, sx * 0.88, 0.92, hz + 0.01, "#fff1cf", "head"]);
      P.push(["lamp", 0.13, 0.1, 0.05, sx * 1.1, 0.92, hz, "#ffad23", sx < 0 ? "turnL" : "turnR"]);
      P.push(["box", 0.05, 0.05, 0.55, sx * 1.3, y0 + 2.25, hz - 0.15, "#15181b"]);
      P.push(H_(0.1, 0.42, 0.22, sx * 1.45, y0 + 1.75, hz + 0.12, "#15181b", { R: 0.04, Rz: 0.08 }));
      P.push(["lamp", 0.2, 0.34, 0.05, sx * 1.02, 1.05, -hz - 0.005, "#ff2821", "brake"]);
      P.push(["lamp", 0.2, 0.12, 0.05, sx * 1.02, 1.32, -hz - 0.005, "#ffad23", sx < 0 ? "turnL" : "turnR"]);
      P.push(["text", 2.3, 0.38, 0, sx * (W / 2 + 0.01), y0 + 0.76, -3.9, "#ffffff", "", { face: sx > 0 ? "+x" : "-x", text: "ROTA BR  2072", fg: "#ffffff", bg: V }]);
    }
    P.push(["text", 1.2, 0.28, 0, 0, y0 + 2.6, -hz - 0.01, "#101214", "", { face: "-z", text: "000", fg: "#101214", bg: Y }]);
    for (const z of [hz - 1.1, 0.25]) {
      P.push(["glass", 0.03, 2.3, 1.12, W / 2 + 0.004, y0 + 1.25, z, "#18222a"]);
      P.push(["box", 0.035, 2.34, 0.05, W / 2 + 0.008, y0 + 1.25, z, "#2b2f32"]);
    }
    const ax = [[W / 2 - 0.2, hz - 2.3], [-(W / 2 - 0.2), hz - 2.3], [W / 2 - 0.2, -hz + 3.2], [-(W / 2 - 0.2), -hz + 3.2]];
    for (const [x, z] of ax) P.push(["wheel", 1.0, 0.3, 1.0, x, 0.5, z, "#16191b"]);
    wells(P, W, ax, 0.5);
    P.push(PERSON(-0.72, y0 + 0.95, hz - 1.35, "#2f4f6f", "drive"));
    for (const [x, z, c] of [[0.7, 2.6, "#7a3b3b"], [-0.7, 1.1, "#3b5a3b"], [0.7, -1.2, "#5a4a7a"], [-0.7, -3.0, "#8a6a3a"]]) P.push(PERSON(x, y0 + 0.95, z, c, "drive", { scale: 0.98 }));
    return P;
  }
  function policeParts() {
    const P = [], W = 1.95, L = 4.95, hz = L / 2, B1 = "#2b6fc7", WH = "#f3f4f2", K = "#15181b", low = { R: 0.2, Rz: 0.42, taper: 0.08, nz: 14 };
    P.push(H_(W, 0.74, L - 0.15, 0, 0.36, 0, WH, { ...low, y0: 0, y1: 0.4 }));
    P.push(H_(W, 0.74, L - 0.15, 0, 0.36, 0, "#9aa3ab", { ...low, y0: 0.4, y1: 0.46 }));
    P.push(H_(W, 0.74, L - 0.15, 0, 0.36, 0, B1, { ...low, y0: 0.46, y1: 0.74 }));
    P.push(H_(W - 0.1, 0.6, 2.95, 0, 1.06, -0.4, "#1a2630", { R: 0.16, Rz: 0.28, taper: 0.2, nz: 12 }, "glass"));
    P.push(H_(W - 0.2, 0.09, 2.8, 0, 1.63, -0.42, B1, { R: 0.04, Rz: 0.24 }));
    for (const z of [hz - 0.05, -hz + 0.05]) P.push(H_(W + 0.02, 0.3, 0.26, 0, 0.36, z, K, { R: 0.1, Rz: 0.12 }));
    P.push(H_(1.05, 0.26, 0.06, 0, 0.82, hz - 0.03, "#262b30", { R: 0.05, Rz: 0.02 }));
    P.push(["box", 1.35, 0.1, 0.1, 0, 0.6, hz + 0.12, "#0f1112"]);
    for (const sx of [-1, 1]) {
      P.push(["lamp", 0.3, 0.12, 0.05, sx * 0.7, 0.96, hz - 0.03, "#fff1cf", "head"]);
      P.push(["lamp", 0.14, 0.28, 0.05, sx * 0.84, 0.95, -hz + 0.03, "#ff2821", "brake"]);
      P.push(H_(0.08, 0.13, 0.2, sx * 1.03, 1.18, 0.9, K, { R: 0.03, Rz: 0.06 }));
      P.push(["text", 0.95, 0.22, 0, sx * (W / 2 + 0.006), 0.6, -0.3, K, "", { face: sx > 0 ? "+x" : "-x", text: "POLÍCIA", fg: "#15181a", bg: WH }]);
      P.push(["text", 0.4, 0.17, 0, sx * (W / 2 - 0.01), 1.0, -1.95, WH, "", { face: sx > 0 ? "+x" : "-x", text: "190", fg: "#ffffff", bg: B1 }]);
    }
    P.push(H_(1.25, 0.08, 0.32, 0, 1.72, 0.2, K, { R: 0.03, Rz: 0.1 }));
    P.push(["lamp", 0.55, 0.12, 0.26, -0.31, 1.84, 0.2, "#ff3b30", "flash"]);
    P.push(["lamp", 0.55, 0.12, 0.26, 0.31, 1.84, 0.2, "#2f7bff", "flash"]);
    const ax = [[0.84, 1.55], [-0.84, 1.55], [0.84, -1.55], [-0.84, -1.55]];
    for (const [x, z] of ax) P.push(["wheel", 0.78, 0.27, 0.78, x, 0.39, z, "#191c1f"]);
    wells(P, W, ax, 0.39);
    P.push(PERSON(-0.42, 0.72, -0.15, "#26425f", "drive")); P.push(PERSON(0.42, 0.72, -0.15, "#26425f", "drive"));
    return P;
  }
  function ambulanceParts() {
    const P = [], W = 2.05, L = 5.6, hz = L / 2, WH = "#f5f4ee", R = "#d23a33";
    P.push(H_(W, 0.72, L - 0.1, 0, 0.34, 0, WH, { R: 0.18, Rz: 0.4, y0: 0, y1: 0.42 }));
    P.push(H_(W + 0.01, 0.72, L - 0.09, 0, 0.34, 0, R, { R: 0.18, Rz: 0.4, y0: 0.42, y1: 0.6 }));
    P.push(H_(W, 0.72, L - 0.1, 0, 0.34, 0, WH, { R: 0.18, Rz: 0.4, y0: 0.6, y1: 0.72 }));
    P.push(H_(W, 1.62, 3.85, 0, 1.0, -0.82, WH, { R: 0.12, Rz: 0.16 }));
    const cab = { R: 0.2, Rz: 0.4, taper: 0.14, nz: 10 };
    P.push(H_(W - 0.06, 0.95, 1.7, 0, 0.98, hz - 1.0, WH, { ...cab, y0: 0, y1: 0.28 }));
    P.push(H_(W - 0.05, 0.95, 1.71, 0, 0.98, hz - 1.0, "#1a2630", { ...cab, y0: 0.28, y1: 0.8 }, "glass"));
    P.push(H_(W - 0.06, 0.95, 1.7, 0, 0.98, hz - 1.0, WH, { ...cab, y0: 0.8, y1: 0.95 }));
    for (const sx of [-1, 1]) {
      P.push(["text", 2.2, 0.36, 0, sx * (W / 2 + 0.01), 1.95, -0.8, R, "", { face: sx > 0 ? "+x" : "-x", text: "AMBULÂNCIA", fg: R, bg: WH }]);
      P.push(["lamp", 0.28, 0.12, 0.05, sx * 0.72, 0.95, hz - 0.01, "#fff1cf", "head"]);
      P.push(["lamp", 0.16, 0.32, 0.05, sx * 0.86, 1.15, -hz + 0.02, "#ff2821", "brake"]);
    }
    P.push(["box", 0.16, 0.66, 0.04, 0, 1.95, -hz + 0.02, R]); P.push(["box", 0.66, 0.16, 0.04, 0, 1.95, -hz + 0.01, R]);
    P.push(["lamp", 1.3, 0.14, 0.3, 0, 2.68, -0.1, "#ff3b30", "flash"]);
    P.push(["lamp", 1.0, 0.12, 0.24, 0, 1.92, hz - 0.85, "#ff3b30", "flash"]);
    const ax = [[0.86, 1.75], [-0.86, 1.75], [0.86, -1.75], [-0.86, -1.75]];
    for (const [x, z] of ax) P.push(["wheel", 0.74, 0.25, 0.74, x, 0.37, z, "#191c1f"]);
    wells(P, W, ax, 0.37);
    P.push(PERSON(-0.45, 0.72, hz - 1.15, "#d9dcd6", "drive"));
    return P;
  }
  function tankerParts(W, L) {
    const P = [], hz = L / 2, WH = "#f2f3f1", K = "#17191b", cabL = 2.25, cabZ = hz - cabL / 2;
    P.push(["box", 0.9, 0.28, L - 0.6, 0, 0.95, -0.2, "#26292c"]);
    P.push(H_(W, 1.35, cabL, 0, 0.75, cabZ, WH, { R: 0.12, Rz: 0.26, nz: 10 }));
    P.push(H_(W - 0.02, 1.15, cabL - 0.12, 0, 2.05, cabZ - 0.04, WH, { R: 0.26, Rz: 0.3, taper: 0.08, nz: 10, y0: 0, y1: 0.12 }));
    P.push(H_(W - 0.0, 1.15, cabL - 0.1, 0, 2.05, cabZ - 0.04, "#1c2730", { R: 0.26, Rz: 0.3, taper: 0.08, nz: 10, y0: 0.12, y1: 0.86 }, "glass"));
    P.push(H_(W - 0.02, 1.15, cabL - 0.12, 0, 2.05, cabZ - 0.04, WH, { R: 0.26, Rz: 0.3, taper: 0.08, nz: 10, y0: 0.86, y1: 1.15 }));
    P.push(H_(W - 0.2, 0.4, cabL - 0.5, 0, 3.15, cabZ - 0.2, WH, { R: 0.18, Rz: 0.3 }));
    P.push(H_(W - 0.1, 0.12, 0.24, 0, 2.95, hz + 0.02, K, { R: 0.05, Rz: 0.1 }));
    P.push(H_(1.4, 0.55, 0.05, 0, 1.35, hz + 0.005, K, { R: 0.06, Rz: 0.02 }));
    P.push(H_(W + 0.04, 0.4, 0.3, 0, 0.72, hz, "#d9dbd8", { R: 0.12, Rz: 0.12 }));
    for (const sx of [-1, 1]) {
      P.push(["lamp", 0.34, 0.15, 0.05, sx * 0.86, 1.15, hz + 0.02, "#fff1cf", "head"]);
      P.push(["lamp", 0.13, 0.11, 0.05, sx * 1.1, 1.15, hz + 0.02, "#ffad23", sx < 0 ? "turnL" : "turnR"]);
      P.push(H_(0.08, 0.5, 0.2, sx * (W / 2 + 0.22), 2.55, hz - 0.2, K, { R: 0.03, Rz: 0.06 }));
      P.push(["cyl", 0.55, 0, 1.1, sx * (W / 2 - 0.32), 1.0, cabZ - 1.9, "#c9ccce", "steel"]);
      P.push(["lamp", 0.2, 0.13, 0.05, sx * 1.0, 1.0, -hz - 0.02, "#ff2821", "brake"]);
      P.push(["box", 0.5, 0.45, 0.04, sx * 1.0, 0.55, -hz + 0.6, K]);
    }
    const tankL = L - cabL - 0.6, tz = -hz + tankL / 2 + 0.25;
    P.push(["cyl", 2.25, 0, tankL, 0, 2.35, tz, "#d6dadd", "steel"]);
    for (const zz of [tz - tankL / 2 + 0.05, tz + tankL / 2 - 0.05]) P.push(["sphere", 2.25, 2.25, 0.5, 0, 2.35, zz, "#d6dadd", "steel"]);
    for (let k = 0; k <= 4; k++) P.push(["cyl", 2.3, 0, 0.08, 0, 2.35, tz - tankL / 2 + (k * tankL) / 4, "#aeb3b6", "steel"]);
    P.push(["box", 0.6, 0.06, tankL - 0.4, 0, 3.5, tz, "#9ea4a8"]);
    for (const sx of [-1, 1]) P.push(["box", 0.04, 0.04, tankL - 0.4, sx * 0.32, 3.78, tz, "#c2c6c9"]);
    P.push(["box", 0.4, 1.4, 0.06, 0.5, 2.3, -hz - 0.02, "#9ea4a8"]);
    P.push(PERSON(-0.62, 1.95, hz - 1.05, "#3b4a58", "drive"));
    return P;
  }
  function deliveryMotoParts(withRider) {
    const P = [], WH = "#eef0ee", K = "#17191b";
    P.push(H_(0.22, 0.36, 0.55, 0, 0.32, 0.0, "#5a5f62", { R: 0.06, Rz: 0.1 }));
    P.push(["cyl", 0.08, 0, 0.8, 0.15, 0.38, -0.45, "#c9ccce", "steel"]);
    P.push(H_(0.32, 0.26, 0.55, 0, 0.82, 0.22, WH, { R: 0.12, Rz: 0.2, taper: 0.3 }));
    P.push(H_(0.26, 0.1, 0.62, 0, 0.86, -0.28, K, { R: 0.04, Rz: 0.12 }));
    P.push(H_(0.22, 0.16, 0.55, 0, 0.7, -0.55, WH, { R: 0.06, Rz: 0.12, taper: 0.3 }));
    P.push(["box", 0.05, 0.62, 0.05, 0, 0.78, 0.66, "#b9bdc0"]);
    P.push(["box", 0.66, 0.035, 0.04, 0, 1.12, 0.6, K]);
    P.push(H_(0.17, 0.06, 0.42, 0, 0.6, 0.78, WH, { R: 0.03, Rz: 0.12 }));
    for (const sx of [-1, 1]) P.push(["box", 0.025, 0.22, 0.025, sx * 0.28, 1.26, 0.6, K]);
    P.push(["sphere", 0.2, 0.2, 0.12, 0, 1.02, 0.8, "#fff1cf", "head"]);
    P.push(["lamp", 0.14, 0.07, 0.04, 0, 0.86, -0.85, "#ff2821", "brake"]);
    P.push(H_(0.56, 0.48, 0.52, 0, 1.05, -0.62, WH, { R: 0.07, Rz: 0.07 }));
    for (const sx of [-1, 1]) for (let k = 0; k < 4; k++) P.push(["box", 0.005, 0.07, 0.12, sx * 0.285, 1.3, -0.8 + k * 0.125, k % 2 ? "#ffffff" : "#d23a33"]);
    if (withRider) P.push(PERSON(0, 0.95, -0.12, "#1d2125", "ride", { helmet: "#e7e9ea", pants: "#d9dbd8" }));
    return P;
  }
  function riderParts() { return []; }
  function scooterParts() {
    return [
      ["wheel", 0.3, 0.1, 0.3, 0, 0.15, -0.45, "#202326"], ["wheel", 0.3, 0.1, 0.3, 0, 0.15, 0.48, "#202326"],
      H_(0.24, 0.1, 0.98, 0, 0.19, 0, "#1d2023", { R: 0.04, Rz: 0.1 }),
      ["lamp", 0.02, 0.035, 0.62, 0.125, 0.24, 0, "#2f7bff", "glow"], ["lamp", 0.02, 0.035, 0.62, -0.125, 0.24, 0, "#2f7bff", "glow"],
      ["cyl", 0.05, 0, 1.0, 0, 0.74, 0.43, "#202326", "", { axis: "y", tilt: -0.12 }], H_(0.56, 0.04, 0.04, 0, 1.22, 0.37, "#202326", { R: 0.018, Rz: 0.018 }),
      ["sphere", 0.08, 0.08, 0.06, -0.06, 0.45, 0.5, "#ffefd0", "glow"], ["sphere", 0.08, 0.08, 0.06, 0.06, 0.45, 0.5, "#ffefd0", "glow"],
      ["lamp", 0.08, 0.04, 0.03, 0, 0.32, -0.5, "#ff2821", "glow"],
      PERSON(0, 1.06, 0.0, "#1b1d20", "stand", { pants: "#a48d6b", helmet: "#4b5054", visor: "#ff8a3d" }),
    ];
  }
  /* Urban bicycle (aluminium frame, drop of the top tube, rack) with a helmeted cyclist on the pedals. */
  function bicycleParts() {
    const F = "#2f7bd0", K = "#16181a", S = "#c9ccce", T = (r, a, b, c = F) => ["tube", r, 0, 0, 0, 0, 0, c, "", { a, b }];
    const rear = [0, 0.34, -0.52], front = [0, 0.34, 0.55], bb = [0, 0.3, -0.02], seat = [0, 0.86, -0.22], head = [0, 0.86, 0.42];
    const P = [
      ["wheel", 0.68, 0.035, 0.68, 0, 0.34, -0.52, K, "", { spoked: true }], ["wheel", 0.68, 0.035, 0.68, 0, 0.34, 0.55, K, "", { spoked: true }],
      T(0.04, bb, seat), T(0.038, seat, head), T(0.042, bb, head), T(0.026, bb, rear), T(0.024, seat, rear),
      T(0.03, head, front, S), T(0.03, [0, 0.86, 0.42], [0, 1.0, 0.4], S),
      ["box", 0.56, 0.03, 0.04, 0, 1.0, 0.38, K], ["box", 0.12, 0.05, 0.24, 0, 0.9, -0.24, K],
      ["cyl", 0.17, 0, 0.012, 0.06, 0.3, -0.02, S, "", { axis: "x" }],
      ["box", 0.04, 0.03, 0.16, 0.1, 0.18, 0.02, K], ["box", 0.04, 0.03, 0.16, -0.1, 0.42, -0.06, K],
      ["box", 0.26, 0.02, 0.32, 0, 0.66, -0.58, S],
      ["lamp", 0.07, 0.05, 0.04, 0, 0.92, 0.5, "#fff3d0", "glow"], ["lamp", 0.06, 0.04, 0.03, 0, 0.62, -0.75, "#ff2821", "glow"],
      PERSON(0, 0.92, -0.2, "#e0662a", "bike", { pants: "#2b2f36", helmet: "#f2f3f1", visor: "#2a3640" }),
    ];
    return P;
  }
  function pedestrianParts() {
    const J = ["#7a3b3b", "#2f5f8a", "#3d5a3a", "#d8c9a6", "#5b4a7a", "#c0702a"], k = (pedestrianParts.n = (pedestrianParts.n || 0) + 1);
    return [PERSON(0, 0.95, 0, J[k % J.length], "walk", { pants: ["#25292e", "#3b4f6b", "#6b5a46"][k % 3], skin: ["#b98a63", "#8a5a3c", "#e0b896", "#5e3b26"][k % 4] })];
  }
  /* Bus shelter laid along the kerb: local +Z = road direction, -X = towards the carriageway. Long side parallel to the
   * road, glass back wall on the property side, bench facing the road, end panel with route map, pole with bus sign. */
  function busStopParts() {
    const G = "#a9b8bd", K = "#3c4246", L = 4.2, D = 1.6, H = 2.45, P = [];
    P.push(H_(D + 0.25, 0.12, L + 0.3, 0.08, H, 0, "#2f6f8f", { R: 0.05, Rz: 0.12 }));
    for (const z of [-L / 2 + 0.1, L / 2 - 0.1]) { P.push(["box", 0.08, H, 0.08, D / 2, H / 2, z, K]); P.push(["box", 0.08, H, 0.08, -D / 2 + 0.1, H / 2, z, K]); }
    P.push(["glass", 0.03, 1.9, L - 0.3, D / 2 + 0.02, 1.25, 0, G]);
    P.push(["box", 0.05, 0.08, L - 0.2, D / 2, 0.3, 0, K]);
    P.push(["glass", D - 0.3, 1.9, 0.03, 0.15, 1.25, L / 2 - 0.1, G]);
    P.push(["text", D - 0.4, 0.9, 0, 0.15, 1.35, -L / 2 + 0.11, "#ffffff", "", { face: "+z", text: "LINHAS 001 · 015 · 202", fg: "#1c2a33", bg: "#f4f1e6" }]);
    P.push(["box", D - 0.3, 1.9, 0.03, 0.15, 1.25, -L / 2 + 0.1, "#2f6f8f"]);
    P.push(["box", 0.42, 0.06, L * 0.6, D / 2 - 0.3, 0.48, 0, "#8a6a4a"]);
    P.push(["box", 0.06, 0.42, L * 0.6, D / 2 - 0.1, 0.72, 0, "#8a6a4a"]);
    for (const z of [-L * 0.25, L * 0.25]) P.push(["box", 0.06, 0.45, 0.06, D / 2 - 0.3, 0.23, z, K]);
    P.push(["cyl", 0.08, 0, 2.9, -D / 2 - 0.35, 1.45, L / 2 + 0.6, "#9aa1a6", "", { axis: "y" }]);
    P.push(["text", 0.62, 0.22, 0, -D / 2 - 0.35, 2.75, L / 2 + 0.6, "#ffffff", "", { face: "-x", text: "ÔNIBUS", fg: "#ffffff", bg: "#1f5fae" }]);
    P.push(["text", 0.62, 0.22, 0, -D / 2 - 0.33, 2.75, L / 2 + 0.6, "#ffffff", "", { face: "+x", text: "ÔNIBUS", fg: "#ffffff", bg: "#1f5fae" }]);
    P.push(["box", D + 1.4, 0.14, L + 2, -0.2, 0.07, 0, "#b8b4aa"]);
    return P;
  }
  const DETAIL = { busstop: busStopParts, bus: busParts, police: policeParts, ambulance: ambulanceParts, scooter: scooterParts, cyclist: bicycleParts, pedestrian: pedestrianParts };
  function textTexture(B, scene, spec) {
    const t = new B.DynamicTexture("decal " + spec.text, { width: 512, height: 128 }, scene, true);
    const c = t.getContext();
    c.fillStyle = spec.bg || "#ffffff"; c.fillRect(0, 0, 512, 128);
    c.fillStyle = spec.fg || "#000"; c.font = "bold 78px Arial, Helvetica, sans-serif"; c.textAlign = "center"; c.textBaseline = "middle";
    c.fillText(spec.text, 256, 68, 490);
    t.update(true);
    return t;
  }
  /* Builds parts under `parent`. env: {mat(name,color,metal,rough), lamp(name,color,glow), lamps:{head,brake,turnL,turnR}} */
  function buildParts(B, scene, list, parent, env, name) {
    const out = { meshes: [], flash: [] }, cache = {};
    const matFor = (shape, color, tag) => {
      if (shape === "lamp") {
        if (env.lamps && env.lamps[tag]) return env.lamps[tag];
        const k = "lamp" + color + tag;
        if (!cache[k]) { cache[k] = env.lamp(name + " " + tag + color, color, tag === "glow" ? 0.9 : 0.2); if (tag === "flash") out.flash.push(cache[k]); }
        return cache[k];
      }
      const k = shape + color + (tag || "");
      if (!cache[k] && (shape === "glass" || tag === "glass")) { cache[k] = env.mat("detail glass " + color, color, 0.4, 0.06); cache[k].alpha = 0.62; cache[k].backFaceCulling = true; }
      if (!cache[k]) cache[k] = shape === "glass" ? env.mat("detail glass " + color, color, 0.35, 0.1) : shape === "chrome" || tag === "steel" ? env.mat("detail metal " + color, color, 0.95, tag === "steel" ? 0.18 : 0.12) : env.mat("detail " + color, color, 0.05, 0.55);
      return cache[k];
    };
    for (const [shape, w, h, l, x, y, z, color, tag, extra] of list) {
      let m;
      if (shape === "person") {
        const f = humanFigure(B, scene, parent, { x, y, z, scale: w, pose: tag || "drive", jacket: color, pants: extra?.pants, skin: extra?.skin, helmet: extra?.helmet, visor: extra?.visor, env });
        out.meshes.push(...f.meshes);
        continue;
      }
      if (shape === "tube") {
        const a = new B.Vector3(...extra.a), b2 = new B.Vector3(...extra.b), d = b2.subtract(a), len = d.length();
        m = B.MeshBuilder.CreateCylinder(name + " tube", { diameter: w, height: len, tessellation: 10 }, scene);
        m.position = a.add(b2).scale(0.5); const dn = d.normalize(), ax = B.Vector3.Cross(B.Vector3.Up(), dn), an = Math.acos(clamp(B.Vector3.Dot(B.Vector3.Up(), dn), -1, 1));
        if (ax.length() > 1e-5) m.rotationQuaternion = B.Quaternion.RotationAxis(ax.normalize(), an);
        m.parent = parent; m.material = matFor(shape, color, tag); m.isPickable = false; out.meshes.push(m); continue;
      }
      if (shape === "hull") {
        m = hullMesh(B, scene, name + " body", { W: w, H: h, L: l, ...(extra || {}), lidMat: matFor("box", extra?.lid || "#24272a") });
        if (m.__lid) out.meshes.push(m.__lid);
      } else if (shape === "disc") {
        m = B.MeshBuilder.CreateDisc(name + " well", { radius: w, tessellation: 24 }, scene);
        m.rotation.y = extra?.face === "+x" ? -Math.PI / 2 : Math.PI / 2;
      } else if (shape === "wheel" && extra?.spoked) {
        // Spoked bicycle wheel: torus tyre, thin rim, hub and 12 spokes.
        m = B.MeshBuilder.CreateTorus(name + " tyre", { diameter: w - 0.045, thickness: 0.045, tessellation: 28 }, scene);
        m.rotation.z = Math.PI / 2;
        const chrome = matFor("chrome", "#aeb3b6");
        const rim = B.MeshBuilder.CreateTorus(name + " rim", { diameter: w - 0.11, thickness: 0.018, tessellation: 24 }, scene);
        rim.rotation.z = Math.PI / 2; rim.parent = parent; rim.position.set(x, y, z); rim.material = chrome; out.meshes.push(rim);
        const hub = B.MeshBuilder.CreateCylinder(name + " hub", { diameter: 0.05, height: 0.09, tessellation: 10 }, scene);
        hub.rotation.z = Math.PI / 2; hub.parent = parent; hub.position.set(x, y, z); hub.material = chrome; out.meshes.push(hub);
        for (let k = 0; k < 12; k++) {
          const a = (k / 12) * Math.PI * 2, sp = B.MeshBuilder.CreateCylinder(name + " spoke", { diameter: 0.005, height: (w - 0.12) / 2, tessellation: 4 }, scene);
          sp.parent = parent; sp.position.set(x + (k % 2 ? 0.015 : -0.015), y + Math.cos(a) * (w - 0.12) / 4, z + Math.sin(a) * (w - 0.12) / 4); sp.rotation.x = a; sp.material = chrome; out.meshes.push(sp);
        }
      } else if (shape === "wheel") {
        m = B.MeshBuilder.CreateCylinder(name + " tyre", { diameter: w, height: h, tessellation: 20 }, scene);
        m.rotation.z = Math.PI / 2;
        const rim = B.MeshBuilder.CreateCylinder(name + " rim", { diameter: w * 0.58, height: h * 1.04, tessellation: 16 }, scene);
        rim.rotation.z = Math.PI / 2; rim.parent = parent; rim.position.set(x, y, z); rim.material = matFor("chrome", "#aeb3b6");
        out.meshes.push(rim);
      } else if (shape === "cyl") {
        m = B.MeshBuilder.CreateCylinder(name + " tank", { diameter: w, height: l, tessellation: 28 }, scene);
        if (extra?.axis === "y") m.rotation.x = extra.tilt || 0; else if (extra?.axis === "x") m.rotation.z = Math.PI / 2; else m.rotation.x = Math.PI / 2;
      } else if (shape === "sphere") {
        m = B.MeshBuilder.CreateSphere(name, { diameter: 1, segments: 10 }, scene);
        m.scaling.set(w, h, l);
      } else if (shape === "text") {
        m = B.MeshBuilder.CreatePlane(name + " decal", { width: w, height: h }, scene);
        const f = extra?.face || "+x";
        m.rotation.y = f === "+x" ? -Math.PI / 2 : f === "-x" ? Math.PI / 2 : f === "-z" ? 0 : Math.PI;
        const dm = env.mat("decal " + extra.text + extra.bg, "#ffffff", 0, 0.6);
        if (!dm.albedoTexture) { dm.albedoTexture = textTexture(B, scene, extra); dm.emissiveColor = new B.Color3(0.08, 0.08, 0.08); }
        if (extra.fg && /ffb21c/i.test(extra.fg)) { dm.emissiveTexture = dm.albedoTexture; dm.emissiveColor = new B.Color3(1, 0.8, 0.5); }
        m.material = dm;
      } else m = B.MeshBuilder.CreateBox(name, { width: w, height: h, depth: l }, scene);
      m.parent = parent;
      m.position.set(x, y, z);
      if (!m.material) m.material = matFor(shape, color, tag);
      m.isPickable = false;
      out.meshes.push(m);
    }
    return out;
  }
  function detailModel(kind) { return DETAIL[kind] ? DETAIL[kind]() : null; }
  /* Restyles a simulated vehicle (truck → tanker, moto → delivery motorcycle) keeping its simulated wheels and lamp materials. */
  function restyleVehicle(B, scene, car, key, env) {
    let list = null;
    if (key === "truck") list = tankerParts(car.v.w, car.v.l);
    else if (key === "moto") list = deliveryMotoParts(!car.rider);
    if (!list) return null;
    const keep = new Set();
    for (const w of car.wheels || []) for (const m of w.pivot.getChildMeshes(false)) keep.add(m);
    if (car.rider) for (const m of car.rider.getChildMeshes ? car.rider.getChildMeshes(false) : []) keep.add(m);
    const riderish = (m) => { for (let p = m.parent; p; p = p.parent) if (p.name === "rider posture") return true; return false; };
    for (const m of car.shell.getChildMeshes(false)) if (!keep.has(m) && !riderish(m)) m.setEnabled(false);
    if (key === "moto" && car.rider?.pivot) {
      for (const m of car.rider.pivot.getChildMeshes(false)) m.setEnabled(false);
      const f = humanFigure(B, scene, car.rider.pivot, { env, pose: "ride", x: 0, y: 0.02, z: 0.06, jacket: "#394b54", pants: "#20262e", helmet: "#b5c0c8", visor: "#253b4c" });
      for (const m of f.meshes) { m.receiveShadows = true; env.shadow?.addShadowCaster(m, false); }
      atOrigin(B, car.root, () => batchChildren(B, f.root, env.shadow));
    }
    const group = new B.TransformNode("detailed " + key, scene);
    group.parent = car.shell;
    group.position.y = -(car.v.h * 0.48);
    const built = buildParts(B, scene, list, group, { ...env, lamps: { head: car.headMat, brake: car.brakeMat, turnL: car.turnMats?.[0], turnR: car.turnMats?.[1] } }, key);
    for (const m of built.meshes) { m.receiveShadows = true; env.shadow?.addShadowCaster(m, false); }
    atOrigin(B, car.root, () => batchChildren(B, group, env.shadow));
    return group;
  }

  /* Wheel arches for loft bodies: wheels sit flush with the flank and a dark well frames each tyre. */
  function wheelArches(B, scene, car, wellMat) {
    if (!car || !car.wheels || !car.shell) return 0;
    let n = 0;
    for (const w of car.wheels) {
      const meshes = w.spin.getChildMeshes(false);
      if (!meshes.length) continue;
      let half = 0.1;
      for (const m of meshes) { m.refreshBoundingInfo(); const e = m.getBoundingInfo().boundingBox.extendSize; half = Math.max(half, Math.min(0.2, e.x * Math.abs(m.scaling.x || 1))); }
      const side = Math.sign(w.x) || 1;
      w.pivot.position.x = side * (car.v.w / 2 - half + 0.035);
      const disc = B.MeshBuilder.CreateDisc("wheel well", { radius: car.r * 1.16, tessellation: 28, sideOrientation: B.Mesh.DOUBLESIDE }, scene);
      disc.parent = car.shell;
      disc.rotation.y = side > 0 ? -Math.PI / 2 : Math.PI / 2;
      disc.position.set(side * (car.v.w / 2 + 0.006), w.rest + 0.03, w.z);
      disc.material = wellMat;
      disc.isPickable = false;
      n++;
    }
    return n;
  }

  /* Babylon wiring: post-processing, sky, sky-lit reflections, per-frame atmosphere. */
  function setup(B, scene, camera, sun, ambient, options = {}) {
    const engine = scene.getEngine(),
      webgl2 = engine.webGLVersion >= 2,
      stats = { tier: "", pipeline: false, sky: false, probe: false, surfaces: 0, merged: 0, errors: [] };
    let prof = profile(!!options.low, webgl2), pipeline = null, sky = null, probe = null, frame = 0, clock = 0, palette = skyPalette(40, 0);
    scene.skipPointerMovePicking = true;
    scene.constantlyUpdateMeshUnderPointer = false;
    try {
      sky = createSky(B, scene, prof.tier !== "full");
      stats.sky = true;
    } catch (e) { stats.errors.push("sky: " + e.message); }
    let governor = null, locked = !!options.locked, shadowGen = options.shadow || null;
    const tracked = [];
    function applyPipeline() {
      try {
        if (pipeline) pipeline.dispose();
        pipeline = new B.DefaultRenderingPipeline("rota cinematic", true, scene, [camera]);
        const lvl = governor ? governor.level : 0;
        pipeline.samples = lvl >= 2 ? 1 : lvl === 1 ? Math.min(2, prof.msaa) : prof.msaa;
        pipeline.fxaaEnabled = prof.fxaa;
        pipeline.imageProcessingEnabled = true;
        const ip = pipeline.imageProcessing;
        ip.toneMappingEnabled = true;
        ip.toneMappingType = B.ImageProcessingConfiguration.TONEMAPPING_ACES;
        ip.exposure = 1.05;
        ip.contrast = 1.12;
        ip.vignetteEnabled = true;
        ip.vignetteWeight = 1.6;
        ip.vignetteStretch = 0.25;
        ip.vignetteColor = new B.Color4(0, 0, 0, 0);
        pipeline.bloomEnabled = prof.bloom && lvl < 2;
        pipeline.bloomThreshold = 0.82;
        pipeline.bloomWeight = 0.32;
        pipeline.bloomKernel = 48;
        pipeline.bloomScale = 0.5;
        pipeline.sharpenEnabled = prof.sharpen && lvl < 1;
        if (pipeline.sharpen) { pipeline.sharpen.edgeAmount = 0.22; pipeline.sharpen.colorAmount = 1; }
        pipeline.grainEnabled = prof.grain && lvl < 1;
        if (pipeline.grain) { pipeline.grain.intensity = 4; pipeline.grain.animated = true; }
        stats.pipeline = true;
      } catch (e) {
        stats.errors.push("pipeline: " + e.message);
        pipeline = null;
        stats.pipeline = false;
      }
    }
    applyPipeline();
    // Reflections from the actual sky instead of a studio HDR.
    try {
      if (sky && B.ReflectionProbe) {
        probe = new B.ReflectionProbe("sky reflections", prof.probeSize, scene, true, false);
        probe.renderList.push(sky.dome);
        probe.refreshRate = B.RenderTargetTexture.REFRESHRATE_RENDER_ONCE;
        probe.position = camera.position.clone();
        probe.cubeTexture.gammaSpace = false;
        scene.environmentTexture = probe.cubeTexture;
        scene.environmentIntensity = 0.85;
        stats.probe = true;
      }
    } catch (e) { stats.errors.push("probe: " + e.message); }
    let hills = null;
    try { if (options.hills !== false) { hills = createHills(B, scene, prof.tier !== "full", options.groundY || 0); stats.hills = true; } } catch (e) { stats.errors.push("hills: " + e.message); }
    let water = null;
    const waterMeshes = new Set();
    function adoptWater() {
      for (const m of scene.meshes) {
        if (waterMeshes.has(m) || !m.material || !/^(water|mapped water)$/.test(m.material.name)) continue;
        try { water = water || waterMaterial(B, scene); m.material = water; waterMeshes.add(m); } catch (e) { stats.errors.push("water: " + e.message); return; }
      }
      if (water) for (const r of scene.meshes) if (r.name === "water ripple") r.setEnabled(false);
      stats.water = waterMeshes.size;
    }
    adoptWater();
    const padScan = options.sea ? landPads(B, scene) : null;
    try { stats.quays = buildQuays(B, scene, shadowGen); } catch (e) { stats.errors.push("quays: " + e.message); }
    stats.tier = prof.tier;
    try { stats.textures = applySurfaceTextures(B, scene, prof.tier !== "full"); } catch (e) { stats.errors.push("textures: " + e.message); }
    stats.surfaces = enhanceSurfaces(B, scene);

    function update(info) {
      WEATHER.wet = clamp(Number(info.wet) || 0, 0, 1); WEATHER.rain = clamp(Number(info.rain) || 0, 0, 1); WEATHER.time += info.dt || 0;
      const dt = info.dt || 0.016;
      clock += dt;
      frame++;
      stats.frame = frame;
      const alt = info.altitude, cloud = info.cloud || 0;
      palette = skyPalette(alt, cloud);
      const tunnel = !!info.tunnel;
      if (sky) {
        const m = sky.material, d = info.sunDirection; // direction the light travels
        const toSun = new B.Vector3(-d.x, -d.y, -d.z).normalize();
        m.setVector3("sunDir", toSun);
        m.setColor3("zenith", B.Color3.FromArray(palette.zenith));
        m.setColor3("horizon", B.Color3.FromArray(palette.horizon));
        m.setColor3("groundCol", B.Color3.FromArray(palette.ground));
        m.setColor3("sunCol", B.Color3.FromArray(palette.sun));
        m.setFloat("cloud", cloud);
        m.setFloat("time", clock);
        m.setFloat("night", palette.night);
        m.setFloat("golden", palette.golden);
        m.setFloat("sunVisible", smooth(-2, 1.5, alt));
      }
      if (hills) { hills.position.x = camera.position.x; hills.position.z = camera.position.z; }
      const hz = palette.horizon;
      scene.fogColor.set(hz[0] * 0.95, hz[1] * 0.97, hz[2]);
      scene.clearColor.set(hz[0], hz[1], hz[2], 1);
      if (frame % 120 === 5) adoptWater();
      for (let i = tracked.length - 1; i >= 0; i--) { const c = tracked[i]; if (!c.root || c.root.isDisposed()) { tracked.splice(i, 1); continue; } c.__glb?.sync(); }
      const glowNow = clamp(palette.night * 1.2 + (1 - palette.day) * 0.4, 0, 1.1), BM = scene.__rotaBuildingMats;
      if (BM && Math.abs((BM.__glow ?? -1) - glowNow) > 0.01) {
        const glow = glowNow, M = BM;
        M.__glow = glow;
        for (const group of [M.facade, M.ground]) for (const m of Object.values(group)) m.emissiveColor.set(glow, glow * 0.95, glow * 0.85);
      }
      if (padScan && frame % 90 === 7) {
        const g = scene.getMeshByName("world ground");
        stats.landPads = padScan(g ? g.getBoundingInfo().boundingBox.maximumWorld.y : -1);
      }
      if (water) {
        const d = info.sunDirection;
        water.setVector3("cam", camera.position);
        water.setVector3("sunDir", new B.Vector3(-d.x, -d.y, -d.z).normalize());
        water.setColor3("sunCol", B.Color3.FromArray(palette.sun));
        water.setColor3("zenith", B.Color3.FromArray(palette.zenith));
        water.setColor3("horizon", B.Color3.FromArray(palette.horizon));
        water.setColor3("fogCol", scene.fogColor);
        water.setFloat("fogDensity", scene.fogDensity);
        water.setFloat("time", clock);
        water.setFloat("wind", info.wind || 8);
        water.setFloat("daylight", Math.max(0.08, palette.day));
      }
      // The sky probe already supplies image-based ambient; damp the hemispheric fill to avoid washed-out pale surfaces.
      if (ambient && scene.environmentTexture) ambient.intensity *= 0.6;
      if (ambient) {
        ambient.diffuse.set(mix(0.75, palette.zenith[0] * 2.2 + 0.35, 0.5), mix(0.8, palette.zenith[1] * 1.6 + 0.4, 0.5), mix(0.9, palette.zenith[2] * 1.1 + 0.45, 0.5));
        const g = info.groundColor || [0.3, 0.35, 0.24];
        ambient.groundColor.set(g[0] * 0.45, g[1] * 0.45, g[2] * 0.42);
      }
      if (pipeline && pipeline.imageProcessing) {
        // Eye adaptation approximation: open up at night and in tunnels.
        const target = tunnel ? 1.55 : mix(1.9, 1.05, palette.day);
        const ip = pipeline.imageProcessing;
        // Asymmetric adaptation (exposure-color-grading skill): the eye closes down fast in bright light, opens slowly in the dark.
        const rate = target < ip.exposure ? 3.2 : 0.75;
        ip.exposure += (target - ip.exposure) * (1 - Math.exp(-dt * rate));
        pipeline.bloomWeight = mix(0.55, 0.3, palette.day);
      }
      if (!locked && frame > 30) {
        governor = governStep(governor, engine.getDeltaTime(), dt);
        if (governor.changed) {
          applyPipeline();
          if (shadowGen) shadowGen.getShadowMap().refreshRate = governor.level >= 2 ? 2 : 1;
          if (governor.level >= 3 && engine.getHardwareScalingLevel() < 1.25) { engine.setHardwareScalingLevel(1.25); stats.scaled = true; }
          else if (governor.level < 3 && stats.scaled) { engine.setHardwareScalingLevel(1); stats.scaled = false; }
          stats.governorChanges = (stats.governorChanges || 0) + 1;
        }
      }
      if (probe && (frame % prof.probeEvery === 1 || info.forceProbe)) {
        probe.position.copyFrom(camera.position);
        probe.cubeTexture.resetRefreshCounter();
      }
    }
    function setQuality(low) {
      const next = profile(!!low, webgl2);
      if (next.tier === prof.tier) return;
      prof = next;
      stats.tier = prof.tier;
      applyPipeline();
    }
    function snapshot() {
      return { ...stats, level: governor ? governor.level : 0, avgFrameMs: governor ? +governor.avg.toFixed(1) : null, msaa: pipeline ? pipeline.samples : 1, cascades: prof.cascades, shadowDistance: prof.shadowDistance, exposure: pipeline?.imageProcessing?.exposure ?? null, palette: { day: palette.day, golden: palette.golden, night: palette.night } };
    }
    return {
      update,
      setQuality,
      snapshot,
      profile: () => prof,
      enhanceSurfaces: () => (stats.surfaces += enhanceSurfaces(B, scene)),
      vehicle(car, key, opt = {}) {
        if (prof.tier !== "full" && opt.ai) return; // economy keeps procedural traffic
        attachModel(B, scene, car, key, { ...opt, shadow: shadowGen }).then((g) => { if (g) { tracked.push(car); stats.glb = (stats.glb || 0) + 1; } }).catch((e) => { if (!stats.glbError) stats.errors.push("glb: " + e.message); stats.glbError = true; });
      },
      bayWater(A, Bp, level) { try { bayWaterMesh(B, scene, A, Bp, level); stats.bays = (stats.bays || 0) + 1; adoptWater(); } catch (e) { stats.errors.push("bay: " + e.message); } },
      bridgeKit(runs, half, waterY) { try { const r = bridgeKit(B, scene, runs, half, waterY, shadowGen, prof.tier !== "full"); stats.bridgeKit = r; return r; } catch (e) { stats.errors.push("bridge kit: " + e.message); } },
      barriers(runs, offset, material) { try { const m = barrierRibbon(B, scene, runs, offset, material); if (m) { shadowGen?.addShadowCaster(m, false); stats.barriers = true; } } catch (e) { stats.errors.push("barriers: " + e.message); } },
      scatter(samples, roadHalf, opt = {}) {
        try {
          const r = scatterVegetation(B, scene, samples, roadHalf, { ...opt, shadow: shadowGen, low: prof.tier !== "full" });
          stats.vegetation = r ? r.count : 0;
          return r;
        } catch (e) { stats.errors.push("vegetation: " + e.message); return null; }
      },
      noteMerged: (n) => (stats.merged += n),
      dispose() { pipeline?.dispose(); probe?.dispose(); sky?.dome.dispose(); },
    };
  }

  const api = { WEATHER, carDetail, seatDriver, humanFigure, hullGeometry, hullMesh, wheelArches, detailModel, buildParts, restyleVehicle, riderParts, mappedTunnelEnvelope, tunnelEnvelope, attachModel, pickModel, buildingKit, mergeBuildings, archetype, enhanceStructures, terrainMaterial, createHills, scatterVegetation, governStep, optimizeModel, batchChildren, carSections, surfacePixels, profile, skyPalette, chaseStep, wrap, setup, createShadows, crown, optimizeVehicle, enhanceSurfaces };
  if (typeof module === "object" && module.exports) module.exports = api;
  root.RotaRealism = api;
})(typeof window !== "undefined" ? window : globalThis);
