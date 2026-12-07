// Print POSITION bounds, mesh/node info, textures and animations straight from GLB JSON.
import fs from 'node:fs';
for (const f of process.argv.slice(2)) {
  const b = fs.readFileSync(f);
  const len = b.readUInt32LE(12);
  const j = JSON.parse(b.subarray(20, 20 + len).toString());
  const min = [1e9, 1e9, 1e9], max = [-1e9, -1e9, -1e9];
  for (const m of j.meshes || []) for (const p of m.primitives) {
    const a = j.accessors[p.attributes.POSITION];
    a.min.forEach((v, i) => (min[i] = Math.min(min[i], v)));
    a.max.forEach((v, i) => (max[i] = Math.max(max[i], v)));
  }
  const scl = (j.nodes || []).filter((n) => n.scale || n.rotation).map((n) => `${n.name}:${n.scale ? 's' + n.scale.map((v) => +v.toFixed(3)) : ''}${n.rotation ? 'r' + n.rotation.map((v) => +v.toFixed(2)) : ''}`).slice(0, 3);
  console.log(f.split('/').pop().padEnd(24), 'min', min.map((v) => v.toFixed(2)).join(','), 'max', max.map((v) => v.toFixed(2)).join(','),
    'meshes', (j.meshes || []).length, 'skins', (j.skins || []).length, 'imgs', (j.images || []).map((i) => i.uri || 'embedded').join('|'), 'anims', (j.animations || []).map((a) => a.name).join('|'), scl.join(' '));
}
