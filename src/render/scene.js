// Renderer, scene, lights, sky, optional bloom, and the touch/mouse camera rig.
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { settings, effectiveQuality } from '../settings.js';

export class View {
  constructor(canvas) {
    this.canvas = canvas;
    const hq = effectiveQuality() === 'high';
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: hq, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, hq ? 2 : 1.5));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.92;
    this.renderer.shadowMap.enabled = settings.shadows && hq;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0x070a1a, 0.012);
    this.camera = new THREE.PerspectiveCamera(42, 1, 0.1, 600);
    this.clock = new THREE.Clock();
    this.updaters = new Set();
    this.rig = new CameraRig(this.camera, canvas);
    this.hemi = new THREE.HemisphereLight(0x8f9cff, 0x1a1028, 0.75);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xffe6c8, 1.7);
    this.sun.position.set(-30, 50, 20);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(hq ? 2048 : 1024, hq ? 2048 : 1024);
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.03;
    this.scene.add(this.sun, this.sun.target);
    this.rim = new THREE.DirectionalLight(0xff3df2, 0.9);
    this.rim.position.set(30, 25, -35);
    this.scene.add(this.rim);
    this.setupComposer();
    window.addEventListener('resize', () => this.resize());
    this.resize();
    // frame stats for the performance overlay: frames, time spent on our own work, worst gap
    this.stats = { frames: 0, work: 0, worst: 0, last: performance.now() };
    this.renderer.info.autoReset = false; // count every pass of a frame, not just the last
    const loop = () => {
      requestAnimationFrame(loop);
      const t0 = performance.now(), S = this.stats;
      S.worst = Math.max(S.worst, t0 - S.last); S.last = t0;
      this.renderer.info.reset();
      const dt = Math.min(0.05, this.clock.getDelta());
      this.rig.update(dt);
      for (const f of this.updaters) f(dt);
      if (this.composer && settings.glow) this.composer.render(dt);
      else this.renderer.render(this.scene, this.camera);
      S.frames++; S.work += performance.now() - t0;
    };
    loop();
  }
  setupComposer() {
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.45, 0.4, 0.95);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
  }
  applySettings() {
    this.renderer.shadowMap.enabled = settings.shadows && effectiveQuality() === 'high';
    this.scene.traverse((o) => { if (o.material) o.material.needsUpdate = true; });
  }
  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.fov = w < h ? 55 : 42;
    this.camera.updateProjectionMatrix();
    const pr = this.renderer.getPixelRatio();
    this.composer?.setSize(w, h);
    this.bloom?.setSize(w * pr * 0.5, h * pr * 0.5);
  }
  // Warm low sun, dusty bounce light, cool back-light that rims the mechs
  setLighting(At) {
    this.sun.color.set(At.sun);
    this.sun.intensity = 1.95;
    this.hemi.color.set(0xffe6c4);
    this.hemi.groundColor.set(0x4a3a28);
    this.hemi.intensity = 0.85;
    this.rim.color.set(0x9cc4ff);
    this.rim.intensity = 0.8;
  }
  add(o) { this.scene.add(o); return o; }
  onUpdate(f) { this.updaters.add(f); return () => this.updaters.delete(f); }
  // the whole battlefield lights up for a moment (big explosions): warm boost of the sky light
  flashLight(amount = 1, secs = 0.5) {
    if (!this.hemi) return;
    if (this._flashBase == null) this._flashBase = { i: this.hemi.intensity, c: this.hemi.color.clone() };
    const B = this._flashBase, warm = new THREE.Color(0xffb060);
    let t = 0;
    const off = this.onUpdate((dt) => {
      t += dt; const k = Math.max(0, 1 - t / secs), e = k * k;
      this.hemi.intensity = B.i + amount * 1.5 * e;
      this.hemi.color.copy(B.c).lerp(warm, Math.min(1, amount) * e);
      if (k <= 0) { off(); this.hemi.intensity = B.i; this.hemi.color.copy(B.c); }
    });
  }
  // Project a world point to screen pixels (null if behind camera)
  toScreen(v) {
    const p = v.clone().project(this.camera);
    if (p.z > 1) return null;
    return { x: (p.x * 0.5 + 0.5) * window.innerWidth, y: (-p.y * 0.5 + 0.5) * window.innerHeight };
  }
  // Ray from screen point onto horizontal plane y = h
  groundPoint(x, y, h = 0) {
    const ndc = new THREE.Vector2((x / window.innerWidth) * 2 - 1, -(y / window.innerHeight) * 2 + 1);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, this.camera);
    return { ray, point: ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -h), new THREE.Vector3()) };
  }
}

