// THR-100 Thresher (chassis id 'juggernaut', which it replaced): a 100-ton brawler in olive woodland camouflage. A big blocky
// chest with the cockpit hood set into its upper right, a six-tube missile box on top of the
// left shoulder, a cluster of three short guns on the chest; a rotary cannon gripped in the
// right hand; a tall pauldron and a heavy fist on the left, with twin barrels along that
// forearm; thick layered legs with big round knees and heavy blocky boots.
// Faces +z, about 1 unit tall, feet on y = 0. The mech's own left is +x.
// Joints: pelvis, thigh/knee/ankle L/R, torso, pod, shoulder/upperArm/elbow L/R, spin (the
// rotary barrels). Clips: Idle, Walk, Run, Shoot, Kick, Punch, Jump, HitRecieve_1, Death.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js';

const CAMO = [0x6f7046, 0x3e4529, 0x9a9268, 0x2a2d22]; // olive, dark green, khaki, near-black
export const REST = { thigh: -0.28, knee: 0.56, torso: 0.03, upperArm: 0.05, elbowL: -0.55, elbowR: -1.62, pelvisY: 0.55 };
export const flat = (thigh, knee) => -(thigh + knee);
const L1 = 0.24, L2 = 0.28, HIP_DY = -0.01, FOOT = 0.056;

