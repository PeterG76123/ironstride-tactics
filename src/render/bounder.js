// BND-5J Bounder: a 50-ton jump brawler. Inspired by a kangaroo only in what
// it does - huge legs built to jump and kick - and otherwise pure machine.
// Every visible part maps to the game's loadout: 2 jump jets in each calf and
// 1 in the left torso, the 6-tube rocket pod in the centre torso, medium lasers
// in both arms, the small laser in the head turret, heat sinks and rocket ammo
// in the left torso. Faces +z, stands 1 unit tall, feet on y = 0: the same
// contract as the downloaded mech models. Clips: Idle, Walk, Run, Shoot,
// Kick, Punch, Jump, HitRecieve_1, Death.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const C = {
  hull: 0xa3aab4, hull2: 0x737b86, dark: 0x3a3e46, joint: 0x555b65, hazard: 0xd9a31f,
  glass: 0x67e8ff, lens: 0x4dff9a, flame: 0xffa53a, heat: 0xff6a2a,
};
// rest pose (radians)
const REST = { thigh: -0.72, knee: 1.5, torso: 0.12, upperArm: -0.35, elbow: -1.15, pelvisY: 0.465 };
const flat = (thigh, knee) => -Math.PI / 2 - (thigh + knee); // keeps a foot flat for given hip+knee
const ALL_JETS = ['flameL1', 'flameL2', 'flameR1', 'flameR2', 'flameT'];

