// Menus: title, free battle setup, options, help, credits, pause, results. (Career: careerui.js)
import { MECHS, MECH_ORDER, weightClass } from '../data/mechs.js';
import { WEAPONS } from '../data/weapons.js';
import { BIOMES, BIOME_ORDER } from '../data/terrain.js';
import { ENEMY_NAMES } from '../data/campaign.js';
import { DIFFICULTY } from '../engine/ai.js';
import { generateMap, hugeOK } from '../engine/mapgen.js';
import { designStats, walkMP } from '../engine/unit.js';
import { settings, saveSettings, resetSettings } from '../settings.js';
import { play, playMusic, MUSIC, applyVolumes, updateMusicVolume } from '../audio.js';
import { CREDITS } from '../manifest.js';
import { Battle } from '../battle.js';
import { dossierHTML, compareHTML, mechThumb } from './mechinfo.js';
import { weaponInfoHTML } from './weaponinfo.js';
import { gripHTML } from './drag.js';
import { pickForce, loadCareer, ownedCount, freeUnlocked, FREE_UNLOCK_MECHS, rankOf } from '../career.js';
import { esc } from './hud.js';
import { OBJ_TYPES } from '../engine/objectives.js';
import { transferMenu } from '../transfer.js';
import { hydrateViewers } from './mechviewer.js';
import { classTabsHTML, mechsInClass } from './mechinfo.js';

const h = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
const PLAYER_NAMES = ['Vex', 'Rook', 'Ash', 'Nova', 'Kade', 'Juno', 'Sable', 'Tycho'];
/* global __BUILD__ */
const B = typeof __BUILD__ !== 'undefined' ? __BUILD__ : { n: 'dev', sha: '', time: new Date().toISOString() };
export const VERSION_TEXT = `v0.3 · build #${B.n} · ${new Date(B.time).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`;
const NEUTRAL = {
  player: { primary: 0x283a6c, secondary: 0x1a1d26, accent: 0x2ef6ff },
  enemy: { primary: 0x8c2e1c, secondary: 0x2b2522, accent: 0xff3b5c },
};