export function buildThresher() {
  const M = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.7, metalness: 0.25, flatShading: true, ...o });
  const mats = {
    camo: M(0xffffff, { vertexColors: true }), // colours come from the camouflage pattern
    dark: M(0x2c2e2a, { roughness: 0.75, metalness: 0.4 }), joint: M(0x4a4c4c, { metalness: 0.75, roughness: 0.35 }),
    gun: M(0x3a3c3e, { metalness: 0.8, roughness: 0.38 }), chrome: M(0xc4c9cf, { metalness: 0.95, roughness: 0.2 }),
    hole: M(0x0b0c0c, { roughness: 0.9, metalness: 0.1 }), accent: M(0xc8b27a, { roughness: 0.6 }),
    glass: M(0x1a2a2c, { metalness: 0.9, roughness: 0.05, emissive: 0x3a6a70, emissiveIntensity: 0.25 }),
    teal: M(0x08201e, { emissive: 0x5ff0d8, emissiveIntensity: 1.5 }),
    lamp: M(0x2a1a08, { emissive: 0xffb347, emissiveIntensity: 1.3 }),
  };
  for (const k of ['glass', 'teal', 'lamp']) mats[k].userData.glow = true;
  for (const k of ['joint', 'chrome', 'gun', 'hole']) mats[k].userData.clean = true;

  const box = (w, h, d, m) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  const cyl = (rt, rb, h, m, seg = 12) => new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m);
  const cylZ = (rt, rb, h, m, seg = 12) => new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg).rotateX(Math.PI / 2), m);
  const drum = (r, len, m, seg = 14) => new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, seg).rotateZ(Math.PI / 2), m);
  const hull = (pts, m) => new THREE.Mesh(new ConvexGeometry(pts.map(([x, y, z]) => new THREE.Vector3(x, y, z))), m);
  const mirror = (pts) => pts.flatMap(([x, y, z]) => (x ? [[x, y, z], [-x, y, z]] : [[x, y, z]]));
  const node = (name, parent, x = 0, y = 0, z = 0) => { const g = new THREE.Group(); g.name = name; g.position.set(x, y, z); parent.add(g); return g; };
  const put = (mesh, parent, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { mesh.position.set(x, y, z); mesh.rotation.set(rx, ry, rz); mesh.castShadow = true; mesh.receiveShadow = true; parent.add(mesh); return mesh; };
  // a raised armour plate on a face, with corner bolts
  const plate = (parent, face, w, h, x, y, z, t = 0.012) => {
    const dims = face === 'f' || face === 'b' ? [w, h, t] : face === 't' ? [w, t, h] : [t, h, w];
    put(box(...dims, mats.camo), parent, x, y, z);
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const u = a * (w / 2 - 0.01), v = b * (h / 2 - 0.01), o = t / 2 + 0.002;
      const p = face === 'f' ? [x + u, y + v, z + o] : face === 'b' ? [x + u, y + v, z - o] : face === 't' ? [x + u, y + o, z + v] : face === 'l' ? [x + o, y + v, z + u] : [x - o, y + v, z + u];
      put(cyl(0.005, 0.005, 0.004, mats.dark, 6).rotateX(face === 't' ? 0 : Math.PI / 2).rotateZ(face === 'l' || face === 'r' ? Math.PI / 2 : 0), parent, ...p);
    }
  };
  const seam = (parent, w, x, y, z, rz = 0) => put(box(w, 0.006, 0.006, mats.dark), parent, x, y, z, 0, 0, rz);

  const root = new THREE.Group();
  root.name = 'Thresher';
  const pelvis = node('pelvis', root, 0, REST.pelvisY, 0);
  put(box(0.26, 0.1, 0.18, mats.dark), pelvis);
  put(drum(0.06, 0.36, mats.joint), pelvis, 0, -0.01, 0);
  // hip skirt: a wide front plate, side tassets
  put(hull(mirror([[0.08, 0.04, 0.1], [0.085, -0.08, 0.12], [0.06, -0.11, 0.09], [0.075, 0.04, 0.05]]), mats.camo), pelvis);
  seam(pelvis, 0.12, 0, -0.03, 0.118);
  for (const s of [1, -1]) put(hull([[0, 0.04, 0.07], [0, -0.06, 0.08], [0.05 * s, 0.04, 0.06], [0.06 * s, -0.05, 0.05], [0.03 * s, 0.04, -0.07], [0.04 * s, -0.05, -0.06]].map(([x, y, z]) => [x + s * 0.085, y, z]), mats.camo), pelvis);

  // ---- legs: armoured thigh, big round knee, layered shin, a heavy blocky boot
  for (const [s, side] of [[1, 'L'], [-1, 'R']]) {
    const thigh = node('thigh' + side, pelvis, s * 0.15, -0.01, 0);
    thigh.rotation.x = REST.thigh;
    put(drum(0.066, 0.09, mats.joint), thigh);
    put(box(0.15, 0.2, 0.16, mats.camo), thigh, 0, -0.12, 0);
    put(hull(mirror([[0.08, -0.01, 0.085], [0.083, -0.19, 0.095], [0.068, -0.22, 0.07], [0.074, -0.01, 0.05]]), mats.camo), thigh);
    seam(thigh, 0.12, 0, -0.1, 0.094);
    plate(thigh, s > 0 ? 'l' : 'r', 0.12, 0.13, s * 0.078, -0.12, 0);
    const knee = node('knee' + side, thigh, 0, -L1, 0);
    knee.rotation.x = REST.knee;
    put(drum(0.062, 0.13, mats.joint), knee);
    for (const k of [-1, 1]) put(drum(0.044, 0.018, mats.dark), knee, k * 0.072, 0, 0);
    put(hull(mirror([[0.058, 0.065, 0.058], [0.062, 0.02, 0.1], [0.06, -0.08, 0.098], [0.052, -0.1, 0.074], [0.055, 0.065, 0.015]]), mats.camo), knee); // knee guard
    // shin: a long box with two stepped plates on the front
    put(box(0.15, 0.25, 0.155, mats.camo), knee, 0, -0.15, -0.005);
    put(hull(mirror([[0.074, -0.09, 0.075], [0.076, -0.17, 0.085], [0.07, -0.18, 0.07], [0.07, -0.09, 0.055]]), mats.camo), knee);
    put(hull(mirror([[0.074, -0.18, 0.08], [0.076, -0.26, 0.09], [0.066, -0.275, 0.07], [0.07, -0.18, 0.058]]), mats.camo), knee);
    seam(knee, 0.13, 0, -0.18, 0.086);
    plate(knee, s > 0 ? 'l' : 'r', 0.1, 0.12, s * 0.078, -0.16, -0.01);
    put(cyl(0.016, 0.016, 0.16, mats.dark), knee, 0, -0.15, -0.084);
    put(cyl(0.009, 0.009, 0.1, mats.chrome), knee, 0, -0.2, -0.084);
    const ankle = node('ankle' + side, knee, 0, -L2, 0);
    ankle.rotation.x = flat(REST.thigh, REST.knee);
    put(drum(0.04, 0.11, mats.joint), ankle);
    // boot: a heavy block with a stepped toe cap and a heel
    // boot: wide across the heel and the middle of the foot, tapering in to a narrower toe
    put(hull(mirror([[0.08, 0.035, 0.02], [0.098, -0.045, 0.05], [0.1, -0.045, -0.09], [0.085, 0.03, -0.07], [0.07, 0.0, 0.1], [0.064, -0.045, 0.14]]), mats.camo), ankle);
    put(hull(mirror([[0.07, -0.005, 0.09], [0.05, -0.045, 0.185], [0.05, -0.05, 0.185], [0.078, -0.05, 0.085], [0.044, -0.022, 0.178]]), mats.camo), ankle); // toe cap
    seam(ankle, 0.12, 0, -0.012, 0.106);
    put(hull(mirror([[0.102, -0.044, -0.098], [0.102, -0.056, -0.098], [0.102, -0.044, 0.06], [0.102, -0.056, 0.06], [0.052, -0.044, 0.19], [0.052, -0.056, 0.19]]), mats.dark), ankle); // sole
    put(box(0.19, 0.034, 0.05, mats.camo), ankle, 0, -0.03, -0.1); // heel
  }

  // ---- torso: a big blocky chest
  const torso = node('torso', pelvis, 0, 0.07, 0);
  torso.rotation.x = REST.torso;
  torso.scale.setScalar(1.13); // a big chest and shoulders over the legs
  put(cyl(0.1, 0.12, 0.06, mats.dark), torso, 0, 0.02, 0);
  for (let i = 0; i < 3; i++) put(cyl(0.11, 0.11, 0.008, mats.joint), torso, 0, i * 0.02, 0);
  put(hull(mirror([[0.2, 0.08, -0.15], [0.21, 0.36, -0.16], [0.2, 0.41, -0.06], [0.15, 0.42, 0.08], [0.17, 0.37, 0.165], [0.18, 0.15, 0.16], [0.12, 0.07, 0.12], [0.14, 0.06, -0.1]]), mats.camo), torso);
  // abdomen bands under the chest
  for (let i = 0; i < 2; i++) put(hull(mirror([[0.12, 0.07 + i * 0.045, 0.13], [0.125, 0.105 + i * 0.045, 0.15], [0.11, 0.07 + i * 0.045, 0.1]]), mats.camo), torso);
  // left pec: a big raised plate with a stencil strip; side plates
  plate(torso, 'f', 0.15, 0.15, 0.09, 0.26, 0.167, 0.014);
  put(box(0.06, 0.012, 0.004, mats.accent), torso, 0.12, 0.31, 0.177);
  put(box(0.04, 0.008, 0.004, mats.accent), torso, 0.12, 0.295, 0.177);
  for (const s of [1, -1]) { plate(torso, s > 0 ? 'l' : 'r', 0.18, 0.18, s * 0.205, 0.24, -0.04); seam(torso, 0.22, 0, 0.14, 0.163); }
  // the cockpit: a hood set into the upper right of the chest with a slanted window
  put(hull([[-0.17, 0.29, 0.18], [-0.015, 0.29, 0.185], [-0.17, 0.43, 0.11], [-0.02, 0.44, 0.115], [-0.165, 0.46, -0.03], [-0.025, 0.465, -0.03], [-0.18, 0.29, -0.02], [-0.015, 0.29, -0.02]], mats.camo), torso);
  { const win = node('window', torso, -0.093, 0.4, 0.152); win.rotation.x = -0.75;
    put(box(0.12, 0.06, 0.01, mats.dark), win); put(box(0.1, 0.044, 0.006, mats.glass), win, 0, 0, 0.005);
    put(box(0.006, 0.044, 0.008, mats.dark), win, 0.02, 0, 0.007); }
  put(box(0.03, 0.02, 0.012, mats.lamp), torso, -0.035, 0.315, 0.187); // a small lamp under the window
  put(box(0.03, 0.02, 0.012, mats.dark), torso, -0.15, 0.315, 0.183);
  put(cyl(0.004, 0.004, 0.14, mats.dark), torso, -0.14, 0.53, -0.02); // antenna
  // three short chest guns, mech-left of the cockpit
  for (const [x, y] of [[0.005, 0.255], [0.07, 0.2], [0.045, 0.14]]) {
    put(cylZ(0.026, 0.028, 0.03, mats.joint), torso, x, y, 0.17);
    put(cylZ(0.017, 0.017, 0.1, mats.gun), torso, x, y, 0.225);
    put(cylZ(0.021, 0.021, 0.018, mats.gun), torso, x, y, 0.272);
    put(cylZ(0.011, 0.011, 0.004, mats.hole), torso, x, y, 0.282);
  }
  // back: a power pack with vents
  put(box(0.26, 0.2, 0.06, mats.camo), torso, 0, 0.24, -0.18);
  for (let i = 0; i < 4; i++) put(box(0.18, 0.008, 0.006, mats.dark), torso, 0, 0.18 + i * 0.03, -0.212);

  // ---- missile box on top of the left shoulder: ONE casing with rounded corners, its front
  // hollowed into a pocket (the rim is just the casing's own edge); the tubes sit at the back
  // of the pocket in two columns of three
  const rrect = (w, h, r, path = new THREE.Shape()) => {
    const x = -w / 2, y = -h / 2;
    path.moveTo(x + r, y); path.lineTo(x + w - r, y); path.quadraticCurveTo(x + w, y, x + w, y + r);
    path.lineTo(x + w, y + h - r); path.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    path.lineTo(x + r, y + h); path.quadraticCurveTo(x, y + h, x, y + h - r);
    path.lineTo(x, y + r); path.quadraticCurveTo(x, y, x + r, y);
    return path;
  };
  const pod = node('pod', torso, 0.09, 0.47, -0.02);
  put(box(0.08, 0.05, 0.08, mats.dark), pod, 0, -0.05, 0);
  {
    const solid = new THREE.ExtrudeGeometry(rrect(0.15, 0.175, 0.035), { depth: 0.11, bevelEnabled: false, curveSegments: 6 }).translate(0, 0, -0.065);
    const front = rrect(0.15, 0.175, 0.035);
    front.holes.push(rrect(0.11, 0.135, 0.012, new THREE.Path()));
    const lip = new THREE.ExtrudeGeometry(front, { depth: 0.026, bevelEnabled: false, curveSegments: 6 }).translate(0, 0, 0.045);
    put(new THREE.Mesh(mergeGeometries([solid.toNonIndexed(), lip.toNonIndexed()]), mats.camo), pod, 0, 0.04, 0);
  }
  put(box(0.11, 0.135, 0.004, mats.dark), pod, 0, 0.04, 0.047); // the back of the pocket
  for (let r = 0; r < 3; r++) for (let c = 0; c < 2; c++) {
    put(cylZ(0.021, 0.021, 0.012, mats.joint), pod, -0.027 + c * 0.054, 0.083 - r * 0.043, 0.052);
    put(cylZ(0.014, 0.014, 0.004, mats.hole), pod, -0.027 + c * 0.054, 0.083 - r * 0.043, 0.059);
  }
  for (const k of [-1, 1]) for (const y of [0.0, 0.08]) put(cyl(0.006, 0.006, 0.006, mats.dark, 6).rotateZ(Math.PI / 2), pod, k * 0.076, y, -0.02);

  // ---- arms: shoulders, upper arms, elbows; a fist with twin barrels (left), a rotary cannon (right)
  for (const [s, side] of [[1, 'L'], [-1, 'R']]) {
    const sh = node('shoulder' + side, torso, s * 0.235, 0.33, -0.01);
    // the shoulder joint: a drum out of the body and a ball the arm hangs from
    put(drum(0.05, 0.07, mats.joint), sh);
    put(new THREE.Mesh(new THREE.SphereGeometry(0.052, 14, 10), mats.joint), sh, s * 0.1, -0.06, 0);
    // the shoulder guard: a tall vertical shield standing beside the shoulder, outside the arm,
    // rising well above the shoulder line, its top tapering in towards the body to a point;
    // a second plate layered low on its outer face, a rib up the middle, on a bracket into the joint
    const X = (pts) => pts.map(([x, y, z]) => [x * s, y, z]);
    const g = node('guard' + side, sh, 0, 0.0, 0);
    g.scale.setScalar(s > 0 ? 1.12 : 0.97); // the left one is the bigger, as in the reference
    put(box(0.13, 0.06, 0.07, mats.dark), g, s * 0.11, 0.0, 0); // bracket
    put(hull(X([[0.175, -0.16, 0.1], [0.175, -0.16, -0.1], [0.215, -0.16, 0.1], [0.215, -0.16, -0.1], [0.175, 0.1, 0.11], [0.175, 0.1, -0.11], [0.215, 0.1, 0.11], [0.215, 0.1, -0.11], [0.15, 0.25, 0.03], [0.15, 0.25, -0.03], [0.182, 0.25, 0.025], [0.182, 0.25, -0.025]]), mats.camo), g); // the shield
    put(hull(X([[0.214, -0.17, 0.092], [0.214, -0.17, -0.092], [0.232, -0.17, 0.088], [0.232, -0.17, -0.088], [0.214, 0.0, 0.098], [0.214, 0.0, -0.098], [0.23, 0.0, 0.094], [0.23, 0.0, -0.094]]), mats.camo), g); // lower plate
    put(hull(X([[0.214, 0.0, 0.012], [0.214, 0.0, -0.012], [0.224, 0.0, 0.012], [0.224, 0.0, -0.012], [0.214, 0.1, 0.012], [0.214, 0.1, -0.012], [0.224, 0.1, 0.012], [0.224, 0.1, -0.012], [0.183, 0.245, 0.008], [0.183, 0.245, -0.008], [0.19, 0.245, 0.008], [0.19, 0.245, -0.008]]), mats.dark), g); // rib
    for (const [y, z] of [[0.06, 0.07], [0.06, -0.07], [-0.06, 0.06], [-0.06, -0.06], [-0.13, 0.06], [-0.13, -0.06]]) put(cyl(0.008, 0.008, 0.006, mats.dark, 6).rotateZ(Math.PI / 2), g, s * (y > 0 ? 0.217 : 0.234), y, z);
    const up = node('upperArm' + side, sh, s * 0.105, -0.06, 0);
    up.rotation.x = REST.upperArm; up.rotation.z = s * 0.08;
    put(drum(0.042, 0.08, mats.joint), up);
    put(box(0.095, 0.15, 0.1, mats.camo), up, 0, -0.085, 0);
    plate(up, s > 0 ? 'l' : 'r', 0.08, 0.09, s * 0.05, -0.08, 0, 0.008);
    const el = node('elbow' + side, up, 0, -0.175, 0);
    el.rotation.x = s > 0 ? REST.elbowL : REST.elbowR;
    put(drum(0.042, 0.1, mats.joint), el);
    put(box(0.115, 0.17, 0.12, mats.camo), el, 0, -0.1, 0);
    put(hull(mirror([[0.06, -0.02, 0.064], [0.062, -0.17, 0.07], [0.05, -0.19, 0.055], [0.055, -0.02, 0.04]]), mats.camo), el);
    seam(el, 0.1, 0, -0.09, 0.07);
    if (s > 0) {
      // twin barrels along the outside of the forearm, muzzles past the fist
      for (const z of [-0.022, 0.022]) {
        put(cyl(0.016, 0.016, 0.24, mats.gun), el, 0.078, -0.14, z);
        put(cyl(0.021, 0.021, 0.025, mats.joint), el, 0.078, -0.06, z);
        put(cyl(0.02, 0.02, 0.03, mats.gun), el, 0.078, -0.26, z);
        put(cyl(0.011, 0.011, 0.004, mats.hole), el, 0.078, -0.277, z);
      }
      put(box(0.03, 0.1, 0.07, mats.dark), el, 0.065, -0.1, 0);
      // the fist: knuckles, folded fingers, thumb
      const fist = node('fist', el, 0, -0.21, 0.005);
      put(box(0.1, 0.075, 0.11, mats.dark), fist);
      for (let i = 0; i < 4; i++) put(box(0.022, 0.03, 0.05, mats.joint), fist, -0.036 + i * 0.024, -0.045, 0.03);
      put(box(0.1, 0.02, 0.06, mats.camo), fist, 0, 0.03, 0.03);
      put(box(0.025, 0.05, 0.035, mats.joint), fist, -0.055, -0.01, 0.04);
    } else {
      // the rotary cannon, gripped in the hand: a ribbed housing, six barrels, a glowing muzzle ring
      const hand = node('hand', el, 0, -0.2, 0.0);
      put(box(0.1, 0.07, 0.1, mats.dark), hand);
      for (let i = 0; i < 4; i++) put(box(0.022, 0.025, 0.035, mats.joint), hand, -0.036 + i * 0.024, -0.02, 0.055);
      const can = node('cannon', el, 0, -0.17, -0.06);
      can.scale.setScalar(1.3);
      put(cyl(0.05, 0.05, 0.16, mats.gun, 16), can, 0, -0.04, 0);
      for (let i = 0; i < 5; i++) put(cyl(0.056, 0.056, 0.012, mats.joint, 16), can, 0, 0.02 - i * 0.03, 0);
      const spin = node('spin', can, 0, -0.12, 0);
      for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; put(cyl(0.011, 0.011, 0.2, mats.gun, 8), spin, Math.cos(a) * 0.024, -0.1, Math.sin(a) * 0.024); }
      put(cyl(0.006, 0.006, 0.2, mats.chrome, 6), spin, 0, -0.1, 0);
      put(cyl(0.042, 0.042, 0.02, mats.joint, 16), spin, 0, -0.06, 0);
      put(cyl(0.044, 0.044, 0.03, mats.gun, 16), spin, 0, -0.205, 0);
      put(cyl(0.036, 0.036, 0.004, mats.teal, 16), spin, 0, -0.222, 0);
      for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; put(cyl(0.008, 0.008, 0.006, mats.hole, 6), spin, Math.cos(a) * 0.024, -0.226, Math.sin(a) * 0.024); }
      put(cyl(0.012, 0.012, 0.12, mats.dark), can, -0.05, -0.02, 0.02); // feed line
    }
  }
  paintCamo(root);
  mergeStatic(root);
  root.userData.clips = makeClips();
  return root;
}

