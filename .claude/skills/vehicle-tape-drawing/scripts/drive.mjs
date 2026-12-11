// The drive module of the car's document: a start gate, keyboard driving on the studio floor, wheels that spin and
// steer, a sprung body (squat, dive, roll), a code-driven orbit / chase camera and a synthesised engine.
// Emitted into shaders.html when the design has a `drive` block. The scene side (wheel groups, floor marks, play
// controls off) is made by the finish recipe; this file only writes transforms through the bridge.
//
// Why it is shaped this way (each line cost a round trip somewhere):
// - the document is the camera's ONLY driver (Play's own orbit re-aims a camera that code moves), so orbit is
//   re-made here by dragging, around the car: the car is always the pivot;
// - a fixed 120 Hz simulation step, and the scene gets a smoothed copy of its state (a raw frame delta lurches);
// - nothing runs before the Drive click: it gives the document keyboard focus and unlocks audio;
// - the car's nose is +X in car space, so a yaw of t (rotation.y, degrees) heads along (cos t, 0, -sin t).

export function driveConfig(D) {
  const d = D.drive, front = D.axles.reduce((m, a) => (a.x > m.x ? a : m)), rear = D.axles.reduce((m, a) => (a.x < m.x ? a : m));
  const tags = D.axles.flatMap((a) => ['R', 'L'].map((s) => ({ tag: a.name[0] + s, front: a === front, radius: a.radius * D.unit, x: a.x * D.unit, z: (s === 'R' ? 1 : -1) * a.halfTrack * D.unit })));
  // Bump travel: how far the body may come down on a wheel before the arch meets the tyre (most of the tightest gap).
  const bump = (d.travel ?? 0.8 * Math.min(...D.axles.map((a) => a.opening.clearance))) * D.unit;
  return {
    name: D.name, prefix: D.prefix + ' ', unit: D.unit, wheels: tags, wheelbase: (front.x - rear.x) * D.unit,
    top: d.topSpeed ?? 45, accel: d.accel ?? 8, brake: d.brake ?? 12, drag: d.drag ?? 0.12, steerMax: d.steerMax ?? 28, bump,
    grip: d.grip ?? 1.0, squat: d.squat ?? 0.7, roll: d.roll ?? 1.6, pitchMax: d.pitchMax ?? 1.2, rollMax: d.rollMax ?? 2.0, heave: d.heave ?? 0.012, spring: d.spring ?? 60, damper: d.damper ?? 9,
    chase: d.chase ?? 2.5, volume: d.volume ?? 0.2,
  };
}

export function driveMarkup() {
  return `<div id="gt-stage" style="position:fixed;inset:0;cursor:grab"></div>
<div id="gt-hud" style="position:fixed;left:16px;bottom:16px;font:600 13px system-ui;color:#1c1d21;letter-spacing:.02em;pointer-events:none;display:none">
  <span id="gt-speed" style="font-size:28px">0</span> km/h <span id="gt-gear" style="margin-left:10px;opacity:.6">N</span>
</div>
<div id="gt-gate" style="position:fixed;left:50%;bottom:28px;transform:translateX(-50%);text-align:center;font:13px system-ui;color:#1c1d21">
  <button id="gt-go" style="font:600 14px system-ui;padding:10px 22px;border-radius:999px;border:0;background:#1c1d21;color:#fff;cursor:pointer">Drive</button>
  <div id="gt-hint" style="margin-top:8px;opacity:.65">Drag to orbit, scroll to zoom</div>
</div>
`;
}

