// Mercenary career: credits, owned mechs (with carried damage), pilots, contracts,
// repairs, salvage, story contracts and the Free Battle unlock.
import { MECHS, MECH_ORDER } from './data/mechs.js';
import { BIOME_ORDER } from './data/terrain.js';
import { CAMPAIGNS, FACTIONS, ENEMY_NAMES } from './data/campaign.js';
import { buildUnit, LOCS, isLocDestroyed } from './engine/unit.js';
import { makeRng } from './engine/rng.js';
import { settings, saveSettings } from './settings.js';
import { chassisPower, mechPower } from './engine/power.js';
import { customValue, analyze, refitQuote, designOf } from './engine/design.js';
import { weaponPrice, ammoPrice } from './data/weapons.js';
import { OBJ_TYPES } from './engine/objectives.js';
import { XP_LEVELS, MAX_LEVEL, applySkills, autoSpend, ARCHETYPES, recruitCost, learnBlock, respecCost, levelOf, pointsFree } from './engine/skills.js';
import { BOOT, BOOT_PAY, bootById, bootMap, INSTRUCTOR, CAMP_NAME } from './data/bootcamp.js';

const KEY = 'ironstride-tactics-career';
export const START_CREDITS = 210000;
export const STARTERS = ['skitter', 'needle', 'vesper'];
export const FREE_UNLOCK_MECHS = 4;
export const MAX_PILOTS = 6; // barracks; a lance still deploys at most 4
export const RECRUITS = 4;
const STORY_NEEDS = [3, 4, 4, 4, 4]; // mechs owned before each story contract appears
const RANKS = [[0, 'Recruit'], [3, 'Mercenary'], [8, 'Veteran'], [15, 'Ace'], [25, 'Legend']];

// ---------------------------------------------------------------- prices
export function price(id) {
  const t = MECHS[id].tons;
  return Math.round((t * t * 45 + t * 4000) / 5000) * 5000;
}
// Resale: up to 45% of list price in perfect condition, never below 25% (wrecks sell for scrap at 25%)
export const sellValue = (m) => {
  if (m.loaner) return 0;
  const frac = m.wrecked ? 0.25 : Math.max(0.25, 0.45 * conditionFrac(m));
  const parts = m.design ? customValue(m.chassis, m.design, price(m.chassis)) * (m.wrecked ? 0.15 : 0.4) : 0;
  return Math.round((price(m.chassis) * frac + parts) / 1000) * 1000;
};
function fullUnit(m) { return typeof m === 'string' ? buildUnit(m) : buildUnit(m.chassis, { design: m.design }); }
// a custom name is a variant of the model: "Mantis (Spider)"
export const mechName = (m) => (m.name ? `${MECHS[m.chassis].name} (${variantName(m)})` : MECHS[m.chassis].name);
// a variant called "Juggernaut Heavy" on a Juggernaut shows as "Juggernaut (Heavy)"
export function variantName(m) {
  const base = MECHS[m.chassis].name, n = (m.name || '').trim();
  const cut = n.toLowerCase().startsWith(base.toLowerCase() + ' ') ? n.slice(base.length).trim() : n;
  return cut || n;
}
export function conditionFrac(m) {
  if (m.wrecked) return 0;
  const u = fullUnit(m);
  const a0 = Object.values(u.armor).reduce((s, v) => s + v, 0), s0 = Object.values(u.struct).reduce((s, v) => s + v, 0);
  const a = m.armor ? Object.values(m.armor).reduce((s, v) => s + Math.max(0, v), 0) : a0;
  const st = m.struct ? Object.values(m.struct).reduce((s, v) => s + Math.max(0, v), 0) : s0;
  return (a + st * 1.5) / (a0 + s0 * 1.5);
}
export function repairCost(m) {
  if (!m.armor && !m.struct && !m.wrecked) return 0;
  const u = fullUnit(m);
  let c = 0;
  for (const k of Object.keys(u.armor)) c += Math.max(0, u.armor[k] - Math.max(0, m.armor?.[k] ?? u.armor[k])) * 60;
  for (const k of Object.keys(u.struct)) c += Math.max(0, u.struct[k] - Math.max(0, m.struct?.[k] ?? u.struct[k])) * 300;
  c *= m.repairMult || 1; // Quartermaster
  if (m.wrecked) c += price(m.chassis) * (m.wreckRate ?? 0.3);
  return Math.round(c / 500) * 500;
}

// ---------------------------------------------------------------- save / load
export function loadCareer() { try { return migrate(JSON.parse(localStorage.getItem(KEY) || 'null')); } catch { return null; } }
// v2: pilots carry XP totals and skill trees instead of the old 4-XP steps
function migrate(c) {
  if (!c) return c;
  let dirty = false;
  for (const p of c.pilots) {
    if (p.skills) continue;
    const skills = [];
    if (p.gunnery <= 4) skills.push('g1');
    if (p.gunnery <= 3) skills.push('g3');
    if (p.piloting <= 5) skills.push('p1');
    if (p.piloting <= 4) skills.push('p3');
    p.baseG = p.gunnery + skills.filter((x) => x[0] === 'g').length;
    p.baseP = p.piloting + skills.filter((x) => x[0] === 'p').length;
    if (p.baseG === 5) delete p.baseG;
    if (p.baseP === 6) delete p.baseP;
    p.skills = skills;
    p.xp = XP_LEVELS[Math.min(MAX_LEVEL, skills.length)] + Math.round((p.xp || 0) * 40);
    applySkills(p);
    dirty = true;
  }
  if (!c.recruits) { c.recruits = genRecruits(c); dirty = true; }
  if (dirty) saveCareer(c);
  return c;
}
export function saveCareer(c) { localStorage.setItem(KEY, JSON.stringify(c)); }
export function deleteCareer() { localStorage.removeItem(KEY); }
export function freeUnlocked() { return !!settings.freeUnlocked; }
export function ownedCount(c) { return c ? c.mechs.filter((m) => !m.loaner).length : 0; }
export function rankOf(c) { let r = RANKS[0][1]; for (const [n, name] of RANKS) if ((c?.won || 0) >= n) r = name; return r; }

const FIRST = ['Vex', 'Rook', 'Ash', 'Nova', 'Kade', 'Juno', 'Sable', 'Tycho', 'Mara', 'Brann', 'Ilka', 'Corvo', 'Dax', 'Wren', 'Pike', 'Talia'];
const LAST = ['Marrow', 'Holt', 'Sorne', 'Drey', 'Venn', 'Hask', 'Iver', 'Leng', 'Cole', 'Thane', 'Rusk', 'Orlo'];
function pilotName(rng) { return `${FIRST[Math.floor(rng() * FIRST.length)]} ${LAST[Math.floor(rng() * LAST.length)]}`; }

