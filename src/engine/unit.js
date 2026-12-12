// Mech construction (tonnage, armor, critical slots) and derived stats.
import { MECHS } from '../data/mechs.js';
import { WEAPONS, ammoKey } from '../data/weapons.js';
import { prob2d6 } from './rng.js';

export const LOCS = ['HD', 'CT', 'LT', 'RT', 'LA', 'RA', 'LL', 'RL'];
export const LOC_NAMES = { HD: 'Head', CT: 'Center Torso', LT: 'Left Torso', RT: 'Right Torso', LA: 'Left Arm', RA: 'Right Arm', LL: 'Left Leg', RL: 'Right Leg' };
export const REAR_LOCS = ['CT', 'LT', 'RT'];
// a turret's parts have their own names
export const TURRET_LOC_NAMES = { HD: 'Sensor Head', CT: 'Core', LT: 'Left Gun Mount', RT: 'Right Gun Mount' };
export const locLabel = (u, loc) => (u?.turret ? TURRET_LOC_NAMES[loc] : null) || LOC_NAMES[loc];
export const SLOT_COUNT = { HD: 6, CT: 12, LT: 12, RT: 12, LA: 12, RA: 12, LL: 6, RL: 6 };
// Where damage goes when a location is already destroyed
export const TRANSFER = { LA: 'LT', RA: 'RT', LL: 'LT', RL: 'RT', LT: 'CT', RT: 'CT', HD: null, CT: null };
export const SLOT_NAMES = {
  engine: 'Fusion Core', gyro: 'Gyro', cockpit: 'Cockpit', sensors: 'Sensors', life: 'Life Support',
  shoulder: 'Shoulder', uarm: 'Upper Arm Actuator', larm: 'Lower Arm Actuator', hand: 'Hand Actuator',
  hip: 'Hip', uleg: 'Upper Leg Actuator', lleg: 'Lower Leg Actuator', foot: 'Foot Actuator',
  sink: 'Heat Sink', jet: 'Jump Jet', weapon: 'Weapon', ammo: 'Ammo Bin',
  cryo: 'Cryo Sink Housing', frame: 'Ferro-lattice', weave: 'Weave Armor', tcomp: 'Targeting Computer', stab: 'Gyro Stabiliser', flush: 'Coolant Flush',
};

export function structureFor(tons) {
  const st = Math.max(3, Math.round(tons * 0.21));
  return {
    HD: 3, CT: Math.round(tons * 0.31 + 0.2), LT: st, RT: st,
    LA: Math.max(2, Math.round(tons * 0.17)), RA: Math.max(2, Math.round(tons * 0.17)), LL: st, RL: st,
  };
}
export function engineTons(rating) { return 0.5 * Math.round(2 * ((rating * rating) / 5000 + rating / 100)); }
export function jetTons(tons) { return tons <= 55 ? 0.5 : tons <= 85 ? 1 : 2; }

// Tonnage and slot accounting for a design. Used by unit build and tools/check-designs.
export function designStats(id) {
  const d = MECHS[id];
  const rating = d.walk * d.tons;
  const parts = {
    structure: 0.5 * Math.round(d.tons * 0.2),
    engine: engineTons(rating),
    gyro: Math.ceil(rating / 100),
    cockpit: 3,
    sinks: Math.max(0, d.sinks - 10),
    jets: d.jump * jetTons(d.tons),
    weapons: d.weapons.reduce((s, w) => s + WEAPONS[w[0]].tons, 0),
    ammo: Object.values(d.ammo || {}).reduce((s, t) => s + t, 0),
  };
  const used = Object.values(parts).reduce((s, v) => s + v, 0);
  const st = structureFor(d.tons);
  const maxArmor = LOCS.reduce((s, l) => s + (noLoc(d, l) ? 0 : l === 'HD' ? 9 : st[l] * 2), 0);
  const armorTons = Math.max(0, Math.floor((d.tons - used) * 2) / 2);
  const armor = Math.min(maxArmor, armorTons * 16);
  return { rating, parts, used, armorTons, armor, maxArmor, spare: d.tons - used - Math.ceil(armor / 16 * 2) / 2 };
}

// locations a design doesn't have: arms on armless mechs, legs on turrets
export const noLoc = (d, l) => (!d.arms && (l === 'LA' || l === 'RA')) || (!!d.turret && (l === 'LL' || l === 'RL'));