export function buildBounder() {
  const M = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.55, metalness: 0.3, flatShading: true, ...o });
  const mats = {
    hull: M(C.hull), hull2: M(C.hull2), panel: M(0x8c939d), dark: M(C.dark, { roughness: 0.7, metalness: 0.4 }), joint: M(C.joint, { metalness: 0.75, roughness: 0.35 }),
    hazard: M(C.hazard, { metalness: 0.3, roughness: 0.6 }), chrome: M(0xc9ced6, { metalness: 0.95, roughness: 0.2 }),
    glass: M(0x0a2630, { emissive: C.glass, emissiveIntensity: 1.3, metalness: 0.2, roughness: 0.1 }),
    lens: M(0x0a2a20, { emissive: C.lens, emissiveIntensity: 1.5 }),
    vent: M(0x1a1416, { emissive: C.heat, emissiveIntensity: 0.6 }),
    flame: new THREE.MeshBasicMaterial({ color: C.flame, transparent: true, opacity: 0.85, depthWrite: false }),
  };
  // the game tints mech paint toward the team colour; these keep their own glow / transparency
  for (const k of ['glass', 'lens', 'vent']) mats[k].userData.glow = true;
  // moving joints, polished rods, tyres and cells don't collect dirt or rust: only the armour does
  for (const k of ['joint', 'chrome', 'tyre', 'rim', 'solar']) if (mats[k]) mats[k].userData.clean = true;
  mats.flame.userData.fx = true;
  // hard edges only: square boxes, eight-sided drums, flat shading
  const box = (w, h, d, m) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  const cyl = (rt, rb, h, m, seg = 8) => new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, Math.min(seg, 8)), m);
  const sph = (r, m) => new THREE.Mesh(new THREE.CylinderGeometry(r, r, r * 1.5, 8).rotateZ(Math.PI / 2), m); // joint drum
  const node = (name, parent, x = 0, y = 0, z = 0) => { const g = new THREE.Group(); g.name = name; g.position.set(x, y, z); parent.add(g); return g; };
  const put = (mesh, parent, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { mesh.position.set(x, y, z); mesh.rotation.set(rx, ry, rz); mesh.castShadow = true; mesh.receiveShadow = true; parent.add(mesh); return mesh; };
  // surface detail: raised armor sub-panel with corner bolts ('f' front, 'b' back, 'l'/'r' sides, 't' top)
  const BT = 0.007;
  const panel = (parent, face, w, h, x, y, z, m = mats.panel, bolts = true) => {
    const t = 0.006;
    const dims = face === 'f' || face === 'b' ? [w, h, t] : face === 't' ? [w, t, h] : [t, h, w];
    put(box(...dims, m), parent, x, y, z);
    if (!bolts) return;
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const u = (a * (w / 2 - 0.009)), v = (b * (h / 2 - 0.009)), o = 0.004;
      const pos = face === 'f' ? [x + u, y + v, z + o] : face === 'b' ? [x + u, y + v, z - o] : face === 't' ? [x + u, y + o, z + v] : face === 'l' ? [x + o, y + v, z + u] : [x - o, y + v, z + u];
      put(box(BT, BT, BT, mats.dark), parent, ...pos);
    }
  };
  // a dark seam line (panel gap)
  const seam = (parent, face, len, x, y, z, vertical = false) => {
    const t = 0.004, th = 0.003;
    const d = face === 'f' || face === 'b' ? (vertical ? [th, len, t] : [len, th, t]) : face === 't' ? [len, t, th] : (vertical ? [t, len, th] : [t, th, len]);
    put(box(...d, mats.dark), parent, x, y, z);
  };
  // a vent grille of n slats
  const grille = (parent, face, w, h, n, x, y, z) => {
    put(box(...(face === 'f' || face === 'b' ? [w, h, 0.004] : [0.004, h, w]), mats.vent), parent, x, y, z);
    for (let i = 0; i < n; i++) {
      const yy = y - h / 2 + ((i + 0.5) * h) / n;
      put(box(...(face === 'f' || face === 'b' ? [w, 0.004, 0.008] : [0.008, 0.004, w]), mats.joint), parent, x, yy, z);
    }
  };
  // a jump-jet nozzle with its flame (flame scale is animated)
  const nozzle = (parent, name, x, y, z, rx = 0, big = 1) => {
    const n = node(name.replace('flame', 'nozzle'), parent, x, y, z);
    n.rotation.x = rx;
    put(cyl(0.028 * big, 0.04 * big, 0.06 * big, mats.joint), n, 0, -0.02 * big, 0);
    put(cyl(0.041 * big, 0.041 * big, 0.012, mats.hazard), n, 0, 0.012, 0);
    put(cyl(0.03 * big, 0.024 * big, 0.012, mats.vent), n, 0, -0.052 * big, 0);
    const f = node(name, n, 0, -0.058 * big, 0);
    f.scale.setScalar(0.001);
    put(new THREE.Mesh(new THREE.ConeGeometry(0.03 * big, 0.2 * big, 8).translate(0, -0.1 * big, 0), mats.flame), f);
    return n;
  };

  const root = new THREE.Group();
  root.name = 'Bounder';
  const pelvis = node('pelvis', root, 0, REST.pelvisY, 0);
  put(box(0.26, 0.11, 0.2, mats.dark), pelvis);
  put(cyl(0.055, 0.055, 0.34, mats.joint), pelvis, 0, -0.01, 0, 0, 0, Math.PI / 2); // hip axle
  put(box(0.12, 0.05, 0.05, mats.hazard), pelvis, 0, -0.045, 0.09); // lift point
  panel(pelvis, 'f', 0.08, 0.05, -0.075, 0.015, 0.101); panel(pelvis, 'f', 0.08, 0.05, 0.075, 0.015, 0.101);
  grille(pelvis, 'b', 0.16, 0.06, 5, 0, 0.0, -0.101);

  // ---- legs: armored thigh, big knee actuator, long shin with the jump ram, wide foot
  for (const [s, side] of [[1, 'L'], [-1, 'R']]) {
    const thigh = node('thigh' + side, pelvis, s * 0.155, 0, 0);
    thigh.rotation.x = REST.thigh;
    put(sph(0.07, mats.joint), thigh);
    put(box(0.14, 0.28, 0.19, mats.hull), thigh, 0, -0.125, 0.0);
    put(box(0.15, 0.17, 0.04, mats.hull2), thigh, 0, -0.11, 0.1); // front armor plate
    put(box(0.02, 0.22, 0.14, mats.dark), thigh, s * 0.078, -0.12, 0); // side actuator housing
    panel(thigh, 'f', 0.11, 0.07, 0, -0.06, 0.123); panel(thigh, 'f', 0.11, 0.07, 0, -0.15, 0.123);
    seam(thigh, 'f', 0.12, 0, -0.105, 0.126);
    panel(thigh, s > 0 ? 'l' : 'r', 0.1, 0.08, s * 0.09, -0.08, 0.0); panel(thigh, s > 0 ? 'l' : 'r', 0.1, 0.08, s * 0.09, -0.17, 0.0);
    panel(thigh, 'b', 0.1, 0.12, 0, -0.12, -0.097, mats.hull2);
    put(box(0.03, 0.03, 0.006, mats.hazard), thigh, s * 0.04, -0.215, 0.126); // unit marking
    const knee = node('knee' + side, thigh, 0, -0.27, 0);
    knee.rotation.x = REST.knee;
    put(cyl(0.068, 0.068, 0.17, mats.joint), knee, 0, 0, 0, 0, 0, Math.PI / 2); // knee actuator drum
    put(cyl(0.072, 0.072, 0.02, mats.hazard), knee, s * 0.075, 0, 0, 0, 0, Math.PI / 2);
    put(box(0.1, 0.3, 0.11, mats.hull), knee, 0, -0.15, 0.01);
    put(box(0.08, 0.14, 0.03, mats.hull2), knee, 0, -0.09, 0.07); // shin guard
    panel(knee, 'f', 0.06, 0.05, 0, -0.06, 0.087); panel(knee, 'f', 0.06, 0.05, 0, -0.12, 0.087);
    panel(knee, 'f', 0.08, 0.07, 0, -0.235, 0.066, mats.panel);
    for (const sd of [1, -1]) { panel(knee, sd > 0 ? 'l' : 'r', 0.08, 0.1, sd * 0.052, -0.1, 0.01, mats.panel, false); seam(knee, sd > 0 ? 'l' : 'r', 0.08, sd * 0.054, -0.2, 0.01); }
    grille(knee, s > 0 ? 'l' : 'r', 0.06, 0.06, 4, s * 0.053, -0.25, -0.01);
    // the jump ram: a big hydraulic cylinder down the back of the shin
    put(cyl(0.03, 0.03, 0.18, mats.dark), knee, 0, -0.1, -0.072);
    put(cyl(0.016, 0.016, 0.16, mats.chrome), knee, 0, -0.23, -0.072);
    // two jump jets in each calf (the game puts 2 jets in each leg)
    nozzle(knee, `flame${side}1`, s * 0.034, -0.2, -0.06, -0.5);
    nozzle(knee, `flame${side}2`, -s * 0.034, -0.2, -0.06, -0.5);
    const ankle = node('ankle' + side, knee, 0, -0.3, 0);
    ankle.rotation.x = flat(REST.thigh, REST.knee);
    put(sph(0.045, mats.joint), ankle);
    // wide splayed foot: three toes and a heel spur for stable landings
    put(box(0.13, 0.15, 0.05, mats.hull2), ankle, 0, -0.06, -0.022);
    for (const t of [-1, 0, 1]) put(box(0.04, 0.12, 0.04, mats.hull), ankle, t * 0.05, -0.17, -0.025, 0, 0, t * 0.22);
    for (const t of [-1, 0, 1]) put(box(0.042, 0.02, 0.042, mats.hazard), ankle, t * 0.062, -0.225, -0.025, 0, 0, t * 0.22);
    put(box(0.06, 0.06, 0.045, mats.dark), ankle, 0, 0.035, -0.025); // heel spur
    put(box(0.1, 0.1, 0.006, mats.panel), ankle, 0, -0.06, 0.006); // top plate
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) put(box(BT, BT, BT, mats.dark), ankle, a * 0.04, -0.06 + b * 0.04, 0.01);
  }

  // ---- torso: armored hull, cockpit, sensor turret with the small laser
  const torso = node('torso', pelvis, 0, 0.05, 0);
  torso.rotation.x = REST.torso;
  put(box(0.32, 0.27, 0.26, mats.hull), torso, 0, 0.17, 0);
  put(box(0.34, 0.07, 0.27, mats.hull2), torso, 0, 0.05, 0); // waist ring
  put(box(0.18, 0.09, 0.05, mats.hull2), torso, 0, 0.29, 0.11); // brow armor
  put(box(0.16, 0.055, 0.03, mats.glass), torso, 0, 0.245, 0.13); // cockpit canopy
  put(box(0.18, 0.012, 0.035, mats.dark), torso, 0, 0.21, 0.13);
  // front: armor panels around the pod and cockpit, seams, bolts
  panel(torso, 'f', 0.07, 0.11, -0.12, 0.12, 0.131); panel(torso, 'f', 0.07, 0.11, 0.12, 0.12, 0.131);
  panel(torso, 'f', 0.06, 0.06, -0.125, 0.25, 0.131, mats.hull2); panel(torso, 'f', 0.06, 0.06, 0.125, 0.25, 0.131, mats.hull2);
  seam(torso, 'f', 0.3, 0, 0.185, 0.132); seam(torso, 'f', 0.11, -0.085, 0.12, 0.132, true); seam(torso, 'f', 0.11, 0.085, 0.12, 0.132, true);
  put(box(0.05, 0.012, 0.006, mats.hazard), torso, -0.12, 0.185, 0.133); put(box(0.05, 0.012, 0.006, mats.hazard), torso, 0.12, 0.185, 0.133);
  // top and back
  panel(torso, 't', 0.12, 0.09, -0.07, 0.306, -0.07); panel(torso, 't', 0.08, 0.09, 0.1, 0.306, 0.05);
  panel(torso, 'b', 0.1, 0.09, 0.07, 0.24, -0.131); grille(torso, 'b', 0.14, 0.05, 4, -0.04, 0.1, -0.131);
  seam(torso, 'b', 0.3, 0, 0.17, -0.132);
  // right side: hatch, seams, bolts
  panel(torso, 'r', 0.08, 0.06, -0.188, 0.22, 0.05); panel(torso, 'r', 0.08, 0.06, -0.188, 0.13, 0.05); seam(torso, 'r', 0.18, -0.19, 0.175, 0.0);
  // waist ring vents
  grille(torso, 'f', 0.1, 0.035, 3, -0.1, 0.05, 0.136); grille(torso, 'f', 0.1, 0.035, 3, 0.1, 0.05, 0.136);
  // centre-torso rocket pod (6 tubes) behind armored doors
  const pod = node('pod', torso, 0, 0.11, 0.13);
  put(box(0.15, 0.1, 0.05, mats.dark), pod);
  for (let i = 0; i < 6; i++) put(cyl(0.015, 0.015, 0.03, mats.joint, 10), pod, -0.045 + (i % 3) * 0.045, 0.022 - Math.floor(i / 3) * 0.044, 0.025, Math.PI / 2);
  for (const [s, side] of [[1, 'L'], [-1, 'R']]) {
    const door = node('podDoor' + side, pod, s * 0.08, 0, 0.032);
    put(box(0.08, 0.105, 0.012, mats.hull2), door, -s * 0.04, 0, 0);
    put(box(0.06, 0.01, 0.013, mats.hazard), door, -s * 0.04, 0.04, 0.001);
  }
  // left torso: radiator stack (the 2 extra heat sinks) and the rocket ammo bin
  put(box(0.03, 0.15, 0.15, mats.dark), torso, 0.17, 0.18, -0.02);
  for (let i = 0; i < 6; i++) put(box(0.036, 0.008, 0.14, mats.joint), torso, 0.17, 0.12 + i * 0.022, -0.02);
  put(box(0.05, 0.07, 0.07, mats.hull2), torso, 0.17, 0.07, 0.07); // ammo bin
  put(box(0.052, 0.012, 0.072, mats.hazard), torso, 0.17, 0.09, 0.07);
  put(box(0.03, 0.2, 0.2, mats.hull2), torso, -0.172, 0.17, 0.0); // right torso armor slab
  // back: fusion core exhaust stacks and the left-torso jump jet
  for (const x of [-0.08, 0.0]) {
    put(box(0.05, 0.16, 0.05, mats.dark), torso, x, 0.22, -0.145);
    put(box(0.04, 0.02, 0.04, mats.vent), torso, x, 0.305, -0.145);
  }
  nozzle(torso, 'flameT', 0.09, 0.12, -0.14, -0.35, 1.25);
  // head turret: sensor block + small laser
  const turret = node('turret', torso, 0, 0.31, -0.01);
  put(cyl(0.06, 0.07, 0.03, mats.joint), turret, 0, 0, 0);
  put(box(0.1, 0.05, 0.11, mats.hull2), turret, 0, 0.035, 0.0);
  put(box(0.07, 0.015, 0.02, mats.glass), turret, 0, 0.04, 0.056);
  put(cyl(0.01, 0.01, 0.08, mats.dark, 10), turret, 0.03, 0.03, 0.09, Math.PI / 2); // small laser
  put(sph(0.009, mats.lens), turret, 0.03, 0.03, 0.13);
  put(cyl(0.004, 0.004, 0.09, mats.chrome, 6), turret, -0.035, 0.1, -0.02); // antenna
  panel(turret, 'l', 0.08, 0.035, 0.051, 0.035, 0.0, mats.panel, false); panel(turret, 'r', 0.08, 0.035, -0.051, 0.035, 0.0, mats.panel, false);
  grille(turret, 'b', 0.07, 0.03, 3, 0, 0.035, -0.056);

  // ---- gun-arms with the medium lasers
  for (const [s, side] of [[1, 'L'], [-1, 'R']]) {
    const sh = node('shoulder' + side, torso, s * 0.19, 0.23, 0.0);
    put(box(0.08, 0.09, 0.12, mats.hull2), sh);
    put(cyl(0.035, 0.035, 0.03, mats.joint), sh, s * 0.045, 0, 0, 0, 0, Math.PI / 2);
    const up = node('upperArm' + side, sh, s * 0.055, -0.02, 0);
    up.rotation.x = REST.upperArm;
    put(box(0.055, 0.13, 0.065, mats.hull), up, 0, -0.06, 0);
    const el = node('elbow' + side, up, 0, -0.13, 0);
    el.rotation.x = REST.elbow;
    put(cyl(0.032, 0.032, 0.07, mats.joint), el, 0, 0, 0, 0, 0, Math.PI / 2);
    put(box(0.075, 0.15, 0.085, mats.hull), el, 0, -0.07, 0);
    for (let i = 0; i < 4; i++) put(box(0.088, 0.008, 0.03, mats.joint), el, 0, -0.04 - i * 0.022, -0.035); // cooling fins
    panel(el, 'f', 0.055, 0.05, 0, -0.04, 0.044); panel(el, 'f', 0.055, 0.04, 0, -0.1, 0.044, mats.hull2);
    panel(el, s > 0 ? 'l' : 'r', 0.07, 0.1, s * 0.039, -0.07, 0.0, mats.panel);
    panel(up, 'f', 0.04, 0.08, 0, -0.06, 0.034, mats.panel);
    panel(sh, 't', 0.07, 0.09, 0, 0.046, 0); put(box(0.06, 0.01, 0.006, mats.hazard), sh, 0, 0.0, 0.062);
    put(cyl(0.019, 0.022, 0.08, mats.dark, 12), el, 0, -0.175, 0.01); // medium laser barrel
    put(cyl(0.024, 0.024, 0.012, mats.hazard, 12), el, 0, -0.145, 0.01);
    put(sph(0.016, mats.lens), el, 0, -0.218, 0.01);
  }
  mergeStatic(root);
  root.userData.clips = makeClips();
  return root;
}

