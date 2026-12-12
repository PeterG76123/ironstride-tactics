// Procedural hex battlefield generator.
import { makeRng } from './rng.js';
import { offsetToAxial, distance } from './hex.js';
import { BIOMES } from '../data/terrain.js';

// huge: 1.4x medium each way (about twice the hexes), only for battles of 3+ mechs a side
export const MAP_SIZES = { small: [13, 15], medium: [15, 19], large: [19, 23], huge: [21, 27] };
export const HUGE_MIN = 3; // mechs on each side before a huge map is used
export const hugeOK = (mine, theirs) => mine >= HUGE_MIN && theirs >= HUGE_MIN;

function valueNoise(rng, w, h, cell) {
  const gw = Math.ceil(w / cell) + 2, gh = Math.ceil(h / cell) + 2;
  const g = [];
  for (let i = 0; i < gw * gh; i++) g.push(rng());
  const sm = (t) => t * t * (3 - 2 * t);
  return (x, y) => {
    const fx = x / cell, fy = y / cell;
    const x0 = Math.floor(fx), y0 = Math.floor(fy);
    const tx = sm(fx - x0), ty = sm(fy - y0);
    const v = (i, j) => g[(j % gh) * gw + (i % gw)];
    const a = v(x0, y0) + (v(x0 + 1, y0) - v(x0, y0)) * tx;
    const b = v(x0, y0 + 1) + (v(x0 + 1, y0 + 1) - v(x0, y0 + 1)) * tx;
    return a + (b - a) * ty;
  };
}
function fbm(rng, w, h, base) {
  const n1 = valueNoise(rng, w, h, base), n2 = valueNoise(rng, w, h, base / 2), n3 = valueNoise(rng, w, h, base / 4);
  return (x, y) => (n1(x, y) * 0.6 + n2(x, y) * 0.28 + n3(x, y) * 0.12);
}

// opts: { size: 'small'|'medium'|'large'|'huge' | [w,h], biome, seed, hills (0..1), cover (0..1) }
export function generateMap(opts) {
  const [w, h] = Array.isArray(opts.size) ? opts.size : MAP_SIZES[opts.size || 'medium'];
  const biome = opts.biome || 'temperate';
  const B = BIOMES[biome];
  const rng = makeRng(opts.seed || 1);
  const hills = opts.hills ?? 0.5, cover = opts.cover ?? 0.5;
  const elevN = fbm(rng, w, h, 6), waterN = fbm(rng, w, h, 5), woodsN = fbm(rng, w, h, 4), roughN = valueNoise(rng, w, h, 2.5);
  const hexes = [];
  for (let row = 0; row < h; row++) {
    for (let col = 0; col < w; col++) {
      const y = row + (col & 1) * 0.5;
      // flatten home edges so both sides deploy on fair ground
      const edge = Math.min(row, h - 1 - row);
      const flat = edge < 2 ? 0.35 : edge < 4 ? 0.75 : 1;
      let ev = elevN(col, y);
      ev = (ev - 0.32) * (0.6 + hills * 1.6) * flat;
      let e = ev > 0.42 ? 3 : ev > 0.28 ? 2 : ev > 0.14 ? 1 : 0;
      let t = 'clear';
      const wv = waterN(col + 40, y);
      if (e === 0 && wv > 0.66 - B.water * 0.07) t = wv > 0.76 - B.water * 0.04 && edge >= 3 ? 'water2' : 'water1';
      else if (B.lava && e <= 1 && wv < 0.2 && edge >= 3) t = 'lava';
      else {
        const wd = woodsN(col + 90, y) + (rng() - 0.5) * 0.12;
        const thr = 0.66 - B.woods * cover * 0.22;
        if (wd > thr) t = wd > thr + 0.09 ? 'hwoods' : 'lwoods';
        else if (roughN(col + 7, y) > 0.86 - B.rough * 0.08) t = 'rough';
        else if (B.pave && woodsN(col, y + 50) < 0.38) t = 'pave';
      }
      if (t.startsWith('water')) e = 0;
      hexes.push({ e, t });
    }
  }
  const map = { w, h, biome, seed: opts.seed || 1, hexes };
  smoothCliffs(map);
  return map;
}

// Avoid impassable 3-level cliffs dominating the map: cap neighbour deltas.
function smoothCliffs(map) {
  const { w, h } = map;
  for (let pass = 0; pass < 2; pass++) {
    for (let row = 0; row < h; row++) for (let col = 0; col < w; col++) {
      const hx = map.hexes[col + row * w];
      const a = offsetToAxial(col, row);
      for (const [dq, dr] of [[0, -1], [1, -1], [1, 0], [0, 1], [-1, 1], [-1, 0]]) {
        const q = a.q + dq, r = a.r + dr;
        const c2 = q, r2 = r + (q - (q & 1)) / 2;
        if (c2 < 0 || r2 < 0 || c2 >= w || r2 >= h) continue;
        const nb = map.hexes[c2 + r2 * w];
        if (hx.e - nb.e > 2) hx.e = nb.e + 2;
      }
    }
  }
}
export { distance };
