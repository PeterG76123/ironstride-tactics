// Audio: sampled SFX/music when asset files are available, synthesized fallback otherwise.
import { settings } from './settings.js';
import { makeRng } from './engine/rng.js';

let ctx = null, master, sfxBus, musicBus, voiceBus, noiseBuf, comp, delaySend, fileGain;
let active = 0;
const MAX_VOICES = 28;

export function audioReady() { return !!ctx; }
export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14; comp.ratio.value = 4; comp.attack.value = 0.005; comp.release.value = 0.2;
  master = ctx.createGain(); master.connect(comp); comp.connect(ctx.destination);
  sfxBus = ctx.createGain(); sfxBus.connect(master);
  musicBus = ctx.createGain(); musicBus.connect(master);
  voiceBus = ctx.createGain(); voiceBus.connect(master);
  // shared delay for music space
  const d = ctx.createDelay(1.0); d.delayTime.value = 0.32;
  const fb = ctx.createGain(); fb.gain.value = 0.32;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2200;
  d.connect(lp); lp.connect(fb); fb.connect(d); lp.connect(musicBus);
  delaySend = d;
  // streamed songs go through their own gain: phone browsers ignore <audio>.volume
  fileGain = ctx.createGain(); fileGain.gain.value = Math.min(1, settings.music * settings.master); fileGain.connect(ctx.destination);
  if (fileEl) routeFile(fileEl);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const data = noiseBuf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  applyVolumes();
  // Another app taking the sound (a video, a call, a voice note) leaves the context
  // 'interrupted' or 'suspended'. Try again once it hands the sound back.
  const c = ctx;
  c.onstatechange = () => { if (c === ctx && c.state !== 'running' && c.state !== 'closed' && !suspended) setTimeout(wakeAudio, 400); };
  ctxClock = -1; ctxStuck = 0; ctxDead = false;
  // unlock speech on iOS
  try { if (window.speechSynthesis) { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u); } } catch { /* */ }
}
export function applyVolumes() {
  syncFile();
  if (!ctx) return;
  master.gain.value = settings.master;
  sfxBus.gain.value = settings.sfx;
  musicBus.gain.value = settings.music * 0.55;
  voiceBus.gain.value = 0.9;
}
// Bring the sound back after something else took it. Called on every tap (iPhones only let a tap
// restart audio), when the page is shown again, and when the context changes state by itself.
// A context that claims to run but whose clock has stopped is dead: build a fresh one.
let ctxClock = -1, ctxStuck = 0, ctxDead = false;
export function wakeAudio(fromTap = false) {
  if (!ctx || suspended || document.hidden) return;
  if (ctxDead && fromTap) { rebuildContext(); return; }
  if (ctx.state !== 'running') {
    const c = ctx;
    try { c.resume().catch(() => {}); } catch { /* */ }
    // a tap that can't wake it means the context is stuck: the next tap starts a fresh one
    if (fromTap) setTimeout(() => { if (c === ctx && c.state !== 'running' && c.state !== 'closed' && !suspended && !document.hidden) ctxDead = true; }, 800);
  }
  syncFile();
}
function rebuildContext() {
  console.warn('[audio] sound stopped: rebuilding the audio context');
  const old = ctx;
  ctx = null;
  try { old.onstatechange = null; old.close().catch(() => {}); } catch { /* */ }
  initAudio();
  // decoded samples are plain buffers and play in the new context; the song needs a new player
  if (fileEl) { fileEl.routed = false; rebuildFile('new context'); }
  if (seq && !seq.file) { const idx = seq.idx; stopMusic(); playMusic(idx); }
}
setInterval(() => {
  if (!ctx || suspended || document.hidden || ctx.state !== 'running') { ctxClock = -1; ctxStuck = 0; return; }
  if (ctx.currentTime === ctxClock) { if (++ctxStuck >= 2) ctxDead = true; }
  else { ctxClock = ctx.currentTime; ctxStuck = 0; ctxDead = false; }
}, 1500);
// pause everything while the game is in the background (tab hidden or Android app paused)
export function suspendAudio(s) {
  suspended = s;
  if (fileEl) { if (s) fileEl.pause(); else syncFile(); }
  if (!ctx) return;
  if (s) { ctxClock = -1; ctxStuck = 0; try { ctx.suspend().catch(() => {}); } catch { /* */ } } else wakeAudio();
}

