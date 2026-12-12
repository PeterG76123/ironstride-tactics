// Battle controller: owns the game state, routes taps/buttons into engine actions,
// runs the AI, and plays engine events back as animation + sound.
import { losProfileHTML } from './ui/losprofile.js';
import * as THREE from 'three';
import { createBattle, act, prompt, enemiesOf, PHASES, pullOut, endSim } from './engine/game.js';
import { playKillCam } from './render/killcam.js';
import { aiDecide } from './engine/ai.js';
import { reachable, jumpTargets, pathOf, weaponPreview, physicalOptions, tmmFor, getHex, MODE_MOD, terrainCooling, arcOf, unitAt, blockerAt } from './engine/rules.js';
import { key, distance, neighbor, dirToward, DIRS, DIR_NAMES, wrapDir } from './engine/hex.js';
import { walkMP, runMP, jumpMP, isOperational, dissipation, LOC_NAMES, shutdownNeed, healthFrac, heatEffects, heatMovePenalty, legsLost, slotHit, standBlock } from './engine/unit.js';
import { prob2d6 } from './engine/rng.js';
import { WEAPONS } from './data/weapons.js';
import { MECHS, weightClass } from './data/mechs.js';
import { TERRAIN } from './data/terrain.js';
import { hexWorld } from './render/board.js';
import { play, playMusic, MUSIC, BATTLE_MUSIC, radio } from './audio.js';
import { settings, saveSettings } from './settings.js';
import { esc } from './ui/hud.js';
import { BattleCoach } from './coach.js';
import { locName } from './ui/dolls.js';
import { bootById, BOOT } from './data/bootcamp.js';
import { shotReport, fireSummary } from './engine/targeting.js';
import { saveMp } from './ui/mp.js';
import { objectiveStatus, busyReason } from './engine/objectives.js';

// Cheap checksum of the game state, used to detect multiplayer desyncs
function stateHash(st) {
  const s = JSON.stringify(st.units) + '|' + st.rng + '|' + st.turn + '|' + st.phase + '|' + st.orderIdx;
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return h;
}

const SAVE_KEY = 'ironstride-tactics-battle';
const C = { walk: 0x2ef6ff, run: 0xffb42e, jump: 0xff3df2, target: 0xff3b5c, self: 0xffffff };
// PACE stretches every combat beat so players can follow what happens
const PACE = 1.5;
const wait = (ms) => new Promise((r) => setTimeout(r, (ms * PACE) / settings.animSpeed));

export { heatEffects };

// heat a shot actually adds (lock-on launchers that miss don't fire, so no heat)
const shotHeat = (e) => { const d = WEAPONS[e.wid]; return d.streak && !e.hit ? 0 : d.heat; };

export class Battle {
  constructor(app) {
    this.app = app; // { view, board, units, fx, hud, screens }
    this.state = null;
    this.busy = false;
    this.ui = null;
    const hud = app.hud;
    hud.on('menu', () => app.screens.pause());
    hud.on('log', () => hud.toggleLog());
    hud.on('pick', (id) => this.tapUnit(+id));
    hud.on('mode', (m) => this.setMode(m));
    hud.on('confirm', () => this.confirm());
    hud.on('still', () => this.doAction({ type: 'move', unit: this.ui.unit, mode: 'still' }));
    hud.on('stand', () => this.doAction({ type: 'stand', unit: this.ui.unit }));
    hud.on('standwhy', () => { const sb = standBlock(this.state.units[this.ui.unit]); if (sb) this.explain(`Can't stand up: ${sb.short}`, [sb.text]); });
    hud.on('weapon', (i) => this.toggleWeapon(+i));
    hud.on('twist', (d) => this.setTwist(+d));
    hud.on('fire', () => this.fire());
    hud.on('hold', () => this.doAction({ type: 'attack', unit: this.ui.unit, target: null, weapons: [], twist: 0 }));
    hud.on('phys', (k) => this.togglePhys(k));
    hud.on('physgo', () => this.physGo());
    hud.on('physskip', () => this.doAction({ type: 'physical', unit: this.ui.unit, target: null, kinds: [] }));
    hud.on('next', () => this.cycleUnit());
    hud.on('all', () => this.selectAllWeapons());
    hud.on('center', () => this.centerOnSelected());
    hud.on('auto', () => this.autoAct());
    hud.on('heatinfo', () => app.screens.heatGuide());
    hud.on('initinfo', () => this.initInfo());
    hud.on('objinfo', () => this.objInfo());
    hud.on('terrlabels', () => {
      settings.terrainLabels = !settings.terrainLabels; saveSettings();
      this.app.board.setTerrainLabels(settings.terrainLabels);
      this.syncTerrBtn();
    });
    hud.on('terrkey', () => app.screens.overlay('Terrain key', terrainKeyHTML(this.state?.map)));
    hud.on('face', (d) => this.rotateFacing(+d));
    hud.on('faceenemy', () => this.faceEnemy());
    hud.on('turninplace', () => { const u = this.state.units[this.ui.unit]; if (this.isReachable({ q: u.q, r: u.r })) this.chooseDest(u.q, u.r); else this.explain('Can\'t turn', ['No MP left to turn.']); });
    hud.on('target', (id) => {
      if (!this.ui || this.ui.phase !== 'weapons') return;
      const u = this.state.units[this.ui.unit], e = this.state.units[+id];
      const r = shotReport(this.state, u, e);
      if (r.ok) this.setTarget(+id, r.twist);
      else if (r.short === 'no line of sight' && this.ui.target === null) { play('select'); this.ui.losView = +id; this.renderWeapons(); } // show why
      else { play('error'); this.app.hud.report(`✖ ${esc(e.name.toUpperCase())}: NO SHOT`, [esc(r.reason[0].toUpperCase() + r.reason.slice(1)) + '.'], 'en', 3200); }
    });
    hud.on('winfo', (i) => this.weaponInfo(+i));
    hud.on('details', (id) => { const u = this.state?.units[+id]; if (u) app.screens.mechInfo(u.chassis, u); });
    app.view.rig.onTap = (x, y) => this.onTap(x, y);
    this.unhookTags = null;
  }

