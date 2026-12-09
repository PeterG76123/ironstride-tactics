// HMF-100 Hammerfall: a 100-ton assault. A massive armoured torso with an
// amber-glazed cockpit, a rotary autocannon on each shoulder fed by ammo belts
// from the back, twin-barrel gun pods for forearms (a large and a medium laser
// each), two medium lasers in the chest, and pillar legs on wide clawed feet.
// Faces +z, 1 unit tall, feet on y = 0. Joints: pelvis, thigh/knee/ankle L/R,
// torso, shoulder/upperArm/elbow L/R, cannon/barrels L/R.
// Clips: Idle, Walk, Run, Shoot, Kick, Punch, Jump, HitRecieve_1, Death. Legs
// use a two-bone solver so the feet stay planted.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const C = {
  hull: 0x8c928a, hull2: 0x5b6258, panel: 0x777e75, dark: 0x2e322e, joint: 0x4b5049, accent: 0xd9a31f,
  amber: 0xffb347, lens: 0x8f7bff, red: 0xff3b3b, heat: 0xff6a2a,
};
export const REST = { thigh: -0.3, knee: 0.6, torso: 0.08, upperArm: 0.1, elbow: -1.5, pelvisY: 0.5 };
export const flat = (thigh, knee) => -(thigh + knee);

