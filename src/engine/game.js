// Battle state machine. All state is plain JSON (save games, future netplay).
// act(state, action) mutates state and returns a list of events for the
// presentation layer to animate. AI and human players use the same actions.
import { key, distance, axialToOffset, offsetToAxial, dirToward, wrapDir } from './hex.js';
import { roll2d6, d6, pick, nextRand } from './rng.js';
import { WEAPONS, ammoShotDamage, ammoKey } from '../data/weapons.js';
import { TERRAIN } from '../data/terrain.js';
import {
  buildUnit, freshTurn, LOC_NAMES, locLabel, SLOT_NAMES, TRANSFER, REAR_LOCS, isLocDestroyed, isOperational, canAct,
  pilotingMods, dissipation, shutdownNeed, ammoBlowNeed, walkMP,
} from './unit.js';
import {
  getHex, reachable, jumpTargets, moveHeat, weaponPreview, physicalOptions, attackDirection,
  terrainCooling, unitAt, lineOfSight,
} from './rules.js';
import { fireSummary } from './targeting.js';
import { setupObjective, placeTurrets, onMoveEnd, onTurnEnd, objectiveResult, busyReason } from './objectives.js';

export const PHASES = { movement: 'MOVEMENT', weapons: 'WEAPON ATTACKS', physical: 'PHYSICAL ATTACKS', heat: 'HEAT', end: 'END' };
const CONSCIOUS_NEED = [0, 3, 5, 7, 10, 11];

// ---------------------------------------------------------------- setup
// cfg: { seed, map, sides: [{ name, color, ai, difficulty, units: [{ chassis, pilot }] }], objective }
export function createBattle(cfg) {
  const state = {
    v: 1, seed: cfg.seed, rng: cfg.seed | 0, turn: 0, phase: 'setup',
    map: cfg.map, units: [], sides: [], order: [], orderIdx: 0, locked: null,
    initiative: null, attacks: [], physicals: [], log: [],
    objective: cfg.objective || { type: 'destroy' }, winner: null, overReason: '',
    meta: cfg.meta || {},
  };
  let id = 0;
  cfg.sides.forEach((s, si) => {
    state.sides.push({ id: si, name: s.name, colors: s.colors || null, ai: !!s.ai, difficulty: s.difficulty || 'veteran', exited: 0, ...(s.passive ? { passive: true } : {}), ...(s.holdFire ? { holdFire: true } : {}) });
    for (const def of s.units) {
      const u = buildUnit(def.chassis, { id: id++, side: si, pilot: def.pilot, design: def.design, name: def.name });
      if (def.damage) applyCarriedDamage(u, def.damage);
      state.units.push(u);
    }
  });
  deploy(state, cfg.deploy);
  // turrets can be pinned with def.at ({ col, row, facing }); the rest are placed by the objective
  cfg.sides.forEach((s, si) => s.units.forEach((def) => { if (!def.at) return; const u = state.units.find((x) => x.side === si && x.chassis === def.chassis && !x._at); if (u) { Object.assign(u, offsetToAxial(def.at.col, def.at.row)); u.facing = def.at.facing ?? 3; u._at = true; } }));
  // scripted scenarios (tutorial lessons) can pin units: [{ q, r, facing, heat }, ...] by unit id
  if (cfg.place) cfg.place.forEach((pl, i) => { if (pl && state.units[i]) Object.assign(state.units[i], pl); });
  else { setupObjective(state); placeTurrets(state); }
  for (const u of state.units) delete u._at;
  const ev = [];
  startTurn(state, ev);
  return { state, events: ev };
}

function applyCarriedDamage(u, dmg) {
  for (const [k, v] of Object.entries(dmg.armor || {})) if (k in u.armor) u.armor[k] = Math.min(u.armor[k], v);
  for (const [k, v] of Object.entries(dmg.struct || {})) if (k in u.struct) u.struct[k] = Math.min(u.struct[k], v);
}

// Spread each side across its home edge rows.
function deploy(state, zones) {
  const { w, h } = state.map;
  for (const side of state.sides) {
    const units = state.units.filter((u) => u.side === side.id);
    const rows = zones?.[side.id] || (side.id === 0 ? [h - 1, h - 2, h - 3] : [0, 1, 2]);
    const cand = [];
    for (const row of rows) for (let col = 0; col < w; col++) {
      const a = offsetToAxial(col, row);
      const hx = getHex(state.map, a.q, a.r);
      if (!hx || TERRAIN[hx.t].water === 2 || hx.t === 'lava') continue;
      cand.push({ ...a, col, row, score: Math.abs(col - (w - 1) / 2) + rows.indexOf(row) * 0.6 + (TERRAIN[hx.t].cost - 1) * 0.5 });
    }
    cand.sort((a, b) => a.score - b.score);
    const n = units.length;
    // pick spread-out hexes around the centre
    const used = [];
    for (const u of units) {
      let best = null, bs = -Infinity;
      for (const c of cand) {
        if (used.some((p) => p.q === c.q && p.r === c.r)) continue;
        const near = used.length ? Math.min(...used.map((p) => distance(p, c))) : 3;
        const s = Math.min(near, n <= 4 ? 3 : 2) * 2 - c.score * 0.6;
        if (s > bs) { bs = s; best = c; }
      }
      if (!best) best = cand[0];
      used.push(best);
      u.q = best.q; u.r = best.r;
      const centre = offsetToAxial(Math.floor(w / 2), Math.floor(h / 2));
      u.facing = dirToward(u, centre);
    }
  }
}

