/* Original procedural Web Audio; stereo proximity, not HRTF or recorded vehicle sounds.
 * DEV 0.99: layered combustion/electric engine with throttle-dependent timbre, intake and tyre squeal,
 * bus compression, and an original generative Brazilian-flavoured soundtrack (bossa/samba groove). */
(function (root) {
  "use strict";
  const clamp = (n, a, b) => Math.max(a, Math.min(b, Number.isFinite(n) ? n : a));
  function spatial(x, z, yaw) {
    x = Number.isFinite(x) ? x : 0; z = Number.isFinite(z) ? z : 0; yaw = Number.isFinite(yaw) ? yaw : 0;
    const distance = Math.hypot(x, z), right = x * Math.cos(yaw) - z * Math.sin(yaw);
    return { distance, pan: clamp(right / Math.max(5, distance), -1, 1), gain: distance >= 100 ? 0 : Math.pow(1 - distance / 100, 2) };
  }
  /* Mix targets. throttle 0..1 and lateral (m/s²) shape engine timbre and tyre noise. */
  function levels(s = {}) {
    const speed = clamp(Math.abs(s.speed), 0, 70), rpm = clamp(s.rpm, 0, 10000), wet = clamp(s.wet, 0, 1), rain = clamp(s.rain, 0, 1),
      wind = clamp(s.wind, 0, 100), cabin = s.cabin ? 0.85 : 1, throttle = clamp(s.throttle, 0, 1), lateral = clamp(Math.abs(s.lateral), 0, 20);
    const engineHz = s.electric ? 55 + speed * 2.6 : 35 + rpm * 0.028;
    return {
      engineHz,
      engine: (0.17 + 0.09 * throttle + Math.min(0.05, rpm / 120000)) * cabin,
      cutoff: s.electric ? 2600 + speed * 40 : 260 + engineHz * 5 + throttle * 2300,
      intake: s.electric ? 0 : (0.012 + 0.05 * throttle) * Math.min(1, rpm / 3500) * cabin,
      road: Math.min(0.15, speed * 0.0045) * (1 + wet * 0.4) * cabin,
      wind: Math.min(0.1, speed * 0.0016 + wind * 0.0003) * cabin,
      rain: rain * 0.1 * cabin,
      squeal: speed > 6 ? clamp((lateral - 4.5) / 5, 0, 1) * 0.09 * (1 - wet * 0.6) : 0,
    };
  }
  function voices(cars, yaw) {
    return (Array.isArray(cars) ? cars : []).map((c) => ({ ...spatial(c.x, c.z, yaw), speed: clamp(Math.abs(c.speed), 0, 70) }))
      .filter((c) => c.gain > 0).sort((a, b) => a.distance - b.distance).slice(0, 3)
      .map((c) => ({ ...c, hz: 35 + c.speed * 3, volume: 0.025 * c.gain }));
  }
  /* Generative score: chord per bar over two alternating progressions. MIDI note numbers. */
  const PROGRESSIONS = [
    [[57, 60, 64, 67, 71], [50, 57, 60, 64, 66], [55, 59, 62, 66, 69], [48, 55, 59, 64, 67]],
    [[54, 57, 60, 64], [47, 51, 57, 60, 63], [52, 55, 59, 62, 66], [45, 52, 55, 61, 66]],
  ];
  const CLAVE = [0, 3, 6, 10, 13];
  function scoreBar(bar) {
    const prog = PROGRESSIONS[Math.floor(bar / 4) % 2], chord = prog[bar % 4], rootNote = chord[0] - 12;
    return { chord, bass: [[0, rootNote, 0.55], [6, rootNote + 7, 0.3], [8, rootNote, 0.35], [14, rootNote + 7, 0.25]], clave: CLAVE };
  }
  const midiHz = (m) => 440 * Math.pow(2, (m - 69) / 12);
  function create(ctx, { diagnostics = false } = {}) {
    const master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);
    let audible = false, volume = 0.7, musicOn = true;
    const analyser = diagnostics && ctx.createAnalyser ? ctx.createAnalyser() : null;
    if (analyser) { analyser.fftSize = 1024; master.connect(analyser); }
    const samples = analyser ? new Float32Array(analyser.fftSize) : null;
    const param = (p, v, t = 0.12) => p.setTargetAtTime(v, ctx.currentTime, t);
    // Bus compression keeps the louder mix clean.
    let bus = master;
    if (ctx.createDynamicsCompressor) {
      const comp = ctx.createDynamicsCompressor();
      if (comp.threshold) { comp.threshold.value = -16; comp.knee.value = 12; comp.ratio.value = 4; comp.attack.value = 0.006; comp.release.value = 0.2; }
      comp.connect(master);
      bus = comp;
    }
    const gainTo = (dest, v = 0) => { const g = ctx.createGain(); g.gain.value = v; g.connect(dest); return g; };
    const sfx = gainTo(bus, 1), music = gainTo(bus, 0.5), trafficBus = gainTo(sfx, 2.4);
    const oscillator = (type, dest, stereo = false) => {
      const o = ctx.createOscillator(), g = ctx.createGain(), p = stereo ? ctx.createStereoPanner?.() : null;
      o.type = type; g.gain.value = 0; o.connect(g);
      if (p) { g.connect(p); p.connect(dest); } else g.connect(dest);
      o.start();
      return { o, g, p };
    };
    // Engine: fundamental saw + sub square + upper saw, soft-clipped, then a throttle-opened low-pass.
    const engineOut = ctx.createGain(); engineOut.gain.value = 0;
    const engineFilter = ctx.createBiquadFilter(); engineFilter.type = "lowpass"; engineFilter.frequency.value = 600;
    if (engineFilter.Q) engineFilter.Q.value = 0.9;
    let engineIn = engineFilter;
    if (ctx.createWaveShaper) {
      const shaper = ctx.createWaveShaper(), curve = new Float32Array(1024);
      for (let i = 0; i < curve.length; i++) { const x = (i / 511.5) - 1; curve[i] = Math.tanh(2.2 * x); }
      shaper.curve = curve; shaper.connect(engineFilter); engineIn = shaper;
    }
    engineFilter.connect(engineOut); engineOut.connect(sfx);
    const layers = [["sawtooth", 1, 0.5], ["square", 0.5, 0.35], ["sawtooth", 2.01, 0.16]].map(([type, ratio, gain]) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type; g.gain.value = gain; o.connect(g); g.connect(engineIn); o.start();
      return { o, ratio };
    });
    const engine = { o: layers[0].o, g: engineOut };
    const traffic = Array.from({ length: 3 }, () => oscillator("triangle", trafficBus, true));
    const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate), data = buffer.getChannelData(0);
    let seed = 123456;
    for (let i = 0; i < data.length; i++) { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; data[i] = seed / 2147483648 - 1; }
    const noise = (type, hz, dest = sfx, q = null) => {
      const o = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      o.buffer = buffer; o.loop = true; f.type = type; f.frequency.value = hz;
      if (q && f.Q) f.Q.value = q;
      g.gain.value = 0; o.connect(f); f.connect(g); g.connect(dest); o.start();
      return { g, f };
    };
    const road = noise("lowpass", 460), wind = noise("bandpass", 950), rain = noise("highpass", 1800),
      intake = noise("bandpass", 900, sfx, 1.2), squeal = noise("bandpass", 2400, sfx, 9);
    let last = null;
    function enabled(v) {
      v = !!v;
      if (v === audible) return;
      audible = v;
      param(master.gain, v ? volume : 0, 0.045);
      if (v) startMusic(); else stopMusic();
    }
    function setVolume(v) {
      volume = clamp(v, 0, 1);
      param(master.gain, audible ? volume : 0, 0.045);
      return volume;
    }
    function update(s) {
      // Derive throttle (longitudinal acceleration) and lateral load from successive frames when not supplied.
      const now = ctx.currentTime || 0, speed = Number.isFinite(s.speed) ? s.speed : 0, yaw = Number.isFinite(s.yaw) ? s.yaw : 0;
      let throttle = s.throttle, lateral = s.lateral;
      if (last && now > last.t) {
        const dt = Math.max(0.016, now - last.t);
        let dyaw = yaw - last.yaw;
        while (dyaw > Math.PI) dyaw -= 2 * Math.PI;
        while (dyaw < -Math.PI) dyaw += 2 * Math.PI;
        if (!Number.isFinite(throttle)) throttle = clamp((Math.abs(speed) - Math.abs(last.speed)) / dt / 2.5, 0, 1);
        if (!Number.isFinite(lateral)) lateral = Math.abs(speed * dyaw / dt);
      }
      last = { t: now, yaw, speed };
      const l = levels({ ...s, throttle, lateral });
      for (const layer of layers) param(layer.o.frequency, l.engineHz * layer.ratio);
      param(engine.g.gain, l.engine);
      param(engineFilter.frequency, l.cutoff, 0.08);
      param(intake.g.gain, l.intake);
      param(intake.f.frequency, clamp(l.engineHz * 6, 300, 3500));
      param(road.g.gain, l.road);
      param(wind.g.gain, l.wind);
      param(rain.g.gain, l.rain);
      param(squeal.g.gain, l.squeal, 0.06);
      const a = voices(s.cars, s.yaw);
      for (let i = 0; i < traffic.length; i++) {
        const n = traffic[i], v = a[i];
        param(n.g.gain, v?.volume || 0);
        if (v) { param(n.o.frequency, v.hz); if (n.p) param(n.p.pan, v.pan); }
      }
    }
    // ---------- Soundtrack scheduler (look-ahead) ----------
    const canSchedule = typeof master.gain.setValueAtTime === "function" && typeof setInterval === "function";
    let timer = null, nextTime = 0, step = 0, bar = 0;
    const tempo = 96, sixteenth = 60 / tempo / 4;
    let delay = null;
    function musicBus() {
      if (delay || !ctx.createDelay) return music;
      delay = ctx.createDelay(1); delay.delayTime.value = sixteenth * 3;
      const fb = gainTo(delay, 0.28), wet = gainTo(music, 0.22);
      delay.connect(fb); delay.connect(wet);
      return music;
    }
    function env(g, t, peak, attack, decay) {
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(peak, t + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    }
    function tone(type, hz, t, peak, attack, decay, cutoff = 2400, dest = music) {
      const o = ctx.createOscillator(), g = ctx.createGain(), f = ctx.createBiquadFilter();
      o.type = type; o.frequency.setValueAtTime(hz, t); f.type = "lowpass"; f.frequency.value = cutoff;
      o.connect(f); f.connect(g); g.connect(dest); env(g, t, peak, attack, decay);
      o.start(t); o.stop(t + attack + decay + 0.05);
      return o;
    }
    function hit(t, hz, type, peak, decay) {
      const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      src.buffer = buffer; f.type = type; f.frequency.value = hz; if (f.Q) f.Q.value = 1.4;
      src.connect(f); f.connect(g); g.connect(music); env(g, t, peak, 0.002, decay);
      src.start(t, Math.random() * 0.5); src.stop(t + decay + 0.05);
    }
    function schedule(t) {
      const sc = scoreBar(bar), s16 = step % 16;
      if (s16 === 0) {
        // Warm pad: two detuned voices per chord tone.
        for (const n of sc.chord) for (const d of [-4, 4]) {
          const o = tone(d < 0 ? "triangle" : "sine", midiHz(n), t, 0.022, 0.35, sixteenth * 16 * 0.95, 1700);
          o.detune.setValueAtTime(d, t);
        }
        // Soft kick on the downbeat.
        const k = ctx.createOscillator(), kg = ctx.createGain();
        k.frequency.setValueAtTime(95, t); k.frequency.exponentialRampToValueAtTime(42, t + 0.16);
        k.connect(kg); kg.connect(music); env(kg, t, 0.32, 0.004, 0.2); k.start(t); k.stop(t + 0.25);
      }
      if (s16 === 8) { const k = ctx.createOscillator(), kg = ctx.createGain(); k.frequency.setValueAtTime(90, t); k.frequency.exponentialRampToValueAtTime(42, t + 0.14); k.connect(kg); kg.connect(music); env(kg, t, 0.22, 0.004, 0.18); k.start(t); k.stop(t + 0.22); }
      for (const [at, note, len] of sc.bass) if (at === s16) tone("triangle", midiHz(note), t, 0.2, 0.01, sixteenth * 16 * len * 0.5, 520);
      if (sc.clave.includes(s16)) hit(t, 1900, "bandpass", 0.11, 0.045);
      hit(t, 7000, "highpass", s16 % 2 ? 0.035 : 0.018, 0.035);
      // Sparse lead phrase every other bar, chord tones up an octave, echoed through the delay.
      if (bar % 2 === 1 && [2, 5, 7, 10, 12].includes(s16) && Math.random() < 0.7) {
        const n = sc.chord[1 + Math.floor(Math.random() * (sc.chord.length - 1))] + 12;
        tone("sine", midiHz(n), t, 0.05, 0.02, sixteenth * 3, 3200, delay || music);
        tone("sine", midiHz(n), t, 0.035, 0.02, sixteenth * 2.5, 3200, music);
      }
    }
    function tick() {
      while (nextTime < ctx.currentTime + 0.25) {
        schedule(nextTime);
        nextTime += sixteenth;
        step++;
        if (step % 16 === 0) bar++;
      }
    }
    function startMusic() {
      if (!canSchedule || !musicOn || timer || !audible) return;
      musicBus();
      param(music.gain, 0.5, 0.6);
      nextTime = ctx.currentTime + 0.1;
      timer = setInterval(tick, 90);
    }
    function stopMusic() {
      if (timer) { clearInterval(timer); timer = null; }
      if (canSchedule) param(music.gain, 0, 0.2);
    }
    function setMusic(v) {
      musicOn = !!v;
      if (musicOn) startMusic(); else stopMusic();
      return musicOn;
    }
    function snapshot() {
      let rms = null;
      if (analyser && samples) {
        analyser.getFloatTimeDomainData(samples);
        let sum = 0;
        for (const x of samples) sum += x * x;
        rms = Math.sqrt(sum / samples.length);
      }
      return { context: ctx.state || "unknown", enabled: audible, volume, rms, music: musicOn && !!timer };
    }
    return { enabled, update, setVolume, setMusic, snapshot };
  }
  const api = { spatial, levels, voices, scoreBar, create };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.RotaAudio = api;
})(typeof window !== "undefined" ? window : globalThis);
