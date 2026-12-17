// Warning labels and markings stuck onto mech armour: reactor (nuclear) symbols, hazard stripes,
// warning / danger / caution plates. Textures are drawn on canvases (original art), a little worn.
// Each label is found by casting a ray at the model from one side, then glued to the part it hit
// (the bone for skinned models, the joint group for built ones) so it moves with the animation.
import * as THREE from 'three';

const TEX = {};
const BLACK = '#15130f', YEL = '#f2c218', RED = '#c8201a', WHITE = '#efeae0';

function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }

function grime(g, w, h, seed) {
  let s = seed * 9301 + 49297;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  g.globalCompositeOperation = 'source-atop';
  for (let i = 0; i < 70; i++) { g.fillStyle = `rgba(40,30,20,${0.05 + rnd() * 0.18})`; g.beginPath(); g.arc(rnd() * w, rnd() * h, 1 + rnd() * w * 0.05, 0, 7); g.fill(); }
  const gr = g.createLinearGradient(0, h * 0.55, 0, h); gr.addColorStop(0, 'rgba(60,40,25,0)'); gr.addColorStop(1, 'rgba(60,40,25,0.35)'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
  g.globalCompositeOperation = 'destination-out';           // chipped paint
  for (let i = 0; i < 26; i++) { g.fillStyle = `rgba(0,0,0,${0.4 + rnd() * 0.6})`; g.beginPath(); g.arc(rnd() < 0.5 ? rnd() * w : (rnd() < 0.5 ? 0 : w), rnd() * h, 1 + rnd() * 4, 0, 7); g.fill(); }
  g.globalCompositeOperation = 'source-over';
}

function trefoil(g, cx, cy, r, col) {
  g.fillStyle = col;
  g.beginPath(); g.arc(cx, cy, r * 0.18, 0, 7); g.fill();
  for (let i = 0; i < 3; i++) {
    const a = -Math.PI / 2 + i * (2 * Math.PI / 3);
    g.beginPath(); g.arc(cx, cy, r, a - Math.PI / 6, a + Math.PI / 6); g.arc(cx, cy, r * 0.3, a + Math.PI / 6, a - Math.PI / 6, true); g.closePath(); g.fill();
  }
}

function triangle(g, w, h, inner) {
  g.fillStyle = BLACK; g.beginPath(); g.moveTo(w / 2, h * 0.04); g.lineTo(w * 0.97, h * 0.93); g.lineTo(w * 0.03, h * 0.93); g.closePath(); g.fill();
  g.fillStyle = YEL; g.beginPath(); g.moveTo(w / 2, h * 0.17); g.lineTo(w * 0.86, h * 0.86); g.lineTo(w * 0.14, h * 0.86); g.closePath(); g.fill();
  inner(g);
}

function text(g, s, x, y, size, col, weight = 900, maxW = 228) {
  g.fillStyle = col; g.textAlign = 'center'; g.textBaseline = 'middle';
  do { g.font = `${weight} ${size}px Arial Black, Arial, sans-serif`; } while (g.measureText(s).width > maxW && --size > 8); // shrink to fit the plate
  g.fillText(s, x, y);
}

function plate(header, headCol, headText, body, bodyCol = WHITE) {
  const [c, g] = canvas(256, 160);
  g.fillStyle = BLACK; g.fillRect(0, 0, 256, 160);
  g.fillStyle = bodyCol; g.fillRect(6, 6, 244, 148);
  g.fillStyle = headCol; g.fillRect(6, 6, 244, 62);
  text(g, header, 128, 39, 44, headText);
  body.forEach((l, i) => text(g, l, 128, 92 + i * 36 - (body.length - 1) * 4, body.length > 1 ? 26 : 32, BLACK, 800));
  return c;
}

const DRAW = {
  nuke() { // reactor: black trefoil on a yellow disc with a black ring
    const [c, g] = canvas(256, 256);
    g.fillStyle = BLACK; g.beginPath(); g.arc(128, 128, 124, 0, 7); g.fill();
    g.fillStyle = YEL; g.beginPath(); g.arc(128, 128, 112, 0, 7); g.fill();
    trefoil(g, 128, 128, 92, BLACK);
    return c;
  },
  nukeSq() { // reactor access plate: trefoil over REACTOR
    const [c, g] = canvas(256, 256);
    g.fillStyle = BLACK; g.fillRect(0, 0, 256, 256); g.fillStyle = YEL; g.fillRect(8, 8, 240, 240);
    trefoil(g, 128, 104, 78, BLACK); text(g, 'REACTOR', 128, 214, 40, BLACK);
    return c;
  },
  hazard() { // yellow / black chevron stripes
    const [c, g] = canvas(256, 64);
    g.fillStyle = YEL; g.fillRect(0, 0, 256, 64); g.fillStyle = BLACK;
    for (let x = -64; x < 300; x += 48) { g.beginPath(); g.moveTo(x, 64); g.lineTo(x + 24, 64); g.lineTo(x + 88, 0); g.lineTo(x + 64, 0); g.closePath(); g.fill(); }
    return c;
  },
  warning() { const [c, g] = canvas(256, 224); triangle(g, 256, 224, () => { g.fillStyle = BLACK; g.fillRect(117, 72, 22, 82); g.beginPath(); g.arc(128, 176, 13, 0, 7); g.fill(); }); return c; },
  volt() {
    const [c, g] = canvas(256, 224);
    triangle(g, 256, 224, () => { g.fillStyle = BLACK; g.beginPath(); g.moveTo(140, 62); g.lineTo(98, 140); g.lineTo(128, 140); g.lineTo(110, 196); g.lineTo(162, 112); g.lineTo(132, 112); g.lineTo(150, 62); g.closePath(); g.fill(); });
    return c;
  },
  danger() { return plate('DANGER', RED, WHITE, ['HIGH VOLTAGE']); },
  dangerAmmo() { return plate('DANGER', RED, WHITE, ['LIVE AMMUNITION']); },
  warnPlate() { return plate('WARNING', YEL, BLACK, ['HOT EXHAUST', 'KEEP CLEAR']); },
  caution() { return plate('CAUTION', YEL, BLACK, ['MOVING PARTS']); },
  nostep() { // stencilled on armour, no plate
    const [c, g] = canvas(256, 80);
    g.strokeStyle = WHITE; g.lineWidth = 6; g.strokeRect(5, 5, 246, 70);
    text(g, 'NO STEP', 128, 42, 44, WHITE);
    return c;
  },
  m55() { // the Mastiff's designation, stencilled on its flank
    const [c, g] = canvas(256, 80);
    text(g, 'M-55', 128, 42, 58, '#2a2620');
    return c;
  },
};
const ASPECT = { nuke: 1, nukeSq: 1, hazard: 4, warning: 256 / 224, volt: 256 / 224, danger: 1.6, dangerAmmo: 1.6, warnPlate: 1.6, caution: 1.6, nostep: 3.2, m55: 3.2 };

function material(sym) {
  if (!TEX[sym]) {
    const c = DRAW[sym](); grime(c.getContext('2d'), c.width, c.height, sym.length * 7 + c.width);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    const m = new THREE.MeshStandardMaterial({ map: t, transparent: true, alphaTest: 0.35, roughness: 0.8, metalness: 0.15, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: THREE.DoubleSide });
    m.userData.fx = true; m.userData.clean = true; m.userData.label = true;
    TEX[sym] = m;
  }
  return TEX[sym];
}

// Where each mech wears its labels: [symbol, side, height 0-1, across -0.5..0.5, size (fraction of mech height), roll degrees]
// side: front | back | left | right | top  (front = the way the mech faces, +z)
const D = 'default';
export const MECH_LABELS = {
  [D]: [['nuke', 'back', 0.62, 0, 0.11], ['warning', 'front', 0.6, 0.2, 0.07], ['danger', 'left', 0.6, 0, 0.08]],
  // light
  skitter: [['nuke', 'back', 0.64, 0, 0.12], ['volt', 'front', 0.6, 0.12, 0.08], ['hazard', 'front', 0.3, 0.2, 0.12], ['hazard', 'front', 0.3, -0.2, 0.12], ['danger', 'left', 0.66, 0, 0.1]],
  drifter: [['nukeSq', 'back', 0.55, 0.1, 0.13], ['warning', 'front', 0.58, -0.22, 0.08], ['hazard', 'front', 0.3, 0, 0.3], ['dangerAmmo', 'right', 0.55, 0, 0.12], ['nostep', 'top', 0.1, 0.1, 0.14]],
  needle: [['nuke', 'back', 0.66, 0, 0.11], ['warning', 'front', 0.6, -0.17, 0.06], ['dangerAmmo', 'left', 0.7, 0, 0.1], ['caution', 'right', 0.7, 0, 0.09], ['volt', 'back', 0.8, 0.22, 0.06]], // Grinder
  breacher: [['nukeSq', 'back', 0.5, 0, 0.09], ['dangerAmmo', 'right', 0.5, 0.05, 0.1], ['caution', 'left', 0.5, -0.12, 0.1], ['nostep', 'top', 0.1, 0.22, 0.1], ['warning', 'front', 0.42, 0, 0.05]],
  vesper: [['nuke', 'back', 0.63, 0, 0.11], ['volt', 'front', 0.62, -0.1, 0.07], ['hazard', 'front', 0.3, 0.17, 0.1], ['caution', 'back', 0.77, 0, 0.08]],
  glint: [['nuke', 'back', 0.6, 0, 0.12], ['warning', 'front', 0.6, 0.18, 0.08], ['dangerAmmo', 'left', 0.62, 0, 0.11], ['hazard', 'front', 0.2, 0.17, 0.12], ['warnPlate', 'back', 0.75, 0.2, 0.1]],
  // medium
  halberd: [['nuke', 'back', 0.62, 0, 0.1], ['dangerAmmo', 'right', 0.74, 0, 0.1], ['warning', 'front', 0.64, -0.28, 0.05], ['caution', 'left', 0.8, 0.1, 0.08]], // Cloudburst
  bounder: [['nuke', 'back', 0.6, 0, 0.13], ['warning', 'front', 0.62, 0.15, 0.08], ['hazard', 'front', 0.3, 0.17, 0.13], ['hazard', 'front', 0.3, -0.17, 0.13], ['danger', 'left', 0.62, 0, 0.11]],
  mantis: [['m55', 'left', 0.7, 0.05, 0.13], ['nukeSq', 'back', 0.66, 0, 0.11], ['dangerAmmo', 'right', 0.73, 0, 0.1], ['warning', 'front', 0.44, 0, 0.055], ['volt', 'back', 0.56, 0.28, 0.06], ['hazard', 'front', 0.24, 0.17, 0.09]], // Mastiff
  arbiter: [['nuke', 'back', 0.72, 0.22, 0.1], ['warning', 'front', 0.62, 0.12, 0.08], ['dangerAmmo', 'left', 0.7, 0.1, 0.12], ['dangerAmmo', 'right', 0.7, 0.1, 0.12], ['hazard', 'front', 0.3, 0.15, 0.12]],
  // heavy
  bastion: [['nuke', 'back', 0.6, 0, 0.14], ['warning', 'front', 0.62, 0.1, 0.08], ['hazard', 'front', 0.3, 0.17, 0.12], ['danger', 'left', 0.62, 0, 0.11], ['volt', 'right', 0.62, 0, 0.08]],
  warden: [['nukeSq', 'back', 0.55, 0, 0.14], ['danger', 'left', 0.58, 0, 0.14], ['dangerAmmo', 'right', 0.58, 0, 0.14], ['warning', 'front', 0.5, 0.25, 0.09]],
  ridgeback: [['nuke', 'back', 0.66, 0, 0.1], ['dangerAmmo', 'left', 0.86, 0, 0.08], ['dangerAmmo', 'right', 0.86, 0, 0.08], ['warning', 'front', 0.74, 0.24, 0.05], ['caution', 'left', 0.7, 0.05, 0.06]],
  ravager: [['nuke', 'back', 0.6, 0, 0.14], ['volt', 'front', 0.52, -0.12, 0.08], ['dangerAmmo', 'left', 0.62, 0, 0.12], ['hazard', 'front', 0.75, 0.1, 0.16], ['warnPlate', 'right', 0.62, 0, 0.12]],
  monolith: [['dangerAmmo', 'left', 0.88, 0.3, 0.08], ['caution', 'right', 0.88, -0.3, 0.075], ['nuke', 'back', 0.55, 0, 0.07], ['warning', 'front', 0.6, 0.0, 0.06], ['danger', 'left', 0.5, 0.03, 0.045]], // Telson: cannon housing, tail, turret box
  // assault
  rampart: [['nukeSq', 'back', 0.5, 0, 0.15], ['dangerAmmo', 'left', 0.55, 0.1, 0.15], ['dangerAmmo', 'right', 0.55, 0.1, 0.15], ['warning', 'front', 0.45, 0.3, 0.1], ['hazard', 'front', 0.18, 0, 0.4], ['nostep', 'top', -0.1, 0, 0.18]],
  sentry: [['warning', 'front', 0.3, 0, 0.12], ['caution', 'back', 0.3, 0, 0.12], ['hazard', 'left', 0.3, 0, 0.14]], // turrets: on the base and housing
  spire: [['dangerAmmo', 'left', 0.93, 0, 0.07], ['warning', 'front', 0.45, 0, 0.1], ['nukeSq', 'back', 0.5, 0, 0.12]],
  citadel: [['dangerAmmo', 'front', 0.45, 0.25, 0.14], ['warning', 'left', 0.35, 0, 0.16], ['caution', 'back', 0.35, 0, 0.16], ['nostep', 'top', 0, 0.2, 0.16]],
  juggernaut: [['nuke', 'back', 0.88, -0.13, 0.06], ['dangerAmmo', 'front', 0.66, 0.1, 0.06], ['warning', 'left', 0.8, 0.09, 0.055], ['caution', 'right', 0.79, 0.09, 0.055], ['hazard', 'front', 0.52, -0.07, 0.07]], // Thresher: chest, waist, lower back, shoulder shields
  hammerfall: [['nukeSq', 'back', 0.75, 0, 0.13], ['warning', 'front', 0.66, -0.2, 0.08], ['volt', 'front', 0.66, 0.2, 0.08], ['hazard', 'front', 0.25, 0.17, 0.13], ['dangerAmmo', 'left', 0.62, 0, 0.12], ['warnPlate', 'right', 0.72, -0.18, 0.11]],
};

const _v = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();
function vertexWorld(mesh, i, out) {
  mesh.getVertexPosition(i, out); // skinned meshes apply their bones here
  return out.applyMatrix4(mesh.matrixWorld);
}

// A skinned mesh posed once into a plain mesh in world space: ray tests against it are cheap
// (testing the skinned mesh itself re-skins every triangle for every ray, which took ~0.5 s a mech)
function bakedProxy(sm) {
  const pos = sm.geometry.attributes.position, arr = new Float32Array(pos.count * 3), v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) { sm.getVertexPosition(i, v).applyMatrix4(sm.matrixWorld); arr[i * 3] = v.x; arr[i * 3 + 1] = v.y; arr[i * 3 + 2] = v.z; }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(arr, 3));
  if (sm.geometry.index) g.setIndex(sm.geometry.index);
  for (const gr of sm.geometry.groups) g.addGroup(gr.start, gr.count, gr.materialIndex);
  g.computeBoundingSphere(); g.computeBoundingBox();
  const p = new THREE.Mesh(g, sm.material); p.userData.src = sm; p.updateMatrixWorld(true);
  return p;
}
const pathTo = (root, node) => { const p = []; while (node && node !== root) { p.unshift(node.parent.children.indexOf(node)); node = node.parent; } return p; };
const follow = (root, path) => path.reduce((n, i) => n?.children[i], root);
const PLACED = {}; // chassis -> placements worked out once, reused for every later copy of that mech

