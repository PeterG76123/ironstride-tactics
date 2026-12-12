// Fixed emplacements, built in code: the Sentry gun turret, the Spire missile tower and the
// Citadel bunker. Grey armour over concrete, yellow-and-black hazard bands, a red sensor lens.
// Each faces +z with its base on y = 0. Joints: head (the part that turns and tilts) and
// barrels (recoil). Clips: Idle (a slow sensor sweep), Shoot, HitRecieve_1, Death; Walk and
// Run are copies of Idle so nothing breaks if something asks a turret to move.
import * as THREE from 'three';
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js';
import { mergeStatic } from './thresher.js';

function kit() {
  const M = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.75, metalness: 0.25, flatShading: true, ...o });
  const mats = {
    armor: M(0x6f757b, { metalness: 0.45, roughness: 0.55 }), dark: M(0x34383c, { metalness: 0.5, roughness: 0.6 }),
    concrete: M(0x6e6b64, { roughness: 0.95, metalness: 0.02 }), gun: M(0x2e3134, { metalness: 0.85, roughness: 0.35 }),
    hole: M(0x0a0b0c, { roughness: 0.9, metalness: 0.1 }), yellow: M(0xe0b228, { roughness: 0.6 }), black: M(0x17181a, { roughness: 0.7 }),
    lens: M(0x2a0808, { emissive: 0xff3b3b, emissiveIntensity: 1.6 }), glass: M(0x16222a, { metalness: 0.9, roughness: 0.1, emissive: 0x30505a, emissiveIntensity: 0.3 }),
  };
  mats.lens.userData.glow = mats.glass.userData.glow = true;
  for (const k of ['gun', 'hole']) mats[k].userData.clean = true;
  const box = (w, h, d, m) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  const cyl = (rt, rb, h, m, seg = 14) => new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m);
  const cylZ = (rt, rb, h, m, seg = 12) => new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg).rotateX(Math.PI / 2), m);
  const hull = (pts, m) => new THREE.Mesh(new ConvexGeometry(pts.map(([x, y, z]) => new THREE.Vector3(x, y, z))), m);
  const mirror = (pts) => pts.flatMap(([x, y, z]) => (x ? [[x, y, z], [-x, y, z]] : [[x, y, z]]));
  const node = (name, parent, x = 0, y = 0, z = 0) => { const g = new THREE.Group(); g.name = name; g.position.set(x, y, z); parent.add(g); return g; };
  const put = (mesh, parent, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { mesh.position.set(x, y, z); mesh.rotation.set(rx, ry, rz); mesh.castShadow = true; mesh.receiveShadow = true; parent.add(mesh); return mesh; };
  // a band of diagonal hazard stripes around a cylinder (radius r, at height y)
  const hazardRing = (parent, r, y, h, n = 16) => {
    put(cyl(r, r, h, mats.yellow, n * 2), parent, 0, y, 0);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      put(box(0.03 * r / 0.3, h * 1.05, 0.012, mats.black), parent, Math.sin(a) * (r + 0.004), y, Math.cos(a) * (r + 0.004), 0, a, 0.6);
    }
  };
  // a straight band of hazard stripes on a flat face facing +z
  const hazardBand = (parent, w, h, x, y, z, ry = 0) => {
    const g = node('hz', parent, x, y, z); g.rotation.y = ry;
    put(box(w, h, 0.012, mats.yellow), g);
    const n = Math.max(3, Math.round(w / 0.07));
    for (let i = 0; i < n; i++) put(box(0.026, h * 1.25, 0.014, mats.black), g, -w / 2 + (i + 0.5) * (w / n), 0, 0.002, 0, 0, 0.62);
    // trim the stripes that poke out: frame strips top and bottom
    put(box(w + 0.01, 0.012, 0.018, mats.dark), g, 0, h / 2 + 0.004, 0);
    put(box(w + 0.01, 0.012, 0.018, mats.dark), g, 0, -h / 2 - 0.004, 0);
  };
  const bolts = (parent, r, y, n, m = mats.dark) => { for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2 + 0.2; put(cyl(0.012, 0.012, 0.014, m, 6), parent, Math.sin(a) * r, y, Math.cos(a) * r); } };
  return { mats, box, cyl, cylZ, hull, mirror, node, put, hazardRing, hazardBand, bolts };
}

