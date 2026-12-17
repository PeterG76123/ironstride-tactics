// Third-party asset manifest. See CREDITS (in-game Credits screen) for licenses.
// Mech bodies: Quaternius "Animated Mech Pack" + "Ultimate Space Kit" mechs (all CC0, all animated).
// Tiles/nature: Kenney Hexagon Kit + Nature Kit (CC0). FX: Kenney Particle Pack (CC0).
export const MECH_BODIES = {
  // chassis: { model, tint (0..1 how much faction colour to blend), scaleX for bulk }
  skitter: { model: 'leela', wide: 0.9 },
  needle: { model: 'grinder', wide: 1.0, armUp: 0.6 }, // the GRD-30 Grinder, built in code: render/grinder.js (replaced the downloaded Needle)
  breacher: { model: 'breacher', wide: 1.0, armUp: 0.72 }, // BRC-30 Breacher, a four-legged robot-dog walker built in code: render/breacher.js
  vesper: { model: 'george', wide: 0.95 },
  halberd: { model: 'cloudburst', wide: 1.0, armUp: 0.78 }, // the CLD-65 Cloudburst, built in code: render/cloudburst.js (replaced the downloaded Halberd; Ravager still uses mike)
  bounder: { model: 'bounder', wide: 1.0 }, // built in code: render/bounder.js
  rampart: { model: 'rampart', wide: 1.05, size: 0.9, armUp: 0.4 }, // built in code: render/rampart.js (tracked); drawn 10% under its tonnage, it read too big
  hammerfall: { model: 'hammerfall', wide: 1.1, size: 1.15, armUp: 0.55 }, // built in code: render/hammerfall.js; stands taller than its tonnage
  glint: { model: 'glint', wide: 1.0, armUp: 0.45 }, // built in code: render/glint.js
  drifter: { model: 'drifter', wide: 1.0, armUp: 0.43 }, // built in code: render/drifter.js (wheeled)
  arbiter: { model: 'arbiter', wide: 1.0, armUp: 0.74 }, // built in code: render/arbiter.js; guns ride high on the hull
  mantis: { model: 'mastiff', wide: 1.0, armUp: 0.55 }, // the MST-55 Mastiff, built in code: render/mastiff.js (replaced the downloaded Mantis)
  bastion: { model: 'stan', wide: 1.05 },
  warden: { model: 'frog', wide: 1.1 },
  ridgeback: { model: 'ridgeback', armUp: 0.68 }, // RDG-75 Ridgeback, built in code: render/ridgeback.js
  ravager: { model: 'mike', wide: 1.18 },
  monolith: { model: 'telson', size: 0.7, armUp: 0.42 }, // the TLS-90 Telson scorpion, built in code: render/telson.js (replaced the downloaded Monolith); long and low, so drawn smaller than its tonnage
  sentry: { model: 'sentry', size: 0.68, armUp: 0.6 }, // fixed turrets, built in code: render/turrets.js
  spire: { model: 'spire', size: 0.95, armUp: 0.85 },
  citadel: { model: 'citadel', size: 0.4, armUp: 0.6 },
  juggernaut: { model: 'thresher', armUp: 0.58 }, // the THR-100 Thresher, built in code: render/thresher.js (replaced the downloaded Juggernaut; Bastion still uses stan)
};
// how much generated grime and rust each body gets (Skitter/Vesper's textures already have it)
export const WEATHER = { leela: 0, george: 0, mike: 0.75, stan: 0.75, grinder: 1.2, mastiff: 1.15, breacher: 1.1, cloudburst: 0.9, telson: 1.1, thresher: 1.0, ridgeback: 0.35, sentry: 0.45, spire: 0.45, citadel: 0.5 }; // rustier than most (the Cloudburst's camouflage carries some wear of its own)
export const weatherOf = (model) => WEATHER[model] ?? 1;
export const ANIMATED = new Set(['leela', 'george', 'mike', 'stan']); // use separate texture files

