// Boot: renderer, asset loading, audio unlock, and screen routing.
import './styles.css';
import * as THREE from 'three';
import { View } from './render/scene.js';
import { Board } from './render/board.js';
import { ObjMarks } from './render/objmarks.js';
import { Fx, setFxTextures } from './render/fx.js';
import { Units } from './render/units.js';
import { loadAssets, assets, cloneModel } from './render/assets.js';
import { warmLabels } from './render/labels.js';
import { MECH_ORDER } from './data/mechs.js';
import { Hud } from './ui/hud.js';
import { Screens, VERSION_TEXT } from './ui/screens.js';
import { Battle } from './battle.js';
import { Multiplayer } from './ui/mp.js';
import { CareerUI } from './ui/careerui.js';
import { prerenderThumbs, preloadSpins } from './ui/mechinfo.js';
import { installDrag } from './ui/drag.js';
import { PerfHud } from './ui/perfhud.js';
installDrag();
import { initAudio, loadSamples, setMusicFiles, applyVolumes, playMusic, MUSIC, BATTLE_MUSIC, audioReady, suspendAudio, wakeAudio } from './audio.js';
import { MANIFEST, SOUNDS, MUSIC_FILES, VOICES, MECH_BODIES } from './manifest.js';
import { settings } from './settings.js';
import { createBattle } from './engine/game.js';
import { generateMap } from './engine/mapgen.js';

const BASE = import.meta.env.BASE_URL;

// Self-hosted fonts (SIL OFL)
const fontCss = [['Orbitron', 400], ['Orbitron', 700], ['Orbitron', 900], ['Rajdhani', 500], ['Rajdhani', 600], ['Rajdhani', 700]]
  .map(([f, w]) => `@font-face{font-family:'${f}';font-weight:${w};font-style:normal;font-display:swap;src:url('${BASE}assets/fonts/${f.toLowerCase()}-${w}.woff2') format('woff2');}`).join('');
document.head.appendChild(Object.assign(document.createElement('style'), { textContent: fontCss }));

const appEl = document.getElementById('app');
const view = new View(document.getElementById('gl'));
const board = new Board(view);
const fx = new Fx(view);
const units = new Units(view, board, fx);
const hud = new Hud(appEl);
const app = { view, board, fx, units, hud, objmarks: new ObjMarks(view) };
app.battle = new Battle(app);
app.screens = new Screens(app);
app.mp = new Multiplayer(app);
app.career = new CareerUI(app);

let backdropOn = false;
app.showBackdrop = (on) => {
  if (!on) { backdropOn = false; view.rig.auto = null; return; }
  if (backdropOn) return;
  backdropOn = true;
  const seed = 7 + Math.floor(Math.random() * 1000);
  const biomes = ['desert', 'temperate', 'desert', 'city', 'volcanic', 'desert', 'arctic'];
  const map = generateMap({ size: [11, 11], biome: biomes[seed % biomes.length], seed, hills: 0.7 });
  const { state } = createBattle({
    seed, map, objective: { type: 'destroy' },
    sides: [
      { name: 'A', colors: { primary: 0x283a6c }, units: [{ chassis: 'warden' }, { chassis: 'halberd' }, { chassis: 'skitter' }] },
      { name: 'B', colors: { primary: 0x8c2e1c }, units: [{ chassis: 'juggernaut' }, { chassis: 'mantis' }, { chassis: 'vesper' }] },
    ],
    deploy: [[6, 5, 7], [3, 4, 2]],
  });
  board.build(map);
  units.build(state, [{ primary: 0x283a6c }, { primary: 0x8c2e1c }]);
  units.speed = 1;
  const c = board.center;
  view.rig.jump(c.x, c.z);
  view.rig.distGoal = window.innerWidth < window.innerHeight ? 30 : 22;
  view.rig.pitchGoal = 0.62;
  view.rig.auto = { yawSpeed: 0.06 };
};
app.startBattle = (cfg, onEnd) => {
  // kept so a lost battle can be retried from its results screen
  app.lastBattle = { cfg: structuredClone(cfg), onEnd };
  app.screens.clear();
  app.showBackdrop(false);
  app.battle.start(cfg, onEnd);
};
app.startNetBattle = (m, net, side, onEnd) => {
  app.lastBattle = null;
  app.screens.clear();
  app.showBackdrop(false);
  if (m.cfg) app.battle.start(m.cfg, onEnd, { net, side });
  else app.battle.resume(m.state, onEnd, { net, side });
};
app.resume = (state) => {
  app.lastBattle = null;
  app.screens.clear();
  app.showBackdrop(false);
  const mode = state.meta?.mode;
  const onEnd = mode === 'career' ? (s) => app.career.debrief(s) : mode === 'training' ? (s) => app.screens.results(s, () => app.career.open()) : (s) => app.screens.results(s, () => app.screens.skirmishSetup());
  app.battle.resume(state, onEnd);
};
appEl.classList.toggle('crt', !!settings.scanlines);
app.perf = new PerfHud(app);
app.perf.setEnabled(settings.perfHud);
app.applySettings = () => {
  appEl.classList.toggle('crt', !!settings.scanlines);
  app.perf?.setEnabled(settings.perfHud);
  applyVolumes();
  view.applySettings();
  board.setGridVisible(settings.showGrid);
  units.speed = settings.animSpeed; fx.speed = settings.animSpeed;
};

