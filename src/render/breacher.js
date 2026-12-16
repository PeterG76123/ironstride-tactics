// BRC-30 Breacher: a 30-ton light quadruped, inspired by the four-legged utility robots
// used for bomb disposal and inspection (an original design, not a copy of any one).
// A long, low armoured chassis on four legs with backward-pointing knees and rounded
// rubber-padded feet, gunmetal with safety-orange armour; a sloped sensor face with stereo camera pairs and a lidar puck at
// the front; payload rails on the deck carrying a folding two-section manipulator arm
// that ends in a heavy ion cannon; an ion cannon pod on the left flank, a seeker missile
// box on the right, twin laser emitters under the sensor face, a power pack at the rear.
// Faces +z, about 1 unit tall, feet on y = 0. The robot's own left is +x.
// Joints: body, hipFL/FR/RL/RR -> knee -> foot, mast -> boom -> fore -> gun, sensor.
// Clips: Idle, Walk, Run, Shoot, Kick, Punch, Jump, HitRecieve_1, Death.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js';

const C = {
  hull: 0x4a5056, hull2: 0x26292d, panel: 0xd9671f, orange: 0xd9671f, dark: 0x1f2124, joint: 0x4a4e53, accent: 0x111214,
  gun: 0x393c40, glass: 0x0c1418, ion: 0x6fd8ff, lamp: 0xfff0c8, red: 0xff3b2a,
};
// hip height, leg lengths, where the hips sit on the body
export const REST = { bodyY: 0.47, boom: 0.7, fore: 1.05, mast: 0 }; // the cannon is kept level: gun = -(boom + fore)
const L1 = 0.23, L2 = 0.25, FOOT = 0.034, HIP_DY = -0.06;
const HIPS = { FL: [0.19, 0.25], FR: [-0.19, 0.25], RL: [0.19, -0.25], RR: [-0.19, -0.25] };