export const MANIFEST = {
  models: {
    leela: { url: 'mechs/leela.glb', height: 1, tex: 'mechs/leela.jpg' },
    george: { url: 'mechs/george.glb', height: 1, tex: 'mechs/george.jpg' },
    mike: { url: 'mechs/mike.glb', height: 1, tex: 'mechs/mike.jpg' },
    stan: { url: 'mechs/stan.glb', height: 1, tex: 'mechs/stan.jpg' },
    frog: { url: 'mechs2/frog.glb', height: 1 },
    // hex tiles (pointy-top, 1.0 across flats; rotated/scaled in board.js)
    't-grass': { url: 'tiles/grass.glb', raw: true },
    't-forest': { url: 'tiles/grass-forest.glb', raw: true },
    't-sand': { url: 'tiles/sand.glb', raw: true },
    't-sandrocks': { url: 'tiles/sand-rocks.glb', raw: true },
    't-desert': { url: 'tiles/sand-desert.glb', raw: true },
    't-stone': { url: 'tiles/stone.glb', raw: true },
    't-stonerocks': { url: 'tiles/stone-rocks.glb', raw: true },
    't-dirt': { url: 'tiles/dirt.glb', raw: true },
    't-water': { url: 'tiles/water.glb', raw: true },
    't-waterrocks': { url: 'tiles/water-rocks.glb', raw: true },
    // props
    tree: { url: 'nature/tree_default.glb', height: 0.85 },
    tree2: { url: 'nature/tree_oak.glb', height: 0.8 },
    tree_dark: { url: 'nature/tree_detailed_dark.glb', height: 0.95 },
    tree_snow: { url: 'nature/tree_pineTallA.glb', height: 1.0 },
    tree_snow2: { url: 'nature/tree_pineRoundA.glb', height: 0.8 },
    pine: { url: 'nature/tree_pineDefaultA.glb', height: 0.9 },
    cactus: { url: 'nature/cactus_tall.glb', height: 0.6 },
    cactus2: { url: 'nature/cactus_short.glb', height: 0.35 },
    tree_dead: { url: 'nature/stump_old.glb', height: 0.25 },
    log: { url: 'nature/log.glb', height: 0.15 },
    rock: { url: 'nature/rock_largeA.glb', height: 0.28 },
    rock2: { url: 'nature/rock_largeC.glb', height: 0.3 },
    rock_tall: { url: 'nature/rock_tallA.glb', height: 0.55 },
  },
  textures: {
    sky: { url: 'sky/night.jpg', equirect: true },
    'cm-snow': { url: 'tiles/Textures/colormap-snow.png', tile: true },
    'cm-verdant': { url: 'tiles/Textures/colormap-verdant.png', tile: true },
    'cm-desert': { url: 'tiles/Textures/colormap-desert.png', tile: true },
    'cm-ash': { url: 'tiles/Textures/colormap-ash.png', tile: true },
    'cm-city': { url: 'tiles/Textures/colormap-city.png', tile: true },
    glow: { url: 'fx/light_01.png' },
    flare: { url: 'fx/flare_01.png' },
    spark: { url: 'fx/spark_01.png' },
    smoke: { url: 'fx/smoke_04.png' },
    fire: { url: 'fx/fire_01.png' },
    muzzle: { url: 'fx/muzzle_02.png' },
    ring: { url: 'fx/circle_05.png' },
    scorch: { url: 'fx/scorch_01.png' },
    reticle: { url: 'fx/reticle_1.png' },
    leela: { url: 'mechs/leela.jpg', mech: true },
    george: { url: 'mechs/george.jpg', mech: true },
    mike: { url: 'mechs/mike.jpg', mech: true },
    stan: { url: 'mechs/stan.jpg', mech: true },
  },
};

