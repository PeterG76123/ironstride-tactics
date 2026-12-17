// CLD-65 Cloudburst (chassis id 'halberd', which it replaced): a 65-ton jump-jet missile carrier. No arms: an egg-shaped body with a
// tapered cockpit nose like the end of a rugby ball (its top curving down to a low point,
// its underside flatter), glazed in a grid of amber panes, a small gun either side of the nose,
// a sensor box, a lens cluster and two antennas on top, and four big launcher boxes (a
// 5 x 3 grid of tubes each) stacked in vertical pairs on shoulder housings that tilt them up to fire.
// Woodland camouflage. Reverse-jointed two-section legs (thigh, shin), each slimmer than the
// big capped hip and knee joints, knees pointing backward,
// a hazard-striped shin, small defined ankle sections, and feet with two blunt toes
// splayed at the front and one at the back.
// Faces +z, about 1 unit tall, feet on y = 0. The mech's own left is +x.
// Joints: pelvis, thigh/knee/ankle L/R, torso, nose, rackL/rackR (launcher pairs), boxL1/L2/R1/R2.
// Clips: Idle, Walk, Run, Shoot, Kick, Punch, Jump, HitRecieve_1, Death.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js';

// woodland camouflage: olive, dark green, khaki, near-black
const CAMO = [0x58643e, 0x3a4a2c, 0x7d7a58, 0x2a3024];
const C = { dark: 0x2a2d29, joint: 0x4b4f52, gun: 0x383b3e, amber: 0xffb347, green: 0x5dff8a, accent: 0xd8a42c, hose: 0x3a2622, flame: 0xffa53a };
export const REST = { torso: 0.03, rack: 0.0, pelvisY: 0.5 }; // leg rest angles come from the leg solver
export const flat = (thigh, knee) => -(thigh + knee);
const L1 = 0.22, L2 = 0.27, HIP_DY = -0.02, FOOT = 0.05;

