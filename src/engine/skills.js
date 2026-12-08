// Pilot skill trees: XP from fighting buys levels, each level is one point, and
// points go into three branches. Stat nodes lower Gunnery/Piloting from the raw
// G5/P6 every pilot starts at; perks change specific rules.
export const XP_LEVELS = [0, 200, 450, 750, 1100, 1500, 1950, 2450, 3000, 3600, 4250];
export const MAX_LEVEL = XP_LEVELS.length - 1;
export const RAW = { gunnery: 5, piloting: 6 };
export const BRANCHES = {
  g: { name: 'Gunnery', color: '#ff6b84', blurb: 'Hit more often.' },
  p: { name: 'Piloting', color: '#2ef6ff', blurb: 'Move, jump, brawl and stay standing.' },
  c: { name: 'Command', color: '#ffd23e', blurb: 'Heat, toughness and the lance.' },
};
// tier 2 needs 1 point in the branch, tier 3 needs 2, tier 4 needs 4. `group`: pick one of
export const TIER_NEED = { 1: 0, 2: 1, 3: 2, 4: 4 };
export const SKILLS = {
  g1: { b: 'g', tier: 1, name: 'Steady Aim', icon: 'crosshair', desc: 'Gunnery −1: every shot hits more often.', stat: 'gunnery' },
  g2a: { b: 'g', tier: 2, row: 0, group: 'g2', name: 'Marksman', icon: 'on-target', desc: '−1 to hit at long range.' },
  g2b: { b: 'g', tier: 2, row: 0, group: 'g2', name: 'Point Blank', icon: 'crosshair', desc: '−1 to hit at short range.' },
  gse: { b: 'g', tier: 2, row: 1, group: 'gs', name: 'Energy Specialist', icon: 'laser-burst', desc: '−1 to hit with lasers, ion cannons and flamers.', cls: 'energy' },
  gsm: { b: 'g', tier: 2, row: 1, group: 'gs', name: 'Missile Specialist', icon: 'missile-swarm', desc: '−1 to hit with rockets and seekers.', cls: 'missile' },
  gsb: { b: 'g', tier: 2, row: 1, group: 'gs', name: 'Cannon Specialist', icon: 'cannon-shot', desc: '−1 to hit with autocannons, rail guns and machine guns.', cls: 'ballistic' },
  g3: { b: 'g', tier: 3, name: 'Dead Eye', icon: 'crosshair', desc: 'Gunnery −1 again.', stat: 'gunnery' },
  g4: { b: 'g', tier: 4, name: 'Focus Fire', icon: 'targeting', desc: '−1 to hit a target a lancemate has already fired at this round.' },
  p1: { b: 'p', tier: 1, name: 'Steady Feet', icon: 'evasion', desc: 'Piloting −1: fewer falls after big hits, kicks and landings.', stat: 'piloting' },
  p2a: { b: 'p', tier: 2, row: 0, group: 'p2', name: 'Jump Jock', icon: 'rocket-thruster', desc: 'Jumping costs +2 to hit instead of +3.' },
  p2b: { b: 'p', tier: 2, row: 0, group: 'p2', name: 'Evasive', icon: 'evasion', desc: '+1 to hit this mech after it runs.' },
  p2c: { b: 'p', tier: 2, row: 1, name: 'Brawler', icon: 'shield-bash', desc: '+2 damage on punches and kicks.' },
  p3: { b: 'p', tier: 3, name: 'Ace', icon: 'evasion', desc: 'Piloting −1 again.', stat: 'piloting' },
  p4: { b: 'p', tier: 4, name: 'Iron Balance', icon: 'meditation', desc: 'Never fails a piloting roll: no falls, always stands up. A destroyed gyro still brings it down.' },
  c1: { b: 'c', tier: 1, name: 'Iron Will', icon: 'meditation', desc: 'The first wound never knocks this pilot out.' },
  c2a: { b: 'c', tier: 2, row: 0, group: 'c2', name: 'Cool Head', icon: 'tension-snowflake', desc: '−2 on shutdown and ammo-explosion checks when running hot.' },
  c2b: { b: 'c', tier: 2, row: 0, group: 'c2', name: 'Heat Discipline', icon: 'heat-haze', desc: 'Their mech sheds 1 extra heat every round.' },
  c2c: { b: 'c', tier: 2, row: 1, name: 'Mech Bond', icon: 'energy-shield', desc: '−1 on piloting rolls in a mech model they have fought 3+ missions in.' },
  c3: { b: 'c', tier: 3, name: 'Quartermaster', icon: 'ammo-box', desc: 'Repairs on the mech they fought in cost 15% less.' },
  c4: { b: 'c', tier: 4, name: 'Tactician', icon: 'targeting', desc: '+1 to your lance\'s initiative roll (only the best counts).' },
};
export const levelOf = (xp) => { let l = 0; while (l < MAX_LEVEL && xp >= XP_LEVELS[l + 1]) l++; return l; };
export const pointsFree = (p) => levelOf(p.xp || 0) - (p.skills || []).length;
export const has = (pilot, id) => !!pilot?.skills?.includes(id);
export const spentIn = (p, b) => (p.skills || []).filter((id) => SKILLS[id]?.b === b).length;