// boot: start in Boot Camp with no mech (the first mission buys one). Otherwise buy `starter`
// now and skip Boot Camp, which pays out its whole purse up front.
export function newCareer({ callsign, faction, starter, boot = false }) {
  const seed = (Date.now() % 1e9) | 0;
  const c = {
    v: 1, seed, callsign, faction, credits: boot ? START_CREDITS : START_CREDITS - price(starter) + BOOT_PAY, nextId: 1,
    boot: boot ? { next: 0, done: {} } : { next: BOOT.length, done: Object.fromEntries(BOOT.map((b) => [b.id, true])), skipped: true },
    mechs: [], pilots: [applySkills({ id: 0, name: callsign, xp: XP_LEVELS[2], skills: ['g1', 'p1'], kills: 0, missions: 0, commander: true })],
    contracts: [], story: 0, won: 0, lost: 0, earned: 0, trainingPaid: false, pending: null, log: [],
  };
  if (!boot) addMech(c, starter);
  c.contracts = genBoard(c);
  c.recruits = genRecruits(c);
  saveCareer(c);
  return c;
}
export function addMech(c, chassis, opts = {}) {
  const m = { uid: c.nextId++, chassis, armor: null, struct: null, wrecked: false, loaner: !!opts.loaner };
  c.mechs.push(m);
  checkUnlock(c);
  return m;
}
// Free Battle unlocks permanently once you own 4 mechs at once
export function checkUnlock(c) {
  if (!settings.freeUnlocked && ownedCount(c) >= FREE_UNLOCK_MECHS) {
    settings.freeUnlocked = true;
    saveSettings();
    return true;
  }
  return false;
}

// ---------------------------------------------------------------- market / hangar / pilots
export function buy(c, chassis) {
  if (mechUnlockAt(chassis) > (c.won || 0)) return `Unlocks at ${RANK_AT[mechUnlockAt(chassis)]} rank`;
  const p = price(chassis);
  if (c.credits < p) return 'Not enough credits';
  c.credits -= p;
  addMech(c, chassis);
  c.mechs = c.mechs.filter((m) => !m.loaner); // the loaner goes back once you buy your own
  saveCareer(c);
  return null;
}
export function sell(c, uid) {
  const m = c.mechs.find((x) => x.uid === uid);
  if (!m) return 'No such mech';
  if (m.loaner) return 'The loaner mech is on loan: it can\'t be sold';
  c.credits += sellValue(m);
  c.mechs = c.mechs.filter((x) => x !== m);
  ensureLoaner(c); // selling your last mech while broke still leaves you something to fight with
  saveCareer(c);
  return null;
}
export function repair(c, uid) {
  const m = c.mechs.find((x) => x.uid === uid);
  const cost = repairCost(m);
  if (c.credits < cost) return 'Not enough credits';
  c.credits -= cost;
  m.armor = null; m.struct = null; m.wrecked = false; delete m.wreckRate; delete m.repairMult;
  saveCareer(c);
  return null;
}
export function hire(c, rid) {
  const r = (c.recruits || []).find((x) => x.id === rid);
  if (!r) return 'That pilot has already found other work';
  if (c.pilots.length >= MAX_PILOTS) return `Your barracks are full (${MAX_PILOTS} pilots)`;
  if (c.credits < r.cost) return 'Not enough credits';
  c.credits -= r.cost;
  const p = { id: c.nextId++, name: r.name, xp: r.xp, skills: [...r.skills], archetype: r.archetype, kills: 0, missions: 0 };
  c.pilots.push(applySkills(p));
  c.recruits = c.recruits.filter((x) => x !== r);
  saveCareer(c);
  return null;
}
// The hiring board: candidates arrive with XP already spent in their own trees
export function genRecruits(c) {
  c.recruitRolls = c.recruitRolls || 0;
  const rng = makeRng((c.seed | 0) + ((c.won || 0) + (c.lost || 0)) * 271 + c.recruitRolls * 977 + 13);
  const won = c.won || 0;
  const [lo, hi] = won >= 25 ? [3, 7] : won >= 15 ? [2, 6] : won >= 8 ? [1, 5] : won >= 3 ? [0, 4] : [0, 3];
  const lv = () => lo + Math.floor(rng() * (hi - lo + 1));
  const a = lv();
  const levels = [a, a, lv(), lv()]; // two at the same level, to compare builds
  const types = ARCHETYPES.slice().sort(() => rng() - 0.5);
  const used = new Set(c.pilots.map((p) => p.name));
  return levels.map((L, i) => {
    let name;
    for (let k = 0; k < 20; k++) { name = pilotName(rng); if (!used.has(name)) break; }
    used.add(name);
    const xp = XP_LEVELS[L] + (L < MAX_LEVEL ? Math.floor(rng() * 0.6 * (XP_LEVELS[L + 1] - XP_LEVELS[L])) : 0);
    const p = autoSpend({ skills: [], xp }, types[i].order, L);
    return { id: `r${c.recruitRolls}-${(c.won || 0) + (c.lost || 0)}-${i}`, name, xp, level: L, skills: p.skills, gunnery: p.gunnery, piloting: p.piloting, archetype: types[i].name, cost: recruitCost(xp) };
  });
}
export function newRecruits(c) { c.recruitRolls = (c.recruitRolls || 0) + 1; c.recruits = genRecruits(c); saveCareer(c); }
export function learn(c, pid, id) {
  const p = c.pilots.find((x) => x.id === pid);
  if (!p) return 'No such pilot';
  const why = learnBlock(p, id);
  if (why) return why;
  p.skills.push(id);
  applySkills(p);
  saveCareer(c);
  return null;
}
export function respec(c, pid) {
  const p = c.pilots.find((x) => x.id === pid);
  if (!p) return 'No such pilot';
  if (!p.skills.length) return 'Nothing to retrain';
  const cost = respecCost(p);
  if (c.credits < cost) return `Retraining costs ${cost.toLocaleString()} cr`;
  c.credits -= cost;
  p.skills = [];
  applySkills(p);
  saveCareer(c);
  return null;
}
// Mech Lab: apply a refit (validated, paid for) and custom names
export function refit(c, uid, design, store = null) {
  const m = c.mechs.find((x) => x.uid === uid);
  if (!m) return 'No such mech';
  if (m.wrecked || repairCost(m)) return 'Repair it first: the lab only refits mechs in full working order';
  const a = analyze(m.chassis, design);
  if (a.errors.length) return a.errors[0];
  const cur = storageOf(c);
  const next = store || cur;
  if ([...Object.values(next.w), ...Object.values(next.a)].some((n) => n < 0)) return 'Not enough of that in the Armoury';
  const q = refitQuote(m.chassis, designOf(m), design, price(m.chassis), cur, next);
  if (q.total > c.credits) return `Not enough credits (${q.total.toLocaleString()} cr needed)`;
  c.credits -= q.total;
  c.storage = cleanStore(JSON.parse(JSON.stringify(next)));
  m.design = JSON.parse(JSON.stringify(design));
  m.armor = null; m.struct = null;
  saveCareer(c);
  return null;
}
// ---------------------------------------------------------------- the Armoury (weapons and ammo not fitted to a mech)
// Weapons (by id, mods included) and ammo (tons, by weapon) that aren't fitted to a mech
export function storageOf(c) { c.storage = c.storage || { w: {}, a: {} }; c.storage.w = c.storage.w || {}; c.storage.a = c.storage.a || {}; return c.storage; }
function cleanStore(s) { for (const k of ['w', 'a']) for (const [id, n] of Object.entries(s[k] || {})) if (!n) delete s[k][id]; return s; }
// better hardware reaches the market as your reputation grows
const UNLOCK = [[0, ['SLAS', 'MLAS', 'SPL', 'FLAM', 'MG', 'SRM2', 'RKT4', 'HRKT', 'AC2', 'PD']], [3, ['LLAS', 'MPL', 'RKT6', 'LRM5', 'SK10', 'AC5']], [8, ['LPL', 'ION', 'SK15', 'AC10']], [15, ['HION', 'SK20', 'AC20']], [25, ['RAIL']]];
export const RANK_AT = { 0: 'Recruit', 3: 'Mercenary', 8: 'Veteran', 15: 'Ace', 25: 'Legend' };
// Mechs on sale by rank: lights and the line breaker from the start, heavier frames as you win.
// Story rewards and salvage can still hand you a mech before its rank.
export const MECH_UNLOCK = [
  [0, ['skitter', 'drifter', 'needle', 'breacher', 'vesper', 'glint']],
  [3, ['bounder', 'mantis', 'arbiter']],
  [8, ['halberd', 'bastion', 'warden', 'ridgeback']],
  [15, ['ravager', 'monolith', 'rampart', 'juggernaut']],
  [25, ['hammerfall']],
];
export const mechUnlockAt = (id) => MECH_UNLOCK.find(([, l]) => l.includes(id))?.[0] ?? 0;
export const weaponUnlockAt = (id) => UNLOCK.find(([, l]) => l.includes(id))?.[0] ?? 0;
export function buyPart(c, kind, id) {
  const st = storageOf(c);
  if (kind === 'w') {
    if (weaponUnlockAt(id) > (c.won || 0)) return `Unlocks at ${RANK_AT[weaponUnlockAt(id)]} rank`;
    const p = weaponPrice(id);
    if (c.credits < p) return 'Not enough credits';
    c.credits -= p; st.w[id] = (st.w[id] || 0) + 1;
  } else {
    const p = ammoPrice(id);
    if (c.credits < p) return 'Not enough credits';
    c.credits -= p; st.a[id] = (st.a[id] || 0) + 1;
  }
  saveCareer(c);
  return null;
}
export function sellPart(c, kind, id) {
  const st = storageOf(c);
  const bin = kind === 'w' ? st.w : st.a;
  if (!(bin[id] > 0)) return 'Nothing to sell';
  bin[id]--;
  c.credits += Math.round((kind === 'w' ? weaponPrice(id) : ammoPrice(id)) * 0.5);
  cleanStore(st);
  saveCareer(c);
  return null;
}
export function rename(c, uid, name) {
  const m = c.mechs.find((x) => x.uid === uid);
  if (!m) return 'No such mech';
  const n = String(name || '').replace(/[<>]/g, '').trim().slice(0, 18);
  if (n && n.toLowerCase() !== MECHS[m.chassis].name.toLowerCase()) m.name = n; else delete m.name;
  saveCareer(c);
  return null;
}
export function dismiss(c, pid) {
  const p = c.pilots.find((x) => x.id === pid);
  if (!p || p.commander) return 'You cannot dismiss yourself';
  c.pilots = c.pilots.filter((x) => x !== p);
  saveCareer(c);
  return null;
}
// Never get stuck: no working mech and can't afford one -> free loaner
export function ensureLoaner(c) {
  const usable = c.mechs.filter((m) => !m.wrecked);
  const cheapest = Math.min(...MECH_ORDER.map(price));
  const canFix = c.mechs.some((m) => m.wrecked && repairCost(m) <= c.credits);
  if (!usable.length && c.credits < cheapest && !canFix) { addMech(c, 'skitter', { loaner: true }); saveCareer(c); return true; }
  return false;
}

