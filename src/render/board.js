// Hex battlefield rendering: terrain, props, neon grid, highlights, path and facing previews.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { toPixel, fromPixel, offsetToAxial, key, DIRS, line as hexLine } from '../engine/hex.js';
import { lineOfSight } from '../engine/rules.js';
import { effectiveQuality } from '../settings.js';
import { TERRAIN } from '../data/terrain.js';
import { assets, cloneModel, meshOf } from './assets.js';
import { makeRng } from '../engine/rng.js';

// Terrain look: one continuous landscape of terraced levels with rock cliffs (default), or the
// classic hex columns with ?terrain=flat. The landscape makes a level about chest height on a
// mech, so a ridge that blocks a shot is visibly taller than the line between the mechs.
export const TSTYLE = (typeof location !== 'undefined' && new URLSearchParams(location.search).get('terrain')) === 'flat' ? 'flat' : 'terrace';
export const LEVEL = TSTYLE === 'flat' ? 0.45 : 0.95;
const LAND = TSTYLE !== 'flat';
// Land carries on past the playable board and fades into the haze (?surround=0 turns it off)
export const SURROUND = LAND && !(typeof location !== 'undefined' && new URLSearchParams(location.search).get('surround') === '0');
const BASE = 0.25;
const PALETTES = {
  temperate: { clear: 0x3f6b3a, rough: 0x6b6450, lwoods: 0x355e2e, hwoods: 0x26482a, water1: 0x2c4f6e, water2: 0x1b3550, lava: 0xff5a1a, pave: 0x5a5d66, side: 0x2a2620, leaf: 0x2f7d36, leaf2: 0x1f5a2a, rock: 0x77736a, sky: [0x0b1030, 0x3a1a5c], grid: 0x2ef6ff, fog: 0x0a1028 },
  desert: { clear: 0xc29a5b, rough: 0xa47c4a, lwoods: 0x9c8a4a, hwoods: 0x7b6c3a, water1: 0x2f6c80, water2: 0x1f4c66, lava: 0xff5a1a, pave: 0x8a7a66, side: 0x6a4e2c, leaf: 0x7f8a3a, leaf2: 0x5d6a2a, rock: 0x9a7a55, sky: [0x1a0f30, 0x8a3a5a], grid: 0xffb42e, fog: 0x2a1424 },
  arctic: { clear: 0xd8e4ee, rough: 0xa8b4c2, lwoods: 0xc4d4de, hwoods: 0xaabccb, water1: 0x5b88a8, water2: 0x35607e, lava: 0xff5a1a, pave: 0x8a96a6, side: 0x5e6c7c, leaf: 0x2c5a48, leaf2: 0x1f4a3a, rock: 0x8a94a2, sky: [0x081428, 0x2a4a7a], grid: 0x2ef6ff, fog: 0x0c1830 },
  volcanic: { clear: 0x3a3236, rough: 0x2c2628, lwoods: 0x403634, hwoods: 0x352c2a, water1: 0x2a3e4e, water2: 0x1a2c3a, lava: 0xff4a10, pave: 0x48444a, side: 0x1c1618, leaf: 0x4a3a2a, leaf2: 0x3a2a20, rock: 0x3e3436, sky: [0x14060a, 0x5a1a12], grid: 0xff3df2, fog: 0x1a0a0c },
  city: { clear: 0x4c5260, rough: 0x5c5a58, lwoods: 0x3c5a40, hwoods: 0x2c4a32, water1: 0x24465e, water2: 0x183448, lava: 0xff5a1a, pave: 0x3a3e4a, side: 0x24262e, leaf: 0x3a7a46, leaf2: 0x2a5a36, rock: 0x6a6866, sky: [0x060818, 0x40205a], grid: 0xff3df2, fog: 0x080a1c },
};
// Desert-combat atmosphere per biome: sky gradient (zenith, horizon), dust haze,
// sun colour, tactical grid colour, ground plane under the board.
const ATMOS = {
  temperate: { sky: [0x6f8faa, 0xd6b07e], fog: 0xc7a679, sun: 0xffd9a0, grid: 0xffc46b, ground: 0x3a2e20, haze: 0.012 },
  desert: { sky: [0x7d97ad, 0xe6b574], fog: 0xd5a96f, sun: 0xffd08a, grid: 0xffb84d, ground: 0x4a3622, haze: 0.014 },
  arctic: { sky: [0x8fa2b4, 0xd6cfc2], fog: 0xc9c3b6, sun: 0xfff0d8, grid: 0xffd9a0, ground: 0x3c3a36, haze: 0.012 },
  volcanic: { sky: [0x3e3030, 0xa85a36], fog: 0x7e5038, sun: 0xffb070, grid: 0xff8a3c, ground: 0x2a1e18, haze: 0.016 },
  city: { sky: [0x6e7e8c, 0xc49c74], fog: 0xae8c6c, sun: 0xffd6a0, grid: 0xffc46b, ground: 0x33291f, haze: 0.013 },
};
export function atmos(biome) { return ATMOS[biome] || ATMOS.desert; }

// terrain -> Kenney tile per biome
const TILE_CHOICE = {
  temperate: { clear: 't-grass', rough: 't-stonerocks', lwoods: 't-forest', hwoods: 't-forest', water1: 't-waterrocks', water2: 't-water', lava: 't-dirt', pave: 't-stone' },
  desert: { clear: 't-sand', rough: 't-sandrocks', lwoods: 't-desert', hwoods: 't-desert', water1: 't-waterrocks', water2: 't-water', lava: 't-dirt', pave: 't-stone' },
  arctic: { clear: 't-grass', rough: 't-stonerocks', lwoods: 't-forest', hwoods: 't-forest', water1: 't-waterrocks', water2: 't-water', lava: 't-dirt', pave: 't-stone' },
  volcanic: { clear: 't-stone', rough: 't-stonerocks', lwoods: 't-forest', hwoods: 't-forest', water1: 't-waterrocks', water2: 't-water', lava: 't-dirt', pave: 't-stone' },
  city: { clear: 't-stone', rough: 't-stonerocks', lwoods: 't-forest', hwoods: 't-forest', water1: 't-waterrocks', water2: 't-water', lava: 't-dirt', pave: 't-dirt' },
};
export function palette(biome) { return PALETTES[biome] || PALETTES.temperate; }

export function hexTop(map, q, r) {
  const { col, row } = { col: q, row: r + (q - (q & 1)) / 2 };
  const h = map.hexes[col + row * map.w];
  if (!h) return 0;
  return BASE + h.e * LEVEL - (TERRAIN[h.t].water ? (TERRAIN[h.t].water === 2 ? 0.5 : 0.28) : 0);
}
export function hexWorld(map, q, r) {
  const p = toPixel(q, r);
  return new THREE.Vector3(p.x, hexTop(map, q, r), p.z);
}

function onTop(obj) { obj.traverse((o) => { if (o.material) { o.material.depthTest = false; o.renderOrder = 11; } }); }
function hexRingGeo(radius, width) {
  const s = hexShape(radius);
  const hole = new THREE.Path();
  for (let i = 0; i <= 6; i++) { const a = (Math.PI / 3) * i; hole[i ? 'lineTo' : 'moveTo'](Math.cos(a) * (radius - width), Math.sin(a) * (radius - width)); }
  s.holes.push(hole);
  return new THREE.ShapeGeometry(s).rotateX(-Math.PI / 2);
}
function hexShape(radius) {
  const s = new THREE.Shape();
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 3) * i;
    const x = Math.cos(a) * radius, y = Math.sin(a) * radius;
    if (i === 0) s.moveTo(x, y); else s.lineTo(x, y);
  }
  s.closePath();
  return s;
}

