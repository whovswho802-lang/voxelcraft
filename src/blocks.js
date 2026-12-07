// -----------------------------------------------------------------------------
// Block registry. IDs are stored as a single byte per voxel.
// -----------------------------------------------------------------------------

export const B = {
  AIR: 0,
  GRASS: 1,
  DIRT: 2,
  STONE: 3,
  SAND: 4,
  OAK_LOG: 5,
  OAK_LEAVES: 6,
  WATER: 7,
  COBBLE: 8,
  PLANKS: 9,
  COAL_ORE: 10,
  IRON_ORE: 11,
  GOLD_ORE: 12,
  DIAMOND_ORE: 13,
  GRAVEL: 14,
  SNOW: 15,
  SANDSTONE: 16,
  GLASS: 17,
  BRICK: 18,
  BEDROCK: 19,
  FLOWER_RED: 20,
  FLOWER_YELLOW: 21,
  TALL_GRASS: 22,
  BIRCH_LOG: 23,
  BIRCH_LEAVES: 24,
  WOOL_WHITE: 25,
  WOOL_RED: 26,
  GLOWSTONE: 27,
  ICE: 28,
  OBSIDIAN: 29,
  CACTUS: 30,
  PUMPKIN: 31,
  CLAY: 32,
};

const cube = (all, opts = {}) => ({ all, ...opts });

export const BLOCKS = [
  { id: 0, name: 'air', label: 'Air', solid: false, render: 'none', hardness: Infinity, drop: null, color: '#000000', tiles: {} },

  {
    id: 1, name: 'grass', label: 'Grass Block', solid: true, render: 'cube', hardness: 0.6, drop: 2,
    tiles: { top: 'grass_top', bottom: 'dirt', side: 'grass_side' }, color: '#5c9d3b',
  },
  {
    id: 2, name: 'dirt', label: 'Dirt', solid: true, render: 'cube', hardness: 0.55, drop: 2,
    tiles: cube('dirt'), color: '#8a5f3c',
  },
  {
    id: 3, name: 'stone', label: 'Stone', solid: true, render: 'cube', hardness: 1.5, drop: 8,
    tiles: cube('stone'), color: '#8b8b8b',
  },
  {
    id: 4, name: 'sand', label: 'Sand', solid: true, render: 'cube', hardness: 0.5, drop: 4,
    tiles: cube('sand'), color: '#ded29b',
  },
  {
    id: 5, name: 'oak_log', label: 'Oak Log', solid: true, render: 'cube', hardness: 1.1, drop: 5,
    tiles: { top: 'log_top', bottom: 'log_top', side: 'log_side' }, color: '#6b4a2b',
  },
  {
    id: 6, name: 'oak_leaves', label: 'Oak Leaves', solid: true, render: 'cube', hardness: 0.25, drop: 6,
    tiles: cube('leaves'), color: '#3d7a2c', leaves: true,
  },
  {
    id: 7, name: 'water', label: 'Water', solid: false, render: 'liquid', hardness: Infinity, drop: null,
    tiles: cube('water'), color: '#3f74d8',
  },
  {
    id: 8, name: 'cobblestone', label: 'Cobblestone', solid: true, render: 'cube', hardness: 1.8, drop: 8,
    tiles: cube('cobble'), color: '#8f8f8f',
  },
  {
    id: 9, name: 'planks', label: 'Oak Planks', solid: true, render: 'cube', hardness: 1.0, drop: 9,
    tiles: cube('planks'), color: '#b08552',
  },
  {
    id: 10, name: 'coal_ore', label: 'Coal Ore', solid: true, render: 'cube', hardness: 2.2, drop: 10,
    tiles: cube('coal'), color: '#4a4a4a',
  },
  {
    id: 11, name: 'iron_ore', label: 'Iron Ore', solid: true, render: 'cube', hardness: 2.4, drop: 11,
    tiles: cube('iron'), color: '#9a8268',
  },
  {
    id: 12, name: 'gold_ore', label: 'Gold Ore', solid: true, render: 'cube', hardness: 2.5, drop: 12,
    tiles: cube('gold'), color: '#a89252',
  },
  {
    id: 13, name: 'diamond_ore', label: 'Diamond Ore', solid: true, render: 'cube', hardness: 2.8, drop: 13,
    tiles: cube('diamond'), color: '#7d9d9c',
  },
  {
    id: 14, name: 'gravel', label: 'Gravel', solid: true, render: 'cube', hardness: 0.6, drop: 14,
    tiles: cube('gravel'), color: '#8a8279',
  },
  {
    id: 15, name: 'snow', label: 'Snow Block', solid: true, render: 'cube', hardness: 0.4, drop: 15,
    tiles: cube('snow'), color: '#f4f8fc',
  },
  {
    id: 16, name: 'sandstone', label: 'Sandstone', solid: true, render: 'cube', hardness: 1.3, drop: 16,
    tiles: { top: 'sandstone_top', bottom: 'sandstone_top', side: 'sandstone_side' }, color: '#e2d39b',
  },
  {
    id: 17, name: 'glass', label: 'Glass', solid: true, render: 'cutout', hardness: 0.35, drop: 17,
    tiles: cube('glass'), color: '#bfe6f5',
  },
  {
    id: 18, name: 'bricks', label: 'Bricks', solid: true, render: 'cube', hardness: 1.6, drop: 18,
    tiles: cube('brick'), color: '#a43f33',
  },
  {
    id: 19, name: 'bedrock', label: 'Bedrock', solid: true, render: 'cube', hardness: Infinity, drop: null,
    tiles: cube('bedrock'), color: '#3d3d3d',
  },
  {
    id: 20, name: 'flower_red', label: 'Red Flower', solid: false, render: 'cross', hardness: 0.05, drop: 20,
    tiles: cube('flower_red'), color: '#b52f2f', iconTile: 'flower_red',
  },
  {
    id: 21, name: 'flower_yellow', label: 'Yellow Flower', solid: false, render: 'cross', hardness: 0.05, drop: 21,
    tiles: cube('flower_yellow'), color: '#e0c238', iconTile: 'flower_yellow',
  },
  {
    id: 22, name: 'tall_grass', label: 'Tall Grass', solid: false, render: 'cross', hardness: 0.05, drop: null,
    tiles: cube('tallgrass'), color: '#4d9231', iconTile: 'tallgrass',
  },
  {
    id: 23, name: 'birch_log', label: 'Birch Log', solid: true, render: 'cube', hardness: 1.0, drop: 23,
    tiles: { top: 'birch_top', bottom: 'birch_top', side: 'birch_side' }, color: '#e6e0d1',
  },
  {
    id: 24, name: 'birch_leaves', label: 'Birch Leaves', solid: true, render: 'cube', hardness: 0.25, drop: 24,
    tiles: cube('birch_leaves'), color: '#6a9e3f', leaves: true,
  },
  {
    id: 25, name: 'wool_white', label: 'White Wool', solid: true, render: 'cube', hardness: 0.5, drop: 25,
    tiles: cube('wool_white'), color: '#e9e9e9',
  },
  {
    id: 26, name: 'wool_red', label: 'Red Wool', solid: true, render: 'cube', hardness: 0.5, drop: 26,
    tiles: cube('wool_red'), color: '#ac3d3d',
  },
  {
    id: 27, name: 'glowstone', label: 'Glowstone', solid: true, render: 'cube', hardness: 0.5, drop: 27,
    tiles: cube('glowstone'), color: '#f7d76a',
  },
  {
    id: 28, name: 'ice', label: 'Ice', solid: true, render: 'cutout', hardness: 0.6, drop: 28,
    tiles: cube('ice'), color: '#a9d8f2',
  },
  {
    id: 29, name: 'obsidian', label: 'Obsidian', solid: true, render: 'cube', hardness: 6.0, drop: 29,
    tiles: cube('obsidian'), color: '#241c33',
  },
  {
    id: 30, name: 'cactus', label: 'Cactus', solid: true, render: 'cube', hardness: 0.5, drop: 30,
    tiles: { top: 'cactus_top', bottom: 'cactus_top', side: 'cactus_side' }, color: '#3d7d31',
  },
  {
    id: 31, name: 'pumpkin', label: 'Pumpkin', solid: true, render: 'cube', hardness: 0.9, drop: 31,
    tiles: { top: 'pumpkin_top', bottom: 'pumpkin_top', side: 'pumpkin_side' }, color: '#df8426',
  },
  {
    id: 32, name: 'clay', label: 'Clay', solid: true, render: 'cube', hardness: 0.6, drop: 32,
    tiles: cube('clay'), color: '#a3a8b5',
  },
];

