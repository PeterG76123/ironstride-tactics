// Board-game weapon catalogue (original names, from the IRONSTRIDE universe).
// Ranges in hexes: min (penalty at or inside), s/m/l bracket maxima.
// count = missiles per volley, group = damage clustering for location rolls.
export const WEAPONS = {
  SLAS: { name: 'Small Laser', short: 'SM LASER', cls: 'energy', dmg: 3, heat: 1, min: 0, s: 1, m: 2, l: 3, tons: 0.5, slots: 1, fx: 'laser', color: 0xff3b5c, snd: 'laserS' },
  MLAS: { name: 'Medium Laser', short: 'MD LASER', cls: 'energy', dmg: 5, heat: 3, min: 0, s: 3, m: 6, l: 9, tons: 1, slots: 1, fx: 'laser', color: 0x39ff8f, snd: 'laserM' },
  LLAS: { name: 'Large Laser', short: 'LG LASER', cls: 'energy', dmg: 8, heat: 8, min: 0, s: 5, m: 10, l: 15, tons: 5, slots: 2, fx: 'laser', color: 0x3fa9ff, snd: 'laserL' },
  SPL: { name: 'Small Pulse Laser', short: 'SM PULSE', cls: 'energy', dmg: 3, heat: 2, min: 0, s: 1, m: 2, l: 3, tons: 1, slots: 1, mod: -2, fx: 'pulse', color: 0xff5cf0, snd: 'pulse' },
  MPL: { name: 'Medium Pulse Laser', short: 'MD PULSE', cls: 'energy', dmg: 6, heat: 4, min: 0, s: 2, m: 4, l: 6, tons: 2, slots: 1, mod: -2, fx: 'pulse', color: 0xffa42b, snd: 'pulse' },
  LPL: { name: 'Large Pulse Laser', short: 'LG PULSE', cls: 'energy', dmg: 9, heat: 10, min: 0, s: 3, m: 7, l: 10, tons: 7, slots: 2, mod: -2, fx: 'pulse', color: 0xb05cff, snd: 'pulse' },
  ION: { name: 'Ion Cannon', short: 'ION CANNON', cls: 'energy', dmg: 10, heat: 10, min: 3, s: 6, m: 12, l: 18, tons: 7, slots: 3, fx: 'ion', color: 0x8fd8ff, snd: 'ion' },
  HION: { name: 'Heavy Ion Cannon', short: 'HVY ION', cls: 'energy', dmg: 15, heat: 15, min: 3, s: 6, m: 12, l: 18, tons: 10, slots: 4, fx: 'ion', color: 0xd2ecff, snd: 'ion' },
  FLAM: { name: 'Flamer', short: 'FLAMER', cls: 'energy', dmg: 2, heat: 3, min: 0, s: 1, m: 2, l: 3, tons: 1, slots: 1, targetHeat: 2, fx: 'flame', color: 0xff7a1a, snd: 'flame' },
  MG: { name: 'Machine Gun', short: 'MACH GUN', cls: 'ballistic', dmg: 2, heat: 0, min: 0, s: 1, m: 2, l: 3, tons: 0.5, slots: 1, ammo: 200, fx: 'mg', color: 0xffee80, snd: 'mg' },
  AC2: { name: 'Light Autocannon', short: 'AC/LIGHT', cls: 'ballistic', dmg: 2, heat: 1, min: 4, s: 8, m: 16, l: 24, tons: 6, slots: 1, ammo: 45, fx: 'shell', color: 0xffe080, snd: 'acS' },
  AC5: { name: 'Medium Autocannon', short: 'AC/MEDIUM', cls: 'ballistic', dmg: 5, heat: 1, min: 3, s: 6, m: 12, l: 18, tons: 8, slots: 4, ammo: 20, fx: 'shell', color: 0xffd060, snd: 'acM' },
  AC10: { name: 'Heavy Autocannon', short: 'AC/HEAVY', cls: 'ballistic', dmg: 10, heat: 3, min: 0, s: 5, m: 10, l: 15, tons: 12, slots: 7, ammo: 10, fx: 'shell', color: 0xffb040, snd: 'acL' },
  AC20: { name: 'Siege Autocannon', short: 'AC/SIEGE', cls: 'ballistic', dmg: 20, heat: 7, min: 0, s: 3, m: 6, l: 9, tons: 14, slots: 10, ammo: 5, fx: 'shell', color: 0xff9020, snd: 'acXL' },
  RAIL: { name: 'Rail Gun', short: 'RAILGUN', cls: 'ballistic', dmg: 15, heat: 1, min: 2, s: 7, m: 15, l: 22, tons: 15, slots: 7, ammo: 8, explodes: 20, fx: 'rail', color: 0x6ffcff, snd: 'rail' },
  // Missiles come in two families. SRMs: short range, hard-hitting clusters (the old rocket ids, kept
  // so saves carry over). LRMs: long range but can't lock on at 6 hexes or less (the old seeker ids).
  SRM2: { name: 'SRM 2', short: 'SRM 2', cls: 'missile', dmg: 2, count: 2, group: 1, heat: 2, min: 0, s: 3, m: 6, l: 9, tons: 1, slots: 1, ammo: 50, fx: 'rocket', color: 0xffffff, snd: 'rocket' },
  RKT4: { name: 'SRM 4', short: 'SRM 4', cls: 'missile', dmg: 2, count: 4, group: 1, heat: 3, min: 0, s: 3, m: 6, l: 9, tons: 2, slots: 1, ammo: 25, fx: 'rocket', color: 0xffffff, snd: 'rocket' },
  RKT6: { name: 'SRM 6', short: 'SRM 6', cls: 'missile', dmg: 2, count: 6, group: 1, heat: 4, min: 0, s: 3, m: 6, l: 9, tons: 3, slots: 2, ammo: 15, fx: 'rocket', color: 0xffffff, snd: 'rocket' },
  HRKT: { name: 'Lock-on SRM 2', short: 'SRM 2 LOCK', cls: 'missile', dmg: 2, count: 2, group: 1, heat: 2, min: 0, s: 3, m: 6, l: 9, tons: 1.5, slots: 1, ammo: 50, streak: true, fx: 'rocket', color: 0xffffff, snd: 'rocket' },
  LRM5: { name: 'LRM 5', short: 'LRM 5', cls: 'missile', dmg: 1, count: 5, group: 5, heat: 2, min: 6, s: 7, m: 14, l: 21, tons: 2.5, slots: 1, ammo: 24, fx: 'seeker', color: 0xffffff, snd: 'lrm' },
  SK10: { name: 'LRM 10', short: 'LRM 10', cls: 'missile', dmg: 1, count: 10, group: 5, heat: 4, min: 6, s: 7, m: 14, l: 21, tons: 5, slots: 2, ammo: 12, fx: 'seeker', color: 0xffffff, snd: 'lrm' },
  SK15: { name: 'LRM 15', short: 'LRM 15', cls: 'missile', dmg: 1, count: 15, group: 5, heat: 5, min: 6, s: 7, m: 14, l: 21, tons: 7, slots: 3, ammo: 8, fx: 'seeker', color: 0xffffff, snd: 'lrm' },
  SK20: { name: 'LRM 20', short: 'LRM 20', cls: 'missile', dmg: 1, count: 20, group: 5, heat: 6, min: 6, s: 7, m: 14, l: 21, tons: 10, slots: 5, ammo: 6, fx: 'seeker', color: 0xffffff, snd: 'lrm' },
  PD: { name: 'Point Defense', short: 'PT DEFENSE', cls: 'support', dmg: 0, heat: 1, min: 0, s: 0, m: 0, l: 0, tons: 0.5, slots: 1, ammo: 12, passive: true, fx: 'mg', color: 0xffff40, snd: 'mg' },
};
export const usesAmmo = (id) => !!WEAPONS[id].ammo;
export function volleyDamage(id) { const w = WEAPONS[id]; return w.dmg * (w.count || 1); }
// Damage released if a bin of this ammo explodes, per remaining shot
export function ammoShotDamage(id) { return volleyDamage(id); }

