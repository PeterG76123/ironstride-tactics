// BOOT CAMP: the career's guided start, at the Breakline Proving Grounds (the fenced yard at the
// south end of the operations map). Nine missions, each with a reason to do it: buy a mech, walk
// it across the range, shoot a turret, handle heat, repair, beat a live pilot, refit in the Mech
// Lab, field a second mech and pilot, spend skill points, then graduate to real contracts.
// A mission has `prep` (steps on the career screens, run by ScreenCoach) and/or `battle` (a small
// scripted fight, run as a contract with BattleCoach tips). Everyone can replay them; the pay comes
// once per career. Skipping Boot Camp pays out whatever is left (see career.js).
import { offsetToAxial, axialToOffset, distance } from '../engine/hex.js';
import { reachable, lineOfSight, getHex, arcOf } from '../engine/rules.js';
import { heatEffects } from '../engine/unit.js';
import { TERRAIN } from './terrain.js';
import { WEAPONS, baseId } from './weapons.js';
import { MECHS } from './mechs.js';
import { generateMap } from '../engine/mapgen.js';
import { levelOf, pointsFree } from '../engine/skills.js';

export const INSTRUCTOR = { name: 'Sergeant Ressa Kade', title: 'Range Master, Breakline Proving Grounds' };
export const CAMP_NAME = 'Breakline Proving Grounds';

// ---------------------------------------------------------------- step helpers (battle)
const prompt = (phase) => (ctx) => ctx.trigger === 'prompt' && ctx.p && ctx.p.side === 0 && ctx.p.phase === phase;
const acted = (type) => (ctx) => ctx.trigger === 'action' && ctx.action.type === type;
const has = (sel) => !!document.querySelector(sel);
const visible = (sel) => [...document.querySelectorAll(sel)].some((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; });
const firstOf = (...sels) => () => { for (const s of sels) if (visible(s)) return { sel: s }; return null; };
const row = (p) => axialToOffset(p.q, p.r).row;
// point at the mode button, then the gold hex, then MOVE. mode null: whichever of walk/run is picked
function moveFlow(mode, hexFn) {
  return (co) => {
    const ui = co.battle.ui;
    if (!ui || ui.phase !== 'movement') return null;
    const want = mode || (ui.mode === 'walk' || ui.mode === 'run' || ui.mode === 'jump' ? ui.mode : 'run');
    if (ui.mode !== want) return { sel: `[data-act="mode"][data-arg="${want}"]` };
    const g = hexFn(co, want);
    if (!g) return { sel: '[data-act="confirm"]' };
    if (!ui.dest || ui.dest.q !== g.q || ui.dest.r !== g.r) return { hex: g };
    return { sel: '[data-act="confirm"]' };
  };
}
// the best reachable hex for this step (worked out once per step and mode)
function bestHex(co, mode, score) {
  return co.memo('hex:' + mode, () => {
    const st = co.battle.state, u = co.me();
    let best = null, bs = -Infinity;
    for (const [, nodes] of reachable(st, u, mode === 'jump' ? 'walk' : mode).dests) {
      const n = nodes[0];
      if (n.q === u.q && n.r === u.r) continue;
      const s = score(n, st, u);
      if (s > bs) { bs = s; best = { q: n.q, r: n.r }; }
    }
    return best;
  });
}
// as far north as possible, but no more than 5 hexes away so the gold hex stays on screen
const northward = (co, mode) => bestHex(co, mode, (n, st, u) => (distance(n, u) > 5 && row(n) > 0 ? -1e6 : 0) - row(n) * 10 - n.cost * 0.1);
// in range of the target with a clear view, as close as `want`, in cover if possible
function shootFrom(co, mode, target, want = 4) {
  return bestHex(co, mode, (n, st, u) => {
    const t = target(co);
    if (!t) return -1e9;
    const los = lineOfSight(st, u, t, n, t);
    if (!los.ok) return -1e6 - distance(n, t);
    const h = getHex(st.map, n.q, n.r);
    return -Math.abs(distance(n, t) - want) * 2 - los.woods * 2 + (TERRAIN[h.t].woods || 0) * 1.5 - n.cost * 0.05;
  });
}
const shotsBy = (ctx, id) => ctx.events.filter((e) => e.t === 'shot' && e.unit === id);
const dmgTo = (ctx, id) => ctx.events.filter((e) => e.t === 'dmg' && e.unit === id).reduce((s, e) => s + e.armor + e.struct, 0);
const fireJudge = (ctx, co) => {
  const me = co.me(), shots = shotsBy(ctx, me.id), hits = shots.filter((e) => e.hit).length;
  const dmg = co.foes().concat(co.battle.state.units.filter((u) => u.side === 1 && u.destroyed)).reduce((s, f) => s + dmgTo(ctx, f.id), 0);
  if (!shots.length) return { good: false, title: 'Nothing fired', text: 'No weapon fired that round. Pick a target, keep at least one weapon ticked, then press <b>FIRE ✦</b>.' };
  return { good: true, title: `${hits} of ${shots.length} hits`, text: `You fired ${shots.length} weapon${shots.length === 1 ? '' : 's'}: <b>${hits} hit${hits === 1 ? '' : 's'}</b> for <b>${dmg} damage</b>. Every miss is just the dice: the percentage was your chance. Closer targets, standing still and a good pilot all raise it.` };
};