// ---------------------------------------------------------------- queries
export function unitById(state, id) { return state.units[id]; }
export function enemiesOf(state, u) { return state.units.filter((e) => e.side !== u.side && canAct(e)); }

function eligible(state, side, phase) {
  return state.units.filter((u) => {
    if (u.side !== side || !canAct(u)) return false;
    if (phase === 'movement') return !u.turn.moved;
    if (phase === 'weapons') return isOperational(u) && !u.turn.attacked;
    if (phase === 'physical') return isOperational(u) && !u.turn.physical && hasPhysical(state, u);
    return false;
  });
}
function hasPhysical(state, u) {
  return enemiesOf(state, u).some((e) => physicalOptions(state, u, e).some((o) => o.ok));
}
export function hasAnyShot(state, u) {
  for (const e of enemiesOf(state, u)) {
    for (const tw of [0, -1, 1]) {
      if (weaponPreview(state, u, e, tw).results.some((r) => r.ok)) return true;
    }
  }
  return false;
}

// What the game is waiting for: { phase, side, units: [ids], locked }
export function prompt(state) {
  if (state.phase === 'over') return null;
  if (state.locked !== null) return { phase: state.phase, side: state.units[state.locked].side, units: [state.locked], locked: true };
  const side = state.order[state.orderIdx];
  if (side === undefined) return null;
  return { phase: state.phase, side, units: eligible(state, side, state.phase).map((u) => u.id), locked: false };
}

// ---------------------------------------------------------------- logging
function log(state, ev, text, cls = '') {
  state.log.push({ turn: state.turn, text, cls });
  if (state.log.length > 300) state.log.shift();
  ev.push({ t: 'log', text, cls });
}

// ---------------------------------------------------------------- turn flow
function startTurn(state, ev) {
  state.turn++;
  for (const u of state.units) { u.turn = freshTurn(); }
  // initiative
  let rolls;
  // Tactician: +1 for a side with an operational pilot who has it
  const tac = state.sides.map((s) => (state.units.some((u) => u.side === s.id && isOperational(u) && u.pilot.skills?.includes('c4')) ? 1 : 0));
  do { rolls = state.sides.map((s, i) => { const r = roll2d6(state); return tac[i] ? { ...r, total: r.total + 1, bonus: 1 } : r; }); } while (rolls[0].total === rolls[1].total);
  const winner = rolls[0].total > rolls[1].total ? 0 : 1;
  state.initiative = { rolls, winner, loser: 1 - winner };
  ev.push({ t: 'turn', turn: state.turn });
  ev.push({ t: 'initiative', rolls, winner });
  log(state, ev, `Round ${state.turn}. Initiative: ${state.sides[0].name} ${rolls[0].total}, ${state.sides[1].name} ${rolls[1].total}. ${state.sides[winner].name} wins.`, 'sys');
  beginPhase(state, 'movement', ev);
}

function buildOrder(state, phase) {
  const rem = state.sides.map((s) => eligible(state, s.id, phase).length);
  const order = [];
  let cur = state.initiative.loser;
  let guard = 0;
  while (rem[0] + rem[1] > 0 && guard++ < 100) {
    const o = 1 - cur;
    if (rem[cur] > 0) {
      const k = rem[o] > 0 ? Math.max(1, Math.floor(rem[cur] / rem[o])) : rem[cur];
      for (let i = 0; i < k; i++) order.push(cur);
      rem[cur] -= k;
    }
    cur = o;
  }
  return order;
}

function beginPhase(state, phase, ev) {
  state.phase = phase;
  state.locked = null;
  ev.push({ t: 'phase', phase });
  if (phase === 'movement') {
    for (const u of state.units) {
      if (canAct(u) && !isOperational(u)) { u.turn.moved = true; u.turn.mode = 'none'; }
      else if (canAct(u) && u.turret) { u.turn.moved = true; u.turn.mode = 'still'; } // turrets never move
    }
  }
  if (phase === 'weapons') {
    for (const u of state.units) {
      if (!canAct(u)) continue;
      const busy = busyReason(state, u);
      if (busy) { u.turn.attacked = true; ev.push({ t: 'noshot', unit: u.id, short: busy.short, text: busy.text }); continue; }
      if (isOperational(u) && hasAnyShot(state, u)) continue;
      if (isOperational(u)) u.turn.attacked = true;
      // tell the player why this mech sits the weapon phase out
      const f = fireSummary(state, u, enemiesOf(state, u));
      ev.push({ t: 'noshot', unit: u.id, short: f.short, text: f.text });
    }
  }
  state.order = buildOrder(state, phase);
  state.orderIdx = 0;
  settle(state, ev);
}

// Skip empty slots; finish the phase when nobody is left to act.
function settle(state, ev) {
  if (state.phase === 'over') return;
  if (state.locked !== null) return;
  while (state.orderIdx < state.order.length) {
    const side = state.order[state.orderIdx];
    if (eligible(state, side, state.phase).length > 0) return;
    state.orderIdx++;
  }
  // safety: anyone still eligible gets a slot
  for (const s of state.sides) {
    if (eligible(state, s.id, state.phase).length) { state.order.push(s.id); return; }
  }
  endPhase(state, ev);
}

function endPhase(state, ev) {
  const p = state.phase;
  if (p === 'movement') return beginPhase(state, 'weapons', ev);
  if (p === 'weapons') {
    resolveAttacks(state, ev);
    checkFalls(state, ev);
    if (checkVictory(state, ev)) return;
    return beginPhase(state, 'physical', ev);
  }
  if (p === 'physical') {
    resolvePhysicals(state, ev);
    checkFalls(state, ev);
    if (checkVictory(state, ev)) return;
    heatPhase(state, ev);
    if (checkVictory(state, ev)) return;
    endTurn(state, ev);
    if (checkVictory(state, ev, true)) return;
    return startTurn(state, ev);
  }
}

