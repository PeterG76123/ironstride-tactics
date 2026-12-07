// Terrain types. cost = MP to enter (before elevation change).
export const TERRAIN = {
  clear: { name: 'Clear', cost: 1 },
  rough: { name: 'Rough', cost: 2 },
  lwoods: { name: 'Light Woods', cost: 2, woods: 1 },
  hwoods: { name: 'Heavy Woods', cost: 3, woods: 2 },
  water1: { name: 'Shallow Water', cost: 2, water: 1 },
  water2: { name: 'Deep Water', cost: 4, water: 2 },
  lava: { name: 'Magma Flow', cost: 2, enterHeat: 4 },
  pave: { name: 'Pavement', cost: 1 },
};
// Biomes change the look and the ambient temperature (heat dissipation bonus).
export const BIOMES = {
  temperate: { name: 'Verdant Lowlands', heat: 0, lava: false, woods: 1, water: 1, rough: 0.6 },
  desert: { name: 'Glass Desert', heat: -1, lava: false, woods: 0.15, water: 0.25, rough: 1.4 },
  arctic: { name: 'Hollowfrost Tundra', heat: 2, lava: false, woods: 0.7, water: 0.8, rough: 0.8 },
  volcanic: { name: 'Ashen Wastes', heat: -2, lava: true, woods: 0.2, water: 0.7, rough: 1.5 },
  city: { name: 'Ruined Arcology', heat: 0, lava: false, woods: 0.35, water: 0.4, rough: 1.2, pave: true },
};
export const BIOME_ORDER = ['temperate', 'desert', 'arctic', 'volcanic', 'city'];