// ---------------------------------------------------------------- Mech Lab
// One optional mod per mounted weapon. A modded weapon is a variant entry in
// WEAPONS (e.g. 'MLAS~ext') so range, heat and aim rules need no special cases.
export const WEAPON_MODS = {
  ext: { label: 'Extended barrel', energyLabel: 'Extended lens', short: '+R', desc: '+1 hex on every range band', tons: 0.5, cost: 0.3 },
  cool: { label: 'Cooling jacket', short: '−H', desc: '−1 heat per shot (never below 1)', tons: 0.5, cost: 0.35 },
  prec: { label: 'Precision mount', short: '+A', desc: '−1 to hit with this weapon', tons: 1, cost: 0.5 },
};
export const modAllowed = (id, mod) => { const d = WEAPONS[id]; if (!d || d.passive || d.base) return false; if (mod === 'cool') return d.heat >= 2; return true; };
for (const [id, d] of Object.entries({ ...WEAPONS })) {
  for (const [k, M] of Object.entries(WEAPON_MODS)) {
    if (!modAllowed(id, k)) continue;
    const v = { ...d, base: id, wmod: k, tons: d.tons + M.tons, name: `${d.name} (${d.cls === 'energy' && M.energyLabel ? M.energyLabel : M.label})`, short: d.short + M.short };
    if (k === 'ext') { v.s = d.s + 1; v.m = d.m + 1; v.l = d.l + 1; }
    if (k === 'cool') v.heat = Math.max(1, d.heat - 1);
    if (k === 'prec') v.aim = -1;
    WEAPONS[`${id}~${k}`] = v;
  }
}
export const baseId = (id) => WEAPONS[id]?.base || id;
export const ammoKey = baseId;
export const BASE_WEAPONS = Object.keys(WEAPONS).filter((id) => !WEAPONS[id].base);
const PRICE = { SLAS: 4000, MLAS: 8000, LLAS: 22000, SPL: 7000, MPL: 14000, LPL: 36000, ION: 40000, HION: 70000, FLAM: 6000, MG: 4000, AC2: 22000, AC5: 30000, AC10: 45000, AC20: 60000, RAIL: 90000, SRM2: 5000, RKT4: 8000, RKT6: 12000, HRKT: 10000, LRM5: 14000, SK10: 25000, SK15: 36000, SK20: 50000, PD: 12000 };
// full price of a (possibly modded) weapon
export function weaponPrice(id) {
  const d = WEAPONS[id];
  const b = PRICE[baseId(id)] || 10000;
  return d.wmod ? b + Math.max(2000, Math.round((b * WEAPON_MODS[d.wmod].cost) / 500) * 500) : b;
}
export const ammoPrice = (id) => (WEAPONS[baseId(id)].cls === 'missile' ? 2000 : 1500); // per ton
// families for the Mech Lab picker and the parts market
export const WEAPON_GROUPS = [
  { id: 'laser', name: 'Lasers', ids: ['SLAS', 'MLAS', 'LLAS'] },
  { id: 'pulse', name: 'Pulse lasers', ids: ['SPL', 'MPL', 'LPL'] },
  { id: 'ion', name: 'Ion cannons', ids: ['ION', 'HION'] },
  { id: 'ac', name: 'Autocannons', ids: ['AC2', 'AC5', 'AC10', 'AC20'] },
  { id: 'gun', name: 'Rail & guns', ids: ['RAIL', 'MG'] },
  { id: 'rocket', name: 'SRMs (short range)', ids: ['SRM2', 'RKT4', 'RKT6', 'HRKT'] },
  { id: 'seeker', name: 'LRMs (long range)', ids: ['LRM5', 'SK10', 'SK15', 'SK20'] },
  { id: 'support', name: 'Flamers & defence', ids: ['FLAM', 'PD'] },
];
