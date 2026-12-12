// Coaches for Boot Camp. BattleCoach runs inside a battle: a coach panel, an on-screen pointer at
// whatever the step is about, and (for judged steps) a result card with "Try again" that rewinds
// to the moment the step began. ScreenCoach does the same over the career screens (Market,
// Hangar, Mech Lab, Pilots, the operations map), waiting on the career save instead of the battle.
//
// A step: { title, text (html or fn), point: (co) => ({ sel } | { unit } | { hex }) | null, tip,
//   when (battle: show the step only once this is true), until (done when true), next (true or a
//   button label: the player can move on), judge / judgeWhen (battle), guide (battle: gold hex),
//   enter (run once when the step shows) }
import { offsetToAxial } from './engine/hex.js';
import { getHex, arcOf, weaponPreview } from './engine/rules.js';
import { hexWorld } from './render/board.js';
import { play } from './audio.js';
import { esc } from './ui/hud.js';
import { gripHTML, refreshPeek } from './ui/drag.js';
import * as K from './career.js';
import { baseId } from './data/weapons.js';

const appEl = () => document.getElementById('app');

// ---------------------------------------------------------------- shared pointer
class Pointer {
  constructor() {
    this.el = document.createElement('div');
    this.el.className = 'lptr hidden';
    this.el.innerHTML = '<div class="ring"></div><div class="arrow">▼</div><div class="tip"></div>';
    this.mount();
  }
  // lives in the top screen layer so it can point inside info panels too
  mount() { const host = document.getElementById('screens') || appEl(); if (this.el.parentElement !== host) host.appendChild(this.el); }
  hide() { this.el.classList.add('hidden'); }
  remove() { this.el.remove(); }
  show(rect, label) {
    this.mount();
    if (!rect) return this.hide();
    this.el.classList.remove('hidden');
    const pad = 6;
    const [ring, arrow, tip] = this.el.children;
    Object.assign(ring.style, { left: rect.left - pad + 'px', top: rect.top - pad + 'px', width: rect.width + pad * 2 + 'px', height: rect.height + pad * 2 + 'px', borderRadius: rect.round ? '50%' : '12px' });
    const above = rect.top > 120;
    arrow.textContent = above ? '▼' : '▲';
    arrow.style.left = rect.left + rect.width / 2 + 'px';
    arrow.style.top = (above ? rect.top - pad - 34 : rect.top + rect.height + pad + 4) + 'px';
    tip.textContent = label || '';
    tip.style.display = label ? '' : 'none';
    if (label) {
      const half = tip.offsetWidth / 2 + 8;
      tip.style.left = Math.min(window.innerWidth - half, Math.max(half, rect.left + rect.width / 2)) + 'px';
      tip.style.top = (above ? rect.top - pad - 62 : rect.top + rect.height + pad + 34) + 'px';
    }
  }
}
// the first element on screen matching the selector
export function rectOfSel(sel) {
  const el = [...document.querySelectorAll(sel)].find((x) => { const r = x.getBoundingClientRect(); return r.width > 0 && r.height > 0; });
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (r.bottom < 0 || r.top > window.innerHeight - 4) return null;
  return { left: r.left, top: r.top, width: r.width, height: r.height, el };
}

