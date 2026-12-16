// Mech dossier: design ratings vs. the roster, strengths/weaknesses, weapons
// with a range chart, armor layout, and (in battle) live damage status.
import * as THREE from 'three';
import { applyWeather } from '../render/weather.js';
import { MECHS, MECH_ORDER, weightClass, canKick, canPunch } from '../data/mechs.js';
import { WEAPONS } from '../data/weapons.js';
import { designStats, buildUnit, LOCS, LOC_NAMES, SLOT_NAMES, walkMP, runMP, jumpMP, dissipation, heatEffects, isLocDestroyed, healthFrac } from '../engine/unit.js';
import { assets, cloneModel } from '../render/assets.js';
import { MECH_BODIES, ANIMATED, weatherOf } from '../manifest.js';
import { dollSVG, esc } from './hud.js';
import { weaponIcon } from './icons.js';
import { ammoKey } from '../data/weapons.js';
import { locName } from './dolls.js';
import { addLabels } from '../render/labels.js';

const CLUSTER_AVG = 0.62;
const avgDmg = (d) => (d.count ? d.count * d.dmg * (d.streak ? 1 : CLUSTER_AVG) : d.dmg);

// ---------------------------------------------------------------- ratings
function rawStats(id) {
  const m = MECHS[id];
  const ds = designStats(id);
  const u = buildUnit(id);
  const struct = Object.values(u.struct).reduce((a, b) => a + b, 0);
  const ws = m.weapons.map(([w]) => WEAPONS[w]);
  const alphaHeat = ws.reduce((s, w) => s + w.heat, 0);
  const at = (r) => ws.reduce((s, w) => s + (r <= w.l && r > (w.min || 0) - 2 ? avgDmg(w) : 0), 0);
  return {
    speed: m.walk * 1.5 + m.jump * 1.1,
    toughness: ds.armor + struct * 1.5,
    firepower: at(2),
    range: at(12) + at(18) * 0.6,
    cooling: Math.min(1.4, m.sinks / Math.max(1, alphaHeat + 2)),
    melee: (m.melee ? 0 : m.tons / 5) + (m.arms && m.melee !== 'none' ? m.tons / 10 : 0),
    alphaHeat, sinks: m.sinks, struct, armor: ds.armor,
    ammoBins: Object.values(m.ammo || {}).reduce((a, b) => a + b, 0),
    explosive: ws.some((w) => w.explodes),
    maxRange: Math.max(...ws.map((w) => w.l)),
  };
}
let ROSTER = null;
function roster() {
  if (ROSTER) return ROSTER;
  const raw = Object.fromEntries(MECH_ORDER.map((id) => [id, rawStats(id)]));
  const keys = ['speed', 'toughness', 'firepower', 'range', 'cooling', 'melee'];
  const max = Object.fromEntries(keys.map((k) => [k, Math.max(...MECH_ORDER.map((id) => raw[id][k]))]));
  const rank = (k, id) => MECH_ORDER.slice().sort((a, b) => raw[b][k] - raw[a][k]).indexOf(id);
  ROSTER = { raw, max, keys, rank };
  // turrets and anything else outside the Market: rated against the Market roster
  for (const id of Object.keys(MECHS)) if (!raw[id]) raw[id] = rawStats(id);
  return ROSTER;
}
export const RATING_LABELS = { speed: 'Speed', toughness: 'Toughness', firepower: 'Close firepower', range: 'Long range', cooling: 'Heat control', melee: 'Melee' };
export function ratings(id) {
  const R = roster();
  return Object.fromEntries(R.keys.map((k) => [k, Math.round((R.raw[id][k] / R.max[k]) * 100)]));
}
// Human-readable strengths and weaknesses, relative to the rest of the roster
export function verdict(id) {
  const R = roster(), r = R.raw[id], m = MECHS[id];
  const pros = [], cons = [];
  const txt = {
    speed: ['One of the fastest mechs: hard to hit and great for flanking', 'Slow: easy to hit and hard to reposition'],
    toughness: ['Heavily armored: soaks up a lot of punishment', 'Lightly armored: avoid trading shots in the open'],
    firepower: ['Devastating at close range', 'Weak punch at close range'],
    range: ['Strong long-range firepower: can hit from far away', 'Little long-range firepower: needs to close in'],
    cooling: ['Runs cool: can fire most weapons every round', 'Runs hot: firing everything builds heat fast'],
    melee: ['Hits hard in melee (kicks and punches)', 'Weak in melee'],
  };
  const rt = ratings(id);
  for (const k of R.keys) {
    if (k === 'cooling') continue; // judged on absolute heat below
    if (k === 'melee' && m.melee === 'none') continue; // said plainly below
    const rk = R.rank(k, id);
    if (rk <= 2 || rt[k] >= 80) pros.push(txt[k][0]);
    else if (rk >= MECH_ORDER.length - 3 || rt[k] <= 30) cons.push(txt[k][1]);
  }
  const net = r.alphaHeat + 1 - m.sinks; // firing everything while walking
  if (net <= 1) pros.push('Runs cool: can fire every weapon every round');
  else if (net >= 8) cons.push(`Runs hot: firing everything adds +${net} heat per round, so pick your shots`);
  else if (net >= 4) cons.push(`Builds heat (+${net}/round) if you fire everything every round`);
  if (m.turret) {
    const ws = m.weapons.map(([w]) => WEAPONS[w]);
    return {
      pros: ['Turns to fire in any direction: there is no getting behind it', ...(ws.some((w) => w.l >= 15) ? ['Long reach: hits from far away'] : []), ...(m.tons >= 50 ? ['Very thick armor'] : [])],
      cons: ['Never moves, and is a little easier to hit', ...(ws.every((w) => w.min >= 5) ? [`Can't hit well at ${ws[0].min} hexes or less: get in close`] : []), ...(m.tons < 30 ? ['Light armor: knock out both guns and it is finished'] : [])],
    };
  }
  if (m.jump) pros.push(`Jump jets (${m.jump} hexes): leaps over terrain and gets behind enemies`);
  if (!m.arms) cons.push('No arms: cannot punch, and all weapons face forward');
  if (m.pivot) pros.push('Rockets on a swivel mount: they fire in any direction, even behind');
  if (m.melee === 'none') cons.push('No close-up attacks: it can\'t punch or kick');
  else if (m.melee === 'punch') cons.push('On tracks: it can punch but can\'t kick');
  if (r.explosive) cons.push('Rail gun capacitors explode if critically hit');
  if (r.ammoBins >= 3) cons.push(`Carries ${r.ammoBins} tons of ammo: risk of ammo explosions when damaged or overheated`);
  else if (r.ammoBins === 0) pros.push('All-energy weapons: never runs out of ammo, no ammo to explode');
  return { pros, cons };
}