// ---------------------------------------------------------------- contracts
// value(id) defaults to tonnage; contracts pass a power rating instead
export function pickForce(target, count, seed, value = (id) => MECHS[id].tons, pool = MECH_ORDER) {
  let best = null, bestErr = Infinity;
  let s = seed | 0 || 1;
  const rnd = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
  const scale = value(pool[0]) / MECHS[pool[0]].tons; // keep the noise proportional to the units
  for (let i = 0; i < 400; i++) {
    const f = Array.from({ length: count }, () => pool[Math.floor(rnd() * pool.length)]);
    const t = f.reduce((a, id) => a + value(id), 0);
    const err = Math.abs(t - target) + rnd() * 6 * scale;
    if (err < bestErr) { bestErr = err; best = f; }
  }
  return best.sort((a, b) => MECHS[b].tons - MECHS[a].tons);
}
// Weight limits on a contract: { tons } (whole lance) and/or { maxTons } (per mech)
export function limitText(lim) {
  if (!lim) return '';
  if (lim.maxTons) return lim.maxTons <= 35 ? 'Light mechs only (35t max each)' : `Mechs up to ${lim.maxTons}t each`;
  return `Lance weight limit: ${lim.tons} tons`;
}
export function fitsLimit(lim, chassisList) {
  if (!lim) return null;
  if (lim.maxTons) { const over = chassisList.find((ch) => MECHS[ch].tons > lim.maxTons); if (over) return `The ${MECHS[over].name} is ${MECHS[over].tons}t; this job takes mechs up to ${lim.maxTons}t.`; }
  if (lim.tons) { const t = chassisList.reduce((a, ch) => a + MECHS[ch].tons, 0); if (t > lim.tons) return `Your lance weighs ${t}t; this job allows ${lim.tons}t. Swap a mech for a lighter one.`; }
  return null;
}
// the strongest lance you can field (optionally within a limit and a max size)
export function bestLance(c, lim = null, max = Math.min(4, c.pilots.length)) {
  let mechs = c.mechs.filter((m) => !m.wrecked).sort((a, b) => MECHS[b.chassis].tons - MECHS[a.chassis].tons);
  if (lim?.maxTons) mechs = mechs.filter((m) => MECHS[m.chassis].tons <= lim.maxTons);
  const out = [];
  let t = 0;
  for (const m of mechs) {
    if (out.length >= max) break;
    const mt = MECHS[m.chassis].tons;
    if (lim?.tons && t + mt > lim.tons) continue;
    out.push(m); t += mt;
  }
  return out;
}
function deployable(c) { return bestLance(c); }
const pilotsBest = (c) => c.pilots.slice().sort((a, b) => a.gunnery + a.piloting * 0.4 - (b.gunnery + b.piloting * 0.4));
export function lancePower(c, mechs) {
  const ps = pilotsBest(c);
  return mechs.reduce((s, m, i) => s + (m.chassis ? mechPower(m, ps[i] || { gunnery: 5, piloting: 6 }) : chassisPower(m, ps[i] || { gunnery: 5, piloting: 6 })), 0);
}
const EMPLOYERS = ['Starglass Consortium', 'Harrow Valley Co-op', 'Free Traders of Kiln', 'Hollowfrost Mining Guild', 'Veyra Survey Office', 'Glassworks Cartel',
  'Duskmere Salvage', 'Ashline Rail Authority', 'Saltpan Water Board', 'Copperhook Freight', 'Emberfield Colony Council', 'Lantern Reach Hospice', 'Orrin & Vale Insurers', 'Brightwater Relay Station'];