export function buildCloudburst() {
  const M = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.66, metalness: 0.28, flatShading: true, ...o });
  const mats = {
    camo: M(0xffffff, { vertexColors: true }), // colours come from the camouflage pattern
    dark: M(C.dark, { roughness: 0.75, metalness: 0.4 }), joint: M(C.joint, { metalness: 0.75, roughness: 0.35 }),
    gun: M(C.gun, { metalness: 0.8, roughness: 0.38 }), chrome: M(0xc9ced6, { metalness: 0.95, roughness: 0.2 }),
    accent: M(C.accent, { metalness: 0.25, roughness: 0.6 }), hole: M(0x0b0c0d, { roughness: 0.9, metalness: 0.1 }),
    hose: M(C.hose, { metalness: 0.2, roughness: 0.7, flatShading: false }),
    canopy: M(0x3a2810, { emissive: C.amber, emissiveIntensity: 0.16, metalness: 0.9, roughness: 0.06, flatShading: false }),
    lens: M(0x08120c, { emissive: C.green, emissiveIntensity: 1.2 }),
    glass: M(0x0a0b0c, { metalness: 0.95, roughness: 0.08 }),
    vent: M(0x1a1416, { emissive: 0xff6a2a, emissiveIntensity: 0.45 }),
  };
  for (const k of ['canopy', 'lens', 'vent']) mats[k].userData.glow = true;
  for (const k of ['joint', 'chrome', 'gun', 'glass']) mats[k].userData.clean = true;

  const box = (w, h, d, m) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  const cyl = (rt, rb, h, m, seg = 12) => new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m);
  const cylZ = (rt, rb, h, m, seg = 12) => new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg).rotateX(Math.PI / 2), m);
  const drum = (r, len, m, seg = 16) => new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, seg).rotateZ(Math.PI / 2), m);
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
  const hazard = (parent, w, x, y, z, ry = 0) => {
    const g = node('hz', parent, x, y, z); g.rotation.y = ry;
    put(box(w, 0.014, 0.004, mats.accent), g);
    for (let i = 0; i < Math.floor(w / 0.016); i++) put(box(0.005, 0.016, 0.005, mats.dark), g, -w / 2 + 0.01 + i * 0.016, 0, 0.0005, 0, 0, 0.6);
  };
  // a big round joint cap with a slot line across it (hip and knee)
  const cap = (parent, r, x, y, z, s) => {
    put(drum(r, 0.02, mats.camo), parent, x, y, z);
    put(box(0.004, r * 1.5, 0.008, mats.dark), parent, x + s * 0.011, y, z, 0.6, 0, 0);
  };

  const root = new THREE.Group();
  root.name = 'Cloudburst';
  const pelvis = node('pelvis', root, 0, REST.pelvisY, 0);
  put(box(0.22, 0.09, 0.16, mats.dark), pelvis);
  put(hull(mirror([[0.1, 0.04, 0.09], [0.11, -0.05, 0.08], [0.09, 0.04, -0.09], [0.1, -0.05, -0.08]]), mats.camo), pelvis);
  put(drum(0.05, 0.36, mats.joint), pelvis, 0, -0.015, 0);

  // ---- legs: big capped hip, thigh, capped knee, armoured shin, three-toed feet
  for (const [s, side] of [[1, 'L'], [-1, 'R']]) {
    const thigh = node('thigh' + side, pelvis, s * 0.165, HIP_DY, 0);
    put(drum(0.078, 0.11, mats.joint), thigh);
    cap(thigh, 0.075, s * 0.065, 0, 0, s);
    // the thigh is slimmer than the round hip and knee joints at either end
    put(box(0.085, 0.16, 0.085, mats.camo), thigh, 0, -0.11, 0);
    put(hull(mirror([[0.043, -0.05, 0.045], [0.044, -0.16, 0.048], [0.036, -0.18, 0.035], [0.04, -0.05, 0.02]]), mats.camo), thigh);
    put(box(0.05, 0.1, 0.01, mats.dark), thigh, 0, -0.11, -0.046);
    const knee = node('knee' + side, thigh, 0, -L1, 0);
    put(drum(0.066, 0.12, mats.joint), knee);
    cap(knee, 0.064, s * 0.07, 0, 0, s);
    // the knee points backward: its guard sits on the back of the joint
    put(hull(mirror([[0.05, 0.05, -0.05], [0.054, 0.0, -0.085], [0.05, -0.07, -0.075], [0.045, 0.05, 0.0]]), mats.camo), knee);
    // the shin, also slimmer than the joints, armoured on its front
    put(box(0.09, 0.18, 0.095, mats.camo), knee, 0, -0.13, 0);
    put(hull(mirror([[0.046, -0.08, 0.05], [0.047, -0.2, 0.056], [0.038, -0.215, 0.045], [0.043, -0.08, 0.03]]), mats.camo), knee);
    hazard(knee, 0.06, 0, -0.185, 0.058);
    put(box(0.07, 0.012, 0.012, mats.dark), knee, 0, -0.15, 0.056);
    // ankle neck: a narrow dark strut and a small piston from the shin down to the ankle joint
    put(cyl(0.03, 0.034, 0.05, mats.dark), knee, 0, -0.245, 0);
    put(cyl(0.008, 0.008, 0.06, mats.chrome), knee, 0, -0.245, 0.045);
    put(cyl(0.015, 0.015, 0.12, mats.dark), knee, 0, -0.13, -0.055);
    const ankle = node('ankle' + side, knee, 0, -L2, 0);
    // ankle: a small joint drum between two side plates, a compact block, then the sole plate
    put(drum(0.026, 0.07, mats.joint), ankle);
    for (const k of [-1, 1]) put(box(0.012, 0.045, 0.05, mats.dark), ankle, k * 0.042, -0.008, 0);
    put(box(0.085, 0.028, 0.085, mats.camo), ankle, 0, -0.03, 0.0);
    put(box(0.11, 0.012, 0.11, mats.dark), ankle, 0, -0.045, 0.0);
    // blunt toes in two segments each
    const plate = (w, len, h0, h1) => [[-w / 2, -0.011, 0], [w / 2, -0.011, 0], [-w / 2, h0, 0], [w / 2, h0, 0], [-w / 2, -0.011, len], [w / 2, -0.011, len], [-w / 2, h1, len - 0.006], [w / 2, h1, len - 0.006]];
    const toe = (yaw, w, l1, l2) => {
      const t = node('toe', ankle, Math.sin(yaw) * 0.05, -0.039, Math.cos(yaw) * 0.05 + 0.01);
      t.rotation.y = yaw;
      put(hull(plate(w, l1, 0.026, 0.02), mats.camo), t);
      put(drum(0.011, w * 0.85, mats.joint), t, 0, -0.002, l1);
      const tip = node('tip', t, 0, 0, l1);
      put(hull(plate(w * 0.9, l2, 0.016, 0.004), mats.dark), tip);
    };
    toe(0.45, 0.05, 0.065, 0.06); // two toes splayed out at the front
    toe(-0.45, 0.05, 0.065, 0.06);
    toe(Math.PI, 0.05, 0.05, 0.045); // one at the back
  }

  // ---- torso: an egg-shaped body with a domed cockpit nose
  const torso = node('torso', pelvis, 0, 0.06, 0);
  torso.rotation.x = REST.torso;
  put(cyl(0.11, 0.12, 0.05, mats.dark), torso, 0, 0.02, 0);
  const egg = new THREE.SphereGeometry(1, 20, 14); egg.scale(0.205, 0.17, 0.24);
  put(new THREE.Mesh(egg, mats.camo), torso, 0, 0.2, -0.02);
  put(hull(mirror([[0.19, 0.12, -0.18], [0.2, 0.3, -0.16], [0.16, 0.36, -0.06], [0.17, 0.1, 0.04], [0.2, 0.28, 0.05]]), mats.camo), torso); // shoulders of the body
  // the cockpit nose: one stretched, tapered shape like the end of a rugby ball, pointing
  // forward out of the body, glazed over its upper front with a grid of curved amber panes
  const NL = 0.37, NR = 0.155; // length, half-width
  const prof = (a0, a1, n = 18, grow = 0) => { // the profile from a0 to a1 along the length (0 base .. 1 tip)
    const pts = [];
    for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * (i / n); pts.push(new THREE.Vector2(NR * Math.pow(Math.max(0, 1 - a * a), 0.62) + grow, NL * a)); }
    return pts;
  };
  // the nose is not symmetrical: the top sweeps down in a long curve to a point that sits
  // low, while the underside stays almost flat and only closes in near the tip. Each cross
  // section is stretched between a top line T(a) and a bottom line B(a) along the length.
  const TIP = -0.075, TOPH = 0.135, BOTH = -0.115;
  const T = (a) => TIP + (TOPH - TIP) * Math.pow(Math.max(0, 1 - a * a), 0.55);
  const B = (a) => TIP + (BOTH - TIP) * Math.pow(Math.max(0, 1 - Math.pow(a, 5)), 0.5);
  const lathe = (a0, a1, phi0, phiLen, m, grow = 0, seg = 28) => {
    const g = new THREE.LatheGeometry(prof(a0, a1, 18, grow), seg, phi0, phiLen).rotateX(Math.PI / 2);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i), z = pos.getZ(i), a = Math.min(1, Math.max(0, z / NL));
      const r = Math.max(1e-4, NR * Math.pow(Math.max(0, 1 - a * a), 0.62)), v = y / r;
      pos.setY(i, (T(a) + B(a)) / 2 + v * (T(a) - B(a)) / 2);
    }
    g.computeVertexNormals();
    return new THREE.Mesh(g, m);
  };
  const nose = node('nose', torso, 0, 0.2, -0.02);
  put(lathe(0, 1, 0, Math.PI * 2, mats.camo, 0, 24), nose);
  // the glass: lathe angle PI is the top; cover the upper front, short of the very tip
  put(lathe(0.42, 0.9, Math.PI - 1.05, 2.1, mats.canopy, 0.002), nose);
  for (const d of [-1.05, -0.55, 0, 0.55, 1.05]) put(lathe(0.4, 0.92, Math.PI + d - 0.025, 0.05, mats.dark, 0.004, 2), nose); // frames along the length
  for (const a of [0.42, 0.6, 0.76, 0.9]) put(lathe(a - 0.012, a + 0.012, Math.PI - 1.07, 2.14, mats.dark, 0.004), nose); // frames around
  // chin guns either side of the nose, a green sensor between
  for (const s of [1, -1]) {
    put(box(0.04, 0.035, 0.05, mats.dark), torso, s * 0.1, 0.12, 0.2);
    put(cylZ(0.009, 0.009, 0.08, mats.gun), torso, s * 0.1, 0.12, 0.26);
    put(cylZ(0.013, 0.013, 0.012, mats.gun), torso, s * 0.1, 0.12, 0.3);
  }
  put(box(0.022, 0.022, 0.012, mats.dark), torso, -0.04, 0.11, 0.255);
  put(cylZ(0.007, 0.007, 0.004, mats.lens), torso, -0.04, 0.11, 0.262);
  // top: sensor box with a green lens, a cluster of three lenses, two antennas, vents
  put(box(0.045, 0.04, 0.05, mats.camo), torso, 0.05, 0.39, -0.01);
  put(cylZ(0.01, 0.01, 0.006, mats.lens), torso, 0.05, 0.392, 0.017);
  for (const [x, y] of [[0.13, 0.31], [0.155, 0.285], [0.125, 0.275]]) { put(cylZ(0.014, 0.014, 0.012, mats.joint), torso, x, y, 0.15, 0, -0.5); put(cylZ(0.009, 0.009, 0.004, mats.glass), torso, x + 0.003, y, 0.157, 0, -0.5); }
  put(cyl(0.003, 0.003, 0.14, mats.chrome, 6), torso, -0.06, 0.43, -0.04, -0.2, 0, 0.15);
  put(cyl(0.003, 0.003, 0.11, mats.chrome, 6), torso, 0.0, 0.42, -0.06, -0.2, 0, -0.1);
  for (const s of [1, -1]) {
    grille(torso, s > 0 ? 'l' : 'r', 0.08, 0.06, 5, s * 0.205, 0.2, 0.0);
    put(box(0.05, 0.03, 0.05, mats.camo), torso, s * 0.15, 0.08, 0.15, 0, s * 0.4, 0); // intake under the cheek
    grille(torso, 'f', 0.04, 0.02, 3, s * 0.15, 0.08, 0.176);
  }

  // ---- launchers: a shoulder housing each side carrying two boxes of 15 tubes
  const launcher = (parent, name, y, z, w, h, d) => {
    const b = node(name, parent, 0, y, z);
    put(hull(mirror([[w / 2, h / 2 - 0.012, d / 2], [w / 2 - 0.012, h / 2, d / 2], [w / 2, -h / 2 + 0.012, d / 2], [w / 2 - 0.012, -h / 2, d / 2],
      [w / 2, h / 2 - 0.012, -d / 2], [w / 2 - 0.012, h / 2, -d / 2], [w / 2, -h / 2 + 0.012, -d / 2], [w / 2 - 0.012, -h / 2, -d / 2]]), mats.camo), b);
    put(box(w - 0.02, h - 0.02, 0.006, mats.dark), b, 0, 0, d / 2 + 0.002); // tube face
    for (let r = 0; r < 3; r++) for (let c = 0; c < 5; c++) {
      const x = (c - 2) * (w - 0.03) / 4.3, yy = (1 - r) * (h - 0.03) / 2.9;
      put(cylZ(0.0145, 0.0145, 0.006, mats.joint, 10), b, x, yy, d / 2 + 0.004);
      put(cylZ(0.011, 0.011, 0.008, mats.hole, 10), b, x, yy, d / 2 + 0.005);
    }
    put(box(w + 0.004, 0.01, d * 0.6, mats.dark), b, 0, h / 2 - 0.002, -0.02); // top strap
    return b;
  };
  for (const [s, side] of [[1, 'L'], [-1, 'R']]) {
    put(drum(0.075, 0.07, mats.joint), torso, s * 0.215, 0.26, -0.03);
    const rack = node('rack' + side, torso, s * 0.34, 0.26, -0.03);
    rack.rotation.x = REST.rack;
    put(box(0.06, 0.07, 0.12, mats.dark), rack, -s * 0.07, 0, 0); // arm from the housing
    launcher(rack, 'box' + side + '1', 0.085, 0, 0.19, 0.15, 0.26); // the pair sits straight one above the other
    launcher(rack, 'box' + side + '2', -0.075, 0, 0.19, 0.15, 0.26);
    if (s > 0) {
      // the left pair: hoses round the outside, a hazard stripe, a radiator underneath
      for (const z of [-0.02, 0.04]) {
        const c = new THREE.CatmullRomCurve3([new THREE.Vector3(0.088, 0.1, z), new THREE.Vector3(0.1, 0.0, z + 0.01), new THREE.Vector3(0.088, -0.09, z)]);
        put(new THREE.Mesh(new THREE.TubeGeometry(c, 10, 0.007, 6, false), mats.hose), rack);
      }
      hazard(rack, 0.08, 0.087, 0.0, 0.07, Math.PI / 2);
      put(box(0.13, 0.04, 0.12, mats.dark), rack, 0, -0.16, 0.0);
      grille(rack, 'f', 0.11, 0.03, 4, 0, -0.16, 0.061);
    }
  }
  for (const sd of ['L', 'R']) for (const [k, v] of Object.entries(legAt(sd, REST.pelvisY, 0))) root.getObjectByName(k.split('.')[0]).rotation.x = v;
  paintCamo(root);
  mergeStatic(root);
  root.userData.clips = makeClips();
  return root;
}

