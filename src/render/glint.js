// GLT-35 Glint: a 35-ton light striker. Slim, hunched and quick, with a glass
// canopy cockpit set into a faceted chest, intake vents on the shoulders, long
// gun-arms ending in twin-barrel medium lasers, a four-tube rocket cell in each
// side of the chest and a jump-jet pack on the back.
// Faces +z, 1 unit tall, feet on y = 0. Joints: pelvis, thigh/knee/ankle L/R,
// torso, shoulder/upperArm/elbow L/R, cellL/R, nozzles with flame nodes.
// Clips: Idle, Walk, Run, Shoot, Kick, Punch, Jump, HitRecieve_1, Death; the
// legs use a two-bone solver so the feet stay planted.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const C = {
  hull: 0xc1c6cc, hull2: 0x6a727d, panel: 0xa4abb3, dark: 0x30343a, joint: 0x4d535c, accent: 0xd9772a,
  glass: 0x67e8ff, lens: 0x4dff9a, heat: 0xff6a2a, flame: 0xffa53a,
};
// human-style legs: thigh forward, knee back
export const REST = { thigh: -0.28, knee: 0.56, torso: 0.18, upperArm: 0.08, elbow: -0.85, pelvisY: 0.532 };
export const flat = (thigh, knee) => -(thigh + knee);
export const JETS = ['flameL', 'flameR'];