// ---------------------------------------------------------------- in battle
export class BattleCoach {
  // mission: { id, label, steps }
  constructor(app, battle, mission, startStep = 0) {
    this.app = app; this.battle = battle;
    this.L = mission;
    this.i = startStep;
    this.shown = false; this.judging = false;
    this.hold = null; this.card = null;
    this.lastPrompt = null;
    this.myAct = {};
    this.el = document.createElement('div');
    this.el.className = 'coach panel lcoach hidden';
    this.el.dataset.drag = 'up';
    this.el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-coach]');
      if (!b) return;
      if (b.dataset.coach === 'next' && this.shown) { play('ui'); this.advance(); }
      if (b.dataset.coach === 'hide') { play('uiBack'); this.finish(); }
    });
    appEl().appendChild(this.el);
    this.ptr = new Pointer();
    this.alive = true;
    this.lastTick = 0;
    const loop = (t) => { if (!this.alive) return; this.frame(t); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }
  destroy() {
    this.alive = false;
    this.el.remove(); this.ptr.remove();
    this.card?.remove();
    this.app.board.setGuide(null);
  }
  // ---- helpers for steps
  me() { return this.battle.state.units.find((u) => u.side === 0 && !u.destroyed) || this.battle.state.units.find((u) => u.side === 0); }
  mine() { return this.battle.state.units.filter((u) => u.side === 0); }
  foe() { return this.battle.state.units.find((u) => u.side === 1 && !u.destroyed) || this.battle.state.units.find((u) => u.side === 1); }
  foes() { return this.battle.state.units.filter((u) => u.side === 1 && !u.destroyed); }
  hex(col, row) { return offsetToAxial(col, row); }
  terrainAt(u) { return getHex(this.battle.state.map, u.q, u.r).t; }
  arcAfter() { const d = this.battle.ui?.dest; return d ? arcOf(d.f, d, this.foe()) : null; }
  cameraMoved() {
    const r = this.app.view.rig, c = this.cam0;
    if (!c) return false;
    return Math.abs(r.yawGoal - c.yaw) > 0.25 || Math.abs(r.distGoal - c.dist) > 2.5 || r.goal.distanceTo(c.goal) > 2;
  }
  // the view tilted out toward the horizon (-1) or back down toward the map (+1) since the step began
  cameraTilted(dir) {
    const r = this.app.view.rig, c = this.cam0;
    return !!c && (r.pitchGoal - c.pitch) * dir > 0.3;
  }
  // a value worked out once per step (e.g. the gold hex), so it doesn't jump around
  memo(key, fn) { if (!this.memoed || this.memoed.i !== this.i) this.memoed = { i: this.i }; if (!(key in this.memoed)) this.memoed[key] = fn(); return this.memoed[key]; }
  selectAllWeapons() {
    const b = this.battle, ui = b.ui;
    if (!ui || ui.phase !== 'weapons' || ui.target == null) return;
    const pv = weaponPreview(b.state, b.state.units[ui.unit], b.state.units[ui.target], ui.twist || 0);
    ui.preview = pv;
    ui.weapons = new Set(pv.results.filter((r) => r.ok).map((r) => r.i));
    b.renderWeapons();
  }

  // ---- flow
  check(ctx) {
    if (!this.alive || !ctx) return;
    if (ctx.trigger === 'prompt') this.lastPrompt = ctx;
    if (ctx.trigger === 'action') { this.lastPrompt = null; this.myAct[ctx.action.type] = ctx.action; }
    if (this.card) return;
    for (let guard = 0; guard < 30; guard++) {
      const s = this.L.steps[this.i];
      if (!s) { this.finish(); return; }
      if (!this.shown) {
        if (s.when && !s.when(ctx, this)) return;
        this.show(s);
      }
      if (this.judging) {
        const jw = s.judgeWhen || ((c) => c.trigger === 'played' && (c.events.some((e) => e.t === 'resolveEnd') || (!c.ai && c.action.type === 'move')));
        if (jw(ctx, this)) this.resultCard(s, s.judge(ctx, this));
        return;
      }
      if (s.until && s.until(ctx, this)) {
        if (s.judge) { this.judging = true; this.renderPanel(s, true); continue; }
        this.advance(false);
        continue;
      }
      return;
    }
  }
  show(s) {
    this.shown = true; this.judging = false;
    if (s.judge) this.snap = JSON.stringify(this.battle.state);
    const r = this.app.view.rig;
    this.cam0 = { yaw: r.yawGoal, dist: r.distGoal, pitch: r.pitchGoal, goal: r.goal.clone() };
    s.enter?.(this);
    this.renderPanel(s);
    play('select');
  }
  advance(recheck = true) {
    this.i++; this.shown = false; this.judging = false;
    this.el.classList.add('hidden'); // until the next tip's moment comes (so a second tap can't skip it)
    this.app.board.setGuide(null);
    if (recheck) this.check(this.lastPrompt || { trigger: 'tick' });
  }
  // no more tips: the player is on their own for the rest of the battle
  finish() {
    if (this.done) return;
    this.done = true;
    this.i = this.L.steps.length;
    this.el.classList.add('hidden');
    this.ptr.hide();
    this.app.board.setGuide(null);
  }
  renderPanel(s, waiting = false) {
    const n = this.i + 1, N = this.L.steps.length;
    const text = typeof s.text === 'function' ? s.text(this) : s.text;
    const btn = s.next ? `<button class="btn small primary" data-coach="next">${s.next === true ? 'Got it ▸' : esc(s.next)}</button>` : '';
    this.el.classList.remove('hidden', 'min');
    this.el.innerHTML = `<div class="row between"><span class="label">${esc(this.L.label)} · tip ${n}/${N}</span><button class="btn small" data-coach="hide">✕ Hide tips</button></div>
      <div class="ct neon">${esc(s.title)}</div>
      <div class="cx">${text}</div>
      ${waiting ? '<div class="hint">Watch what happens…</div>' : btn ? `<div class="actions">${btn}</div>` : '<div class="hint">👆 Do it on the screen to continue.</div>'}${gripHTML()}`;
    refreshPeek(this.el);
    const g = s.guide ? s.guide(this) : null;
    this.app.board.setGuide(g ? g.q : null, g ? g.r : null);
  }
  // ---- cards (pause the battle while up)
  openCard(html, actions) {
    this.card?.remove();
    this.el.classList.add('hidden');
    this.ptr.hide();
    if (!this.hold) this.hold = new Promise((res) => { this.release = res; });
    const c = document.createElement('div');
    c.className = 'lcard';
    c.innerHTML = `<div class="panel">${html}</div>`;
    c.addEventListener('click', (e) => { const b = e.target.closest('[data-l]'); if (b && actions[b.dataset.l]) { play('ui'); actions[b.dataset.l](); } });
    appEl().appendChild(c);
    this.card = c;
  }
  closeCard() {
    this.card?.remove(); this.card = null;
    const r = this.release; this.hold = null; this.release = null;
    r?.();
  }
  resultCard(s, r) {
    play(r.good ? 'confirm' : 'error');
    this.openCard(`<div class="lres ${r.good ? 'good' : 'bad'}">${r.good ? '✓' : '✗'}</div><h2 class="${r.good ? 'neon' : 'neon-m'}">${esc(r.title)}</h2>
      <p class="brief">${r.text}</p>
      <div class="actions">${r.good ? '<button class="btn primary" data-l="go">Continue ▸</button>' : '<button class="btn" data-l="go">Carry on anyway</button><button class="btn primary" data-l="retry">↺ Try again</button>'}</div>`,
    { go: () => { this.closeCard(); this.advance(); }, retry: () => this.retry() });
  }
  retry() {
    const snap = JSON.parse(this.snap);
    snap.meta = { ...snap.meta, coachStep: this.i };
    snap.rng = (snap.rng + 7919 * (1 + Math.floor(Math.random() * 1e6))) | 0; // fresh dice
    const b = this.battle, onEnd = b.onEnd;
    b.stop();
    b.resume(snap, onEnd);
  }
  // ---- pointer + periodic checks
  frame(t) {
    if (t - this.lastTick > 250) { this.lastTick = t; if (!this.card) this.check({ trigger: 'tick', state: this.battle.state }); }
    const s = this.L.steps[this.i];
    const target = !this.done && !this.card && this.shown && (!this.judging || s?.pointLive) && s?.point ? s.point(this) : null;
    const rect = target ? this.rectOf(target) : null;
    this.placeCoach(rect);
    const paused = !!document.querySelector('#screens .modal');
    if (!rect || (this.battle.playing && !s?.pointLive) || paused) return this.ptr.hide();
    this.ptr.show(rect, s.tip ? (typeof s.tip === 'function' ? s.tip(this) : s.tip) : '');
  }
  // keep the coach panel off whatever it is pointing at
  placeCoach(rect) {
    if (this.el.classList.contains('hidden')) return;
    const h = this.el.offsetHeight, band = 60 + h + 10;
    let top = '';
    if (rect && rect.top < band) {
      const b = document.querySelector('#hud .bottom:not(.away) .bcontent');
      const floor = b ? b.getBoundingClientRect().top : window.innerHeight;
      top = Math.max(rect.top + rect.height + 40, floor - h - 30) + 'px';
    }
    if (this.el.style.top !== top) this.el.style.top = top;
  }
  rectOf(tg) {
    if (tg.sel) return rectOfSel(tg.sel);
    let p = null, size = 30;
    if (tg.unit != null) { const v = this.app.units.get(tg.unit); if (v) { p = this.app.view.toScreen(v.worldPoint(0.5)); size = 38; } }
    else if (tg.hex) p = this.app.view.toScreen(hexWorld(this.battle.state.map, tg.hex.q, tg.hex.r));
    if (!p) return null;
    return { left: p.x - size, top: p.y - size, width: size * 2, height: size * 2, round: true };
  }
}

