// Mission objectives beyond "destroy everything": map markers (beacons, depots,
// zones, wrecks, a stranded mech), the rules that score them, victory checks,
// HUD status text and goals for the AI. All plain JSON on state.objective.
import { distance, offsetToAxial, axialToOffset } from './hex.js';
import { TERRAIN } from '../data/terrain.js';
import { getHex } from './rules.js';
import { canAct, isOperational } from './unit.js';
import { makeRng } from './rng.js';

export const OBJ_TYPES = {
  destroy: { label: 'Destroy all', icon: '✖', blurb: 'Destroy every hostile mech.' },
  sim: { label: 'Simulator', icon: '◈', blurb: 'A practice run: nothing you do here costs anything. End it from the ☰ menu.' },
  survive: { label: 'Hold out', icon: '⛨', blurb: 'Survive until the timer runs out.' },
  breakthrough: { label: 'Breakthrough', icon: '⇡', blurb: 'Get mechs off the NORTH edge.' },
  rescue: { label: 'Rescue', icon: '✚', blurb: 'Reach your stranded mech, restart it and get it off the SOUTH edge.' },
  headhunter: { label: 'Headhunter', icon: '☠', blurb: 'Kill the enemy commander. The rest will retreat.' },
  recon: { label: 'Recon', icon: '◎', blurb: 'Scan every beacon (end a move within 2 hexes). Fighting is optional.' },
  raid: { label: 'Raid', icon: '✸', blurb: 'Plant charges on every supply depot (end a move next to one and hold fire that round).' },
  zone: { label: 'Hold the zone', icon: '⬢', blurb: 'Score a point each round for every zone only you occupy.' },
  salvage: { label: 'Salvage race', icon: '⚙', blurb: 'Claim wrecks by ending a move next to them. Each one you claim pays a bonus.' },
  duel: { label: 'Duel', icon: '⚔', blurb: 'One on one against a named champion.' },
};
const LETTERS = 'ABCDEFG';

const passable = (state, q, r) => { const h = getHex(state.map, q, r); return h && !TERRAIN[h.t].water && h.t !== 'lava'; };
const occupied = (state, q, r) => state.units.some((u) => !u.exited && u.q === q && u.r === r);
// nearest passable, free hex to an offset position
function spot(state, col, row, taken = []) {
  const { w, h } = state.map;
  let best = null, bd = Infinity;
  const want = offsetToAxial(Math.max(0, Math.min(w - 1, col)), Math.max(0, Math.min(h - 1, row)));
  for (let r0 = 0; r0 < h; r0++) for (let c0 = 0; c0 < w; c0++) {
    const a = offsetToAxial(c0, r0);
    if (!passable(state, a.q, a.r) || occupied(state, a.q, a.r) || taken.some((t) => distance(t, a) < 2)) continue;
    const d = distance(a, want);
    if (d < bd) { bd = d; best = a; }
  }
  return best || want;
}
const row = (state, u) => axialToOffset(u.q, u.r).row;
const mine = (state, side) => state.units.filter((u) => u.side === side && canAct(u));

