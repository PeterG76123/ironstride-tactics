// Plays careers headlessly (AI on both sides) to sanity-check the economy.
// usage: node tools/career-sim.mjs [careers=4]
const store = {};
globalThis.localStorage = { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
const K = await import('../src/career.js');
const { createBattle, act } = await import('../src/engine/game.js');
const { aiDecide } = await import('../src/engine/ai.js');
const { generateMap } = await import('../src/engine/mapgen.js');
const { MECHS, MECH_ORDER } = await import('../src/data/mechs.js');
const { settings } = await import('../src/settings.js');

const N = +(process.argv[2] || 4);
for (let run = 0; run < N; run++) {
  settings.freeUnlocked = false;
  K.deleteCareer();
  K.newCareer({ callsign: 'Sim', faction: run % 2 ? 'argent' : 'cinder', starter: K.STARTERS[run % 3] });
  let c = K.loadCareer();
  let n = 0, unlockedAt = null;
  const history = [];
  while (n < 40) {
    c = K.loadCareer();
    // repair everything we can afford, keep a buffer
    for (const m of c.mechs) if (K.repairCost(m) && K.repairCost(m) <= c.credits) K.repair(c, m.uid);
    c = K.loadCareer();
    if (c.pilots.length < Math.min(4, c.mechs.length) && c.recruits?.length) { const r = c.recruits.slice().sort((a, b) => a.cost - b.cost)[0]; if (c.credits > r.cost + 30000) K.hire(c, r.id); }
    c = K.loadCareer();
    const cheapest = MECH_ORDER.filter((id) => K.price(id) + 40000 <= c.credits).sort((a, b) => K.price(b) - K.price(a))[0];
    if (cheapest && c.mechs.length < 4) K.buy(c, cheapest);
    c = K.loadCareer();
    const story = K.storyContract(c);
    const ready = c.mechs.filter((m) => !m.wrecked).sort((a, b) => MECHS[b.chassis].tons - MECHS[a.chassis].tons).slice(0, Math.min(4, c.pilots.length)).map((m) => m.uid);
    const myTons = ready.reduce((s, uid) => s + MECHS[c.mechs.find((m) => m.uid === uid).chassis].tons, 0);
    const tons = (k) => k.enemies.reduce((s, id) => s + MECHS[id].tons, 0);
    const k = story && !story.locked && myTons >= tons(story) * 0.9 ? story
      : c.contracts.find((x) => x.tier === (ready.length >= 2 ? 'normal' : 'easy')) || c.contracts[0];
    if (!ready.length) { history.push('no mech'); break; }
    const cfg = K.contractConfig(c, k, ready, generateMap);
    cfg.sides[0].ai = true; cfg.sides[0].difficulty = 'veteran';
    const { state } = createBattle(cfg);
    let steps = 0;
    while (state.phase !== 'over' && steps++ < 4000) { const a = aiDecide(state); if (!a || !act(state, a).ok) break; }
    c = K.loadCareer();
    const d = K.settle(c, state);
    c = K.loadCareer();
    if (d.salvage.length) { const best = d.salvage.sort((a, b) => MECHS[a].tons - MECHS[b].tons)[0]; K.claimSalvage(c, best, K.salvageKeepCost(best) + 40000 < c.credits); c = K.loadCareer(); }
    n++;
    history.push(`${d.won ? 'W' : 'L'}${k.kind === 'story' ? '*' : ''} ${Math.round(d.pay / 1000)}k→${Math.round(c.credits / 1000)}k m${K.ownedCount(c)}`);
    if (!unlockedAt && settings.freeUnlocked) unlockedAt = n;
    if (unlockedAt && n >= unlockedAt + 4) break;
  }
  console.log(`career ${run}: starter ${K.STARTERS[run % 3]}, unlocked after ${unlockedAt ?? '—'} contracts, record ${c.won}W/${c.lost}L, story ${c.story}`);
  console.log('  ' + history.join(' | '));
}