export class Screens {
  constructor(app) {
    this.app = app;
    this.el = document.getElementById('screens');
    this.el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-go]');
      if (!b || b.disabled || b.closest('.olayer')) return;
      play(b.dataset.go === 'back' ? 'uiBack' : 'ui');
      if (b.dataset.go === 'info') { e.stopPropagation(); this.mechInfo(b.dataset.arg, null, b); return; }
      if (b.dataset.go === 'winfo') { e.stopPropagation(); const [wid, loc, rear] = b.dataset.arg.split('|'); this.weaponInfo(wid, { loc, rear: rear === '1' }, b); return; }
      if (b.dataset.go === 'compare') { this.compare(); return; }
      const f = this.actions[b.dataset.go];
      if (f) f(b.dataset.arg, b);
    });
    this.actions = {};
    this.skirmish = { lance: ['halberd', 'mantis', 'warden', 'needle'], enemy: 'match', count: 4, difficulty: settings.difficulty, biome: 'random', size: 'medium', objective: 'destroy' };
  }
  set(html, actions = {}) {
    this.el.innerHTML = '';
    this.actions = actions;
    if (html) this.el.appendChild(h(html));
    this.addGrips(this.el);
  }
  clear() { this.set(''); }

  // Overlay layer stacked on top of the current screen (or the battle HUD)
  // from + to: an element on the screen underneath and a selector inside the overlay; the picture
  // flies from one to the other as the overlay opens, and back again when it closes
  overlay(title, html, from = null, to = null) {
    const layer = h(`<div class="screen scroll olayer ofade"><div class="sheet panel"><div class="row between"><h2 class="neon">${esc(title)}</h2><button class="btn small" data-o="close">Close</button></div>${html}<div class="actions"><button class="btn primary" data-o="close">Close</button></div></div></div>`);
    layer.addEventListener('click', (e) => {
      const b = e.target.closest('[data-o], [data-go="info"], [data-go="winfo"]');
      if (!b) return;
      if (b.dataset.o === 'close') { play('uiBack'); closeFly(layer); return; }
      if (b.dataset.go === 'info') { play('ui'); this.mechInfo(b.dataset.arg, null, b); }
      if (b.dataset.go === 'winfo') { play('ui'); const [wid, loc, rear] = b.dataset.arg.split('|'); this.weaponInfo(wid, { loc, rear: rear === '1' }, b); }
    });
    this.el.appendChild(layer);
    this.addGrips(layer);
    openFly(layer, from, to);
    return layer;
  }
  // Popups over the battlefield get a grab bar so they can be tucked away
  addGrips(root) {
    root.querySelectorAll('.modal > .panel, .olayer > .sheet').forEach((p) => {
      if (p.dataset.drag) return;
      p.dataset.drag = 'down';
      p.insertAdjacentHTML('afterbegin', gripHTML());
    });
  }
  mechInfo(id, unit = null, from = null) {
    const pic = from && (from.matches('img.thumb') ? from : from.querySelector('img.thumb'));
    const layer = this.overlay(unit ? 'Mech status' : 'Mech dossier', dossierHTML(id, unit), pic, '.dview');
    // the 3D viewer takes a moment to build: start it once the picture has landed, so the glide stays smooth
    setTimeout(() => { if (layer.isConnected) hydrateViewers(layer); }, layer._fly ? FLY_MS + 20 : 0);
  }
  compare() { this.overlay('Compare mechs', compareHTML()); }
  weaponInfo(id, ctx, from = null) {
    // the weapon's picture glides up into the big blueprint; elsewhere (no picture) the icon goes to the header
    const row = from && (from.matches('.srow, tr') ? from : from.closest('tr, .srow'));
    const art = row?.querySelector('.wthumb svg');
    const pic = art || row?.querySelector('.wic') || from?.querySelector?.('.wic');
    this.overlay('Weapon info', weaponInfoHTML(id, ctx), pic, art ? '.wi .wart' : '.wi-head .wic');
  }

  // ---------------------------------------------------------------- title
  title() {
    this.app.battle.stop();
    this.app.showBackdrop(true);
    playMusic(MUSIC.title);
    const save = Battle.loadSave();
    const car = loadCareer();
    const free = freeUnlocked();
    const lock = `🔒 ${Math.min(ownedCount(car), FREE_UNLOCK_MECHS)}/${FREE_UNLOCK_MECHS} mechs`;
    const mpReady = free || (car?.mechs || []).some((m) => !m.wrecked); // multiplayer with your own hangar
    this.set(`<div class="screen dim titlescr">
      <div class="menuart" aria-hidden="true"><div class="ibg" style="background-image:url(./assets/ui/intro-blur.jpg)"></div><img class="iart" src="./assets/ui/intro.jpg" alt=""></div>
      <div class="logospace" role="img" aria-label="IRONSTRIDE TACTICS"></div>
      <div class="menu">
        ${save ? '<button class="btn primary" data-go="continue">Continue Battle</button>' : ''}
        <button class="btn ${save ? '' : 'primary'}" data-go="career">${car ? `Career · ${esc(car.callsign)} (${esc(rankOf(car))})` : 'Start Career'}</button>
        <button class="btn ${free ? '' : 'locked'}" data-go="skirmish">Free Battle${free ? '' : ` <span class="lk">${lock}</span>`}</button>
        <button class="btn ${mpReady ? '' : 'locked'}" data-go="mp">Local Multiplayer${free ? '' : mpReady ? ' <span class="lk">your hangar</span>' : ' <span class="lk">🔒 buy a mech</span>'}</button>
        <button class="btn" data-go="options">Options</button>
        <button class="btn" data-go="help">How to Play</button>
        <button class="btn" data-go="credits">Credits</button>
      </div>
      <div class="foot"><b class="ver">${VERSION_TEXT}</b><br>original game in the IRONSTRIDE universe</div>
    </div>`, {
      continue: () => this.app.resume(save),
      career: () => this.app.career.open(),
      skirmish: () => (free ? this.skirmishSetup() : this.locked('Free Battle')),
      mp: () => (free || mpReady ? this.app.mp.menu() : this.locked('Local Multiplayer')),
      options: () => this.options(() => this.title()),
      help: () => this.help(() => this.title()),
      credits: () => this.credits(),
    });
  }

  locked(what) {
    const car = loadCareer();
    play('error');
    this.set(`<div class="modal"><div class="panel"><h2 class="neon">🔒 ${esc(what)}</h2>
      <p class="brief">${what === 'Local Multiplayer'
        ? `You need at least <b>one working mech</b> of your own: start a Career and buy one${car ? ' (or repair a wrecked one in the Hangar)' : ''}. You can then duel a friend with the mechs in your hangar. Own <b>${FREE_UNLOCK_MECHS} mechs</b> to pick any mechs at all.`
        : `Unlocks once you own <b>${FREE_UNLOCK_MECHS} mechs</b> at the same time in Career mode. Then you can field <b>any 4 mechs</b> on any map, against the computer or a friend.`}</p>
      <div class="unlockbar"><span>Progress</span><span class="mini"><i style="width:${Math.min(100, (ownedCount(car) / FREE_UNLOCK_MECHS) * 100)}%;background:var(--amber)"></i></span><b>${Math.min(ownedCount(car), FREE_UNLOCK_MECHS)}/${FREE_UNLOCK_MECHS}</b></div>
      <div class="actions"><button class="btn" data-go="back">Back</button><button class="btn primary" data-go="career">${car ? 'Go to Career' : 'Start Career'}</button></div></div></div>`,
    { back: () => this.title(), career: () => this.app.career.open() });
  }

  // ---------------------------------------------------------------- skirmish
  skirmishSetup() {
    const S = this.skirmish;
    const keepScroll = this.el.querySelector('.screen.scroll')?.scrollTop || 0; // re-render in place, don't jump to the top
    S.lance = [...new Set(S.lance)]; // one of each: tapping a card toggles it in or out
    const tons = S.lance.reduce((t, id) => t + MECHS[id].tons, 0);
    const cls = S.cls || (S.lance[0] ? weightClass(MECHS[S.lance[0]].tons) : 'MEDIUM');
    const cards = mechsInClass(cls).map((id) => {
      const on = S.lance.includes(id);
      return mechCard(id, on ? '<span class="badge">✓</span>' : '', on, 'addmech');
    }).join('');
    const seg = (key, opts) => `<div class="seg${opts.length > 5 ? ' grid3' : ''}">${opts.map(([v, l]) => `<button class="btn small ${S[key] === v ? 'on' : ''}" data-go="set" data-arg="${key}:${v}">${l}</button>`).join('')}</div>`;
    this.set(`<div class="screen scroll"><div class="sheet panel">
      <div class="row between"><h2 class="neon">Free Battle</h2><button class="btn small" data-go="back">Back</button></div>
      <div class="row between"><h3>Your lance (${S.lance.length}/4 · ${tons} tons)</h3><button class="btn small" data-go="compare">Compare all</button></div>
      <div class="lance">${S.lance.length ? S.lance.map((id) => `<button class="chip" data-go="addmech" data-arg="${id}"><b>${esc(MECHS[id].name.toUpperCase())}</b> ${MECHS[id].tons}t ✕</button>`).join('') : '<span class="hint">No mechs yet</span>'}</div>
      <div class="hint" ${this.skMsg ? 'style="color:var(--amber)"' : ''}>${this.skMsg || 'Tap a mech to add it to your lance; tap it again (or its chip above) to take it out.'}</div>
      ${classTabsHTML(cls, 'cls', (k) => { const n = S.lance.filter((id) => mechsInClass(k).includes(id)).length; return n ? ` · ${n}✓` : ''; })}
      <div class="cards">${cards}</div>
      <h3>Opposition</h3>
      ${seg('enemy', [['match', 'Match tonnage'], ['light', 'Lighter'], ['heavy', 'Heavier'], ['random', 'Random']])}
      ${seg('count', [[2, '2'], [3, '3'], [4, '4'], [5, '5'], [6, '6']])}
      ${seg('difficulty', Object.entries(DIFFICULTY).map(([k, d]) => [k, d.name]))}
      <h3>Battlefield</h3>
      ${seg('biome', [['random', 'Random'], ...BIOME_ORDER.map((b) => [b, BIOMES[b].name.split(' ').pop()])])}
      ${seg('size', [['small', 'Small'], ['medium', 'Medium'], ['large', 'Large'], ['huge', 'Huge']])}
      ${S.size === 'huge' && !hugeOK(S.lance.length, S.count) ? '<div class="hint">Huge maps need 3 or more mechs on each side; with fewer you get a large map.</div>' : ''}
      <h3>Mission</h3>
      ${seg('objective', [['destroy', 'Destroy all'], ['survive', 'Survive 8'], ['breakthrough', 'Breakthrough'], ['rescue', 'Rescue'], ['headhunter', 'Headhunter'], ['recon', 'Recon'], ['raid', 'Raid'], ['zone', 'Hold zones'], ['salvage', 'Salvage']])}
      <div class="hint">${esc(OBJ_TYPES[S.objective]?.blurb || '')}${S.objective === 'rescue' ? ' The last mech in your lance starts stranded.' : ''}</div>
      <div class="actions">${this.skMsg ? `<div class="hint" style="flex-basis:100%;color:var(--amber);text-align:center">${this.skMsg}</div>` : ''}${S.objective === 'rescue' && S.lance.length < 2 ? '<div class="hint" style="flex-basis:100%;color:var(--amber);text-align:center">A rescue needs at least 2 mechs: one starts stranded.</div>' : ''}<button class="btn primary" data-go="start" ${S.lance.length && !(S.objective === 'rescue' && S.lance.length < 2) ? '' : 'disabled'}>Launch ▸</button></div>
    </div></div>`, {
      back: () => this.title(),
      addmech: (id) => {
        this.skMsg = '';
        if (S.lance.includes(id)) { S.lance = S.lance.filter((x) => x !== id); play('uiBack'); }
        else if (S.lance.length < 4) { S.lance.push(id); play('select'); }
        else { play('error'); this.skMsg = 'Your lance is full (4 mechs). Tap a selected mech to take it out first.'; }
        this.skirmishSetup();
      },
      cls: (k) => { S.cls = k; play('ui'); this.skirmishSetup(); },
      set: (arg) => { const [k, v] = arg.split(':'); S[k] = isNaN(+v) ? v : +v; if (k === 'difficulty') { settings.difficulty = v; saveSettings(); } this.skirmishSetup(); },
      start: () => this.launchSkirmish(),
    });
    const sc = this.el.querySelector('.screen.scroll');
    if (sc) sc.scrollTop = keepScroll;
  }
  launchSkirmish() {
    const S = this.skirmish;
    const seed = (Date.now() % 1e9) | 0;
    const biome = S.biome === 'random' ? BIOME_ORDER[seed % BIOME_ORDER.length] : S.biome;
    const map = generateMap({ size: S.size === 'huge' && !hugeOK(S.lance.length, S.count) ? 'large' : S.size, biome, seed });
    const myTons = S.lance.reduce((t, id) => t + MECHS[id].tons, 0);
    const factor = { match: 1, light: 0.8, heavy: 1.2, random: 0.7 + Math.random() * 0.6 }[S.enemy];
    const enemy = pickForce(Math.round(myTons * factor * (S.count / Math.max(1, S.lance.length))), S.count, seed);
    const diff = DIFFICULTY[S.difficulty];
    const OBJ = {
      survive: { type: 'survive', turns: 8 }, breakthrough: { type: 'breakthrough', needed: Math.max(1, Math.ceil(S.lance.length / 2)), maxTurns: 16 },
      rescue: { type: 'rescue', maxTurns: 18 }, headhunter: { type: 'headhunter', maxTurns: 20 }, recon: { type: 'recon', maxTurns: 14 },
      raid: { type: 'raid', maxTurns: 16 }, zone: { type: 'zone', maxTurns: 15, target: 10 }, salvage: { type: 'salvage', maxTurns: 14 },
    };
    const obj = OBJ[S.objective] || { type: 'destroy', maxTurns: 30 };
    const cfg = {
      seed, map, objective: obj, meta: { mode: 'skirmish' },
      sides: [
        { name: 'Your Lance', colors: NEUTRAL.player, units: S.lance.map((c, i) => ({ chassis: c, pilot: { name: PLAYER_NAMES[i], gunnery: 4, piloting: 5 } })) },
        { name: 'Hostiles', ai: true, difficulty: S.difficulty, colors: NEUTRAL.enemy, units: enemy.map((c, i) => ({ chassis: c, pilot: { name: ENEMY_NAMES.cinder[i % 8], gunnery: diff.gunnery, piloting: diff.piloting } })) },
      ],
    };
    this.app.startBattle(cfg, (state) => this.results(state, () => this.skirmishSetup()));
  }

  story(text, next) {
    playMusic(MUSIC.menu);
    this.set(`<div class="screen scroll"><div class="sheet panel"><div class="brief typed"></div><div class="actions"><button class="btn primary" data-go="next">Continue ▸</button></div></div></div>`, { next });
    typeText(this.el.querySelector('.brief'), text);
  }
  // ---------------------------------------------------------------- results
  results(state, next, notes = [], side = 0) {
    this.app.battle.stop();
    this.app.showBackdrop(true);
    const win = state.winner === side;
    // lost or drawn: offer the same battle again (same map, same enemies), if we started it here
    const last = this.app.lastBattle;
    const retry = !win && !!last && !this.app.battle.net;
    const rows = state.units.map((u) => `<tr><td style="color:${u.side ? 'var(--red)' : 'var(--cyan)'}">${esc(u.name)}</td><td>${esc(u.pilot.name)}</td><td>${u.destroyed ? 'Destroyed' : u.exited ? 'Exited' : Math.round(Object.values(u.struct).reduce((a, b) => a + b, 0) / Object.values(u.structStart).reduce((a, b) => a + b, 0) * 100) + '%'}</td><td>${u.pilot.kills}</td></tr>`).join('');
    this.set(`<div class="screen scroll"><div class="sheet panel">
      <div class="result-title ${win ? 'win' : 'lose'}">${state.meta?.mode === 'sim' ? (win ? 'SIMULATION WON' : state.winner === -1 ? 'SIMULATION ENDED' : 'SIMULATION LOST') : win ? 'VICTORY' : state.winner === -1 ? 'DRAW' : 'DEFEAT'}</div>
      <div class="hint">${esc(state.overReason)} · ${state.turn} rounds</div>
      ${notes.length ? `<div class="panel" style="padding:10px">${notes.map((n) => `<div class="brief" style="font-size:14px">▸ ${esc(n)}</div>`).join('')}</div>` : ''}
      <table class="stats"><tr><th>Mech</th><th>Pilot</th><th>Status</th><th>Kills</th></tr>${rows}</table>
      <div class="actions"><button class="btn" data-go="menu">Main Menu</button>${retry ? `<button class="btn" data-go="next">Continue ▸</button><button class="btn primary" data-go="retry">↻ ${state.meta?.mode === 'sim' ? 'Run again' : 'Retry mission'}</button>` : '<button class="btn primary" data-go="next">Continue ▸</button>'}</div>
    </div></div>`, { menu: () => this.title(), next, retry: () => { play('ui'); this.app.startBattle(structuredClone(last.cfg), last.onEnd); } });
  }

  // ---------------------------------------------------------------- pause
  pause() {
    play('ui');
    this.set(`<div class="modal"><div class="panel">
      <h2 class="neon">Paused</h2>
      <button class="btn" data-go="resume">Resume</button>
      <button class="btn" data-go="opts">Options</button>
      <button class="btn" data-go="help">How to Play</button>
      <button class="btn" data-go="auto">Auto-play this unit</button>
      ${this.app.battle.state?.objective?.secured && this.app.battle.state.phase !== 'over' ? '<button class="btn primary" data-go="pullout">Pull out: contract won</button>' : ''}
      ${this.app.battle.state?.objective?.type === 'sim' && this.app.battle.state.phase !== 'over' ? '<button class="btn primary" data-go="endsim">◈ End simulation</button>' : ''}
      <button class="btn danger" data-go="quit">Quit to Menu</button>
      <div class="hint">Battles are saved automatically. Continue from the title screen.</div>
      <div class="hint ver">${VERSION_TEXT}</div>
    </div></div>`, {
      resume: () => this.clear(),
      opts: () => this.options(() => this.clear(), true),
      help: () => this.help(() => this.clear()),
      auto: () => { this.clear(); this.app.battle.autoAct(); },
      pullout: () => { this.clear(); this.app.battle.pullOutNow(); },
      endsim: () => { this.clear(); this.app.battle.endSimNow(); },
      quit: () => { this.app.battle.save(); if (this.app.battle.net) this.app.mp.leave(); this.title(); },
    });
  }
  heatGuide() {
    this.set(`<div class="modal"><div class="panel" style="text-align:left;max-height:86vh;overflow-y:auto">
      <h2 class="neon" style="text-align:center">How heat works</h2>
      <p class="brief" style="font-size:14px">Every weapon you fire and every hex you move builds <b>heat</b>. At the end of each round your <b>heat sinks</b> remove some of it. Anything left over carries into the next round, so firing everything every round piles heat up fast.</p>
      <table class="stats"><tr><th>Heat</th><th>Effect next round</th></tr>
        <tr><td>5+</td><td>Slower: −1 MP (−2 at 10, −3 at 15…)</td></tr>
        <tr><td>8+</td><td>Worse aim: +1 to-hit (+2 at 13, +3 at 17, +4 at 24)</td></tr>
        <tr><td>14+</td><td>Risk of <b>shutdown</b>: you can't move or shoot, fall over, and are easy to hit</td></tr>
        <tr><td>19+</td><td>Risk of an <b>ammo explosion</b> inside your own mech</td></tr>
        <tr><td>30</td><td>Automatic shutdown</td></tr></table>
      <p class="brief" style="font-size:14px"><b>Tip:</b> fire your cool weapons (machine guns, autocannons, missiles) every round. Save hot energy weapons for good shots. Standing in water cools you faster. The forecast under the weapon list shows exactly where you'll end up before you fire.</p>
      <div class="actions"><button class="btn primary" data-go="close">Got it</button></div></div></div>`, { close: () => this.clear() });
  }
  confirm(title, text, yes, no) {
    this.set(`<div class="modal"><div class="panel"><h2>${esc(title)}</h2><div class="hint">${esc(text)}</div><div class="actions"><button class="btn" data-go="no">Cancel</button><button class="btn danger" data-go="yes">Confirm</button></div></div></div>`, { yes, no });
  }

  // ---------------------------------------------------------------- options
  options(back, inBattle = false) {
    const slider = (k, label) => `<div class="opt"><span class="label">${label}</span><input type="range" min="0" max="1" step="0.05" value="${settings[k]}" data-k="${k}"><span class="v">${settings[k] > 0 ? Math.round(settings[k] * 100) : 'Off'}</span></div>`;
    const seg = (k, label, opts) => `<div class="opt"><span class="label">${label}</span><div class="seg" style="grid-column: span 2">${opts.map(([v, l]) => `<button class="btn small ${settings[k] === v ? 'on' : ''}" data-go="set" data-arg="${k}:${v}">${l}</button>`).join('')}</div></div>`;
    const tog = (k, label) => seg(k, label, [[true, 'On'], [false, 'Off']]);
    this.set(`<div class="screen scroll ${inBattle ? '' : ''}" style="${inBattle ? 'background:rgba(0,0,0,.6)' : ''}"><div class="sheet panel">
      <div class="row between"><h2 class="neon">Options</h2><button class="btn small" data-go="back">Done</button></div>
      <h3>Audio</h3>${slider('master', 'Master')}${slider('music', 'Music')}${slider('sfx', 'Effects')}${slider('voiceVol', 'Radio voice')}
      ${tog('voice', 'Radio chatter')}
      <h3>Gameplay</h3>
      ${seg('animSpeed', 'Animation', [[0.65, 'Slow'], [1, 'Normal'], [2, 'Fast'], [4, 'Turbo']])}
      ${seg('aiSpeed', 'Enemy turns', [[1, 'Watch'], [2, 'Quick']])}
      ${seg('diceMode', 'Your dice', [['auto', 'Auto'], ['manual', 'Tap to roll']])}
      ${tog('killCam', 'Kill cam')}
      ${tog('showDice', 'Show dice')}${tog('combatReports', 'Combat summaries')}${tog('autoCamera', 'Auto camera')}${tog('showGrid', 'Hex grid')}
      ${seg('difficulty', 'Default AI', Object.entries(DIFFICULTY).map(([k, d]) => [k, d.name]))}
      <h3>Graphics</h3>
      ${seg('quality', 'Quality', [['auto', 'Auto'], ['low', 'Low'], ['high', 'High']])}
      ${tog('glow', 'Neon glow')}${tog('shadows', 'Shadows')}${tog('scanlines', 'CRT lines')}
      <div class="hint">Quality changes apply after reloading the page.</div>
      ${tog('perfHud', 'Performance overlay')}
      <div class="hint">Shows frame rate, how hard the game is working and battery use in a small box. Drag it wherever you like; tap it to turn it off.</div>
      ${inBattle ? '' : `<h3>Progress</h3><div class="opt"><span class="label">Transfer progress</span><button class="btn small" style="grid-column: span 2" data-go="transfer">⇄ Website ↔ app</button></div><div class="hint">Move your career between the website and the Android app with a code.</div>`}
      <div class="actions"><button class="btn danger" data-go="reset">Reset defaults</button></div>
    </div></div>`, {
      back: () => { saveSettings(); back(); },
      set: (arg) => {
        const [k, raw] = arg.split(':');
        settings[k] = raw === 'true' ? true : raw === 'false' ? false : isNaN(+raw) ? raw : +raw;
        saveSettings();
        this.app.applySettings();
        this.options(back, inBattle);
      },
      reset: () => { resetSettings(); this.app.applySettings(); this.options(back, inBattle); },
      transfer: () => { saveSettings(); play('ui'); transferMenu(this); },
    });
    this.el.querySelectorAll('input[type=range]').forEach((inp) => inp.addEventListener('input', () => {
      settings[inp.dataset.k] = +inp.value;
      inp.nextElementSibling.textContent = +inp.value > 0 ? Math.round(inp.value * 100) : 'Off';
      applyVolumes(); updateMusicVolume();
    }));
  }

  // ---------------------------------------------------------------- help & credits
  help(back) {
    this.set(`<div class="screen scroll"><div class="sheet panel help">
      <div class="row between"><h2 class="neon">How to Play</h2><button class="btn small" data-go="back">Back</button></div>
      <p>Each round has four phases. Both sides alternate, acting with one mech at a time. The side that <b>loses initiative</b> moves first, so the winner gets to react.</p>
      <h3>1 · Movement</h3>
      <p>Choose <span class="tag">WALK</span>, <span class="tag">RUN</span> or <span class="tag">JUMP</span>, then tap a highlighted hex. Set which way you end up facing with <span class="tag">◀ TURN</span> / <span class="tag">TURN ▶</span> or <span class="tag">FACE ENEMY</span>, then <span class="tag">MOVE ✓</span>. Every hex costs MP (clear 1, rough/light woods 2, heavy woods 3, +1 per level climbed) and <b>turning costs 1 MP per hexside</b>, so save MP if you want to walk past an enemy and turn back. Running can't go backwards; jumping lands facing any way for free. Tap a hex you can't reach and the game tells you why.</p>
      <p>The arrow on each mech's ring shows its facing. The <b>green lines</b> show your firing arc: torso and leg weapons only hit targets inside it; arm weapons also reach the sides (amber).</p>
      <p>Moving far makes you harder to hit (+1 at 3 hexes, +2 at 5, +3 at 7…, +1 more for jumping), but makes your own shots harder: +1 walking, +2 running, +3 jumping.</p>
      <h3>2 · Weapon attacks</h3>
      <p>Tap an enemy, pick weapons, and <span class="tag">FIRE</span>. Each weapon rolls 2d6 and must meet the target number shown. The percentage is your chance to hit. Torso twist lets you fire at enemies off to the side. All fire is resolved together at the end of the phase, so a mech destroyed this phase still shoots back.</p>
      <p>Hits strike a random location depending on which side you hit from. <b>Rear armor is thin</b>, so flank! Damage goes to armor, then internal structure, and may cause <b>critical hits</b>: destroyed weapons, ammo explosions, engine damage, wrecked actuators.</p>
      <h3>3 · Physical attacks</h3>
      <p>Mechs next to an enemy may punch (arms that did not fire) or kick (both legs). A kick hits hard, but a miss may put you on the ground.</p>
      <h3>4 · Heat</h3>
      <p>Weapons and movement build heat, and heat sinks remove it each round. Running hot slows you (5+), spoils your aim (8+), risks <b>shutdown</b> (14+) and can <b>cook off your ammo</b> (19+). Standing in water cools you down.</p>
      <h3>Falling & pilots</h3>
      <p>Taking 20+ damage in a phase, losing a leg, gyro or actuator hits and kicks all force a piloting roll. Fail it and you fall, taking damage. Head hits and falls wound your pilot. Six wounds kills them.</p>
      <h3>Camera</h3>
      <p>Drag to pan, pinch to zoom, two-finger twist to rotate, and slide two fingers up or down together to tilt the view. With a mouse: drag to pan, right-drag to rotate and tilt, wheel to zoom. Tap any mech to inspect it.</p>
    </div></div>`, { back });
  }
  credits() {
    this.set(`<div class="screen scroll"><div class="sheet panel">
      <div class="row between"><h2 class="neon">Credits</h2><button class="btn small" data-go="back">Back</button></div>
      <p class="brief">IRONSTRIDE TACTICS is an original hex-based mech strategy game. All names, factions and rules text are original.</p>
      <table class="stats"><tr><th>Asset</th><th>Author</th><th>License</th></tr>
      ${CREDITS.map((c) => `<tr><td>${esc(c.what)}</td><td>${c.url ? `<a href="${c.url}" target="_blank" rel="noopener" style="color:var(--cyan)">${esc(c.who)}</a>` : esc(c.who)}</td><td>${esc(c.lic)}</td></tr>`).join('')}</table>
      <p class="hint">CC-BY 3.0: https://creativecommons.org/licenses/by/3.0/ · CC-BY 4.0: https://creativecommons.org/licenses/by/4.0/ · CC0: https://creativecommons.org/publicdomain/zero/1.0/ · SIL OFL: https://openfontlicense.org</p>
    </div></div>`, { back: () => this.title() });
  }
}

