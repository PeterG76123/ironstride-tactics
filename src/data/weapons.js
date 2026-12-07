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
  RKT4: { name: 'Rocket Pod 4', short: 'ROCKET 4', cls: 'missile', dmg: 2, count: 4, group: 1, heat: 3, min: 0, s: 3, m: 6, l: 9, tons: 2, slots: 1, ammo: 25, fx: 'rocket', color: 0xffffff, snd: 'rocket' },
  RKT6: { name: 'Rocket Pod 6', short: 'ROCKET 6', cls: 'missile', dmg: 2, count: 6, group: 1, heat: 4, min: 0, s: 3, m: 6, l: 9, tons: 3, slots: 2, ammo: 15, fx: 'rocket', color: 0xffffff, snd: 'rocket' },
  HRKT: { name: 'Homing Rockets', short: 'HOMING 2', cls: 'missile', dmg: 2, count: 2, group: 1, heat: 2, min: 0, s: 3, m: 6, l: 9, tons: 1.5, slots: 1, ammo: 50, streak: true, fx: 'rocket', color: 0xffffff, snd: 'rocket' },
  SK10: { name: 'Seeker Missiles 10', short: 'SEEKER 10', cls: 'missile', dmg: 1, count: 10, group: 5, heat: 4, min: 6, s: 7, m: 14, l: 21, tons: 5, slots: 2, ammo: 12, fx: 'seeker', color: 0xffffff, snd: 'lrm' },
  SK15: { name: 'Seeker Missiles 15', short: 'SEEKER 15', cls: 'missile', dmg: 1, count: 15, group: 5, heat: 5, min: 6, s: 7, m: 14, l: 21, tons: 7, slots: 3, ammo: 8, fx: 'seeker', color: 0xffffff, snd: 'lrm' },
  SK20: { name: 'Seeker Missiles 20', short: 'SEEKER 20', cls: 'missile', dmg: 1, count: 20, group: 5, heat: 6, min: 6, s: 7, m: 14, l: 21, tons: 10, slots: 5, ammo: 6, fx: 'seeker', color: 0xffffff, snd: 'lrm' },
  PD: { name: 'Point Defense', short: 'PT DEFENSE', cls: 'support', dmg: 0, heat: 1, min: 0, s: 0, m: 0, l: 0, tons: 0.5, slots: 1, ammo: 12, passive: true, fx: 'mg', color: 0xffff40, snd: 'mg' },
};
export const usesAmmo = (id) => !!WEAPONS[id].ammo;
export function volleyDamage(id) { const w = WEAPONS[id]; return w.dmg * (w.count || 1); }
// Damage released if a bin of this ammo explodes, per remaining shot
export function ammoShotDamage(id) { return volleyDamage(id); }