// ---------------------------------------------------------------- setup
// Called once after deployment. Fills in marker positions for the objective.
export function setupObjective(state) {
  const o = state.objective;
  const { w, h } = state.map;
  const rng = makeRng((state.seed | 0) * 31 + 7);
  const taken = [];
  const put = (col, row) => { const a = spot(state, col, row, taken); taken.push(a); return { q: a.q, r: a.r }; };
  const jitter = (n) => Math.round((rng() - 0.5) * 2 * n);
  if (o.type === 'rescue') {
    const vips = state.units.filter((u) => u.side === 0);
    const v = vips[Math.min(o.vip ?? vips.length - 1, vips.length - 1)];
    if (!v) return;
    o.vip = v.id;
    const a = put(Math.floor(w / 2) + jitter(2), Math.round(h * 0.56));
    v.q = a.q; v.r = a.r; v.facing = 3;
    v.shutdown = true; v.stranded = true; v.heat = 0;
    // a damaged leg: the reason it was left behind
    const ll = v.slots.LL.find((s) => s.k === 'lleg');
    if (ll) ll.hit = true;
    o.linked = false;
    o.exitRow = h - 1;
  } else if (o.type === 'headhunter') {
    const foes = state.units.filter((u) => u.side === 1);
    const t = foes.find((u) => u.id === o.target) || foes.reduce((a, b) => (b.tons > a.tons ? b : a), foes[0]);
    o.target = t?.id ?? null;
  } else if (o.type === 'recon') {
    const n = o.count || 3;
    o.beacons = Array.from({ length: n }, (_, i) => ({ ...put(Math.round(((i + 0.5) / n) * w) + jitter(1), Math.round(h * (0.15 + rng() * 0.35))), id: LETTERS[i], scanned: false }));
    o.radius = o.radius || 2;
  } else if (o.type === 'raid') {
    const n = o.count || 3;
    o.depots = Array.from({ length: n }, (_, i) => ({ ...put(Math.round(((i + 0.5) / n) * w) + jitter(1), Math.round(h * (0.12 + rng() * 0.3))), id: LETTERS[i], blown: false, planter: null }));
  } else if (o.type === 'zone') {
    const n = o.count || 3;
    o.zones = Array.from({ length: n }, (_, i) => ({ ...put(Math.round(((i + 0.5) / n) * w), Math.round(h * 0.5) + jitter(2)), id: LETTERS[i], owner: null }));
    o.score = [0, 0];
    o.target = o.target || 10;
  } else if (o.type === 'salvage') {
    const n = o.count || 5;
    o.wrecks = Array.from({ length: n }, (_, i) => ({ ...put(Math.round(((i % 3 + 0.5) / 3) * w) + jitter(2), Math.round(h * (0.3 + (i / n) * 0.4)) + jitter(1)), id: LETTERS[i], claimed: null }));
  }
}

// Enemy turrets guard whatever the job is about: depots, beacons and zones, the north edge on a
// breakthrough, or a forward line in the enemy half. Each wants high ground, near its anchor,
// at least 3 hexes from the next turret.
export function placeTurrets(state) {
  const ts = state.units.filter((u) => u.turret && !u._at);
  if (!ts.length) return;
  const o = state.objective, { w, h } = state.map;
  const rng = makeRng((state.seed | 0) * 17 + 3);
  const marks = o.depots || o.beacons || o.zones || null;
  const anchors = marks ? marks.map((m) => ({ q: m.q, r: m.r, near: 2 }))
    : [0.2, 0.5, 0.8].map((x) => ({ ...offsetToAxial(Math.round(x * (w - 1)), Math.round(h * (o.type === 'breakthrough' ? 0.18 : 0.32))), near: 3 }));
  const placed = [];
  ts.forEach((u, i) => {
    const a = anchors[(i + Math.floor(rng() * anchors.length)) % anchors.length];
    let best = null, bs = -Infinity;
    for (let r0 = 0; r0 < h; r0++) for (let c0 = 0; c0 < w; c0++) {
      const p = offsetToAxial(c0, r0);
      if (!passable(state, p.q, p.r) || occupied(state, p.q, p.r) || placed.some((t) => distance(t, p) < 3)) continue;
      if (marks && marks.some((m) => m.q === p.q && m.r === p.r)) continue;
      if (r0 >= h - 4) continue; // never on top of the player's deployment rows
      const d = distance(p, a);
      if (d > a.near + 2) continue;
      const hx = getHex(state.map, p.q, p.r);
      const s = hx.e * 1.2 - Math.abs(d - a.near) * 1.5 - (TERRAIN[hx.t].woods ? 1 : 0) + rng() * 0.5;
      if (s > bs) { bs = s; best = p; }
    }
    if (!best) return;
    u.q = best.q; u.r = best.r; u.facing = 3;
    placed.push(best);
  });
}

// ---------------------------------------------------------------- hooks
const log = (state, ev, text, cls) => { state.log.push({ turn: state.turn, text, cls }); ev.push({ t: 'log', text, cls }); };
const mark = (ev, kind, at, text, side) => ev.push({ t: 'obj', kind, q: at.q, r: at.r, text, side });

