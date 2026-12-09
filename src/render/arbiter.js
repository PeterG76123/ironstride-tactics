// ARB-70 Arbiter: a 70-ton heavy gun platform. A squat faceted hull riding on
// two big reverse-jointed legs, with a weapon arm on each side: a three-barrel
// rotary autocannon over a six-tube rocket pod. A raised engine block with twin
// exhaust stacks sits on the back, ammo belts feed the guns, a chin laser sits
// under the sensor visor.
// Same contract as the other mechs: faces +z, 1 unit tall, feet on y = 0.
// Every visible weapon maps to the loadout: a light autocannon (rotary) and a
// 6-tube rocket pod on each arm, the medium laser under the chin.
// Clips: Idle, Walk, Run, Shoot, Kick, Punch, Jump, HitRecieve_1, Death. The
// legs are driven by a two-bone solver so the feet stay planted while walking.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const C = {
  hull: 0x8d95a0, hull2: 0x5b636e, panel: 0x77808a, dark: 0x343840, joint: 0x50565f, hazard: 0xd9a31f,
  glass: 0x67e8ff, lens: 0x4dff9a, heat: 0xff6a2a,
};
// rest pose (radians)
export const REST = { thigh: 0.75, knee: -1.6, torso: 0.0, upperArm: 0.0, gun: 0.0, pelvisY: 0.539 };
export const flat = (thigh, knee) => -Math.PI / 2 - (thigh + knee); // keeps a foot flat for a given hip + knee