// Merge each joint's fixed pieces into one mesh per material: same look, far
// fewer draw calls (matters on phones with several mechs on the board).
function mergeStatic(root) {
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
const leg = (side, thigh, knee, ankle = flat(thigh, knee)) => ({ [`thigh${side}.rotation[x]`]: thigh, [`knee${side}.rotation[x]`]: knee, [`ankle${side}.rotation[x]`]: ankle });
const jets = (names, vals) => Object.fromEntries(names.map((n) => [`${n}.scale`, vals]));
const arms = (up, el) => ({ 'upperArmL.rotation[x]': up, 'upperArmR.rotation[x]': up, 'elbowL.rotation[x]': el, 'elbowR.rotation[x]': el });

function makeClips() {
  const TAU = Math.PI * 2;
  // hydraulics settle, the turret sweeps for targets
  const idle = sampled('Idle', 3, 24, (p) => ({
    'pelvis.position[y]': R.pelvisY + Math.sin(p * TAU) * 0.004,
    'torso.rotation[x]': R.torso + Math.sin(p * TAU) * 0.012,
    'turret.rotation[y]': Math.sin(p * TAU) * 0.45,
    ...leg('L', R.thigh, R.knee + Math.sin(p * TAU) * 0.02), ...leg('R', R.thigh, R.knee + Math.sin(p * TAU) * 0.02),
    ...arms(R.upperArm + Math.sin(p * TAU + 1) * 0.03, R.elbow),
  }));
  // heavy reverse-knee stride
  const walk = sampled('Walk', 1.0, 16, (p) => {
    const s = Math.sin(p * TAU), lift = (x) => Math.max(0, x) * 0.6;
    return {
      'pelvis.position[y]': R.pelvisY - 0.012 + Math.abs(Math.cos(p * TAU)) * 0.016,
      'torso.rotation[z]': s * 0.035, 'torso.rotation[y]': s * 0.05, 'torso.rotation[x]': R.torso + 0.03,
      'upperArmL.rotation[x]': R.upperArm + s * 0.12, 'upperArmR.rotation[x]': R.upperArm - s * 0.12,
      'turret.rotation[y]': -s * 0.08,
      ...leg('L', R.thigh - s * 0.4, R.knee + lift(-s)), ...leg('R', R.thigh + s * 0.4, R.knee + lift(s)),
    };
  });
  // running uses the big legs: a bounding gait, both legs driving together
  const run = sampled('Run', 0.6, 12, (p) => {
    const air = Math.sin(p * Math.PI);
    const thigh = p < 0.25 ? R.thigh + 0.32 * (p / 0.25) : p < 0.75 ? R.thigh + 0.32 - 0.8 * ((p - 0.25) / 0.5) : R.thigh - 0.48 + 0.48 * ((p - 0.75) / 0.25);
    const knee = p < 0.25 ? R.knee + 0.25 - 0.8 * (p / 0.25) : p < 0.7 ? R.knee - 0.55 + 0.95 * ((p - 0.25) / 0.45) : R.knee + 0.4 - 0.15 * ((p - 0.7) / 0.3);
    const ankle = p > 0.15 && p < 0.45 ? flat(thigh, knee) + 0.55 : flat(thigh, knee);
    return {
      'pelvis.position[y]': R.pelvisY - 0.03 + air * 0.12,
      'torso.rotation[x]': R.torso + 0.12 + air * 0.06,
      ...arms(R.upperArm - 0.25, R.elbow - 0.2),
      ...leg('L', thigh, knee, ankle), ...leg('R', thigh, knee, ankle),
    };
  });
  // fire: arms recoil, pod doors swing open for the rockets
  const shoot = clip('Shoot', [0, 0.06, 0.16, 0.32, 0.55, 0.8], {
    'upperArmL.rotation[x]': [R.upperArm, -0.75, -0.6, -0.65, -0.55, R.upperArm], 'upperArmR.rotation[x]': [R.upperArm, -0.75, -0.6, -0.65, -0.55, R.upperArm],
    'elbowL.rotation[x]': [R.elbow, -0.85, -0.55, -0.8, -0.95, R.elbow], 'elbowR.rotation[x]': [R.elbow, -0.85, -0.55, -0.8, -0.95, R.elbow],
    'podDoorL.rotation[y]': [0, 1.2, 1.5, 1.5, 0.8, 0], 'podDoorR.rotation[y]': [0, -1.2, -1.5, -1.5, -0.8, 0],
    'torso.rotation[x]': [R.torso, R.torso, R.torso - 0.06, R.torso - 0.02, R.torso, R.torso],
    'turret.rotation[y]': [0, 0, 0, 0, 0, 0],
  });
  // kick: plant the left foot, drive the right leg forward and up
  const kick = clip('Kick', [0, 0.25, 0.45, 0.58, 0.8, 1.1], {
    'pelvis.position[y]': [R.pelvisY, 0.445, 0.475, 0.475, 0.455, R.pelvisY],
    'torso.rotation[x]': [R.torso, R.torso + 0.08, R.torso - 0.18, R.torso - 0.18, R.torso, R.torso],
    'thighR.rotation[x]': [R.thigh, -1.15, -1.75, -1.75, -1.2, R.thigh],
    'kneeR.rotation[x]': [R.knee, 2.1, 0.45, 0.4, 1.4, R.knee],
    'ankleR.rotation[x]': [flat(R.thigh, R.knee), -2.6, -1.0, -0.95, -1.9, flat(R.thigh, R.knee)],
    'thighL.rotation[x]': [R.thigh, -0.6, -0.5, -0.5, -0.62, R.thigh], 'kneeL.rotation[x]': [R.knee, 1.55, 1.3, 1.3, 1.45, R.knee],
    'ankleL.rotation[x]': [flat(R.thigh, R.knee), flat(-0.6, 1.55), flat(-0.5, 1.3), flat(-0.5, 1.3), flat(-0.62, 1.45), flat(R.thigh, R.knee)],
    ...arms([R.upperArm, -0.6, -0.1, -0.1, -0.4, R.upperArm], [R.elbow, -1.3, -1.4, -1.4, -1.2, R.elbow]),
  });
  // punch: a one-two with the gun-arms
  const punch = clip('Punch', [0, 0.15, 0.3, 0.45, 0.7], {
    'upperArmL.rotation[x]': [R.upperArm, -1.35, -0.8, R.upperArm, R.upperArm], 'elbowL.rotation[x]': [R.elbow, -0.15, -0.6, R.elbow, R.elbow],
    'upperArmR.rotation[x]': [R.upperArm, R.upperArm, -1.35, -0.8, R.upperArm], 'elbowR.rotation[x]': [R.elbow, R.elbow, -0.15, -0.6, R.elbow],
    'torso.rotation[y]': [0, 0.2, -0.2, 0, 0],
  });
  // jump: crouch, all five jets light, tuck, then the rams absorb the landing
  const jT = [0, 0.2, 0.34, 0.5, 0.8, 0.96, 1.2];
  const thJ = [R.thigh, -1.2, -0.25, -1.2, -1.15, -1.1, R.thigh], knJ = [R.knee, 2.1, 0.55, 1.95, 1.85, 2.05, R.knee];
  const jump = clip('Jump', jT, {
    'pelvis.position[y]': [R.pelvisY, 0.33, 0.51, 0.49, 0.49, 0.345, R.pelvisY],
    'torso.rotation[x]': [R.torso, 0.4, 0.05, 0.2, 0.2, 0.35, R.torso],
    ...Object.fromEntries(['L', 'R'].flatMap((sd) => [[`thigh${sd}.rotation[x]`, thJ], [`knee${sd}.rotation[x]`, knJ], [`ankle${sd}.rotation[x]`, thJ.map((t, i) => (i === 2 ? flat(t, knJ[i]) + 0.85 : flat(t, knJ[i])))]])),
    ...jets(ALL_JETS, [0.001, 0.3, 1.35, 1.0, 0.85, 0.001, 0.001]),
    ...arms([R.upperArm, 0.15, -0.9, -0.5, -0.5, -0.1, R.upperArm], [R.elbow, -1.3, -0.9, -1.2, -1.2, -1.3, R.elbow]),
  });
  const hit = clip('HitRecieve_1', [0, 0.07, 0.22, 0.5], {
    'torso.rotation[x]': [R.torso, R.torso - 0.3, R.torso - 0.08, R.torso],
    'torso.rotation[z]': [0, 0.12, -0.04, 0],
    'turret.rotation[y]': [0, 0.35, -0.1, 0],
    'pelvis.position[z]': [0, -0.03, -0.01, 0],
    'thighL.rotation[x]': [R.thigh, R.thigh + 0.1, R.thigh, R.thigh], 'kneeL.rotation[x]': [R.knee, R.knee + 0.15, R.knee, R.knee],
    'ankleL.rotation[x]': [flat(R.thigh, R.knee), flat(R.thigh + 0.1, R.knee + 0.15), flat(R.thigh, R.knee), flat(R.thigh, R.knee)],
  });
  // legs buckle, the hull folds forward, arms go slack
  const dT = [0, 0.3, 0.8, 1.3, 1.6, 2.0];
  const thD = [R.thigh, -0.95, -1.35, -1.42, -1.42, -1.42], knD = [R.knee, 1.95, 2.6, 2.78, 2.78, 2.78];
  const death = clip('Death', dT, {
    'pelvis.position[y]': [R.pelvisY, 0.38, 0.24, 0.17, 0.17, 0.17],
    'torso.rotation[x]': [R.torso, 0.5, 0.9, 1.3, 1.25, 1.28],
    'torso.rotation[z]': [0, 0.08, 0.15, 0.22, 0.2, 0.21],
    'turret.rotation[y]': [0, 0.3, 0.6, 0.7, 0.7, 0.7],
    ...Object.fromEntries(['L', 'R'].flatMap((sd) => [[`thigh${sd}.rotation[x]`, thD], [`knee${sd}.rotation[x]`, knD], [`ankle${sd}.rotation[x]`, thD.map((t, i) => flat(t, knD[i]))]])),
    ...arms([R.upperArm, -0.7, -0.1, 0.3, 0.25, 0.28], [R.elbow, -0.7, -0.3, -0.05, -0.05, -0.05]),
  });
  return [idle, walk, run, shoot, kick, punch, jump, hit, death];
}
