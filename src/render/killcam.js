// Kill-cam: a small window that pops up over the battle for a couple of seconds to
// replay a big hit on the real model: a limb torn off (with the actual part flying
// away on built mechs, debris on downloaded ones) or the whole mech going down.
// Off by default (Options > Kill cam).
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { assets, cloneModel } from './assets.js';
import { MECH_BODIES, ANIMATED, weatherOf } from '../manifest.js';
import { applyWeather } from './weather.js';
import { radio, play } from '../audio.js';
import { MECHS } from '../data/mechs.js';
import { LOC_NAMES } from '../engine/unit.js';
import { addLabels } from './labels.js';

const DUR = 2.6; // seconds the window is up (plus a short open/close)
const TEAM = [0x283a6c, 0x8c2e1c];
// the part to tear off for each location: built mechs name their joint groups, downloaded
// mechs name their bones; the first one found is used
const PARTS = {
  LA: ['shoulderL', 'ShoulderL', 'UpperArmL', 'upperArmL'], RA: ['shoulderR', 'ShoulderR', 'UpperArmR', 'upperArmR'],
  LL: ['trackL', 'rockerL', 'hipL', 'thighL', 'UpperLegL'], RL: ['trackR', 'rockerR', 'hipR', 'thighR', 'UpperLegR'],
  LT: ['rackL', 'cannonL', 'podL', 'cellL'], RT: ['rackR', 'cannon', 'cannonR', 'podR', 'cellR'],
};
const SIDE = { LA: 1, LT: 1, LL: 1, RA: -1, RT: -1, RL: -1, HD: 0, CT: 0 };

let K = null;
function setup() {
  if (K) return K;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.45;
  scene.add(new THREE.HemisphereLight(0xffe6c4, 0x2a2018, 0.9));
  const sun = new THREE.DirectionalLight(0xffd9a0, 2.2); sun.position.set(2, 4, 2.5); scene.add(sun);
  const back = new THREE.DirectionalLight(0x9cc4ff, 1.2); back.position.set(-3, 2, -3); scene.add(back);
  const ground = new THREE.Mesh(new THREE.CircleGeometry(2.4, 40).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x3b3328, roughness: 0.95, metalness: 0.05 }));
  ground.position.y = -0.002; scene.add(ground);
  const flash = new THREE.PointLight(0xff8a3a, 0, 4, 2); scene.add(flash);
  const camera = new THREE.PerspectiveCamera(32, 1.6, 0.02, 30);
  const el = document.createElement('div');
  el.className = 'killcam';
  el.innerHTML = '<div class="kc-frame"></div><div class="kc-label"></div>';
  el.querySelector('.kc-frame').appendChild(renderer.domElement);
  K = { renderer, scene, camera, flash, el, fx: [] };
  return K;
}

function prepModel(chassis, side) {
  const body = MECH_BODIES[chassis];
  const src = body && assets.models[body.model];
  if (!src) return null;
  const model = cloneModel(src);
  model.scale.x *= body.wide || 1; model.scale.z *= body.wide || 1;
  const tex = assets.textures[body.model], tint = new THREE.Color(TEAM[side] ?? TEAM[1]);
  model.traverse((o) => {
    if (!o.isMesh) return;
    o.frustumCulled = false;
    o.material = [].concat(o.material).map((m) => {
      if (m.userData?.fx || m.userData?.glow) return m;
      const c = m.clone(); c.transparent = false; c.opacity = 1;
      if (tex && ANIMATED.has(body.model)) { c.map = tex; c.color = new THREE.Color(0xffffff); }
      c.color = c.color.clone().lerp(tint, 0.25);
      return applyWeather(c, o.userData.wscale, weatherOf(body.model));
    });
    if (o.material.length === 1) o.material = o.material[0];
  });
  addLabels(model, chassis);
  const clips = Object.fromEntries((src.userData.clips || []).map((c) => [c.name, c]));
  const holder = new THREE.Group(); holder.add(model);
  const mixer = new THREE.AnimationMixer(model);
  if (clips.Idle) { mixer.clipAction(clips.Idle).play(); mixer.update(0.3); }
  holder.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(model, true);
  model.position.set(-(box.min.x + box.max.x) / 2, -box.min.y, -(box.min.z + box.max.z) / 2);
  holder.updateMatrixWorld(true);
  return { holder, model, mixer, clips, size: box.getSize(new THREE.Vector3()) };
}