const OPS = {
  destroy: ['SCRAP RUN', 'CLEAN SWEEP', 'HAMMERFALL', 'RED LEDGER', 'NIGHT WORK', 'PEST CONTROL', 'BAD DEBT', 'DUST DEVIL', 'TIN CAN', 'LOOSE BOLT', 'COLD CALL', 'SHORT FUSE', 'GLASS JAW', 'TRIPWIRE', 'BLACK MARK', 'RUST BUCKET'],
  survive: ['HOLD THE LINE', 'IRON WALL', 'LAST LIGHT', 'STAND FAST', 'DEAD WEIGHT', 'NAIL DOWN', 'FENCE POST', 'LONG NIGHT', 'ANVIL'],
  rescue: ['LIFELINE', 'DOWNED BIRD', 'HOMEWARD', 'TOW LINE', 'NO ONE LEFT', 'COLD START', 'JUMP LEAD', 'LONG WALK'],
  headhunter: ['CROWN SHOT', 'HEADSMAN', 'TOP BRASS', 'KINGPIN', 'CUT THE HEAD', 'MARKED MAN', 'BOUNTY'],
  recon: ['QUIET EYES', 'GHOST WALK', 'LOOKOUT', 'SIGNAL FIRE', 'PAINTED ROCK', 'FAR SIGHT', 'SKYWATCH'],
  raid: ['MATCHSTICK', 'BURN NOTICE', 'SUPPLY CUT', 'EMPTY SHELVES', 'POWDER KEG', 'SCORCHED BIN', 'LIGHTS OUT'],
  zone: ['KING OF THE HILL', 'HIGH GROUND', 'THREE CROWNS', 'TRIANGLE', 'DIG IN', 'TURF WAR', 'FLAGPOLE'],
  salvage: ['BONEYARD', 'FINDERS KEEPERS', 'SCRAP RACE', 'PICK OF THE PILE', 'RAG AND BONE', 'GRAVE ROBBER', 'MAGPIE'],
  duel: ['HIGH NOON', 'ONE ON ONE', 'CHAMPION', 'CIRCLE OF ASH', 'THE CHALLENGE', 'BLOOD PRICE', 'TRIAL BY FIRE'],
  breakthrough: ['SMASH AND GRAB', 'OPEN ROAD', 'BREAKOUT', 'FAST LANE', 'RUNNING START', 'GATECRASH', 'EXIT WOUND', 'SKIP TRACE', 'DAYLIGHT'],
};
// one line of story per job, so boards don't all read the same
const FLAVOR = {
  destroy: ['Raiders hit a supply convoy and are still picking over the wreckage.', 'A scavenger crew has been stripping relay towers along the ridge.', 'Somebody\'s mechs keep probing the perimeter at night.', 'A deserter lance went rogue and is shaking down local farms.', 'Claim jumpers moved onto a dig site that isn\'t theirs.', 'Pirates set up a toll on the trade road.', 'A rival outfit is poaching salvage in the area.'],
  survive: ['A survey team needs cover while they pack up their gear.', 'A stalled cargo hauler needs guarding until the tow arrives.', 'Hold a pumping station while engineers restart it.', 'Keep a field hospital safe until evacuation flyers land.'],
  rescue: ['One of your mechs was cut off in the last job and is sitting powered down behind enemy lines.', 'Your scout lost a leg actuator and went dark mid-patrol. Go get it.', 'A lancemate\'s mech stalled in a sandstorm and the locals have noticed.'],
  headhunter: ['A raider captain has a price on their head and a heavy escort.', 'Take out the commander and the rest of the band scatters.', 'A warlord\'s lieutenant is touring the front. Make it a short tour.'],
  recon: ['Map the enemy sensor beacons without starting a war.', 'Scan three relay masts and get the data home. Shooting is optional.', 'Someone wants to know what\'s out there. Look, don\'t touch.'],
  raid: ['Burn the supply depots feeding a raider camp.', 'Three fuel dumps are keeping an enemy lance in the field. Fix that.', 'Plant charges on the munition stores and be gone before the guards wake up.'],
  zone: ['Hold the three survey markers until the claim is filed.', 'Both sides want the same ridgelines. Whoever holds them longest keeps them.', 'Control the landing zones so the cargo ships can set down.'],
  salvage: ['A battlefield full of wrecks and a rival crew racing you for them.', 'An old fight left valuable scrap lying around. Grab it first.', 'The insurer pays for every wreck you tag before the scavengers do.'],
  duel: ['A champion has called you out by name. The purse is generous.', 'Settle a contract dispute the old way: one mech each.', 'A local lord wants a show. You are the show.'],
  breakthrough: ['A courier package has to reach the north road, no questions asked.', 'Punch through a blockade before the pass closes.', 'Get past a checkpoint the locals say is "lightly" held.', 'Run sensitive cargo through contested ground.'],
};
// chance that a job of this type comes with turrets
const TURRET_ODDS = { raid: 0.75, breakthrough: 0.65, recon: 0.45, zone: 0.45, destroy: 0.3, headhunter: 0.35, salvage: 0.25 };
const TIERS = { easy: { mult: 0.7, pay: 1.0, gunnery: 5, piloting: 6, label: 'Easy' }, normal: { mult: 1.0, pay: 1.4, gunnery: 4, piloting: 5, label: 'Standard' }, hard: { mult: 1.35, pay: 1.9, gunnery: 4, piloting: 4, label: 'Hard' } };

