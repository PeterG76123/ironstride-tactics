// The Simulator: try a build from the Mech Lab in a practice battle. Nothing carries
// over (no damage, no ammo used, no XP, no pay). Enemies are optional: none (free
// practice), target dummies that never move or shoot, or live opponents.
import { MECHS, MECH_ORDER } from '../data/mechs.js';
import { BIOMES, BIOME_ORDER } from '../data/terrain.js';
import { DIFFICULTY } from '../engine/ai.js';
import { generateMap } from '../engine/mapgen.js';
import { pickForce } from '../career.js';
import { play } from '../audio.js';
import { esc } from './hud.js';

const SIM = { enemies: 'dummies', difficulty: 'veteran', biome: 'random', size: 'small' };
const ENEMY_OPTS = [['none', 'None'], ['dummies', 'Targets'], ['1', '1 hostile'], ['2', '2 hostiles'], ['4', 'Full lance']];

// opts: { chassis, design, name, pilot, back }
export function openSimulator(app, opts) {
  const S = SIM;
  const seg = (k, label, list, hint = '') => `<div class="opt"><span class="label">${label}</span><div class="seg" style="grid-column: span 2">${list.map(([v, l]) => `<button class="btn small ${S[k] === v ? 'on' : ''}" data-go="set" data-arg="${k}:${v}">${l}</button>`).join('')}</div></div>${hint ? `<div class="hint" style="text-align:left">${hint}</div>` : ''}`;
  const live = /^\d$/.test(S.enemies);
  const M = MECHS[opts.chassis];
  app.screens.set(`<div class="screen scroll"><div class="sheet panel">
    <div class="row between"><div><div class="label">MECH LAB · SIMULATOR</div><h2 class="neon">${esc((opts.name || M.name).toUpperCase())}</h2></div><button class="btn small" data-go="back">Back</button></div>
    <div class="hint" style="text-align:left">Test this build, unsaved changes included, in a practice battle. <b>Nothing carries over</b>: no damage, no ammo used, no XP and no pay. End the run any time from the ☰ menu.</div>
    ${seg('enemies', 'Enemies', ENEMY_OPTS, S.enemies === 'none' ? 'Free practice: move, jump and manage heat with nobody shooting back.' : S.enemies === 'dummies' ? 'Three target mechs that never move or shoot back.' : 'Live opponents of about your weight, who fight back.')}
    ${live ? seg('difficulty', 'Opponents', Object.entries(DIFFICULTY).map(([k, d]) => [k, d.name])) : ''}
    ${seg('biome', 'Terrain', [['random', 'Random'], ...BIOME_ORDER.map((b) => [b, BIOMES[b].name])])}
    ${seg('size', 'Map', [['small', 'Small'], ['medium', 'Medium']])}
    <div class="actions"><button class="btn" data-go="back">Back to the lab</button><button class="btn primary" data-go="start">▶ Start simulation</button></div>
  </div></div>`, {
    back: () => { play('uiBack'); opts.back(); },
    set: (arg) => { const [k, v] = arg.split(':'); S[k] = v; play('ui'); openSimulator(app, opts); },
    start: () => { play('confirm'); start(app, opts); },
  });
}

function start(app, opts) {
  const S = SIM;
  const seed = (Math.random() * 1e9) | 0;
  const biome = S.biome === 'random' ? BIOME_ORDER[seed % BIOME_ORDER.length] : S.biome;
  const tons = MECHS[opts.chassis].tons;
  const enemy = { name: 'Simulation', colors: { primary: 0x6b2a8c }, ai: true, difficulty: S.difficulty, units: [] };
  if (S.enemies === 'dummies') {
    enemy.passive = true; // stand still, never shoot
    enemy.name = 'Targets';
    enemy.units = pickForce(tons * 3, 3, seed, (id) => MECHS[id].tons, MECH_ORDER).map((id) => ({ chassis: id, pilot: { name: 'Target', gunnery: 5, piloting: 6 } }));
  } else if (S.enemies !== 'none') {
    const n = +S.enemies;
    enemy.units = pickForce(tons * n, n, seed, (id) => MECHS[id].tons, MECH_ORDER).map((id, i) => ({ chassis: id, pilot: { name: `Sim ${i + 1}`, gunnery: DIFFICULTY[S.difficulty].gunnery, piloting: DIFFICULTY[S.difficulty].piloting } }));
  }
  const cfg = {
    seed, map: generateMap({ size: S.size, biome, seed }),
    objective: { type: 'sim', dummies: S.enemies === 'dummies' },
    meta: { mode: 'sim' },
    sides: [
      { name: 'Simulator', colors: { primary: 0x283a6c }, units: [{ chassis: opts.chassis, design: opts.design, name: opts.name, pilot: opts.pilot }] },
      enemy,
    ],
  };
  const done = (state) => app.screens.results(state, opts.back, ['Simulation complete. Nothing carried over: no damage, no ammo used, no XP.']);
  app.startBattle(cfg, done);
}