// a unit finished a move (any mode, including standing still)
export function onMoveEnd(state, u, ev) {
  const o = state.objective;
  if (!canAct(u) || u.exited) return;
  if (o.type === 'rescue') {
    const v = state.units[o.vip];
    if (!o.linked && u.side === 0 && u.id !== v.id && isOperational(u) && distance(u, v) <= 1) {
      o.linked = true; v.stranded = false; v.shutdown = false;
      log(state, ev, `${u.name} reaches ${v.name} and jump-starts its core! Now get it off the SOUTH edge.`, 'good');
      mark(ev, 'link', v, 'RESTARTED', 0);
    }
    if (u.id === v.id && o.linked && row(state, u) >= o.exitRow) {
      u.exited = true; state.sides[0].exited++;
      ev.push({ t: 'exit', unit: u.id });
      log(state, ev, `${u.name} is out! Rescue complete.`, 'good');
    }
  } else if (o.type === 'recon' && u.side === 0 && isOperational(u)) {
    for (const b of o.beacons) if (!b.scanned && distance(u, b) <= o.radius) {
      b.scanned = true;
      log(state, ev, `${u.name} scans beacon ${b.id}.`, 'good');
      mark(ev, 'scan', b, `BEACON ${b.id} SCANNED`, 0);
    }
  } else if (o.type === 'raid' && u.side === 0 && isOperational(u)) {
    const d = o.depots.find((x) => !x.blown && x.planter === null && distance(u, x) <= 1 && !o.depots.some((y) => y.planter === u.id));
    if (d) {
      d.planter = u.id;
      log(state, ev, `${u.name} starts planting charges on depot ${d.id}. It holds fire this round.`, 'good');
      mark(ev, 'plant', d, 'PLANTING', 0);
    }
  } else if (o.type === 'salvage' && isOperational(u)) {
    for (const w of o.wrecks) if (w.claimed === null && distance(u, w) <= 1) {
      w.claimed = u.side;
      log(state, ev, `${u.name} claims wreck ${w.id}${u.side === 0 ? '' : ' for the enemy'}.`, u.side === 0 ? 'good' : 'warn');
      mark(ev, 'claim', w, u.side === 0 ? 'SALVAGE CLAIMED' : 'ENEMY CLAIM', u.side);
    }
  }
}
// is this unit busy with the objective (and so can't fire)?
export function busyReason(state, u) {
  const o = state.objective;
  if (o.type === 'raid' && o.depots?.some((d) => d.planter === u.id && !d.blown)) return { short: 'planting charges', text: 'busy planting charges on a depot' };
  if (u.stranded) return { short: 'stranded', text: 'stranded and powered down until a lancemate reaches it' };
  return null;
}
// end of every round
export function onTurnEnd(state, ev) {
  const o = state.objective;
  if (o.type === 'raid') {
    for (const d of o.depots) {
      if (d.blown || d.planter === null) continue;
      const u = state.units[d.planter];
      if (u && isOperational(u) && !u.exited && distance(u, d) <= 1) {
        d.blown = true;
        log(state, ev, `Depot ${d.id} goes up in flames!`, 'good');
        mark(ev, 'blow', d, `DEPOT ${d.id} DESTROYED`, 0);
      } else log(state, ev, `The charges on depot ${d.id} were never finished.`, 'warn');
      d.planter = null;
    }
  } else if (o.type === 'zone') {
    for (const z of o.zones) {
      const inZ = [0, 1].map((s) => state.units.some((u) => u.side === s && isOperational(u) && !u.exited && distance(u, z) <= 1));
      z.owner = inZ[0] && !inZ[1] ? 0 : inZ[1] && !inZ[0] ? 1 : inZ[0] ? -1 : null;
      if (z.owner === 0 || z.owner === 1) o.score[z.owner]++;
    }
    log(state, ev, `Zone score: you ${o.score[0]}, enemy ${o.score[1]} (first to ${o.target}).`, 'sys');
    ev.push({ t: 'obj', kind: 'score' });
  }
}