export function buildBreacher() {
  const M = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, metalness: 0.3, flatShading: true, ...o });
  const mats = {
    hull: M(C.hull), hull2: M(C.hull2), panel: M(C.panel), orange: M(C.orange, { roughness: 0.55 }), dark: M(C.dark, { roughness: 0.75, metalness: 0.4 }),
    joint: M(C.joint, { metalness: 0.75, roughness: 0.35 }), accent: M(C.accent),
    gun: M(C.gun, { metalness: 0.8, roughness: 0.38 }), chrome: M(0xc9ced6, { metalness: 0.95, roughness: 0.2 }),
    rubber: M(0x141516, { roughness: 0.95, metalness: 0, flatShading: false }),
    glass: M(C.glass, { metalness: 0.9, roughness: 0.06, emissive: 0x1c3a48, emissiveIntensity: 0.4 }),
    ion: M(0x0a2030, { emissive: C.ion, emissiveIntensity: 1.6 }),
    lamp: M(0x2a2418, { emissive: C.lamp, emissiveIntensity: 1.4 }),
    red: M(0x2a0a08, { emissive: C.red, emissiveIntensity: 1.2 }),
    vent: M(0x1a1416, { emissive: 0xff6a2a, emissiveIntensity: 0.45 }),
  };
  for (const k of ['glass', 'ion', 'lamp', 'red', 'vent']) mats[k].userData.glow = true;
  for (const k of ['joint', 'chrome', 'gun', 'rubber']) mats[k].userData.clean = true;

  const box = (w, h, d, m) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  const cyl = (rt, rb, h, m, seg = 12) => new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m);
  const cylZ = (rt, rb, h, m, seg = 12) => new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg).rotateX(Math.PI / 2), m);
  const drum = (r, len, m, seg = 14) => new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, seg).rotateZ(Math.PI / 2), m);
  const hull = (pts, m) => new THREE.Mesh(new ConvexGeometry(pts.map(([x, y, z]) => new THREE.Vector3(x, y, z))), m);
  const mirror = (pts) => pts.flatMap(([x, y, z]) => (x ? [[x, y, z], [-x, y, z]] : [[x, y, z]]));
  const node = (name, parent, x = 0, y = 0, z = 0) => { const g = new THREE.Group(); g.name = name; g.position.set(x, y, z); parent.add(g); return g; };
  const put = (mesh, parent, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { mesh.position.set(x, y, z); mesh.rotation.set(rx, ry, rz); mesh.castShadow = true; mesh.receiveShadow = true; parent.add(mesh); return mesh; };
  const grille = (parent, face, w, h, n, x, y, z) => {
    put(box(...(face === 'f' || face === 'b' ? [w, h, 0.004] : face === 't' ? [w, 0.004, h] : [0.004, h, w]), mats.dark), parent, x, y, z);
    for (let i = 0; i < n; i++) {
      const k = -0.5 + (i + 0.5) / n;
      if (face === 't') put(box(w, 0.007, 0.004, mats.joint), parent, x, y + 0.002, z + k * h);
      else put(box(...(face === 'f' || face === 'b' ? [w, 0.004, 0.007] : [0.007, 0.004, w]), mats.joint), parent, x, y + k * h, z);
    }
  };
  // black-and-yellow hazard band
  const hazard = (parent, w, x, y, z, ry = 0) => {
    const g = node('hz', parent, x, y, z); g.rotation.y = ry;
    put(box(w, 0.018, 0.004, mats.panel), g);
    for (let i = 0; i < Math.floor(w / 0.018); i++) put(box(0.006, 0.02, 0.005, mats.accent), g, -w / 2 + 0.01 + i * 0.018, 0, 0.0005, 0, 0, 0.6);
  };

  const root = new THREE.Group();
  root.name = 'Breacher';
  const body = node('body', root, 0, REST.bodyY, 0);

  // ---- chassis: a long armoured box with chamfered top edges, darker belly and side plates
  put(hull(mirror([[0.16, 0.0, 0.33], [0.17, 0.0, -0.33], [0.15, 0.1, 0.31], [0.16, 0.1, -0.32], [0.12, 0.135, 0.27], [0.12, 0.135, -0.29], [0.14, -0.045, 0.3], [0.14, -0.045, -0.3]]), mats.hull), body);
  put(box(0.26, 0.03, 0.56, mats.hull2), body, 0, -0.055, 0); // belly plate
  // heavy flank armour, angled out over the hips
  for (const s of [1, -1]) put(hull([[0, 0.11, 0.31], [0, 0.11, -0.31], [0, -0.04, 0.3], [0, -0.04, -0.3], [0.035 * s, 0.1, 0.29], [0.035 * s, 0.1, -0.29], [0.05 * s, -0.02, 0.27], [0.05 * s, -0.02, -0.27]].map(([x, y, z]) => [x + s * 0.168, y, z]), mats.orange), body);
  for (const s of [1, -1]) {
    put(box(0.008, 0.07, 0.42, mats.hull2), body, s * 0.172, 0.04, 0);
    grille(body, s > 0 ? 'l' : 'r', 0.16, 0.05, 5, s * 0.177, 0.04, -0.04);
    hazard(body, 0.12, s * 0.178, -0.02, 0.2, s * Math.PI / 2);
  }
  // deck: payload rails with end posts and cross bars
  for (const s of [1, -1]) {
    put(cylZ(0.009, 0.009, 0.5, mats.dark), body, s * 0.09, 0.165, -0.02);
    for (const z of [0.22, -0.02, -0.26]) put(cyl(0.008, 0.008, 0.03, mats.dark), body, s * 0.09, 0.15, z);
  }
  put(box(0.2, 0.012, 0.012, mats.dark), body, 0, 0.165, 0.22);
  // rear power pack: vents, a hazard band, tail lights
  put(hull(mirror([[0.13, 0.12, -0.3], [0.13, -0.03, -0.3], [0.12, 0.11, -0.37], [0.12, -0.02, -0.37]]), mats.hull2), body);
  grille(body, 'b', 0.16, 0.07, 5, 0, 0.05, -0.372);
  hazard(body, 0.2, 0, -0.005, -0.373, Math.PI);
  for (const s of [1, -1]) put(box(0.03, 0.012, 0.006, mats.red), body, s * 0.1, 0.105, -0.372);

  // ---- sensor face: a sloped block with two stereo camera pairs, a lidar puck, lamps, laser emitters
  const sensor = node('sensor', body, 0, 0.05, 0.33);
  put(hull(mirror([[0.14, 0.08, -0.03], [0.14, -0.07, -0.03], [0.12, 0.07, 0.06], [0.12, -0.04, 0.09], [0.09, -0.07, 0.07]]), mats.hull2), sensor);
  for (const s of [1, -1]) {
    // stereo pair: two lenses in a dark frame on each side of the face
    put(box(0.06, 0.03, 0.01, mats.dark), sensor, s * 0.055, 0.035, 0.07, -0.3, 0, 0);
    for (const k of [-1, 1]) put(cylZ(0.011, 0.011, 0.006, mats.glass), sensor, s * 0.055 + k * 0.016, 0.035, 0.076, -0.3);
    put(box(0.02, 0.012, 0.006, mats.lamp), sensor, s * 0.105, 0.0, 0.083);
    // laser emitters under the face
    put(cylZ(0.012, 0.012, 0.05, mats.gun), sensor, s * 0.06, -0.055, 0.095);
    put(cylZ(0.009, 0.009, 0.004, mats.ion), sensor, s * 0.06, -0.055, 0.121);
  }
  put(box(0.08, 0.02, 0.01, mats.glass), sensor, 0, -0.01, 0.087); // centre sensor window
  put(cyl(0.03, 0.034, 0.03, mats.dark), sensor, 0, 0.095, 0.0); // lidar puck
  put(cyl(0.032, 0.032, 0.008, mats.glass), sensor, 0, 0.1, 0.0);

  // ---- flank weapons: an ion cannon pod (left), a seeker missile box (right)
  const podL = node('podL', body, 0.205, 0.07, 0.02);
  put(box(0.06, 0.07, 0.2, mats.hull2), podL);
  put(cylZ(0.022, 0.022, 0.2, mats.gun), podL, 0.004, 0.0, 0.17);
  for (let i = 0; i < 4; i++) put(cylZ(0.028, 0.028, 0.01, mats.ion), podL, 0.004, 0, 0.11 + i * 0.03);
  put(cylZ(0.026, 0.024, 0.02, mats.gun), podL, 0.004, 0, 0.275);
  put(cylZ(0.012, 0.012, 0.004, mats.ion), podL, 0.004, 0, 0.286);
  const podR = node('podR', body, -0.21, 0.07, 0.0);
  put(box(0.07, 0.09, 0.16, mats.orange), podR);
  put(box(0.072, 0.008, 0.162, mats.accent), podR, 0, 0.047, 0);
  for (let r = 0; r < 2; r++) for (let c = 0; c < 5; c++) put(cylZ(0.009, 0.009, 0.006, mats.dark), podR, -0.02 + r * 0.04 - 0.0, 0.025 - c * 0.012 - 0.0, 0.081);
  put(box(0.06, 0.06, 0.004, mats.hull2), podR, 0, 0, 0.081);
  for (let r = 0; r < 2; r++) for (let c = 0; c < 2; c++) for (let k = 0; k < 2; k++) put(cylZ(0.007, 0.007, 0.005, mats.dark), podR, -0.015 + c * 0.03, 0.015 - r * 0.03 + k * 0.012 - 0.006, 0.084);

  // ---- the arm: a turntable at the back of the deck, two booms, the heavy ion cannon as the "hand"
  const mast = node('mast', body, 0, 0.175, -0.16);
  put(cyl(0.065, 0.07, 0.03, mats.dark, 16), mast);
  put(box(0.09, 0.05, 0.09, mats.orange), mast, 0, 0.04, 0);
  const boom = node('boom', mast, 0, 0.06, 0);
  boom.rotation.x = REST.boom;
  put(drum(0.032, 0.1, mats.joint), boom);
  put(box(0.06, 0.25, 0.055, mats.orange), boom, 0, 0.125, 0);
  put(box(0.058, 0.16, 0.02, mats.hull2), boom, 0, 0.13, 0.03);
  put(cyl(0.01, 0.01, 0.18, mats.chrome), boom, 0.04, 0.12, -0.01);
  put(cyl(0.016, 0.016, 0.1, mats.dark), boom, 0.04, 0.05, -0.01);
  const fore = node('fore', boom, 0, 0.25, 0);
  fore.rotation.x = REST.fore;
  put(drum(0.028, 0.09, mats.joint), fore);
  put(box(0.054, 0.2, 0.05, mats.orange), fore, 0, 0.1, 0);
  put(box(0.05, 0.12, 0.02, mats.hull2), fore, 0, 0.1, -0.025);
  const gun = node('gun', fore, 0, 0.2, 0);
  gun.rotation.x = -(REST.boom + REST.fore);
  put(drum(0.025, 0.08, mats.joint), gun);
  // heavy ion cannon: breech block, a barrel ringed with glowing coils, a heavy muzzle
  put(box(0.075, 0.075, 0.12, mats.hull2), gun, 0, 0, 0.04);
  put(box(0.077, 0.012, 0.122, mats.panel), gun, 0, 0.042, 0.04);
  put(cylZ(0.024, 0.024, 0.26, mats.gun), gun, 0, 0, 0.22);
  for (let i = 0; i < 5; i++) put(cylZ(0.031, 0.031, 0.012, i % 2 ? mats.joint : mats.ion), gun, 0, 0, 0.13 + i * 0.035);
  put(cylZ(0.033, 0.03, 0.04, mats.gun), gun, 0, 0, 0.36);
  put(cylZ(0.016, 0.016, 0.004, mats.ion), gun, 0, 0, 0.381);
  put(box(0.02, 0.02, 0.05, mats.dark), gun, 0, 0.05, 0.03); // optics on the breech
  put(cylZ(0.008, 0.008, 0.005, mats.glass), gun, 0, 0.05, 0.057);
  // cable from the turntable along the booms
  const cable = new THREE.CatmullRomCurve3([new THREE.Vector3(-0.04, 0.02, 0), new THREE.Vector3(-0.045, 0.15, 0.0), new THREE.Vector3(-0.04, 0.25, 0.02)]);
  put(new THREE.Mesh(new THREE.TubeGeometry(cable, 10, 0.008, 6, false), mats.dark), boom);

  // ---- legs: big hip motor, upper leg, knee pointing back, lower leg, rubber ball foot
  for (const [name, [hx, hz]] of Object.entries(HIPS)) {
    const s = Math.sign(hx);
    const hip = node('hip' + name, body, hx, HIP_DY, hz);
    put(drum(0.066, 0.08, mats.joint), hip, s * 0.012, 0, 0);
    put(drum(0.07, 0.022, mats.hull2), hip, s * 0.052, 0, 0);
    put(cyl(0.03, 0.03, 0.012, mats.orange).rotateZ(Math.PI / 2), hip, s * 0.064, 0, 0);
    // upper leg: a tapered armoured strut
    put(hull(mirror([[0.045, 0.02, 0.05], [0.045, 0.02, -0.055], [0.036, -L1, 0.035], [0.036, -L1, -0.035]]), mats.orange), hip, s * 0.012, 0, 0);
    put(box(0.07, 0.12, 0.012, mats.hull2), hip, s * 0.012, -0.1, 0.047);
    put(box(0.012, 0.13, 0.06, mats.hull2), hip, s * 0.06, -0.1, 0);
    const knee = node('knee' + name, hip, s * 0.01, -L1, 0);
    put(drum(0.042, 0.095, mats.joint), knee);
    put(cyl(0.02, 0.02, 0.01, mats.panel).rotateZ(Math.PI / 2), knee, s * 0.042, 0, 0);
    // lower leg: slimmer, dark, ending in a rubber ball foot
    put(hull(mirror([[0.032, 0.0, 0.036], [0.032, 0.0, -0.036], [0.022, -L2 + 0.02, 0.026], [0.022, -L2 + 0.02, -0.026]]), mats.hull2), knee);
    put(box(0.05, 0.12, 0.012, mats.hull), knee, 0, -0.08, -0.037); // shin guard (knees point back, so it faces back)
    put(box(0.052, 0.012, 0.014, mats.orange), knee, 0, -0.14, -0.04);
    const foot = node('foot' + name, knee, 0, -L2, 0);
    put(new THREE.Mesh(new THREE.SphereGeometry(0.036, 14, 10), mats.rubber), foot, 0, 0, 0);
    put(cyl(0.03, 0.036, 0.02, mats.joint), foot, 0, 0.03, 0);
  }
  // stand on the ground: set the resting leg angles from the leg solver
  for (const [k, v] of Object.entries(legs(REST.bodyY, {}))) root.getObjectByName(k.split('.')[0]).rotation.x = v;
  mergeStatic(root);
  root.userData.clips = makeClips();
  return root;
}

