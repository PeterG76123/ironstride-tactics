// Core tabletop rules: map access, movement, line of sight, arcs, to-hit.
import { DIRS, key, neighbor, distance, line, relAngle, axialToOffset, wrapDir } from './hex.js';
import { TERRAIN, BIOMES } from '../data/terrain.js';
import { WEAPONS } from '../data/weapons.js';
import { walkMP, runMP, jumpMP, heatToHit, weaponUsable, armActuatorMod, isOperational, slotHit, isLocDestroyed } from './unit.js';
import { has as hasSkill, SKILLS } from './skills.js';
import { pivotLoc, canKick, canPunch } from '../data/mechs.js';

// ---------------------------------------------------------------- map
export function getHex(map, q, r) {
  const { col, row } = axialToOffset(q, r);
  if (col < 0 || row < 0 || col >= map.w || row >= map.h) return null;
  return map.hexes[col + row * map.w];
}
export function unitAt(state, q, r, exceptId = -1) {
  return state.units.find((u) => u.id !== exceptId && !u.exited && !u.destroyed && u.q === q && u.r === r) || null;
}
// Wrecks still occupy hexes for stacking purposes
export function blockerAt(state, q, r, exceptId = -1) {
  return state.units.find((u) => u.id !== exceptId && !u.exited && u.q === q && u.r === r) || null;
}

// ---------------------------------------------------------------- movement
export const MODE_MOD = { none: 0, still: 0, walk: 1, run: 2, jump: 3 };

export function availableMP(u, mode) {
  if (mode === 'walk') return walkMP(u) - u.turn.mpUsed;
  if (mode === 'run') return runMP(u) - u.turn.mpUsed;
  if (mode === 'jump') return u.turn.stood ? 0 : jumpMP(u);
  return 0;
}

function enterCost(map, from, to) {
  const hb = getHex(map, to.q, to.r);
  if (!hb) return Infinity;
  const ha = getHex(map, from.q, from.r);
  const dz = Math.abs(hb.e - ha.e);
  if (dz > 2) return Infinity;
  return TERRAIN[hb.t].cost + dz;
}

// Dijkstra over (hex, facing). Returns { states: Map(stateKey -> node), dests: Map(hexKey -> [nodes]) }
// node: { q, r, f, cost, hexes, prev, back }
export function reachable(state, u, mode, mpOverride) {
  const mp = mpOverride ?? availableMP(u, mode);
  const states = new Map();
  const dests = new Map();
  const sk = (q, r, f) => q + ',' + r + ',' + f;
  const start = { q: u.q, r: u.r, f: u.facing, cost: 0, hexes: 0, prev: null };
  states.set(sk(u.q, u.r, u.facing), start);
  if (mp <= 0 && mode !== 'still') return { states, dests: addDest(dests, start), mp };
  const open = [start];
  while (open.length) {
    let bi = 0;
    for (let i = 1; i < open.length; i++) if (open[i].cost < open[bi].cost || (open[i].cost === open[bi].cost && open[i].hexes > open[bi].hexes)) bi = i;
    const n = open.splice(bi, 1)[0];
    if (n.done) continue;
    n.done = true;
    const tryPush = (q, r, f, cost, hexes) => {
      if (cost > mp) return;
      const k = sk(q, r, f);
      const ex = states.get(k);
      if (ex && (ex.cost < cost || (ex.cost === cost && ex.hexes >= hexes))) return;
      const node = { q, r, f, cost, hexes, prev: n };
      states.set(k, node);
      open.push(node);
    };
    tryPush(n.q, n.r, wrapDir(n.f + 1), n.cost + 1, n.hexes);
    tryPush(n.q, n.r, wrapDir(n.f - 1), n.cost + 1, n.hexes);
    const moves = mode === 'walk' ? [n.f, n.f + 3] : [n.f];
    for (const d of moves) {
      const to = neighbor(n.q, n.r, d);
      const c = enterCost(state.map, n, to);
      if (!isFinite(c)) continue;
      const occ = unitAt(state, to.q, to.r, u.id);
      if (occ && occ.side !== u.side) continue;
      tryPush(to.q, to.r, n.f, n.cost + c, n.hexes + 1);
    }
  }
  // Minimum move: with at least 1 MP (and no MP spent yet) a mech can always step
  // into one adjacent hex, using all its MP, when only the terrain cost is in the
  // way. Cliffs (3+ levels) and enemy mechs still block it.
  if (mp >= 1 && (mode === 'walk' || mode === 'run') && !u.turn.mpUsed) {
    const seen = new Set([...states.values()].map((n) => n.q + ',' + n.r));
    for (let d = 0; d < 6; d++) {
      const to = neighbor(u.q, u.r, d);
      if (seen.has(to.q + ',' + to.r)) continue;
      if (!isFinite(enterCost(state.map, start, to))) continue;
      const occ = unitAt(state, to.q, to.r, u.id);
      if (occ && occ.side !== u.side) continue;
      states.set(sk(to.q, to.r, d), { q: to.q, r: to.r, f: d, cost: mp, hexes: 1, prev: start, minMove: true });
    }
  }
  for (const n of states.values()) {
    if (blockerAt(state, n.q, n.r, u.id)) continue;
    addDest(dests, n);
  }
  return { states, dests, mp };
}
function addDest(dests, n) {
  const k = key(n.q, n.r);
  if (!dests.has(k)) dests.set(k, []);
  dests.get(k).push(n);
  return dests;
}
export function pathOf(node) {
  const out = [];
  for (let n = node; n; n = n.prev) out.push({ q: n.q, r: n.r, f: n.f });
  return out.reverse();
}

