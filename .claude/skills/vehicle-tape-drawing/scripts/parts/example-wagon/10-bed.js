// The bed: floor planks along the wagon, painted side and end boards, iron stakes. Rides on the bolsters (body).
function bed() {
  const floor = mk(), boards = mk(), stakes = mk(), B = BED, L = (B.x1 - B.x0) / 2, cx = (B.x0 + B.x1) / 2, w = B.hw / 6;
  for (let k = 0; k < 6; k++) beam(floor, [cx, B.y, -B.hw + (2 * k + 1) * w], [L, B.t / 2, w - 0.004]);
  for (const s of [-1, 1]) beam(boards, [cx, B.y + B.side / 2, s * (B.hw + B.t / 2)], [L, B.side / 2, B.t / 2]);
  for (const s of [-1, 1]) beam(boards, [s > 0 ? B.x1 - B.t / 2 : B.x0 + B.t / 2, B.y + B.side / 2, 0], [B.t / 2, B.side / 2, B.hw]);
  for (let k = 0; k < 5; k++) for (const s of [-1, 1]) beam(stakes, [B.x0 + 0.2 + k * (2 * L - 0.4) / 4, B.y + B.side / 2 + 0.01, s * (B.hw + B.t + 0.02)], [0.025, B.side / 2 + 0.05, 0.02]);
  emit('Bed Floor', 'Wood', floor, null, 'body');
  emit('Bed Boards', 'Paint', boards, null, 'body');
  emit('Bed Stakes', 'Iron', stakes, null, 'body');
}
bed();
