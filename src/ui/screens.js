// Menus: title, skirmish setup, campaign, options, help, credits, pause, results.
import { MECHS, MECH_ORDER, weightClass } from '../data/mechs.js';
import { WEAPONS } from '../data/weapons.js';
import { BIOMES, BIOME_ORDER } from '../data/terrain.js';
import { FACTIONS, CAMPAIGNS, ENEMY_NAMES } from '../data/campaign.js';
import { DIFFICULTY } from '../engine/ai.js';
import { generateMap } from '../engine/mapgen.js';
import { designStats, walkMP } from '../engine/unit.js';
import { settings, saveSettings, resetSettings } from '../settings.js';
import { play, playMusic, MUSIC, applyVolumes, updateMusicVolume } from '../audio.js';
import { CREDITS } from '../manifest.js';
import { Battle } from '../battle.js';
import { trainingConfig } from '../tutorial.js';
import { dossierHTML, compareHTML, mechThumb } from './mechinfo.js';
import { esc } from './hud.js';

const CAMP_KEY = 'ironstride-tactics-campaign';
const h = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
const PLAYER_NAMES = ['Vex', 'Rook', 'Ash', 'Nova', 'Kade', 'Juno', 'Sable', 'Tycho'];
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
      if (b.dataset.go === 'info') { e.stopPropagation(); this.mechInfo(b.dataset.arg); return; }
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
  }
  clear() { this.set(''); }

  // Overlay layer stacked on top of the current screen (or the battle HUD)
  overlay(title, html) {
    const layer = h(`<div class="screen scroll olayer"><div class="sheet panel"><div class="row between"><h2 class="neon">${esc(title)}</h2><button class="btn small" data-o="close">Close</button></div>${html}<div class="actions"><button class="btn primary" data-o="close">Close</button></div></div></div>`);
    layer.addEventListener('click', (e) => {
      const b = e.target.closest('[data-o], [data-go="info"]');
      if (!b) return;
      if (b.dataset.o === 'close') { play('uiBack'); layer.remove(); return; }
      if (b.dataset.go === 'info') { play('ui'); this.mechInfo(b.dataset.arg); }
    });
    this.el.appendChild(layer);
    return layer;
  }
  mechInfo(id, unit = null) { this.overlay(unit ? 'Mech status' : 'Mech dossier', dossierHTML(id, unit)); }
  compare() { this.overlay('Compare mechs', compareHTML()); }

  // ---------------------------------------------------------------- title
  title() {
    this.app.battle.stop();
    this.app.showBackdrop(true);
    playMusic(MUSIC.title);
    const save = Battle.loadSave();
    const camp = loadCampaign();
    this.set(`<div class="screen dim">
      <div class="logo"><div class="t1">IRONSTRIDE</div><div class="t2">TACTICS</div><div class="t3">The Veyra Schism · Hex Combat</div></div>
      <div class="menu">
        ${save ? '<button class="btn primary" data-go="continue">Continue Battle</button>' : ''}
        <button class="btn ${save ? '' : 'primary'}" data-go="campaign">Campaign${camp ? ' · ' + esc(FACTIONS[camp.faction].short) : ''}</button>
        <button class="btn ${settings.trainingDone ? '' : 'amber'}" data-go="training">Training${settings.trainingDone ? '' : ' · start here'}</button>
        <button class="btn" data-go="skirmish">Skirmish</button>
        <button class="btn" data-go="mp">Local Multiplayer</button>
        <button class="btn" data-go="options">Options</button>
        <button class="btn" data-go="help">How to Play</button>
        <button class="btn" data-go="credits">Credits</button>
      </div>
      <div class="foot">v0.1 · original game in the IRONSTRIDE universe · tap anywhere to enable sound</div>
    </div>`, {
      continue: () => this.app.resume(save),
      campaign: () => this.campaignMenu(),
      skirmish: () => this.skirmishSetup(),
      training: () => this.training(),
      mp: () => this.app.mp.menu(),
      options: () => this.options(() => this.title()),
      help: () => this.help(() => this.title()),
      credits: () => this.credits(),
    });
  }

  // ---------------------------------------------------------------- training
  training() {
    this.app.startBattle(trainingConfig(), (state) => {
      const won = state.winner === 0;
      if (won) { settings.trainingDone = true; saveSettings(); }
      this.results(state, () => (won ? this.title() : this.training()), won
        ? ['Training complete. You are cleared for skirmish and campaign duty.', 'Tip: try a Skirmish with a full lance next, or start the Campaign.']
        : ['The simulator reset. Press Continue to try again.']);
    });
  }

  // ---------------------------------------------------------------- skirmish
  skirmishSetup() {
    const S = this.skirmish;
    const tons = S.lance.reduce((t, id) => t + MECHS[id].tons, 0);
    const cards = MECH_ORDER.map((id) => {
      const m = MECHS[id];
      const n = S.lance.filter((x) => x === id).length;
      return mechCard(id, n ? `<span class="badge">×${n}</span>` : '', n > 0, 'addmech');
    }).join('');
    const seg = (key, opts) => `<div class="seg">${opts.map(([v, l]) => `<button class="btn small ${S[key] === v ? 'on' : ''}" data-go="set" data-arg="${key}:${v}">${l}</button>`).join('')}</div>`;
    this.set(`<div class="screen scroll"><div class="sheet panel">
      <div class="row between"><h2 class="neon">Skirmish</h2><button class="btn small" data-go="back">Back</button></div>
      <div class="row between"><h3>Your lance (${S.lance.length}/4 · ${tons} tons)</h3><button class="btn small" data-go="compare">Compare all</button></div>
      <div class="lance">${S.lance.map((id, i) => `<span class="chip"><b>${esc(MECHS[id].name.toUpperCase())}</b> ${MECHS[id].tons}t <span class="x" data-go="rmmech" data-arg="${i}">✕</span></span>`).join('') || '<span class="hint">Tap mechs below to add them.</span>'}</div>
      <div class="cards">${cards}</div>
      <h3>Opposition</h3>
      ${seg('enemy', [['match', 'Match tonnage'], ['light', 'Lighter'], ['heavy', 'Heavier'], ['random', 'Random']])}
      ${seg('count', [[2, '2'], [3, '3'], [4, '4'], [5, '5'], [6, '6']])}
      ${seg('difficulty', Object.entries(DIFFICULTY).map(([k, d]) => [k, d.name]))}
      <h3>Battlefield</h3>
      ${seg('biome', [['random', 'Random'], ...BIOME_ORDER.map((b) => [b, BIOMES[b].name.split(' ').pop()])])}
      ${seg('size', [['small', 'Small'], ['medium', 'Medium'], ['large', 'Large']])}
      <h3>Mission</h3>
      ${seg('objective', [['destroy', 'Destroy all'], ['survive', 'Survive 8 turns'], ['breakthrough', 'Breakthrough']])}
      <div class="actions"><button class="btn primary" data-go="start" ${S.lance.length ? '' : 'disabled'}>Launch ▸</button></div>
    </div></div>`, {
      back: () => this.title(),
      addmech: (id) => { if (S.lance.length < 4) { S.lance.push(id); play('select'); } else play('error'); this.skirmishSetup(); },
      rmmech: (i) => { S.lance.splice(+i, 1); this.skirmishSetup(); },
      set: (arg) => { const [k, v] = arg.split(':'); S[k] = isNaN(+v) ? v : +v; if (k === 'difficulty') { settings.difficulty = v; saveSettings(); } this.skirmishSetup(); },
      start: () => this.launchSkirmish(),
    });
  }
  launchSkirmish() {
    const S = this.skirmish;
    const seed = (Date.now() % 1e9) | 0;
    const biome = S.biome === 'random' ? BIOME_ORDER[seed % BIOME_ORDER.length] : S.biome;
    const map = generateMap({ size: S.size, biome, seed });
    const myTons = S.lance.reduce((t, id) => t + MECHS[id].tons, 0);
    const factor = { match: 1, light: 0.8, heavy: 1.2, random: 0.7 + Math.random() * 0.6 }[S.enemy];
    const enemy = pickForce(Math.round(myTons * factor * (S.count / Math.max(1, S.lance.length))), S.count, seed);
    const diff = DIFFICULTY[S.difficulty];
    const obj = S.objective === 'survive' ? { type: 'survive', turns: 8 } : S.objective === 'breakthrough' ? { type: 'breakthrough', needed: Math.max(1, Math.ceil(S.lance.length / 2)), maxTurns: 16 } : { type: 'destroy', maxTurns: 30 };
    const cfg = {
      seed, map, objective: obj, meta: { mode: 'skirmish' },
      sides: [
        { name: 'Your Lance', colors: NEUTRAL.player, units: S.lance.map((c, i) => ({ chassis: c, pilot: { name: PLAYER_NAMES[i], gunnery: 4, piloting: 5 } })) },
        { name: 'Hostiles', ai: true, difficulty: S.difficulty, colors: NEUTRAL.enemy, units: enemy.map((c, i) => ({ chassis: c, pilot: { name: ENEMY_NAMES.cinder[i % 8], gunnery: diff.gunnery, piloting: diff.piloting } })) },
      ],
    };
    this.app.startBattle(cfg, (state) => this.results(state, () => this.skirmishSetup()));
  }

  // ---------------------------------------------------------------- campaign
  campaignMenu() {
    const camp = loadCampaign();
    this.set(`<div class="screen scroll"><div class="sheet panel">
      <div class="row between"><h2 class="neon">Campaign</h2><button class="btn small" data-go="back">Back</button></div>
      ${camp ? `<p class="brief">Current campaign: <b style="color:${FACTIONS[camp.faction].colors.css}">${esc(FACTIONS[camp.faction].name)}</b>, mission ${Math.min(camp.mission + 1, 5)} of 5.</p>
        <div class="actions" style="justify-content:flex-start"><button class="btn primary" data-go="cont">Continue</button><button class="btn danger" data-go="abandon">Abandon</button></div><h3>Or start over</h3>` : '<h3>Choose your allegiance</h3>'}
      ${Object.values(FACTIONS).map((f) => `<div class="card" data-go="new" data-arg="${f.id}" style="border-color:${f.colors.css}">
        <div class="nm" style="color:${f.colors.css}">${esc(f.name.toUpperCase())}</div><div class="cl">“${esc(f.motto)}”</div>
        <p class="brief" style="font-size:14px;margin:6px 0 0">${esc(f.blurb)}</p></div>`).join('')}
    </div></div>`, {
      back: () => this.title(),
      cont: () => this.briefing(),
      abandon: () => this.confirm('Abandon campaign?', 'Your lance and progress will be lost.', () => { localStorage.removeItem(CAMP_KEY); this.campaignMenu(); }, () => this.campaignMenu()),
      new: (fid) => {
        const go = () => { saveCampaign(newCampaign(fid)); this.story(CAMPAIGNS[fid].prologue, () => this.briefing()); };
        if (camp) this.confirm('Start a new campaign?', 'This replaces your current campaign.', go, () => this.campaignMenu());
        else go();
      },
    });
  }
  story(text, next) {
    playMusic(MUSIC.menu);
    this.set(`<div class="screen scroll"><div class="sheet panel"><div class="brief typed"></div><div class="actions"><button class="btn primary" data-go="next">Continue ▸</button></div></div></div>`, { next });
    typeText(this.el.querySelector('.brief'), text);
  }
  briefing() {
    const camp = loadCampaign();
    if (!camp) return this.campaignMenu();
    const C = CAMPAIGNS[camp.faction];
    if (camp.mission >= C.missions.length) return this.story(C.epilogue, () => { localStorage.removeItem(CAMP_KEY); this.title(); });
    const m = C.missions[camp.mission];
    const F = FACTIONS[camp.faction];
    playMusic(MUSIC.menu);
    const obj = m.objective.type === 'survive' ? `Survive ${m.objective.turns} turns` : m.objective.type === 'breakthrough' ? `Exit ${m.objective.needed} mechs off the north edge within ${m.objective.maxTurns} turns` : 'Destroy all enemy mechs';
    camp.deploy = camp.deploy?.filter((i) => camp.hangar[i]) || [];
    if (!camp.deploy.length) camp.deploy = camp.hangar.map((_, i) => i).slice(0, 4);
    saveCampaign(camp);
    const hangar = camp.hangar.map((mm, i) => {
      const on = camp.deploy.includes(i);
      const dmg = mm.struct ? Math.round((1 - Object.values(mm.struct).reduce((a, b) => a + b, 0) / Math.max(1, Object.values(mm.structMax || mm.struct).reduce((a, b) => a + b, 0))) * 100) : 0;
      return mechCard(mm.chassis, `${on ? '<span class="badge">GO</span>' : ''}${dmg > 0 ? `<div class="cl" style="color:var(--amber)">Structure −${dmg}%</div>` : ''}`, on, 'toggle', i);
    }).join('');
    this.set(`<div class="screen scroll"><div class="sheet panel">
      <div class="row between"><div><div class="label" style="color:${F.colors.css}">${esc(F.short)} · Mission ${camp.mission + 1}/5</div><h2 class="neon">${esc(m.title)}</h2><div class="label">${esc(m.location)} · ${esc(BIOMES[m.biome].name)}</div></div><button class="btn small" data-go="back">Back</button></div>
      <div class="brief typed"></div>
      <div class="panel" style="padding:10px"><span class="label">Objective</span><div class="neon-m" style="font-family:var(--display);letter-spacing:.1em;margin-top:4px">${esc(obj)}</div>
      <div class="label" style="margin-top:8px">Hostiles</div><div class="lance" style="margin-top:4px">${m.enemies.map((e) => `<span class="chip"><b>${esc(MECHS[e.chassis].name.toUpperCase())}</b> ${MECHS[e.chassis].tons}t${e.name ? ' · ' + esc(e.name) : ''}</span>`).join('')}</div></div>
      <div class="row between"><h3>Deploy up to 4 (${camp.deploy.length} selected)</h3><button class="btn small" data-go="compare">Compare all</button></div>
      <div class="cards">${hangar}</div>
      <h3>Pilots</h3>
      <div class="lance">${camp.pilots.map((p) => `<span class="chip"><b>${esc(p.name)}</b> G${p.gunnery}/P${p.piloting} · ${p.kills} kills</span>`).join('')}</div>
      <div class="actions"><button class="btn primary" data-go="launch" ${camp.deploy.length ? '' : 'disabled'}>Deploy ▸</button></div>
    </div></div>`, {
      back: () => this.campaignMenu(),
      toggle: (i) => {
        i = +i;
        const d = camp.deploy;
        if (d.includes(i)) d.splice(d.indexOf(i), 1); else if (d.length < 4) d.push(i); else play('error');
        saveCampaign(camp);
        this.briefing();
      },
      launch: () => this.launchMission(),
    });
    typeText(this.el.querySelector('.brief'), m.briefing, 6);
  }
  launchMission() {
    const camp = loadCampaign();
    const C = CAMPAIGNS[camp.faction];
    const m = C.missions[camp.mission];
    const F = FACTIONS[camp.faction], E = FACTIONS[C.enemy];
    const map = generateMap({ size: m.size, biome: m.biome, seed: m.seed + (camp.attempts || 0) * 101 });
    const deployed = camp.deploy.map((i) => camp.hangar[i]);
    const cfg = {
      seed: m.seed * 31 + (camp.attempts || 0) * 7 + 1, map, objective: m.objective, meta: { mode: 'campaign', mission: m.id },
      sides: [
        { name: F.short, colors: F.colors, units: deployed.map((mm, i) => ({ chassis: mm.chassis, pilot: { ...camp.pilots[i % camp.pilots.length] }, damage: mm.struct ? { struct: mm.struct } : null, hangarIndex: camp.deploy[i] })) },
        { name: E.short, ai: true, difficulty: 'veteran', colors: E.colors, units: m.enemies.map((e, i) => ({ chassis: e.chassis, pilot: { name: e.name || ENEMY_NAMES[C.enemy][i % 8], gunnery: e.gunnery, piloting: e.piloting } })) },
      ],
    };
    camp.inBattle = { deploy: camp.deploy.slice(), pilotIdx: deployed.map((_, i) => i % camp.pilots.length) };
    saveCampaign(camp);
    this.app.startBattle(cfg, (state) => this.missionOver(state));
  }
  missionOver(state) {
    const camp = loadCampaign();
    if (!camp) return this.results(state, () => this.title());
    const C = CAMPAIGNS[camp.faction];
    const m = C.missions[camp.mission];
    const won = state.winner === 0;
    const notes = [];
    if (won) {
      // carry damage, lose destroyed mechs, award salvage and XP
      const info = camp.inBattle || { deploy: camp.deploy, pilotIdx: camp.deploy.map((_, i) => i) };
      const lost = [];
      state.units.filter((u) => u.side === 0).forEach((u, i) => {
        const hi = info.deploy[i];
        const p = camp.pilots[info.pilotIdx[i]];
        if (u.destroyed) { lost.push(hi); notes.push(`${u.name} was destroyed${u.deathCause === 'pilot killed' ? ` and ${p.name} was killed` : ''}.`); }
        else {
          const struct = {};
          for (const [k, v] of Object.entries(u.struct)) struct[k] = Math.min(u.structStart[k], v + Math.ceil((u.structStart[k] - v) / 2));
          camp.hangar[hi].struct = struct;
          camp.hangar[hi].structMax = { ...u.structStart };
        }
        if (p) {
          if (u.destroyed && u.deathCause === 'pilot killed') { Object.assign(p, rookie(camp.faction, camp.pilots.length + camp.mission)); notes.push(`${p.name} joins the lance as a replacement.`); }
          else {
            p.kills += u.pilot.kills;
            p.xp = (p.xp || 0) + 1 + u.pilot.kills;
            while (p.xp >= 3) { p.xp -= 3; if (p.gunnery > 2 && (p.gunnery <= p.piloting - 1 ? false : true)) { p.gunnery--; notes.push(`${p.name} improves Gunnery to ${p.gunnery}.`); } else if (p.piloting > 2) { p.piloting--; notes.push(`${p.name} improves Piloting to ${p.piloting}.`); } else break; }
          }
        }
      });
      camp.hangar = camp.hangar.filter((_, i) => !lost.includes(i));
      if (m.reward) { camp.hangar.push({ chassis: m.reward }); notes.push(`Salvage recovered: ${MECHS[m.reward].name} (${MECHS[m.reward].tons}t) added to your hangar.`); }
      while (camp.hangar.length < 2) { camp.hangar.push({ chassis: 'needle' }); notes.push('Command sends a replacement Needle.'); }
      camp.mission++;
      camp.attempts = 0;
      camp.deploy = [];
    } else {
      camp.attempts = (camp.attempts || 0) + 1;
      notes.push('Your lance withdraws to regroup. You may retry the mission.');
    }
    delete camp.inBattle;
    saveCampaign(camp);
    this.results(state, () => this.briefing(), notes);
  }

  // ---------------------------------------------------------------- results
  results(state, next, notes = [], side = 0) {
    this.app.battle.stop();
    this.app.showBackdrop(true);
    const win = state.winner === side;
    const rows = state.units.map((u) => `<tr><td style="color:${u.side ? 'var(--red)' : 'var(--cyan)'}">${esc(u.name)}</td><td>${esc(u.pilot.name)}</td><td>${u.destroyed ? 'Destroyed' : u.exited ? 'Exited' : Math.round(Object.values(u.struct).reduce((a, b) => a + b, 0) / Object.values(u.structStart).reduce((a, b) => a + b, 0) * 100) + '%'}</td><td>${u.pilot.kills}</td></tr>`).join('');
    this.set(`<div class="screen scroll"><div class="sheet panel">
      <div class="result-title ${win ? 'win' : 'lose'}">${win ? 'VICTORY' : state.winner === -1 ? 'DRAW' : 'DEFEAT'}</div>
      <div class="hint">${esc(state.overReason)} · ${state.turn} turns</div>
      ${notes.length ? `<div class="panel" style="padding:10px">${notes.map((n) => `<div class="brief" style="font-size:14px">▸ ${esc(n)}</div>`).join('')}</div>` : ''}
      <table class="stats"><tr><th>Mech</th><th>Pilot</th><th>Status</th><th>Kills</th></tr>${rows}</table>
      <div class="actions"><button class="btn" data-go="menu">Main Menu</button><button class="btn primary" data-go="next">Continue ▸</button></div>
    </div></div>`, { menu: () => this.title(), next });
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
      <button class="btn danger" data-go="quit">Quit to Menu</button>
      <div class="hint">Battles are saved automatically. Continue from the title screen.</div>
    </div></div>`, {
      resume: () => this.clear(),
      opts: () => this.options(() => this.clear(), true),
      help: () => this.help(() => this.clear()),
      auto: () => { this.clear(); this.app.battle.autoAct(); },
      quit: () => { this.app.battle.save(); if (this.app.battle.net) this.app.mp.leave(); this.title(); },
    });
  }
  heatGuide() {
    this.set(`<div class="modal"><div class="panel" style="text-align:left;max-height:86vh;overflow-y:auto">
      <h2 class="neon" style="text-align:center">How heat works</h2>
      <p class="brief" style="font-size:14px">Every weapon you fire and every hex you move builds <b>heat</b>. At the end of each turn your <b>heat sinks</b> remove some of it. Anything left over carries into the next turn, so firing everything every turn piles heat up fast.</p>
      <table class="stats"><tr><th>Heat</th><th>Effect next turn</th></tr>
        <tr><td>5+</td><td>Slower: −1 MP (−2 at 10, −3 at 15…)</td></tr>
        <tr><td>8+</td><td>Worse aim: +1 to-hit (+2 at 13, +3 at 17, +4 at 24)</td></tr>
        <tr><td>14+</td><td>Risk of <b>shutdown</b>: you can't move or shoot, fall over, and are easy to hit</td></tr>
        <tr><td>19+</td><td>Risk of an <b>ammo explosion</b> inside your own mech</td></tr>
        <tr><td>30</td><td>Automatic shutdown</td></tr></table>
      <p class="brief" style="font-size:14px"><b>Tip:</b> fire your cool weapons (machine guns, autocannons, missiles) every turn. Save hot energy weapons for good shots. Standing in water cools you faster. The forecast under the weapon list shows exactly where you'll end up before you fire.</p>
      <div class="actions"><button class="btn primary" data-go="close">Got it</button></div></div></div>`, { close: () => this.clear() });
  }
  confirm(title, text, yes, no) {
    this.set(`<div class="modal"><div class="panel"><h2>${esc(title)}</h2><div class="hint">${esc(text)}</div><div class="actions"><button class="btn" data-go="no">Cancel</button><button class="btn danger" data-go="yes">Confirm</button></div></div></div>`, { yes, no });
  }

  // ---------------------------------------------------------------- options
  options(back, inBattle = false) {
    const slider = (k, label) => `<div class="opt"><span class="label">${label}</span><input type="range" min="0" max="1" step="0.05" value="${settings[k]}" data-k="${k}"><span class="v">${Math.round(settings[k] * 100)}</span></div>`;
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
      ${tog('showDice', 'Show dice')}${tog('autoCamera', 'Auto camera')}${tog('showGrid', 'Hex grid')}
      ${seg('difficulty', 'Default AI', Object.entries(DIFFICULTY).map(([k, d]) => [k, d.name]))}
      <h3>Graphics</h3>
      ${seg('quality', 'Quality', [['auto', 'Auto'], ['low', 'Low'], ['high', 'High']])}
      ${tog('glow', 'Neon glow')}${tog('shadows', 'Shadows')}${tog('scanlines', 'CRT lines')}
      <div class="hint">Quality changes apply after reloading the page.</div>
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
    });
    this.el.querySelectorAll('input[type=range]').forEach((inp) => inp.addEventListener('input', () => {
      settings[inp.dataset.k] = +inp.value;
      inp.nextElementSibling.textContent = Math.round(inp.value * 100);
      applyVolumes(); updateMusicVolume();
    }));
  }

  // ---------------------------------------------------------------- help & credits
  help(back) {
    this.set(`<div class="screen scroll"><div class="sheet panel help">
      <div class="row between"><h2 class="neon">How to Play</h2><button class="btn small" data-go="back">Back</button></div>
      <p>Each turn has four phases. Both sides take turns acting with one mech at a time. The side that <b>loses initiative</b> moves first, so the winner gets to react.</p>
      <h3>1 · Movement</h3>
      <p>Choose <span class="tag">WALK</span>, <span class="tag">RUN</span> or <span class="tag">JUMP</span>, then tap a highlighted hex. Tap a neighbouring hex to set your facing, and tap the destination again (or <span class="tag">MOVE ✓</span>) to confirm. Turning costs 1 MP per hexside. Woods, rough ground, water and climbing cost extra.</p>
      <p>Moving far makes you harder to hit (+1 at 3 hexes, +2 at 5, +3 at 7…, +1 more for jumping), but makes your own shots harder: +1 walking, +2 running, +3 jumping.</p>
      <h3>2 · Weapon attacks</h3>
      <p>Tap an enemy, pick weapons, and <span class="tag">FIRE</span>. Each weapon rolls 2d6 and must meet the target number shown. The percentage is your chance to hit. Torso twist lets you fire at enemies off to the side. All fire is resolved together at the end of the phase, so a mech destroyed this phase still shoots back.</p>
      <p>Hits strike a random location depending on which side you hit from. <b>Rear armor is thin</b>, so flank! Damage goes to armor, then internal structure, and may cause <b>critical hits</b>: destroyed weapons, ammo explosions, engine damage, wrecked actuators.</p>
      <h3>3 · Physical attacks</h3>
      <p>Mechs next to an enemy may punch (arms that did not fire) or kick (both legs). A kick hits hard, but a miss may put you on the ground.</p>
      <h3>4 · Heat</h3>
      <p>Weapons and movement build heat, and heat sinks remove it each turn. Running hot slows you (5+), spoils your aim (8+), risks <b>shutdown</b> (14+) and can <b>cook off your ammo</b> (19+). Standing in water cools you down.</p>
      <h3>Falling & pilots</h3>
      <p>Taking 20+ damage in a phase, losing a leg, gyro or actuator hits and kicks all force a piloting roll. Fail it and you fall, taking damage. Head hits and falls wound your pilot. Six wounds kills them.</p>
      <h3>Camera</h3>
      <p>Drag to pan, pinch to zoom, two-finger twist to rotate. With a mouse: drag to pan, right-drag to rotate, wheel to zoom. Tap any mech to inspect it.</p>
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
function pickForce(targetTons, count, seed) {
  let best = null, bestErr = Infinity;
  let s = seed;
  const rnd = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
  for (let i = 0; i < 400; i++) {
    const f = Array.from({ length: count }, () => MECH_ORDER[Math.floor(rnd() * MECH_ORDER.length)]);
    const t = f.reduce((a, id) => a + MECHS[id].tons, 0);
    const err = Math.abs(t - targetTons) + rnd() * 6;
    if (err < bestErr) { bestErr = err; best = f; }
  }
  return best.sort((a, b) => MECHS[b].tons - MECHS[a].tons);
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
export function loadCampaign() { try { return JSON.parse(localStorage.getItem(CAMP_KEY) || 'null'); } catch { return null; } }
function saveCampaign(c) { localStorage.setItem(CAMP_KEY, JSON.stringify(c)); }
function newCampaign(fid) {
  const F = FACTIONS[fid];
  return { faction: fid, mission: 0, attempts: 0, hangar: F.start.map((c) => ({ chassis: c })), pilots: F.pilots.map((p) => ({ ...p, xp: 0, kills: 0 })), deploy: [0, 1, 2, 3] };
}
function rookie(fid, n) {
  const names = fid === 'cinder' ? ['Ashborn Pike', 'Ashborn Wren', 'Ashborn Cole', 'Ashborn Mara'] : ['Squire Jory', 'Squire Elin', 'Squire Brice', 'Squire Talia'];
  return { name: names[n % names.length], gunnery: 5, piloting: 6, xp: 0, kills: 0 };
}
export { walkMP };