export function genBoard(c) {
  const out = [];
  c.boardRolls = (c.boardRolls || 0);
  const rng = makeRng(c.seed + (c.won + c.lost) * 977 + c.nextId * 13 + c.boardRolls * 7919);
  const pick = (arr, used) => { const free = arr.filter((x) => !used.has(x)); const x = (free.length ? free : arr)[Math.floor(rng() * (free.length ? free : arr).length)]; used.add(x); return x; };
  const dep = deployable(c);
  const myTons = dep.reduce((s, m) => s + MECHS[m.chassis].tons, 0) || 20;
  const n = Math.max(1, dep.length);
  const first = c.won + c.lost === 0;
  // plenty of easy work while you build up a lance; more variety once you're established
  const early = ownedCount(c) < FREE_UNLOCK_MECHS;
  const tiers = first ? ['easy', 'easy', 'easy', 'normal'] : early ? ['easy', 'easy', 'easy', 'normal', 'hard'] : ['easy', 'easy', 'normal', 'normal', 'normal', 'hard'];
  const usedTitles = new Set(c.lastTitles || []), usedEmp = new Set(), usedLineups = new Set(), usedFlavor = new Set(), usedBiomes = new Set(), usedTypes = new Map();
  const owned = c.mechs.filter((m) => !m.wrecked && !m.loaner);
  tiers.forEach((tier, i) => {
    const T = TIERS[tier];
    // mission type: a weighted pick, with repeats on the same board made unlikely
    const W = early
      ? { destroy: 26, survive: 10, breakthrough: 9, recon: 13, salvage: 13, headhunter: 10, raid: 10, zone: n >= 2 ? 7 : 0, rescue: n >= 2 ? 9 : 0, duel: 5 }
      : { destroy: 12, survive: 8, breakthrough: 8, recon: 10, salvage: 11, headhunter: 11, raid: 11, zone: 11, rescue: 12, duel: 8 };
    let type = 'destroy';
    if (!(first && i === 0)) {
      const ent = Object.entries(W).map(([k, w]) => [k, w / (1 + 3 * (usedTypes.get(k) || 0))]);
      let r = rng() * ent.reduce((a, [, w]) => a + w, 0);
      for (const [k, w] of ent) { r -= w; if (r <= 0) { type = k; break; } }
    }
    usedTypes.set(type, (usedTypes.get(type) || 0) + 1);
    // weight limits once you have a stable to choose from
    let limit = null;
    if (!early && type !== 'duel' && rng() < 0.4) {
      const fullT = deployable(c).reduce((a, m) => a + MECHS[m.chassis].tons, 0);
      const lights = owned.filter((m) => MECHS[m.chassis].tons <= 35).length, mediums = owned.filter((m) => MECHS[m.chassis].tons <= 55).length;
      const r = rng();
      if (r < 0.25 && lights >= 2) limit = { maxTons: 35 };
      else if (r < 0.55 && mediums >= 2) limit = { maxTons: 55 };
      else limit = { tons: Math.max(Math.min(...owned.map((m) => MECHS[m.chassis].tons)) * 2, Math.round((fullT * (0.6 + rng() * 0.2)) / 5) * 5) };
    }
    const lanceMax = type === 'duel' ? 1 : Math.min(4, c.pilots.length);
    const lance = bestLance(c, limit, lanceMax);
    const ln = Math.max(1, lance.length);
    const myPow = lancePower(c, lance.length ? lance : [{ chassis: 'skitter' }]);
    let count = type === 'duel' ? 1 : Math.max(1, Math.min(5, ln + (tier === 'hard' ? 1 : 0) - (tier === 'easy' && ln > 2 ? 1 : 0)));
    if (type === 'rescue') count = Math.max(1, count - 1); // one of yours starts stranded and can't fight
    if (tier === 'easy' && ln === 1 && myPow >= 250 && rng() < 0.3 && type !== 'duel') count = 2; // a pair of light raiders
    // extra enemies beyond your lance size scale gently, or a lone mech meets two heavies
    const effN = type === 'rescue' ? Math.max(1, ln - 1) : ln;
    const ratio = count > effN ? Math.sqrt(count / effN) : count / effN;
    const jitter = tier === 'easy' ? 0.7 + rng() * 0.6 : 0.85 + rng() * 0.3;
    const typePow = { rescue: 0.95, recon: 0.9, raid: 0.95, salvage: 0.95, duel: 1.05 }[type] || 1;
    const myEff = type === 'rescue' ? myPow * (effN / ln) : myPow;
    const target = myEff * T.mult * jitter * ratio * typePow;
    const epilot = { gunnery: T.gunnery, piloting: T.piloting };
    const value = (id) => chassisPower(id, epilot);
    let enemies;
    for (let tries = 0; tries < 10; tries++) {
      const t = tries ? target * (0.65 + rng() * 0.6) : target; // nudge the size if this lineup is already on the board
      enemies = first && i === 0 ? ['skitter'] : pickForce(Math.max(value('skitter') * count, t), count, Math.floor(rng() * 1e9), value);
      if (!usedLineups.has(enemies.join())) break;
    }
    usedLineups.add(enemies.join());
    // fixed turrets guard some jobs: depots, gates, beacons, forward lines (never the first job)
    let turrets = [];
    if (!(first && i === 0) && rng() < (TURRET_ODDS[type] || 0)) {
      const tn = tier === 'hard' ? 2 + (rng() < 0.4 ? 1 : 0) : tier === 'normal' ? 1 + (rng() < 0.4 ? 1 : 0) : 1;
      const pool = tier === 'easy' ? ['sentry'] : tier === 'normal' ? ['sentry', 'sentry', 'spire'] : ['sentry', 'spire', 'citadel'];
      turrets = Array.from({ length: tn }, () => pool[Math.floor(rng() * pool.length)]);
    }
    const eTons = enemies.reduce((s, id) => s + MECHS[id].tons, 0) + turrets.reduce((s, id) => s + MECHS[id].tons * 0.6, 0);
    const ePow = (enemies.reduce((s, id) => s + value(id), 0) + turrets.reduce((s, id) => s + value(id) * 0.6, 0)) * (type === 'headhunter' ? 1.08 : 1);
    const typeMult = { survive: 0.9, breakthrough: 1.1, rescue: 1.3, headhunter: 1.2, recon: 0.95, raid: 1.15, zone: 1.1, salvage: 0.85, duel: 1.5 }[type] || 1;
    const pay = Math.round((eTons * 1700 * T.pay * typeMult * (limit ? 1.1 : 1) + 18000) / 1000) * 1000;
    const biome = pick(BIOME_ORDER, usedBiomes);
    const ef = rng() < 0.5 ? 'cinder' : 'argent';
    const bodies = enemies.length + (type === 'duel' ? 1 : ln);
    let size = bodies <= 4 ? 'small' : bodies <= 7 ? 'medium' : 'large';
    if (['recon', 'raid', 'zone', 'salvage', 'rescue'].includes(type) && size === 'small') size = 'medium';
    if (type === 'duel') size = 'small';
    // bigger fights (3+ mechs a side) get room to manoeuvre, and a few more rounds to use it
    else if (ln >= 3 && enemies.length >= 3) size = 'huge';
    const objective = {
      survive: { type, turns: 7 }, breakthrough: { type, needed: Math.max(1, Math.ceil(ln / 2)), maxTurns: 14 },
      rescue: { type, maxTurns: 18 }, headhunter: { type, maxTurns: 20 }, recon: { type, maxTurns: 14 }, raid: { type, maxTurns: 16 },
      zone: { type, maxTurns: 15, target: 10 }, salvage: { type, maxTurns: 14 }, duel: { type: 'destroy', duel: true, maxTurns: 20 },
    }[type] || { type, maxTurns: 25 };
    if (size === 'huge' && objective.maxTurns) objective.maxTurns += 3;
    out.push({
      id: `${Date.now().toString(36)}${i}`, kind: 'job', tier, type, enemies, ...(turrets.length ? { turrets } : {}), pay, biome, size, limit, lanceMax,
      myPow: Math.round(myEff), ePow: Math.round(ePow),
      bonusPer: type === 'salvage' ? Math.round((pay * 0.12) / 1000) * 1000 : 0,
      seed: Math.floor(rng() * 1e9), salvage: type !== 'duel' && (tier !== 'easy' || rng() < 0.5),
      title: pick(OPS[type], usedTitles), employer: pick(EMPLOYERS, usedEmp), flavor: pick(FLAVOR[type], usedFlavor),
      enemyFaction: ef, gunnery: T.gunnery, piloting: T.piloting, objective,
    });
  });
  c.lastTitles = out.map((k) => k.title);
  return out;
}
// Ask around for different work (free): rerolls the job board
export function newBoard(c) {
  c.boardRolls = (c.boardRolls || 0) + 1;
  c.contracts = genBoard(c);
  saveCareer(c);
}
export function storyContract(c) {
  const C = CAMPAIGNS[c.faction];
  if (!C || c.story >= C.missions.length) return null;
  if (ownedCount(c) < STORY_NEEDS[c.story]) return { locked: true, needs: STORY_NEEDS[c.story], mission: C.missions[c.story] };
  return storyFrom(c, c.story);
}
function storyFrom(c, i, replay = false) {
  const C = CAMPAIGNS[c.faction], m = C.missions[i];
  return {
    id: (replay ? 'replay-' : 'story-') + m.id, kind: 'story', storyIndex: i, tier: 'story', type: m.objective.type, title: m.title, location: m.location,
    biome: m.biome, size: m.size, seed: m.seed, enemies: m.enemies.map((e) => e.chassis), named: m.enemies, objective: m.objective,
    pay: replay ? REPLAY_PAY(i) : 100000 + i * 60000, reward: replay ? null : m.reward, salvage: true, briefing: m.briefing, employer: FACTIONS[c.faction].name, enemyFaction: C.enemy,
    replay,
  };
}
// Finished story missions can be fought again: half the purse, no reward mech, and the story stays where it is.
const REPLAY_PAY = (i) => Math.round((100000 + i * 60000) / 2 / 1000) * 1000;
export function storyReplay(c, i) {
  const C = CAMPAIGNS[c.faction];
  return C && i >= 0 && i < c.story ? storyFrom(c, i, true) : null;
}
// Any contract the career can launch: the next story mission, a story replay, a job on the
// board, or the last job fought again from its debrief.
export function findContract(c, id) {
  const st = storyContract(c);
  if (st && !st.locked && st.id === id) return st;
  if (String(id).startsWith('boot-')) return bootContract(c, BOOT.findIndex((b) => 'boot-' + b.id === id));
  if (String(id).startsWith('replay-')) { const C = CAMPAIGNS[c.faction]; const i = C ? C.missions.findIndex((m) => 'replay-' + m.id === id) : -1; return storyReplay(c, i); }
  return c.contracts.find((x) => x.id === id) || (c.replayJob?.id === id ? c.replayJob : null);
}
// After a debrief: set up the same mission again. Returns the contract id to brief, or null.
export function replayAfter(c, k) {
  if (!k) return null;
  if (k.kind === 'boot') return k.id;
  if (k.kind === 'story') {
    const st = storyContract(c);
    if (st && !st.locked && st.storyIndex === k.storyIndex) return st.id; // lost it: the story mission is still next
    return storyReplay(c, k.storyIndex)?.id || null;
  }
  c.replayJob = JSON.parse(JSON.stringify(k));
  saveCareer(c);
  return k.id;
}
export function contractBrief(k) {
  if (k.kind === 'story' || k.kind === 'boot') return k.briefing;
  const o = k.objective, mt = o.maxTurns;
  const what = {
    destroy: 'Destroy every hostile mech in the area.', survive: `Hold your ground for ${o.turns} rounds.`, breakthrough: `Get ${o.needed} of your mechs off the NORTH edge within ${mt} rounds.`,
    rescue: `One mech you deploy starts stranded and powered down mid-map with a damaged leg. Reach it with another mech to restart it, then walk it off the SOUTH edge within ${mt} rounds. If it is destroyed, the job fails.`,
    headhunter: `Destroy the enemy commander (the heaviest mech, flown by an elite pilot) within ${mt} rounds. The rest of their lance retreats once the commander falls.`,
    recon: `Scan 3 beacons: end a move within 2 hexes of each one. The job is done the moment the last is scanned (${mt} rounds). You don't have to fight.`,
    raid: `Plant charges on 3 supply depots: end a move next to one, and that mech holds its fire that round. The depot blows at the end of the round. ${mt} rounds.`,
    zone: `Three zones sit across the middle of the map. At the end of every round you score a point for each zone only you occupy. First to ${o.target}, or the leader after ${mt} rounds, wins.`,
    salvage: `Wrecks are scattered across the field. End a move next to one to claim it. Claim more than the enemy to win; each wreck you claim pays a ${(k.bonusPer || 0).toLocaleString()} cr bonus.`,
    duel: 'One mech each. You choose who goes in. No salvage, just the purse.',
  }[k.type];
  const one = k.turrets?.length === 1;
  const tur = k.turrets?.length ? ` ${one ? 'A fixed turret guards' : `${k.turrets.length} fixed turrets guard`} the area: ${k.type === 'destroy' ? (one ? 'it counts as a hostile, so destroy it too' : 'they count as hostiles, so destroy them too') : one ? 'it never moves, so go round it or take it out' : 'they never move, so go round them or take them out'}.` : '';
  return `${k.employer} is hiring.${k.flavor ? ' ' + k.flavor : ''} ${k.enemies.length} hostile mech${k.enemies.length > 1 ? 's' : ''} ${k.type === 'survive' ? 'will hit your position' : k.enemies.length > 1 ? 'are operating in the area' : 'is operating in the area'}.${tur}\n\n${what}${k.limit ? `\n\n${limitText(k.limit)}.` : ''}${k.salvage ? '\n\nSalvage rights included: you may claim one wreck afterwards.' : ''}`;
}