// ---------------------------------------------------------------- portraits
const thumbs = new Map();
let thumbRenderer = null;
// A lit scene holding one weathered, labelled mech in its idle pose (shared by the still
// portrait and the turntable strip). Returns null when the model isn't loaded.
export function portraitStage(id, pose = 'Idle') {
  const body = MECH_BODIES[id];
  const src = body && assets.models[body.model];
  if (!src) return null;
  if (!thumbRenderer) {
    thumbRenderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
    thumbRenderer.setSize(256, 256);
    thumbRenderer.outputColorSpace = THREE.SRGBColorSpace;
    thumbRenderer.toneMapping = THREE.ACESFilmicToneMapping;
  }
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffe6c4, 0x2a2018, 1.2));
  const sun = new THREE.DirectionalLight(0xffd29a, 2.2); sun.position.set(2, 4, 3); scene.add(sun);
  const back = new THREE.DirectionalLight(0x9cc4ff, 1.4); back.position.set(-3, 2, -3); scene.add(back);
  const model = cloneModel(src);
  model.scale.x *= body.wide || 1; model.scale.z *= body.wide || 1;
  const tex = assets.textures[body.model];
  model.traverse((o) => {
    if (!o.isMesh) return;
    o.material = [].concat(o.material).map((m) => { if (m.userData?.fx || m.userData?.glow) return m; const c = m.clone(); c.transparent = false; c.opacity = 1; if (tex && ANIMATED.has(body.model)) { c.map = tex; c.color = new THREE.Color(0xffffff); } return applyWeather(c, o.userData.wscale, weatherOf(body.model)); });
    if (o.material.length === 1) o.material = o.material[0];
  });
  addLabels(model, id);
  const clips = src.userData.clips || [];
  const idle = clips.find((c) => c.name === pose) || clips.find((c) => c.name === 'Idle');
  if (idle) { const mx = new THREE.AnimationMixer(model); mx.clipAction(idle).play(); mx.update(0.6); }
  scene.add(model);
  const dispose = () => scene.traverse((o) => { if (o.isMesh) [].concat(o.material).forEach((m) => m.dispose()); });
  return { scene, model, dispose };
}
export function mechThumb(id) {
  if (thumbs.has(id)) return thumbs.get(id);
  try {
    const st = portraitStage(id);
    if (!st) return null;
    const { scene, model } = st;
    model.rotation.y = 0.6;
    const box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
    const cam = new THREE.PerspectiveCamera(30, 1, 0.01, 100);
    const d = Math.max(size.y, size.x) * 2.1;
    cam.position.set(c.x + d * 0.35, c.y + d * 0.18, c.z + d);
    cam.lookAt(c);
    thumbRenderer.render(scene, cam);
    const url = thumbRenderer.domElement.toDataURL('image/png');
    thumbs.set(id, url);
    st.dispose();
    return url;
  } catch (e) {
    console.warn('thumb failed', e);
    return null;
  }
}
// Turntable portraits for the market. Each mech's full turn is PRE-RENDERED (tools/spin/,
// `bash tools/spin/render.sh`) into src/assets/spin/<id>.webp: a SPIN.cols x rows grid of
// SPIN.frames square views, same lights as the still portrait. One ticker steps every
// spinner on screen through its sheet, so nothing is rendered on the phone at all.
// Re-run the script after changing a mech's model, weathering or labels.
export const SPIN = { frames: 120, cols: 10, px: 128, secs: 8 };
const SPIN_ROWS = Math.ceil(SPIN.frames / SPIN.cols);
// The build gives every sheet a content-hashed file name, so a re-rendered mech always gets a
// fresh URL: no phone, CDN or offline cache can keep showing an old turntable.
const SPIN_FILES = Object.fromEntries(Object.entries(import.meta.glob('../assets/spin/*.webp', { eager: true, query: '?url', import: 'default' })).map(([k, v]) => [k.split('/').pop().replace('.webp', ''), v]));
const spinURL = (id) => SPIN_FILES[id];
// Offline use only (the render page): draw one mech's sheet into a canvas.
export function renderSpinSheet(id) {
  const st = portraitStage(id);
  if (!st) return null;
  const { scene, model } = st;
  // frame the whole sweep: the widest the mech gets at any heading, about its own origin
  const box = new THREE.Box3().setFromObject(model);
  const size = box.getSize(new THREE.Vector3());
  const r = Math.max(...[[box.min.x, box.min.z], [box.max.x, box.min.z], [box.min.x, box.max.z], [box.max.x, box.max.z]].map(([x, z]) => Math.hypot(x, z)));
  const c = new THREE.Vector3(0, (box.min.y + box.max.y) / 2, 0);
  const cam = new THREE.PerspectiveCamera(30, 1, 0.01, 100);
  const d = Math.max(size.y * 1.05, r * 1.75) * 1.95;
  cam.position.set(d * 0.08, c.y + d * 0.2, d);
  cam.lookAt(c);
  const sheet = document.createElement('canvas');
  sheet.width = SPIN.px * SPIN.cols; sheet.height = SPIN.px * SPIN_ROWS;
  const g = sheet.getContext('2d');
  for (let i = 0; i < SPIN.frames; i++) {
    model.rotation.y = 0.6 + (i / SPIN.frames) * Math.PI * 2;
    thumbRenderer.render(scene, cam);
    g.drawImage(thumbRenderer.domElement, (i % SPIN.cols) * SPIN.px, Math.floor(i / SPIN.cols) * SPIN.px, SPIN.px, SPIN.px);
  }
  st.dispose();
  return sheet;
}
const spinReady = new Set(); // sheets already downloaded this session: shown at once
const spinDiv = (id) => `<div class="thumb spinner" data-o="${Math.floor(Math.random() * SPIN.frames)}" style="background-image:url(${spinURL(id)});background-size:${SPIN.cols * 100}% ${SPIN_ROWS * 100}%"></div>`;
// The turntable as card HTML, or null while its sheet hasn't loaded yet
export function spinHTML(id) { return spinReady.has(id) ? spinDiv(id) : null; }
let spinning = false, lastStep = -1;
const still = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)');
function spinTick() {
  const els = document.querySelectorAll('.thumb.spinner');
  if (!els.length) { spinning = false; return; }
  const step = Math.floor((performance.now() / 1000 / SPIN.secs) * SPIN.frames);
  if (step !== lastStep) {
    lastStep = step;
    for (const el of els) {
      const f = (step + +(el.dataset.o || 0)) % SPIN.frames;
      el.style.backgroundPosition = `${((f % SPIN.cols) / (SPIN.cols - 1)) * 100}% ${(Math.floor(f / SPIN.cols) / (SPIN_ROWS - 1)) * 100}%`;
    }
  }
  requestAnimationFrame(spinTick);
}
// Swap every still portrait marked data-spin inside `root` for its turntable as each
// pre-rendered sheet arrives (a mech without a sheet just keeps its still), and start the ticker.
// Fetch and decode one turntable sheet (once); the market shows it the moment this resolves.
const spinLoads = new Map();
const keep = []; // decoded sheets held here so the browser keeps them ready
function loadSpin(id) {
  if (!spinLoads.has(id)) {
    if (!spinURL(id)) { spinLoads.set(id, Promise.resolve(false)); return spinLoads.get(id); } // no sheet: keep the still
    spinLoads.set(id, new Promise((resolve) => {
      const pic = new Image();
      pic.decoding = 'async';
      pic.onload = () => (pic.decode ? pic.decode().catch(() => {}) : Promise.resolve()).then(() => { spinReady.add(id); keep.push(pic); resolve(true); });
      pic.onerror = () => resolve(false);
      pic.src = spinURL(id);
    }));
  }
  return spinLoads.get(id);
}
// Called once the game has loaded: bring every turntable in behind the title screen, lightest
// mechs first (the market opens on Light), a few at a time so the game itself isn't held up.
export function preloadSpins() {
  const q = [...MECH_ORDER].sort((a, b) => MECHS[a].tons - MECHS[b].tons);
  const worker = async () => { while (q.length) await loadSpin(q.shift()); };
  for (let i = 0; i < 3; i++) worker();
}
export function startSpins(root) {
  const go = () => { if (!spinning && !still?.matches) { spinning = true; requestAnimationFrame(spinTick); } };
  if (root.querySelector('.thumb.spinner')) go();
  for (const img of root.querySelectorAll('img.thumb[data-spin]')) {
    const id = img.dataset.spin;
    loadSpin(id).then((ok) => {
      if (!ok || !img.isConnected) return;
      const t = document.createElement('div'); t.innerHTML = spinDiv(id);
      img.replaceWith(t.firstChild);
      go();
    });
  }
}
// Weight-class tabs for mech lists: Light / Medium / Heavy / Assault.
export const CLASSES = [['LIGHT', 'Light'], ['MEDIUM', 'Medium'], ['HEAVY', 'Heavy'], ['ASSAULT', 'Assault']];
export const mechsInClass = (cls) => MECH_ORDER.filter((id) => weightClass(MECHS[id].tons) === cls);
export function classTabsHTML(cur, go, note = () => '') {
  return `<div class="seg ctabs">${CLASSES.map(([k, l]) => `<button class="btn small ${cur === k ? 'on' : ''}" data-go="${go}" data-arg="${k}">${l}${note(k)}</button>`).join('')}</div>`;
}
export function prerenderThumbs() { for (const id of MECH_ORDER) mechThumb(id); }

