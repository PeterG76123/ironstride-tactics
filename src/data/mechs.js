// Board-game mech designs, from the IRONSTRIDE (Veyra) roster.
// weapons: [weaponId, location, rear?]. ammo: { weaponId: tons }.
// Armor is filled automatically from spare tonnage (see engine/unit.js).
// `model` drives the procedural fallback mesh.
export const MECHS = {
  skitter: {
    name: 'Skitter', code: 'SKT-2', tons: 20, walk: 8, jump: 0, sinks: 10, arms: false,
    role: 'Scout', desc: 'A scout built around speed and nerve. Fragile, but almost impossible to pin down.',
    weapons: [['MLAS', 'LT'], ['MLAS', 'RT'], ['SLAS', 'CT']],
    model: { legs: 'bird', torso: 'round', armL: 'none', armR: 'none', shoulders: 'none', head: 'front', bulk: 0.85 },
  },
  drifter: {
    name: 'Drifter', code: 'DRF-25', tons: 25, walk: 7, jump: 0, sinks: 10, arms: true, pivot: 'RT', melee: 'none',
    role: 'Wheeled Scout', desc: 'Six wheels on rocking suspension and a sensor mast that sees everything. Fast, nimble, and armed with twin lasers and a drum of lock-on SRMs that swivels to fire in any direction. It has no legs to kick with and no business brawling.',
    weapons: [['MLAS', 'LA'], ['MLAS', 'RA'], ['HRKT', 'RT'], ['SLAS', 'HD']], ammo: { HRKT: 1 },
    model: { legs: 'bird', torso: 'box', armL: 'gun', armR: 'gun', shoulders: 'R', head: 'top', bulk: 0.85 },
  },
  needle: { // the GRD-30 Grinder (kept the id so careers, saves and missions carry over)
    name: 'Grinder', code: 'GRD-30', tons: 30, walk: 6, jump: 4, sinks: 10, arms: true,
    role: 'Brawler', desc: 'A rust-streaked brawler that is all cockpit. A rotary gun on one arm, a twin-barrel cannon on the other and a many-tubed SRM pod on the shoulder. Get close and keep firing.',
    weapons: [['MG', 'LA'], ['MG', 'LA'], ['MPL', 'RA'], ['RKT6', 'LT']], ammo: { MG: 1, RKT6: 1 },
    model: { legs: 'human', torso: 'box', armL: 'gun', armR: 'gun', shoulders: 'L', head: 'flush', bulk: 0.95 },
  },
  breacher: {
    name: 'Breacher', code: 'BRC-30', tons: 30, walk: 7, jump: 0, sinks: 10, arms: true, pivot: 'RT',
    role: 'Hunter', desc: 'A four-legged utility walker turned hunter. A folding arm carries its main laser, lock-on SRMs on a swivel mount fire in any direction, and a sensor face full of cameras sees trouble coming. Quick and sure-footed, but keep it out of a slugging match.',
    weapons: [['MLAS', 'RA'], ['SLAS', 'LA'], ['HRKT', 'RT'], ['SLAS', 'CT'], ['SLAS', 'CT']], ammo: { HRKT: 1 },
    model: { legs: 'bird', torso: 'box', armL: 'gun', armR: 'gun', shoulders: 'none', head: 'front', bulk: 0.9 },
  },
  vesper: {
    name: 'Vesper', code: 'VSP-3', tons: 35, walk: 6, jump: 0, sinks: 11, arms: true,
    role: 'Skirmisher', desc: 'A bird-legged skirmisher pairing lock-on SRMs with a laser battery.',
    weapons: [['MLAS', 'LA'], ['MLAS', 'RA'], ['MLAS', 'CT'], ['HRKT', 'LT'], ['HRKT', 'RT']], ammo: { HRKT: 1 },
    model: { legs: 'bird', torso: 'wedge', armL: 'pod', armR: 'pod', shoulders: 'none', head: 'front', bulk: 0.9 },
  },
  glint: {
    name: 'Glint', code: 'GLT-35', tons: 35, walk: 6, jump: 4, sinks: 10, arms: true,
    role: 'Striker', desc: 'A quick, canopied striker. Twin-barrel lasers on long gun-arms, an SRM cell in each side of the chest, and jets to hop over trouble.',
    weapons: [['MLAS', 'LA'], ['MLAS', 'RA'], ['RKT4', 'LT'], ['RKT4', 'RT']], ammo: { RKT4: 1 },
    model: { legs: 'human', torso: 'wedge', armL: 'gun', armR: 'gun', shoulders: 'none', head: 'flush', bulk: 0.9 },
  },
  halberd: { // the CLD-65 Cloudburst (kept the id so careers, saves and missions carry over; was a 45-ton medium until build 113)
    name: 'Cloudburst', code: 'CLD-65', tons: 65, walk: 4, jump: 4, sinks: 13, arms: true,
    role: 'Missile Carrier', desc: 'A heavy with no arms, just four launcher boxes on tilting shoulder mounts and a glazed cockpit nose. Twin LRM 15s rain missiles from long range, four lasers bite up close, and jump jets lift it onto the high ground to see further.',
    weapons: [['SK15', 'LA'], ['SK15', 'RA'], ['MLAS', 'CT'], ['MLAS', 'CT'], ['MLAS', 'LT'], ['MLAS', 'RT']], ammo: { SK15: 2 },
    model: { legs: 'bird', torso: 'round', armL: 'pod', armR: 'pod', shoulders: 'missile', head: 'front', bulk: 1.0 },
  },
  bounder: {
    name: 'Bounder', code: 'BND-5J', tons: 50, walk: 5, jump: 5, sinks: 12, arms: true,
    role: 'Jump Brawler', desc: 'Big jump legs, five jets and a kick that dents armor. It lands in the middle of a fight, hits hard, and leaps clear before the return fire arrives.',
    weapons: [['MLAS', 'LA'], ['MLAS', 'RA'], ['RKT6', 'CT'], ['SLAS', 'HD']], ammo: { RKT6: 1 },
    model: { legs: 'bird', torso: 'box', armL: 'gun', armR: 'gun', shoulders: 'none', head: 'top', bulk: 1.0 },
  },
  mantis: { // the MST-55 Mastiff (kept the id so careers, saves and missions carry over)
    name: 'Mastiff', code: 'MST-55', tons: 55, walk: 5, jump: 0, sinks: 12, arms: true,
    role: 'Fire Support', desc: 'A walking gun emplacement: the pilot rides in the pointed prow, an autocannon turret sits on top and each arm carries a twin-barrel laser pod. Steady, well armoured and slow to overheat.',
    weapons: [['AC5', 'RT'], ['MLAS', 'LA'], ['MPL', 'LA'], ['MLAS', 'RA'], ['MPL', 'RA']], ammo: { AC5: 1 },
    model: { legs: 'human', torso: 'wedge', armL: 'gun', armR: 'gun', shoulders: 'L', head: 'top', bulk: 1.05 },
  },
  arbiter: {
    name: 'Arbiter', code: 'ARB-55', tons: 55, walk: 4, jump: 0, sinks: 10, arms: true,
    role: 'Gun Platform', desc: 'A squat gun platform on bird legs. Rotary autocannons chip away from long range, then both SRM pods unload when the enemy closes in.',
    weapons: [['AC2', 'LA'], ['RKT6', 'LA'], ['AC2', 'RA'], ['RKT6', 'RA'], ['MLAS', 'CT']], ammo: { AC2: 2, RKT6: 1 },
    model: { legs: 'bird', torso: 'round', armL: 'gun', armR: 'gun', shoulders: 'none', head: 'front', bulk: 1.05 },
  },
  bastion: {
    name: 'Bastion', code: 'BST-2C', tons: 65, walk: 4, jump: 0, sinks: 14, arms: true,
    role: 'Fire Support', desc: 'A fire-support platform. Twin shoulder LRM racks rain missiles from beyond the ridge.',
    weapons: [['SK15', 'LT'], ['SK15', 'RT'], ['MLAS', 'LA'], ['MLAS', 'RA'], ['MLAS', 'CT']], ammo: { SK15: 3 },
    model: { legs: 'human', torso: 'box', armL: 'hand', armR: 'hand', shoulders: 'missile', head: 'flush', bulk: 1.15 },
  },
  warden: {
    name: 'Warden', code: 'WDN-5', tons: 75, walk: 4, jump: 0, sinks: 18, arms: true,
    role: 'Line Holder', desc: 'A balanced heavy with twin large lasers. Steady, dependable and very hard to put down.',
    weapons: [['LLAS', 'LA'], ['LLAS', 'RA'], ['SK10', 'RT'], ['MLAS', 'CT'], ['MLAS', 'LT'], ['MLAS', 'RT']], ammo: { SK10: 1 },
    model: { legs: 'human', torso: 'wedge', armL: 'gun', armR: 'gun', shoulders: 'R', head: 'top', bulk: 1.1 },
  },
  ridgeback: {
    name: 'Ridgeback', code: 'RDG-75', tons: 75, walk: 4, jump: 0, sinks: 16, arms: true,
    role: 'Hunter', desc: 'A heavy hunter with a row of armour fins down its back. A large and a medium laser in each long gun arm, a small LRM rack and a machine gun on each shoulder, and a pulse laser under its beaked nose. Something for every range, if you can manage the heat.',
    weapons: [['LLAS', 'LA'], ['MLAS', 'LA'], ['LLAS', 'RA'], ['MLAS', 'RA'], ['LRM5', 'LT'], ['MG', 'LT'], ['LRM5', 'RT'], ['MG', 'RT'], ['MPL', 'CT']], ammo: { LRM5: 1, MG: 1 },
    model: { legs: 'bird', torso: 'round', armL: 'gun', armR: 'gun', shoulders: 'missile', head: 'front', bulk: 1.1 },
  },
  ravager: {
    name: 'Ravager', code: 'RVG-1X', tons: 80, walk: 3, jump: 0, sinks: 16, arms: true,
    role: 'Brawler', desc: 'Built around a siege autocannon. Close the distance and nothing survives the first volley.',
    weapons: [['AC20', 'RT'], ['MPL', 'LA'], ['MLAS', 'LA'], ['RKT6', 'LT'], ['MPL', 'RA'], ['MLAS', 'RA'], ['MLAS', 'CT', true]], ammo: { AC20: 3, RKT6: 1 },
    model: { legs: 'human', torso: 'round', armL: 'hand', armR: 'gun', shoulders: 'L', head: 'flush', bulk: 1.3 },
  },
  monolith: { // the TLS-90 Telson (kept the id so careers, saves and missions carry over)
    name: 'Telson', code: 'TLS-90', tons: 90, walk: 3, jump: 0, sinks: 24, arms: true, melee: 'none',
    role: 'Siege Walker', desc: 'A scorpion of a war machine. Its tail arches over its back to aim a siege autocannon straight ahead, twin pulse lasers stand in for pincers, and a turret behind the cockpit carries LRMs and a pair of lasers. Too low and long to punch or kick.',
    weapons: [['AC20', 'RT'], ['SK10', 'LT'], ['MPL', 'LA'], ['MPL', 'RA'], ['MLAS', 'CT'], ['MLAS', 'CT']], ammo: { AC20: 2, SK10: 1 },
    model: { legs: 'spider', torso: 'low', armL: 'gun', armR: 'gun', shoulders: 'missile', head: 'front', bulk: 1.25 },
  },
  rampart: {
    name: 'Rampart', code: 'RMP-95', tons: 95, walk: 3, jump: 0, sinks: 14, arms: true, melee: 'punch',
    role: 'Siege Tank', desc: 'A gun turret on two armoured tracks. A siege autocannon for anything that comes close, rotary cannons on both arms and an LRM battery over each shoulder for everything else. Tracks cannot kick, but the gun-arms still swing.',
    weapons: [['AC20', 'RT'], ['AC2', 'LA'], ['SK10', 'LA'], ['AC2', 'RA'], ['SK10', 'RA']], ammo: { AC20: 2, AC2: 1, SK10: 2 },
    model: { legs: 'human', torso: 'box', armL: 'gun', armR: 'gun', shoulders: 'missile', head: 'flush', bulk: 1.4 },
  },
  juggernaut: { // the THR-100 Thresher (kept the id so careers, saves and missions carry over)
    name: 'Thresher', code: 'THR-100', tons: 100, walk: 3, jump: 0, sinks: 21, arms: true,
    role: 'Brawler', desc: 'A walking fortress in olive camouflage. A rotary autocannon in its right hand, a heavy fist and twin pulse lasers on its left, an LRM battery on its shoulder and a cluster of guns in its chest.',
    weapons: [['AC10', 'RA'], ['MPL', 'LA'], ['MPL', 'LA'], ['SK20', 'LT'], ['MLAS', 'CT'], ['MLAS', 'CT'], ['SLAS', 'HD']], ammo: { AC10: 2, SK20: 2 },
    model: { legs: 'human', torso: 'box', armL: 'hand', armR: 'gun', shoulders: 'missile', head: 'flush', bulk: 1.45 },
  },
  hammerfall: {
    name: 'Hammerfall', code: 'HMF-100', tons: 100, walk: 3, jump: 0, sinks: 19, arms: true,
    role: 'Siege Assault', desc: 'The biggest frame on the field. Rotary cannons on both shoulders, a large and a medium laser in each gun-pod arm, two more lasers in the chest, and armour everywhere.',
    weapons: [['AC5', 'LT'], ['AC5', 'RT'], ['LLAS', 'LA'], ['MLAS', 'LA'], ['LLAS', 'RA'], ['MLAS', 'RA'], ['MLAS', 'CT'], ['MLAS', 'CT']], ammo: { AC5: 4 },
    model: { legs: 'human', torso: 'box', armL: 'gun', armR: 'gun', shoulders: 'missile', head: 'flush', bulk: 1.5 },
  },

  // ---- fixed emplacements. Never sold or deployed by the player: they guard bases, depots and
  // gates. Destroy its core, head or every gun to finish it. A turret never moves or falls, turns to fire in any direction and is a little easier
  // to hit (it can't dodge). Hit locations: Turret head (sensors and crew), Core, two gun mounts.
  sentry: {
    name: 'Sentry Turret', code: 'STY-1', tons: 25, walk: 0, jump: 0, sinks: 10, arms: false, turret: true,
    role: 'Gun Turret', desc: 'A squat laser turret on an armoured base. Two medium lasers that turn to face anything in range. Light armour: destroy its core, or knock out both guns, and it is finished.',
    weapons: [['MLAS', 'LT'], ['MLAS', 'RT']],
    model: { legs: 'none', torso: 'round', armL: 'none', armR: 'none', shoulders: 'none', head: 'top', bulk: 0.9 },
  },
  spire: {
    name: 'Spire Missile Tower', code: 'SPR-2', tons: 35, walk: 0, jump: 0, sinks: 10, arms: false, turret: true,
    role: 'Missile Tower', desc: 'A tall tower with two LRM racks. Deadly at long range, but LRMs can\'t lock on at 6 hexes or less: get in close and it can barely touch you.',
    weapons: [['SK10', 'LT'], ['SK10', 'RT']], ammo: { SK10: 2 },
    model: { legs: 'none', torso: 'box', armL: 'none', armR: 'none', shoulders: 'missile', head: 'top', bulk: 0.9 },
  },
  citadel: {
    name: 'Citadel Bunker', code: 'CTD-3', tons: 60, walk: 0, jump: 0, sinks: 12, arms: false, turret: true,
    role: 'Gun Bunker', desc: 'A low concrete bunker with a heavy autocannon in its turret and a laser either side. Very thick armour: it takes big guns, or a lot of patience, to crack it.',
    weapons: [['AC10', 'CT'], ['MLAS', 'LT'], ['MLAS', 'RT']], ammo: { AC10: 2 },
    model: { legs: 'none', torso: 'box', armL: 'none', armR: 'none', shoulders: 'none', head: 'flush', bulk: 1.2 },
  },
};
export const TURRETS = ['sentry', 'spire', 'citadel'];
export const isTurret = (id) => !!MECHS[id]?.turret;
// pivot: missile launchers in this location sit on a swivel mount and fire in any direction.
// melee: 'none' = no punches or kicks (wheels, scorpion legs), 'punch' = arms only (tracks can't kick).
export const pivotLoc = (id) => MECHS[id]?.pivot || null;
export const canKick = (id) => !MECHS[id]?.melee;
export const canPunch = (id) => MECHS[id]?.melee !== 'none';
export const MECH_ORDER = ['skitter', 'drifter', 'needle', 'breacher', 'vesper', 'glint', 'bounder', 'mantis', 'arbiter', 'halberd', 'bastion', 'warden', 'ridgeback', 'ravager', 'monolith', 'rampart', 'juggernaut', 'hammerfall'];
export function weightClass(tons) { return tons < 40 ? 'LIGHT' : tons < 60 ? 'MEDIUM' : tons < 80 ? 'HEAVY' : 'ASSAULT'; }