  // ---------------------------------------------------------------- lifecycle
  start(cfg, onEnd, opts) {
    const { state, events } = createBattle(cfg);
    this.begin(state, events, onEnd, opts);
  }
  get training() { return this.state?.meta?.mode === 'training'; }
  get flip() { return this.playerSide === 1 ? -1 : 1; }
  resume(state, onEnd, opts) { this.begin(state, [], onEnd, opts); }
  // opts: { net, side } for local multiplayer
  begin(state, events, onEnd, opts = {}) {
    this.state = state;
    this.onEnd = onEnd;
    this.playerSide = opts.side ?? 0;
    this.net = opts.net || null;
    this.netSeq = state.netSeq || 0;
    // a human playing a recon mission alone gets to choose whether to fight on after the last beacon
    if (state.objective?.type === 'recon' && !this.net && !state.sides[0].ai && !state.meta?.lesson) state.objective.offerContinue = true;
    this.hashes = new Map();
    this.remoteQueue = Promise.resolve();
    this.playing = false;
    const { board, units, view, hud } = this.app;
    board.build(state.map);
    board.setGridVisible(settings.showGrid);
    board.setTerrainLabels(!!settings.terrainLabels);
    this.syncTerrBtn();
    units.build(state, state.sides.map((s) => s.colors || null));
    units.speed = settings.animSpeed;
    this.app.fx.speed = settings.animSpeed;
    const mine = state.units.filter((u) => u.side === this.playerSide && !u.destroyed);
    const c = mine.length ? hexWorld(state.map, mine[0].q, mine[0].r) : board.center;
    view.rig.auto = null;
    // the north-side player views the board from the north
    const yaw = this.playerSide === 1 ? Math.PI : 0;
    view.rig.yaw = view.rig.yawGoal = yaw;
    view.rig.jump(c.x, c.z + (this.playerSide === 1 ? 3 : -3));
    view.rig.distGoal = window.innerWidth < window.innerHeight ? 15 : 20; view.rig.pitchGoal = 0.95;
    hud.show(true);
    hud.fillLog(state.log);
    hud.setObjective(state.meta?.lesson || state.meta?.mode === 'training' ? null : objectiveStatus(state, this.playerSide));
    this.app.objmarks?.update(state, this.playerSide);
    this.unhookTags?.();
    hud.coolOf = (u) => (this.state ? dissipation(u) + terrainCooling(this.state, u) : 0);
    // weapons that are declared but haven't fired yet don't heat the bar until the shooting starts
    hud.declaredHeat = (u) => (this.state?.phase === 'weapons' ? this.state.attacks.filter((a) => a.a === u.id).reduce((n, a) => n + a.shots.reduce((m, s2) => m + WEAPONS[u.weapons[s2.i].id].heat, 0), 0) : 0);
    this.unhookTags = view.onUpdate(() => { if (this.state) hud.updateTags(this.state, view, units, this.playerSide); });
    playMusic(BATTLE_MUSIC[state.seed % BATTLE_MUSIC.length]);
    this.ui = null;
    this.running = true;
    this.tutorial?.destroy();
    const M = state.meta || {};
    const boot = M.boot && bootById(M.boot);
    this.tutorial = boot?.battle?.steps?.length ? new BattleCoach(this.app, this, { id: boot.id, label: `Boot Camp ${BOOT.indexOf(boot) + 1}`, steps: boot.battle.steps }, M.coachStep || 0) : null;
    if (this.tutorial) setTimeout(() => radio('training', 2), 600);
    hud.el.classList.remove('training');
    this.playEvents(events).then(() => this.next());
  }
  stop() {
    this.running = false;
    this.unhookTags?.();
    this.tutorial?.destroy();
    this.tutorial = null;
    this.app.hud.show(false);
    this.app.board.clearPath(); this.app.board.clearMarks?.(); this.app.board.setHighlights([]);
    this.app.objmarks?.clear();
  }
  save() {
    if (!this.state || !this.running) return;
    if (this.net) { if (this.state.phase !== 'over') { this.state.netSeq = this.netSeq; saveMp(this.state); } return; }
    if (this.state.meta?.lesson || this.state.meta?.mode === 'sim') return; // lessons and simulator runs are never "Continue battle"
    if (this.state.phase === 'over') { localStorage.removeItem(SAVE_KEY); return; }
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(this.state)); } catch { /* quota */ }
  }
  static loadSave() { try { const s = localStorage.getItem(SAVE_KEY); return s ? JSON.parse(s) : null; } catch { return null; } }
  static clearSave() { localStorage.removeItem(SAVE_KEY); }

  // ---------------------------------------------------------------- main loop
  async next() {
    if (!this.running) return;
    // a tutorial card is up: wait until the player has read it
    while (this.tutorial?.hold) { await this.tutorial.hold; if (!this.running) return; }
    // pulled out of a won recon while events were still playing
    if (this.pendingOut) { const ev = this.pendingOut; this.pendingOut = null; await this.playEvents(ev); if (!this.running) return; }
    const st = this.state;
    this.save();
    const p = prompt(st);
    this.refreshTop(p);
    if (!p) {
      if (st.phase === 'over') this.finish();
      return;
    }
    if (this.net && p.side !== this.playerSide) {
      // opponent's turn on the other phone: wait for their action over the link
      this.setUI(null);
      this.app.units.setSelected(null);
      this.app.board.setHighlights([]);
      this.app.hud.setBottom(`<div class="hint panel" style="padding:10px">📡 ${esc(st.sides[p.side].name)} is ${p.phase === 'movement' ? 'moving' : p.phase === 'weapons' ? 'targeting' : 'deciding'}…</div>`);
      return;
    }
    if (st.sides[p.side].ai) {
      this.setUI(null);
      this.app.hud.hideBottom();
      await wait(settings.aiSpeed > 1 ? 120 : 380);
      if (!this.running) return;
      const a = aiDecide(st);
      if (!a) { console.warn('AI had no action', p); return; }
      const res = act(st, a);
      if (!res.ok) { console.warn('AI action rejected', res.error, a); return; }
      await this.playEvents(res.events);
      this.tutorial?.check({ trigger: 'played', action: a, ai: true, state: st, events: res.events });
      return this.next();
    }
    // player's turn
    if (p.phase === 'weapons' && this.briefedTurn !== st.turn) { this.briefedTurn = st.turn; this.targetingBriefing(); }
    const keep = this.ui && p.units.includes(this.ui.unit) && this.ui.phase === p.phase;
    const uid = keep ? this.ui.unit : this.pickDefault(p);
    this.select(uid, p);
    this.tutorial?.check({ trigger: 'prompt', p, state: st });
  }
  // At the start of your weapon phase: which of your mechs can shoot, and why not
  targetingBriefing() {
    const st = this.state;
    const mine = st.units.filter((u) => u.side === this.playerSide && !u.destroyed && !u.exited);
    // the roster already notes 🎯/✖ per mech; the card is kept for Options > Combat summaries
    if (!mine.length || !settings.combatReports) return;
    const lines = mine.map((u) => {
      const f = fireSummary(st, u, enemiesOf(st, u));
      return `${f.ok ? '<span class="good">✓</span>' : '<span class="bad">✖</span>'} <b>${esc(u.name.toUpperCase())}</b>: ${esc(f.text)}`;
    });
    this.app.hud.report('🎯 TARGETING', lines, 'pl', 6500);
  }
  pickDefault(p) {
    // closest-to-enemy first in weapons, slowest first in movement
    const units = p.units.map((id) => this.state.units[id]);
    if (p.phase === 'movement') units.sort((a, b) => walkMP(a) - walkMP(b));
    return units[0].id;
  }
  refreshTop(p) {
    const st = this.state;
    const side = p ? p.side : 0;
    const mine = side === this.playerSide;
    this.app.hud.setTop(st.turn, st.phase === 'over' ? 'end' : st.phase, p ? (mine ? 'Your move' : st.sides[side].name) : '', mine);
    this.app.hud.setInit(st.phase === 'over' ? null : st.initiative, this.playerSide);
    const quiet = st.meta?.lesson || this.training;
    this.app.hud.setObjective(st.phase === 'over' || quiet ? null : objectiveStatus(st, this.playerSide));
    this.app.objmarks?.update(st, this.playerSide);
    const actable = new Set(p && mine ? p.units : []);
    let notes = null;
    if (st.phase === 'weapons') {
      notes = {};
      for (const u of st.units) if (u.side === this.playerSide && !u.destroyed && !u.exited) {
        const f = u.turn.attacked && !actable.has(u.id) && u.turn.fired.length ? { ok: true, text: 'fired' } : fireSummary(st, u, enemiesOf(st, u));
        notes[u.id] = f.ok ? { ok: true, text: f.text === 'fired' ? 'fired' : `${f.targets} target${f.targets > 1 ? 's' : ''}` } : { ok: false, text: f.short || 'no shot' };
      }
    }
    this.app.hud.roster(st, this.playerSide, this.ui?.unit, actable, notes);
  }
  async doAction(a) {
    if (this.busy || this.playing) return;
    this.busy = true;
    const res = act(this.state, a);
    if (!res.ok) { play('error'); this.app.hud.banner(res.error, 'en', 1200); this.busy = false; return; }
    play('confirm');
    if (this.net) { this.net.send({ t: 'act', seq: this.netSeq, a }); this.netSeq++; }
    this.ack(a);
    this.tutorial?.check({ trigger: 'action', action: a, state: this.state, events: res.events });
    this.setUI(null);
    this.app.board.clearPath(); this.app.board.clearMarks(); this.app.board.setHighlights([]); this.app.board.clearArc();
    await this.playEvents(res.events);
    this.busy = false;
    this.tutorial?.check({ trigger: 'played', action: a, state: this.state, events: res.events });
    if (this.net) this.sendHash();
    this.next();
  }

  // ---------------------------------------------------------------- local multiplayer
  onNet(m) {
    if (!this.net || !this.running) return;
    if (m.t === 'act') this.remoteQueue = this.remoteQueue.then(() => this.applyRemote(m));
    else if (m.t === 'hash') this.checkHash(m.seq, m.h, true);
    else if (m.t === 'needstate' && this.playerSide === 0) this.net.send({ t: 'state', state: { ...this.state, netSeq: this.netSeq } });
    else if (m.t === 'state' && this.playerSide === 1) this.remoteQueue = this.remoteQueue.then(() => this.resync(m.state));
  }
  async applyRemote(m) {
    while (this.busy || this.playing) await new Promise((r) => setTimeout(r, 50));
    if (!this.running) return;
    if (m.seq !== this.netSeq) { this.requestResync(); return; }
    const res = act(this.state, m.a);
    if (!res.ok) { console.warn('remote action rejected', res.error); this.requestResync(); return; }
    this.netSeq++;
    await this.playEvents(res.events);
    this.sendHash();
    this.next();
  }
  sendHash() {
    const h = stateHash(this.state);
    this.checkHash(this.netSeq, h, false);
    this.net?.send({ t: 'hash', seq: this.netSeq, h });
  }
  checkHash(seq, h, remote) {
    const e = this.hashes.get(seq) || {};
    e[remote ? 'r' : 'l'] = h;
    this.hashes.set(seq, e);
    if (e.l !== undefined && e.r !== undefined && e.l !== e.r) { console.warn('desync at', seq); this.requestResync(); }
    if (this.hashes.size > 50) this.hashes.delete(this.hashes.keys().next().value);
  }
  requestResync() {
    if (this.playerSide === 0) this.net.send({ t: 'state', state: { ...this.state, netSeq: this.netSeq } });
    else this.net.send({ t: 'needstate' });
  }
  async resync(state) {
    while (this.busy || this.playing) await new Promise((r) => setTimeout(r, 50));
    this.state = state;
    this.netSeq = state.netSeq || 0;
    this.hashes.clear();
    this.app.units.build(state, state.sides.map((s) => s.colors || null));
    this.app.hud.fillLog(state.log);
    this.app.hud.banner('RESYNCED', 'pl', 900);
    this.ui = null;
    this.next();
  }
  netLost(msg = 'The link to your opponent dropped.') {
    if (!this.net || !this.running) return;
    this.save();
    this.stop();
    this.net = null;
    this.app.screens.set(`<div class="screen"><div class="sheet panel"><h2 class="neon-m">Connection lost</h2>
      <p class="brief">${esc(msg)}</p><p class="brief">The battle is saved. Pair again, and the <b>host</b> can tap <b>Resume saved battle</b> in the lobby.</p>
      <div class="actions"><button class="btn" data-go="menu">Main Menu</button><button class="btn primary" data-go="mp">Pair again</button></div></div></div>`,
    { menu: () => this.app.screens.title(), mp: () => this.app.mp.menu() });
  }
  // Radio acknowledgement for the player's own orders
  ack(a) {
    if (this.state.units[a.unit]?.side !== this.playerSide) return;
    if (a.type === 'move') radio({ walk: 'move', run: 'run', jump: 'jump', still: 'hold' }[a.mode] || 'move');
    else if (a.type === 'stand') radio('stand');
    else if (a.type === 'attack') {
      if (a.target === null || !a.weapons?.length) radio('holdfire');
      else radio(a.weapons.length >= 4 ? 'alpha' : 'fire');
    } else if (a.type === 'physical' && a.kinds?.length) radio('melee');
  }
  autoAct() {
    const a = aiDecide(this.state);
    if (a) this.doAction(a);
  }
  // Every beacon is scanned: the contract is won. Pull out now, or stay to finish the enemy off.
  reconChoice() {
    const hud = this.app.hud;
    play('phase');
    radio('victory', 2);
    hud.banner('BEACONS SCANNED', 'pl', 1800);
    const left = this.state.units.filter((u) => u.side !== this.playerSide && !u.destroyed && !u.exited).length;
    return new Promise((done) => {
      this.app.screens.set(`<div class="modal"><div class="panel">
        <h2 class="neon">Recon complete</h2>
        <p class="brief">Every beacon is scanned and the contract is won: your pay is safe. ${left} hostile mech${left === 1 ? ' is' : 's are'} still out there.</p>
        <p class="hint" style="text-align:left">Stay and fight for kills and salvage. You can pull out at any time from the ☰ menu, and the contract stays won even if it goes badly.</p>
        <div class="actions"><button class="btn" data-go="out">Pull out now</button><button class="btn primary" data-go="fight">Keep fighting ▸</button></div>
      </div></div>`, {
        out: () => { this.app.screens.clear(); this.pullOutNow(); done(); },
        fight: () => { this.app.screens.clear(); play('confirm'); playMusic(BATTLE_MUSIC[this.state.seed % BATTLE_MUSIC.length]); done(); },
      });
      this.app.screens.addGrips?.(this.app.screens.el);
    });
  }
  async endSimNow() {
    const ev = endSim(this.state);
    if (!ev.length) return;
    this.setUI(null);
    this.app.hud.hideBottom();
    if (!this.playing) { await this.playEvents(ev); this.next(); }
    else this.pendingOut = ev;
  }
  async pullOutNow() {
    const ev = pullOut(this.state);
    if (!ev.length) return;
    this.setUI(null);
    this.app.hud.hideBottom();
    if (!this.playing) { await this.playEvents(ev); this.next(); }
    else this.pendingOut = ev;
  }
  finish() {
    this.running = false;
    Battle.clearSave();
    setTimeout(() => this.onEnd?.(this.state), 900);
  }

  // ---------------------------------------------------------------- selection & UI modes
  setUI(ui) { this.ui = ui; }
  select(id, p = prompt(this.state)) {
    const st = this.state;
    const u = st.units[id];
    this.app.units.setSelected(id);
    if (!p || !p.units.includes(id) || st.sides[p.side].ai) { this.inspect(id); return; }
    play('select');
    this.ui = { unit: id, phase: p.phase, mode: null, dest: null, target: null, weapons: new Set(), twist: 0, phys: new Set() };
    if (settings.autoCamera) this.focus(u);
    if (p.phase === 'movement') {
      const m = u.prone ? null : u.turn.stood ? 'walk' : 'walk';
      this.setMode(m);
    } else if (p.phase === 'weapons') {
      const enemies = enemiesOf(st, u).map((e) => ({ e, best: this.bestShot(u, e) })).filter((x) => x.best.count > 0).sort((a, b) => b.best.ev - a.best.ev);
      if (enemies.length) this.setTarget(enemies[0].e.id, enemies[0].best.twist);
      else this.renderWeapons();
    } else if (p.phase === 'physical') {
      const t = enemiesOf(st, u).find((e) => physicalOptions(st, u, e).some((o) => o.ok));
      this.ui.target = t ? t.id : null;
      this.renderPhysical();
    }
    this.refreshTop(p);
  }
  tapUnit(id) {
    if (this.playing) return;
    this.app.hud.popUnit(id); // name and condition card above the mech
    const p = prompt(this.state);
    const u = this.state.units[id];
    if (this.ui && p && this.ui.phase === 'weapons' && u.side !== this.playerSide && !u.destroyed) return this.setTarget(id);
    if (this.ui && p && this.ui.phase === 'physical' && u.side !== this.playerSide) { this.ui.target = id; this.ui.phys.clear(); return this.renderPhysical(); }
    if (p && p.units.includes(id) && !this.state.sides[p.side].ai) { if (id !== this.ui?.unit) radio('select'); return this.select(id, p); }
    if (p && u.side === this.playerSide && !u.destroyed && !this.state.sides[p.side].ai) this.explain(`${u.name.toUpperCase()} CAN'T ACT`, [this.whyIdle(u, p.phase)]);
    this.inspect(id);
  }
  // Full info sheet for one of the selected mech's weapons, with its status against the current target
  weaponInfo(i) {
    const st = this.state, u = st.units[this.ui?.unit];
    if (!u || !u.weapons[i]) return;
    play('ui');
    const t = this.ui.target != null ? st.units[this.ui.target] : null;
    const ctx = { u, i, sinks: dissipation(u) + terrainCooling(st, u) };
    if (t && this.ui.phase === 'weapons') {
      const pv = this.ui.preview || weaponPreview(st, u, t, this.ui.twist);
      const w = u.weapons[i];
      Object.assign(ctx, { r: pv.results[i], target: t, dist: pv.dist, arc: arcOf(wrapDir(u.facing + (w.loc === 'LL' || w.loc === 'RL' ? 0 : this.ui.twist || 0)), u, t) });
    }
    this.app.screens.weaponInfo(u.weapons[i].id, ctx);
  }
  initInfo() {
    const ini = this.state?.initiative;
    if (!ini) return;
    play('ui');
    const me = this.playerSide, mine = ini.winner === me;
    const roll = `You rolled ${ini.rolls[me].total}${ini.rolls[me].bonus ? ' (incl. +1 Tactician)' : ''}, they rolled ${ini.rolls[1 - me].total}${ini.rolls[1 - me].bonus ? ' (incl. +1 Tactician)' : ''}.`;
    this.app.hud.report(mine ? '⚡ You have the initiative' : 'The enemy has the initiative', mine
      ? [roll, 'They move first and you move <b>after</b>, so you see where they end up before you commit: a good round to flank, close in or line up a rear shot.', 'Shots in the weapon phase all land at the same time, whoever has initiative.']
      : [roll, 'You move <b>first</b> and they react to where you stop: a round to play safe. Use cover and end facing where they can come from.', 'Shots in the weapon phase all land at the same time, whoever has initiative.'], mine ? 'pl' : 'en', 7000);
  }
  syncTerrBtn() { const b = this.app.hud.el.querySelector('[data-act="terrlabels"]'); if (b) b.classList.toggle('on', !!settings.terrainLabels); }
  objInfo() {
    if (!this.state) return;
    play('ui');
    const s = objectiveStatus(this.state, this.playerSide);
    this.app.hud.report(`${esc(s.title.toUpperCase())}`, s.lines.map((l) => esc(l)), 'pl', 7000);
  }
  explain(title, lines) { play('error'); this.app.hud.report(`✖ ${esc(title)}`, lines.map((l) => esc(l)), 'en', 4000); }
  whyIdle(u, phase) {
    const busy = busyReason(this.state, u);
    if (busy) return `It is ${busy.text}.`;
    if (u.shutdown) return 'It is shut down from heat. It may restart in the heat phase once it cools down.';
    if (!u.pilot.conscious) return 'Its pilot is unconscious. They may wake up at the end of the round.';
    if (phase === 'movement') return u.turn.moved ? 'It has already moved this round.' : 'It is not this mech\'s turn to move yet.';
    if (phase === 'weapons') return u.turn.fired.length ? 'It has already fired this round.' : `It has no shot: ${fireSummary(this.state, u, enemiesOf(this.state, u)).text.replace(/^no shot \(|\)$/g, '')}.`;
    if (phase === 'physical') return 'It is not next to an enemy it can punch or kick.';
    return 'It cannot act right now.';
  }
  // When the chosen mode can't reach a single hex, say why and what still works
  stuckReason(u) {
    const ui = this.ui, st = this.state;
    if (!ui?.mode || !ui.reach) return null;
    if (ui.mode === 'jump') return ui.reach.jump?.size ? null : `No hex to land on within ${jumpMP(u)} hexes (too high, occupied or off the map).`;
    if ([...ui.reach.dests.values()].some((ns) => ns[0].q !== u.q || ns[0].r !== u.r)) return null;
    const have = ui.reach.mp;
    let need = Infinity;
    for (const n of reachable(st, u, ui.mode, 40).states.values()) if (n.q !== u.q || n.r !== u.r) need = Math.min(need, n.cost);
    const ok = (m) => m !== ui.mode && [...reachable(st, u, m).dests.values()].some((ns) => ns[0].q !== u.q || ns[0].r !== u.r);
    const alts = [];
    if (ok('walk')) alts.push('WALK'); if (ok('run')) alts.push('RUN');
    if (jumpMP(u) && !u.turn.stood && jumpTargets(st, u).size) alts.push('JUMP');
    const turn = ui.mode === 'walk' && have >= 1 ? ' You can still turn on the spot: tap your own hex.' : '';
    const cost = isFinite(need) ? `the cheapest step costs ${need} MP (rough ground and woods cost 2–3, each level up or down +1, turning +1 per hexside${ui.mode === 'run' ? ', and running only goes forward' : ''}) and you have ${have}` : 'cliffs or enemy mechs block every way out';
    return `Nowhere to ${ui.mode} to: ${cost}.${turn} ${alts.length ? `Try ${alts.join(' or ')}, or` : 'You can'} choose Don't move.`;
  }
  // Why a mech has no (or reduced) movement
  moveLimits(u) {
    const out = [];
    if (u.shutdown) out.push('shut down');
    if (legsLost(u) === 2) out.push('both legs destroyed');
    else if (legsLost(u) === 1) out.push('a leg is destroyed (1 MP max)');
    if (u.gyroHits >= 2) out.push('gyro destroyed');
    for (const l of ['LL', 'RL']) if (slotHit(u, l, 'hip')) out.push('hip damaged (half speed)');
    const hp = heatMovePenalty(u.heat);
    if (hp) out.push(`heat ${u.heat}: −${hp} MP`);
    return out;
  }
  // Explain why a hex can't be reached in the current mode
  unreachableReason(hx) {
    const st = this.state, u = st.units[this.ui.unit];
    const occ = st.units.find((o) => o.id !== u.id && !o.exited && o.q === hx.q && o.r === hx.r);
    if (occ) return occ.destroyed ? 'A wreck is blocking that hex.' : `${occ.name} is standing there.`;
    if (!getHex(st.map, hx.q, hx.r)) return 'That is off the map.';
    const mode = this.ui.mode;
    if (mode === 'jump') {
      const d = distance(u, hx), j = jumpMP(u);
      if (d > j) return `Too far to jump: ${d} hexes away, your jump jets reach ${j}.`;
      return 'Too high to jump onto from here.';
    }
    const far = reachable(st, u, mode, 40).states;
    let need = Infinity;
    for (const n of far.values()) if (n.q === hx.q && n.r === hx.r) need = Math.min(need, n.cost);
    if (!isFinite(need)) return mode === 'run' ? 'No forward path: running can\'t go backwards, and cliffs (3+ levels) or enemy mechs block the way.' : 'No path: cliffs (3+ levels) or enemy mechs block the way.';
    const have = this.ui.reach.mp;
    const tips = [];
    if (mode === 'walk' && need <= runMP(u) - u.turn.mpUsed) tips.push('switch to RUN');
    if (jumpMP(u) && distance(u, hx) <= jumpMP(u) && !u.turn.stood) tips.push('or JUMP');
    return `Too far: getting there costs ${need} MP (woods, rough ground, climbing and turning all cost extra), you have ${have} in ${mode.toUpperCase()}.${tips.length ? ' Try: ' + tips.join(' ') + '.' : ''}`;
  }
  focusHex(q, r) {
    const w = hexWorld(this.state.map, q, r);
    const portrait = window.innerWidth < window.innerHeight;
    const flip = this.playerSide === 1 ? -1 : 1;
    this.app.view.rig.focus(w.x, w.z + (portrait ? 2.6 : 0.8) * flip);
  }
  cycleUnit() {
    const p = prompt(this.state);
    if (!p || !this.ui || p.locked) return;
    const i = p.units.indexOf(this.ui.unit);
    radio('select');
    this.select(p.units[(i + 1) % p.units.length], p);
  }
  inspect(id) {
    const u = this.state.units[id];
    const back = this.ui ? `<button class="btn small" data-act="pick" data-arg="${this.ui.unit}">Back</button>` : '';
    const w = `<div class="wlist">${u.weapons.map((w) => `<div class="wrow ${w.hit ? 'off' : ''}"><span class="ck"></span><span>${esc(WEAPONS[w.id].short)} <span class="loc">${w.loc}</span></span><span class="loc">${WEAPONS[w.id].dmg}${WEAPONS[w.id].count ? '×' + WEAPONS[w.id].count : ''}</span><span class="loc">${WEAPONS[w.id].s}/${WEAPONS[w.id].m}/${WEAPONS[w.id].l}</span><span class="pct">${w.hit ? 'X' : ''}</span></div>`).join('')}</div>`;
    this.app.hud.setBottom(this.app.hud.unitCard(u, w + `<div class="actbar" style="margin-top:6px">${back}<button class="btn small" data-act="center">Center</button></div>`));
    this.focus(u);
  }
  focus(u) {
    const w = hexWorld(this.state.map, u.q, u.r);
    const portrait = window.innerWidth < window.innerHeight;
    // in training, frame the ground ahead (north) of the unit so the coach panel doesn't hide it
    const lead = this.tutorial ? (portrait ? -1.2 : 0) : 0;
    const side = this.tutorial && !portrait && window.innerWidth > 900 ? -3.5 : 0;
    const flip = this.playerSide === 1 ? -1 : 1; // camera looks south for the north player
    this.app.view.rig.focus(w.x + side * flip, w.z + ((portrait ? 2.2 : 0.5) + lead) * flip);
  }
  centerOnSelected() { if (this.ui) this.focus(this.state.units[this.ui.unit]); }

  // ---------------------------------------------------------------- movement
  setMode(mode) {
    if (!this.ui) return;
    const u = this.state.units[this.ui.unit];
    this.ui.mode = mode;
    this.ui.dest = null;
    play('toggle');
    if (mode === 'jump') this.ui.reach = { jump: jumpTargets(this.state, u) };
    else if (mode) this.ui.reach = reachable(this.state, u, mode);
    else this.ui.reach = null;
    this.drawMoveHighlights();
    this.app.board.showArc(u.q, u.r, u.facing);
    this.renderMove();
  }
  drawMoveHighlights() {
    const b = this.app.board;
    const u = this.state.units[this.ui.unit];
    const list = [{ q: u.q, r: u.r, color: 0x6d7cff }];
    if (this.ui.mode === 'jump') for (const t of this.ui.reach.jump.values()) list.push({ q: t.q, r: t.r, color: C.jump });
    else if (this.ui.reach) for (const [k, nodes] of this.ui.reach.dests) { const n = nodes[0]; if (n.q === u.q && n.r === u.r) continue; list.push({ q: n.q, r: n.r, color: C[this.ui.mode] }); void k; }
    if (this.ui.dest) list.push({ q: this.ui.dest.q, r: this.ui.dest.r, color: 0xc8fbff });
    b.setHighlights(list);
  }
  destFacings(q, r) {
    if (this.ui.mode === 'jump') return [0, 1, 2, 3, 4, 5];
    const nodes = this.ui.reach.dests.get(key(q, r)) || [];
    return [...new Set(nodes.map((n) => n.f))];
  }
  chooseDest(q, r) {
    const u = this.state.units[this.ui.unit];
    const fs = this.destFacings(q, r);
    if (!fs.length) return false;
    // default facing: toward nearest enemy if possible, else cheapest
    const en = enemiesOf(this.state, u).sort((a, b) => distance({ q, r }, a) - distance({ q, r }, b))[0];
    let f = fs[0];
    if (en) {
      const want = dirToward({ q, r }, en);
      f = fs.slice().sort((a, b) => dirDelta(a, want) - dirDelta(b, want))[0];
    } else if (this.ui.mode !== 'jump') {
      const nodes = this.ui.reach.dests.get(key(q, r));
      f = nodes.slice().sort((a, b) => a.cost - b.cost)[0].f;
    }
    this.ui.dest = { q, r, f };
    play('select');
    this.focusHex(q, r);
    this.showDest();
    return true;
  }
  showDest() {
    const d = this.ui.dest;
    const u = this.state.units[this.ui.unit];
    let path;
    if (this.ui.mode === 'jump') path = [{ q: u.q, r: u.r, f: u.facing }, { q: d.q, r: d.r, f: d.f }];
    else path = pathOf(this.ui.reach.states.get(`${d.q},${d.r},${d.f}`));
    this.app.board.showPath(path, C[this.ui.mode], this.destFacings(d.q, d.r), d.f);
    this.app.board.showArc(d.q, d.r, d.f);
    this.drawMoveHighlights();
    this.renderMove();
  }
  // Facing controls: cycle through the facings you can afford at the destination
  rotateFacing(dir) {
    const d = this.ui?.dest;
    if (!d) return;
    const fs = this.destFacings(d.q, d.r);
    for (let k = 1; k <= 6; k++) {
      const f = wrapDir(d.f + dir * k);
      if (fs.includes(f)) { d.f = f; play('servo'); this.showDest(); return; }
    }
    this.explain('Can\'t turn further', ['Not enough MP left to turn any more at this spot. Turning costs 1 MP per hexside.']);
  }
  faceEnemy() {
    const d = this.ui?.dest;
    if (!d) return;
    const u = this.state.units[this.ui.unit];
    const en = enemiesOf(this.state, u).sort((a, b) => distance(d, a) - distance(d, b))[0];
    if (!en) return;
    const want = dirToward(d, en);
    const fs = this.destFacings(d.q, d.r);
    d.f = fs.slice().sort((a, b) => dirDelta(a, want) - dirDelta(b, want))[0];
    play('servo');
    this.showDest();
    if (d.f !== want) this.explain('Can\'t fully face the enemy', [`Not enough MP left to turn all the way. Best you can do is ${DIR_NAMES[d.f]}.`]);
  }
  renderMove() {
    const st = this.state;
    const u = st.units[this.ui.unit];
    const hud = this.app.hud;
    const ws = walkMP(u), rs = runMP(u), js = jumpMP(u);
    let info = '';
    if (this.ui.dest) {
      const d = this.ui.dest;
      let hexes = 0, cost = 0;
      if (this.ui.mode === 'jump') { hexes = distance(u, d); cost = hexes; this.ui.minMove = false; }
      else { const n = this.ui.reach.states.get(`${d.q},${d.r},${d.f}`); hexes = n.hexes; cost = n.cost; this.ui.minMove = !!n.minMove; }
      const tmm = tmmFor(hexes, this.ui.mode === 'jump');
      const hx = getHex(st.map, d.q, d.r);
      const heat = this.ui.mode === 'walk' ? 1 : this.ui.mode === 'run' ? 2 : Math.max(3, hexes);
      this.app.hud.nextPlan = { id: u.id, add: heat + (TERRAIN[hx.t].enterHeat || 0) };
      const mpLeft = this.ui.mode === 'jump' ? 0 : this.ui.reach.mp - cost;
      const en = enemiesOf(st, u).sort((a, b) => distance(d, a) - distance(d, b))[0];
      const rel = en ? arcOf(d.f, d, en) : null;
      const relTxt = !en ? '' : rel === 'front' ? `<span style="color:var(--green)">${esc(en.name)} ahead ✓</span>` : rel === 'rear' ? `<span style="color:var(--red)">${esc(en.name)} BEHIND you</span>` : `<span style="color:var(--amber)">${esc(en.name)} to your ${rel}</span>`;
      info = `<div class="stats"><span><span class="k">COST</span> ${cost} MP${this.ui.mode !== 'jump' ? ` (${mpLeft} left)` : ''}</span><span><span class="k">DEFENSE</span> +${tmm}${TERRAIN[hx.t].woods ? ' +' + TERRAIN[hx.t].woods + ' woods' : ''}</span><span><span class="k">YOUR AIM</span> +${MODE_MOD[this.ui.mode]}</span><span><span class="k">HEAT</span> +${heat}${TERRAIN[hx.t].enterHeat ? ' (+magma)' : ''}</span><span class="k">${esc(TERRAIN[hx.t].name)}${hx.e ? ' · level ' + hx.e : ''}</span></div>
        <div class="facerow"><button class="btn small" data-act="face" data-arg="-1">◀ Turn</button><span class="facelbl"><b>Facing ${DIR_NAMES[d.f]}</b> ${relTxt}</span><button class="btn small" data-act="face" data-arg="1">Turn ▶</button><button class="btn small" data-act="faceenemy" ${en ? '' : 'disabled'}>Face enemy</button></div>
        <div class="hint">${this.ui.mode === 'jump' ? 'Jumping lets you land facing any direction for free.' : this.ui.minMove ? '<b>Minimum move:</b> this hex costs more MP than you have, but a mech can always take one step. It uses all your MP and you face the way you moved.' : 'Turning costs 1 MP per hexside: the green lines show your new firing arc.'}</div>`;
    } else if (u.prone) {
      const sb = standBlock(u);
      info = sb && !u.turn.stood ? `<div class="hint" style="margin-top:6px;color:var(--amber)"><b>Can't stand up: ${esc(sb.short)}.</b> ${esc(sb.text)}</div>`
        : `<div class="hint" style="margin-top:6px">Your mech is down. Stand up (2 MP and a piloting roll) or stay prone.</div>`;
    }
    else {
      const lim = this.moveLimits(u);
      const en = enemiesOf(st, u).sort((a, b) => distance(u, a) - distance(u, b))[0];
      const rel = en ? arcOf(u.facing, u, en) : null;
      info = `<div class="hint" style="margin-top:6px">Facing <b>${DIR_NAMES[u.facing]}</b>${en ? ` · ${esc(en.name)} is ${rel === 'front' ? 'ahead' : rel === 'rear' ? 'behind you' : 'to your ' + rel}` : ''}. Pick a mode, then tap a highlighted hex${this.ui.mode === 'walk' ? ', or tap your own hex to turn in place' : ''}.</div>${lim.length ? `<div class="hint" style="color:var(--amber)">Movement limited: ${esc(lim.join(', '))}.</div>` : ''}${(() => { const why = this.stuckReason(u); return why ? `<div class="hint stuck">✖ ${esc(why)}</div>` : ''; })()}`;
    }
    const modeBtn = (m, label, mp) => `<button class="btn small ${this.ui.mode === m ? 'on' : ''}" data-act="mode" data-arg="${m}" ${mp > 0 && !u.prone ? '' : 'disabled'}>${label} ${mp}</button>`;
    const p = prompt(st);
    const extra = `${info}
      <div class="actbar" style="margin-top:8px">
        ${modeBtn('walk', 'Walk', ws - u.turn.mpUsed)}${modeBtn('run', 'Run', rs - u.turn.mpUsed)}${js && !u.turn.stood ? modeBtn('jump', 'Jump', js) : ''}
      </div>
      <div class="actbar" style="margin-top:8px">
        ${u.prone && !u.turn.stood ? `<button class="btn small amber ${standBlock(u) ? 'dim' : ''}" data-act="${standBlock(u) ? 'standwhy' : 'stand'}">Stand up</button>` : ''}
        <button class="btn small" data-act="still">${u.turn.stood ? 'Stop here' : u.prone ? 'Stay down' : 'Don\'t move'}</button>
        ${p && p.units.length > 1 && !p.locked ? '<button class="btn small" data-act="next">Next ▸</button>' : ''}
        <button class="btn small primary" data-act="confirm" ${this.ui.dest ? '' : 'disabled'}>Move ✓</button>
      </div>`;
    hud.setBottom(hud.unitCard(u, extra));
  }
  confirm() {
    if (!this.ui?.dest) return;
    const d = this.ui.dest;
    this.doAction({ type: 'move', unit: this.ui.unit, mode: this.ui.mode, q: d.q, r: d.r, facing: d.f });
  }

  // ---------------------------------------------------------------- weapons
  bestShot(u, e) {
    let best = { ev: 0, count: 0, twist: 0 };
    for (const tw of [0, -1, 1]) {
      const pv = weaponPreview(this.state, u, e, tw);
      const ok = pv.results.filter((r) => r.ok);
      const ev = ok.reduce((s, r) => s + prob2d6(r.need) * WEAPONS[u.weapons[r.i].id].dmg * (WEAPONS[u.weapons[r.i].id].count || 1), 0);
      if (ev > best.ev + 0.01) best = { ev, count: ok.length, twist: tw };
    }
    return best;
  }
  setTarget(id, twist) {
    const u = this.state.units[this.ui.unit];
    const t = this.state.units[id];
    if (!t || t.side === u.side || t.destroyed) return;
    this.ui.target = id;
    if (twist !== undefined) this.ui.twist = twist;
    else this.ui.twist = this.bestShot(u, t).twist;
    this.autoSelectWeapons();
    play('lockOn');
    this.renderWeapons();
  }
  autoSelectWeapons() {
    const u = this.state.units[this.ui.unit];
    const t = this.state.units[this.ui.target];
    const pv = weaponPreview(this.state, u, t, this.ui.twist);
    this.ui.preview = pv;
    // pick weapons with a real chance, keeping projected heat in check
    const budget = dissipation(u) + 4 - u.heat - Math.max(0, u.heatBuild);
    const ok = pv.results.filter((r) => r.ok && prob2d6(r.need) >= 0.08).sort((a, b) => prob2d6(b.need) * WEAPONS[b.id].dmg - prob2d6(a.need) * WEAPONS[a.id].dmg);
    let heat = 0;
    this.ui.weapons = new Set();
    for (const r of ok) {
      const h = WEAPONS[r.id].heat;
      if (h === 0 || heat + h <= Math.max(budget, 0) || this.ui.weapons.size === 0) { this.ui.weapons.add(r.i); heat += h; }
    }
  }
  setTwist(d) {
    if (!this.ui) return;
    this.ui.twist = Math.max(-1, Math.min(1, this.ui.twist + d));
    play('servo');
    if (this.ui.target !== null) {
      this.ui.preview = weaponPreview(this.state, this.state.units[this.ui.unit], this.state.units[this.ui.target], this.ui.twist);
      for (const i of [...this.ui.weapons]) if (!this.ui.preview.results[i].ok) this.ui.weapons.delete(i);
    }
    this.renderWeapons();
  }
  toggleWeapon(i) {
    if (!this.ui?.preview) return;
    const r = this.ui.preview.results[i];
    if (!r?.ok) return;
    if (this.ui.weapons.has(i)) this.ui.weapons.delete(i); else this.ui.weapons.add(i);
    play('tick');
    this.renderWeapons();
  }
  selectAllWeapons() {
    if (!this.ui?.preview) return;
    const all = this.ui.preview.results.filter((r) => r.ok).map((r) => r.i);
    const allOn = all.every((i) => this.ui.weapons.has(i));
    this.ui.weapons = new Set(allOn ? [] : all);
    this.renderWeapons();
  }
  renderWeapons() {
    const st = this.state;
    const u = st.units[this.ui.unit];
    const t = this.ui.target !== null ? st.units[this.ui.target] : null;
    const b = this.app.board;
    b.clearMarks(); b.clearPath();
    const hl = [{ q: u.q, r: u.r, color: C.self }];
    for (const e of enemiesOf(st, u)) {
      const best = this.bestShot(u, e);
      hl.push({ q: e.q, r: e.r, color: best.count ? C.target : 0x444455 });
    }
    b.setHighlights(hl);
    // every enemy, with how many weapons can reach it or why not
    const reps = enemiesOf(st, u).map((e) => ({ e, ...shotReport(st, u, e) })).sort((a, b) => (b.ok - a.ok) || a.dist - b.dist);
    const chips = `<div class="tchips">${reps.map((r) => `<button class="tchip ${r.ok ? 'ok' : 'no'} ${t && r.e.id === t.id ? 'sel' : ''}" data-act="target" data-arg="${r.e.id}"><b>${esc(r.e.name.toUpperCase())}</b> <span>${r.dist}h · ${esc(r.short)}</span></button>`).join('')}</div>`;
    let extra;
    if (t) {
      const pv = this.ui.preview || weaponPreview(st, u, t, this.ui.twist);
      this.ui.preview = pv;
      // can't see it: show why (the sight line runs into the ground that's in the way)
      if (!pv.los.ok) { const { blockers } = b.showSightLine(st, u, t, { highlight: false }); b.setHighlights([...hl, ...blockers.map((h) => ({ q: h.q, r: h.r, color: 0xff3b5c }))]); }
      else b.showTargetLine(u, t, C.target);
      b.markHex(t.q, t.r, 0xff3b5c, 1.2);
      let heat = 0, ev = 0;
      for (const i of this.ui.weapons) { const d = WEAPONS[u.weapons[i].id]; heat += d.heat; ev += prob2d6(pv.results[i].need) * d.dmg * (d.count ? d.count * 0.62 : 1); }
      const sinks = dissipation(u), tcool = terrainCooling(st, u);
      const cool = Math.max(0, sinks + tcool);
      const coolTxt = `−${sinks} sinks${tcool > 0 ? `, −${tcool} cold/water` : tcool < 0 ? `, +${-tcool} hot climate` : ''}`;
      const proj = Math.max(0, u.heat + Math.max(0, u.heatBuild) + heat - cool);
      this.app.hud.nextPlan = heat ? { id: u.id, add: heat } : null;
      const eff = heatEffects(proj);
      const lvl = shutdownNeed(proj) ? 'danger' : eff.length ? 'hot' : '';
      const heatcast = `<div class="heatcast ${lvl}"><div class="hc1"><span>🔥 Heat after this round: <b>${proj}</b>/30 <span class="k">(${u.heat} now, +${heat} weapons, +${Math.max(0, u.heatBuild)} moving, ${coolTxt})</span></span><button class="btn small q" data-act="heatinfo">?</button></div>
        <div>${eff.length ? `Next round: <span style="color:${lvl === 'danger' ? 'var(--red)' : 'var(--amber)'}">${eff.join(' · ')}</span>` : '<span style="color:var(--green)">No heat penalties ✓</span>'}</div></div>`;
      extra = `${chips}<div class="row between" style="margin-top:6px"><span class="label">Target</span><b class="neon-m">${esc(t.name.toUpperCase())}</b><span class="mono">range ${pv.dist}</span>${!pv.los.ok ? '<span style="color:var(--red)">NO LOS</span>' : ''}</div>
        ${!pv.los.ok ? losProfileHTML(st, u, t) : ''}
        ${this.app.hud.weaponList(u, pv, this.ui.weapons)}
        <div class="stats"><span><span class="k">EXPECTED DAMAGE</span> ${ev.toFixed(1)}</span></div>
        ${heatcast}
        ${this.twistButtons()}
        <div class="actbar" style="margin-top:8px">
          <button class="btn small" data-act="hold">Don't fire</button>
          <button class="btn small" data-act="all">All</button>
          ${this.navButtons()}
          <button class="btn small danger" data-act="fire" ${this.ui.weapons.size ? '' : 'disabled'}>Fire ✦</button>
        </div>`;
    } else {
      const why = reps.find((r) => !r.ok);
      // an enemy you can't see: the one tapped, or the nearest when nothing can be shot
      const blocked = reps.filter((r) => !r.ok && r.short === 'no line of sight');
      const show = blocked.find((r) => r.e.id === this.ui.losView) || (reps.some((r) => r.ok) ? null : blocked[0]);
      let prof = '';
      if (show) {
        const { blockers } = b.showSightLine(st, u, show.e, { highlight: false });
        b.setHighlights([...hl, ...blockers.map((h) => ({ q: h.q, r: h.r, color: 0xff3b5c }))]);
        prof = `<div class="label" style="margin-top:6px">Why you can't hit the ${esc(show.e.name.toUpperCase())}</div>${losProfileHTML(st, u, show.e)}`;
      }
      extra = `${chips}<div class="hint" style="margin-top:8px">${reps.some((r) => r.ok) ? 'Tap a green target to aim at it.' : `This mech has no shot this round${why ? ` (nearest enemy: ${esc(why.reason)})` : ''}. Move somewhere with a clear view next round, try twisting the torso, or hold fire.`}</div>
        ${prof}
        ${this.twistButtons()}
        <div class="actbar" style="margin-top:8px">${this.navButtons()}<button class="btn small" data-act="hold">Don't fire</button></div>`;
    }
    this.app.hud.setBottom(this.app.hud.unitCard(u, extra));
    this.app.units.get(u.id)?.twist(this.ui.twist);
    this.app.board.showArc(u.q, u.r, wrapDir(u.facing + this.ui.twist), u.arms);
  }
  twistButtons() {
    const tw = this.ui.twist;
    return `<div class="twistrow"><span class="facelbl full">Torso: <b>${tw === 0 ? 'straight ahead' : tw < 0 ? 'twisted left' : 'twisted right'}</b> <span class="k long">· green lines = firing arc, amber = arm reach</span></span>
      <button class="btn small" data-act="twist" data-arg="-1" ${tw <= -1 ? 'disabled' : ''}>◀ Twist left</button>
      <button class="btn small" data-act="twist" data-arg="1" ${tw >= 1 ? 'disabled' : ''}>Twist right ▶</button></div>`;
  }
  navButtons() {
    const p = prompt(this.state);
    return p && p.units.length > 1 ? '<button class="btn small" data-act="next">Next ▸</button>' : '';
  }
  fire() {
    if (!this.ui || this.ui.target === null || !this.ui.weapons.size) return;
    this.doAction({ type: 'attack', unit: this.ui.unit, target: this.ui.target, weapons: [...this.ui.weapons], twist: this.ui.twist });
  }

  // ---------------------------------------------------------------- physical
  togglePhys(k) {
    if (this.ui.phys.has(k)) this.ui.phys.delete(k);
    else {
      if (k === 'kick') this.ui.phys.clear();
      else this.ui.phys.delete('kick');
      this.ui.phys.add(k);
    }
    play('tick');
    this.renderPhysical();
  }
  renderPhysical() {
    const st = this.state;
    const u = st.units[this.ui.unit];
    const b = this.app.board;
    b.clearMarks();
    const targets = enemiesOf(st, u).filter((e) => physicalOptions(st, u, e).some((o) => o.ok));
    b.setHighlights([{ q: u.q, r: u.r, color: C.self }, ...targets.map((e) => ({ q: e.q, r: e.r, color: e.id === this.ui.target ? 0xffffff : C.target }))]);
    const t = this.ui.target !== null ? st.units[this.ui.target] : null;
    let rows = '';
    if (t) {
      b.markHex(t.q, t.r);
      const opts = physicalOptions(st, u, t);
      rows = opts.map((o) => {
        const p = Math.round(prob2d6(o.need) * 100);
        const on = this.ui.phys.has(o.kind);
        return `<div class="wrow ${on ? 'on' : ''} ${o.ok ? '' : 'off'}" data-act="phys" data-arg="${o.kind}"><span class="ck">${on ? '✓' : ''}</span><span>${esc(o.name)}</span><span class="loc">${o.dmg}dmg</span><span class="loc">${o.need}+</span><span class="pct ${p >= 58 ? 'hi' : p >= 28 ? 'md' : 'lo'}">${p}%</span>${o.kind === 'kick' ? '<span class="why">Hit: target must make a piloting roll. Miss: you must.</span>' : ''}</div>`;
      }).join('');
    }
    const extra = `<div class="row between" style="margin-top:6px"><span class="label">Melee</span><b class="neon-m">${t ? esc(t.name.toUpperCase()) : 'No target'}</b></div>
      <div class="wlist">${rows}</div>
      <div class="actbar" style="margin-top:8px"><button class="btn small" data-act="physskip">Skip</button>${this.navButtons()}<button class="btn small danger" data-act="physgo" ${this.ui.phys.size ? '' : 'disabled'}>Strike ✊</button></div>`;
    this.app.hud.setBottom(this.app.hud.unitCard(u, extra));
  }
  physGo() {
    if (!this.ui.phys.size) return;
    this.doAction({ type: 'physical', unit: this.ui.unit, target: this.ui.target, kinds: [...this.ui.phys] });
  }

  // ---------------------------------------------------------------- taps on the board
  onTap(x, y) {
    if (!this.state || this.busy || this.playing) return;
    // while choosing where to move, a tap on a cliff can reach a reachable hex hidden behind it
    const moving = this.ui && this.ui.phase === 'movement' && this.ui.mode;
    const hx = this.app.board.pick(x, y, moving ? (h) => this.isReachable(h) : null);
    if (!hx) return;
    const st = this.state;
    let occupant = st.units.find((u) => !u.exited && u.q === hx.q && u.r === hx.r && !u.destroyed) || st.units.find((u) => !u.exited && u.q === hx.q && u.r === hx.r);
    const p = prompt(st);
    const myTurn = p && !st.sides[p.side].ai && this.ui;
    // a mech's body stands up above its hex: a tap on the body means the mech
    // (unless the tap is on a hex you could move to)
    if (!occupant && !(myTurn && this.ui.phase === 'movement' && this.ui.mode && this.isReachable(hx))) occupant = this.unitNear(x, y);
    if (myTurn && this.ui.phase === 'movement' && this.ui.mode) {
      const d = this.ui.dest;
      // tap neighbour of chosen destination -> face it
      if (d && distance(d, hx) === 1) {
        const f = dirToward(d, hx);
        if (this.destFacings(d.q, d.r).includes(f) && !(occupant && occupant.side === this.playerSide && this.isReachable(hx) === false)) {
          if (!this.isReachable(hx) || f !== d.f) { this.ui.dest.f = f; play('servo'); this.showDest(); return; }
        }
      }
      if (d && d.q === hx.q && d.r === hx.r) { this.confirm(); return; }
      if (!occupant || occupant.id === this.ui.unit) {
        if (this.isReachable(hx)) { this.chooseDest(hx.q, hx.r); return; }
      }
    }
    if (occupant) { this.tapUnit(occupant.id); return; }
    this.app.hud.popUnit(null);
    if (myTurn && this.ui.phase === 'movement' && this.ui.mode) { this.explain("Can't move there", [this.unreachableReason(hx)]); return; }
    this.app.hud.floater(this.app.view, hexWorld(st.map, hx.q, hx.r), terrainLabel(st, hx), 'miss');
  }
  unitNear(x, y) {
    let best = null, bd = 34;
    for (const u of this.state.units) {
      if (u.exited) continue;
      const v = this.app.units.get(u.id);
      const p = v && this.app.view.toScreen(v.worldPoint(0.55));
      if (!p) continue;
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < bd) { bd = d; best = u; }
    }
    return best;
  }
  isReachable(hx) {
    if (!this.ui?.reach) return false;
    const u = this.state.units[this.ui.unit];
    if (hx.q === u.q && hx.r === u.r && this.ui.mode !== 'jump') return (this.ui.reach.dests.get(key(hx.q, hx.r)) || []).some((n) => n.f !== u.facing);
    if (this.ui.mode === 'jump') return this.ui.reach.jump.has(key(hx.q, hx.r));
    return this.ui.reach.dests.has(key(hx.q, hx.r));
  }

  // ---------------------------------------------------------------- event playback
  // are these unit views on screen, clear of the top bar and the bottom panel?
  bothInView(views) {
    const H = window.innerHeight, W = window.innerWidth;
    const panel = this.app.hud.el.querySelector('.bottom');
    const floor = panel && panel.offsetHeight ? panel.getBoundingClientRect().top : H;
    return views.every((v) => [v.worldPoint(0.05), v.worldPoint(1.0)].every((wp) => { const p = this.app.view.toScreen(wp); return p && p.x > 16 && p.x < W - 16 && p.y > 56 && p.y < floor - 8; }));
  }
  async playEvents(events) {
    this.playing = true;
    try { await this.playEventsInner(events); } finally {
      this.playing = false; this.app.hud.diceAvoid = null;
      if (this._camDist != null) { this.app.view.rig.distGoal = this._camDist; this._camDist = null; } this.app.hud.heatHold.clear(); this.app.hud.heatPend.clear(); this.app.hud.dmgHold.clear(); }
  }
  async playEventsInner(events) {
    const { units, fx, hud, view } = this.app;
    // heat bars keep showing this round's build-up until the heat phase actually plays
    hud.heatHold.clear();
    for (const e of events) if (e.t === 'heat') hud.heatHold.set(e.unit, { heat: e.from, build: e.gen });
    // ...and heat from moves and shots in this batch only appears as each one animates
    hud.heatPend.clear();
    const pendAdd = (id, n) => { if (n > 0) hud.heatPend.set(id, (hud.heatPend.get(id) || 0) + n); };
    for (const e of events) {
      if ((e.t === 'move' || e.t === 'stand') && e.heat) pendAdd(e.unit, e.heat);
      else if (e.t === 'shot') pendAdd(e.unit, shotHeat(e));
    }
    this.pendSub = (id, n) => { const left = (hud.heatPend.get(id) || 0) - n; if (left > 0) hud.heatPend.set(id, left); else hud.heatPend.delete(id); };
    // health bars and "DESTROYED" only change as each hit / kill is animated
    hud.dmgHold.clear();
    const holdOf = (id) => { let x = hud.dmgHold.get(id); if (!x) { x = { pend: 0, shown: true }; hud.dmgHold.set(id, x); } return x; };
    for (const e of events) {
      if (e.t === 'dmg') holdOf(e.unit).pend += e.armor + e.struct * 1.5;
      else if (e.t === 'destroyed') holdOf(e.unit).shown = false;
    }
    const st = this.state;
    const speed = settings.animSpeed;
    units.speed = speed; fx.speed = speed;
    const V = (id) => units.get(id);
    if (events.some((e) => e.t !== 'log' && e.t !== 'hold' && !(e.t === 'move' && e.mode === 'still'))) hud.hideBottom();
    // combat report: gather one attacker's volley (or melee strike), then summarise it
    let rep = null;
    const flush = async () => {
      if (!rep) return;
      const r = rep; rep = null;
      if (!settings.combatReports) return; // summary cards are optional (Options > Combat summaries)
      this.combatReport(r);
      await wait(650);
    };
    const kcShown = new Set();
    for (const [ei, e] of events.entries()) {
      if (!this.running) return;
      // kill cam (Options): replay a part blown off or a mech destroyed, once per mech per batch
      if (settings.killCam && (e.t === 'locDestroyed' || e.t === 'destroyed') && !kcShown.has(e.unit)) {
        kcShown.add(e.unit);
        const u = st.units[e.unit], rest = events.slice(ei).filter((x) => x.unit === e.unit);
        const locs = rest.filter((x) => x.t === 'locDestroyed').map((x) => x.loc);
        const gone = Object.keys(u.struct).filter((l) => u.struct[l] <= 0 && !locs.includes(l));
        try { await playKillCam({ kind: rest.some((x) => x.t === 'destroyed') ? 'kill' : 'limb', chassis: u.chassis, side: u.side, name: u.name, locs, gone }); } catch (err) { console.warn('kill cam failed', err); }
        if (!this.running) return;
      }
      if (e.t === 'volley' || e.t === 'phys' || e.t === 'resolveEnd') await flush();
      if (e.t === 'volley') rep = { a: e.unit, t: e.target, kind: 'fire', shots: 0, hits: 0, dmg: 0, crits: [], gone: [], killed: false, boom: false };
      if (e.t === 'phys') rep = { a: e.unit, t: e.target, kind: e.kind, shots: 1, hits: e.hit ? 1 : 0, dmg: 0, crits: [], gone: [], killed: false, boom: false };
      if (rep) {
        if (e.t === 'shot') { rep.shots++; if (e.hit) rep.hits++; }
        else if (e.t === 'dmg' && e.unit === rep.t) rep.dmg += e.armor + e.struct;
        else if (e.t === 'crit' && e.unit === rep.t) rep.crits.push(e.item);
        else if (e.t === 'locDestroyed' && e.unit === rep.t) rep.gone.push(locName(st.units[e.unit].chassis, e.loc));
        else if (e.t === 'explosion' && e.unit === rep.t) rep.boom = true;
        else if (e.t === 'destroyed' && e.unit === rep.t) rep.killed = true;
      }
      switch (e.t) {
        case 'log': hud.addLog(e); break;
        case 'turn': hud.banner(`ROUND ${e.turn}`, 'pl', 1200); play('phase'); await wait(500); break;
        case 'initiative': {
          const w = e.winner === this.playerSide;
          const need = e.rolls[1 - this.playerSide].total + 1;
          if (!(await this.rollFor(this.playerSide, e.rolls[this.playerSide], need, 'Initiative', w, ['WIN', 'LOSE']))) {
            hud.showDice(e.rolls[this.playerSide], need, 'Initiative', w, { words: ['WIN', 'LOSE'] });
            await wait(700);
          }
          hud.banner(w ? 'INITIATIVE WON' : 'INITIATIVE LOST', w ? 'pl' : 'en', 1100);
          radio(w ? 'initwin' : 'initlose');
          await wait(600);
          break;
        }
        case 'phase':
          if (e.phase !== 'movement') { hud.banner(PHASES[e.phase], 'pl', 1000); play('phase'); await wait(e.phase === 'heat' ? 300 : 450); }
          hud.setTop(st.turn, e.phase, '', true);
          break;
        case 'move': {
          const u = st.units[e.unit];
          if (e.mode === 'still') break;
          if (settings.autoCamera && u.side !== this.playerSide) { const w = hexWorld(st.map, e.path[0].q, e.path[0].r); view.rig.focus(w.x, w.z + 1.5 * this.flip); }
          let steps = 0;
          await units.animateMove(e.unit, e.path, e.mode, (kind, pos) => {
            if (kind === 'step') { play(u.tons >= 70 ? 'stepHeavy' : 'step', { vol: 0.5 + u.tons / 200, rate: 1.2 - u.tons / 250 }); if (settings.autoCamera && u.side !== this.playerSide && ++steps % 2 === 0) view.rig.focus(pos.x, pos.z + 1.5 * this.flip); }
            else if (kind === 'turn') play('servo', { vol: 0.4 });
            else if (kind === 'jump') play('jumpStart');
            else if (kind === 'land') play('stepHeavy', { vol: 1 });
          });
          this.pendSub(e.unit, e.heat || 0);
          break;
        }
        case 'stand': V(e.unit)?.setProne(false); play('stand'); await wait(400); this.pendSub(e.unit, e.heat || 0); break;
        case 'obj': {
          this.app.objmarks?.update(st, this.playerSide);
          if (e.kind === 'score') break;
          const p = hexWorld(st.map, e.q, e.r).add(new THREE.Vector3(0, 1.4, 0));
          if (e.kind === 'blow') { fx.explosion(p, 1.4); setTimeout(() => fx.explosion(p.clone().add(new THREE.Vector3(0.3, 0.2, 0)), 0.8), 220); play('ammoBoom'); view.rig.shake(0.25); }
          else play(e.side === this.playerSide || e.side === undefined ? 'confirm' : 'error');
          hud.floater(view, p, e.text, e.side === 1 - this.playerSide ? 'crit' : 'heal', 2.4);
          await wait(600);
          break;
        }
        case 'exit': {
          const v = V(e.unit);
          fx.explosion(v.worldPoint(0.3), 0.4);
          v.root.visible = false;
          break;
        }
        case 'declare': {
          const u = st.units[e.unit];
          if (u.side !== this.playerSide) {
            const t = st.units[e.target];
            this.app.board.clearMarks();
            this.app.board.showTargetLine(u, t, 0xff3b5c);
            V(e.unit)?.twist(e.twist);
            await wait(350);
            this.app.board.clearMarks();
          }
          break;
        }
        case 'hold': break;
        case 'noshot': {
          const u = st.units[e.unit], v = V(e.unit);
          if (u.side !== this.playerSide || !v) break;
          hud.floater(view, v.worldPoint(1.2), `NO SHOT: ${e.short.toUpperCase()}`, 'noshot', 3);
          hud.addLog({ cls: 'warn', text: `${u.name} can't fire this round: ${e.text.replace(/^no shot \(nearest, [^:]+: |\)$/g, '')}.` });
          await wait(450);
          break;
        }
        case 'resolveStart': hud.banner(e.kind === 'weapons' ? 'WEAPONS FREE' : 'MELEE', 'en', 900); await wait(500); break;
        case 'volley': {
          const a = st.units[e.unit], t = st.units[e.target];
          const pa = hexWorld(st.map, a.q, a.r), pt = hexWorld(st.map, t.q, t.r);
          // the dice keep clear of these two while they trade fire
          const ends = [e.unit, e.target].map((id) => V(id)).filter(Boolean);
          hud.diceAvoid = () => ends.flatMap((v) => [v.worldPoint(0.05), v.worldPoint(0.55), v.worldPoint(1.05)]).map((p) => view.toScreen(p)).filter(Boolean);
          // only move the camera if one of them is off screen or hidden under the panels; otherwise hold still
          if (!this.bothInView(ends)) {
            const apart = Math.hypot(pa.x - pt.x, pa.z - pt.z), rig = view.rig;
            const fit = Math.min(rig.maxDist, Math.max(rig.distGoal, apart * 1.5 + 8)); // pull back far enough to see both
            if (fit > rig.distGoal && this._camDist == null) this._camDist = rig.distGoal; // zoom back in afterwards
            rig.focus((pa.x + pt.x) / 2, (pa.z + pt.z) / 2 + 1.5 * this.flip, fit);
          }
          V(e.unit)?.twist(e.twist);
          this.autoVolley = false;
          units.shootPose(e.unit);
          await wait(250);
          break;
        }
        case 'shot': await this.animShot(e); this.pendSub(e.unit, shotHeat(e)); break;
        case 'dmg': {
          const dh = hud.dmgHold.get(e.unit);
          if (dh) dh.pend = Math.max(0, dh.pend - (e.armor + e.struct * 1.5));
          const v = V(e.unit);
          if (!v) break;
          const p = v.hitPoint();
          fx.sparks(p, e.struct ? 0xff7a3c : 0xffd27a, e.struct ? 14 : 8);
          if (e.struct) fx.puff(p, true, 0.6, 0.8);
          hud.floater(view, p, `-${e.armor + e.struct} ${e.loc}${e.rear ? '(R)' : ''}`, 'dmg');
          units.flinch(e.unit);
          play(e.struct ? 'hit' : 'hitArmor', { vol: 0.7 });
          await wait(90);
          break;
        }
        case 'cover': hud.floater(view, V(e.unit).worldPoint(0.2), 'COVER', 'miss'); break;
        case 'pd': { const v = V(e.unit); fx.sparks(v.worldPoint(0.9), 0xffff60, 16); hud.floater(view, v.worldPoint(1), 'POINT DEFENSE', 'heat'); play('mg'); break; }
        case 'crit': hud.floater(view, V(e.unit).worldPoint(0.8), `CRIT ${e.item}`, 'crit'); play('crit'); if (st.units[e.unit].side === this.playerSide) play('alarm', { vol: 0.6 }); await wait(250); break;
        case 'locDestroyed': { const v = V(e.unit); if (st.units[e.unit].side === this.playerSide) radio('damage'); fx.explosion(v.worldPoint(0.6), 0.9); play('expS', { vol: 1 }); play('thump', { vol: 0.55 }); hud.floater(view, v.worldPoint(0.9), `${locName(st.units[e.unit].chassis, e.loc).toUpperCase()} DESTROYED`, 'crit'); view.rig.quake(0.16, 0.6); await wait(350); break; }
        case 'explosion': { const v = V(e.unit); fx.explosion(v.worldPoint(0.5), 1.9); view.flashLight(0.9, 0.6); screenFlash(0.35); play('ammoBoom', { vol: 1 }); play('thump', { vol: 0.9 }); view.rig.quake(0.5, 1.1); await wait(600); break; }
        case 'destroyed': {
          const kh = hud.dmgHold.get(e.unit);
          if (kh) kh.shown = true;
          const v = V(e.unit), du = st.units[e.unit];
          // a chain of blasts that grows with the mech's weight, the whole field shaking and lighting up
          const tons = du.tons || MECHS[du.chassis]?.tons || 50, big = 0.75 + tons / 100; // 0.95 (20 t) .. 1.75 (100 t)
          const cls = { LIGHT: 'Light', MEDIUM: 'Medium', HEAVY: 'Heavy', ASSAULT: 'Assault' }[weightClass(tons)];
          fx.explosion(v.worldPoint(0.5), 1.7 * big);
          view.flashLight(0.8 + big * 0.4, 0.8);
          screenFlash(0.3 + big * 0.22);
          view.rig.quake(0.3 + tons / 100 * 0.6, 1.2 + tons / 100);
          play('boom'); play('thump', { vol: 0.6 + big * 0.3 });
          setTimeout(() => { fx.explosion(v.worldPoint(0.78), 1.1 * big); play('expL', { vol: 1 }); }, 230 / speed);
          setTimeout(() => { fx.explosion(v.worldPoint(0.25), 1.3 * big); view.flashLight(0.5 * big, 0.5); play('thump', { vol: 0.7 }); play('rumble', { vol: 0.45 + big * 0.3 }); }, 480 / speed);
          setTimeout(() => play('fall' + cls, { vol: 0.9 }), 650 / speed); // and the wreck crashes down
          setTimeout(() => radio(du.side === this.playerSide ? 'lost' : 'kill', 2), 900 / speed);
          v.destroy();
          hud.banner(`${du.name.toUpperCase()} DESTROYED`, du.side === this.playerSide ? 'en' : 'pl', 1400);
          await wait(1400);
          break;
        }
        case 'pilot': hud.floater(view, V(e.unit).worldPoint(1.1), `PILOT HIT ${e.hits}/6`, 'crit'); play('alarm'); await wait(200); break;
        case 'unconscious': hud.floater(view, V(e.unit).worldPoint(1.2), 'PILOT UNCONSCIOUS', 'crit'); break;
        case 'conscious': hud.floater(view, V(e.unit).worldPoint(1.2), 'PILOT AWAKE', 'heat'); break;
        case 'psr':
          if (!(await this.rollFor(st.units[e.unit].side, e.roll, e.need, `Piloting (${e.reason})`, e.ok, ['PASS', 'FAIL']))) { hud.showDice(e.roll, e.need, `Piloting (${e.reason})`, e.ok, { words: ['PASS', 'FAIL'] }); await wait(650); }
          break;
        case 'fall': {
          const u = st.units[e.unit];
          const cls = { LIGHT: 'Light', MEDIUM: 'Medium', HEAVY: 'Heavy', ASSAULT: 'Assault' }[weightClass(MECHS[u.chassis]?.tons || 50)];
          play('grind' + cls);
          await units.animateFall(e.unit, e.facing, { shake: { Light: 0.8, Medium: 1, Heavy: 1.4, Assault: 1.9 }[cls] });
          play('fall' + cls);
          if (settings.combatReports) hud.report(`${esc(u.name.toUpperCase())} FALLS`, [`Takes <span class="big">${e.dmg} damage</span> crashing down`], u.side === this.playerSide ? 'en' : 'pl');
          else hud.floater(view, V(e.unit).worldPoint(0.6), `FELL −${e.dmg}`, 'crit');
          await wait(450);
          break;
        }
        case 'heat': {
          const u = st.units[e.unit];
          hud.heatHold.delete(e.unit);
          hud.coolHeat(e.unit, e.from + e.gen, e.to, 2000 / Math.sqrt(speed)); // bar drains down as the sinks work
          // show the cooling, so a drop back to 0 makes sense
          if (u.side === this.playerSide && V(e.unit) && (e.gen || e.from)) {
            hud.floater(view, V(e.unit).worldPoint(1.3), `❄ COOLING ${e.from + e.gen} → ${e.to}  (sinks −${e.diss})`, 'cool', 2.6);
            await wait(350);
          }
          if (u.side !== this.playerSide && (e.to >= 8 || e.to - e.from >= 6)) hud.floater(view, V(e.unit).worldPoint(1.15), `HEAT ${e.to}`, 'heat');
          if (settings.combatReports && u.side === this.playerSide && e.to >= 5) {
            const fx2 = heatEffects(e.to);
            hud.report(`🔥 ${esc(u.name.toUpperCase())} HEAT ${e.to}`, [fx2.length ? `Next round: <span class="bad">${fx2.join(' · ')}</span>` : 'Warm, but no penalties yet', `Built ${e.gen}, sinks removed ${e.diss}`], 'en', 3600);
            await wait(500);
          }
          break;
        }
        case 'heatroll':
          play('heatwarn', { vol: 0.8 });
          if (st.units[e.unit].side === this.playerSide) radio('heat', 2);
          if (!(await this.rollFor(st.units[e.unit].side, e.roll, e.need, 'Avoid shutdown', e.ok, ['SAFE', 'SHUTDOWN']))) { hud.showDice(e.roll, e.need, 'Avoid shutdown', e.ok, { words: ['SAFE', 'SHUTDOWN'] }); await wait(600); }
          break;
        case 'shutdown': hud.floater(view, V(e.unit).worldPoint(1.1), 'SHUTDOWN', 'crit'); play('shutdown'); if (st.units[e.unit].side === this.playerSide) radio('shutdown', 2); await wait(400); break;
        case 'startup': hud.floater(view, V(e.unit).worldPoint(1.1), 'RESTART', 'heat'); play('startup'); break;
        case 'declarePhys': break;
        case 'phys': {
          const lbl = e.kind === 'kick' ? 'Kick' : 'Punch';
          const rolled = await this.rollFor(st.units[e.unit].side, e.roll, e.need, lbl, e.hit);
          units.meleePose(e.unit, e.kind);
          await wait(350);
          if (!rolled) hud.showDice(e.roll, e.need, lbl, e.hit);
          if (e.hit) {
            // chunky metal-on-metal, different every time: synthesized clang + a deep stomp sample
            if (e.kind === 'kick') { play('clang'); play('stepHeavy', { vol: 1, rate: 0.62 + Math.random() * 0.2 }); play('hit', { vol: 0.35, rate: 0.7 + Math.random() * 0.25, delay: 0.02 }); }
            else { play('clangLight'); play('hit', { vol: 0.5, rate: 0.85 + Math.random() * 0.3 }); }
            fx.sparks(V(e.target).worldPoint(e.kind === 'kick' ? 0.2 : 0.7), 0xffffff, e.kind === 'kick' ? 26 : 18);
            view.rig.shake(e.kind === 'kick' ? 0.28 : 0.15);
          }
          else hud.floater(view, V(e.target).worldPoint(0.9), 'MISS', 'miss');
          await wait(400);
          break;
        }
        case 'endTurn': break;
        case 'reconDone': await this.reconChoice(); break;
        case 'gameOver': {
          const win = e.winner === this.playerSide;
          playMusic(win ? MUSIC.victory : MUSIC.defeat);
          radio(win ? 'victory' : 'defeat', 3);
          hud.banner(win ? 'VICTORY' : e.winner === -1 ? 'DRAW' : 'DEFEAT', win ? 'pl' : 'en', 2500);
          await wait(1500);
          break;
        }
        default: break;
      }
    }
    await flush();
    units.sync(st);
    this.refreshTop(prompt(st));
  }

  combatReport(r) {
    const st = this.state;
    const a = st.units[r.a], t = st.units[r.t];
    const mine = a.side === this.playerSide;
    const verb = r.kind === 'fire' ? `${r.hits}/${r.shots} weapons hit` : `${r.kind === 'kick' ? 'Kick' : 'Punch'} ${r.hits ? 'lands' : 'misses'}`;
    const lines = [r.hits ? `${verb} · <span class="big">${r.dmg} damage</span>` : `${verb}`];
    if (r.gone.length) lines.push(`<span class="bad">${r.gone.join(', ')} destroyed</span>`);
    if (r.crits.length) lines.push(`Critical: ${esc(r.crits.join(', '))}`);
    if (r.boom) lines.push('<span class="bad">Ammo explosion!</span>');
    if (r.killed) lines.push(`<span class="${mine ? 'good' : 'bad'}">${esc(t.name.toUpperCase())} DESTROYED</span>`);
    else if (r.dmg) lines.push(`${esc(t.name)} now at ${Math.max(0, Math.round(healthFrac(t) * 100))}%`);
    this.app.hud.report(`${esc(a.name.toUpperCase())} ➜ ${esc(t.name.toUpperCase())}`, lines, mine ? 'pl' : 'en');
  }

  // In manual dice mode, wait for the player to roll their own dice, then reveal them.
  async rollFor(side, roll, need, label, ok, words, volley = false) {
    const { hud } = this.app;
    const manual = settings.diceMode === 'manual' && side === this.playerSide && !(volley && this.autoVolley);
    if (manual) {
      const r = await hud.rollPrompt(label, need, { volley });
      if (r === 'auto') this.autoVolley = true;
      await hud.showDice(roll, need, label, ok, { force: true, words });
      await wait(450);
      return true;
    }
    return false;
  }

  async animShot(e) {
    const { units, fx, hud, view } = this.app;
    const st = this.state;
    const a = units.get(e.unit), t = units.get(e.target);
    const u = st.units[e.unit];
    const w = u.weapons[e.w];
    const def = WEAPONS[e.wid];
    const rolled = await this.rollFor(u.side, e.roll, e.need, def.short, e.hit, null, true);
    const from = a.muzzle(w.loc);
    let to = t.hitPoint();
    if (!e.hit) to = to.clone().add(new THREE.Vector3((Math.random() - 0.5) * 2.5, (Math.random() - 0.2) * 1.2, (Math.random() - 0.5) * 2.5));
    play(def.snd, { vol: def.dmg >= 8 || def.count ? 1 : 0.85 });
    const flash = fx.sprite(def.color, 0.7 + Math.min(0.6, def.dmg * 0.04));
    flash.position.copy(from);
    fx.add(flash, 0.15, (k) => { flash.material.opacity = 1 - k; });
    switch (def.fx) {
      case 'laser': await fx.beam(from, to, def.color, def.dmg >= 8 ? 0.07 : 0.045, 0.35); break;
      case 'pulse': await fx.beam(from, to, def.color, 0.045, 0.16, 3); break;
      case 'ion': await fx.bolt(from, to, def.color, 0.35, 30); fx.sparks(to, 0x9fe8ff, 18); break;
      case 'flame': await fx.flame(from, to); break;
      case 'rail': await fx.rail(from, to, def.color); break;
      case 'mg': { const ps = []; for (let i = 0; i < 6; i++) ps.push(new Promise((r) => setTimeout(r, i * 50 / settings.animSpeed)).then(() => fx.bolt(from, to.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.3, 0, (Math.random() - 0.5) * 0.3)), def.color, 0.08, 45, false))); await Promise.all(ps); break; }
      case 'shell': await fx.bolt(from, to, def.color, 0.1 + def.dmg * 0.012, 34); break;
      case 'rocket': case 'seeker': {
        const n = e.hit ? Math.min(10, Math.max(1, e.missiles)) : Math.min(6, def.count);
        const ps = [];
        for (let i = 0; i < n; i++) ps.push(fx.missile(from, e.hit ? t.hitPoint() : to.clone().add(new THREE.Vector3((Math.random() - 0.5) * 2, 0, (Math.random() - 0.5) * 2)), i * 0.06, def.fx === 'seeker' ? 3.5 : 1.2));
        await Promise.all(ps);
        break;
      }
      default: await fx.beam(from, to, def.color);
    }
    if (e.hit) {
      // impacts sized to the damage; a missile volley bursts all over the target
      if (def.count) {
        const n = Math.min(6, Math.max(1, e.missiles || 1));
        for (let i = 0; i < n; i++) setTimeout(() => { fx.explosion(t.hitPoint().clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.7, (Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 0.7)), 0.3 + def.dmg * 0.06); play('hit', { vol: 0.85, rate: 0.75 + Math.random() * 0.4 }); }, (i * 70) / settings.animSpeed);
      } else fx.explosion(to, Math.min(1.1, 0.3 + def.dmg * 0.05));
      const total = def.dmg * (def.count ? e.missiles || 1 : 1);
      play(def.dmg >= 10 ? 'expS' : 'hit', { vol: 1 });
      if (total >= 10) { play('thump', { vol: Math.min(0.9, total / 25) }); view.rig.shake(Math.min(0.25, total * 0.012)); }
    } else hud.floater(view, to, 'MISS', 'miss');
    if (!rolled) hud.showDice(e.roll, e.need, def.short, e.hit, { sound: false });
    await wait(def.count ? 120 : 220);
  }
}

