// Mech presentation: models (downloaded GLB or procedural fallback), team rings,
// animation clips, and scripted movement / fall / destruction sequences.
import * as THREE from 'three';
import { applyWeather } from './weather.js';
import { toPixel, wrapDir } from '../engine/hex.js';
import { assets, cloneModel } from './assets.js';
import { buildMech } from './procmech.js';
import { MECH_BODIES, ANIMATED, weatherOf } from '../manifest.js';
import { addLabels } from './labels.js';
import { hexWorld } from './board.js';

export const TEAM_COLORS = [0x2ef6ff, 0xff3b5c];

// Fresnel rim glow in the team colour, injected into the mech's own material so
// silhouettes read clearly against the sand (works without shadows or bloom).
export function addRimGlow(mat, color, strength = 0.5, power = 3.4) {
  mat.userData.rim = { value: new THREE.Color(color).multiplyScalar(strength) };
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.rimColor = mat.userData.rim;
    shader.uniforms.rimPower = { value: power };
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
uniform vec3 rimColor;
uniform float rimPower;`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        float rimF = pow(1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0), rimPower);
        totalEmissiveRadiance += rimColor * rimF;`);
  };
  mat.customProgramCacheKey = () => 'rim' + power;
  mat.needsUpdate = true;
}
function contactShadowTex() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 2, 32, 32, 32);
  grd.addColorStop(0, 'rgba(0,0,0,0.75)'); grd.addColorStop(0.55, 'rgba(0,0,0,0.35)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}
let shadowTex = null;
const facingAngle = (f) => Math.PI - (wrapDir(f) * Math.PI) / 3;
export const mechHeight = (tons) => 1.15 + (tons / 100) * 1.0;

function hexRing(radius, width) {
  const s = new THREE.Shape(), h = new THREE.Path();
  for (let i = 0; i <= 6; i++) {
    const a = (Math.PI / 3) * i;
    const fn = i === 0 ? 'moveTo' : 'lineTo';
    s[fn](Math.cos(a) * radius, Math.sin(a) * radius);
    h[fn](Math.cos(a) * (radius - width), Math.sin(a) * (radius - width));
  }
  s.holes.push(h);
  return new THREE.ShapeGeometry(s).rotateX(-Math.PI / 2);
}

export class UnitView {
  constructor(units, u, colors) {
    this.units = units;
    this.id = u.id;
    this.side = u.side;
    this.tons = u.tons;
    const body = MECH_BODIES[u.chassis] || {};
    this.height = mechHeight(u.tons) * (body.size || 1); // some frames are built bigger than their tonnage
    this.root = new THREE.Group();
    this.body = new THREE.Group(); // tilts for falls
    this.root.add(this.body);
    this.mixer = null;
    this.actions = {};
    this.current = null;
    this.busy = false;
    this.armUp = body.armUp || 0.55; // height of the arm weapons, as a fraction of the mech's height
    const src = assets.models[body.model];
    const tint = new THREE.Color(colors?.primary ?? (u.side ? 0x8c2e1c : 0x283a6c));
    if (src) {
      this.model = cloneModel(src);
      this.model.scale.multiplyScalar(this.height);
      this.model.scale.x *= body.wide || 1;
      this.model.scale.z *= body.wide || 1;
      const tex = assets.textures[body.model];
      this.model.traverse((o) => {
        if (!o.isMesh) return;
        o.castShadow = true;
        const mats = (Array.isArray(o.material) ? o.material : [o.material]).map((m) => {
          if (m.userData?.fx) return m; // jet flames etc: transparent effects, left untouched
          if (m.userData?.glow) { const g = m.clone(); g.emissiveIntensity *= 1.1; return g; } // visors, lenses, vents keep their glow
          const c = m.clone();
          if (tex && ANIMATED.has(body.model)) { c.map = tex; c.color = new THREE.Color(0xffffff); }
          // fully solid: some source models ship semi-transparent glass parts
          c.transparent = false; c.opacity = 1; c.depthWrite = true; c.alphaTest = 0;
          c.color = c.color.clone().lerp(tint, 0.25).multiplyScalar(1.12);
          c.emissive = new THREE.Color(TEAM_COLORS[u.side]).multiplyScalar(0.05);
          addRimGlow(c, TEAM_COLORS[u.side]);
          applyWeather(c, o.userData.wscale, weatherOf(body.model));
          return c;
        });
        o.material = mats.length === 1 ? mats[0] : mats;
        o.frustumCulled = false;
        o.renderOrder = 2; // after the hex highlight rings, so rings never show through mechs
      });
      addLabels(this.model, u.chassis);
      const clips = src.userData.clips || [];
      if (clips.length) {
        this.mixer = new THREE.AnimationMixer(this.model);
        for (const c of clips) this.actions[c.name] = this.mixer.clipAction(c);
        // aliases for packs with different clip names
        this.actions.Shoot ||= this.actions.Shoot_Big || this.actions.Shoot_Small;
        this.actions.Punch ||= this.actions.Shoot_Small || this.actions.Kick;
        this.play('Idle', 0);
        if (this.actions.Idle) this.actions.Idle.time = Math.random() * 2;
      }
      this.body.add(this.model);
      this.proc = null;
    } else {
      const pm = buildMech(u.chassis, { primary: tint.getHex(), secondary: 0x2a2c34, accent: TEAM_COLORS[u.side] });
      pm.root.scale.setScalar(this.height / pm.dims.height);
      pm.root.rotation.y = Math.PI; // procedural mechs face -z
      pm.root.traverse((o) => { if (o.isMesh) { o.material = o.material.clone(); addRimGlow(o.material, TEAM_COLORS[u.side]); } });
      this.body.add(pm.root);
      this.proc = pm;
      this.model = pm.root;
    }
    // team ring
    // soft contact shadow so mechs sit on the ground even with shadows off
    this.shadow = new THREE.Mesh(new THREE.CircleGeometry(0.62 * (0.85 + u.tons / 200), 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: shadowTex || (shadowTex = contactShadowTex()), transparent: true, depthWrite: false, opacity: 0.85 }));
    this.shadow.position.y = 0.03;
    this.shadow.renderOrder = 2;
    this.root.add(this.shadow);
    this.ring = new THREE.Mesh(hexRing(0.88, 0.13).rotateY(Math.PI / 6), new THREE.MeshBasicMaterial({ color: TEAM_COLORS[u.side], transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false }));
    this.ring.position.y = 0.05;
    this.ring.renderOrder = 3;
    this.root.add(this.ring);
    // facing chevron at the front of the ring (points where the legs face)
    const tri = new THREE.Shape();
    tri.moveTo(0, 0.28); tri.lineTo(-0.2, 0); tri.lineTo(0.2, 0); tri.closePath();
    this.chevron = new THREE.Mesh(new THREE.ShapeGeometry(tri).rotateX(-Math.PI / 2).rotateY(Math.PI).translate(0, 0, 0.0), new THREE.MeshBasicMaterial({ color: TEAM_COLORS[u.side], depthTest: false, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }));
    this.chevron.position.set(0, 0.07, 0.9);
    this.chevron.renderOrder = 1;
    this.root.add(this.chevron);
    this.walkPhase = 0;
    this.selected = false;
    this.dead = false;
    this.prone = false;
  }
  play(name, fade = 0.2, once = false) {
    if (!this.mixer) return null;
    const a = this.actions[name] || (name === 'Run' ? this.actions.Walk : null);
    if (!a) return null;
    if (this.current === a && !once) return a;
    a.reset();
    a.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity);
    a.clampWhenFinished = once;
    a.enabled = true;
    a.play();
    if (this.current && this.current !== a) this.current.crossFadeTo(a, fade, false);
    this.current = a;
    return a;
  }
  place(map, u) {
    const w = hexWorld(map, u.q, u.r);
    this.root.position.copy(w);
    this.root.rotation.y = facingAngle(u.facing);
    this.setProne(u.prone, true);
  }
  // tanks, wheels and many-legged frames don't fall over: they squat or bend into a 'Down' pose instead
  get flat() { return this.prone && !this.actions.Down; }
  setProne(p, instant = false) {
    if (this.dead) return;
    this.prone = p;
    if (this.actions.Down) { this.play(p ? 'Down' : 'Idle', instant ? 0 : 0.45); return Promise.resolve(); }
    const target = p ? -Math.PI / 2.2 : 0;
    if (instant) { this.body.rotation.x = target; this.body.position.y = p ? 0.25 : 0; return Promise.resolve(); }
    return this.units.tween(0.5, (k) => { this.body.rotation.x = target * k + this.body.rotation.x * (1 - k); this.body.position.y = (p ? 0.25 : 0) * k; });
  }
  topple() {
    if (this.dead) return Promise.resolve();
    this.prone = true;
    if (this.actions.Down) { this.play('Down', 0.6); return this.units.tween(0.75, () => {}); }
    const target = -Math.PI / 2.2, x0 = this.body.rotation.x, lean = -0.16;
    return this.units.tween(1.1, (k) => { // linear: easing is built into the curve
      let a, y = 0;
      if (k < 0.5) { const s = k / 0.5; a = x0 + lean * s * s + Math.sin(s * Math.PI * 3) * 0.035 * s; } // straining, wobbling
      else { const s = (k - 0.5) / 0.5, e = s * s; a = x0 + lean + (target - x0 - lean) * e; y = 0.25 * e; } // over it goes
      this.body.rotation.x = a; this.body.position.y = y;
    }, false);
  }
  update(dt, t) {
    if (this.mixer) this.mixer.update(dt);
    else if (this.proc) {
      this.walkPhase += dt * (this.moving ? 9 : 0);
      this.proc.animate(this.walkPhase, this.moving ? 1 : 0, dt);
    }
    const pulse = this.selected ? 0.75 + Math.sin(t * 6) * 0.25 : this.dimmed ? 0.3 : 0.85;
    this.ring.material.opacity = this.dead ? 0.45 : pulse;
    this.ring.scale.setScalar(this.selected ? 1 + Math.sin(t * 6) * 0.03 : 1);
  }
  twist(dir) {
    const tw = dir * 0.45;
    if (this.proc) return this.units.tween(0.3, (k) => { this.proc.torso.rotation.y = this.proc.torso.rotation.y * (1 - k) + -tw * k; });
    return this.units.tween(0.3, (k) => { this.model.rotation.y = this.model.rotation.y * (1 - k) - tw * k; });
  }
  worldPoint(h = 0.6) { return this.root.position.clone().add(new THREE.Vector3(0, this.height * h * (this.flat ? 0.35 : 1), 0)); }
  muzzle(loc) {
    const side = loc === 'LA' || loc === 'LT' ? -1 : loc === 'RA' || loc === 'RT' ? 1 : 0;
    const up = loc === 'HD' ? 0.92 : loc === 'LA' || loc === 'RA' ? this.armUp : loc === 'LL' || loc === 'RL' ? 0.25 : 0.72;
    const fwd = new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.root.rotation.y + (this.model.rotation.y || 0));
    const right = new THREE.Vector3(1, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.root.rotation.y + (this.model.rotation.y || 0));
    return this.root.position.clone().addScaledVector(fwd, 0.3).addScaledVector(right, side * -0.28 * this.height).add(new THREE.Vector3(0, this.height * up * (this.flat ? 0.3 : 1), 0));
  }
  hitPoint() { return this.worldPoint(0.25 + Math.random() * 0.55).add(new THREE.Vector3((Math.random() - 0.5) * 0.4, 0, (Math.random() - 0.5) * 0.4)); }
  destroy() {
    this.dead = true;
    if (this.actions.Death) {
      const a = this.play('Death', 0.1, true);
      a.timeScale = 1;
    } else {
      this.units.tween(0.8, (k) => { this.body.rotation.x = (-Math.PI / 2.1) * k; this.body.position.y = 0.2 * k; });
    }
    this.model.traverse((o) => {
      if (!o.isMesh) return;
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
        m.color.multiplyScalar(0.35);
        m.emissive?.setHex(0x110500);
        m.userData.rim?.value.setRGB(0.12, 0.04, 0.0);
      }
    });
    // grey ring + scorch mark on the ground
    this.ring.material.color.set(0x5a5a5a);
    this.chevron.visible = false;
    if (!this.scorch) {
      const tex = assets.textures.scorch;
      this.scorch = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.7).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: tex || null, color: 0x000000, transparent: true, opacity: tex ? 0.85 : 0.45, depthWrite: false }));
      this.scorch.rotation.y = Math.random() * Math.PI * 2;
      this.scorch.position.y = 0.035;
      this.scorch.renderOrder = 1;
      this.root.add(this.scorch);
    }
    this.units.fx?.setSmoke(this.id, this.root, 'wreck', 0.35);
  }
}