// ---------------------------------------------------------------- actions
export function act(state, action) {
  const ev = [];
  const pr = prompt(state);
  if (!pr) return { ok: false, error: 'Game over', events: ev };
  const u = state.units[action.unit];
  if (!u || !pr.units.includes(u.id)) return { ok: false, error: 'Unit cannot act now', events: ev };
  let res;
  switch (action.type) {
    case 'move': res = doMove(state, u, action, ev); break;
    case 'stand': res = doStand(state, u, ev); break;
    case 'attack': res = doAttack(state, u, action, ev); break;
    case 'physical': res = doPhysical(state, u, action, ev); break;
    default: res = 'Unknown action';
  }
  if (res) return { ok: false, error: res, events: ev };
  if (state.locked === null) state.orderIdx++;
  settle(state, ev);
  return { ok: true, events: ev };
}

function doMove(state, u, a, ev) {
  if (state.phase !== 'movement') return 'Not movement phase';
  const from = { q: u.q, r: u.r, f: u.facing };
  let path, hexes = 0, cost = 0;
  const mode = a.mode;
  if (mode === 'still') {
    path = [from];
  } else if (mode === 'walk' || mode === 'run') {
    if (u.prone) return 'Stand up first';
    const { states } = reachable(state, u, mode);
    const node = states.get(a.q + ',' + a.r + ',' + a.facing);
    if (!node) return 'Destination not reachable';
    if (unitAt(state, a.q, a.r, u.id) || state.units.some((o) => o.id !== u.id && !o.exited && o.q === a.q && o.r === a.r)) return 'Hex occupied';
    path = [];
    for (let n = node; n; n = n.prev) path.push({ q: n.q, r: n.r, f: n.f });
    path.reverse();
    hexes = node.hexes; cost = node.cost;
  } else if (mode === 'jump') {
    if (u.prone) return 'Stand up first';
    const t = jumpTargets(state, u).get(key(a.q, a.r));
    if (!t) return 'Cannot jump there';
    path = [from, { q: a.q, r: a.r, f: wrapDir(a.facing) }];
    hexes = t.dist; cost = t.dist;
  } else return 'Bad mode';

  const end = path[path.length - 1];
  u.q = end.q; u.r = end.r; u.facing = mode === 'still' ? u.facing : end.f;
  u.turn.moved = true;
  u.turn.mode = mode === 'still' ? (u.turn.stood ? 'walk' : 'still') : mode;
  u.turn.hexes = hexes;
  u.turn.mpUsed += cost;
  u.heatBuild += moveHeat(u.turn.mode, hexes);
  // magma
  let lava = 0;
  const entered = mode === 'jump' ? [end] : path.slice(1).filter((p, i) => p.q !== path[i].q || p.r !== path[i].r);
  for (const p of entered) lava += TERRAIN[getHex(state.map, p.q, p.r).t].enterHeat || 0;
  if (lava) u.heatBuild += lava;
  state.locked = null;
  ev.push({ t: 'move', unit: u.id, mode, path, from, heat: moveHeat(u.turn.mode, hexes) + lava });
  if (mode !== 'still') log(state, ev, `${u.name} ${mode === 'walk' ? 'walks' : mode === 'run' ? 'runs' : 'jumps'} ${hexes} hex${hexes === 1 ? '' : 'es'}.${lava ? ` Magma adds ${lava} heat.` : ''}`, u.side ? 'en' : 'pl');
  // breakthrough exit
  const obj = state.objective;
  if (obj.type === 'breakthrough' && u.side === 0 && axialToOffset(u.q, u.r).row === 0) {
    u.exited = true;
    state.sides[0].exited++;
    ev.push({ t: 'exit', unit: u.id });
    log(state, ev, `${u.name} breaks through and leaves the battlefield!`, 'good');
    checkVictory(state, ev);
  }
  onMoveEnd(state, u, ev);
  checkVictory(state, ev);
  return null;
}

function doStand(state, u, ev) {
  if (state.phase !== 'movement' || !u.prone || u.turn.stood) return 'Cannot stand';
  if (walkMP(u) < 2 || u.gyroHits >= 2) return 'Not enough movement to stand';
  u.heatBuild += 1;
  const ok = psr(state, u, ev, 'stand up', 0);
  if (ok) {
    u.prone = false;
    u.turn.stood = true;
    u.turn.mpUsed = 2;
    state.locked = u.id;
    ev.push({ t: 'stand', unit: u.id, heat: 1 });
    log(state, ev, `${u.name} gets back on its feet.`, u.side ? 'en' : 'pl');
  } else {
    fall(state, u, ev, 0);
    u.turn.moved = true;
    u.turn.mode = 'still';
    state.locked = null;
  }
  return null;
}

function doAttack(state, u, a, ev) {
  if (state.phase !== 'weapons') return 'Not weapon phase';
  const twist = Math.max(-1, Math.min(1, a.twist | 0));
  u.turn.attacked = true;
  u.twist = twist;
  if (a.target === null || a.target === undefined || !a.weapons?.length) {
    ev.push({ t: 'hold', unit: u.id });
    return null;
  }
  const t = state.units[a.target];
  if (!t || t.side === u.side || !canAct(t)) { u.turn.attacked = false; return 'Bad target'; }
  const pv = weaponPreview(state, u, t, twist);
  const shots = [];
  for (const i of a.weapons) {
    const r = pv.results[i];
    if (!r || !r.ok) continue;
    shots.push({ i, need: r.need });
  }
  if (!shots.length) { u.turn.attacked = false; return 'No valid weapons'; }
  u.turn.fired = shots.map((s) => s.i);
  if (u.turret) u.facing = dirToward(u, t); // swing the turret round
  for (const s of shots) u.heatBuild += WEAPONS[u.weapons[s.i].id].heat;
  state.attacks.push({ a: u.id, t: t.id, shots });
  ev.push({ t: 'declare', unit: u.id, target: t.id, twist, weapons: shots.map((s) => s.i) });
  return null;
}

