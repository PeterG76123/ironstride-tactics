// Per-mech armor diagrams ("paper dolls"). Each mech's eight hit locations are drawn as the
// parts they really are on that mech (wheels, launcher racks, a scorpion's tail...), in a
// 74 x 92 box, the mech's own left on the diagram's left. Used by the battle unit panel, the
// dossier and the Mech Lab. ADD ONE FOR EVERY NEW MECH (see also tools/spin for its turntable).
//
// Primitives: ['r', x, y, w, h, rx] rect · ['p', 'x,y x,y ...'] polygon · ['e', cx, cy, rx, ry]
// ellipse · ['c', cx, cy, r] circle. The first primitive of a location is its main part: its
// label and the Mech Lab leader line attach there. A location given only on the left (LT, LA,
// LL) is mirrored to the right unless the right is given too. `top` lists locations drawn last
// (parts that sit on top of the body); `at` moves a location's label; `bare` locations get no label.
import { LOC_NAMES } from '../engine/unit.js';

const W = 74;
const ORDER = ['LL', 'RL', 'LA', 'RA', 'LT', 'RT', 'CT', 'HD'];
const mirrorPrim = (q) => {
  if (q[0] === 'r') return ['r', W - q[1] - q[3], q[2], q[3], q[4], q[5]];
  if (q[0] === 'p') return ['p', q[1].split(' ').map((pt) => { const [x, y] = pt.split(','); return `${+(W - x).toFixed(2)},${y}`; }).join(' ')];
  if (q[0] === 'e') return ['e', W - q[1], q[2], q[3], q[4]];
  if (q[0] === 'c') return ['c', W - q[1], q[2], q[3]];
  return q;
};
// a thin strut between two points, as a polygon (legs and booms seen from above)
const strut = (x1, y1, x2, y2, t = 3) => {
  const dx = x2 - x1, dy = y2 - y1, l = Math.hypot(dx, dy) || 1, nx = (-dy / l) * (t / 2), ny = (dx / l) * (t / 2);
  const f = (v) => +v.toFixed(2);
  return ['p', `${f(x1 + nx)},${f(y1 + ny)} ${f(x2 + nx)},${f(y2 + ny)} ${f(x2 - nx)},${f(y2 - ny)} ${f(x1 - nx)},${f(y1 - ny)}`];
};

const DEFAULT = {
  HD: [['r', 29, 2, 16, 12, 3]], CT: [['r', 25, 16, 24, 30, 3]], LT: [['r', 11, 18, 13, 26, 3]],
  LA: [['r', 1, 20, 9, 34, 3]], LL: [['r', 21, 48, 14, 42, 3]],
};