// ------------------------------------------------------------------ primitives
function out(vol, pan, bus = sfxBus) {
  const g = ctx.createGain(); g.gain.value = vol;
  if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); g.connect(p); p.connect(bus); }
  else g.connect(bus);
  return g;
}
function env(g, t, a, peak, dcy, sustain = 0) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + a);
  g.gain.exponentialRampToValueAtTime(Math.max(sustain, 0.0001), t + a + dcy);
}
function osc(type, f0, f1, t, dur, dest, vol = 1, a = 0.005) {
  const o = ctx.createOscillator(); o.type = type;
  o.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(f1, 1), t + dur);
  const g = ctx.createGain(); env(g, t, a, vol, dur);
  o.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + a + 0.05);
  return o;
}
function noise(t, dur, dest, vol, ftype, f0, f1, q = 1, a = 0.003) {
  const s = ctx.createBufferSource(); s.buffer = noiseBuf;
  s.loop = dur > 1.9;
  const f = ctx.createBiquadFilter(); f.type = ftype; f.Q.value = q;
  f.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(Math.max(f1, 10), t + dur);
  const g = ctx.createGain(); env(g, t, a, vol, dur);
  s.connect(f); f.connect(g); g.connect(dest);
  s.start(t, Math.random() * 1.5); s.stop(t + dur + a + 0.05);
  return s;
}

function metalHit(t, d, base, weight, ring) {
  const ratios = [1, 2.32 + Math.random() * 0.5, 4.1 + Math.random() * 0.9, 6.8 + Math.random() * 1.4, 9.9 + Math.random() * 2];
  ratios.forEach((r, i) => {
    const f = base * r * (0.97 + Math.random() * 0.06);
    osc(i % 2 ? 'triangle' : 'sine', f, f * (0.985 + Math.random() * 0.01), t, ring * (0.75 - i * 0.11) + Math.random() * 0.1, d, weight * (0.34 - i * 0.05));
  });
  noise(t, 0.07, d, 0.9 * weight, 'bandpass', 2200 + Math.random() * 1800, 900, 1.6, 0.001); // the strike
  noise(t + 0.01, 0.22, d, 0.6 * weight, 'lowpass', 900, 120, 1, 0.004); // body of the impact
  osc('sine', 95 + Math.random() * 25, 32, t, 0.32, d, 0.9 * weight); // weight behind it
  if (Math.random() < 0.6) noise(t + 0.05 + Math.random() * 0.06, 0.12, d, 0.3 * weight, 'highpass', 3500, 2000, 1); // rattle of loose plating
}

