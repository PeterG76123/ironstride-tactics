// Mercenary career: credits, owned mechs (with carried damage), pilots, contracts,
// repairs, salvage, story contracts and the Free Battle unlock.
import { MECHS, MECH_ORDER } from './data/mechs.js';
import { BIOME_ORDER } from './data/terrain.js';
import { CAMPAIGNS, FACTIONS, ENEMY_NAMES } from './data/campaign.js';
import { buildUnit, LOCS } from './engine/unit.js';
import { makeRng } from './engine/rng.js';
import { settings, saveSettings } from './settings.js';

const KEY = 'ironstride-tactics-career';
export const START_CREDITS = 210000;
export const STARTERS = ['skitter', 'needle', 'vesper'];
export const FREE_UNLOCK_MECHS = 4;
export const TRAINING_PAY = 25000;
export const HIRE = { rookie: { cost: 25000, gunnery: 5, piloting: 6, label: 'Rookie' }, veteran: { cost: 70000, gunnery: 4, piloting: 5, label: 'Veteran' } };
export const MAX_PILOTS = 4;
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
  return Math.round((price(m.chassis) * frac) / 1000) * 1000;
};
function fullUnit(chassis) { return buildUnit(chassis); }
export function conditionFrac(m) {
  if (m.wrecked) return 0;
  const u = fullUnit(m.chassis);
  const a0 = Object.values(u.armor).reduce((s, v) => s + v, 0), s0 = Object.values(u.struct).reduce((s, v) => s + v, 0);
  const a = m.armor ? Object.values(m.armor).reduce((s, v) => s + Math.max(0, v), 0) : a0;
  const st = m.struct ? Object.values(m.struct).reduce((s, v) => s + Math.max(0, v), 0) : s0;
  return (a + st * 1.5) / (a0 + s0 * 1.5);
}
export function repairCost(m) {
  if (!m.armor && !m.struct && !m.wrecked) return 0;
  const u = fullUnit(m.chassis);
  let c = 0;
  for (const k of Object.keys(u.armor)) c += Math.max(0, u.armor[k] - Math.max(0, m.armor?.[k] ?? u.armor[k])) * 60;
  for (const k of Object.keys(u.struct)) c += Math.max(0, u.struct[k] - Math.max(0, m.struct?.[k] ?? u.struct[k])) * 300;
  if (m.wrecked) c += price(m.chassis) * (m.wreckRate ?? 0.3);
  return Math.round(c / 500) * 500;
}

// ---------------------------------------------------------------- save / load
export function loadCareer() { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; } }
export function saveCareer(c) { localStorage.setItem(KEY, JSON.stringify(c)); }
export function deleteCareer() { localStorage.removeItem(KEY); }
export function freeUnlocked() { return !!settings.freeUnlocked; }
export function ownedCount(c) { return c ? c.mechs.filter((m) => !m.loaner).length : 0; }
export function rankOf(c) { let r = RANKS[0][1]; for (const [n, name] of RANKS) if ((c?.won || 0) >= n) r = name; return r; }

const FIRST = ['Vex', 'Rook', 'Ash', 'Nova', 'Kade', 'Juno', 'Sable', 'Tycho', 'Mara', 'Brann', 'Ilka', 'Corvo', 'Dax', 'Wren', 'Pike', 'Talia'];
const LAST = ['Marrow', 'Holt', 'Sorne', 'Drey', 'Venn', 'Hask', 'Iver', 'Leng', 'Cole', 'Thane', 'Rusk', 'Orlo'];
function pilotName(rng) { return `${FIRST[Math.floor(rng() * FIRST.length)]} ${LAST[Math.floor(rng() * LAST.length)]}`; }