export class Board {
  constructor(view) {
    this.view = view;
    this.root = new THREE.Group();
    view.add(this.root);
    this.time = 0;
    this.pathGroup = new THREE.Group();
    this.markGroup = new THREE.Group();
    this.guideGroup = new THREE.Group();
    this.arcGroup = new THREE.Group();
    this.overlay = null;
    view.onUpdate((dt) => this.tick(dt));
  }
  clear() {
    this.root.traverse((o) => { o.geometry?.dispose?.(); });
    this.root.clear();
  }
  build(map) {
    this.clear();
    this.drape = null;
    this.map = map;
    this.deco = SURROUND && !map.region ? makeSurround(map) : null;
    const P = palette(map.biome);
    this.P = P;
    const rng = makeRng(map.seed * 7 + 3);
    const geos = [];
    const color = new THREE.Color();
    const tops = [];
    const waterGeos = [], deepGeos = [], lavaGeos = [];
    const treePos = [], rockPos = [], ruinPos = [];
    for (let row = 0; row < map.h; row++) for (let col = 0; col < map.w; col++) {
      const h = map.hexes[col + row * map.w];
      const { q, r } = offsetToAxial(col, row);
      const p = toPixel(q, r);
      const T = TERRAIN[h.t];
      const top = hexTop(map, q, r);
      if (!LAND) {
        // sink the column just under the Kenney tile so the two top faces never z-fight
        const colTop = assets.models['t-grass'] && !T.water ? top - 0.1 : top;
        const height = colTop + 1.2;
        const g = new THREE.CylinderGeometry(0.985, 0.985, height, 6, 1);
        g.rotateY(Math.PI / 6);
        g.translate(p.x, colTop - height / 2, p.z);
        // vertex colours: top face terrain tint, sides darker
        const n = g.attributes.position.count;
        const cols = new Float32Array(n * 3);
        const Ph = h.b ? palette(h.b) : P; // region maps mix biomes per hex
        const base = new THREE.Color(T.water ? 0x1a2a30 : Ph[h.t] ?? Ph.clear);
        const jitter = (rng() - 0.5) * 0.08;
        for (let i = 0; i < n; i++) {
          const y = g.attributes.position.getY(i);
          const isTop = y > colTop - 0.001;
          color.copy(isTop ? base : new THREE.Color(Ph.side)).offsetHSL(0, 0, isTop ? jitter + h.e * 0.025 : -0.02 + h.e * 0.02);
          cols[i * 3] = color.r; cols[i * 3 + 1] = color.g; cols[i * 3 + 2] = color.b;
        }
        g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
        geos.push(g.toNonIndexed ? g.toNonIndexed() : g);
      }
      tops.push({ q, r, x: p.x, z: p.z, y: top });
      if (T.water) {
        const wg = new THREE.ShapeGeometry(hexShape(0.99)); wg.rotateX(-Math.PI / 2); wg.translate(p.x, BASE + h.e * LEVEL + 0.01, p.z); // just over the tile top
        (T.water === 2 ? deepGeos : waterGeos).push(wg);
      }
      if (h.t === 'lava' && LAND) lavaGeos.push(this.lavaPool(p, rng));
      else if (h.t === 'lava') {
        const lg = new THREE.ShapeGeometry(hexShape(0.8)); lg.rotateX(-Math.PI / 2); lg.translate(p.x, top + 0.02, p.z);
        lavaGeos.push(lg);
      }
      if (T.woods && LAND) {
        // a real forest: trees spread over the whole hex (a little room in the middle for a
        // mech), spaced so crowns don't merge into one blob; heavy woods twice as thick
        const want = (T.woods === 2 ? 16 : 8) * (effectiveQuality() === 'high' ? 1 : 0.75), here = [];
        for (let tries = 0; tries < want * 8 && here.length < want; tries++) {
          const a = rng() * Math.PI * 2, d = 0.22 + Math.sqrt(rng()) * 0.66;
          const x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d;
          if (here.some((t) => Math.hypot(t.x - x, t.z - z) < (T.woods === 2 ? 0.2 : 0.26))) continue;
          here.push({ x, y: top, z, s: (T.woods === 2 ? 0.95 : 0.8) * (0.65 + rng() * 0.6), rot: rng() * 6.3, alt: rng() < 0.35 });
        }
        treePos.push(...here);
      } else if (T.woods) {
        const count = assets.models['t-forest'] && !LAND ? (T.woods === 2 ? 2 : 0) : (T.woods === 2 ? 5 : 3);
        for (let i = 0; i < count; i++) {
          const a = rng() * Math.PI * 2, d = 0.25 + rng() * 0.5;
          treePos.push({ x: p.x + Math.cos(a) * d, y: top, z: p.z + Math.sin(a) * d, s: (T.woods === 2 ? 0.95 : 0.75) * (0.75 + rng() * 0.5), rot: rng() * 6.3, alt: rng() < 0.35 });
        }
      }
      if (h.t === 'rough') {
        const city = (h.b || map.biome) === 'city';
        for (let i = 0; i < (city ? 1 : assets.models['t-stonerocks'] && !LAND ? 1 : 3); i++) {
          const a = rng() * Math.PI * 2, d = rng() * 0.5;
          (city ? ruinPos : rockPos).push({ x: p.x + Math.cos(a) * d, y: top, z: p.z + Math.sin(a) * d, s: 0.6 + rng() * 0.6, rot: rng() * 6.3 });
        }
      }
    }
    const terrainMat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: !LAND, roughness: 0.92, metalness: 0.05 });
    this.usingTiles = false;
    if (LAND) {
      const geo = this.buildSculpt(map, P);
      if (LAND) texturedGround(terrainMat);
      if (this.deco) hazeFade(terrainMat);
      this.terrain = new THREE.Mesh(geo, terrainMat);
      for (const list of [treePos, rockPos, ruinPos]) for (const t of list) t.y = this.groundAt(t.x, t.z) - 0.04;
      // no trees clinging to cliff faces
      const flat = (t) => { const e = 0.12; return Math.abs(this.groundAt(t.x + e, t.z) - this.groundAt(t.x - e, t.z)) + Math.abs(this.groundAt(t.x, t.z + e) - this.groundAt(t.x, t.z - e)) < 0.22; };
      if (LAND) { const keep = treePos.filter(flat); treePos.length = 0; treePos.push(...keep); }
    } else {
      const merged = mergeGeometries(geos.map((g) => { if (g.index) g = g.toNonIndexed(); g.deleteAttribute('uv'); return g; }));
      geos.forEach((g) => g.dispose());
      this.terrain = new THREE.Mesh(merged, terrainMat);
      this.buildTiles(map, tops);
      this.buildEdges(map, tops);
    }
    this.terrain.receiveShadow = true;
    this.terrain.castShadow = true;
    this.root.add(this.terrain);
    this.tops = tops;

    // neon grid: hex outlines on top faces
    const lp = [];
    for (const t of tops) {
      for (let i = 0; i < 6; i++) {
        const a1 = (Math.PI / 3) * i, a2 = (Math.PI / 3) * (i + 1);
        if (LAND) {
          // follow the ground over slopes, a few steps per edge
          const N = 5;
          for (let k = 0; k < N; k++) {
            const pt = (f) => { const a = Math.cos(a1) * (1 - f) + Math.cos(a2) * f, b = Math.sin(a1) * (1 - f) + Math.sin(a2) * f; const x = t.x + a, z = t.z + b; return [x, this.groundAt(x, z) + 0.03, z]; };
            lp.push(...pt(k / N), ...pt((k + 1) / N));
          }
          continue;
        }
        lp.push(t.x + Math.cos(a1) * 0.97, t.y + 0.012, t.z + Math.sin(a1) * 0.97, t.x + Math.cos(a2) * 0.97, t.y + 0.012, t.z + Math.sin(a2) * 0.97);
      }
    }
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3));
    // dark map lines on bright ground, glowing lines on dark ground
    const darkLines = map.biome !== 'volcanic';
    this.grid = new THREE.LineSegments(lg, new THREE.LineBasicMaterial(darkLines
      ? { color: 0x2a1a08, transparent: true, opacity: 0.38, depthWrite: false }
      : { color: atmos(map.biome).grid, transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.root.add(this.grid);

    // water always gets its own surface so it reads as water on every biome:
    // light blue for shallow, dark blue for deep
    const waterMesh = (geos, color, opacity, glow) => {
      if (!geos.length) return null;
      const m = new THREE.Mesh(mergeGeometries(geos), new THREE.MeshStandardMaterial({ color, transparent: true, opacity, roughness: 0.12, metalness: 0.25, emissive: glow, emissiveIntensity: 0.4, depthWrite: false }));
      m.renderOrder = 1;
      this.root.add(m);
      return m;
    };
    if (LAND) {
      // One sheet of water over the whole board, just under level-0 ground: it shows only where
      // the ground dips into a basin, so shorelines follow the land instead of hex edges.
      this.water2 = null; this.water = null;
      // tiles under every water hex and its neighbours (they fit edge to edge, so no overlaps);
      // land in the neighbours sits above the sheet and hides it
      const atH = (q, r) => { const row = r + (q - (q & 1)) / 2; return q < 0 || row < 0 || q >= map.w || row >= map.h ? null : map.hexes[q + row * map.w]; };
      const cover = new Map();
      for (const t of tops) if (TERRAIN[atH(t.q, t.r).t].water) for (const [dq, dr] of [[0, 0], ...DIRS]) { const q = t.q + dq, r = t.r + dr; if (atH(q, r)) cover.set(key(q, r), [q, r]); }
      if (cover.size) {
        const g = mergeGeometries([...cover.values()].map(([q, r]) => { const p = toPixel(q, r); return new THREE.ShapeGeometry(hexShape(1.0)).rotateX(-Math.PI / 2).translate(p.x, BASE - 0.06, p.z); }));
        this.water = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x3f86b8, transparent: true, opacity: 0.72, roughness: 0.08, metalness: 0.3, emissive: 0x0a3a60, emissiveIntensity: 0.35, depthWrite: false }));
        this.water.renderOrder = 1;
        this.root.add(this.water);
      }
    } else {
      this.water = waterMesh(waterGeos, 0x4fa6dc, 0.62, 0x0c4a78);
      this.water2 = waterMesh(deepGeos, 0x163f7c, 0.82, 0x061f44);
    }
    if (lavaGeos.length) {
      this.lava = new THREE.Mesh(mergeGeometries(lavaGeos), new THREE.MeshBasicMaterial({ color: 0xff5a1a }));
      this.root.add(this.lava);
    } else this.lava = null;

    this.buildProps(treePos, rockPos, ruinPos, P, map.biome);
    if (this.deco) this.buildMargin(map, P);
    if (LAND && this.scatter) this.buildScatter(map, P);
    if (this.deco) {
      const At0 = atmos(map.biome), bx = 1.5 * (map.w - 1), bz = Math.sqrt(3) * map.h;
      FADE_U.uRect.value.set(-1, -0.87, bx + 1, bz);
      FADE_U.uHaze.value.set(At0.fog);
      FADE_U.uFade.value.set(1.5 * this.deco.Mc - 0.5, Math.sqrt(3) * this.deco.Mr - 0.9); // full haze at the far rim on each side
    }
    this.buildSkirt(map, P);
    this.buildSky(P);
    const At = atmos(map.biome);
    this.view.scene.fog.color.set(At.fog);
    this.view.scene.fog.density = At.haze;
    this.view.renderer.setClearColor(At.fog);
    this.view.setLighting(At);

    // overlays
    this.overlay = new THREE.InstancedMesh(new THREE.ShapeGeometry(hexShape(0.88)).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.5, depthWrite: false, toneMapped: false }), tops.length);
    // bright outline ring per highlighted hex
    // Opaque pass, no depth test, drawn after terrain/trees (order 1) but before mechs (order 2):
    // visible through forest canopies, hidden behind mechs.
    this.overlayRing = new THREE.InstancedMesh(hexRingGeo(0.9, 0.07), new THREE.MeshBasicMaterial({ depthWrite: false, depthTest: false, toneMapped: false }), tops.length);
    this.overlayRing.count = 0;
    this.overlayRing.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(tops.length * 3), 3);
    this.overlayRing.renderOrder = 1;
    this.overlay.frustumCulled = false;
    this.overlayRing.frustumCulled = false;
    this.root.add(this.overlayRing);
    this.overlay.count = 0;
    this.overlay.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(tops.length * 3), 3);
    this.overlay.renderOrder = 2;
    this.root.add(this.overlay);
    this.pathGroup = new THREE.Group(); this.root.add(this.pathGroup);
    this.markGroup = new THREE.Group(); this.root.add(this.markGroup);
    this.guideGroup = new THREE.Group(); this.root.add(this.guideGroup);
    this.arcGroup = new THREE.Group(); this.root.add(this.arcGroup);

    // camera bounds
    const minX = 0, maxX = 1.5 * (map.w - 1);
    const maxZ = Math.sqrt(3) * map.h;
    this.view.rig.setBounds(minX - 2, maxX + 2, -2, maxZ + 1);
    this.view.rig.groundAt = LAND ? (x, z) => this.groundAt(x, z) : null;
    this.center = new THREE.Vector3(maxX / 2, 0, maxZ / 2);
    // sun shadow covers the map
    const sun = this.view.sun;
    const span = Math.max(maxX, maxZ) * 0.6 + 4;
    Object.assign(sun.shadow.camera, { left: -span, right: span, top: span, bottom: -span, near: 1, far: 200 });
    sun.shadow.camera.updateProjectionMatrix();
    sun.target.position.copy(this.center);
    sun.position.copy(this.center).add(new THREE.Vector3(-25, 45, 18));
  }

  // One continuous landscape: each hex keeps a flat middle (where a mech stands) and the
  // ground runs smoothly into its neighbours; big drops become rocky slopes with strata.
  groundAt(x, z) { return this.sampleGround(x, z).y; }
  sampleGround(x, z) {
    const map = this.map, R = 1.18;
    const D = this.deco;
    const at = (q, r) => { const row = r + (q - (q & 1)) / 2; return q < 0 || row < 0 || q >= map.w || row >= map.h ? (D ? D.get(q, row) : null) : map.hexes[q + row * map.w]; };
    const c = fromPixel(x, z);
    let sw = 0, sy = 0, wOwn = 0, lo = Infinity, hi = -Infinity, wet = false, cr = 0, cg = 0, cb = 0;
    for (const [dq, dr] of [[0, 0], ...DIRS]) {
      const q = c.q + dq, r = c.r + dr, p = toPixel(q, r);
      const d = Math.hypot(x - p.x, z - p.z);
      if (d >= R) continue;
      const w = (1 - d / R) ** 2;
      const hx = at(q, r);
      const y = hx ? topOf(hx) : -1.1; // off the map: the board edge falls away
      if (!hx || TERRAIN[hx.t].water) wet = true;
      // ground colours fade into each other the same way the heights do
      const gc = this.groundColor(hx);
      cr += w * gc.r; cg += w * gc.g; cb += w * gc.b;
      sw += w; sy += w * y; if (!dq && !dr) wOwn = w;
      lo = Math.min(lo, y); hi = Math.max(hi, y);
    }
    const mix = sw ? 1 - wOwn / sw : 0; // 0 in a hex's flat middle, about 0.5 on the border
    const steep = hi - lo;
    let y = sw ? sy / sw : -1.1;
    if (LAND && !wet) {
      // Terraces: the ground holds flat at each level and drops in a short cliff between
      // levels. Noise moves where each cliff runs, so edges wander instead of tracing hexes.
      const u = Math.min((hi - BASE) / LEVEL, Math.max((lo - BASE) / LEVEL, (y - BASE) / LEVEL + (vnoise(x * 1.1 + 4, z * 1.1) - 0.5) * 0.75 * mix + (vnoise(x * 3.7, z * 3.7 + 2) - 0.5) * 0.18 * mix));
      const f = Math.floor(u), fr = u - f;
      // steep cliff in the middle, with a gentler apron of scree at its foot
      const k = Math.min(1, Math.max(0, (fr - 0.3) / 0.36));
      const a = Math.min(1, fr / 0.3), step = 0.12 * a * a + 0.88 * k * k * (3 - 2 * k);
      y = BASE + (f + step) * LEVEL + (vnoise(x * 5.1, z * 5.1) - 0.5) * 0.08 * mix;
    } else {
      y += (vnoise(x * 1.6, z * 1.6) - 0.5) * 0.55 * mix * Math.min(2.2, steep) + (vnoise(x * 4.3 + 9, z * 4.3) - 0.5) * 0.05 * mix;
    }
    return { y, hex: at(c.q, c.r), mix, steep, wet, col: sw ? [cr / sw, cg / sw, cb / sw] : null };
  }
  groundColor(h) {
    this._gc = this._gc || new Map();
    const k = h ? h.t + '|' + (h.b || '') : 'edge';
    if (!this._gc.has(k)) {
      const Ph = h?.b ? palette(h.b) : this.P;
      const T = h ? TERRAIN[h.t] : null;
      this._gc.set(k, new THREE.Color(!h ? Ph.side : T.water ? 0x6a6250 : Ph[h.t] ?? Ph.clear));
    }
    return this._gc.get(k);
  }
  buildSculpt(map, P) {
    this._gc = new Map(); // colours belong to this map's biome
    const S = effectiveQuality() === 'high' ? 0.11 : 0.14, maxX = 1.5 * (map.w - 1), maxZ = Math.sqrt(3) * map.h;
    const x0 = -1.3, z0 = -1.3, nx = Math.ceil((maxX + 2.6) / S) + 1, nz = Math.ceil((maxZ + 1.6) / S) + 1;
    const pos = new Float32Array(nx * nz * 3), info = [];
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      // stagger alternate rows so the triangles don't line up into streaks
      const x = x0 + i * S + (j & 1) * S * 0.5, z = z0 + j * S;
      const g = this.sampleGround(x, z);
      const k = (j * nx + i) * 3;
      pos[k] = x; pos[k + 1] = g.y; pos[k + 2] = z;
      info.push(g);
    }
    const idx = [];
    for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
      if (j & 1) idx.push(a, c, b, b, c, d); else idx.push(a, c, d, a, d, b);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const nrm = geo.attributes.normal, cols = new Float32Array(nx * nz * 3), rockW = new Float32Array(nx * nz);
    const c = new THREE.Color(), rock = new THREE.Color(), tmp = new THREE.Color();
    for (let v = 0; v < info.length; v++) {
      const g = info[v], y = pos[v * 3 + 1], x = pos[v * 3], z = pos[v * 3 + 2];
      const h = g.hex, Ph = h?.b ? palette(h.b) : P;
      const T = h ? TERRAIN[h.t] : null;
      if (g.col) c.setRGB(g.col[0], g.col[1], g.col[2]); else c.set(!h ? Ph.side : T.water ? 0x6a6250 : Ph[h.t] ?? Ph.clear);
      // higher ground lighter and drier, valleys darker, so height reads at a glance
      c.offsetHSL(h ? -h.e * 0.012 : 0, h ? -h.e * 0.03 : 0, (vnoise(x * 2.2, z * 2.2) - 0.5) * 0.08 + (y - 0.25) * 0.045 - 0.03);
      if (LAND && g.wet && h) {
        // sandy banks at the waterline, darker silt as the bed gets deeper
        const depth = BASE - 0.06 - y;
        if (depth < 0 && depth > -0.12) c.lerp(tmp.set(0xc9b27e), 0.55 * (1 + depth / 0.12));
        else if (depth >= 0) c.lerp(tmp.set(0x3c4a40), Math.min(0.85, 0.35 + depth * 1.4));
      }
      // rock wherever the ground is steep, banded like sediment
      const slope = 1 - nrm.getY(v);
      const rk = Math.min(1, Math.max(0, (slope - 0.18) / 0.3)) * Math.min(1, g.steep / 0.6);
      rockW[v] = Math.min(1, Math.max(0, (slope - 0.14) / 0.26)) * Math.min(1, g.steep / 0.4);
      if (rk > 0) {
        // layered rock: bands a quarter of a level thick, each its own shade
        const yy = y + (vnoise(x * 0.9, z * 0.9) - 0.5) * 0.08, band = Math.floor(yy / (LEVEL / 4));
        rock.set(Ph.rock).lerp(tmp.set(Ph.side), 0.25).offsetHSL((hash3(band, 1, 2) - 0.5) * 0.03, -0.06, (hash3(band, 3, 5) - 0.5) * 0.16 + 0.05);
        c.lerp(rock, Math.min(1, rk * 1.4));
      }
      cols[v * 3] = c.r; cols[v * 3 + 1] = c.g; cols[v * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    if (LAND) {
      // Crevice shading: darker where the ground is hemmed in by higher ground (foot of a
      // cliff, narrow gaps, valleys), a touch brighter on exposed edges and ridges.
      const aw = new Float32Array(nx * nz * 2);
      const H = (i, j) => pos[(Math.min(nz - 1, Math.max(0, j)) * nx + Math.min(nx - 1, Math.max(0, i))) * 3 + 1];
      const ring = [];
      for (const r of [3, 7]) for (let a = 0; a < 8; a++) ring.push([Math.round(Math.cos(a * Math.PI / 4) * r), Math.round(Math.sin(a * Math.PI / 4) * r), r * S]);
      for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
        const v = j * nx + i, h = pos[v * 3 + 1];
        let occ = 0, ridge = 0;
        for (const [di, dj, d] of ring) { const dh = H(i + di, j + dj) - h; occ += Math.max(0, dh / Math.hypot(dh, d)); ridge += Math.max(0, -dh / Math.hypot(dh, d)); }
        occ /= ring.length; ridge /= ring.length;
        aw[v * 2] = rockW[v];
        aw[v * 2 + 1] = Math.min(1.15, (1 - 0.65 * occ * (1 - 0.7 * rockW[v])) * (1 + 0.25 * ridge)); // a cliff face isn't a crevice
      }
      geo.setAttribute('aw', new THREE.BufferAttribute(aw, 2));
      this.scatter = { pos, nrm, rockW, nx, nz, S, info };
    }
    return geo;
  }

  // Boulders piled at the foot of cliffs, loose rock on the slopes, tufts of grass on the flats.
  // Kept off the middle of every hex, where mechs stand.
  buildScatter(map, P) {
    const { pos, nrm, rockW, nx, nz, S, info } = this.scatter;
    const rng = makeRng(map.seed * 13 + 5);
    const H = (i, j) => pos[(Math.min(nz - 1, Math.max(0, j)) * nx + Math.min(nx - 1, Math.max(0, i))) * 3 + 1];
    const kinds = ['rock', 'rock2', 'rock_tall'].map((k) => meshOf(k)).filter(Boolean);
    const rocks = kinds.map(() => []), tufts = [];
    const tuftsHere = ['temperate', 'desert'].includes(map.biome); // grass and dry scrub; not on ash, snow or concrete
    const clearOfMechs = (x, z) => { const c = fromPixel(x, z), p = toPixel(c.q, c.r); return Math.hypot(x - p.x, z - p.z) > 0.52; };
    for (let j = 2; j < nz - 2; j++) for (let i = 2; i < nx - 2; i++) {
      const v = j * nx + i, g = info[v];
      if (!g.hex || TERRAIN[g.hex.t].water) continue;
      const x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2], ny = nrm.getY(v);
      let above = 0;
      for (const [di, dj] of [[3, 0], [-3, 0], [0, 3], [0, -3], [2, 2], [-2, 2], [2, -2], [-2, -2]]) above = Math.max(above, H(i + di, j + dj) - y);
      if (ny > 0.8 && above > LEVEL * 0.45 && rng() < 0.16 && clearOfMechs(x, z)) {
        const k = Math.floor(rng() * kinds.length);
        rocks[k].push({ x, y: y - 0.04, z, s: 0.28 + rng() * 0.34, rot: rng() * 6.3, tilt: (rng() - 0.5) * 0.5 });
      } else if (rockW[v] > 0.25 && rockW[v] < 0.8 && rng() < 0.025) {
        rocks[0].push({ x, y: y - 0.02, z, s: 0.1 + rng() * 0.1, rot: rng() * 6.3, tilt: rng() });
      } else if (tuftsHere && ny > 0.9 && !TERRAIN[g.hex.t].woods && rng() < 0.07) { // fewer on low quality anyway: its ground mesh is coarser
        tufts.push({ x: x + (rng() - 0.5) * S, y, z: z + (rng() - 0.5) * S, s: 0.5 + rng() * 0.7, rot: rng() * 6.3 });
      }
    }
    const dummy = new THREE.Object3D();
    const inst = (geo, mat, list) => {
      if (!list.length) return;
      const im = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach((t, n) => { dummy.position.set(t.x, t.y, t.z); dummy.rotation.set(t.tilt || 0, t.rot, (t.tilt || 0) * 0.6); dummy.scale.setScalar(t.s); dummy.updateMatrix(); im.setMatrixAt(n, dummy.matrix); });
      im.castShadow = true; im.receiveShadow = true;
      this.root.add(im);
    };
    // weathered grey stone that matches the cliffs
    kinds.forEach((m, k) => { const mt = m.material.clone(); mt.color = new THREE.Color(P.rock).lerp(new THREE.Color(0xa8a49c), 0.5); inst(m.geometry, mt, rocks[k]); });
    // a tuft: a low clump of short, wide blades, lit like the ground it grows from
    const blades = [];
    for (let b = 0; b < 6; b++) {
      const a = (b / 6) * Math.PI * 2 + b * 0.4, lean = 0.06 + (b % 3) * 0.02, h = 0.07 + (b % 3) * 0.03;
      const ox = Math.cos(a) * lean, oz = Math.sin(a) * lean, px = -Math.sin(a) * 0.03, pz = Math.cos(a) * 0.03;
      blades.push(-px, 0, -pz, px, 0, pz, ox, h, oz);
    }
    const tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.Float32BufferAttribute(blades, 3));
    tg.setAttribute('normal', new THREE.Float32BufferAttribute(blades.map((_, n) => (n % 3 === 1 ? 1 : 0)), 3));
    inst(tg, new THREE.MeshStandardMaterial({ color: new THREE.Color(P.clear).offsetHSL(0.015, 0.08, 0.05), roughness: 1, side: THREE.DoubleSide }), tufts);
  }

  // Line of sight made visible: a beam from the shooter's sensors toward the target. Where a
  // hill gets in the way the beam runs into it and stops at a red mark; a faint red dash
  // carries on to the target, and the hexes in the way glow red.
  clearSight() { if (!this.sightGroup) return; this.sightGroup.traverse((o) => { o.geometry?.dispose?.(); o.material?.dispose?.(); }); this.sightGroup.clear(); }
  showSightLine(state, a, b, opts = {}) {
    if (!this.sightGroup) { this.sightGroup = new THREE.Group(); this.root.add(this.sightGroup); }
    this.clearSight();
    const los = lineOfSight(state, a, b);
    const hexes = hexLine(a, b), n = hexes.length - 1;
    const eye = (u) => { const hx = this.map.hexes[u.q + (u.r + (u.q - (u.q & 1)) / 2) * this.map.w]; return BASE + (hx.e + (u.prone ? 0 : 1) - (TERRAIN[hx.t].water === 2 ? 1 : 0)) * LEVEL; };
    const pa = toPixel(a.q, a.r), pb = toPixel(b.q, b.r);
    const A = new THREE.Vector3(pa.x, eye(a), pa.z), B = new THREE.Vector3(pb.x, eye(b), pb.z);
    let tStop = 1;
    const blockers = [];
    if (!los.ok && !los.blockedAt) tStop = 0.04; // thick woods: no single spot, the whole line is out
    if (!los.ok && los.blockedAt) {
      const i = hexes.findIndex((h) => h.q === los.blockedAt.q && h.r === los.blockedAt.r);
      tStop = Math.max(0.05, (i - 0.5) / n);
      // every hex along the way that stands above the line
      for (let k = 1; k < n; k++) {
        const hx = hexes[k], e = this.map.hexes[hx.q + (hx.r + (hx.q - (hx.q & 1)) / 2) * this.map.w].e;
        const lineH = (eye(a) + (eye(b) - eye(a)) * (k / n) - BASE) / LEVEL;
        if (e > lineH) blockers.push(hx);
      }
    }
    const S = A.clone().lerp(B, tStop);
    const ok = los.ok, col = ok ? 0x39ff8f : 0x2ef6ff;
    const tube = (p, q, r, color, opacity, depth) => {
      const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.LineCurve3(p, q), 12, r, 8, false), new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthTest: depth, depthWrite: false, toneMapped: false }));
      m.renderOrder = depth ? 3 : 12;
      this.sightGroup.add(m);
      return m;
    };
    tube(A, S, 0.045, col, 0.95, true);
    tube(A, S, 0.11, col, 0.25, true);
    if (!ok) {
      // dashed ghost of the blocked part, seen through the hill
      const len = S.distanceTo(B), N = Math.max(2, Math.floor(len / 0.35));
      for (let k = 0; k < N; k += 1) {
        const p = S.clone().lerp(B, k / N), q = S.clone().lerp(B, Math.min(1, (k + 0.55) / N));
        tube(p, q, 0.03, 0xff3b5c, 0.7, false);
      }
      // impact mark where the sight line hits the ground
      if (los.blockedAt) {
      const mark = new THREE.Group();
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.16, 0.26, 24), new THREE.MeshBasicMaterial({ color: 0xff3b5c, side: THREE.DoubleSide, depthTest: false, transparent: true, toneMapped: false }));
      const bar = () => new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.09), new THREE.MeshBasicMaterial({ color: 0xff3b5c, side: THREE.DoubleSide, depthTest: false, transparent: true, toneMapped: false }));
      const x1 = bar(), x2 = bar(); x1.rotation.z = Math.PI / 4; x2.rotation.z = -Math.PI / 4;
      mark.add(ring, x1, x2);
      mark.position.copy(S);
      mark.userData.face = true;
      mark.traverse((o) => { o.renderOrder = 13; });
      this.sightGroup.add(mark);
      }
      if (opts.highlight !== false) this.setHighlights(blockers.map((h) => ({ q: h.q, r: h.r, color: 0xff3b5c })));
    }
    return { los, blockers };
  }

  // Height made visible without text: a pale lip along every edge where the
  // ground drops away (wider for a 2+ level drop) and a soft shadow on the low
  // side, so steps up and down read like contour lines.
  buildEdges(map, tops) {
    const at = (q, r) => { const row = r + (q - (q & 1)) / 2; return q < 0 || row < 0 || q >= map.w || row >= map.h ? null : map.hexes[q + row * map.w]; };
    const lvl = (h) => h.e - (TERRAIN[h.t].water ? 0.5 : 0);
    const lip = [], shade = [];
    const strip = (out, cx, cz, ux, uz, inset, width, y) => {
      // edge centre at (cx,cz), u points from the edge into the hex that owns the strip
      const px = -uz, pz = ux, half = 0.47;
      const a = [cx + ux * inset, cz + uz * inset], b = [cx + ux * (inset + width), cz + uz * (inset + width)];
      const sh = half - (inset + width) * 0.58; // the hex narrows inward
      out.push(a[0] - px * half, y, a[1] - pz * half, a[0] + px * half, y, a[1] + pz * half, b[0] + px * sh, y, b[1] + pz * sh,
        a[0] - px * half, y, a[1] - pz * half, b[0] + px * sh, y, b[1] + pz * sh, b[0] - px * sh, y, b[1] - pz * sh);
    };
    for (const t of tops) {
      const h = at(t.q, t.r);
      if (!h || TERRAIN[h.t].water) continue;
      for (const [dq, dr] of DIRS) {
        const n = at(t.q + dq, t.r + dr);
        if (!n) continue;
        const drop = lvl(h) - lvl(n);
        if (drop < 1) continue;
        const np = toPixel(t.q + dq, t.r + dr);
        const dx = np.x - t.x, dz = np.z - t.z, len = Math.hypot(dx, dz);
        const ux = dx / len, uz = dz / len, cx = (t.x + np.x) / 2, cz = (t.z + np.z) / 2;
        strip(lip, cx, cz, -ux, -uz, 0.015, drop >= 2 ? 0.1 : 0.06, t.y + 0.015);
        if (!TERRAIN[n.t].water) strip(shade, cx, cz, ux, uz, 0.0, 0.16, hexTop(map, t.q + dq, t.r + dr) + 0.012);
      }
    }
    const mk = (arr, color, opacity) => {
      if (!arr.length) return;
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, fog: true }));
      m.renderOrder = 2;
      this.root.add(m);
    };
    mk(lip, 0xf1ead2, 0.85);
    mk(shade, 0x000000, 0.28);
  }

  // Kenney hex tiles laid on top of each column (falls back to plain columns)
  buildTiles(map, tops) {
    const groups = new Map();
    for (const t of tops) {
      const h = map.hexes[(t.q) + (t.r + (t.q - (t.q & 1)) / 2) * map.w];
      const b = h.b || map.biome;
      const pick = TILE_CHOICE[b] || TILE_CHOICE.temperate;
      const k = pick[h.t] || pick.clear;
      if (!assets.models[k]) return; // assets missing: keep vertex-coloured columns
      const gk = k + '|' + b;
      if (!groups.has(gk)) groups.set(gk, []);
      groups.get(gk).push({ t, h });
    }
    const CM = { temperate: 'cm-verdant', desert: 'cm-desert', arctic: 'cm-snow', volcanic: 'cm-ash', city: 'cm-city' };
    const dummy = new THREE.Object3D();
    const S = Math.sqrt(3) * 0.985;
    this.tileMeshes = [];
    for (const [gk, list] of groups) {
      const [k, b] = gk.split('|');
      const cmKey = CM[b];
      const src = meshOf(k);
      let mat = src.material.clone();
      if (cmKey && assets.textures[cmKey]) mat.map = assets.textures[cmKey];
      mat.roughness = 0.85; mat.metalness = 0.05;
      const im = new THREE.InstancedMesh(src.geometry, mat, list.length);
      list.forEach(({ t, h }, i) => {
        const T = TERRAIN[h.t];
        const y = T.water ? BASE + h.e * LEVEL - (T.water === 2 ? 0.45 : 0.13) : t.y - 0.2 * 1.2; // deep beds sit lower
        dummy.position.set(t.x, y, t.z);
        dummy.rotation.set(0, Math.PI / 6 + (((t.q * 7 + t.r * 13) % 6) * Math.PI) / 3, 0);
        dummy.scale.set(S, 1.2, S);
        dummy.updateMatrix();
        im.setMatrixAt(i, dummy.matrix);
      });
      im.receiveShadow = true; im.castShadow = true;
      this.root.add(im);
      this.tileMeshes.push(im);
    }
    this.usingTiles = true;
  }

  buildProps(trees, rocks, ruins, P, biome) {
    const dummy = new THREE.Object3D();
    const place = (list, geo, mat, scaleFn) => {
      if (!list.length) return;
      const im = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach((t, i) => {
        dummy.position.set(t.x, t.y, t.z); dummy.rotation.set(0, t.rot, 0); dummy.scale.setScalar(scaleFn ? scaleFn(t) : t.s); dummy.updateMatrix();
        im.setMatrixAt(i, dummy.matrix);
      });
      im.castShadow = true; im.receiveShadow = true;
      this.root.add(im);
    };
    // Prefer downloaded prop models; fall back to procedural low-poly shapes.
    const treeKeys = { arctic: ['tree_snow', 'tree_snow2'], desert: ['cactus', 'cactus2'], volcanic: ['tree_dead', 'log'], city: ['tree2', 'tree'], temperate: ['tree', 'tree2', 'pine', 'tree_dark'] }[biome] || ['tree'];
    const m1 = assets.models[treeKeys[0]];
    if (m1 && LAND) {
      // batched: one instanced mesh per part of each tree model, so a forest costs a few draw calls
      const byKey = new Map();
      for (const t of trees) { const k = treeKeys[Math.floor(t.rot * 10) % treeKeys.length]; if (!assets.models[k]) continue; if (!byKey.has(k)) byKey.set(k, []); byKey.get(k).push(t); }
      const inst = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
      for (const [k, list] of byKey) {
        const model = assets.models[k];
        model.updateMatrixWorld(true);
        model.traverse((o) => {
          if (!o.isMesh) return;
          const im = new THREE.InstancedMesh(o.geometry, o.material, list.length);
          list.forEach((t, n) => {
            inst.compose(new THREE.Vector3(t.x, t.y, t.z), q.setFromAxisAngle(up, t.rot), new THREE.Vector3(t.s, t.s * (0.9 + (t.rot % 0.2)), t.s));
            im.setMatrixAt(n, inst.clone().multiply(o.matrixWorld));
          });
          im.castShadow = true; im.receiveShadow = true;
          this.root.add(im);
        });
      }
    } else if (m1) {
      for (const t of trees) {
        const src = assets.models[treeKeys[Math.floor(t.rot * 10) % treeKeys.length]] || m1;
        const o = cloneModel(src);
        o.position.set(t.x, t.y, t.z); o.rotation.y = t.rot; o.scale.multiplyScalar(t.s);
        this.root.add(o);
      }
    } else {
      const coneA = new THREE.ConeGeometry(0.28, 0.9, 6).translate(0, 0.7, 0);
      const trunk = new THREE.CylinderGeometry(0.05, 0.07, 0.3, 5).translate(0, 0.15, 0);
      const tg = mergeGeometries([coneA, trunk.toNonIndexed ? trunk : trunk].map((g) => (g.index ? g.toNonIndexed() : g)));
      const leafMat = new THREE.MeshStandardMaterial({ color: P.leaf, flatShading: true, roughness: 0.9 });
      place(trees.filter((t) => !t.alt), tg, leafMat);
      place(trees.filter((t) => t.alt), tg, new THREE.MeshStandardMaterial({ color: P.leaf2, flatShading: true, roughness: 0.9 }));
    }
    const rockM = assets.models.rock;
    if (rockM) {
      for (const t of rocks) { const o = cloneModel(assets.models[['rock', 'rock2', 'rock_tall'][Math.floor(t.rot * 10) % 3]] || rockM); o.position.set(t.x, t.y, t.z); o.rotation.y = t.rot; o.scale.multiplyScalar(t.s * 0.8); this.root.add(o); }
    } else {
      place(rocks, new THREE.DodecahedronGeometry(0.2, 0).translate(0, 0.1, 0), new THREE.MeshStandardMaterial({ color: P.rock, flatShading: true, roughness: 1 }));
    }
    if (ruins.length) {
      const ruinM = assets.models.ruin;
      if (ruinM) for (const t of ruins) { const o = cloneModel(ruinM); o.position.set(t.x, t.y, t.z); o.rotation.y = t.rot; o.scale.multiplyScalar(t.s); this.root.add(o); }
      else place(ruins, new THREE.BoxGeometry(0.6, 0.9, 0.6).translate(0, 0.45, 0), new THREE.MeshStandardMaterial({ color: 0x55586a, flatShading: true, roughness: 0.8, emissive: 0x220a33 }), (t) => t.s);
    }
  }
  // The surround: a coarse landscape mesh around the detailed board mesh, with sparse trees and
  // rocks, rivers carried on, all fading into the haze; plus a glowing line round the board.
  buildMargin(map, P) {
    const D = this.deco, S = 0.32;
    const maxX = 1.5 * (map.w - 1), maxZ = Math.sqrt(3) * map.h;
    const X0 = -1.5 * D.Mc, X1 = maxX + 1.5 * D.Mc, Z0 = -Math.sqrt(3) * D.Mr, Z1 = maxZ + Math.sqrt(3) * D.Mr;
    const fx0 = -1.3 + S, fx1 = maxX + 1.3 - S, fz0 = -1.3 + S, fz1 = maxZ + 0.3 - S; // inside the detailed mesh
    const inFine = (x, z) => x > fx0 && x < fx1 && z > fz0 && z < fz1;
    const nx = Math.ceil((X1 - X0) / S) + 1, nz = Math.ceil((Z1 - Z0) / S) + 1;
    const pos = new Float32Array(nx * nz * 3), info = new Array(nx * nz), inner = new Uint8Array(nx * nz);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const v = j * nx + i, x = X0 + i * S + (j & 1) * S * 0.5, z = Z0 + j * S;
      const g = this.sampleGround(x, z);
      inner[v] = inFine(x, z) ? 1 : 0;
      pos[v * 3] = x; pos[v * 3 + 1] = g.y - (inner[v] ? 0.06 : 0); pos[v * 3 + 2] = z;
      info[v] = g;
    }
    const idx = [];
    for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
      const tri = (p, q, r) => { if (!(inner[p] && inner[q] && inner[r])) idx.push(p, q, r); };
      if (j & 1) { tri(a, c, b); tri(b, c, d); } else { tri(a, c, d); tri(a, d, b); }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const nrm = geo.attributes.normal, cols = new Float32Array(nx * nz * 3), aw = new Float32Array(nx * nz * 2);
    const c = new THREE.Color(), rock = new THREE.Color(), tmp = new THREE.Color();
    for (let v = 0; v < info.length; v++) {
      const g = info[v], h = g.hex, Ph = h?.b ? palette(h.b) : P, y = pos[v * 3 + 1], x = pos[v * 3], z = pos[v * 3 + 2];
      if (g.col) c.setRGB(g.col[0], g.col[1], g.col[2]); else c.set(Ph.side);
      c.offsetHSL(h ? -h.e * 0.012 : 0, h ? -h.e * 0.03 : 0, (vnoise(x * 2.2, z * 2.2) - 0.5) * 0.08 + (y - 0.25) * 0.045 - 0.03);
      if (g.wet && h) { const depth = BASE - 0.06 - y; if (depth < 0 && depth > -0.12) c.lerp(tmp.set(0xc9b27e), 0.55 * (1 + depth / 0.12)); else if (depth >= 0) c.lerp(tmp.set(0x3c4a40), Math.min(0.85, 0.35 + depth * 1.4)); }
      const slope = 1 - nrm.getY(v), rw = Math.min(1, Math.max(0, (slope - 0.14) / 0.26)) * Math.min(1, g.steep / 0.4);
      if (rw > 0) { rock.set(Ph.rock).lerp(tmp.set(Ph.side), 0.25); c.lerp(rock, Math.min(1, rw * 1.2)); }
      cols[v * 3] = c.r; cols[v * 3 + 1] = c.g; cols[v * 3 + 2] = c.b;
      aw[v * 2] = rw; aw[v * 2 + 1] = 1;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    geo.setAttribute('aw', new THREE.BufferAttribute(aw, 2));
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0.05, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2 });
    texturedGround(mat); hazeFade(mat);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    this.root.add(mesh);

    // water, trees and rocks in the surround (thinner the further out)
    const rng = makeRng((map.seed || 1) * 31 + 7), trees = [], rocks = [], ruins = [], wet = [];
    for (let col = -D.Mc; col < map.w + D.Mc; col++) for (let row = -D.Mr; row < map.h + D.Mr; row++) {
      if (col >= 0 && row >= 0 && col < map.w && row < map.h) continue;
      const h = D.get(col, row); if (!h) continue;
      const { q, r } = offsetToAxial(col, row), p = toPixel(q, r), T = TERRAIN[h.t];
      if (T.water) { wet.push(p); continue; }
      // how far out, 0 at the board edge to 1 at the rim; past ~0.7 the haze hides small things
      const far = Math.max(col < 0 ? -col / D.Mc : col >= map.w ? (col - map.w + 1) / D.Mc : 0, row < 0 ? -row / D.Mr : row >= map.h ? (row - map.h + 1) / D.Mr : 0);
      if (far > 0.72) continue;
      const thin = 1 - far;
      if (T.woods) {
        const want = Math.round((T.woods === 2 ? 4 : 2) * thin * (effectiveQuality() === 'high' ? 1 : 0.6) + rng() * 0.5);
        for (let n = 0; n < want; n++) { const a = rng() * 6.283, dd = 0.15 + Math.sqrt(rng()) * 0.75; trees.push({ x: p.x + Math.cos(a) * dd, y: 0, z: p.z + Math.sin(a) * dd, s: (T.woods === 2 ? 0.95 : 0.8) * (0.65 + rng() * 0.6), rot: rng() * 6.3, alt: rng() < 0.35 }); }
      } else if (h.t === 'rough') {
        const a = rng() * 6.283, dd = rng() * 0.5;
        ((h.b || map.biome) === 'city' ? ruins : rocks).push({ x: p.x + Math.cos(a) * dd, y: 0, z: p.z + Math.sin(a) * dd, s: 0.6 + rng() * 0.6, rot: rng() * 6.3 });
      }
    }
    for (const list of [trees, rocks, ruins]) for (const t of list) t.y = this.groundAt(t.x, t.z) - 0.04;
    const before = this.root.children.length;
    this.buildProps(trees.filter((t) => { const e = 0.12; return Math.abs(this.groundAt(t.x + e, t.z) - this.groundAt(t.x - e, t.z)) + Math.abs(this.groundAt(t.x, t.z + e) - this.groundAt(t.x, t.z - e)) < 0.22; }), rocks, ruins, P, map.biome);
    for (const o of this.root.children.slice(before)) o.traverse((m) => { if (m.material) { m.material = hazeFade(m.material.clone()); m.castShadow = false; } });
    if (wet.length) {
      const g = mergeGeometries(wet.map((p) => new THREE.ShapeGeometry(hexShape(1.0)).rotateX(-Math.PI / 2).translate(p.x, BASE - 0.06, p.z)));
      const w = new THREE.Mesh(g, hazeFade(new THREE.MeshStandardMaterial({ color: 0x3f86b8, transparent: true, opacity: 0.72, roughness: 0.08, metalness: 0.3, emissive: 0x0a3a60, emissiveIntensity: 0.35, depthWrite: false })));
      w.renderOrder = 1;
      this.root.add(w);
    }
    this.buildBoundary(map);
  }

  // A soft glowing line round the playable hexes, laid on the ground.
  buildBoundary(map) {
    const At = atmos(map.biome), core = [], glow = [];
    const inBoard = (x, z) => { const h = fromPixel(x, z), row = h.r + (h.q - (h.q & 1)) / 2; return h.q >= 0 && row >= 0 && h.q < map.w && row < map.h; };
    const ribbon = (out, a, b, w, lift) => {
      const dx = b[0] - a[0], dz = b[2] - a[2], L = Math.hypot(dx, dz) || 1, px = -dz / L * w / 2, pz = dx / L * w / 2;
      out.push(a[0] - px, a[1] + lift, a[2] - pz, a[0] + px, a[1] + lift, a[2] + pz, b[0] + px, b[1] + lift, b[2] + pz,
        a[0] - px, a[1] + lift, a[2] - pz, b[0] + px, b[1] + lift, b[2] + pz, b[0] - px, b[1] + lift, b[2] - pz);
    };
    for (const t of this.tops) for (let i = 0; i < 6; i++) {
      const am = Math.PI / 6 + (Math.PI / 3) * i;
      if (inBoard(t.x + Math.cos(am) * Math.sqrt(3), t.z + Math.sin(am) * Math.sqrt(3))) continue;
      const a1 = (Math.PI / 3) * i, a2 = a1 + Math.PI / 3, K = 6;
      const pt = (f) => { const x = t.x + Math.cos(a1) * (1 - f) + Math.cos(a2) * f, z = t.z + Math.sin(a1) * (1 - f) + Math.sin(a2) * f; return [x, this.groundAt(x, z), z]; };
      for (let k = 0; k < K; k++) { const a = pt(k / K), b = pt((k + 1) / K); ribbon(core, a, b, 0.07, 0.05); ribbon(glow, a, b, 0.42, 0.04); }
    }
    const mk = (arr, opacity, order) => {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: At.grid, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2 }));
      m.renderOrder = order;
      this.root.add(m);
    };
    mk(glow, 0.22, 2); mk(core, 0.95, 3);
  }

  // Dark plinth under the map with a glowing rim
  buildSkirt(map, P) {
    const maxX = 1.5 * (map.w - 1), maxZ = Math.sqrt(3) * map.h;
    const At = atmos(map.biome);
    if (this.deco) {
      const floor = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), new THREE.MeshBasicMaterial({ color: At.fog, toneMapped: false }));
      floor.rotation.x = -Math.PI / 2; floor.position.set(maxX / 2, -1.2, maxZ / 2);
      this.root.add(floor);
      return;
    }
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshStandardMaterial({ color: At.ground, roughness: 1 }));
    plane.rotation.x = -Math.PI / 2; plane.position.set(maxX / 2, -1.0, maxZ / 2);
    this.root.add(plane);
    const grid = new THREE.GridHelper(400, 200, At.grid, At.grid);
    grid.material.transparent = true; grid.material.opacity = 0.05; grid.material.depthWrite = false;
    grid.position.set(maxX / 2, -0.98, maxZ / 2);
    this.root.add(grid);
  }
  // Hazy daylight sky: horizon dust band, sun glow, faint dust streaks
  buildSky(P) {
    void P;
    const At = atmos(this.map.biome);
    const geo = new THREE.SphereGeometry(300, 32, 16);
    const sunDir = new THREE.Vector3(-25, 45, 18).normalize();
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: new THREE.Color(At.sky[0]) }, bot: { value: new THREE.Color(At.sky[1]) }, sunC: { value: new THREE.Color(At.sun) }, sunD: { value: sunDir } },
      vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `uniform vec3 top; uniform vec3 bot; uniform vec3 sunC; uniform vec3 sunD; varying vec3 vP;
        float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
        void main(){
          float t = clamp(vP.y * 1.4 + 0.12, 0.0, 1.0);
          vec3 c = mix(bot, top, pow(t, 0.7));
          float s = max(dot(vP, sunD), 0.0);
          c += sunC * (pow(s, 600.0) * 1.5 + pow(s, 12.0) * 0.35);
          float dust = n(vec2(atan(vP.z, vP.x) * 6.0, vP.y * 18.0)) * smoothstep(0.35, 0.0, vP.y);
          c = mix(c, bot * 1.05, dust * 0.25);
          gl_FragColor = vec4(c, 1.0);
        }`,
    });
    this.view.scene.background = null;
    const sky = new THREE.Mesh(geo, mat);
    sky.position.copy(this.center || new THREE.Vector3());
    this.root.add(sky);
  }

  tick(dt) {
    this.time += dt;
    if (this.water) this.water.material.emissiveIntensity = 0.35 + Math.sin(this.time * 1.5) * 0.12;
    if (this.water2) this.water2.material.emissiveIntensity = 0.3 + Math.sin(this.time * 1.2 + 1) * 0.1;
    if (this.lava) this.lava.material.color.setHSL(0.04 + Math.sin(this.time * 2) * 0.012, 1, 0.5 + Math.sin(this.time * 3.1) * 0.06);
    if (this.overlay) this.overlay.material.opacity = 0.32 + Math.sin(this.time * 4) * 0.08;
    if (this.drape) this.drape.fill.material.opacity = 0.32 + Math.sin(this.time * 4) * 0.08;
    // terrain badges fade out as the view tilts toward the horizon, where they would stack into a wall
    if (this.labelGroup && this.labelsOn) {
      const k = Math.min(1, Math.max(0, (this.view.rig.pitch - 0.42) / 0.22));
      this.labelGroup.visible = k > 0.02;
      if (k !== this._lblK) { this._lblK = k; for (const m of labelCache.values()) m.opacity = k; }
    }
    for (const m of this.guideGroup.children) { m.rotation.y += dt * 1.5; const k = 1 + Math.sin(this.time * 5) * 0.08; m.scale.set(k, 1, k); }
    if (this.markGroup) for (const m of this.markGroup.children) if (m.userData.spin) m.rotation.y += dt * m.userData.spin;
    if (this.sightGroup) for (const m of this.sightGroup.children) if (m.userData.face) { m.quaternion.copy(this.view.camera.quaternion); const k = 1 + Math.sin(this.time * 6) * 0.1; m.scale.setScalar(k); }
  }

  // ---------------------------------------------------------------- picking
  // prefer(hex): optional test for hexes worth choosing (e.g. ones you can move to). On the
  // landscape a tap that lands on a cliff face may be meant for a hex hidden behind it: then
  // the first preferred hex whose ground the tap passes over wins.
  pick(x, y, prefer = null) {
    const { ray } = this.view.groundPoint(x, y);
    if (LAND && prefer) {
      const pt = this.marchRay(ray.ray);
      const first = pt && fromPixel(pt.x, pt.z);
      if (first && !prefer(first)) {
        const alt = this.hiddenUnder(ray.ray, prefer);
        if (alt) return alt;
      }
    }
    let pt = LAND ? this.marchRay(ray.ray) : ray.intersectObject(this.terrain, false)[0]?.point;
    if (!pt) pt = this.view.groundPoint(x, y, BASE).point;
    if (!pt) return null;
    const h = fromPixel(pt.x, pt.z);
    const o = { col: h.q, row: h.r + (h.q - (h.q & 1)) / 2 };
    if (o.col < 0 || o.row < 0 || o.col >= this.map.w || o.row >= this.map.h) return null;
    return h;
  }

  // Where a ray first meets the landscape: step down it from above the highest ground until it
  // dips below the surface, then narrow in on the crossing.
  marchRay(ray) {
    const o = ray.origin, d = ray.direction;
    if (d.y >= -1e-4) return null;
    const below = (t) => o.y + d.y * t <= this.groundAt(o.x + d.x * t, o.z + d.z * t);
    const step = 0.07, end = (o.y + 1.3) / -d.y;
    for (let t = Math.max(0, (o.y - (BASE + 3.6 * LEVEL)) / -d.y); t < end; t += step) {
      if (!below(t)) continue;
      let a = t - step, b = t;
      for (let i = 0; i < 8; i++) { const m = (a + b) / 2; if (below(m)) b = m; else a = m; }
      return new THREE.Vector3(o.x + d.x * b, o.y + d.y * b, o.z + d.z * b);
    }
    return null;
  }

  // A magma pool with a ragged edge, laid over the ground of its hex.
  lavaPool(p, rng) {
    const N = 28, ph = rng() * 10, pts = [];
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2, r = 0.62 + (vnoise(Math.cos(a) * 1.6 + ph, Math.sin(a) * 1.6) - 0.5) * 0.36;
      const x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r;
      pts.push(x, this.groundAt(x, z) + 0.03, z);
    }
    const pos = [p.x, this.groundAt(p.x, p.z) + 0.03, p.z, ...pts], idx = [];
    for (let i = 0; i < N; i++) idx.push(0, 1 + ((i + 1) % N), 1 + i);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
    return g;
  }

  // Hexes whose flat middle the ray passes through (in or behind the ground), nearest first.
  hiddenUnder(ray, prefer) {
    const o = ray.origin, d = ray.direction;
    if (d.y >= -1e-4) return null;
    const seen = new Set();
    for (let t = Math.max(0, (o.y - (BASE + 3.6 * LEVEL)) / -d.y), end = (o.y + 1.3) / -d.y; t < end; t += 0.05) {
      const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t;
      const h = fromPixel(x, z), k = key(h.q, h.r);
      if (seen.has(k)) continue;
      const p = toPixel(h.q, h.r), row = h.r + (h.q - (h.q & 1)) / 2;
      if (h.q < 0 || row < 0 || h.q >= this.map.w || row >= this.map.h) continue;
      if (Math.hypot(x - p.x, z - p.z) > 0.6 || Math.abs(y - hexTop(this.map, h.q, h.r)) > 0.35) continue;
      seen.add(k);
      if (prefer(h)) return h;
    }
    return null;
  }

  // ---------------------------------------------------------------- overlays
  // list: [{ q, r, color }]
  setHighlights(list) {
    if (!this.overlay) return;
    if (LAND) return this.drapeHighlights(list);
    const dummy = new THREE.Object3D();
    const c = new THREE.Color();
    let i = 0;
    for (const h of list) {
      if (i >= this.overlay.instanceMatrix.count) break;
      const w = hexWorld(this.map, h.q, h.r);
      dummy.position.set(w.x, w.y + 0.03, w.z); dummy.updateMatrix();
      this.overlay.setMatrixAt(i, dummy.matrix);
      this.overlay.setColorAt(i, c.set(h.color));
      this.overlayRing.setMatrixAt(i, dummy.matrix);
      this.overlayRing.setColorAt(i, c.set(h.color));
      i++;
    }
    this.overlay.count = i;
    this.overlayRing.count = i;
    this.overlay.instanceMatrix.needsUpdate = true;
    this.overlayRing.instanceMatrix.needsUpdate = true;
    if (this.overlay.instanceColor) this.overlay.instanceColor.needsUpdate = true;
    if (this.overlayRing.instanceColor) this.overlayRing.instanceColor.needsUpdate = true;
  }
  // On the landscape the highlights are laid over the ground itself (a fill and an outline that
  // follow every slope), rebuilt whenever the set changes.
  drapeHighlights(list) {
    if (!this.drape) {
      const fill = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.5, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2 }));
      const ring = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ vertexColors: true, depthWrite: false, depthTest: false, toneMapped: false }));
      fill.renderOrder = 2; ring.renderOrder = 1; fill.frustumCulled = ring.frustumCulled = false;
      this.root.add(fill, ring);
      this.drape = { fill, ring, cache: new Map() };
    }
    const D = this.drape, K = 4; // points per hex edge
    const fp = [], fc = [], rp = [], rc = [], c = new THREE.Color();
    // one outline of a hex at radius r, sampled K times per edge, lifted just off the ground
    const outline = (h, r, lift) => {
      const p = toPixel(h.q, h.r), pts = [];
      for (let e = 0; e < 6; e++) for (let k = 0; k < K; k++) {
        const a1 = (Math.PI / 3) * e, a2 = (Math.PI / 3) * (e + 1), t = k / K;
        const x = p.x + (Math.cos(a1) * (1 - t) + Math.cos(a2) * t) * r, z = p.z + (Math.sin(a1) * (1 - t) + Math.sin(a2) * t) * r;
        pts.push([x, this.groundAt(x, z) + lift, z]);
      }
      return pts;
    };
    for (const h of list) {
      const k = key(h.q, h.r);
      if (!D.cache.has(k)) {
        const p = toPixel(h.q, h.r);
        D.cache.set(k, { mid: [p.x, this.groundAt(p.x, p.z) + 0.05, p.z], inner: outline(h, 0.5, 0.05), outer: outline(h, 0.86, 0.05), r1: outline(h, 0.81, 0.07), r2: outline(h, 0.91, 0.07) });
      }
      const g = D.cache.get(k), n = g.outer.length;
      c.set(h.color);
      const push = (arr, cols, ...v) => { for (const q of v) { arr.push(q[0], q[1], q[2]); cols.push(c.r, c.g, c.b); } };
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        push(fp, fc, g.mid, g.inner[j], g.inner[i]);
        push(fp, fc, g.inner[i], g.inner[j], g.outer[j], g.inner[i], g.outer[j], g.outer[i]);
        push(rp, rc, g.r1[i], g.r1[j], g.r2[j], g.r1[i], g.r2[j], g.r2[i]);
      }
    }
    const set = (mesh, pos, col) => {
      mesh.geometry.dispose();
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      mesh.geometry = geo;
      mesh.material.side = THREE.DoubleSide;
    };
    set(D.fill, fp, fc); set(D.ring, rp, rc);
  }
  clearPath() { this.pathGroup.traverse((o) => { o.geometry?.dispose?.(); o.material?.dispose?.(); }); this.pathGroup.clear(); }
  // path: [{q,r,f}], with optional facing arrows at the end
  showPath(path, color = 0x2ef6ff, facings = null, chosen = null) {
    this.clearPath();
    if (!path || !path.length) return;
    const pts = path.map((p) => hexWorld(this.map, p.q, p.r).add(new THREE.Vector3(0, 0.12, 0)));
    if (pts.length > 1) {
      const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.1);
      const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, Math.max(8, pts.length * 6), 0.05, 6, false), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false }));
      this.pathGroup.add(tube);
    }
    const end = path[path.length - 1];
    const ew = hexWorld(this.map, end.q, end.r);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.78, 6).rotateX(-Math.PI / 2).rotateY(Math.PI / 6), new THREE.MeshBasicMaterial({ color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    ring.position.copy(ew).y += 0.06;
    this.pathGroup.add(ring);
    const fs = facings || [end.f];
    for (const f of fs) {
      const sel = f === (chosen ?? end.f);
      const arrow = new THREE.Mesh(new THREE.ConeGeometry(sel ? 0.2 : 0.13, sel ? 0.42 : 0.3, 3), new THREE.MeshBasicMaterial({ color: sel ? 0xffffff : color, transparent: true, opacity: sel ? 1 : 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
      const d = DIRS[f]; const v = toPixel(d[0], d[1]); const len = Math.hypot(v.x, v.z);
      arrow.rotation.x = Math.PI / 2;
      const yaw = Math.atan2(v.x, v.z);
      const g = new THREE.Group(); g.add(arrow); g.rotation.y = yaw;
      arrow.position.z = 0.62;
      g.position.copy(ew).y += 0.2;
      this.pathGroup.add(g);
      void len;
    }
    onTop(this.pathGroup);
  }
  clearMarks() { this.clearSight(); this.markGroup.traverse((o) => { o.geometry?.dispose?.(); o.material?.dispose?.(); }); this.markGroup.clear(); }
  // Ground ring + line from attacker to target, coloured by whether it can be shot
  showTargetLine(a, b, color = 0xff3b5c) {
    const pa = hexWorld(this.map, a.q, a.r).add(new THREE.Vector3(0, 1.0, 0));
    const pb = hexWorld(this.map, b.q, b.r).add(new THREE.Vector3(0, 1.0, 0));
    const g = new THREE.BufferGeometry().setFromPoints([pa, pb]);
    const line = new THREE.Line(g, new THREE.LineDashedMaterial({ color, dashSize: 0.3, gapSize: 0.15, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    line.computeLineDistances();
    this.markGroup.add(line);
    onTop(line);
  }
  markHex(q, r, color = 0xff3df2, spin = 0.8, size = 1) {
    const m = new THREE.Mesh(new THREE.RingGeometry(0.75 * size, 0.92 * size, 6).rotateX(-Math.PI / 2).rotateY(Math.PI / 6), new THREE.MeshBasicMaterial({ color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    m.position.copy(hexWorld(this.map, q, r)).y += 0.05;
    m.userData.spin = spin;
    this.markGroup.add(m);
    onTop(m);
    return m;
  }
  // Firing arc overlay: front arc (green, 120°) and optional arm arcs (amber, out to ±150°).
  // Drawn in the opaque pass under mechs (renderOrder 1, no depth test) so terrain never hides it.
  showArc(q, r, facing, arms = false) {
    this.clearArc();
    if (!this.map) return;
    const w = hexWorld(this.map, q, r);
    const R = 7.5;
    const H = facing * 60;
    const mk = (geo, color) => { const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, depthTest: false, depthWrite: false, toneMapped: false, side: THREE.DoubleSide })); m.renderOrder = 1; return m; };
    const deg = Math.PI / 180;
    const edge = (h, color, len = R) => {
      const g = new THREE.PlaneGeometry(0.06, len - 0.9).translate(0, (len + 0.9) / 2, 0).rotateX(-Math.PI / 2); // along -z
      const m = mk(g, color);
      m.rotation.y = -h * deg;
      return m;
    };
    const arc = (h0, h1, color, radius = R) => mk(new THREE.RingGeometry(radius - 0.04, radius + 0.04, 40, 1, (90 - h1) * deg, (h1 - h0) * deg).rotateX(-Math.PI / 2), color);
    const g = new THREE.Group();
    g.add(edge(H - 60, 0x39ff8f), edge(H + 60, 0x39ff8f), arc(H - 60, H + 60, 0x39ff8f));
    if (arms) g.add(edge(H - 150, 0xffb42e, R * 0.7), edge(H + 150, 0xffb42e, R * 0.7), arc(H + 60, H + 150, 0xffb42e, R * 0.7), arc(H - 150, H - 60, 0xffb42e, R * 0.7));
    g.position.copy(w).y += 0.08;
    this.arcGroup.add(g);
  }
  clearArc() { this.arcGroup?.traverse((o) => { o.geometry?.dispose?.(); o.material?.dispose?.(); }); this.arcGroup?.clear(); }

  // Tutorial guide: a pulsing beacon over one hex (not cleared by battle redraws)
  setGuide(q, r, color = 0xffd23e) {
    this.guideGroup.traverse((o) => { o.geometry?.dispose?.(); o.material?.dispose?.(); });
    this.guideGroup.clear();
    if (q === null || q === undefined || !this.map) return;
    const w = hexWorld(this.map, q, r);
    const g = new THREE.Group();
    const ring = new THREE.Mesh(hexRingGeo(0.95, 0.12).rotateY(Math.PI / 6), new THREE.MeshBasicMaterial({ color, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 3, 6, 1, true).translate(0, 1.5, 0), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.45, depthWrite: false, blending: THREE.AdditiveBlending }));
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.25, 0.5, 4).rotateX(Math.PI).translate(0, 2.2, 0), new THREE.MeshBasicMaterial({ color, toneMapped: false }));
    g.add(ring, beam, tip);
    ring.renderOrder = 12;
    g.position.copy(w).y += 0.06;
    this.guideGroup.add(g);
  }
  setGridVisible(v) { if (this.grid) this.grid.visible = v; }
  // Terrain labels: a badge on every hex that isn't plain ground, with its
  // type and MP to enter (plain ground and pavement get none).
  setTerrainLabels(on) {
    this.labelsOn = on;
    if (this.labelGroup && this.labelGroup.parent !== this.root) this.labelGroup = null; // map rebuilt
    if (!on) { if (this.labelGroup) this.labelGroup.visible = false; return; }
    if (!this.labelGroup) {
      this.labelGroup = new THREE.Group();
      this.root.add(this.labelGroup);
      const map = this.map;
      for (let row = 0; row < map.h; row++) for (let col = 0; col < map.w; col++) {
        const h = map.hexes[col + row * map.w];
        if (h.t === 'clear' || h.t === 'pave') continue; // height shows as cliff lips, not text
        const { q, r } = offsetToAxial(col, row);
        const sp = new THREE.Sprite(labelMat(h.t));
        sp.position.copy(hexWorld(map, q, r)).add(new THREE.Vector3(0, 0.32, 0));
        sp.scale.set(0.95, 0.42, 1);
        sp.renderOrder = 14;
        this.labelGroup.add(sp);
      }
    }
    this.labelGroup.visible = true;
  }
}
// cached badge materials per terrain + height
const LABEL_STYLE = {
  water1: ['WATER', '#2f7fc0'], water2: ['DEEP', '#14366e'], lwoods: ['WOODS', '#3d7a34'], hwoods: ['HEAVY', '#22501d'],
  rough: ['ROUGH', '#7a5a33'], lava: ['MAGMA', '#c2410c'],
};
const labelCache = new Map();
function labelMat(t) {
  const k = t;
  if (labelCache.has(k)) return labelCache.get(k);
  const [name, bg] = LABEL_STYLE[t] || ['', '#555'];
  const cost = TERRAIN[t].cost;
  const c = document.createElement('canvas'); c.width = 192; c.height = 84;
  const g = c.getContext('2d');
  g.fillStyle = bg; g.strokeStyle = 'rgba(0,0,0,0.75)'; g.lineWidth = 5;
  g.beginPath(); g.roundRect(4, 4, 184, 76, 12); g.fill(); g.stroke();
  g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 2; g.beginPath(); g.roundRect(9, 9, 174, 66, 9); g.stroke();
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = 'bold 36px Rajdhani, Arial, sans-serif';
  g.fillText(`${name} ${cost}`, 96, 44);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.SpriteMaterial({ map: tex, depthTest: false, depthWrite: false, toneMapped: false, fog: false, transparent: true });
  labelCache.set(k, m);
  return m;
}
export { key };

// cheap hash + value noise for terrain detail
function hash3(x, y, z) { const v = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return v - Math.floor(v); }
function vnoise(x, z) {
  const i = Math.floor(x), j = Math.floor(z), fx = x - i, fz = z - j;
  const u = fx * fx * (3 - 2 * fx), w = fz * fz * (3 - 2 * fz);
  const a = hash3(i, j, 0), b = hash3(i + 1, j, 0), c = hash3(i, j + 1, 0), d = hash3(i + 1, j + 1, 0);
  return a + (b - a) * u + (c - a) * w + (a - b - c + d) * u * w;
}

// Landscape texturing: ground texture on the flats, layered rock on steep ground, both as
// detail over the biome's own colours (so the same two textures suit every biome). Rock is
// mapped from three sides so cliffs don't stretch; crevice shading comes in per vertex.
let GROUND_TEX = null;
function texturedGround(mat) {
  if (!GROUND_TEX) {
    const L = new THREE.TextureLoader(), base = import.meta.env.BASE_URL + 'assets/terrain/';
    const t = (f) => { const x = L.load(base + f); x.wrapS = x.wrapT = THREE.RepeatWrapping; x.colorSpace = THREE.SRGBColorSpace; x.anisotropy = 4; return x; };
    GROUND_TEX = { ground: t('ground.jpg'), rock: t('rock.jpg') };
  }
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uGround = { value: GROUND_TEX.ground };
    sh.uniforms.uRock = { value: GROUND_TEX.rock };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aw; varying vec2 vAw; varying vec3 vWPos; varying vec3 vWNrm;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvAw = aw; vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz; vWNrm = normalize(mat3(modelMatrix) * objectNormal);');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uGround; uniform sampler2D uRock; varying vec2 vAw; varying vec3 vWPos; varying vec3 vWNrm;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 tn = normalize(vWNrm); vec3 bw = pow(abs(tn), vec3(4.0)); bw /= (bw.x + bw.y + bw.z);
        vec3 rp = vWPos * vec3(0.55, 1.1, 0.55);
        vec3 rock = (texture2D(uRock, rp.zy).rgb * bw.x + texture2D(uRock, rp.xz).rgb * bw.y + texture2D(uRock, rp.xy).rgb * bw.z) / vec3(0.188, 0.178, 0.133);
        vec3 g1 = texture2D(uGround, vWPos.xz * 0.42).rgb, g2 = texture2D(uGround, vWPos.xz * 0.11 + 0.37).rgb;
        vec3 ground = mix(g1, g2, 0.45) / vec3(0.324, 0.299, 0.105);
        ground = mix(vec3(dot(ground, vec3(0.33))), ground, 0.55); // keep the biome's hue, borrow the texture's detail
        vec3 detail = clamp(mix(ground, rock, vAw.x), 0.25, 2.2);
        diffuseColor.rgb *= detail * vAw.y;`);
  };
}

function topOf(h) { return BASE + h.e * LEVEL - (TERRAIN[h.t].water ? (TERRAIN[h.t].water === 2 ? 0.5 : 0.28) : 0); }

// The land around the board (drawn only: rules, movement and line of sight never see it).
// Each outside hex starts as a copy of the nearest edge hex and turns into the biome's own
// rolling country further out. Rivers, roads and lava that reach the edge run straight on.
function makeSurround(map) {
  const Mc = Math.ceil(map.w * 0.5) + 1, Mr = Math.ceil(map.h * 0.5) + 1, sd = ((map.seed || 1) % 997) * 0.731;
  const cache = new Map();
  const N = (a, b, f) => vnoise(a * f + sd, b * f - sd * 0.6);
  const city = map.biome === 'city';
  return {
    Mc, Mr,
    get(col, row) {
      if (col < -Mc - 2 || row < -Mr - 2 || col >= map.w + Mc + 2 || row >= map.h + Mr + 2) return null;
      const k = col * 4096 + row;
      if (cache.has(k)) return cache.get(k);
      const cc = Math.min(map.w - 1, Math.max(0, col)), rr = Math.min(map.h - 1, Math.max(0, row));
      const E = map.hexes[cc + rr * map.w], TE = TERRAIN[E.t];
      const d = Math.max(Math.abs(col - cc), Math.abs(row - rr));
      const keep = Math.max(0, 1 - d / 4);
      let t, e;
      if (TE.water || E.t === 'pave' || E.t === 'lava') { t = E.t; e = E.e; }
      else {
        const n = N(col, row, 0.31), r2 = N(col + 40, row - 9, 0.55);
        t = n > 0.64 ? 'hwoods' : n > 0.53 ? 'lwoods' : r2 > (city ? 0.5 : 0.7) ? 'rough' : 'clear';
        if (hash3(col, row, 7) < keep * 0.75) t = E.t;
        const hills = Math.round(N(col - 13, row + 21, 0.17) * 4.2 - 1.2 + Math.max(0, d - 3) * 0.12);
        e = Math.max(0, Math.min(4, Math.round(E.e * keep + hills * (1 - keep))));
      }
      const h = { t, e, b: E.b, deco: true, d };
      cache.set(k, h);
      return h;
    },
  };
}

// Haze over everything outside the board: nothing at the edge, the full haze colour at the
// far rim of the surround, so the land runs off into the dust instead of stopping.
const FADE_U = { uRect: { value: new THREE.Vector4() }, uHaze: { value: new THREE.Color() }, uFade: { value: new THREE.Vector2(0.4, 10) } };
function hazeFade(mat) {
  const prev = mat.onBeforeCompile, prevKey = mat.customProgramCacheKey();
  mat.onBeforeCompile = (sh, r) => {
    prev.call(mat, sh, r);
    Object.assign(sh.uniforms, FADE_U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFW;')
      .replace('#include <fog_vertex>', '#include <fog_vertex>\nvec4 fw = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\nfw = instanceMatrix * fw;\n#endif\nvFW = (modelMatrix * fw).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec4 uRect; uniform vec3 uHaze; uniform vec2 uFade; varying vec3 vFW;')
      .replace('#include <fog_fragment>', `#include <fog_fragment>
        vec2 dOut2 = max(vec2(uRect.x - vFW.x, uRect.y - vFW.z), vec2(vFW.x - uRect.z, vFW.z - uRect.w));
        float dOut = length(max(dOut2, 0.0));
        float hz = smoothstep(0.12, 1.0, max(dOut2.x / uFade.x, dOut2.y / uFade.y));
        gl_FragColor.rgb = mix(gl_FragColor.rgb * (1.0 - 0.18 * smoothstep(0.0, 1.2, dOut)), uHaze, hz);`);
  };
  mat.customProgramCacheKey = () => 'haze|' + prevKey;
  return mat;
}