const S = 'assets/sfx/';
const X = 'assets/sfx2/';
const v = (name, n) => Array.from({ length: n }, (_, i) => `${X}${name}_${i + 1}.wav`);
// name -> urls, or { urls, gain }. Combat sounds: see CREDITS for sources.
export const SOUNDS = {
  laserS: v('laserS', 3), laserM: v('laserM', 3), laserL: v('laserL', 2), pulse: v('pulse', 1),
  ion: v('ion', 3), rail: v('rail', 2), mg: { urls: v('mg', 1), gain: 0.8 },
  acS: v('acS', 3), acM: v('acM', 2), acL: v('acL', 3), acXL: v('acXL', 2),
  rocket: v('rocket', 2), lrm: v('lrm', 1), flame: v('flame', 1), jumpStart: v('jump', 2),
  expS: v('expS', 3), expL: v('expL', 3), ammoBoom: v('boom', 3), boom: v('boom', 3),
  hit: v('hit', 6), hitArmor: { urls: v('hit', 6), gain: 0.6 },
  step: { urls: v('step', 4), gain: 0.7 }, stepHeavy: { urls: [...v('stomp', 1), ...v('step', 4)], gain: 0.9 },
  servo: { urls: v('servo', 3), gain: 0.6 }, stand: v('stand', 1),
  shutdown: v('shutdown', 2), startup: v('startup', 2), alarm: { urls: v('alarm', 2), gain: 0.55 }, heatwarn: v('heat', 1),
  dice: { urls: v('dice', 3), gain: 0.8 },
  // mech falling over, per weight class: grinding steel as it topples, then the crash (tools/make-fall-sfx.py)
  // louder as they get heavier
  ...Object.fromEntries([['Light', 0.55, 0.5], ['Medium', 0.75, 0.65], ['Heavy', 0.95, 0.8], ['Assault', 1.2, 0.95]].flatMap(([c, gf, gg]) => [['fall' + c, { urls: v('fall' + c, 3), gain: gf }], ['grind' + c, { urls: v('grind' + c, 2), gain: gg }]])),
  ui: [S + 'click_001.ogg', S + 'click_002.ogg'],
  select: [S + 'select_001.ogg', S + 'select_002.ogg'],
  confirm: [S + 'confirmation_001.ogg', S + 'confirmation_002.ogg'],
  uiBack: [S + 'back_001.ogg'],
  error: [S + 'error_001.ogg'],
  crit: [S + 'glitch_001.ogg', S + 'glitch_002.ogg'],
  phase: [S + 'maximize_001.ogg'],
  toggle: [S + 'toggle_001.ogg', S + 'switch_002.ogg'],
  tick: [S + 'tick_001.ogg'],
};
// Radio voice lines (generated with Windows text-to-speech, radio-processed): name -> variant count
const VOICE_COUNTS = { kclimb: 8, kckill: 7, alpha: 1, damage: 2, defeat: 1, enemydown: 1, fire: 5, heat: 1, hold: 2, holdfire: 2, initlose: 1, initwin: 1, jump: 2, kill: 3, lost: 2, melee: 2, move: 5, run: 2, select: 4, shutdown: 1, stand: 1, training: 1, victory: 1 };
export const VOICES = Object.fromEntries(Object.entries(VOICE_COUNTS).map(([k, n]) => ['v_' + k, Array.from({ length: n }, (_, i) => `assets/voice/${k}_${i + 1}.wav`)]));
// title and menus: Iron Menu; battles pick one of: Iron Clash, Pending Doom (battle version), Hydraulic Hiss, Pending Doom
export const MUSIC_FILES = { 0: 'assets/music/iron-menu.m4a', 4: 'assets/music/iron-menu.m4a', 1: 'assets/music/iron-clash.m4a', 2: 'assets/music/pending-doom-battle.m4a', 3: 'assets/music/hydraulic-hiss.m4a', 7: 'assets/music/pending-doom.m4a', 5: 'assets/music/victory.ogg' };

