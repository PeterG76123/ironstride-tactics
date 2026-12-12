// The career operations map: one big hex map of the Veyra frontier, split into
// biome regions (one per story mission, south to north), with story flags, the
// path between them and spots for contract pins in matching terrain.
import { generateMap } from './mapgen.js';
import { offsetToAxial, axialToOffset, distance, key, DIRS } from './hex.js';
import { TERRAIN, BIOME_ORDER } from '../data/terrain.js';
import { makeRng } from './rng.js';

export const REGION_W = 24, REGION_H = 34;
// the Boot Camp yard: rows added below the frontier, behind a fence with a gate to HQ
export const CAMP_H = 8;
// Boot Camp flags, as [col, row below the fence]: a winding route through the yard to the gate
const CAMP_SPOTS = [[3, 6], [8, 5], [13, 6], [18, 5], [21, 3], [16, 2], [11, 3], [6, 2], [12, 1]];
const cache = new Map();

// missions: [{ biome }] in story order
export function regionMap(seed, missions) {
  const ck = seed + ':' + missions.map((m) => m.biome).join();
  if (cache.has(ck)) return cache.get(ck);
  const w = REGION_W, h = REGION_H;
  const rng = makeRng(seed * 13 + 5);
  // one seed point per story mission, zig-zagging north; leftover biomes fill the corners
  const pts = missions.map((m, i) => ({ col: (i % 2 ? 0.68 : 0.32) * w + (rng() - 0.5) * 3, row: h * (0.8 - i * 0.165), b: m.biome }));
  const used = new Set(pts.map((p) => p.b));
  const spare = [[0.12, 0.12], [0.88, 0.92], [0.9, 0.12], [0.1, 0.92]];
  BIOME_ORDER.filter((b) => !used.has(b)).forEach((b, i) => pts.push({ col: spare[i % 4][0] * w, row: spare[i % 4][1] * h, b }));
  const maps = {};
  for (const b of new Set(pts.map((p) => p.b))) maps[b] = generateMap({ size: [w, h], biome: b, seed: seed + b.length * 101, hills: 0.4, cover: 0.55 });
  // wobbly region borders: distance to each seed plus low-frequency noise
  const warp = (c, r) => Math.sin(c * 0.45 + seed) * 1.6 + Math.cos(r * 0.38 + seed * 0.7) * 1.6;
  const hexes = [];
  for (let row = 0; row < h; row++) for (let col = 0; col < w; col++) {
    let best = null, bd = Infinity;
    for (const p of pts) {
      const d = Math.hypot(col - p.col, (row - p.row) * 0.95) + warp(col + p.col, row + p.row) * 0.5;
      if (d < bd) { bd = d; best = p; }
    }
    const src = maps[best.b].hexes[col + row * w];
    hexes.push({ e: src.e, t: src.t, b: best.b });
  }
  // the Breakline Proving Grounds: a paved yard with a few rubble blocks and tree clumps,
  // fenced off from the frontier (rough ground) except for a gate in the middle
  const crng = makeRng(seed * 7 + 11);
  for (let row = h; row < h + CAMP_H; row++) for (let col = 0; col < w; col++) {
    const fence = row === h && Math.abs(col - w / 2) > 1.5;
    const r = crng();
    const t = fence ? 'rough' : row === h + CAMP_H - 1 && (col % 5 === 0) ? 'lwoods' : r < 0.07 ? 'rough' : r < 0.1 ? 'lwoods' : r < 0.55 ? 'pave' : 'clear';
    hexes.push({ e: fence ? 1 : 0, t, b: 'temperate', camp: true });
  }
  const H = h + CAMP_H;
  const map = { w, h: H, biome: 'temperate', seed, hexes, region: true };
  const at = (q, r) => { const o = axialToOffset(q, r); return o.col >= 0 && o.row >= 0 && o.col < w && o.row < H ? hexes[o.col + o.row * w] : null; };
  const ok = (hx) => hx && !TERRAIN[hx.t].water && hx.t !== 'lava';
  // nearest passable hex to an offset position, preferring the wanted biome
  const spot = (col, row, b) => {
    let best = null, bd = Infinity;
    for (let r0 = 0; r0 < h; r0++) for (let c0 = 0; c0 < w; c0++) {
      const hx = hexes[c0 + r0 * w];
      if (!ok(hx)) continue;
      const d = Math.hypot(c0 - col, r0 - row) + (b && hx.b !== b ? 6 : 0);
      if (d < bd) { bd = d; best = offsetToAxial(c0, r0); }
    }
    return best;
  };
  const flags = missions.map((m, i) => spot(pts[i].col, pts[i].row, m.biome));
  const hq = spot(w / 2, h - 2, missions[0]?.biome);
  // flatten and clear the flag hexes so the markers sit nicely
  for (const f of [...flags, hq]) { const hx = at(f.q, f.r); hx.t = 'clear'; }
  const legs = [];
  let prev = hq;
  for (const f of flags) { legs.push(findPath(prev, f, at, ok)); prev = f; }
  // Boot Camp: its own flags and the path between them, ending at the HQ pad
  const bootFlags = CAMP_SPOTS.map(([c0, r0]) => offsetToAxial(c0, h + r0));
  for (const f of bootFlags) { const hx = at(f.q, f.r); hx.t = 'pave'; }
  const bootLegs = [];
  for (let i = 1; i < bootFlags.length; i++) bootLegs.push(findPath(bootFlags[i - 1], bootFlags[i], at, ok));
  bootLegs.push(findPath(bootFlags[bootFlags.length - 1], hq, at, ok));
  const out = { map, flags, hq, legs, at, boot: { flags: bootFlags, legs: bootLegs }, campTop: h };
  cache.set(ck, out);
  return out;
}

// breadth-first walk over passable hexes (falls back to a straight line)
function findPath(a, b, at, ok) {
  const prev = new Map([[key(a.q, a.r), null]]);
  const queue = [a];
  while (queue.length) {
    const c = queue.shift();
    if (c.q === b.q && c.r === b.r) break;
    for (const [dq, dr] of DIRS) {
      const n = { q: c.q + dq, r: c.r + dr }, k = key(n.q, n.r);
      if (prev.has(k) || !ok(at(n.q, n.r))) continue;
      prev.set(k, c); queue.push(n);
    }
  }
  if (!prev.has(key(b.q, b.r))) return [a, b];
  const path = [];
  for (let c = b; c; c = prev.get(key(c.q, c.r))) path.push(c);
  return path.reverse();
}

// Where a contract's pin goes: a free hex in a region of its biome (stable per contract)
export function pinSpots(region, contracts) {
  const { map, flags, hq } = region;
  const taken = [...flags, hq, ...(region.boot?.flags || [])];
  const out = new Map();
  for (const k of contracts) {
    let hash = 0;
    for (const ch of String(k.id)) hash = (hash * 31 + ch.charCodeAt(0)) | 0;
    const rng = makeRng(hash || 1);
    const cand = [];
    for (let row = 1; row < map.h - 1; row++) for (let col = 1; col < map.w - 1; col++) {
      const hx = map.hexes[col + row * map.w];
      if (hx.camp || hx.b !== k.biome || TERRAIN[hx.t].water || hx.t === 'lava') continue;
      const a = offsetToAxial(col, row);
      if (taken.some((t) => distance(t, a) < 3)) continue;
      cand.push(a);
    }
    const p = cand.length ? cand[Math.floor(rng() * cand.length)] : offsetToAxial(Math.floor(rng() * map.w), Math.floor(rng() * map.h));
    taken.push(p);
    out.set(k.id, p);
  }
  return out;
}
