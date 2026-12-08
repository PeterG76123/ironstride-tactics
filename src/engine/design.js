// Mech Lab rules: custom loadouts per owned mech. A design overrides the stock
// weapons, ammo, heat sinks, jump jets and armor, and can carry mech-wide
// upgrades. Everything is checked against tonnage and critical slots.
import { MECHS } from '../data/mechs.js';
import { WEAPONS, WEAPON_MODS, weaponPrice, ammoPrice, baseId, ammoKey } from '../data/weapons.js';
import { LOCS, LOC_NAMES, SLOT_COUNT, structureFor, engineTons, jetTons, fixedSlots } from './unit.js';

export const UPGRADES = {
  cryo: { name: 'Cryo sinks', icon: 'tension-snowflake', cost: 0.2, desc: 'Every heat sink you add removes 2 heat instead of 1, but takes 3 slots instead of 1.' },
  ferro: { name: 'Ferro-lattice frame', icon: 'energy-shield', cost: 0.15, slots: 14, desc: 'Halves the weight of the internal frame (saves about 5% of the mech\'s tonnage). Takes 14 slots.' },
  weave: { name: 'Weave armor', icon: 'energy-shield', cost: 0.12, slots: 14, desc: '18 armor points per ton instead of 16 (about 12% more armor for the weight). Takes 14 slots.' },
  tcomp: { name: 'Targeting computer', icon: 'targeting', cost: 0.25, desc: '−1 to hit with lasers, ion cannons, autocannons and guns (not missiles). Weighs 1 t per 4 t of those weapons.' },
  gyro: { name: 'Gyro stabiliser', icon: 'meditation', cost: 0.08, tons: 1, slots: 1, desc: '−1 on every piloting roll: fewer falls, easier to stand up.' },
  flush: { name: 'Coolant flush', icon: 'heat-haze', cost: 0.06, tons: 1, slots: 1, desc: 'Once per battle, if heat reaches 14 or more, it dumps 8 heat automatically.' },
};
export const ARMOR_PRICE = 5000; // per ton
export const CORE_SINK_TONS = 0.5; // weight saved by stripping one of the engine's 10 built-in sinks
export const CORE_SINK_PRICE = 2000;
// engine price by rating: bigger cores cost a lot more
export const enginePrice = (rating) => Math.round((rating * rating * 1.2) / 1000) * 1000;
// walking speeds a chassis can be refitted to (engine rating = walk x tons, max 400)
export function engineRange(chassis) {
  const m = MECHS[chassis];
  return [Math.max(2, m.walk - 2), Math.max(m.walk, Math.min(m.walk + 3, Math.floor(400 / m.tons)))];
}
export const SINK_PRICE = 4000;
export const JET_PRICE = 6000;
export const LABOUR = 0.03; // of the chassis price, per refit

// A stock design as an editable object
export function defaultDesign(chassis) {
  const d = MECHS[chassis];
  const a = analyze(chassis, { weapons: d.weapons.map((w) => [...w]), ammo: { ...(d.ammo || {}) }, sinks: d.sinks, jump: d.jump, armor: 0, upgrades: [] }, true);
  return { weapons: d.weapons.map((w) => [w[0], w[1], !!w[2]]), ammo: { ...(d.ammo || {}) }, sinks: d.sinks, jump: d.jump, walk: d.walk, armor: a.stockArmorTons, upgrades: [] };
}
// older saved designs predate engine choice: they run the stock engine
export const designOf = (m) => (m.design ? { ...m.design, walk: m.design.walk ?? MECHS[m.chassis].walk } : defaultDesign(m.chassis));
const has = (D, k) => (D.upgrades || []).includes(k);
const directTons = (D) => D.weapons.reduce((s, [id]) => s + (['energy', 'ballistic'].includes(WEAPONS[id].cls) && !WEAPONS[id].passive ? WEAPONS[id].tons : 0), 0);
export const upgradeTons = (D, k) => (k === 'tcomp' ? Math.ceil(directTons(D) / 4) : UPGRADES[k].tons || 0);
export const upgradeSlots = (D, k) => (k === 'tcomp' ? upgradeTons(D, k) : UPGRADES[k].slots || 0);

