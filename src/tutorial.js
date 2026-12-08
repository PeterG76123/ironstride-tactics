// Step-by-step training mission: a coach panel that explains each part of a
// turn and waits for the player to actually do it.
import { generateMap } from './engine/mapgen.js';
import { reachable, jumpTargets, getHex, arcOf, torsoFacing } from './engine/rules.js';
import { enemiesOf } from './engine/game.js';
import { distance } from './engine/hex.js';
import { TERRAIN } from './data/terrain.js';
import { play } from './audio.js';
import { esc } from './ui/hud.js';
import { gripHTML, refreshPeek } from './ui/drag.js';

export function trainingConfig() {
  return {
    seed: 24680,
    map: generateMap({ size: [11, 13], biome: 'temperate', seed: 3702, hills: 0.35, cover: 0.65 }),
    objective: { type: 'destroy', maxTurns: 25 },
    meta: { mode: 'training' },
    deploy: [[10, 11], [3, 4]],
    sides: [
      { name: 'You', colors: { primary: 0x283a6c, secondary: 0x1a1d26, accent: 0x2ef6ff }, units: [{ chassis: 'halberd', pilot: { name: 'Cadet', gunnery: 3, piloting: 4 } }] },
      { name: 'Sim Drone', ai: true, difficulty: 'recruit', colors: { primary: 0x8c2e1c, secondary: 0x2b2522, accent: 0xff3b5c }, units: [{ chassis: 'skitter', pilot: { name: 'Drone', gunnery: 6, piloting: 6 } }] },
    ],
  };
}

const me = (ctx) => ctx.state.units.find((u) => u.side === 0);
const foe = (ctx) => ctx.state.units.find((u) => u.side === 1);
const isPrompt = (ctx, phase) => ctx.trigger === 'prompt' && ctx.p && ctx.p.side === 0 && ctx.p.phase === phase;

// Best walk destination: cover, toward the enemy but not too close
function walkGuide(ctx) {
  const u = me(ctx), e = foe(ctx);
  if (!u || !e) return null;
  const { dests } = reachable(ctx.state, u, 'walk');
  let best = null, bs = -1e9;
  for (const [, nodes] of dests) {
    const n = nodes[0];
    if (n.q === u.q && n.r === u.r) continue;
    const h = getHex(ctx.state.map, n.q, n.r);
    const d = distance(n, e);
    const s = (TERRAIN[h.t].woods || 0) * 1.5 + h.e * 0.5 - Math.max(d, 4) - (TERRAIN[h.t].water ? 3 : 0);
    if (s > bs) { bs = s; best = n; }
  }
  return best;
}
// Jump target near the enemy, preferring its rear arc
function jumpGuide(ctx) {
  const u = me(ctx), e = foe(ctx);
  if (!u || !e) return null;
  let best = null, bs = -1e9;
  for (const t of jumpTargets(ctx.state, u).values()) {
    const d = distance(t, e);
    if (d < 1) continue;
    const arc = arcOf(torsoFacing(e), e, t);
    const s = (arc === 'rear' ? 6 : arc === 'front' ? 0 : 3) - Math.abs(d - 1.5) * 1.5;
    if (s > bs) { bs = s; best = t; }
  }
  return best;
}

