// Headless AI-vs-AI battles to validate the rules engine.
// usage: node tools/sim.mjs [battles=20] [seed=1]
import { createBattle, act, prompt } from '../src/engine/game.js';
import { aiDecide } from '../src/engine/ai.js';
import { generateMap } from '../src/engine/mapgen.js';
import { MECH_ORDER } from '../src/data/mechs.js';
import { BIOME_ORDER } from '../src/data/terrain.js';

const N = +(process.argv[2] || 20), seed0 = +(process.argv[3] || 1);
let wins = [0, 0, 0], turnsTotal = 0, slowest = 0, errors = 0;
const evCounts = {};
for (let b = 0; b < N; b++) {
  const seed = seed0 + b * 7919;
  const rnd = (i) => MECH_ORDER[(seed * (i + 3)) % MECH_ORDER.length];
  const map = generateMap({ size: ['small', 'medium', 'large'][b % 3], biome: BIOME_ORDER[b % BIOME_ORDER.length], seed });
  const mk = (off) => [0, 1, 2, 3].map((i) => ({ chassis: rnd(i + off), pilot: { name: 'P' + i, gunnery: 4, piloting: 5 } }));
  const { state } = createBattle({
    seed, map, objective: { type: 'destroy', maxTurns: 30 },
    sides: [{ name: 'Blue', ai: true, difficulty: ['recruit', 'veteran', 'elite'][b % 3], units: mk(0) }, { name: 'Red', ai: true, difficulty: 'veteran', units: mk(5) }],
  });
  let steps = 0;
  while (state.phase !== 'over' && steps < 5000) {
    const t0 = performance.now();
    const a = aiDecide(state);
    const dt = performance.now() - t0;
    slowest = Math.max(slowest, dt);
    if (!a) { console.log('no action', prompt(state)); errors++; break; }
    const res = act(state, a);
    if (!res.ok) { console.log('ERR', res.error, JSON.stringify(a), state.phase); errors++; break; }
    for (const e of res.events) evCounts[e.t] = (evCounts[e.t] || 0) + 1;
    steps++;
  }
  // sanity: JSON round trip
  JSON.parse(JSON.stringify(state));
  wins[state.winner === -1 ? 2 : state.winner ?? 2]++;
  turnsTotal += state.turn;
  console.log(`#${b} ${map.biome.padEnd(9)} ${map.w}x${map.h} turns ${String(state.turn).padStart(2)} winner ${state.winner} (${state.overReason}) steps ${steps}`);
}
console.log({ wins, avgTurns: (turnsTotal / N).toFixed(1), slowestDecisionMs: slowest.toFixed(0), errors });
console.log(evCounts);