// Orbit camera around a ground target. One finger pans, pinch zooms, two-finger twist
// rotates, two fingers sliding up/down together tilt (like a map app: up looks out across
// the field, down looks straight down); mouse: left-drag pans, right-drag rotates and
// tilts, wheel zooms. The lowest tilt still looks down at 30 degrees, never level.
export const PITCH_MIN = Math.PI / 6, PITCH_MAX = 1.45;
export class CameraRig {
  constructor(camera, el) {
    this.camera = camera;
    this.el = el;
    this.target = new THREE.Vector3();
    this.goal = new THREE.Vector3();
    this.yaw = 0; this.yawGoal = 0;
    this.pitch = 0.95; this.pitchGoal = 0.95;
    this.dist = 22; this.distGoal = 22;
    this.minDist = 6; this.maxDist = 60;
    this.bounds = null;
    this.enabled = true;
    this.onTap = null;
    this.shakeAmt = 0;
    this.auto = null; // { yawSpeed } for title screen
    this.pointers = new Map();
    this.groundAt = null; // (x, z) => ground height, so a low camera stays above the hills
    this.bind();
  }
  setBounds(minX, maxX, minZ, maxZ) { this.bounds = { minX, maxX, minZ, maxZ }; }
  focus(x, z, dist) {
    this.goal.set(x, 0, z);
    if (dist) this.distGoal = dist;
  }
  jump(x, z) { this.goal.set(x, 0, z); this.target.copy(this.goal); }
  shake(a) { this.shakeAmt = Math.max(this.shakeAmt, a); }
  // big, rolling ground shake: smooth swaying in all directions plus a little roll, fading over secs
  quake(amp, secs = 1.4) {
    if (this.quake_ && this.quake_.amp * (1 - this.quake_.t / this.quake_.dur) > amp) return;
    this.quake_ = { amp, dur: secs, t: 0, p: [Math.random() * 6, Math.random() * 6, Math.random() * 6] };
  }
  bind() {
    const el = this.el;
    let start = null, moved = false, last = null, pinch = null;
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('pointerdown', (e) => {
      if (!this.enabled) return;
      el.setPointerCapture?.(e.pointerId);
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, button: e.button });
      if (this.pointers.size === 1) { start = { x: e.clientX, y: e.clientY, t: performance.now() }; moved = false; last = { x: e.clientX, y: e.clientY }; }
      if (this.pointers.size === 2) { pinch = this.pinchState(); pinch.origin = { ...pinch }; pinch.mode = null; moved = true; }
    });
    el.addEventListener('pointermove', (e) => {
      if (!this.pointers.has(e.pointerId)) return;
      const p = this.pointers.get(e.pointerId);
      p.x = e.clientX; p.y = e.clientY;
      if (this.pointers.size === 1 && last) {
        const dx = e.clientX - last.x, dy = e.clientY - last.y;
        if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 8) moved = true;
        if (moved) {
          if (p.button === 2 || e.shiftKey) { this.yawGoal -= dx * 0.008; this.pitchGoal = clamp(this.pitchGoal + dy * 0.005, PITCH_MIN, PITCH_MAX); }
          else this.panBy(dx, dy);
        }
        last = { x: e.clientX, y: e.clientY };
      } else if (this.pointers.size === 2 && pinch) {
        const now = this.pinchState();
        // Decide once per gesture: two fingers side by side sliding up or down together
        // (no spreading or twisting) tilt the view; anything else pinches, twists and pans.
        if (!pinch.mode) {
          const o = pinch.origin, mx = now.cx - o.cx, my = now.cy - o.cy, md = now.d - o.d, ma = Math.abs(angDiff(now.a, o.a));
          if (Math.hypot(mx, my) + Math.abs(md) + ma * 60 > 14) {
            const sideBySide = Math.abs(Math.sin(o.a)) < 0.65;
            pinch.mode = sideBySide && Math.abs(my) > 1.6 * Math.abs(mx) && Math.abs(md) < 0.45 * Math.abs(my) && ma < 0.14 ? 'tilt' : 'pinch';
          }
        }
        if (pinch.mode === 'tilt') this.pitchGoal = clamp(this.pitchGoal + (now.cy - pinch.cy) * 0.006, PITCH_MIN, PITCH_MAX);
        else if (pinch.mode === 'pinch') {
          this.distGoal = clamp(this.distGoal * (pinch.d / now.d), this.minDist, this.maxDist);
          this.yawGoal += angDiff(now.a, pinch.a); // board turns the same way as your fingers
          this.panBy(now.cx - pinch.cx, now.cy - pinch.cy);
        }
        now.mode = pinch.mode; now.origin = pinch.origin;
        pinch = now;
      }
    });
    const up = (e) => {
      if (!this.pointers.has(e.pointerId)) return;
      this.pointers.delete(e.pointerId);
      if (this.pointers.size < 2) pinch = null;
      if (this.pointers.size === 0) {
        if (!moved && start && performance.now() - start.t < 600 && this.onTap) this.onTap(e.clientX, e.clientY, e);
        start = null; last = null;
      } else {
        const rest = [...this.pointers.values()][0];
        last = { x: rest.x, y: rest.y };
      }
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.distGoal = clamp(this.distGoal * (1 + Math.sign(e.deltaY) * 0.12), this.minDist, this.maxDist);
    }, { passive: false });
  }
  pinchState() {
    const [a, b] = [...this.pointers.values()];
    return { d: Math.max(10, Math.hypot(a.x - b.x, a.y - b.y)), a: Math.atan2(b.y - a.y, b.x - a.x), cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 };
  }
  panBy(dx, dy) {
    const s = this.dist * 0.0021 * (window.innerWidth < window.innerHeight ? 1.3 : 1);
    const cos = Math.cos(this.yaw), sin = Math.sin(this.yaw);
    this.goal.x -= (dx * cos + dy * sin / Math.max(0.5, Math.sin(this.pitch))) * s;
    this.goal.z -= (-dx * sin + dy * cos / Math.max(0.5, Math.sin(this.pitch))) * s;
    this.clampGoal();
  }
  clampGoal() {
    if (!this.bounds) return;
    const b = this.bounds;
    this.goal.x = clamp(this.goal.x, b.minX, b.maxX);
    this.goal.z = clamp(this.goal.z, b.minZ, b.maxZ);
  }
  update(dt) {
    if (this.auto) this.yawGoal += this.auto.yawSpeed * dt;
    const k = 1 - Math.pow(0.0005, dt);
    this.target.lerp(this.goal, k);
    this.yaw += (this.yawGoal - this.yaw) * k;
    this.pitch += (this.pitchGoal - this.pitch) * k;
    this.dist += (this.distGoal - this.dist) * k;
    const c = this.camera;
    const hd = Math.cos(this.pitch) * this.dist;
    c.position.set(this.target.x + Math.sin(this.yaw) * hd, this.target.y + Math.sin(this.pitch) * this.dist, this.target.z + Math.cos(this.yaw) * hd);
    if (this.groundAt) { const g = this.groundAt(c.position.x, c.position.z) + 1.2; if (c.position.y < g) c.position.y = g; } // never inside a hill
    if (this.shakeAmt > 0.001) {
      c.position.x += (Math.random() - 0.5) * this.shakeAmt;
      c.position.y += (Math.random() - 0.5) * this.shakeAmt;
      this.shakeAmt *= Math.pow(0.02, dt);
    }
    let roll = 0;
    const q = this.quake_;
    if (q) {
      q.t += dt;
      const k = Math.max(0, 1 - q.t / q.dur), a = q.amp * k * k, T = q.t, [p1, p2, p3] = q.p;
      c.position.x += a * (Math.sin(T * 34 + p1) * 0.6 + Math.sin(T * 21 + p2) * 0.4);
      c.position.y += a * (Math.sin(T * 39 + p3) * 0.6 + Math.sin(T * 17 + p1) * 0.4);
      c.position.z += a * 0.6 * Math.sin(T * 27 + p2);
      roll = a * 0.05 * Math.sin(T * 29 + p1);
      if (k <= 0) this.quake_ = null;
    }
    c.lookAt(this.target);
    if (roll) c.rotateZ(roll);
  }
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function angDiff(a, b) { let d = a - b; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; }