// ------------------------------------------------------------------ SFX bank
const SFX = {
  laserS(t, d) { osc('square', 1800, 600, t, 0.14, d, 0.25); osc('sine', 2400, 900, t, 0.1, d, 0.2); },
  laserM(t, d) { osc('sawtooth', 1400, 300, t, 0.22, d, 0.25); osc('square', 900, 250, t, 0.2, d, 0.15); },
  laserL(t, d) { osc('sawtooth', 900, 120, t, 0.42, d, 0.32); osc('square', 450, 90, t, 0.4, d, 0.2); noise(t, 0.3, d, 0.15, 'bandpass', 3000, 800, 2); },
  pulse(t, d) { for (let i = 0; i < 3; i++) osc('square', 1600 - i * 200, 700, t + i * 0.055, 0.05, d, 0.22); },
  ion(t, d) { osc('sawtooth', 220, 1800, t, 0.12, d, 0.3); noise(t, 0.5, d, 0.5, 'bandpass', 4000, 600, 3); osc('sine', 120, 40, t, 0.4, d, 0.5); },
  flame(t, d) { noise(t, 0.45, d, 0.4, 'lowpass', 1600, 400, 0.7, 0.04); },
  mg(t, d) { noise(t, 0.05, d, 0.45, 'bandpass', 2500, 1200, 1.2); osc('square', 180, 90, t, 0.04, d, 0.2); },
  acS(t, d) { noise(t, 0.15, d, 0.6, 'lowpass', 3000, 400, 1); osc('sine', 160, 50, t, 0.12, d, 0.5); },
  acM(t, d) { noise(t, 0.25, d, 0.7, 'lowpass', 2400, 250, 1); osc('sine', 120, 40, t, 0.2, d, 0.7); },
  acL(t, d) { noise(t, 0.4, d, 0.85, 'lowpass', 2000, 150, 1); osc('sine', 90, 30, t, 0.35, d, 0.9); },
  acXL(t, d) { noise(t, 0.6, d, 1.0, 'lowpass', 1600, 100, 1); osc('sine', 70, 25, t, 0.5, d, 1.0); osc('square', 60, 30, t, 0.25, d, 0.3); },
  rail(t, d) { osc('sine', 400, 4000, t, 0.25, d, 0.25, 0.2); noise(t + 0.22, 0.3, d, 0.9, 'highpass', 3000, 800, 1); osc('sine', 150, 40, t + 0.22, 0.3, d, 0.6); },
  rocket(t, d) { noise(t, 0.5, d, 0.5, 'bandpass', 800, 2400, 2, 0.02); },
  lrm(t, d) { for (let i = 0; i < 4; i++) noise(t + i * 0.07, 0.4, d, 0.32, 'bandpass', 700, 2000, 2, 0.02); },
  expS(t, d) { noise(t, 0.6, d, 0.9, 'lowpass', 2000, 120, 1); osc('sine', 100, 30, t, 0.5, d, 0.7); },
  expL(t, d) { noise(t, 1.6, d, 1.2, 'lowpass', 1400, 60, 1, 0.01); osc('sine', 70, 20, t, 1.2, d, 1.1); noise(t + 0.1, 1.2, d, 0.4, 'bandpass', 600, 100, 1); },
  hit(t, d) { noise(t, 0.12, d, 0.6, 'highpass', 2500, 1200, 1); osc('square', 340, 200, t, 0.18, d, 0.2); osc('triangle', 1250, 1000, t, 0.25, d, 0.12); },
  hitArmor(t, d) { noise(t, 0.08, d, 0.35, 'bandpass', 1800, 900, 2); },
  // Mech-on-mech impacts: a thick metal plate ringing. Inharmonic partials (like a struck
  // steel plate) are re-tuned at random every time, so no two kicks sound alike.
  clang(t, d) { metalHit(t, d, 120 + Math.random() * 110, 1.0, 0.9); },
  clangLight(t, d) { metalHit(t, d, 260 + Math.random() * 160, 0.7, 0.55); },
  step(t, d) { osc('sine', 70, 30, t, 0.3, d, 0.9); noise(t, 0.2, d, 0.4, 'lowpass', 400, 80, 1); },
  stepHeavy(t, d) { osc('sine', 55, 22, t, 0.45, d, 1.0); noise(t, 0.3, d, 0.5, 'lowpass', 300, 60, 1); osc('square', 40, 25, t, 0.15, d, 0.12); },
  alarm(t, d) { osc('square', 880, 880, t, 0.12, d, 0.18); osc('square', 660, 660, t + 0.16, 0.12, d, 0.18); },
  beep(t, d) { osc('square', 1200, 1200, t, 0.06, d, 0.12); },
  lockOn(t, d) { osc('sine', 1600, 1600, t, 0.08, d, 0.2); osc('sine', 2000, 2000, t + 0.1, 0.12, d, 0.2); },
  lockTick(t, d) { osc('sine', 1300, 1300, t, 0.03, d, 0.12); },
  shutdown(t, d) { osc('sawtooth', 600, 30, t, 1.6, d, 0.3); noise(t, 1.2, d, 0.2, 'lowpass', 1500, 80, 1); },
  startup(t, d) { osc('sawtooth', 40, 500, t, 1.5, d, 0.25, 0.3); osc('sine', 80, 160, t + 0.5, 1.0, d, 0.25); },
  coolant(t, d) { noise(t, 1.2, d, 0.6, 'highpass', 3000, 1500, 0.8, 0.05); },
  ui(t, d) { osc('square', 900, 900, t, 0.04, d, 0.15); osc('square', 1350, 1350, t + 0.04, 0.04, d, 0.12); },
  uiBack(t, d) { osc('square', 700, 500, t, 0.08, d, 0.15); },
  type(t, d) { noise(t, 0.015, d, 0.12, 'bandpass', 3500, 3500, 3); },
  pdFire(t, d) { noise(t, 0.04, d, 0.3, 'bandpass', 4000, 2000, 1); },
  jumpStart(t, d) { noise(t, 0.4, d, 0.5, 'bandpass', 400, 1400, 1.2, 0.05); },
  ammoBoom(t, d) { SFX.expL(t, d); noise(t + 0.3, 0.8, d, 0.7, 'lowpass', 2000, 100, 1); },
  splash(t, d) { noise(t, 0.6, d, 0.4, 'bandpass', 900, 300, 0.8, 0.02); },
  treeFall(t, d) { noise(t, 0.7, d, 0.35, 'lowpass', 1200, 200, 1, 0.05); },
  dice(t, d) { for (let i = 0; i < 5; i++) noise(t + i * 0.045 + Math.random() * 0.02, 0.03, d, 0.35, 'bandpass', 2500 + Math.random() * 1500, 2000, 4); },
  select(t, d) { osc('sine', 660, 990, t, 0.08, d, 0.18); osc('triangle', 1320, 1320, t + 0.05, 0.06, d, 0.1); },
  confirm(t, d) { osc('square', 523, 523, t, 0.07, d, 0.12); osc('square', 784, 784, t + 0.07, 0.1, d, 0.12); osc('sine', 1046, 1046, t + 0.14, 0.18, d, 0.14); },
  error(t, d) { osc('square', 220, 180, t, 0.18, d, 0.15); },
  servo(t, d) { osc('sawtooth', 180, 320, t, 0.25, d, 0.08, 0.05); noise(t, 0.2, d, 0.08, 'bandpass', 1200, 1800, 3, 0.05); },
  whoosh(t, d) { noise(t, 0.35, d, 0.25, 'bandpass', 600, 2400, 1.5, 0.08); },
  phase(t, d) { osc('sine', 392, 392, t, 0.12, d, 0.14); osc('sine', 587, 587, t + 0.1, 0.12, d, 0.14); osc('sine', 784, 784, t + 0.2, 0.3, d, 0.16); },
  crit(t, d) { osc('square', 1400, 700, t, 0.12, d, 0.18); osc('square', 1400, 700, t + 0.14, 0.12, d, 0.18); },
  // deep body of a big impact: falling sub-bass with harmonics phone speakers can carry
  thump(t, d) { osc('sine', 82, 30, t, 0.6, d, 1.0); osc('triangle', 165, 55, t, 0.35, d, 0.45); noise(t, 0.35, d, 0.6, 'lowpass', 600, 60, 1, 0.004); },
  // the ground rolling on after a mech goes up
  rumble(t, d) { noise(t, 2.6, d, 0.75, 'lowpass', 220, 50, 0.9, 0.06); osc('sine', 48, 34, t, 2.2, d, 0.5, 0.08); },
  fallHeavy(t, d) { osc('sine', 90, 30, t, 0.7, d, 1.0); noise(t, 0.8, d, 0.7, 'lowpass', 900, 80, 1, 0.01); },
};