// Audio needs a user gesture before it can start
const unlock = async () => {
  if (audioReady()) { wakeAudio(true); return; }
  initAudio();
  applyVolumes();
  setMusicFiles(Object.fromEntries(Object.entries(MUSIC_FILES).map(([k, v]) => [k, BASE + v])));
  playMusic(app.battle.running ? BATTLE_MUSIC[(app.battle.state?.seed || 0) % BATTLE_MUSIC.length] : MUSIC.title);
  await loadSamples(Object.fromEntries(Object.entries({ ...SOUNDS, ...VOICES }).map(([k, spec]) => {
    const urls = (Array.isArray(spec) ? spec : spec.urls).map((u) => BASE + u);
    return [k, Array.isArray(spec) ? urls : { ...spec, urls }];
  })));
};
// The title song starts on the intro straight away where autoplay is allowed (the Android app);
// in a browser it starts with the first tap.
setMusicFiles(Object.fromEntries(Object.entries(MUSIC_FILES).map(([k, v]) => [k, BASE + v])));
playMusic(MUSIC.title);
window.addEventListener('pointerdown', unlock, { capture: true });
window.addEventListener('keydown', unlock, { capture: true });
// iPhones count only the end of a touch as the tap that may restart sound
for (const ev of ['pointerup', 'touchend']) window.addEventListener(ev, () => wakeAudio(true), { capture: true, passive: true });
window.addEventListener('pageshow', () => wakeAudio());
window.addEventListener('focus', () => wakeAudio());
document.addEventListener('visibilitychange', () => { if (document.hidden) app.battle.save(); suspendAudio(document.hidden); });
window.__appPause = (paused) => { if (paused) app.battle.save(); suspendAudio(paused); }; // called by the Android wrapper

// Load assets, then show the title screen
const bar = document.getElementById('ldbar');
loadAssets(MANIFEST, (f) => { bar.style.width = Math.round(f * 100) + '%'; }).then(() => {
  setFxTextures({ glow: assets.textures.glow, smoke: assets.textures.smoke });
  // tone the bright Kenney props down to sit with the darker tile palettes
  for (const k of ['tree', 'tree2', 'tree_dark', 'pine', 'tree_snow', 'tree_snow2', 'cactus', 'cactus2', 'tree_dead', 'log', 'rock', 'rock2', 'rock_tall']) {
    assets.models[k]?.traverse((o) => { if (o.isMesh) for (const m of [].concat(o.material)) if (!m.userData.toned) { m.color.lerp(new THREE.Color(0x8a7a4e), 0.4).multiplyScalar(0.8); m.userData.toned = true; } });
  }
  prerenderThumbs();
  preloadSpins(); // the market turntables download in the background while the title screen waits
  // label placements for every mech, worked out quietly while the title screen waits
  warmLabels(MECH_ORDER, (id) => { const b = MECH_BODIES[id], src = b && assets.models[b.model]; if (!src) return null; const m = cloneModel(src); m.scale.x *= b.wide || 1; m.scale.z *= b.wide || 1; return m; });
  // intro screen: the key art waits for a tap (which also switches the sound on)
  const ld = document.getElementById('loading');
  app.screens.title();
  ld.classList.add('ready');
  document.getElementById('ldtext').textContent = 'Ready';
  document.getElementById('iver').textContent = VERSION_TEXT;
  document.getElementById('istart').classList.remove('hidden');
  const go = () => {
    ld.removeEventListener('pointerup', go);
    ld.style.opacity = 0; ld.style.pointerEvents = 'none';
    setTimeout(() => ld.remove(), 500);
  };
  ld.addEventListener('pointerup', go);
  window.addEventListener('keydown', function k(e) { if (e.key === 'Enter' || e.key === ' ') { window.removeEventListener('keydown', k); go(); } });
});
// Offline support (production builds only)
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  // When a new version's service worker takes over, reload once so the player sees it.
  const hadController = !!navigator.serviceWorker.controller;
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloaded) return;
    reloaded = true;
    app.battle.save();
    location.reload();
  });
  window.addEventListener('load', () => navigator.serviceWorker.register(BASE + 'sw.js', { updateViaCache: 'none' }).then((r) => r.update()).catch((e) => console.warn('SW failed', e)));
}
window.__app = app;
app.settings = settings;
