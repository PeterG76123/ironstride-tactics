// DRF-25 Drifter: a 25-ton wheeled scout. Six chunky wheels on rocking
// suspension arms carry a low chassis; a faceted upper body on a turret ring
// holds two arms with medium lasers, a homing-rocket drum on the right
// shoulder and a sensor mast whose camera head carries the small laser. A
// reactor pack with an exhaust sits at the back, solar panels and a dish on
// the deck. Faces +z, 1 unit tall, feet (wheels) on y = 0.
// Wheels spin and the suspension rocks in place of walking; the kick is a ram.
// Clips: Idle, Walk, Run, Shoot, Kick, Punch, Jump, HitRecieve_1, Death.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const C = {
  hull: 0xb9bfc6, hull2: 0x7d858f, panel: 0x9aa1aa, dark: 0x30343a, joint: 0x50565f, gold: 0xc9a13a,
  tyre: 0x2b2a28, rim: 0x8a9098, glass: 0x67e8ff, lens: 0x4dff9a, heat: 0xff6a2a, solar: 0x1d2c4a,
};
export const WHEEL_R = 0.085;
export const REST = { pelvisY: 0.0 }; // the chassis rides on the suspension; set below

export function buildDrifter() {
  const M = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.55, metalness: 0.32, flatShading: true, ...o });
  const mats = {
    hull: M(C.hull), hull2: M(C.hull2), panel: M(C.panel), dark: M(C.dark, { roughness: 0.7, metalness: 0.4 }),
    joint: M(C.joint, { metalness: 0.75, roughness: 0.35 }), gold: M(C.gold, { metalness: 0.85, roughness: 0.32 }),
    tyre: M(C.tyre, { roughness: 0.9, metalness: 0.05 }), rim: M(C.rim, { metalness: 0.8, roughness: 0.3 }),
    chrome: M(0xc9ced6, { metalness: 0.95, roughness: 0.2 }),
    hazard: M(0xd9a31f, { metalness: 0.3, roughness: 0.6 }),
    solar: M(C.solar, { metalness: 0.6, roughness: 0.25, emissive: 0x0a1428, emissiveIntensity: 0.4 }),
    glass: M(0x0a2630, { emissive: C.glass, emissiveIntensity: 1.4, metalness: 0.2, roughness: 0.1 }),
    lens: M(0x0a2a20, { emissive: C.lens, emissiveIntensity: 1.5 }),
    vent: M(0x1a1416, { emissive: C.heat, emissiveIntensity: 0.6 }),
  };
  for (const k of ['glass', 'lens', 'vent']) mats[k].userData.glow = true;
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
  const grille = (parent, face, w, h, n, x, y, z) => {
    put(box(...(face === 'f' || face === 'b' ? [w, h, 0.004] : [0.004, h, w]), mats.vent), parent, x, y, z);
    for (let i = 0; i < n; i++) {
      const yy = y - h / 2 + ((i + 0.5) * h) / n;
      put(box(...(face === 'f' || face === 'b' ? [w, 0.004, 0.007] : [0.007, 0.004, w]), mats.joint), parent, x, yy, z);
    }
  };
  // chunky wheel: tyre with chevron tread blocks, a spoked rim and a gold hub
  const wheel = (name, parent, x, y, z, s) => {
    const w = node(name, parent, x, y, z);
    const R = WHEEL_R, Wd = 0.07;
    put(drum(R, Wd, mats.tyre, 12), w);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      for (const side of [-1, 1]) put(box(0.026, 0.014, 0.03, mats.tyre), w, side * 0.017, Math.cos(a) * (R + 0.004), Math.sin(a) * (R + 0.004), a + side * 0.0, side * 0.35, 0);
    }
    put(drum(R * 0.62, Wd + 0.004, mats.rim, 10), w);
    for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; put(box(0.008, R * 0.5, 0.012, mats.dark), w, s * (Wd / 2 + 0.003), Math.cos(a) * R * 0.3, Math.sin(a) * R * 0.3, a, 0, 0); }
    put(drum(R * 0.22, Wd + 0.016, mats.gold, 8), w);
    put(drum(R * 0.1, Wd + 0.024, mats.dark, 6), w);
    return w;
  };

  const root = new THREE.Group();
  root.name = 'Drifter';
  const AXLE = WHEEL_R; // wheel centre height
  const pelvis = node('pelvis', root, 0, 0.27, 0);
  REST.pelvisY = 0.27;
  // ---- chassis deck
  put(box(0.3, 0.09, 0.4, mats.hull2), pelvis, 0, 0, 0);
  put(box(0.32, 0.03, 0.42, mats.hull), pelvis, 0, 0.055, 0);
  put(box(0.22, 0.05, 0.08, mats.dark), pelvis, 0, -0.02, 0.21); // front bumper
  put(box(0.2, 0.015, 0.02, mats.hazard), pelvis, 0, -0.005, 0.252);
  grille(pelvis, 'f', 0.16, 0.035, 3, 0, 0.0, 0.201);
  panel(pelvis, 't', 0.1, 0.12, -0.09, 0.071, 0.12); panel(pelvis, 't', 0.1, 0.12, 0.09, 0.071, 0.12);
  put(drum(0.03, 0.4, mats.joint), pelvis, 0, -0.01, 0.0); // differential axle
  for (const s of [1, -1]) {
    panel(pelvis, s > 0 ? 'l' : 'r', 0.3, 0.06, s * 0.151, 0.0, 0.0, mats.panel);
    put(drum(0.042, 0.03, mats.gold), pelvis, s * 0.17, -0.01, 0.0); // rocker pivot
  }

  // ---- rocker-bogie suspension, one per side
  for (const [s, side] of [[1, 'L'], [-1, 'R']]) {
    const X = s * 0.235;
    const rocker = node('rocker' + side, pelvis, X, -0.01, 0.0);
    put(drum(0.03, 0.05, mats.joint), rocker);
    // front arm: down and forward to the front wheel
    const fz = 0.27, fy = AXLE - 0.26;
    const fl = Math.hypot(fz, fy), fa = Math.atan2(fz, fy); // tilt the arm's length (local y) onto the pivot-to-wheel line
    put(box(0.035, fl, 0.035, mats.dark), rocker, 0, fy / 2, fz / 2, fa, 0, 0);
    put(cyl(0.012, 0.012, fl * 0.8, mats.chrome), rocker, s * 0.022, fy / 2, fz / 2, fa, 0, 0);
    put(box(0.05, 0.05, 0.05, mats.gold), rocker, 0, fy, fz); // steering knuckle
    wheel('wheel' + side + '1', rocker, s * 0.04, fy, fz, s);
    // back arm to the bogie pivot
    const bz = -0.14, by = -0.07;
    put(box(0.035, Math.hypot(bz, by), 0.035, mats.dark), rocker, 0, by / 2, bz / 2, Math.atan2(bz, by), 0, 0);
    const bogie = node('bogie' + side, rocker, 0, by, bz);
    put(drum(0.026, 0.05, mats.gold), bogie);
    const wy = AXLE - (0.26 + by); // wheel centres level with the front wheel
    put(box(0.032, 0.03, 0.27, mats.dark), bogie, 0, -0.025, 0.0);
    for (const [zz, i] of [[0.13, 2], [-0.13, 3]]) {
      put(box(0.03, -wy - 0.02, 0.03, mats.dark), bogie, 0, (wy - 0.02) / 2, zz);
      put(box(0.045, 0.045, 0.045, mats.joint), bogie, 0, wy, zz);
      wheel('wheel' + side + i, bogie, s * 0.04, wy, zz, s);
    }
    put(box(0.034, 0.012, 0.1, mats.hazard), bogie, s * 0.018, -0.008, 0.0);
  }

  // ---- upper body on a turret ring
  const torso = node('torso', pelvis, 0, 0.09, -0.02);
  put(cyl(0.11, 0.12, 0.04, mats.joint), torso, 0, 0.0, 0);
  for (let i = 0; i < 3; i++) put(cyl(0.114, 0.114, 0.006, mats.dark), torso, 0, -0.012 + i * 0.012, 0);
  // faceted hull: an eight-sided drum on end, cut into a wedge with an armoured brow
  const hullGeo = new THREE.CylinderGeometry(0.15, 0.17, 0.2, 8, 1).rotateY(Math.PI / 8).scale(1.3, 0.9, 1);
  put(new THREE.Mesh(hullGeo, mats.hull), torso, 0, 0.13, 0.0);
  put(box(0.3, 0.05, 0.18, mats.hull), torso, 0, 0.255, -0.01);
  put(box(0.24, 0.06, 0.07, mats.hull2), torso, 0, 0.215, 0.15, -0.35); // brow
  put(box(0.2, 0.03, 0.02, mats.glass), torso, 0, 0.19, 0.18, -0.35); // visor slit
  put(box(0.22, 0.008, 0.024, mats.dark), torso, 0, 0.172, 0.177, -0.35);
  // gold foil insulation panels low on the front and sides
  put(box(0.18, 0.06, 0.02, mats.gold), torso, 0, 0.07, 0.16);
  for (const s of [1, -1]) {
    put(box(0.02, 0.08, 0.12, mats.gold), torso, s * 0.18, 0.08, 0.0);
    panel(torso, s > 0 ? 'l' : 'r', 0.13, 0.08, s * 0.19, 0.17, -0.01);
  }
  panel(torso, 't', 0.1, 0.1, -0.07, 0.281, 0.02); panel(torso, 't', 0.1, 0.1, 0.07, 0.281, 0.02);
  seam(torso, 't', 0.26, 0, 0.281, -0.06);
  put(box(0.06, 0.012, 0.005, mats.hazard), torso, 0.09, 0.24, 0.1);
  // back: reactor pack with an exhaust, solar panels and the dish
  const pack = node('pack', torso, 0, 0.14, -0.17);
  put(box(0.2, 0.15, 0.09, mats.hull2), pack);
  grille(pack, 'b', 0.14, 0.06, 4, 0, -0.02, -0.046);
  panel(pack, 'b', 0.06, 0.04, -0.06, 0.05, -0.046); panel(pack, 'b', 0.06, 0.04, 0.06, 0.05, -0.046);
  const ex = node('exhaust', pack, 0.07, 0.09, -0.02); ex.rotation.x = -0.4;
  put(cyl(0.022, 0.026, 0.09, mats.dark), ex, 0, 0.04, 0);
  put(cyl(0.028, 0.028, 0.01, mats.hazard), ex, 0, 0.0, 0);
  put(cyl(0.018, 0.018, 0.008, mats.vent), ex, 0, 0.086, 0);
  for (const s of [1, -1]) {
    const sp = node('solar' + (s > 0 ? 'L' : 'R'), torso, s * 0.075, 0.29, -0.09);
    sp.rotation.x = -0.25;
    put(box(0.12, 0.006, 0.09, mats.solar), sp, 0, 0.012, 0);
    put(box(0.124, 0.008, 0.094, mats.joint), sp, 0, 0.006, 0);
    for (let i = 1; i < 3; i++) put(box(0.12, 0.007, 0.003, mats.joint), sp, 0, 0.016, -0.045 + i * 0.03);
    for (let i = 1; i < 4; i++) put(box(0.003, 0.007, 0.09, mats.joint), sp, -0.06 + i * 0.03, 0.016, 0);
    put(cyl(0.006, 0.006, 0.03, mats.chrome), sp, 0, -0.01, 0);
  }
  const dish = node('dish', torso, -0.03, 0.31, -0.12);
  put(cyl(0.006, 0.006, 0.06, mats.chrome), dish, 0, -0.02, 0);
  const plate = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.02, 10, 1, true).rotateX(Math.PI), mats.panel);
  plate.material = mats.hull; put(plate, dish, 0, 0.02, 0, -0.6, 0.5, 0);
  put(cyl(0.004, 0.004, 0.035, mats.dark), dish, 0, 0.03, 0.01, -0.6, 0.5, 0);

  // ---- sensor mast with the camera head (small laser)
  const mast = node('mast', torso, 0.11, 0.27, -0.06);
  put(box(0.03, 0.03, 0.03, mats.gold), mast);
  put(cyl(0.012, 0.014, 0.2, mats.hull2), mast, 0, 0.1, 0);
  put(box(0.02, 0.02, 0.02, mats.joint), mast, 0, 0.12, 0.012);
  const head = node('head', mast, 0, 0.21, 0);
  put(cyl(0.02, 0.02, 0.02, mats.joint), head, 0, -0.01, 0);
  put(box(0.1, 0.05, 0.06, mats.hull), head, 0, 0.02, 0);
  put(box(0.104, 0.012, 0.064, mats.hull2), head, 0, 0.05, 0);
  put(cylZ(0.016, 0.016, 0.02, mats.dark, 10), head, -0.025, 0.02, 0.035);
  put(cylZ(0.011, 0.011, 0.006, mats.glass, 10), head, -0.025, 0.02, 0.046);
  put(box(0.024, 0.016, 0.006, mats.glass), head, 0.022, 0.03, 0.031);
  put(cylZ(0.006, 0.007, 0.04, mats.dark), head, 0.03, 0.006, 0.05); // small laser
  put(cylZ(0.006, 0.006, 0.004, mats.lens), head, 0.03, 0.006, 0.072);
  put(cyl(0.003, 0.003, 0.05, mats.chrome, 6), head, -0.04, 0.07, -0.02);

  // ---- arms with the medium lasers
  for (const [s, side] of [[1, 'L'], [-1, 'R']]) {
    const sh = node('shoulder' + side, torso, s * 0.21, 0.2, 0.01);
    put(drum(0.045, 0.05, mats.gold), sh);
    put(drum(0.03, 0.06, mats.joint), sh, s * 0.01, 0, 0);
    put(box(0.06, 0.07, 0.08, mats.hull), sh, s * 0.045, 0.0, 0.0);
    panel(sh, s > 0 ? 'l' : 'r', 0.06, 0.05, s * 0.076, 0.0, 0.0, mats.panel, false);
    const up = node('upperArm' + side, sh, s * 0.05, -0.02, 0);
    up.rotation.x = 0.25;
    put(box(0.036, 0.16, 0.04, mats.hull2), up, 0, -0.08, 0);
    put(cyl(0.008, 0.008, 0.13, mats.chrome), up, s * 0.024, -0.08, -0.01);
    const el = node('elbow' + side, up, 0, -0.16, 0);
    el.rotation.x = -1.85;
    put(drum(0.024, 0.05, mats.joint), el);
    put(box(0.045, 0.15, 0.05, mats.hull), el, 0, -0.07, 0);
    put(box(0.05, 0.05, 0.055, mats.gold), el, 0, -0.03, 0);
    panel(el, 'f', 0.035, 0.06, 0, -0.09, 0.026, mats.panel, false);
    // laser emitter
    put(cyl(0.018, 0.022, 0.05, mats.hull2), el, 0, -0.165, 0.0);
    put(cyl(0.024, 0.024, 0.01, mats.hazard), el, 0, -0.145, 0.0);
    put(cyl(0.012, 0.016, 0.04, mats.dark), el, 0, -0.205, 0.0);
    put(cyl(0.012, 0.012, 0.006, mats.lens), el, 0, -0.226, 0.0);
    put(cyl(0.006, 0.006, 0.07, mats.chrome), el, s * 0.03, -0.08, -0.02); // cable run
  }
  // ---- homing-rocket drum on a mount over the right shoulder
  const launcher = node('launcher', torso, -0.17, 0.33, -0.01);
  put(box(0.04, 0.06, 0.05, mats.dark), launcher, 0, -0.04, 0);
  put(drum(0.025, 0.07, mats.gold), launcher, 0, -0.01, 0);
  const tube = node('drum', launcher, 0, 0.05, 0.02);
  put(cylZ(0.065, 0.065, 0.16, mats.hull, 10), tube);
  put(cylZ(0.068, 0.068, 0.012, mats.hull2, 10), tube, 0, 0, 0.075);
  put(cylZ(0.068, 0.068, 0.01, mats.hazard, 10), tube, 0, 0, -0.04);
  put(cylZ(0.06, 0.06, 0.004, mats.dark, 10), tube, 0, 0, 0.082);
  const holes = [[0, 0]]; for (let i = 0; i < 6; i++) holes.push([Math.cos(i * Math.PI / 3) * 0.025, Math.sin(i * Math.PI / 3) * 0.025]);
  for (let i = 0; i < 8; i++) holes.push([Math.cos(i * Math.PI / 4 + 0.3) * 0.047, Math.sin(i * Math.PI / 4 + 0.3) * 0.047]);
  for (const [hx, hy] of holes) put(cylZ(0.008, 0.008, 0.006, mats.vent, 6), tube, hx, hy, 0.084);
  panel(tube, 'l', 0.08, 0.03, 0.066, 0.0, 0.0, mats.panel, false);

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
const WHEELS = ['L1', 'L2', 'L3', 'R1', 'R2', 'R3'];
const spin = (a) => Object.fromEntries(WHEELS.map((w) => [`wheel${w}.rotation[x]`, a]));
const REST_UP = 0.25, REST_EL = -1.85;
const arms = (up, el = REST_EL) => ({ 'upperArmL.rotation[x]': up, 'upperArmR.rotation[x]': up, 'elbowL.rotation[x]': el, 'elbowR.rotation[x]': el });