// ------------------------------------------------------------------ sampled sounds
// name -> array of AudioBuffers (variants). Filled by loadSamples() if asset files exist.
const SAMPLES = {};
const SAMPLE_GAIN = {};
export async function loadSamples(manifest) {
  if (!ctx) return;
  await Promise.all(Object.entries(manifest).map(async ([name, spec]) => {
    const urls = Array.isArray(spec) || typeof spec === 'string' ? spec : spec.urls;
    const bufs = [];
    if (spec.gain) SAMPLE_GAIN[name] = spec.gain;
    for (const url of [].concat(urls)) {
      try {
        const r = await fetch(url);
        if (!r.ok) continue;
        bufs.push(await ctx.decodeAudioData(await r.arrayBuffer()));
      } catch { /* missing file: synth fallback */ }
    }
    if (bufs.length) SAMPLES[name] = bufs;
  }));
}
function playSample(name, t, dest, rate = 1) {
  const list = SAMPLES[name];
  if (!list) return false;
  const s = ctx.createBufferSource();
  s.buffer = list[Math.floor(Math.random() * list.length)];
  s.playbackRate.value = rate * (0.95 + Math.random() * 0.1);
  if (SAMPLE_GAIN[name]) { const g = ctx.createGain(); g.gain.value = SAMPLE_GAIN[name]; s.connect(g); g.connect(dest); }
  else s.connect(dest);
  s.start(t);
  return true;
}

// play a sound. opts: vol, pan, dist (meters; attenuates), delay
// ------------------------------------------------------------------ radio chatter
// One transmission at a time; priority >= 2 may cut in. Music ducks underneath.
let radioSrc = null, radioEnd = 0, radioLast = {};
export function radio(name, priority = 1) {
  if (!ctx || !settings.voice) return;
  const list = SAMPLES['v_' + name];
  if (!list) return;
  const now = ctx.currentTime;
  if (now < radioEnd && priority < 2) return;
  if (priority < 2 && radioLast[name] && now - radioLast[name] < 4) return;
  radioLast[name] = now;
  if (radioSrc) { try { radioSrc.stop(); } catch { /* already stopped */ } }
  const buf = list[Math.floor(Math.random() * list.length)];
  const s = ctx.createBufferSource();
  s.buffer = buf;
  const g = ctx.createGain(); g.gain.value = settings.voiceVol ?? 0.9;
  s.connect(g); g.connect(voiceBus);
  s.start(now + 0.02);
  radioSrc = s;
  radioEnd = now + buf.duration;
  const m = settings.music * 0.55;
  musicBus.gain.setTargetAtTime(m * 0.45, now, 0.05);
  musicBus.gain.setTargetAtTime(m, now + buf.duration, 0.3);
}

export function play(name, opts = {}) {
  if (!ctx || (!SFX[name] && !SAMPLES[name])) return;
  let vol = opts.vol ?? 1;
  if (opts.dist !== undefined) {
    vol *= 1 / (1 + Math.pow(opts.dist / 140, 1.6));
    if (vol < 0.02) return;
  }
  if (active >= MAX_VOICES) return;
  active++; setTimeout(() => active--, 900);
  const t = ctx.currentTime + (opts.delay || 0) + 0.005;
  const dest = out(vol, opts.pan || 0);
  if (playSample(name, t, dest, opts.rate)) return;
  SFX[name](t, dest);
}