// ---- little effects: sparks, smoke, debris, a fireball
const fxMat = (color, opacity = 1) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending });
function spawn(mesh, pos, vel, life, kind) { mesh.position.copy(pos); K.scene.add(mesh); K.fx.push({ mesh, vel, life, age: 0, kind, spin: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(14) }); }
function burst(at, scale, big) {
  for (let i = 0; i < (big ? 46 : 26); i++) {
    const d = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.9 + 0.1, Math.random() - 0.5).normalize();
    spawn(new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.012, 0.05).scale(scale, scale, scale), fxMat(Math.random() < 0.5 ? 0xffd27a : 0xff8a3a)), at, d.multiplyScalar((1.5 + Math.random() * 2.5) * scale), 0.5 + Math.random() * 0.4, 'spark');
  }
  for (let i = 0; i < (big ? 10 : 5); i++) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.06 * scale, 8, 6), new THREE.MeshBasicMaterial({ color: 0x4a4440, transparent: true, opacity: 0.55, depthWrite: false }));
    spawn(m, at.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.15 * scale, 0, (Math.random() - 0.5) * 0.15 * scale)), new THREE.Vector3((Math.random() - 0.5) * 0.3, 0.35 + Math.random() * 0.3, (Math.random() - 0.5) * 0.3).multiplyScalar(scale), 1.6 + Math.random() * 0.6, 'smoke');
  }
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.1 * scale, 14, 10), fxMat(0xffb04a, 0.95));
  spawn(ball, at, new THREE.Vector3(), big ? 0.7 : 0.45, 'ball');
  K.flash.position.copy(at); K.flash.intensity = big ? 9 : 5;
}
function debris(at, dir, scale, n, mat) {
  for (let i = 0; i < n; i++) {
    const s = (0.03 + Math.random() * 0.05) * scale;
    const v = dir.clone().multiplyScalar(1.4 + Math.random()).add(new THREE.Vector3((Math.random() - 0.5) * 0.8, 1 + Math.random() * 1.2, (Math.random() - 0.5) * 0.8)).multiplyScalar(scale);
    spawn(new THREE.Mesh(new THREE.BoxGeometry(s, s * 0.6, s * 1.4), mat), at, v, 2.5, 'chunk');
  }
}
function stepFx(dt) {
  for (const f of K.fx) {
    f.age += dt;
    const k = f.age / f.life;
    if (f.kind === 'spark') { f.vel.y -= 4.5 * dt; f.mesh.position.addScaledVector(f.vel, dt); f.mesh.lookAt(f.mesh.position.clone().add(f.vel)); f.mesh.material.opacity = 1 - k; }
    else if (f.kind === 'smoke') { f.mesh.position.addScaledVector(f.vel, dt); f.mesh.scale.setScalar(1 + k * 3); f.mesh.material.opacity = 0.55 * (1 - k); }
    else if (f.kind === 'ball') { f.mesh.scale.setScalar(1 + k * 4); f.mesh.material.opacity = 0.95 * (1 - k); }
    else { // chunk or torn-off part: ballistic, bounces once on the ground
      f.vel.y -= 5.5 * dt; f.mesh.position.addScaledVector(f.vel, dt);
      f.mesh.rotation.x += f.spin.x * dt * 0.3; f.mesh.rotation.z += f.spin.z * dt * 0.3;
      if (f.mesh.position.y < (f.floor || 0.02) && f.vel.y < 0) { f.vel.y *= -0.3; f.vel.x *= 0.5; f.vel.z *= 0.5; f.spin.multiplyScalar(0.4); }
    }
  }
  for (const f of K.fx.filter((x) => x.age >= x.life && x.kind !== 'part')) { K.scene.remove(f.mesh); f.mesh.geometry?.dispose?.(); }
  K.fx = K.fx.filter((x) => x.age < x.life || x.kind === 'part');
  K.flash.intensity *= Math.pow(0.02, dt);
}

// Tear a part off: built mechs lose the real part, downloaded ones collapse the bone and shed debris.
function tearOff(m, loc, scale) {
  const names = PARTS[loc] || [];
  let part = null;
  for (const n of names) { part = m.model.getObjectByName(n); if (part) break; }
  const side = SIDE[loc] ?? 0;
  const dir = new THREE.Vector3(side, 0.2, 0.15).normalize();
  if (!part) return { at: new THREE.Vector3(side * m.size.x * 0.4, m.size.y * 0.6, 0), dir };
  m.holder.updateMatrixWorld(true);
  const at = part.getWorldPosition(new THREE.Vector3());
  if (part.isBone) {
    part.scale.setScalar(0.0001);
    debris(at, dir, scale, 7, new THREE.MeshStandardMaterial({ color: 0x5b5f58, roughness: 0.7, metalness: 0.5 }));
  } else {
    K.scene.attach(part); // keeps its world transform, now free of the mech
    K.fx.push({ mesh: part, vel: dir.clone().multiplyScalar(1.6 * scale).add(new THREE.Vector3(0, 1.8 * scale, 0)), life: 99, age: 0, kind: 'part', spin: new THREE.Vector3(5, 0, side * 6), floor: 0.05 });
  }
  return { at, dir };
}