function doPhysical(state, u, a, ev) {
  if (state.phase !== 'physical') return 'Not physical phase';
  u.turn.physical = true;
  if (a.target === null || a.target === undefined || !a.kinds?.length) return null;
  const t = state.units[a.target];
  const opts = physicalOptions(state, u, t);
  let kinds = a.kinds.filter((k) => opts.some((o) => o.kind === k && o.ok));
  if (kinds.includes('kick')) kinds = ['kick'];
  if (!kinds.length) { u.turn.physical = false; return 'No valid physical attack'; }
  for (const k of kinds) {
    const o = opts.find((x) => x.kind === k);
    state.physicals.push({ a: u.id, t: t.id, kind: k, need: o.need, dmg: o.dmg });
  }
  ev.push({ t: 'declarePhys', unit: u.id, target: t.id, kinds });
  return null;
}

// ---------------------------------------------------------------- resolution
const HIT_TABLE = {
  front: { 2: 'CT*', 3: 'RL', 4: 'RA', 5: 'RA', 6: 'RT', 7: 'CT', 8: 'LT', 9: 'LA', 10: 'LA', 11: 'LL', 12: 'HD' },
  left: { 2: 'LT*', 3: 'LL', 4: 'LA', 5: 'LA', 6: 'LL', 7: 'LT', 8: 'CT', 9: 'RT', 10: 'RA', 11: 'RL', 12: 'HD' },
  right: { 2: 'RT*', 3: 'RL', 4: 'RA', 5: 'RA', 6: 'RL', 7: 'RT', 8: 'CT', 9: 'LT', 10: 'LA', 11: 'LL', 12: 'HD' },
};
HIT_TABLE.rear = HIT_TABLE.front;
const PUNCH_TABLE = { front: ['LA', 'LT', 'CT', 'RT', 'RA', 'HD'], left: ['LT', 'LT', 'LA', 'LA', 'CT', 'HD'], right: ['RT', 'RT', 'RA', 'RA', 'CT', 'HD'] };
PUNCH_TABLE.rear = PUNCH_TABLE.front;
const CLUSTER = [0, 0, 0.25, 0.3, 0.4, 0.45, 0.55, 0.6, 0.65, 0.75, 0.8, 0.9, 1.0];

function rollLocation(state, dir) {
  const r = roll2d6(state).total;
  const raw = HIT_TABLE[dir][r];
  return { loc: raw.replace('*', ''), tac: raw.endsWith('*'), rear: dir === 'rear', roll: r };
}
function fixLoc(u, loc) {
  if (u.turret) return loc === 'LA' ? 'LT' : loc === 'RA' ? 'RT' : loc === 'LL' || loc === 'RL' ? 'CT' : loc;
  if (!u.arms && (loc === 'LA' || loc === 'RA')) return loc === 'LA' ? 'LT' : 'RT';
  return loc;
}

function resolveAttacks(state, ev) {
  if (!state.attacks.length) { state.attacks = []; return; }
  ev.push({ t: 'resolveStart', kind: 'weapons' });
  for (const atk of state.attacks) {
    const u = state.units[atk.a], t = state.units[atk.t];
    if (t.exited) continue;
    const dir = attackDirection(t, u);
    ev.push({ t: 'volley', unit: u.id, target: t.id, twist: u.twist });
    for (const s of atk.shots) {
      const w = u.weapons[s.i];
      const def = WEAPONS[w.id];
      const roll = roll2d6(state);
      const hit = roll.total >= s.need;
      if (def.ammo && !(def.streak && !hit)) useAmmo(u, w.id);
      if (def.streak && !hit) u.heatBuild -= def.heat;
      const shot = { t: 'shot', unit: u.id, target: t.id, w: s.i, wid: w.id, roll, need: s.need, hit, dir, missiles: 0 };
      ev.push(shot);
      if (!hit) { log(state, ev, `${u.name} ${def.short} misses ${t.name} (rolled ${roll.total}, needed ${s.need}).`, 'miss'); continue; }
      if (t.destroyed) { log(state, ev, `${u.name} ${def.short} hits the wreck of ${t.name}.`, 'miss'); continue; }
      const packets = [];
      if (def.count) {
        let n = def.count;
        if (!def.streak) {
          let cr = roll2d6(state).total;
          const pd = t.weapons.findIndex((x) => WEAPONS[x.id].passive && !x.hit && !isLocDestroyed(t, x.loc) && t.ammo.some((am) => am.id === ammoKey(x.id) && am.shots > 0 && !isLocDestroyed(t, am.loc)));
          if (pd >= 0) {
            cr = Math.max(2, cr - 4);
            useAmmo(t, t.weapons[pd].id);
            t.heatBuild += 1;
            ev.push({ t: 'pd', unit: t.id });
          }
          n = Math.max(1, Math.round(def.count * CLUSTER[cr]));
        }
        shot.missiles = n;
        let left = n * def.dmg;
        const g = def.group * def.dmg;
        while (left > 0) { packets.push(Math.min(g, left)); left -= g; }
      } else packets.push(def.dmg);
      log(state, ev, `${u.name} ${def.short} hits ${t.name}${def.count ? ` with ${shot.missiles} missile${shot.missiles > 1 ? 's' : ''}` : ''} (rolled ${roll.total}, needed ${s.need}).`, 'hit');
      const los = cachedCover(state, u, t);
      for (const p of packets) {
        const L = rollLocation(state, dir);
        L.loc = fixLoc(t, L.loc);
        if (los.cover && (L.loc === 'LL' || L.loc === 'RL')) {
          ev.push({ t: 'cover', unit: t.id });
          log(state, ev, `Cover absorbs the hit on ${t.name}'s legs.`, 'miss');
          continue;
        }
        damage(state, t, L.loc, p, ev, { rear: L.rear, tac: L.tac, src: u.id });
        if (t.destroyed) break;
      }
      if (def.targetHeat && !t.destroyed) { t.heatBuild += def.targetHeat; log(state, ev, `${t.name} is set ablaze (+${def.targetHeat} heat).`, 'hit'); }
    }
  }
  state.attacks = [];
  ev.push({ t: 'resolveEnd' });
}
function cachedCover(state, u, t) { const l = lineOfSight(state, u, t); return { cover: l.ok && l.cover }; }