const STEPS = [
  { show: (c) => isPrompt(c, 'movement'), title: 'Welcome, Cadet',
    text: 'This is the training simulator. You pilot a <b>Halberd</b>, a 45-ton mech with jump jets. Your opponent is a <b>Skitter</b> scout drone to the north (marked in gold).',
    guide: (c) => foe(c), done: 'next' },
  { show: () => true, title: 'Camera',
    text: '<b>Drag</b> to pan, <b>pinch</b> to zoom, and <b>twist two fingers</b> to rotate. With a mouse: drag, scroll wheel, right-drag. <b>Tap any mech</b> to inspect it.', done: 'next' },
  { show: () => true, title: 'Your record card',
    text: 'The bottom panel is your mech. The silhouette shows armor on each body location (green is healthy). <b>MP</b> lists Walk / Run / Jump movement points. The striped bar is <b>heat</b>.', done: 'next' },
  { show: () => true, title: 'How a turn works',
    text: 'Every turn has four phases: <b>Movement</b>, <b>Weapon Attacks</b>, <b>Physical Attacks</b> and <b>Heat</b>. Both sides roll 2 dice for <b>initiative</b>. The loser moves first, so the winner can react to them.', done: 'next' },
  { show: () => true, title: 'Movement points (MP)',
    text: 'The <b>WALK</b>, <b>RUN</b> and <b>JUMP</b> buttons show your MP. Every hex costs MP: <b>clear 1</b>, rough or light woods <b>2</b>, heavy woods <b>3</b>, water more, and <b>+1 per level climbed</b>. <b>Turning costs 1 MP per hexside.</b> Running gives more MP but only goes forwards; walking can also back up.', done: 'next' },
  { show: () => true, title: 'Facing and firing arcs',
    text: 'The arrow on your ring shows which way you face. You can only shoot inside the <b>green lines</b> in front of you (arm weapons also reach the sides, shown in <b>amber</b>). Your <b>rear armor is thin</b>: never show the enemy your back.', done: 'next' },
  { show: (c) => isPrompt(c, 'movement'), title: 'Move',
    text: 'Tap <b>WALK</b> if it isn\'t lit, then tap the <b>gold hex</b> (woods make you harder to hit). Now set your facing with <b>◀ TURN / TURN ▶</b> or <b>FACE ENEMY</b>: each round costs 1 MP, and the panel shows how many MP you have left. Then press <b>MOVE ✓</b>.',
    guide: walkGuide, pulse: ['[data-act="mode"][data-arg="walk"]', '[data-act="faceenemy"]', '[data-act="confirm"]'],
    done: (c) => c.trigger === 'action' && c.action.type === 'move' },
  { show: (c) => isPrompt(c, 'weapons'), title: 'Weapon attacks',
    text: 'Everyone has moved. Your target is locked (red). Each weapon shows its <b>chance to hit</b>: you must roll the target number or higher on 2 dice. Range, movement on both sides and woods all change it.',
    guide: (c) => foe(c), done: 'next' },
  { show: () => true, title: 'Mind the heat',
    text: 'Every weapon adds heat. <b>Heat after</b> shows where you\'ll end up after your heat sinks work. Above 8 your aim suffers. At 14+ you risk shutting down.', done: 'next' },
  { show: (c) => isPrompt(c, 'weapons'), title: 'Fire!',
    text: 'Tap weapons to toggle them, then press <b>FIRE ✦</b>. Both sides\' attacks are resolved together at the end of the phase.',
    pulse: ['[data-act="fire"]'], done: (c) => c.trigger === 'action' && c.action.type === 'attack' },
  { show: (c) => isPrompt(c, 'physical'), optional: true, title: 'Up close',
    text: 'You\'re next to the enemy, so you can <b>punch</b> (with arms that didn\'t fire) or <b>kick</b>. Kicks hit hard and can knock the target over, but a miss may knock <b>you</b> down.',
    done: (c) => c.trigger === 'action' && c.action.type === 'physical' },
  { show: (c) => isPrompt(c, 'movement') && c.state.turn >= 2, title: 'Damage report',
    text: 'Hits strike random locations depending on which side they hit. Damage strips <b>armor</b> first, then <b>internal structure</b>, and may cause <b>critical hits</b>: wrecked weapons, ammo explosions, engine damage. Open the <b>combat log ≡</b> any time to see every roll.',
    pulse: ['[data-act="log"]'], done: 'next' },
  { show: () => true, title: 'Heat phase',
    text: 'At the end of each round your heat sinks shed heat. Moving builds heat too (walk +1, run +2, jump +1 per hex, at least 3). Standing in water cools you faster.', done: 'next' },
  { show: (c) => isPrompt(c, 'movement'), title: 'Turning around',
    text: 'Plan your MP: you can walk past an enemy and still <b>turn back to face it</b>, as long as you save 1 MP per hexside of turning. If you run out, the TURN buttons stop and tell you. Tap a hex you <b>can\'t</b> reach and the game explains why.', done: 'next' },
  { show: (c) => isPrompt(c, 'movement'), title: 'Jump jets',
    text: 'Tap <b>JUMP</b> and land on the gold hex near the Skitter, ideally <b>behind it</b>, where its armor is thinnest. Jumping ignores terrain and you <b>land facing any direction for free</b>, so turn to face the enemy. It makes you very hard to hit, but your own shots get +3 harder.',
    guide: jumpGuide, pulse: ['[data-act="mode"][data-arg="jump"]', '[data-act="confirm"]'],
    done: (c) => c.trigger === 'action' && c.action.type === 'move' },
  { show: (c) => isPrompt(c, 'weapons'), title: 'Torso twist',
    text: 'If the enemy is outside your green lines, use <b>◀ TWIST LEFT / TWIST RIGHT ▶</b> to turn your torso one hexside and swing the arc onto it. Arm weapons also fire to their own side (amber). Then fire!',
    pulse: ['[data-act="twist"]'], done: (c) => c.trigger === 'action' && c.action.type === 'attack' },
  { show: (c) => isPrompt(c, 'movement') || isPrompt(c, 'weapons'), title: 'On your own',
    text: 'That\'s the core of mech combat. <b>Finish off the Skitter!</b> Tip: <b>Next ▸</b> cycles your units in bigger battles, and the ☰ menu has options and the full rules.', done: 'next' },
];

