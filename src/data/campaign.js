// Short linked campaign. Setting, factions and characters come from IRONSTRIDE.
// Damage carries over between missions (armor is repaired, structure only partly),
// pilots gain experience, and each victory adds salvage to the hangar.
export const FACTIONS = {
  cinder: {
    id: 'cinder', name: 'The Cinder Host', short: 'CINDER HOST', motto: 'What burns, endures.',
    colors: { primary: 0x8c2e1c, secondary: 0x2b2522, accent: 0xff9a3c, css: '#ff8a3c' },
    blurb: 'Raiders and duelists of the founding fleet, sworn to Warlord Kaeda Thorne. The Host means to take every starglass field on Veyra.',
    commander: 'Warlord Kaeda Thorne',
    pilots: [
      { name: 'Vex Marrow', gunnery: 4, piloting: 5 },
      { name: 'Brann Holt', gunnery: 4, piloting: 4 },
      { name: 'Ilka Sorne', gunnery: 3, piloting: 5 },
      { name: 'Tamsin Drey', gunnery: 4, piloting: 5 },
    ],
    start: ['needle', 'vesper', 'halberd', 'bastion'],
  },
  argent: {
    id: 'argent', name: 'The Argent Court', short: 'ARGENT COURT', motto: 'Steel without stain.',
    colors: { primary: 0x9ba6b2, secondary: 0x283a6c, accent: 0x5cc8ff, css: '#5cc8ff' },
    blurb: 'Keepers of the old charter, ruled by mech knights under Lord-Marshal Ilsabet Corvane. The Court means to drive the Host from Veyra for good.',
    commander: 'Lord-Marshal Ilsabet Corvane',
    pilots: [
      { name: 'Sir Aldric Venn', gunnery: 4, piloting: 5 },
      { name: 'Dame Oriel Hask', gunnery: 3, piloting: 5 },
      { name: 'Squire Pell Iver', gunnery: 4, piloting: 4 },
      { name: 'Sir Cato Leng', gunnery: 4, piloting: 5 },
    ],
    start: ['skitter', 'halberd', 'mantis', 'warden'],
  },
};

export const ENEMY_NAMES = {
  cinder: ['Ashborn Kael', 'Flamecaller Yris', 'Warrior Dunmo', 'Ember Lord Saska', 'Pyre Captain Orvo', 'Warrior Tull', 'Ashborn Fenn', 'Flamecaller Rhee'],
  argent: ['Knight Halvard', 'Squire Benna', 'Knight-Errant Lisk', 'Dame Corra', 'Knight-Captain Voss', 'Squire Tavi', 'Paladin Merrow', 'Sir Edric Lane'],
};

const e = (chassis, gunnery = 4, piloting = 5, name) => ({ chassis, gunnery, piloting, name });