const SPEC = {
  // SKT-2 Skitter: a tall sensor pod on two splayed bird legs, no arms
  skitter: {
    HD: [['r', 24, 2, 26, 9, 4]],
    CT: [['r', 21, 11, 32, 40, 11]],
    LT: [['r', 13, 20, 8, 24, 3]],
    LL: [['p', '21,46 29,48 20,66 25,86 27,90 15,90 16,86 12,66'], ['r', 13, 86, 16, 4, 2]],
  },
  // DRF-25 Drifter: a rover body, sensor mast, rocket pod, side guns and wheels
  drifter: {
    HD: [['r', 14, 4, 13, 8, 2], ['r', 19, 12, 3, 17, 1]],
    CT: [['r', 22, 28, 30, 30, 4]],
    LT: [['r', 13, 31, 9, 25, 3]],
    RT: [['r', 52, 31, 9, 25, 3], ['c', 54, 18, 8]],
    LA: [['r', 4, 34, 8, 14, 2]],
    LL: [['c', 18, 76, 11], ['r', 14, 59, 10, 8, 2]],
  },
  // GRD-30 Grinder: a rounded body with a big window, rocket pod on the left shoulder, gun arms, three-part legs
  needle: {
    HD: [['r', 28, 17, 18, 11, 3]],
    CT: [['r', 18, 13, 38, 33, 9]],
    LT: [['r', 9, 15, 10, 15, 3], ['c', 11, 7, 6.5]],
    RT: [['r', 55, 15, 10, 15, 3]],
    LA: [['r', 1, 29, 9, 25, 3]],
    LL: [['r', 21, 48, 13, 19, 3], ['r', 22, 67, 11, 14, 2], ['r', 19, 82, 16, 7, 2]],
  },
  // BRC-30 Breacher, seen from above (front at the top): chassis, sensor head, flank armour,
  // the ion pod on its left, the cannon arm along its deck, two legs a side
  breacher: {
    HD: [['r', 27, 10, 20, 11, 4]],
    CT: [['r', 25, 21, 24, 52, 5]],
    LT: [['r', 19, 27, 6, 40, 2]],
    RT: [['r', 49, 27, 6, 40, 2], ['r', 56, 33, 10, 14, 2]],
    LA: [['r', 11, 31, 7, 28, 2], ['r', 13, 17, 3, 14, 1]],
    RA: [['r', 33, 34, 8, 26, 2], ['r', 34, 4, 6, 30, 2]],
    LL: [['r', 8, 15, 10, 13, 3], ['r', 8, 63, 10, 13, 3]],
    top: ['RA'], // the arm lies on the deck, over the chassis
    at: { CT: [37, 66] },
  },
  // VSP-3 Vesper: a slender frame, small head, long arms, bird legs
  vesper: {
    HD: [['c', 37, 8, 5.5]],
    CT: [['p', '27,15 47,15 43,43 31,43']],
    LT: [['r', 18, 15, 9, 12, 3]],
    LA: [['r', 10, 18, 7, 36, 3]],
    LL: [['p', '28,45 35,45 31,66 35,88 29,90 24,66']],
  },
  // GLT-35 Glint: a boxy body with the glazed cockpit in the chest, rocket pods by the head
  glint: {
    HD: [['r', 28, 16, 18, 15, 4]],
    CT: [['r', 21, 13, 32, 32, 4]],
    LT: [['r', 10, 11, 11, 15, 3]],
    LA: [['r', 3, 27, 7, 28, 3]],
    LL: [['r', 22, 47, 12, 23, 3], ['r', 23, 70, 11, 13, 2], ['r', 20, 83, 16, 6, 2]],
  },
  // CLD-65 Cloudburst: an egg body with its cockpit nose, two launcher boxes a side, reverse-knee legs
  halberd: {
    HD: [['e', 37, 36, 8, 6.5]],
    CT: [['e', 37, 29, 13, 17]],
    LT: [['e', 25, 29, 8, 13]],
    LA: [['r', 1, 13, 14, 14, 2], ['r', 1, 29, 14, 14, 2]],
    LL: [['r', 23, 49, 11, 15, 3], ['c', 28.5, 66, 5], ['r', 25, 70, 8, 13, 2], ['r', 21, 84, 15, 6, 2]],
  },
  // BND-5J Bounder: a tall box body with the head on top, side arms, big legs and feet
  bounder: {
    HD: [['r', 29, 2, 16, 11, 2]],
    CT: [['r', 25, 13, 24, 37, 3]],
    LT: [['r', 14, 15, 11, 33, 3]],
    LA: [['r', 4, 19, 9, 28, 3]],
    LL: [['r', 19, 52, 15, 24, 3], ['r', 17, 76, 18, 12, 3]],
  },
  // MST-55 Mastiff: a rounded body with a pointed cockpit prow, the autocannon turret on top
  mantis: {
    HD: [['p', '37,20 45,30 37,43 29,30']],
    CT: [['e', 37, 30, 13, 16]],
    LT: [['e', 22, 29, 8, 13]],
    RT: [['e', 52, 29, 8, 13], ['r', 40, 4, 15, 9, 2], ['r', 54, 6, 14, 3, 1]],
    LA: [['r', 2, 22, 10, 26, 3]],
    LL: [['r', 21, 47, 13, 33, 3], ['r', 19, 81, 17, 8, 2]],
  },
  // ARB-55 Arbiter: a wide armoured body with a visor slit, gun arms, bird legs
  arbiter: {
    HD: [['r', 24, 18, 26, 7, 2]],
    CT: [['r', 21, 12, 32, 30, 4]],
    LT: [['r', 10, 14, 11, 26, 3]],
    LA: [['r', 1, 20, 8, 28, 3]],
    LL: [['p', '19,44 30,44 26,64 30,86 32,90 19,90 21,86 16,64']],
  },
  // RDG-75 Ridgeback: a round body with its beaked nose, a launcher rack on each shoulder, long gun arms, bird legs
  ridgeback: {
    HD: [['e', 37, 34, 8, 6]],
    CT: [['e', 37, 26, 14, 16]],
    LT: [['r', 10, 6, 13, 10, 2], ['r', 15, 16, 9, 18, 3]],
    LA: [['r', 1, 20, 9, 30, 3]],
    LL: [['p', '19,44 30,44 26,64 30,86 32,90 19,90 21,86 16,64']],
  },
  // BST-2C Bastion: small head, big shoulders, a narrow waist, long thin legs, hands
  bastion: {
    HD: [['r', 31, 2, 12, 10, 3]],
    CT: [['p', '24,13 50,13 45,43 29,43']],
    LT: [['r', 10, 11, 14, 16, 5]],
    LA: [['r', 4, 27, 8, 28, 3], ['c', 8, 59, 4]],
    LL: [['p', '28,45 35,45 34,88 29,88']],
  },
  // WDN-5 Warden: a wide, low frog tank with a domed cockpit, twin guns a side, short wide legs
  warden: {
    HD: [['e', 37, 24, 10, 9]],
    CT: [['r', 18, 30, 38, 26, 5]],
    LT: [['r', 6, 32, 12, 22, 4]],
    LA: [['r', 2, 16, 15, 12, 3]],
    LL: [['r', 13, 58, 13, 16, 3], ['r', 9, 74, 20, 8, 3]],
  },
  // RVG-1X Ravager: a hunched round body, heavy shoulders and arms
  ravager: {
    HD: [['r', 31, 8, 12, 8, 3]],
    CT: [['e', 37, 28, 15, 15]],
    LT: [['e', 19, 22, 8, 10]],
    LA: [['r', 3, 28, 11, 30, 5]],
    LL: [['r', 23, 45, 12, 26, 3], ['r', 21, 71, 13, 17, 2]],
  },
  // TLS-90 Telson, seen from above (front at the top): body and cockpit, the turret on its
  // back, gun arms where the pincers would be, four legs a side, the tail cannon behind
  monolith: {
    HD: [['p', '31,15 43,15 47,24 27,24']],
    CT: [['p', '27,24 47,24 50,36 47,54 43,64 31,64 27,54 24,36']],
    LT: [['r', 29, 30, 16, 12, 3]],
    RT: [['r', 33, 65, 8, 6, 2], ['r', 33, 72, 8, 6, 2], ['r', 33, 79, 8, 5, 2], ['r', 29, 84, 16, 7, 2]],
    LA: [['r', 18, 11, 7, 14, 2], ['r', 16, 1, 9, 10, 2]],
    LL: [strut(26, 30, 7, 20), strut(25, 38, 4, 35), strut(25, 46, 4, 51), strut(27, 54, 8, 66)],
    top: ['LT'], // the turret sits on the body's back
    at: { CT: [37, 54] }, // label the body below the turret
    bare: ['LL', 'RL'], // legs too thin to carry a label
  },
  // RMP-95 Rampart: a huge armoured box, the siege cannon on its right, launcher towers, stubby legs
  rampart: {
    HD: [['r', 28, 15, 18, 6, 2]],
    CT: [['r', 26, 10, 22, 50, 3]],
    LT: [['r', 15, 10, 11, 50, 3]],
    RT: [['r', 48, 10, 11, 50, 3], ['r', 59, 32, 12, 9, 2]],
    LA: [['r', 2, 6, 11, 42, 2]],
    LL: [['r', 16, 62, 18, 26, 3]],
  },
  // THR-100 Thresher (chassis id 'juggernaut'): a big chest with the cockpit hood on its upper
  // right, the missile box on its left shoulder, tall pointed shoulder shields, a fist on the
  // left arm, the rotary cannon in the right hand, thick legs and wide boots
  juggernaut: {
    HD: [['r', 41, 12, 13, 9, 2]],
    CT: [['r', 20, 14, 34, 31, 4]],
    LT: [['r', 12, 16, 8, 27, 3], ['r', 22, 2, 12, 11, 3]],
    RT: [['r', 54, 16, 8, 27, 3]],
    LA: [['p', '3,6 7,1 10,6 10,30 2,30'], ['r', 3, 31, 8, 20, 3], ['r', 2, 51, 10, 8, 2]],
    RA: [['p', '64,9 67,5 71,9 71,29 64,29'], ['r', 63, 31, 8, 17, 3], ['r', 64, 48, 6, 14, 2]],
    LL: [['r', 21, 47, 13, 28, 3], ['r', 17, 75, 20, 12, 3]],
  },
  // HMF-100 Hammerfall: a massive box body with a visor, missile shoulders, gun arms, heavy legs
  hammerfall: {
    HD: [['r', 26, 15, 22, 8, 2]],
    CT: [['r', 22, 10, 30, 36, 4]],
    LT: [['r', 11, 8, 11, 30, 3]],
    LA: [['r', 2, 18, 8, 32, 3]],
    LL: [['r', 19, 48, 15, 28, 3], ['r', 17, 76, 19, 12, 3]],
  },
  // ---- fixed turrets: drawn from the front. HD is the sensor head, CT the base and core,
  // LT/RT the two gun mounts. No arms, no legs.
  // STY-1 Sentry: twin barrels standing up over a squat housing on a hexagonal base
  sentry: {
    HD: [['r', 25, 22, 24, 15, 4]],
    LT: [['r', 21, 2, 6, 24, 2], ['r', 15, 24, 13, 13, 3]],
    CT: [['p', '14,42 60,42 70,64 62,88 12,88 4,64']],
  },
  // SPR-2 Spire: two missile racks either side of a sensor head, on a tapering tower
  spire: {
    HD: [['r', 29, 4, 16, 22, 3]],
    LT: [['r', 6, 6, 20, 20, 3]],
    CT: [['p', '25,30 49,30 60,88 14,88']],
  },
  // CTD-3 Citadel: a long cannon over a flat turret with a laser either side, on a wide bunker
  citadel: {
    HD: [['r', 21, 26, 32, 16, 6]],
    LT: [['r', 7, 30, 11, 11, 2]],
    CT: [['p', '8,47 66,47 72,88 2,88'], ['r', 34, 3, 6, 22, 2]],
  },
};

