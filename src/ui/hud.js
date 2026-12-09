// Battle HUD: top bar, roster, unit record card, action panels, tags, floaters, dice, log.
import { WEAPONS } from '../data/weapons.js';
import { LOC_NAMES } from '../engine/unit.js';
import { walkMP, runMP, jumpMP, dissipation, healthFrac, healthRaw, isLocDestroyed } from '../engine/unit.js';
import { PHASES } from '../engine/game.js';
import { prob2d6 } from '../engine/rng.js';
import { settings } from '../settings.js';
import { play } from '../audio.js';
import { gripHTML, refreshPeek } from './drag.js';
import { weaponIcon } from './icons.js';
import { ammoKey } from '../data/weapons.js';

const $ = (sel, el = document) => el.querySelector(sel);
const h = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
export const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export class Hud {
  constructor(app) {
    this.app = app;
    this.el = h(`<div id="hud" class="hidden">
      <div class="topbar">
        <button class="btn icon" data-act="menu" aria-label="Menu">☰</button>
        <div class="phasepill panel"><span class="turn"></span><span class="ph neon"></span><span class="who"></span></div>
        <button class="btn icon" data-act="log" aria-label="Combat log">≡</button>
      </div>
      <div class="roster"></div>
      <div class="log panel hidden"></div>
      <button class="initpill hidden" data-act="initinfo"></button>
      <button class="objpill hidden" data-act="objinfo"></button>
      <div class="terrbtns"><button class="btn icon sm" data-act="terrlabels" aria-label="Show terrain labels">⛰</button><button class="btn icon sm" data-act="terrkey" aria-label="Terrain key">?</button></div>
      <div class="bottom" data-drag="down">${gripHTML()}<div class="bcontent"></div></div>
    </div>`);
    app.appendChild(this.el);
    this.tags = h('<div id="tags"></div>'); app.appendChild(this.tags);
    this.floaters = h('<div id="floaters"></div>'); app.appendChild(this.floaters);
    this.dice = h('<div id="dice"></div>'); app.appendChild(this.dice);
    this.bannerEl = h('<div class="banner hidden"><span></span></div>'); app.appendChild(this.bannerEl);
    // tap a mech: a small card above it with its name and condition (closes itself)
    this.pop = h('<div class="mpop panel hidden"></div>'); this.el.appendChild(this.pop);
    this.popId = null;
    this.handlers = { popclose: () => this.popUnit(null) };
    this.el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-act]');
      if (!b || b.disabled) return;
      const f = this.handlers[b.dataset.act];
      if (f) f(b.dataset.arg, b, e);
    });
    this.tagEls = new Map();
    this.heatHold = new Map(); // unit id -> { heat, build } shown while combat plays out
    this.heatPend = new Map(); // unit id -> heat already in the rules but not yet animated (moves, shots)
    this.declaredHeat = null; // (unit) -> heat of weapons declared but not fired yet
    this.dmgHold = new Map(); // unit id -> { pend: damage points not yet animated, shown: false while a kill is still to be animated }
    this.coolAnim = new Map(); // unit id -> { from, to, t0, ms } heat draining away in the heat phase
    this.coolOf = null; // (u) => heat removed per round (sinks + terrain), set by the battle
    this.heatPlan = null; this.nextPlan = null; // { id, add } heat the player is planning
    this.logOpen = false;
  }
  on(act, fn) { this.handlers[act] = fn; }
  popUnit(id) {
    this.popId = id ?? null; this.popAt = performance.now(); this.pop.dataset.k = '';
    if (this.popId == null) this.pop.classList.add('hidden');
  }
  popHTML(u, playerSide) {
    const hv = this.healthView(u), hp = Math.round(hv.hp * 100), mine = u.side === playerSide;
    const cls = u.tons < 40 ? 'Light' : u.tons < 60 ? 'Medium' : u.tons < 80 ? 'Heavy' : 'Assault';
    const flags = [u.prone ? 'PRONE' : '', u.stranded ? 'STRANDED' : u.shutdown ? 'SHUT DOWN' : '', !u.pilot.conscious ? 'PILOT OUT' : '', u.gyroHits >= 2 ? 'NO GYRO' : ''].filter(Boolean);
    return `<div class="row between"><b class="${mine ? 'neon' : 'neon-m'}">${esc(u.name.toUpperCase())}</b><button class="mpx" data-act="popclose" aria-label="Close">✕</button></div>
      <div class="k">${esc(u.code)} · ${cls} ${u.tons}t · ${mine ? 'Your lance' : 'Hostile'}</div>
      <div class="k">Pilot ${esc(u.pilot.name)} · G${u.pilot.gunnery}/P${u.pilot.piloting}${u.pilot.hits ? ` · wounds ${u.pilot.hits}/6` : ''}</div>
      <div class="mpbar"><i style="width:${hp}%;background:${hpColor(hv.hp)}"></i></div>
      <div class="row between k"><span>Condition ${hp}%</span><span>Heat ${u.heat}</span><span>MP ${walkMP(u)}/${runMP(u)}${jumpMP(u) ? '/' + jumpMP(u) : ''}</span></div>
      ${flags.length ? `<div class="mpflags">${flags.join(' · ')}</div>` : ''}
      <button class="btn small" data-act="details" data-arg="${u.id}">ⓘ Details</button>`;
  }
  show(v) {
    this.el.classList.toggle('hidden', !v);
    this.tags.classList.toggle('hidden', !v);
    if (!v) { this.tags.innerHTML = ''; this.tagEls.clear(); this.floaters.innerHTML = ''; this.dice.innerHTML = ''; this.clearReports(); }
  }
  setTop(turn, phase, who, mine) {
    $('.turn', this.el).textContent = window.innerWidth < 420 ? `R${turn}` : `ROUND ${turn}`;
    $('.ph', this.el).textContent = PHASES[phase] || phase.toUpperCase();
    const w = $('.who', this.el);
    w.textContent = who;
    w.className = 'who ' + (mine ? 'pl' : 'en');
  }
  // Who won initiative this round, always visible under the top-right button
  setInit(ini, side) {
    const el = $('.initpill', this.el);
    if (!ini) { el.classList.add('hidden'); return; }
    const mine = ini.winner === side;
    el.classList.remove('hidden');
    el.classList.toggle('pl', mine); el.classList.toggle('en', !mine);
    el.textContent = mine ? '⚡ Initiative: yours' : 'Initiative: enemy';
  }
  setObjective(st) {
    const el = $('.objpill', this.el);
    if (!st) { el.classList.add('hidden'); return; }
    el.classList.remove('hidden');
    el.textContent = st.short;
  }
  banner(text, cls = 'pl', ms = 1500) {
    const b = this.bannerEl;
    b.className = 'banner ' + cls;
    const s = b.firstElementChild;
    s.textContent = text;
    s.style.animation = 'none'; void s.offsetWidth; s.style.animation = '';
    s.style.animationDuration = ms / 1000 + 's';
    clearTimeout(this._bt);
    this._bt = setTimeout(() => b.classList.add('hidden'), ms);
  }
  toggleLog(force) {
    this.logOpen = force ?? !this.logOpen;
    $('.log', this.el).classList.toggle('hidden', !this.logOpen);
    if (this.logOpen) { const l = $('.log', this.el); l.scrollTop = l.scrollHeight; }
  }
  fillLog(entries) {
    const l = $('.log', this.el);
    l.innerHTML = entries.slice(-120).map((e) => `<div class="${e.cls}">${esc(e.text)}</div>`).join('');
    l.scrollTop = l.scrollHeight;
  }
  addLog(e) {
    const l = $('.log', this.el);
    l.appendChild(h(`<div class="${e.cls}">${esc(e.text)}</div>`));
    while (l.childElementCount > 150) l.firstElementChild.remove();
    l.scrollTop = l.scrollHeight;
  }

  // ---------------------------------------------------------------- roster
  roster(state, side, selId, actable, notes = null) {
    const el = $('.roster', this.el);
    el.innerHTML = state.units.filter((u) => u.side === side).map((u) => {
      const hv = this.healthView(u);
      const hp = Math.round(hv.hp * 100);
      const cls = ['rost', u.id === selId ? 'sel' : '', hv.dead || u.exited ? 'dead' : '', !actable.has(u.id) && !hv.dead ? 'done' : ''].join(' ');
      return `<div class="${cls}" data-act="pick" data-arg="${u.id}" data-unit="${u.id}"><div class="n"><span>${esc(u.name.toUpperCase())}</span><span class="hpt">${u.exited ? 'EXIT' : hv.dead ? 'KIA' : hp + '%'}</span></div>
        <div class="bar hpb"><i style="width:${hp}%;background:${hpColor(hp / 100)}"></i></div>
        <div class="bar heat" data-heat="${u.id}">${this.heatBarHTML()}</div><div class="rst"></div>${notes && notes[u.id] ? `<div class="why ${notes[u.id].ok ? 'ok' : 'no'}">${notes[u.id].ok ? '🎯' : '✖'} ${esc(notes[u.id].text)}</div>` : ''}</div>`;
    }).join('');
    this.rosterState = state;
    el.querySelectorAll('.bar.heat[data-heat]').forEach((b) => this.paintHeat(b, state.units[+b.dataset.heat]));
  }

  // ---------------------------------------------------------------- unit card
  unitCard(u, extra = '') {
    const w = walkMP(u), r = runMP(u), j = jumpMP(u);
    const status = [u.prone ? 'PRONE' : '', u.stranded ? 'STRANDED' : u.shutdown ? 'SHUTDOWN' : '', !u.pilot.conscious ? 'PILOT OUT' : '', u.destroyed ? 'DESTROYED' : ''].filter(Boolean).join(' · ');
    const plan = this.nextPlan && this.nextPlan.id === u.id ? this.nextPlan.add : 0;
    const heatPct = Math.min(100, (u.heat / 30) * 100);
    const buildPct = Math.min(100 - heatPct, (Math.max(0, u.heatBuild) / 30) * 100);
    const planPct = Math.min(100 - heatPct - buildPct, (plan / 30) * 100);
    return `<div class="ucard panel">
      ${dollSVG(u)}
      <div>
        <div class="title"><b class="${u.side ? 'neon-m' : 'neon'}">${esc(u.name.toUpperCase())}</b><span>${esc(u.code)} · ${u.tons}t · ${esc(u.pilot.name)} (G${u.pilot.gunnery}/P${u.pilot.piloting})</span><button class="btn small infobtn" data-act="details" data-arg="${u.id}">ⓘ Details</button></div>
        ${status ? `<div class="label" style="color:var(--red)">${status}</div>` : ''}
        <div class="stats"><span><span class="k">MP</span> ${w}/${r}${j ? '/' + j : ''}</span><span><span class="k">HEAT</span> ${u.heat}${u.heatBuild > 0 ? '+' + u.heatBuild : ''}${plan ? `<span class="plan">+${plan}</span>` : ''}</span><span><span class="k">SINKS</span> ${dissipation(u)}</span><span><span class="k">WOUNDS</span> ${u.pilot.hits}/6</span></div>
        <div class="heatbar"><i style="width:${heatPct}%"></i><s style="left:${heatPct}%;width:${buildPct}%"></s><b style="left:${heatPct + buildPct}%;width:${planPct}%"></b>${[5, 8, 14, 19, 24].map((x) => `<em style="left:${(x / 30) * 100}%"></em>`).join('')}</div>
        ${extra}
      </div></div>`;
  }
  weaponList(u, preview, selected) {
    return `<div class="wlist">${u.weapons.map((w, i) => {
      const def = WEAPONS[w.id];
      if (def.passive) return '';
      const r = preview ? preview.results[i] : null;
      const ok = r ? r.ok : !w.hit && !isLocDestroyed(u, w.loc);
      const on = ok && selected.has(i);
      const p = r && r.ok ? Math.round(prob2d6(r.need) * 100) : null;
      const pc = p === null ? '' : p >= 58 ? 'hi' : p >= 28 ? 'md' : 'lo';
      const ammo = def.ammo ? u.ammo.filter((a) => a.id === ammoKey(w.id)).reduce((s, a) => s + a.shots, 0) : null;
      const dmg = def.count ? `${def.dmg}×${def.count}` : def.dmg;
      return `<div class="wrow ${on ? 'on' : ''} ${ok ? '' : 'off'}" data-act="weapon" data-arg="${i}">
        <span class="ck">${on ? '✓' : ''}</span>
        <span>${weaponIcon(w.id, 'wic c-' + def.cls)}${esc(def.short)}${w.rear ? ' (R)' : ''} <span class="loc">${w.loc}${ammo !== null ? ' · ' + ammo : ''}</span></span>
        <span class="loc">${dmg}dmg</span><span class="loc">+${def.heat}H</span>
        <span class="pct ${pc}">${p !== null ? p + '%' : r && r.reason ? '—' : ''}</span>
        <button class="wi-btn" data-act="winfo" data-arg="${i}" aria-label="About ${esc(def.name)}">i</button>
        ${r && !r.ok && r.reason ? `<span class="why">${esc(r.reason)}</span>` : r && r.ok && on ? `<span class="why">${esc(r.band)} · need ${r.need}+ · ${esc(r.mods.filter((m) => m.v && m.label !== 'Gunnery').map((m) => `${m.label} ${m.v > 0 ? '+' : ''}${m.v}`).join(', '))}</span>` : ''}
      </div>`;
    }).join('')}</div>`;
  }
  // ---------------------------------------------------------------- live heat
  // What a heat bar shows: committed heat, heat already built this round (moves made,
  // weapons declared), plus a preview of what the player is planning right now.
  // Drain a heat bar from `from` down to `to` over `ms`, so cooling reads as cooling
  coolHeat(id, from, to, ms) {
    if (from <= to) { this.coolAnim.delete(id); return; }
    this.coolAnim.set(id, { from, to, t0: performance.now(), ms });
  }
  heatView(u) {
    const ca = this.coolAnim.get(u.id);
    if (ca) {
      const k = Math.min(1, (performance.now() - ca.t0) / ca.ms);
      if (k >= 1) this.coolAnim.delete(u.id);
      else {
        const heat = Math.round(ca.from + (ca.to - ca.from) * (1 - (1 - k) * (1 - k)));
        return { heat, build: 0, plan: 0, total: heat, cooling: true };
      }
    }
    const hold = this.heatHold.get(u.id); // during playback: hold the pre-heat-phase value until its event plays
    const heat = hold ? hold.heat : u.heat;
    // heat only shows once the thing that caused it has happened on screen
    const pend = (this.heatPend.get(u.id) || 0) + (this.declaredHeat ? this.declaredHeat(u) : 0);
    const build = Math.max(0, (hold ? hold.build : Math.max(0, u.heatBuild)) - pend);
    const plan = !hold && this.heatPlan && this.heatPlan.id === u.id ? this.heatPlan.add : 0;
    return { heat, build, plan, total: heat + build + plan };
  }
  // Health as the player should see it: damage only counts once its hit has been animated
  healthView(u) {
    const hold = this.dmgHold.get(u.id);
    if (!hold) return { hp: Math.max(0, healthFrac(u)), dead: u.destroyed };
    const dead = u.destroyed && hold.shown; // the kill only shows once its explosion has played
    return { hp: dead ? 0 : Math.max(0.01, healthRaw(u, hold.pend)), dead };
  }
  heatBarHTML() { return '<i></i><s></s><b></b><u></u>'; }
  paintHeat(bar, u) {
    const v = this.heatView(u);
    const cool = this.coolOf ? this.coolOf(u) : 0;
    const after = Math.max(0, v.total - cool);
    const k = `${v.heat}|${v.build}|${v.plan}|${after}|${!!v.cooling}`;
    if (bar.dataset.k === k) return;
    bar.dataset.k = k;
    const pct = (x) => Math.min(100, (x / 30) * 100);
    const a = pct(v.heat), b = Math.min(100 - a, pct(v.build)), c = Math.min(100 - a - b, pct(v.plan));
    const [i, s, p, m] = bar.children;
    i.style.width = a + '%';
    s.style.left = a + '%'; s.style.width = b + '%';
    p.style.left = a + b + '%'; p.style.width = c + '%';
    // cyan tick: where heat settles once the sinks have cooled the mech at the end of the round
    m.style.left = `calc(${pct(after)}% - 1px)`;
    m.style.display = v.build || v.plan ? '' : 'none';
    bar.classList.toggle('cooling', !!v.cooling);
    bar.classList.toggle('hot', v.total >= 8);
    bar.title = `Heat ${v.heat}/30${v.build ? ` +${v.build} building` : ''}${v.plan ? ` +${v.plan} planned` : ''}${v.build || v.plan ? ` → ${after} after sinks cool it` : ''}`;
  }
  setBottom(html) {
    this.heatPlan = this.nextPlan || null;
    this.nextPlan = null;
    const b = $('.bottom', this.el);
    $('.bcontent', b).innerHTML = html;
    b.classList.remove('away');
    refreshPeek(b);
  }
  // Slide the action panel out of the way while combat plays out
  hideBottom() { $('.bottom', this.el).classList.add('away'); this.heatPlan = null; }

  // Combat report card (stacked, auto-dismissing)
  report(title, lines, cls = 'pl', ms = 3200) {
    if (!this.reports) { this.reports = h('<div id="reports"></div>'); this.app.appendChild(this.reports); }
    const card = h(`<div class="report panel ${cls}"><div class="rt">${title}</div>${lines.map((l) => `<div class="rl">${l}</div>`).join('')}</div>`);
    // sit at the bottom of the screen, or just above the action panel when it is showing
    const b = $('.bottom', this.el);
    const panelUp = b && !this.el.classList.contains('hidden') && !b.classList.contains('away') && b.querySelector('.bcontent')?.childElementCount;
    const top = panelUp ? b.querySelector('.bcontent').getBoundingClientRect().top : window.innerHeight;
    this.reports.style.bottom = Math.max(12, window.innerHeight - top + 10) + 'px';
    this.reports.appendChild(card);
    while (this.reports.childElementCount > 3) this.reports.firstElementChild.remove();
    setTimeout(() => card.classList.add('out'), ms / Math.sqrt(settings.animSpeed));
    setTimeout(() => card.remove(), ms / Math.sqrt(settings.animSpeed) + 500);
  }
  clearReports() { if (this.reports) this.reports.innerHTML = ''; }

  // ---------------------------------------------------------------- tags & floaters
  updateTags(state, view, units, playerSide) {
    this.el.querySelectorAll('.roster .bar.heat[data-heat]').forEach((b) => { const u = state.units[+b.dataset.heat]; if (u) this.paintHeat(b, u); });
    this.el.querySelectorAll('.roster .rost[data-unit]').forEach((r) => {
      const u = state.units[+r.dataset.unit];
      if (!u || u.exited) return;
      const hv = this.healthView(u), hp = Math.round(hv.hp * 100);
      const heat = this.heatView(u).total;
      const k = `${hp}|${hv.dead}|${heat}|${u.shutdown}|${u.stranded}|${u.prone}|${u.pilot.conscious}|${u.gyroHits}`;
      if (r.dataset.k === k) return;
      r.dataset.k = k;
      // status line: heat once it starts to bite, plus anything that stops the mech acting
      const st = r.querySelector('.rst');
      const flags = hv.dead ? [] : [u.stranded ? '<b class="warn">STRANDED</b>' : u.shutdown ? '<b class="bad">SHUTDOWN</b>' : '', !u.pilot.conscious ? '<b class="bad">PILOT KO</b>' : '', u.prone ? '<b class="warn">PRONE</b>' : '', u.gyroHits >= 2 ? '<b class="bad">NO GYRO</b>' : ''].filter(Boolean);
      const hot = !hv.dead && heat >= 5 ? `<span class="${heat >= 14 ? 'bad' : 'warn'}">🔥${heat}</span>` : '';
      st.innerHTML = [hot, ...flags].filter(Boolean).join(' ');
      st.style.display = st.innerHTML ? '' : 'none';
      r.classList.toggle('down', !hv.dead && (u.shutdown || !u.pilot.conscious));
      r.querySelector('.hpt').textContent = hv.dead ? 'KIA' : hp + '%';
      const i = r.querySelector('.hpb > i');
      i.style.width = hp + '%'; i.style.background = hpColor(hp / 100);
      r.classList.toggle('dead', hv.dead);
    });
    for (const u of state.units) {
      let el = this.tagEls.get(u.id);
      const v = units.get(u.id);
      if (!v || u.exited || !v.root.visible) { if (el) el.style.display = 'none'; continue; }
      if (!el) {
        el = h(`<div class="utag ${u.side === playerSide ? 'pl' : 'en'}"><div class="bar"><i></i></div>${u.side === playerSide ? `<div class="bar heat">${this.heatBarHTML()}</div>` : ''}</div>`);
        this.tags.appendChild(el);
        this.tagEls.set(u.id, el);
      }
      const hvw = this.healthView(u), hp = hvw.hp, dead = hvw.dead;
      if (dead) { el.style.display = 'none'; continue; } // wrecks lose their name tag: the kill banner already said it
      const p = view.toScreen(v.worldPoint(1.12));
      if (!p) { el.style.display = 'none'; continue; }
      el.style.display = '';
      el.style.left = p.x + 'px'; el.style.top = p.y + 'px';
      const heatBar = el.querySelector('.bar.heat');
      if (heatBar) this.paintHeat(heatBar, u);
      const hv = this.heatView(u);
      const key = `${u.name}|${hp.toFixed(2)}|${hv.total}|${!!hv.cooling}|${u.prone}|${u.shutdown}|${u.stranded}|${dead}|${u.pilot.conscious}`;
      if (el.dataset.k !== key) {
        el.dataset.k = key;
        const hb = el.querySelector('.bar:not(.heat) > i');
        hb.style.width = hp * 100 + '%';
        hb.style.background = hpColor(hp);
        el.classList.toggle('dead', dead);
      }
    }
    // dice stay clear of the shooter and target while the camera settles
    if (this.diceAvoid && this.dice.firstChild && performance.now() - (this._dpAt || 0) > 120) { this._dpAt = performance.now(); this.placeDice(); }
    // the tap card follows its mech, refreshes as things change, and closes after a few seconds
    if (this.popId != null) {
      const u = state.units[this.popId], v = u && units.get(u.id);
      const gone = !u || u.exited || this.healthView(u).dead || !v || performance.now() - this.popAt > 6000;
      const p = !gone && view.toScreen(v.worldPoint(1.12));
      if (gone || !p) { if (gone) this.popId = null; this.pop.classList.add('hidden'); }
      else {
        const k = `${u.id}|${u.heat}|${u.prone}|${u.shutdown}|${u.pilot.conscious}|${u.pilot.hits}|${this.healthView(u).hp.toFixed(2)}`;
        if (this.pop.dataset.k !== k) { this.pop.dataset.k = k; this.pop.innerHTML = this.popHTML(u, playerSide); }
        this.pop.classList.remove('hidden');
        const w = this.pop.offsetWidth, hgt = this.pop.offsetHeight, W = window.innerWidth;
        this.pop.style.left = Math.max(6, Math.min(W - w - 6, p.x - w / 2)) + 'px';
        // above the mech if it fits, otherwise just below its feet
        const above = p.y - hgt - 26, feet = view.toScreen(v.worldPoint(0)), H = window.innerHeight;
        const off = (feet ? feet.y : p.y) < 40 || p.y > H; // its mech is off screen (camera still panning): wait
        this.pop.style.visibility = off ? 'hidden' : '';
        const top = above >= 96 || !feet ? above : feet.y + 10;
        this.pop.style.top = Math.max(50, Math.min(H - hgt - 6, top)) + 'px';
      }
    }
  }
  floater(view, worldPos, text, cls = 'dmg', secs = 1.4) {
    const p = view.toScreen(worldPos);
    if (!p) return;
    const el = h(`<div class="floater ${cls}">${esc(text)}</div>`);
    el.style.left = p.x + (Math.random() - 0.5) * 30 + 'px';
    el.style.top = p.y + 'px';
    const dur = secs / Math.sqrt(settings.animSpeed);
    el.style.animationDuration = dur + 's';
    this.floaters.appendChild(el);
    setTimeout(() => el.remove(), dur * 1000 + 100);
  }
  // Show a 2d6 result. opts: { sound, tumble (s), hold (ms), words: ['HIT','MISS'] }. Resolves once the dice land.
  showDice(roll, need, label, ok, opts = {}) {
    const manual = settings.diceMode === 'manual';
    if (!settings.showDice && !opts.force) return Promise.resolve();
    if (opts.sound !== false) play('dice', { vol: 0.5 });
    const [yes, no] = opts.words || ['HIT', 'MISS'];
    const box = h(`<div class="dicebox panel"><span class="label">${esc(label)}</span><span class="die">?</span><span class="die">?</span><span class="res">need ${need}+</span></div>`);
    this.dice.innerHTML = '';
    this.dice.appendChild(box);
    this.placeDice();
    clearTimeout(this._dt);
    const dice = box.querySelectorAll('.die');
    const tumble = (opts.tumble ?? (manual ? 0.6 : 0.25)) * 1000 / Math.sqrt(settings.animSpeed);
    return new Promise((res) => {
      const t0 = performance.now();
      const spin = setInterval(() => {
        if (performance.now() - t0 >= tumble) {
          clearInterval(spin);
          dice[0].textContent = roll.a; dice[1].textContent = roll.b;
          dice.forEach((d) => { d.classList.remove('spin'); d.classList.add('roll'); });
          const r = box.querySelector('.res');
          r.className = 'res ' + (ok ? 'ok' : 'no');
          r.textContent = `${roll.total} vs ${need}+ ${ok ? yes : no}`;
          this._dt = setTimeout(() => box.remove(), (opts.hold ?? (manual ? 1300 : 900)) / settings.animSpeed);
          res();
          return;
        }
        dice.forEach((d) => { d.textContent = 1 + Math.floor(Math.random() * 6); d.classList.add('spin'); });
      }, 60);
    });
  }
  // Put the dice where they don't cover the mechs in the exchange: the usual spot (22% down) if it's
  // clear, else just under the top bar or just above the bottom panel, whichever is furthest from them.
  placeDice() {
    const pts = (this.diceAvoid && this.diceAvoid()) || [];
    if (!pts.length) { this.dice.style.top = ''; return; }
    const H = window.innerHeight, W = window.innerWidth;
    const bh = this.dice.offsetHeight || 60, bw = Math.min(W, this.dice.offsetWidth || 260), x0 = (W - bw) / 2, x1 = x0 + bw;
    const panel = this.el.querySelector('.bottom');
    const floor = panel && panel.offsetHeight ? panel.getBoundingClientRect().top : H * 0.7;
    const clear = (top) => Math.min(...pts.map((p) => { // distance from the nearest mech point to the dice box
      const dx = Math.max(x0 - p.x, 0, p.x - x1), dy = Math.max(top - p.y, 0, p.y - (top + bh));
      return Math.hypot(dx, dy);
    }));
    const usual = 0.22 * H;
    if (clear(usual) > 50) { this.dice.style.top = ''; return; }
    const slots = [usual, 58, floor - bh - 10].filter((t) => t >= 54 && t + bh <= Math.max(floor, H * 0.5));
    let best = usual, bs = -1;
    for (const t of slots) { const c = clear(t); if (c > bs) { bs = c; best = t; } }
    this.dice.style.top = best + 'px';
  }
  // Manual dice: wait for the player to tap ROLL (or shake the phone). Resolves 'roll' or 'auto'.
  rollPrompt(label, need, opts = {}) {
    clearTimeout(this._dt);
    const box = h(`<div class="dicebox panel rollask"><span class="label">${esc(label)}</span><span class="die wob">?</span><span class="die wob">?</span><span class="res">need ${need}+</span>
      <button class="btn primary rollbtn">🎲 Roll</button>${opts.volley ? '<button class="btn small autobtn">Auto-roll rest</button>' : ''}</div>`);
    this.dice.innerHTML = '';
    this.dice.appendChild(box);
    this.placeDice();
    play('tick');
    return new Promise((res) => {
      const done = (v) => { this._rollResolve = null; res(v); };
      this._rollResolve = done;
      box.querySelector('.rollbtn').addEventListener('click', () => done('roll'));
      box.querySelector('.autobtn')?.addEventListener('click', () => done('auto'));
      if (!this._shakeHooked && typeof window.DeviceMotionEvent !== 'undefined') {
        this._shakeHooked = true;
        window.addEventListener('devicemotion', (e) => {
          const a = e.accelerationIncludingGravity || e.acceleration;
          if (!a || !this._rollResolve) return;
          const g = Math.hypot(a.x || 0, a.y || 0, a.z || 0);
          if (g > 22) this._rollResolve('roll');
        });
      }
    });
  }
}

