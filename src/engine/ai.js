// Computer opponent. Scores every reachable (hex, facing, mode) for expected
// damage dealt vs. taken, then picks targets/weapons within a heat budget.
import { distance, key, relAngle, wrapDir } from './hex.js';
import { prob2d6 } from './rng.js';
import { WEAPONS } from '../data/weapons.js';
import { TERRAIN } from '../data/terrain.js';
import { prompt, enemiesOf } from './game.js';
import { aiGoal, aiTargetWeight, aiCaution } from './objectives.js';
import {
  reachable, jumpTargets, lineOfSight, weaponArcOK, rangeBand, moveHeat, tmmFor, MODE_MOD, getHex,
  weaponPreview, physicalOptions, terrainCooling, attackDirection, weaponAim,
} from './rules.js';
import { walkMP, jumpMP, weaponUsable, heatToHit, dissipation, healthFrac, isOperational, isLocDestroyed } from './unit.js';

export const DIFFICULTY = {
  recruit: { name: 'Recruit', noise: 5, heatCap: 13, caution: 0.45, gunnery: 5, piloting: 6, focus: 0.2 },
  veteran: { name: 'Veteran', noise: 1.6, heatCap: 9, caution: 0.75, gunnery: 4, piloting: 5, focus: 0.6 },
  elite: { name: 'Elite', noise: 0.4, heatCap: 8, caution: 0.95, gunnery: 3, piloting: 4, focus: 1 },
};
const RANGE_MOD = { short: 0, medium: 2, long: 4 };
const CLUSTER_AVG = 0.62;

const avgDamage = (def) => (def.count ? def.count * def.dmg * (def.streak ? 1 : CLUSTER_AVG) : def.dmg);

// Decide the next action for the AI side currently prompted.
export function aiDecide(state) {
  const p = prompt(state);
  if (!p || !p.units.length) return null;
  // training targets: stand still and never shoot back
  if (state.sides[p.side].passive) {
    const id = p.units[0];
    if (p.phase === 'movement') return { type: 'move', unit: id, mode: 'still' };
    if (p.phase === 'weapons') return { type: 'attack', unit: id, target: null, weapons: [] };
    return { type: 'physical', unit: id, target: null, kinds: [] };
  }
  // training opponents that move but never shoot back
  if (state.sides[p.side].holdFire && p.phase !== 'movement') {
    const id = p.units[0];
    return p.phase === 'weapons' ? { type: 'attack', unit: id, target: null, weapons: [] } : { type: 'physical', unit: id, target: null, kinds: [] };
  }
  const diff = DIFFICULTY[state.sides[p.side].difficulty] || DIFFICULTY.veteran;
  const units = p.units.map((id) => state.units[id]);
  if (p.phase === 'movement') {
    // slow units commit first, fast units keep their options open
    units.sort((a, b) => walkMP(a) + jumpMP(a) - (walkMP(b) + jumpMP(b)));
    return planMove(state, units[0], diff);
  }
  if (p.phase === 'weapons') {
    let best = null;
    for (const u of units) {
      const a = planAttack(state, u, diff);
      if (!best || a.score > best.score) best = a;
    }
    return best.action;
  }
  if (p.phase === 'physical') {
    let best = null;
    for (const u of units) {
      const a = planPhysical(state, u, diff);
      if (!best || a.score > best.score) best = a;
    }
    return best.action;
  }
  return null;
}