// woodland camouflage painted per face in model space, so each part keeps its own blotches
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
      const n = noise(p.x * 9, p.y * 9, p.z * 9) * 0.7 + noise(p.x * 22 + 5, p.y * 22, p.z * 22) * 0.3;
      const c = n < 0.38 ? cols[1] : n < 0.6 ? cols[0] : n < 0.7 ? cols[2] : n < 0.77 ? cols[0] : n < 0.82 ? cols[3] : cols[1];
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
      const geos = list.map((m) => {
        m.updateMatrix(); const gg = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone(); gg.applyMatrix4(m.matrix);
        const keep = mat.vertexColors ? ['position', 'normal', 'color'] : ['position', 'normal'];
        for (const k of Object.keys(gg.attributes)) if (!keep.includes(k)) gg.deleteAttribute(k);
        return gg;
      });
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
const REST_Z = -L1 * Math.sin(R.thigh) - L2 * Math.sin(R.thigh + R.knee);
const legAt = (side, pelvisY, dz, lift = 0, toe = 0) => {
  const [t1, t2] = ik(REST_Z + dz, FOOT + lift - (pelvisY + HIP_DY));
  return { [`thigh${side}.rotation[x]`]: t1, [`knee${side}.rotation[x]`]: t2, [`ankle${side}.rotation[x]`]: flat(t1, t2) + toe };
};
// arms: raise (negative swings forward) and extra elbow bend, each side
const arms = (uL = 0, eL = 0, uR = uL, eR = eL) => ({ 'upperArmL.rotation[x]': R.upperArm + uL, 'elbowL.rotation[x]': R.elbowL + eL, 'upperArmR.rotation[x]': R.upperArm + uR, 'elbowR.rotation[x]': R.elbowR + eR });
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
const rest = { 'pod.position[z]': -0.02, 'spin.rotation[y]': 0 };