export const CAMPAIGNS = {
  cinder: {
    enemy: 'argent',
    prologue: `VEYRA, 3147.\n\nThe starglass war has ground on for a season. Warlord Thorne has given you command of a lance and a single order: break the Argent Court's hold on the frontier.\n\nFive engagements stand between the Host and the Crown Fields. Win them, and Veyra burns in our colors.`,
    missions: [
      {
        id: 'c1', title: 'EMBERS', location: 'Harrow Valley', biome: 'temperate', size: 'small', seed: 3101,
        briefing: 'An Argent scout lance is mapping Harrow Valley for their supply columns. Find them and burn them down. None of them reports back.\n\nThey are light and fast. Make every shot count, and use the woods to break their line of sight.',
        objective: { type: 'destroy', maxTurns: 25 }, enemies: [e('skitter', 5, 5), e('needle', 5, 5), e('vesper', 4, 5)],
        reward: 'mantis',
      },
      {
        id: 'c2', title: 'ASHFALL', location: 'The Ashen Wastes, Kiln Ridge', biome: 'volcanic', size: 'medium', seed: 3202,
        briefing: 'Our dropship is down on Kiln Ridge with a cracked core, and an Argent strike lance is closing in. Hold the ridge until the recovery crews finish.\n\nSurvive 8 rounds. The wastes run hot, so watch your heat scale and stay out of the magma flows.',
        objective: { type: 'survive', turns: 8 }, enemies: [e('warden', 4, 5), e('halberd', 4, 5), e('mantis', 4, 5), e('needle', 4, 4)],
        reward: 'warden',
      },
      {
        id: 'c3', title: 'COLD IRON', location: 'Hollowfrost Glacier', biome: 'arctic', size: 'medium', seed: 3303,
        briefing: 'The Court has walled off the glacier pass and dug turrets into the ice. We go through it.\n\nGet at least two of your mechs off the NORTH edge of the map within 14 rounds. Killing the defenders is optional. The cold keeps your heat sinks working well past their rating, so fire freely.',
        objective: { type: 'breakthrough', needed: 2, maxTurns: 14 }, enemies: [e('bastion', 4, 5), e('halberd', 4, 5), e('vesper', 4, 4), e('skitter', 4, 4), e('sentry', 5, 6, 'Pass Sentry'), e('spire', 5, 6, 'Pass Spire')],
        reward: 'ravager',
      },
      {
        id: 'c4', title: 'GLASSFIRE', location: 'The Glass Desert', biome: 'desert', size: 'large', seed: 3404,
        briefing: 'Knight-Captain Voss leads the Court\'s heavy lance out of the glass desert to retake the starglass refinery. Meet them in the open and grind them down.\n\nThe desert offers little cover and the heat is brutal. Every hill matters.',
        objective: { type: 'destroy', maxTurns: 25 }, enemies: [e('monolith', 4, 5, 'Knight-Captain Voss'), e('warden', 4, 5), e('mantis', 4, 4), e('needle', 4, 4)],
        reward: 'monolith',
      },
      {
        id: 'c5', title: 'CROWN OF ASH', location: 'The Crown Fields Arcology', biome: 'city', size: 'large', seed: 3505,
        briefing: 'Lord-Marshal Ilsabet Corvane herself holds the Crown Fields in her Juggernaut, with the last of the Argent knights at her side.\n\nDestroy her lance, and Veyra belongs to the Host.',
        objective: { type: 'destroy', maxTurns: 30 }, enemies: [e('juggernaut', 3, 4, 'Lord-Marshal Corvane'), e('ravager', 4, 5), e('warden', 4, 5), e('bastion', 4, 5)],
        reward: null,
      },
    ],
    epilogue: 'The Lord-Marshal\'s Juggernaut lies broken in the arcology ruins. The Court sues for terms, and the starglass fields burn in Cinder colors.\n\nWarlord Thorne names you Ember Lord. For now, Veyra is quiet.',
  },
  argent: {
    enemy: 'cinder',
    prologue: `VEYRA, 3147.\n\nThe Cinder Host raids our frontier with impunity. Lord-Marshal Corvane has given you a knight's lance and a charge: drive the raiders back into the wastes.\n\nFive battles stand between the Court and peace. Fight them with honor, and win them.`,
    missions: [
      {
        id: 'a1', title: 'FIRST LIGHT', location: 'Harrow Valley', biome: 'temperate', size: 'small', seed: 4101,
        briefing: 'Cinder raiders are torching the farmsteads of Harrow Valley. Run them down.\n\nThey are light and reckless. Punish their mistakes, and use the woods to close the distance.',
        objective: { type: 'destroy', maxTurns: 25 }, enemies: [e('needle', 5, 5), e('skitter', 5, 5), e('vesper', 4, 5)],
        reward: 'vesper',
      },
      {
        id: 'a2', title: 'THE LONG WATCH', location: 'Hollowfrost Relay', biome: 'arctic', size: 'medium', seed: 4202,
        briefing: 'The Hollowfrost relay is the Court\'s eyes on the north. A Host strike lance means to blind us. The engineers need time to finish the uplink.\n\nHold for 8 rounds.',
        objective: { type: 'survive', turns: 8 }, enemies: [e('ravager', 4, 5), e('halberd', 4, 5), e('needle', 4, 4), e('vesper', 4, 5)],
        reward: 'bastion',
      },
      {
        id: 'a3', title: 'RIVER OF FIRE', location: 'The Ashen Wastes', biome: 'volcanic', size: 'medium', seed: 4303,
        briefing: 'Our forward camp has been overrun and the Host holds the only ford across the magma fields, with two turrets covering it. Cut through.\n\nGet two mechs off the NORTH edge within 14 rounds.',
        objective: { type: 'breakthrough', needed: 2, maxTurns: 14 }, enemies: [e('bastion', 4, 5), e('mantis', 4, 5), e('needle', 4, 4), e('halberd', 4, 4), e('sentry', 5, 6, 'Ford Sentry'), e('sentry', 5, 6, 'Ford Sentry')],
        reward: 'ravager',
      },
      {
        id: 'a4', title: 'GLASS AND BONE', location: 'The Glass Desert', biome: 'desert', size: 'large', seed: 4404,
        briefing: 'Pyre Captain Orvo has pushed a heavy lance deep into the glass desert, making for the refinery. Stop them in the open.',
        objective: { type: 'destroy', maxTurns: 25 }, enemies: [e('monolith', 4, 5, 'Pyre Captain Orvo'), e('ravager', 4, 5), e('mantis', 4, 4), e('needle', 4, 4)],
        reward: 'juggernaut',
      },
      {
        id: 'a5', title: 'THE LAST PYRE', location: 'Cinder Hold Arcology', biome: 'city', size: 'large', seed: 4505,
        briefing: 'Warlord Kaeda Thorne has made her stand in the ruins of Cinder Hold, with her finest warriors around her.\n\nEnd this war.',
        objective: { type: 'destroy', maxTurns: 30 }, enemies: [e('juggernaut', 3, 4, 'Warlord Kaeda Thorne'), e('warden', 4, 5), e('bastion', 4, 5), e('halberd', 3, 4)],
        reward: null,
      },
    ],
    epilogue: 'The Warlord\'s Juggernaut falls in the ashes of Cinder Hold, and the Host scatters into the wastes. The charter is whole again.\n\nThe Lord-Marshal names you Paladin of the Court. For now, Veyra is quiet.',
  },
};