export function buildArbiter() {
  const M = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.55, metalness: 0.32, flatShading: true, ...o });
  const mats = {
    hull: M(C.hull), hull2: M(C.hull2), panel: M(C.panel), dark: M(C.dark, { roughness: 0.7, metalness: 0.4 }),
    joint: M(C.joint, { metalness: 0.75, roughness: 0.35 }), hazard: M(C.hazard, { metalness: 0.3, roughness: 0.6 }),
    chrome: M(0xc9ced6, { metalness: 0.95, roughness: 0.2 }),
    glass: M(0x0a2630, { emissive: C.glass, emissiveIntensity: 1.4, metalness: 0.2, roughness: 0.1 }),
    lens: M(0x0a2a20, { emissive: C.lens, emissiveIntensity: 1.5 }),
    vent: M(0x1a1416, { emissive: C.heat, emissiveIntensity: 0.6 }),
  };
  for (const k of ['glass', 'lens', 'vent']) mats[k].userData.glow = true;
  // moving joints, polished rods, tyres and cells don't collect dirt or rust: only the armour does
  for (const k of ['joint', 'chrome', 'tyre', 'rim', 'solar']) if (mats[k]) mats[k].userData.clean = true;

  const box = (w, h, d, m) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  const cyl = (rt, rb, h, m, seg = 8) => new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, Math.min(seg, 8)), m);
  const cylZ = (rt, rb, h, m, seg = 8) => new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, Math.min(seg, 8)).rotateX(Math.PI / 2), m); // along z
  const drum = (r, len, m) => new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 8).rotateZ(Math.PI / 2), m); // joint along x
  const node = (name, parent, x = 0, y = 0, z = 0) => { const g = new THREE.Group(); g.name = name; g.position.set(x, y, z); parent.add(g); return g; };
  const put = (mesh, parent, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { mesh.position.set(x, y, z); mesh.rotation.set(rx, ry, rz); mesh.castShadow = true; mesh.receiveShadow = true; parent.add(mesh); return mesh; };
  const BT = 0.007;
  // raised armour sub-panel with corner bolts ('f' front, 'b' back, 'l'/'r' sides, 't' top)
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
  const seam = (parent, face, len, x, y, z, vertical = false) => {
    const t = 0.004, th = 0.003;
    const d = face === 'f' || face === 'b' ? (vertical ? [th, len, t] : [len, th, t]) : face === 't' ? [len, t, th] : (vertical ? [t, len, th] : [t, th, len]);
    put(box(...d, mats.dark), parent, x, y, z);
  };
  const grille = (parent, face, w, h, n, x, y, z) => {
    put(box(...(face === 'f' || face === 'b' ? [w, h, 0.004] : [0.004, h, w]), mats.vent), parent, x, y, z);
    for (let i = 0; i < n; i++) {
      const yy = y - h / 2 + ((i + 0.5) * h) / n;
      put(box(...(face === 'f' || face === 'b' ? [w, 0.004, 0.008] : [0.008, 0.004, w]), mats.joint), parent, x, yy, z);
    }
  };
  // diagonal hazard chevrons across a front face
  const chevrons = (parent, w, h, x, y, z, n = 3) => {
    put(box(w, h, 0.005, mats.dark), parent, x, y, z);
    for (let i = 0; i < n; i++) put(box(w / (n * 1.6), h * 1.15, 0.006, mats.hazard), parent, x - w / 2 + (i + 0.5) * (w / n), y, z + 0.001, 0, 0, 0.55);
  };

  const root = new THREE.Group();
  root.name = 'Arbiter';
  const pelvis = node('pelvis', root, 0, REST.pelvisY, 0);
  // hip block: a heavy transverse beam with two big hip actuators
  put(box(0.34, 0.1, 0.2, mats.dark), pelvis, 0, 0, 0);
  put(drum(0.06, 0.52, mats.joint), pelvis, 0, -0.01, 0);
  put(box(0.2, 0.05, 0.16, mats.hull2), pelvis, 0, 0.065, 0);
  grille(pelvis, 'f', 0.16, 0.05, 4, 0, -0.005, 0.101);
  grille(pelvis, 'b', 0.16, 0.05, 4, 0, -0.005, -0.101);

  // ---- legs: hip drum, armoured thigh, heavy knee, long reverse shin, big three-toed foot
  for (const [s, side] of [[1, 'L'], [-1, 'R']]) {
    const hip = node('hip' + side, pelvis, s * 0.235, -0.01, 0);
    put(drum(0.085, 0.07, mats.hull2), hip);
    put(drum(0.088, 0.006, mats.hazard), hip, s * 0.036, 0, 0);
    put(drum(0.06, 0.02, mats.dark), hip, s * 0.045, 0, 0);
    for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; put(box(BT, BT, BT, mats.chrome), hip, s * 0.056, Math.cos(a) * 0.045, Math.sin(a) * 0.045); }
    const thigh = node('thigh' + side, hip, s * 0.0, 0, 0);
    thigh.rotation.x = REST.thigh;
    put(box(0.13, 0.31, 0.17, mats.hull), thigh, 0, -0.15, 0.0);
    put(box(0.145, 0.18, 0.035, mats.hull2), thigh, 0, -0.12, 0.095); // front armour plate
    put(box(0.02, 0.2, 0.12, mats.dark), thigh, s * 0.072, -0.13, 0); // actuator housing
    put(cyl(0.022, 0.022, 0.2, mats.dark), thigh, -s * 0.05, -0.13, -0.095); // hydraulic ram
    put(cyl(0.012, 0.012, 0.16, mats.chrome), thigh, -s * 0.05, -0.23, -0.095);
    panel(thigh, 'f', 0.1, 0.06, 0, -0.07, 0.114); panel(thigh, 'f', 0.1, 0.07, 0, -0.16, 0.114);
    chevrons(thigh, 0.09, 0.025, 0, -0.225, 0.113);
    panel(thigh, s > 0 ? 'l' : 'r', 0.11, 0.09, s * 0.083, -0.12, 0.01);
    const knee = node('knee' + side, thigh, 0, -0.31, 0);
    knee.rotation.x = REST.knee;
    put(drum(0.075, 0.17, mats.joint), knee);
    put(drum(0.078, 0.006, mats.hazard), knee, s * 0.07, 0, 0);
    put(drum(0.05, 0.03, mats.dark), knee, s * 0.088, 0, 0);
    put(box(0.115, 0.34, 0.12, mats.hull), knee, 0, -0.18, 0.0);
    put(box(0.09, 0.16, 0.035, mats.hull2), knee, 0, -0.1, 0.07); // shin guard
    panel(knee, 'f', 0.07, 0.06, 0, -0.07, 0.09); panel(knee, 'f', 0.07, 0.06, 0, -0.14, 0.09);
    panel(knee, 'f', 0.09, 0.08, 0, -0.27, 0.062, mats.panel);
    for (const sd of [1, -1]) { panel(knee, sd > 0 ? 'l' : 'r', 0.09, 0.11, sd * 0.06, -0.12, 0.0, mats.panel, false); seam(knee, sd > 0 ? 'l' : 'r', 0.09, sd * 0.062, -0.22, 0.0); }
    grille(knee, s > 0 ? 'l' : 'r', 0.06, 0.06, 4, s * 0.061, -0.29, -0.02);
    put(cyl(0.028, 0.028, 0.17, mats.dark), knee, 0, -0.12, -0.075); // shock absorber
    put(cyl(0.015, 0.015, 0.17, mats.chrome), knee, 0, -0.27, -0.075);
    const ankle = node('ankle' + side, knee, 0, -0.35, 0);
    ankle.rotation.x = flat(REST.thigh, REST.knee);
    put(drum(0.05, 0.11, mats.joint), ankle);
    // foot: armoured instep, three wide toes, a rear claw
    put(box(0.15, 0.13, 0.06, mats.hull2), ankle, 0, -0.06, -0.02);
    put(box(0.12, 0.09, 0.006, mats.panel), ankle, 0, -0.06, 0.012);
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) put(box(BT, BT, BT, mats.dark), ankle, a * 0.05, -0.06 + b * 0.035, 0.016);
    for (const t of [-1, 0, 1]) {
      put(box(0.05, 0.15, 0.05, mats.hull), ankle, t * 0.058, -0.18, -0.03, 0, 0, t * 0.28);
      put(box(0.052, 0.04, 0.054, mats.dark), ankle, t * 0.075, -0.25, -0.03, 0, 0, t * 0.28);
    }
    put(box(0.06, 0.09, 0.05, mats.hull), ankle, 0, 0.04, -0.04, 0.0); // rear claw
    put(box(0.062, 0.03, 0.052, mats.dark), ankle, 0, 0.09, -0.04);
  }

  // ---- hull: a faceted, squat armoured body
  const torso = node('torso', pelvis, 0, 0.08, 0);
  torso.rotation.x = REST.torso;
  // waist turret ring
  put(cyl(0.15, 0.17, 0.05, mats.joint), torso, 0, 0.0, 0);
  for (let i = 0; i < 4; i++) put(cyl(0.155 + i * 0.002, 0.155 + i * 0.002, 0.008, mats.dark), torso, 0, -0.018 + i * 0.012, 0);
  // main hull: an eight-sided drum lying across the body, squashed and pushed forward
  const hullGeo = new THREE.CylinderGeometry(0.2, 0.2, 0.48, 8, 1).rotateZ(Math.PI / 2).rotateX(Math.PI / 8).scale(1, 0.82, 1.08);
  put(new THREE.Mesh(hullGeo, mats.hull), torso, 0, 0.2, 0.02);
  // armoured crown and a raised spine ridge
  put(box(0.32, 0.04, 0.3, mats.hull2), torso, 0, 0.36, -0.01);
  put(box(0.07, 0.03, 0.34, mats.hull), torso, 0, 0.39, -0.01);
  panel(torso, 't', 0.1, 0.12, -0.1, 0.381, 0.03); panel(torso, 't', 0.1, 0.12, 0.1, 0.381, 0.03);
  seam(torso, 't', 0.3, 0, 0.381, -0.09);
  // face: a forward-raked armour mask with one wide sensor visor
  put(box(0.36, 0.12, 0.06, mats.hull2), torso, 0, 0.26, 0.21, -0.25);
  put(box(0.3, 0.032, 0.03, mats.glass), torso, 0, 0.255, 0.245, -0.25); // visor band
  put(box(0.32, 0.01, 0.034, mats.dark), torso, 0, 0.233, 0.24, -0.25);
  put(box(0.32, 0.01, 0.034, mats.dark), torso, 0, 0.278, 0.252, -0.25);
  put(box(0.03, 0.034, 0.034, mats.lens), torso, 0.12, 0.256, 0.25, -0.25); // targeting eyes at the visor ends
  put(box(0.03, 0.034, 0.034, mats.lens), torso, -0.12, 0.256, 0.25, -0.25);
  // cheek armour and chin
  for (const s of [1, -1]) {
    put(box(0.06, 0.16, 0.2, mats.hull2), torso, s * 0.22, 0.2, 0.08, 0, s * 0.18, 0);
    panel(torso, s > 0 ? 'l' : 'r', 0.12, 0.08, s * 0.247, 0.21, 0.07);
    put(box(0.05, 0.012, 0.006, mats.hazard), torso, s * 0.11, 0.315, 0.205);
  }
  put(box(0.22, 0.07, 0.08, mats.dark), torso, 0, 0.13, 0.2); // chin
  grille(torso, 'f', 0.16, 0.045, 4, 0, 0.13, 0.241);
  // chin laser
  put(box(0.06, 0.04, 0.05, mats.hull2), torso, 0, 0.08, 0.21);
  put(cylZ(0.012, 0.014, 0.07, mats.dark), torso, 0, 0.08, 0.27);
  put(cylZ(0.011, 0.011, 0.012, mats.lens), torso, 0, 0.08, 0.31);
  // side unit markings
  for (const s of [1, -1]) chevrons(torso, 0.08, 0.022, s * 0.11, 0.17, 0.2, 3);

  // ---- back: engine block, twin exhaust stacks, radiator fins, antenna
  const eng = node('engine', torso, 0, 0.22, -0.2);
  put(box(0.28, 0.2, 0.14, mats.hull2), eng);
  put(box(0.3, 0.04, 0.15, mats.hull), eng, 0, 0.11, 0);
  grille(eng, 'b', 0.2, 0.08, 5, 0, -0.03, -0.071);
  panel(eng, 'b', 0.08, 0.06, -0.09, 0.05, -0.071); panel(eng, 'b', 0.08, 0.06, 0.09, 0.05, -0.071);
  for (const s of [1, -1]) {
    // radiator fins down each side
    put(box(0.02, 0.16, 0.12, mats.dark), eng, s * 0.15, 0.0, 0.0);
    for (let i = 0; i < 6; i++) put(box(0.03, 0.008, 0.11, mats.joint), eng, s * 0.155, -0.06 + i * 0.024, 0.0);
    // exhaust stack, angled up and back
    const st = node('stack' + (s > 0 ? 'L' : 'R'), eng, s * 0.085, 0.1, -0.03);
    st.rotation.x = -0.35;
    put(cyl(0.032, 0.036, 0.14, mats.dark), st, 0, 0.06, 0);
    put(cyl(0.038, 0.038, 0.014, mats.hazard), st, 0, 0.0, 0);
    put(cyl(0.027, 0.027, 0.01, mats.vent), st, 0, 0.133, 0);
    put(cyl(0.036, 0.036, 0.01, mats.joint), st, 0, 0.125, 0);
  }
  put(cyl(0.004, 0.004, 0.16, mats.chrome, 6), torso, -0.1, 0.46, -0.1); // antenna
  put(box(0.03, 0.015, 0.03, mats.dark), torso, -0.1, 0.385, -0.1);

  // ---- weapon arms: shoulder drum, short arm, gun housing with rotary cannon over a rocket pod
  for (const [s, side] of [[1, 'L'], [-1, 'R']]) {
    const sh = node('shoulder' + side, torso, s * 0.27, 0.22, 0.0);
    put(drum(0.07, 0.07, mats.joint), sh);
    put(drum(0.075, 0.012, mats.hazard), sh, s * 0.02, 0, 0);
    put(box(0.07, 0.12, 0.13, mats.hull2), sh, s * 0.04, 0.02, 0.0);
    panel(sh, 't', 0.06, 0.1, s * 0.04, 0.081, 0.0);
    const up = node('upperArm' + side, sh, s * 0.08, 0, 0);
    up.rotation.x = REST.upperArm;
    put(drum(0.05, 0.09, mats.dark), up, s * 0.03, 0, 0);
    const gun = node('gun' + side, up, s * 0.11, 0, 0.0);
    gun.rotation.x = REST.gun;
    // housing
    put(box(0.13, 0.16, 0.22, mats.hull), gun, 0, 0.0, 0.01);
    put(box(0.13, 0.11, 0.06, mats.hull), gun, 0, 0.02, 0.13, -0.35); // raked nose
    put(box(0.14, 0.04, 0.24, mats.hull2), gun, 0, 0.09, 0.01);
    panel(gun, 't', 0.1, 0.09, 0, 0.111, -0.04); seam(gun, 't', 0.12, 0, 0.111, 0.05);
    panel(gun, s > 0 ? 'r' : 'l', 0.14, 0.07, -s * 0.066, 0.02, 0.0, mats.panel);
    grille(gun, 'b', 0.09, 0.05, 3, 0, 0.0, -0.101);
    panel(gun, s > 0 ? 'l' : 'r', 0.16, 0.08, s * 0.066, 0.02, 0.02);
    chevrons(gun, 0.08, 0.022, 0, 0.04, 0.141);
    seam(gun, s > 0 ? 'l' : 'r', 0.2, s * 0.067, -0.035, 0.02);
    // ammo drum on the outside
    put(drum(0.06, 0.05, mats.hull2), gun, s * 0.09, 0.03, -0.05);
    put(drum(0.064, 0.006, mats.hazard), gun, s * 0.114, 0.03, -0.05); // hazard rim
    put(drum(0.054, 0.008, mats.panel), gun, s * 0.117, 0.03, -0.05);
    put(drum(0.02, 0.012, mats.dark), gun, s * 0.121, 0.03, -0.05);
    for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; put(box(BT, BT, BT, mats.dark), gun, s * 0.122, 0.03 + Math.cos(a) * 0.04, -0.05 + Math.sin(a) * 0.04); }
    // rotary autocannon: three barrels round a spinning hub
    const bar = node('barrels' + side, gun, 0, 0.035, 0.15);
    put(cylZ(0.042, 0.042, 0.04, mats.joint), bar, 0, 0, 0.01);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + Math.PI / 2;
      put(cylZ(0.012, 0.012, 0.26, mats.dark), bar, Math.cos(a) * 0.022, Math.sin(a) * 0.022, 0.14);
      put(cylZ(0.016, 0.016, 0.024, mats.joint), bar, Math.cos(a) * 0.022, Math.sin(a) * 0.022, 0.26);
    }
    put(cylZ(0.036, 0.036, 0.014, mats.hull2), bar, 0, 0, 0.12); put(cylZ(0.036, 0.036, 0.01, mats.hazard), bar, 0, 0, 0.2); // barrel clamps
    // rocket pod underneath: 2 x 3 tubes
    const pod = node('pod' + side, gun, 0, -0.11, 0.05);
    put(box(0.12, 0.08, 0.16, mats.hull2), pod);
    put(box(0.11, 0.07, 0.006, mats.dark), pod, 0, 0, 0.081);
    for (let i = 0; i < 6; i++) { const x = -0.035 + (i % 3) * 0.035, y = 0.017 - Math.floor(i / 3) * 0.034; put(cylZ(0.015, 0.015, 0.016, mats.joint, 8), pod, x, y, 0.086); put(cylZ(0.009, 0.009, 0.004, mats.vent, 8), pod, x, y, 0.095); }
    put(box(0.12, 0.012, 0.162, mats.hazard), pod, 0, 0.045, 0);
    // ammo belt from the back of the housing to the hull
    for (let i = 0; i < 7; i++) {
      const t = i / 6;
      put(box(0.035, 0.022, 0.03, i % 2 ? mats.joint : mats.dark), sh, s * (0.15 - t * 0.17), -0.06 - Math.sin(t * Math.PI) * 0.06, -0.12 - t * 0.04);
    }
  }
  mergeStatic(root);
  root.userData.clips = makeClips();
  return root;
}

