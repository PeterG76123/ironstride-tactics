// Pilots tab: your roster with levels and skill points, the skill tree screen,
// and the hiring board of recruits who arrive with XP already spent.
import { SKILLS, BRANCHES, TIER_NEED, XP_LEVELS, MAX_LEVEL, levelOf, pointsFree, learnBlock, spentIn, respecCost, has } from '../engine/skills.js';
import { prob2d6 } from '../engine/rng.js';
import { icon } from './icons.js';
import { play } from '../audio.js';
import { esc } from './hud.js';
import * as K from '../career.js';

const cr = (n) => `${Math.round(n).toLocaleString()} cr`;
const pc = (n) => `${Math.round(prob2d6(n) * 100)}%`;

function xpBar(p) {
  const L = levelOf(p.xp || 0);
  if (L >= MAX_LEVEL) return '<div class="mini big"><i style="width:100%;background:var(--amber)"></i></div><div class="k">Max level</div>';
  const a = XP_LEVELS[L], b = XP_LEVELS[L + 1];
  return `<div class="mini big"><i style="width:${((p.xp - a) / (b - a)) * 100}%;background:var(--cyan)"></i></div><div class="k">${(p.xp || 0).toLocaleString()} / ${b.toLocaleString()} XP to level ${L + 1}</div>`;
}
export const perks = (p) => (p.skills || []).filter((id) => !SKILLS[id].stat).map((id) => `<span class="pperk" style="border-color:${BRANCHES[SKILLS[id].b].color}">${icon(SKILLS[id].icon, 'wic')}${esc(SKILLS[id].name)}</span>`).join('');

export function pilotsHTML(c) {
  const full = c.pilots.length >= K.MAX_PILOTS;
  const recruits = c.recruits || [];
  const cheapest = recruits.length ? Math.min(...recruits.map((r) => r.cost)) : 0;
  return `<div class="plist">${c.pilots.map((p) => {
    const free = pointsFree(p);
    return `<div class="pcard panel">
      <div class="ph"><div><b>${esc(p.name)}</b>${p.commander ? ' <span class="tag">you</span>' : p.archetype ? ` <span class="k">${esc(p.archetype)}</span>` : ''}</div><b class="plvl">LV ${levelOf(p.xp || 0)}</b></div>
      ${xpBar(p)}
      <div class="pst"><span><span class="k">Gunnery</span> ${p.gunnery}</span><span><span class="k">Piloting</span> ${p.piloting}</span><span><span class="k">Missions</span> ${p.missions}</span><span><span class="k">Kills</span> ${p.kills}</span></div>
      ${perks(p) ? `<div class="pperks">${perks(p)}</div>` : ''}
      <div class="row" style="gap:6px;margin-top:6px;flex-wrap:wrap"><button class="btn small ${free ? 'primary' : ''}" data-go="tree" data-arg="${p.id}">${free ? `★ ${free} point${free > 1 ? 's' : ''} to spend` : 'Skill tree'}</button>${p.commander ? '' : `<button class="btn small" data-go="dismiss" data-arg="${p.id}">Dismiss</button>`}</div>
    </div>`;
  }).join('')}</div>
    <div class="hint">Pilots earn XP only by fighting (100 for a win, 50 for a loss, 50 per kill). Every level is a skill point to spend in their tree. Lower Gunnery and Piloting numbers are better.</div>
    <div class="row between" style="margin-top:12px"><h3>Hiring board</h3><button class="btn small" data-go="rerecruit">↻ Other pilots</button></div>
    <div class="hint">Recruits come with experience already spent, priced by their XP. New faces arrive after every contract. Barracks: ${c.pilots.length}/${K.MAX_PILOTS}.</div>
    ${full ? `<div class="hint" style="color:var(--amber)">Your barracks are full (${K.MAX_PILOTS} pilots). Dismiss someone to hire.</div>` : recruits.length && c.credits < cheapest ? `<div class="hint" style="color:var(--amber)">The cheapest recruit costs ${cr(cheapest)}; you have ${cr(c.credits)}.</div>` : ''}
    <div class="plist">${recruits.map((r) => {
      const why = full ? 'Barracks full' : c.credits < r.cost ? `Need ${cr(r.cost)}` : null;
      return `<div class="pcard panel recruit">
        <div class="ph"><div><b>${esc(r.name)}</b> <span class="k">${esc(r.archetype)}</span></div><b class="plvl">LV ${r.level}</b></div>
        <div class="pst"><span><span class="k">Gunnery</span> ${r.gunnery}</span><span><span class="k">Piloting</span> ${r.piloting}</span><span><span class="k">Medium shot</span> ${pc(r.gunnery + 2)}</span><span><span class="k">Stay standing</span> ${pc(r.piloting + 1)}</span></div>
        <div class="pperks">${perks(r) || '<span class="k">No perks yet: a blank slate to train your way.</span>'}</div>
        <div class="row between" style="margin-top:6px"><button class="btn small" data-go="rtree" data-arg="${r.id}">View tree</button><div class="row" style="gap:6px">${why ? `<span class="k" style="color:var(--amber)">${why}</span>` : ''}<button class="btn small primary" data-go="hire" data-arg="${r.id}" ${why ? 'disabled' : ''}>Hire · ${cr(r.cost)}</button></div></div>
      </div>`;
    }).join('')}</div>`;
}

