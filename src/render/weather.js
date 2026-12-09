// Battle-worn paint for mechs: grime patches, rust spots and chips, and dust on
// upward-facing armour, generated in the shader from 3D noise in the model's own
// space, so it sticks to the parts as they move. Skitter and Vesper ship with
// grime painted into their textures and skip this.
import * as THREE from 'three';

const NOISE = /* glsl */ `
varying float vWClean;
varying vec3 vWPos;
varying vec3 vWNorm;
uniform float uWeather;
float wHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float wNoise(vec3 x) {
  vec3 i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(wHash(i), wHash(i + vec3(1, 0, 0)), f.x), mix(wHash(i + vec3(0, 1, 0)), wHash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(wHash(i + vec3(0, 0, 1)), wHash(i + vec3(1, 0, 1)), f.x), mix(wHash(i + vec3(0, 1, 1)), wHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float wFbm(vec3 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a * wNoise(p); p *= 2.03; a *= 0.5; } return s; }
`;

// mat: a mesh material; scale: mesh-space units -> model units (model is 1 tall); amount 0..1
export function applyWeather(mat, scale, amount = 1) {
  if (!amount || !mat || mat.userData?.glow || mat.userData?.fx || mat.userData?.clean) return mat;
  const prev = mat.onBeforeCompile;
  const prevKey = mat.customProgramCacheKey?.bind(mat);
  const uScale = { value: scale || 1 }, uAmt = { value: amount };
  mat.userData.weather = uAmt;
  mat.onBeforeCompile = (shader, renderer) => {
    prev?.call(mat, shader, renderer);
    shader.uniforms.uWScale = uScale;
    shader.uniforms.uWeather = uAmt;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uWScale;\nattribute float aWClean;\nvarying float vWClean;\nvarying vec3 vWPos;\nvarying vec3 vWNorm;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vWPos = position * uWScale;\n  vWClean = aWClean;')
      .replace('#include <defaultnormal_vertex>', '#include <defaultnormal_vertex>\n  vWNorm = mat3(modelMatrix) * objectNormal; // after skinning: true world up');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + NOISE)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
  float wWear = 0.0;
  {
    vec3 wp = vWPos;
    float wAmt = uWeather * (1.0 - clamp(vWClean, 0.0, 1.0)); // pilots and cockpit insides stay clean
    float grime = smoothstep(0.36, 0.7, wFbm(wp * 12.0)) * wAmt;                          // dark dirt blotches
    float rust = smoothstep(0.54, 0.75, wFbm(wp * 22.0 + 11.3)) * wAmt;                    // rust patches
    float streak = smoothstep(0.62, 0.86, wNoise(vec3(wp.x * 55.0, wp.y * 5.0, wp.z * 55.0))) * wAmt; // run-off streaks
    float chips = smoothstep(0.8, 0.9, wNoise(wp * 95.0 + 5.1)) * wAmt;                  // scratched paint
    float up = clamp(normalize(vWNorm).y, 0.0, 1.0);
    float dust = smoothstep(0.45, 0.9, up) * smoothstep(0.35, 0.72, wFbm(wp * 9.0 + 3.7)) * wAmt;
    vec3 dirtC = vec3(0.2, 0.16, 0.11);
    vec3 rustC = mix(vec3(0.3, 0.15, 0.07), vec3(0.52, 0.27, 0.12), wFbm(wp * 40.0));
    vec3 c = diffuseColor.rgb;
    c = mix(c, c * dirtC * 2.2, grime * 0.75);
    c = mix(c, rustC, clamp(rust * 0.75 + streak * 0.35, 0.0, 1.0));
    c = mix(c, vec3(0.72, 0.71, 0.66), chips * 0.55);
    c = mix(c, vec3(0.43, 0.38, 0.31), dust * 0.4);
    diffuseColor.rgb = c;
    wWear = clamp(rust * 0.9 + streak * 0.4 + grime * 0.5 + dust * 0.4, 0.0, 1.0);
    roughnessFactor = clamp(roughnessFactor + rust * 0.35 + grime * 0.2 + dust * 0.25 - chips * 0.2, 0.0, 1.0);
    metalnessFactor = clamp(metalnessFactor * (1.0 - rust * 0.8 - dust * 0.4 - grime * 0.3) + chips * 0.4, 0.0, 1.0);
  }`);
    // the team rim glow and tint fade on dirt and rust, so the wear reads as dirt and rust in battle too
    shader.fragmentShader = shader.fragmentShader
      .replace('totalEmissiveRadiance += rimColor * rimF;', 'totalEmissiveRadiance += rimColor * rimF * (1.0 - 0.75 * wWear);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance *= 1.0 - 0.7 * wWear;');
  };
  mat.customProgramCacheKey = () => (prevKey ? prevKey() : '') + '|weather';
  mat.needsUpdate = true;
  return mat;
}

// At load: record on each mesh how its vertex units map to model units (model 1 tall).
// Built mechs use model units directly; skinned (downloaded) meshes are in raw file units.
// Bones that carry the animal pilots of the downloaded space-kit mechs (not mech heads).
const PILOT_BONES = { fox: ['Head', 'Neck', 'Chest'], frog: ['Head', 'Neck', 'Chest'], bee: ['Head', 'Neck', 'Chest'], flamingo: ['Head', 'Neck', 'Chest'] };
// Per-vertex 'keep clean' flag (aWClean = 1) on vertices that belong to the pilot.
export function tagPilotMask(wrap, model) {
  const bones = PILOT_BONES[model];
  if (!bones) return;
  wrap.traverse((o) => {
    if (!o.isSkinnedMesh || o.geometry.attributes.aWClean) return;
    const names = o.skeleton.bones.map((b) => b.name);
    const si = o.geometry.attributes.skinIndex, sw = o.geometry.attributes.skinWeight;
    const clean = new Float32Array(si.count);
    for (let i = 0; i < si.count; i++) {
      let w = 0;
      for (let j = 0; j < 4; j++) if (bones.includes(names[si.getComponent(i, j)])) w += sw.getComponent(i, j);
      clean[i] = w > 0.5 ? 1 : 0;
    }
    // the seat and cockpit tub around the pilot stay clean too: everything inside a box
    // hugging the pilot, a little wider and reaching down to the seat
    const pos = o.geometry.attributes.position, box = new THREE.Box3(), v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) if (clean[i]) box.expandByPoint(v.fromBufferAttribute(pos, i));
    if (!box.isEmpty()) {
      const sz = box.getSize(new THREE.Vector3());
      const up = sz.y >= sz.z ? 'y' : 'z'; // raw files may be Z-up
      const side = up === 'y' ? ['x', 'z'] : ['x', 'y'];
      for (const a of side) { box.min[a] -= sz[a] * 0.15; box.max[a] += sz[a] * 0.15; }
      box.min[up] -= sz[up] * 0.35; box.max[up] += sz[up] * 0.35; // either way, since 'up' may point down the raw axis
      for (let i = 0; i < pos.count; i++) if (!clean[i] && box.containsPoint(v.fromBufferAttribute(pos, i))) clean[i] = 1;
    }
    o.geometry.setAttribute('aWClean', new THREE.BufferAttribute(clean, 1));
  });
}

export function tagWeatherScale(wrap) {
  wrap.updateMatrixWorld(true);
  let rawH = 0;
  wrap.traverse((o) => { if (o.isSkinnedMesh) { o.geometry.computeBoundingBox(); const b = o.geometry.boundingBox; rawH = Math.max(rawH, b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z); } }); // raw files may be Z-up
  const v = new THREE.Vector3();
  wrap.traverse((o) => {
    if (!o.isMesh) return;
    o.userData.wscale = o.isSkinnedMesh && rawH ? 1 / rawH : v.setFromMatrixScale(o.matrixWorld).x;
  });
}