function dirDelta(a, b) { const d = Math.abs(a - b) % 6; return Math.min(d, 6 - d); }
function terrainLabel(st, hx) {
  const h = getHex(st.map, hx.q, hx.r);
  if (!h) return '';
  const T = TERRAIN[h.t];
  const bits = [`${T.cost} MP`];
  if (T.woods) bits.push(`+${T.woods} to hit`);
  if (T.water) bits.push('cover +1', `cools ${T.water === 2 ? 4 : 2}`);
  if (T.enterHeat) bits.push(`+${T.enterHeat} heat`);
  return `${T.name}${h.e ? ' · level ' + h.e : ''} — ${bits.join(', ')}`;
}
// The terrain key: what every hex type costs and how it affects sight and aim
const KEY_SWATCH = { clear: '#8b8f78', pave: '#6f747b', rough: '#7a5a33', lwoods: '#3d7a34', hwoods: '#22501d', water1: '#4fa6dc', water2: '#163f7c', lava: '#c2410c' };
function terrainKeyHTML(map) {
  const present = new Set(map ? map.hexes.map((h) => h.t) : Object.keys(TERRAIN));
  const rows = Object.entries(TERRAIN).filter(([k]) => present.has(k)).map(([k, T]) => `<tr><td><span class="tswatch" style="background:${KEY_SWATCH[k]}"></span><b>${esc(T.name)}</b></td><td class="mp">${T.cost}</td><td>${esc(T.see)}${T.extra ? ` <span class="tx">${esc(T.extra)}</span>` : ''}</td></tr>`).join('');
  return `<div class="tkey"><p class="muted">Only terrain on this map is listed. Tap <b>⛰</b> to label woods, water, rough and magma with their MP cost. Pale edges mark a drop of one level; thicker edges mark two.</p>
  <table><thead><tr><th>Terrain</th><th>MP</th><th>Sight &amp; effects</th></tr></thead><tbody>${rows}</tbody></table>
  <h4>Height</h4><ul>
  <li>Each level you climb or drop costs <b>+1 MP</b>. A change of <b>3+ levels</b> can't be walked; jump it.</li>
  <li>A hex higher than the line between two mechs <b>blocks line of sight</b>. A ridge right in front of a target gives it partial cover (+1).</li></ul>
  <h4>Woods and sight</h4><ul><li>Woods along a shot add up. <b>3 or more points</b> (e.g. two heavy woods, or three light) and you can't see through.</li></ul>
  <h4>Never stuck</h4><ul><li>If terrain costs more MP than you have, a walking or running mech can still take <b>one step</b> into a passable hex. It uses all your MP.</li></ul></div>`;
}
export { DIRS, neighbor, isOperational };

// a warm full-screen flash over the battlefield (mech kills, ammo explosions)
function screenFlash(strength = 0.5) {
  const d = document.createElement('div');
  d.className = 'scrflash'; d.style.opacity = String(Math.min(0.85, strength));
  document.body.appendChild(d);
  requestAnimationFrame(() => requestAnimationFrame(() => { d.style.opacity = '0'; }));
  setTimeout(() => d.remove(), 800);
}