// Build a battle config for a contract with chosen owned mechs (uids)
export function contractConfig(c, k, uids, mapgen, opts = {}) {
  const pids = opts.pids || c.pilots.map((p) => p.id);
  const deploy = uids.map((uid, i) => ({ uid, pid: pids[i] }));
  const objective = JSON.parse(JSON.stringify(k.objective));
  if (k.type === 'rescue') objective.vip = Math.max(0, uids.indexOf(opts.strand ?? uids[uids.length - 1]));
  let named = k.named;
  if (k.type === 'headhunter' && !named) {
    const ti = k.enemies.reduce((bi, id, i) => (MECHS[id].tons > MECHS[k.enemies[bi]].tons ? i : bi), 0);
    const names = ENEMY_NAMES[k.enemyFaction] || ENEMY_NAMES.argent;
    named = k.enemies.map((ch, i) => (i === ti ? { chassis: ch, name: 'Commander ' + names[(k.seed >> 3) % names.length].split(' ').pop(), gunnery: Math.max(2, k.gunnery - 1), piloting: Math.max(2, k.piloting - 1) } : { chassis: ch }));
    objective.target = deploy.length + ti;
  }
  if (k.type === 'duel') {
    const names = ENEMY_NAMES[k.enemyFaction] || ENEMY_NAMES.argent;
    named = [{ chassis: k.enemies[0], name: 'Champion ' + names[(k.seed >> 5) % names.length].split(' ').pop(), gunnery: Math.max(2, k.gunnery - 1), piloting: k.piloting }];
  }
  const F = FACTIONS[c.faction], E = FACTIONS[k.enemyFaction] || FACTIONS.argent;
  const names = ENEMY_NAMES[k.enemyFaction] || ENEMY_NAMES.argent;
  c.pending = { contract: k, deploy };
  saveCareer(c);
  return {
    seed: k.seed, map: k.kind === 'boot' ? bootMap({ ...bootById(k.bootId).battle.map, enemies: k.named }) : mapgen({ size: k.size, biome: k.biome, seed: k.seed }), objective,
    meta: { mode: 'career', contract: k.id, ...(k.kind === 'boot' ? { boot: k.bootId } : {}) },
    sides: [
      { name: c.callsign + "'s Lance", colors: F.colors, units: deploy.map(({ uid, pid }) => {
        const m = c.mechs.find((x) => x.uid === uid), p = c.pilots.find((x) => x.id === pid);
        return { chassis: m.chassis, design: m.design || undefined, name: m.name ? mechName(m) : undefined, pilot: { name: p.name, gunnery: p.gunnery, piloting: p.piloting, skills: [...(p.skills || [])], bond: (p.skills || []).includes('c2c') && (p.bond?.[m.chassis] || 0) >= 3 }, damage: m.armor || m.struct ? { armor: m.armor || {}, struct: m.struct || {} } : null };
      }) },
      { name: k.kind === 'boot' ? 'Training range' : E.short, ai: true, difficulty: k.difficulty || (k.tier === 'hard' ? 'elite' : k.tier === 'easy' ? 'recruit' : 'veteran'), colors: E.colors,
        units: [...(named || k.enemies.map((ch) => ({ chassis: ch }))), ...(k.turrets || []).map((ch) => ({ chassis: ch }))].map((e, i) => ({ chassis: e.chassis, at: e.at, damage: e.damage, name: k.kind === 'boot' ? e.name : undefined,
          pilot: { name: MECHS[e.chassis].turret ? (e.name ? 'Gun crew' : `Gun crew ${i + 1}`) : e.name || names[i % names.length], gunnery: e.gunnery ?? k.gunnery, piloting: e.piloting ?? k.piloting } })) },
    ],
  };
}