export function jumpTargets(state, u) {
  const mp = availableMP(u, 'jump');
  const out = new Map();
  if (mp <= 0) return out;
  const here = getHex(state.map, u.q, u.r);
  for (let dq = -mp; dq <= mp; dq++) {
    for (let dr = Math.max(-mp, -dq - mp); dr <= Math.min(mp, -dq + mp); dr++) {
      const q = u.q + dq, r = u.r + dr;
      const d = distance(u, { q, r });
      if (d === 0) continue;
      const h = getHex(state.map, q, r);
      if (!h || h.e > here.e + mp) continue;
      if (blockerAt(state, q, r, u.id)) continue;
      out.set(key(q, r), { q, r, dist: d });
    }
  }
  return out;
}

export function moveHeat(mode, hexes) {
  return mode === 'walk' ? 1 : mode === 'run' ? 2 : mode === 'jump' ? Math.max(3, hexes) : 0;
}
// Target movement modifier earned by moving `hexes`
export function tmmFor(hexes, jumped) {
  const b = hexes >= 18 ? 5 : hexes >= 10 ? 4 : hexes >= 7 ? 3 : hexes >= 5 ? 2 : hexes >= 3 ? 1 : 0;
  return b + (jumped ? 1 : 0);
}

// ---------------------------------------------------------------- line of sight
function topOf(state, u, pos = u) {
  const h = getHex(state.map, pos.q, pos.r);
  return h.e + (u.prone ? 0 : 1) - (TERRAIN[h.t].water === 2 ? 1 : 0);
}
// Returns { ok, woods, cover, blockedAt }
export function lineOfSight(state, a, b, aPos = a, bPos = b) {
  const hexes = line(aPos, bPos);
  const ha = topOf(state, a, aPos), hb = topOf(state, b, bPos);
  const n = hexes.length - 1;
  let woods = 0, cover = false;
  for (let i = 1; i < n; i++) {
    const hx = getHex(state.map, hexes[i].q, hexes[i].r);
    if (!hx) continue;
    const t = i / n;
    const lineH = ha + (hb - ha) * t;
    if (hx.e > lineH) return { ok: false, woods, cover, blockedAt: hexes[i] };
    const tr = TERRAIN[hx.t];
    if (tr.woods && hx.e + 1 > lineH - 0.01) woods += tr.woods;
    // a ridge next to the target hides its legs
    if (i === n - 1 && hx.e >= hb && ha <= hx.e + 0.01) cover = true;
  }
  if (woods >= 3) return { ok: false, woods, cover, blockedAt: null };
  const ht = getHex(state.map, bPos.q, bPos.r);
  if (TERRAIN[ht.t].water) cover = true;
  return { ok: true, woods, cover, targetWoods: TERRAIN[ht.t].woods || 0 };
}

// ---------------------------------------------------------------- arcs
// 'front' 120 deg, sides 90 deg each, 'rear' 60 deg
export function arcOf(facing, from, to) {
  const a = relAngle(facing, from, to);
  if (Math.abs(a) <= 60.01) return 'front';
  if (Math.abs(a) > 149.99) return 'rear';
  return a < 0 ? 'left' : 'right';
}
export function torsoFacing(u) { return wrapDir(u.facing + (u.twist || 0)); }
export function weaponArcOK(u, w, target, twist = u.twist, from = u) {
  if (u.turret) return true; // turrets turn to fire in any direction
  if (!w.rear && w.loc === pivotLoc(u.chassis) && WEAPONS[w.id]?.cls === 'missile') return true; // a launcher on a swivel mount
  const tf = wrapDir(u.facing + (w.loc === 'LL' || w.loc === 'RL' ? 0 : twist));
  const arc = arcOf(tf, from, target);
  if (w.rear) return arc === 'rear';
  if (w.loc === 'LA') return arc === 'front' || arc === 'left';
  if (w.loc === 'RA') return arc === 'front' || arc === 'right';
  return arc === 'front';
}
// Which side of the target an attack strikes
export function attackDirection(target, from) {
  if (target.turret) return 'front'; // a turret has no back to sneak up on
  return arcOf(torsoFacing(target), target, from);
}

