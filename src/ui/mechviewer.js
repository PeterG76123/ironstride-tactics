// A live 3D view of a mech's real model, playing its idle animation. One shared
// renderer moves between the dossier's small turning view and a full-screen
// view where the player can turn and zoom it (auto-rotating until touched).
import * as THREE from 'three';
import { applyWeather } from '../render/weather.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { MECHS } from '../data/mechs.js';
import { assets, cloneModel } from '../render/assets.js';
import { MECH_BODIES, ANIMATED, weatherOf } from '../manifest.js';
import { play } from '../audio.js';
import { esc } from './hud.js';
import { addLabels } from '../render/labels.js';

let R = null; // shared renderer, scene, camera, controls
let cur = null; // { id, model, mixer, slot, full, centre, size }
let raf = 0, last = 0;

function setup() {
  if (R) return R;
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.setClearColor(0x000000, 0);
  renderer.domElement.className = 'mv-canvas';
  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.5;
  scene.add(new THREE.HemisphereLight(0xffe6c4, 0x2a2018, 1.0));
  const sun = new THREE.DirectionalLight(0xffe2b8, 2.4); sun.position.set(2.5, 4, 3); scene.add(sun);
  const back = new THREE.DirectionalLight(0x9cc4ff, 1.6); back.position.set(-3, 2, -3); scene.add(back);
  // a riveted steel deck plate to stand on
  const deck = new THREE.Group();
  const steel = new THREE.MeshStandardMaterial({ color: 0x4d545c, metalness: 0.6, roughness: 0.6 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x23272d, metalness: 0.5, roughness: 0.7 });
  const top = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.66, 0.05, 6), steel); top.position.y = -0.025; top.rotation.y = Math.PI / 6;
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.74, 0.08, 6), dark); base.position.y = -0.09; base.rotation.y = Math.PI / 6;
  deck.add(top, base);
  for (let i = 0; i < 6; i++) { const a = (Math.PI / 3) * i; const rv = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 6), steel); rv.position.set(Math.cos(a) * 0.52, 0.003, Math.sin(a) * 0.52); deck.add(rv); }
  scene.add(deck);
  const camera = new THREE.PerspectiveCamera(30, 1, 0.01, 50);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enabled = false; controls.enablePan = false; controls.enableDamping = true; controls.dampingFactor = 0.08;
  controls.autoRotateSpeed = 2.2;
  controls.minPolarAngle = 0.15; controls.maxPolarAngle = Math.PI / 2 - 0.02;
  controls.addEventListener('start', () => { if (cur?.full) { controls.autoRotate = false; syncAutoBtn(); } });
  R = { renderer, scene, camera, controls, deck };
  return R;
}

// the mech's real model, natural colours, idle animation running
function loadModel(id) {
  const body = MECH_BODIES[id];
  const src = body && assets.models[body.model];
  if (!src) return null;
  const model = cloneModel(src);
  model.scale.x *= body.wide || 1; model.scale.z *= body.wide || 1;
  const tex = assets.textures[body.model];
  model.traverse((o) => {
    if (!o.isMesh) return;
    o.frustumCulled = false;
    o.material = [].concat(o.material).map((m) => {
      if (m.userData?.fx || m.userData?.glow) return m;
      const c = m.clone(); c.transparent = false; c.opacity = 1;
      if (tex && ANIMATED.has(body.model)) { c.map = tex; c.color = new THREE.Color(0xffffff); }
      return applyWeather(c, o.userData.wscale, weatherOf(body.model));
    });
    if (o.material.length === 1) o.material = o.material[0];
  });
  addLabels(model, id);
  const clips = src.userData.clips || [];
  const idle = clips.find((c) => c.name === 'Idle');
  const mixer = idle ? new THREE.AnimationMixer(model) : null;
  if (mixer) { mixer.clipAction(idle).play(); mixer.update(0.5); }
  const pivot = new THREE.Group(); pivot.add(model);
  // skinned models: pose the bones before measuring, or the box comes out in raw file units
  pivot.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(model, true);
  const size = box.getSize(new THREE.Vector3());
  // feet on the deck, centred over it
  model.position.set(-(box.min.x + box.max.x) / 2, -box.min.y, -(box.min.z + box.max.z) / 2);
  pivot.updateMatrixWorld(true);
  return { pivot, model, mixer, size, centre: new THREE.Vector3(0, size.y * 0.5, 0) };
}

function disposeCur() {
  if (!cur) return;
  R.scene.remove(cur.pivot);
  cur.pivot.traverse((o) => { if (o.isMesh) [].concat(o.material).forEach((m) => { if (!m.userData?.glow && !m.userData?.fx) m.dispose(); }); });
  cur = null;
}