// Apply a finished battle. Returns a debrief: { won, pay, lines, salvage: [chassis...] }
export function settle(c, state) {
  const P = c.pending;
  if (!P) return null;
  const k = P.contract;
  const won = state.winner === 0;
  const lines = [];
  let pay = 0;
  const mine = state.units.filter((u) => u.side === 0);
  mine.forEach((u, i) => {
    const d = P.deploy[i];
    const m = c.mechs.find((x) => x.uid === d.uid);
    const p = c.pilots.find((x) => x.id === d.pid);
    if (m) {
      if (u.destroyed) {
        // wrecks are always dragged home; recovering them after a defeat costs more
        m.wrecked = true; m.wreckRate = k.kind === 'boot' ? 0.1 : won ? 0.25 : 0.4; // the range crew drags training wrecks home cheap
        m.armor = {}; m.struct = {};
        for (const k of Object.keys(u.armor)) m.armor[k] = 0;
        for (const l of LOCS) m.struct[l] = 0;
        lines.push(`${u.name} was destroyed. ${won ? 'The wreck was recovered' : 'Your crew dragged the wreck home under fire'} (rebuild ${repairCost(m).toLocaleString()} cr).`);
      } else {
        m.armor = { ...u.armor }; m.struct = { ...u.struct };
        const rc = repairCost(m);
        if (rc) lines.push(`${u.name} needs repairs (${rc.toLocaleString()} cr).`);
      }
    }
    if (p) {
      const killed = u.destroyed && (u.deathCause === 'pilot killed' || u.deathCause === 'cockpit destroyed');
      if (killed && !p.commander) { c.pilots = c.pilots.filter((x) => x !== p); lines.push(`${p.name} was killed in action.`); return; }
      if (killed && p.commander) { c.credits -= 15000; lines.push(`You were pulled from the wreck alive. Medical bill: 15,000 cr.`); }
      p.missions++;
      p.kills += u.pilot.kills;
      const before = levelOf(p.xp || 0);
      const gain = (won ? 100 : 50) + 50 * u.pilot.kills;
      p.xp = (p.xp || 0) + gain;
      const after = levelOf(p.xp);
      lines.push(`${p.name} +${gain} XP${after > before ? `: reached level ${after}! ${after - before} skill point${after - before > 1 ? 's' : ''} to spend in the Pilots tab.` : '.'}`);
      if (m) { p.bond = p.bond || {}; p.bond[m.chassis] = (p.bond[m.chassis] || 0) + 1; }
      if (m && !u.destroyed && (p.skills || []).includes('c3')) m.repairMult = 0.85;
    }
  });
  let salvage = [];
  if (k.kind === 'boot') {
    // training doesn't count towards wins, losses or rank; it pays once per career
    if (won) {
      const first = markBoot(c, k.bootId);
      pay = first ? bootById(k.bootId).pay : 0;
      c.credits += pay; c.earned += pay;
      lines.unshift(first ? `Boot Camp: ${k.title} complete.` : `Boot Camp: ${k.title} complete again (practice: no pay).`);
    }
    c.pending = null; c.replayJob = null;
    ensureLoaner(c);
    saveCareer(c);
    return { won, pay, lines, salvage: [], salvageRights: false, contract: k, unlocked: false, boot: true };
  }
  if (won) {
    pay = k.pay;
    if (k.type === 'salvage' && state.objective.wrecks) {
      const mineW = state.objective.wrecks.filter((w) => w.claimed === 0).length;
      if (mineW) { pay += mineW * k.bonusPer; lines.unshift(`Salvage bonus: ${mineW} wreck${mineW > 1 ? 's' : ''} × ${k.bonusPer.toLocaleString()} cr.`); }
    }
    c.credits += pay;
    c.earned += pay;
    c.won++;
    if (k.kind === 'story' && !k.replay) {
      c.story++;
      if (k.reward) { addMech(c, k.reward); lines.unshift(`${FACTIONS[c.faction].short} grants you a ${MECHS[k.reward].name} (${MECHS[k.reward].tons}t)!`); }
    }
    // salvage: every enemy mech left on the field you hold, destroyed or knocked out (shut down,
    // pilot out cold, or both legs gone), not just the ones blown up
    if (k.salvage) salvage = state.units.filter((u) => u.side === 1 && !u.exited && !u.turret && (u.destroyed || u.shutdown || !u.pilot?.conscious || (isLocDestroyed(u, 'LL') && isLocDestroyed(u, 'RL')))).map((u) => u.chassis);
  } else {
    c.lost++;
  }
  c.pending = null;
  c.replayJob = null;
  c.contracts = genBoard(c);
  c.recruits = genRecruits(c);
  const unlocked = checkUnlock(c);
  ensureLoaner(c);
  saveCareer(c);
  return { won, pay, lines, salvage, salvageRights: !!k.salvage, contract: k, unlocked, story: k.kind === 'story', storyDone: k.kind === 'story' && !k.replay && won && c.story >= CAMPAIGNS[c.faction].missions.length };
}
export const salvageKeepCost = (ch) => Math.round((price(ch) * 0.5) / 1000) * 1000;
export const salvageSellValue = (ch) => Math.round((price(ch) * 0.25) / 1000) * 1000;
export function claimSalvage(c, chassis, keep) {
  if (keep) {
    const cost = salvageKeepCost(chassis);
    if (c.credits < cost) return 'Not enough credits to rebuild it';
    c.credits -= cost;
    addMech(c, chassis);
  } else c.credits += salvageSellValue(chassis);
  saveCareer(c);
  return null;
}

