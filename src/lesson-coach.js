// Runs one academy lesson inside a battle: title card, coach panel, an on-screen
// pointer at whatever the step is about, and a result card that explains what the
// player just did (with "Try again" rewinding to the moment the step began).
import { LESSONS, PLANNED, lessonById } from './lessons.js';
import { offsetToAxial } from './engine/hex.js';
import { getHex, arcOf, weaponPreview, reachable, lineOfSight } from './engine/rules.js';
import { distance } from './engine/hex.js';
import { hexWorld } from './render/board.js';
import { settings, saveSettings } from './settings.js';
import { play } from './audio.js';
import { esc } from './ui/hud.js';
import { gripHTML, refreshPeek } from './ui/drag.js';
import * as K from './career.js';

const appEl = () => document.getElementById('app');
const lessonNo = (L) => LESSONS.indexOf(L) + 1;

export class LessonCoach {
  constructor(app, battle, lessonId, startStep = 0, retry = false) {
    this.app = app; this.battle = battle;
    this.L = lessonById(lessonId);
    this.i = startStep;
    this.shown = false; this.judging = false;
    this.hold = null; this.card = null;
    this.lastPrompt = null;
    this.myAct = {};
    // coach panel (slides up out of the way by its grip, like the other popups)
    this.el = document.createElement('div');
    this.el.className = 'coach panel lcoach';
    this.el.dataset.drag = 'up';
    this.el.classList.add('hidden');
    this.el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-coach]');
      if (!b) return;
      const k = b.dataset.coach;
      if (k === 'next') { play('ui'); this.advance(); }
      if (k === 'quit') { play('uiBack'); this.quit(); }
    });
    appEl().appendChild(this.el);
    // pointer: a pulsing ring around the target plus a bouncing arrow
    this.ptr = document.createElement('div');
    this.ptr.className = 'lptr hidden';
    this.ptr.innerHTML = '<div class="ring"></div><div class="arrow">▼</div><div class="tip"></div>';
    this.mountPtr();
    this.alive = true;
    this.lastTick = 0;
    const loop = (t) => { if (!this.alive) return; this.frame(t); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
    if (!retry) this.introCard();
  }
  // The pointer lives in the top screen layer so it can point inside info panels too
  // (that layer gets rebuilt by screen changes, so re-attach when needed).
  mountPtr() { const host = document.getElementById('screens') || appEl(); if (this.ptr.parentElement !== host) host.appendChild(this.ptr); }
  // Let the player roll their own dice for one lesson (restored afterwards)
  manualDice(on) {
    if (on) { if (this.prevDice === undefined) this.prevDice = settings.diceMode; settings.diceMode = 'manual'; }
    else if (this.prevDice !== undefined) { settings.diceMode = this.prevDice; this.prevDice = undefined; }
  }
  destroy() {
    this.manualDice(false);
    this.alive = false;
    this.el.remove(); this.ptr.remove();
    this.card?.remove();
    this.app.board.setGuide(null);
  }

  // ---------------------------------------------------------------- helpers for lesson steps
  me() { return this.battle.state.units.find((u) => u.side === 0); }
  foe() { return this.battle.state.units.find((u) => u.side === 1); }
  hex(col, row) { return offsetToAxial(col, row); }
  terrainAt(u) { return getHex(this.battle.state.map, u.q, u.r).t; }
  arcAfter() { const d = this.battle.ui?.dest; return d ? arcOf(d.f, d, this.foe()) : null; }
  cameraMoved() {
    const r = this.app.view.rig, c = this.cam0;
    if (!c) return false;
    return Math.abs(r.yawGoal - c.yaw) > 0.25 || Math.abs(r.distGoal - c.dist) > 2.5 || r.goal.distanceTo(c.goal) > 2;
  }
  // A walkable hex with a clear view of the enemy (fewest trees in the way, then closest)
  losHex() {
    if (this.losCache && this.losCache.i === this.i) return this.losCache.h;
    const st = this.battle.state, u = this.me(), e = this.foe();
    let best = null, bs = -1e9;
    for (const [, nodes] of reachable(st, u, 'walk').dests) {
      const n = nodes[0];
      if (n.q === u.q && n.r === u.r) continue;
      const los = lineOfSight(st, u, e, n, e);
      if (!los.ok) continue;
      const s = -(los.woods + (los.targetWoods || 0)) * 3 - distance(n, u) * 0.4 - Math.abs(distance(n, e) - 5) * 0.3;
      if (s > bs) { bs = s; best = { q: n.q, r: n.r }; }
    }
    this.losCache = { i: this.i, h: best || { q: u.q, r: u.r } };
    return this.losCache.h;
  }
  // Undo the automatic best-twist so the player can do it themselves
  untwist() {
    const b = this.battle, ui = b.ui;
    if (!ui || ui.phase !== 'weapons' || ui.target == null) return;
    ui.twist = 0;
    ui.preview = weaponPreview(b.state, b.state.units[ui.unit], b.state.units[ui.target], 0);
    ui.weapons = new Set(ui.preview.results.filter((r) => r.ok).map((r) => r.i));
    b.renderWeapons();
  }
  selectAllWeapons() {
    const b = this.battle, ui = b.ui;
    if (!ui || ui.phase !== 'weapons' || ui.target == null) return;
    const pv = weaponPreview(b.state, b.state.units[ui.unit], b.state.units[ui.target], ui.twist || 0);
    ui.preview = pv;
    ui.weapons = new Set(pv.results.filter((r) => r.ok).map((r) => r.i));
    b.renderWeapons();
  }

  // ---------------------------------------------------------------- flow
  check(ctx) {
    if (!this.alive || !ctx) return;
    if (ctx.trigger === 'prompt') this.lastPrompt = ctx;
    if (ctx.trigger === 'action') { this.lastPrompt = null; this.myAct[ctx.action.type] = ctx.action; } // the player's own last move / attack / strike
    if (this.card) return;
    for (let guard = 0; guard < 30; guard++) {
      const s = this.L.steps[this.i];
      if (!s) { this.complete(); return; }
      if (!this.shown) {
        if (s.when && !s.when(ctx, this)) return;
        this.show(s);
      }
      if (this.judging) {
        // moves are judged as soon as they play; attacks only once the whole phase has resolved
        // (that may come after the enemy declares, depending on initiative)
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
    if (s.judge) this.snap = JSON.stringify(this.battle.state); // "Try again" comes back to exactly here
    const r = this.app.view.rig;
    this.cam0 = { yaw: r.yawGoal, dist: r.distGoal, goal: r.goal.clone() };
    s.enter?.(this);
    this.renderPanel(s);
    play('select');
  }
  advance(recheck = true) {
    this.i++; this.shown = false; this.judging = false;
    this.app.board.setGuide(null);
    if (recheck) this.check(this.lastPrompt || { trigger: 'tick' });
  }
  renderPanel(s, waiting = false) {
    const n = this.i + 1, N = this.L.steps.length;
    const text = typeof s.text === 'function' ? s.text(this) : s.text;
    const btn = s.next ? `<button class="btn small primary" data-coach="next">${s.next === true ? 'Got it ▸' : esc(s.next)}</button>` : '';
    this.el.classList.remove('hidden', 'min');
    this.el.innerHTML = `<div class="row between"><span class="label">Lesson ${lessonNo(this.L)} · step ${n}/${N}</span><button class="btn small" data-coach="quit">✕ Quit</button></div>
      <div class="ct neon">${esc(s.title)}</div>
      <div class="cx">${text}</div>
      ${waiting ? '<div class="hint">Watch what happens…</div>' : btn ? `<div class="actions">${btn}</div>` : '<div class="hint">👆 Do it on the screen to continue.</div>'}${gripHTML()}`;
    refreshPeek(this.el);
    const g = s.guide ? s.guide(this) : null;
    this.app.board.setGuide(g ? g.q : null, g ? g.r : null);
  }

  // ---------------------------------------------------------------- cards (pause the battle while up)
  openCard(html, actions) {
    this.card?.remove();
    this.el.classList.add('hidden');
    this.ptr.classList.add('hidden');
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
  introCard() {
    const L = this.L;
    this.openCard(`<div class="label">Tutorial · Lesson ${lessonNo(L)} of ${LESSONS.length}</div><h2 class="neon">${esc(L.title)}</h2>
      <p class="brief">${L.blurb}</p>
      <div class="label" style="margin-top:6px">You will</div><ul class="learn">${L.learn.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
      <div class="actions"><button class="btn" data-l="quit">Academy</button><button class="btn primary" data-l="go">Start ▸</button></div>`,
    { go: () => { this.closeCard(); this.check(this.lastPrompt || { trigger: 'tick' }); }, quit: () => this.quit() });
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
    snap.meta = { ...snap.meta, lessonStep: this.i, lessonRetry: true };
    snap.rng = (snap.rng + 7919 * (1 + Math.floor(Math.random() * 1e6))) | 0; // fresh dice, or a missed roll would just repeat
    const b = this.battle, onEnd = b.onEnd;
    b.stop();
    b.resume(snap, onEnd);
  }
  complete() {
    const L = this.L, next = LESSONS[LESSONS.indexOf(L) + 1];
    const paid = markDone(L.id);
    play('phase');
    this.openCard(`<div class="lres good">★</div><div class="label">Lesson ${lessonNo(L)} complete</div><h2 class="neon">${esc(L.title)}</h2>
      <p class="brief">${L.outro}</p>${paid ? `<p class="brief"><b class="pay">+${K.TRAINING_PAY.toLocaleString()} cr</b> training bonus paid to your career account.</p>` : ''}
      <div class="actions"><button class="btn" data-l="academy">Academy</button>${next ? '<button class="btn primary" data-l="next">Next lesson ▸</button>' : ''}</div>`,
    { academy: () => openAcademy(this.app), next: () => startLesson(this.app, next.id) });
  }
  quit() { openAcademy(this.app); }

  // ---------------------------------------------------------------- pointer + periodic checks
  frame(t) {
    if (t - this.lastTick > 250) { this.lastTick = t; if (!this.card) this.check({ trigger: 'tick', state: this.battle.state }); }
    const s = this.L.steps[this.i];
    const target = !this.card && this.shown && (!this.judging || s?.pointLive) && s?.point ? s.point(this) : null;
    const rect = target ? this.rectOf(target) : null;
    this.placeCoach(rect);
    this.mountPtr();
    const paused = !!document.querySelector('#screens .modal');
    if (!rect || (this.battle.playing && !s?.pointLive) || paused) { this.ptr.classList.add('hidden'); return; }
    this.ptr.classList.remove('hidden');
    const pad = 6;
    const [ring, arrow, tip] = this.ptr.children;
    Object.assign(ring.style, { left: rect.left - pad + 'px', top: rect.top - pad + 'px', width: rect.width + pad * 2 + 'px', height: rect.height + pad * 2 + 'px', borderRadius: rect.round ? '50%' : '12px' });
    const above = rect.top > 120;
    arrow.textContent = above ? '▼' : '▲';
    arrow.style.left = rect.left + rect.width / 2 + 'px';
    arrow.style.top = (above ? rect.top - pad - 34 : rect.top + rect.height + pad + 4) + 'px';
    // short label next to the arrow (e.g. "Tap Close") so it reads even when the coach is covered
    const label = s.tip ? (typeof s.tip === 'function' ? s.tip(this) : s.tip) : '';
    tip.textContent = label;
    tip.style.display = label ? '' : 'none';
    if (label) {
      const half = tip.offsetWidth / 2 + 8;
      const x = Math.min(window.innerWidth - half, Math.max(half, rect.left + rect.width / 2));
      tip.style.left = x + 'px';
      tip.style.top = (above ? rect.top - pad - 62 : rect.top + rect.height + pad + 34) + 'px';
    }
  }
  // Keep the coach panel off whatever it is pointing at: drop it above the bottom panel
  // when the target is up in the top band where the panel normally sits.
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
    if (tg.sel) {
      const el = [...document.querySelectorAll(tg.sel)].find((x) => { const r = x.getBoundingClientRect(); return r.width > 0 && r.height > 0; });
      if (!el) return null;
      const r = el.getBoundingClientRect();
      if (r.bottom < 0 || r.top > window.innerHeight - 4) return null; // e.g. its panel is tucked away
      return { left: r.left, top: r.top, width: r.width, height: r.height };
    }
    let p = null, size = 30;
    if (tg.unit != null) { const v = this.app.units.get(tg.unit); if (v) { p = this.app.view.toScreen(v.worldPoint(0.5)); size = 38; } }
    else if (tg.hex) p = this.app.view.toScreen(hexWorld(this.battle.state.map, tg.hex.q, tg.hex.r));
    if (!p) return null;
    return { left: p.x - size, top: p.y - size, width: size * 2, height: size * 2, round: true };
  }
}

// ---------------------------------------------------------------- progress
function markDone(id) {
  const done = new Set(settings.lessonsDone || []);
  done.add(id);
  settings.lessonsDone = [...done];
  let paid = false;
  if (LESSONS.every((l) => done.has(l.id))) {
    settings.trainingDone = true;
    const c = K.loadCareer();
    if (c) paid = K.payTraining(c);
  }
  saveSettings();
  return paid;
}

// ---------------------------------------------------------------- academy menu
// Lessons with no battle (career basics): a short series of cards
function cardsLesson(app, L, i = 0) {
  const c = L.cards[i], last = i === L.cards.length - 1;
  app.screens.set(`<div class="modal"><div class="panel lcardpanel"><div class="label">Tutorial · Lesson ${lessonNo(L)} · ${i + 1}/${L.cards.length}</div>
    <h2 class="neon">${esc(c.title)}</h2><div class="brief">${c.text}</div>
    <div class="actions"><button class="btn" data-go="${i ? 'prev' : 'quit'}">${i ? '◀ Back' : 'Academy'}</button><button class="btn primary" data-go="${last ? 'done' : 'next'}">${last ? 'Finish ✓' : 'Next ▸'}</button></div></div></div>`, {
    prev: () => cardsLesson(app, L, i - 1), next: () => cardsLesson(app, L, i + 1), quit: () => openAcademy(app),
    done: () => {
      const paid = markDone(L.id), next = LESSONS[LESSONS.indexOf(L) + 1];
      app.screens.set(`<div class="modal"><div class="panel lcardpanel"><div class="lres good">★</div><div class="label">Lesson ${lessonNo(L)} complete</div><h2 class="neon">${esc(L.title)}</h2>
        <p class="brief">${L.outro}</p>${paid ? `<p class="brief"><b class="pay">+${K.TRAINING_PAY.toLocaleString()} cr</b> training bonus paid to your career account.</p>` : ''}
        <div class="actions"><button class="btn primary" data-go="academy">Academy</button>${next ? '<button class="btn" data-go="nextl">Next lesson ▸</button>' : ''}</div></div></div>`,
      { academy: () => openAcademy(app), nextl: () => startLesson(app, next.id) });
    },
  });
}
export function startLesson(app, id) {
  const L = lessonById(id);
  if (L.cards) { app.battle.stop(); app.showBackdrop(true); return cardsLesson(app, L); }
  app.battle.stop();
  // if the battle ends (e.g. the target is destroyed) while a lesson card is up, let the card finish the job
  app.startBattle(L.config(), () => { if (!app.battle.tutorial?.card) openAcademy(app); });
}
export function openAcademy(app, back) {
  if (back) app.academyBack = back;
  app.battle.stop();
  app.showBackdrop(true);
  const done = new Set(settings.lessonsDone || []);
  const nextUp = LESSONS.find((l) => !done.has(l.id));
  app.screens.set(`<div class="screen scroll"><div class="sheet panel">
    <div class="row between"><div><div class="label">Training academy</div><h2 class="neon">Tutorial</h2></div><button class="btn small" data-go="back">Back</button></div>
    <p class="hint">Short lessons, one feature each. Every lesson points out what to look at, lets you try it, and explains what happened, good or bad.</p>
    <div class="lessons">${LESSONS.map((L, i) => `<div class="lesson panel ${done.has(L.id) ? 'done' : ''} ${L === nextUp ? 'next' : ''}" data-go="lesson" data-arg="${L.id}">
        <div class="ln">${done.has(L.id) ? '✓' : i + 1}</div><div><b>${esc(L.title)}</b><div class="hint">${esc(L.blurb)}</div></div></div>`).join('')}
      ${PLANNED.map((t, i) => `<div class="lesson panel soon"><div class="ln">${LESSONS.length + i + 1}</div><div><b>${esc(t)}</b><div class="hint">Coming soon</div></div></div>`).join('')}
    </div>
    <div class="lesson panel" data-go="practice"><div class="ln">⚔</div><div><b>Practice battle</b><div class="hint">The guided one-on-one against a training drone, with tips along the way.</div></div></div>
  </div></div>`, {
    back: () => (app.academyBack ? app.academyBack() : app.screens.title()),
    lesson: (id) => startLesson(app, id),
    practice: () => app.career.training(),
  });
}
