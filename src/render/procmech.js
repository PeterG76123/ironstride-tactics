// Procedural low-poly mech meshes (fallback when no model asset is available). From IRONSTRIDE.
import * as THREE from 'three';
import { MECHS as CHASSIS } from '../data/mechs.js';

const matCache = new Map();
export function mat(color, opts = {}) {
  const key = color + JSON.stringify(opts);
  if (matCache.has(key)) return matCache.get(key);
  const m = opts.basic ? new THREE.MeshBasicMaterial({ color, ...opts.extra }) : new THREE.MeshLambertMaterial({ color, flatShading: true, emissive: opts.emissive || 0x000000 });
  matCache.set(key, m);
  return m;
}
const DARK = 0x2c2c2e, JOINT = 0x3e3e40, GLASS = 0x8fe8ff;

function box(w, h, d, m, x = 0, y = 0, z = 0) {
  const me = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  me.position.set(x, y, z); me.castShadow = true;
  return me;
}
function cyl(rt, rb, h, seg, m, x = 0, y = 0, z = 0) {
  const me = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m);
  me.position.set(x, y, z); me.castShadow = true;
  return me;
}
// tapered box: front narrower (wedge)
function wedge(w, h, d, taper, m) {
  const g = new THREE.BoxGeometry(w, h, d);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    if (p.getZ(i) < 0) { p.setX(i, p.getX(i) * taper); p.setY(i, p.getY(i) * (0.6 + taper * 0.4)); }
  }
  g.computeVertexNormals();
  const me = new THREE.Mesh(g, m); me.castShadow = true;
  return me;
}

export function mechScale(tons, bulk = 1) { return (0.78 + tons / 165) * (0.9 + bulk * 0.1); }