// ------------------------------------------------------------------ loops (engine hum, jump jets)
export function makeLoop(kind) {
  if (!ctx) return { set() {}, stop() {} };
  const g = ctx.createGain(); g.gain.value = 0; g.connect(sfxBus);
  let src, filt;
  if (kind === 'jet') {
    src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
    filt = ctx.createBiquadFilter(); filt.type = 'bandpass'; filt.frequency.value = 700; filt.Q.value = 0.8;
    src.connect(filt); filt.connect(g); src.start();
  } else {
    src = ctx.createOscillator(); src.type = 'sawtooth'; src.frequency.value = 38;
    filt = ctx.createBiquadFilter(); filt.type = 'lowpass'; filt.frequency.value = 180;
    src.connect(filt); filt.connect(g); src.start();
  }
  return {
    set(vol, pitch = 1) {
      const t = ctx.currentTime;
      g.gain.setTargetAtTime(vol, t, 0.08);
      if (kind === 'jet') filt.frequency.setTargetAtTime(500 + pitch * 900, t, 0.1);
      else { src.frequency.setTargetAtTime(32 + pitch * 26, t, 0.2); filt.frequency.setTargetAtTime(140 + pitch * 260, t, 0.2); }
    },
    stop() { try { g.gain.setTargetAtTime(0, ctx.currentTime, 0.05); setTimeout(() => { src.stop(); g.disconnect(); }, 300); } catch { /* */ } },
  };
}

// ------------------------------------------------------------------ voice ("onboard computer")
let voiceObj = null, lastSaid = {}, speaking = false;
function pickVoice() {
  if (!window.speechSynthesis) return null;
  const vs = speechSynthesis.getVoices();
  if (!vs.length) return null;
  const pref = ['Zira', 'Samantha', 'Google UK English Female', 'Female', 'Karen', 'Moira', 'Serena', 'Google US English'];
  for (const p of pref) { const v = vs.find((x) => x.name.includes(p) && x.lang.startsWith('en')); if (v) return v; }
  return vs.find((x) => x.lang.startsWith('en')) || vs[0];
}
if (typeof window !== 'undefined' && window.speechSynthesis) speechSynthesis.onvoiceschanged = () => { voiceObj = pickVoice(); };

export function say(text, priority = 1, cooldown = 4) {
  if (!settings.voiceOn || !window.speechSynthesis) return; // voice optional
  const now = performance.now() / 1000;
  if (lastSaid[text] && now - lastSaid[text] < cooldown) return;
  if (speaking && priority < 2) return;
  lastSaid[text] = now;
  if (priority >= 2) speechSynthesis.cancel();
  if (!voiceObj) voiceObj = pickVoice();
  const u = new SpeechSynthesisUtterance(text);
  if (voiceObj) u.voice = voiceObj;
  u.rate = 1.08; u.pitch = 0.85; u.volume = Math.min(1, settings.sfx * settings.master * 1.2);
  u.onstart = () => { speaking = true; };
  u.onend = u.onerror = () => { speaking = false; };
  play('beep', { vol: 0.6 });
  speechSynthesis.speak(u);
}
export function stopVoice() { try { speechSynthesis.cancel(); } catch { /* */ } speaking = false; }

// ------------------------------------------------------------------ music sequencer
const NOTE = (m) => 440 * Math.pow(2, (m - 69) / 12);
const MINOR = [0, 2, 3, 5, 7, 8, 10];
const PHRYG = [0, 1, 3, 5, 7, 8, 10];
const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const DORIAN = [0, 2, 3, 5, 7, 9, 10];
const TRACKS = [
  { name: 'Title: Neon Requiem', bpm: 84, root: 38, scale: MINOR, prog: [0, 5, 2, 6], style: 'epic', seed: 11 },
  { name: 'Battle: Hexfire Funk', bpm: 112, root: 40, scale: DORIAN, prog: [0, 3, 0, 4], style: 'funk', seed: 22 },
  { name: 'Battle: Glass Horizon', bpm: 124, root: 45, scale: MINOR, prog: [0, 5, 3, 6], style: 'drive', seed: 33 },
  { name: 'Battle: Iron Groove', bpm: 104, root: 36, scale: DORIAN, prog: [0, 0, 3, 6], style: 'funk', seed: 44 },
  { name: 'Hangar: Chrome Lounge', bpm: 92, root: 42, scale: DORIAN, prog: [0, 3, 5, 4], style: 'ambient', seed: 55 },
  { name: 'Victory', bpm: 100, root: 43, scale: MAJOR, prog: [0, 3, 4, 0], style: 'fanfare', seed: 66, once: true },
  { name: 'Defeat', bpm: 66, root: 38, scale: MINOR, prog: [0, 5, 3, 4], style: 'somber', seed: 77, once: true },
];
export const MUSIC = { title: 0, combat1: 1, combat2: 2, combat3: 3, menu: 4, victory: 5, defeat: 6, combat4: 7 };
// battle songs, one picked per battle
export const BATTLE_MUSIC = [MUSIC.combat1, MUSIC.combat2, MUSIC.combat3, MUSIC.combat4];
export const TRACK_NAMES = TRACKS.map((t) => t.name);