export function buildGlint() {
  const M = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.5, metalness: 0.32, flatShading: true, ...o });
  const mats = {
    hull: M(C.hull), hull2: M(C.hull2), panel: M(C.panel), dark: M(C.dark, { roughness: 0.7, metalness: 0.4 }),
    joint: M(C.joint, { metalness: 0.75, roughness: 0.35 }), accent: M(C.accent, { metalness: 0.3, roughness: 0.55 }),
    chrome: M(0xc9ced6, { metalness: 0.95, roughness: 0.2 }),
    canopy: M(0x0b2a33, { emissive: 0x2aa9c8, emissiveIntensity: 0.55, metalness: 0.6, roughness: 0.08 }),
    glass: M(0x0a2630, { emissive: C.glass, emissiveIntensity: 1.4, metalness: 0.2, roughness: 0.1 }),
    lens: M(0x0a2a20, { emissive: C.glass, emissiveIntensity: 1.6 }),
    vent: M(0x1a1416, { emissive: C.heat, emissiveIntensity: 0.6 }),
    flame: new THREE.MeshBasicMaterial({ color: C.flame, transparent: true, opacity: 0.85, depthWrite: false }),
  };
  for (const k of ['glass', 'lens', 'vent', 'canopy']) mats[k].userData.glow = true;
  // moving joints, polished rods, tyres and cells don't collect dirt or rust: only the armour does
  for (const k of ['joint', 'chrome', 'tyre', 'rim', 'solar']) if (mats[k]) mats[k].userData.clean = true;
  mats.flame.userData.fx = true;

  const box = (w, h, d, m) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  const cyl = (rt, rb, h, m, seg = 8) => new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m);
  const cylZ = (rt, rb, h, m, seg = 8) => new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg).rotateX(Math.PI / 2), m);
  const drum = (r, len, m, seg = 8) => new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, seg).rotateZ(Math.PI / 2), m);
  const node = (name, parent, x = 0, y = 0, z = 0) => { const g = new THREE.Group(); g.name = name; g.position.set(x, y, z); parent.add(g); return g; };
  const put = (mesh, parent, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { mesh.position.set(x, y, z); mesh.rotation.set(rx, ry, rz); mesh.castShadow = true; mesh.receiveShadow = true; parent.add(mesh); return mesh; };
  const BT = 0.006;
  const panel = (parent, face, w, h, x, y, z, m = mats.panel, bolts = true) => {
    const t = 0.005;
    const dims = face === 'f' || face === 'b' ? [w, h, t] : face === 't' ? [w, t, h] : [t, h, w];
    put(box(...dims, m), parent, x, y, z);
    if (!bolts) return;
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const u = a * (w / 2 - 0.008), v = b * (h / 2 - 0.008), o = 0.0035;
      const pos = face === 'f' ? [x + u, y + v, z + o] : face === 'b' ? [x + u, y + v, z - o] : face === 't' ? [x + u, y + o, z + v] : face === 'l' ? [x + o, y + v, z + u] : [x - o, y + v, z + u];
      put(box(BT, BT, BT, mats.dark), parent, ...pos);
    }
  };
  const seam = (parent, face, len, x, y, z, vertical = false) => {
    const t = 0.004, th = 0.003;
    const d = face === 'f' || face === 'b' ? (vertical ? [th, len, t] : [len, th, t]) : face === 't' ? [len, t, th] : (vertical ? [t, len, th] : [t, th, len]);
    put(box(...d, mats.dark), parent, x, y, z);
  };
  const grille = (parent, face, w, h, n, x, y, z, m = mats.vent) => {
    put(box(...(face === 'f' || face === 'b' ? [w, h, 0.004] : face === 't' ? [w, 0.004, h] : [0.004, h, w]), m), parent, x, y, z);
    for (let i = 0; i < n; i++) {
      const k = -0.5 + (i + 0.5) / n;
      if (face === 't') put(box(w, 0.007, 0.004, mats.joint), parent, x, y + 0.002, z + k * h);
      else put(box(...(face === 'f' || face === 'b' ? [w, 0.004, 0.007] : [0.007, 0.004, w]), mats.joint), parent, x, y + k * h, z);
    }
  };
  const nozzle = (parent, name, x, y, z, rx = 0, big = 1) => {
    const n = node(name.replace('flame', 'nozzle'), parent, x, y, z);
    n.rotation.x = rx;
    put(cyl(0.022 * big, 0.032 * big, 0.05 * big, mats.joint), n, 0, -0.018 * big, 0);
    put(cyl(0.034 * big, 0.034 * big, 0.01, mats.accent), n, 0, 0.008, 0);
    put(cyl(0.024 * big, 0.019 * big, 0.01, mats.vent), n, 0, -0.045 * big, 0);
    const f = node(name, n, 0, -0.05 * big, 0);
    f.scale.setScalar(0.001);
    put(new THREE.Mesh(new THREE.ConeGeometry(0.025 * big, 0.18 * big, 8).translate(0, -0.09 * big, 0), mats.flame), f);
    return n;
  };

  const root = new THREE.Group();
  root.name = 'Glint';
  const pelvis = node('pelvis', root, 0, REST.pelvisY, 0);
  put(box(0.17, 0.08, 0.13, mats.dark), pelvis);
  put(drum(0.04, 0.24, mats.joint), pelvis, 0, -0.01, 0);
  put(box(0.12, 0.06, 0.05, mats.hull), pelvis, 0, -0.01, 0.07, -0.2); // codpiece armour
  panel(pelvis, 'f', 0.08, 0.035, 0, -0.005, 0.096);

  // ---- legs: slim and long, a big knee guard, three-toed feet
  for (const [s, side] of [[1, 'L'], [-1, 'R']]) {
    const thigh = node('thigh' + side, pelvis, s * 0.11, -0.01, 0);
    thigh.rotation.x = REST.thigh;
    put(drum(0.048, 0.06, mats.joint), thigh);
    put(box(0.09, 0.2, 0.11, mats.hull), thigh, 0, -0.11, 0.005);
    put(box(0.095, 0.11, 0.025, mats.hull2), thigh, 0, -0.09, 0.065);
    put(box(0.012, 0.15, 0.08, mats.dark), thigh, s * 0.05, -0.11, 0);
    panel(thigh, 'f', 0.07, 0.06, 0, -0.06, 0.079); panel(thigh, 'f', 0.07, 0.05, 0, -0.15, 0.062, mats.panel, false);
    put(box(0.02, 0.012, 0.004, mats.accent), thigh, s * 0.025, -0.19, 0.06);
    const knee = node('knee' + side, thigh, 0, -0.23, 0);
    knee.rotation.x = REST.knee;
    put(drum(0.043, 0.1, mats.joint), knee);
    put(box(0.08, 0.1, 0.05, mats.hull), knee, 0, 0.0, 0.05, -0.15); // knee guard
    panel(knee, 'f', 0.05, 0.06, 0, 0.0, 0.077, mats.panel, false);
    put(box(0.075, 0.24, 0.085, mats.hull), knee, 0, -0.13, -0.005);
    put(box(0.06, 0.13, 0.025, mats.hull2), knee, 0, -0.12, 0.045);
    put(cyl(0.016, 0.016, 0.15, mats.dark), knee, 0, -0.13, -0.055);
    put(cyl(0.009, 0.009, 0.12, mats.chrome), knee, 0, -0.2, -0.055);
    grille(knee, s > 0 ? 'l' : 'r', 0.05, 0.05, 3, s * 0.039, -0.19, 0.0);
    const ankle = node('ankle' + side, knee, 0, -0.26, 0);
    ankle.rotation.x = flat(REST.thigh, REST.knee);
    put(drum(0.03, 0.07, mats.joint), ankle);
    put(box(0.085, 0.035, 0.1, mats.hull2), ankle, 0, -0.03, 0.025);
    for (const t of [-1, 0, 1]) put(box(0.03, 0.025, 0.07, mats.hull), ankle, t * 0.032, -0.038, 0.095, 0, t * 0.25, 0);
    for (const t of [-1, 0, 1]) put(box(0.031, 0.012, 0.02, mats.dark), ankle, t * 0.04, -0.045, 0.13, 0, t * 0.25, 0);
    put(box(0.05, 0.03, 0.05, mats.dark), ankle, 0, -0.035, -0.05); // heel
    panel(ankle, 't', 0.06, 0.06, 0, -0.012, 0.025, mats.panel, false);
  }

  // ---- torso: hunched faceted chest with the canopy
  const torso = node('torso', pelvis, 0, 0.06, 0);
  torso.rotation.x = REST.torso;
  put(box(0.12, 0.08, 0.1, mats.dark), torso, 0, 0.03, 0); // waist
  for (let i = 0; i < 3; i++) put(box(0.13, 0.008, 0.11, mats.joint), torso, 0, 0.01 + i * 0.02, 0);
  // chest: an eight-sided body narrowing to the waist
  const chest = new THREE.CylinderGeometry(0.15, 0.11, 0.2, 8, 1).rotateY(Math.PI / 8).scale(1.15, 1, 0.95);
  put(new THREE.Mesh(chest, mats.hull), torso, 0, 0.17, 0.0);
  put(box(0.3, 0.05, 0.22, mats.hull), torso, 0, 0.29, -0.01); // shoulder yoke
  put(box(0.24, 0.03, 0.18, mats.hull2), torso, 0, 0.32, -0.02);
  // canopy: a faceted glass bubble set into the front-top of the chest
  const canopyGeo = new THREE.CylinderGeometry(0.075, 0.09, 0.11, 8, 1, false).rotateX(Math.PI / 2 - 0.5).rotateZ(Math.PI / 8);
  put(new THREE.Mesh(canopyGeo, mats.canopy), torso, 0, 0.23, 0.12);
  put(box(0.012, 0.13, 0.1, mats.hull2), torso, 0, 0.24, 0.13, -0.5); // canopy spine
  put(box(0.19, 0.03, 0.04, mats.hull2), torso, 0, 0.165, 0.15); // canopy sill
  put(box(0.018, 0.018, 0.01, mats.lens), torso, 0.08, 0.21, 0.155);
  put(box(0.018, 0.018, 0.01, mats.lens), torso, -0.08, 0.21, 0.155);
  // chest rocket cells (4 tubes each) behind hexagonal grilles
  for (const [s, side] of [[1, 'L'], [-1, 'R']]) {
    const cell = node('cell' + side, torso, s * 0.125, 0.15, 0.1);
    cell.rotation.y = s * 0.45;
    put(box(0.08, 0.09, 0.04, mats.hull2), cell);
    put(box(0.07, 0.08, 0.004, mats.dark), cell, 0, 0, 0.021);
    for (let i = 0; i < 4; i++) put(cylZ(0.014, 0.014, 0.008, mats.vent, 6), cell, (i % 2 ? 1 : -1) * 0.018, (i < 2 ? 1 : -1) * 0.02, 0.023);
    put(box(0.082, 0.01, 0.042, mats.accent), cell, 0, 0.05, 0);
  }
  for (const s of [1, -1]) panel(torso, s > 0 ? 'l' : 'r', 0.1, 0.08, s * 0.17, 0.18, -0.02);
  seam(torso, 'f', 0.12, 0, 0.1, 0.12);
  put(box(0.04, 0.012, 0.004, mats.accent), torso, 0.05, 0.08, 0.115);
  // antennae
  put(cyl(0.003, 0.003, 0.09, mats.chrome, 6), torso, 0.06, 0.37, -0.02, -0.2);
  put(cyl(0.003, 0.003, 0.07, mats.chrome, 6), torso, -0.06, 0.36, -0.02, -0.2);
  // back: jump-jet pack with two nozzles and a cooling grille
  const pack = node('pack', torso, 0, 0.17, -0.13);
  put(box(0.16, 0.18, 0.07, mats.hull2), pack);
  grille(pack, 'b', 0.11, 0.07, 4, 0, 0.03, -0.036);
  panel(pack, 'b', 0.12, 0.04, 0, -0.05, -0.036);
  nozzle(pack, 'flameL', 0.045, -0.1, -0.01, 0.15);
  nozzle(pack, 'flameR', -0.045, -0.1, -0.01, 0.15);

  // ---- shoulders with intakes, long gun-arms
  for (const [s, side] of [[1, 'L'], [-1, 'R']]) {
    const sh = node('shoulder' + side, torso, s * 0.19, 0.27, 0.0);
    put(drum(0.04, 0.05, mats.joint), sh);
    // pauldron with an intake vent on top
    put(box(0.09, 0.08, 0.13, mats.hull), sh, s * 0.04, 0.02, 0.0);
    grille(sh, 't', 0.06, 0.08, 4, s * 0.04, 0.062, 0.0, mats.dark);
    panel(sh, s > 0 ? 'l' : 'r', 0.1, 0.05, s * 0.086, 0.015, 0.0);
    put(box(0.092, 0.012, 0.04, mats.accent), sh, s * 0.04, -0.015, 0.06);
    const up = node('upperArm' + side, sh, s * 0.07, -0.03, 0);
    up.rotation.x = REST.upperArm;
    put(drum(0.03, 0.05, mats.joint), up);
    put(box(0.05, 0.15, 0.055, mats.hull2), up, 0, -0.08, 0);
    put(box(0.055, 0.08, 0.06, mats.hull), up, 0, -0.06, 0.004);
    put(cyl(0.006, 0.006, 0.12, mats.chrome), up, s * 0.03, -0.08, -0.02);
    const el = node('elbow' + side, up, 0, -0.16, 0);
    el.rotation.x = REST.elbow;
    put(drum(0.026, 0.06, mats.joint), el);
    // forearm gun: housing, twin barrels with heat coils, cyan emitters
    put(box(0.07, 0.15, 0.075, mats.hull), el, 0, -0.08, 0.0);
    put(box(0.075, 0.06, 0.08, mats.hull2), el, 0, -0.03, 0.0);
    panel(el, s > 0 ? 'l' : 'r', 0.07, 0.08, s * 0.036, -0.09, 0.0);
    put(box(0.04, 0.01, 0.004, mats.accent), el, 0, -0.12, 0.039);
    for (const bx of [-0.017, 0.017]) {
      put(cyl(0.012, 0.012, 0.12, mats.dark), el, bx, -0.2, 0.012);
      for (let i = 0; i < 4; i++) put(cyl(0.016, 0.016, 0.008, mats.joint), el, bx, -0.17 - i * 0.02, 0.012);
      put(cyl(0.014, 0.012, 0.014, mats.hull2), el, bx, -0.262, 0.012);
      put(cyl(0.009, 0.009, 0.005, mats.lens), el, bx, -0.271, 0.012);
    }
    put(cyl(0.008, 0.008, 0.12, mats.dark), el, -s * 0.032, -0.1, -0.03); // power cable
  }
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
  for (const [path, vals] of Object.entries(tracks)) {
    if (!vals.length) continue;
    if (path.endsWith('.scale')) kt.push(new THREE.VectorKeyframeTrack(path, times, vals.flatMap((v) => [v, v, v])));
    else kt.push(new THREE.NumberKeyframeTrack(path, times, vals));
  }
  return new THREE.AnimationClip(name, times[times.length - 1], kt);
}
function sampled(name, dur, n, fn) {
  const times = Array.from({ length: n + 1 }, (_, i) => (i / n) * dur);
  const tracks = {};
  times.forEach((t, i) => { for (const [k, v] of Object.entries(fn(i / n))) (tracks[k] ||= []).push(v); });
  return clip(name, times, tracks);
}
const R = REST;
const L1 = 0.23, L2 = 0.26, HIP_DY = -0.01, FOOT = 0.051;
// two-bone solver, knee in front of the hip line
function ik(z, y) {
  const d = Math.min(Math.hypot(z, y), L1 + L2 - 1e-4);
  const a = Math.atan2(-z, -y);
  const b = Math.acos(Math.max(-1, Math.min(1, (L1 * L1 + d * d - L2 * L2) / (2 * L1 * d))));
  const t1 = a - b;
  const kz = -L1 * Math.sin(t1), ky = -L1 * Math.cos(t1);
  return [t1, Math.atan2(-(z - kz), -(y - ky)) - t1];
}
const REST_Z = -L1 * Math.sin(R.thigh) - L2 * Math.sin(R.thigh + R.knee);
const legAt = (side, pelvisY, dz, lift = 0, toe = 0) => {
  const [t1, t2] = ik(REST_Z + dz, FOOT + lift - (pelvisY + HIP_DY));
  return { [`thigh${side}.rotation[x]`]: t1, [`knee${side}.rotation[x]`]: t2, [`ankle${side}.rotation[x]`]: flat(t1, t2) + toe };
};
const arms = (up, el = R.elbow) => ({ 'upperArmL.rotation[x]': up, 'upperArmR.rotation[x]': up, 'elbowL.rotation[x]': el, 'elbowR.rotation[x]': el });
const jets = (v) => Object.fromEntries(JETS.map((n) => [`${n}.scale`, v]));
const ease = (x) => 0.5 - 0.5 * Math.cos(Math.PI * x);
function gait(p, stride, stance, lift) {
  const foot = (q) => {
    q = ((q % 1) + 1) % 1;
    if (q < stance) return { dz: stride * (0.5 - q / stance), lift: 0, toe: 0 };
    const s = (q - stance) / (1 - stance);
    return { dz: stride * (-0.5 + ease(s)), lift: Math.sin(Math.PI * s) * lift, toe: Math.sin(Math.PI * s) * 0.3 };
  };
  return [foot(p), foot(p + 0.5)];
}