// ---------------------------------------------------------------- pieces
function bars(id) {
  const r = ratings(id);
  return `<div class="rbars">${Object.entries(r).map(([k, v]) => `<div class="rbar"><span class="rk">${RATING_LABELS[k]}</span><span class="rv"><i style="width:${Math.max(4, v)}%;background:${v >= 75 ? 'var(--green)' : v >= 45 ? 'var(--amber)' : 'var(--red)'}"></i></span></div>`).join('')}</div>`;
}
// One row per weapon: min-range danger zone, short/medium/long bands, on a 0..24 hex scale
function rangeChart(weapons) {
  const W = 24;
  const pct = (x) => (Math.min(W, x) / W) * 100;
  return `<div class="rchart"><div class="rscale">${[0, 3, 6, 9, 12, 15, 18, 21, 24].map((n) => `<span style="left:${pct(n)}%">${n}</span>`).join('')}</div>
    ${weapons.map((w) => {
      const d = WEAPONS[w.id];
      if (d.passive) return '';
      return `<div class="rrow ${w.dead ? 'dead' : ''}"><span class="rn">${esc(d.short)}</span><span class="rtrack">
        ${d.min ? `<i class="rmin" style="left:0;width:${pct(d.min)}%"></i>` : ''}
        <i class="rs" style="left:${pct(d.min ? d.min : 0)}%;width:${pct(d.s) - pct(d.min || 0)}%"></i>
        <i class="rm" style="left:${pct(d.s)}%;width:${pct(d.m) - pct(d.s)}%"></i>
        <i class="rl" style="left:${pct(d.m)}%;width:${pct(d.l) - pct(d.m)}%"></i></span></div>`;
    }).join('')}
    <div class="rlegend"><span><i class="rs"></i>short (best aim)</span><span><i class="rm"></i>medium +2</span><span><i class="rl"></i>long +4</span><span><i class="rmin"></i>too close</span></div></div>`;
}
function weaponTable(u, design) {
  return `<table class="stats wtab"><tr><th>Weapon</th><th>Loc</th><th>Dmg</th><th>Heat</th><th>Range</th><th>${u ? 'Ammo' : 'Ammo/t'}</th></tr>
    ${design.weapons.map(([id, loc, rear], i) => {
      const d = WEAPONS[id];
      const live = u ? u.weapons[i] : null;
      const dead = live && (live.hit || isLocDestroyed(u, live.loc));
      const ammo = d.ammo ? (u ? u.ammo.filter((a) => a.id === ammoKey(id)).reduce((s, a) => s + a.shots, 0) : d.ammo) : '—';
      return `<tr class="${dead ? 'dead' : ''}"><td><button class="wi-btn" data-go="winfo" data-arg="${id}|${loc}|${rear ? 1 : 0}" aria-label="About ${esc(d.name)}">i</button> ${weaponIcon(id, 'wic c-' + d.cls)}${esc(d.name)}${rear ? ' (rear)' : ''}${d.mod ? ' <span class="tag">−2 aim</span>' : ''}${d.streak ? ' <span class="tag">all-or-nothing</span>' : ''}${dead ? ' <span class="bad">DESTROYED</span>' : ''}</td>
        <td>${loc}</td><td>${d.count ? `${d.dmg}×${d.count}` : d.dmg}</td><td>${d.heat}</td><td>${d.min ? `<span class="bad">${d.min}</span>/` : ''}${d.s}/${d.m}/${d.l}</td><td>${ammo}</td></tr>`;
    }).join('')}</table>`;
}
function armorTable(u) {
  return `<table class="stats atab"><tr><th>Location</th><th>Armor</th><th>Rear</th><th>Structure</th></tr>
    ${LOCS.filter((l) => (u.structStart[l] ?? 0) > 0).map((l) => {
      const gone = isLocDestroyed(u, l);
      const cell = (k) => (u.armorStart[k] === undefined ? '—' : `${Math.max(0, u.armor[k])}<span class="k">/${u.armorStart[k]}</span>`);
      return `<tr class="${gone ? 'dead' : ''}"><td>${esc(locName(u.chassis, l))}${gone ? ' <span class="bad">GONE</span>' : ''}</td><td>${cell(l)}</td><td>${cell(l + 'R')}</td><td>${Math.max(0, u.struct[l])}<span class="k">/${u.structStart[l]}</span></td></tr>`;
    }).join('')}</table>`;
}

