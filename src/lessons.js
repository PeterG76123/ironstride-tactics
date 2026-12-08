// Tutorial academy: short lessons, each teaching one feature in a tiny scripted battle.
// A lesson is a list of steps. Each step explains something, points at it on screen,
// waits for the player to do it, then (optionally) judges what they did: a good result
// is explained, a poor one is explained and can be retried from the same moment.
import { offsetToAxial } from './engine/hex.js';
import { arcOf, lineOfSight } from './engine/rules.js';
import { WEAPONS } from './data/weapons.js';
import { LOC_NAMES } from './engine/unit.js';
import { heatEffects, walkMP, jumpMP } from './engine/unit.js';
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

// foeMoves: the drone walks around (but still never shoots); foeDamage: it starts already damaged
function scenario({ id, seed, map, mine, foe, place, foeMoves = false, foeDamage = null }) {
  return {
    seed, map, place, objective: { type: 'destroy', maxTurns: 30 }, meta: { mode: 'lesson', lesson: id },
    sides: [
      { name: 'You', colors: BLUE, units: [{ chassis: mine, pilot: { name: 'Cadet', gunnery: 3, piloting: 4 } }] },
      { name: 'Target drone', ai: true, passive: !foeMoves, holdFire: foeMoves, difficulty: 'recruit', colors: RED,
        units: [{ chassis: foe, pilot: { name: 'Drone', gunnery: 6, piloting: 6 }, damage: foeDamage }] },
    ],
  };
}
const shotsBy = (ctx, id) => ctx.events.filter((e) => e.t === 'shot' && e.unit === id);
const dmgTo = (ctx, id) => ctx.events.filter((e) => e.t === 'dmg' && e.unit === id);
const sum = (list) => list.reduce((s, e) => s + e.armor + e.struct, 0);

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
        text: 'This bar is <b>heat</b>. Moving and firing build it; your heat sinks cool it at the end of every round. Too much heat slows you, spoils your aim, and can shut the mech down. There is a whole lesson on it later.', next: true },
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
        text: (co) => `<b>WALK ${walkMP(co.me())}</b> means ${walkMP(co.me())} <b>movement points (MP)</b> this round. Every hex costs MP: <b>clear 1</b>, <b>light woods 2</b>, <b>heavy woods 3</b>, +1 per level climbed. <b>Turning costs 1 MP per hexside.</b>`, next: true },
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
        text: 'This lesson is about moving. Tap <b>DON\'T FIRE</b> to finish the round.',
        until: acted('attack') },
      { when: prompt('movement'), title: 'Running', guide: (co) => co.hex(5, 2),
        point: moveFlow('run', (co) => co.hex(5, 2)),
        text: '<b>RUN</b> gives about half as many MP again, but only <b>forwards</b> (no backing up). Tap <b>RUN</b>, then the far <b>gold hex</b>, then <b>MOVE ✓</b>.',
        until: acted('move'),
        judge: (ctx, co) => {
          const u = co.me(), hexes = u.turn.hexes, tmm = hexes >= 5 ? 2 : hexes >= 3 ? 1 : 0;
          return u.turn.mode === 'run'
            ? { good: true, title: 'Covered ground', text: `You ran <b>${hexes} hexes</b>. Moving that far makes you <b>+${tmm}</b> harder to hit. The cost: your own shots are <b>+2 harder</b> this round, and running builds <b>2 heat</b> instead of 1. Run to get somewhere; walk when you want to shoot well.` }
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
        } },
    ],
    outro: 'Always end your move facing the enemy. Next: heat.',
  },

  // ------------------------------------------------------------ 4
  {
    id: 'heat', title: 'Managing heat',
    blurb: 'Weapons and movement make heat; heat sinks remove it each round. Run too hot and you slow down, miss more, and can shut down.',
    learn: ['Read the heat forecast', 'The heat scale and its penalties', 'Choose weapons to stay cool'],
    config: () => scenario({ id: 'heat', seed: 44, mine: 'mantis', foe: 'bastion', place: [at(3, 7, { facing: 0, heat: 6 }), at(3, 3, { facing: 3 })],
      map: flatMap(7, 10, { '1,4': { t: 'lwoods' }, '5,5': { t: 'rough' } }) }),
    steps: [
      { when: prompt('movement'), title: 'Standing still', point: () => ({ sel: '[data-act="still"]' }),
        text: (co) => `Your <b>Mantis</b> is already warm: <b>heat ${co.me().heat}</b>. Moving adds heat too (walk +1, run +2, jump 3 or more). Tap <b>DON'T MOVE</b> to stay cool this round.`,
        until: acted('move') },
      { when: prompt('weapons'), title: 'The heat forecast', enter: (co) => co.selectAllWeapons(), point: () => ({ sel: '.heatcast' }),
        text: 'We have ticked <b>every weapon</b>. This line shows <b>heat after this round</b>: your heat now, plus the weapons, minus your heat sinks. Under it are the penalties you would suffer next round.', next: true },
      { title: 'Stay under 8', point: () => ({ sel: '.ucard .heatbar' }),
        text: 'The heat scale: <b>5+</b> slows you, <b>8+</b> spoils your aim, <b>14+</b> can <b>shut you down</b> (you lose rounds), <b>19+</b> can blow up your ammo.<br><br><b>Untick weapons</b> until heat after this round is <b>under 8</b>, then <b>FIRE ✦</b>.',
        until: acted('attack'),
        judgeWhen: (ctx, co) => ctx.trigger === 'played' && ctx.events.some((e) => e.t === 'heat' && e.unit === co.me().id),
        judge: (ctx, co) => {
          const h = ctx.events.find((e) => e.t === 'heat' && e.unit === co.me().id);
          const dmg = ctx.events.filter((e) => e.t === 'dmg' && e.unit === co.foe().id).reduce((s, e) => s + e.armor + e.struct, 0);
          const fx = heatEffects(h.to);
          if (h.to < 8) return { good: true, title: `Heat ${h.to}: running cool`, text: `You built ${h.gen} heat and your sinks removed ${h.diss}, so you end on <b>${h.to}</b>: <b>no penalties</b> next round. You still did <b>${dmg} damage</b>. Steady fire beats one huge volley and a shutdown.` };
          const shut = ctx.events.some((e) => e.t === 'shutdown' && e.unit === co.me().id);
          return { good: false, title: `Heat ${h.to}: too hot`, text: `You built ${h.gen} heat, your sinks removed ${h.diss}, leaving <b>${h.to}</b>.${shut ? ' <b>Your mech shut down</b>: it can\'t move or fire until it restarts.' : ''} Next round: <b>${fx.join(', ') || 'penalties'}</b>. Fire fewer weapons, especially the hot ones (the <b>+H</b> number on each).` };
        } },
    ],
    outro: 'Watch the forecast before every volley. Heat is the price of firepower.',
  },
  // ------------------------------------------------------------ 5
  {
    id: 'twist', title: 'Torso twist',
    blurb: 'Your upper body can turn one hexside left or right for the shooting phase, swinging your firing arc without moving your legs.',
    learn: ['When to twist', 'What it does to your arcs', 'What it can\'t do'],
    config: () => scenario({ id: 'twist', seed: 55, mine: 'halberd', foe: 'vesper', place: [at(2, 6, { facing: 0 }), at(5, 6, { facing: 5 })],
      map: flatMap(7, 10, { '0,2': { t: 'lwoods' }, '6,2': { t: 'rough' }, '1,8': { t: 'lwoods' } }) }),
    steps: [
      { when: prompt('movement'), title: 'Stand your ground', point: () => ({ sel: '[data-act="still"]' }),
        text: 'Sometimes you don\'t want to move: you are in a good spot, or turning would cost too much. This round, tap <b>DON\'T MOVE</b>.',
        until: acted('move') },
      { when: prompt('weapons'), title: 'Just out of reach', enter: (co) => co.untwist(), point: (co) => ({ unit: co.foe().id }),
        text: 'The <b>Vesper</b> is off to your right, outside the green lines of your front arc. Only your right-arm weapon can reach it (look at the list: the rest say <b>Out of arc</b>).', next: true },
      { title: 'Twist the torso',
        point: (co) => { const ui = co.battle.ui; if (!ui || ui.phase !== 'weapons') return null; if (ui.twist !== 1) return { sel: '[data-act="twist"][data-arg="1"]' }; if (ui.weapons.size < document.querySelectorAll('.wrow:not(.off)').length) return { sel: '[data-act="all"]' }; return { sel: '[data-act="fire"]' }; },
        tip: (co) => { const ui = co.battle.ui; return !ui ? '' : ui.twist !== 1 ? 'Tap Twist right' : ui.weapons.size < document.querySelectorAll('.wrow:not(.off)').length ? 'Tap ALL' : 'Now FIRE'; },
        text: 'Tap <b>TWIST RIGHT ▶</b>. Your upper body turns one hexside and the arc swings with it: watch the other weapons get a hit chance. Tap <b>ALL</b> to tick them, then <b>FIRE ✦</b>.',
        until: acted('attack'),
        judge: (ctx, co) => {
          const shots = shotsBy(ctx, co.me().id), hits = shots.filter((e) => e.hit).length;
          if (co.myAct.attack?.twist === 1) return { good: true, title: `${shots.length} weapons fired`, text: `Twisting brought <b>${shots.length} weapons</b> onto the Vesper instead of 1: <b>${hits} hit</b> for <b>${sum(dmgTo(ctx, co.foe().id))} damage</b>. A twist lasts for this round's shooting only, it costs nothing, and leg-mounted weapons never twist.` };
          return { good: false, title: 'No twist', text: `Without twisting, only <b>${shots.length}</b> weapon${shots.length === 1 ? '' : 's'} could reach. Tap <b>TWIST RIGHT</b> before firing and watch the extra weapons light up.` };
        } },
    ],
    outro: 'Twist when the enemy is just off your front. If it is further round than that, you need to turn when you move.',
  },

  // ------------------------------------------------------------ 6
  {
    id: 'jump', title: 'Jump jets',
    blurb: 'Jumping flies straight over terrain and lands you facing any way you like: perfect for getting behind an enemy, where its armor is thinnest.',
    learn: ['How a jump works and what it costs', 'Land behind the enemy', 'Shoot its rear armor'],
    config: () => scenario({ id: 'jump', seed: 66, mine: 'halberd', foe: 'vesper', place: [at(3, 9, { facing: 0 }), at(3, 7, { facing: 3 })],
      map: flatMap(7, 11, { '2,8': { t: 'hwoods' }, '3,8': { t: 'hwoods' }, '4,8': { t: 'hwoods' }, '1,9': { t: 'lwoods' }, '5,9': { t: 'lwoods' }, '1,3': { t: 'rough' } }) }),
    steps: [
      { when: prompt('movement'), title: 'Jump jets', point: () => ({ sel: '[data-act="mode"][data-arg="jump"]' }),
        text: (co) => `<b>JUMP ${jumpMP(co.me())}</b> means you can fly up to that many hexes, <b>straight over woods and hills</b>. You land facing any direction you like. The cost: <b>3+ heat</b> (1 per hex, at least 3) and <b>+3</b> to your own shots this round. The upside: you are <b>+1 harder to hit</b> on top of the distance bonus.`, next: true },
      { title: 'Get behind it', guide: (co) => co.hex(3, 5),
        point: moveFlow('jump', (co) => co.hex(3, 5)),
        text: 'The Vesper faces you across heavy woods. Its <b>rear armor</b> is a fraction of its front. Tap <b>JUMP</b>, then the <b>gold hex</b> behind it, check you will land facing it, then <b>MOVE ✓</b>.',
        until: acted('move'),
        judge: (ctx, co) => {
          const u = co.me(), e = co.foe();
          const behind = arcOf(e.facing, e, u) === 'rear', facing = arcOf(u.facing, u, e) === 'front';
          if (u.turn.mode !== 'jump') return { good: false, title: 'That wasn\'t a jump', text: 'Walking or running has to go around (or through) the heavy woods and can\'t reach behind the Vesper this round. Tap <b>JUMP</b> first.' };
          if (behind && facing) return { good: true, title: 'Right behind it', text: 'You are in the Vesper\'s <b>rear arc</b>, facing it. Shots from here hit its <b>rear armor</b>. And it can\'t shoot back with anything but its rear weapons (it has none).' };
          return { good: false, title: behind ? 'Behind it, facing away' : 'Not behind it', text: behind ? 'You landed behind it, but it is not inside your front arc, so your torso weapons can\'t reach. When you jump you can land facing any way: pick the facing toward the Vesper.' : 'From there your shots hit its front or side armor. The gold hex is in its <b>rear arc</b>: land there for the weak armor.' };
        } },
      { when: prompt('weapons'), title: 'Hit it in the back', enter: (co) => co.selectAllWeapons(), point: firstOf('[data-act="fire"]'),
        text: 'Every weapon is ticked. Note the hit chances are a little lower: that is the <b>+3 for jumping</b>. Press <b>FIRE ✦</b>.',
        until: acted('attack'),
        judge: (ctx, co) => {
          const d = dmgTo(ctx, co.foe().id);
          const hits = shotsBy(ctx, co.me().id).filter((e) => e.hit), rear = hits.filter((e) => e.dir === 'rear').length;
          return { good: true, title: hits.length ? `${rear} of ${hits.length} hits in the back` : 'All missed', text: hits.length ? `<b>${hits.length} hit${hits.length === 1 ? '' : 's'}</b>${rear === hits.length ? ', every one' : `, ${rear}`} into its <b>rear armor</b>, for <b>${sum(d)} damage</b>. Rear armor is often a third of the front, so the same shots dig into the structure much faster.` : 'All missed this time: the +3 for jumping makes your own shots harder. The position is what matters: next round you would still be behind it.' };
        } },
    ],
    outro: 'Jump to flank, then shoot the back. Watch the heat: jumping every round adds up.',
  },

  // ------------------------------------------------------------ 7
  {
    id: 'los', title: 'Terrain and line of sight',
    blurb: 'You can only shoot what you can see. Hills block the view completely; woods add up until they block it too. Use both to hide.',
    learn: ['What blocks line of sight', 'How woods add up', 'Find a clear shot'],
    config: () => scenario({ id: 'los', seed: 77, mine: 'halberd', foe: 'vesper', place: [at(3, 8, { facing: 0 }), at(3, 2, { facing: 3 })],
      map: flatMap(7, 11, { '2,5': { e: 2 }, '3,5': { e: 2 }, '4,5': { e: 2 }, '3,4': { e: 1 }, '1,5': { t: 'hwoods' }, '5,5': { t: 'hwoods' }, '0,4': { t: 'hwoods' }, '6,4': { t: 'lwoods' }, '6,6': { t: 'lwoods' }, '5,3': { t: 'lwoods' } }) }),
    steps: [
      { when: prompt('movement'), title: 'Hidden behind a ridge', point: (co) => ({ unit: co.foe().id }),
        text: 'Between you and the Vesper is a <b>ridge</b> two levels high. Neither of you can see over it, so <b>neither can shoot</b>. Woods add up instead: <b>light woods +1</b>, <b>heavy woods +2</b> in the way, and <b>3 or more points block</b> the view completely.', next: true },
      { title: 'Find a clear shot', guide: (co) => co.losHex(),
        point: moveFlow('walk', (co) => co.losHex()),
        text: 'Walk to the <b>gold hex</b>, where you can see past the ridge (climbing onto high ground works too: <b>+1 MP per level</b>, and you see over things). Face the Vesper and press <b>MOVE ✓</b>.',
        until: acted('move'),
        judge: (ctx, co) => {
          const st = co.battle.state, u = co.me(), e = co.foe(), los = lineOfSight(st, u, e);
          if (!los.ok) return { good: false, title: 'Still no line of sight', text: los.blockedAt ? 'The ridge is still between you. Line of sight runs centre to centre: any hex in the way that is higher than both of you blocks it.' : `There are ${los.woods} points of woods in the way: 3 or more block the view. Find a line with fewer trees.` };
          const w = los.woods + (los.targetWoods || 0);
          return { good: true, title: 'Clear shot', text: `You can see the Vesper.${w ? ` Woods along the line add <b>+${w}</b> to your shots.` : ' Nothing in the way: no penalty.'}${los.cover ? ' It has <b>partial cover</b> (+1 and its legs can\'t be hit).' : ''} ${arcOf(u.facing, u, e) === 'front' ? 'And it is in your front arc.' : 'Turn to put it in your front arc too.'}` };
        } },
      { when: prompt('weapons'), title: 'Fire', enter: (co) => co.selectAllWeapons(), point: firstOf('[data-act="fire"]'),
        text: 'Open the weapon list: each weapon names anything that hurts its chance, like <b>Woods +1</b>. Press <b>FIRE ✦</b>.',
        until: acted('attack') },
    ],
    outro: 'Hide behind hills when you are hurt; peek round them to shoot. Woods are cover, not walls, until there are enough of them.',
  },

  // ------------------------------------------------------------ 8
  {
    id: 'dice', title: 'Hit chances and the dice',
    blurb: 'Every shot is two six-sided dice. Learn how the number you need is built up, what the odds really are, and roll the dice yourself.',
    learn: ['Read the roll you need', 'Know the odds on two dice', 'Roll for your own shots'],
    config: () => scenario({ id: 'dice', seed: 88, mine: 'halberd', foe: 'bastion', place: [at(3, 8, { facing: 0 }), at(3, 3, { facing: 3 })],
      map: flatMap(7, 11, { '1,3': { t: 'lwoods' }, '5,6': { t: 'rough' }, '3,2': { t: 'lwoods' } }) }),
    steps: [
      { when: prompt('movement'), title: 'Hold still', point: () => ({ sel: '[data-act="still"]' }),
        text: 'Moving makes your own shots harder (walk +1, run +2, jump +3). For the best odds, tap <b>DON\'T MOVE</b>.',
        until: acted('move') },
      { when: prompt('weapons'), title: 'The number you need', enter: (co) => co.selectAllWeapons(), point: firstOf('.wrow.on .why'),
        text: 'Under each ticked weapon is the roll it needs and why: your pilot\'s <b>Gunnery</b>, plus <b>range</b> (medium +2, long +4), plus the <b>target\'s movement</b> and <b>terrain</b>, plus your own movement, heat and damage. You must roll that number <b>or more</b> on two dice.', next: true },
      { title: 'The odds', point: firstOf('.wrow.on .pct'),
        text: 'Two dice make <b>7</b> most often. <b>6+</b> hits 72% of the time, <b>8+</b> 42%, <b>10+</b> only 17%, and <b>12</b> is 1 in 36. That is why each +1 matters so much in the middle. The percentage is shown on every weapon.', next: true },
      { title: 'Roll your own', pointLive: true, point: firstOf('#dice .rollask .btn', '[data-act="fire"]'), tip: (co) => (has('#dice .rollask') ? 'Tap ROLL' : 'Tap FIRE'),
        enter: (co) => co.manualDice(true),
        text: 'For this lesson you roll the dice. Press <b>FIRE ✦</b>, then tap <b>ROLL</b> for each shot (or shake your phone). You can turn this on for every battle in Options › Dice.',
        until: acted('attack'),
        judge: (ctx, co) => {
          co.manualDice(false);
          const shots = shotsBy(ctx, co.me().id);
          const lines = shots.map((e) => `${WEAPONS[e.wid].short}: rolled <b>${e.roll.total}</b>, needed ${e.need}+ → ${e.hit ? '<b class="good">HIT</b>' : 'miss'}`);
          return { good: true, title: `${shots.filter((e) => e.hit).length} of ${shots.length} hit`, text: `${lines.join('<br>')}<br><br>Missiles roll once more to see how many of the volley strike home.` };
        } },
    ],
    outro: 'Stack the odds: stand still to shoot, move fast to dodge, and fight from cover.',
  },

  // ------------------------------------------------------------ 9
  {
    id: 'damage', title: 'Damage and critical hits',
    blurb: 'Where hits land, armor versus internal structure, critical hits on weapons and ammo, and how a mech is destroyed.',
    learn: ['Read a mech\'s damage figure', 'Armor, then structure, then criticals', 'What finishes a mech'],
    config: () => scenario({ id: 'damage', seed: 99, mine: 'halberd', foe: 'bastion', place: [at(3, 8, { facing: 0 }), at(3, 5, { facing: 3 })],
      foeDamage: { armor: { CT: 4, LT: 2, RT: 6, LA: 3, RA: 8, LL: 6, RL: 10, HD: 3 }, struct: { LT: 9, CT: 14 } },
      map: flatMap(7, 10, { '1,4': { t: 'lwoods' }, '5,3': { t: 'rough' } }) }),
    steps: [
      { when: prompt('movement'), title: 'A battered target', point: (co) => ({ unit: co.foe().id }),
        text: 'This <b>Bastion</b> has already been through a fight. <b>Tap it</b> to read its damage.',
        until: (ctx, co) => { const t = document.querySelector('.ucard .title b'); return !!t && t.textContent === co.foe().name.toUpperCase(); } },
      { title: 'Reading the figure', point: () => ({ sel: '.ucard svg' }),
        text: 'Each body part has <b>armor</b> on the outside and <b>internal structure</b> underneath. Green is healthy, yellow and orange are worn, <b>red is nearly gone</b>, and dark parts are destroyed. Its <b>left torso</b> and <b>centre torso</b> are almost bare.', next: true },
      { title: 'Back to your mech', point: (co) => ({ unit: co.me().id }),
        text: 'Tap your <b>Halberd</b> (or its name in the roster) to get your controls back.',
        until: () => has('[data-act="mode"]') },
      { title: 'Hold still', point: () => ({ sel: '[data-act="still"]' }),
        text: 'Tap <b>DON\'T MOVE</b> for steadier aim.', until: acted('move') },
      { when: prompt('weapons'), title: 'Open fire', enter: (co) => co.selectAllWeapons(), point: firstOf('[data-act="fire"]'),
        text: 'Each hit lands on a random location for the side you hit (front, side or rear). Damage strips <b>armor</b> first; once it reaches the <b>structure</b>, every hit can cause a <b>critical hit</b>: wrecked weapons, heat sinks, engine or gyro, or an <b>ammo explosion</b>. Press <b>FIRE ✦</b>.',
        until: acted('attack'),
        judge: (ctx, co) => {
          const id = co.foe().id, d = dmgTo(ctx, id);
          const byLoc = {};
          for (const e of d) { const k = LOC_NAMES[e.loc] || e.loc; byLoc[k] = byLoc[k] || { a: 0, s: 0 }; byLoc[k].a += e.armor; byLoc[k].s += e.struct; }
          const crits = ctx.events.filter((e) => e.t === 'crit' && e.unit === id).map((e) => e.item);
          const gone = ctx.events.filter((e) => e.t === 'locDestroyed' && e.unit === id).map((e) => LOC_NAMES[e.loc]);
          const dead = ctx.events.some((e) => e.t === 'destroyed' && e.unit === id);
          const rows = Object.entries(byLoc).map(([k, v]) => `${k}: ${v.a ? `${v.a} armor` : ''}${v.a && v.s ? ' + ' : ''}${v.s ? `<b>${v.s} structure</b>` : ''}`);
          return { good: true, title: dead ? 'Bastion destroyed' : d.length ? `${sum(d)} damage` : 'All missed', text: d.length
            ? `${rows.join('<br>')}${crits.length ? `<br><br><b>Critical hits:</b> ${crits.join(', ')}.` : ''}${gone.length ? `<br><b>Destroyed:</b> ${gone.join(', ')} (anything mounted there is lost).` : ''}<br><br>${dead ? 'Losing the <b>centre torso</b> or <b>head</b>, three engine hits, or the pilot, destroys a mech.' : 'A mech dies when its <b>centre torso</b> or <b>head</b> is destroyed, its engine takes 3 hits, or its pilot is killed.'}`
            : 'Every shot missed this time. Damage would strip armor first, then structure, with a chance of critical hits once structure is exposed.' };
        } },
    ],
    outro: 'Focus fire on one enemy and on its weak side: a damaged location is where criticals happen.',
  },

  // ------------------------------------------------------------ 10
  {
    id: 'melee', title: 'Punches and kicks',
    blurb: 'Next to an enemy you can hit it with your mech\'s own limbs after the shooting. Kicks hit hard and can knock it over, but a miss can drop you instead.',
    learn: ['When you can punch or kick', 'Arms that fire can\'t punch', 'The risk of a kick'],
    config: () => scenario({ id: 'melee', seed: 110, mine: 'halberd', foe: 'skitter', place: [at(3, 6, { facing: 0 }), at(3, 5, { facing: 3 })],
      map: flatMap(7, 10, { '1,3': { t: 'lwoods' }, '5,7': { t: 'rough' } }) }),
    steps: [
      { when: prompt('movement'), title: 'Toe to toe', point: (co) => ({ unit: co.foe().id }),
        text: 'You are standing right next to a <b>Skitter</b>. Physical attacks happen after shooting, against an enemy in the hex next to you. Tap <b>DON\'T MOVE</b>.',
        until: acted('move') },
      { when: prompt('weapons'), title: 'Save your arms', point: () => ({ sel: '[data-act="hold"]' }),
        text: 'An arm that fires a weapon this round <b>can\'t punch</b>. Kicks use the legs, so they are always available. This time, tap <b>DON\'T FIRE</b> to keep everything free.',
        until: acted('attack') },
      { when: prompt('physical'), title: 'Kick it',
        point: firstOf('[data-act="phys"][data-arg="kick"]:not(.on)', '[data-act="physgo"]:not([disabled])'),
        tip: () => (has('[data-act="phys"][data-arg="kick"].on') ? 'Now STRIKE' : 'Tick Kick'),
        text: '<b>Punches</b> do about a tenth of your weight per arm. A <b>kick</b> does a fifth, and a hit forces the target to roll to stay standing. But <b>if you miss, you roll</b> to stay up. Tick <b>Kick</b>, then <b>STRIKE ✊</b>.',
        until: acted('physical'),
        judge: (ctx, co) => {
          const me = co.me().id, ph = ctx.events.find((e) => e.t === 'phys' && e.unit === me);
          const iFell = ctx.events.some((e) => e.t === 'fall' && e.unit === me), itFell = ctx.events.some((e) => e.t === 'fall' && e.unit === co.foe().id);
          if (!ph) return { good: false, title: 'No kick', text: 'You didn\'t kick this time. Tick <b>Kick</b> and press <b>STRIKE</b>.' };
          if (ph.hit) return { good: true, title: 'Kick lands!', text: `<b>${sum(dmgTo(ctx, co.foe().id))} damage</b> to a leg.${itFell ? ' The Skitter <b>fell over</b>: it takes extra damage and must spend its next move getting up, and it is easier to hit while down.' : ' The Skitter kept its feet this time.'}` };
          return { good: false, title: 'Missed!', text: `You rolled ${ph.roll.total} and needed ${ph.need}+.${iFell ? ' Swinging at air <b>knocked you down</b>: you take damage and need your next move to stand.' : ' You managed to stay on your feet, but a missed kick can knock you down.'} Try again for a different roll.` };
        } },
    ],
    outro: 'Kick when the odds are good or the target is already wobbling. Punch when you didn\'t fire your arms.',
  },

  // ------------------------------------------------------------ 11
  {
    id: 'initiative', title: 'Initiative and move order',
    blurb: 'Each round both sides roll for initiative. The loser moves first; the winner moves after, knowing where everyone ended up.',
    learn: ['Who has initiative, at a glance', 'Why moving last is an advantage', 'Shots land at the same time'],
    config: () => scenario({ id: 'initiative', seed: 121, mine: 'halberd', foe: 'needle', foeMoves: true, place: [at(3, 9, { facing: 0 }), at(3, 2, { facing: 3 })],
      map: flatMap(7, 12, { '1,5': { t: 'lwoods' }, '5,6': { t: 'lwoods' }, '2,7': { t: 'rough' }, '4,3': { t: 'hwoods' } }) }),
    steps: [
      { when: prompt('movement'), title: 'Who has initiative?', point: () => ({ sel: '.initpill' }), tip: 'Tap it',
        text: 'This label, under the top-right button, always shows who won this round\'s initiative roll. <b>Tap it</b> for the details.',
        until: () => has('#reports .report') },
      { title: 'Moving last wins', point: () => ({ sel: '.phasepill' }),
        text: (co) => (co.battle.state.initiative.winner === 0
          ? 'You won, so the <b>Needle moved first</b> (this enemy moves but won\'t shoot). Now you move <b>knowing where it is</b>: a round to go on the attack, flank, or line up its rear.'
          : 'You lost, so <b>you move first</b> and the Needle reacts to where you stop (this enemy moves but won\'t shoot). Play it safe: cover, and face where it can come from.') + ' The bar at the top always says whose move it is.', next: true },
      { title: 'Make your move', point: () => ({ sel: '[data-act="mode"][data-arg="walk"]' }),
        text: 'Move anywhere you like: tap <b>WALK</b>, a highlighted hex, then <b>MOVE ✓</b>.', until: acted('move') },
      { when: prompt('weapons'), title: 'Shots land together', enter: (co) => co.selectAllWeapons(), point: firstOf('[data-act="fire"]', '[data-act="hold"]'),
        text: 'Initiative only matters for <b>movement</b>. In the weapon phase everyone declares, then <b>all shots land at the same time</b>: even a mech destroyed this phase still fires back. Fire if you have a shot, or tap DON\'T FIRE.',
        until: acted('attack') },
      { when: prompt('movement'), title: 'A new roll every round', point: () => ({ sel: '.initpill' }),
        text: (co) => `New turn, new roll: initiative is <b>${co.battle.state.initiative.winner === 0 ? 'yours' : 'the enemy\'s'}</b> this time. Check this label before every move.`, next: true },
    ],
    outro: 'Lost initiative? Play defensively. Won it? Make them regret moving first.',
  },

  // ------------------------------------------------------------ 12
  {
    id: 'career', title: 'Career: contracts, repairs and pilots',
    blurb: 'How the career works between battles: taking contracts, paying for repairs, buying mechs, hiring pilots, and unlocking Free Battle.',
    learn: ['Choosing contracts', 'Repairs and salvage', 'Mechs and pilots'],
    cards: [
      { title: 'Contracts', text: 'The <b>Contracts</b> tab lists jobs. <b>Easy</b> jobs send light, poorly piloted enemies; <b>Standard</b> and <b>Hard</b> pay much more for tougher fights. Jobs are <b>destroy all</b>, <b>survive</b> for a number of rounds, or <b>breakthrough</b> (get mechs off the north edge). Don\'t like the list? Tap <b>Look for other work</b>.' },
      { title: 'Deploying', text: 'Each mech you send needs a <b>pilot</b>, so your pilot count is your lance size (up to 4). Tap a mech card to send it or swap it. Damaged mechs fight damaged: their condition shows on the card.' },
      { title: 'Repairs and wrecks', text: 'After a battle, damage stays on your mechs until you pay in the <b>Hangar</b>: armor is cheap, internal structure costs more. A <b>wrecked</b> mech is always recovered, but rebuilding it is expensive. Repair before taking a hard job.' },
      { title: 'Salvage', text: 'Contracts with <b>salvage rights</b> let you claim one enemy wreck afterwards: <b>rebuild it</b> for your hangar at half price, or <b>sell</b> it for scrap.' },
      { title: 'The market', text: 'Buy new mechs in the <b>Market</b> and sell ones you don\'t need (damaged and wrecked mechs sell for less). A mix of fast scouts and heavy hitters beats four of the same.' },
      { title: 'Pilots', text: 'Hire pilots in the <b>Pilots</b> tab. Lower <b>Gunnery</b> means more hits; lower <b>Piloting</b> means fewer falls. Pilots earn XP by fighting; every level is a skill point to spend in their skill tree (Gunnery, Piloting or Command). Recruits on the hiring board arrive with experience already spent.' },
      { title: 'Mech Lab', text: 'In the <b>Hangar</b>, tap <b>🔧 Lab</b> to refit a mech: swap and mod weapons, trade armor for firepower, add heat sinks, jump jets and upgrades. Everything is limited by weight and slots. Tap <b>✎</b> to give a mech its own name.' },
      { title: 'Story and Free Battle', text: '<b>★ Story contracts</b> appear as your hangar grows and pay big, sometimes with a free mech. Own <b>4 mechs</b> to unlock <b>Free Battle</b> and <b>Local Multiplayer</b>: any four mechs, any map, against the computer or a friend.' },
    ],
    outro: 'That\'s everything. Good hunting, pilot.',
  },
];

// Planned lessons, shown greyed out in the academy so players can see what's coming
export const PLANNED = [];

export const lessonById = (id) => LESSONS.find((l) => l.id === id);
