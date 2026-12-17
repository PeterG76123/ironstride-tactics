// RDG-75 Ridgeback: a 75-ton heavy hunter (an original design). A rounded, faceted body with a low
// beaked cockpit nose and a slit visor, a row of raked armour fins down its spine (the "ridge"), a
// small hooded LRM rack riding on each shoulder, long hexagonal gun arms and backward-bending legs
// with armoured shins and clawed feet. Slate-blue paint with oxide-red stripes.
// Same contract as the other mechs: faces +z, 1 unit tall, feet on y = 0.
// Every visible weapon maps to the loadout: a large laser over a medium laser in each arm, an LRM 5
// rack and a machine gun on each side of the body, the medium pulse laser under the chin.
// Clips: Idle, Walk, Run, Shoot, Kick, Punch, Jump, HitRecieve_1, Death. The legs are driven by a
// two-bone solver so the feet stay planted while walking.
import * as THREE from 'three';
import { mergeStatic } from './arbiter.js';

const C = {
  hull: 0x5d6a77, hull2: 0x3c4550, panel: 0x6f7b87, dark: 0x2a2e34, joint: 0x50565f, stripe: 0xa9442b,
  visor: 0xff4a2a, lens: 0xffb03a, heat: 0xff6a2a,
};
export const REST = { thigh: 0.8, knee: -1.7, torso: 0.0, upperArm: 0.12, elbow: -0.12, pelvisY: 0.53 };
const flat = (thigh, knee) => -Math.PI / 2 - (thigh + knee);