// ---------------------------------------------------------------- victory
// returns { winner, reason } or null; alive = [side0 count, side1 count]
export function objectiveResult(state, alive, endOfTurn) {
  const o = state.objective;
  const T = state.turn, max = o.maxTurns;
  const timeUp = endOfTurn && max && T >= max;
  switch (o.type) {
    case 'rescue': {
      const v = state.units[o.vip];
      if (v?.exited) return { winner: 0, reason: 'Rescue complete' };
      if (!v || v.destroyed) return { winner: 1, reason: `${v ? v.name : 'The stranded mech'} was destroyed` };
      if (alive[1] === 0 && o.linked) return { winner: 0, reason: 'Area secured, rescue complete' };
      if (timeUp) return { winner: 1, reason: 'The extraction window closed' };
      return null;
    }
    case 'headhunter': {
      const t = state.units[o.target];
      if (t && t.destroyed) return { winner: 0, reason: `${t.pilot.name} is down. The rest retreat` };
      if (timeUp) return { winner: 1, reason: 'The commander got away' };
      return null;
    }
    case 'recon':
      if (o.secured) { // every beacon scanned and the player chose to fight on: the win is already theirs
        if (alive[1] === 0) return { winner: 0, reason: 'Beacons scanned and every hostile destroyed' };
        if (alive[0] === 0) return { winner: 0, reason: 'Beacons scanned, but the lance was lost fighting on' };
        if (timeUp) return { winner: 0, reason: 'All beacons scanned' };
        return null;
      }
      if (o.beacons.every((b) => b.scanned)) return { winner: 0, reason: 'All beacons scanned' };
      if (timeUp) return { winner: 1, reason: 'Ran out of time to scan' };
      return null;
    case 'raid':
      if (o.depots.every((d) => d.blown)) return { winner: 0, reason: 'Every depot destroyed' };
      if (alive[1] === 0) return { winner: 0, reason: 'Defenders destroyed, demolition crews move in' };
      if (timeUp) return { winner: 1, reason: 'Ran out of time' };
      return null;
    case 'zone':
      if (o.score[0] >= o.target || o.score[1] >= o.target || timeUp) {
        if (o.score[0] === o.score[1]) return null; // sudden death until someone leads
        return o.score[0] > o.score[1] ? { winner: 0, reason: `Zones held ${o.score[0]} to ${o.score[1]}` } : { winner: 1, reason: `The enemy held the zones ${o.score[1]} to ${o.score[0]}` };
      }
      return null;
    case 'salvage': {
      const c = [0, 1].map((s) => o.wrecks.filter((w) => w.claimed === s).length);
      if (alive[1] === 0) { for (const w of o.wrecks) if (w.claimed === null) w.claimed = 0; return { winner: 0, reason: 'Hostiles destroyed: all salvage is yours' }; }
      if (o.wrecks.every((w) => w.claimed !== null) || timeUp) return c[0] >= c[1] ? { winner: 0, reason: `Claimed ${c[0]} of ${o.wrecks.length} wrecks` } : { winner: 1, reason: `The enemy claimed more salvage (${c[1]} to ${c[0]})` };
      return null;
    }
    default: return null;
  }
}