function useAmmo(u, wid) {
  const bin = u.ammo.find((a) => a.id === ammoKey(wid) && a.shots > 0 && !isLocDestroyed(u, a.loc));
  if (bin) bin.shots--;
}

function resolvePhysicals(state, ev) {
  if (!state.physicals.length) return;
  ev.push({ t: 'resolveStart', kind: 'physical' });
  for (const p of state.physicals) {
    const u = state.units[p.a], t = state.units[p.t];
    if (t.destroyed || t.exited) continue;
    const roll = roll2d6(state);
    const hit = roll.total >= p.need;
    const dir = attackDirection(t, u);
    ev.push({ t: 'phys', unit: u.id, target: t.id, kind: p.kind, roll, need: p.need, hit });
    const nmK = p.kind === 'kick' ? 'kick' : 'punch';
    if (!hit) {
      log(state, ev, `${u.name}'s ${nmK} misses ${t.name}.`, 'miss');
      if (p.kind === 'kick') u.turn.psr.push({ reason: 'missed kick', mod: 0 });
      continue;
    }
    log(state, ev, `${u.name} lands a ${nmK} on ${t.name} for ${p.dmg}!`, 'hit');
    let loc;
    if (p.kind === 'kick') loc = fixLoc(t, dir === 'left' ? 'LL' : dir === 'right' ? 'RL' : d6(state) <= 3 ? 'RL' : 'LL');
    else loc = fixLoc(t, PUNCH_TABLE[dir][d6(state) - 1]);
    damage(state, t, loc, p.dmg, ev, { rear: dir === 'rear', src: u.id });
    if (p.kind === 'kick' && !t.destroyed) t.turn.psr.push({ reason: 'kicked', mod: 0 });
  }
  state.physicals = [];
  ev.push({ t: 'resolveEnd' });
}

// Apply a damage packet. opts: { rear, tac, internal, src }
export function damage(state, u, loc, amount, ev, opts = {}) {
  let left = amount;
  let cur = loc;
  let first = true;
  while (left > 0 && cur && !u.destroyed) {
    if (isLocDestroyed(u, cur)) { cur = TRANSFER[cur]; continue; }
    const rear = opts.rear && REAR_LOCS.includes(cur);
    const ak = rear ? cur + 'R' : cur;
    let toArmor = 0, toStruct = 0;
    if (!opts.internal) { toArmor = Math.min(u.armor[ak], left); u.armor[ak] -= toArmor; left -= toArmor; }
    toStruct = Math.min(u.struct[cur], left); u.struct[cur] -= toStruct; left -= toStruct;
    u.turn.damage += toArmor + toStruct;
    ev.push({ t: 'dmg', unit: u.id, loc: cur, rear, armor: toArmor, struct: toStruct, armorLeft: u.armor[ak], structLeft: u.struct[cur] });
    if (cur === 'HD' && first && !opts.internal) pilotHit(state, u, 1, ev, 'head hit', opts.src);
    if (u.destroyed) return;
    if (toStruct > 0 || (opts.tac && first)) critCheck(state, u, cur, ev, opts.src);
    if (u.destroyed) return;
    if (u.struct[cur] <= 0) destroyLocation(state, u, cur, ev, opts.src);
    first = false;
    if (left > 0) cur = TRANSFER[cur];
  }
}

function destroyLocation(state, u, loc, ev, src) {
  if (u.destroyed) return;
  u.struct[loc] = 0;
  for (const k of Object.keys(u.armor)) if (k === loc || k === loc + 'R') u.armor[k] = 0;
  for (const s of u.slots[loc]) s.hit = true;
  u.weapons.forEach((w) => { if (w.loc === loc) w.hit = true; });
  for (const a of u.ammo) if (a.loc === loc) a.shots = 0;
  ev.push({ t: 'locDestroyed', unit: u.id, loc });
  log(state, ev, `${u.name}'s ${locLabel(u, loc)} is destroyed!`, 'crit');
  if (loc === 'HD') return kill(state, u, ev, 'cockpit destroyed', src);
  if (loc === 'CT') return kill(state, u, ev, 'center torso destroyed', src);
  if (loc === 'LT' && u.arms && u.struct.LA > 0) destroyLocation(state, u, 'LA', ev, src);
  if (loc === 'RT' && u.arms && u.struct.RA > 0) destroyLocation(state, u, 'RA', ev, src);
  if ((loc === 'LL' || loc === 'RL') && !u.prone) u.turn.mustFall = true;
  gunsGone(state, u, ev, src);
}
// a turret with no working guns left is finished
function gunsGone(state, u, ev, src) {
  if (u.turret && !u.destroyed && u.weapons.every((w) => w.hit || isLocDestroyed(u, w.loc))) kill(state, u, ev, 'guns destroyed', src);
}

