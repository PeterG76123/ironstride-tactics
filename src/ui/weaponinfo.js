// Weapon info sheet: what a weapon is, how far it reaches, its heat, where it can
// point, and (in battle) exactly why it can or can't fire at the current target.
import { WEAPONS, ammoKey, WEAPON_MODS } from '../data/weapons.js';
import { LOC_NAMES, isLocDestroyed } from '../engine/unit.js';
import { prob2d6 } from '../engine/rng.js';
import { esc } from './hud.js';
import { weaponIcon } from './icons.js';
import { weaponArt } from './weaponart.js';

const CLASS = {
  energy: ['Energy weapon', 'Needs no ammo, so it never runs dry and has nothing to explode. The trade-off is heat.'],
  ballistic: ['Ballistic weapon', 'Fires shells from ammo bins. Usually low heat, but ammo is limited, and a bin can explode if it takes a critical hit or your heat reaches 19+.'],
  missile: ['Missile launcher', 'Fires a volley from ammo bins. A second roll decides how many missiles actually hit (between a quarter and all of them), and the damage is spread over several hit locations.'],
  support: ['Support system', 'Works on its own; you never fire it yourself.'],
};
const BAND_MOD = { short: 0, medium: 2, long: 4 };

// Which way a weapon mounted at `loc` can shoot
export function arcText(loc, rear) {
  if (rear) return 'only backwards (rear arc). Torso twist turns it with the torso.';
  if (loc === 'LA') return 'forward and out to the left side. Twisting the torso swings it one hexside further.';
  if (loc === 'RA') return 'forward and out to the right side. Twisting the torso swings it one hexside further.';
  if (loc === 'LL' || loc === 'RL') return 'forward only. Leg weapons ignore torso twist, and can\'t fire while knocked down.';
  return 'forward only (the 120° front arc). Twisting the torso aims it one hexside left or right.';
}

function rangeRows(d, gunnery) {
  const rows = [];
  const band = (name, a, b) => {
    if (b < a) return;
    const need = Math.max(2, gunnery + BAND_MOD[name] + (d.mod || 0));
    rows.push(`<tr><td>${name[0].toUpperCase() + name.slice(1)}</td><td>${a === b ? a : `${a}–${b}`} hex${b === 1 ? '' : 'es'}</td><td>${BAND_MOD[name] ? '+' + BAND_MOD[name] : '+0'}</td><td>${need}+ <span class="k">(${Math.round(prob2d6(need) * 100)}%)</span></td></tr>`);
  };
  band('short', 1, d.s); band('medium', d.s + 1, d.m); band('long', d.m + 1, d.l);
  return rows.join('');
}

function rangeStrip(d) {
  const cells = [];
  for (let x = 1; x <= d.l; x++) {
    const cls = d.min && x <= d.min ? 'rmin' : x <= d.s ? 'rs' : x <= d.m ? 'rm' : 'rl';
    cells.push(`<i class="${cls}" title="${x} hexes"></i>`);
  }
  return `<div class="wi-strip">${cells.join('')}</div><div class="wi-ticks"><span>1</span><span>${d.l} hexes</span></div>`;
}

