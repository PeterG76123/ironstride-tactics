// RMP-95 Rampart: a 95-ton tracked siege mech. Two armoured track units carry a
// heavy hull; on a turret ring sits a faceted gun turret with an amber cockpit,
// the siege autocannon jutting from its right side, a rotary autocannon arm on
// each side and a twin seeker-missile box above each shoulder. Exhausts at the back.
// Faces +z, 1 unit tall, sits on y = 0. Treads replace legs: road wheels spin when
// it moves, the kick is a ram. Clips: Idle, Walk, Run, Shoot, Kick, Punch, Jump,
// HitRecieve_1, Death.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const C = {
  hull: 0x80877a, hull2: 0x565d51, panel: 0x6c7366, dark: 0x2c302b, joint: 0x4a4f48, hazard: 0xd9a31f,
  amber: 0xffb347, lens: 0x4dff9a, heat: 0xff6a2a, tread: 0x262624,
};
export const REST = { hullY: 0.0 };
const WHEELS = [];

export function buildRampart() {
  WHEELS.length = 0;
  const M = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.55, metalness: 0.35, flatShading: true, ...o });
  const mats = {
    hull: M(C.hull), hull2: M(C.hull2), panel: M(C.panel), dark: M(C.dark, { roughness: 0.7, metalness: 0.4 }),
    joint: M(C.joint, { metalness: 0.75, roughness: 0.35 }), hazard: M(C.hazard, { metalness: 0.3, roughness: 0.6 }),
    chrome: M(0xc9ced6, { metalness: 0.95, roughness: 0.2 }), tread: M(C.tread, { roughness: 0.85, metalness: 0.3 }),
    amber: M(0x2a1806, { emissive: C.amber, emissiveIntensity: 1.0, metalness: 0.5, roughness: 0.1 }),
    lens: M(0x0a2a20, { emissive: C.lens, emissiveIntensity: 1.4 }),
    vent: M(0x1a1416, { emissive: C.heat, emissiveIntensity: 0.6 }),
  };
  for (const k of ['amber', 'lens', 'vent']) mats[k].userData.glow = true;
  for (const k of ['joint', 'chrome', 'tread']) mats[k].userData.clean = true; // only the armour weathers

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
  const grille = (parent, face, w, h, n, x, y, z) => {
    put(box(...(face === 'f' || face === 'b' ? [w, h, 0.004] : [0.004, h, w]), mats.vent), parent, x, y, z);
    for (let i = 0; i < n; i++) {
      const yy = y - h / 2 + ((i + 0.5) * h) / n;
      put(box(...(face === 'f' || face === 'b' ? [w, 0.004, 0.007] : [0.007, 0.004, w]), mats.joint), parent, x, yy, z);
    }
  };
  const chevrons = (parent, w, h, x, y, z, ry = 0) => {
    const g = node('', parent, x, y, z); g.rotation.y = ry;
    put(box(w, h, 0.005, mats.dark), g);
    for (let i = 0; i < 4; i++) put(box(w / 7, h * 1.15, 0.006, mats.hazard), g, -w / 2 + (i + 0.5) * (w / 4), 0, 0.001, 0, 0, 0.6);
  };
  const xmark = (parent, x, y, z, s = 0.03, ry = 0) => { const g = node('', parent, x, y, z); g.rotation.y = ry; put(box(s * 1.3, s * 0.22, 0.004, mats.dark), g, 0, 0, 0, 0, 0, 0.75); put(box(s * 1.3, s * 0.22, 0.004, mats.dark), g, 0, 0, 0, 0, 0, -0.75); };

  const root = new THREE.Group();
  root.name = 'Rampart';
  const hull = node('pelvis', root, 0, REST.hullY, 0); // the whole tank rides on 'pelvis' so shared code finds it

  // ---- two track units
  const TW = 0.16, TL = 0.74, R = 0.055;
  for (const [s, side] of [[1, 'L'], [-1, 'R']]) {
    const tr = node('track' + side, hull, s * 0.3, 0, 0);
    // tread belt: top run, bottom run, sloped ends, with grouser bars
    put(box(TW, 0.03, TL - 0.12, mats.tread), tr, 0, 0.2, 0);
    put(box(TW, 0.03, TL - 0.16, mats.tread), tr, 0, 0.015, 0);
    put(box(TW, 0.03, 0.16, mats.tread), tr, 0, 0.11, TL / 2 - 0.03, -1.0);
    put(box(TW, 0.03, 0.16, mats.tread), tr, 0, 0.11, -TL / 2 + 0.03, 1.0);
    for (let i = 0; i < 14; i++) { const z = -TL / 2 + 0.09 + i * ((TL - 0.18) / 13); put(box(TW + 0.006, 0.012, 0.018, mats.dark), tr, 0, 0.002, z); put(box(TW + 0.006, 0.012, 0.018, mats.dark), tr, 0, 0.217, z); }
    // road wheels, drive sprocket and idler (they spin when moving)
    const wz = [-0.24, -0.12, 0.0, 0.12, 0.24];
    wz.forEach((z, i) => {
      const w = node(`wheel${side}${i + 1}`, tr, 0, 0.065, z);
      put(drum(R, TW - 0.02, mats.joint, 10), w);
      put(drum(R * 0.6, TW - 0.004, mats.hull2, 8), w);
      for (let k = 0; k < 4; k++) put(box(TW - 0.0, 0.01, R * 1.2, mats.dark), w, 0, 0, 0, (k * Math.PI) / 4);
      WHEELS.push(`wheel${side}${i + 1}`);
    });
    for (const [z, nm] of [[TL / 2 - 0.06, 'S'], [-TL / 2 + 0.06, 'I']]) {
      const w = node(`wheel${side}${nm}`, tr, 0, 0.12, z);
      put(drum(0.07, TW - 0.01, mats.joint, 10), w);
      for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; put(box(TW - 0.006, 0.02, 0.02, mats.dark), w, 0, Math.cos(a) * 0.07, Math.sin(a) * 0.07); }
      put(drum(0.03, TW + 0.01, mats.hazard, 8), w);
      WHEELS.push(`wheel${side}${nm}`);
    }
    // armoured side skirt with suspension bolts, fender on top, hazard stripes at the front
    put(box(0.02, 0.1, TL - 0.16, mats.hull), tr, s * (TW / 2 + 0.012), 0.12, 0);
    for (let i = 0; i < 5; i++) put(cyl(0.012, 0.012, 0.02, mats.joint, 6), tr, s * (TW / 2 + 0.024), 0.1, wz[i], 0, 0, Math.PI / 2);
    panel(tr, s > 0 ? 'l' : 'r', 0.22, 0.07, s * (TW / 2 + 0.023), 0.145, -0.15);
    panel(tr, s > 0 ? 'l' : 'r', 0.22, 0.07, s * (TW / 2 + 0.023), 0.145, 0.12);
    put(box(TW + 0.05, 0.025, TL - 0.04, mats.hull2), tr, 0, 0.235, 0);
    put(box(TW + 0.05, 0.08, 0.06, mats.hull), tr, 0, 0.2, TL / 2 - 0.0, -0.5);
    chevrons(tr, TW, 0.022, 0, 0.215, TL / 2 + 0.018);
    xmark(tr, s * (TW / 2 + 0.024), 0.13, 0.27, 0.03, s * Math.PI / 2);
  }
  // ---- hull between the tracks
  put(box(0.44, 0.17, 0.62, mats.hull2), hull, 0, 0.18, 0);
  put(box(0.46, 0.05, 0.6, mats.hull), hull, 0, 0.285, -0.01);
  put(box(0.4, 0.1, 0.1, mats.hull), hull, 0, 0.2, 0.32, -0.6); // glacis
  chevrons(hull, 0.2, 0.025, 0, 0.18, 0.36);
  panel(hull, 't', 0.12, 0.14, -0.14, 0.311, 0.18); panel(hull, 't', 0.12, 0.14, 0.14, 0.311, 0.18);
  panel(hull, 't', 0.1, 0.1, 0.15, 0.311, -0.2);
  for (const s of [1, -1]) put(cyl(0.012, 0.016, 0.03, mats.joint, 6), hull, s * 0.12, 0.31, 0.31); // tow shackles
  // rear: engine deck, grilles and twin exhausts
  grille(hull, 'b', 0.3, 0.08, 5, 0, 0.2, -0.311);
  for (const s of [1, -1]) {
    const ex = node('exhaust' + (s > 0 ? 'L' : 'R'), hull, s * 0.13, 0.3, -0.25); ex.rotation.x = -0.25;
    put(cyl(0.025, 0.03, 0.1, mats.dark), ex, 0, 0.04, 0);
    put(cyl(0.031, 0.031, 0.01, mats.hazard), ex, 0, 0.0, 0);
    put(cyl(0.02, 0.02, 0.008, mats.vent), ex, 0, 0.092, 0);
  }

  // ---- turret
  const torso = node('torso', hull, 0, 0.31, -0.02);
  put(cyl(0.2, 0.22, 0.05, mats.joint, 10), torso, 0, 0.0, 0);
  for (let i = 0; i < 3; i++) put(cyl(0.205, 0.205, 0.006, mats.dark, 10), torso, 0, -0.012 + i * 0.012, 0);
  const tg = new THREE.CylinderGeometry(0.19, 0.24, 0.24, 8, 1).rotateY(Math.PI / 8).scale(1.05, 1, 1.05);
  put(new THREE.Mesh(tg, mats.hull), torso, 0, 0.15, 0);
  put(box(0.3, 0.06, 0.28, mats.hull2), torso, 0, 0.29, -0.02);
  put(box(0.22, 0.04, 0.2, mats.hull), torso, 0, 0.335, -0.03);
  // cockpit: armoured brow with amber glazing
  put(box(0.22, 0.09, 0.07, mats.hull2), torso, 0.0, 0.27, 0.17, -0.3);
  put(box(0.15, 0.045, 0.02, mats.amber), torso, 0.0, 0.272, 0.205, -0.3);
  put(box(0.012, 0.05, 0.024, mats.hull2), torso, 0.0, 0.272, 0.207, -0.3);
  put(box(0.03, 0.02, 0.012, mats.amber), torso, 0.1, 0.3, 0.17); put(box(0.03, 0.02, 0.012, mats.amber), torso, -0.1, 0.3, 0.17);
  put(cylZ(0.016, 0.016, 0.02, mats.dark, 8), torso, 0.06, 0.37, 0.05); put(cylZ(0.01, 0.01, 0.005, mats.lens, 8), torso, 0.06, 0.37, 0.062); // sensor
  for (const [x, h] of [[0.08, 0.12], [0.1, 0.09]]) put(cyl(0.003, 0.003, h, mats.chrome, 6), torso, x, 0.35 + h / 2, -0.1, -0.15);
  for (const s of [1, -1]) {
    panel(torso, s > 0 ? 'l' : 'r', 0.16, 0.1, s * 0.235, 0.15, 0.0);
    grille(torso, s > 0 ? 'l' : 'r', 0.08, 0.05, 4, s * 0.236, 0.07, 0.04);
  }
  xmark(torso, 0.1, 0.14, 0.205, 0.035);
  grille(torso, 'b', 0.16, 0.07, 4, 0, 0.15, -0.231);
  // siege cannon from the right side of the turret
  const gun = node('cannon', torso, -0.12, 0.16, 0.16);
  put(box(0.12, 0.12, 0.1, mats.hull2), gun, 0, 0, 0.0);
  put(cylZ(0.055, 0.06, 0.06, mats.joint, 10), gun, 0, 0, 0.07);
  const barrel = node('barrel', gun, 0, 0, 0.1);
  put(cylZ(0.035, 0.04, 0.24, mats.dark, 10), barrel, 0, 0, 0.12);
  put(cylZ(0.045, 0.045, 0.05, mats.hull2, 10), barrel, 0, 0, 0.25); // muzzle brake
  put(cylZ(0.025, 0.025, 0.052, mats.vent, 10), barrel, 0, 0, 0.252);
  put(cylZ(0.042, 0.042, 0.012, mats.hazard, 10), barrel, 0, 0, 0.03);

  // ---- arms with rotary autocannons, missile boxes over the shoulders
  for (const [s, side] of [[1, 'L'], [-1, 'R']]) {
    const sh = node('shoulder' + side, torso, s * 0.25, 0.2, 0.0);
    put(drum(0.06, 0.07, mats.joint), sh);
    put(box(0.11, 0.11, 0.15, mats.hull), sh, s * 0.05, 0.0, 0.0);
    panel(sh, s > 0 ? 'l' : 'r', 0.12, 0.08, s * 0.106, 0.0, 0.0);
    // twin seeker missile boxes on a mount above the shoulder
    const rack = node('rack' + side, sh, s * 0.05, 0.14, -0.02);
    put(box(0.05, 0.06, 0.05, mats.dark), rack, 0, -0.06, 0);
    for (const [y, sz] of [[0.0, 1], [0.105, 1]]) {
      put(box(0.2, 0.1, 0.14, mats.hull2), rack, s * 0.02, y, 0);
      put(box(0.19, 0.09, 0.006, mats.dark), rack, s * 0.02, y, 0.071);
      for (let i = 0; i < 10; i++) put(cylZ(0.011, 0.011, 0.006, mats.vent, 6), rack, s * 0.02 - 0.072 + (i % 5) * 0.036, y + (i < 5 ? 0.022 : -0.022), 0.074);
      put(box(0.202, 0.012, 0.142, mats.hazard), rack, s * 0.02, y + 0.044, 0);
      panel(rack, s > 0 ? 'l' : 'r', 0.12, 0.06, s * 0.121, y, 0);
    }
    put(cyl(0.006, 0.006, 0.1, mats.dark), rack, -s * 0.09, 0.05, -0.06, 0.3); // feed cable
    // arm and rotary autocannon
    const up = node('upperArm' + side, sh, s * 0.1, -0.03, 0);
    up.rotation.x = 0.1;
    put(drum(0.04, 0.05, mats.joint), up);
    put(box(0.07, 0.13, 0.08, mats.hull2), up, 0, -0.07, 0);
    const el = node('elbow' + side, up, 0, -0.14, 0);
    el.rotation.x = -1.6;
    put(drum(0.035, 0.08, mats.joint), el);
    put(box(0.09, 0.12, 0.1, mats.hull), el, 0, -0.06, 0);
    put(drum(0.05, 0.05, mats.hull2), el, s * 0.07, -0.05, -0.03); // ammo drum
    put(drum(0.052, 0.008, mats.hazard), el, s * 0.09, -0.05, -0.03);
    const bar = node('barrels' + side, el, 0, -0.13, 0.0);
    bar.rotation.x = Math.PI / 2; // spin axis along the gun
    put(cylZ(0.038, 0.038, 0.035, mats.joint, 10), bar, 0, 0, 0);
    for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; put(cylZ(0.009, 0.009, 0.17, mats.dark, 6), bar, Math.cos(a) * 0.022, Math.sin(a) * 0.022, 0.1); }
    put(cylZ(0.036, 0.036, 0.012, mats.hull2, 10), bar, 0, 0, 0.1);
    put(cylZ(0.038, 0.038, 0.016, mats.dark, 10), bar, 0, 0, 0.18);
    // ammo belt from the turret side to the drum
    for (let i = 0; i < 6; i++) { const t = i / 5; put(box(0.026, 0.02, 0.022, i % 2 ? mats.joint : mats.dark), torso, s * (0.24 + t * 0.12), 0.05 - Math.sin(t * Math.PI) * 0.04, -0.12 + t * 0.05); }
  }
  mergeStatic(root);
  root.userData.clips = groundClips(root, makeClips());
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
const spin = (a) => Object.fromEntries(WHEELS.map((w) => [`${w}.rotation[x]`, a]));
const arms = (up, el = -1.6) => ({ 'upperArmL.rotation[x]': up, 'upperArmR.rotation[x]': up, 'elbowL.rotation[x]': el, 'elbowR.rotation[x]': el });