// ---------------------------------------------------------------- HUD text
// { short, lines } from the given side's point of view
export function objectiveStatus(state, side = 0) {
  const o = state.objective;
  const T = OBJ_TYPES[o.duel ? 'duel' : o.type] || OBJ_TYPES.destroy;
  const turns = o.type === 'survive' ? ` · ${Math.max(0, o.turns - state.turn + 1)} rounds left` : o.maxTurns ? ` · R${state.turn}/${o.maxTurns}` : '';
  const lines = [T.blurb];
  let short = T.label;
  const foe = 1 - side;
  switch (o.type) {
    case 'destroy': short = `${T.icon} Destroy ${state.units.filter((u) => u.side === foe && canAct(u)).length} left`; break;
    case 'sim': { const n = state.units.filter((u) => u.side === foe && canAct(u)).length; short = `${T.icon} Simulator${state.units.some((u) => u.side === foe) ? ` · ${n} ${o.dummies ? 'target' : 'hostile'}${n === 1 ? '' : 's'} left` : ' · free practice'}`; break; }
    case 'survive': short = `${T.icon} Hold out${turns}`; break;
    case 'breakthrough': short = `${T.icon} Exit north ${state.sides[0].exited}/${o.needed}`; lines.push(`Move ${o.needed} mech${o.needed > 1 ? 's' : ''} onto the top (north) row to leave the map.`); break;
    case 'rescue': {
      const v = state.units[o.vip];
      short = o.linked ? `${T.icon} Get ${v.name} out south` : `${T.icon} Reach ${v.name}`;
      lines.push(o.linked ? `${v.name} is running again: move it onto the bottom (south) row.` : `${v.name} is stranded mid-map (amber SOS ring). End a move next to it with another mech to restart it.`, `If ${v.name} is destroyed, the mission fails.`);
      break;
    }
    case 'headhunter': { const t = state.units[o.target]; short = `${T.icon} Kill ${t ? t.name : 'target'}`; if (t) lines.push(`Target: ${t.pilot.name} in the ${t.name} (red skull ring).`); break; }
    case 'recon': short = o.secured ? `${T.icon} Scanned ✓ · ${state.units.filter((u) => u.side === foe && canAct(u)).length} hostiles left` : `${T.icon} Beacons ${o.beacons.filter((b) => b.scanned).length}/${o.beacons.length}`; if (o.secured) lines.push('Every beacon is scanned and the contract is won. Destroy the rest for more salvage, or pull out from the ☰ menu.'); lines.push(`Unscanned: ${o.beacons.filter((b) => !b.scanned).map((b) => b.id).join(', ') || 'none'}.`); break;
    case 'raid': short = `${T.icon} Depots ${o.depots.filter((d) => d.blown).length}/${o.depots.length}`; lines.push('The charges go off at the end of the round, as long as the mech is still next to the depot and running.'); break;
    case 'zone': short = `${T.icon} Zones ${o.score[side]}–${o.score[foe]} (to ${o.target})`; lines.push('Cyan zones are yours, red are the enemy\'s. A zone with both sides in it scores for nobody.'); break;
    case 'salvage': short = `${T.icon} Wrecks ${o.wrecks.filter((w) => w.claimed === side).length}–${o.wrecks.filter((w) => w.claimed === foe).length} of ${o.wrecks.length}`; break;
    default: break;
  }
  if (o.maxTurns && o.type !== 'survive') lines.push(`Round ${state.turn} of ${o.maxTurns}.`);
  return { short, lines, title: T.label };
}

// ---------------------------------------------------------------- AI goals
// A point this unit should head for, with a weight (score per hex of distance), or null
export function aiGoal(state, u) {
  const o = state.objective;
  const { w, h } = state.map;
  const near = (list) => list.reduce((a, b) => (!a || distance(u, b) < distance(u, a) ? b : a), null);
  switch (o.type) {
    case 'breakthrough': if (u.side === 0) return { ...offsetToAxial(axialToOffset(u.q, u.r).col, 0), w: 1.2 }; return null;
    case 'rescue': {
      const v = state.units[o.vip];
      if (u.side === 1) return { q: v.q, r: v.r, w: 0.5 };
      if (u.id === v.id) return { ...offsetToAxial(axialToOffset(v.q, v.r).col, h - 1), w: 2 };
      return o.linked ? { q: v.q, r: v.r, w: 0.3 } : { q: v.q, r: v.r, w: 1.5 };
    }
    case 'recon': { if (u.side !== 0) return null; const b = near(o.beacons.filter((x) => !x.scanned)); return b && { q: b.q, r: b.r, w: 1.2, reach: o.radius }; }
    case 'raid': {
      const d = near(o.depots.filter((x) => !x.blown));
      if (!d) return null;
      return u.side === 0 ? { q: d.q, r: d.r, w: 1.1, reach: 1 } : { q: d.q, r: d.r, w: 0.35, reach: 2 };
    }
    case 'zone': { const z = near(o.zones.filter((x) => x.owner !== u.side)) || near(o.zones); return z && { q: z.q, r: z.r, w: 0.8, reach: 1 }; }
    case 'salvage': { const x = near(o.wrecks.filter((x) => x.claimed === null)); return x && { q: x.q, r: x.r, w: 0.9, reach: 1 }; }
    default: void w; return null;
  }
}
// multiplier on how much the AI wants to shoot target e
export function aiTargetWeight(state, u, e) {
  const o = state.objective;
  if (o.type === 'rescue' && e.id === o.vip) return u.side === 1 ? 1.6 : 1;
  if (o.type === 'headhunter' && e.id === o.target) return 1.5;
  return 1;
}
// the headhunter target hangs back
export function aiCaution(state, u) {
  const o = state.objective;
  return o.type === 'headhunter' && u.id === o.target ? 1.8 : 1;
}