// Woodland camouflage: each face of the camo-painted parts takes one of four colours from
// 3D noise sampled where that face sits on the whole mech, so the blotches run across parts.
function paintCamo(root) {
  root.updateMatrixWorld(true);
  const hash = (x, y, z) => { const v = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return v - Math.floor(v); };
  const noise = (x, y, z) => {
    const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), fx = x - i, fy = y - j, fz = z - k;
    const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), w = fz * fz * (3 - 2 * fz);
    const l = (a, b, t) => a + (b - a) * t;
    return l(l(l(hash(i, j, k), hash(i + 1, j, k), u), l(hash(i, j + 1, k), hash(i + 1, j + 1, k), u), v),
      l(l(hash(i, j, k + 1), hash(i + 1, j, k + 1), u), l(hash(i, j + 1, k + 1), hash(i + 1, j + 1, k + 1), u), v), w);
  };
  const cols = CAMO.map((c) => new THREE.Color(c));
  const p = new THREE.Vector3();
  root.traverse((o) => {
    if (!o.isMesh || !o.material.vertexColors) return;
    if (o.geometry.index) o.geometry = o.geometry.toNonIndexed();
    const pos = o.geometry.attributes.position, out = new Float32Array(pos.count * 3);
    for (let f = 0; f < pos.count; f += 3) {
      p.set(0, 0, 0);
      for (let k = 0; k < 3; k++) p.add(new THREE.Vector3().fromBufferAttribute(pos, f + k));
      p.multiplyScalar(1 / 3).applyMatrix4(o.matrixWorld);
      const n = noise(p.x * 6, p.y * 6, p.z * 6) * 0.7 + noise(p.x * 15 + 5, p.y * 15, p.z * 15) * 0.3;
      const c = n < 0.36 ? cols[1] : n < 0.6 ? cols[0] : n < 0.67 ? cols[2] : n < 0.75 ? cols[0] : n < 0.8 ? cols[3] : cols[1];
      for (let k = 0; k < 3; k++) { out[(f + k) * 3] = c.r; out[(f + k) * 3 + 1] = c.g; out[(f + k) * 3 + 2] = c.b; }
    }
    o.geometry.setAttribute('color', new THREE.BufferAttribute(out, 3));
  });
}