// ---------------------------------------------------------------- helpers
export function mechCard(id, extra = '', sel = false, go = '', arg = id) {
  const m = MECHS[id];
  const st = designStats(id);
  const wpn = [...new Set(m.weapons.map((w) => WEAPONS[w[0]].short))].slice(0, 4).join(' · ');
  const img = mechThumb(id);
  return `<div class="card ${sel ? 'sel' : ''}" data-go="${go}" data-arg="${arg}">
    <button class="infob" data-go="info" data-arg="${id}" aria-label="Mech details">i</button>
    ${img ? `<img class="thumb" src="${img}" alt="">` : ''}
    <div class="nm">${esc(m.name.toUpperCase())}</div><div class="cl">${m.code} · ${weightClass(m.tons)} ${m.tons}t · ${esc(m.role)}</div>
    <div class="st"><span>MP ${m.walk}/${Math.ceil(m.walk * 1.5)}${m.jump ? '/' + m.jump : ''}</span><span>ARM ${st.armor}</span><span>HS ${m.sinks}</span></div>
    <div class="cl" style="margin-top:4px;letter-spacing:.05em">${esc(wpn)}</div>${extra}</div>`;
}
function typeText(el, text, cps = 4) {
  if (!el) return;
  el.textContent = '';
  let i = 0;
  const t = setInterval(() => {
    if (!el.isConnected) return clearInterval(t);
    i = Math.min(text.length, i + cps);
    el.textContent = text.slice(0, i);
    if (i % 12 === 0) play('type', { vol: 0.25 });
    if (i >= text.length) { clearInterval(t); el.classList.remove('typed'); }
  }, 16);
  el.addEventListener('click', () => { i = text.length; }, { once: true });
}
export { walkMP };