function critCheck(state, u, loc, ev, src) {
  const r = roll2d6(state).total;
  let n = r >= 12 ? 3 : r >= 10 ? 2 : r >= 8 ? 1 : 0;
  if (!n) return;
  if (r === 12 && ['HD', 'LA', 'RA', 'LL', 'RL'].includes(loc)) {
    ev.push({ t: 'crit', unit: u.id, loc, item: 'blown off' });
    log(state, ev, `CRITICAL! ${u.name}'s ${locLabel(u, loc)} is blown clean off!`, 'crit');
    destroyLocation(state, u, loc, ev, src);
    return;
  }
  for (let i = 0; i < n && !u.destroyed; i++) {
    const cand = u.slots[loc].filter((s) => !s.hit);
    if (!cand.length) return;
    const s = pick(state, cand);
    s.hit = true;
    applyCrit(state, u, loc, s, ev, src);
  }
}

function applyCrit(state, u, loc, s, ev, src) {
  let label = SLOT_NAMES[s.k];
  if (s.k === 'weapon') label = WEAPONS[u.weapons[s.w].id].name;
  if (s.k === 'ammo') label = WEAPONS[u.ammo[s.a].id].short + ' ammo';
  ev.push({ t: 'crit', unit: u.id, loc, item: label });
  log(state, ev, `CRITICAL HIT: ${u.name} ${locLabel(u, loc)}: ${label}.`, 'crit');
  switch (s.k) {
    case 'weapon': {
      const w = u.weapons[s.w];
      const already = w.hit;
      w.hit = true;
      const def = WEAPONS[w.id];
      if (!already && def.explodes) {
        log(state, ev, `${u.name}'s ${def.name} capacitors detonate!`, 'crit');
        ev.push({ t: 'explosion', unit: u.id, loc, dmg: def.explodes });
        damage(state, u, loc, def.explodes, ev, { internal: true, src });
      }
      gunsGone(state, u, ev, src);
      break;
    }
    case 'ammo': {
      const bin = u.ammo[s.a];
      if (bin.shots > 0) {
        const dmg = bin.shots * ammoShotDamage(bin.id);
        bin.shots = 0;
        log(state, ev, `AMMO EXPLOSION! ${u.name} takes ${dmg} internal damage!`, 'crit');
        ev.push({ t: 'explosion', unit: u.id, loc, dmg });
        pilotHit(state, u, 2, ev, 'ammo explosion', src);
        if (!u.destroyed) damage(state, u, loc, dmg, ev, { internal: true, src });
      }
      break;
    }
    case 'engine':
      u.engineHits++;
      if (u.engineHits >= 3) kill(state, u, ev, 'fusion core breach', src);
      break;
    case 'gyro':
      u.gyroHits++;
      if (u.gyroHits >= 2) { if (!u.prone) u.turn.mustFall = true; log(state, ev, `${u.name}'s gyro is destroyed: it falls and can't stand up again.`, 'crit'); }
      else u.turn.psr.push({ reason: 'gyro hit', mod: 0 });
      break;
    case 'cockpit':
      kill(state, u, ev, 'cockpit destroyed', src);
      break;
    case 'sensors': u.sensorHits++; break;
    case 'life': u.lifeHit = true; break;
    case 'hip': case 'uleg': case 'lleg': case 'foot':
      u.turn.psr.push({ reason: 'leg actuator hit', mod: 0 });
      break;
    default: break;
  }
}

function kill(state, u, ev, cause, src) {
  if (u.destroyed) return;
  u.destroyed = true;
  u.deathCause = cause;
  u.shutdown = false;
  if (src !== undefined && src !== null && state.units[src] && state.units[src].side !== u.side) {
    state.units[src].pilot.kills++;
    u.killedBy = src;
  }
  ev.push({ t: 'destroyed', unit: u.id, cause });
  log(state, ev, `${u.name} DESTROYED (${cause}).`, 'kill');
}

function pilotHit(state, u, n, ev, why, src) {
  if (u.destroyed) return;
  u.pilot.hits = Math.min(6, u.pilot.hits + n);
  ev.push({ t: 'pilot', unit: u.id, hits: u.pilot.hits, why });
  log(state, ev, `${u.pilot.name} is injured (${why}), ${u.pilot.hits}/6 wounds.`, 'crit');
  if (u.pilot.hits >= 6) return kill(state, u, ev, 'pilot killed', src);
  if (u.pilot.conscious && !(u.pilot.hits === 1 && u.pilot.skills?.includes('c1'))) {
    const r = roll2d6(state).total;
    if (r < CONSCIOUS_NEED[u.pilot.hits]) {
      u.pilot.conscious = false;
      ev.push({ t: 'unconscious', unit: u.id });
      log(state, ev, `${u.pilot.name} blacks out!`, 'crit');
    }
  }
}

