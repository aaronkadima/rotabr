// Spoked wheels: felloe and iron tyre turned from a profile, staggered spokes mortised into a turned nave. Each wheel
// is emitted at its hub (its own origin), so it spins in place; the left one is the right one mirrored.
function wheel(tag, x, r, ht, nsp) {
  const az = Math.abs(ht), T = p => [x + p[2], r + p[0], az + p[1]]; // local Y is the axle, +Y outboard (a rotation)
  const fel = mk(), tyre = mk(), spk = mk(), hub = mk();
  rev(fel, [[-0.032, r - 0.1], [-0.032, r - 0.012], [0.032, r - 0.012], [0.032, r - 0.1], [-0.032, r - 0.1]], 56, T);
  rev(tyre, [[-0.035, r - 0.01], [-0.035, r], [0.035, r], [0.035, r - 0.01], [-0.035, r - 0.01]], 56, T);
  rev(spk, [[-0.15, 0], [-0.15, 0.07], [-0.08, 0.1, 1], [0, 0.115, 1], [0.075, 0.11]], 20, T);
  for (let k = 0; k < nsp; k++) {
    const a = k / nsp * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), s0 = k % 2 ? 0.02 : -0.02;
    tube(spk, [T([0.1 * c, s0, 0.1 * s]), T([(r - 0.095) * c, 0, (r - 0.095) * s])], f => 0.05 - 0.022 * f, 8);
  }
  rev(hub, [[0.075, 0.105], [0.075, 0.13], [0.12, 0.11, 1], [0.16, 0.07, 1], [0.175, 0]], 20, T);
  const at = [x, r, ht];
  put(tag, 'Felloe', 'Wood', fel, at, ht); put(tag, 'Tyre', 'Iron', tyre, at, ht);
  put(tag, 'Spokes', 'Wood', spk, at, ht); put(tag, 'Hub', 'Iron', hub, at, ht);
}
function put(tag, n, mat, m, at, ht) { emit('Wheel ' + tag + ' ' + n, mat, ht < 0 ? mirZ(m) : m, at, 'wheel ' + tag); }
function pair(tag, W) { wheel(tag + 'R', W.x, W.r, W.ht, W.spokes); wheel(tag + 'L', W.x, W.r, -W.ht, W.spokes); }
pair('R', REAR);
pair('F', FRONT);
