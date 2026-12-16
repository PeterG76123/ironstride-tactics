// TLS-90 Telson: a 90-ton scorpion-form assault walker (chassis id 'monolith', which it replaced).
// A low, wide armoured body with the cockpit canopy at the front and overlapping abdomen
// plates behind; four pairs of legs with high knees and small clawed foot pads; two
// jointed front arms that end in twin-barrel gun pods where a scorpion has pincers; a turret
// behind the cockpit with a missile box either side of a twin laser; and a
// five-segment tail that arches up over the back and carries a massive forward-facing
// cannon in place of the sting. Desert sand armour, dark joints, red warning bands.
// Faces +z, feet on y = 0. The walker's own left is +x.
// Joints: body; dorsal (turret) -> podL/R; hip<L|R><1-4> (yaw) -> fem (pitch) -> tib -> tar; palpL/R -> elbowL/R -> gunL/R;
// tail0..tail4 -> cannon -> barrel.
// Clips: Idle, Walk, Run, Shoot, Kick, Punch, Jump, HitRecieve_1, Death.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js';

const C = {
  sand: 0xb49a68, sand2: 0x8a734c, dark: 0x2a2622, joint: 0x4b4a48, accent: 0x15130f,
  gun: 0x3a3b3d, red: 0xa8321f, glass: 0x2a1a08,
};
export const REST = { bodyY: 0.3, tail: [-1.15, 0.58, 0.6, 0.6, 0.62], palp: 0.55, elbow: -1.05, palpUp: -0.12 };
const LF = 0.21, LT = 0.28, HIP_DY = -0.005;
// hip positions on the body (x, z), left side; the right side mirrors them
const HIPS = { 1: [0.15, 0.14], 2: [0.17, 0.05], 3: [0.17, -0.05], 4: [0.15, -0.14] };
// resting foot positions (x, z) in body space, left side: the legs fan out forward and back
const FEET = { 1: [0.43, 0.38], 2: [0.5, 0.13], 3: [0.5, -0.15], 4: [0.42, -0.4] };
const TAIL_SEG = 0.15;