// ---------------------------------------------------------------- career screens
// opts: { label, steps, onDone(), onSkip() }. A step's until/text/point get (c, coach) where c is
// the career save as it is now; enter(ui) can switch screens.
export class ScreenCoach {
  constructor(app, opts) {
    this.app = app; this.ui = app.career; this.o = opts;
    this.i = 0; this.shown = false;
    this.el = document.createElement('div');
    this.el.className = 'coach panel lcoach scoach hidden';
    this.el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-coach]');
      if (!b) return;
      if (b.dataset.coach === 'next') { play('ui'); this.advance(); }
      if (b.dataset.coach === 'skip') { play('uiBack'); this.stop(); opts.onSkip?.(); }
      if (b.dataset.coach === 'min') { play('ui'); this.el.classList.toggle('min'); }
    });
    appEl().appendChild(this.el);
    this.ptr = new Pointer();
    this.alive = true;
    ScreenCoach.current?.stop();
    ScreenCoach.current = this;
    this.timer = setInterval(() => this.tick(), 250);
    this.raf = () => { if (!this.alive) return; this.frame(); requestAnimationFrame(this.raf); };
    requestAnimationFrame(this.raf);
    this.tick();
  }
  get c() { return K.loadCareer(); }
  get K() { return K; }
  get base() { return this.o.base; }
  // the Mech Lab is open and its draft carries this weapon
  labHas(id) { const L = this.ui._lab; return !!document.querySelector('.lab') && !!L?.draft?.weapons.some((w) => baseId(w[0]) === id); }
  stop() {
    if (!this.alive) return;
    this.alive = false;
    clearInterval(this.timer);
    this.el.remove(); this.ptr.remove();
    if (ScreenCoach.current === this) ScreenCoach.current = null;
  }
  tick() {
    if (!this.alive) return;
    // a battle took over the screen: the coach's job is done
    if (this.app.battle.running) { this.stop(); return; }
    const c = this.c;
    if (!c) { this.stop(); return; }
    for (let guard = 0; guard < 20; guard++) {
      const s = this.o.steps[this.i];
      if (!s) { this.stop(); this.o.onDone?.(); return; }
      if (!this.shown) { this.shown = true; s.enter?.(this.ui, this); this.render(); play('select'); }
      if (s.until && s.until(c, this)) { this.advance(false); continue; }
      return;
    }
  }
  advance(recheck = true) { this.i++; this.shown = false; if (recheck) this.tick(); }
  render() {
    const s = this.o.steps[this.i];
    if (!s) return;
    const c = this.c;
    const text = typeof s.text === 'function' ? s.text(c, this) : s.text;
    const btn = s.next ? `<button class="btn small primary" data-coach="next">${s.next === true ? 'Got it ▸' : esc(s.next)}</button>` : '';
    // a quiet step is just the pointer and its label (e.g. on the briefing, so the text stays readable)
    this.el.classList.toggle('hidden', !!s.quiet);
    this.el.innerHTML = `<div class="row between"><span class="label">${esc(this.o.label)} · ${this.i + 1}/${this.o.steps.length}</span><span class="row" style="gap:6px"><button class="btn small" data-coach="min">▾</button><button class="btn small" data-coach="skip">Skip</button></span></div>
      <div class="ct neon">${esc(s.title)}</div>
      <div class="cx">${text}</div>
      ${btn ? `<div class="actions">${btn}</div>` : '<div class="hint">👆 Do it on the screen to continue.</div>'}`;
  }
  frame() {
    const s = this.o.steps[this.i];
    // keep the panel in front of whatever screen is up now
    if (this.el.parentElement !== appEl()) appEl().appendChild(this.el);
    const t = this.shown && s?.point ? s.point(this.c, this) : null;
    const rect = t?.sel ? rectOfSel(t.sel) : null;
    // never let the panel sit on top of the thing it points at
    // (it sits at the bottom of the screen, and moves under the top bar when the target is low down)
    this.el.classList.toggle('up', !!rect && rect.top + rect.height / 2 > window.innerHeight * 0.5);
    if (!rect || document.querySelector('#screens .modal, .olayer')) return this.ptr.hide();
    this.ptr.show(rect, s.tip ? (typeof s.tip === 'function' ? s.tip(this.c, this) : s.tip) : '');
  }
}