// ---------------------------------------------------------------- maps
// size [w, h], biome, seed, hills, cover; clear: offset hexes made clear ground (start and turret spots)
export function bootMap(spec) {
  const map = generateMap({ size: spec.size, biome: spec.biome || 'temperate', seed: spec.seed, hills: spec.hills ?? 0.3, cover: spec.cover ?? 0.4 });
  const set = (col, row, t, e) => { const hx = map.hexes[col + row * map.w]; if (!hx) return; if (t) hx.t = t; if (e !== undefined) hx.e = e; };
  // the start rows: flat clear ground so the first move is easy
  for (let r = map.h - 3; r < map.h; r++) for (let c = 0; c < map.w; c++) { const hx = map.hexes[c + r * map.w]; if (TERRAIN[hx.t].water || hx.t === 'lava') hx.t = 'clear'; hx.e = Math.min(hx.e, 1); }
  for (const [c, r, t, e] of spec.patch || []) set(c, r, t, e);
  // no water or magma right under an emplacement
  for (const en of spec.enemies || []) if (en.at) { const hx = map.hexes[en.at.col + en.at.row * map.w]; if (hx && (TERRAIN[hx.t].water || hx.t === 'lava')) hx.t = 'rough'; }
  return map;
}

// ---------------------------------------------------------------- prep helpers (career screens)
const owned = (c) => c.mechs.filter((m) => !m.loaner);
const designWeapons = (m) => (m.design ? m.design.weapons : MECHS[m.chassis].weapons).map((w) => baseId(w[0]));
const countWeapon = (c, id) => owned(c).reduce((s, m) => s + designWeapons(m).filter((w) => w === id).length, 0);
const skillCount = (c) => c.pilots.reduce((s, p) => s + (p.skills || []).length, 0);
const repaired = (c, K) => c.mechs.every((m) => m.loaner || !K.repairCost(m));
const onTab = (tab) => (ui) => { ui.hub(tab); };
// Mech Lab walk-through: point at the next thing to tap to swap the lightest weapon for the MPL
function labPointer(c, co) {
  const L = co.ui._lab;
  if (!L || !document.querySelector('.lab')) return null;
  const D = L.draft, m = c.mechs.find((x) => x.uid === L.uid);
  if (!m || D.weapons.some((w) => baseId(w[0]) === 'MPL')) return null;
  const orig = (m.design ? m.design.weapons : MECHS[m.chassis].weapons).length;
  if (L.picker) return document.querySelector('.lab [data-go="pickst"][data-arg="MPL"]') ? { sel: '.lab [data-go="pickst"][data-arg="MPL"]' } : { sel: '.lab [data-go="ptab"][data-arg="store"]' };
  if (D.weapons.length < orig) return { sel: '.lab [data-go="add"]' };
  const [w, i] = D.weapons.map((x, k) => [x, k]).sort((a, b) => WEAPONS[a[0][0]].tons - WEAPONS[b[0][0]].tons)[0];
  if (L.loc !== w[1]) return { sel: `.lab .lbox[data-go="loc"][data-arg="${w[1]}"], .lab [data-go="loc"][data-arg="${w[1]}"]` };
  if (L.sel !== i) return { sel: `.lab [data-go="selw"][data-arg="${i}"]` };
  return { sel: '.lab [data-go="stow"]' };
}
// on the briefing: repair first if anything is damaged, then deploy
const deployStep = { title: 'Briefing and deploy', quiet: true,
  tip: () => (visible('[data-go="fixall"]:not([disabled])') ? 'Damaged: repair before you go' : 'Read the briefing, then tap Accept & deploy'),
  point: firstOf('[data-go="fixall"]:not([disabled])', '[data-go="launch"]') };

