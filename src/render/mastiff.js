// MST-55 Mastiff (chassis id 'mantis', which it replaced): a 55-ton medium gun platform. A bulky faceted cockpit body with a
// prow of amber canopy panes, top vents, a sensor cluster and twin camera lenses; a
// long turret cannon (muzzle brake, co-axial barrel, sensor box, segmented ammo hose)
// rides on top; each arm ends in a twin-barrel gun pod (a small barrel with a glowing
// ring over a large bore). Two-section arms and legs, big knee guards, armoured
// collars over feet with two blunt segmented toes splayed at the front and one at the back.
// Faces +z, about 1 unit tall, feet on y = 0. The mech's own left is +x.
// Joints: pelvis, thigh/knee/ankle L/R, torso, turret, barrel, shoulder/upperArm/elbow
// L/R, nozzles with flame nodes. Clips: Idle, Walk, Run, Shoot, Kick, Punch, Jump,
// HitRecieve_1, Death; the legs use a two-bone solver so the feet stay planted.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js';

const C = {
  hull: 0x8c836a, hull2: 0x666052, panel: 0x9d9479, dark: 0x34332f, joint: 0x4b4d50, accent: 0xc9a032,
  gun: 0x3a3c3f, hose: 0x2c2d2e, amber: 0xffb347, lamp: 0xfff0c8, red: 0xff3b2a, flame: 0xffa53a,
};
// human-style legs (thigh forward, knee back); guns held level, pointing forward
export const REST = { thigh: -0.3, knee: 0.6, torso: 0.04, upperArm: 0.16, elbow: -1.6, pelvisY: 0.56 };
export const flat = (thigh, knee) => -(thigh + knee);
export const JETS = ['flameL', 'flameR'];