function makeLabel(sym, w, ht) {
  const q = new THREE.Mesh(new THREE.PlaneGeometry(w, ht), material(sym).clone()); // own copy: wrecks darken their materials
  q.userData.isLabel = true; q.castShadow = false; q.receiveShadow = true; q.renderOrder = 3; q.frustumCulled = false;
  return q;
}

// Stick labels onto a freshly cloned model (call before it is added to a scene / animated).
export function addLabels(model, chassis) {
  const specs = MECH_LABELS[chassis] || MECH_LABELS[D];
  if (!specs?.length) return;
  const known = PLACED[chassis];
  if (known) { // same mech again: rebuild the stickers on the same parts, same local spots
    for (const k of known) {
      const parent = follow(model, k.path);
      if (!parent) continue;
      const q = makeLabel(k.sym, k.w, k.ht); q.position.copy(k.pos); q.quaternion.copy(k.quat); q.scale.copy(k.scale);
      parent.add(q);
    }
    return;
  }
  const placed = (PLACED[chassis] = []);
  model.updateMatrixWorld(true);
  const meshes = [];
  model.traverse((o) => {
    if (!o.isMesh || o.userData.isLabel) return;
    if ([].concat(o.material).every((m) => m.userData?.fx || m.userData?.glow)) return;
    if (o.isSkinnedMesh) { o.skeleton.update(); meshes.push(bakedProxy(o)); } else meshes.push(o);
  });
  const box = new THREE.Box3().setFromObject(model, true), size = box.getSize(new THREE.Vector3()), mid = box.getCenter(new THREE.Vector3());
  const H = size.y, rc = new THREE.Raycaster();
  const AX = { front: [0, 0, 1], back: [0, 0, -1], left: [1, 0, 0], right: [-1, 0, 0], top: [0, 1, 0] };
  for (const [sym, side, h, lat, sz, roll = 0] of specs) {
    const out = new THREE.Vector3(...AX[side]);
    const o = new THREE.Vector3();
    if (side === 'top') o.set(mid.x + lat * size.x, box.max.y + 1, mid.z + h * size.z);
    else {
      o.y = box.min.y + h * size.y;
      if (side === 'front' || side === 'back') o.set(mid.x + lat * size.x * (side === 'back' ? -1 : 1), o.y, side === 'front' ? box.max.z + 1 : box.min.z - 1);
      else o.set(side === 'left' ? box.max.x + 1 : box.min.x - 1, o.y, mid.z - lat * size.z * (side === 'left' ? 1 : -1)); // the mech's own left is +x
    }
    rc.set(o, out.clone().negate()); rc.far = 10;
    const hit = rc.intersectObjects(meshes, false).find((h) => { // skip glowing / effect surfaces (visors, flames)
      const mt = [].concat(h.object.material)[Array.isArray(h.object.material) ? h.face?.materialIndex ?? 0 : 0];
      return h.face && !(mt?.userData?.fx || mt?.userData?.glow || mt?.userData?.label);
    });
    if (!hit || !hit.face) continue;
    const m = hit.object, src = m.userData.src || m;
    const n = new THREE.Vector3().subVectors(vertexWorld(m, hit.face.b, _b), vertexWorld(m, hit.face.a, _a)).cross(_c.subVectors(vertexWorld(m, hit.face.c, _c), _a)).normalize();
    if (n.dot(out) < 0) n.negate();
    if (!(n.lengthSq() > 0.5) || n.dot(out) < 0.35) n.lerp(out, 0.6).normalize(); // keep it facing outwards on odd faces
    // orient: face along the normal, keep "up" pointing up (or forward on top surfaces)
    const up = Math.abs(n.y) > 0.8 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0);
    let xA = new THREE.Vector3().crossVectors(up, n).normalize(), yA = new THREE.Vector3().crossVectors(n, xA);
    if (roll) { const r = THREE.MathUtils.degToRad(roll), x0 = xA.clone(); xA = x0.clone().multiplyScalar(Math.cos(r)).addScaledVector(yA, Math.sin(r)); yA = yA.clone().multiplyScalar(Math.cos(r)).addScaledVector(x0, -Math.sin(r)); }
    // fit: every corner and edge midpoint must land on armour just under the sticker. A point that
    // misses, or drops away, means it would hang over an edge. Try nudging it around the aim point
    // to find a flat panel, then smaller sizes; if nothing fits, leave that label off.
    const probe = (p) => { rc.set(p.clone().addScaledVector(n, 0.1 * H), n.clone().negate()); rc.far = 0.2 * H; return rc.intersectObjects(meshes, false)[0]; };
    const fit = (ctr, w, ht) => {
      let lift = 0.004 * H;
      for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, -1], [0, 1], [-1, 0], [1, 0]]) {
        const ch = probe(ctr.clone().addScaledVector(xA, sx * w * 0.5).addScaledVector(yA, sy * ht * 0.5));
        if (!ch) return null;                                   // off the edge into thin air
        const above = 0.1 * H - ch.distance;                    // armour height relative to the sticker plane
        if (above < -0.02 * H) return null;                     // surface falls away: overhang
        lift = Math.max(lift, above + 0.004 * H);
      }
      return lift > 0.035 * H ? null : lift;                    // too lumpy: it would float
    };
    let w0 = sz * H, h0 = w0 / (ASPECT[sym] || 1), best = null;
    const nudges = [[0, 0]];
    for (const r of [0.035, 0.07]) for (let k = 0; k < 8; k++) nudges.push([Math.cos(k * Math.PI / 4) * r * H, Math.sin(k * Math.PI / 4) * r * H]);
    for (const f of [1, 0.85, 0.7]) {
      for (const [dx, dy] of nudges) {
        const aim = hit.point.clone().addScaledVector(xA, dx).addScaledVector(yA, dy);
        const ch = probe(aim);
        if (!ch || Math.abs(0.1 * H - ch.distance) > 0.02 * H) continue;
        const ctr = ch.point.clone();
        const lift = fit(ctr, w0 * f, h0 * f);
        if (lift !== null) { best = { ctr, lift, w: w0 * f, ht: h0 * f }; break; }
      }
      if (best) break;
    }
    if (!best) continue;
    const { w, ht, lift } = best;
    const q = makeLabel(sym, w, ht);
    q.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(xA, yA, n));
    q.position.copy(best.ctr).addScaledVector(n, lift);
    // parent to whatever carries that surface: the bone with the most weight, or the mesh's own node
    let parent = src;
    if (src.isSkinnedMesh) {
      const si = src.geometry.attributes.skinIndex, sw = src.geometry.attributes.skinWeight;
      let best = -1, bw = -1;
      for (let k = 0; k < 4; k++) { const wgt = sw.getComponent(hit.face.a, k); if (wgt > bw) { bw = wgt; best = si.getComponent(hit.face.a, k); } }
      parent = src.skeleton.bones[best] || src;
    }
    parent.attach(q); // q's transform is in world space; attach converts it into the part's own space
    placed.push({ sym, w, ht, path: pathTo(model, parent), pos: q.position.clone(), quat: q.quaternion.clone(), scale: q.scale.clone() });
  }
  for (const p of meshes) if (p.userData.src) p.geometry.dispose();
}

// Work out every mech's label spots in the background (one mech per idle moment), so the first
// battle or dossier doesn't pause for it. make(id) returns a fresh copy of that mech, or null.
export function warmLabels(ids, make) {
  const queue = ids.filter((id) => !PLACED[id]);
  const idle = window.requestIdleCallback || ((f) => setTimeout(f, 60));
  const next = () => {
    const id = queue.shift();
    if (!id) return;
    if (!PLACED[id]) { try { const m = make(id); if (m) addLabels(m, id); } catch (e) { console.warn('labels', id, e); } }
    idle(next, { timeout: 500 });
  };
  idle(next, { timeout: 1500 });
}