// ctx (optional, battle only): { u, i, r (weaponPreview result), target, arc, dist, sinks }
export function weaponInfoHTML(id, ctx = {}) {
  const d = WEAPONS[id];
  const { u, i } = ctx;
  const w = u ? u.weapons[i] : null;
  const loc = w ? w.loc : ctx.loc;
  const rear = w ? w.rear : ctx.rear;
  const gunnery = u ? u.pilot.gunnery : 4;
  const [cls, clsText] = CLASS[d.cls] || ['Weapon', ''];
  const ammoLeft = u && d.ammo ? u.ammo.filter((a) => a.id === ammoKey(id) && !isLocDestroyed(u, a.loc)).reduce((s, a) => s + a.shots, 0) : null;

  const dmg = d.count ? `${d.count} missiles × ${d.dmg} = up to ${d.count * d.dmg}` : `${d.dmg}`;
  const stats = [
    ['Damage', dmg + (d.count ? `<span class="k"> (in groups of ${d.group * d.dmg})</span>` : '')],
    ['Heat per shot', d.heat ? `+${d.heat}` : '0 (runs cold)'],
    ['Range', `${d.min ? `min ${d.min} · ` : ''}${d.s} / ${d.m} / ${d.l} hexes`],
    ['Ammo', d.ammo ? (ammoLeft !== null ? `${ammoLeft} shots left` : `${d.ammo} shots per bin`) : 'None needed'],
    ['Weight', `${d.tons} t · ${d.slots} slot${d.slots > 1 ? 's' : ''}`],
  ];
  if (loc) stats.push(['Mounted', `${LOC_NAMES[loc]}${rear ? ' (rear-facing)' : ''}`]);

  const can = [], cant = [];
  if (d.passive) can.push('Fires automatically at incoming missiles, knocking 4 off their cluster roll (fewer missiles hit you). Uses 1 ammo and 1 heat each time.');
  if (d.mod) can.push(`Pulse: ${d.mod} to the roll you need, so it hits more often.`);
  if (d.wmod) can.push(`Mech Lab mod: ${WEAPON_MODS[d.wmod].label.toLowerCase()} (${WEAPON_MODS[d.wmod].desc}).`);
  if (d.streak) can.push('Lock-on: all missiles hit, or the launcher doesn\'t fire. A miss uses no ammo and makes no heat.');
  if (d.targetHeat) can.push(`Sets the target on fire: +${d.targetHeat} heat to the mech it hits.`);
  if (!d.heat) can.push('Makes no heat, so you can fire it every round.');
  else if (d.heat >= 8) cant.push(`Very hot: +${d.heat} heat per shot. Firing it with other weapons quickly overheats most mechs.`);
  if (d.min) cant.push(`Minimum range ${d.min}: at ${d.min} hexes or closer the shot gets harder (+1 at ${d.min}, +1 more for each hex closer).`);
  cant.push(`Can't reach past ${d.l} hexes.`);
  if (d.ammo) cant.push('Stops firing when its ammo runs out.');
  if (d.explodes) cant.push(`If it takes a critical hit, its capacitor explodes for ${d.explodes} damage inside your mech.`);
  cant.push('Needs a clear line of sight: a hill in the way, or 3+ points of woods between you and the target, blocks it.');

  let now = '';
  if (ctx.r) {
    const r = ctx.r, t = ctx.target;
    let head, body = [];
    if (r.ok) {
      const p = Math.round(prob2d6(r.need) * 100);
      head = `<b class="good">✓ Can fire at ${esc(t.name.toUpperCase())}</b>: needs ${r.need}+ on two dice (${p}%)`;
      body = r.mods.filter((m) => m.v).map((m) => `${esc(m.label)} ${m.v > 0 ? '+' : ''}${m.v}`);
      body = [`Roll needed = ${body.join(', ')}`];
    } else {
      head = `<b class="bad">✖ Can't fire at ${esc(t.name.toUpperCase())}</b>: ${esc(r.reason.toLowerCase())}`;
      const why = {
        'Out of arc': `${esc(t.name)} is in your ${ctx.arc} arc. This weapon fires ${arcText(loc, rear)} Turn toward it when you move, or try the twist buttons.`,
        'Out of range': `${esc(t.name)} is ${ctx.dist} hexes away; this weapon only reaches ${d.l}.`,
        'No line of sight': 'Something blocks the view: a hill, or too much woods in between. Move to get a clear line.',
        'No ammo': 'Every ammo bin for this weapon is empty or destroyed.',
        'Destroyed': `It was knocked out${isLocDestroyed(u, loc) ? ` when the ${LOC_NAMES[loc].toLowerCase()} was destroyed` : ' by a critical hit'}.`,
        'Sensors out': 'Your sensors are destroyed, so no weapon can target anything.',
        'Prone': 'Your mech is knocked down, and leg weapons can\'t fire while prone.',
        'Impossible shot': `All the penalties add up to more than 12, which two dice can't roll. ${r.mods.filter((m) => m.v).map((m) => `${esc(m.label)} ${m.v > 0 ? '+' : ''}${m.v}`).join(', ')}.`,
        'Passive': 'It fires on its own when missiles come in.',
      }[r.reason];
      if (why) body = [why];
    }
    now = `<div class="panel dsec wi-now ${r.ok ? 'ok' : 'no'}"><h3>Right now</h3><div>${head}</div>${body.map((b) => `<div class="hint">${b}</div>`).join('')}
      ${d.heat && u ? `<div class="hint">🔥 Firing it adds +${d.heat} heat. You're at ${u.heat}${u.heatBuild > 0 ? ` (+${u.heatBuild} this round)` : ''}; your sinks remove ${ctx.sinks} a turn.</div>` : ''}</div>`;
  } else if (u) {
    now = '<div class="panel dsec wi-now"><h3>Right now</h3><div class="hint">Pick a target to see whether this weapon can hit it, and the roll it needs.</div></div>';
  }

  return `<div class="wi">
    <div class="wi-head">${weaponIcon(id, 'wic big c-' + d.cls)}<b class="neon">${esc(d.name.toUpperCase())}</b><span class="tag">${cls}</span></div>
    ${weaponArt(id)}
    <div class="wi-badges"><span><b>${d.count ? `${d.dmg}×${d.count}` : d.dmg}</b> dmg</span><span><b>${d.heat ? '+' + d.heat : '0'}</b> heat</span><span><b>${d.l}</b> hex reach</span>${d.ammo ? `<span><b>${d.ammo}</b> shots/t</span>` : '<span><b>∞</b> ammo</span>'}</div>
    <div class="hint">${clsText}</div>
    ${now}
    <div class="panel dsec"><h3>Stats</h3><table class="stats">${stats.map(([k, v]) => `<tr><td class="k">${k}</td><td>${v}</td></tr>`).join('')}</table></div>
    ${d.passive ? '' : `<div class="panel dsec"><h3>Range and accuracy</h3>${rangeStrip(d)}
      <table class="stats wtab"><tr><th>Band</th><th>Distance</th><th>Aim</th><th>${u ? 'Your pilot' : 'Gunnery 4'}</th></tr>${rangeRows(d, gunnery)}</table>
      <div class="hint">Chance shown before other modifiers: movement, terrain, heat and damage all add to the roll.</div></div>`}
    ${loc && !d.passive ? `<div class="panel dsec"><h3>Where it can shoot</h3><div>Fires ${arcText(loc, rear)}</div></div>` : ''}
    <div class="panel dsec"><h3>Good at</h3>${can.length ? `<ul>${can.map((x) => `<li>${x}</li>`).join('')}</ul>` : '<div class="hint">A straightforward weapon with no special tricks.</div>'}
      <h3 style="margin-top:8px">Limits</h3><ul>${cant.map((x) => `<li>${x}</li>`).join('')}</ul></div>
  </div>`;
}