export const CREDITS = [
  { what: 'Weapon, upgrade and skill icons (game-icons.net)', who: 'Lorc, Delapouite & contributors', lic: 'CC-BY 3.0', url: 'https://game-icons.net' },
  { what: 'Animated mech models (Leela, George, Mike, Stan)', who: 'Quaternius', lic: 'CC0', url: 'https://quaternius.com' },
  { what: 'Animated mechs from the Ultimate Space Kit', who: 'Quaternius', lic: 'CC0', url: 'https://poly.pizza/bundle/Ultimate-Space-Kit-YWh743lqGX' },
  { what: 'Hexagon Kit, Nature Kit, Particle Pack, Crosshair Pack, Interface Sounds, Music Jingles', who: 'Kenney (kenney.nl)', lic: 'CC0', url: 'https://kenney.nl' },
  { what: 'Ground and rock textures (Ground037, Rock051)', who: 'ambientCG', lic: 'CC0', url: 'https://ambientcg.com' },
  { what: 'Night sky HDRI "Kloppenheim 02 (Pure Sky)"', who: 'Poly Haven', lic: 'CC0', url: 'https://polyhaven.com' },
  { what: 'Space skybox "kurt"', who: 'Calinou', lic: 'CC0', url: 'https://opengameart.org/content/kurt' },
  { what: 'Sci-Fi Pack Vol 1 (energy shots, plasma, charge, boost, power, mechanism sounds)', who: 'JC Sounds', lic: 'CC-BY 4.0', url: 'https://opengameart.org/content/jc-sounds-sci-fi-pack-vol-1' },
  { what: '"Tesla coil powered death ray", "Big low frequency explosion boom"', who: 'Hansjörg Malthaner (Varkalandar)', lic: 'CC-BY 4.0', url: 'http://opengameart.org/users/varkalandar' },
  { what: 'Chaingun shots, projectile launches, 2 high quality explosions', who: 'Michel Baradari (apollo-music.de)', lic: 'CC-BY 3.0', url: 'https://opengameart.org/users/qubodup' },
  { what: '3 Background Crash Explosion Bangs', who: "Copyright 2012 Iwan 'qubodup' Gabovitch (qubodup.net)", lic: 'CC-BY 3.0', url: 'https://opengameart.org/content/3-background-crash-explosion-bang-sounds' },
  { what: 'Robotic mechanic step sounds', who: 'Lee Barkovich (submitted by qubodup)', lic: 'CC-BY 3.0', url: 'https://opengameart.org/content/robotic-mechanic-step-sounds' },
  { what: 'Doomsday Laser Cannon', who: 'TAD', lic: 'CC0', url: 'https://opengameart.org/content/doomsday-laser-cannon-sound-effect' },
  { what: 'Laser weapon burst fire', who: 'celestialghost8', lic: 'CC0', url: 'https://opengameart.org/content/laser-weapon-burst-fire' },
  { what: 'Electricity Game Sound Pack', who: 'faxcorp', lic: 'CC0', url: 'https://opengameart.org/content/electricity-game-sound-pack' },
  { what: '25 CC0 bang SFX; 75 CC0 breaking/falling/hit SFX', who: 'rubberduck', lic: 'CC0', url: 'https://opengameart.org/users/rubberduck' },
  { what: 'Tiny Naval Battle Sounds Set, Rocket launch, Impact, Metal Clang (PSIndustrializer)', who: 'qubodup', lic: 'CC0', url: 'https://opengameart.org/users/qubodup' },
  { what: 'Mechanical Explosion', who: 'Spring Spring', lic: 'CC0', url: 'https://opengameart.org/content/mechanical-explosion' },
  { what: 'Machine shutting down', who: 'Cough-E', lic: 'CC0', url: 'https://opengameart.org/content/machine-shutting-down' },
  { what: 'Boost / thruster', who: 'EZduzziteh', lic: 'CC0', url: 'https://opengameart.org/content/boost-or-launch-or-thruster-sound-effect' },
  { what: 'Casino Audio (dice)', who: 'Kenney', lic: 'CC0', url: 'https://kenney.nl' },
  { what: 'Blowtorch, evacuation alarm, falling steel bars', who: 'Joseph Sardin (BigSoundBank)', lic: 'CC0', url: 'https://bigsoundbank.com' },
  { what: 'Music: "Iron Menu" (title and menus); "Iron Clash", "Pending Doom", "Pending Doom" (battle version) and "Hydraulic Hiss" (battles)', who: 'IRONSTRIDE TACTICS', lic: '', url: '' },
  { what: 'Radio voice lines (generated with the Windows text-to-speech voice David, radio-processed)', who: 'IRONSTRIDE TACTICS', lic: '', url: '' },
  { what: 'QR code libraries: qrcode, jsQR', who: 'Ryan Day; Cosmo Wolfe', lic: 'MIT; Apache-2.0', url: 'https://www.npmjs.com/package/jsqr' },
  { what: 'Orbitron and Rajdhani fonts', who: 'Matt McInerney / Indian Type Foundry', lic: 'SIL OFL 1.1', url: 'https://fonts.google.com' },
  { what: 'Game design, code, synthesized music and fallback art', who: 'IRONSTRIDE TACTICS', lic: '', url: '' },
];