export class Units {
  constructor(view, board, fx) {
    this.view = view;
    this.board = board;
    this.fx = fx;
    this.group = new THREE.Group();
    view.add(this.group);
    this.views = new Map();
    this.speed = 1;
    this.t = 0;
    this.tweens = [];
    view.onUpdate((dt) => {
      const d = dt * this.speed;
      this.t += dt;
      for (const v of this.views.values()) v.update(d, this.t);
      for (let i = this.tweens.length - 1; i >= 0; i--) {
        const tw = this.tweens[i];
        tw.t += d;
        const k = Math.min(1, tw.t / tw.dur);
        tw.fn(tw.ease ? ease(k) : k);
        if (k >= 1) { this.tweens.splice(i, 1); tw.res(); }
      }
    });
  }
  tween(dur, fn, easeOn = true) { return new Promise((res) => this.tweens.push({ dur: Math.max(0.001, dur), t: 0, fn, res, ease: easeOn })); }
  clear() { for (const v of this.views.values()) this.group.remove(v.root); this.views.clear(); this.fx.smokers.clear(); }
  build(state, colorsBySide) {
    this.clear();
    this.map = state.map;
    for (const u of state.units) {
      const v = new UnitView(this, u, colorsBySide[u.side]);
      v.place(state.map, u);
      if (u.exited) v.root.visible = false;
      if (u.destroyed) v.destroy();
      this.group.add(v.root);
      this.views.set(u.id, v);
    }
  }
  get(id) { return this.views.get(id); }
  sync(state) {
    for (const u of state.units) {
      const v = this.views.get(u.id);
      if (!v) continue;
      if (u.exited) { v.root.visible = false; continue; }
      if (!v.busy) {
        const w = hexWorld(state.map, u.q, u.r);
        v.root.position.copy(w);
        v.root.rotation.y = facingAngle(u.facing);
      }
      if (u.destroyed && !v.dead) v.destroy();
      if (!u.destroyed && v.prone !== u.prone) v.setProne(u.prone);
      const hf = damageLevel(u);
      this.fx.setSmoke(u.id, v.root, u.destroyed ? 'wreck' : hf >= 2 ? 'damaged' : null, u.destroyed ? 0.35 : v.height * 0.75);
    }
  }
  setSelected(id) { for (const v of this.views.values()) v.selected = v.id === id; }
  setDimmed(ids) { for (const v of this.views.values()) v.dimmed = ids.has(v.id); }