// What each part is called on mechs where "arm" or "torso" would be wrong
const NAMES = {
  skitter: { CT: 'Body', HD: 'Sensor Cap', LT: 'Left Side', RT: 'Right Side' },
  drifter: { HD: 'Sensor Mast', CT: 'Body', LT: 'Left Side', RT: 'Missile Side', LA: 'Left Gun', RA: 'Right Gun', LL: 'Left Wheels', RL: 'Right Wheels' },
  breacher: { HD: 'Sensor Head', CT: 'Chassis', LT: 'Left Flank', RT: 'Right Flank', LA: 'Ion Pod', RA: 'Cannon Arm', LL: 'Left Legs', RL: 'Right Legs' },
  halberd: { HD: 'Cockpit Nose', CT: 'Body', LT: 'Left Body', RT: 'Right Body', LA: 'Left Launchers', RA: 'Right Launchers' },
  mantis: { HD: 'Cockpit Prow', RT: 'Right Torso & Turret' },
  ridgeback: { HD: 'Cockpit Nose', CT: 'Body', LT: 'Left Body & Rack', RT: 'Right Body & Rack', LA: 'Left Gun Arm', RA: 'Right Gun Arm' },
  warden: { HD: 'Cockpit Dome', CT: 'Hull', LT: 'Left Hull', RT: 'Right Hull', LA: 'Left Guns', RA: 'Right Guns' },
  monolith: { HD: 'Cockpit', CT: 'Body', LT: 'Turret', RT: 'Tail Cannon', LA: 'Left Gun Arm', RA: 'Right Gun Arm', LL: 'Left Legs', RL: 'Right Legs' },
  juggernaut: { LA: 'Left Arm & Fist', RA: 'Right Arm & Cannon', LT: 'Left Torso & Missiles' },
  rampart: { LA: 'Left Launcher Tower', RA: 'Right Launcher Tower', RT: 'Right Torso & Cannon' },
  sentry: { HD: 'Sensor Head', CT: 'Base & Core', LT: 'Left Laser', RT: 'Right Laser' },
  spire: { HD: 'Sensor Head', CT: 'Tower & Core', LT: 'Left Missile Rack', RT: 'Right Missile Rack' },
  citadel: { HD: 'Turret & Crew', CT: 'Bunker & Cannon', LT: 'Left Laser', RT: 'Right Laser' },
};
export const locName = (chassis, loc) => NAMES[chassis]?.[loc] || LOC_NAMES[loc];