// Build a mech model. colors: {primary, secondary, accent}
export function buildMech(chassisId, colors) {
  const ch = CHASSIS[chassisId];
  const M = ch.model;
  const s = mechScale(ch.tons, M.bulk);
  const bulk = M.bulk;
  const P = mat(colors.primary), S = mat(colors.secondary), D = mat(DARK), J = mat(JOINT), A = mat(colors.accent);
  const G = mat(GLASS, { emissive: 0x206070 });
  const root = new THREE.Group();
  const scaled = new THREE.Group(); scaled.scale.setScalar(s); root.add(scaled);
  const parts = { HD: [], CT: [], LT: [], RT: [], LA: [], RA: [], LL: [], RL: [] };
  const hipY = M.legs === 'bird' ? 5.4 : 5.0;
  const pelvis = new THREE.Group(); pelvis.position.y = hipY; scaled.add(pelvis);
  const hipBox = box(2.2 * bulk, 1.0, 1.6, J); pelvis.add(hipBox); parts.CT.push(hipBox);

  // legs
  const legs = {};
  for (const side of ['L', 'R']) {
    const sx = side === 'L' ? -1 : 1;
    const loc = side + 'L';
    const hip = new THREE.Group(); hip.position.set(sx * 1.35 * bulk, 0, 0); pelvis.add(hip);
    const lw = 0.95 * bulk;
    let thigh, knee, shin, ankle, foot;
    if (M.legs === 'bird') {
      thigh = box(lw, 2.9, lw * 1.2, S, 0, -1.45, 0); hip.add(thigh);
      knee = new THREE.Group(); knee.position.y = -2.9; hip.add(knee);
      shin = box(lw * 0.85, 3.0, lw, P, 0, -1.5, 0); knee.add(shin);
      ankle = new THREE.Group(); ankle.position.y = -3.0; knee.add(ankle);
      const meta = box(lw * 0.6, 1.4, lw * 0.6, J, 0, -0.7, 0); ankle.add(meta);
      foot = box(lw * 1.3, 0.4, 2.0, D, 0, -1.35, -0.3); ankle.add(foot);
      parts[loc].push(thigh, shin, meta, foot);
      hip.userData.bird = true;
    } else {
      thigh = box(lw * 1.1, 2.6, lw * 1.25, S, 0, -1.3, 0); hip.add(thigh);
      knee = new THREE.Group(); knee.position.y = -2.6; hip.add(knee);
      const kc = box(lw * 1.0, 0.7, lw * 1.2, J, 0, 0, -0.1); knee.add(kc);
      shin = box(lw * 1.0, 2.3, lw * 1.15, P, 0, -1.2, 0); knee.add(shin);
      ankle = new THREE.Group(); ankle.position.y = -2.4; knee.add(ankle);
      foot = box(lw * 1.4, 0.45, 2.1 * bulk, D, 0, 0, -0.25); ankle.add(foot);
      parts[loc].push(thigh, kc, shin, foot);
    }
    legs[side] = { hip, knee, ankle };
  }

  // torso (twist node)
  const torso = new THREE.Group(); torso.position.y = hipY + 0.4; scaled.add(torso);
  const upper = new THREE.Group(); torso.add(upper); // pitch for arms only
  const tw = 2.4 * bulk, th = M.torso === 'tall' ? 4.0 : 3.1, td = 2.8 * bulk;
  let ct;
  if (M.torso === 'wedge') { ct = wedge(tw, th, td + 0.6, 0.55, P); ct.position.set(0, th / 2 + 0.2, -0.2); }
  else if (M.torso === 'round') { ct = cyl(tw * 0.62, tw * 0.5, th, 7, P, 0, th / 2 + 0.2, 0); ct.rotation.y = Math.PI / 7; }
  else ct = box(tw, th, td, P, 0, th / 2 + 0.2, 0);
  torso.add(ct); parts.CT.push(ct);
  // side torsos
  const sideW = 1.5 * bulk, sideH = th * 0.85;
  const sideT = {};
  for (const side of ['L', 'R']) {
    const sx = side === 'L' ? -1 : 1;
    const st = box(sideW, sideH, td * 0.9, side === 'L' ? P : P, sx * (tw / 2 + sideW / 2 - 0.1), sideH / 2 + 0.3, 0.1);
    torso.add(st); parts[side + 'T'].push(st);
    const vent = box(sideW * 0.8, sideH * 0.3, 0.3, D, st.position.x, sideH * 0.35, td * 0.45 + 0.2);
    torso.add(vent); parts[side + 'T'].push(vent);
    sideT[side] = st;
  }
  // head / cockpit
  const headY = th + 0.2;
  const head = new THREE.Group(); torso.add(head);
  let cockpitPos;
  if (M.head === 'front') {
    const hb = wedge(1.6 * bulk, 1.2, 2.0, 0.6, S); hb.position.set(0, headY - 0.6, -td / 2 - 0.6); head.add(hb);
    const gl = box(1.0 * bulk, 0.35, 0.2, G, 0, headY - 0.45, -td / 2 - 1.55); head.add(gl);
    parts.HD.push(hb, gl);
    cockpitPos = new THREE.Vector3(0, headY - 0.3, -td / 2 - 1.2);
  } else if (M.head === 'flush') {
    const gl = box(1.4 * bulk, 0.45, 0.25, G, 0, headY - 0.7, -td / 2 - 0.05); head.add(gl);
    const brow = box(1.8 * bulk, 0.5, 1.0, S, 0, headY - 0.2, -td / 2 + 0.3); head.add(brow);
    parts.HD.push(gl, brow);
    cockpitPos = new THREE.Vector3(0, headY - 0.6, -td / 2 + 0.2);
  } else {
    const hb = box(1.4 * bulk, 1.1, 1.5, S, 0, headY + 0.5, -0.2); head.add(hb);
    const gl = box(1.0 * bulk, 0.35, 0.2, G, 0, headY + 0.55, -0.98); head.add(gl);
    parts.HD.push(hb, gl);
    cockpitPos = new THREE.Vector3(0, headY + 0.6, -0.7);
  }
  const cockpit = new THREE.Object3D(); cockpit.position.copy(cockpitPos); torso.add(cockpit);

  const muzzles = {};
  const mz = (name, parent, x, y, z) => { const o = new THREE.Object3D(); o.position.set(x, y, z); parent.add(o); muzzles[name] = o; };
  mz('CT', torso, 0, th * 0.45, -td / 2 - 0.4);
  mz('HD', head, 0, headY + 0.2, -td / 2 - 0.2);

  // arms
  const arms = {};
  for (const side of ['L', 'R']) {
    const sx = side === 'L' ? -1 : 1;
    const type = side === 'L' ? M.armL : M.armR;
    const st = sideT[side];
    mz(side + 'T', torso, st.position.x, sideH * 0.6, -td * 0.45 - 0.2);
    if (type === 'none') continue;
    const shoulder = new THREE.Group();
    shoulder.position.set(sx * (tw / 2 + sideW + 0.35 * bulk), sideH * 0.75, 0);
    upper.add(shoulder);
    const loc = side + 'A';
    const sh = box(0.9 * bulk, 1.1, 1.3, S, 0, 0, 0); shoulder.add(sh); parts[loc].push(sh);
    if (type === 'gun') {
      const ua = box(0.9 * bulk, 2.0, 1.0, P, 0, -1.0, 0); shoulder.add(ua);
      const gun = box(0.8 * bulk, 0.8, 3.2, S, 0, -2.0, -1.2); shoulder.add(gun);
      const bar = cyl(0.18, 0.18, 1.6, 6, D, 0, -2.0, -3.3); bar.rotation.x = Math.PI / 2; shoulder.add(bar);
      parts[loc].push(ua, gun, bar);
      mz(loc, shoulder, 0, -2.0, -4.2);
    } else if (type === 'pod') {
      const pod = box(1.1 * bulk, 1.4, 2.6, P, 0, -0.9, -0.6); shoulder.add(pod);
      const face = box(0.9 * bulk, 1.0, 0.1, D, 0, -0.9, -1.95); shoulder.add(face);
      parts[loc].push(pod, face);
      mz(loc, shoulder, 0, -0.9, -2.1);
    } else {
      const ua = box(0.9 * bulk, 2.0, 1.0, P, 0, -1.0, 0); shoulder.add(ua);
      const elbow = new THREE.Group(); elbow.position.y = -2.0; shoulder.add(elbow);
      const fa = box(0.85 * bulk, 0.9, 2.2, S, 0, -0.2, -0.9); elbow.add(fa);
      const hand = box(0.7 * bulk, 0.8, 0.7, J, 0, -0.2, -2.25); elbow.add(hand);
      parts[loc].push(ua, fa, hand);
      mz(loc, elbow, 0, -0.1, -2.5);
    }
    arms[side] = shoulder;
  }
  // shoulder missile racks
  const rack = (side) => {
    const sx = side === 'L' ? -1 : 1;
    const st = sideT[side];
    const r = box(sideW * 0.95, 1.1, 2.0, A, st.position.x, sideH + 0.85, 0.1);
    const f = box(sideW * 0.8, 0.8, 0.1, D, st.position.x, sideH + 0.85, -0.95);
    torso.add(r); torso.add(f); parts[side + 'T'].push(r, f);
    muzzles[side + 'T'].position.set(st.position.x, sideH + 0.85, -1.1);
    void sx;
  };
  if (M.shoulders === 'missile') { rack('L'); rack('R'); }
  else if (M.shoulders === 'L' || M.shoulders === 'R') rack(M.shoulders);
  // antenna / details
  const ant = cyl(0.04, 0.04, 2.0, 3, D, -tw / 2 + 0.3, th + 1.0, td / 2 - 0.3); torso.add(ant); parts.CT.push(ant);
  const back = box(tw * 0.8, th * 0.6, 0.5, S, 0, th * 0.5, td / 2 + 0.2); torso.add(back); parts.CT.push(back);

  const height = (hipY + 0.4 + th + 1.2) * s;
  const width = (tw + sideW * 2 + (arms.L || arms.R ? 2.0 * bulk : 0)) * s;
  const model = {
    root, scaled, pelvis, torso, upper, legs, arms, parts, muzzles, cockpit, scale: s,
    dims: { height, width, depth: (td + 1.5) * s, hipY: hipY * s, torsoW: (tw + sideW * 2) * s, bird: M.legs === 'bird' },
    animate(phase, amt, dt) {
      const b = M.legs === 'bird';
      for (const side of ['L', 'R']) {
        const ph = phase + (side === 'L' ? 0 : Math.PI);
        const L = legs[side];
        const sw = Math.sin(ph) * 0.45 * amt;
        const lift = Math.max(0, Math.sin(ph + 1.4)) * amt;
        if (b) {
          L.hip.rotation.x = 0.55 + sw;
          L.knee.rotation.x = -1.25 - lift * 0.5;
          L.ankle.rotation.x = 0.7 + lift * 0.4 - sw * 0.5;
        } else {
          L.hip.rotation.x = sw;
          L.knee.rotation.x = -lift * 0.9;
          L.ankle.rotation.x = -sw * 0.6 + lift * 0.5;
        }
      }
      const bob = Math.abs(Math.cos(phase)) * 0.25 * amt;
      pelvis.position.y = hipY - bob - (b ? 0.45 : 0.05);
      torso.position.y = hipY + 0.4 - bob - (b ? 0.45 : 0.05);
      void dt;
    },
  };
  model.animate(0, 0, 0);
  return model;
}