let seq = null;
function deg(tr, d, oct = 0) { const s = tr.scale; const n = ((d % 7) + 7) % 7; return tr.root + s[n] + 12 * (Math.floor(d / 7) + oct); }

function inst(kind, t, midi, dur, vol) {
  const f = NOTE(midi);
  if (kind === 'bass') {
    const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f;
    const o2 = ctx.createOscillator(); o2.type = 'square'; o2.frequency.value = f / 2;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 6;
    lp.frequency.setValueAtTime(900, t); lp.frequency.exponentialRampToValueAtTime(180, t + dur);
    const g = ctx.createGain(); env(g, t, 0.01, vol, dur);
    o.connect(lp); o2.connect(lp); lp.connect(g); g.connect(musicBus);
    o.start(t); o2.start(t); o.stop(t + dur + 0.1); o2.stop(t + dur + 0.1);
  } else if (kind === 'arp' || kind === 'lead') {
    const o = ctx.createOscillator(); o.type = kind === 'arp' ? 'square' : 'sawtooth'; o.frequency.value = f;
    const o2 = ctx.createOscillator(); o2.type = 'sawtooth'; o2.frequency.value = f * 1.006;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = kind === 'arp' ? 2400 : 3200; lp.Q.value = 2;
    const g = ctx.createGain(); env(g, t, kind === 'lead' ? 0.03 : 0.005, vol, dur);
    o.connect(lp); o2.connect(lp); lp.connect(g); g.connect(musicBus);
    const s = ctx.createGain(); s.gain.value = 0.35; g.connect(s); s.connect(delaySend);
    o.start(t); o2.start(t); o.stop(t + dur + 0.1); o2.stop(t + dur + 0.1);
  } else if (kind === 'pad' || kind === 'brass') {
    const g = ctx.createGain();
    const atk = kind === 'pad' ? Math.min(0.8, dur * 0.4) : 0.06;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + atk);
    g.gain.setValueAtTime(vol, t + dur * 0.8); g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.3);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = kind === 'pad' ? 1100 : 1800;
    lp.connect(g); g.connect(musicBus);
    const s = ctx.createGain(); s.gain.value = 0.25; g.connect(s); s.connect(delaySend);
    for (const det of [-7, 0, 7]) {
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = det;
      o.connect(lp); o.start(t); o.stop(t + dur + 0.4);
    }
  }
}
function drum(kind, t, vol) {
  if (kind === 'kick') { osc('sine', 150, 42, t, 0.28, musicBus, vol); }
  else if (kind === 'snare') { noise(t, 0.18, musicBus, vol * 0.7, 'bandpass', 1900, 1200, 0.8); osc('triangle', 220, 160, t, 0.1, musicBus, vol * 0.4); }
  else if (kind === 'hat') { noise(t, 0.04, musicBus, vol * 0.3, 'highpass', 7500, 7500, 1); }
  else if (kind === 'tom') { osc('sine', 120, 70, t, 0.3, musicBus, vol * 0.8); }
  else if (kind === 'crash') { noise(t, 1.2, musicBus, vol * 0.35, 'highpass', 5000, 3000, 0.7); }
}

