// Loads third-party asset files (models, textures). Anything missing falls
// back to procedural geometry, so the game always runs.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { buildBounder } from './bounder.js';
import { tagWeatherScale, tagPilotMask } from './weather.js';
import { buildArbiter } from './arbiter.js';
import { buildDrifter } from './drifter.js';
import { buildGlint } from './glint.js';
import { buildGrinder } from './grinder.js';
import { buildMastiff } from './mastiff.js';
import { buildBreacher } from './breacher.js';
import { buildCloudburst } from './cloudburst.js';
import { buildTelson } from './telson.js';
import { buildThresher } from './thresher.js';
import { buildSentry, buildSpire, buildCitadel } from './turrets.js';
import { buildHammerfall } from './hammerfall.js';
import { buildRampart } from './rampart.js';
import { buildRidgeback } from './ridgeback.js';
const BUILT = { rampart: buildRampart, ridgeback: buildRidgeback, bounder: buildBounder, arbiter: buildArbiter, drifter: buildDrifter, glint: buildGlint, grinder: buildGrinder, mastiff: buildMastiff, breacher: buildBreacher, cloudburst: buildCloudburst, telson: buildTelson, thresher: buildThresher, hammerfall: buildHammerfall, sentry: buildSentry, spire: buildSpire, citadel: buildCitadel };

export const assets = { models: {}, anims: {}, textures: {}, loaded: false };
const BASE = import.meta.env.BASE_URL + 'assets/';

// key -> { url, scale, rotY, y }. Filled in by manifest.js.
export async function loadAssets(manifest, onProgress = () => {}) {
  const loader = new GLTFLoader();
  const texLoader = new THREE.TextureLoader();
  const entries = [...Object.entries(manifest.models || {}).map(([k, v]) => ['m', k, v]), ...Object.entries(manifest.textures || {}).map(([k, v]) => ['t', k, v])];
  let done = 0;
  await Promise.all(entries.map(async ([kind, k, v]) => {
    try {
      if (kind === 'm') {
        const g = await loader.loadAsync(BASE + v.url);
        const root = g.scene;
        root.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
        if (v.raw) { assets.models[k] = root; onProgress(++done / Math.max(1, entries.length)); return; }
        // normalise: fit to requested height, centre on ground
        const box = new THREE.Box3().setFromObject(root);
        const size = box.getSize(new THREE.Vector3());
        const s = v.height ? v.height / size.y : v.scale || 1;
        const wrap = new THREE.Group();
        root.position.set(-(box.min.x + size.x / 2), -box.min.y, -(box.min.z + size.z / 2));
        root.rotation.y = 0;
        const inner = new THREE.Group(); inner.add(root); inner.rotation.y = v.rotY || 0;
        wrap.add(inner);
        wrap.scale.setScalar(s);
        // normalise clip names like "RobotArmature|Walk" -> "Walk"
        for (const c of g.animations) c.name = c.name.split('|').pop();
        wrap.userData.clips = g.animations;
        tagWeatherScale(wrap);
        tagPilotMask(wrap, k);
        assets.models[k] = wrap;
        assets.anims[k] = g.animations;
      } else {
        const t = await texLoader.loadAsync(BASE + v.url);
        t.colorSpace = THREE.SRGBColorSpace;
        if (v.equirect) t.mapping = THREE.EquirectangularReflectionMapping;
        if (v.repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
        if (v.tile || v.mech) t.flipY = false;
        assets.textures[k] = t;
      }
    } catch (e) {
      console.warn('asset missing, using fallback:', k, e?.message || e);
    }
    onProgress(++done / Math.max(1, entries.length));
  }));
  // mechs built in code rather than downloaded, normalised the same way (1 unit tall, centred on the ground)
  for (const [key, build] of Object.entries(BUILT)) {
    const root = build();
    const box = new THREE.Box3().setFromObject(root), size = box.getSize(new THREE.Vector3());
    root.position.set(-(box.min.x + size.x / 2), -box.min.y, -(box.min.z + size.z / 2));
    const wrap = new THREE.Group(); wrap.add(root); wrap.scale.setScalar(1 / size.y);
    wrap.userData.clips = root.userData.clips;
    tagWeatherScale(wrap);
    assets.models[key] = wrap; assets.anims[key] = root.userData.clips;
  }
  assets.loaded = true;
}

// Deep clone (skinned meshes need SkeletonUtils)
export function cloneModel(src) {
  const c = SkeletonUtils.clone(src);
  c.userData.clips = src.userData.clips;
  return c;
}

// Geometry (with node transforms baked) + material of the first mesh in a model
export function meshOf(key) {
  const m = assets.models[key];
  if (!m) return null;
  m.updateMatrixWorld(true);
  let out = null;
  m.traverse((o) => {
    if (out || !o.isMesh) return;
    const g = o.geometry.clone();
    g.applyMatrix4(o.matrixWorld);
    out = { geometry: g, material: o.material };
  });
  return out;
}