// ---------------------------------------------------------------- STY-1 Sentry
export function buildSentry() {
  const K = kit(), { mats, box, cyl, cylZ, hull, mirror, node, put } = K;
  const root = new THREE.Group(); root.name = 'Sentry';
  // stepped concrete plinth, then an armoured hexagonal base with a hazard band
  put(cyl(0.36, 0.4, 0.07, mats.concrete, 6), root, 0, 0.035, 0, 0, Math.PI / 6, 0);
  put(cyl(0.3, 0.33, 0.14, mats.armor, 6), root, 0, 0.14, 0, 0, Math.PI / 6, 0);
  K.hazardRing(root, 0.3, 0.17, 0.045, 12);
  K.bolts(root, 0.27, 0.215, 8);
  // vents on the base sides
  for (const a of [Math.PI / 2, -Math.PI / 2, Math.PI]) for (let k = 0; k < 3; k++) put(box(0.1, 0.008, 0.01, mats.hole), root, Math.sin(a) * 0.29, 0.1 + k * 0.016, Math.cos(a) * 0.29, 0, a, 0);
  put(cyl(0.17, 0.2, 0.06, mats.dark), root, 0, 0.24, 0); // turning ring
  const head = node('head', root, 0, 0.3, 0);
  // the gun housing: a low angular hull with a sloped glacis
  put(hull(mirror([[0.17, -0.04, 0.16], [0.17, 0.05, 0.1], [0.12, 0.11, 0.02], [0.2, -0.04, -0.14], [0.18, 0.07, -0.16], [0.1, 0.11, -0.12]]), mats.armor), head);
  put(hull(mirror([[0.12, 0.06, 0.13], [0.13, -0.035, 0.175], [0.13, -0.02, 0.17]]), mats.dark), head); // mantlet
  // side cheek plates
  for (const s of [1, -1]) {
    put(hull([[0.2, -0.04, 0.1], [0.215, 0.04, 0.06], [0.215, 0.04, -0.12], [0.2, -0.04, -0.14], [0.17, 0.05, 0.08], [0.17, -0.04, -0.14]].map(([x, y, z]) => [x * s, y, z]), mats.dark), head);
  }
  // the two laser barrels, recoiling together
  const barrels = node('barrels', head, 0, 0.01, 0.16);
  for (const s of [1, -1]) {
    put(cylZ(0.03, 0.034, 0.08, mats.gun), barrels, s * 0.075, 0, 0.03);
    put(cylZ(0.017, 0.02, 0.2, mats.gun), barrels, s * 0.075, 0, 0.16);
    put(cylZ(0.024, 0.024, 0.03, mats.dark), barrels, s * 0.075, 0, 0.2);
    put(cylZ(0.022, 0.022, 0.02, mats.dark), barrels, s * 0.075, 0, 0.26);
    put(cylZ(0.009, 0.009, 0.01, mats.hole), barrels, s * 0.075, 0, 0.27);
  }
  // sensor block on top with a red lens, plus a whip antenna at the back
  put(box(0.11, 0.05, 0.08, mats.dark), head, 0, 0.135, 0.0);
  put(cylZ(0.022, 0.022, 0.01, mats.lens), head, 0, 0.135, 0.045);
  put(box(0.09, 0.012, 0.06, mats.armor), head, 0, 0.166, -0.005);
  put(cyl(0.005, 0.006, 0.22, mats.gun, 5), head, -0.12, 0.2, -0.12);
  put(cyl(0.012, 0.012, 0.02, mats.dark, 6), head, -0.12, 0.1, -0.12);
  K.hazardBand(head, 0.16, 0.03, 0, 0.02, -0.17, Math.PI);
  mergeStatic(root);
  root.userData.clips = turretClips({ headY: head.position.y, barZ: barrels.position.z, sweep: 0.35, recoil: 0.04, fire: 2 });
  return root;
}