export function fixedSlots(loc, arms, turret = false) {
  if (turret) return loc === 'HD' ? ['sensors', 'cockpit', 'sensors'] : loc === 'CT' ? ['engine', 'engine', 'engine', 'engine'] : [];
  switch (loc) {
    case 'HD': return ['life', 'sensors', 'cockpit', 'sensors', 'life'];
    case 'CT': return ['engine', 'engine', 'engine', 'gyro', 'gyro', 'gyro', 'gyro', 'engine', 'engine', 'engine'];
    case 'LA': case 'RA': return arms ? ['shoulder', 'uarm', 'larm', 'hand'] : [];
    case 'LL': case 'RL': return ['hip', 'uleg', 'lleg', 'foot'];
    default: return [];
  }
}

// Build a fresh battle unit from a design id.
// opts.design (Mech Lab loadout) replaces the stock weapons, ammo, sinks, jets and armor
export function buildUnit(chassis, opts = {}) {
  const d = MECHS[chassis];
  const stats = designStats(chassis);
  const D = opts.design || null;
  const up = new Set(D?.upgrades || []);
  const wlist = D ? D.weapons : d.weapons, alist = D ? D.ammo || {} : d.ammo || {};
  const sinksN = D ? D.sinks : d.sinks, jumpN = D ? D.jump : d.jump, walkN = D?.walk ?? d.walk;
  const st = structureFor(d.tons);
  const locs = LOCS.filter((l) => !noLoc(d, l));
  const slots = {};
  for (const l of LOCS) slots[l] = fixedSlots(l, d.arms, d.turret).map((k) => ({ k, hit: false }));
  const free = (l) => SLOT_COUNT[l] - slots[l].length;
  const weapons = wlist.map(([id, loc, rear], i) => {
    const w = WEAPONS[id];
    for (let s = 0; s < w.slots; s++) slots[loc].push({ k: 'weapon', w: i, hit: false });
    return { id, loc, rear: !!rear, hit: false };
  });
  const place = (k, extra, order) => {
    for (const l of order) if (locs.includes(l) && free(l) > 0) { slots[l].push({ k, hit: false, ...extra }); return l; }
    return null;
  };
  const ammo = [];
  for (const [id0, t] of Object.entries(alist)) {
    const id = ammoKey(id0);
    for (let i = 0; i < t; i++) {
      const loc = place('ammo', { a: ammo.length }, ['LT', 'RT', 'CT', 'LL', 'RL', 'LA', 'RA']);
      ammo.push({ id, loc, shots: WEAPONS[id].ammo, max: WEAPONS[id].ammo });
    }
  }
  for (let i = 0; i < jumpN; i++) place('jet', {}, i % 2 ? ['RL', 'RT', 'LL', 'LT', 'CT'] : ['LL', 'LT', 'RL', 'RT', 'CT']);
  const cryo = up.has('cryo');
  const ANY = ['LT', 'RT', 'LA', 'RA', 'LL', 'RL', 'CT', 'HD'];
  for (let i = 0; i < sinksN - 10; i++) {
    place('sink', cryo ? { v: 2 } : {}, ANY);
    if (cryo) { place('cryo', {}, ANY); place('cryo', {}, ANY); }
  }
  // upgrade hardware takes slots too
  const direct = wlist.reduce((s2, [id]) => s2 + (['energy', 'ballistic'].includes(WEAPONS[id].cls) && !WEAPONS[id].passive ? WEAPONS[id].tons : 0), 0);
  const upSlots = { ferro: ['frame', 14], weave: ['weave', 14], tcomp: ['tcomp', Math.ceil(direct / 4)], gyro: ['stab', 1], flush: ['flush', 1] };
  for (const k of up) { const [slot, n] = upSlots[k] || []; for (let i = 0; i < (n || 0); i++) place(slot, {}, k === 'gyro' ? ['CT', ...ANY] : ANY); }

  // Armor: split total by each location's max, torsos 3:1 front/rear
  const armorMax = {};
  for (const l of locs) armorMax[l] = l === 'HD' ? 9 : st[l] * 2;
  const total = D ? Math.min(stats.maxArmor, Math.round(D.armor * (up.has('weave') ? 18 : 16))) : stats.armor;
  const armor = {};
  let given = 0;
  for (const l of locs) { armor[l] = Math.floor((armorMax[l] / stats.maxArmor) * total); given += armor[l]; }
  const fillOrder = ['CT', 'LT', 'RT', 'LL', 'RL', 'LA', 'RA', 'HD'].filter((l) => locs.includes(l));
  for (let i = 0; given < total && i < 200; i++) {
    const l = fillOrder[i % fillOrder.length];
    if (armor[l] < armorMax[l]) { armor[l]++; given++; }
  }
  const struct = {};
  for (const l of locs) struct[l] = st[l];
  for (const l of REAR_LOCS) {
    const rear = d.turret ? 0 : Math.max(1, Math.round(armor[l] * 0.25)); // a turret always turns to face the shooter
    armor[l + 'R'] = rear;
    armor[l] -= rear;
  }
  if (!d.arms) { armor.LA = armor.RA = 0; struct.LA = struct.RA = 0; }
  if (d.turret) { armor.LL = armor.RL = 0; struct.LL = struct.RL = 0; }

  const pilot = Object.assign({ name: 'Pilot', gunnery: 4, piloting: 5, hits: 0, conscious: true, xp: 0, kills: 0 }, opts.pilot || {});
  pilot.hits = pilot.hits || 0; pilot.conscious = true;
  return {
    id: opts.id ?? 0, side: opts.side ?? 0, chassis, name: opts.name || d.name, chassisName: d.name, code: d.code, tons: d.tons,
    arms: d.arms, ...(d.turret ? { turret: true } : {}), walk: walkN, jump: jumpN, sinks: Math.min(10, sinksN) + Math.max(0, sinksN - 10) * (cryo ? 2 : 1),
    upgrades: Object.fromEntries([...up].map((k) => [k, true])), flushed: false,
    pilot, q: 0, r: 0, facing: 0, twist: 0,
    prone: false, shutdown: false, destroyed: false, exited: false, deathCause: null,
    heat: 0, heatBuild: 0,
    armor, armorStart: { ...armor }, struct, structStart: { ...struct },
    slots, weapons, ammo,
    engineHits: 0, gyroHits: 0, sensorHits: 0, lifeHit: false,
    turn: freshTurn(),
  };
}