const cache = new Map();
// The diagram for a chassis: { order, shapes: {loc: [prims]} } with the right side filled in
export function dollOf(chassis) {
  if (cache.has(chassis)) return cache.get(chassis);
  const spec = SPEC[chassis] || DEFAULT;
  const shapes = { ...spec };
  for (const [l, r] of [['LT', 'RT'], ['LA', 'RA'], ['LL', 'RL']]) if (spec[l] && !spec[r]) shapes[r] = spec[l].map(mirrorPrim);
  for (const k of ['top', 'at', 'bare']) delete shapes[k];
  const top = spec.top || [];
  const d = { order: [...ORDER.filter((l) => shapes[l] && !top.includes(l)), ...top], shapes, at: spec.at || {}, bare: spec.bare || [] };
  cache.set(chassis, d);
  return d;
}
// bounding box of a list of primitives
export function primBox(prims) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const add = (x, y) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); };
  for (const q of prims) {
    if (q[0] === 'r') { add(q[1], q[2]); add(q[1] + q[3], q[2] + q[4]); }
    else if (q[0] === 'p') for (const pt of q[1].split(' ')) { const [x, y] = pt.split(','); add(+x, +y); }
    else if (q[0] === 'e') { add(q[1] - q[3], q[2] - q[4]); add(q[1] + q[3], q[2] + q[4]); }
    else if (q[0] === 'c') { add(q[1] - q[3], q[2] - q[3]); add(q[1] + q[3], q[2] + q[3]); }
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
// SVG for a list of primitives (the caller's <g> carries fill and stroke)
export function primsSVG(prims) {
  return prims.map((q) => {
    if (q[0] === 'r') return `<rect x="${q[1]}" y="${q[2]}" width="${q[3]}" height="${q[4]}" rx="${q[5] ?? 3}"/>`;
    if (q[0] === 'p') return `<polygon points="${q[1]}" stroke-linejoin="round"/>`;
    if (q[0] === 'e') return `<ellipse cx="${q[1]}" cy="${q[2]}" rx="${q[3]}" ry="${q[4]}"/>`;
    return `<circle cx="${q[1]}" cy="${q[2]}" r="${q[3]}"/>`;
  }).join('');
}
