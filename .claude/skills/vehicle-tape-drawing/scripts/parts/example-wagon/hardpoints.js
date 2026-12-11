// Example design: a two-axle farm wagon, 4.1 m with its pole. Metres, +X forward, +Y up, +Z right, origin on the
// ground under the middle of the bed. Copy this folder, measure your reference, change the numbers, add parts.
const PREFIX = 'Wagon ', UNIT = 50; // 50 Spline units per metre
// One shared asset per material: metals as conductors (metalness 1, the tint in the colour), wood and paint matte.
const MATERIALS = {
  Wood: { color: '#7a5233', roughness: 0.72, metalness: 0 },
  Paint: { color: '#4b5d3a', roughness: 0.55, metalness: 0 },
  Iron: { color: '#4a4744', roughness: 0.42, metalness: 1 },
};
// Hard points, measured on the side and rear elevations of the reference (here: invented).
const BED = { x0: -1.5, x1: 1.3, y: 0.95, hw: 0.55, side: 0.32, t: 0.04 }; // floor height, half width, board height
const REAR = { x: -1.0, r: 0.55, ht: 0.78, spokes: 14 }; // axle x, wheel radius, hub's distance from the centre line
// The front wheels are smaller so they turn under the bed (audit: at full lock they reached the stakes).
const FRONT = { x: 0.95, r: 0.40, ht: 0.74, spokes: 12 };
// What turns: these wheel groups and every mesh tagged 'steer', about a vertical axis through the kingpin (x, z).
const STEER = { wheels: ['FL', 'FR'], kingpin: [0.95, 0], lock: 30 };
// Joints that are meant to be buried (pairs of name fragments): the audit does not report them.
const JOINTS = [['Spokes', 'Felloe'], ['Hub', 'Spokes'], ['Tyre', 'Felloe'], ['Boards', 'Floor'], ['Stakes', 'Boards'], ['Hounds', 'Axletree'],
  ['Hounds', 'Pole'], ['Pole', 'Bolster'], ['Reach', 'Axletree'], ['Bolster', 'Axletree'], ['Bolster', 'Floor'], ['Turntable', 'Bolster']];
