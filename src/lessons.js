// Tutorial academy: short lessons, each teaching one feature in a tiny scripted battle.
// A lesson is a list of steps. Each step explains something, points at it on screen,
// waits for the player to do it, then (optionally) judges what they did: a good result
// is explained, a poor one is explained and can be retried from the same moment.
import { offsetToAxial } from './engine/hex.js';
import { arcOf } from './engine/rules.js';
import { heatEffects, walkMP } from './engine/unit.js';
import { TERRAIN } from './data/terrain.js';

const BLUE = { primary: 0x283a6c, secondary: 0x1a1d26, accent: 0x2ef6ff };
const RED = { primary: 0x8c2e1c, secondary: 0x2b2522, accent: 0xff3b5c };

// Flat practice ground with hand-placed terrain: { 'col,row': { t, e } }
function flatMap(w, h, terrain = {}) {
  const hexes = [];
  for (let row = 0; row < h; row++) for (let col = 0; col < w; col++) hexes.push({ e: 0, t: 'clear', ...(terrain[`${col},${row}`] || {}) });
  return { w, h, biome: 'temperate', seed: 1, hexes };
}
const at = (col, row, extra = {}) => ({ ...offsetToAxial(col, row), ...extra });

function scenario({ id, seed, map, mine, foe, place }) {
  return {
    seed, map, place, objective: { type: 'destroy', maxTurns: 30 }, meta: { mode: 'lesson', lesson: id },
    sides: [
      { name: 'You', colors: BLUE, units: [{ chassis: mine, pilot: { name: 'Cadet', gunnery: 3, piloting: 4 } }] },
      { name: 'Target drone', ai: true, passive: true, colors: RED, units: [{ chassis: foe, pilot: { name: 'Drone', gunnery: 6, piloting: 6 } }] },
    ],
  };
}