export function freshTurn() {
  return { moved: false, mode: 'none', hexes: 0, mpUsed: 0, stood: false, attacked: false, physical: false, damage: 0, psr: [], mustFall: false, fired: [] };
}

// ---------------------------------------------------------------- derived stats
const slotHit = (u, loc, k) => u.slots[loc].some((s) => s.k === k && s.hit);
const locGone = (u, loc) => (u.struct[loc] ?? 0) <= 0;
export const isLocDestroyed = locGone;

export function heatMovePenalty(h) { return h >= 25 ? 5 : h >= 20 ? 4 : h >= 15 ? 3 : h >= 10 ? 2 : h >= 5 ? 1 : 0; }
export function heatToHit(h) { return h >= 24 ? 4 : h >= 17 ? 3 : h >= 13 ? 2 : h >= 8 ? 1 : 0; }
export function shutdownNeed(h) { return h >= 30 ? 99 : h >= 26 ? 10 : h >= 22 ? 8 : h >= 18 ? 6 : h >= 14 ? 4 : 0; }
export function ammoBlowNeed(h) { return h >= 28 ? 8 : h >= 23 ? 6 : h >= 19 ? 4 : 0; }

// What a given heat level does to a mech next round (human-readable)
export function heatEffects(h) {
  const out = [];
  const mp = heatMovePenalty(h), aim = heatToHit(h), sd = shutdownNeed(h), ab = ammoBlowNeed(h);
  if (mp) out.push(`−${mp} MP`);
  if (aim) out.push(`+${aim} to-hit`);
  if (sd >= 99) out.push('AUTOMATIC SHUTDOWN');
  else if (sd) out.push(`${Math.round((1 - prob2d6(sd)) * 100)}% shutdown`);
  if (ab) out.push(`${Math.round((1 - prob2d6(ab)) * 100)}% ammo explosion`);
  return out;
}

export function legsLost(u) { if (u.turret) return 0; return (locGone(u, 'LL') ? 1 : 0) + (locGone(u, 'RL') ? 1 : 0); }