export function buildHammerfall() {
  const M = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.55, metalness: 0.35, flatShading: true, ...o });
  const mats = {
    hull: M(C.hull), hull2: M(C.hull2), panel: M(C.panel), dark: M(C.dark, { roughness: 0.7, metalness: 0.4 }),
    joint: M(C.joint, { metalness: 0.75, roughness: 0.35 }), accent: M(C.accent, { metalness: 0.3, roughness: 0.6 }),
    chrome: M(0xc9ced6, { metalness: 0.95, roughness: 0.2 }),
    amber: M(0x2a1806, { emissive: C.amber, emissiveIntensity: 0.9, metalness: 0.5, roughness: 0.1 }),
    lens: M(0x14102a, { emissive: C.lens, emissiveIntensity: 1.6 }),
    red: M(0x2a0808, { emissive: C.red, emissiveIntensity: 1.5 }),
    green: M(0x082a10, { emissive: 0x4dff9a, emissiveIntensity: 1.4 }),
    vent: M(0x1a1416, { emissive: C.heat, emissiveIntensity: 0.6 }),
  };
  for (const k of ['amber', 'lens', 'red', 'green', 'vent']) mats[k].userData.glow = true;
  // moving joints, polished rods, tyres and cells don't collect dirt or rust: only the armour does
  for (const k of ['joint', 'chrome', 'tyre', 'rim', 'solar']) if (mats[k]) mats[k].userData.clean = true;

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
    put(box(...(face === 'f' || face === 'b' ? [w, h, 0.004] : [0.004, h, w]), m), parent, x, y, z);
    for (let i = 0; i < n; i++) {
      const yy = y - h / 2 + ((i + 0.5) * h) / n;
      put(box(...(face === 'f' || face === 'b' ? [w, 0.004, 0.007] : [0.007, 0.004, w]), mats.joint), parent, x, yy, z);
    }
  };
  const xmark = (parent, x, y, z, s = 0.03) => { put(box(s * 1.3, s * 0.22, 0.004, mats.dark), parent, x, y, z, 0, 0, 0.75); put(box(s * 1.3, s * 0.22, 0.004, mats.dark), parent, x, y, z, 0, 0, -0.75); };

  const root = new THREE.Group();
  root.name = 'Hammerfall';
  const pelvis = node('pelvis', root, 0, REST.pelvisY, 0);
  put(box(0.26, 0.1, 0.18, mats.dark), pelvis);
  put(drum(0.055, 0.36, mats.joint), pelvis, 0, -0.01, 0);
  put(box(0.16, 0.08, 0.05, mats.hull), pelvis, 0, -0.01, 0.1, -0.15);
  panel(pelvis, 'f', 0.1, 0.05, 0, -0.005, 0.127);

  // ---- legs: armoured pillars, big knee plates, wide clawed feet
  for (const [s, side] of [[1, 'L'], [-1, 'R']]) {
    const hip = node('hip' + side, pelvis, s * 0.16, -0.01, 0);
    put(drum(0.075, 0.07, mats.hull2), hip);
    put(drum(0.078, 0.008, mats.accent), hip, s * 0.035, 0, 0);
    const thigh = node('thigh' + side, hip, 0, 0, 0);
    thigh.rotation.x = REST.thigh;
    put(box(0.14, 0.21, 0.15, mats.hull), thigh, 0, -0.11, 0);
    put(box(0.15, 0.13, 0.03, mats.hull2), thigh, 0, -0.1, 0.085);
    put(box(0.02, 0.16, 0.11, mats.dark), thigh, s * 0.075, -0.11, 0);
    panel(thigh, 'f', 0.11, 0.05, 0, -0.06, 0.102); panel(thigh, 'f', 0.1, 0.05, 0, -0.16, 0.102, mats.panel, false);
    panel(thigh, s > 0 ? 'l' : 'r', 0.12, 0.1, s * 0.087, -0.11, 0.0);
    xmark(thigh, 0, -0.15, 0.104);
    const knee = node('knee' + side, thigh, 0, -0.22, 0);
    knee.rotation.x = REST.knee;
    put(drum(0.07, 0.15, mats.joint), knee);
    put(drum(0.072, 0.01, mats.accent), knee, s * 0.07, 0, 0);
    put(box(0.13, 0.13, 0.06, mats.hull2), knee, 0, -0.01, 0.07, -0.2); // knee plate
    panel(knee, 'f', 0.09, 0.08, 0, -0.01, 0.102, mats.panel);
    put(box(0.13, 0.25, 0.14, mats.hull), knee, 0, -0.13, -0.01);
    put(box(0.1, 0.15, 0.03, mats.hull2), knee, 0, -0.13, 0.065);
    put(cyl(0.025, 0.025, 0.17, mats.dark), knee, 0, -0.13, -0.088);
    put(cyl(0.014, 0.014, 0.14, mats.chrome), knee, 0, -0.2, -0.088);
    grille(knee, s > 0 ? 'l' : 'r', 0.07, 0.06, 4, s * 0.066, -0.19, 0.0);
    for (const sd of [1, -1]) seam(knee, sd > 0 ? 'l' : 'r', 0.1, sd * 0.067, -0.08, 0.0, true);
    const ankle = node('ankle' + side, knee, 0, -0.25, 0);
    ankle.rotation.x = flat(REST.thigh, REST.knee);
    put(drum(0.05, 0.12, mats.joint), ankle);
    put(box(0.17, 0.06, 0.16, mats.hull2), ankle, 0, -0.04, 0.03);
    for (const t of [-1, 0, 1]) { put(box(0.055, 0.045, 0.1, mats.hull), ankle, t * 0.058, -0.048, 0.15, 0, t * 0.22, 0); put(box(0.056, 0.02, 0.03, mats.dark), ankle, t * 0.07, -0.06, 0.2, 0, t * 0.22, 0); }
    put(box(0.09, 0.05, 0.08, mats.hull), ankle, 0, -0.05, -0.09); // heel spur
    put(box(0.092, 0.02, 0.03, mats.dark), ankle, 0, -0.06, -0.13);
    panel(ankle, 't', 0.12, 0.1, 0, -0.008, 0.03, mats.panel);
  }

  // ---- torso: a massive faceted body with the cockpit
  const torso = node('torso', pelvis, 0, 0.06, 0);
  torso.rotation.x = REST.torso;
  put(box(0.2, 0.08, 0.16, mats.dark), torso, 0, 0.03, 0);
  for (let i = 0; i < 3; i++) put(box(0.21, 0.008, 0.17, mats.joint), torso, 0, 0.01 + i * 0.02, 0);
  const body = new THREE.CylinderGeometry(0.2, 0.17, 0.26, 8, 1).rotateY(Math.PI / 8).scale(1.25, 1, 0.95);
  put(new THREE.Mesh(body, mats.hull), torso, 0, 0.2, 0);
  put(box(0.44, 0.06, 0.32, mats.hull), torso, 0, 0.34, -0.01); // shoulder yoke
  put(box(0.3, 0.04, 0.26, mats.hull2), torso, 0, 0.385, -0.02);
  panel(torso, 't', 0.12, 0.12, -0.08, 0.406, 0.0); panel(torso, 't', 0.12, 0.12, 0.08, 0.406, 0.0);
  // cockpit: an armoured brow over amber glazing
  put(box(0.26, 0.11, 0.08, mats.hull2), torso, 0, 0.285, 0.17, -0.2);
  put(box(0.2, 0.06, 0.02, mats.amber), torso, 0, 0.29, 0.212, -0.2);
  put(box(0.012, 0.065, 0.024, mats.hull2), torso, 0.035, 0.29, 0.213, -0.2);
  put(box(0.012, 0.065, 0.024, mats.hull2), torso, -0.035, 0.29, 0.213, -0.2);
  put(box(0.28, 0.02, 0.09, mats.dark), torso, 0, 0.34, 0.17, -0.2);
  // red sensor eyes and the two chest lasers
  for (const s of [1, -1]) {
    put(cylZ(0.026, 0.026, 0.03, mats.hull2, 8), torso, s * 0.1, 0.2, 0.19);
    put(cylZ(0.017, 0.017, 0.006, mats.red, 8), torso, s * 0.1, 0.2, 0.207);
    put(cylZ(0.016, 0.02, 0.06, mats.dark, 8), torso, s * 0.05, 0.13, 0.2);
    put(cylZ(0.022, 0.022, 0.012, mats.hull2, 8), torso, s * 0.05, 0.13, 0.19);
    put(cylZ(0.011, 0.011, 0.005, mats.lens, 8), torso, s * 0.05, 0.13, 0.232);
    panel(torso, s > 0 ? 'l' : 'r', 0.16, 0.12, s * 0.25, 0.2, 0.0);
    grille(torso, s > 0 ? 'l' : 'r', 0.08, 0.06, 4, s * 0.252, 0.12, 0.05);
    xmark(torso, s * 0.15, 0.25, 0.17);
  }
  seam(torso, 'f', 0.16, 0, 0.165, 0.18);
  put(box(0.06, 0.012, 0.004, mats.accent), torso, 0, 0.09, 0.175);
  for (const [x, h] of [[0.05, 0.1], [0.07, 0.07]]) put(cyl(0.003, 0.003, h, mats.chrome, 6), torso, x, 0.41 + h / 2, -0.08, -0.15);
  // back: reactor housing, exhausts, ammo bins feeding the shoulder cannons
  const back = node('back', torso, 0, 0.22, -0.19);
  put(box(0.28, 0.22, 0.1, mats.hull2), back);
  grille(back, 'b', 0.18, 0.08, 5, 0, -0.03, -0.051);
  panel(back, 'b', 0.09, 0.06, -0.07, 0.065, -0.051); panel(back, 'b', 0.09, 0.06, 0.07, 0.065, -0.051);
  for (const s of [1, -1]) {
    const st = node('stack' + (s > 0 ? 'L' : 'R'), back, s * 0.1, 0.11, -0.02); st.rotation.x = -0.3;
    put(cyl(0.026, 0.03, 0.1, mats.dark), st, 0, 0.04, 0);
    put(cyl(0.032, 0.032, 0.01, mats.accent), st, 0, 0.0, 0);
    put(cyl(0.021, 0.021, 0.008, mats.vent), st, 0, 0.092, 0);
    put(box(0.07, 0.09, 0.07, mats.hull), back, s * 0.17, 0.02, 0.02); // ammo bin
    put(box(0.072, 0.012, 0.072, mats.accent), back, s * 0.17, 0.05, 0.02);
  }

  // ---- shoulders, gun-pod arms, shoulder rotary cannons
  for (const [s, side] of [[1, 'L'], [-1, 'R']]) {
    const sh = node('shoulder' + side, torso, s * 0.27, 0.3, 0.0);
    put(drum(0.06, 0.07, mats.joint), sh);
    put(box(0.13, 0.12, 0.18, mats.hull), sh, s * 0.06, 0.02, 0.0);
    put(box(0.135, 0.05, 0.185, mats.hull2), sh, s * 0.06, 0.07, 0.0);
    panel(sh, s > 0 ? 'l' : 'r', 0.14, 0.08, s * 0.127, 0.015, 0.0);
    xmark(sh, s * 0.06, 0.02, 0.092);
    // rotary cannon on top of the shoulder
    const cannon = node('cannon' + side, sh, s * 0.06, 0.13, 0.02);
    put(box(0.11, 0.09, 0.16, mats.hull2), cannon, 0, 0, -0.02);
    put(box(0.112, 0.02, 0.12, mats.hull), cannon, 0, 0.05, -0.02);
    put(cylZ(0.008, 0.008, 0.006, mats.green, 6), cannon, s * 0.035, 0.035, 0.062);
    const bar = node('barrels' + side, cannon, 0, 0.0, 0.07);
    put(cylZ(0.045, 0.045, 0.04, mats.joint, 10), bar, 0, 0, 0.01);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      put(cylZ(0.01, 0.01, 0.2, mats.dark, 6), bar, Math.cos(a) * 0.026, Math.sin(a) * 0.026, 0.12);
    }
    put(cylZ(0.04, 0.04, 0.016, mats.hull2, 10), bar, 0, 0, 0.12);
    put(cylZ(0.042, 0.042, 0.022, mats.dark, 10), bar, 0, 0, 0.215);
    // ammo belt arcing from the back bin to the cannon
    for (let i = 0; i < 7; i++) {
      const t = i / 6;
      put(box(0.03, 0.022, 0.026, i % 2 ? mats.joint : mats.dark), torso, s * (0.17 + t * 0.16), 0.24 + Math.sin(t * Math.PI) * 0.12 + t * 0.08, -0.2 + t * 0.15);
    }
    const up = node('upperArm' + side, sh, s * 0.1, -0.04, 0);
    up.rotation.x = REST.upperArm;
    put(drum(0.045, 0.06, mats.joint), up);
    put(box(0.08, 0.16, 0.09, mats.hull2), up, 0, -0.09, 0);
    put(box(0.085, 0.07, 0.095, mats.hull), up, 0, -0.06, 0.003);
    put(cyl(0.01, 0.01, 0.13, mats.chrome), up, s * 0.045, -0.09, -0.02);
    const el = node('elbow' + side, up, 0, -0.17, 0);
    el.rotation.x = REST.elbow;
    put(drum(0.04, 0.09, mats.joint), el);
    // gun pod: chunky housing, a large and a medium barrel with heat coils
    put(box(0.12, 0.2, 0.13, mats.hull), el, 0, -0.1, 0.0);
    put(box(0.125, 0.07, 0.135, mats.hull2), el, 0, -0.03, 0.0);
    panel(el, s > 0 ? 'l' : 'r', 0.1, 0.1, s * 0.061, -0.1, 0.0);
    xmark(el, 0, -0.1, 0.066, 0.025);
    put(cyl(0.008, 0.008, 0.006, mats.green, 6), el, s * 0.04, -0.17, 0.066);
    for (const [bz, r, len] of [[0.025, 0.026, 0.14], [-0.04, 0.018, 0.1]]) {
      put(cyl(r, r, len, mats.dark), el, 0, -0.2 - len / 2 + 0.02, bz);
      for (let i = 0; i < 3; i++) put(cyl(r + 0.006, r + 0.006, 0.01, mats.joint), el, 0, -0.21 - i * 0.025, bz);
      put(cyl(r + 0.004, r, 0.02, mats.hull2), el, 0, -0.2 - len + 0.02, bz);
      put(cyl(r * 0.6, r * 0.6, 0.005, mats.lens), el, 0, -0.21 - len + 0.02, bz);
    }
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
    kt.push(new THREE.NumberKeyframeTrack(path, times, vals));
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
let L1 = 0.22, L2 = 0.25, HIP_DY = -0.01, FOOT = 0.09; // FOOT is measured in makeClips
function ik(z, y) {
  const d = Math.min(Math.hypot(z, y), L1 + L2 - 1e-4);
  const a = Math.atan2(-z, -y);
  const b = Math.acos(Math.max(-1, Math.min(1, (L1 * L1 + d * d - L2 * L2) / (2 * L1 * d))));
  const t1 = a - b;
  const kz = -L1 * Math.sin(t1), ky = -L1 * Math.cos(t1);
  return [t1, Math.atan2(-(z - kz), -(y - ky)) - t1];
}
const REST_Z = -L1 * Math.sin(R.thigh) - L2 * Math.sin(R.thigh + R.knee);
const REST_Y = -(L1 * Math.cos(R.thigh) + L2 * Math.cos(R.thigh + R.knee));
// ankle target relative to the hip, from the rest stance: dz forward, lift up, drop = how far the pelvis sank
const legAt = (side, sink, dz, lift = 0, toe = 0) => {
  const [t1, t2] = ik(REST_Z + dz, REST_Y - sink + lift);
  return { [`thigh${side}.rotation[x]`]: t1, [`knee${side}.rotation[x]`]: t2, [`ankle${side}.rotation[x]`]: flat(t1, t2) + toe };
};
const arms = (up, el = R.elbow) => ({ 'upperArmL.rotation[x]': up, 'upperArmR.rotation[x]': up, 'elbowL.rotation[x]': el, 'elbowR.rotation[x]': el });
const ease = (x) => 0.5 - 0.5 * Math.cos(Math.PI * x);
function gait(p, stride, stance, lift) {
  const foot = (q) => {
    q = ((q % 1) + 1) % 1;
    if (q < stance) return { dz: stride * (0.5 - q / stance), lift: 0, toe: 0 };
    const s = (q - stance) / (1 - stance);
    return { dz: stride * (-0.5 + ease(s)), lift: Math.sin(Math.PI * s) * lift, toe: Math.sin(Math.PI * s) * 0.25 };
  };
  return [foot(p), foot(p + 0.5)];
}