export const NUM_BLOCKS = BLOCKS.length;

// Fast lookup arrays
const SOLID = new Uint8Array(256);
const OPAQUE = new Uint8Array(256);
const LIQUID = new Uint8Array(256);
const RENDER = new Array(256);
for (const d of BLOCKS) {
  SOLID[d.id] = d.solid ? 1 : 0;
  OPAQUE[d.id] = d.render === 'cube' ? 1 : 0;
  LIQUID[d.id] = d.render === 'liquid' ? 1 : 0;
  RENDER[d.id] = d.render;
}

export const isSolid = (id) => SOLID[id] === 1;
export const isOpaque = (id) => OPAQUE[id] === 1;
export const isLiquid = (id) => LIQUID[id] === 1;
export const renderType = (id) => RENDER[id];

export function blockDef(id) {
  return BLOCKS[id] || BLOCKS[0];
}

export function blockLabel(id) {
  return (BLOCKS[id] && BLOCKS[id].label) || 'Unknown';
}

export function faceTile(id, face) {
  const d = BLOCKS[id];
  if (!d) return 'stone';
  if (d.tiles.all) return d.tiles.all;
  return d.tiles[face] || d.tiles.side || 'stone';
}

/** Blocks that can be picked from the creative inventory. */
export const CREATIVE_BLOCKS = BLOCKS.filter(
  (d) => d.id !== 0 && d.name !== 'bedrock' && d.name !== 'water',
).map((d) => d.id);

/** Blocks that are targetable by the block picker (not liquids/air). */
export function isTargetable(id) {
  return id !== 0 && !isLiquid(id);
}