// ---------------------------------------------------------------- movement
function planMove(state, u, diff) {
  if (u.prone) {
    if (walkMP(u) >= 2 && u.gyroHits < 2 && !u.turn.stood) return { type: 'stand', unit: u.id };
    return { type: 'move', unit: u.id, mode: 'still' };
  }
  const enemies = enemiesOf(state, u);
  const cands = [];
  const add = (q, r, f, mode, hexes) => cands.push({ q, r, f, mode, hexes });
  add(u.q, u.r, u.facing, 'still', 0);
  for (const mode of ['walk', 'run']) {
    const { dests } = reachable(state, u, mode);
    for (const list of dests.values()) for (const n of list) {
      if (mode === 'walk' && n.q === u.q && n.r === u.r && n.f === u.facing) continue;
      add(n.q, n.r, n.f, mode, n.hexes);
    }
  }
  if (!u.turn.stood) {
    for (const t of jumpTargets(state, u).values()) for (let f = 0; f < 6; f++) add(t.q, t.r, f, 'jump', t.dist);
  }
  // per-hex cache of enemy relations
  const hexCache = new Map();
  const relations = (q, r) => {
    const k = key(q, r);
    if (hexCache.has(k)) return hexCache.get(k);
    const pos = { q, r };
    const rel = enemies.map((e) => {
      const dist = distance(pos, e);
      const los = lineOfSight(state, u, e, pos, e);
      return { e, dist, los };
    });
    hexCache.set(k, rel);
    return rel;
  };
  const diss = dissipation(u);
  const health = healthFrac(u);
  // grow bolder as the battle drags on, so fights don't stall at long range
  const caution = diff.caution * (1.4 - health * 0.6) * Math.max(0.35, 1 - state.turn * 0.045) * aiCaution(state, u);
  const goal = aiGoal(state, u);
  let best = null;
  let nearestNow = Math.min(...enemies.map((e) => distance(u, e)));
  for (const c of cands) {
    const rel = relations(c.q, c.r);
    const hx = getHex(state.map, c.q, c.r);
    const mh = moveHeat(c.mode, c.hexes) + (c.mode !== 'still' && c.mode !== 'jump' ? 0 : 0) + (TERRAIN[hx.t].enterHeat && (c.q !== u.q || c.r !== u.r) ? TERRAIN[hx.t].enterHeat : 0);
    const cool = diss + terrainCooling(state, { ...u, q: c.q, r: c.r });
    const heatRoom = Math.max(0, diff.heatCap + cool - u.heat - mh);
    const amod = (MODE_MOD[c.mode] || 0) + heatToHit(u.heat) + (u.sensorHits === 1 ? 2 : 0);
    const myTmm = tmmFor(c.hexes, c.mode === 'jump');
    // offense: best single target
    let off = 0;
    for (const r of rel) {
      if (!r.los.ok) continue;
      const e = r.e;
      const etmm = isOperational(e) ? (e.turn.moved ? tmmFor(e.turn.hexes, e.turn.mode === 'jump') : 1) : -4;
      const base = u.pilot.gunnery + amod + etmm + r.los.woods + (r.los.targetWoods || 0) + (r.los.cover ? 1 : 0) + (e.prone ? (r.dist <= 1 ? -2 : 1) : 0);
      let bestTw = 0;
      for (const tw of [-1, 0, 1]) {
        const shots = [];
        u.weapons.forEach((w, i) => {
          if (!weaponUsable(u, i)) return;
          const def = WEAPONS[w.id];
          const band = rangeBand(def, r.dist);
          if (!band) return;
          if (!weaponArcOK({ ...u, facing: c.f }, w, e, tw, c)) return;
          const need = base + RANGE_MOD[band] + (def.min && r.dist <= def.min ? def.min - r.dist + 1 : 0) + weaponAim(u, def);
          const ev = prob2d6(need) * avgDamage(def);
          if (ev > 0) shots.push({ ev, heat: def.heat });
        });
        bestTw = Math.max(bestTw, budgetPick(shots, heatRoom));
      }
      const dirToUs = arcFrom(e, c);
      let val = aiTargetWeight(state, u, e) * bestTw * (1 + (1 - healthFrac(e)) * diff.focus) * (dirToUs === 'rear' ? 1.35 : dirToUs === 'front' ? 1 : 1.1);
      off = Math.max(off, val);
    }
    // defense: sum of enemy threat
    let def = 0;
    for (const r of rel) {
      if (!r.los.ok) continue;
      const e = r.e;
      if (!isOperational(e)) continue;
      const emod = e.turn.moved ? (MODE_MOD[e.turn.mode] || 0) : 1;
      const base = e.pilot.gunnery + emod + heatToHit(e.heat) + myTmm + r.los.woods + (TERRAIN[hx.t].woods || 0) + ((TERRAIN[hx.t].water || r.los.cover) ? 1 : 0);
      let t = 0;
      e.weapons.forEach((w, i) => {
        if (!weaponUsable(e, i)) return;
        const d = WEAPONS[w.id];
        const band = rangeBand(d, r.dist);
        if (!band) return;
        const need = base + RANGE_MOD[band] + (d.min && r.dist <= d.min ? d.min - r.dist + 1 : 0) + weaponAim(e, d);
        t += prob2d6(need) * avgDamage(d);
      });
      if (r.dist <= 1) t += 0.5 * Math.ceil(e.tons / 5);
      const side = arcOfUnit(c.f, c, e);
      def += t * 0.75 * (side === 'rear' ? 1.7 : side === 'front' ? 1 : 1.15);
    }
    let score = off - def * caution;
    const nearest = Math.min(...rel.map((r) => r.dist));
    if (off === 0) score -= 0.6 * nearest; // close in when nothing to shoot
    else score -= (0.03 + state.turn * 0.02) * nearest;
    const projHeat = u.heat + mh - cool;
    if (projHeat > 4) score -= (projHeat - 4) * 0.6;
    if (TERRAIN[hx.t].enterHeat) score -= 3;
    if (goal) score -= goal.w * Math.max(0, distance(c, goal) - (goal.reach || 0));
    if (state.objective.type === 'breakthrough' && u.side === 1) score += 0; // defenders just fight
    // keep facing toward the nearest foe when it matters
    const nE = rel.reduce((a, b) => (b.dist < a.dist ? b : a), rel[0]);
    if (nE) {
      const ra = Math.abs(relAngle(c.f, c, nE.e));
      score -= ra / 180;
    }
    score += (Math.random() - 0.5) * diff.noise;
    if (!best || score > best.score) best = { score, c };
  }
  void nearestNow;
  const c = best.c;
  return { type: 'move', unit: u.id, mode: c.mode, q: c.q, r: c.r, facing: c.f };
}