function scheduleStep(tr, step, t, st) {
  const sd = 60 / tr.bpm / 4; // 16th
  const bar = Math.floor(step / 16), s = step % 16;
  const chordDeg = tr.prog[bar % tr.prog.length];
  const section = Math.floor(bar / 8) % 2; // A/B
  const rng = st.rng;
  const style = tr.style;
  const chord = [chordDeg, chordDeg + 2, chordDeg + 4];
  if (s === 0) {
    if (bar % 8 === 0 && bar > 0 && style !== 'ambient') drum('crash', t, 0.6);
    // pad chord for the whole bar
    const pv = style === 'ambient' || style === 'epic' || style === 'somber' ? 0.07 : 0.045;
    for (const c of chord) inst('pad', t, deg(tr, c, 0), sd * 16, pv);
    if (style === 'epic' && section === 1) for (const c of chord) inst('brass', t, deg(tr, c, 1), sd * 6, 0.05);
    if (style === 'fanfare') for (const c of chord) inst('brass', t, deg(tr, c, 1), sd * 7, 0.07);
    // generate a lead motif per bar
    st.motif = [];
    for (let i = 0; i < 8; i++) st.motif.push(rng() < 0.6 ? chord[Math.floor(rng() * 3)] + (rng() < 0.3 ? 7 : 0) : null);
  }
  if (style === 'funk') { funkStep(tr, s, t, sd, chordDeg, chord, section, st); return; }
  // bass
  if (style === 'drive') { if (s % 2 === 0) inst('bass', t, deg(tr, chordDeg, -1) + (s % 8 === 6 ? 12 : 0), sd * 1.8, 0.16); }
  else if (style === 'heavy') { if (s === 0 || s === 3 || s === 6 || s === 10 || s === 12) inst('bass', t, deg(tr, chordDeg, -1), sd * 2.5, 0.2); }
  else if (style === 'epic' || style === 'somber') { if (s === 0 || s === 8) inst('bass', t, deg(tr, chordDeg, -1), sd * 7.5, 0.16); }
  else if (style === 'ambient') { if (s === 0) inst('bass', t, deg(tr, chordDeg, -1), sd * 14, 0.12); }
  else if (style === 'fanfare') { if (s % 4 === 0) inst('bass', t, deg(tr, chordDeg, -1), sd * 3.5, 0.15); }
  // arp
  const arpOn = style === 'drive' || style === 'ambient' || (style === 'epic' && section === 1) || style === 'heavy';
  if (arpOn && (style !== 'heavy' || s % 2 === 0)) {
    const pat = [0, 1, 2, 1, 0, 2, 1, 2];
    const idx = pat[(s >> (style === 'ambient' ? 1 : 0)) % 8];
    if (style !== 'ambient' || s % 2 === 0) inst('arp', t, deg(tr, chord[idx], 1), sd * 0.9, style === 'ambient' ? 0.035 : 0.04);
  }
  // lead (section B)
  if (section === 1 && (style === 'drive' || style === 'heavy' || style === 'epic') && s % 2 === 0) {
    const n = st.motif[s / 2];
    if (n !== null && n !== undefined) inst('lead', t, deg(tr, n, 1), sd * 1.8, 0.05);
  }
  // drums
  if (style === 'drive') {
    if (s % 4 === 0) drum('kick', t, 0.7);
    if (s === 4 || s === 12) drum('snare', t, 0.7);
    if (s % 2 === 0) drum('hat', t, 0.6);
    if (s === 14 && bar % 4 === 3) drum('tom', t, 0.6);
  } else if (style === 'heavy') {
    if (s === 0 || s === 6 || s === 10) drum('kick', t, 0.8);
    if (s === 8) drum('snare', t, 0.8);
    if (s % 4 === 2) drum('hat', t, 0.5);
    if (bar % 2 === 1 && s >= 12) drum('tom', t, 0.5);
  } else if (style === 'epic') {
    if (s === 0) drum('kick', t, 0.9);
    if (s === 8) drum('snare', t, 0.6);
    if (section === 1 && (s === 10 || s === 11)) drum('kick', t, 0.6);
    if (section === 1 && s % 4 === 2) drum('hat', t, 0.4);
  } else if (style === 'ambient') {
    if (s === 0 && bar % 2 === 0) drum('kick', t, 0.45);
    if (s % 4 === 2) drum('hat', t, 0.25);
  } else if (style === 'fanfare') {
    if (s % 4 === 0) drum('kick', t, 0.6);
    if (s === 4 || s === 12) drum('snare', t, 0.5);
  } else if (style === 'somber') {
    if (s === 0) drum('tom', t, 0.5);
  }
}

// Syncopated octave bass, clav-style gated chords, 16th hats, claps.
const FUNK_BASS = [0, null, 12, 0, null, 0, 10, null, 0, null, 12, null, 7, 0, null, 10];
function funkStep(tr, s, t, sd, chordDeg, chord, section, st) {
  const b = FUNK_BASS[s];
  if (b !== null) inst('bass', t, deg(tr, chordDeg, -1) + b, sd * (b === 12 ? 0.7 : 1.4), b === 12 ? 0.13 : 0.18);
  if (s === 3 || s === 6 || s === 11 || s === 14) for (const c of chord) inst('arp', t, deg(tr, c, 1), sd * 0.6, 0.028);
  if (section === 1 && s % 2 === 0) { const n = st.motif[s / 2]; if (n !== null && n !== undefined) inst('lead', t, deg(tr, n, 1), sd * 1.6, 0.045); }
  if (s === 0 || s === 7 || s === 10) drum('kick', t, 0.8);
  if (s === 4 || s === 12) { drum('snare', t, 0.7); noise(t + 0.01, 0.12, musicBus, 0.25, 'bandpass', 1100, 900, 1.5); }
  drum('hat', t, s % 4 === 2 ? 0.75 : 0.4);
  if (s === 15 && Math.floor(st.step / 16) % 4 === 3) drum('tom', t, 0.6);
}