function makeClips() {
  const TAU = Math.PI * 2;
  const idle = sampled('Idle', 3.8, 38, (p) => {
    const py = R.pelvisY - 0.006 + Math.sin(p * TAU) * 0.004;
    const a = Math.sin(p * TAU + 1) * 0.03;
    return { 'pelvis.position[y]': py, 'torso.rotation[x]': R.torso + Math.sin(p * TAU) * 0.01, 'torso.rotation[y]': Math.sin(p * TAU) * 0.05, ...arms(a, -a), ...legAt('L', py, 0), ...legAt('R', py, 0), ...rest };
  });
  // a heavy stride, the torso swaying over the planted foot
  const walk = sampled('Walk', 1.1, 24, (p) => {
    const [fl, fr] = gait(p, 0.22, 0.62, 0.05);
    const py = R.pelvisY - 0.02 + Math.abs(Math.cos(p * TAU)) * 0.015;
    const s = Math.sin(p * TAU);
    return { 'pelvis.position[y]': py, 'torso.rotation[y]': -s * 0.06, 'torso.rotation[x]': R.torso + 0.02, ...arms(-s * 0.1, s * 0.05, s * 0.06, -s * 0.03), ...legAt('L', py, fl.dz, fl.lift, fl.toe), ...legAt('R', py, fr.dz, fr.lift, fr.toe), ...rest };
  });
  const run = sampled('Run', 0.68, 18, (p) => {
    const [fl, fr] = gait(p, 0.32, 0.44, 0.08);
    const py = R.pelvisY - 0.035 + Math.abs(Math.cos(p * TAU)) * 0.026;
    const s = Math.sin(p * TAU);
    return { 'pelvis.position[y]': py, 'torso.rotation[x]': R.torso + 0.1, 'torso.rotation[y]': -s * 0.08, ...arms(-0.1 - s * 0.15, -0.3, -0.05 + s * 0.08, 0), ...legAt('L', py, fl.dz, fl.lift, fl.toe), ...legAt('R', py, fr.dz, fr.lift, fr.toe), ...rest };
  });
  // fire: both arms come up level, the rotary barrels spin, the chest and missile box kick
  const shoot = sampled('Shoot', 1.2, 36, (p) => {
    const up = p < 0.12 ? ease(p / 0.12) : p > 0.82 ? 1 - ease((p - 0.82) / 0.18) : 1;
    const kick = (a, b) => (p > a && p < b ? Math.sin(((p - a) / (b - a)) * Math.PI) : 0);
    const py = R.pelvisY - 0.012;
    return {
      'pelvis.position[y]': py, 'torso.rotation[x]': R.torso - 0.04 * up - 0.03 * kick(0.2, 0.32),
      ...arms(-0.35 * up + 0.06 * kick(0.55, 0.68), -0.95 * up, -0.25 * up + 0.04 * Math.sin(p * 90) * up * (p > 0.25 && p < 0.75 ? 1 : 0), 0.0),
      'spin.rotation[y]': p < 0.2 ? 0 : (p - 0.2) * 40, 'pod.position[z]': -0.02 - 0.03 * kick(0.18, 0.3),
      ...legAt('L', py, 0.03), ...legAt('R', py, -0.03),
    };
  });
  const kick = sampled('Kick', 1.0, 27, (p) => {
    const k = p < 0.25 ? ease(p / 0.25) : p < 0.55 ? 1 : 1 - ease((p - 0.55) / 0.45);
    const out = p < 0.25 ? 0 : p < 0.4 ? ease((p - 0.25) / 0.15) : p < 0.55 ? 1 : 1 - ease((p - 0.55) / 0.45);
    const py = R.pelvisY - 0.01;
    return { 'pelvis.position[y]': py, 'torso.rotation[x]': R.torso - 0.1 * out, ...arms(-0.12 * k, 0.1 * k), ...legAt('L', py, -0.03 * k), ...legAt('R', py, 0.05 * k + 0.18 * out, 0.12 * k + 0.07 * out, 0.35 * out), ...rest };
  });
  // a big left hook with the fist
  const punch = sampled('Punch', 0.85, 17, (p) => {
    const wind = p < 0.35 ? ease(p / 0.35) : 0, hit = p >= 0.35 && p < 0.55 ? Math.sin(((p - 0.35) / 0.2) * Math.PI * 0.5) : p >= 0.55 ? 1 - ease((p - 0.55) / 0.45) : 0;
    const py = R.pelvisY - 0.01;
    return { 'pelvis.position[y]': py, 'torso.rotation[y]': -0.3 * wind + 0.35 * hit, ...arms(0.2 * wind - 1.0 * hit, -0.5 * wind + 0.45 * hit, 0.05 * hit, 0), ...legAt('L', py, 0.03 * hit), ...legAt('R', py, -0.02 * hit), ...rest };
  });
  const jump = sampled('Jump', 1.3, 30, (p) => {
    const crouch = p < 0.18 ? ease(p / 0.18) : p < 0.28 ? 1 - (p - 0.18) / 0.1 : p > 0.82 ? Math.sin(((p - 0.82) / 0.18) * Math.PI) * 0.9 : 0;
    const air = p > 0.24 && p < 0.84 ? Math.sin(((p - 0.24) / 0.6) * Math.PI) : 0;
    const py = R.pelvisY - 0.12 * crouch + 0.26 * air;
    return { 'pelvis.position[y]': py, 'torso.rotation[x]': R.torso + 0.14 * crouch - 0.05 * air, ...arms(0.14 * crouch - 0.18 * air, 0.1 * air), ...legAt('L', py, 0.03 * air, 0.4 * air), ...legAt('R', py, 0.03 * air, 0.4 * air), ...rest };
  });
  const hit = sampled('HitRecieve_1', 0.5, 10, (p) => {
    const j = Math.sin(Math.min(1, p / 0.35) * Math.PI) * (1 - p);
    const py = R.pelvisY - 0.015 * j;
    return { 'pelvis.position[y]': py, 'pelvis.position[z]': -0.03 * j, 'torso.rotation[x]': R.torso - 0.25 * j, 'torso.rotation[z]': 0.1 * j, ...arms(-0.2 * j, 0.15 * j), ...legAt('L', py, 0.03 * j), ...legAt('R', py, 0.03 * j), ...rest };
  });
  const death = sampled('Death', 1.9, 18, (p) => {
    const k = ease(Math.min(1, p / 0.7));
    const py = R.pelvisY - 0.32 * k;
    return { 'pelvis.position[y]': py, 'torso.rotation[x]': R.torso + 0.85 * k, 'torso.rotation[z]': -0.15 * k, ...arms(0.4 * k, 0.5 * k, 0.4 * k, 0.8 * k), ...legAt('L', py, -0.06 * k), ...legAt('R', py, 0.04 * k), ...rest };
  });
  return [idle, walk, run, shoot, kick, punch, jump, hit, death];
}