// Merge each joint's fixed pieces into one mesh per material (fewer draw calls).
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
const L1 = 0.31, L2 = 0.35, HIP_DY = -0.01, FOOT = 0.071; // thigh, shin, hip below pelvis, ankle above sole
// two-bone solver for a backward-bending (bird) leg: ankle target (z, y) relative to the hip
function ik(z, y) {
  const d = Math.min(Math.hypot(z, y), L1 + L2 - 1e-4);
  const a = Math.atan2(-z, -y);
  const b = Math.acos(Math.max(-1, Math.min(1, (L1 * L1 + d * d - L2 * L2) / (2 * L1 * d))));
  const t1 = a + b; // knee behind the hip line
  const kz = -L1 * Math.sin(t1), ky = -L1 * Math.cos(t1);
  const phi = Math.atan2(-(z - kz), -(y - ky));
  return [t1, phi - t1];
}
// rest ankle position relative to the hip
const REST_Z = -L1 * Math.sin(R.thigh) - L2 * Math.sin(R.thigh + R.knee);
// leg pose from the foot's world height above the ground (sole) and fore/aft offset, given the pelvis height
const legAt = (side, pelvisY, dz, lift = 0, toe = 0) => {
  const [t1, t2] = ik(REST_Z + dz, FOOT + lift - (pelvisY + HIP_DY));
  return { [`thigh${side}.rotation[x]`]: t1, [`knee${side}.rotation[x]`]: t2, [`ankle${side}.rotation[x]`]: flat(t1, t2) + toe };
};
const arms = (up, gunZ = 0) => ({ 'upperArmL.rotation[x]': up, 'upperArmR.rotation[x]': up, 'gunL.position[z]': gunZ, 'gunR.position[z]': gunZ });
const ease = (x) => 0.5 - 0.5 * Math.cos(Math.PI * x);

