// Why do mechs close to an enemy end up with no shot? Tallies reasons at the start of each weapons phase.
import { createBattle, act } from '../src/engine/game.js';
import { aiDecide } from '../src/engine/ai.js';
import { generateMap } from '../src/engine/mapgen.js';
import { MECH_ORDER } from '../src/data/mechs.js';
import { BIOME_ORDER } from '../src/data/terrain.js';
import { fireSummary } from '../src/engine/targeting.js';
import { distance } from '../src/engine/hex.js';
const N = +(process.argv[2] || 30);
const tally = {}; let close = 0, closeNo = 0;
for (let b = 0; b < N; b++) {
  const seed = 1 + b * 7919;
  const rnd = (i) => MECH_ORDER[(seed * (i + 3)) % MECH_ORDER.length];
  const map = generateMap({ size: ['small', 'medium', 'large'][b % 3], biome: BIOME_ORDER[b % BIOME_ORDER.length], seed });
  const mk = (off) => [0, 1].map((i) => ({ chassis: rnd(i + off), pilot: { name: 'P' + i, gunnery: 4, piloting: 5 } }));
  const { state } = createBattle({ seed, map, objective: { type: 'destroy', maxTurns: 30 }, sides: [{ name: 'A', ai: true, difficulty: 'veteran', units: mk(0) }, { name: 'B', ai: true, difficulty: 'veteran', units: mk(5) }] });
  let steps = 0;
  while (state.phase !== 'over' && steps++ < 5000) {
    const before = state.phase;
    const res = act(state, aiDecide(state));
    if (!res.ok) break;
    if (before !== 'weapons' && state.phase === 'weapons') {
      for (const u of state.units) {
        if (u.destroyed || u.exited) continue;
        const en = state.units.filter((e) => e.side !== u.side && !e.destroyed && !e.exited);
        if (!en.length) continue;
        const d = Math.min(...en.map((e) => distance(u, e)));
        if (d > 4) continue;
        close++;
        const f = fireSummary(state, u, en);
        if (f.ok) continue;
        closeNo++;
        const why = f.text.replace(/\(nearest, [^:]+: /, '(').replace(/\d+/g, 'N');
        tally[why] = (tally[why] || 0) + 1;
      }
    }
  }
}
console.log({ closeUnitTurns: close, noShot: closeNo, pct: (100 * closeNo / close).toFixed(1) + '%' });
console.log(Object.entries(tally).sort((a, b) => b[1] - a[1]).slice(0, 15));