// Tonnage, slots and armor of a design, plus everything wrong with it.
export function analyze(chassis, D, stock = false) {
  const m = MECHS[chassis];
  const walk = D.walk ?? m.walk;
  const rating = walk * m.tons;
  const st = structureFor(m.tons);
  const maxArmor = LOCS.reduce((s, l) => s + (!m.arms && (l === 'LA' || l === 'RA') ? 0 : l === 'HD' ? 9 : st[l] * 2), 0);
  const frame = 0.5 * Math.round(m.tons * 0.2);
  const parts = {
    frame: has(D, 'ferro') ? Math.ceil(frame) / 2 : frame,
    engine: engineTons(rating), gyro: Math.ceil(rating / 100), cockpit: 3,
    sinks: Math.max(0, D.sinks - 10) - Math.max(0, 10 - D.sinks) * CORE_SINK_TONS, jets: D.jump * jetTons(m.tons),
    weapons: D.weapons.reduce((s, [id]) => s + WEAPONS[id].tons, 0),
    ammo: Object.values(D.ammo || {}).reduce((s, t) => s + t, 0),
    upgrades: (D.upgrades || []).reduce((s, k) => s + upgradeTons(D, k), 0),
  };
  const fixed = Object.values(parts).reduce((s, v) => s + v, 0);
  const ppt = has(D, 'weave') ? 18 : 16;
  const stockArmorTons = stock ? Math.min(Math.max(0, Math.floor((m.tons - fixed) * 2) / 2), Math.ceil((maxArmor / ppt) * 2) / 2) : 0;
  const armorTons = stock ? stockArmorTons : D.armor;
  const armorPts = Math.min(maxArmor, Math.round(armorTons * ppt));
  const maxArmorTons = Math.ceil((maxArmor / ppt) * 2) / 2;
  const used = fixed + armorTons;
  // slots: weapons go where they're mounted; everything else fills free space
  const free = {}, wslots = {};
  for (const l of LOCS) { const arms = m.arms || (l !== 'LA' && l !== 'RA'); free[l] = arms ? SLOT_COUNT[l] - fixedSlots(l, m.arms).length : 0; wslots[l] = 0; }
  const errors = [], warns = [];
  for (const [id, loc] of D.weapons) {
    if (!m.arms && (loc === 'LA' || loc === 'RA')) { errors.push(`The ${m.name} has no arms: move the ${WEAPONS[id].short} to the torso.`); continue; }
    wslots[loc] += WEAPONS[id].slots;
  }
  for (const l of LOCS) if (wslots[l] > free[l]) errors.push(`${LOC_NAMES[l]} is full: its weapons need ${wslots[l]} slots, it has ${free[l]}.`);
  const flex = {
    ammo: parts.ammo, jets: D.jump, sinks: Math.max(0, D.sinks - 10) * (has(D, 'cryo') ? 3 : 1),
    upgrades: (D.upgrades || []).reduce((s, k) => s + upgradeSlots(D, k), 0),
  };
  const flexNeed = Object.values(flex).reduce((s, v) => s + v, 0);
  const flexFree = LOCS.reduce((s, l) => s + Math.max(0, free[l] - wslots[l]), 0);
  if (flexNeed > flexFree) errors.push(`Not enough free slots: ammo, heat sinks, jump jets and upgrades need ${flexNeed}, only ${flexFree} are left after the weapons.`);
  if (used > m.tons + 1e-6) errors.push(`Overweight: ${fmt(used)} t of ${m.tons} t. Shed ${fmt(used - m.tons)} t (less armor, or a lighter weapon).`);
  if (D.jump > walk) errors.push(`Jump jets can't exceed walking speed (${walk}): remove ${D.jump - walk} jet${D.jump - walk > 1 ? 's' : ''} or fit a bigger engine.`);
  if (D.sinks < 0) errors.push("Heat sinks can't go below zero.");
  const [wMin, wMax] = engineRange(chassis);
  if (walk < wMin || walk > wMax) errors.push(`This chassis takes engines from walk ${wMin} to walk ${wMax}.`);
  if (D.sinks < 10) warns.push(`Only ${D.sinks} heat sink${D.sinks === 1 ? '' : 's'}: moving makes heat too (walk +1, run +2, jump at least +3), so even cold weapons can overheat you.`);
  const mounted = new Set(D.weapons.map(([id]) => ammoKey(id)));
  for (const [id, t] of Object.entries(D.ammo || {})) if (t > 0 && !mounted.has(id)) errors.push(`${t} t of ${WEAPONS[id].short} ammo but no ${WEAPONS[id].short} mounted. Sell the ammo.`);
  for (const id of mounted) if (WEAPONS[id].ammo && !(D.ammo?.[id] > 0)) warns.push(`The ${WEAPONS[id].short} has no ammo, so it can't fire.`);
  if (armorPts < maxArmor * 0.4) warns.push(`Armor is very thin (${armorPts} of ${maxArmor} points).`);
  const heat = D.weapons.reduce((s, [id]) => s + (WEAPONS[id].passive ? 0 : WEAPONS[id].heat), 0);
  const diss = Math.min(10, D.sinks) + Math.max(0, D.sinks - 10) * (has(D, 'cryo') ? 2 : 1);
  return { walk, rating, parts, used, max: m.tons, spare: m.tons - used, armorTons, armorPts, maxArmor, maxArmorTons, ppt, free, wslots, flexNeed, flexFree, errors, warns, heat, diss, stockArmorTons };
}
const fmt = (n) => (Math.round(n * 2) / 2).toString();