// ---------------------------------------------------------------- to-hit
export function rangeBand(def, dist) {
  if (dist > def.l) return null;
  return dist <= def.s ? 'short' : dist <= def.m ? 'medium' : 'long';
}
const RANGE_MOD = { short: 0, medium: 2, long: 4 };

// Modifiers for the target's situation (shared by weapons and physical attacks)
export function targetMods(state, target, attackerPos) {
  const mods = [];
  if (target.stranded) mods.push({ label: 'Dug in (stranded, powered down)', v: 1 });
  else if (!isOperational(target)) mods.push({ label: 'Immobile target', v: -4 });
  else if (target.turret) mods.push({ label: 'Fixed turret', v: -1 });
  else {
    const t = tmmFor(target.turn.hexes, target.turn.mode === 'jump');
    if (t) mods.push({ label: target.turn.mode === 'jump' ? 'Target jumped' : 'Target moved', v: t });
    if (target.turn.mode === 'run' && hasSkill(target.pilot, 'p2b')) mods.push({ label: 'Evasive pilot', v: 1 });
  }
  if (target.prone) mods.push(distance(attackerPos, target) <= 1 ? { label: 'Prone (adjacent)', v: -2 } : { label: 'Prone target', v: 1 });
  return mods;
}
// Mech Lab targeting computer: direct-fire weapons only, until it takes a critical hit
export function tcompOn(u, def) {
  return !!u.upgrades?.tcomp && (def.cls === 'energy' || def.cls === 'ballistic') && !Object.values(u.slots).some((l) => l.some((s) => s.k === 'tcomp' && s.hit));
}
// every to-hit adjustment that belongs to the weapon itself
export const weaponAim = (u, def) => (def.mod || 0) + (def.aim || 0) + (tcompOn(u, def) ? -1 : 0);
// pilot perks that change one weapon's roll
export function skillAim(state, u, target, def, band) {
  const out = [], P = u.pilot;
  if (!P?.skills?.length) return out;
  if (band === 'long' && hasSkill(P, 'g2a')) out.push({ label: 'Marksman', v: -1 });
  if (band === 'short' && hasSkill(P, 'g2b')) out.push({ label: 'Point Blank', v: -1 });
  for (const id of ['gse', 'gsm', 'gsb']) if (hasSkill(P, id) && SKILLS[id].cls === def.cls) out.push({ label: SKILLS[id].name, v: -1 });
  if (hasSkill(P, 'g4') && target && state.attacks?.some((a) => a.t === target.id && a.a !== u.id && state.units[a.a]?.side === u.side)) out.push({ label: 'Focus fire', v: -1 });
  return out;
}
export function attackerMods(u) {
  const mods = [];
  const mm = MODE_MOD[u.turn.mode] || 0;
  if (mm) mods.push({ label: u.turn.mode === 'walk' ? 'You walked' : u.turn.mode === 'run' ? 'You ran' : 'You jumped', v: u.turn.mode === 'jump' && hasSkill(u.pilot, 'p2a') ? mm - 1 : mm });
  const hm = heatToHit(u.heat);
  if (hm) mods.push({ label: 'Heat', v: hm });
  if (u.sensorHits === 1) mods.push({ label: 'Sensor damage', v: 2 });
  if (u.prone) mods.push({ label: 'Firing prone', v: 2 });
  return mods;
}