// ---------------------------------------------------------------- Boot Camp
// c.boot: { next (index of the mission in progress), done: { id: true } (paid), skipped }.
// Careers from before Boot Camp have none: every mission is open to replay and pays once.
export const bootActive = (c) => !!c?.boot && !c.boot.skipped && c.boot.next < BOOT.length;
export const bootNext = (c) => (bootActive(c) ? BOOT[c.boot.next] : null);
export const bootDone = (c, id) => !!c?.boot?.done?.[id];
export const bootIndex = (id) => BOOT.findIndex((b) => b.id === id);
// can this mission be started? (in order while Boot Camp is running; any of them afterwards)
export const bootOpen = (c, i) => !bootActive(c) || i <= c.boot.next;
function bootState(c) { if (!c.boot) c.boot = { next: BOOT.length, done: {} }; c.boot.done = c.boot.done || {}; return c.boot; }
// mark a mission done; true the first time (when it pays)
function markBoot(c, id) {
  const B = bootState(c), first = !B.done[id];
  B.done[id] = true;
  if (bootActive(c) && BOOT[B.next].id === id) { B.next++; B.prep = null; }
  return first;
}
// a mission with no battle (or whose screens are done) is finished: pay it out
export function completeBoot(c, id) {
  const first = markBoot(c, id), pay = first ? bootById(id).pay : 0;
  c.credits += pay; c.earned += pay;
  saveCareer(c);
  return pay;
}
// set a mission up before its screens run: hand out its gift, top up money for the second mech,
// make sure there is a skill point to spend. Returns what the steps compare against.
export function startBoot(c, id) {
  const B = bootState(c), b = bootById(id);
  B.given = B.given || {};
  if (b.gift && !B.given[id]) { const st = storageOf(c); st.w[b.gift] = (st.w[b.gift] || 0) + 1; B.given[id] = true; }
  if (id === 'b7' && !B.given.b7 && c.mechs.filter((m) => !m.loaner).length < 2) {
    const need = Math.min(...MECH_ORDER.filter((x) => mechUnlockAt(x) <= (c.won || 0)).map(price)) + Math.min(...(c.recruits || []).map((r) => r.cost), 40000) + 5000;
    if (c.credits < need) { B.grant = need - c.credits; c.credits = need; }
    B.given.b7 = true;
  }
  if (id === 'b8' && !c.pilots.some((p) => pointsFree(p) > 0)) {
    const p = c.pilots.find((x) => x.commander) || c.pilots[0];
    const L = levelOf(p.xp || 0);
    if (L < MAX_LEVEL) p.xp = XP_LEVELS[L + 1];
  }
  saveCareer(c);
  const weapons = (m) => (m.design ? m.design.weapons : MECHS[m.chassis].weapons).filter((w) => w[0] === 'MPL' || w[0].startsWith('MPL')).length;
  return { mpl: c.mechs.filter((m) => !m.loaner).reduce((s, m) => s + weapons(m), 0), skills: c.pilots.reduce((s, p) => s + (p.skills || []).length, 0) };
}
// skip the rest: whatever Boot Camp hasn't paid yet is paid now
export function skipBoot(c) {
  const B = bootState(c);
  let pay = 0;
  for (const b of BOOT) if (!B.done[b.id]) { B.done[b.id] = true; pay += b.pay; }
  B.skipped = true; B.prep = null;
  c.credits += pay;
  saveCareer(c);
  return pay;
}
export function bootContract(c, i) {
  const b = BOOT[i];
  if (!b?.battle) return null;
  const B = b.battle;
  return {
    id: 'boot-' + b.id, kind: 'boot', bootId: b.id, bootIndex: i, tier: 'easy', type: B.objective.type, title: b.title, location: CAMP_NAME, employer: INSTRUCTOR.name,
    biome: B.map.biome || 'temperate', size: 'small', seed: B.map.seed, enemies: B.enemies.map((e) => e.chassis), named: B.enemies, objective: B.objective,
    pay: bootDone(c, b.id) ? 0 : b.pay, salvage: false, briefing: b.reason, lanceMax: b.lance || 1, lanceMin: b.lanceMin || b.lance || 1, enemyFaction: 'argent', gunnery: 6, piloting: 6, difficulty: B.difficulty || 'recruit',
  };
}

// ---------------------------------------------------------------- what to do next
// One line for the career bar: { text, go } where go is a hub tab, 'boot' or 'story'
export function nextGoal(c) {
  if (!c) return null;
  if (bootActive(c)) { const b = BOOT[c.boot.next]; return { text: `Boot Camp ${c.boot.next + 1}/${BOOT.length}: ${b.title}`, go: 'boot' }; }
  const mine = c.mechs.filter((m) => !m.loaner);
  if (!mine.length) return { text: `Buy your first mech in the Market (you have ${c.credits.toLocaleString()} cr)`, go: 'market' };
  const fix = c.mechs.filter((m) => !m.loaner && repairCost(m) > 0);
  if (fix.length && fix.some((m) => repairCost(m) <= c.credits)) return { text: `Repair ${fix.length === 1 ? mechName(fix[0]) : `${fix.length} damaged mechs`} in the Hangar`, go: 'hangar' };
  const p = c.pilots.find((x) => pointsFree(x) > 0);
  if (p) return { text: `${p.commander ? 'You have' : `${p.name} has`} a skill point to spend`, go: 'pilots' };
  const st = storyContract(c);
  if (st?.locked) return { text: `Own ${st.needs} mechs to open story mission ${c.story + 1} (you own ${ownedCount(c)}): buy more, or win salvage`, go: mine.length < st.needs && c.credits >= Math.min(...MECH_ORDER.map(price)) ? 'market' : 'contracts' };
  if (st) return { text: `Story mission ${c.story + 1}, ${st.title}, is ready`, go: 'story' };
  return { text: 'Take a contract: tap a pin on the map', go: 'contracts' };
}
export { MECH_ORDER, OBJ_TYPES };