function makeClips() {
  const TAU = Math.PI * 2;
  // pelvis offset s (negative = sinks); legs are solved for the same sink so feet stay down
  const pose = (s, o) => ({ 'pelvis.position[y]': R.pelvisY + s, ...o });
  const idle = sampled('Idle', 4, 32, (p) => {
    const s = -0.004 + Math.sin(p * TAU) * 0.004;
    return pose(s, {
      'torso.rotation[y]': Math.sin(p * TAU) * 0.08, 'torso.rotation[x]': R.torso + Math.sin(p * TAU * 2) * 0.008,
      'cannonL.rotation[x]': Math.sin(p * TAU) * 0.05, 'cannonR.rotation[x]': -Math.sin(p * TAU) * 0.05,
      ...arms(R.upperArm + Math.sin(p * TAU + 1) * 0.03),
      ...legAt('L', s, 0), ...legAt('R', s, 0),
    });
  });
  // a slow, heavy stride: the torso rolls over each planted foot
  const walk = sampled('Walk', 1.5, 30, (p) => {
    const [fl, fr] = gait(p, 0.2, 0.62, 0.06);
    const s = -0.02 + Math.abs(Math.cos(p * TAU)) * 0.012, w = Math.sin(p * TAU);
    return pose(s, {
      'torso.rotation[z]': w * 0.035, 'torso.rotation[y]': -w * 0.05, 'torso.rotation[x]': R.torso + 0.02,
      'upperArmL.rotation[x]': R.upperArm - w * 0.06, 'upperArmR.rotation[x]': R.upperArm + w * 0.06, 'elbowL.rotation[x]': R.elbow, 'elbowR.rotation[x]': R.elbow,
      ...legAt('L', s, fl.dz, fl.lift, fl.toe), ...legAt('R', s, fr.dz, fr.lift, fr.toe),
    });
  });
  const run = sampled('Run', 0.95, 24, (p) => {
    const [fl, fr] = gait(p, 0.28, 0.5, 0.09);
    const s = -0.035 + Math.abs(Math.cos(p * TAU)) * 0.025, w = Math.sin(p * TAU);
    return pose(s, {
      'torso.rotation[x]': R.torso + 0.1, 'torso.rotation[z]': w * 0.045, 'torso.rotation[y]': -w * 0.06,
      ...arms(R.upperArm - 0.1),
      ...legAt('L', s, fl.dz, fl.lift, fl.toe), ...legAt('R', s, fr.dz, fr.lift, fr.toe),
    });
  });
  // fire everything: cannon barrels spin, gun pods recoil in turn, the torso rocks
  const shoot = sampled('Shoot', 1.0, 30, (p) => {
    const spin = (p < 0.15 ? (p / 0.15) ** 2 * 0.15 : p - 0.075) * TAU * 6;
    const on = p > 0.12 && p < 0.8;
    const ra = on ? Math.abs(Math.sin(p * TAU * 3)) * 0.1 : 0, rb = on ? Math.abs(Math.cos(p * TAU * 3)) * 0.1 : 0;
    const s = -0.01;
    return pose(s, {
      'barrelsL.rotation[z]': spin, 'barrelsR.rotation[z]': -spin,
      'cannonL.rotation[x]': on ? -0.02 : 0, 'cannonR.rotation[x]': on ? -0.02 : 0,
      'torso.rotation[x]': R.torso - (on ? 0.04 + Math.abs(Math.sin(p * TAU * 6)) * 0.012 : 0),
      'upperArmL.rotation[x]': R.upperArm - 0.06 + ra, 'upperArmR.rotation[x]': R.upperArm - 0.06 + rb, 'elbowL.rotation[x]': R.elbow, 'elbowR.rotation[x]': R.elbow,
      ...legAt('L', s, 0.02), ...legAt('R', s, -0.02),
    });
  });
  // a stomping front kick
  const kick = sampled('Kick', 1.2, 30, (p) => {
    const k = p < 0.3 ? ease(p / 0.3) : p < 0.6 ? 1 : 1 - ease((p - 0.6) / 0.4);
    const out = p < 0.3 ? 0 : p < 0.45 ? ease((p - 0.3) / 0.15) : p < 0.6 ? 1 : 1 - ease((p - 0.6) / 0.4);
    const s = -0.015;
    return pose(s, {
      'torso.rotation[x]': R.torso - 0.1 * out + 0.04 * (k - out),
      ...arms(R.upperArm - 0.1 * k),
      ...legAt('L', s, -0.03 * k), ...legAt('R', s, 0.04 * k + 0.18 * out, 0.1 * k + 0.04 * out, 0.3 * out),
    });
  });
  // punch: swing a gun pod like a club, one then the other
  const punch = sampled('Punch', 1.0, 20, (p) => {
    const a = p < 0.5 ? Math.sin((p / 0.5) * Math.PI) : 0, b = p >= 0.4 ? Math.sin(((p - 0.4) / 0.6) * Math.PI) : 0;
    const s = -0.01;
    return pose(s, {
      'upperArmL.rotation[x]': R.upperArm - 0.7 * a, 'elbowL.rotation[x]': R.elbow + 0.5 * a,
      'upperArmR.rotation[x]': R.upperArm - 0.7 * b, 'elbowR.rotation[x]': R.elbow + 0.5 * b,
      'torso.rotation[y]': (b - a) * 0.25,
      ...legAt('L', s, 0), ...legAt('R', s, 0),
    });
  });
  // no jets: a heavy crouch and a short lift off the ground
  const jump = sampled('Jump', 1.2, 24, (p) => {
    const crouch = p < 0.25 ? ease(p / 0.25) : p < 0.35 ? 1 - (p - 0.25) / 0.1 : p > 0.8 ? Math.sin(((p - 0.8) / 0.2) * Math.PI) * 0.8 : 0;
    const air = p > 0.3 && p < 0.82 ? Math.sin(((p - 0.3) / 0.52) * Math.PI) : 0;
    const s = -0.08 * crouch + 0.12 * air;
    return pose(s, {
      'torso.rotation[x]': R.torso + 0.1 * crouch,
      ...arms(R.upperArm + 0.1 * crouch),
      ...legAt('L', s, 0, 0.12 * air), ...legAt('R', s, 0, 0.12 * air),
    });
  });
  const hit = sampled('HitRecieve_1', 0.6, 12, (p) => {
    const j = Math.sin(Math.min(1, p / 0.4) * Math.PI) * (1 - p);
    const s = -0.012 * j;
    return pose(s, {
      'pelvis.position[z]': -0.02 * j,
      'torso.rotation[x]': R.torso - 0.18 * j, 'torso.rotation[z]': 0.07 * j,
      ...arms(R.upperArm - 0.15 * j),
      ...legAt('L', s, 0.02 * j), ...legAt('R', s, 0.02 * j),
    });
  });
  // the knees give way and the whole thing crashes forward onto its gun pods
  const death = sampled('Death', 2.2, 22, (p) => {
    const k = ease(Math.min(1, p / 0.75));
    const s = -0.26 * k;
    return pose(s, {
      'torso.rotation[x]': R.torso + 0.7 * k, 'torso.rotation[z]': -0.12 * k,
      'cannonL.rotation[x]': 0.3 * k, 'cannonR.rotation[x]': 0.2 * k,
      ...arms(R.upperArm + 0.3 * k, R.elbow + 0.7 * k),
      ...legAt('L', s, -0.05 * k), ...legAt('R', s, 0.04 * k),
    });
  });
  return [idle, walk, run, shoot, kick, punch, jump, hit, death];
}