export function buildRidgeback() {
  const M = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.55, metalness: 0.32, flatShading: true, ...o });
  const mats = {
    hull: M(C.hull), hull2: M(C.hull2), panel: M(C.panel), dark: M(C.dark, { roughness: 0.7, metalness: 0.4 }),
    joint: M(C.joint, { metalness: 0.75, roughness: 0.35 }), stripe: M(C.stripe, { metalness: 0.25, roughness: 0.6 }),
    chrome: M(0xc9ced6, { metalness: 0.95, roughness: 0.2 }),
    visor: M(0x2a0806, { emissive: C.visor, emissiveIntensity: 1.5, metalness: 0.2, roughness: 0.1 }),
    lens: M(0x2a1a06, { emissive: C.lens, emissiveIntensity: 1.4 }),
    vent: M(0x1a1416, { emissive: C.heat, emissiveIntensity: 0.6 }),
  };
  for (const k of ['visor', 'lens', 'vent']) mats[k].userData.glow = true;
  for (const k of ['joint', 'chrome']) mats[k].userData.clean = true;

  const box = (w, h, d, m) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  const cyl = (rt, rb, h, m, seg = 8) => new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m);
  const cylZ = (rt, rb, h, m, seg = 8) => new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg).rotateX(Math.PI / 2), m);
  const drum = (r, len, m) => new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 8).rotateZ(Math.PI / 2), m);
  const blob = (r, sx, sy, sz, m) => new THREE.Mesh(new THREE.SphereGeometry(r, 8, 6).scale(sx, sy, sz), m);
  const node = (name, parent, x = 0, y = 0, z = 0) => { const g = new THREE.Group(); g.name = name; g.position.set(x, y, z); parent.add(g); return g; };
  const put = (mesh, parent, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { mesh.position.set(x, y, z); mesh.rotation.set(rx, ry, rz); mesh.castShadow = true; mesh.receiveShadow = true; parent.add(mesh); return mesh; };
  const BT = 0.007;
  const panel = (parent, face, w, h, x, y, z, m = mats.panel, bolts = true) => {
    const t = 0.006;
    const dims = face === 'f' || face === 'b' ? [w, h, t] : face === 't' ? [w, t, h] : [t, h, w];
    put(box(...dims, m), parent, x, y, z);
    if (!bolts) return;
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const u = a * (w / 2 - 0.009), v = b * (h / 2 - 0.009), o = 0.004;
      const pos = face === 'f' ? [x + u, y + v, z + o] : face === 'b' ? [x + u, y + v, z - o] : face === 't' ? [x + u, y + o, z + v] : face === 'l' ? [x + o, y + v, z + u] : [x - o, y + v, z + u];
      put(box(BT, BT, BT, mats.dark), parent, ...pos);
    }
  };
  const grille = (parent, face, w, h, n, x, y, z) => {
    put(box(...(face === 'f' || face === 'b' ? [w, h, 0.004] : [0.004, h, w]), mats.vent), parent, x, y, z);
    for (let i = 0; i < n; i++) {
      const yy = y - h / 2 + ((i + 0.5) * h) / n;
      put(box(...(face === 'f' || face === 'b' ? [w, 0.004, 0.008] : [0.008, 0.004, w]), mats.joint), parent, x, yy, z);
    }
  };

  const root = new THREE.Group();
  root.name = 'Ridgeback';
  const pelvis = node('pelvis', root, 0, REST.pelvisY, 0);
  put(box(0.3, 0.09, 0.18, mats.dark), pelvis);
  put(drum(0.055, 0.46, mats.joint), pelvis, 0, -0.01, 0);
  put(box(0.18, 0.05, 0.15, mats.dark), pelvis, 0, 0.06, 0);
  grille(pelvis, 'f', 0.14, 0.045, 4, 0, -0.005, 0.091);

  // ---- legs: hip drum, slim thigh, long backward shin under a wedge shield, two toes and a spur
  for (const [s, side] of [[1, 'L'], [-1, 'R']]) {
    const hip = node('hip' + side, pelvis, s * 0.215, -0.01, 0);
    put(drum(0.075, 0.07, mats.hull2), hip);
    put(drum(0.078, 0.006, mats.stripe), hip, s * 0.036, 0, 0);
    put(drum(0.05, 0.02, mats.dark), hip, s * 0.045, 0, 0);
    const thigh = node('thigh' + side, hip);
    thigh.rotation.x = REST.thigh;
    put(box(0.11, 0.3, 0.14, mats.hull), thigh, 0, -0.15, 0);
    put(box(0.125, 0.2, 0.03, mats.hull2), thigh, 0, -0.13, 0.08, 0.06);
    panel(thigh, 'f', 0.08, 0.07, 0, -0.1, 0.097); panel(thigh, 'f', 0.08, 0.07, 0, -0.19, 0.095);
    put(cyl(0.018, 0.018, 0.2, mats.dark), thigh, -s * 0.045, -0.14, -0.085);
    put(cyl(0.01, 0.01, 0.14, mats.chrome), thigh, -s * 0.045, -0.24, -0.085);
    panel(thigh, s > 0 ? 'l' : 'r', 0.1, 0.1, s * 0.058, -0.14, 0);
    const knee = node('knee' + side, thigh, 0, -0.3, 0);
    knee.rotation.x = REST.knee;
    put(drum(0.068, 0.15, mats.joint), knee);
    put(drum(0.07, 0.006, mats.stripe), knee, s * 0.062, 0, 0);
    put(box(0.1, 0.36, 0.1, mats.hull2), knee, 0, -0.18, 0);
    // the shin shield: a long wedge on the front of the shin (the side away from the knee joint)
    const shield = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.075, 0.32, 3).rotateY(Math.PI).scale(1.25, 1, 0.9), mats.hull);
    put(shield, knee, 0, -0.17, 0.06);
    panel(knee, 'f', 0.06, 0.07, 0, -0.1, 0.105); panel(knee, 'f', 0.07, 0.07, 0, -0.2, 0.111, mats.panel);
    put(box(0.085, 0.012, 0.006, mats.stripe), knee, 0, -0.29, 0.117);
    put(cyl(0.024, 0.024, 0.16, mats.dark), knee, 0, -0.13, -0.065);
    put(cyl(0.013, 0.013, 0.16, mats.chrome), knee, 0, -0.27, -0.065);
    grille(knee, s > 0 ? 'l' : 'r', 0.05, 0.06, 4, s * 0.051, -0.26, -0.01);
    const ankle = node('ankle' + side, knee, 0, -0.37, 0);
    ankle.rotation.x = flat(REST.thigh, REST.knee);
    put(drum(0.045, 0.1, mats.joint), ankle);
    put(box(0.12, 0.1, 0.07, mats.hull2), ankle, 0, -0.05, -0.01);
    // two long forward toes splayed a little, and a rear spur
    for (const t of [-1, 1]) {
      put(box(0.055, 0.17, 0.048, mats.hull), ankle, t * 0.038, -0.17, -0.03, 0, 0, t * 0.16);
      put(box(0.05, 0.05, 0.05, mats.dark), ankle, t * 0.052, -0.26, -0.03, 0, 0, t * 0.16);
    }
    put(box(0.05, 0.1, 0.045, mats.hull), ankle, 0, 0.045, -0.04);
    put(box(0.052, 0.03, 0.047, mats.dark), ankle, 0, 0.1, -0.04);
  }

  // ---- body: a rounded faceted hull with a beaked cockpit nose pushed forward and down
  const torso = node('torso', pelvis, 0, 0.08, 0);
  put(cyl(0.13, 0.15, 0.05, mats.dark), torso);
  put(blob(0.22, 1.08, 0.82, 1.12, mats.hull), torso, 0, 0.21, -0.01);
  put(blob(0.2, 1.0, 0.25, 1.05, mats.hull2), torso, 0, 0.13, -0.01); // belly plate
  // cockpit nose: a smaller faceted shell leaning forward, a narrow visor slit across it
  const nose = node('nose', torso, 0, 0.18, 0.19);
  nose.rotation.x = 0.28;
  put(blob(0.16, 1.0, 0.72, 1.0, mats.hull), nose);
  put(box(0.19, 0.03, 0.05, mats.visor), nose, 0, 0.022, 0.13, -0.1);
  put(box(0.21, 0.01, 0.054, mats.dark), nose, 0, 0.042, 0.13, -0.1);
  put(box(0.21, 0.01, 0.054, mats.dark), nose, 0, 0.002, 0.135, -0.1);
  put(box(0.012, 0.03, 0.055, mats.dark), nose, 0, 0.022, 0.133, -0.1); // visor bar
  put(box(0.15, 0.012, 0.03, mats.stripe), nose, 0, -0.035, 0.14, 0.25);
  put(box(0.024, 0.024, 0.02, mats.lens), nose, 0.07, -0.06, 0.12); // targeting lenses
  put(box(0.024, 0.024, 0.02, mats.lens), nose, -0.07, -0.06, 0.12);
  // chin: medium pulse laser in a blister
  put(box(0.07, 0.05, 0.08, mats.hull2), torso, 0, 0.07, 0.27);
  put(cylZ(0.016, 0.018, 0.09, mats.dark), torso, 0, 0.07, 0.33);
  for (let i = 0; i < 3; i++) put(cylZ(0.021, 0.021, 0.008, mats.joint), torso, 0, 0.07, 0.31 + i * 0.02);
  put(cylZ(0.012, 0.012, 0.01, mats.lens), torso, 0, 0.07, 0.38);
  // the ridge: raked armour fins down the spine, tallest over the shoulders
  put(box(0.05, 0.03, 0.4, mats.hull2), torso, 0, 0.36, -0.04);
  [[0.13, 0.04], [0.06, 0.07], [-0.02, 0.095], [-0.1, 0.085], [-0.18, 0.06]].forEach(([z, h], i) => {
    put(box(0.022, h, 0.075, i === 2 ? mats.stripe : mats.hull), torso, 0, 0.37 + h / 2, z, -0.45);
  });
  panel(torso, 't', 0.1, 0.12, -0.09, 0.355, 0.0); panel(torso, 't', 0.1, 0.12, 0.09, 0.355, 0.0);
  // side bodies: cheek armour with a machine gun pair under each, carrying the shoulder racks
  for (const [s, side] of [[1, 'L'], [-1, 'R']]) {
    put(box(0.09, 0.15, 0.22, mats.hull2), torso, s * 0.2, 0.2, 0.0, 0, s * 0.12, 0);
    panel(torso, s > 0 ? 'l' : 'r', 0.14, 0.09, s * 0.247, 0.21, -0.01);
    put(box(0.05, 0.012, 0.006, mats.stripe), torso, s * 0.2, 0.26, 0.116);
    put(box(0.07, 0.045, 0.07, mats.dark), torso, s * 0.16, 0.1, 0.17);
    for (const dx of [-0.014, 0.014]) put(cylZ(0.008, 0.008, 0.08, mats.joint, 6), torso, s * 0.16 + dx, 0.1, 0.23);
    // LRM 5 rack on a short pylon, tilted up and out, its armoured hood propped open
    put(box(0.05, 0.06, 0.06, mats.dark), torso, s * 0.2, 0.32, -0.04);
    const rack = node('rack' + side, torso, s * 0.21, 0.4, -0.04);
    rack.rotation.set(-0.18, s * 0.14, 0);
    put(box(0.15, 0.1, 0.17, mats.hull), rack);
    put(box(0.13, 0.08, 0.006, mats.dark), rack, 0, 0, 0.086);
    const tubes = [[-0.04, 0.02], [0, 0.02], [0.04, 0.02], [-0.02, -0.02], [0.02, -0.02]];
    for (const [x, y] of tubes) { put(cylZ(0.015, 0.015, 0.014, mats.joint), rack, x, y, 0.09); put(cylZ(0.009, 0.009, 0.004, mats.vent), rack, x, y, 0.098); }
    put(box(0.152, 0.012, 0.172, mats.stripe), rack, 0, -0.045, 0);
    panel(rack, s > 0 ? 'l' : 'r', 0.12, 0.06, s * 0.076, 0, -0.01);
    const hood = node('hood' + side, rack, 0, 0.05, -0.08);
    hood.rotation.x = -0.32;
    put(box(0.16, 0.014, 0.18, mats.hull2), hood, 0, 0.007, 0.09);
    put(box(0.16, 0.03, 0.012, mats.hull2), hood, 0, -0.008, 0.18);
  }
  // back: engine pack with radiator fins and twin exhausts
  const eng = node('engine', torso, 0, 0.21, -0.22);
  put(box(0.24, 0.17, 0.12, mats.hull2), eng);
  grille(eng, 'b', 0.18, 0.08, 5, 0, -0.02, -0.061);
  for (const s of [1, -1]) {
    for (let i = 0; i < 5; i++) put(box(0.028, 0.008, 0.1, mats.joint), eng, s * 0.13, -0.05 + i * 0.025, 0);
    put(cyl(0.024, 0.028, 0.08, mats.dark), eng, s * 0.07, 0.11, -0.02, -0.3);
    put(cyl(0.02, 0.02, 0.008, mats.vent), eng, s * 0.07, 0.15, -0.035, -0.3);
  }
  put(cyl(0.004, 0.004, 0.15, mats.chrome, 6), torso, 0.09, 0.44, -0.16);

  // ---- arms: shoulder drum, short upper arm, a long hexagonal gun housing with a large laser over a medium
  for (const [s, side] of [[1, 'L'], [-1, 'R']]) {
    const sh = node('shoulder' + side, torso, s * 0.27, 0.22, 0.0);
    put(drum(0.065, 0.07, mats.joint), sh);
    put(drum(0.068, 0.01, mats.stripe), sh, s * 0.02, 0, 0);
    put(box(0.08, 0.11, 0.12, mats.hull2), sh, s * 0.05, 0.02, 0);
    panel(sh, 't', 0.06, 0.09, s * 0.05, 0.076, 0);
    const up = node('upperArm' + side, sh, s * 0.1, 0, 0);
    up.rotation.x = REST.upperArm;
    put(box(0.07, 0.15, 0.08, mats.hull), up, 0, -0.07, 0);
    put(cyl(0.012, 0.012, 0.12, mats.chrome), up, 0, -0.07, -0.05);
    const elbow = node('elbow' + side, up, 0, -0.15, 0);
    elbow.rotation.x = REST.elbow;
    put(drum(0.045, 0.09, mats.joint), elbow);
    const gun = node('gun' + side, elbow, 0, -0.03, 0.04);
    put(cylZ(0.07, 0.07, 0.3, mats.hull, 6), gun, 0, 0, 0.06);
    put(cylZ(0.074, 0.074, 0.014, mats.stripe, 6), gun, 0, 0, 0.17);
    put(cylZ(0.074, 0.06, 0.04, mats.hull2, 6), gun, 0, 0, 0.23);
    put(box(0.02, 0.09, 0.2, mats.dark), gun, s * 0.07, 0, 0.03); // outer heat-sink fin
    for (let i = 0; i < 5; i++) put(box(0.03, 0.006, 0.17, mats.joint), gun, s * 0.08, -0.03 + i * 0.015, 0.03);
    panel(gun, 't', 0.06, 0.18, 0, 0.066, 0.03);
    grille(gun, 'b', 0.06, 0.05, 3, 0, 0, -0.091);
    // large laser: a thick barrel with cooling rings
    put(cylZ(0.024, 0.03, 0.2, mats.dark), gun, 0, 0.018, 0.34);
    for (let i = 0; i < 3; i++) put(cylZ(0.033, 0.033, 0.012, mats.joint), gun, 0, 0.018, 0.27 + i * 0.04);
    put(cylZ(0.016, 0.016, 0.01, mats.lens), gun, 0, 0.018, 0.44);
    // medium laser underneath
    put(cylZ(0.013, 0.015, 0.12, mats.dark), gun, 0, -0.04, 0.29);
    put(cylZ(0.009, 0.009, 0.008, mats.lens), gun, 0, -0.04, 0.35);
  }
  mergeStatic(root);
  root.userData.clips = makeClips();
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
const R = REST;
const L1 = 0.3, L2 = 0.37, HIP_DY = -0.01, FOOT = 0.074;
function ik(z, y) {
  const d = Math.min(Math.hypot(z, y), L1 + L2 - 1e-4);
  const a = Math.atan2(-z, -y);
  const b = Math.acos(Math.max(-1, Math.min(1, (L1 * L1 + d * d - L2 * L2) / (2 * L1 * d))));
  const t1 = a + b;
  const kz = -L1 * Math.sin(t1), ky = -L1 * Math.cos(t1);
  const phi = Math.atan2(-(z - kz), -(y - ky));
  return [t1, phi - t1];
}
const REST_Z = -L1 * Math.sin(R.thigh) - L2 * Math.sin(R.thigh + R.knee);
const legAt = (side, pelvisY, dz, lift = 0, toe = 0) => {
  const [t1, t2] = ik(REST_Z + dz, FOOT + lift - (pelvisY + HIP_DY));
  return { [`thigh${side}.rotation[x]`]: t1, [`knee${side}.rotation[x]`]: t2, [`ankle${side}.rotation[x]`]: flat(t1, t2) + toe };
};
// arms: shoulder swing, elbow bend, gun housing slide (recoil / punch)
const arms = (up, el = 0, gz = 0, gzR = gz) => ({
  'upperArmL.rotation[x]': R.upperArm + up, 'upperArmR.rotation[x]': R.upperArm + up,
  'elbowL.rotation[x]': R.elbow + el, 'elbowR.rotation[x]': R.elbow + el,
  'gunL.position[z]': 0.04 + gz, 'gunR.position[z]': 0.04 + gzR,
});
const hoods = (a) => ({ 'hoodL.rotation[x]': -0.32 - a, 'hoodR.rotation[x]': -0.32 - a });
const ease = (x) => 0.5 - 0.5 * Math.cos(Math.PI * x);
function gait(p, stride, stance, lift) {
  const foot = (q) => {
    q = ((q % 1) + 1) % 1;
    if (q < stance) return { dz: stride * (0.5 - q / stance), lift: 0 };
    const s = (q - stance) / (1 - stance);
    return { dz: stride * (-0.5 + ease(s)), lift: Math.sin(Math.PI * s) * lift, toe: -Math.sin(Math.PI * s) * 0.4 };
  };
  return [foot(p), foot(p + 0.5)];
}