// Optional streamed music files (CC0/CC-BY tracks), keyed like MUSIC.
const FILE_MUSIC = {};
let fileEl = null;
export function setMusicFiles(map) { Object.assign(FILE_MUSIC, map); }

export function playMusic(idx) {
  if (FILE_MUSIC[idx]) return playFileMusic(idx);
  if (!ctx) return;
  if (seq && seq.idx === idx) return;
  stopMusic();
  const tr = TRACKS[idx] || TRACKS[MUSIC.combat1]; // tracks that only exist as files fall back to a synth battle tune
  const st = { idx, step: 0, next: ctx.currentTime + 0.1, rng: makeRng(tr.seed), motif: [] };
  const sd = 60 / tr.bpm / 4;
  st.timer = setInterval(() => {
    if (!ctx || ctx.state !== 'running') return;
    while (st.next < ctx.currentTime + 0.15) {
      if (tr.once && st.step >= 16 * tr.prog.length) { clearInterval(st.timer); return; }
      scheduleStep(tr, st.step, st.next, st);
      st.step++; st.next += sd;
    }
  }, 30);
  seq = st;
}
function playFileMusic(idx) {
  // same file (title and menus share one song): keep it going, and start it if autoplay blocked it earlier
  if (fileEl && seq?.file && fileEl.dataset.src === FILE_MUSIC[idx]) { seq.idx = idx; syncFile(); return; }
  stopMusic();
  fileEl = new Audio(FILE_MUSIC[idx]);
  fileEl.dataset.src = FILE_MUSIC[idx];
  fileEl.loop = !TRACKS[idx]?.once;
  seq = { idx, file: true, timer: null };
  if (ctx) routeFile(fileEl);
  syncFile();
}
let suspended = false;
const musicLevel = () => settings.music * settings.master;
function routeFile(el) {
  if (el.routed || !ctx || !fileGain) return;
  try { el.srcNode = ctx.createMediaElementSource(el); el.srcNode.connect(fileGain); el.routed = true; } catch { /* stays on element volume */ }
}
// Watchdog: if the song errors or stops advancing while it should be playing (a dropped
// stream on some phones), rebuild the player and carry on from the same point.
let lastT = -1, stuckFor = 0;
function rebuildFile(why) {
  const old = fileEl, at = old.currentTime || 0;
  console.warn('[music] restarting song:', why, 'at', at.toFixed(1));
  try { old.pause(); old.srcNode?.disconnect(); old.removeAttribute('src'); old.load(); } catch { /* */ }
  const el = new Audio(old.dataset.src);
  el.dataset.src = old.dataset.src;
  el.loop = old.loop;
  el.addEventListener('loadedmetadata', () => { try { if (at < el.duration - 1) el.currentTime = at; } catch { /* */ } }, { once: true });
  fileEl = el;
  if (ctx) routeFile(el);
  lastT = -1; stuckFor = 0;
  syncFile();
}
setInterval(() => {
  if (!fileEl || !seq?.file || suspended || document.hidden || musicLevel() < 0.005 || fileEl.ended) { stuckFor = 0; lastT = -1; return; }
  if (fileEl.error) return rebuildFile('error ' + fileEl.error.code);
  if (fileEl.paused) {
    // before the first tap a browser may block autoplay (the tap starts it); after that, a pause we
    // didn't ask for (the system took the audio away) gets a nudge, then a fresh player
    if (!ctx) { lastT = -1; stuckFor = 0; return; }
    fileEl.play().catch(() => {});
    stuckFor += 2; if (stuckFor >= 6) rebuildFile('paused');
    return;
  }
  if (fileEl.currentTime === lastT) { stuckFor += 2; if (stuckFor >= 6) return rebuildFile('stalled'); }
  else { stuckFor = 0; lastT = fileEl.currentTime; }
}, 2000);
// Apply the Music/Master sliders to the streamed song: volume through the gain node where
// possible, and pause it outright at zero so "off" is really off on every device.
function syncFile() {
  if (!fileEl) return;
  const lvl = Math.min(1, musicLevel());
  if (fileEl.routed) { fileEl.volume = 1; fileGain.gain.setTargetAtTime(lvl, ctx.currentTime, 0.03); }
  else fileEl.volume = lvl;
  if (lvl < 0.005) { if (!fileEl.paused) fileEl.pause(); }
  else if (fileEl.paused && !fileEl.ended && !suspended && !document.hidden) fileEl.play().catch(() => {});
}
export function updateMusicVolume() { syncFile(); applyVolumes(); }
export function stopMusic() {
  if (seq) { if (seq.timer) clearInterval(seq.timer); seq = null; }
  if (fileEl) { fileEl.pause(); fileEl = null; }
}
export function currentTrack() { return seq ? seq.idx : -1; }