// Piloting skill roll. Returns true on success.
function psr(state, u, ev, reason, mod) {
  if (u.turret) return true; // bolted to the ground
  if (u.pilot.skills?.includes('p4') && u.gyroHits < 2) {
    log(state, ev, `${u.name} keeps its balance (${reason}): Iron Balance.`, '');
    return true;
  }
  const mods = pilotingMods(u);
  const need = Math.max(2, u.pilot.piloting + mods.reduce((s, m) => s + m.v, 0) + mod);
  const roll = roll2d6(state);
  const ok = roll.total >= need;
  ev.push({ t: 'psr', unit: u.id, reason, need, roll, ok });
  log(state, ev, `${u.name} piloting roll (${reason}): needs ${need}, rolled ${roll.total}. ${ok ? 'Holds steady.' : 'FAILS!'}`, ok ? '' : 'crit');
  return ok;
}

function fall(state, u, ev, levels) {
  const r = d6(state);
  const shift = r - 1;
  const side = shift === 0 ? 'front' : shift <= 2 ? 'right' : shift === 3 ? 'rear' : 'left';
  u.facing = wrapDir(u.facing + shift);
  u.prone = true;
  u.twist = 0;
  const total = Math.ceil(u.tons / 10) * (levels + 1);
  ev.push({ t: 'fall', unit: u.id, facing: u.facing, dmg: total });
  log(state, ev, `${u.name} FALLS, taking ${total} damage.`, 'crit');
  let left = total;
  while (left > 0 && !u.destroyed) {
    const p = Math.min(5, left); left -= p;
    const L = rollLocation(state, side);
    damage(state, u, fixLoc(u, L.loc), p, ev, { rear: side === 'rear' });
  }
  if (!u.destroyed && !psr(state, u, ev, 'avoid injury', 0)) pilotHit(state, u, 1, ev, 'fall');
}

function checkFalls(state, ev) {
  for (const u of state.units) {
    if (!canAct(u) || u.turret) { u.turn.psr = []; u.turn.mustFall = false; u.turn.damage = 0; continue; }
    if (u.turn.damage >= 20) u.turn.psr.push({ reason: `${u.turn.damage} damage`, mod: 0 });
    if (u.prone) { u.turn.psr = []; u.turn.mustFall = false; u.turn.damage = 0; continue; }
    if (u.turn.mustFall) fall(state, u, ev, 0);
    else {
      for (const p of u.turn.psr) {
        if (u.destroyed) break;
        if (!psr(state, u, ev, p.reason, p.mod)) { fall(state, u, ev, 0); break; }
      }
    }
    u.turn.psr = []; u.turn.mustFall = false; u.turn.damage = 0;
  }
}

function heatPhase(state, ev) {
  state.phase = 'heat';
  ev.push({ t: 'phase', phase: 'heat' });
  for (const u of state.units) {
    if (!canAct(u)) continue;
    const from = u.heat;
    const gen = Math.max(0, u.heatBuild) + u.engineHits * 5;
    const diss = dissipation(u) + terrainCooling(state, u);
    u.heat = Math.max(0, u.heat + gen - diss);
    u.heatBuild = 0;
    // Mech Lab coolant flush: one emergency dump per battle
    if (u.upgrades?.flush && !u.flushed && u.heat >= 14 && !u.slots.CT.concat(u.slots.LT, u.slots.RT, u.slots.LA, u.slots.RA, u.slots.LL, u.slots.RL, u.slots.HD).some((s) => s.k === 'flush' && s.hit)) {
      u.flushed = true; u.heat -= 8;
      log(state, ev, `${u.name} vents its coolant: heat drops by 8!`, 'good');
    }
    ev.push({ t: 'heat', unit: u.id, from, to: u.heat, gen, diss });
    if (u.heat !== from) log(state, ev, `${u.name} heat ${from} → ${u.heat} (+${gen} / -${diss}).`, u.heat >= 14 ? 'warn' : '');
    const cool = u.pilot.skills?.includes('c2a') ? 2 : 0; // Cool Head
    const sneed = (h) => { const n = shutdownNeed(h); return n >= 99 || !n ? n : Math.max(0, n - cool); };
    if (u.stranded) { /* powered down until a lancemate reaches it */ } else if (u.shutdown) {
      const need = sneed(u.heat);
      if (need === 0) restart(state, u, ev);
      else if (need < 99) {
        const r = roll2d6(state).total;
        if (r >= need) restart(state, u, ev);
        else log(state, ev, `${u.name} fails to restart (rolled ${r}, needed ${need}).`, 'warn');
      }
    } else {
      const need = sneed(u.heat);
      if (need >= 99) shutdown(state, u, ev, 'automatic');
      else if (need > 0) {
        const r = roll2d6(state);
        ev.push({ t: 'heatroll', unit: u.id, need, roll: r, ok: r.total >= need, kind: 'shutdown' });
        if (r.total < need) shutdown(state, u, ev, `rolled ${r.total}, needed ${need}`);
        else log(state, ev, `${u.name} overrides shutdown (rolled ${r.total}, needed ${need}).`, 'warn');
      }
    }
    const an = ammoBlowNeed(u.heat) ? Math.max(0, ammoBlowNeed(u.heat) - cool) : 0;
    if (an && !u.destroyed) {
      const r = roll2d6(state).total;
      if (r < an) {
        const bins = u.ammo.filter((a) => a.shots > 0 && !isLocDestroyed(u, a.loc));
        if (bins.length) {
          const bin = pick(state, bins);
          const dmg = bin.shots * ammoShotDamage(bin.id);
          bin.shots = 0;
          log(state, ev, `HEAT CRITICAL! ${u.name}'s ${WEAPONS[bin.id].short} ammo cooks off for ${dmg}!`, 'crit');
          ev.push({ t: 'explosion', unit: u.id, loc: bin.loc, dmg });
          pilotHit(state, u, 2, ev, 'ammo explosion');
          if (!u.destroyed) damage(state, u, bin.loc, dmg, ev, { internal: true });
        }
      }
    }
    if (u.lifeHit && u.heat >= 15 && !u.destroyed) pilotHit(state, u, u.heat >= 26 ? 2 : 1, ev, 'life support failure');
  }
  checkFalls(state, ev);
}
function shutdown(state, u, ev, why) {
  u.shutdown = true;
  ev.push({ t: 'shutdown', unit: u.id });
  log(state, ev, `${u.name} SHUTS DOWN from heat (${why})!`, 'crit');
  if (!u.prone) u.turn.mustFall = true;
}
function restart(state, u, ev) {
  u.shutdown = false;
  ev.push({ t: 'startup', unit: u.id });
  log(state, ev, `${u.name} restarts its core.`, 'good');
}