// ---------------------------------------------------------------- SPR-2 Spire
export function buildSpire() {
  const K = kit(), { mats, box, cyl, cylZ, hull, mirror, node, put } = K;
  const root = new THREE.Group(); root.name = 'Spire';
  put(cyl(0.3, 0.34, 0.07, mats.concrete, 8), root, 0, 0.035, 0, 0, Math.PI / 8, 0);
  // a tapering four-sided tower with corner ribs
  put(hull(mirror([[0.2, 0.07, 0.2], [0.2, 0.07, -0.2], [0.12, 0.62, 0.12], [0.12, 0.62, -0.12]]), mats.armor), root);
  for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) put(hull([[0.2 * x, 0.07, 0.2 * z], [0.125 * x, 0.62, 0.125 * z], [0.18 * x, 0.07, 0.22 * z], [0.22 * x, 0.07, 0.18 * z], [0.11 * x, 0.62, 0.135 * z], [0.135 * x, 0.62, 0.11 * z]], mats.dark), root);
  K.hazardBand(root, 0.3, 0.05, 0, 0.12, 0.203);
  K.hazardBand(root, 0.3, 0.05, 0, 0.12, -0.203, Math.PI);
  // a hatch and service ladder on the front face
  put(box(0.09, 0.14, 0.01, mats.dark), root, 0, 0.26, 0.175, -0.13, 0, 0);
  for (let k = 0; k < 5; k++) put(box(0.07, 0.006, 0.012, mats.gun), root, 0, 0.36 + k * 0.045, 0.16 - k * 0.0065);
  put(cyl(0.15, 0.17, 0.05, mats.dark), root, 0, 0.645, 0); // turning ring
  const head = node('head', root, 0, 0.67, 0);
  // the launcher cradle: a central sensor body with a missile box either side
  put(hull(mirror([[0.08, 0, 0.1], [0.07, 0.12, 0.08], [0.09, 0, -0.11], [0.08, 0.12, -0.1], [0.05, 0.16, 0]]), mats.armor), head);
  put(cylZ(0.026, 0.026, 0.012, mats.lens), head, 0, 0.09, 0.098);
  put(box(0.03, 0.05, 0.03, mats.dark), head, 0, 0.18, -0.03);
  put(cyl(0.006, 0.007, 0.18, mats.gun, 5), head, 0.02, 0.27, -0.05);
  const barrels = node('barrels', head, 0, 0.07, 0);
  for (const s of [1, -1]) {
    const pod = node('pod', barrels, s * 0.17, 0, 0);
    put(box(0.14, 0.15, 0.24, mats.armor), pod);
    put(box(0.145, 0.03, 0.245, mats.yellow), pod, 0, 0.06, 0);
    for (let i = 0; i < 6; i++) put(box(0.02, 0.03, 0.247, mats.black), pod, -0.06 + i * 0.024, 0.06, 0, 0, 0, 0.6);
    // 2 x 3 tubes in a recessed face
    put(box(0.12, 0.11, 0.01, mats.dark), pod, 0, -0.01, 0.12);
    for (let r = 0; r < 2; r++) for (let c = 0; c < 3; c++) put(cylZ(0.016, 0.016, 0.012, mats.hole, 8), pod, (c - 1) * 0.036, -0.03 + r * 0.04, 0.124);
    put(box(0.04, 0.05, 0.05, mats.dark), pod, -s * 0.085, 0, 0); // trunnion
  }
  mergeStatic(root);
  root.userData.clips = turretClips({ headY: head.position.y, barZ: barrels.position.z, sweep: 0.45, recoil: 0.025, fire: 2, tilt: -0.04 });
  return root;
}

// ---------------------------------------------------------------- CTD-3 Citadel
export function buildCitadel() {
  const K = kit(), { mats, box, cyl, cylZ, hull, mirror, node, put } = K;
  const root = new THREE.Group(); root.name = 'Citadel';
  // a low, sloped concrete casemate with firing slits and hazard bands on the corners
  put(hull(mirror([[0.42, 0, 0.36], [0.42, 0, -0.36], [0.33, 0.2, 0.28], [0.33, 0.2, -0.28]]), mats.concrete), root);
  put(hull(mirror([[0.335, 0.19, 0.285], [0.335, 0.19, -0.285], [0.3, 0.225, 0.25], [0.3, 0.225, -0.25]]), mats.armor), root);
  for (const s of [1, -1]) {
    put(box(0.2, 0.025, 0.01, mats.hole), root, s * 0.18, 0.12, 0.33, -0.42, 0, 0); // firing slits
    put(box(0.012, 0.15, 0.3, mats.dark), root, s * 0.39, 0.08, 0, 0, 0, s * 0.42); // side armour ribs
  }
  K.hazardBand(root, 0.5, 0.04, 0, 0.035, 0.39);
  K.hazardBand(root, 0.5, 0.04, 0, 0.035, -0.39, Math.PI);
  // sandbag-ish blocks along the front
  for (let i = 0; i < 6; i++) put(box(0.11, 0.05, 0.06, mats.concrete), root, -0.3 + i * 0.12, 0.025, 0.42, 0, (i % 2 ? 0.08 : -0.06), 0);
  put(cyl(0.2, 0.22, 0.04, mats.dark, 18), root, 0, 0.245, 0); // turret ring
  K.bolts(root, 0.19, 0.27, 10);
  const head = node('head', root, 0, 0.27, 0);
  // a wide, flat turret with a long heavy cannon and a laser in each cheek
  put(hull(mirror([[0.2, 0, 0.14], [0.21, 0, -0.18], [0.15, 0.11, 0.08], [0.16, 0.11, -0.16], [0.09, 0.13, -0.05], [0.13, 0.02, 0.2]]), mats.armor), head);
  put(box(0.1, 0.03, 0.06, mats.dark), head, 0.06, 0.135, -0.06); // commander's hatch
  put(cylZ(0.02, 0.02, 0.01, mats.lens), head, -0.09, 0.1, 0.14);
  put(box(0.05, 0.035, 0.05, mats.dark), head, -0.09, 0.1, 0.11);
  const barrels = node('barrels', head, 0, 0.06, 0.18);
  put(cylZ(0.05, 0.06, 0.08, mats.dark), barrels, 0, 0, 0.02); // mantlet collar
  put(cylZ(0.03, 0.034, 0.36, mats.gun), barrels, 0, 0, 0.22);
  put(cylZ(0.042, 0.042, 0.07, mats.gun), barrels, 0, 0, 0.36); // muzzle brake
  for (const s of [1, -1]) put(box(0.012, 0.03, 0.04, mats.hole), barrels, s * 0.043, 0, 0.37);
  put(cylZ(0.02, 0.02, 0.01, mats.hole), barrels, 0, 0, 0.4);
  for (const s of [1, -1]) {
    put(cylZ(0.016, 0.02, 0.13, mats.gun), barrels, s * 0.15, -0.01, 0.06);
    put(cylZ(0.022, 0.022, 0.02, mats.dark), barrels, s * 0.15, -0.01, 0.11);
  }
  K.hazardBand(head, 0.22, 0.025, 0, 0.05, -0.17, Math.PI);
  mergeStatic(root);
  root.userData.clips = turretClips({ headY: head.position.y, barZ: barrels.position.z, sweep: 0.22, recoil: 0.07, fire: 1 });
  return root;
}