// Full attack preview for weapons. Returns per-weapon results.
export function weaponPreview(state, u, target, twist = u.twist) {
  const dist = distance(u, target);
  const los = lineOfSight(state, u, target);
  const base = [{ label: 'Gunnery', v: u.pilot.gunnery }, ...attackerMods(u), ...targetMods(state, target, u)];
  if (los.ok) {
    const w = los.woods + (los.targetWoods || 0);
    if (w) base.push({ label: 'Woods', v: w });
    if (los.cover) base.push({ label: 'Partial cover', v: 1 });
  }
  const results = u.weapons.map((w, i) => {
    const def = WEAPONS[w.id];
    const r = { i, id: w.id, ok: false, need: 99, mods: [], reason: '', band: null, dist };
    if (def.passive) { r.reason = 'Passive'; return r; }
    if (w.hit || isLocDestroyed(u, w.loc)) { r.reason = 'Destroyed'; return r; }
    if (!weaponUsable(u, i)) { r.reason = 'No ammo'; return r; }
    if (u.sensorHits >= 2) { r.reason = 'Sensors out'; return r; }
    if (u.prone && (w.loc === 'LL' || w.loc === 'RL')) { r.reason = 'Prone'; return r; }
    if (!los.ok) { r.reason = 'No line of sight'; return r; }
    if (!weaponArcOK(u, w, target, twist)) { r.reason = 'Out of arc'; return r; }
    const band = rangeBand(def, dist);
    if (!band) { r.reason = 'Out of range'; return r; }
    const mods = [...base, { label: band[0].toUpperCase() + band.slice(1) + ' range', v: RANGE_MOD[band] }];
    if (def.min && dist <= def.min) mods.push({ label: 'Minimum range', v: def.min - dist + 1 });
    if (def.mod) mods.push({ label: 'Pulse', v: def.mod });
    if (def.aim) mods.push({ label: 'Precision mount', v: def.aim });
    if (tcompOn(u, def)) mods.push({ label: 'Targeting computer', v: -1 });
    for (const s of skillAim(state, u, target, def, band)) mods.push(s);
    const am = armActuatorMod(u, w.loc);
    if (am) mods.push({ label: 'Arm actuators', v: am });
    const need = mods.reduce((s, m) => s + m.v, 0);
    Object.assign(r, { ok: need <= 12, need: Math.max(2, need), mods, band, reason: need > 12 ? 'Impossible shot' : '' });
    return r;
  });
  return { dist, los, results };
}

// Physical attacks available against an adjacent target
export function physicalOptions(state, u, target) {
  const out = [];
  if (!isOperational(u) || u.prone || target.destroyed || target.exited || target.side === u.side) return out;
  if (distance(u, target) !== 1) return out;
  const ha = getHex(state.map, u.q, u.r), hb = getHex(state.map, target.q, target.r);
  if (Math.abs(ha.e - hb.e) > 1) return out;
  const fired = new Set(u.turn.fired.map((i) => u.weapons[i].loc));
  const tm = targetMods(state, target, u);
  const am = attackerMods(u).filter((m) => m.label !== 'Heat' && m.label !== 'Sensor damage');
  const arcT = arcOf(torsoFacing(u), u, target);
  const arcL = arcOf(u.facing, u, target);
  if (u.arms && !target.prone && canPunch(u.chassis)) {
    for (const side of ['LA', 'RA']) {
      if (isLocDestroyed(u, side) || slotHit(u, side, 'shoulder') || fired.has(side)) continue;
      const okArc = arcT === 'front' || (side === 'LA' ? arcT === 'left' : arcT === 'right');
      if (!okArc) continue;
      const mods = [{ label: 'Piloting', v: u.pilot.piloting }, ...am, ...tm];
      let dmg = Math.ceil(u.tons / 10);
      for (const k of ['uarm', 'larm']) if (slotHit(u, side, k)) { mods.push({ label: 'Arm actuator', v: 2 }); dmg = Math.ceil(dmg / 2); }
      if (slotHit(u, side, 'hand')) mods.push({ label: 'Hand actuator', v: 1 });
      const need = mods.reduce((s, m) => s + m.v, 0);
      if (hasSkill(u.pilot, 'p2c')) dmg += 2;
      out.push({ kind: side === 'LA' ? 'punchL' : 'punchR', name: side === 'LA' ? 'Left Punch' : 'Right Punch', need: Math.max(2, need), mods, dmg, ok: need <= 12 });
    }
  }
  if (canKick(u.chassis) && arcL === 'front' && !isLocDestroyed(u, 'LL') && !isLocDestroyed(u, 'RL') && !fired.has('LL') && !fired.has('RL')) {
    const mods = [{ label: 'Piloting', v: u.pilot.piloting }, { label: 'Kick', v: -2 }, ...am, ...tm];
    let dmg = Math.ceil(u.tons / 5);
    for (const l of ['LL', 'RL']) for (const k of ['uleg', 'lleg']) if (slotHit(u, l, k)) { mods.push({ label: 'Leg actuator', v: 2 }); dmg = Math.ceil(dmg / 2); }
    if (slotHit(u, 'LL', 'foot') || slotHit(u, 'RL', 'foot')) mods.push({ label: 'Foot actuator', v: 1 });
    const need = mods.reduce((s, m) => s + m.v, 0);
    if (hasSkill(u.pilot, 'p2c')) dmg += 2;
    out.push({ kind: 'kick', name: 'Kick', need: Math.max(2, need), mods, dmg, ok: need <= 12 });
  }
  return out;
}

// Ambient heat dissipation bonus for where the unit stands
export function terrainCooling(state, u) {
  const h = getHex(state.map, u.q, u.r);
  const w = TERRAIN[h.t].water || 0;
  return (w === 1 ? 2 : w === 2 ? 4 : 0) + (BIOMES[state.map.biome]?.heat || 0);
}
export { DIRS };