export class Tutorial {
  constructor(app) {
    this.app = app;
    this.i = 0;
    this.shown = false;
    this.el = document.createElement('div');
    this.el.className = 'coach panel';
    this.el.dataset.drag = 'up';
    this.el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-coach]');
      if (!b) return;
      if (b.dataset.coach === 'next') { play('ui'); this.advance(); this.check(this.lastCtx); }
      if (b.dataset.coach === 'hide') { this.el.classList.toggle('min'); }
      if (b.dataset.coach === 'skip') { play('uiBack'); this.i = STEPS.length; this.render(null); }
    });
    document.getElementById('app').appendChild(this.el);
    this.pulseStyle = document.createElement('style');
    document.head.appendChild(this.pulseStyle);
    this.render(null);
  }
  destroy() {
    this.el.remove();
    this.pulseStyle.remove();
    this.app.board.setGuide(null);
  }
  advance() { this.i++; this.shown = false; this.render(null); }
  check(ctx) {
    if (!ctx) return;
    this.lastCtx = ctx;
    let guard = 0;
    while (this.i < STEPS.length && guard++ < 20) {
      const s = STEPS[this.i];
      if (!this.shown) {
        if (s.show(ctx)) { this.shown = true; this.render(s, ctx); play('select'); }
        else if (s.optional && STEPS.slice(this.i + 1).some((n) => n.show(ctx))) { this.i++; continue; }
        else return;
      }
      if (s.done === 'next') return;
      if (s.done(ctx)) { this.advance(); continue; }
      // keep the guide fresh (positions change as things move)
      if (s.guide && ctx.trigger === 'prompt') this.setGuide(s, ctx);
      return;
    }
  }
  setGuide(s, ctx) {
    const g = s.guide ? s.guide(ctx) : null;
    this.app.board.setGuide(g ? g.q : null, g ? g.r : null);
  }
  render(s, ctx) {
    this.pulseStyle.textContent = s?.pulse ? s.pulse.map((sel) => `#hud ${sel}`).join(',') + '{animation:tutPulse 1s ease-in-out infinite;}' : '';
    if (ctx) this.setGuide(s, ctx); else if (!s) this.app.board.setGuide(null);
    if (!s) {
      if (this.i >= STEPS.length) { this.el.classList.add('hidden'); return; }
      this.el.innerHTML = '';
      this.el.classList.add('hidden');
      return;
    }
    this.el.classList.remove('hidden', 'min');
    const n = this.i + 1;
    this.el.innerHTML = `<div class="row between"><span class="label">Training · ${n}/${STEPS.length}</span><span><button class="btn small" data-coach="hide">–</button> <button class="btn small" data-coach="skip">Skip</button></span></div>
      <div class="ct neon">${esc(s.title)}</div>
      <div class="cx">${s.text}</div>
      ${s.done === 'next' ? '<div class="actions"><button class="btn small primary" data-coach="next">Got it ▸</button></div>' : '<div class="hint">Do it on the board to continue.</div>'}${gripHTML()}`;
    refreshPeek(this.el);
  }
}