// Lift the chassis in each frame so the lowest point (normally a tyre) stays on the
// ground while the suspension rocks; the jump is left alone.
function groundClips(root, clips) {
  root.updateMatrixWorld(true);
  const restMin = new THREE.Box3().setFromObject(root).min.y;
  const mixer = new THREE.AnimationMixer(root);
  const box = new THREE.Box3();
  for (const c of clips) {
    if (c.name === 'Jump') continue;
    const times = c.tracks[0].times;
    let tr = c.tracks.find((t) => t.name === 'pelvis.position[y]');
    const base = tr ? Array.from(tr.values) : times.map(() => REST.pelvisY);
    const fix = [];
    const a = mixer.clipAction(c); a.play();
    for (const t of times) { a.time = t; mixer.update(0); root.updateMatrixWorld(true); fix.push(restMin - box.setFromObject(root).min.y); }
    a.stop(); mixer.uncacheAction(c);
    const vals = base.map((v, i) => v + fix[i]);
    if (tr) tr.values = Float32Array.from(vals);
    else c.tracks.push(new THREE.NumberKeyframeTrack('pelvis.position[y]', times, vals));
  }
  mixer.stopAllAction();
  // back to the rest pose
  root.getObjectByName('pelvis').position.y = REST.pelvisY;
  return clips;
}

