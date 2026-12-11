// GRD-30 Grinder (chassis id 'needle', which it replaced): a 30-ton light brawler. The whole upper body is the cockpit: a faceted
// armoured cab with a wall of amber canopy panes and twin headlamps under them. A 19-tube
// missile pod rides the left shoulder, the left arm is a six-barrel rotary gun fed from a
// drum magazine, the right arm a twin-barrel cannon. Chunky armoured legs, clawed feet,
// olive-drab plate with hazard markings.
// Faces +z, about 1 unit tall, feet on y = 0. The mech's own left is +x.
// Joints: pelvis, thigh/knee/hock/ankle L/R (three-section legs), torso, shoulder/upperArm/elbow L/R, gatling, pod,
// nozzles with flame nodes. Clips: Idle, Walk, Run, Shoot, Kick, Punch, Jump,
// HitRecieve_1, Death; the legs use a two-bone solver so the feet stay planted.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js';

const C = {
  hull: 0x6b7254, hull2: 0x4d543d, panel: 0x7d8466, dark: 0x2b2e2a, joint: 0x50555a, accent: 0xd8a42c,
  gun: 0x34383c, hose: 0x7a2c24, amber: 0xffb347, lamp: 0xfff0c8, flame: 0xffa53a,
};
// guns held level, pointing forward; leg rest angles come from the leg solver (REST_LEG)
export const REST = { torso: 0.05, upperArm: 0.18, elbow: -1.62, pelvisY: 0.532 };
export const JETS = ['flameL', 'flameR'];