export function walkMP(u) {
  const lost = legsLost(u);
  if (lost === 2 || u.gyroHits >= 2) return 0;
  let w = u.walk;
  for (const l of ['LL', 'RL']) {
    if (locGone(u, l)) continue;
    if (slotHit(u, l, 'hip')) w = Math.ceil(w / 2);
    for (const k of ['uleg', 'lleg', 'foot']) if (slotHit(u, l, k)) w -= 1;
  }
  w -= heatMovePenalty(u.heat);
  if (lost === 1) w = Math.min(w, 1);
  return Math.max(0, w);
}
// Why a prone mech can't get up (null when it can try)
export function standBlock(u) {
  const lost = legsLost(u);
  if (lost === 2) return { short: 'both legs destroyed', text: 'Both legs are destroyed, so this mech can never get up again. It can still turn its torso and fire from the ground (+2 to-hit while prone).' };
  if (u.gyroHits >= 2) return { short: 'gyro destroyed', text: "Its gyro is destroyed, so it can't keep its balance. This mech stays down for the rest of the battle, but it can still fire from the ground (+2 to-hit while prone)." };
  const w = walkMP(u);
  if (w >= 2) return null;
  const why = [];
  if (lost === 1) why.push('a leg is destroyed');
  for (const l of ['LL', 'RL']) {
    if (locGone(u, l)) continue;
    if (slotHit(u, l, 'hip')) why.push('hip damaged');
    for (const k of ['uleg', 'lleg', 'foot']) if (slotHit(u, l, k)) why.push(SLOT_NAMES[k].toLowerCase() + ' hit');
  }
  const hp = heatMovePenalty(u.heat);
  if (hp) why.push(`heat ${u.heat} costs ${hp} MP`);
  return { short: `needs 2 MP, has ${w}`, text: `Standing up takes 2 MP and this mech only has ${w}${why.length ? ' (' + why.join(', ') + ')' : ''}.${hp ? ' Let it cool down and try again next round.' : ''}` };
}
export function runMP(u) {
  if (legsLost(u) > 0) return walkMP(u);
  const hip = slotHit(u, 'LL', 'hip') || slotHit(u, 'RL', 'hip');
  const w = walkMP(u);
  return hip ? w : Math.ceil(w * 1.5);
}
export function jumpMP(u) {
  let j = 0;
  for (const l of LOCS) for (const s of u.slots[l]) if (s.k === 'jet' && !s.hit && !locGone(u, l)) j++;
  return Math.min(u.jump, j);
}
export function dissipation(u) {
  let lost = 0;
  for (const l of LOCS) for (const s of u.slots[l]) if (s.k === 'sink' && s.hit) lost += s.v || 1;
  if (u.pilot?.skills?.includes('c2b')) lost -= 1; // Heat Discipline
  return u.sinks - lost;
}
export function pilotingMods(u) {
  const mods = [];
  if (u.gyroHits) mods.push({ label: 'Gyro damage', v: 3 * u.gyroHits });
  if (u.pilot?.bond) mods.push({ label: 'Mech Bond', v: -1 });
  if (u.upgrades?.gyro && !LOCS.some((l) => u.slots[l].some((s) => s.k === 'stab' && s.hit))) mods.push({ label: 'Gyro stabiliser', v: -1 });
  for (const l of ['LL', 'RL']) {
    if (locGone(u, l)) { mods.push({ label: 'Leg destroyed', v: 5 }); continue; }
    if (slotHit(u, l, 'hip')) mods.push({ label: 'Hip damage', v: 2 });
    for (const k of ['uleg', 'lleg', 'foot']) if (slotHit(u, l, k)) mods.push({ label: SLOT_NAMES[k], v: 1 });
  }
  return mods;
}
export function canAct(u) { return !u.destroyed && !u.exited; }
export function isOperational(u) { return canAct(u) && !u.shutdown && u.pilot.conscious; }

export function totalArmor(u) { return Object.values(u.armor).reduce((s, v) => s + Math.max(0, v), 0); }
export function totalStruct(u) { return Object.values(u.struct).reduce((s, v) => s + Math.max(0, v), 0); }
// 0..1 health estimate used by AI and UI
export function healthFrac(u) {
  if (u.destroyed) return 0; // a kill is a kill, even with armor left on other limbs
  return healthRaw(u);
}
// Armor/structure left (structure weighs 1.5x), plus `extra` points not yet shown as lost
export function healthRaw(u, extra = 0) {
  const a0 = Object.values(u.armorStart).reduce((s, v) => s + v, 0);
  const s0 = Object.values(u.structStart).reduce((s, v) => s + v, 0);
  return Math.min(1, (totalArmor(u) + totalStruct(u) * 1.5 + extra) / (a0 + s0 * 1.5));
}

export function weaponUsable(u, i) {
  const w = u.weapons[i];
  if (w.hit || locGone(u, w.loc)) return false;
  const def = WEAPONS[w.id];
  if (def.passive) return false;
  if (def.ammo && !u.ammo.some((a) => a.id === ammoKey(w.id) && a.shots > 0 && !locGone(u, a.loc))) return false;
  return true;
}
// Extra to-hit for a weapon from actuator damage in its arm
export function armActuatorMod(u, loc) {
  if (loc !== 'LA' && loc !== 'RA') return 0;
  if (slotHit(u, loc, 'shoulder')) return 4;
  return (slotHit(u, loc, 'uarm') ? 1 : 0) + (slotHit(u, loc, 'larm') ? 1 : 0);
}
export { slotHit };