function arcOfUnit(facing, pos, other) {
  const a = Math.abs(relAngle(facing, pos, other));
  return a <= 60.01 ? 'front' : a > 149.99 ? 'rear' : 'side';
}
// Which arc of enemy e would we be standing in
function arcFrom(e, pos) { return arcOfUnit(wrapDir(e.facing + (e.twist || 0)), e, pos); }

// Greedy expected-damage pick under a heat budget
function budgetPick(shots, room) {
  shots.sort((a, b) => (b.heat ? b.ev / b.heat : 1e9) - (a.heat ? a.ev / a.heat : 1e9));
  let ev = 0, heat = 0;
  for (const s of shots) {
    if (s.heat === 0 || heat + s.heat <= room) { ev += s.ev; heat += s.heat; }
  }
  if (ev === 0 && shots.length) ev = Math.max(...shots.map((s) => s.ev)) * 0.5;
  return ev;
}

// ---------------------------------------------------------------- attacks
function planAttack(state, u, diff) {
  const enemies = enemiesOf(state, u);
  const diss = dissipation(u) + terrainCooling(state, u);
  let best = { score: -1, action: { type: 'attack', unit: u.id, target: null, weapons: [], twist: 0 } };
  for (const e of enemies) {
    for (const tw of [0, -1, 1]) {
      const pv = weaponPreview(state, u, e, tw);
      const shots = pv.results.filter((r) => r.ok).map((r) => {
        const def = WEAPONS[u.weapons[r.i].id];
        return { i: r.i, p: prob2d6(r.need), ev: prob2d6(r.need) * avgDamage(def), heat: def.heat };
      });
      if (!shots.length) continue;
      const killShot = expectedKill(e, shots);
      let cap = diff.heatCap + (killShot ? 4 : 0);
      if (healthFrac(u) < 0.35) cap += 3; // desperate
      const room = cap + diss - u.heat - u.heatBuild;
      shots.sort((a, b) => (b.heat ? b.ev / b.heat : 1e9) - (a.heat ? a.ev / a.heat : 1e9));
      const chosen = [];
      let heat = 0, ev = 0;
      for (const s of shots) {
        if (s.p < 0.06 && s.heat > 0) continue;
        if (s.heat === 0 || heat + s.heat <= room) { chosen.push(s.i); heat += s.heat; ev += s.ev; }
      }
      if (!chosen.length) {
        const top = shots.filter((s) => s.p >= 0.17).sort((a, b) => b.ev - a.ev)[0];
        if (top && u.heat + u.heatBuild + top.heat - diss <= 13) { chosen.push(top.i); ev = top.ev; }
      }
      if (!chosen.length) continue;
      const dir = attackDirection(e, u);
      const score = aiTargetWeight(state, u, e) * ev * (1 + (1 - healthFrac(e)) * diff.focus) * (dir === 'rear' ? 1.3 : 1) + (killShot ? 6 : 0) + (Math.random() - 0.5) * diff.noise * 0.5;
      if (score > best.score) best = { score, action: { type: 'attack', unit: u.id, target: e.id, weapons: chosen, twist: tw } };
    }
  }
  return best;
}
function expectedKill(e, shots) {
  const ev = shots.reduce((s, x) => s + x.ev, 0);
  const ct = (e.armor.CT || 0) + (e.struct.CT || 0);
  const hd = (e.armor.HD || 0) + (e.struct.HD || 0);
  return ev >= ct * 1.2 || (hd <= 3 && ev > 6) || (!e.turret && isLocDestroyed(e, 'LL') && isLocDestroyed(e, 'RL'));
}

// ---------------------------------------------------------------- physical
function planPhysical(state, u, diff) {
  let best = { score: 0, action: { type: 'physical', unit: u.id, target: null, kinds: [] } };
  for (const e of enemiesOf(state, u)) {
    const opts = physicalOptions(state, u, e).filter((o) => o.ok);
    const kick = opts.find((o) => o.kind === 'kick');
    const punches = opts.filter((o) => o.kind !== 'kick');
    if (kick) {
      const p = prob2d6(kick.need);
      const s = p * kick.dmg * 1.3 - (1 - p) * 4 * diff.caution;
      if (s > best.score) best = { score: s, action: { type: 'physical', unit: u.id, target: e.id, kinds: ['kick'] } };
    }
    if (punches.length) {
      const s = punches.reduce((a, o) => a + prob2d6(o.need) * o.dmg, 0);
      if (s > best.score) best = { score: s, action: { type: 'physical', unit: u.id, target: e.id, kinds: punches.map((o) => o.kind) } };
    }
  }
  return best;
}