// a gait: each foot sweeps back on the ground for `stance` of the cycle, then arcs forward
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
  // hydraulics breathe, the hull scans left and right
  const idle = sampled('Idle', 4, 32, (p) => {
    const py = R.pelvisY - 0.004 + Math.sin(p * TAU) * 0.004;
    return {
      'pelvis.position[y]': py,
      'torso.rotation[y]': Math.sin(p * TAU) * 0.14,
      'torso.rotation[x]': R.torso + Math.sin(p * TAU * 2) * 0.01,
      ...arms(Math.sin(p * TAU + 1) * 0.03),
      ...legAt('L', py, 0), ...legAt('R', py, 0),
    };
  });
  // heavy, deliberate stride; the hull rolls a little over each planted foot
  const walk = sampled('Walk', 1.2, 24, (p) => {
    const [fl, fr] = gait(p, 0.2, 0.62, 0.07);
    const py = R.pelvisY - 0.02 + Math.abs(Math.cos(p * TAU)) * 0.012;
    const s = Math.sin(p * TAU);
    return {
      'pelvis.position[y]': py,
      'torso.rotation[z]': s * 0.03, 'torso.rotation[y]': -s * 0.04, 'torso.rotation[x]': R.torso + 0.02,
      ...arms(-s * 0.04),
      ...legAt('L', py, fl.dz, fl.lift, fl.toe), ...legAt('R', py, fr.dz, fr.lift, fr.toe),
    };
  });
  // run: longer, quicker strides, hull leaning into it
  const run = sampled('Run', 0.72, 18, (p) => {
    const [fl, fr] = gait(p, 0.3, 0.45, 0.11);
    const py = R.pelvisY - 0.04 + Math.abs(Math.cos(p * TAU)) * 0.03;
    const s = Math.sin(p * TAU);
    return {
      'pelvis.position[y]': py,
      'torso.rotation[x]': R.torso + 0.1, 'torso.rotation[z]': s * 0.04, 'torso.rotation[y]': -s * 0.05,
      ...arms(0.06 - s * 0.05),
      ...legAt('L', py, fl.dz, fl.lift, fl.toe), ...legAt('R', py, fr.dz, fr.lift, fr.toe),
    };
  });
  // fire: barrels spin up, guns kick back, the hull rocks with the rocket salvo
  const shoot = sampled('Shoot', 0.9, 27, (p) => {
    const spin = (p < 0.15 ? (p / 0.15) ** 2 * 0.15 : p - 0.075) * TAU * 5;
    const kick = p > 0.1 && p < 0.75 ? Math.abs(Math.sin(p * TAU * 6)) * 0.025 : 0;
    const py = R.pelvisY - 0.01;
    return {
      'pelvis.position[y]': py,
      'barrelsL.rotation[z]': spin, 'barrelsR.rotation[z]': -spin,
      'torso.rotation[x]': R.torso - (p > 0.1 && p < 0.8 ? 0.035 : 0) - kick * 0.4,
      ...arms(-0.05, -kick),
      ...legAt('L', py, 0), ...legAt('R', py, 0),
    };
  });
  // kick: lift the right foot, then drive it forward with the long shin
  const kick = sampled('Kick', 1.1, 22, (p) => {
    const py = R.pelvisY - 0.015 + (p > 0.3 && p < 0.7 ? 0.015 : 0);
    const k = p < 0.3 ? ease(p / 0.3) : p < 0.45 ? 1 : p < 0.6 ? 1 : 1 - ease((p - 0.6) / 0.4);
    const out = p < 0.3 ? 0 : p < 0.45 ? ease((p - 0.3) / 0.15) : p < 0.6 ? 1 : 1 - ease((p - 0.6) / 0.4);
    return {
      'pelvis.position[y]': py,
      'torso.rotation[x]': R.torso - 0.12 * out + 0.05 * (k - out),
      ...arms(-0.1 * k),
      ...legAt('L', py, -0.03 * k), ...legAt('R', py, 0.04 * k + 0.24 * out, 0.18 * k + 0.05 * out, -0.6 * out),
    };
  });
  // punch: ram the gun housings forward, one then the other
  const punch = sampled('Punch', 0.8, 16, (p) => {
    const a = p < 0.5 ? Math.sin((p / 0.5) * Math.PI) : 0, b = p >= 0.4 ? Math.sin(((p - 0.4) / 0.6) * Math.PI) : 0;
    const py = R.pelvisY - 0.01;
    return {
      'pelvis.position[y]': py,
      'gunL.position[z]': a * 0.12, 'gunR.position[z]': b * 0.12,
      'torso.rotation[y]': (b - a) * 0.22,
      ...legAt('L', py, 0), ...legAt('R', py, 0),
    };
  });
  // jump (a short hop on the leg rams; it has no jets)
  const jump = sampled('Jump', 1.1, 22, (p) => {
    const crouch = p < 0.25 ? ease(p / 0.25) : p < 0.35 ? 1 - (p - 0.25) / 0.1 : p > 0.8 ? Math.sin(((p - 0.8) / 0.2) * Math.PI) * 0.8 : 0;
    const air = p > 0.3 && p < 0.82 ? Math.sin(((p - 0.3) / 0.52) * Math.PI) : 0;
    const py = R.pelvisY - 0.12 * crouch + 0.25 * air;
    const tuck = air * 0.12;
    return {
      'pelvis.position[y]': py,
      'torso.rotation[x]': R.torso + 0.12 * crouch - 0.05 * air,
      ...arms(0.15 * crouch - 0.1 * air),
      ...legAt('L', py, 0.02 * air, tuck + 0.25 * air), ...legAt('R', py, 0.02 * air, tuck + 0.25 * air),
    };
  });
  const hit = sampled('HitRecieve_1', 0.55, 11, (p) => {
    const j = Math.sin(Math.min(1, p / 0.4) * Math.PI) * (1 - p);
    const py = R.pelvisY - 0.015 * j;
    return {
      'pelvis.position[y]': py, 'pelvis.position[z]': -0.03 * j,
      'torso.rotation[x]': R.torso - 0.25 * j, 'torso.rotation[z]': 0.1 * j,
      ...arms(-0.2 * j),
      ...legAt('L', py, 0.03 * j), ...legAt('R', py, 0.03 * j),
    };
  });
  // legs fold under it, the hull pitches forward onto its guns
  const death = sampled('Death', 2.0, 20, (p) => {
    const k = ease(Math.min(1, p / 0.7));
    const py = R.pelvisY - 0.33 * k;
    return {
      'pelvis.position[y]': py,
      'torso.rotation[x]': R.torso + 0.45 * k, 'torso.rotation[z]': 0.12 * k, 'torso.rotation[y]': 0.2 * k,
      ...arms(0.35 * k),
      ...legAt('L', py, -0.04 * k), ...legAt('R', py, 0.02 * k),
    };
  });
  return [idle, walk, run, shoot, kick, punch, jump, hit, death];
}