// parts already lost in earlier rounds don't come back for the replay
function hideGone(m, gone) {
  for (const loc of gone) for (const n of PARTS[loc] || []) {
    const p = m.model.getObjectByName(n);
    if (!p) continue;
    if (p.isBone) p.scale.setScalar(0.0001); else p.visible = false;
    break;
  }
}

// what: { kind: 'limb'|'kill', chassis, side, name, locs: ['LA', ...], gone: [locs lost before] }
export function playKillCam(what) {
  setup();
  const m = prepModel(what.chassis, what.side);
  if (!m) return Promise.resolve();
  const { renderer, scene, camera, el } = K;
  hideGone(m, what.gone || []);
  scene.add(m.holder);
  const host = document.getElementById('app') || document.body;
  host.appendChild(el);
  const label = el.querySelector('.kc-label');
  const lost = what.locs.filter((l) => l !== 'CT' && l !== 'HD').map((l) => LOC_NAMES[l]).join(' + ');
  label.textContent = what.kind === 'kill' ? `${what.name.toUpperCase()} DESTROYED` : `${what.name.toUpperCase()} · ${lost.toUpperCase()} LOST`;
  const frame = el.querySelector('.kc-frame');
  const w = frame.clientWidth || 300, h = frame.clientHeight || 190;
  renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  const S = Math.max(m.size.x, m.size.y, m.size.z);
  const centre = new THREE.Vector3(0, m.size.y * 0.5, 0);
  // camera: three-quarter on the side that gets hit, drifting round, pushing in on a kill
  const hitSide = SIDE[what.locs.find((l) => SIDE[l]) || 'CT'] || 1;
  const a0 = 0.75 * (hitSide || 1), dist0 = S * 2.5;
  el.classList.remove('out'); void el.offsetWidth; el.classList.add('in');
  return new Promise((done) => {
    let t = 0, last = performance.now(), fired = false, act = null;
    const tick = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000); last = now; t += dt;
      if (!fired && t >= 0.45) {
        fired = true;
        if (what.kind === 'kill') {
          act = m.clips.Death && m.mixer.clipAction(m.clips.Death);
          if (act) { m.mixer.stopAllAction(); act.reset(); act.setLoop(THREE.LoopOnce); act.clampWhenFinished = true; act.play(); }
          burst(centre.clone(), S, true);
          setTimeout(() => K && burst(centre.clone().add(new THREE.Vector3(0.15 * S, -0.1 * S, 0.1 * S)), S * 0.7, false), 260);
          play('boom', { vol: 0.8 });
          radio('kckill', 3);
        } else {
          const hit = m.clips.HitRecieve_1 && m.mixer.clipAction(m.clips.HitRecieve_1);
          if (hit) { hit.reset(); hit.setLoop(THREE.LoopOnce); hit.play(); }
          for (const l of what.locs) { const { at } = tearOff(m, l, S); burst(at, S * 0.6, false); }
          play('expS', { vol: 0.8 });
          radio('kclimb', 3);
        }
      }
      m.mixer.update(dt);
      stepFx(dt);
      const a = a0 + t * 0.25 * -hitSide, d = dist0 * (what.kind === 'kill' ? 1 - Math.min(0.18, t * 0.08) : 1);
      const shake = fired && t < 1.0 ? (1.0 - t) * 0.02 * S : 0;
      camera.position.set(Math.sin(a) * d + (Math.random() - 0.5) * shake, centre.y + S * 0.35 + (Math.random() - 0.5) * shake, Math.cos(a) * d);
      camera.lookAt(centre);
      renderer.render(scene, camera);
      if (t < DUR) { requestAnimationFrame(tick); return; }
      el.classList.remove('in'); el.classList.add('out');
      setTimeout(() => {
        el.remove();
        scene.remove(m.holder);
        for (const f of K.fx) scene.remove(f.mesh);
        K.fx = []; K.flash.intensity = 0;
        done();
      }, 280);
    };
    requestAnimationFrame(tick);
  });
}