// ---------------------------------------------------------------- open / close transitions
// A copy of the tapped picture (mech thumbnail, weapon icon) glides from where it was to its spot in
// the info sheet, where the real thing (the rotating 3D mech, the big icon) fades in under it.
// Closing runs it backwards. Without a source picture the sheet just fades.
const FLY_MS = 420;
const reduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
function flyer(src, r) {
  const f = src.cloneNode(true);
  f.classList.add('flyer');
  Object.assign(f.style, { position: 'fixed', left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px', margin: 0, zIndex: 80, pointerEvents: 'none', objectFit: 'contain' });
  document.body.appendChild(f);
  return f;
}
function glide(f, r, ms) {
  f.getBoundingClientRect(); // commit the start position before transitioning
  f.style.transition = `left ${ms}ms cubic-bezier(.2,.75,.2,1), top ${ms}ms cubic-bezier(.2,.75,.2,1), width ${ms}ms cubic-bezier(.2,.75,.2,1), height ${ms}ms cubic-bezier(.2,.75,.2,1), opacity 180ms`;
  Object.assign(f.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
}
// fit a source box's aspect inside the target box (so a square thumbnail lands square)
function fitRect(src, dst) {
  const a = src.width / Math.max(1, src.height), w = Math.min(dst.width, dst.height * a), h = w / a;
  return { left: dst.left + (dst.width - w) / 2, top: dst.top + (dst.height - h) / 2, width: w, height: h };
}
// the part of an element that shows the picture (an object-fit: contain image sits inside its box)
function picRect(el) {
  const r = el.getBoundingClientRect();
  if (!el.naturalWidth) return r;
  return fitRect({ width: el.naturalWidth, height: el.naturalHeight }, r);
}
function openFly(layer, src, sel) {
  const dst = sel && layer.querySelector(sel);
  if (!src || !dst || !src.isConnected || reduced()) return;
  const from = picRect(src), to = dst.getBoundingClientRect();
  if (!from.width || !to.width) return;
  layer._fly = { src, sel };
  const f = flyer(src, from);
  src.style.visibility = 'hidden';                 // it has left its card
  dst.classList.add('fly-wait');                   // the real one appears when the copy lands
  glide(f, fitRect(from, to), FLY_MS);
  setTimeout(() => { dst.classList.remove('fly-wait'); f.style.opacity = '0'; setTimeout(() => f.remove(), 200); }, FLY_MS);
}
function closeFly(layer) {
  if (layer._closing) return;
  layer._closing = true;
  const fly = layer._fly, dst = fly && layer.querySelector(fly.sel);
  layer.classList.add('ofade-out');
  if (!fly || !dst || !fly.src.isConnected || reduced()) {
    if (fly) fly.src.style.visibility = '';
    setTimeout(() => layer.remove(), reduced() ? 0 : 220);
    return;
  }
  const from = dst.getBoundingClientRect(), to = picRect(fly.src);
  const f = flyer(fly.src, fitRect(to, from));
  f.style.visibility = 'visible';
  dst.classList.add('fly-wait');
  glide(f, to, FLY_MS);
  setTimeout(() => layer.remove(), 220);
  setTimeout(() => { fly.src.style.visibility = ''; f.remove(); }, FLY_MS);
}