// fit the camera to the model for the current canvas shape
function frame(full) {
  const { camera, controls } = R;
  const s = cur.size, rad = Math.max(s.y, s.x, s.z) * 0.62;
  const d = (rad / Math.sin((camera.fov * Math.PI) / 360)) * (full ? 1.05 : 1.0) / Math.min(1, camera.aspect);
  controls.target.copy(cur.centre);
  camera.position.set(cur.centre.x + d * 0.55, cur.centre.y + d * 0.28, cur.centre.z + d * 0.8);
  camera.lookAt(cur.centre);
  controls.minDistance = d * 0.35; controls.maxDistance = d * 2.2;
  controls.update();
}

function sizeTo(el) {
  const w = Math.max(60, el.clientWidth), h = Math.max(60, el.clientHeight);
  R.renderer.setSize(w, h, false);
  R.camera.aspect = w / h; R.camera.updateProjectionMatrix();
}

function loop(t) {
  raf = 0;
  if (!cur || !R.renderer.domElement.isConnected) { stop(); return; }
  const dt = Math.min(0.05, last ? (t - last) / 1000 : 0.016); last = t;
  cur.mixer?.update(dt);
  if (cur.full) R.controls.update();
  else cur.pivot.rotation.y += dt * 0.55;
  R.renderer.render(R.scene, R.camera);
  raf = requestAnimationFrame(loop);
}
function start() { if (!raf) { last = 0; raf = requestAnimationFrame(loop); } }
function stop() { if (raf) cancelAnimationFrame(raf); raf = 0; if (cur && !R.renderer.domElement.isConnected) disposeCur(); }

// Put the viewer in a slot (the dossier's picture box). Falls back to the slot's still image.
export function mountViewer(slot, id, full = false) {
  try { setup(); } catch { return false; } // no WebGL: keep the still image
  if (!cur || cur.id !== id) {
    disposeCur();
    const m = loadModel(id);
    if (!m) return false;
    cur = { id, ...m };
    R.scene.add(cur.pivot);
  }
  cur.slot = full ? cur.slot : slot;
  cur.full = full;
  R.controls.enabled = full;
  R.controls.autoRotate = full;
  if (full) cur.pivot.rotation.y = 0;
  slot.querySelector('.mv-canvas')?.remove();
  slot.appendChild(R.renderer.domElement);
  sizeTo(slot);
  frame(full);
  start();
  return true;
}

// Wire up every dossier picture box under root: live model, tap for full screen.
export function hydrateViewers(root) {
  for (const slot of root.querySelectorAll('.dview[data-mech]')) {
    if (slot.dataset.live) continue;
    const id = slot.dataset.mech;
    if (!mountViewer(slot, id)) continue;
    slot.dataset.live = '1';
    slot.classList.add('live');
    slot.addEventListener('click', (e) => { e.stopPropagation(); openFull(id, slot); });
  }
}

function syncAutoBtn() {
  const b = document.querySelector('.mv-full [data-mv="auto"]');
  if (b) b.classList.toggle('on', !!R.controls.autoRotate);
}

export function openFull(id, slot) {
  play('ui');
  const M = MECHS[id];
  const layer = document.createElement('div');
  layer.className = 'mv-full';
  layer.innerHTML = `<div class="mv-stage"></div>
    <div class="mv-top panel"><div><div class="label">${esc(M.code)} · ${M.tons} tons</div><b class="neon">${esc(M.name.toUpperCase())}</b></div><button class="btn small" data-mv="close">✕ Close</button></div>
    <div class="mv-bot"><button class="btn small on" data-mv="auto">⟳ Auto-rotate</button><button class="btn small" data-mv="reset">◎ Reset view</button><span class="hint">Drag to turn · pinch or scroll to zoom</span></div>`;
  document.body.appendChild(layer);
  const stage = layer.querySelector('.mv-stage');
  mountViewer(stage, id, true);
  const onResize = () => { if (cur?.full) sizeTo(stage); };
  window.addEventListener('resize', onResize);
  layer.addEventListener('click', (e) => {
    const b = e.target.closest('[data-mv]');
    if (!b) return;
    const a = b.dataset.mv;
    if (a === 'auto') { R.controls.autoRotate = !R.controls.autoRotate; syncAutoBtn(); play('ui'); }
    if (a === 'reset') { frame(true); R.controls.autoRotate = true; syncAutoBtn(); play('ui'); }
    if (a === 'close') {
      play('uiBack');
      window.removeEventListener('resize', onResize);
      layer.remove();
      if (slot.isConnected) mountViewer(slot, id, false); else stop();
    }
  });
}
