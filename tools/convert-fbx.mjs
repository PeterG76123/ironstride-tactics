// Converts FBX models to GLB (geometry + skeleton + animations; textures applied at runtime).
// usage: node tools/convert-fbx.mjs <in.fbx> <out.glb> [fps]
import fs from 'node:fs';
import * as THREE from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';

// Minimal browser shims for Node
globalThis.self = globalThis;
if (!globalThis.FileReader) {
  globalThis.FileReader = class {
    readAsArrayBuffer(b) { b.arrayBuffer().then((r) => { this.result = r; this.onloadend?.(); this.onload?.({ target: this }); }); }
    readAsDataURL(b) { b.arrayBuffer().then((r) => { this.result = 'data:application/octet-stream;base64,' + Buffer.from(r).toString('base64'); this.onloadend?.(); this.onload?.({ target: this }); }); }
  };
}
THREE.TextureLoader.prototype.load = function () { return new THREE.Texture(); };

const [, , inFile, outFile, fpsArg] = process.argv;
const fps = +(fpsArg || 15);
const buf = fs.readFileSync(inFile);
const obj = new FBXLoader().parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), '');
obj.traverse((o) => {
  if (o.isMesh) {
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    o.material = mats.map((m) => new THREE.MeshStandardMaterial({ name: m.name, color: m.color, roughness: 0.6, metalness: 0.3 }));
    if (o.material.length === 1) o.material = o.material[0];
  }
});
// Resample animations to reduce size
const KEEP = ['Idle', 'Walk', 'Run', 'Jump', 'Death', 'HitRecieve_1', 'Kick', 'Punch', 'Shoot'];
const seen = new Set();
const src = obj.animations.filter((c) => {
  const n = c.name.replace(/^.*\|/, '');
  if (!KEEP.includes(n) || seen.has(n)) return false;
  seen.add(n); return true;
});
const clips = src.map((c) => {
  const tracks = c.tracks.map((t) => {
    const step = 1 / fps;
    const times = [], vals = [];
    const n = t.getValueSize();
    const interp = t.createInterpolant();
    for (let time = 0; time <= c.duration + 1e-6; time += step) {
      times.push(time);
      const v = interp.evaluate(Math.min(time, c.duration));
      for (let i = 0; i < n; i++) vals.push(v[i]);
    }
    return new t.constructor(t.name, times, vals);
  }).filter((t) => !/scale/.test(t.name));
  return new THREE.AnimationClip(c.name.replace(/^.*\|/, ''), c.duration, tracks);
});
console.log(inFile.split(/[\/]/).pop(), 'clips:', clips.map((c) => `${c.name}(${c.duration.toFixed(1)}s)`).join(', '));
const box = new THREE.Box3().setFromObject(obj);
console.log(' size', box.getSize(new THREE.Vector3()).toArray().map((v) => v.toFixed(1)).join(' x '));
new GLTFExporter().parse(obj, (res) => {
  fs.writeFileSync(outFile, Buffer.from(res));
  console.log(' wrote', outFile, (res.byteLength / 1024).toFixed(0) + ' KB');
}, (e) => { console.error(e); process.exit(1); }, { binary: true, animations: clips, onlyVisible: false });
