// Running gear. Rear: axletree, bolster up to the floor, the reach forward to the kingpin (gear). Front: axletree,
// lower bolster, turntable ring, hounds and pole, all turning about the kingpin (steer); upper bolster (body).
function gear() {
  const ax = mk(), rb = mk(), reach = mk(), fax = mk(), fb = mk(), ub = mk(), ring = mk(), hounds = mk(), pole = mk(), B = BED, K = STEER.kingpin[0];
  beam(ax, [REAR.x, REAR.r, 0], [0.05, 0.05, REAR.ht - 0.14]);
  beam(rb, [REAR.x, (REAR.r + 0.05 + B.y - B.t / 2) / 2, 0], [0.06, (B.y - B.t / 2 - REAR.r - 0.05) / 2, B.hw]);
  beam(reach, [(REAR.x + 0.06 + K - 0.06) / 2, REAR.r + 0.02, 0], [(K - 0.12 - REAR.x) / 2, 0.04, 0.035]); // from bolster to bolster
  beam(fax, [K, FRONT.r, 0], [0.05, 0.05, FRONT.ht - 0.14]);
  beam(fb, [K, FRONT.r + 0.14, 0], [0.06, 0.09, B.hw - 0.05]);
  rev(ring, [[0, 0.32], [0, 0.36], [0.03, 0.36], [0.03, 0.32], [0, 0.32]], 40, p => [K + p[0], FRONT.r + 0.23 + p[1], p[2]]);
  beam(ub, [K, (FRONT.r + 0.26 + B.y - B.t / 2) / 2, 0], [0.06, (B.y - B.t / 2 - FRONT.r - 0.26) / 2, B.hw]);
  const tip = [K + 2.2, FRONT.r + 0.3, 0], mid = [K + 0.9, FRONT.r + 0.21, 0];
  tube(pole, [[K + 0.06, FRONT.r + 0.15, 0], mid, tip], f => 0.045 - 0.015 * f, 10);
  for (const s of [-1, 1]) tube(hounds, [[K, FRONT.r, s * 0.45], mid], 0.025, 8);
  emit('Rear Axletree', 'Iron', ax, null, 'gear'); emit('Rear Bolster', 'Wood', rb, null, 'gear'); emit('Reach', 'Wood', reach, null, 'gear');
  emit('Front Axletree', 'Iron', fax, null, 'steer'); emit('Front Bolster', 'Wood', fb, null, 'steer'); emit('Turntable', 'Iron', ring, null, 'steer');
  emit('Hounds', 'Wood', hounds, null, 'steer'); emit('Pole', 'Wood', pole, null, 'steer');
  emit('Upper Bolster', 'Wood', ub, null, 'body');
}
gear();