export function mergeStatic(root) {
  root.traverse((g) => {
    if (!g.isGroup && g !== root) return;
    const byMat = new Map();
    for (const ch of g.children) if (ch.isMesh && !ch.children.length && ch.material.isMeshStandardMaterial) (byMat.get(ch.material) || byMat.set(ch.material, []).get(ch.material)).push(ch);
    for (const [mat, list] of byMat) {
      if (list.length < 2) continue;
      const keep = mat.vertexColors ? ['position', 'normal', 'color'] : ['position', 'normal'];
      const geos = list.map((m) => { m.updateMatrix(); const gg = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone(); gg.applyMatrix4(m.matrix); for (const k of Object.keys(gg.attributes)) if (!keep.includes(k)) gg.deleteAttribute(k); return gg; });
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
function ik(z, y) {
  const d = Math.min(Math.hypot(z, y), L1 + L2 - 1e-4);
  const a = Math.atan2(-z, -y);
  const b = Math.acos(Math.max(-1, Math.min(1, (L1 * L1 + d * d - L2 * L2) / (2 * L1 * d))));
  const t1 = a - b;
  const kz = -L1 * Math.sin(t1), ky = -L1 * Math.cos(t1);
  return [t1, Math.atan2(-(z - kz), -(y - ky)) - t1];
}
// reverse-jointed legs: the knee sits BEHIND the hip-to-ankle line, so solve the mirror image and flip it
const ikRev = (z, y) => { const [a, b] = ik(-z, y); return [-a, -b]; };
const FOOT_Z = 0.0; // the foot rests under the hip
const legAt = (side, pelvisY, dz, lift = 0, toe = 0) => {
  const [t1, t2] = ikRev(FOOT_Z + dz, FOOT + lift - (pelvisY + HIP_DY));
  return { [`thigh${side}.rotation[x]`]: t1, [`knee${side}.rotation[x]`]: t2, [`ankle${side}.rotation[x]`]: flat(t1, t2) + toe };
};
const racks = (a = R.rack) => ({ 'rackL.rotation[x]': a, 'rackR.rotation[x]': a });
const boxes = (l1 = 0, l2 = 0, r1 = 0, r2 = 0) => ({ 'boxL1.position[z]': -l1, 'boxL2.position[z]': -l2, 'boxR1.position[z]': -r1, 'boxR2.position[z]': -r2 });
const ease = (x) => 0.5 - 0.5 * Math.cos(Math.PI * x);
function gait(p, stride, stance, lift) {
  const foot = (q) => {
    q = ((q % 1) + 1) % 1;
    if (q < stance) return { dz: stride * (0.5 - q / stance), lift: 0, toe: 0 };
    const s = (q - stance) / (1 - stance);
    return { dz: stride * (-0.5 + ease(s)), lift: Math.sin(Math.PI * s) * lift, toe: Math.sin(Math.PI * s) * 0.2 };
  };
  return [foot(p), foot(p + 0.5)];
}

function makeClips() {
  const TAU = Math.PI * 2;
  const idle = sampled('Idle', 4, 40, (p) => {
    const py = R.pelvisY - 0.006 + Math.sin(p * TAU) * 0.004;
    return { 'pelvis.position[y]': py, 'torso.rotation[x]': R.torso + Math.sin(p * TAU) * 0.01, 'torso.rotation[y]': Math.sin(p * TAU) * 0.07, ...racks(R.rack + Math.sin(p * TAU + 1) * 0.02), ...boxes(), ...legAt('L', py, 0), ...legAt('R', py, 0) };
  });
  // a heavy, rolling stride: the body sways side to side
  const walk = sampled('Walk', 1.15, 24, (p) => {
    const [fl, fr] = gait(p, 0.22, 0.62, 0.05);
    const py = R.pelvisY - 0.02 + Math.abs(Math.cos(p * TAU)) * 0.016;
    const s = Math.sin(p * TAU);
    return { 'pelvis.position[y]': py, 'torso.rotation[y]': -s * 0.05, 'torso.rotation[z]': s * 0.04, 'torso.rotation[x]': R.torso, ...racks(R.rack + Math.abs(s) * 0.03), ...boxes(), ...legAt('L', py, fl.dz, fl.lift, fl.toe), ...legAt('R', py, fr.dz, fr.lift, fr.toe) };
  });
  const run = sampled('Run', 0.72, 18, (p) => {
    const [fl, fr] = gait(p, 0.3, 0.45, 0.08);
    const py = R.pelvisY - 0.035 + Math.abs(Math.cos(p * TAU)) * 0.026;
    const s = Math.sin(p * TAU);
    return { 'pelvis.position[y]': py, 'torso.rotation[x]': R.torso + 0.08, 'torso.rotation[y]': -s * 0.06, 'torso.rotation[z]': s * 0.03, ...racks(R.rack - 0.04), ...boxes(), ...legAt('L', py, fl.dz, fl.lift, fl.toe), ...legAt('R', py, fr.dz, fr.lift, fr.toe) };
  });
  // fire: the launchers tilt up, the four boxes kick back in a ripple, the body braces
  const shoot = sampled('Shoot', 1.3, 39, (p) => {
    const up = p < 0.15 ? ease(p / 0.15) : p > 0.82 ? 1 - ease((p - 0.82) / 0.18) : 1;
    const kick = (a) => (p > a && p < a + 0.1 ? Math.sin(((p - a) / 0.1) * Math.PI) * 0.03 : 0);
    const py = R.pelvisY - 0.012 * up;
    return { 'pelvis.position[y]': py, 'torso.rotation[x]': R.torso - 0.03 * up, 'torso.rotation[y]': 0, 'torso.rotation[z]': 0, ...racks(R.rack - 0.32 * up), ...boxes(kick(0.25), kick(0.35), kick(0.45), kick(0.55)), ...legAt('L', py, 0.03), ...legAt('R', py, -0.03) };
  });
  const kick = sampled('Kick', 1.0, 27, (p) => {
    const k = p < 0.25 ? ease(p / 0.25) : p < 0.55 ? 1 : 1 - ease((p - 0.55) / 0.45);
    const out = p < 0.25 ? 0 : p < 0.4 ? ease((p - 0.25) / 0.15) : p < 0.55 ? 1 : 1 - ease((p - 0.55) / 0.45);
    const py = R.pelvisY - 0.01;
    return { 'pelvis.position[y]': py, 'torso.rotation[x]': R.torso - 0.1 * out, 'torso.rotation[y]': 0, 'torso.rotation[z]': 0, ...racks(), ...boxes(), ...legAt('L', py, -0.03 * k), ...legAt('R', py, 0.05 * k + 0.17 * out, 0.12 * k + 0.07 * out, 0.3 * out) };
  });
  // no arms: it shoulder-charges, lunging the body forward
  const punch = sampled('Punch', 0.9, 18, (p) => {
    const l = p < 0.35 ? ease(p / 0.35) : 1 - ease((p - 0.35) / 0.65);
    const py = R.pelvisY - 0.03 * l;
    return { 'pelvis.position[y]': py, 'pelvis.position[z]': 0.05 * l, 'torso.rotation[x]': R.torso + 0.22 * l, 'torso.rotation[y]': 0.15 * l, 'torso.rotation[z]': 0, ...racks(R.rack + 0.1 * l), ...boxes(), ...legAt('L', py, -0.05 * l), ...legAt('R', py, -0.02 * l) };
  });
  const jump = sampled('Jump', 1.3, 30, (p) => {
    const crouch = p < 0.18 ? ease(p / 0.18) : p < 0.28 ? 1 - (p - 0.18) / 0.1 : p > 0.82 ? Math.sin(((p - 0.82) / 0.18) * Math.PI) * 0.9 : 0;
    const air = p > 0.24 && p < 0.84 ? Math.sin(((p - 0.24) / 0.6) * Math.PI) : 0;
    const py = R.pelvisY - 0.11 * crouch + 0.26 * air;
    return { 'pelvis.position[y]': py, 'torso.rotation[x]': R.torso + 0.12 * crouch, 'torso.rotation[y]': 0, 'torso.rotation[z]': 0, ...racks(R.rack + 0.1 * crouch), ...boxes(), ...legAt('L', py, 0.03 * air, 0.38 * air), ...legAt('R', py, 0.03 * air, 0.38 * air) };
  });
  const hit = sampled('HitRecieve_1', 0.5, 10, (p) => {
    const j = Math.sin(Math.min(1, p / 0.35) * Math.PI) * (1 - p);
    const py = R.pelvisY - 0.015 * j;
    return { 'pelvis.position[y]': py, 'pelvis.position[z]': -0.03 * j, 'torso.rotation[x]': R.torso - 0.22 * j, 'torso.rotation[y]': 0, 'torso.rotation[z]': 0.1 * j, ...racks(R.rack + 0.12 * j), ...boxes(), ...legAt('L', py, 0.03 * j), ...legAt('R', py, 0.03 * j) };
  });
  // the knees fold, the body pitches nose-down, the launchers sag
  const death = sampled('Death', 1.9, 19, (p) => {
    const k = ease(Math.min(1, p / 0.7));
    const py = R.pelvisY - 0.3 * k;
    return { 'pelvis.position[y]': py, 'pelvis.position[z]': 0, 'torso.rotation[x]': R.torso + 0.8 * k, 'torso.rotation[y]': 0, 'torso.rotation[z]': 0.12 * k, ...racks(R.rack + 0.5 * k), ...boxes(), ...legAt('L', py, -0.06 * k), ...legAt('R', py, 0.04 * k) };
  });
  return [idle, walk, run, shoot, kick, punch, jump, hit, death];
}