// ---------------------------------------------------------------- tree
export class SkillTree {
  constructor(app, ui) { this.app = app; this.ui = ui; this.branch = 'g'; }
  get s() { return this.ui.s; }
  open(pid, back, recruit = null) {
    this.pid = pid; this.back = back; this.recruit = recruit; this.sel = null;
    const p = this.pilot();
    if (p) this.branch = ['g', 'p', 'c'].find((b) => (p.skills || []).some((id) => SKILLS[id].b === b)) || 'g';
    this.render(true);
  }
  pilot() { return this.recruit || K.loadCareer().pilots.find((x) => x.id === this.pid); }
  render(fresh = false) {
    const c = K.loadCareer();
    const p = this.pilot();
    if (!p) return this.back();
    const ro = !!this.recruit;
    const free = ro ? 0 : pointsFree(p);
    const B = this.branch;
    const nodes = Object.entries(SKILLS).filter(([, s]) => s.b === B);
    const rows = [];
    for (const tier of [1, 2, 3, 4]) {
      const inTier = nodes.filter(([, s]) => s.tier === tier);
      const sub = [...new Set(inTier.map(([, s]) => s.row || 0))];
      for (const r of sub) rows.push({ tier, list: inTier.filter(([, s]) => (s.row || 0) === r) });
    }
    const state = (id) => (has(p, id) ? 'own' : ro ? 'lock' : !learnBlock({ ...p, xp: Math.max(p.xp, XP_LEVELS[MAX_LEVEL]) }, id) ? (free ? 'avail' : 'next') : 'lock');
    const sel = this.sel && SKILLS[this.sel] ? this.sel : null;
    const S = sel ? SKILLS[sel] : null;
    const block = sel && !ro ? learnBlock(p, sel) : null;
    const col = BRANCHES[B].color;
    this.s.set(`<div class="screen scroll ${fresh ? '' : 'noanim'}"><div class="sheet panel tree">
      <div class="row between"><div><div class="label">${ro ? `RECRUIT · ${esc(p.archetype)}` : 'SKILL TREE'}</div><h2 class="neon">${esc(p.name.toUpperCase())}</h2><div class="k">Level ${levelOf(p.xp || 0)} · G${p.gunnery}/P${p.piloting}${ro ? ` · ${cr(p.cost)}` : ''}</div></div><button class="btn small" data-go="back">Back</button></div>
      ${ro ? '' : `<div class="tpoints ${free ? 'on' : ''}">${free ? `★ ${free} skill point${free > 1 ? 's' : ''} to spend` : 'No points to spend'}</div>${xpBar(p)}`}
      <div class="seg tabs tbr">${Object.entries(BRANCHES).map(([k, b]) => `<button class="btn small ${k === B ? 'on' : ''}" data-go="branch" data-arg="${k}" style="${k === B ? `border-color:${b.color};color:${b.color}` : ''}">${b.name} <span class="k">${spentIn(p, k)}</span></button>`).join('')}</div>
      <div class="hint" style="text-align:center">${esc(BRANCHES[B].blurb)} Tier 2 needs 1 point here, tier 3 needs 2, tier 4 needs 4. Where two sit side by side with "or", pick one.</div>
      <div class="tgrid" style="--bc:${col}">${rows.map((r, i) => `<div class="trow ${i ? 'link' : ''}"><span class="ttier">T${r.tier}</span>${r.list.map(([id, s], j) => `${j && s.group ? '<span class="tor">or</span>' : ''}<button class="tnode ${state(id)} ${sel === id ? 'sel' : ''}" data-go="node" data-arg="${id}"><span class="thex">${icon(s.icon)}</span><span class="tname">${esc(s.name)}</span></button>`).join('')}</div>`).join('')}</div>
      ${S ? `<div class="tinfo panel"><div class="row between"><b style="color:${col}">${esc(S.name)}</b><span class="k">${BRANCHES[S.b].name} · tier ${S.tier}</span></div><div class="brief" style="font-size:14px;margin:4px 0">${esc(S.desc)}</div>
        ${has(p, sel) ? '<div class="good">Learned ✓</div>' : ro ? '' : block ? `<div class="k" style="color:var(--amber)">${esc(block)}</div>` : '<button class="btn primary" data-go="learn">Learn · 1 point</button>'}</div>` : '<div class="hint" style="text-align:center">Tap a node to see what it does.</div>'}
      ${ro || !(p.skills || []).length ? '' : `<div class="actions flow"><button class="btn small danger" data-go="respec" ${c.credits >= respecCost(p) ? '' : 'disabled'}>Retrain (refund all points) · ${cr(respecCost(p))}</button></div>`}
    </div></div>`, {
      back: () => this.back(),
      branch: (b) => { this.branch = b; this.sel = null; play('ui'); this.render(); },
      node: (id) => { this.sel = id; play('ui'); this.render(); },
      learn: () => {
        const err = K.learn(K.loadCareer(), p.id, sel);
        if (err) { play('error'); this.app.hud.banner(err.toUpperCase().slice(0, 50), 'en', 1800); return; }
        play('confirm'); this.app.hud.banner(`${SKILLS[sel].name.toUpperCase()} LEARNED`, 'pl', 1300);
        this.render();
      },
      respec: () => this.s.confirm(`Retrain ${p.name}?`, `All ${(p.skills || []).length} skill points come back to spend again. Costs ${cr(respecCost(p))}. XP and level are kept.`, () => { const e = K.respec(K.loadCareer(), p.id); if (e) play('error'); this.render(); }, () => this.render()),
    });
  }
}