export function mergeStatic(root) {
  root.traverse((g) => {
    if (!g.isGroup && g !== root) return;
    const byMat = new Map();
    for (const ch of g.children) if (ch.isMesh && !ch.children.length && ch.material.isMeshStandardMaterial) (byMat.get(ch.material) || byMat.set(ch.material, []).get(ch.material)).push(ch);
    for (const [mat, list] of byMat) {
      if (list.length < 2) continue;
      const geos = list.map((m) => { m.updateMatrix(); const gg = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone(); gg.applyMatrix4(m.matrix); for (const k of Object.keys(gg.attributes)) if (k !== 'position' && k !== 'normal') gg.deleteAttribute(k); return gg; });
      const merged = new THREE.Mesh(mergeGeometries(geos), mat);
      merged.castShadow = merged.receiveShadow = true;
      list.forEach((m) => g.remove(m));
      g.add(merged);
    }
  });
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
const R = REST;
// two-bone leg with the knee BEHIND the line from hip to foot (robot-dog style):
// solve the mirror image (knee in front) and flip it
function ik(z, y) {
  const zm = -z;
  const d = Math.min(Math.hypot(zm, y), L1 + L2 - 1e-4);
  const a = Math.atan2(-zm, -y);
  const b = Math.acos(Math.max(-1, Math.min(1, (L1 * L1 + d * d - L2 * L2) / (2 * L1 * d))));
  const t1 = a - b, kz = -L1 * Math.sin(t1), ky = -L1 * Math.cos(t1);
  const t2 = Math.atan2(-(zm - kz), -(y - ky)) - t1;
  return [-t1, -t2];
}
// a leg reaching for its foot: dz forward along the ground, lift up, relative to the hip
const leg = (name, bodyY, dz, lift = 0, pitch = 0, hz = 0) => {
  // body pitch moves the hips up or down: front hips rise when pitch is negative
  const hipY = bodyY + HIP_DY - Math.sin(pitch) * hz;
  const [t1, t2] = ik(dz, FOOT + lift - hipY);
  return { [`hip${name}.rotation[x]`]: t1 - pitch, [`knee${name}.rotation[x]`]: t2, [`foot${name}.rotation[x]`]: -(t1 + t2) };
};
const legs = (bodyY, pose, pitch = 0) => Object.assign({}, ...Object.keys(HIPS).map((n) => leg(n, bodyY, pose[n]?.dz || 0, pose[n]?.lift || 0, pitch, HIPS[n][1])));
// the booms move; the cannon stays level unless `tilt` says otherwise
const arm = (boom = R.boom, fore = R.fore, tilt = 0, mast = R.mast) => ({ 'boom.rotation[x]': boom, 'fore.rotation[x]': fore, 'gun.rotation[x]': -(boom + fore) + tilt, 'mast.rotation[y]': mast });
const ease = (x) => 0.5 - 0.5 * Math.cos(Math.PI * x);
// one foot's cycle: on the ground sliding back for `stance`, then lifted and swung forward
function foot(q, stride, stance, lift) {
  q = ((q % 1) + 1) % 1;
  if (q < stance) return { dz: stride * (0.5 - q / stance), lift: 0 };
  const s = (q - stance) / (1 - stance);
  return { dz: stride * (-0.5 + ease(s)), lift: Math.sin(Math.PI * s) * lift };
}

function makeClips() {
  const TAU = Math.PI * 2;
  const idle = sampled('Idle', 4, 40, (p) => {
    const y = R.bodyY + Math.sin(p * TAU) * 0.004;
    return { 'body.position[y]': y, 'body.rotation[x]': 0, 'body.rotation[z]': 0, 'sensor.rotation[y]': Math.sin(p * TAU) * 0.25, ...legs(y, {}), ...arm(R.boom, R.fore, 0, Math.sin(p * TAU + 1) * 0.12) };
  });
  // walk: one leg at a time, front-left, rear-right, front-right, rear-left
  const walk = sampled('Walk', 1.2, 32, (p) => {
    const off = { FL: 0, RR: 0.25, FR: 0.5, RL: 0.75 };
    const pose = Object.fromEntries(Object.entries(off).map(([n, o]) => [n, foot(p + o, 0.2, 0.75, 0.06)]));
    const y = R.bodyY - 0.005 + Math.sin(p * TAU * 2) * 0.006;
    return { 'body.position[y]': y, 'body.rotation[z]': Math.sin(p * TAU) * 0.03, 'body.rotation[x]': 0, 'sensor.rotation[y]': 0, ...legs(y, pose), ...arm() };
  });
  // run: a trot, diagonal pairs together
  const run = sampled('Run', 0.62, 20, (p) => {
    const off = { FL: 0, RR: 0, FR: 0.5, RL: 0.5 };
    const pose = Object.fromEntries(Object.entries(off).map(([n, o]) => [n, foot(p + o, 0.3, 0.5, 0.08)]));
    const y = R.bodyY - 0.02 + Math.abs(Math.sin(p * TAU)) * 0.02;
    return { 'body.position[y]': y, 'body.rotation[x]': Math.sin(p * TAU * 2) * 0.03, 'body.rotation[z]': 0, 'sensor.rotation[y]': 0, ...legs(y, pose, Math.sin(p * TAU * 2) * 0.03), ...arm(R.boom + 0.1, R.fore - 0.1) };
  });
  // fire: the body braces low, the arm lifts the cannon level, it recoils; the flank pods kick
  const shoot = sampled('Shoot', 1.1, 33, (p) => {
    const up = p < 0.15 ? ease(p / 0.15) : p > 0.8 ? 1 - ease((p - 0.8) / 0.2) : 1;
    const kick = (a, b) => (p > a && p < b ? Math.sin(((p - a) / (b - a)) * Math.PI) : 0);
    const y = R.bodyY - 0.03 * up;
    const k = kick(0.35, 0.5);
    return {
      'body.position[y]': y, 'body.rotation[x]': 0.03 * k, 'body.rotation[z]': 0, 'sensor.rotation[y]': 0,
      ...legs(y, {}, 0.03 * k),
      ...arm(R.boom - 0.3 * up - 0.12 * k, R.fore + 0.3 * up + 0.05 * k, 0.04 * k),
      'podL.position[z]': 0.02 - 0.025 * kick(0.5, 0.62), 'podR.position[z]': -0.02 * kick(0.6, 0.72),
    };
  });
  // kick: rear up slightly and stamp a front foot
  const kickC = sampled('Kick', 1.0, 24, (p) => {
    const k = p < 0.4 ? ease(p / 0.4) : 1 - ease((p - 0.4) / 0.6);
    const stamp = p < 0.4 ? 0 : p < 0.5 ? 1 : 1 - ease((p - 0.5) / 0.5);
    const y = R.bodyY + 0.02 * k;
    return { 'body.position[y]': y, 'body.rotation[x]': -0.12 * k + 0.04 * stamp, 'body.rotation[z]': 0, 'sensor.rotation[y]': 0, ...legs(y, { FL: { dz: 0.08 * k, lift: 0.14 * k * (1 - stamp) } }, -0.12 * k + 0.04 * stamp), ...arm() };
  });
  // punch: swing the arm down like a hammer
  const punch = sampled('Punch', 0.9, 18, (p) => {
    const s = p < 0.35 ? ease(p / 0.35) : p < 0.5 ? 1 - (p - 0.35) / 0.15 * 1.6 : -0.6 * (1 - ease((p - 0.5) / 0.5));
    return { 'body.position[y]': R.bodyY, 'body.rotation[x]': 0, 'body.rotation[z]': 0, 'sensor.rotation[y]': 0, ...legs(R.bodyY, {}), ...arm(R.boom + 0.45 * s, R.fore + 0.3 * s) };
  });
  // jump: crouch, spring, tuck the legs, land
  const jump = sampled('Jump', 1.3, 30, (p) => {
    const crouch = p < 0.2 ? ease(p / 0.2) : p < 0.3 ? 1 - (p - 0.2) / 0.1 : p > 0.82 ? Math.sin(((p - 0.82) / 0.18) * Math.PI) * 0.8 : 0;
    const air = p > 0.26 && p < 0.84 ? Math.sin(((p - 0.26) / 0.58) * Math.PI) : 0;
    const y = R.bodyY - 0.1 * crouch + 0.28 * air;
    const tuck = { lift: 0.3 * air };
    return { 'body.position[y]': y, 'body.rotation[x]': 0, 'body.rotation[z]': 0, 'sensor.rotation[y]': 0, ...legs(y, { FL: tuck, FR: tuck, RL: tuck, RR: tuck }), ...arm() };
  });
  const hit = sampled('HitRecieve_1', 0.5, 10, (p) => {
    const j = Math.sin(Math.min(1, p / 0.35) * Math.PI) * (1 - p);
    const y = R.bodyY - 0.012 * j;
    return { 'body.position[y]': y, 'body.rotation[x]': 0.06 * j, 'body.rotation[z]': 0.1 * j, 'sensor.rotation[y]': 0, ...legs(y, {}, 0.06 * j), ...arm(R.boom - 0.15 * j, R.fore + 0.1 * j, 0.1 * j) };
  });
  // the legs give out, the chassis drops onto its belly and rolls a little, the arm slumps
  const death = sampled('Death', 1.9, 19, (p) => {
    const k = ease(Math.min(1, p / 0.7));
    const y = R.bodyY - 0.37 * k;
    const splay = { dz: 0, lift: 0 };
    return {
      'body.position[y]': y, 'body.rotation[x]': 0.12 * k, 'body.rotation[z]': 0.18 * k, 'sensor.rotation[y]': -0.3 * k,
      ...legs(y, { FL: { dz: 0.1 * k }, FR: { dz: 0.08 * k }, RL: { dz: -0.1 * k }, RR: { dz: -0.06 * k, ...splay } }, 0.12 * k),
      ...arm(R.boom + 0.75 * k, R.fore + 0.25 * k, 0.6 * k, 0.5 * k),
    };
  });
  // knocked down: it drops onto its belly with the legs folded under it, like a dog lying down
  const down = sampled('Down', 1.0, 4, () => {
    const y = R.bodyY - 0.27;
    return {
      'body.position[y]': y, 'body.rotation[x]': 0.06, 'body.rotation[z]': 0, 'sensor.rotation[y]': 0,
      ...legs(y, { FL: { dz: 0.07 }, FR: { dz: 0.07 }, RL: { dz: -0.07 }, RR: { dz: -0.07 } }, 0.06),
      ...arm(R.boom + 0.45, R.fore + 0.15, 0.3),
    };
  });
  return [idle, walk, run, shoot, kickC, punch, jump, hit, death, down];
}