  // Animate along a path of {q,r,f} steps.
  async animateMove(id, path, mode, onStep) {
    const v = this.views.get(id);
    if (!v || path.length < 2) return;
    v.busy = true;
    const map = this.map;
    if (mode === 'jump') {
      const a = hexWorld(map, path[0].q, path[0].r), b = hexWorld(map, path[1].q, path[1].r);
      const dist = Math.hypot(b.x - a.x, b.z - a.z);
      const peak = 1.6 + dist * 0.18;
      const toYaw = facingAngle(path[1].f), fromYaw = v.root.rotation.y;
      v.play('Jump', 0.1, true);
      onStep?.('jump', a);
      const jets = setInterval(() => this.fx.puff(v.root.position.clone().add(new THREE.Vector3(0, 0.2, 0)), true, 0.5, 0.6), 50);
      await this.tween(0.6 + dist * 0.06, (k) => {
        v.root.position.lerpVectors(a, b, k);
        v.root.position.y += Math.sin(k * Math.PI) * peak;
        v.root.rotation.y = lerpAngle(fromYaw, toYaw, Math.min(1, k * 1.5));
      });
      clearInterval(jets);
      onStep?.('land', b);
      this.view.rig.shake(0.08 * (v.tons / 50));
      v.play('Idle', 0.3);
    } else {
      const per = mode === 'run' ? 0.38 : 0.52;
      for (let i = 1; i < path.length; i++) {
        const p0 = path[i - 1], p1 = path[i];
        if (p0.q === p1.q && p0.r === p1.r) {
          const from = v.root.rotation.y, to = facingAngle(p1.f);
          onStep?.('turn');
          await this.tween(0.18, (k) => { v.root.rotation.y = lerpAngle(from, to, k); });
        } else {
          v.play(mode === 'run' ? 'Run' : 'Walk', 0.15);
          v.moving = true;
          const a = hexWorld(map, p0.q, p0.r), b = hexWorld(map, p1.q, p1.r);
          await this.tween(per, (k) => {
            v.root.position.lerpVectors(a, b, k);
            if (b.y > a.y) v.root.position.y = a.y + (b.y - a.y) * Math.min(1, k * 1.6);
          }, false);
          onStep?.('step', b);
        }
      }
      v.moving = false;
      v.play('Idle', 0.3);
    }
    v.busy = false;
  }
  // Fall over: teeter 0-0.55 s (grinding steel), topple with gravity, impact at 1.1 s (normal speed).
  async animateFall(id, facing, opts = {}) {
    const v = this.views.get(id);
    if (!v) return;
    const from = v.root.rotation.y, to = facingAngle(facing);
    v.play('HitRecieve_1', 0.05, true);
    this.tween(0.4, (k) => { v.root.rotation.y = lerpAngle(from, to, k); });
    await v.topple();
    this.view.rig.shake(0.18 * (opts.shake || 1));
  }
  flinch(id) {
    const v = this.views.get(id);
    if (!v || v.dead) return;
    if (v.actions.HitRecieve_1 && !v.prone) {
      const a = v.play('HitRecieve_1', 0.05, true);
      setTimeout(() => { if (!v.dead && v.current === a) v.play('Idle', 0.25); }, 550 / this.speed);
    }
  }
  shootPose(id) {
    const v = this.views.get(id);
    if (!v || v.dead || v.prone || !v.actions.Shoot) return;
    const a = v.play('Shoot', 0.08, true);
    setTimeout(() => { if (!v.dead && v.current === a) v.play('Idle', 0.3); }, 700 / this.speed);
  }
  meleePose(id, kind) {
    const v = this.views.get(id);
    if (!v || v.dead) return;
    const a = v.play(kind === 'kick' ? 'Kick' : 'Punch', 0.08, true);
    if (a) setTimeout(() => { if (!v.dead && v.current === a) v.play('Idle', 0.3); }, 800 / this.speed);
  }
}

function damageLevel(u) {
  const a = Object.values(u.armor).reduce((s, v) => s + v, 0), a0 = Object.values(u.armorStart).reduce((s, v) => s + v, 0);
  const st = Object.values(u.struct).reduce((s, v) => s + v, 0), s0 = Object.values(u.structStart).reduce((s, v) => s + v, 0);
  if (st < s0 * 0.6) return 2;
  if (a < a0 * 0.4) return 1;
  return 0;
}
function lerpAngle(a, b, k) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * k;
}
const ease = (k) => (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2);
export { toPixel };
