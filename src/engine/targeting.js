// Explains who can shoot whom in the weapon phase, and why not.
import { WEAPONS } from '../data/weapons.js';
import { distance } from './hex.js';
import { weaponPreview, getHex } from './rules.js';
import { isOperational, weaponUsable, isLocDestroyed } from './unit.js';
import { TERRAIN } from '../data/terrain.js';

// For attacker u and enemy e: { ok, count, twist, dist, reason }
export function shotReport(state, u, e) {
  const dist = distance(u, e);
  let best = null;
  const pv = weaponPreview(state, u, e, 0);
  for (const tw of [0, -1, 1]) {
    const p = tw === 0 ? pv : weaponPreview(state, u, e, tw);
    const n = p.results.filter((r) => r.ok).length;
    if (n && (!best || n > best.count)) best = { ok: true, count: n, twist: tw, dist, reason: '', short: `${n} weapon${n > 1 ? 's' : ''}` };
  }
  if (best) return best;
  // No shot: find the most useful explanation
  const usable = u.weapons.map((w, i) => ({ w, i, d: WEAPONS[w.id] })).filter((x) => !x.d.passive && weaponUsable(u, x.i));
  if (!usable.length) {
    const anyAlive = u.weapons.some((w) => !WEAPONS[w.id].passive && !w.hit && !isLocDestroyed(u, w.loc));
    return anyAlive ? no(dist, 'no ammo', 'out of ammo for every working weapon') : no(dist, 'no weapons', 'all weapons destroyed');
  }
  if (u.sensorHits >= 2) return no(dist, 'sensors out', 'sensors destroyed: cannot target');
  if (!pv.los.ok) {
    if (pv.los.blockedAt) {
      const hx = getHex(state.map, pv.los.blockedAt.q, pv.los.blockedAt.r);
      return no(dist, 'no line of sight', `${hx && hx.e ? 'a hill' : 'terrain'} blocks the line of sight`);
    }
    return no(dist, 'no line of sight', 'thick woods block the line of sight');
  }
  const maxRange = Math.max(...usable.map((x) => x.d.l));
  if (dist > maxRange) return no(dist, 'out of range', `out of range: ${dist} hexes away, your longest weapon reaches ${maxRange}`);
  const inRange = usable.filter((x) => dist <= x.d.l);
  const arcBlocked = pv.results.filter((r) => r.reason === 'Out of arc').length;
  if (arcBlocked >= inRange.length) return no(dist, 'out of arc', 'outside your firing arc (beside or behind you), so face it when you move');
  if (u.prone) return no(dist, 'prone', 'you are knocked down');
  return no(dist, 'impossible', 'too many penalties: the shot cannot hit');
}

function no(dist, short, reason) { return { ok: false, count: 0, dist, short, reason }; }

// Summary for one of the player's mechs: { ok, targets, text, reports }
export function fireSummary(state, u, enemies) {
  if (u.destroyed) return { ok: false, targets: 0, text: 'destroyed', short: 'destroyed', reports: [] };
  if (u.shutdown) return { ok: false, targets: 0, text: 'shut down from heat: cannot fire this round', short: 'shut down', reports: [] };
  if (!u.pilot.conscious) return { ok: false, targets: 0, text: 'pilot unconscious: cannot fire this round', short: 'pilot out', reports: [] };
  if (!isOperational(u)) return { ok: false, targets: 0, text: 'cannot act', short: "can't act", reports: [] };
  const reports = enemies.map((e) => ({ e, ...shotReport(state, u, e) }));
  const ok = reports.filter((r) => r.ok);
  if (ok.length) return { ok: true, targets: ok.length, text: `${ok.length} target${ok.length > 1 ? 's' : ''} in sight`, reports };
  // nearest enemy's reason is usually the most relevant
  const near = reports.slice().sort((a, b) => a.dist - b.dist)[0];
  const SHORT = { 'out of arc': 'enemy not in front', 'no line of sight': 'view blocked', 'out of range': 'out of range', 'no ammo': 'out of ammo', 'no weapons': 'weapons destroyed', 'sensors out': 'sensors out', prone: 'knocked down', impossible: 'shot impossible' };
  return { ok: false, targets: 0, text: near ? `no shot (nearest, ${near.e.name}: ${near.reason})` : 'no enemies', short: near ? SHORT[near.short] || near.short : 'no enemies', reports };
}
export { TERRAIN };