function makeClips() {
  const TAU = Math.PI * 2;
  const Y = REST.pelvisY;
  // engine idling: a faint shiver, the camera head looks around, the dish tracks
  const idle = sampled('Idle', 4, 32, (p) => ({
    'pelvis.position[y]': Y + Math.sin(p * TAU * 4) * 0.0015,
    'head.rotation[y]': Math.sin(p * TAU) * 0.7,
    'head.rotation[x]': Math.sin(p * TAU * 2) * 0.08,
    'dish.rotation[y]': p * TAU,
    'torso.rotation[y]': Math.sin(p * TAU + 1) * 0.06,
    'launcher.rotation[x]': Math.sin(p * TAU * 0.5) * 0.06,
    ...arms(REST_UP + Math.sin(p * TAU + 2) * 0.03),
    ...spin(0),
  }));
  // rolling: two wheel turns per loop, the rockers follow the ground, the hull rides it out
  const roll = (name, dur, turns, bump, lean) => sampled(name, dur, 24, (p) => {
    const s = Math.sin(p * TAU * 2), c = Math.cos(p * TAU * 3);
    return {
      'pelvis.position[y]': Y + Math.abs(Math.sin(p * TAU * 2)) * bump * 0.25,
      'pelvis.rotation[x]': -lean + c * bump * 0.4,
      'rockerL.rotation[x]': s * bump, 'rockerR.rotation[x]': -s * bump,
      'bogieL.rotation[x]': -s * bump * 1.3, 'bogieR.rotation[x]': s * bump * 1.3,
      'torso.rotation[z]': s * bump * 0.5,
      'head.rotation[y]': Math.sin(p * TAU) * 0.2,
      ...arms(REST_UP - lean * 0.6),
      ...spin(p * TAU * turns),
    };
  });
  const walk = roll('Walk', 1.0, 2, 0.05, 0.0);
  const run = roll('Run', 0.6, 2, 0.09, 0.05);
  // fire: arms come up level, lasers recoil, the rocket drum pitches up and kicks back
  const shoot = clip('Shoot', [0, 0.08, 0.18, 0.35, 0.6, 0.9], {
    'upperArmL.rotation[x]': [REST_UP, 0.0, 0.08, 0.02, 0.05, REST_UP], 'upperArmR.rotation[x]': [REST_UP, 0.0, 0.08, 0.02, 0.05, REST_UP],
    'elbowL.rotation[x]': [REST_EL, -1.6, -1.45, -1.58, -1.6, REST_EL], 'elbowR.rotation[x]': [REST_EL, -1.6, -1.45, -1.58, -1.6, REST_EL],
    'launcher.rotation[x]': [0, -0.25, -0.15, -0.3, -0.25, 0],
    'drum.position[z]': [0.02, 0.02, -0.01, 0.0, 0.02, 0.02],
    'torso.rotation[x]': [0, 0, -0.04, -0.01, 0, 0],
    'head.rotation[y]': [0, 0, 0, 0, 0, 0],
    ...Object.fromEntries(Object.entries(spin(0)).map(([k]) => [k, [0, 0, 0, 0, 0, 0]])),
  });
  // kick (it has no legs): back up a touch, then ram forward with the front wheels lifting
  const kick = sampled('Kick', 1.0, 40, (p) => {
    const back = p < 0.3 ? Math.sin((p / 0.3) * Math.PI / 2) : p < 0.45 ? 1 - (p - 0.3) / 0.15 : 0;
    const ram = p >= 0.3 && p < 0.75 ? Math.sin(((p - 0.3) / 0.45) * Math.PI) : 0;
    return {
      'pelvis.position[z]': -0.04 * back + 0.14 * ram,
      'pelvis.rotation[x]': -0.18 * ram + 0.05 * back,
      'pelvis.position[y]': Y + 0.03 * ram,
      'rockerL.rotation[x]': 0.12 * ram, 'rockerR.rotation[x]': 0.12 * ram,
      'torso.rotation[x]': 0.1 * ram,
      ...arms(REST_UP - 0.2 * ram),
      ...spin(-back * 1.5 + ram * 4),
    };
  });
  // punch: jab with each arm in turn
  const punch = sampled('Punch', 0.8, 16, (p) => {
    const a = p < 0.5 ? Math.sin((p / 0.5) * Math.PI) : 0, b = p >= 0.4 ? Math.sin(((p - 0.4) / 0.6) * Math.PI) : 0;
    return {
      'upperArmL.rotation[x]': REST_UP - 0.5 * a, 'elbowL.rotation[x]': REST_EL + 0.6 * a,
      'upperArmR.rotation[x]': REST_UP - 0.5 * b, 'elbowR.rotation[x]': REST_EL + 0.6 * b,
      'torso.rotation[y]': (b - a) * 0.3,
      ...spin(0),
    };
  });
  // jump: a bounce on the suspension (it has no jets)
  const jump = sampled('Jump', 1.0, 20, (p) => {
    const air = p > 0.2 && p < 0.75 ? Math.sin(((p - 0.2) / 0.55) * Math.PI) : 0;
    const squash = p < 0.2 ? Math.sin((p / 0.2) * Math.PI) : p > 0.75 ? Math.sin(((p - 0.75) / 0.25) * Math.PI) : 0;
    return {
      'pelvis.position[y]': Y - 0.03 * squash + 0.18 * air,
      'rockerL.rotation[x]': 0.1 * air, 'rockerR.rotation[x]': 0.1 * air,
      'bogieL.rotation[x]': -0.12 * air, 'bogieR.rotation[x]': -0.12 * air,
      ...arms(REST_UP + 0.15 * squash),
      ...spin(0),
    };
  });
  const hit = sampled('HitRecieve_1', 0.5, 10, (p) => {
    const j = Math.sin(Math.min(1, p / 0.35) * Math.PI) * (1 - p);
    return {
      'pelvis.position[z]': -0.03 * j, 'pelvis.rotation[x]': 0.06 * j, 'pelvis.rotation[z]': 0.05 * j,
      'torso.rotation[x]': -0.2 * j, 'torso.rotation[z]': 0.12 * j,
      'head.rotation[y]': 0.6 * j,
      ...arms(REST_UP - 0.25 * j),
      ...spin(0),
    };
  });
  // the left suspension gives way, the hull slumps over and the mast droops
  const death = sampled('Death', 1.8, 18, (p) => {
    const k = 1 - (1 - Math.min(1, p / 0.6)) ** 2;
    return {
      'pelvis.position[y]': Y - 0.08 * k, 'pelvis.rotation[z]': 0.22 * k, 'pelvis.rotation[x]': 0.06 * k,
      'rockerL.rotation[x]': 0.35 * k, 'bogieL.rotation[x]': -0.4 * k,
      'torso.rotation[x]': 0.35 * k, 'torso.rotation[z]': 0.15 * k, 'torso.rotation[y]': 0.3 * k,
      'mast.rotation[z]': -0.8 * k, 'head.rotation[x]': 0.5 * k,
      'launcher.rotation[x]': 0.5 * k,
      ...arms(REST_UP + 0.6 * k, REST_EL + 1.1 * k),
      ...spin(0),
    };
  });
  // knocked down: no legs to fall on, so the upper body ducks down into the chassis and the mast folds flat
  const down = sampled('Down', 1.0, 4, () => ({
    'pelvis.position[y]': Y, 'pelvis.rotation[x]': 0.04,
    'rockerL.position[y]': -0.01 + 0.075, 'rockerR.position[y]': -0.01 + 0.075, // wheels ride up: the chassis sits down between them
    'torso.position[y]': 0.09 - 0.05, 'torso.rotation[x]': 0.22, 'torso.rotation[y]': 0,
    'mast.rotation[z]': -1.1, 'head.rotation[x]': 0.4, 'head.rotation[y]': 0,
    'launcher.rotation[x]': 0.3,
    ...arms(REST_UP + 0.3, REST_EL + 0.9), ...spin(0),
  }));
  return [idle, walk, run, shoot, kick, punch, jump, hit, death, down];
}