export function buildTelson() {
  const M = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.62, metalness: 0.28, flatShading: true, ...o });
  const mats = {
    sand: M(C.sand), sand2: M(C.sand2), dark: M(C.dark, { roughness: 0.75, metalness: 0.4 }), red: M(C.red, { roughness: 0.55 }),
    joint: M(C.joint, { metalness: 0.75, roughness: 0.35 }), accent: M(C.accent), gun: M(C.gun, { metalness: 0.8, roughness: 0.38 }),
    chrome: M(0xc9ced6, { metalness: 0.95, roughness: 0.2 }),
    glass: M(C.glass, { metalness: 0.9, roughness: 0.05, emissive: 0x6a3a10, emissiveIntensity: 0.35 }),
    lamp: M(0x2a0a06, { emissive: 0xff4a2a, emissiveIntensity: 1.4 }),
    vent: M(0x1a1416, { emissive: 0xff6a2a, emissiveIntensity: 0.5 }),
  };
  for (const k of ['glass', 'lamp', 'vent']) mats[k].userData.glow = true;
  for (const k of ['joint', 'chrome', 'gun']) mats[k].userData.clean = true;

  const box = (w, h, d, m) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  const cyl = (rt, rb, h, m, seg = 12) => new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m);
  const cylZ = (rt, rb, h, m, seg = 12) => new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg).rotateX(Math.PI / 2), m);
  const cylX = (rt, rb, h, m, seg = 12) => new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg).rotateZ(-Math.PI / 2), m);
  const drum = (r, len, m, seg = 14) => new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, seg).rotateZ(Math.PI / 2), m);
  const hull = (pts, m) => new THREE.Mesh(new ConvexGeometry(pts.map(([x, y, z]) => new THREE.Vector3(x, y, z))), m);
  const mirror = (pts) => pts.flatMap(([x, y, z]) => (x ? [[x, y, z], [-x, y, z]] : [[x, y, z]]));
  const node = (name, parent, x = 0, y = 0, z = 0) => { const g = new THREE.Group(); g.name = name; g.position.set(x, y, z); parent.add(g); return g; };
  const put = (mesh, parent, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { mesh.position.set(x, y, z); mesh.rotation.set(rx, ry, rz); mesh.castShadow = true; mesh.receiveShadow = true; parent.add(mesh); return mesh; };
  // black-and-red warning band
  const band = (parent, w, x, y, z, ry = 0) => {
    const g = node('band', parent, x, y, z); g.rotation.y = ry;
    put(box(w, 0.02, 0.004, mats.red), g);
    for (let i = 0; i < Math.floor(w / 0.02); i++) put(box(0.007, 0.022, 0.005, mats.accent), g, -w / 2 + 0.011 + i * 0.02, 0, 0.0005, 0, 0, 0.6);
  };

  const root = new THREE.Group();
  root.name = 'Telson';
  const body = node('body', root, 0, REST.bodyY, 0);

  // ---- front body (prosoma): a wide, low armoured shield, flat underneath, cockpit at the front
  put(hull(mirror([[0.2, -0.04, 0.2], [0.21, -0.04, -0.08], [0.17, 0.06, 0.18], [0.19, 0.07, -0.08], [0.1, 0.1, 0.12], [0.12, 0.11, -0.08], [0.12, -0.05, 0.27], [0.08, 0.04, 0.29]]), mats.sand), body);
  put(box(0.3, 0.03, 0.34, mats.dark), body, 0, -0.06, 0.06); // belly
  // armoured rims over the hips
  for (const s of [1, -1]) put(hull([[0.2, 0.0, 0.2], [0.21, 0.0, -0.1], [0.215, 0.05, 0.18], [0.225, 0.05, -0.1], [0.18, 0.07, 0.16], [0.19, 0.075, -0.1]].map(([x, y, z]) => [x * s, y, z]), mats.sand2), body);
  // cockpit: a raised armoured hood with a wrap-round amber canopy, eye lamps either side
  put(hull(mirror([[0.075, 0.09, 0.2], [0.085, 0.1, 0.06], [0.05, 0.155, 0.08], [0.04, 0.14, 0.17], [0.06, 0.06, 0.27], [0.0, 0.1, 0.28]]), mats.sand2), body);
  put(hull(mirror([[0.068, 0.085, 0.215], [0.058, 0.06, 0.275], [0.035, 0.13, 0.19], [0.0, 0.1, 0.287], [0.0, 0.145, 0.18]]), mats.glass), body);
  for (const s of [1, -1]) for (const k of [0, 1]) put(cylZ(0.011, 0.011, 0.01, mats.lamp), body, s * (0.105 + k * 0.035), 0.065 - k * 0.012, 0.245 - k * 0.03);
  put(box(0.12, 0.012, 0.03, mats.dark), body, 0, 0.158, 0.11); // sensor strip on the hood
  // chin laser under the cockpit
  put(cylZ(0.016, 0.016, 0.08, mats.gun), body, 0, -0.035, 0.3);
  put(cylZ(0.011, 0.011, 0.004, mats.vent), body, 0, -0.035, 0.341);

  // ---- dorsal turret just behind the cockpit: a missile box either side of a twin laser
  const dorsal = node('dorsal', body, 0, 0.1, -0.05);
  dorsal.scale.setScalar(1.5);
  put(cyl(0.075, 0.082, 0.025, mats.dark, 16), dorsal, 0, 0.012, 0);
  put(hull(mirror([[0.05, 0.02, 0.06], [0.055, 0.02, -0.07], [0.04, 0.075, 0.04], [0.045, 0.07, -0.06], [0.03, 0.02, 0.085]]), mats.sand2), dorsal);
  put(box(0.07, 0.01, 0.09, mats.dark), dorsal, 0, 0.078, -0.01);
  // twin laser in the middle
  for (const k of [-1, 1]) {
    put(cylZ(0.011, 0.011, 0.12, mats.gun), dorsal, k * 0.016, 0.05, 0.12);
    put(cylZ(0.015, 0.015, 0.02, mats.gun), dorsal, k * 0.016, 0.05, 0.17);
    put(cylZ(0.008, 0.008, 0.004, mats.accent), dorsal, k * 0.016, 0.05, 0.181); // dark bore: no glow, so they don't read as eyes
  }
  // missile boxes on short arms either side (they kick back when firing)
  for (const [s, side] of [[1, 'L'], [-1, 'R']]) {
    put(box(0.03, 0.022, 0.03, mats.joint), dorsal, s * 0.06, 0.045, -0.005);
    const pod = node('pod' + side, dorsal, s * 0.1, 0.05, 0.0);
    put(box(0.06, 0.07, 0.12, mats.sand), pod);
    put(box(0.062, 0.012, 0.122, mats.red), pod, 0, 0.03, 0);
    put(box(0.05, 0.058, 0.004, mats.dark), pod, 0, -0.004, 0.061);
    for (let r = 0; r < 3; r++) for (let c = 0; c < 2; c++) put(cylZ(0.009, 0.009, 0.006, mats.accent), pod, -0.012 + c * 0.024, 0.014 - r * 0.018, 0.063);
    put(box(0.004, 0.05, 0.08, mats.dark), pod, s * 0.031, -0.005, -0.01);
  }
  put(box(0.03, 0.03, 0.02, mats.gun), dorsal, 0, 0.09, 0.02); // sensor on top
  put(cylZ(0.009, 0.009, 0.004, mats.glass), dorsal, 0, 0.09, 0.031);

  // ---- abdomen: four overlapping plates stepping down and narrowing towards the tail
  const plates = [[0.2, 0.11, -0.06, -0.19], [0.19, 0.105, -0.17, -0.3], [0.175, 0.1, -0.28, -0.4], [0.15, 0.09, -0.38, -0.49]];
  plates.forEach(([w, h, z0, z1], i) => {
    const y0 = -0.01 * i;
    put(hull(mirror([[w, y0 - 0.045, z0], [w * 0.92, y0 - 0.045, z1], [w * 0.85, y0 + h * 0.6, z0], [w * 0.78, y0 + h * 0.55, z1], [w * 0.45, y0 + h, z0 - 0.01], [w * 0.4, y0 + h * 0.92, z1]]), i % 2 ? mats.sand2 : mats.sand), body);
    put(box(w * 1.6, 0.012, 0.012, mats.dark), body, 0, y0 + h * 0.75, z1 + 0.01); // dark seam between plates
  });
  put(box(0.24, 0.03, 0.42, mats.dark), body, 0, -0.07, -0.27); // belly under the abdomen
  for (const s of [1, -1]) {
    // flank vents and a warning band along each side
    put(box(0.006, 0.04, 0.16, mats.vent), body, s * 0.197, 0.01, -0.22);
    for (let i = 0; i < 5; i++) put(box(0.008, 0.044, 0.006, mats.dark), body, s * 0.2, 0.01, -0.15 - i * 0.035);
    band(body, 0.12, s * 0.212, 0.03, 0.06, s * Math.PI / 2);
  }

  // ---- tail: five segments arching up over the back, then the cannon
  let parent = node('tailBase', body, 0, 0.03, -0.49);
  put(drum(0.06, 0.14, mats.joint), parent);
  for (let i = 0; i < 5; i++) {
    const seg = node('tail' + i, parent, 0, i === 0 ? 0 : TAIL_SEG, 0);
    seg.rotation.x = REST.tail[i];
    const w = 0.085 - i * 0.006, d = 0.075 - i * 0.004;
    if (i) put(drum(0.045 - i * 0.003, w * 1.5, mats.joint), seg);
    // segment armour: a ridged box, sand on top, darker underside
    put(hull(mirror([[w * 0.7, 0.02, -d], [w * 0.7, TAIL_SEG - 0.02, -d], [w * 0.75, 0.03, d * 0.7], [w * 0.75, TAIL_SEG - 0.03, d * 0.7], [0, 0.03, -d * 1.3], [0, TAIL_SEG - 0.02, -d * 1.2]]), mats.sand), seg);
    put(box(w * 1.1, TAIL_SEG * 0.6, 0.02, mats.dark), seg, 0, TAIL_SEG / 2, d * 0.72);
    if (i === 2) band(seg, w * 1.3, 0, TAIL_SEG * 0.5, -d * 1.15 - 0.004, Math.PI);
    // hydraulic ram on the inside of the curve
    put(cyl(0.01, 0.01, TAIL_SEG * 0.7, mats.chrome), seg, 0, TAIL_SEG * 0.5, d * 0.85);
    parent = seg;
  }
  // the cannon: a heavy mount at the tip of the tail, levelled to fire straight ahead
  const cannon = node('cannon', parent, 0, TAIL_SEG, 0);
  put(drum(0.042, 0.12, mats.joint), cannon);
  const lvl = node('cannonLevel', cannon); // (kept level by the clips through cannon.rotation)
  // breech housing: a big bulb like a scorpion's sting gland, red-banded
  put(hull(mirror([[0.085, -0.05, -0.15], [0.085, 0.07, -0.15], [0.095, -0.06, 0.05], [0.095, 0.08, 0.05], [0.06, -0.08, 0.15], [0.06, 0.08, 0.15], [0.05, 0.1, -0.05], [0.04, -0.09, -0.08]]), mats.sand), lvl, 0, 0.0, 0.0);
  put(box(0.2, 0.025, 0.004, mats.red), lvl, 0, 0.0, 0.152);
  put(box(0.016, 0.13, 0.19, mats.dark), lvl, 0.098, 0.01, -0.02);
  put(box(0.016, 0.13, 0.19, mats.dark), lvl, -0.098, 0.01, -0.02);
  for (let i = 0; i < 4; i++) put(box(0.02, 0.008, 0.16, mats.joint), lvl, 0.1, -0.035 + i * 0.03, -0.02);
  put(box(0.05, 0.035, 0.08, mats.gun), lvl, 0, 0.1, 0.0); // targeting optic on top
  put(cylZ(0.014, 0.014, 0.006, mats.glass), lvl, 0, 0.1, 0.043);
  // the barrel (recoils): a thick jacket, cooling rings, a long tube and a slotted muzzle brake
  const barrel = node('barrel', lvl, 0, 0, 0.14);
  put(cylZ(0.068, 0.072, 0.16, mats.gun, 16), barrel, 0, 0, 0.08);
  for (let i = 0; i < 4; i++) put(cylZ(0.076, 0.076, 0.016, mats.joint, 16), barrel, 0, 0, 0.03 + i * 0.04);
  put(cylZ(0.05, 0.056, 0.42, mats.gun, 16), barrel, 0, 0, 0.36);
  put(cylZ(0.058, 0.058, 0.03, mats.red, 16), barrel, 0, 0, 0.5);
  put(box(0.14, 0.09, 0.11, mats.gun), barrel, 0, 0, 0.625);
  for (const s of [1, -1]) for (let i = 0; i < 3; i++) put(box(0.006, 0.066, 0.018, mats.accent), barrel, s * 0.071, 0, 0.595 + i * 0.03);
  put(cylZ(0.034, 0.034, 0.004, mats.accent), barrel, 0, 0, 0.682);
  put(cylZ(0.01, 0.01, 0.3, mats.dark), barrel, 0, -0.064, 0.3); // feed line under the tube

  // ---- front arms: shoulder, upper arm, elbow, and a twin-barrel gun pod in place of the pincer
  for (const [s, side] of [[1, 'L'], [-1, 'R']]) {
    const palp = node('palp' + side, body, s * 0.14, 0.0, 0.24);
    put(new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 8), mats.joint), palp);
    const up = node('palpUp' + side, palp);
    put(hull(mirror([[0.035, 0.035, 0.0], [0.035, -0.03, 0.0], [0.028, 0.03, 0.2], [0.028, -0.025, 0.2]]).map(([x, y, z]) => [x, y, z]), mats.sand2), up);
    put(cyl(0.008, 0.008, 0.15, mats.chrome).rotateX(Math.PI / 2), up, s * 0.03, -0.035, 0.1);
    const elbow = node('elbow' + side, up, 0, 0, 0.2);
    put(cyl(0.034, 0.034, 0.08, mats.joint, 12), elbow);
    put(hull(mirror([[0.03, 0.03, 0.0], [0.03, -0.028, 0.0], [0.034, 0.035, 0.13], [0.034, -0.03, 0.13]]), mats.sand), elbow);
    // the gun pod is kept pointing straight ahead (gun rotation cancels the arm angles)
    const gun = node('gun' + side, elbow, 0, 0, 0.13);
    put(hull(mirror([[0.06, 0.05, -0.04], [0.06, -0.045, -0.04], [0.065, 0.055, 0.07], [0.065, -0.05, 0.07], [0.045, 0.04, 0.13], [0.045, -0.035, 0.13]]), mats.sand), gun);
    put(box(0.135, 0.012, 0.11, mats.dark), gun, 0, 0.0, 0.03);
    band(gun, 0.08, s * 0.067, 0.0, 0.03, s * Math.PI / 2);
    for (const k of [-1, 1]) {
      put(cylZ(0.019, 0.019, 0.18, mats.gun), gun, k * 0.025, 0.012, 0.18);
      put(cylZ(0.024, 0.024, 0.03, mats.joint), gun, k * 0.025, 0.012, 0.25);
      put(cylZ(0.012, 0.012, 0.004, mats.accent), gun, k * 0.025, 0.012, 0.271);
    }
    put(box(0.03, 0.025, 0.05, mats.gun), gun, 0, -0.045, 0.1); // a lower sight
  }

  // ---- legs: hip swivel, femur rising to a high knee, tibia down to a clawed foot pad
  for (const [s, side] of [[1, 'L'], [-1, 'R']]) for (const [k, [hx, hz]] of Object.entries(HIPS)) {
    const n = side + k;
    const hip = node('hip' + n, body, s * hx, HIP_DY, hz);
    // right legs are built facing outward by a FIXED half turn, so the animated hip swivel stays
    // within +-90 degrees: a clone re-expresses bigger Euler angles as flips about x and z, which
    // the animation (it only drives y) would then leave in place and fold the leg under the body
    let base = hip;
    if (s < 0) { base = node('flip' + n, hip); base.rotation.y = Math.PI; }
    put(cyl(0.04, 0.045, 0.06, mats.joint), base);
    const fem = node('fem' + n, base);
    put(drum(0.03, 0.07, mats.joint).rotateY(Math.PI / 2), fem);
    put(hull([[0.0, 0.028, 0.026], [0.0, 0.028, -0.026], [0.0, -0.022, 0.024], [0.0, -0.022, -0.024], [LF, 0.02, 0.02], [LF, 0.02, -0.02], [LF, -0.016, 0.018], [LF, -0.016, -0.018], [LF * 0.5, 0.045, 0]], mats.sand), fem);
    put(box(LF * 0.6, 0.012, 0.03, mats.dark), fem, LF * 0.5, -0.025, 0);
    const tib = node('tib' + n, fem, LF, 0, 0);
    put(new THREE.Mesh(new THREE.SphereGeometry(0.03, 10, 8), mats.joint), tib);
    put(hull([[0.0, 0.025, 0.022], [0.0, 0.025, -0.022], [0.0, -0.02, 0.02], [0.0, -0.02, -0.02], [LT - 0.03, 0.012, 0.012], [LT - 0.03, 0.012, -0.012], [LT - 0.03, -0.01, 0.01], [LT - 0.03, -0.01, -0.01]], mats.sand2), tib);
    put(box(LT * 0.45, 0.01, 0.026, mats.red), tib, LT * 0.3, 0.026, 0);
    // the foot pad stays level: a small dark block with three short claws
    const tar = node('tar' + n, tib, LT, 0, 0);
    put(cyl(0.016, 0.02, 0.03, mats.joint), tar, 0, 0.012, 0);
    put(box(0.05, 0.012, 0.045, mats.dark), tar, 0.005, -0.006, 0);
    for (const c of [-1, 0, 1]) put(hull([[0.02, -0.0, c * 0.016 - 0.006], [0.02, -0.0, c * 0.016 + 0.006], [0.02, -0.012, c * 0.016], [0.05, -0.012, c * 0.02]], mats.accent), tar);
  }

  for (const [k, v] of Object.entries({ ...legs(REST.bodyY, {}), ...tail(), ...arms() })) {
    const [nm, prop] = k.split('.'); const axis = prop.match(/\[(\w)\]/)[1];
    root.getObjectByName(nm)[prop.split('[')[0]][axis] = v;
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

// ---------------------------------------------------------------- posing
const R = REST;
// one leg reaching for its foot target: hip swivel towards it, then a two-bone solve in
// that vertical plane with the knee UP (spider/scorpion style); the foot pad stays level
function leg(n, bodyY, dz = 0, lift = 0, dx = 0, roll = 0) {
  const s = n[0] === 'L' ? 1 : -1, k = n[1];
  const [hx, hz] = HIPS[k], [fx, fz] = FEET[k];
  const vx = s * (fx + dx - hx), vz = fz + dz - hz;
  const hipY = bodyY + HIP_DY + Math.sin(roll) * hx * s;
  const vy = lift - hipY;
  let yaw = Math.atan2(-vz, vx);
  if (s < 0) yaw = yaw < 0 ? yaw + Math.PI : yaw - Math.PI; // right legs: relative to their fixed half turn
  const r = Math.hypot(vx, vz);
  const d = Math.min(Math.hypot(r, vy), LF + LT - 1e-4);
  const a = Math.atan2(vy, r) + Math.acos(Math.max(-1, Math.min(1, (LF * LF + d * d - LT * LT) / (2 * LF * d))));
  const kx = LF * Math.cos(a), ky = LF * Math.sin(a);
  const c = Math.atan2(vy - ky, r - kx);
  return { [`hip${n}.rotation[y]`]: yaw, [`fem${n}.rotation[z]`]: a, [`tib${n}.rotation[z]`]: c - a, [`tar${n}.rotation[z]`]: -c };
}
const LEGS = ['L1', 'L2', 'L3', 'L4', 'R1', 'R2', 'R3', 'R4'];
const legs = (bodyY, pose, roll = 0) => Object.assign({}, ...LEGS.map((n) => leg(n, bodyY, pose[n]?.dz || 0, pose[n]?.lift || 0, pose[n]?.dx || 0, roll)));
// tail curl: angles per segment (added to the rest curl); the cannon is levelled unless tilted
function tail(add = [0, 0, 0, 0, 0], tilt = 0, sway = 0, recoil = 0) {
  const t = R.tail.map((a, i) => a + (add[i] || 0));
  const o = Object.fromEntries(t.map((a, i) => [`tail${i}.rotation[x]`, a]));
  o['tailBase.rotation[y]'] = sway;
  o['cannon.rotation[x]'] = -t.reduce((x, y) => x + y, 0) + tilt;
  o['barrel.position[z]'] = 0.14 - recoil;
  return o;
}
// front arms: spread out from the shoulders, bent in at the elbow, guns kept facing ahead
function arms(l = 0, r = 0, raise = 0, kickL = 0, kickR = 0) {
  const o = {};
  for (const [s, side, ext] of [[1, 'L', l], [-1, 'R', r]]) {
    const p = (R.palp - ext * 0.4) * s, e = (R.elbow + ext * 0.75) * s;
    o[`palp${side}.rotation[y]`] = p;
    o[`palpUp${side}.rotation[x]`] = R.palpUp - raise;
    o[`elbow${side}.rotation[y]`] = e;
    o[`gun${side}.rotation[y]`] = -(p + e);
    o[`gun${side}.rotation[x]`] = -(R.palpUp - raise);
    o[`gun${side}.position[z]`] = 0.13 - (side === 'L' ? kickL : kickR) * 0.03;
  }
  return o;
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
// dorsal turret: swivel, and the missile boxes kicking back
const top = (yaw = 0, kl = 0, kr = 0) => ({ 'dorsal.rotation[y]': yaw, 'podL.position[z]': -0.025 * kl, 'podR.position[z]': -0.025 * kr });
function foot(q, stride, stance, lift) {
  q = ((q % 1) + 1) % 1;
  if (q < stance) return { dz: stride * (0.5 - q / stance), lift: 0 };
  const s = (q - stance) / (1 - stance);
  return { dz: stride * (-0.5 + ease(s)), lift: Math.sin(Math.PI * s) * lift };
}
// alternating tetrapod: L1 R2 L3 R4 step together, then R1 L2 R3 L4 (with a small ripple)
const GAIT = { L1: 0, R2: 0.04, L3: 0.08, R4: 0.12, R1: 0.5, L2: 0.54, R3: 0.58, L4: 0.62 };
const base = (y, rx = 0, rz = 0) => ({ 'body.position[y]': y, 'body.rotation[x]': rx, 'body.rotation[z]': rz });

function makeClips() {
  const TAU = Math.PI * 2;
  const idle = sampled('Idle', 4, 40, (p) => {
    const y = R.bodyY + Math.sin(p * TAU) * 0.004;
    return { ...base(y), ...legs(y, {}), ...tail([0, Math.sin(p * TAU) * 0.03, 0, -Math.sin(p * TAU) * 0.03, 0], 0, Math.sin(p * TAU + 1) * 0.06), ...arms(Math.sin(p * TAU) * 0.05, -Math.sin(p * TAU) * 0.05), ...top(Math.sin(p * TAU + 2) * 0.3) };
  });
  const walk = sampled('Walk', 1.1, 32, (p) => {
    const pose = Object.fromEntries(Object.entries(GAIT).map(([n, o]) => [n, foot(p + o, 0.16, 0.6, 0.06)]));
    const y = R.bodyY + Math.sin(p * TAU * 2) * 0.005;
    return { ...base(y, 0, Math.sin(p * TAU) * 0.02), ...legs(y, pose), ...tail([0, 0, Math.sin(p * TAU * 2) * 0.03, 0, 0], 0, Math.sin(p * TAU) * 0.08), ...arms(0.1 + Math.sin(p * TAU) * 0.06, 0.1 - Math.sin(p * TAU) * 0.06), ...top() };
  });
  const run = sampled('Run', 0.6, 20, (p) => {
    const pose = Object.fromEntries(Object.entries(GAIT).map(([n, o]) => [n, foot(p + o, 0.24, 0.5, 0.08)]));
    const y = R.bodyY - 0.015 + Math.abs(Math.sin(p * TAU)) * 0.012;
    return { ...base(y, 0.04), ...legs(y, pose), ...tail([0.12, 0.08, 0, 0, 0], 0, Math.sin(p * TAU) * 0.06), ...arms(0.3, 0.3, 0.1), ...top() };
  });
  // fire: the body braces low, the tail rears to bring the cannon up, a huge recoil, then the arm guns
  const shoot = sampled('Shoot', 1.2, 36, (p) => {
    const up = p < 0.18 ? ease(p / 0.18) : p > 0.8 ? 1 - ease((p - 0.8) / 0.2) : 1;
    const kick = (a, b) => (p > a && p < b ? Math.sin(((p - a) / (b - a)) * Math.PI) : 0);
    const k = kick(0.3, 0.48);
    const y = R.bodyY - 0.03 * up;
    return { ...base(y, 0.03 * k), ...legs(y, {}), ...tail([-0.12 * up - 0.06 * k, 0.05 * up, 0.05 * up, 0, -0.05 * up], 0.03 * k, 0, 0.09 * k), ...arms(0.15 * up, 0.15 * up, 0.05 * up, kick(0.55, 0.65), kick(0.66, 0.76)), ...top(0, kick(0.15, 0.27), kick(0.2, 0.32)) };
  });
  // kick: the tail whips down and forward (a sting strike with the cannon housing)
  const kickC = sampled('Kick', 1.0, 24, (p) => {
    const wind = p < 0.35 ? ease(p / 0.35) : p < 0.5 ? 1 - ((p - 0.35) / 0.15) * 2.2 : -1.2 * (1 - ease((p - 0.5) / 0.5));
    const y = R.bodyY + 0.01 * Math.max(0, wind);
    return { ...base(y, -0.04 * wind), ...legs(y, {}), ...tail([-0.15 * wind, -0.1 * wind, -0.1 * wind, -0.1 * wind, 0], 0.5 * Math.min(0, wind)), ...arms(), ...top() };
  });
  // punch: both gun arms jab forward like pincers snapping shut
  const punch = sampled('Punch', 0.8, 16, (p) => {
    const s = p < 0.3 ? -ease(p / 0.3) * 0.4 : p < 0.45 ? -0.4 + ((p - 0.3) / 0.15) * 1.4 : 1 - ease((p - 0.45) / 0.55);
    return { ...base(R.bodyY, 0.03 * s), ...legs(R.bodyY, {}), ...tail(), ...arms(s, s, 0.08 * s), ...top() };
  });
  // jump: crouch, spring, legs tuck, land
  const jump = sampled('Jump', 1.3, 30, (p) => {
    const crouch = p < 0.2 ? ease(p / 0.2) : p < 0.3 ? 1 - (p - 0.2) / 0.1 : p > 0.82 ? Math.sin(((p - 0.82) / 0.18) * Math.PI) * 0.8 : 0;
    const air = p > 0.26 && p < 0.84 ? Math.sin(((p - 0.26) / 0.58) * Math.PI) : 0;
    const y = R.bodyY - 0.08 * crouch + 0.26 * air;
    const tuck = { lift: 0.22 * air, dx: -0.08 * air };
    return { ...base(y), ...legs(y, Object.fromEntries(LEGS.map((n) => [n, tuck]))), ...tail([0.1 * air, 0, 0, 0, 0]), ...arms(0.2 * air, 0.2 * air), ...top() };
  });
  const hit = sampled('HitRecieve_1', 0.5, 10, (p) => {
    const j = Math.sin(Math.min(1, p / 0.35) * Math.PI) * (1 - p);
    const y = R.bodyY - 0.012 * j;
    return { ...base(y, 0.05 * j, 0.08 * j), ...legs(y, {}, 0.08 * j), ...tail([0.15 * j, 0.1 * j, 0, 0, 0], 0.15 * j, 0.2 * j), ...arms(-0.2 * j, -0.1 * j, -0.1 * j), ...top(0.25 * j) };
  });
  // the legs splay out and the body drops onto its belly; the tail sags over to one side
  const death = sampled('Death', 2.0, 20, (p) => {
    const k = ease(Math.min(1, p / 0.7));
    const y = R.bodyY - 0.22 * k;
    const splay = { dx: 0.1 * k, lift: 0.05 * k };
    return { ...base(y, 0.06 * k, 0.1 * k), ...legs(y, Object.fromEntries(LEGS.map((n) => [n, splay])), 0.1 * k), ...tail([0.35 * k, 0.35 * k, 0.3 * k, 0.1 * k, 0], 0.5 * k, 0.6 * k), ...arms(-0.4 * k, -0.3 * k, -0.2 * k), ...top(-0.6 * k) };
  });
  // knocked down: it squats flat on splayed legs with the tail and pincers lowered
  const down = sampled('Down', 1.0, 4, () => {
    const y = R.bodyY - 0.17;
    const splay = { dx: 0.08, lift: 0 };
    return { ...base(y, 0.04, 0), ...legs(y, Object.fromEntries(LEGS.map((n) => [n, splay])), 0), ...tail([0.25, 0.2, 0.2, 0.05, 0], 0.3, 0), ...arms(-0.3, -0.2, -0.15), ...top(0) };
  });
  return [idle, walk, run, shoot, kickC, punch, jump, hit, death, down];
}