// ---------------------------------------------------------------- full screens
// unit (optional) = live battle unit for current status
export function dossierHTML(id, unit = null) {
  const m = MECHS[id];
  const R = roster().raw[id];
  const u = unit || buildUnit(id);
  const { pros, cons } = verdict(id);
  const img = mechThumb(id);
  const live = !!unit;
  const wd = live ? { weapons: u.weapons.map((x) => [x.id, x.loc, x.rear]) } : m;
  const w = live ? walkMP(u) : m.walk, r = live ? runMP(u) : Math.ceil(m.walk * 1.5), j = live ? jumpMP(u) : m.jump;
  const sinks = live ? dissipation(u) : m.sinks;
  let status = '';
  if (live) {
    const flags = [u.destroyed ? `DESTROYED (${u.deathCause})` : '', u.prone ? 'PRONE' : '', u.shutdown ? 'SHUT DOWN' : '', !u.pilot.conscious ? 'PILOT UNCONSCIOUS' : ''].filter(Boolean);
    const broken = [];
    for (const l of LOCS) for (const s of u.slots[l]) if (s.hit && !isLocDestroyed(u, l) && !['weapon', 'ammo'].includes(s.k)) broken.push(`${SLOT_NAMES[s.k]} (${l})`);
    const fx = heatEffects(u.heat);
    status = `<div class="panel dsec"><h3>Current status</h3>
      ${flags.length ? `<div class="bad" style="font-family:var(--display);letter-spacing:.1em">${flags.join(' · ')}</div>` : '<div class="good">Operational</div>'}
      <div class="dgrid">
        <div><span class="k">Condition</span><b>${Math.max(0, Math.round(healthFrac(u) * 100))}%</b></div>
        <div><span class="k">Heat</span><b>${u.heat}</b>${fx.length ? ` <span class="bad">${fx.join(' · ')}</span>` : ' <span class="good">no penalties</span>'}</div>
        <div><span class="k">Pilot</span><b>${esc(u.pilot.name)}</b> G${u.pilot.gunnery}/P${u.pilot.piloting} · wounds ${u.pilot.hits}/6</div>
        <div><span class="k">Core / gyro / sensors</span>${u.engineHits ? `<span class="bad">engine ${u.engineHits}/3</span>` : 'engine ok'} · ${u.gyroHits ? `<span class="bad">gyro ${u.gyroHits}/2</span>` : 'gyro ok'} · ${u.sensorHits ? `<span class="bad">sensors ${u.sensorHits}/2</span>` : 'sensors ok'}</div>
      </div>
      ${broken.length ? `<div style="margin-top:6px"><span class="k">Damaged systems:</span> <span class="bad">${esc(broken.join(', '))}</span></div>` : ''}
    </div>`;
  }
  return `<div class="dossier">
    <div class="dhead">
      <div class="dview dimg" data-mech="${id}" title="Tap to view full screen">${img ? `<img src="${img}" alt="">` : ''}<span class="dzoom">⤢</span></div>
      <div>
        <div class="label">${m.code} · ${weightClass(m.tons)} · ${m.tons} tons</div>
        <h2 class="neon">${esc(m.name.toUpperCase())}</h2>${live && (u.name !== m.name || Object.keys(u.upgrades || {}).length || u.weapons.some((x) => x.id.includes('~'))) ? `<div class="k" style="color:var(--cyan)">${u.name !== m.name ? `Variant: ${esc(u.name.replace(/^.*\((.*)\)$/, '$1'))}` : 'Custom'}${Object.keys(u.upgrades || {}).length || u.weapons.some((x) => x.id.includes('~')) ? ' · custom loadout' : ''}</div>` : ''}
        <div class="neon-m" style="font-family:var(--display);letter-spacing:.14em;font-size:13px">${esc(m.role.toUpperCase())}</div>
        <p class="brief" style="font-size:14px;margin:6px 0 0">${esc(m.desc)}</p>
      </div>
    </div>
    ${status}
    <div class="dcols">
      <div class="panel dsec"><h3>Compared with the roster</h3>${bars(id)}</div>
      <div class="panel dsec"><h3>Good at</h3><ul class="pros">${pros.map((p) => `<li>${esc(p)}</li>`).join('') || '<li>An all-rounder: no stand-out strengths</li>'}</ul>
        <h3>Watch out for</h3><ul class="cons">${cons.map((p) => `<li>${esc(p)}</li>`).join('') || '<li>No major weaknesses</li>'}</ul></div>
    </div>
    <div class="dcols">
      <div class="panel dsec"><h3>Movement</h3><div class="dgrid">
        <div><span class="k">Walk</span><b>${w}</b> MP</div><div><span class="k">Run</span><b>${r}</b> MP</div><div><span class="k">Jump</span><b>${j || '—'}</b>${j ? ' hexes' : ''}</div>
        <div><span class="k">Arms</span>${m.arms ? (canPunch(id) ? 'yes (can punch)' : 'yes (no punching)') : 'none'}</div>${canKick(id) ? '' : '<div><span class="k">Kick</span>no</div>'}</div></div>
      <div class="panel dsec"><h3>Heat</h3><div class="dgrid">
        <div><span class="k">Heat sinks</span><b>${sinks}</b>/round</div><div><span class="k">Fire everything</span><b>${R.alphaHeat}</b> heat</div>
        <div><span class="k">Net per round (all weapons + walking)</span><b class="${R.alphaHeat + 1 - sinks > 4 ? 'bad' : 'good'}">${R.alphaHeat + 1 - sinks > 0 ? '+' : ''}${R.alphaHeat + 1 - sinks}</b></div></div></div>
    </div>
    <div class="panel dsec"><h3>Weapons</h3>${weaponTable(live ? u : null, wd)}${rangeChart(wd.weapons.map(([id2], i) => ({ id: id2, dead: live && (u.weapons[i].hit || isLocDestroyed(u, u.weapons[i].loc)) })))}</div>
    <div class="panel dsec dar"><h3>Armor${live ? ' (current / full)' : ''}</h3><div class="arow">${dollSVG(u)}${armorTable(u)}</div></div>
  </div>`;
}

export function compareHTML() {
  return `<div class="cmp"><table class="stats ctab"><tr><th>Mech</th><th>t</th><th>MP</th>${Object.values(RATING_LABELS).map((l) => `<th>${l}</th>`).join('')}</tr>
    ${MECH_ORDER.map((id) => {
      const m = MECHS[id], r = ratings(id);
      return `<tr data-go="info" data-arg="${id}" style="cursor:pointer"><td><b>${esc(m.name)}</b><div class="k">${esc(m.role)}</div></td><td>${m.tons}</td><td>${m.walk}/${Math.ceil(m.walk * 1.5)}${m.jump ? '/' + m.jump : ''}</td>
        ${Object.values(r).map((v) => `<td><span class="mini"><i style="width:${Math.max(4, v)}%;background:${v >= 75 ? 'var(--green)' : v >= 45 ? 'var(--amber)' : 'var(--red)'}"></i></span></td>`).join('')}</tr>`;
    }).join('')}</table><div class="hint">Tap a mech for its full dossier.</div></div>`;
}