export function driveScript(D) {
  return `
// --- Drive ---------------------------------------------------------------------------------------------------------
const DRIVE = Object.freeze(${JSON.stringify(driveConfig(D))});
async function startDrive() {
  const U = DRIVE.unit, P = DRIVE.prefix, rad = Math.PI / 180;
  const find = async (n) => { const o = await spline.findObjectByName(n); if (!o) fail('Drive: no object ' + n + '.'); return o; };
  const root = await find(DRIVE.name), body = await find(P + 'Body'), cam = await find(CAMERA);
  const hubs = [], spins = [];
  for (const w of DRIVE.wheels) { hubs.push(await find(P + 'Hub ' + w.tag)); spins.push(await find(P + 'Spin ' + w.tag)); }
  if (!root || !body || !cam || hubs.includes(null) || spins.includes(null)) return;
  const R0 = [root.position.x, root.position.y, root.position.z], B0 = [body.position.x, body.position.y, body.position.z];
  if (CAR.rest) CAR.rest.value.set(R0[0], R0[1], R0[2]);
  // Orbit camera around the car: distance, elevation and azimuth (in the car's frame) from the rest pose.
  const off = [REST.pos[0] - R0[0], REST.pos[1] - R0[1], REST.pos[2] - R0[2]];
  const view = { dist: Math.hypot(...off), el: 0, az: Math.atan2(off[2], off[0]) / rad, head: 0 };
  view.el = Math.asin(off[1] / view.dist) / rad;
  const S = { x: 0, z: 0, yaw: 0, v: 0, steer: 0, spin: 0, pitch: 0, pitchV: 0, roll: 0, rollV: 0, heave: 0, heaveV: 0, ax: 0, ay: 0 };
  const vis = { x: 0, z: 0, yaw: 0 };
  const keys = new Set();
  let state = 'show', audio = null, last = performance.now(), acc = 0, hudT = 0, camPos = null;
  const damp = (a, b, rate, dt) => a + (b - a) * (1 - Math.exp(-rate * dt));
  const stage = document.getElementById('gt-stage'), gate = document.getElementById('gt-gate'), hud = document.getElementById('gt-hud');
  const hint = document.getElementById('gt-hint'), go = document.getElementById('gt-go');

  // Input: held keys, cleared when the document loses focus (a key held at blur would stick down).
  const GAME = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'];
  window.addEventListener('keydown', (e) => {
    if (state !== 'drive') return;
    if (GAME.includes(e.code)) { keys.add(e.code); e.preventDefault(); }
    if (e.repeat) return;
    if (e.code === 'KeyR') { Object.assign(S, { x: 0, z: 0, yaw: 0, v: 0, steer: 0 }); view.head = 0; }
    if (e.code === 'KeyM' && audio) audio.master.gain.value = audio.master.gain.value ? 0 : DRIVE.volume;
    if (e.code === 'Escape') setState('show');
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  window.addEventListener('blur', () => { keys.clear(); if (state === 'drive') setState('show'); });
  let drag = null;
  stage.addEventListener('pointerdown', (e) => { drag = [e.clientX, e.clientY]; stage.setPointerCapture(e.pointerId); stage.style.cursor = 'grabbing'; });
  stage.addEventListener('pointerup', () => { drag = null; stage.style.cursor = 'grab'; });
  stage.addEventListener('pointermove', (e) => {
    if (!drag) return;
    view.az += (e.clientX - drag[0]) * 0.3; view.el = Math.max(2, Math.min(70, view.el + (e.clientY - drag[1]) * 0.2));
    drag = [e.clientX, e.clientY];
  });
  stage.addEventListener('wheel', (e) => { view.dist = Math.max(3 * U, Math.min(16 * U, view.dist * (e.deltaY > 0 ? 1.08 : 0.93))); e.preventDefault(); }, { passive: false });

  // Engine: two detuned saws through a low-pass, plus band-passed noise for tyres and wind. Made on the Drive click.
  function audioInit() {
    const ctx = new (window.AudioContext || window.webkitAudioContext)(), master = ctx.createGain();
    master.gain.value = DRIVE.volume; master.connect(ctx.destination);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 400;
    const eg = ctx.createGain(); eg.gain.value = 0; lp.connect(eg).connect(master);
    const o1 = ctx.createOscillator(), o2 = ctx.createOscillator(); o1.type = o2.type = 'sawtooth'; o1.connect(lp); o2.connect(lp); o1.start(); o2.start();
    const buf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 900; bp.Q.value = 0.6;
    const ng = ctx.createGain(); ng.gain.value = 0; src.connect(bp).connect(ng).connect(master); src.start();
    return { ctx, master, o1, o2, lp, eg, ng };
  }
  function setState(next) {
    state = next;
    gate.style.display = next === 'show' ? 'block' : 'none'; hud.style.display = next === 'drive' ? 'block' : 'none';
    hint.textContent = 'Drag to orbit, scroll to zoom';
    if (audio && next !== 'drive') { audio.eg.gain.value = 0; audio.ng.gain.value = 0; }
  }
  go.addEventListener('click', () => {
    if (!audio) { try { audio = audioInit(); } catch (e) { audio = null; } } else audio.ctx.resume();
    setState('drive'); window.focus();
    hud.insertAdjacentHTML('beforeend', hud.dataset.help ? '' : '<div style="font:12px system-ui;opacity:.6;margin-top:4px">WASD or arrows, Space brake, R reset, M mute, Esc stop</div>');
    hud.dataset.help = '1';
  });

  function simulate(dt, inp) {
    const top = DRIVE.top * U, v0 = S.v;
    if (inp.throttle > 0) S.v += (S.v < 0 ? DRIVE.brake : DRIVE.accel * (1 - 0.6 * Math.max(0, S.v) / top)) * U * inp.throttle * dt;
    else if (inp.throttle < 0) S.v += (S.v > 0.5 * U ? -DRIVE.brake : -DRIVE.accel * 0.5) * U * -inp.throttle * dt;
    if (inp.hand) S.v -= Math.sign(S.v) * Math.min(Math.abs(S.v), DRIVE.brake * 0.5 * U * dt);
    S.v *= Math.exp(-DRIVE.drag * dt); S.v = Math.max(-0.25 * top, Math.min(top, S.v));
    if (!inp.throttle && Math.abs(S.v) < 0.05 * U) S.v = 0;
    // Less lock at speed, and the wheels ease to their angle.
    S.steer = damp(S.steer, inp.steer * DRIVE.steerMax * (1 - 0.72 * Math.min(1, Math.abs(S.v) / top)), 7, dt);
    // The tyres only hold so much: past the grip limit the car runs wide instead of pivoting (6 g without it).
    const ask = S.v / DRIVE.wheelbase * Math.tan(S.steer * rad), hold = DRIVE.grip * 9.81 * U / Math.max(Math.abs(S.v), 1);
    const yawRate = Math.max(-hold, Math.min(hold, ask));
    S.yaw += yawRate * dt; S.x += Math.cos(S.yaw) * S.v * dt; S.z -= Math.sin(S.yaw) * S.v * dt;
    S.spin += S.v / DRIVE.wheels[0].radius * dt;
    S.ax = damp(S.ax, (S.v - v0) / dt / U, 12, dt); S.ay = damp(S.ay, S.v * yawRate / U, 12, dt);
    // Sprung body: pitch up under power, dive under brakes, lean out of the turn, squat a little with either.
    const spring = (x, vel, target) => { const a = -DRIVE.spring * (x - target) - DRIVE.damper * vel; return [x + (vel + a * dt) * dt, vel + a * dt]; };
    // Capped: a road car pitches about a degree and rolls about two, however hard it is driven (uncapped, braking
    // lifted the tail by 23 cm).
    const cap = (v, m) => Math.max(-m, Math.min(m, v));
    [S.pitch, S.pitchV] = spring(S.pitch, S.pitchV, cap(S.ax / 9.81 * DRIVE.squat, DRIVE.pitchMax));
    [S.roll, S.rollV] = spring(S.roll, S.rollV, cap(S.ay / 9.81 * DRIVE.roll, DRIVE.rollMax));
    [S.heave, S.heaveV] = spring(S.heave, S.heaveV, -Math.min(1.5, Math.abs(S.ax) / 9.81 + Math.abs(S.ay) / 9.81) * DRIVE.heave * U);
  }

  const STEP = 1 / 120;
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min((now - last) / 1000, 0.05); last = now;
    const auto = window.GT_AUTO; // a lab hook: { throttle, steer } drives without keys
    if (state === 'drive' || auto) {
      const k = (a, b) => (keys.has(a) || keys.has(b) ? 1 : 0);
      const inp = auto || { throttle: k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown'), steer: k('KeyA', 'ArrowLeft') - k('KeyD', 'ArrowRight'), hand: keys.has('Space') };
      acc += dt; while (acc >= STEP) { simulate(STEP, inp); acc -= STEP; }
      vis.x = damp(vis.x, S.x, 25, dt); vis.z = damp(vis.z, S.z, 25, dt); vis.yaw = damp(vis.yaw, S.yaw, 25, dt);
      const yawDeg = vis.yaw / rad;
      spline.updateObject(root.id, { position: { x: R0[0] + vis.x, y: R0[1], z: R0[2] + vis.z }, rotation: { x: 0, y: yawDeg, z: 0 } });
      // Bump stops: a pitching or rolling body comes down on the loaded wheels. When a corner uses up its travel the
      // body is lifted by the excess, so it pivots on that wheel instead of sinking through it (the tyre came out
      // through the bonnet under braking: 8 cm of dive at the axle for a 2.5 cm arch gap).
      const sp = Math.sin(S.pitch * rad), sr = Math.sin(S.roll * rad);
      const low = Math.min(...DRIVE.wheels.map((w) => S.heave + w.x * sp - w.z * sr));
      S.lift = Math.max(0, -DRIVE.bump - low);
      spline.updateObject(body.id, { position: { x: B0[0], y: B0[1] + S.heave + S.lift, z: B0[2] }, rotation: { x: S.roll, y: 0, z: S.pitch } });
      DRIVE.wheels.forEach((w, i) => {
        if (w.front) spline.updateObject(hubs[i].id, { rotation: { x: 0, y: S.steer, z: 0 } });
        spline.updateObject(spins[i].id, { rotation: { x: 0, y: 0, z: -S.spin / rad % 360 } });
      });
      if (CAR.pose) CAR.pose.value.set(R0[0] + vis.x, R0[1], R0[2] + vis.z, vis.yaw);
      if (audio) {
        const f = Math.abs(S.v) / (DRIVE.top * U), gear = Math.min(4, Math.floor(f * 5)), rpm = f < 0.01 ? 0.1 : 0.3 + 0.7 * (f * 5 - gear) * (gear < 4 ? 1 : 0.999);
        const t = audio.ctx.currentTime, hz = 48 + 130 * rpm;
        audio.o1.frequency.setTargetAtTime(hz, t, 0.04); audio.o2.frequency.setTargetAtTime(hz * 1.5 * 1.006, t, 0.04);
        audio.lp.frequency.setTargetAtTime(350 + 1500 * rpm, t, 0.05);
        audio.eg.gain.setTargetAtTime(0.25 + 0.55 * Math.max(0, inp.throttle), t, 0.06); audio.ng.gain.setTargetAtTime(0.5 * f * f, t, 0.1);
        hudT += dt;
        if (hudT > 0.1) { hudT = 0; document.getElementById('gt-speed').textContent = Math.round(Math.abs(S.v) / U * 3.6); document.getElementById('gt-gear').textContent = S.v < -0.01 ? 'R' : f < 0.01 ? 'N' : gear + 1; }
      } else {
        hudT += dt;
        if (hudT > 0.1) { hudT = 0; document.getElementById('gt-speed').textContent = Math.round(Math.abs(S.v) / U * 3.6); }
      }
    }
    // Camera: eased toward its orbit point, which swings behind the car's heading while it drives, aimed at the car.
    if (!window.GT_HOLD) {
      view.head = damp(view.head, vis.yaw / rad, state === 'drive' || auto ? DRIVE.chase : 0, dt);
      const a = (view.az - view.head) * rad, e = view.el * rad, tx = R0[0] + vis.x, ty = R0[1], tz = R0[2] + vis.z;
      const goal = [view.dist * Math.cos(e) * Math.cos(a), view.dist * Math.sin(e), view.dist * Math.cos(e) * Math.sin(a)];
      // The orbit OFFSET is eased, not the camera's world position: an eased position falls behind a fast car, which
      // then grows in the frame and leaves it (measured: 1562 px wide at speed for 1282 px parked).
      const rate = state === 'drive' || auto ? 10 : 30;
      camPos = camPos ? camPos.map((c, i) => damp(c, goal[i], rate, dt)) : goal;
      const pos = [tx + camPos[0], ty + camPos[1], tz + camPos[2]];
      spline.updateObject(cam.id, { position: { x: pos[0], y: pos[1], z: pos[2] }, rotation: aim(pos, [tx, ty, tz]) });
    }
  }
  setState('show');
  requestAnimationFrame(frame);
}
`;
}
