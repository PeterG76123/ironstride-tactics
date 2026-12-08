// Power rating: one number for how dangerous a mech is, used to match contract
// opponents and estimate odds. Counts firepower (with range and heat), toughness
// (armor, structure, speed) and the pilot. Works from a built unit, so custom
// loadouts and skills are counted automatically.
import { WEAPONS } from '../data/weapons.js';
import { buildUnit, dissipation } from './unit.js';

const CLUSTER = 0.62;
const avgDmg = (d) => (d.count ? d.count * d.dmg * (d.streak ? 1 : CLUSTER) : d.dmg);

export function unitPower(u, pilot = u.pilot) {
  let dmg = 0, heat = 0;
  for (const w of u.weapons) {
    if (w.hit) continue;
    const d = WEAPONS[w.id];
    if (d.passive) continue;
    const reach = 0.75 + Math.min(d.l, 21) / 40; // long reach is worth more
    const aim = (d.mod || 0) + (d.aim || 0) + (u.upgrades?.tcomp && (d.cls === 'energy' || d.cls === 'ballistic') ? -1 : 0);
    dmg += avgDmg(d) * reach * (aim < 0 ? 1 + 0.08 * -aim : 1);
    heat += d.heat;
  }
  const sink = dissipation(u) + 2;
  const heatEff = heat > sink ? Math.sqrt(sink / heat) : 1;
  const offense = dmg * heatEff;
  const hp = Object.values(u.armor).reduce((s, v) => s + Math.max(0, v), 0) + Object.values(u.struct).reduce((s, v) => s + Math.max(0, v), 0) * 1.5;
  const speed = 1 + (u.walk - 4) * 0.07 + (u.jump || 0) * 0.04;
  const base = (offense * 5 + hp * 0.5) * speed * (u.upgrades?.gyro ? 1.03 : 1) * (u.upgrades?.flush ? 1.02 : 1);
  return base * pilotMult(pilot);
}
// G4/P5 = 1.0; each gunnery step is worth about 15%, piloting about 5%
export function pilotMult(p) {
  const g = p?.gunnery ?? 4, pi = p?.piloting ?? 5;
  const perks = (p?.skills || []).filter((id) => !['g1', 'g3', 'p1', 'p3'].includes(id)).length;
  return Math.max(0.5, 1 + (4 - g) * 0.15 + (5 - pi) * 0.05 + perks * 0.03);
}
// an owned career mech, with its Mech Lab loadout
export function mechPower(m, pilot) {
  if (!m.design) return chassisPower(m.chassis, pilot);
  return unitPower(buildUnit(m.chassis, { design: m.design }), pilot);
}
const cache = new Map();
export function chassisPower(chassis, pilot) {
  if (!cache.has(chassis)) cache.set(chassis, unitPower(buildUnit(chassis), { gunnery: 4, piloting: 5 }));
  return cache.get(chassis) * pilotMult(pilot);
}