// ---------------------------------------------------------------- step helpers
const prompt = (phase) => (ctx) => ctx.trigger === 'prompt' && ctx.p && ctx.p.side === 0 && ctx.p.phase === phase;
const acted = (type) => (ctx) => ctx.trigger === 'action' && ctx.action.type === type;
const has = (sel) => !!document.querySelector(sel);
const visible = (sel) => { const el = document.querySelector(sel); if (!el) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
// Point at the first control in the list that is on screen
const firstOf = (...sels) => () => { for (const s of sels) if (visible(s)) return { sel: s }; return null; };

// Walk/run steps: point at the mode button, then the destination, then MOVE
function moveFlow(mode, hex) {
  return (co) => {
    const ui = co.battle.ui;
    if (!ui || ui.phase !== 'movement') return null;
    if (ui.mode !== mode) return { sel: `[data-act="mode"][data-arg="${mode}"]` };
    const g = hex(co);
    if (!ui.dest || ui.dest.q !== g.q || ui.dest.r !== g.r) return { hex: g };
    return { sel: '[data-act="confirm"]' };
  };
}

export const LESSONS = [
  // ------------------------------------------------------------ 1
  {
    id: 'basics', title: 'Reading the battlefield',
    blurb: 'Where everything is: your mech, the camera, the roster, the record card and the heat bar, and how to look up any mech.',
    learn: ['Move the camera', 'Read your record card', 'Open a mech\'s full details', 'Inspect the enemy'],
    config: () => scenario({ id: 'basics', seed: 11, mine: 'halberd', foe: 'skitter', map: flatMap(7, 9, { '1,3': { t: 'lwoods' }, '5,4': { t: 'lwoods' }, '2,6': { t: 'rough' } }), place: [at(3, 7, { facing: 0 }), at(3, 2, { facing: 3 })] }),
    steps: [
      { when: prompt('movement'), title: 'This is your mech', point: (co) => ({ unit: co.me().id }),
        text: 'This is your <b>Halberd</b>, a 45-ton mech. The <b>blue ring</b> under it means it is yours and selected; the arrow on the ring shows which way it faces.', next: true },
      { title: 'Move the camera', camera: true,
        text: '<b>Drag</b> one finger to slide the view, <b>pinch</b> to zoom, and <b>twist two fingers</b> to rotate. With a mouse: drag, scroll, right-drag.<br><br>Give it a try.',
        until: (ctx, co) => co.cameraMoved(), next: 'Skip' },
      { title: 'The roster', point: () => ({ sel: '.roster .rost' }),
        text: 'Top left is your <b>roster</b>: one row per mech. The green bar is <b>health</b>, the orange bar is <b>heat</b>. In bigger battles, tap a name to select that mech.', next: true },
      { title: 'Your record card', point: () => ({ sel: '.ucard' }),
        text: 'The bottom panel is the selected mech\'s <b>record card</b>. The little figure shows armor on each body part (green is healthy, red is nearly gone). <b>MP</b> is Walk / Run / Jump movement points.', next: true },
      { title: 'The heat bar', point: () => ({ sel: '.ucard .heatbar' }),
        text: 'This bar is <b>heat</b>. Moving and firing build it; your heat sinks cool it at the end of every turn. Too much heat slows you, spoils your aim, and can shut the mech down. There is a whole lesson on it later.', next: true },
      { title: 'Full details', point: () => ({ sel: '[data-act="details"]' }), tip: 'Tap Details',
        text: 'Tap <b>ⓘ Details</b> to open everything about this mech: armor, weapons, ranges and heat.',
        until: () => has('.olayer') },
      { title: 'The dossier', point: () => ({ sel: '.olayer [data-o="close"]' }), tip: 'Have a look, then tap Close',
        text: 'Scroll through: strengths and weaknesses, every weapon (tap a weapon\'s <b>i</b> for its own sheet), armor by location. Tap <b>Close</b> when you are done.',
        until: () => !has('.olayer') },
      { title: 'Know your enemy', point: (co) => ({ unit: co.foe().id }),
        text: 'The <b>red ring</b> is an enemy: a <b>Skitter</b> training drone. <b>Tap it</b> to see its record card.',
        until: (ctx, co) => { const t = document.querySelector('.ucard .title b'); return !!t && t.textContent === co.foe().name.toUpperCase(); } },
      { title: 'Back to your controls', point: (co) => ({ unit: co.me().id }),
        text: 'That is the Skitter: light, fast and thinly armored. Now <b>tap your Halberd</b> (or its name in the roster) to get your controls back.',
        until: () => has('[data-act="mode"]') },
    ],
    outro: 'You know your way around the screen. Next: how to move.',
  },

  // ------------------------------------------------------------ 2
  {
    id: 'moving', title: 'Moving',
    blurb: 'Movement points, what terrain costs, walking versus running, and why ending your move in cover keeps you alive.',
    learn: ['What MP are and what things cost', 'Walk into cover', 'Run for distance, and what it costs you'],
    config: () => scenario({ id: 'moving', seed: 22, mine: 'halberd', foe: 'skitter', place: [at(4, 8, { facing: 0 }), at(5, 0, { facing: 3 })],
      map: flatMap(7, 10, { '1,5': { t: 'lwoods' }, '2,5': { t: 'lwoods' }, '1,4': { t: 'hwoods' }, '2,6': { t: 'lwoods' }, '5,3': { t: 'rough' }, '6,6': { t: 'rough' } }) }),
    steps: [
      { when: prompt('movement'), title: 'Movement points', point: () => ({ sel: '[data-act="mode"][data-arg="walk"]' }),
        text: (co) => `<b>WALK ${walkMP(co.me())}</b> means ${walkMP(co.me())} <b>movement points (MP)</b> this turn. Every hex costs MP: <b>clear 1</b>, <b>light woods 2</b>, <b>heavy woods 3</b>, +1 per level climbed. <b>Turning costs 1 MP per hexside.</b>`, next: true },
      { title: 'Walk into cover', guide: (co) => co.hex(2, 6),
        point: moveFlow('walk', (co) => co.hex(2, 6)),
        text: 'Tap <b>WALK</b>, then the <b>gold hex</b> in the light woods, then <b>MOVE ✓</b>. Woods make you harder to hit.',
        until: acted('move'),
        judge: (ctx, co) => {
          const u = co.me(), t = co.terrainAt(u);
          const woods = TERRAIN[t].woods;
          const hexes = u.turn.hexes, tmm = hexes >= 5 ? 2 : hexes >= 3 ? 1 : 0;
          return woods
            ? { good: true, title: 'In cover', text: `You walked ${hexes} hex${hexes === 1 ? '' : 'es'} for ${u.turn.mpUsed} MP and stopped in <b>${TERRAIN[t].name.toLowerCase()}</b>. Anyone shooting you now needs <b>+${woods}</b> for the trees${tmm ? ` and <b>+${tmm}</b> because you moved ${hexes} hexes` : ''}. That is a lot fewer hits on you.` }
            : { good: false, title: 'Out in the open', text: `You stopped on <b>${TERRAIN[t].name.toLowerCase()}</b> ground. Nothing there makes you harder to hit${tmm ? `, apart from <b>+${tmm}</b> for moving ${hexes} hexes` : ''}. The gold hex was in the woods: enemies would need +1 more to hit you there.` };
        } },
      { when: prompt('weapons'), title: 'No shooting yet', point: () => ({ sel: '[data-act="hold"]' }),
        text: 'This lesson is about moving. Tap <b>DON\'T FIRE</b> to finish the turn.',
        until: acted('attack') },
      { when: prompt('movement'), title: 'Running', guide: (co) => co.hex(5, 2),
        point: moveFlow('run', (co) => co.hex(5, 2)),
        text: '<b>RUN</b> gives about half as many MP again, but only <b>forwards</b> (no backing up). Tap <b>RUN</b>, then the far <b>gold hex</b>, then <b>MOVE ✓</b>.',
        until: acted('move'),
        judge: (ctx, co) => {
          const u = co.me(), hexes = u.turn.hexes, tmm = hexes >= 5 ? 2 : hexes >= 3 ? 1 : 0;
          return u.turn.mode === 'run'
            ? { good: true, title: 'Covered ground', text: `You ran <b>${hexes} hexes</b>. Moving that far makes you <b>+${tmm}</b> harder to hit. The cost: your own shots are <b>+2 harder</b> this turn, and running builds <b>2 heat</b> instead of 1. Run to get somewhere; walk when you want to shoot well.` }
            : { good: false, title: 'That was a walk', text: `You walked ${hexes} hex${hexes === 1 ? '' : 'es'}. Walking can't reach the far gold hex: only <b>RUN</b> has the extra MP. Try again and tap RUN first.` };
        } },
    ],
    outro: 'You can move, use cover and run. Next: which way you face decides what you can shoot.',
  },

  // ------------------------------------------------------------ 3
  {
    id: 'arcs', title: 'Facing and firing arcs',
    blurb: 'Your weapons only point one way. Learn the front arc, the side arcs of arm weapons, and how to turn so every gun can fire.',
    learn: ['Read the green and amber arc lines', 'Turn to face an enemy', 'See what facing does to your firepower'],
    config: () => scenario({ id: 'arcs', seed: 33, mine: 'halberd', foe: 'vesper', place: [at(2, 4, { facing: 0 }), at(4, 6, { facing: 5 })],
      map: flatMap(7, 9, { '0,1': { t: 'lwoods' }, '6,1': { t: 'rough' }, '5,8': { t: 'lwoods' } }) }),
    steps: [
      { when: prompt('movement'), title: 'Your firing arcs', point: (co) => ({ unit: co.foe().id }),
        text: 'The <b>green lines</b> mark your <b>front arc</b>: torso weapons can only fire inside it. Arm weapons also reach their own side (<b>amber</b>). The <b>Vesper</b> is behind your right shoulder, so most of your guns can\'t reach it.', next: true },
      { title: 'Turn to face it',
        point: (co) => { const ui = co.battle.ui; if (!ui || ui.phase !== 'movement') return null; if (ui.mode !== 'walk') return { sel: '[data-act="mode"][data-arg="walk"]' }; if (!ui.dest) return { unit: co.me().id }; if (co.arcAfter() !== 'front') return { sel: '[data-act="faceenemy"]' }; return { sel: '[data-act="confirm"]' }; },
        text: 'Tap <b>WALK</b>, then <b>tap your own mech\'s hex</b> to turn on the spot. Use <b>◀ TURN / TURN ▶</b> or <b>FACE ENEMY</b> until the Vesper sits between the green lines, then <b>MOVE ✓</b>. Each hexside costs 1 MP.',
        until: acted('move'),
        judge: (ctx, co) => {
          const u = co.me(), e = co.foe(), arc = arcOf(u.facing, u, e);
          if (arc === 'front') return { good: true, title: 'Guns on target', text: 'The Vesper is inside your <b>front arc</b>. Every weapon you carry can now fire at it.' };
          return { good: false, title: `Still in your ${arc} arc`, text: arc === 'rear' ? 'Nothing fires backwards: from here <b>no weapon</b> can reach the Vesper, and your thin <b>rear armor</b> faces it.' : `Only weapons on your <b>${arc} arm</b> can reach the Vesper from there; the torso guns can't. Turn further until it is between the green lines.` };
        } },
      { when: prompt('weapons'), title: 'Fire!', enter: (co) => co.selectAllWeapons(), point: firstOf('[data-act="fire"]'),
        text: 'Every weapon is ready. The percentage on each is its <b>chance to hit</b>. Press <b>FIRE ✦</b>.',
        until: acted('attack'),
        judge: (ctx, co) => {
          const shots = ctx.events.filter((e) => e.t === 'shot' && e.unit === co.me().id);
          const hits = shots.filter((e) => e.hit).length;
          const dmg = ctx.events.filter((e) => e.t === 'dmg' && e.unit === co.foe().id).reduce((s, e) => s + e.armor + e.struct, 0);
          return { good: true, title: `${hits} of ${shots.length} hits`, text: `You fired ${shots.length} weapon${shots.length === 1 ? '' : 's'}: <b>${hits} hit</b> for <b>${dmg} damage</b>. Facing the enemy is what lets you bring every gun to bear. Facing away, you would have had ${shots.length > 1 ? 'one or none' : 'none'}.` };
        }, judgeWhen: (ctx) => ctx.trigger === 'played' && !ctx.ai },
    ],
    outro: 'Always end your move facing the enemy. Next: heat.',
  },

  // ------------------------------------------------------------ 4
  {
    id: 'heat', title: 'Managing heat',
    blurb: 'Weapons and movement make heat; heat sinks remove it each turn. Run too hot and you slow down, miss more, and can shut down.',
    learn: ['Read the heat forecast', 'The heat scale and its penalties', 'Choose weapons to stay cool'],
    config: () => scenario({ id: 'heat', seed: 44, mine: 'mantis', foe: 'bastion', place: [at(3, 7, { facing: 0, heat: 6 }), at(3, 3, { facing: 3 })],
      map: flatMap(7, 10, { '1,4': { t: 'lwoods' }, '5,5': { t: 'rough' } }) }),
    steps: [
      { when: prompt('movement'), title: 'Standing still', point: () => ({ sel: '[data-act="still"]' }),
        text: (co) => `Your <b>Mantis</b> is already warm: <b>heat ${co.me().heat}</b>. Moving adds heat too (walk +1, run +2, jump 3 or more). Tap <b>DON'T MOVE</b> to stay cool this turn.`,
        until: acted('move') },
      { when: prompt('weapons'), title: 'The heat forecast', enter: (co) => co.selectAllWeapons(), point: () => ({ sel: '.heatcast' }),
        text: 'We have ticked <b>every weapon</b>. This line shows <b>heat after this turn</b>: your heat now, plus the weapons, minus your heat sinks. Under it are the penalties you would suffer next turn.', next: true },
      { title: 'Stay under 8', point: () => ({ sel: '.ucard .heatbar' }),
        text: 'The heat scale: <b>5+</b> slows you, <b>8+</b> spoils your aim, <b>14+</b> can <b>shut you down</b> (you lose turns), <b>19+</b> can blow up your ammo.<br><br><b>Untick weapons</b> until heat after this turn is <b>under 8</b>, then <b>FIRE ✦</b>.',
        until: acted('attack'),
        judgeWhen: (ctx, co) => ctx.trigger === 'played' && ctx.events.some((e) => e.t === 'heat' && e.unit === co.me().id),
        judge: (ctx, co) => {
          const h = ctx.events.find((e) => e.t === 'heat' && e.unit === co.me().id);
          const dmg = ctx.events.filter((e) => e.t === 'dmg' && e.unit === co.foe().id).reduce((s, e) => s + e.armor + e.struct, 0);
          const fx = heatEffects(h.to);
          if (h.to < 8) return { good: true, title: `Heat ${h.to}: running cool`, text: `You built ${h.gen} heat and your sinks removed ${h.diss}, so you end on <b>${h.to}</b>: <b>no penalties</b> next turn. You still did <b>${dmg} damage</b>. Steady fire beats one huge volley and a shutdown.` };
          const shut = ctx.events.some((e) => e.t === 'shutdown' && e.unit === co.me().id);
          return { good: false, title: `Heat ${h.to}: too hot`, text: `You built ${h.gen} heat, your sinks removed ${h.diss}, leaving <b>${h.to}</b>.${shut ? ' <b>Your mech shut down</b>: it can\'t move or fire until it restarts.' : ''} Next turn: <b>${fx.join(', ') || 'penalties'}</b>. Fire fewer weapons, especially the hot ones (the <b>+H</b> number on each).` };
        } },
    ],
    outro: 'Watch the forecast before every volley. Heat is the price of firepower.',
  },
];

// Planned lessons, shown greyed out in the academy so players can see what's coming
export const PLANNED = ['Torso twist', 'Jump jets', 'Terrain and line of sight', 'Hit chances and the dice', 'Damage and critical hits', 'Punches and kicks', 'Initiative and turn order', 'Career: contracts, repairs and pilots'];

export const lessonById = (id) => LESSONS.find((l) => l.id === id);