function makeClips() {
  const TAU = Math.PI * 2;
  // the body sways and scans, the rack hoods twitch now and then
  const idle = sampled('Idle', 4, 32, (p) => {
    const py = R.pelvisY - 0.004 + Math.sin(p * TAU) * 0.004;
    return {
      'pelvis.position[y]': py,
      'torso.rotation[y]': Math.sin(p * TAU) * 0.16, 'torso.rotation[x]': R.torso + Math.sin(p * TAU * 2) * 0.012,
      ...arms(Math.sin(p * TAU + 1) * 0.03, Math.sin(p * TAU + 2) * 0.03),
      ...hoods(Math.max(0, Math.sin(p * TAU * 2 - 1)) * 0.08),
      ...legAt('L', py, 0), ...legAt('R', py, 0),
    };
  });
  // a long, prowling stride; the body rolls over each planted foot and the arms swing a little
  const walk = sampled('Walk', 1.15, 24, (p) => {
    const [fl, fr] = gait(p, 0.22, 0.6, 0.075);
    const py = R.pelvisY - 0.02 + Math.abs(Math.cos(p * TAU)) * 0.012;
    const s = Math.sin(p * TAU);
    return {
      'pelvis.position[y]': py,
      'torso.rotation[z]': s * 0.03, 'torso.rotation[y]': -s * 0.05, 'torso.rotation[x]': R.torso + 0.03,
      'upperArmL.rotation[x]': R.upperArm + s * 0.08, 'upperArmR.rotation[x]': R.upperArm - s * 0.08,
      'elbowL.rotation[x]': R.elbow, 'elbowR.rotation[x]': R.elbow, 'gunL.position[z]': 0.04, 'gunR.position[z]': 0.04,
      ...hoods(0),
      ...legAt('L', py, fl.dz, fl.lift, fl.toe), ...legAt('R', py, fr.dz, fr.lift, fr.toe),
    };
  });
  const run = sampled('Run', 0.7, 18, (p) => {
    const [fl, fr] = gait(p, 0.32, 0.45, 0.12);
    const py = R.pelvisY - 0.04 + Math.abs(Math.cos(p * TAU)) * 0.03;
    const s = Math.sin(p * TAU);
    return {
      'pelvis.position[y]': py,
      'torso.rotation[x]': R.torso + 0.12, 'torso.rotation[z]': s * 0.04, 'torso.rotation[y]': -s * 0.06,
      'upperArmL.rotation[x]': R.upperArm + 0.1 + s * 0.14, 'upperArmR.rotation[x]': R.upperArm + 0.1 - s * 0.14,
      'elbowL.rotation[x]': R.elbow - 0.2, 'elbowR.rotation[x]': R.elbow - 0.2, 'gunL.position[z]': 0.04, 'gunR.position[z]': 0.04,
      ...hoods(-0.15),
      ...legAt('L', py, fl.dz, fl.lift, fl.toe), ...legAt('R', py, fr.dz, fr.lift, fr.toe),
    };
  });
  // fire: arms come up level, guns kick back left-right, hoods lift for the missile salvo
  const shoot = sampled('Shoot', 1.0, 30, (p) => {
    const aim = p < 0.15 ? ease(p / 0.15) : p > 0.8 ? 1 - ease((p - 0.8) / 0.2) : 1;
    const kl = p > 0.2 && p < 0.4 ? Math.sin(((p - 0.2) / 0.2) * Math.PI) : 0;
    const kr = p > 0.35 && p < 0.55 ? Math.sin(((p - 0.35) / 0.2) * Math.PI) : 0;
    const py = R.pelvisY - 0.01;
    return {
      'pelvis.position[y]': py,
      'torso.rotation[x]': R.torso - 0.03 * (kl + kr),
      ...arms(-0.08 * aim, 0.08 * aim, -0.04 * kl, -0.04 * kr),
      ...hoods(0.35 * aim),
      ...legAt('L', py, 0), ...legAt('R', py, 0),
    };
  });
  const kick = sampled('Kick', 1.1, 22, (p) => {
    const py = R.pelvisY - 0.015 + (p > 0.3 && p < 0.7 ? 0.015 : 0);
    const k = p < 0.3 ? ease(p / 0.3) : p < 0.6 ? 1 : 1 - ease((p - 0.6) / 0.4);
    const out = p < 0.3 ? 0 : p < 0.45 ? ease((p - 0.3) / 0.15) : p < 0.6 ? 1 : 1 - ease((p - 0.6) / 0.4);
    return {
      'pelvis.position[y]': py,
      'torso.rotation[x]': R.torso - 0.12 * out + 0.05 * (k - out),
      ...arms(-0.12 * k, -0.1 * k),
      ...hoods(0),
      ...legAt('L', py, -0.03 * k), ...legAt('R', py, 0.04 * k + 0.24 * out, 0.18 * k + 0.05 * out, -0.6 * out),
    };
  });
  // punch: swing the gun housings like clubs, left then right
  const punch = sampled('Punch', 0.85, 17, (p) => {
    const a = p < 0.5 ? Math.sin((p / 0.5) * Math.PI) : 0, b = p >= 0.4 ? Math.sin(((p - 0.4) / 0.6) * Math.PI) : 0;
    const py = R.pelvisY - 0.01;
    return {
      'pelvis.position[y]': py,
      'upperArmL.rotation[x]': R.upperArm - 0.5 * a, 'upperArmR.rotation[x]': R.upperArm - 0.5 * b,
      'elbowL.rotation[x]': R.elbow + 0.3 * a, 'elbowR.rotation[x]': R.elbow + 0.3 * b,
      'gunL.position[z]': 0.04 + a * 0.06, 'gunR.position[z]': 0.04 + b * 0.06,
      'torso.rotation[y]': (b - a) * 0.25,
      ...hoods(0),
      ...legAt('L', py, 0), ...legAt('R', py, 0),
    };
  });
  // jump (a short hop; it has no jets)
  const jump = sampled('Jump', 1.1, 22, (p) => {
    const crouch = p < 0.25 ? ease(p / 0.25) : p < 0.35 ? 1 - (p - 0.25) / 0.1 : p > 0.8 ? Math.sin(((p - 0.8) / 0.2) * Math.PI) * 0.8 : 0;
    const air = p > 0.3 && p < 0.82 ? Math.sin(((p - 0.3) / 0.52) * Math.PI) : 0;
    const py = R.pelvisY - 0.12 * crouch + 0.25 * air;
    return {
      'pelvis.position[y]': py,
      'torso.rotation[x]': R.torso + 0.12 * crouch - 0.05 * air,
      ...arms(0.15 * crouch - 0.15 * air, -0.1 * air),
      ...hoods(-0.2 * air),
      ...legAt('L', py, 0.02 * air, 0.12 * air + 0.25 * air), ...legAt('R', py, 0.02 * air, 0.12 * air + 0.25 * air),
    };
  });
  const hit = sampled('HitRecieve_1', 0.55, 11, (p) => {
    const j = Math.sin(Math.min(1, p / 0.4) * Math.PI) * (1 - p);
    const py = R.pelvisY - 0.015 * j;
    return {
      'pelvis.position[y]': py, 'pelvis.position[z]': -0.03 * j,
      'torso.rotation[x]': R.torso - 0.25 * j, 'torso.rotation[z]': 0.1 * j,
      ...arms(-0.25 * j, 0.15 * j),
      ...hoods(0.2 * j),
      ...legAt('L', py, 0.03 * j), ...legAt('R', py, 0.03 * j),
    };
  });
  // legs fold, the body pitches forward onto its nose and gun arms
  const death = sampled('Death', 2.0, 20, (p) => {
    const k = ease(Math.min(1, p / 0.7));
    const py = R.pelvisY - 0.32 * k;
    return {
      'pelvis.position[y]': py,
      'torso.rotation[x]': R.torso + 0.45 * k, 'torso.rotation[z]': -0.12 * k, 'torso.rotation[y]': 0.18 * k,
      ...arms(0.4 * k, 0.3 * k),
      ...hoods(-0.3 * k),
      ...legAt('L', py, -0.04 * k), ...legAt('R', py, 0.02 * k),
    };
  });
  return [idle, walk, run, shoot, kick, punch, jump, hit, death];
}
