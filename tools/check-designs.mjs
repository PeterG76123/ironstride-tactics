// Prints tonnage/armor/slot usage for every design.
import { MECHS, MECH_ORDER } from '../src/data/mechs.js';
import { designStats, buildUnit, SLOT_COUNT, LOCS } from '../src/engine/unit.js';
for (const id of MECH_ORDER) {
  const s = designStats(id);
  const u = buildUnit(id);
  const over = LOCS.filter((l) => u.slots[l].length > SLOT_COUNT[l]);
  const lost = u.ammo.filter((a) => !a.loc).length;
  console.log(`${MECHS[id].name.padEnd(11)} ${String(MECHS[id].tons).padStart(3)}t used ${s.used.toFixed(1).padStart(5)} armor ${String(s.armor).padStart(3)}/${s.maxArmor} (${Math.round(s.armor / s.maxArmor * 100)}%) spare ${s.spare.toFixed(1)}${over.length ? ' SLOT OVERFLOW ' + over : ''}${lost ? ' AMMO UNPLACED' : ''}${s.used > MECHS[id].tons ? ' OVERWEIGHT' : ''}`);
}