// why this pilot can't learn a node right now (null if they can)
export function learnBlock(p, id) {
  const s = SKILLS[id];
  if (!s) return 'Unknown skill';
  if (has(p, id)) return 'Already learned';
  if (s.group && (p.skills || []).some((x) => SKILLS[x]?.group === s.group)) return `Pick one: you already chose ${SKILLS[(p.skills || []).find((x) => SKILLS[x]?.group === s.group)].name}`;
  const need = TIER_NEED[s.tier];
  if (spentIn(p, s.b) < need) return `Needs ${need} point${need > 1 ? 's' : ''} in ${BRANCHES[s.b].name} first (has ${spentIn(p, s.b)})`;
  if (pointsFree(p) <= 0) return `No skill points: next level at ${(XP_LEVELS[levelOf(p.xp || 0) + 1] ?? '—').toLocaleString()} XP`;
  return null;
}
// Gunnery/Piloting from the raw values (or a migrated base) minus stat nodes
export function derive(p) {
  const st = (k) => (p.skills || []).filter((id) => SKILLS[id]?.stat === k).length;
  return { gunnery: Math.max(1, (p.baseG ?? RAW.gunnery) - st('gunnery')), piloting: Math.max(1, (p.baseP ?? RAW.piloting) - st('piloting')) };
}
export function applySkills(p) { Object.assign(p, derive(p)); return p; }
export const perkCount = (p) => (p.skills || []).filter((id) => !SKILLS[id]?.stat).length;
// cost for a recruit carrying this much XP
export const recruitCost = (xp) => { const l = levelOf(xp); return Math.round((25000 + xp * 60 + l * l * 1000) / 1000) * 1000; };
export const respecCost = (p) => 10000 * Math.max(1, levelOf(p.xp || 0));

// Archetypes for recruits: a label and the order they spend points in
export const ARCHETYPES = [
  { name: 'Sniper', order: ['g1', 'g2a', 'g3', 'gse', 'c1', 'c2b', 'g4', 'p1'] },
  { name: 'Brawler', order: ['p1', 'p2c', 'g1', 'g2b', 'c1', 'p3', 'gsb', 'p4'] },
  { name: 'Jump specialist', order: ['p1', 'p2a', 'g1', 'g2b', 'p3', 'p2c', 'p4', 'c1'] },
  { name: 'Gunslinger', order: ['g1', 'gsb', 'g2b', 'g3', 'p1', 'g4', 'c1', 'p3'] },
  { name: 'Missile jockey', order: ['g1', 'gsm', 'g2a', 'c2b', 'g3', 'p1', 'g4', 'c1'] },
  { name: 'Steady hand', order: ['p1', 'c1', 'c2c', 'p3', 'p2b', 'g1', 'p4', 'c3'] },
  { name: 'Cool operator', order: ['c1', 'c2a', 'g1', 'c3', 'gse', 'p1', 'c4', 'g3'] },
  { name: 'Field commander', order: ['c1', 'c2b', 'g1', 'c3', 'c2c', 'c4', 'p1', 'g2a'] },
  { name: 'Skirmisher', order: ['p1', 'p2b', 'g1', 'g2b', 'gse', 'p3', 'c1', 'g3'] },
];
// spend `points` following an archetype's order, skipping anything not yet allowed
export function autoSpend(p, order, points) {
  p.skills = p.skills || [];
  let guard = 0;
  while (points > 0 && guard++ < 40) {
    const id = order.find((x) => !has(p, x) && !blockIgnoringPoints(p, x)) || Object.keys(SKILLS).find((x) => !blockIgnoringPoints(p, x));
    if (!id) break;
    p.skills.push(id); points--;
  }
  return applySkills(p);
}
function blockIgnoringPoints(p, id) {
  const s = SKILLS[id];
  if (has(p, id)) return true;
  if (s.group && (p.skills || []).some((x) => SKILLS[x]?.group === s.group)) return true;
  return spentIn(p, s.b) < TIER_NEED[s.tier];
}