export function newCareer({ callsign, faction, starter }) {
  const seed = (Date.now() % 1e9) | 0;
  const c = {
    v: 1, seed, callsign, faction, credits: START_CREDITS - price(starter), nextId: 1,
    mechs: [], pilots: [{ id: 0, name: callsign, gunnery: 4, piloting: 5, xp: 0, kills: 0, missions: 0, commander: true }],
    contracts: [], story: 0, won: 0, lost: 0, earned: 0, trainingPaid: false, pending: null, log: [],
  };
  addMech(c, starter);
  c.contracts = genBoard(c);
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
  m.armor = null; m.struct = null; m.wrecked = false; delete m.wreckRate;
  saveCareer(c);
  return null;
}
export function hire(c, kind) {
  const h = HIRE[kind];
  if (c.pilots.length >= MAX_PILOTS) return 'Your barracks are full (4 pilots)';
  if (c.credits < h.cost) return 'Not enough credits';
  c.credits -= h.cost;
  const rng = makeRng(c.seed + c.nextId * 31);
  c.pilots.push({ id: c.nextId++, name: pilotName(rng), gunnery: h.gunnery, piloting: h.piloting, xp: 0, kills: 0, missions: 0 });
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
export function pickForce(targetTons, count, seed) {
  let best = null, bestErr = Infinity;
  let s = seed | 0 || 1;
  const rnd = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
  for (let i = 0; i < 400; i++) {
    const f = Array.from({ length: count }, () => MECH_ORDER[Math.floor(rnd() * MECH_ORDER.length)]);
    const t = f.reduce((a, id) => a + MECHS[id].tons, 0);
    const err = Math.abs(t - targetTons) + rnd() * 6;
    if (err < bestErr) { bestErr = err; best = f; }
  }
  return best.sort((a, b) => MECHS[b].tons - MECHS[a].tons);
}
function deployable(c) {
  const mechs = c.mechs.filter((m) => !m.wrecked).sort((a, b) => MECHS[b.chassis].tons - MECHS[a.chassis].tons);
  return mechs.slice(0, Math.min(4, c.pilots.length));
}
const EMPLOYERS = ['Starglass Consortium', 'Harrow Valley Co-op', 'Free Traders of Kiln', 'Hollowfrost Mining Guild', 'Veyra Survey Office', 'Glassworks Cartel',
  'Duskmere Salvage', 'Ashline Rail Authority', 'Saltpan Water Board', 'Copperhook Freight', 'Emberfield Colony Council', 'Lantern Reach Hospice', 'Orrin & Vale Insurers', 'Brightwater Relay Station'];
const OPS = {
  destroy: ['SCRAP RUN', 'CLEAN SWEEP', 'HAMMERFALL', 'RED LEDGER', 'NIGHT WORK', 'PEST CONTROL', 'BAD DEBT', 'DUST DEVIL', 'TIN CAN', 'LOOSE BOLT', 'COLD CALL', 'SHORT FUSE', 'GLASS JAW', 'TRIPWIRE', 'BLACK MARK', 'RUST BUCKET'],
  survive: ['HOLD THE LINE', 'IRON WALL', 'LAST LIGHT', 'STAND FAST', 'DEAD WEIGHT', 'NAIL DOWN', 'FENCE POST', 'LONG NIGHT', 'ANVIL'],
  breakthrough: ['SMASH AND GRAB', 'OPEN ROAD', 'BREAKOUT', 'FAST LANE', 'RUNNING START', 'GATECRASH', 'EXIT WOUND', 'SKIP TRACE', 'DAYLIGHT'],
};
// one line of story per job, so boards don't all read the same
const FLAVOR = {
  destroy: ['Raiders hit a supply convoy and are still picking over the wreckage.', 'A scavenger crew has been stripping relay towers along the ridge.', 'Somebody\'s mechs keep probing the perimeter at night.', 'A deserter lance went rogue and is shaking down local farms.', 'Claim jumpers moved onto a dig site that isn\'t theirs.', 'Pirates set up a toll on the trade road.', 'A rival outfit is poaching salvage in the area.'],
  survive: ['A survey team needs cover while they pack up their gear.', 'A stalled cargo hauler needs guarding until the tow arrives.', 'Hold a pumping station while engineers restart it.', 'Keep a field hospital safe until evacuation flyers land.'],
  breakthrough: ['A courier package has to reach the north road, no questions asked.', 'Punch through a blockade before the pass closes.', 'Get past a checkpoint the locals say is "lightly" held.', 'Run sensitive cargo through contested ground.'],
};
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
  const tiers = first ? ['easy', 'easy', 'easy', 'normal'] : early ? ['easy', 'easy', 'easy', 'normal', 'hard'] : ['easy', 'easy', 'normal', 'normal', 'hard'];
  const usedTitles = new Set(c.lastTitles || []), usedEmp = new Set(), usedLineups = new Set(), usedFlavor = new Set(), usedBiomes = new Set();
  tiers.forEach((tier, i) => {
    const T = TIERS[tier];
    let type = 'destroy';
    const r = rng();
    if (!(first && i === 0)) { if (r < 0.2) type = 'survive'; else if (r < 0.36) type = 'breakthrough'; }
    let count = Math.max(1, Math.min(5, n + (tier === 'hard' ? 1 : 0) - (tier === 'easy' && n > 2 ? 1 : 0)));
    if (tier === 'easy' && n === 1 && myTons >= 40 && rng() < 0.3) count = 2; // a pair of light raiders
    // extra enemies beyond your lance size scale gently, or a lone mech meets two heavies
    const ratio = count > n ? Math.sqrt(count / n) : count / n;
    const jitter = tier === 'easy' ? 0.7 + rng() * 0.6 : 0.85 + rng() * 0.3;
    const target = myTons * T.mult * jitter * ratio;
    let enemies;
    for (let tries = 0; tries < 10; tries++) {
      const t = tries ? target * (0.65 + rng() * 0.6) : target; // nudge the size if this lineup is already on the board
      enemies = first && i === 0 ? ['skitter'] : pickForce(Math.max(20 * count, t), count, Math.floor(rng() * 1e9));
      if (!usedLineups.has(enemies.join())) break;
    }
    usedLineups.add(enemies.join());
    const eTons = enemies.reduce((s, id) => s + MECHS[id].tons, 0);
    const typeMult = type === 'survive' ? 0.9 : type === 'breakthrough' ? 1.1 : 1;
    const pay = Math.round((eTons * 1700 * T.pay * typeMult + 18000) / 1000) * 1000;
    const biome = pick(BIOME_ORDER, usedBiomes);
    const ef = rng() < 0.5 ? 'cinder' : 'argent';
    out.push({
      id: `${Date.now().toString(36)}${i}`, kind: 'job', tier, type, enemies, pay, biome,
      size: enemies.length + n <= 4 ? 'small' : enemies.length + n <= 7 ? 'medium' : 'large',
      seed: Math.floor(rng() * 1e9), salvage: tier !== 'easy' || rng() < 0.5,
      title: pick(OPS[type], usedTitles), employer: pick(EMPLOYERS, usedEmp), flavor: pick(FLAVOR[type], usedFlavor),
      enemyFaction: ef, gunnery: T.gunnery, piloting: T.piloting,
      objective: type === 'survive' ? { type, turns: 7 } : type === 'breakthrough' ? { type, needed: Math.max(1, Math.ceil(n / 2)), maxTurns: 14 } : { type, maxTurns: 25 },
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
  const m = C.missions[c.story];
  return {
    id: 'story-' + m.id, kind: 'story', storyIndex: c.story, tier: 'story', type: m.objective.type, title: m.title, location: m.location,
    biome: m.biome, size: m.size, seed: m.seed, enemies: m.enemies.map((e) => e.chassis), named: m.enemies, objective: m.objective,
    pay: 100000 + c.story * 60000, reward: m.reward, salvage: true, briefing: m.briefing, employer: FACTIONS[c.faction].name, enemyFaction: C.enemy,
  };
}
export function contractBrief(k) {
  if (k.kind === 'story') return k.briefing;
  const what = { destroy: 'Destroy every hostile mech in the area.', survive: `Hold your ground for ${k.objective.turns} turns.`, breakthrough: `Get ${k.objective.needed} of your mechs off the NORTH edge within ${k.objective.maxTurns} turns.` }[k.type];
  return `${k.employer} is hiring.${k.flavor ? ' ' + k.flavor : ''} ${k.enemies.length} hostile mech${k.enemies.length > 1 ? 's' : ''} ${k.type === 'survive' ? 'will hit your position' : k.enemies.length > 1 ? 'are operating in the area' : 'is operating in the area'}.\n\n${what}${k.salvage ? '\n\nSalvage rights included: you may claim one wreck afterwards.' : ''}`;
}

// Build a battle config for a contract with chosen owned mechs (uids)
export function contractConfig(c, k, uids, mapgen) {
  const deploy = uids.map((uid, i) => ({ uid, pid: c.pilots[i].id }));
  const F = FACTIONS[c.faction], E = FACTIONS[k.enemyFaction] || FACTIONS.argent;
  const names = ENEMY_NAMES[k.enemyFaction] || ENEMY_NAMES.argent;
  c.pending = { contract: k, deploy };
  saveCareer(c);
  return {
    seed: k.seed, map: mapgen({ size: k.size, biome: k.biome, seed: k.seed }), objective: k.objective, meta: { mode: 'career', contract: k.id },
    sides: [
      { name: c.callsign + "'s Lance", colors: F.colors, units: deploy.map(({ uid, pid }) => {
        const m = c.mechs.find((x) => x.uid === uid), p = c.pilots.find((x) => x.id === pid);
        return { chassis: m.chassis, pilot: { name: p.name, gunnery: p.gunnery, piloting: p.piloting }, damage: m.armor || m.struct ? { armor: m.armor || {}, struct: m.struct || {} } : null };
      }) },
      { name: E.short, ai: true, difficulty: k.tier === 'hard' ? 'elite' : k.tier === 'easy' ? 'recruit' : 'veteran', colors: E.colors,
        units: (k.named || k.enemies.map((ch) => ({ chassis: ch }))).map((e, i) => ({ chassis: e.chassis, pilot: { name: e.name || names[i % names.length], gunnery: e.gunnery ?? k.gunnery, piloting: e.piloting ?? k.piloting } })) },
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
        m.wrecked = true; m.wreckRate = won ? 0.25 : 0.4;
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
      p.xp += (won ? 2 : 1) + u.pilot.kills;
      while (p.xp >= 4) {
        p.xp -= 4;
        if (p.gunnery > 2 && p.gunnery >= p.piloting) { p.gunnery--; lines.push(`${p.name} improves Gunnery to ${p.gunnery}.`); }
        else if (p.piloting > 2) { p.piloting--; lines.push(`${p.name} improves Piloting to ${p.piloting}.`); }
        else break;
      }
    }
  });
  let salvage = [];
  if (won) {
    pay = k.pay;
    c.credits += pay;
    c.earned += pay;
    c.won++;
    if (k.kind === 'story') {
      c.story++;
      if (k.reward) { addMech(c, k.reward); lines.unshift(`${FACTIONS[c.faction].short} grants you a ${MECHS[k.reward].name} (${MECHS[k.reward].tons}t)!`); }
    }
    if (k.salvage) salvage = state.units.filter((u) => u.side === 1 && u.destroyed).map((u) => u.chassis);
  } else {
    c.lost++;
  }
  c.pending = null;
  c.contracts = genBoard(c);
  const unlocked = checkUnlock(c);
  ensureLoaner(c);
  saveCareer(c);
  return { won, pay, lines, salvage, unlocked, story: k.kind === 'story', storyDone: k.kind === 'story' && won && c.story >= CAMPAIGNS[c.faction].missions.length };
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
export function payTraining(c) {
  if (!c || c.trainingPaid) return false;
  c.trainingPaid = true;
  c.credits += TRAINING_PAY;
  saveCareer(c);
  return true;
}
export { MECH_ORDER };