// ---------------------------------------------------------------- animation
function clip(name, times, tracks) {
  const kt = [];
  for (const [path, vals] of Object.entries(tracks)) if (vals.length) kt.push(new THREE.NumberKeyframeTrack(path, times, vals));
  return new THREE.AnimationClip(name, times[times.length - 1], kt);
}
function sampled(name, dur, n, fn) {
  const times = Array.from({ length: n + 1 }, (_, i) => (i / n) * dur);
  const tracks = {};
  times.forEach((t, i) => { for (const [k, v] of Object.entries(fn(i / n))) (tracks[k] ||= []).push(v); });
  return clip(name, times, tracks);
}
const ease = (x) => 0.5 - 0.5 * Math.cos(Math.PI * x);
// headY: the head's rest height; sweep: idle scan angle (radians, kept well inside ±90° so clones stay upright); recoil: barrel kick;
// fire: shots per Shoot clip; tilt: rest pitch of the head
function turretClips({ headY, barZ, sweep, recoil, fire, tilt = 0 }) {
  const TAU = Math.PI * 2;
  const base = (p = 0) => ({ 'head.rotation[y]': 0, 'head.rotation[x]': tilt, 'head.position[y]': headY + p, 'barrels.position[z]': barZ, 'head.rotation[z]': 0 });
  const idle = sampled('Idle', 6, 48, (p) => ({ ...base(), 'head.rotation[y]': Math.sin(p * TAU) * sweep, 'head.rotation[x]': tilt + Math.sin(p * TAU * 2) * 0.03 }));
  const walk = idle.clone(); walk.name = 'Walk';
  const run = idle.clone(); run.name = 'Run';
  // settle to dead ahead, then kick back once per shot
  const shoot = sampled('Shoot', 1.0, 40, (p) => {
    let k = 0;
    for (let i = 0; i < fire; i++) { const a = 0.2 + i * 0.22; if (p > a && p < a + 0.18) k = Math.max(k, Math.sin(((p - a) / 0.18) * Math.PI) * (1 - (p - a) / 0.18 * 0.4)); }
    return { ...base(), 'head.rotation[x]': tilt - 0.04 * k, 'barrels.position[z]': barZ - recoil * k };
  });
  const hit = sampled('HitRecieve_1', 0.5, 12, (p) => {
    const j = Math.sin(Math.min(1, p / 0.3) * Math.PI) * (1 - p);
    return { ...base(), 'head.rotation[z]': 0.08 * j * Math.sin(p * 30), 'head.rotation[x]': tilt + 0.06 * j, 'head.position[y]': headY - 0.01 * j };
  });
  // the head lurches, sags forward and drops onto the ring
  const death = sampled('Death', 1.6, 20, (p) => {
    const k = ease(Math.min(1, p / 0.8));
    return { ...base(-0.04 * k), 'head.rotation[x]': tilt + 0.32 * k, 'head.rotation[z]': 0.18 * k, 'head.rotation[y]': 0.25 * k, 'barrels.position[z]': barZ - recoil * 1.5 * k };
  });
  return [idle, walk, run, shoot, hit, death];
}
