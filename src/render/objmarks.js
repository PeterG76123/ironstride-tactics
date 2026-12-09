// 3D markers for mission objectives: beacons, supply depots, zones, wrecks,
// the stranded mech's SOS ring, the headhunter target ring and exit edges.
import * as THREE from 'three';
import { hexWorld } from './board.js';
import { offsetToAxial, DIRS } from '../engine/hex.js';

const C = { amber: 0xffd23e, green: 0x39ff8f, cyan: 0x2ef6ff, red: 0xff3b5c, white: 0xcfd6e6, orange: 0xffa42b, violet: 0xb05cff };
const basic = (color, extra = {}) => new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false, toneMapped: false, ...extra });
function ring(r0, r1, color, opacity = 0.9) {
  const m = new THREE.Mesh(new THREE.RingGeometry(r0, r1, 6).rotateX(-Math.PI / 2).rotateY(Math.PI / 6), basic(color, { opacity, side: THREE.DoubleSide, depthTest: false }));
  m.renderOrder = 3;
  return m;
}
function label(text, color) {
  const cv = document.createElement('canvas'); cv.width = cv.height = 64;
  const g = cv.getContext('2d');
  g.fillStyle = 'rgba(5,6,13,0.75)'; g.beginPath(); g.arc(32, 32, 28, 0, Math.PI * 2); g.fill();
  g.strokeStyle = '#' + color.toString(16).padStart(6, '0'); g.lineWidth = 4; g.stroke();
  g.fillStyle = g.strokeStyle; g.font = 'bold 34px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 32, 34);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), depthTest: false, depthWrite: false, toneMapped: false }));
  s.scale.set(0.6, 0.6, 1); s.renderOrder = 12;
  return s;
}

