// Hex battlefield rendering: terrain, props, neon grid, highlights, path and facing previews.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { toPixel, fromPixel, offsetToAxial, key, DIRS } from '../engine/hex.js';
import { TERRAIN } from '../data/terrain.js';
import { assets, cloneModel, meshOf } from './assets.js';
import { makeRng } from '../engine/rng.js';

export const LEVEL = 0.45;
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
    this.map = map;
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
      tops.push({ q, r, x: p.x, z: p.z, y: top });
      if (T.water) {
        const wg = new THREE.ShapeGeometry(hexShape(0.99)); wg.rotateX(-Math.PI / 2); wg.translate(p.x, BASE + h.e * LEVEL + 0.01, p.z); // just over the tile top
        (T.water === 2 ? deepGeos : waterGeos).push(wg);
      }
      if (h.t === 'lava') {
        const lg = new THREE.ShapeGeometry(hexShape(0.8)); lg.rotateX(-Math.PI / 2); lg.translate(p.x, top + 0.02, p.z);
        lavaGeos.push(lg);
      }
      if (T.woods) {
        const count = assets.models['t-forest'] ? (T.woods === 2 ? 2 : 0) : (T.woods === 2 ? 5 : 3);
        for (let i = 0; i < count; i++) {
          const a = rng() * Math.PI * 2, d = 0.25 + rng() * 0.5;
          treePos.push({ x: p.x + Math.cos(a) * d, y: top, z: p.z + Math.sin(a) * d, s: (T.woods === 2 ? 0.95 : 0.75) * (0.75 + rng() * 0.5), rot: rng() * 6.3, alt: rng() < 0.35 });
        }
      }
      if (h.t === 'rough') {
        const city = (h.b || map.biome) === 'city';
        for (let i = 0; i < (city ? 1 : assets.models['t-stonerocks'] ? 1 : 3); i++) {
          const a = rng() * Math.PI * 2, d = rng() * 0.5;
          (city ? ruinPos : rockPos).push({ x: p.x + Math.cos(a) * d, y: top, z: p.z + Math.sin(a) * d, s: 0.6 + rng() * 0.6, rot: rng() * 6.3 });
        }
      }
    }
    const merged = mergeGeometries(geos.map((g) => { if (g.index) g = g.toNonIndexed(); g.deleteAttribute('uv'); return g; }));
    geos.forEach((g) => g.dispose());
    const terrainMat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.92, metalness: 0.05 });
    if (assets.textures.ground) { terrainMat.map = null; }
    this.terrain = new THREE.Mesh(merged, terrainMat);
    this.usingTiles = false;
    this.buildTiles(map, tops);
    this.buildEdges(map, tops);
    this.terrain.receiveShadow = true;
    this.terrain.castShadow = true;
    this.root.add(this.terrain);
    this.tops = tops;

    // neon grid: hex outlines on top faces
    const lp = [];
    for (const t of tops) {
      for (let i = 0; i < 6; i++) {
        const a1 = (Math.PI / 3) * i, a2 = (Math.PI / 3) * (i + 1);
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
    this.water = waterMesh(waterGeos, 0x4fa6dc, 0.62, 0x0c4a78);
    this.water2 = waterMesh(deepGeos, 0x163f7c, 0.82, 0x061f44);
    if (lavaGeos.length) {
      this.lava = new THREE.Mesh(mergeGeometries(lavaGeos), new THREE.MeshBasicMaterial({ color: 0xff5a1a }));
      this.root.add(this.lava);
    } else this.lava = null;

    this.buildProps(treePos, rockPos, ruinPos, P, map.biome);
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
    this.center = new THREE.Vector3(maxX / 2, 0, maxZ / 2);
    // sun shadow covers the map
    const sun = this.view.sun;
    const span = Math.max(maxX, maxZ) * 0.6 + 4;
    Object.assign(sun.shadow.camera, { left: -span, right: span, top: span, bottom: -span, near: 1, far: 200 });
    sun.shadow.camera.updateProjectionMatrix();
    sun.target.position.copy(this.center);
    sun.position.copy(this.center).add(new THREE.Vector3(-25, 45, 18));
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
    if (m1) {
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
  // Dark plinth under the map with a glowing rim
  buildSkirt(map, P) {
    const maxX = 1.5 * (map.w - 1), maxZ = Math.sqrt(3) * map.h;
    const At = atmos(map.biome);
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
    for (const m of this.guideGroup.children) { m.rotation.y += dt * 1.5; const k = 1 + Math.sin(this.time * 5) * 0.08; m.scale.set(k, 1, k); }
    if (this.markGroup) for (const m of this.markGroup.children) if (m.userData.spin) m.rotation.y += dt * m.userData.spin;
  }

  // ---------------------------------------------------------------- picking
  pick(x, y) {
    const { ray } = this.view.groundPoint(x, y);
    const hit = ray.intersectObject(this.terrain, false)[0];
    let pt = hit?.point;
    if (!pt) pt = this.view.groundPoint(x, y, BASE).point;
    if (!pt) return null;
    const h = fromPixel(pt.x, pt.z);
    const o = { col: h.q, row: h.r + (h.q - (h.q & 1)) / 2 };
    if (o.col < 0 || o.row < 0 || o.col >= this.map.w || o.row >= this.map.h) return null;
    return h;
  }

  // ---------------------------------------------------------------- overlays
  // list: [{ q, r, color }]
  setHighlights(list) {
    if (!this.overlay) return;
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
  clearMarks() { this.markGroup.traverse((o) => { o.geometry?.dispose?.(); o.material?.dispose?.(); }); this.markGroup.clear(); }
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
