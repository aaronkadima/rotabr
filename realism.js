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
          ],
          fragment: "#ifdef ROTAMACRO\nuniform vec3 rmTintA;\nuniform vec3 rmTintB;\nuniform vec3 rmScale;\n#endif\n",
        };
      }
      bindForSubMesh(ubo) {
        const o = this.opts;
        ubo.updateFloat3("rmTintA", o.a[0], o.a[1], o.a[2]);
        ubo.updateFloat3("rmTintB", o.b[0], o.b[1], o.b[2]);
        ubo.updateFloat3("rmScale", o.scale, o.strength, o.lane || 0);
      }
      getCustomCode(type) {
        if (type !== "fragment") return null;
        return {
          CUSTOM_FRAGMENT_DEFINITIONS: `#ifdef ROTAMACRO
float rmHash(vec2 p){p=fract(p*vec2(233.34,851.73));p+=dot(p,p+23.45);return fract(p.x*p.y);}
float rmNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(rmHash(i),rmHash(i+vec2(1,0)),f.x),mix(rmHash(i+vec2(0,1)),rmHash(i+vec2(1,1)),f.x),f.y);}
float rmFbm(vec2 p){return rmNoise(p)*0.55+rmNoise(p*2.7+3.1)*0.3+rmNoise(p*7.3+11.7)*0.15;}
#endif
`,
          CUSTOM_FRAGMENT_UPDATE_ALBEDO: `#ifdef ROTAMACRO
{vec2 wp=vPositionW.xz*rmScale.x;
float m1=rmFbm(wp);float m2=rmNoise(wp*0.21+7.0);
vec3 tint=mix(rmTintA,rmTintB,smoothstep(0.25,0.8,m1*0.7+m2*0.5));
surfaceAlbedo.rgb*=mix(vec3(1.0),tint,rmScale.y);}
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
    asphalt: { a: [1.1, 1.09, 1.07], b: [0.82, 0.83, 0.85], scale: 0.09, strength: 0.6 },
    shoulder: { a: [1.08, 1.06, 1.02], b: [0.86, 0.86, 0.85], scale: 0.07, strength: 0.6 },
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
      body: [[-0.5, 0.88, 0.2, 0.5], [-0.47, 0.97, 0.16, 0.565], [-0.36, 1, 0.15, 0.585], [0.1, 1, 0.15, 0.58], [0.29, 0.99, 0.16, 0.555], [0.44, 0.95, 0.18, 0.5], [0.5, 0.9, 0.21, 0.45]],
      glass: [[-0.45, 0.8, 0.55, 0.59], [-0.37, 0.78, 0.555, 0.88], [-0.25, 0.775, 0.56, 0.955], [0.03, 0.775, 0.56, 0.955], [0.285, 0.83, 0.55, 0.575]],
      roof: [[-0.3, 0.72, 0.915, 0.94], [-0.26, 0.755, 0.94, 0.972], [0.0, 0.755, 0.94, 0.972], [0.035, 0.72, 0.925, 0.948]],
      mirror: [0.24, 0.6],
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
    const t = S.tunnel;
    if (t) {
      const L = (t.end - t.start) / 2, mid = (t.start + t.end) / 2, hw = t.halfWidth, cl = t.clearance, ext = 75, W = 115;
      // Floor slab between road edge and lining (no grass showing inside).
      for (let s = t.start; s < t.end; s += 4) seg("tunnel floor", 2 * hw + 0.4, 0.12, 4.05, s + 2, 0, -0.05, dark);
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
        const s = mid + u, q = lanePose(clamp(s, t.start - ext, t.end + ext), v), r = height(u, v);
        const shade = 0.88 + 0.12 * noise(v * 1.7, u * 1.3);
        return { x: q.p.x, y: q.p.y + r.h - 0.32 * (1 - r.edge), z: q.p.z, c: [shade, shade * 1.02, shade * 0.95] };
      };
      // Leave the portal openings clear: no cell over the carriageway between the portal plane and the headwall front.
      const skip = (i, j) => {
        const u0 = us[i], u1 = us[i + 1], v0 = vs[j], v1 = vs[j + 1];
        const corridor = Math.max(Math.abs(v0), Math.abs(v1)) <= hw + 1.5 + 1e-6 || (v0 < 0 && v1 > 0);
        return corridor && Math.min(Math.abs(u0), Math.abs(u1)) >= L - 1e-6 && Math.max(Math.abs(u0), Math.abs(u1)) <= L + 1.4 + 1e-6;
      };
      const hill = gridMesh(B, scene, "tunnel hill", us, vs, at, grass, skip);
      hill.parent = root;
      out.hill = 1;
      // Concrete headwalls and wing walls framing each portal.
      for (const [s, dir] of [[t.start, -1], [t.end, 1]]) {
        const sw = s + dir * 0.7, topH = cl + 5.2;
        seg("portal headwall", 2 * hw + 2.6, topH - cl - 1, 1.3, sw, 0, cl + 1 + (topH - cl - 1) / 2, concrete, false);
        for (const side of [-1, 1]) {
          seg("portal wing wall", 9, topH, 1.3, sw, side * (hw + 1.3 + 4.5), topH / 2 - 0.2, concrete, false);
          seg("portal wing wall", 1.2, topH * 0.8, 10, s + dir * 5.5, side * (hw + 1.1), topH * 0.4 - 0.2, concrete, false);
        }
        seg("portal cornice", 2 * hw + 20.6, 0.45, 1.7, sw, 0, topH + 0.15, dark, false);
      }
    }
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
  const WATER_FRAGMENT = `precision highp float;
varying vec3 vW;
uniform vec3 cam,sunDir,sunCol,zenith,horizon,deep,fogCol;
uniform float time,wind,fogDensity,daylight;
vec2 wave(vec2 p,vec2 d,float f,float a,float s){float ph=dot(p,d)*f+time*s;return d*cos(ph)*a*f;}
void main(){
 vec2 p=vW.xz;float w=0.4+wind*0.03;
 vec2 g=wave(p,normalize(vec2(1.0,0.3)),0.21,0.30*w,1.3)+wave(p,normalize(vec2(-0.4,1.0)),0.37,0.17*w,1.9)
  +wave(p,normalize(vec2(0.7,-0.8)),0.9,0.06*w,2.7)+wave(p,normalize(vec2(-1.0,-0.2)),2.1,0.02*w,4.1)
  +wave(p,normalize(vec2(0.2,1.0)),4.7,0.008*w,6.3);
 vec3 n=normalize(vec3(-g.x,1.0,-g.y));
 vec3 v=normalize(cam-vW);
 float fres=0.02+0.98*pow(1.0-max(dot(n,v),0.0),5.0);
 vec3 r=reflect(-v,n);r.y=abs(r.y);
 vec3 sky=mix(horizon,zenith,pow(clamp(r.y,0.0,1.0),0.42));
 vec3 h=normalize(sunDir+v);float spec=pow(max(dot(n,h),0.0),420.0)*60.0+pow(max(dot(n,h),0.0),60.0)*0.6;
 vec3 body=deep*(0.35+0.65*daylight)*(0.75+0.25*n.y);
 vec3 col=mix(body,sky,fres)+sunCol*spec*daylight;
 float d=length(cam-vW);float f=exp(-pow(d*fogDensity,2.0));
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
    m.setColor3("deep", new B.Color3(0.012, 0.055, 0.07));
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
      const dt = info.dt || 0.016;
      clock += dt;
      frame++;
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
        ip.exposure += (target - ip.exposure) * (1 - Math.exp(-dt * 1.6));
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

  const api = { enhanceStructures, terrainMaterial, createHills, scatterVegetation, governStep, optimizeModel, batchChildren, carSections, surfacePixels, profile, skyPalette, chaseStep, wrap, setup, createShadows, crown, optimizeVehicle, enhanceSurfaces };
  if (typeof module === "object" && module.exports) module.exports = api;
  root.RotaRealism = api;
})(typeof window !== "undefined" ? window : globalThis);