export class ObjMarks {
  constructor(view) {
    this.view = view;
    this.group = new THREE.Group();
    view.add(this.group);
    this.t = 0;
    view.onUpdate((dt) => this.tick(dt));
  }
  clear() {
    this.group.traverse((o) => { o.geometry?.dispose?.(); o.material?.map?.dispose?.(); o.material?.dispose?.(); });
    this.group.clear();
    this.key = '';
  }
  tick(dt) {
    this.t += dt;
    for (const o of this.group.children) {
      const u = o.userData;
      if (u.spin) o.rotation.y += dt * u.spin;
      if (u.pulse) { const k = 1 + Math.sin(this.t * u.pulse) * 0.12; o.scale.set(k, 1, k); }
      if (u.blink) o.visible = Math.sin(this.t * u.blink) > -0.3;
    }
  }
  add(o, at, y = 0.05) { o.position.copy(at).y += y; this.group.add(o); return o; }
  // rebuild only when something visible changed. Markers are decoration: a problem drawing
  // one must never stop the battle, so failures are logged and skipped.
  update(state, side = 0) {
    try { this.rebuild(state, side); } catch (e) { console.warn('objective markers failed', e); }
  }
  rebuild(state, side = 0) {
    const o = state?.objective;
    if (!o || !state.map) return this.clear();
    const sig = JSON.stringify([o, o.type === 'rescue' || o.type === 'headhunter' ? state.units.map((u) => [u.q, u.r, u.destroyed, u.exited]) : 0]);
    if (sig === this.key) return;
    this.clear();
    this.key = sig;
    const map = state.map;
    const W = (p) => hexWorld(map, p.q, p.r);
    const mineC = (s) => (s === side ? C.cyan : C.red);
    const edge = (row, color, opacity) => {
      for (let col = 0; col < map.w; col++) { const a = offsetToAxial(col, row); this.add(ring(0.55, 0.7, color, opacity), W(a), 0.06); }
    };
    switch (o.type) {
      case 'breakthrough': edge(0, C.green, 0.55); break;
      case 'rescue': {
        const v = state.units[o.vip];
        edge(o.exitRow ?? map.h - 1, C.green, o.linked ? 0.6 : 0.22);
        if (v && !v.exited && !v.destroyed && !o.linked) {
          const r = this.add(ring(0.78, 0.98, C.amber), W(v)); r.userData.pulse = 5;
          this.add(new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 3.2, 6, 1, true).translate(0, 1.6, 0), basic(C.amber, { opacity: 0.4, blending: THREE.AdditiveBlending })), W(v));
          this.add(label('SOS', C.amber), W(v), 3.4).scale.set(0.8, 0.8, 1);
        }
        break;
      }
      case 'headhunter': {
        const t = state.units[o.target];
        if (t && !t.destroyed) { const r = this.add(ring(0.8, 0.96, C.red), W(t)); r.userData.spin = 1.2; this.add(label('☠', C.red), W(t), 2.9); }
        break;
      }
      case 'recon':
        for (const b of o.beacons) {
          const col = b.scanned ? C.green : C.amber;
          this.add(new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.1, 1.6, 6).translate(0, 0.8, 0), new THREE.MeshStandardMaterial({ color: 0x3a3e4a, metalness: 0.6, roughness: 0.4 })), W(b));
          const top = this.add(new THREE.Mesh(new THREE.OctahedronGeometry(0.16), basic(col, { opacity: 1 })), W(b), 1.75); top.userData.spin = 2;
          if (!b.scanned) { const r = this.add(ring(1.6, 1.68, col, 0.5), W(b)); r.scale.set(1, 1, 1); r.userData.pulse = 3; }
          this.add(label(b.id, col), W(b), 2.25);
        }
        break;
      case 'raid':
        for (const d of o.depots) {
          const g = new THREE.Group();
          const mat = new THREE.MeshStandardMaterial({ color: d.blown ? 0x1a1614 : 0x6a5a40, roughness: 0.8, emissive: d.blown ? 0x331100 : 0x000000 });
          [[0, 0, 0.5], [0.32, 0.12, 0.34], [-0.28, -0.18, 0.4]].forEach(([x, z, s], i) => {
            const b = new THREE.Mesh(new THREE.BoxGeometry(s, d.blown ? s * 0.25 : s, s), mat);
            b.position.set(x, (d.blown ? s * 0.12 : s / 2), z); b.rotation.y = i * 0.7; g.add(b);
          });
          if (!d.blown) { const st = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.06, 0.52), basic(C.orange, { opacity: 1 })); st.position.set(0, 0.3, 0); g.add(st); }
          g.scale.setScalar(1.45);
          this.add(g, W(d), 0);
          if (d.planter != null && !d.blown) { const r = this.add(ring(0.75, 0.95, C.red), W(d), 0.06); r.userData.pulse = 8; } // charges being planted
          this.add(label(d.blown ? '✓' : d.id, d.blown ? C.green : C.orange), W(d), 1.3);
        }
        break;
      case 'zone':
        for (const z of o.zones) {
          const col = z.owner === null ? C.white : z.owner === -1 ? C.amber : mineC(z.owner);
          const cells = [{ q: z.q, r: z.r }, ...DIRS.map((d) => ({ q: z.q + d.q, r: z.r + d.r }))];
          for (const c of cells) { try { this.add(ring(0.8, 0.94, col, z.owner === null ? 0.45 : 0.8), W(c), 0.06); } catch { /* off map */ } }
          this.add(label(z.id, col), W(z), 1.6);
        }
        break;
      case 'salvage':
        for (const w of o.wrecks) {
          const g = new THREE.Group();
          const mat = new THREE.MeshStandardMaterial({ color: 0x3a3632, roughness: 0.9, metalness: 0.3 });
          [[0, 0, 0.42, 0.3], [0.25, 0.15, 0.3, -0.5], [-0.22, -0.12, 0.26, 0.9]].forEach(([x, z, s, rz]) => { const b = new THREE.Mesh(new THREE.BoxGeometry(s, s * 0.5, s * 0.8), mat); b.position.set(x, s * 0.25, z); b.rotation.set(rz * 0.4, rz, rz * 0.3); g.add(b); });
          g.scale.setScalar(1.3);
          this.add(g, W(w), 0);
          if (w.claimed === null) { const l = this.add(new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), basic(C.amber, { opacity: 1 })), W(w), 0.45); l.userData.blink = 6; }
          else {
            this.add(new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1, 5).translate(0, 0.5, 0), new THREE.MeshStandardMaterial({ color: 0x999999 })), W(w));
            const f = this.add(new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.25).translate(0.2, 0, 0), basic(mineC(w.claimed), { opacity: 1, side: THREE.DoubleSide })), W(w), 0.85);
            f.userData.spin = 0.6;
          }
          this.add(label(w.claimed === null ? '⚙' : '✓', w.claimed === null ? C.amber : mineC(w.claimed)), W(w), 1.25);
        }
        break;
      default: break;
    }
  }
}