function makeClips() {
  const TAU = Math.PI * 2;
  const idle = sampled('Idle', 3.2, 32, (p) => {
    const py = R.pelvisY - 0.006 + Math.sin(p * TAU) * 0.004;
    return {
      'pelvis.position[y]': py,
      'torso.rotation[x]': R.torso + Math.sin(p * TAU) * 0.015, 'torso.rotation[y]': Math.sin(p * TAU) * 0.1,
      ...arms(R.upperArm + Math.sin(p * TAU + 1) * 0.04),
      ...legAt('L', py, 0), ...legAt('R', py, 0), ...jets(0.001),
    };
  });
  // light, quick stride with an arm swing
  const walk = sampled('Walk', 0.9, 24, (p) => {
    const [fl, fr] = gait(p, 0.22, 0.6, 0.06);
    const py = R.pelvisY - 0.015 + Math.abs(Math.cos(p * TAU)) * 0.012;
    const s = Math.sin(p * TAU);
    return {
      'pelvis.position[y]': py,
      'torso.rotation[y]': -s * 0.08, 'torso.rotation[z]': s * 0.03, 'torso.rotation[x]': R.torso + 0.03,
      'upperArmL.rotation[x]': R.upperArm - s * 0.18, 'upperArmR.rotation[x]': R.upperArm + s * 0.18, 'elbowL.rotation[x]': R.elbow, 'elbowR.rotation[x]': R.elbow,
      ...legAt('L', py, fl.dz, fl.lift, fl.toe), ...legAt('R', py, fr.dz, fr.lift, fr.toe), ...jets(0.001),
    };
  });
  const run = sampled('Run', 0.55, 18, (p) => {
    const [fl, fr] = gait(p, 0.34, 0.42, 0.1);
    const py = R.pelvisY - 0.035 + Math.abs(Math.cos(p * TAU)) * 0.03;
    const s = Math.sin(p * TAU);
    return {
      'pelvis.position[y]': py,
      'torso.rotation[x]': R.torso + 0.14, 'torso.rotation[y]': -s * 0.1,
      'upperArmL.rotation[x]': R.upperArm - 0.2 - s * 0.3, 'upperArmR.rotation[x]': R.upperArm - 0.2 + s * 0.3, 'elbowL.rotation[x]': R.elbow - 0.3, 'elbowR.rotation[x]': R.elbow - 0.3,
      ...legAt('L', py, fl.dz, fl.lift, fl.toe), ...legAt('R', py, fr.dz, fr.lift, fr.toe), ...jets(0.001),
    };
  });
  // fire: gun-arms come up level, alternate recoil, the chest cells kick
  const shoot = sampled('Shoot', 0.9, 27, (p) => {
    const up = p < 0.12 ? ease(p / 0.12) : p > 0.8 ? 1 - ease((p - 0.8) / 0.2) : 1;
    const ra = p > 0.15 && p < 0.7 ? Math.abs(Math.sin(p * TAU * 4)) * 0.12 : 0, rb = p > 0.15 && p < 0.7 ? Math.abs(Math.cos(p * TAU * 4)) * 0.12 : 0;
    const py = R.pelvisY - 0.008;
    return {
      'pelvis.position[y]': py,
      'torso.rotation[x]': R.torso - 0.08 * up,
      'upperArmL.rotation[x]': R.upperArm + (-0.55 - R.upperArm) * up + ra, 'upperArmR.rotation[x]': R.upperArm + (-0.55 - R.upperArm) * up + rb,
      'elbowL.rotation[x]': R.elbow + (-0.95 - R.elbow) * up, 'elbowR.rotation[x]': R.elbow + (-0.95 - R.elbow) * up,
      ...legAt('L', py, 0.02), ...legAt('R', py, -0.02), ...jets(0.001),
    };
  });
  // kick: a quick snap kick with the right leg
  const kick = sampled('Kick', 0.9, 27, (p) => {
    const k = p < 0.25 ? ease(p / 0.25) : p < 0.55 ? 1 : 1 - ease((p - 0.55) / 0.45);
    const out = p < 0.25 ? 0 : p < 0.38 ? ease((p - 0.25) / 0.13) : p < 0.55 ? 1 : 1 - ease((p - 0.55) / 0.45);
    const py = R.pelvisY - 0.01;
    return {
      'pelvis.position[y]': py,
      'torso.rotation[x]': R.torso - 0.12 * out,
      ...arms(R.upperArm - 0.2 * k, R.elbow - 0.3 * k),
      ...legAt('L', py, -0.03 * k), ...legAt('R', py, 0.05 * k + 0.2 * out, 0.12 * k + 0.08 * out, 0.4 * out), ...jets(0.001),
    };
  });
  // punch: ram the gun housings forward, one then the other
  const punch = sampled('Punch', 0.8, 16, (p) => {
    const a = p < 0.5 ? Math.sin((p / 0.5) * Math.PI) : 0, b = p >= 0.4 ? Math.sin(((p - 0.4) / 0.6) * Math.PI) : 0;
    const py = R.pelvisY - 0.01;
    return {
      'pelvis.position[y]': py,
      'upperArmL.rotation[x]': R.upperArm - 1.2 * a, 'elbowL.rotation[x]': R.elbow + 0.6 * a,
      'upperArmR.rotation[x]': R.upperArm - 1.2 * b, 'elbowR.rotation[x]': R.elbow + 0.6 * b,
      'torso.rotation[y]': (b - a) * 0.3,
      ...legAt('L', py, 0), ...legAt('R', py, 0), ...jets(0.001),
    };
  });
  // jump: crouch, both jets light, tuck, land and absorb
  const jump = sampled('Jump', 1.2, 30, (p) => {
    const crouch = p < 0.18 ? ease(p / 0.18) : p < 0.28 ? 1 - (p - 0.18) / 0.1 : p > 0.82 ? Math.sin(((p - 0.82) / 0.18) * Math.PI) * 0.9 : 0;
    const air = p > 0.24 && p < 0.84 ? Math.sin(((p - 0.24) / 0.6) * Math.PI) : 0;
    const fire = p > 0.2 && p < 0.78 ? Math.min(1, (p - 0.2) / 0.06) * (p > 0.7 ? 1 - (p - 0.7) / 0.08 : 1) : 0.001;
    const py = R.pelvisY - 0.11 * crouch + 0.3 * air;
    return {
      'pelvis.position[y]': py,
      'torso.rotation[x]': R.torso + 0.15 * crouch - 0.05 * air,
      ...arms(R.upperArm + 0.2 * crouch - 0.3 * air, R.elbow - 0.4 * air),
      ...legAt('L', py, 0.03 * air, 0.12 * air + 0.3 * air), ...legAt('R', py, 0.03 * air, 0.12 * air + 0.3 * air),
      ...jets(Math.max(0.001, fire * (1.1 + 0.15 * Math.sin(p * 60)))),
    };
  });
  const hit = sampled('HitRecieve_1', 0.5, 10, (p) => {
    const j = Math.sin(Math.min(1, p / 0.35) * Math.PI) * (1 - p);
    const py = R.pelvisY - 0.015 * j;
    return {
      'pelvis.position[y]': py, 'pelvis.position[z]': -0.03 * j,
      'torso.rotation[x]': R.torso - 0.3 * j, 'torso.rotation[z]': 0.12 * j,
      ...arms(R.upperArm - 0.3 * j),
      ...legAt('L', py, 0.03 * j), ...legAt('R', py, 0.03 * j), ...jets(0.001),
    };
  });
  // knees buckle, the hull pitches forward, arms go slack
  const death = sampled('Death', 1.8, 18, (p) => {
    const k = ease(Math.min(1, p / 0.7));
    const py = R.pelvisY - 0.3 * k;
    return {
      'pelvis.position[y]': py,
      'torso.rotation[x]': R.torso + 0.9 * k, 'torso.rotation[z]': 0.15 * k,
      ...arms(R.upperArm + 0.4 * k, R.elbow + 0.6 * k),
      ...legAt('L', py, -0.06 * k), ...legAt('R', py, 0.04 * k), ...jets(0.001),
    };
  });
  return [idle, walk, run, shoot, kick, punch, jump, hit, death];
}