export function hpColor(f) { return f > 0.66 ? '#39ff8f' : f > 0.33 ? '#ffd23e' : f > 0 ? '#ff3b5c' : '#555'; }
function locColor(u, loc) {
  if (!(loc in u.struct) || (u.structStart[loc] ?? 0) === 0) return 'rgba(255,255,255,0.05)';
  if (u.struct[loc] <= 0) return '#20222a';
  const a = (u.armor[loc] || 0) + (u.armor[loc + 'R'] || 0), a0 = (u.armorStart[loc] || 0) + (u.armorStart[loc + 'R'] || 0);
  const s = u.struct[loc], s0 = u.structStart[loc];
  if (a > 0) return hpColor(0.34 + 0.66 * (a / Math.max(1, a0)));
  return s / s0 > 0.5 ? '#ff8a3c' : '#ff3b5c';
}
// Simple paper-doll of the 8 locations
export function dollSVG(u) {
  const c = (l) => locColor(u, l);
  const t = (l) => `<title>${LOC_NAMES[l]}: armor ${u.armor[l] ?? 0}${u.armor[l + 'R'] !== undefined ? ' / rear ' + u.armor[l + 'R'] : ''}, structure ${u.struct[l] ?? 0}</title>`;
  return `<svg class="doll" viewBox="0 0 74 92">
    <rect x="29" y="2" width="16" height="12" rx="3" fill="${c('HD')}">${t('HD')}</rect>
    <rect x="25" y="16" width="24" height="30" rx="3" fill="${c('CT')}">${t('CT')}</rect>
    <rect x="11" y="18" width="13" height="26" rx="3" fill="${c('LT')}">${t('LT')}</rect>
    <rect x="50" y="18" width="13" height="26" rx="3" fill="${c('RT')}">${t('RT')}</rect>
    <rect x="1" y="20" width="9" height="34" rx="3" fill="${c('LA')}">${t('LA')}</rect>
    <rect x="64" y="20" width="9" height="34" rx="3" fill="${c('RA')}">${t('RA')}</rect>
    <rect x="21" y="48" width="14" height="42" rx="3" fill="${c('LL')}">${t('LL')}</rect>
    <rect x="39" y="48" width="14" height="42" rx="3" fill="${c('RL')}">${t('RL')}</rect>
  </svg>`;
}
