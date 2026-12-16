// Hi-res promo stills: each mech in its idle pose, weathered and labelled as in the game, three-
// quarter view from a little below (heroic), studio-lit. Writes two PNG data URLs per mech into
// the page, one on a dark studio backdrop and one transparent, for render.sh to save.
import * as THREE from 'three';
import { loadAssets } from '../../src/render/assets.js';
import { MANIFEST } from '../../src/manifest.js';
import { portraitStage } from '../../src/ui/mechinfo.js';

const q = new URLSearchParams(location.search);
const ids = (q.get('only') || 'juggernaut').split(',');
const PX = +(q.get('px') || 2048);
const POSE = q.get('pose') || 'Idle'; // e.g. pose=Down to check the knocked-down pose (framed as if standing)
await loadAssets(MANIFEST);

const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(PX, PX);
renderer.setClearColor(0x000000, 0);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;

for (const id of ids) {
  const st = portraitStage(id, POSE);
  if (!st) { put(id, 'none', 'none'); continue; }
  const { scene, model } = st;
  const frame = POSE === 'Idle' ? model : portraitStage(id).model; // frame on the standing pose so poses compare
  // studio key and rim on top of the portrait lighting
  const key = new THREE.DirectionalLight(0xfff1dc, 1.6); key.position.set(3, 5, 4); scene.add(key);
  const rim = new THREE.DirectionalLight(0xbcd6ff, 1.8); rim.position.set(-4, 3, -2); scene.add(rim);
  model.rotation.y = frame.rotation.y = 0.55;
  frame.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(frame);
  const size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
  const cam = new THREE.PerspectiveCamera(28, 1, 0.01, 100);
  const fit = Math.max(size.y, size.x * 1.05, size.z);
  const d = fit / (2 * Math.tan((28 * Math.PI) / 360)) * 1.18;
  cam.position.set(c.x + d * 0.12, c.y - size.y * 0.08, c.z + d);
  cam.lookAt(c.x, c.y + size.y * 0.02, c.z);
  renderer.render(scene, cam);
  const clear = renderer.domElement.toDataURL('image/png');
  // dark studio backdrop with a soft floor glow and contact shadow
  const out = document.createElement('canvas'); out.width = out.height = PX;
  const g = out.getContext('2d');
  const bg = g.createRadialGradient(PX * 0.5, PX * 0.42, PX * 0.05, PX * 0.5, PX * 0.5, PX * 0.75);
  bg.addColorStop(0, '#3a3f47'); bg.addColorStop(1, '#101215');
  g.fillStyle = bg; g.fillRect(0, 0, PX, PX);
  const v = new THREE.Vector3(c.x, box.min.y, c.z).project(cam), fy = (1 - (v.y + 1) / 2) * PX;
  const sh = g.createRadialGradient(PX / 2, fy, 0, PX / 2, fy, PX * 0.3);
  sh.addColorStop(0, 'rgba(0,0,0,0.55)'); sh.addColorStop(1, 'rgba(0,0,0,0)');
  g.save(); g.translate(PX / 2, fy); g.scale(1, 0.18); g.translate(-PX / 2, -fy); g.fillStyle = sh; g.fillRect(0, 0, PX, PX); g.restore();
  g.drawImage(renderer.domElement, 0, 0);
  put(id, out.toDataURL('image/png'), clear);
  st.dispose();
  await new Promise((r) => setTimeout(r, 0));
}
document.getElementById('status').textContent = 'done';

function put(id, studio, clear) {
  for (const [k, v] of [['studio', studio], ['clear', clear]]) {
    const pre = document.createElement('pre');
    pre.dataset.id = id + '-' + k;
    pre.textContent = v;
    document.body.appendChild(pre);
  }
}