function endTurn(state, ev) {
  state.phase = 'end';
  for (const u of state.units) {
    if (!canAct(u)) continue;
    u.twist = 0;
    if (!u.pilot.conscious && u.pilot.hits < 6) {
      const r = roll2d6(state).total;
      if (r >= CONSCIOUS_NEED[u.pilot.hits]) {
        u.pilot.conscious = true;
        ev.push({ t: 'conscious', unit: u.id });
        log(state, ev, `${u.pilot.name} regains consciousness.`, 'good');
      }
    }
  }
  onTurnEnd(state, ev);
  ev.push({ t: 'endTurn' });
}

function checkVictory(state, ev, endOfTurn = false) {
  if (state.phase === 'over') return true;
  const alive = state.sides.map((s) => state.units.filter((u) => u.side === s.id && canAct(u)).length);
  const obj = state.objective;
  let winner = null, reason = '';
  // recon with a human player: the last beacon offers a choice (pull out now, or fight on)
  // instead of ending the battle straight away
  if (obj.type === 'recon' && obj.offerContinue && !obj.secured && obj.beacons.every((b) => b.scanned) && alive[1] > 0 && alive[0] > 0) {
    obj.secured = true;
    ev.push({ t: 'reconDone' });
    log(state, ev, 'All beacons scanned: the contract is won.', 'good');
    return false;
  }
  // simulator: no time limit and nothing to win; it ends when one side is gone, or when the player ends it
  if (obj.type === 'sim') {
    const foes = state.units.some((u) => u.side === 1);
    if (alive[0] === 0) { winner = 1; reason = 'Your mech was destroyed in the simulation'; }
    else if (foes && alive[1] === 0) { winner = 0; reason = obj.dummies ? 'Every target destroyed' : 'Every hostile destroyed'; }
    else return false;
    state.phase = 'over'; state.winner = winner; state.overReason = reason;
    ev.push({ t: 'gameOver', winner, reason });
    log(state, ev, `SIMULATION OVER: ${reason}.`, 'sys');
    return true;
  }
  const res = objectiveResult(state, alive, endOfTurn);
  if (res) { winner = res.winner; reason = res.reason; }
  else if (obj.type === 'breakthrough' && state.sides[0].exited >= obj.needed) { winner = 0; reason = 'Breakthrough achieved'; }
  else if (alive[0] === 0 && alive[1] === 0) { winner = -1; reason = 'Mutual destruction'; }
  else if (alive[0] === 0) {
    if (obj.type === 'breakthrough' && state.sides[0].exited >= obj.needed) { winner = 0; reason = 'Breakthrough achieved'; }
    else { winner = 1; reason = `${state.sides[0].name} wiped out`; }
  } else if (alive[1] === 0 && state.units.some((u) => u.side === 1)) { winner = 0; reason = 'All hostiles destroyed'; } // (an empty range has nobody to destroy)
  else if (endOfTurn && obj.type === 'survive' && state.turn >= obj.turns) { winner = 0; reason = `Held out for ${obj.turns} rounds`; }
  else if (endOfTurn && obj.maxTurns && state.turn >= obj.maxTurns && obj.type !== 'zone') {
    if (obj.type === 'breakthrough') { winner = 1; reason = 'Time ran out'; }
    else {
      const ton = state.sides.map((s) => state.units.filter((u) => u.side === s.id && canAct(u)).reduce((t, u) => t + u.tons, 0));
      winner = ton[0] >= ton[1] ? 0 : 1; reason = 'Time limit reached';
    }
  }
  if (winner === null) return false;
  state.phase = 'over';
  state.winner = winner;
  state.overReason = reason;
  ev.push({ t: 'gameOver', winner, reason });
  log(state, ev, `BATTLE OVER: ${reason}.`, 'sys');
  return true;
}

// The player stops a simulator run.
export function endSim(state) {
  const ev = [];
  if (state.phase === 'over' || state.objective.type !== 'sim') return ev;
  state.phase = 'over';
  state.winner = -1;
  state.overReason = 'Simulation ended';
  ev.push({ t: 'gameOver', winner: -1, reason: state.overReason });
  log(state, ev, 'SIMULATION ENDED.', 'sys');
  return ev;
}

// The player ends a battle they have already won (recon after every beacon is scanned).
export function pullOut(state) {
  const ev = [];
  if (state.phase === 'over' || !state.objective.secured) return ev;
  state.phase = 'over';
  state.winner = 0;
  state.overReason = 'All beacons scanned. The lance pulled out';
  ev.push({ t: 'gameOver', winner: 0, reason: state.overReason });
  log(state, ev, `BATTLE OVER: ${state.overReason}.`, 'sys');
  return ev;
}

export function rngPeek(state) { return nextRand({ rng: state.rng }); }