// Lift the hull per frame so the lowest track point stays on the ground while it pitches.
function groundClips(root, clips) {
  root.updateMatrixWorld(true);
  const restMin = new THREE.Box3().setFromObject(root).min.y;
  const mixer = new THREE.AnimationMixer(root), box = new THREE.Box3();
  for (const c of clips) {
    if (c.name === 'Jump') continue;
    const times = c.tracks[0].times;
    const tr = c.tracks.find((t) => t.name === 'pelvis.position[y]');
    const base = tr ? Array.from(tr.values) : times.map(() => REST.hullY);
    const a = mixer.clipAction(c); a.play();
    const vals = times.map((t, i) => { a.time = t; mixer.update(0); root.updateMatrixWorld(true); return base[i] + (restMin - box.setFromObject(root).min.y); });
    a.stop(); mixer.uncacheAction(c);
    if (tr) tr.values = Float32Array.from(vals); else c.tracks.push(new THREE.NumberKeyframeTrack('pelvis.position[y]', times, vals));
  }
  mixer.stopAllAction();
  root.getObjectByName('pelvis').position.y = REST.hullY;
  return clips;
}

function makeClips() {
  const TAU = Math.PI * 2;
  const idle = sampled('Idle', 4, 32, (p) => ({
    'pelvis.position[y]': Math.sin(p * TAU * 6) * 0.0012, // engine rumble
    'torso.rotation[y]': Math.sin(p * TAU) * 0.18,
    'cannon.rotation[x]': Math.sin(p * TAU * 0.5) * 0.04,
    'rackL.rotation[x]': Math.sin(p * TAU + 1) * 0.04, 'rackR.rotation[x]': Math.sin(p * TAU + 2) * 0.04,
    ...arms(0.1 + Math.sin(p * TAU + 1) * 0.03), ...spin(0),
  }));
  const roll = (name, dur, turns, bump, lean) => sampled(name, dur, 24, (p) => ({
    'pelvis.position[y]': Math.abs(Math.sin(p * TAU * 3)) * bump * 0.15,
    'pelvis.rotation[x]': -lean + Math.sin(p * TAU * 2) * bump * 0.25,
    'torso.rotation[z]': Math.sin(p * TAU * 2) * bump * 0.3,
    'torso.rotation[y]': Math.sin(p * TAU) * 0.04,
    ...arms(0.1 - lean), ...spin(p * TAU * turns),
  }));
  const walk = roll('Walk', 1.0, 2, 0.03, 0.0);
  const run = roll('Run', 0.6, 2, 0.05, 0.04);
  // fire: rotary barrels spin, the siege gun recoils, the missile boxes tilt up
  const shoot = sampled('Shoot', 1.0, 30, (p) => {
    const sp = (p < 0.15 ? (p / 0.15) ** 2 * 0.15 : p - 0.075) * TAU * 6;
    const rec = p > 0.15 && p < 0.5 ? Math.max(0, 1 - (p - 0.15) / 0.35) : 0;
    const up = p < 0.12 ? p / 0.12 : p > 0.8 ? (1 - p) / 0.2 : 1;
    return {
      'barrelsL.rotation[z]': sp, 'barrelsR.rotation[z]': -sp,
      'barrel.position[z]': 0.1 - 0.06 * rec,
      'torso.rotation[x]': -0.04 * rec,
      'pelvis.rotation[x]': 0.015 * rec,
      'rackL.rotation[x]': -0.3 * up, 'rackR.rotation[x]': -0.3 * up,
      ...arms(0.1 - 0.08 * up), ...spin(0),
    };
  });
  // kick (no legs): reverse a touch, then ram forward with the nose lifting
  const kick = sampled('Kick', 1.0, 30, (p) => {
    const back = p < 0.3 ? Math.sin((p / 0.3) * Math.PI / 2) : p < 0.45 ? 1 - (p - 0.3) / 0.15 : 0;
    const ram = p >= 0.3 && p < 0.75 ? Math.sin(((p - 0.3) / 0.45) * Math.PI) : 0;
    return {
      'pelvis.position[z]': -0.04 * back + 0.12 * ram, 'pelvis.rotation[x]': -0.1 * ram, 'pelvis.position[y]': 0.02 * ram,
      'torso.rotation[x]': 0.06 * ram, ...arms(0.1 - 0.2 * ram), ...spin(-back * 1.5 + ram * 4),
    };
  });
  // punch: swing the gun-arms like clubs, one then the other
  const punch = sampled('Punch', 0.9, 18, (p) => {
    const a = p < 0.5 ? Math.sin((p / 0.5) * Math.PI) : 0, b = p >= 0.4 ? Math.sin(((p - 0.4) / 0.6) * Math.PI) : 0;
    return { 'upperArmL.rotation[x]': 0.1 - 0.8 * a, 'elbowL.rotation[x]': -1.6 + 0.6 * a, 'upperArmR.rotation[x]': 0.1 - 0.8 * b, 'elbowR.rotation[x]': -1.6 + 0.6 * b, 'torso.rotation[y]': (b - a) * 0.3, ...spin(0) };
  });
  // no jets: a jolt on the suspension
  const jump = sampled('Jump', 1.0, 20, (p) => {
    const air = p > 0.2 && p < 0.7 ? Math.sin(((p - 0.2) / 0.5) * Math.PI) : 0;
    return { 'pelvis.position[y]': 0.08 * air, 'pelvis.rotation[x]': -0.05 * air, ...arms(0.1), ...spin(0) };
  });
  const hit = sampled('HitRecieve_1', 0.5, 10, (p) => {
    const j = Math.sin(Math.min(1, p / 0.35) * Math.PI) * (1 - p);
    return { 'pelvis.rotation[x]': 0.05 * j, 'pelvis.rotation[z]': 0.04 * j, 'torso.rotation[x]': -0.15 * j, 'torso.rotation[y]': 0.15 * j, ...arms(0.1 - 0.2 * j), ...spin(0) };
  });
  // the turret slumps, the guns droop, the hull settles on one track
  const death = sampled('Death', 1.8, 18, (p) => {
    const k = 1 - (1 - Math.min(1, p / 0.6)) ** 2;
    return {
      'pelvis.rotation[z]': 0.1 * k, 'pelvis.position[y]': -0.02 * k,
      'torso.rotation[x]': 0.25 * k, 'torso.rotation[z]': 0.12 * k, 'torso.rotation[y]': 0.4 * k,
      'cannon.rotation[x]': 0.4 * k, 'rackL.rotation[x]': 0.5 * k, 'rackR.rotation[x]': 0.3 * k,
      ...arms(0.1 + 0.7 * k, -1.6 + 1.0 * k), ...spin(0),
    };
  });
  // knocked down: tracks can't fall over, so the turret bends forward over the hull and the guns sag
  const down = sampled('Down', 1.0, 4, () => ({
    'pelvis.rotation[x]': -0.05, 'pelvis.position[y]': -0.01,
    'torso.rotation[x]': 0.42, 'torso.rotation[y]': 0, 'torso.rotation[z]': 0,
    'cannon.rotation[x]': 0.3, 'rackL.rotation[x]': 0.35, 'rackR.rotation[x]': 0.35,
    ...arms(0.65, -1.0), ...spin(0),
  }));
  return [idle, walk, run, shoot, kick, punch, jump, hit, death, down];
}
