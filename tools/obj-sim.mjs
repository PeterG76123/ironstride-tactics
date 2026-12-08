// Headless AI-vs-AI runs of every objective type: win rates, reasons, errors.
// usage: node tools/obj-sim.mjs [battlesPerType=12] [type]
import { createBattle, act, prompt } from '../src/engine/game.js';
import { aiDecide } from '../src/engine/ai.js';
import { generateMap } from '../src/engine/mapgen.js';
import { MECH_ORDER } from '../src/data/mechs.js';
import { BIOME_ORDER } from '../src/data/terrain.js';

const N = +(process.argv[2] || 12);
const only = process.argv[3];
const OBJ = {
  rescue: { type: 'rescue', maxTurns: 18 },
  headhunter: { type: 'headhunter', maxTurns: 20 },
  recon: { type: 'recon', maxTurns: 14 },
  raid: { type: 'raid', maxTurns: 16 },
  zone: { type: 'zone', maxTurns: 15, target: 10 },
  salvage: { type: 'salvage', maxTurns: 14 },
  breakthrough: { type: 'breakthrough', needed: 2, maxTurns: 16 },
};
let errors = 0;
for (const [name, base] of Object.entries(OBJ)) {
  if (only && name !== only) continue;
  const wins = [0, 0, 0], reasons = {};
  let turns = 0;
  for (let b = 0; b < N; b++) {
    const seed = 1000 + b * 7919 + name.length * 31;
    const pick = (i) => MECH_ORDER[(seed * (i + 3) + i * 5) % MECH_ORDER.length];
    const map = generateMap({ size: ['small', 'medium', 'large'][b % 3], biome: BIOME_ORDER[b % BIOME_ORDER.length], seed });
    const lance = [0, 1, 2, 3].map((i) => ({ chassis: pick(i), pilot: { name: 'P' + i, gunnery: 4, piloting: 5 } }));
    const foes = [0, 1, 2, 3].slice(0, name === 'rescue' ? 3 : 4).map((i) => ({ chassis: pick(i), pilot: { name: 'E' + i, gunnery: 4, piloting: 5 } })); // mirror match (rescue: one fewer, the stranded mech can't fight)
    const { state } = createBattle({ seed, map, objective: JSON.parse(JSON.stringify(base)), sides: [{ name: 'Blue', ai: true, difficulty: 'veteran', units: lance }, { name: 'Red', ai: true, difficulty: 'veteran', units: foes }] });
    let steps = 0;
    while (state.phase !== 'over' && steps < 6000) {
      const a = aiDecide(state);
      if (!a) { console.log(name, 'no action', JSON.stringify(prompt(state))); errors++; break; }
      const res = act(state, a);
      if (!res.ok) { console.log(name, 'ERR', res.error, JSON.stringify(a), state.phase); errors++; break; }
      steps++;
    }
    if (state.phase !== 'over') { console.log(name, 'stalled at turn', state.turn); errors++; }
    JSON.parse(JSON.stringify(state));
    wins[state.winner === -1 || state.winner == null ? 2 : state.winner]++;
    reasons[state.overReason] = (reasons[state.overReason] || 0) + 1;
    turns += state.turn;
  }
  console.log(name.padEnd(12), 'blue/red/draw', wins.join('/'), 'avg turns', (turns / N).toFixed(1), JSON.stringify(reasons));
}
console.log({ errors });