// ---------------------------------------------------------------- the missions
export const BOOT = [
  // ------------------------------------------------------------ 1
  {
    id: 'b1', title: 'KEYS TO THE COCKPIT', pay: 10000,
    reason: 'You signed up to be a MechWarrior. First you need a mech, and that means spending most of your money. Then walk it across the range to the far side. Nobody is shooting today.',
    learn: ['Buy your first mech in the Market', 'Move, zoom and tilt the camera', 'Walk and run, and what terrain costs'],
    prep: [
      { title: 'The Market', enter: onTab('market'), text: 'Everything you fight in is bought here. Light mechs are cheapest: the <b>Skitter</b> is fast, the <b>Grinder</b> brawls up close, the <b>Vesper</b> carries the most guns. Tap a picture for the full details.', point: () => ({ sel: '.cards.mkt .card' }), next: true },
      { title: 'Buy your first mech', text: (c) => `You have <b>${c.credits.toLocaleString()} cr</b>. Pick one you can afford and tap <b>Buy</b>. Whatever is left over pays for repairs and a pilot later.`, point: () => ({ sel: '.cards.mkt [data-go="buy"]:not([disabled])' }), until: (c) => owned(c).length >= 1 },
      { title: 'Off to the range', enter: (ui) => ui.hub('hangar'), text: 'Your mech is in the <b>Hangar</b> now, with its condition and repair costs. Time to take it out.', next: 'To the range ▸' },
    ],
    battle: {
      map: { size: [9, 13], seed: 7101, hills: 0.25, cover: 0.45 },
      objective: { type: 'breakthrough', needed: 1, maxTurns: 12 },
      enemies: [],
      steps: [
        { when: prompt('movement'), title: 'This is your mech', point: (co) => ({ unit: co.me().id }),
          text: (co) => `Your <b>${co.me().name}</b>, ${co.me().tons} tons. The <b>blue ring</b> means it is yours; the little arrow on the ring is the way it faces.`, next: true },
        { title: 'Look around', text: '<b>Drag</b> one finger to slide the view, <b>pinch</b> to zoom and <b>twist two fingers</b> to turn it. With a mouse: drag, scroll and right-drag. Give it a try.',
          until: (ctx, co) => co.cameraMoved(), next: 'Skip' },
        { title: 'Tilt the view', text: 'Put <b>two fingers</b> on the screen side by side and <b>slide them up</b> together. The view tilts so you look out across the battlefield. Handy for seeing how hills and woods line up between you and an enemy. With a mouse: hold the right button and drag up.',
          until: (ctx, co) => co.cameraTilted(-1), next: 'Skip' },
        { title: 'Back to the map', text: 'Now <b>slide two fingers down</b> to tilt back. Looking down from above is the easiest way to pick hexes. Tilt whenever you like during a battle.',
          until: (ctx, co) => co.cameraTilted(1) || co.app.view.rig.pitchGoal > 0.85, next: 'Skip' },
        { title: 'Your record card', point: () => ({ sel: '.ucard' }),
          text: 'The bottom panel is your mech\'s <b>record card</b>. The little figure shows armor on each part (green is healthy). <b>MP</b> is Walk / Run / Jump movement points: how far you can go this round.', next: true },
        { title: 'Walk north', guide: (co) => northward(co, 'walk'), point: moveFlow('walk', northward),
          text: 'Tap <b>WALK</b>, then the <b>gold hex</b>, then <b>MOVE ✓</b>. Each hex costs MP: <b>clear 1</b>, <b>woods and rough 2</b>, <b>+1 a level uphill</b>, and <b>turning costs 1</b> per hexside.',
          until: acted('move') },
        { when: prompt('movement'), title: 'A new round', point: () => ({ sel: '.phasepill' }),
          text: 'Every round: everyone moves, then everyone shoots, then heat cools off. With nobody to shoot at, the shooting part is skipped.', next: true },
        { title: 'Run', guide: (co) => northward(co, 'run'), point: moveFlow('run', northward),
          text: '<b>RUN</b> gives about half as many MP again, but only forwards. It makes you harder to hit, and your own shots harder too. Nobody is shooting today, so run: <b>RUN</b>, the gold hex, <b>MOVE ✓</b>.',
          until: acted('move') },
        { when: prompt('movement'), title: 'Leave the range', guide: (co) => northward(co, co.battle.ui?.mode === 'walk' ? 'walk' : 'run'), point: moveFlow(null, northward),
          text: 'Keep going: end a move on the <b>top row</b> (the north edge) and you are through. Walk, run, or jump if your mech has jump jets.',
          until: (ctx, co) => co.mine().some((u) => u.exited) },
      ],
    },
  },
  // ------------------------------------------------------------ 2
  {
    id: 'b2', title: 'LIVE FIRE', pay: 15000,
    reason: 'Now we see if you can hit anything. A Sentry turret is waiting on the gunnery range. It shoots back, but not well. Destroy it.',
    learn: ['Get into range with a clear view', 'Read hit chances', 'Fire, and finish the target'],
    battle: {
      map: { size: [9, 12], seed: 7202, hills: 0.2, cover: 0.35 },
      objective: { type: 'destroy', maxTurns: 14 },
      enemies: [{ chassis: 'sentry', at: { col: 4, row: 2 }, gunnery: 6, piloting: 6, name: 'Range Sentry' }],
      difficulty: 'recruit',
      steps: [
        { when: prompt('movement'), title: 'A Sentry turret', point: (co) => ({ unit: co.foe().id }),
          text: 'The <b>red ring</b> is an enemy: a <b>Sentry turret</b> with two medium lasers. It can\'t move, but it turns to fire in any direction, so you can\'t get behind it. Tap it any time to see its record card.', next: true },
        { title: 'Get in range', guide: (co) => shootFrom(co, 'walk', (c) => c.foe(), 4), point: moveFlow('walk', (co, m) => shootFrom(co, m, (c) => c.foe(), 4)),
          text: 'Every weapon has <b>short, medium and long</b> range. The closer you are, the easier the shot. You also need a clear <b>line of sight</b>: hills block it, and so does a thick stand of trees. Walk to the <b>gold hex</b>.',
          until: acted('move') },
        { when: prompt('weapons'), title: 'Hit chances', enter: (co) => co.selectAllWeapons(), point: firstOf('[data-act="weapon"]'),
          text: 'Each weapon shows its <b>chance to hit</b>. It depends on your pilot\'s <b>Gunnery</b>, the <b>range</b>, how you moved (<b>+1</b> walked, <b>+2</b> ran) and the target. A turret can\'t dodge, so it is a little easier. Tap a weapon to untick it.', next: true },
        { title: 'Fire!', point: firstOf('[data-act="fire"]'), text: 'Press <b>FIRE ✦</b>. All shots land at the end of the shooting phase, after everyone has declared.',
          until: acted('attack'), judge: fireJudge },
        { when: prompt('movement'), title: 'It shoots back', point: () => ({ sel: '.ucard' }),
          text: 'Turrets return fire: hits chip the armor on your record card. Keep shooting until it is destroyed: <b>wreck its core</b>, or <b>knock out both guns</b>. Standing still makes your own shots easier.', next: true },
      ],
    },
  },
  // ------------------------------------------------------------ 3
  {
    id: 'b3', title: 'HOT WORK', pay: 20000,
    reason: 'Two Sentries are covering the old quarry in the Ashen Wastes. Out there your heat sinks barely keep up. Fire everything every round and you will cook your own mech.',
    learn: ['Read the heat bar and the forecast', 'Keep heat under 8', 'Use hills and trees to block a line of fire'],
    battle: {
      map: { size: [11, 13], biome: 'volcanic', seed: 7303, hills: 0.55, cover: 0.3 },
      objective: { type: 'destroy', maxTurns: 16 },
      enemies: [{ chassis: 'sentry', at: { col: 2, row: 2 }, gunnery: 6, piloting: 6, name: 'Quarry Sentry A' }, { chassis: 'sentry', at: { col: 8, row: 3 }, gunnery: 6, piloting: 6, name: 'Quarry Sentry B' }],
      difficulty: 'recruit',
      steps: [
        { when: prompt('movement'), title: 'Hot ground', point: () => ({ sel: '.ucard .heatbar' }),
          text: 'This bar is <b>heat</b>. Moving and firing build it; your <b>heat sinks</b> remove some every round. Out here in the Ashen Wastes they remove <b>2 less</b> than usual.', next: true },
        { title: 'One at a time', point: (co) => ({ unit: co.foes()[0]?.id }),
          text: 'Two turrets, and both can shoot you if they can both see you. <b>Hills block a line of fire</b>, and so do trees between you and them. Try to fight from where only one of them can see you.', next: true },
        { when: prompt('weapons'), title: 'The heat forecast', enter: (co) => co.selectAllWeapons(), point: () => ({ sel: '.heatcast' }),
          text: 'Every weapon is ticked. This line is your <b>heat after this round</b>: heat now, plus weapons, minus heat sinks. Under it: what that heat will do to you next round.', next: true },
        { title: 'Stay under 8', point: () => ({ sel: '.ucard .heatbar' }),
          text: 'The heat scale: <b>5+</b> slows you, <b>8+</b> spoils your aim, <b>14+</b> can <b>shut you down</b>, <b>19+</b> can blow up your ammo.<br><br><b>Untick weapons</b> until the forecast is <b>under 8</b>, then <b>FIRE ✦</b>.',
          until: acted('attack'),
          judgeWhen: (ctx, co) => ctx.trigger === 'played' && ctx.events.some((e) => e.t === 'heat' && e.unit === co.me().id),
          judge: (ctx, co) => {
            const h = ctx.events.find((e) => e.t === 'heat' && e.unit === co.me().id);
            if (h.to < 8) return { good: true, title: `Heat ${h.to}: running cool`, text: `You built ${h.gen} heat and your sinks removed ${h.diss}, so you end on <b>${h.to}</b>: no penalties next round. Steady fire beats one huge volley and a shutdown.` };
            const shut = ctx.events.some((e) => e.t === 'shutdown' && e.unit === co.me().id);
            return { good: false, title: `Heat ${h.to}: too hot`, text: `You built ${h.gen} heat, your sinks removed ${h.diss}, leaving <b>${h.to}</b>.${shut ? ' <b>Your mech shut down</b>: it can\'t move or fire until it restarts.' : ''} Next round: <b>${heatEffects(h.to).join(', ') || 'penalties'}</b>. Fire fewer weapons, especially the hot ones (the <b>+H</b> number on each).` };
          } },
        { when: (ctx, co) => prompt('movement')(ctx) && co.me().heat >= 8, title: 'Cool off', point: () => ({ sel: '.ucard .heatbar' }),
          text: 'You are running hot. Walking builds less heat than running, and standing in <b>water</b> cools you faster. Skip a weapon or two this round and let the sinks catch up.', next: true },
      ],
    },
  },
  // ------------------------------------------------------------ 4
  {
    id: 'b4', title: 'PATCH JOB', pay: 10000,
    reason: 'That quarry left marks. No client hires a mech with holes in it, and a damaged mech starts its next fight damaged. Get it fixed.',
    learn: ['Damage stays until you repair it', 'Armor is cheap, structure costs more', 'Repair before a hard job'],
    prep: [
      { title: 'The Hangar', enter: onTab('hangar'), point: () => ({ sel: '.cscr .cards .card' }),
        text: 'Damage stays on a mech between battles. <b>Condition</b> is what is left. Outer <b>armor</b> is cheap to replace; <b>internal structure</b> (damage that got through the armor) costs more, and a <b>wrecked</b> mech costs a lot to rebuild.', next: true },
      { title: 'Repair', point: firstOf('[data-go="repairall"]', '[data-go="repair"]'),
        text: (c) => `Tap <b>Repair</b>. You have <b>${c.credits.toLocaleString()} cr</b>. You can also repair from the deploy screen just before a battle.`,
        until: (c, co) => repaired(c, co.K) },
      { title: 'Good as new', text: 'Fully repaired. Repair before every hard job; on an easy one you can sometimes risk going in scratched.', next: true },
    ],
  },
  // ------------------------------------------------------------ 5
  {
    id: 'b5', title: 'FIRST BLOOD', pay: 25000,
    reason: 'A raider in a Skitter has been hitting the supply road outside the camp. This one has a pilot, it moves and it shoots back. Bring it down.',
    learn: ['Initiative: who moves first', 'Facing, and thin rear armor', 'Torso twist, punches and kicks'],
    battle: {
      map: { size: [11, 13], seed: 7505, hills: 0.35, cover: 0.5 },
      objective: { type: 'destroy', maxTurns: 20 },
      enemies: [{ chassis: 'skitter', at: { col: 5, row: 1 }, gunnery: 5, piloting: 6, name: 'Raider Vosk' }],
      difficulty: 'recruit',
      steps: [
        { when: prompt('movement'), title: 'Initiative', point: () => ({ sel: '[data-act="initinfo"]' }),
          text: 'Every round both sides roll for <b>initiative</b>. The <b>loser moves first</b>, so the winner gets to see where you went. Shooting comes after everyone has moved.', next: true },
        { title: 'Watch your back', point: (co) => ({ unit: co.foe().id }),
          text: 'This pilot will try to get behind you: <b>rear armor is thin</b>. End every move <b>facing the enemy</b>. Your guns only fire into your front arc (the green lines when you move), so facing it also means shooting it.', next: true },
        { when: prompt('weapons'), title: 'Torso twist', point: firstOf('[data-act="twist"]'),
          text: 'If it slipped round your side, <b>TWIST</b> your torso one hexside to bring the torso guns round. Your legs stay where they are.', next: true },
        { when: prompt('physical'), title: 'Punch and kick', point: firstOf('[data-act="phys"]', '[data-act="physgo"]'),
          text: 'Right next to the enemy you can <b>punch</b> (needs arms, and an arm that did not fire) or <b>kick</b> (big damage, but a miss can knock <b>you</b> over).', next: true },
      ],
    },
  },
  // ------------------------------------------------------------ 6
  {
    id: 'b6', title: 'BIGGER GUNS', pay: 20000, gift: 'MPL',
    reason: 'A Citadel bunker covers the east road. Its armor is thick and your stock guns would take all day. The armoury has issued you a Medium Pulse Laser: fit it in the Mech Lab, then go and crack that bunker.',
    learn: ['Open the Mech Lab', 'Swap a weapon', 'Trade armor for firepower'],
    prep: [
      { title: 'A new gun', enter: onTab('armoury'), point: () => ({ sel: '.storebox' }),
        text: `The <b>Armoury</b> holds weapons that aren't fitted to a mech. You have a <b>Medium Pulse Laser</b>: ${WEAPONS.MPL.dmg} damage, easier to hit with than a normal laser, ${WEAPONS.MPL.tons} tons.`, next: true },
      { title: 'The Mech Lab', enter: onTab('hangar'), point: () => ({ sel: '[data-go="lab"]' }), text: 'Tap <b>🔧 Lab</b> on your mech.', until: () => has('.lab') },
      { title: 'Swap a gun', point: labPointer,
        text: 'Swap your lightest gun for the pulse laser. Follow the glow: tap the <b>body section</b>, tap the <b>weapon</b>, <b>⬇ To Armoury</b>, then <b>+ Add</b> and pick the <b>Medium Pulse Laser</b> from the Armoury tab.',
        until: (c, co) => co.labHas('MPL') },
      { title: 'Weight and slots', point: () => ({ sel: '.lab .lbar' }),
        text: 'Everything has a <b>weight</b> and takes <b>slots</b>. If you are over (red ✖ messages), drag the <b>Armor</b> slider left a little, or stow another small weapon. Less armor means more firepower, but you can take fewer hits.', next: true },
      { title: 'Apply the refit', point: () => (document.querySelector('.lab .lerr') ? { sel: '.lab [data-go="armfit"]' } : { sel: '.lab [data-go="apply"]' }),
        text: 'If you are overweight, tap the armor <b>fit</b> button to shed just enough armor. Then tap <b>Apply refit ▸</b>. The lab charges a little labour; parts from the Armoury are free.',
        until: (c, co) => countWeapon(c, 'MPL') > (co.base?.mpl ?? 0) },
    ],
    battle: {
      map: { size: [11, 13], biome: 'desert', seed: 7606, hills: 0.3, cover: 0.3 },
      objective: { type: 'destroy', maxTurns: 14 },
      enemies: [{ chassis: 'citadel', at: { col: 5, row: 2 }, gunnery: 8, piloting: 6, name: 'East Road Bunker', damage: { armor: { HD: 5, CT: 8, LT: 5, RT: 5 }, struct: { CT: 12 } } }], // a poorly crewed bunker: tough, but beatable by a light mech
      difficulty: 'recruit',
      steps: [
        { when: prompt('movement'), title: 'The Citadel', point: (co) => ({ unit: co.foe().id }),
          text: 'A <b>Citadel bunker</b>: thick armor, a heavy autocannon and two lasers. Its cannon hits hardest within 5 hexes. Your pulse laser is accurate: keep a steady stream of hits on it.', next: true },
        { when: prompt('weapons'), title: 'Your new gun', enter: (co) => co.selectAllWeapons(), point: firstOf('[data-act="weapon"]'),
          text: 'Find the <b>MD PULSE</b> in your weapon list: see how its hit chance beats your other lasers at the same range. Then <b>FIRE ✦</b>.', until: acted('attack') },
      ],
    },
  },
  // ------------------------------------------------------------ 7
  {
    id: 'b7', title: 'WINGMAN', pay: 30000, lance: 2,
    reason: 'Two Sentries guard a gate from opposite sides. One mech can\'t cover both. You need a second mech, and someone to fly it.',
    learn: ['Buy a second mech', 'Hire a pilot', 'Command two mechs and focus fire'],
    prep: [
      { title: 'A second mech', enter: onTab('market'), point: () => ({ sel: '.cards.mkt [data-go="buy"]:not([disabled])' }),
        text: (c) => `This job takes <b>two mechs</b>. You have <b>${c.credits.toLocaleString()} cr</b>: buy a second one. A light mech will do.`,
        until: (c) => owned(c).length >= 2 },
      { title: 'A pilot for it', enter: onTab('pilots'), point: () => ({ sel: '[data-go="hire"]:not([disabled])' }),
        text: 'Every mech needs a <b>pilot</b>: you can only send as many mechs as you have pilots. Hire one from the board. Lower <b>Gunnery</b> (G) hits more, lower <b>Piloting</b> (P) falls less; tap a name to see their skills.',
        until: (c) => c.pilots.length >= 2 },
    ],
    battle: {
      map: { size: [11, 13], seed: 7707, hills: 0.3, cover: 0.5 },
      objective: { type: 'destroy', maxTurns: 16 },
      enemies: [{ chassis: 'sentry', at: { col: 1, row: 2 }, gunnery: 5, piloting: 6, name: 'West Gate Sentry' }, { chassis: 'sentry', at: { col: 9, row: 2 }, gunnery: 5, piloting: 6, name: 'East Gate Sentry' }],
      difficulty: 'recruit',
      steps: [
        { when: prompt('movement'), title: 'Your lance', point: () => ({ sel: '.roster .rost' }),
          text: 'Top left is your <b>roster</b>: one row per mech. The game tells you which mech is up; tap a name (or the mech) to choose. Each moves and shoots on its own.', next: true },
        { when: prompt('weapons'), title: 'Focus fire', point: (co) => ({ unit: co.foes()[0]?.id }),
          text: 'Two mechs on the <b>same turret</b> kill it twice as fast, and a dead turret stops shooting. Pick one target and put both mechs on it.', next: true },
      ],
    },
  },
  // ------------------------------------------------------------ 8
  {
    id: 'b8', title: 'VETERANS', pay: 30000, lance: 2, lanceMin: 1,
    reason: 'A Spire missile tower covers the ridge road and it hits from 21 hexes. Your pilots have earned some experience. Spend it, then take the tower down.',
    learn: ['Pilots level up from fighting', 'Spend skill points', 'Seeker missiles and minimum range'],
    prep: [
      { title: 'Skill points', enter: onTab('pilots'), point: () => ({ sel: '[data-go="tree"]' }),
        text: 'Pilots earn <b>XP</b> in every battle, more for kills. Each level is a <b>skill point</b>. Open your own skill tree.',
        until: () => has('[data-go="learn"]') || has('[data-go="node"]') },
      { title: 'Pick a skill', point: firstOf('[data-go="learn"]:not([disabled])', '[data-go="node"].avail', '[data-go="node"]'),
        text: 'Three branches: <b>Gunnery</b> (hit more), <b>Piloting</b> (move and stay standing) and <b>Command</b> (heat and toughness). Against a long-range tower, <b>Steady Aim</b> or <b>Marksman</b> helps. Tap a glowing skill, then <b>Learn</b>.',
        until: (c, co) => skillCount(c) > (co.base?.skills ?? 0) },
    ],
    battle: {
      map: { size: [11, 15], seed: 7808, hills: 0.4, cover: 0.45 },
      objective: { type: 'destroy', maxTurns: 18 },
      enemies: [{ chassis: 'spire', at: { col: 5, row: 2 }, gunnery: 6, piloting: 6, name: 'Ridge Spire' }, { chassis: 'sentry', at: { col: 2, row: 4 }, gunnery: 6, piloting: 6, name: 'Ridge Sentry' }],
      difficulty: 'recruit',
      steps: [
        { when: prompt('movement'), title: 'Minimum range', point: (co) => ({ unit: co.foes().find((f) => f.chassis === 'spire')?.id }),
          text: '<b>Seeker missiles</b> fly 21 hexes but can\'t lock on at <b>6 hexes or less</b>. Hang back and the Spire rains missiles on you; run in close and it can barely touch you.', next: true },
      ],
    },
  },
  // ------------------------------------------------------------ 9
  {
    id: 'b9', title: 'GRADUATION', pay: 40000,
    reason: 'That\'s Boot Camp. From here you take real contracts, build up your lance and fight your faction\'s war. One last walk around the operations map before you go.',
    learn: ['Contracts and what they pay', 'Story missions', 'Where to look for your next goal'],
    prep: [
      { title: 'Contracts', enter: (ui) => ui.hub('contracts'), point: () => ({ sel: '.opins .opin' }),
        text: 'Each pin is a <b>contract</b>. <b>Easy</b> ones send light, poorly piloted enemies; <b>Standard</b> and <b>Hard</b> pay much more for tougher fights. Some come with <b>salvage</b>: claim a wreck afterwards. Not keen on the list? <b>Look for other work</b>.', next: true },
      { title: 'The story', point: () => ({ sel: '.opins .oflag' }),
        text: 'The <b>★ flags</b> are your faction\'s story missions. They pay big, some give you a free mech, and the first one opens when you own <b>3 mechs</b>.', next: true },
      { title: 'What next?', point: () => ({ sel: '.goalbar' }),
        text: 'This bar always tells you what to do next. Tap it to go there. Good hunting, MechWarrior.', next: 'Graduate ✓' },
    ],
  },
];
export const bootById = (id) => BOOT.find((b) => b.id === id);
export const BOOT_PAY = BOOT.reduce((s, b) => s + b.pay, 0);
// the screen steps for a mission, with the deploy step added when a battle follows
export const prepSteps = (b) => [...(b.prep || []), ...(b.battle ? [deployStep] : [])];
export { pointsFree, levelOf };