export function buildGrinder() {
  const M = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.62, metalness: 0.3, flatShading: true, ...o });
  const mats = {
    hull: M(C.hull), hull2: M(C.hull2), panel: M(C.panel), dark: M(C.dark, { roughness: 0.75, metalness: 0.4 }),
    joint: M(C.joint, { metalness: 0.75, roughness: 0.35 }), accent: M(C.accent, { metalness: 0.25, roughness: 0.6 }),
    gun: M(C.gun, { metalness: 0.8, roughness: 0.38 }), chrome: M(0xc9ced6, { metalness: 0.95, roughness: 0.2 }),
    hose: M(C.hose, { metalness: 0.1, roughness: 0.8, flatShading: false }), hole: M(0x0c0d0e, { roughness: 0.9, metalness: 0.1 }),
    canopy: M(0x3a2810, { emissive: C.amber, emissiveIntensity: 0.14, metalness: 0.9, roughness: 0.06 }),
    lamp: M(0x2a2418, { emissive: C.lamp, emissiveIntensity: 1.5 }),
    vent: M(0x1a1416, { emissive: 0xff6a2a, emissiveIntensity: 0.45 }),
    flame: new THREE.MeshBasicMaterial({ color: C.flame, transparent: true, opacity: 0.85, depthWrite: false }),
  };
  for (const k of ['canopy', 'lamp', 'vent']) mats[k].userData.glow = true;
  // moving joints, polished rods and gun metal don't collect dirt or rust: only the armour does
  for (const k of ['joint', 'chrome', 'gun']) mats[k].userData.clean = true;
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
  // yellow-and-black hazard band
  const hazard = (parent, w, x, y, z, ry = 0, rx = 0) => {
    const g = node('hz', parent, x, y, z); g.rotation.set(rx, ry, 0);
    put(box(w, 0.014, 0.004, mats.accent), g);
    for (let i = 0; i < Math.floor(w / 0.016); i++) put(box(0.005, 0.016, 0.005, mats.dark), g, -w / 2 + 0.01 + i * 0.016, 0, 0.0005, 0, 0, 0.6);
  };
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

  const root = new THREE.Group();
  root.name = 'Grinder';
  const pelvis = node('pelvis', root, 0, REST.pelvisY, 0);
  put(box(0.2, 0.09, 0.15, mats.dark), pelvis);
  put(drum(0.05, 0.3, mats.joint), pelvis, 0, -0.01, 0);
  put(box(0.14, 0.06, 0.06, mats.hull), pelvis, 0, -0.02, 0.07, -0.25); // codpiece plate
  hazard(pelvis, 0.1, 0, -0.005, 0.1, 0, -0.25);

  // ---- legs in three sections: thigh, shin, and a lower leg on a second (hock) joint with a
  // piston behind it, down to clawed feet
  for (const [s, side] of [[1, 'L'], [-1, 'R']]) {
    const thigh = node('thigh' + side, pelvis, s * 0.125, -0.01, 0);
    thigh.rotation.x = REST_LEG.thigh;
    put(drum(0.056, 0.07, mats.joint), thigh);
    put(box(0.115, 0.15, 0.125, mats.hull), thigh, 0, -0.085, 0.005);
    put(hull(mirror([[0.055, -0.02, 0.068], [0.06, -0.13, 0.078], [0.045, -0.16, 0.058], [0.05, -0.02, 0.05]]), mats.hull2), thigh); // front armour
    panel(thigh, 'f', 0.08, 0.05, 0, -0.065, 0.081);
    put(box(0.012, 0.11, 0.09, mats.dark), thigh, s * 0.062, -0.085, 0);
    put(cyl(0.012, 0.012, 0.12, mats.dark), thigh, -s * 0.045, -0.08, -0.068);
    const knee = node('knee' + side, thigh, 0, -L1, 0);
    knee.rotation.x = REST_LEG.knee;
    put(drum(0.05, 0.12, mats.joint), knee);
    for (const k of [-1, 1]) put(drum(0.056, 0.012, mats.hull2), knee, k * 0.062, 0, 0);
    put(hull(mirror([[0.05, 0.05, 0.05], [0.055, -0.04, 0.082], [0.045, -0.085, 0.066], [0.04, 0.04, 0.02]]), mats.hull), knee); // knee guard
    // shin: wide and slab-fronted
    put(box(0.095, 0.16, 0.095, mats.hull), knee, 0, -0.105, -0.008);
    put(hull(mirror([[0.05, -0.06, 0.048], [0.054, -0.16, 0.056], [0.04, -0.19, 0.042], [0.046, -0.06, 0.03]]), mats.hull2), knee);
    panel(knee, 'f', 0.056, 0.05, 0, -0.115, 0.062, mats.panel, false);
    hazard(knee, 0.066, 0, -0.17, 0.052, 0, -0.08);
    grille(knee, s > 0 ? 'l' : 'r', 0.055, 0.045, 3, s * 0.049, -0.12, -0.01);
    put(cyl(0.016, 0.016, 0.11, mats.dark), knee, 0, -0.1, -0.062); // piston body down the back of the shin
    // hock joint and the lower leg
    const hock = node('hock' + side, knee, 0, -L2, 0);
    hock.rotation.x = REST_LEG.hock;
    put(drum(0.037, 0.1, mats.joint), hock);
    for (const k of [-1, 1]) put(drum(0.042, 0.01, mats.hull2), hock, k * 0.052, 0, 0);
    put(box(0.074, 0.105, 0.072, mats.hull2), hock, 0, -0.065, 0);
    put(hull(mirror([[0.04, -0.015, 0.04], [0.042, -0.1, 0.046], [0.032, -0.118, 0.034], [0.036, -0.015, 0.025]]), mats.hull), hock); // shin guard
    hazard(hock, 0.05, 0, -0.095, 0.046, 0, -0.05);
    put(cyl(0.009, 0.009, 0.085, mats.chrome), hock, 0, -0.045, -0.05); // piston rod
    put(cyl(0.014, 0.014, 0.04, mats.dark), hock, 0, -0.1, -0.05);
    put(box(0.03, 0.02, 0.03, mats.joint), hock, 0, 0.0, -0.05);
    const ankle = node('ankle' + side, hock, 0, -L3, 0);
    ankle.rotation.x = REST_LEG.ankle;
    put(drum(0.03, 0.075, mats.joint), ankle);
    // feet: a sole block with two broad toes splayed out to the front corners and one centred
    // toe at the back; each toe is a blunt armoured plate in two sections with a knuckle joint
    put(box(0.085, 0.03, 0.085, mats.hull2), ankle, 0, -0.034, 0.0);
    panel(ankle, 't', 0.06, 0.06, 0, -0.019, 0.0, mats.panel, false);
    const plate = (w, len, h0, h1) => [[-w / 2, -0.013, 0], [w / 2, -0.013, 0], [-w / 2, h0, 0], [w / 2, h0, 0], [-w / 2, -0.013, len], [w / 2, -0.013, len], [-w / 2, h1, len - 0.006], [w / 2, h1, len - 0.006]];
    const toe = (x, z, yaw, w, l1, l2) => {
      const t = node('toe', ankle, x, -0.036, z);
      t.rotation.y = yaw;
      put(hull(plate(w, l1, 0.02, 0.012), mats.hull), t); // inner section
      put(box(w * 0.7, 0.006, l1 * 0.6, mats.hull2), t, 0, 0.012, l1 * 0.45); // raised armour rib
      put(drum(0.01, w * 0.85, mats.joint), t, 0, -0.003, l1);
      const tip = node('tip', t, 0, 0, l1);
      put(hull(plate(w * 0.92, l2, 0.01, 0.0), mats.hull2), tip); // outer section, square-ended
      put(box(w * 0.9, 0.004, l1 + l2 - 0.004, mats.dark), t, 0, -0.0125, (l1 + l2) / 2); // sole pad
    };
    toe(0.026, 0.035, 0.42, 0.042, 0.05, 0.045); // front, splayed outward
    toe(-0.026, 0.035, -0.42, 0.042, 0.05, 0.045);
    toe(0, -0.035, Math.PI, 0.046, 0.04, 0.035); // rear, centred
  }

  // ---- torso: the faceted armoured cab, which is also the cockpit
  const torso = node('torso', pelvis, 0, 0.06, 0);
  torso.rotation.x = REST.torso;
  put(cyl(0.085, 0.1, 0.06, mats.dark), torso, 0, 0.02, 0); // waist ring
  for (let i = 0; i < 3; i++) put(cyl(0.093, 0.093, 0.008, mats.joint), torso, 0, 0.0 + i * 0.02, 0);
  const cab = mirror([
    [0.17, 0.09, -0.15], [0.175, 0.32, -0.15], [0.15, 0.37, -0.07], [0.12, 0.375, 0.04],
    [0.105, 0.345, 0.12], [0.15, 0.22, 0.185], [0.085, 0.13, 0.17], [0.12, 0.07, 0.06],
    [0.195, 0.25, 0.02], [0.195, 0.14, -0.03], [0.17, 0.08, -0.05],
  ]);
  put(hull(cab, mats.hull), torso);
  // darker belly and a brow plate over the canopy
  put(hull(mirror([[0.12, 0.07, 0.065], [0.088, 0.125, 0.175], [0.1, 0.06, -0.06], [0.075, 0.1, 0.18]]), mats.hull2), torso, 0, -0.004, 0);
  put(hull(mirror([[0.12, 0.38, 0.03], [0.11, 0.355, 0.135], [0.1, 0.338, 0.14], [0.11, 0.37, 0.02]]), mats.hull2), torso);
  // canopy: a wall of amber panes on the sloped front, split by frames
  const slope = -0.43; // the front face leans back
  const pane = (w, h, x, y, z, ry = 0) => {
    const g = node('pane', torso, x, y, z); g.rotation.set(slope, ry, 0);
    put(box(w, h, 0.006, mats.canopy), g);
    put(box(w + 0.012, 0.008, 0.01, mats.hull2), g, 0, h / 2 + 0.004, 0); put(box(w + 0.012, 0.008, 0.01, mats.hull2), g, 0, -h / 2 - 0.004, 0);
    put(box(0.008, h, 0.01, mats.hull2), g, w / 2 + 0.004, 0, 0); put(box(0.008, h, 0.01, mats.hull2), g, -w / 2 - 0.004, 0, 0);
  };
  pane(0.118, 0.105, 0, 0.278, 0.157);
  for (const s of [1, -1]) {
    pane(0.062, 0.1, s * 0.1, 0.272, 0.15, s * 0.45);
    pane(0.048, 0.036, s * 0.03, 0.198, 0.186); // lower panes
  }
  pane(0.07, 0.026, 0, 0.342, 0.128); // a slit pane up top
  // headlamps and a sensor bar under the canopy
  for (const s of [1, -1]) {
    put(cylZ(0.022, 0.022, 0.03, mats.hull2), torso, s * 0.075, 0.165, 0.168);
    put(cylZ(0.016, 0.016, 0.006, mats.lamp), torso, s * 0.075, 0.165, 0.184);
    put(box(0.02, 0.012, 0.01, mats.lamp), torso, s * 0.135, 0.2, 0.168, 0, s * 0.5);
  }
  put(box(0.05, 0.012, 0.012, mats.dark), torso, 0, 0.14, 0.168);
  // cheek vents, side plates, hazard bands
  for (const s of [1, -1]) {
    grille(torso, s > 0 ? 'l' : 'r', 0.07, 0.06, 4, s * 0.197, 0.2, -0.04);
    panel(torso, s > 0 ? 'l' : 'r', 0.09, 0.05, s * 0.19, 0.12, -0.08);
    hazard(torso, 0.06, s * 0.125, 0.105, 0.115, s * 0.5, 0);
  }
  // antenna mast and roof hatch
  put(cyl(0.003, 0.003, 0.12, mats.chrome, 6), torso, -0.07, 0.43, -0.06, -0.15);
  put(cyl(0.008, 0.008, 0.02, mats.dark), torso, -0.07, 0.38, -0.06);
  put(box(0.08, 0.012, 0.07, mats.hull2), torso, -0.02, 0.37, -0.06);
  // back: a compact jet pack
  const pack = node('pack', torso, 0, 0.2, -0.16);
  put(box(0.18, 0.16, 0.05, mats.hull2), pack);
  grille(pack, 'b', 0.12, 0.06, 4, 0, 0.03, -0.026);
  nozzle(pack, 'flameL', 0.055, -0.09, 0, 0.15);
  nozzle(pack, 'flameR', -0.055, -0.09, 0, 0.15);

  // ---- missile pod on the left shoulder: 19 tubes, hex-packed
  const pod = node('pod', torso, 0.215, 0.44, -0.005);
  pod.scale.setScalar(1.18);
  pod.rotation.x = -0.12;
  put(box(0.06, 0.05, 0.08, mats.dark), pod, -0.005, -0.06, 0); // mount
  put(cylZ(0.072, 0.072, 0.16, mats.hull, 14), pod);
  for (const z of [0.035, -0.045]) put(cylZ(0.075, 0.075, 0.01, mats.hull2, 14), pod, 0, 0, z);
  put(cylZ(0.076, 0.076, 0.02, mats.joint, 14), pod, 0, 0, 0.075);
  put(cylZ(0.068, 0.068, 0.006, mats.dark, 14), pod, 0, 0, 0.085);
  put(cylZ(0.06, 0.06, 0.02, mats.hull2, 14), pod, 0, 0, -0.088);
  const tubes = [[0, 0]];
  for (let i = 0; i < 6; i++) tubes.push([Math.cos(i * Math.PI / 3) * 0.024, Math.sin(i * Math.PI / 3) * 0.024]);
  for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6, d = i % 2 ? 0.0415 : 0.048; tubes.push([Math.cos(a) * d, Math.sin(a) * d]); }
  for (const [x, y] of tubes) { put(cylZ(0.0115, 0.0115, 0.006, mats.joint, 8), pod, x, y, 0.088); put(cylZ(0.0085, 0.0085, 0.008, mats.hole, 8), pod, x, y, 0.089); }
  hazard(pod, 0.05, 0, 0.074, 0.0, 0, -Math.PI / 2);

  // ---- shoulders: big square pauldrons
  for (const [s, side] of [[1, 'L'], [-1, 'R']]) {
    const sh = node('shoulder' + side, torso, s * 0.215, 0.29, -0.01);
    put(drum(0.045, 0.05, mats.joint), sh);
    put(hull(mirror([[0.06, 0.06, 0.075], [0.065, 0.06, -0.075], [0.07, -0.05, 0.08], [0.07, -0.05, -0.08], [0.055, 0.075, 0.0]]).map(([x, y, z]) => [x + s * 0.045, y, z]), mats.hull), sh);
    panel(sh, s > 0 ? 'l' : 'r', 0.11, 0.07, s * 0.117, 0.0, 0.0);
    hazard(sh, 0.08, s * 0.045, -0.04, 0.083);
    const up = node('upperArm' + side, sh, s * 0.09, -0.035, 0);
    up.rotation.z = s * 0.12; // elbows out
    up.rotation.x = REST.upperArm;
    put(drum(0.032, 0.06, mats.joint), up);
    put(box(0.06, 0.13, 0.065, mats.hull2), up, 0, -0.075, 0);
    put(box(0.066, 0.07, 0.07, mats.hull), up, 0, -0.06, 0.004);
    put(cyl(0.007, 0.007, 0.11, mats.chrome), up, s * 0.035, -0.08, -0.02);
    const el = node('elbow' + side, up, 0, -0.15, 0);
    el.rotation.x = REST.elbow;
    put(drum(0.03, 0.07, mats.joint), el);
    if (s > 0) {
      // left arm: six-barrel rotary gun, a drum magazine and a feed belt
      put(box(0.08, 0.1, 0.08, mats.hull), el, 0, -0.06, 0);
      panel(el, 'l', 0.07, 0.06, 0.041, -0.06, 0);
      put(cyl(0.04, 0.04, 0.03, mats.gun), el, 0, -0.12, 0);
      const gat = node('gatling', el, 0, -0.12, 0);
      for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; put(cyl(0.0085, 0.0085, 0.19, mats.gun, 8), gat, Math.cos(a) * 0.022, -0.1, Math.sin(a) * 0.022); }
      put(cyl(0.008, 0.008, 0.19, mats.dark, 8), gat, 0, -0.1, 0);
      for (const y of [-0.06, -0.15]) put(cyl(0.034, 0.034, 0.012, mats.joint, 12), gat, 0, y, 0);
      put(cyl(0.033, 0.03, 0.02, mats.gun, 12), gat, 0, -0.2, 0);
      for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; put(cyl(0.006, 0.006, 0.004, mats.hole, 6), gat, Math.cos(a) * 0.022, -0.211, Math.sin(a) * 0.022); }
      put(drum(0.058, 0.048, mats.gun, 16), el, 0.075, -0.04, -0.045);
      put(drum(0.06, 0.01, mats.hull2, 16), el, 0.102, -0.04, -0.045);
      put(drum(0.02, 0.012, mats.joint), el, 0.108, -0.04, -0.045);
      // feed belt: links along a sagging curve from the drum to the gun
      const a = new THREE.Vector3(0.06, -0.075, -0.075), c = new THREE.Vector3(0.04, -0.11, -0.03), b = new THREE.Vector3(0.03, -0.1, -0.01);
      for (let i = 0; i <= 8; i++) {
        const t = i / 8, p = new THREE.Vector3().copy(a).multiplyScalar((1 - t) ** 2).addScaledVector(c, 2 * t * (1 - t)).addScaledVector(b, t * t);
        put(box(0.02, 0.008, 0.012, i % 2 ? mats.accent : mats.gun), el, p.x, p.y, p.z, 0.6 - t * 0.6);
      }
    } else {
      // right arm: twin-barrel cannon, barrels stacked one over the other
      put(box(0.085, 0.13, 0.085, mats.hull), el, 0, -0.07, 0);
      panel(el, 'r', 0.07, 0.07, -0.044, -0.07, 0);
      hazard(el, 0.06, 0, -0.11, 0.044, 0, 0);
      put(box(0.06, 0.06, 0.09, mats.gun), el, 0, -0.15, 0);
      for (const z of [0.022, -0.022]) {
        put(cyl(0.0165, 0.0165, 0.22, mats.gun), el, 0, -0.27, z);
        put(cyl(0.021, 0.021, 0.07, mats.dark), el, 0, -0.2, z);
        for (let i = 0; i < 3; i++) put(cyl(0.022, 0.022, 0.006, mats.joint), el, 0, -0.24 - i * 0.025, z);
        put(cyl(0.023, 0.021, 0.032, mats.gun), el, 0, -0.385, z);
        put(box(0.05, 0.01, 0.012, mats.hole), el, 0, -0.385, z); // muzzle-brake slots
        put(cyl(0.01, 0.01, 0.004, mats.hole), el, 0, -0.402, z);
      }
      put(box(0.012, 0.16, 0.025, mats.gun), el, 0, -0.27, 0); // barrel web
      // red feed hose from the upper arm round to the breech
      const hose = new THREE.CatmullRomCurve3([new THREE.Vector3(-0.035, 0.11, -0.03), new THREE.Vector3(-0.06, 0.02, -0.045), new THREE.Vector3(-0.05, -0.08, -0.05), new THREE.Vector3(-0.03, -0.14, -0.045)]);
      put(new THREE.Mesh(new THREE.TubeGeometry(hose, 16, 0.008, 6, false), mats.hose), el);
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
// leg sections: thigh, shin, lower leg; the lower leg keeps a fixed forward lean (A3) and the
// thigh and shin solve as a two-bone chain to put the hock where that needs it
const L1 = 0.18, L2 = 0.2, L3 = 0.13, A3 = -0.2, HIP_DY = -0.01, FOOT = 0.051, FOOT_Z = 0.015;
// two-bone solver, knee in front of the hip line
function ik(z, y) {
  const d = Math.min(Math.hypot(z, y), L1 + L2 - 1e-4);
  const a = Math.atan2(-z, -y);
  const b = Math.acos(Math.max(-1, Math.min(1, (L1 * L1 + d * d - L2 * L2) / (2 * L1 * d))));
  const t1 = a - b;
  const kz = -L1 * Math.sin(t1), ky = -L1 * Math.cos(t1);
  return [t1, Math.atan2(-(z - kz), -(y - ky)) - t1];
}
function legPose(pelvisY, dz, lift = 0, toe = 0) {
  const fz = FOOT_Z + dz, fy = FOOT + lift - (pelvisY + HIP_DY);
  const [t1, t2] = ik(fz + L3 * Math.sin(A3), fy + L3 * Math.cos(A3));
  return { thigh: t1, knee: t2, hock: A3 - t1 - t2, ankle: -A3 + toe };
}
const REST_LEG = legPose(REST.pelvisY, 0);
const legAt = (side, pelvisY, dz, lift = 0, toe = 0) => {
  const L = legPose(pelvisY, dz, lift, toe);
  return { [`thigh${side}.rotation[x]`]: L.thigh, [`knee${side}.rotation[x]`]: L.knee, [`hock${side}.rotation[x]`]: L.hock, [`ankle${side}.rotation[x]`]: L.ankle };
};
// arms keep the guns level: raising the upper arm drops the elbow by the same amount
const arms = (up, el = R.elbow) => ({ 'upperArmL.rotation[x]': up, 'upperArmR.rotation[x]': up, 'elbowL.rotation[x]': el, 'elbowR.rotation[x]': el });
const jets = (v) => Object.fromEntries(JETS.map((n) => [`${n}.scale`, v]));
const still = { 'gatling.rotation[y]': 0, 'pod.position[z]': -0.005 };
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
    const a = Math.sin(p * TAU + 1) * 0.035;
    return {
      'pelvis.position[y]': py,
      'torso.rotation[x]': R.torso + Math.sin(p * TAU) * 0.012, 'torso.rotation[y]': Math.sin(p * TAU) * 0.08,
      ...arms(R.upperArm + a, R.elbow - a),
      ...legAt('L', py, 0), ...legAt('R', py, 0), ...jets(0.001), ...still,
    };
  });
  // a heavy-footed stride: the cab sways, the guns stay up
  const walk = sampled('Walk', 0.95, 24, (p) => {
    const [fl, fr] = gait(p, 0.21, 0.62, 0.055);
    const py = R.pelvisY - 0.016 + Math.abs(Math.cos(p * TAU)) * 0.014;
    const s = Math.sin(p * TAU);
    return {
      'pelvis.position[y]': py,
      'torso.rotation[y]': -s * 0.07, 'torso.rotation[z]': s * 0.035, 'torso.rotation[x]': R.torso + 0.02,
      'upperArmL.rotation[x]': R.upperArm - s * 0.08, 'upperArmR.rotation[x]': R.upperArm + s * 0.08, 'elbowL.rotation[x]': R.elbow + s * 0.06, 'elbowR.rotation[x]': R.elbow - s * 0.06,
      ...legAt('L', py, fl.dz, fl.lift, fl.toe), ...legAt('R', py, fr.dz, fr.lift, fr.toe), ...jets(0.001), ...still,
    };
  });
  const run = sampled('Run', 0.58, 18, (p) => {
    const [fl, fr] = gait(p, 0.32, 0.42, 0.09);
    const py = R.pelvisY - 0.035 + Math.abs(Math.cos(p * TAU)) * 0.03;
    const s = Math.sin(p * TAU);
    return {
      'pelvis.position[y]': py,
      'torso.rotation[x]': R.torso + 0.12, 'torso.rotation[y]': -s * 0.09,
      'upperArmL.rotation[x]': R.upperArm - 0.1 - s * 0.14, 'upperArmR.rotation[x]': R.upperArm - 0.1 + s * 0.14, 'elbowL.rotation[x]': R.elbow + 0.1, 'elbowR.rotation[x]': R.elbow + 0.1,
      ...legAt('L', py, fl.dz, fl.lift, fl.toe), ...legAt('R', py, fr.dz, fr.lift, fr.toe), ...jets(0.001), ...still,
    };
  });
  // fire: guns brace level, the rotary barrels spin up, the cannon recoils, the pod kicks
  const shoot = sampled('Shoot', 0.9, 36, (p) => {
    const up = p < 0.12 ? ease(p / 0.12) : p > 0.8 ? 1 - ease((p - 0.8) / 0.2) : 1;
    const on = p > 0.15 && p < 0.75;
    const rb = on ? Math.abs(Math.cos(p * TAU * 3)) * 0.08 : 0;
    const spin = p < 0.15 ? 0 : p < 0.75 ? (p - 0.15) * 70 : 42 + (1 - Math.exp(-(p - 0.75) * 12)) * 2;
    const py = R.pelvisY - 0.01;
    return {
      'pelvis.position[y]': py,
      'torso.rotation[x]': R.torso - 0.05 * up - (on ? 0.015 * Math.abs(Math.sin(p * TAU * 6)) : 0),
      'upperArmL.rotation[x]': R.upperArm - 0.3 * up + (on ? 0.02 * Math.sin(p * 200) : 0), 'elbowL.rotation[x]': R.elbow + 0.25 * up,
      'upperArmR.rotation[x]': R.upperArm - 0.3 * up + rb, 'elbowR.rotation[x]': R.elbow + 0.25 * up - rb * 0.5,
      'gatling.rotation[y]': spin,
      'pod.position[z]': -0.005 - (p > 0.3 && p < 0.42 ? Math.sin(((p - 0.3) / 0.12) * Math.PI) * 0.025 : 0),
      ...legAt('L', py, 0.025), ...legAt('R', py, -0.025), ...jets(0.001),
    };
  });
  // kick: a stamping front kick with the right leg
  const kick = sampled('Kick', 0.95, 27, (p) => {
    const k = p < 0.25 ? ease(p / 0.25) : p < 0.55 ? 1 : 1 - ease((p - 0.55) / 0.45);
    const out = p < 0.25 ? 0 : p < 0.4 ? ease((p - 0.25) / 0.15) : p < 0.55 ? 1 : 1 - ease((p - 0.55) / 0.45);
    const py = R.pelvisY - 0.01;
    return {
      'pelvis.position[y]': py,
      'torso.rotation[x]': R.torso - 0.12 * out,
      ...arms(R.upperArm - 0.15 * k, R.elbow + 0.1 * k),
      ...legAt('L', py, -0.03 * k), ...legAt('R', py, 0.05 * k + 0.18 * out, 0.12 * k + 0.07 * out, 0.4 * out), ...jets(0.001), ...still,
    };
  });
  // punch: ram the gun housings forward, one then the other
  const punch = sampled('Punch', 0.8, 16, (p) => {
    const a = p < 0.5 ? Math.sin((p / 0.5) * Math.PI) : 0, b = p >= 0.4 ? Math.sin(((p - 0.4) / 0.6) * Math.PI) : 0;
    const py = R.pelvisY - 0.01;
    return {
      'pelvis.position[y]': py,
      'upperArmL.rotation[x]': R.upperArm - 0.9 * a, 'elbowL.rotation[x]': R.elbow + 0.9 * a,
      'upperArmR.rotation[x]': R.upperArm - 0.9 * b, 'elbowR.rotation[x]': R.elbow + 0.9 * b,
      'torso.rotation[y]': (b - a) * 0.3,
      ...legAt('L', py, 0), ...legAt('R', py, 0), ...jets(0.001), ...still,
    };
  });
  // jump: crouch, the back jets light, tuck, land and absorb
  const jump = sampled('Jump', 1.2, 30, (p) => {
    const crouch = p < 0.18 ? ease(p / 0.18) : p < 0.28 ? 1 - (p - 0.18) / 0.1 : p > 0.82 ? Math.sin(((p - 0.82) / 0.18) * Math.PI) * 0.9 : 0;
    const air = p > 0.24 && p < 0.84 ? Math.sin(((p - 0.24) / 0.6) * Math.PI) : 0;
    const fire = p > 0.2 && p < 0.78 ? Math.min(1, (p - 0.2) / 0.06) * (p > 0.7 ? 1 - (p - 0.7) / 0.08 : 1) : 0.001;
    const py = R.pelvisY - 0.11 * crouch + 0.3 * air;
    return {
      'pelvis.position[y]': py,
      'torso.rotation[x]': R.torso + 0.15 * crouch - 0.05 * air,
      ...arms(R.upperArm + 0.15 * crouch - 0.2 * air, R.elbow + 0.1 * air),
      ...legAt('L', py, 0.03 * air, 0.42 * air), ...legAt('R', py, 0.03 * air, 0.42 * air),
      ...jets(Math.max(0.001, fire * (1.1 + 0.15 * Math.sin(p * 60)))), ...still,
    };
  });
  const hit = sampled('HitRecieve_1', 0.5, 10, (p) => {
    const j = Math.sin(Math.min(1, p / 0.35) * Math.PI) * (1 - p);
    const py = R.pelvisY - 0.015 * j;
    return {
      'pelvis.position[y]': py, 'pelvis.position[z]': -0.03 * j,
      'torso.rotation[x]': R.torso - 0.28 * j, 'torso.rotation[z]': 0.12 * j,
      ...arms(R.upperArm - 0.25 * j, R.elbow + 0.2 * j),
      ...legAt('L', py, 0.03 * j), ...legAt('R', py, 0.03 * j), ...jets(0.001), ...still,
    };
  });
  // knees buckle, the cab pitches forward, the guns sag
  const death = sampled('Death', 1.8, 18, (p) => {
    const k = ease(Math.min(1, p / 0.7));
    const py = R.pelvisY - 0.3 * k;
    return {
      'pelvis.position[y]': py,
      'torso.rotation[x]': R.torso + 0.85 * k, 'torso.rotation[z]': 0.15 * k,
      ...arms(R.upperArm + 0.4 * k, R.elbow + 0.9 * k),
      ...legAt('L', py, -0.06 * k), ...legAt('R', py, 0.04 * k), ...jets(0.001), ...still,
    };
  });
  return [idle, walk, run, shoot, kick, punch, jump, hit, death];
}