export function buildMastiff() {
  const M = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.66, metalness: 0.28, flatShading: true, ...o });
  const mats = {
    hull: M(C.hull), hull2: M(C.hull2), panel: M(C.panel), dark: M(C.dark, { roughness: 0.75, metalness: 0.4 }),
    joint: M(C.joint, { metalness: 0.75, roughness: 0.35 }), accent: M(C.accent, { metalness: 0.25, roughness: 0.6 }),
    gun: M(C.gun, { metalness: 0.8, roughness: 0.38 }), chrome: M(0xc9ced6, { metalness: 0.95, roughness: 0.2 }),
    hose: M(C.hose, { metalness: 0.4, roughness: 0.6 }), hole: M(0x0c0d0e, { roughness: 0.9, metalness: 0.1 }),
    canopy: M(0x3a2810, { emissive: C.amber, emissiveIntensity: 0.16, metalness: 0.9, roughness: 0.06 }),
    lamp: M(0x2a2418, { emissive: C.lamp, emissiveIntensity: 1.5 }),
    ring: M(0x2a1a08, { emissive: C.amber, emissiveIntensity: 1.6 }),
    red: M(0x2a0a08, { emissive: C.red, emissiveIntensity: 1.2 }),
    lens: M(0x08090a, { metalness: 0.9, roughness: 0.1 }),
    vent: M(0x1a1416, { emissive: 0xff6a2a, emissiveIntensity: 0.45 }),
    flame: new THREE.MeshBasicMaterial({ color: C.flame, transparent: true, opacity: 0.85, depthWrite: false }),
  };
  for (const k of ['canopy', 'lamp', 'ring', 'red', 'vent']) mats[k].userData.glow = true;
  for (const k of ['joint', 'chrome', 'gun', 'lens', 'hose']) mats[k].userData.clean = true;
  mats.flame.userData.fx = true;

  const box = (w, h, d, m) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  const cyl = (rt, rb, h, m, seg = 10) => new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m);
  const cylZ = (rt, rb, h, m, seg = 10) => new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg).rotateX(Math.PI / 2), m);
  const drum = (r, len, m, seg = 10) => new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, seg).rotateZ(Math.PI / 2), m);
  const hull = (pts, m) => new THREE.Mesh(new ConvexGeometry(pts.map(([x, y, z]) => new THREE.Vector3(x, y, z))), m);
  const mirror = (pts) => pts.flatMap(([x, y, z]) => (x ? [[x, y, z], [-x, y, z]] : [[x, y, z]]));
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
  const grille = (parent, face, w, h, n, x, y, z, m = mats.dark) => {
    put(box(...(face === 'f' || face === 'b' ? [w, h, 0.004] : face === 't' ? [w, 0.004, h] : [0.004, h, w]), m), parent, x, y, z);
    for (let i = 0; i < n; i++) {
      const k = -0.5 + (i + 0.5) / n;
      if (face === 't') put(box(w, 0.007, 0.004, mats.joint), parent, x, y + 0.002, z + k * h);
      else put(box(...(face === 'f' || face === 'b' ? [w, 0.004, 0.007] : [0.007, 0.004, w]), mats.joint), parent, x, y + k * h, z);
    }
  };
  // an engraved diagonal stripe, as on the thigh and shin plates
  const groove = (parent, len, x, y, z, rz = 0.7) => put(box(len, 0.005, 0.004, mats.dark), parent, x, y, z, 0, 0, rz);
  const nozzle = (parent, name, x, y, z, rx = 0) => {
    const n = node(name.replace('flame', 'nozzle'), parent, x, y, z);
    n.rotation.x = rx;
    put(cyl(0.02, 0.028, 0.04, mats.joint), n, 0, -0.014, 0);
    put(cyl(0.021, 0.017, 0.008, mats.vent), n, 0, -0.036, 0);
    const f = node(name, n, 0, -0.04, 0);
    f.scale.setScalar(0.001);
    put(new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.16, 8).translate(0, -0.08, 0), mats.flame), f);
    return n;
  };
  // a segmented hose: rings along a curve
  const hose = (parent, pts, r, m = mats.hose) => {
    const curve = new THREE.CatmullRomCurve3(pts.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
    put(new THREE.Mesh(new THREE.TubeGeometry(curve, 24, r * 0.8, 8, false), mats.dark), parent);
    const n = Math.round(curve.getLength() / (r * 1.6));
    for (let i = 0; i <= n; i++) {
      const p = curve.getPointAt(i / n), t = curve.getTangentAt(i / n);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(r, r * 0.35, 5, 10), m);
      ring.position.copy(p); ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), t);
      ring.castShadow = true; parent.add(ring);
    }
  };

  const root = new THREE.Group();
  root.name = 'Mastiff';
  const pelvis = node('pelvis', root, 0, REST.pelvisY, 0);
  put(box(0.24, 0.1, 0.17, mats.dark), pelvis);
  put(drum(0.055, 0.34, mats.joint), pelvis, 0, -0.01, 0);
  // hip skirt: a central plate and two side plates
  put(hull(mirror([[0.06, 0.03, 0.1], [0.065, -0.07, 0.11], [0.05, -0.09, 0.08], [0.06, 0.03, 0.05]]), mats.hull), pelvis);
  panel(pelvis, 'f', 0.06, 0.05, 0, -0.03, 0.112, mats.hull2);
  for (const s of [1, -1]) put(hull([[0, 0.03, 0.06], [0, -0.05, 0.07], [0.04 * s, 0.03, 0.05], [0.05 * s, -0.04, 0.04], [0.02 * s, 0.03, -0.06]].map(([x, y, z]) => [x + s * 0.07, y, z]), mats.hull2), pelvis);

  // ---- legs: two sections (thigh, shin) with a big knee guard; an armoured collar over the foot
  for (const [s, side] of [[1, 'L'], [-1, 'R']]) {
    const thigh = node('thigh' + side, pelvis, s * 0.145, -0.01, 0);
    thigh.rotation.x = REST.thigh;
    put(drum(0.062, 0.08, mats.joint), thigh);
    put(box(0.14, 0.2, 0.15, mats.hull2), thigh, 0, -0.12, 0);
    put(hull(mirror([[0.076, 0.0, 0.08], [0.08, -0.19, 0.09], [0.065, -0.225, 0.068], [0.07, 0.0, 0.045]]), mats.hull), thigh); // thigh plate
    groove(thigh, 0.07, 0.0, -0.1, 0.083);
    panel(thigh, 'f', 0.07, 0.04, 0, -0.035, 0.079, mats.panel);
    put(box(0.014, 0.16, 0.1, mats.dark), thigh, s * 0.066, -0.12, 0);
    const knee = node('knee' + side, thigh, 0, -L1, 0);
    knee.rotation.x = REST.knee;
    put(drum(0.055, 0.135, mats.joint), knee);
    for (const k of [-1, 1]) put(drum(0.06, 0.014, mats.hull2), knee, k * 0.07, 0, 0);
    // knee guard: a big block on the front of the knee running down over the top of the shin
    put(hull(mirror([[0.065, 0.065, 0.055], [0.07, 0.02, 0.1], [0.068, -0.11, 0.095], [0.058, -0.135, 0.068], [0.06, 0.065, 0.01]]), mats.hull), knee);
    panel(knee, 'f', 0.05, 0.03, 0, 0.0, 0.092, mats.panel);
    put(box(0.07, 0.012, 0.01, mats.dark), knee, 0, -0.07, 0.088);
    // shin: a long armoured box, a round joint cap low on each side
    put(box(0.125, 0.25, 0.13, mats.hull2), knee, 0, -0.15, -0.01);
    put(hull(mirror([[0.066, -0.11, 0.058], [0.068, -0.24, 0.068], [0.054, -0.265, 0.052], [0.06, -0.11, 0.035]]), mats.hull), knee);
    groove(knee, 0.06, 0.0, -0.19, 0.06);
    for (const k of [-1, 1]) put(drum(0.034, 0.012, mats.joint), knee, k * 0.068, -0.24, -0.01);
    put(cyl(0.015, 0.015, 0.16, mats.dark), knee, 0, -0.14, -0.068);
    grille(knee, s > 0 ? 'l' : 'r', 0.07, 0.05, 3, s * 0.064, -0.16, -0.01);
    const ankle = node('ankle' + side, knee, 0, -L2, 0);
    ankle.rotation.x = flat(REST.thigh, REST.knee);
    put(drum(0.033, 0.09, mats.joint), ankle);
    // armoured collar: a wedge over the top of the foot
    put(hull(mirror([[0.064, 0.028, 0.02], [0.066, -0.012, 0.085], [0.066, -0.03, 0.085], [0.062, -0.03, -0.05], [0.058, 0.022, -0.045]]), mats.hull), ankle);
    panel(ankle, 'f', 0.07, 0.012, 0, -0.02, 0.077, mats.dark, false);
    put(box(0.12, 0.022, 0.11, mats.hull2), ankle, 0, -0.04, 0.01); // sole block
    // three blunt toes side by side at the front, one at the back; each in two segments
    const plate = (w, len, h0, h1) => [[-w / 2, -0.012, 0], [w / 2, -0.012, 0], [-w / 2, h0, 0], [w / 2, h0, 0], [-w / 2, -0.012, len], [w / 2, -0.012, len], [-w / 2, h1, len - 0.006], [w / 2, h1, len - 0.006]];
    const toe = (x, z, yaw, w, l1, l2) => {
      const t = node('toe', ankle, x, -0.039, z);
      t.rotation.y = yaw;
      put(hull(plate(w, l1, 0.024, 0.018), mats.hull2), t); // knuckle block
      put(box(w * 0.6, 0.008, 0.012, mats.dark), t, 0, 0.012, l1 * 0.45); // a step in the plate
      const tip = node('tip', t, 0, 0, l1);
      put(hull(plate(w * 0.96, l2, 0.016, 0.004), mats.hull), tip);
      put(box(w * 0.92, 0.004, l1 + l2 - 0.004, mats.dark), t, 0, -0.0115, (l1 + l2) / 2); // sole pad
    };
    toe(0.032, 0.045, 0.4, 0.048, 0.045, 0.045); // two front toes, splayed out to the corners
    toe(-0.032, 0.045, -0.4, 0.048, 0.045, 0.045);
    toe(0, -0.045, Math.PI, 0.048, 0.034, 0.03); // one at the back
  }

  // ---- torso: the faceted body is the cockpit
  const torso = node('torso', pelvis, 0, 0.07, 0);
  torso.rotation.x = REST.torso;
  put(cyl(0.1, 0.115, 0.06, mats.dark), torso, 0, 0.02, 0); // waist ring
  for (let i = 0; i < 3; i++) put(cyl(0.108, 0.108, 0.008, mats.joint), torso, 0, 0.0 + i * 0.02, 0);
  put(hull(mirror([
    [0.19, 0.08, -0.16], [0.2, 0.33, -0.16], [0.17, 0.4, -0.08], [0.13, 0.41, 0.06],
    [0.11, 0.37, 0.14], [0.15, 0.2, 0.18], [0.09, 0.11, 0.165], [0.13, 0.06, 0.06],
    [0.215, 0.26, 0.03], [0.215, 0.13, -0.03], [0.18, 0.07, -0.06],
  ]), mats.hull), torso);
  // the cockpit prow: a pointed beak jutting from the front of the body, a ridge down its
  // middle, canopy panes on its two upper faces, armour below the point
  const TOP = [0, 0.395, 0.1], TIP = [0, 0.245, 0.315], BOT = [0, 0.105, 0.2];
  const SU = (s) => [s * 0.105, 0.375, 0.075], SM = (s) => [s * 0.118, 0.215, 0.17], SB = (s) => [s * 0.085, 0.1, 0.14];
  put(hull([TOP, TIP, BOT, SU(1), SU(-1), SM(1), SM(-1), SB(1), SB(-1), [0.1, 0.38, -0.02], [-0.1, 0.38, -0.02], [0.09, 0.1, 0.02], [-0.09, 0.1, 0.02]], mats.hull2), torso);
  { // ridge strip running exactly from the top of the beak to its point
    const a = new THREE.Vector3(...TOP), b = new THREE.Vector3(...TIP), d = b.clone().sub(a);
    const strip = put(box(0.014, 0.01, d.length(), mats.dark), torso, (a.x + b.x) / 2, (a.y + b.y) / 2 + 0.004, (a.z + b.z) / 2);
    strip.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), d.normalize());
  }
  // a pane laid on a face of the prow: inset from its corners, lifted off the armour
  const facePane = (quad, inset, m, lift, thick) => {
    const V = quad.map((q) => new THREE.Vector3(...q));
    const c = V.reduce((a, v) => a.add(v), new THREE.Vector3()).multiplyScalar(1 / V.length);
    const n = new THREE.Vector3().subVectors(V[2], V[0]).cross(new THREE.Vector3().subVectors(V[3], V[1])).normalize();
    if (n.dot(new THREE.Vector3(c.x, 0, c.z + 0.2)) < 0) n.negate(); // point out of the body
    const pts = V.flatMap((v) => { const p = c.clone().addScaledVector(v.clone().sub(c), inset); return [p.clone().addScaledVector(n, lift), p.clone().addScaledVector(n, lift + thick)]; });
    put(new THREE.Mesh(new ConvexGeometry(pts), m), torso);
  };
  for (const s of [1, -1]) {
    const face = [TOP, TIP, SM(s), SU(s)];
    facePane(face, 0.9, mats.dark, 0.001, 0.004); // frame
    facePane(face, 0.74, mats.canopy, 0.003, 0.005); // glass
    // a mullion splitting the pane, from the ridge out to the side
    const mid = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
    facePane([mid(TOP, TIP, 0.48), mid(TOP, TIP, 0.56), mid(SU(s), SM(s), 0.56), mid(SU(s), SM(s), 0.48)], 1, mats.dark, 0.005, 0.005);
  }
  for (const s of [1, -1]) facePane([TIP, BOT, SB(s), SM(s)], 0.7, mats.hull, 0.001, 0.006); // chin plates
  // top vents either side of the prow
  for (const s of [1, -1]) {
    put(box(0.075, 0.045, 0.06, mats.hull2), torso, s * 0.135, 0.405, 0.05, -0.2);
    grille(torso, 'f', 0.06, 0.03, 4, s * 0.135, 0.41, 0.081);
  }
  // sensors: two red lenses and a strip of small lights (mech's right), twin camera lenses (left)
  put(box(0.05, 0.075, 0.03, mats.hull2), torso, -0.15, 0.17, 0.15, 0, 0.5);
  for (const y of [0.19, 0.152]) put(cylZ(0.011, 0.011, 0.01, mats.red), torso, -0.158, y, 0.168, 0, 0.5);
  for (let i = 0; i < 3; i++) put(box(0.012, 0.009, 0.008, mats.lamp), torso, -0.128, 0.2 - i * 0.017, 0.175, 0, 0.5);
  put(box(0.05, 0.085, 0.03, mats.hull2), torso, 0.15, 0.165, 0.15, 0, -0.5);
  for (const y of [0.19, 0.145]) { put(cylZ(0.018, 0.018, 0.012, mats.joint), torso, 0.156, y, 0.166, 0, -0.5); put(cylZ(0.012, 0.012, 0.004, mats.lens), torso, 0.16, y, 0.173, 0, -0.5); }
  for (const s of [1, -1]) {
    grille(torso, s > 0 ? 'l' : 'r', 0.07, 0.06, 4, s * 0.217, 0.2, -0.05);
    panel(torso, s > 0 ? 'l' : 'r', 0.1, 0.07, s * 0.212, 0.29, -0.02);
  }
  // back: a compact jet pack
  const pack = node('pack', torso, 0, 0.2, -0.17);
  put(box(0.2, 0.17, 0.05, mats.hull2), pack);
  grille(pack, 'b', 0.13, 0.06, 4, 0, 0.03, -0.026);
  nozzle(pack, 'flameL', 0.06, -0.095, 0, 0.15);
  nozzle(pack, 'flameR', -0.06, -0.095, 0, 0.15);

  // ---- turret cannon on top: muzzle brake, co-axial barrel, sensor box, ammo hose
  const turret = node('turret', torso, -0.02, 0.42, -0.07);
  turret.scale.setScalar(1.35);
  put(cyl(0.07, 0.075, 0.025, mats.dark, 12), turret);
  put(hull(mirror([[0.055, 0.012, 0.06], [0.06, 0.012, -0.07], [0.045, 0.08, 0.045], [0.05, 0.08, -0.06]]), mats.gun), turret); // dark gunmetal: a weapon on top, not a head
  put(box(0.03, 0.032, 0.045, mats.dark), turret, 0.068, 0.055, 0.0); // sensor box on the side
  put(cylZ(0.008, 0.008, 0.008, mats.lens), turret, 0.068, 0.055, 0.025);
  const barrel = node('barrel', turret, 0, 0.05, 0.05);
  put(cylZ(0.024, 0.024, 0.09, mats.gun, 12), barrel, 0, 0, 0.03); // breech sleeve
  for (let i = 0; i < 3; i++) put(cylZ(0.027, 0.027, 0.007, mats.joint, 12), barrel, 0, 0, 0.0 + i * 0.03);
  put(cylZ(0.015, 0.016, 0.3, mats.gun, 12), barrel, 0, 0, 0.22);
  put(cylZ(0.024, 0.022, 0.045, mats.gun, 12), barrel, 0, 0, 0.385); // muzzle brake
  for (const z of [0.375, 0.395]) put(box(0.052, 0.01, 0.008, mats.hole), barrel, 0, 0, z);
  put(cylZ(0.011, 0.011, 0.004, mats.hole, 10), barrel, 0, 0, 0.409);
  put(cylZ(0.008, 0.008, 0.14, mats.gun), barrel, 0, -0.034, 0.1); // co-axial barrel
  put(cylZ(0.011, 0.011, 0.02, mats.joint), barrel, 0, -0.034, 0.17);
  hose(turret, [[0.05, 0.06, -0.04], [0.11, 0.05, -0.09], [0.18, -0.03, -0.12], [0.22, -0.12, -0.1]], 0.012);

  // ---- shoulders and arms: big pauldrons; upper arm, elbow, twin-barrel gun pod
  for (const [s, side] of [[1, 'L'], [-1, 'R']]) {
    const sh = node('shoulder' + side, torso, s * 0.225, 0.3, -0.01);
    put(drum(0.05, 0.06, mats.joint), sh);
    if (s > 0) {
      // left: a big rounded pauldron with an emblem plate
      put(hull(mirror([[0.06, 0.08, 0.08], [0.065, 0.08, -0.08], [0.075, -0.07, 0.085], [0.075, -0.07, -0.085], [0.05, 0.1, 0.0]]).map(([x, y, z]) => [x + 0.06, y, z]), mats.hull), sh);
      panel(sh, 'l', 0.09, 0.08, 0.136, 0.0, 0.0, mats.panel);
      put(box(0.004, 0.02, 0.04, mats.dark), sh, 0.14, 0.0, 0.0, 0.5, 0, 0); put(box(0.004, 0.02, 0.04, mats.dark), sh, 0.14, 0.0, 0.0, -0.5, 0, 0); // chevron
    } else {
      // right: an angular, stepped box
      put(hull(mirror([[0.055, 0.07, 0.07], [0.06, 0.07, -0.07], [0.065, -0.06, 0.075], [0.065, -0.06, -0.075]]).map(([x, y, z]) => [x - 0.055, y, z]), mats.hull), sh);
      put(box(0.08, 0.03, 0.1, mats.hull2), sh, -0.06, 0.085, 0);
      panel(sh, 'r', 0.09, 0.07, -0.122, -0.005, 0.0, mats.panel);
    }
    const up = node('upperArm' + side, sh, s * 0.095, -0.05, 0);
    up.rotation.x = REST.upperArm; up.rotation.z = s * 0.1;
    put(drum(0.036, 0.07, mats.joint), up);
    put(box(0.07, 0.13, 0.075, mats.hull2), up, 0, -0.08, 0);
    put(box(0.076, 0.07, 0.08, mats.hull), up, 0, -0.06, 0.004);
    panel(up, s > 0 ? 'l' : 'r', 0.05, 0.05, s * 0.04, -0.06, 0, mats.panel, false);
    const el = node('elbow' + side, up, 0, -0.155, 0);
    el.rotation.x = REST.elbow;
    const pod = node('pod' + side, el); pod.scale.setScalar(1.3);
    put(drum(0.033, 0.08, mats.joint), el);
    // gun pod: housing, a small barrel with a glowing ring on top, a large bore below
    put(box(0.1, 0.13, 0.105, mats.hull), pod, 0, -0.07, 0);
    put(box(0.104, 0.05, 0.11, mats.hull2), pod, 0, -0.03, 0);
    panel(pod, s > 0 ? 'l' : 'r', 0.08, 0.08, s * 0.052, -0.08, 0, mats.panel);
    put(cyl(0.013, 0.013, 0.1, mats.gun), pod, 0, -0.18, 0.032);
    put(cyl(0.017, 0.017, 0.02, mats.gun), pod, 0, -0.23, 0.032);
    put(cyl(0.0125, 0.0125, 0.004, mats.ring), pod, 0, -0.241, 0.032);
    for (let i = 0; i < 4; i++) put(cyl(0.03, 0.03, 0.008, mats.joint), pod, 0, -0.16 - i * 0.022, -0.022);
    put(cyl(0.026, 0.026, 0.17, mats.gun, 12), pod, 0, -0.21, -0.022);
    put(cyl(0.032, 0.03, 0.03, mats.gun, 12), pod, 0, -0.29, -0.022);
    put(cyl(0.019, 0.019, 0.004, mats.hole, 12), pod, 0, -0.306, -0.022);
    if (s > 0) for (const x of [0.03, 0.03]) for (const z of [0.012, 0.042]) { put(cyl(0.012, 0.012, 0.01, mats.joint), pod, x, -0.137, z); put(cyl(0.008, 0.008, 0.004, mats.lamp), pod, x, -0.143, z); }
    hose(pod, [[0, -0.12, -0.05], [-s * 0.03, -0.1, -0.09], [-s * 0.025, -0.02, -0.08], [-s * 0.01, 0.04, -0.04]], 0.008);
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
const L1 = 0.24, L2 = 0.29, HIP_DY = -0.01, FOOT = 0.051;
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
const still = { 'turret.rotation[y]': 0, 'barrel.position[z]': 0.05 };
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
  const idle = sampled('Idle', 3.6, 36, (p) => {
    const py = R.pelvisY - 0.006 + Math.sin(p * TAU) * 0.004;
    const a = Math.sin(p * TAU + 1) * 0.03;
    return {
      'pelvis.position[y]': py,
      'torso.rotation[x]': R.torso + Math.sin(p * TAU) * 0.01, 'torso.rotation[y]': Math.sin(p * TAU) * 0.06,
      ...arms(R.upperArm + a, R.elbow - a),
      ...legAt('L', py, 0), ...legAt('R', py, 0), ...jets(0.001),
      'turret.rotation[y]': Math.sin(p * TAU * 2) * 0.12, 'barrel.position[z]': 0.05,
    };
  });
  // a heavy, deliberate stride
  const walk = sampled('Walk', 1.05, 24, (p) => {
    const [fl, fr] = gait(p, 0.22, 0.62, 0.05);
    const py = R.pelvisY - 0.018 + Math.abs(Math.cos(p * TAU)) * 0.014;
    const s = Math.sin(p * TAU);
    return {
      'pelvis.position[y]': py,
      'torso.rotation[y]': -s * 0.06, 'torso.rotation[z]': s * 0.03, 'torso.rotation[x]': R.torso + 0.02,
      'upperArmL.rotation[x]': R.upperArm - s * 0.07, 'upperArmR.rotation[x]': R.upperArm + s * 0.07, 'elbowL.rotation[x]': R.elbow + s * 0.05, 'elbowR.rotation[x]': R.elbow - s * 0.05,
      ...legAt('L', py, fl.dz, fl.lift, fl.toe), ...legAt('R', py, fr.dz, fr.lift, fr.toe), ...jets(0.001), ...still,
    };
  });
  const run = sampled('Run', 0.66, 18, (p) => {
    const [fl, fr] = gait(p, 0.32, 0.44, 0.08);
    const py = R.pelvisY - 0.035 + Math.abs(Math.cos(p * TAU)) * 0.026;
    const s = Math.sin(p * TAU);
    return {
      'pelvis.position[y]': py,
      'torso.rotation[x]': R.torso + 0.1, 'torso.rotation[y]': -s * 0.08,
      'upperArmL.rotation[x]': R.upperArm - 0.08 - s * 0.12, 'upperArmR.rotation[x]': R.upperArm - 0.08 + s * 0.12, 'elbowL.rotation[x]': R.elbow + 0.08, 'elbowR.rotation[x]': R.elbow + 0.08,
      ...legAt('L', py, fl.dz, fl.lift, fl.toe), ...legAt('R', py, fr.dz, fr.lift, fr.toe), ...jets(0.001), ...still,
    };
  });
  // fire: arms brace level, the gun pods recoil in turn, the turret cannon slams back
  const shoot = sampled('Shoot', 1.0, 30, (p) => {
    const up = p < 0.12 ? ease(p / 0.12) : p > 0.8 ? 1 - ease((p - 0.8) / 0.2) : 1;
    const kick = (a, b) => (p > a && p < b ? Math.sin(((p - a) / (b - a)) * Math.PI) : 0);
    const py = R.pelvisY - 0.01;
    return {
      'pelvis.position[y]': py,
      'torso.rotation[x]': R.torso - 0.04 * up - 0.03 * kick(0.3, 0.42),
      'upperArmL.rotation[x]': R.upperArm - 0.3 * up + 0.1 * kick(0.45, 0.58), 'elbowL.rotation[x]': R.elbow + 0.25 * up,
      'upperArmR.rotation[x]': R.upperArm - 0.3 * up + 0.1 * kick(0.55, 0.68), 'elbowR.rotation[x]': R.elbow + 0.25 * up,
      'turret.rotation[y]': 0, 'barrel.position[z]': 0.05 - 0.05 * kick(0.3, 0.45),
      ...legAt('L', py, 0.025), ...legAt('R', py, -0.025), ...jets(0.001),
    };
  });
  const kick = sampled('Kick', 1.0, 27, (p) => {
    const k = p < 0.25 ? ease(p / 0.25) : p < 0.55 ? 1 : 1 - ease((p - 0.55) / 0.45);
    const out = p < 0.25 ? 0 : p < 0.4 ? ease((p - 0.25) / 0.15) : p < 0.55 ? 1 : 1 - ease((p - 0.55) / 0.45);
    const py = R.pelvisY - 0.01;
    return {
      'pelvis.position[y]': py,
      'torso.rotation[x]': R.torso - 0.1 * out,
      ...arms(R.upperArm - 0.12 * k, R.elbow + 0.08 * k),
      ...legAt('L', py, -0.03 * k), ...legAt('R', py, 0.05 * k + 0.18 * out, 0.12 * k + 0.07 * out, 0.35 * out), ...jets(0.001), ...still,
    };
  });
  const punch = sampled('Punch', 0.85, 16, (p) => {
    const a = p < 0.5 ? Math.sin((p / 0.5) * Math.PI) : 0, b = p >= 0.4 ? Math.sin(((p - 0.4) / 0.6) * Math.PI) : 0;
    const py = R.pelvisY - 0.01;
    return {
      'pelvis.position[y]': py,
      'upperArmL.rotation[x]': R.upperArm - 0.85 * a, 'elbowL.rotation[x]': R.elbow + 0.85 * a,
      'upperArmR.rotation[x]': R.upperArm - 0.85 * b, 'elbowR.rotation[x]': R.elbow + 0.85 * b,
      'torso.rotation[y]': (b - a) * 0.25,
      ...legAt('L', py, 0), ...legAt('R', py, 0), ...jets(0.001), ...still,
    };
  });
  const jump = sampled('Jump', 1.3, 30, (p) => {
    const crouch = p < 0.18 ? ease(p / 0.18) : p < 0.28 ? 1 - (p - 0.18) / 0.1 : p > 0.82 ? Math.sin(((p - 0.82) / 0.18) * Math.PI) * 0.9 : 0;
    const air = p > 0.24 && p < 0.84 ? Math.sin(((p - 0.24) / 0.6) * Math.PI) : 0;
    const fire = p > 0.2 && p < 0.78 ? Math.min(1, (p - 0.2) / 0.06) * (p > 0.7 ? 1 - (p - 0.7) / 0.08 : 1) : 0.001;
    const py = R.pelvisY - 0.12 * crouch + 0.28 * air;
    return {
      'pelvis.position[y]': py,
      'torso.rotation[x]': R.torso + 0.14 * crouch - 0.05 * air,
      ...arms(R.upperArm + 0.14 * crouch - 0.18 * air, R.elbow + 0.1 * air),
      ...legAt('L', py, 0.03 * air, 0.4 * air), ...legAt('R', py, 0.03 * air, 0.4 * air),
      ...jets(Math.max(0.001, fire * (1.1 + 0.15 * Math.sin(p * 60)))), ...still,
    };
  });
  const hit = sampled('HitRecieve_1', 0.5, 10, (p) => {
    const j = Math.sin(Math.min(1, p / 0.35) * Math.PI) * (1 - p);
    const py = R.pelvisY - 0.015 * j;
    return {
      'pelvis.position[y]': py, 'pelvis.position[z]': -0.03 * j,
      'torso.rotation[x]': R.torso - 0.25 * j, 'torso.rotation[z]': 0.1 * j,
      ...arms(R.upperArm - 0.22 * j, R.elbow + 0.18 * j),
      ...legAt('L', py, 0.03 * j), ...legAt('R', py, 0.03 * j), ...jets(0.001), ...still,
    };
  });
  const death = sampled('Death', 1.9, 18, (p) => {
    const k = ease(Math.min(1, p / 0.7));
    const py = R.pelvisY - 0.32 * k;
    return {
      'pelvis.position[y]': py,
      'torso.rotation[x]': R.torso + 0.85 * k, 'torso.rotation[z]': -0.15 * k,
      ...arms(R.upperArm + 0.4 * k, R.elbow + 0.9 * k),
      ...legAt('L', py, -0.06 * k), ...legAt('R', py, 0.04 * k), ...jets(0.001),
      'turret.rotation[y]': 0.4 * k, 'barrel.position[z]': 0.05,
    };
  });
  return [idle, walk, run, shoot, kick, punch, jump, hit, death];
}
