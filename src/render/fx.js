// Weapon and impact effects: beams, tracers, missiles, explosions, smoke, sparks.
import * as THREE from 'three';

let glowTex = null, smokeTex = null;
export function setFxTextures(t) { if (t.glow) glowTex = t.glow; if (t.smoke) smokeTex = t.smoke; }
function radialTex(inner, outer, soft = 0.5) {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, inner); grd.addColorStop(soft, outer); grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function getGlow() { return glowTex || (glowTex = radialTex('rgba(255,255,255,1)', 'rgba(255,255,255,0.35)', 0.25)); }
function getSmoke() { return smokeTex || (smokeTex = radialTex('rgba(120,120,130,0.8)', 'rgba(60,60,70,0.4)', 0.5)); }

export class Fx {
  constructor(view) {
    this.view = view;
    this.group = new THREE.Group();
    view.add(this.group);
    this.items = [];
    this.smokers = new Map();
    view.onUpdate((dt) => this.update(dt));
    this.speed = 1;
  }
  update(dt) {
    dt *= this.speed;
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      it.t += dt;
      const k = it.t / it.life;
      if (k >= 1) {
        this.group.remove(it.obj);
        it.obj.traverse((o) => { if (!o.userData.shared) o.geometry?.dispose?.(); if (it.ownMat) o.material?.dispose?.(); });
        this.items.splice(i, 1); it.done?.(); continue;
      }
      it.tick?.(k, dt);
    }
    for (const s of this.smokers.values()) {
      s.acc += dt;
      s.emb = (s.emb || 0) + dt;
      const base = () => s.obj.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3((Math.random() - 0.5) * 0.25, s.h, (Math.random() - 0.5) * 0.25));
      if (s.acc > s.rate) {
        s.acc = 0;
        if (s.kind === 'wreck') this.wisp(base(), { color: 0x262220, opacity: 0.55, s0: 0.28, s1: 1.0, life: 2.6, rise: 0.95 });
        else this.wisp(base(), { color: 0x9a9690, opacity: 0.28, s0: 0.2, s1: 0.6, life: 1.6, rise: 0.8 });
      }
      // a few glowing embers at the base of a wreck
      if (s.kind === 'wreck' && s.emb > 0.35) {
        s.emb = 0;
        this.wisp(base(), { color: Math.random() < 0.5 ? 0xff7a1a : 0xffb040, opacity: 0.9, s0: 0.09, s1: 0.04, life: 0.9, rise: 0.45, additive: true, tex: getGlow() });
      }
    }
  }
  add(obj, life, tick, ownMat = true) {
    return new Promise((res) => { this.group.add(obj); this.items.push({ obj, life, t: 0, tick, ownMat, done: res }); });
  }
  sprite(color, size, opacity = 1, tex = getGlow()) {
    const m = new THREE.SpriteMaterial({ map: tex, color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false });
    const s = new THREE.Sprite(m); s.scale.setScalar(size);
    return s;
  }
  // Beam weapons
  beam(a, b, color, width = 0.06, life = 0.35, pulses = 1) {
    const ps = [];
    for (let p = 0; p < pulses; p++) {
      const len = a.distanceTo(b);
      const geo = new THREE.CylinderGeometry(width, width, len, 6, 1, true);
      geo.translate(0, len / 2, 0); geo.rotateX(Math.PI / 2);
      const core = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
      const glow = new THREE.Mesh(geo.clone().scale(3.2, 3.2, 1), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
      const g = new THREE.Group(); g.add(core, glow); g.position.copy(a); g.lookAt(b);
      const delay = p * 0.09;
      g.visible = delay === 0;
      ps.push(this.add(g, life + delay, (k, dt) => {
        const tt = k * (life + delay);
        g.visible = tt >= delay;
        const f = Math.max(0, 1 - (tt - delay) / life);
        core.material.opacity = f; glow.material.opacity = f * 0.55;
        void dt;
      }));
      const flare = this.sprite(color, 1.1);
      flare.position.copy(b);
      ps.push(this.add(flare, life + delay, (k) => { flare.material.opacity = 1 - k; }));
    }
    return Promise.all(ps);
  }
  // Ballistic tracers / ion bolts. Resolves when the projectile arrives.
  bolt(a, b, color, size = 0.25, speed = 40, trail = true) {
    const s = this.sprite(color, size * 3);
    const core = this.sprite(0xffffff, size * 1.2);
    const g = new THREE.Group(); g.add(s, core);
    g.position.copy(a);
    const life = Math.max(0.12, a.distanceTo(b) / speed);
    let lastTrail = 0;
    return this.add(g, life, (k, dt) => {
      g.position.lerpVectors(a, b, k);
      lastTrail += dt;
      if (trail && lastTrail > 0.02) { lastTrail = 0; const t = this.sprite(color, size * 1.6, 0.6); t.position.copy(g.position); this.add(t, 0.25, (kk) => { t.material.opacity = 0.6 * (1 - kk); }); }
    }, false).then(() => { s.material.dispose(); core.material.dispose(); });
  }
  // Arcing missile with smoke trail
  missile(a, b, delay = 0, arc = 2) {
    return new Promise((res) => setTimeout(res, (delay * 1000) / this.speed)).then(() => {
      const head = this.sprite(0xffd49a, 0.5);
      const life = Math.max(0.35, a.distanceTo(b) / 22);
      const jitter = new THREE.Vector3((Math.random() - 0.5) * 1.2, 0, (Math.random() - 0.5) * 1.2);
      let acc = 0;
      return this.add(head, life, (k, dt) => {
        const p = new THREE.Vector3().lerpVectors(a, b, k).addScaledVector(jitter, Math.sin(k * Math.PI));
        p.y += Math.sin(k * Math.PI) * arc;
        head.position.copy(p);
        acc += dt;
        if (acc > 0.025) { acc = 0; this.puff(p, false, 0.35, 0.5); }
      });
    });
  }
  flame(a, b) {
    const ps = [];
    for (let i = 0; i < 14; i++) {
      const s = this.sprite(i % 2 ? 0xff7a1a : 0xffd23e, 0.5);
      const d = i * 0.025;
      ps.push(this.add(s, 0.5 + d, (k) => {
        const kk = Math.max(0, (k * (0.5 + d) - d) / 0.5);
        s.position.lerpVectors(a, b, kk);
        s.position.y += Math.sin(kk * Math.PI) * 0.3;
        s.scale.setScalar(0.3 + kk * 1.2);
        s.material.opacity = 1 - kk;
      }));
    }
    return Promise.all(ps);
  }
  // Rail gun: instant bright line + shockwave
  rail(a, b, color) {
    this.beam(a, b, color, 0.05, 0.6);
    return this.beam(a, b, 0xffffff, 0.02, 0.25);
  }
  sparks(p, color = 0xffc070, n = 10) {
    for (let i = 0; i < n; i++) {
      const s = this.sprite(color, 0.18);
      const v = new THREE.Vector3((Math.random() - 0.5) * 6, Math.random() * 5, (Math.random() - 0.5) * 6);
      s.position.copy(p);
      this.add(s, 0.5 + Math.random() * 0.3, (k, dt) => { s.position.addScaledVector(v, dt); v.y -= 12 * dt; s.material.opacity = 1 - k; });
    }
  }
  // flying chunks of armour: dark tumbling shards that arc out and fall
  debris(p, n = 10, power = 1) {
    if (!this._shard) { this._shard = new THREE.BoxGeometry(0.09, 0.05, 0.13); this._shardMat = new THREE.MeshStandardMaterial({ color: 0x3a3836, roughness: 0.8, metalness: 0.5 }); this._hotMat = new THREE.MeshBasicMaterial({ color: 0xff8a30 }); }
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(this._shard, i % 4 ? this._shardMat : this._hotMat);
      m.userData.shared = true; m.position.copy(p); m.scale.setScalar(0.6 + Math.random() * 1.2 * power);
      const v = new THREE.Vector3((Math.random() - 0.5) * 7, 3 + Math.random() * 6, (Math.random() - 0.5) * 7).multiplyScalar(power);
      const spin = new THREE.Vector3(Math.random() * 14, Math.random() * 14, Math.random() * 14);
      const floor = p.y - 1.2;
      this.add(m, 1.1 + Math.random() * 0.6, (k, dt) => {
        if (m.position.y > floor) { m.position.addScaledVector(v, dt); v.y -= 16 * dt; m.rotation.x += spin.x * dt; m.rotation.y += spin.y * dt; m.rotation.z += spin.z * dt; }
        if (k > 0.7) m.scale.multiplyScalar(0.9);
      }, false);
    }
  }
  explosion(p, size = 1) {
    // fireball core and rising flame for the bigger bangs
    if (size >= 0.6) {
      for (let i = 0; i < 3 + size * 3; i++) this.puff(p.clone().add(new THREE.Vector3((Math.random() - 0.5) * size * 0.6, Math.random() * size * 0.4, (Math.random() - 0.5) * size * 0.6)), true, size * (0.9 + Math.random() * 0.6), 0.7 + Math.random() * 0.4);
      this.debris(p, Math.round(4 + size * 5), Math.min(1.4, 0.6 + size * 0.35));
    }
    const flash = this.sprite(0xffe2a0, size * 3);
    flash.position.copy(p);
    this.add(flash, 0.35, (k) => { flash.scale.setScalar(size * (3 + k * 4)); flash.material.opacity = 1 - k; });
    for (let i = 0; i < 10 * size; i++) {
      const s = this.sprite(i % 3 ? 0xff7a1a : 0xffd23e, size * 0.8);
      const v = new THREE.Vector3((Math.random() - 0.5), Math.random() * 0.8 + 0.2, (Math.random() - 0.5)).multiplyScalar(4 * size);
      s.position.copy(p);
      this.add(s, 0.6 + Math.random() * 0.4, (k, dt) => { s.position.addScaledVector(v, dt); v.multiplyScalar(0.92); s.scale.setScalar(size * (0.8 + k * 1.5)); s.material.opacity = 1 - k; });
    }
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.45, 32), new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2; ring.position.copy(p); ring.position.y = Math.max(0.05, p.y - 0.6);
    this.add(ring, 0.6, (k) => { ring.scale.setScalar(1 + k * 8 * size); ring.material.opacity = 1 - k; });
    for (let i = 0; i < 6 * size; i++) setTimeout(() => this.puff(p.clone().add(new THREE.Vector3((Math.random() - 0.5) * size, 0, (Math.random() - 0.5) * size)), false, 1.2 * size, 2), i * 60);
  }
  puff(p, fire = false, size = 0.8, life = 1.6) {
    const m = new THREE.SpriteMaterial({ map: getSmoke(), color: fire ? 0xff8040 : 0x707078, transparent: true, opacity: fire ? 0.8 : 0.5, depthWrite: false, blending: fire ? THREE.AdditiveBlending : THREE.NormalBlending });
    const s = new THREE.Sprite(m); s.position.copy(p); s.scale.setScalar(size);
    const drift = new THREE.Vector3((Math.random() - 0.5) * 0.4, 0.9 + Math.random() * 0.5, (Math.random() - 0.5) * 0.4);
    this.add(s, life, (k, dt) => { s.position.addScaledVector(drift, dt); s.scale.setScalar(size * (1 + k * 2)); m.opacity = (fire ? 0.8 : 0.5) * (1 - k); });
  }
  // Small rising smoke particle: opts { color, opacity, s0, s1, life, rise, additive, tex }
  wisp(p, o) {
    const m = new THREE.SpriteMaterial({ map: o.tex || getSmoke(), color: o.color, transparent: true, opacity: o.opacity, depthWrite: false, blending: o.additive ? THREE.AdditiveBlending : THREE.NormalBlending });
    const s = new THREE.Sprite(m); s.position.copy(p); s.scale.setScalar(o.s0);
    const v = new THREE.Vector3((Math.random() - 0.5) * 0.12 + 0.08, o.rise * (0.85 + Math.random() * 0.3), (Math.random() - 0.5) * 0.12);
    this.add(s, o.life, (k, dt) => {
      s.position.addScaledVector(v, dt);
      s.scale.setScalar(o.s0 + (o.s1 - o.s0) * k);
      m.opacity = o.opacity * (k < 0.15 ? k / 0.15 : 1 - (k - 0.15) / 0.85);
    });
  }
  // Persistent smoke: kind 'wreck' (dark column + embers) or 'damaged' (pale wisps)
  setSmoke(id, obj, kind, h = 0.4) {
    if (!kind) { this.smokers.delete(id); return; }
    const cur = this.smokers.get(id);
    if (cur && cur.kind === kind) { cur.obj = obj; cur.h = h; return; }
    this.smokers.set(id, { obj, acc: 0, emb: 0, rate: kind === 'wreck' ? 0.17 : 0.7, kind, h });
  }
}