// What a design is worth in parts (for refit quotes and resale)
function partsList(chassis, D) {
  const out = new Map();
  const add = (k, v) => out.set(k, (out.get(k) || 0) + v);
  for (const [id] of D.weapons) add('w:' + id, 1);
  for (const [id, t] of Object.entries(D.ammo || {})) add('a:' + id, t);
  add('sink', Math.max(0, D.sinks - 10));
  add('coresink', Math.min(10, D.sinks));
  add('engine:' + (D.walk ?? MECHS[chassis].walk) * MECHS[chassis].tons, 1);
  add('jet', D.jump);
  add('armor', D.armor);
  for (const k of D.upgrades || []) add('u:' + k, 1);
  return out;
}
function unitPrice(chassis, k, chassisPrice) {
  if (k.startsWith('w:')) return weaponPrice(k.slice(2));
  if (k.startsWith('a:')) return ammoPrice(k.slice(2));
  if (k.startsWith('u:')) return Math.round((chassisPrice * UPGRADES[k.slice(2)].cost) / 1000) * 1000;
  if (k.startsWith('engine:')) return enginePrice(+k.slice(7));
  return { sink: SINK_PRICE, coresink: CORE_SINK_PRICE, jet: JET_PRICE, armor: ARMOR_PRICE }[k] || 0;
}
// add stored weapons/ammo to a parts list: what you own in total
function withStore(list, store) {
  if (!store) return list;
  for (const [id, n] of Object.entries(store.w || {})) if (n) list.set('w:' + id, (list.get('w:' + id) || 0) + n);
  for (const [id, t] of Object.entries(store.a || {})) if (t) list.set('a:' + id, (list.get('a:' + id) || 0) + t);
  return list;
}
// Refit cost. Everything you own (fitted plus storage) is compared before and
// after: new parts at full price, sold parts refunded at 50%, a mod costs the
// difference in price, moving parts in or out of storage is free. Labour is
// charged when the mech itself changes.
export function refitQuote(chassis, from, to, chassisPrice, storeFrom = null, storeTo = null) {
  const A = withStore(partsList(chassis, from), storeFrom), B = withStore(partsList(chassis, to), storeTo);
  let buy = 0, refund = 0;
  const lines = [];
  const diff = new Map();
  for (const k of new Set([...A.keys(), ...B.keys()])) { const d = (B.get(k) || 0) - (A.get(k) || 0); if (d) diff.set(k, d); }
  // pair a removed weapon with an added variant of the same weapon: that's a mod change
  for (const [k, d] of diff) {
    if (!k.startsWith('w:') || d <= 0) continue;
    for (const [k2, d2] of diff) {
      if (!k2.startsWith('w:') || d2 >= 0 || baseId(k2.slice(2)) !== baseId(k.slice(2))) continue;
      const n = Math.min(diff.get(k), -diff.get(k2));
      if (n <= 0) continue;
      const delta = weaponPrice(k.slice(2)) - weaponPrice(k2.slice(2));
      if (delta > 0) buy += n * delta; else refund += -n * delta * 0.5;
      lines.push({ k: 'mod:' + k2.slice(2) + '>' + k.slice(2), d: n, p: delta });
      diff.set(k, diff.get(k) - n); diff.set(k2, diff.get(k2) + n);
    }
  }
  for (const [k, d] of diff) {
    if (!d) continue;
    const p = unitPrice(chassis, k, chassisPrice);
    if (d > 0) buy += d * p; else refund += -d * p * 0.5;
    lines.push({ k, d, p });
  }
  const designChanged = JSON.stringify(from) !== JSON.stringify(to);
  const noAmmo = (d) => JSON.stringify({ ...d, ammo: null });
  const refitWork = noAmmo(from) !== noAmmo(to); // loading ammo is free; refitting costs labour
  const storeChanged = JSON.stringify(storeFrom || {}) !== JSON.stringify(storeTo || {});
  const changed = designChanged || storeChanged;
  const labour = refitWork ? Math.round((chassisPrice * LABOUR) / 500) * 500 : 0;
  return { buy: Math.round(buy), refund: Math.round(refund), labour, total: Math.round(buy - refund + labour), changed, lines };
}
// Extra resale value of parts beyond stock
export function customValue(chassis, D, chassisPrice) {
  const q = refitQuote(chassis, defaultDesign(chassis), D, chassisPrice);
  return Math.max(0, q.buy - q.refund);
}
export { WEAPON_MODS, baseId };
