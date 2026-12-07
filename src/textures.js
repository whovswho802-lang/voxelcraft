// -----------------------------------------------------------------------------
// Procedural pixel-art texture atlas. Every texture is painted at 16x16 so the
// world keeps the crunchy Minecraft look without shipping a single image file.
// -----------------------------------------------------------------------------

import * as THREE from 'three';
import { mulberry32, hexToRgb, clamp } from './utils.js';

export const ATLAS_COLS = 8;
export const TILE_PX = 16;
export const ATLAS_PX = ATLAS_COLS * TILE_PX;

export const TILE_NAMES = [
  'grass_top', 'grass_side', 'dirt', 'stone', 'sand', 'gravel',
  'log_side', 'log_top', 'leaves', 'water', 'planks', 'cobble',
  'coal', 'iron', 'gold', 'diamond', 'snow', 'sandstone_top',
  'sandstone_side', 'glass', 'brick', 'bedrock', 'flower_red', 'flower_yellow',
  'tallgrass', 'birch_side', 'birch_top', 'birch_leaves', 'wool_white', 'wool_red',
  'glowstone', 'ice', 'obsidian', 'cactus_side', 'cactus_top', 'pumpkin_side',
  'pumpkin_top', 'clay',
];

export const TILE_INDEX = {};
TILE_NAMES.forEach((n, i) => (TILE_INDEX[n] = i));

export function tileOrigin(name) {
  const i = TILE_INDEX[name];
  const col = i % ATLAS_COLS;
  const row = Math.floor(i / ATLAS_COLS);
  // Canvas textures are flipped on the Y axis by Three.js.
  return [col / ATLAS_COLS, 1 - (row + 1) / ATLAS_COLS];
}

// -----------------------------------------------------------------------------
// Painting helpers
// -----------------------------------------------------------------------------

function makeCanvas(w = TILE_PX, h = TILE_PX) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  return { canvas: c, ctx };
}

function noiseFill(ctx, palette, rng, options = {}) {
  const { alpha = 1, x0 = 0, y0 = 0, w = TILE_PX, h = TILE_PX } = options;
  ctx.globalAlpha = alpha;
  for (let y = y0; y < y0 + h; y++) {
    for (let x = x0; x < x0 + w; x++) {
      ctx.fillStyle = palette[Math.floor(rng() * palette.length)];
      ctx.fillRect(x, y, 1, 1);
    }
  }
  ctx.globalAlpha = 1;
}

function splotch(ctx, x, y, size, color, rng) {
  ctx.fillStyle = color;
  for (let dy = 0; dy < size; dy++) {
    for (let dx = 0; dx < size; dx++) {
      if (rng() < 0.78) ctx.fillRect(x + dx, y + dy, 1, 1);
    }
  }
}

function stoneBase(ctx, seed = 5) {
  const rng = mulberry32(seed);
  noiseFill(ctx, ['#8b8b8b', '#848484', '#939393', '#7d7d7d', '#999999', '#888888'], rng);
  // dark cracks and light specks
  for (let i = 0; i < 9; i++) {
    ctx.fillStyle = rng() < 0.5 ? '#6f6f6f' : '#a3a3a3';
    const x = Math.floor(rng() * 15);
    const y = Math.floor(rng() * 15);
    ctx.fillRect(x, y, rng() < 0.4 ? 2 : 1, 1);
  }
}

const PAINTERS = {
  grass_top(ctx) {
    const rng = mulberry32(11);
    noiseFill(ctx, ['#5c9d3b', '#579837', '#65a944', '#4f8e30', '#6bb249', '#5f9f3d'], rng);
    for (let i = 0; i < 26; i++) {
      ctx.fillStyle = rng() < 0.5 ? '#437b28' : '#79bd52';
      ctx.fillRect(Math.floor(rng() * 16), Math.floor(rng() * 16), 1, 1);
    }
  },

  grass_side(ctx) {
    const rng = mulberry32(12);
    noiseFill(ctx, ['#8a5f3c', '#7d5535', '#946b46', '#6f4b2e', '#9c7248'], rng);
    for (let x = 0; x < 16; x++) {
      const depth = 3 + (rng() < 0.45 ? 1 : 0) + (rng() < 0.18 ? 1 : 0);
      for (let y = 0; y < depth; y++) {
        const g = y === 0 ? '#4c8c2e' : rng() < 0.5 ? '#5d9e3c' : '#549234';
        ctx.fillStyle = g;
        ctx.fillRect(x, y, 1, 1);
      }
    }
  },

  dirt(ctx) {
    const rng = mulberry32(13);
    noiseFill(ctx, ['#8a5f3c', '#7d5535', '#946b46', '#6f4b2e', '#9c7248', '#855b39'], rng);
    for (let i = 0; i < 12; i++) {
      ctx.fillStyle = rng() < 0.5 ? '#644327' : '#a87c53';
      ctx.fillRect(Math.floor(rng() * 16), Math.floor(rng() * 16), 1, 1);
    }
  },

  stone(ctx) {
    stoneBase(ctx, 21);
  },

  sand(ctx) {
    const rng = mulberry32(31);
    noiseFill(ctx, ['#ded29b', '#d8cb92', '#e7dca8', '#d1c489', '#e2d6a0'], rng);
    for (let i = 0; i < 18; i++) {
      ctx.fillStyle = rng() < 0.5 ? '#c6b87d' : '#efe5b6';
      ctx.fillRect(Math.floor(rng() * 16), Math.floor(rng() * 16), 1, 1);
    }
  },

  gravel(ctx) {
    const rng = mulberry32(41);
    noiseFill(ctx, ['#8a8279', '#7a736a', '#9b9388', '#6b645c', '#847c72'], rng);
    for (let i = 0; i < 10; i++) {
      const x = Math.floor(rng() * 14);
      const y = Math.floor(rng() * 14);
      const s = 2 + Math.floor(rng() * 2);
      splotch(ctx, x, y, s, rng() < 0.5 ? '#a49c90' : '#5f5851', rng);
    }
  },

  log_side(ctx) {
    const rng = mulberry32(51);
    for (let x = 0; x < 16; x++) {
      const shade = ['#6b4a2b', '#654526', '#73502f', '#5c3f22', '#7a5634'][Math.floor(rng() * 5)];
      for (let y = 0; y < 16; y++) {
        ctx.fillStyle = rng() < 0.12 ? '#52371d' : shade;
        ctx.fillRect(x, y, 1, 1);
      }
    }
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = '#4c311a';
      const x = Math.floor(rng() * 16);
      ctx.fillRect(x, Math.floor(rng() * 12), 1, 3 + Math.floor(rng() * 4));
    }
  },

  log_top(ctx) {
    const rng = mulberry32(52);
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5));
        let c;
        if (d > 7) c = '#5b3d21';
        else if (d > 5.5) c = '#7a5733';
        else if (d > 3.5) c = '#946c40';
        else if (d > 1.7) c = '#b08954';
        else c = '#c39d66';
        if (rng() < 0.12) c = '#6b4a2b';
        ctx.fillStyle = c;
        ctx.fillRect(x, y, 1, 1);
      }
    }
  },

  leaves(ctx) {
    const rng = mulberry32(61);
    noiseFill(ctx, ['#3d7a2c', '#356d26', '#478a34', '#2f6422', '#4f9639', '#3a7529'], rng);
    for (let i = 0; i < 20; i++) {
      ctx.fillStyle = rng() < 0.5 ? '#265c1c' : '#5aa63f';
      ctx.fillRect(Math.floor(rng() * 16), Math.floor(rng() * 16), 1, 1);
    }
  },

  water(ctx) {
    const rng = mulberry32(71);
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const wave = Math.sin((x + y * 0.6) * 0.9) * 0.5 + 0.5;
        const c = wave > 0.66 ? '#4a83e8' : wave > 0.35 ? '#3f74d8' : '#3a6bcc';
        ctx.fillStyle = rng() < 0.06 ? '#6fa0f2' : c;
        ctx.fillRect(x, y, 1, 1);
      }
    }
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = 'rgba(150,190,255,0.55)';
      ctx.fillRect(Math.floor(rng() * 12), Math.floor(rng() * 16), 2 + Math.floor(rng() * 3), 1);
    }
  },

  planks(ctx) {
    const rng = mulberry32(81);
    const woods = ['#b08552', '#a87e4c', '#b98e59', '#9c7445'];
    for (let y = 0; y < 16; y++) {
      const band = Math.floor(y / 4);
      for (let x = 0; x < 16; x++) {
        ctx.fillStyle = rng() < 0.08 ? '#8c663b' : woods[band % woods.length];
        ctx.fillRect(x, y, 1, 1);
      }
    }
    // seam lines
    ctx.fillStyle = '#7c5a34';
    for (let y = 0; y < 16; y += 4) ctx.fillRect(0, y, 16, 1);
    ctx.fillStyle = '#c49a63';
    for (let y = 1; y < 16; y += 4) ctx.fillRect(0, y, 16, 1);
    // nail / knot marks
    ctx.fillStyle = '#6e4e2c';
    ctx.fillRect(3, 6, 1, 1);
    ctx.fillRect(12, 2, 1, 1);
    ctx.fillRect(8, 13, 1, 1);
  },

  cobble(ctx) {
    const rng = mulberry32(91);
    ctx.fillStyle = '#5f5f5f';
    ctx.fillRect(0, 0, 16, 16);
    const stones = [
      [1, 1, 5, 3], [7, 1, 4, 3], [12, 2, 3, 4],
      [1, 5, 4, 4], [6, 5, 6, 3], [13, 6, 2, 3],
      [1, 10, 6, 4], [8, 9, 4, 5], [13, 11, 2, 3],
      [6, 13, 3, 2], [1, 14, 4, 2],
    ];
    for (const [x, y, w, h] of stones) {
      const base = ['#8f8f8f', '#999999', '#818181', '#a2a2a2'][Math.floor(rng() * 4)];
      ctx.fillStyle = base;
      ctx.fillRect(x, y, w, h);
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.fillRect(x, y, w, 1);
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.fillRect(x, y + h - 1, w, 1);
      for (let i = 0; i < w * h * 0.3; i++) {
        ctx.fillStyle = rng() < 0.5 ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.1)';
        ctx.fillRect(x + Math.floor(rng() * w), y + Math.floor(rng() * h), 1, 1);
      }
    }
  },

  coal(ctx) {
    stoneBase(ctx, 101);
    const rng = mulberry32(102);
    const blobs = [[3, 3], [10, 2], [7, 7], [2, 11], [12, 10], [6, 13]];
    for (const [x, y] of blobs) {
      splotch(ctx, x, y, 2 + Math.floor(rng() * 2), rng() < 0.5 ? '#262626' : '#171717', rng);
      ctx.fillStyle = '#3d3d3d';
      ctx.fillRect(x + 1, y, 1, 1);
    }
  },

  iron(ctx) {
    stoneBase(ctx, 111);
    const rng = mulberry32(112);
    const blobs = [[2, 3], [9, 2], [5, 7], [11, 9], [3, 12], [7, 12]];
    for (const [x, y] of blobs) {
      splotch(ctx, x, y, 2 + Math.floor(rng() * 2), rng() < 0.5 ? '#c9a37a' : '#b58e63', rng);
      ctx.fillStyle = '#e2c49e';
      ctx.fillRect(x, y + 1, 1, 1);
    }
  },

  gold(ctx) {
    stoneBase(ctx, 121);
    const rng = mulberry32(122);
    const blobs = [[2, 2], [10, 3], [6, 6], [12, 10], [3, 11]];
    for (const [x, y] of blobs) {
      splotch(ctx, x, y, 2 + Math.floor(rng() * 2), rng() < 0.5 ? '#f4d545' : '#e0bd2c', rng);
      ctx.fillStyle = '#fff1a1';
      ctx.fillRect(x + 1, y, 1, 1);
    }
  },

  diamond(ctx) {
    stoneBase(ctx, 131);
    const rng = mulberry32(132);
    const blobs = [[2, 3], [9, 2], [5, 8], [11, 10], [3, 12]];
    for (const [x, y] of blobs) {
      splotch(ctx, x, y, 2, rng() < 0.5 ? '#54e6e0' : '#38cfd8', rng);
      ctx.fillStyle = '#b8fffb';
      ctx.fillRect(x, y + 1, 1, 1);
      ctx.fillRect(x + 1, y, 1, 1);
    }
  },

  snow(ctx) {
    const rng = mulberry32(141);
    noiseFill(ctx, ['#f4f8fc', '#eef4fa', '#ffffff', '#e7eff7', '#f8fbff'], rng);
    for (let i = 0; i < 10; i++) {
      ctx.fillStyle = rng() < 0.5 ? '#dbe7f2' : '#ffffff';
      ctx.fillRect(Math.floor(rng() * 16), Math.floor(rng() * 16), 1, 1);
    }
  },

  sandstone_top(ctx) {
    const rng = mulberry32(151);
    noiseFill(ctx, ['#e2d39b', '#dccd94', '#e9dca6', '#d6c68b'], rng);
  },

  sandstone_side(ctx) {
    const rng = mulberry32(152);
    noiseFill(ctx, ['#e2d39b', '#dccd94', '#e9dca6', '#d6c68b'], rng);
    ctx.fillStyle = '#c9b97d';
    ctx.fillRect(0, 4, 16, 1);
    ctx.fillRect(0, 11, 16, 1);
    ctx.fillStyle = '#f0e3ae';
    ctx.fillRect(0, 5, 16, 1);
    ctx.fillRect(0, 12, 16, 1);
    for (let i = 0; i < 8; i++) {
      ctx.fillStyle = 'rgba(120,100,60,0.25)';
      ctx.fillRect(Math.floor(rng() * 16), Math.floor(rng() * 16), 1, 1);
    }
  },

  glass(ctx) {
    ctx.clearRect(0, 0, 16, 16);
    ctx.strokeStyle = 'rgba(210,235,250,0.85)';
    ctx.strokeRect(0.5, 0.5, 15, 15);
    ctx.fillStyle = 'rgba(235,248,255,0.55)';
    ctx.fillRect(2, 2, 2, 1);
    ctx.fillRect(2, 3, 1, 3);
    ctx.fillRect(11, 10, 3, 1);
    ctx.fillRect(13, 7, 1, 3);
    ctx.fillStyle = 'rgba(255,255,255,0.32)';
    ctx.fillRect(5, 4, 1, 1);
    ctx.fillRect(9, 12, 1, 1);
    ctx.fillRect(7, 8, 1, 1);
  },

  brick(ctx) {
    const rng = mulberry32(161);
    ctx.fillStyle = '#b0a59a';
    ctx.fillRect(0, 0, 16, 16);
    const rows = [0, 4, 8, 12];
    for (let r = 0; r < rows.length; r++) {
      const y = rows[r];
      const offset = r % 2 === 0 ? 0 : 4;
      for (let bx = -1; bx < 5; bx++) {
        const x = bx * 8 + offset;
        const base = ['#a43f33', '#b04a3c', '#93382e', '#ae4637'][Math.floor(rng() * 4)];
        ctx.fillStyle = base;
        ctx.fillRect(x + 1, y + 1, 6, 2);
        ctx.fillStyle = 'rgba(255,255,255,0.12)';
        ctx.fillRect(x + 1, y + 1, 6, 1);
      }
    }
    for (let i = 0; i < 14; i++) {
      ctx.fillStyle = 'rgba(0,0,0,0.15)';
      ctx.fillRect(Math.floor(rng() * 16), Math.floor(rng() * 16), 1, 1);
    }
  },

  bedrock(ctx) {
    const rng = mulberry32(171);
    noiseFill(ctx, ['#3d3d3d', '#333333', '#484848', '#2b2b2b', '#525252'], rng);
    for (let i = 0; i < 12; i++) {
      ctx.fillStyle = rng() < 0.5 ? '#1f1f1f' : '#5f5f5f';
      ctx.fillRect(Math.floor(rng() * 14), Math.floor(rng() * 14), 2, 2);
    }
  },

  flower_red(ctx) {
    ctx.clearRect(0, 0, 16, 16);
    ctx.fillStyle = '#3f7a2a';
    ctx.fillRect(7, 8, 2, 8);
    ctx.fillRect(5, 11, 2, 1);
    ctx.fillRect(9, 12, 2, 1);
    ctx.fillStyle = '#2f6422';
    ctx.fillRect(6, 10, 1, 1);
    ctx.fillStyle = '#b52f2f';
    const petals = [[6, 3], [7, 2], [8, 2], [9, 3], [9, 4], [8, 5], [7, 5], [6, 4]];
    for (const [x, y] of petals) ctx.fillRect(x, y, 1, 1);
    ctx.fillStyle = '#e05555';
    ctx.fillRect(7, 3, 1, 1);
    ctx.fillRect(8, 4, 1, 1);
    ctx.fillStyle = '#f3d34a';
    ctx.fillRect(8, 3, 1, 1);
  },

  flower_yellow(ctx) {
    ctx.clearRect(0, 0, 16, 16);
    ctx.fillStyle = '#3f7a2a';
    ctx.fillRect(7, 8, 2, 8);
    ctx.fillRect(9, 11, 2, 1);
    ctx.fillStyle = '#e0c238';
    const petals = [[6, 3], [7, 2], [8, 2], [9, 3], [9, 4], [8, 5], [7, 5], [6, 4]];
    for (const [x, y] of petals) ctx.fillRect(x, y, 1, 1);
    ctx.fillStyle = '#f7e879';
    ctx.fillRect(7, 3, 2, 2);
    ctx.fillStyle = '#b08a1d';
    ctx.fillRect(8, 3, 1, 1);
  },

  tallgrass(ctx) {
    ctx.clearRect(0, 0, 16, 16);
    const rng = mulberry32(181);
    const blades = [
      [2, 15, 3], [4, 15, 5], [6, 15, 6], [8, 15, 4],
      [10, 15, 7], [12, 15, 5], [14, 15, 3], [5, 15, 8], [11, 15, 9],
    ];
    for (const [x, y, h] of blades) {
      const color = rng() < 0.5 ? '#4d9231' : '#3f7d28';
      for (let i = 0; i < h; i++) {
        ctx.fillStyle = color;
        ctx.fillRect(x + (i > h * 0.6 && rng() < 0.5 ? 1 : 0), y - i, 1, 1);
      }
    }
  },

  birch_side(ctx) {
    const rng = mulberry32(191);
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        ctx.fillStyle = rng() < 0.08 ? '#cfc9b8' : '#e6e0d1';
        ctx.fillRect(x, y, 1, 1);
      }
    }
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = '#3f3a32';
      const x = Math.floor(rng() * 12);
      const y = Math.floor(rng() * 14);
      ctx.fillRect(x, y, 1 + Math.floor(rng() * 3), 1);
    }
  },

  birch_top(ctx) {
    const rng = mulberry32(192);
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5));
        let c = d > 6 ? '#b9ab8d' : d > 4 ? '#d8caa8' : '#e8dbba';
        if (rng() < 0.1) c = '#b9ab8d';
        ctx.fillStyle = c;
        ctx.fillRect(x, y, 1, 1);
      }
    }
  },

  birch_leaves(ctx) {
    const rng = mulberry32(201);
    noiseFill(ctx, ['#6a9e3f', '#5f9138', '#78ad4a', '#56852f', '#83b954'], rng);
    for (let i = 0; i < 18; i++) {
      ctx.fillStyle = rng() < 0.5 ? '#4a7628' : '#93c765';
      ctx.fillRect(Math.floor(rng() * 16), Math.floor(rng() * 16), 1, 1);
    }
  },

  wool_white(ctx) {
    const rng = mulberry32(211);
    noiseFill(ctx, ['#e9e9e9', '#f2f2f2', '#dedede', '#e4e4e4'], rng);
    for (let i = 0; i < 20; i++) {
      ctx.fillStyle = rng() < 0.5 ? '#cfcfcf' : '#ffffff';
      ctx.fillRect(Math.floor(rng() * 16), Math.floor(rng() * 16), 1, 1);
    }
  },

  wool_red(ctx) {
    const rng = mulberry32(221);
    noiseFill(ctx, ['#ac3d3d', '#b84747', '#9e3333', '#b34444'], rng);
    for (let i = 0; i < 18; i++) {
      ctx.fillStyle = rng() < 0.5 ? '#8f2a2a' : '#c95b5b';
      ctx.fillRect(Math.floor(rng() * 16), Math.floor(rng() * 16), 1, 1);
    }
  },

  glowstone(ctx) {
    const rng = mulberry32(231);
    noiseFill(ctx, ['#8f6a25', '#7d5a1c', '#a37c2e', '#6e4d17'], rng);
    for (let i = 0; i < 12; i++) {
      const x = Math.floor(rng() * 14);
      const y = Math.floor(rng() * 14);
      splotch(ctx, x, y, 2, rng() < 0.5 ? '#f7d76a' : '#ffe9a3', rng);
    }
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = '#fff6c9';
      ctx.fillRect(Math.floor(rng() * 16), Math.floor(rng() * 16), 1, 1);
    }
  },

  ice(ctx) {
    const rng = mulberry32(241);
    noiseFill(ctx, ['#a9d8f2', '#9ccbe8', '#b6e2f8', '#8fc0de'], rng);
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.beginPath();
    ctx.moveTo(2, 12);
    ctx.lineTo(7, 5);
    ctx.lineTo(10, 9);
    ctx.lineTo(14, 3);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(80,140,180,0.35)';
    ctx.beginPath();
    ctx.moveTo(1, 4);
    ctx.lineTo(6, 10);
    ctx.stroke();
  },

  obsidian(ctx) {
    const rng = mulberry32(251);
    noiseFill(ctx, ['#241c33', '#1d1629', '#2c2240', '#171122', '#33284a'], rng);
    for (let i = 0; i < 8; i++) {
      ctx.fillStyle = rng() < 0.6 ? '#4c3d70' : '#120d1c';
      ctx.fillRect(Math.floor(rng() * 16), Math.floor(rng() * 16), 1, 1);
    }
  },

  cactus_side(ctx) {
    const rng = mulberry32(261);
    for (let x = 0; x < 16; x++) {
      const stripe = x % 5 === 0;
      for (let y = 0; y < 16; y++) {
        const c = stripe ? '#2f6b28' : rng() < 0.1 ? '#4b8f3c' : '#3d7d31';
        ctx.fillStyle = c;
        ctx.fillRect(x, y, 1, 1);
      }
    }
    ctx.fillStyle = '#d7e6b4';
    for (let i = 0; i < 6; i++) {
      ctx.fillRect(2 + (i % 3) * 5, 2 + Math.floor(i / 3) * 7, 1, 1);
    }
  },

  cactus_top(ctx) {
    const rng = mulberry32(262);
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5));
        const c = d > 6 ? '#2f6b28' : d > 3 ? '#3d7d31' : '#5a9c46';
        ctx.fillStyle = c;
        ctx.fillRect(x, y, 1, 1);
      }
    }
    ctx.fillStyle = '#d7e6b4';
    ctx.fillRect(7, 1, 2, 1);
    ctx.fillRect(7, 14, 2, 1);
    ctx.fillRect(1, 7, 1, 2);
    ctx.fillRect(14, 7, 1, 2);
  },

  pumpkin_side(ctx) {
    const rng = mulberry32(271);
    for (let x = 0; x < 16; x++) {
      const rib = x % 4 === 0;
      for (let y = 0; y < 16; y++) {
        const c = rib ? '#c46a16' : rng() < 0.12 ? '#e8973a' : '#df8426';
        ctx.fillStyle = c;
        ctx.fillRect(x, y, 1, 1);
      }
    }
    ctx.fillStyle = '#8c5211';
    ctx.fillRect(7, 0, 2, 2);
  },

  pumpkin_top(ctx) {
    const rng = mulberry32(272);
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5));
        ctx.fillStyle = d > 6 ? '#b05f12' : rng() < 0.15 ? '#e8973a' : '#d97f24';
        ctx.fillRect(x, y, 1, 1);
      }
    }
    ctx.fillStyle = '#6b3f0d';
    ctx.fillRect(7, 7, 2, 2);
    ctx.fillStyle = '#8c5211';
    ctx.fillRect(6, 6, 4, 4);
    ctx.fillStyle = '#6b3f0d';
    ctx.fillRect(7, 7, 2, 2);
  },

  clay(ctx) {
    const rng = mulberry32(281);
    noiseFill(ctx, ['#a3a8b5', '#9aa0ad', '#adb2be', '#939aa7', '#b1b6c1'], rng);
  },
};

// -----------------------------------------------------------------------------
// Atlas creation
// -----------------------------------------------------------------------------

export function createAtlas() {
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_PX;
  canvas.height = ATLAS_PX;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, ATLAS_PX, ATLAS_PX);

  const tiles = {};
  TILE_NAMES.forEach((name, i) => {
    const { canvas: tile, ctx: tctx } = makeCanvas();
    (PAINTERS[name] || ((c) => c.fillRect(0, 0, 16, 16)))(tctx);
    tiles[name] = tile;
    const col = i % ATLAS_COLS;
    const row = Math.floor(i / ATLAS_COLS);
    ctx.drawImage(tile, col * TILE_PX, row * TILE_PX);
  });

  const texture = new THREE.CanvasTexture(canvas);
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.needsUpdate = true;

  return { canvas, ctx, texture, tiles };
}

// -----------------------------------------------------------------------------
// Isometric inventory icons
// -----------------------------------------------------------------------------

function drawFace(ctx, tile, p0, pu, pv, shade, clipPoints) {
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(clipPoints[0][0], clipPoints[0][1]);
  for (let i = 1; i < clipPoints.length; i++) ctx.lineTo(clipPoints[i][0], clipPoints[i][1]);
  ctx.closePath();
  ctx.clip();
  ctx.imageSmoothingEnabled = false;
  ctx.setTransform(pu[0] / 16, pu[1] / 16, pv[0] / 16, pv[1] / 16, p0[0], p0[1]);
  ctx.drawImage(tile, 0, 0);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (shade > 0) {
    ctx.fillStyle = `rgba(0,0,0,${shade})`;
    ctx.fill();
  }
  ctx.restore();
}

/** Create a 48x48 isometric cube icon for a block definition. */
export function makeBlockIcon(def, tiles) {
  const c = document.createElement('canvas');
  c.width = 48;
  c.height = 48;
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = false;

  if (def.iconTile && tiles[def.iconTile]) {
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(tiles[def.iconTile], 4, 4, 40, 40);
    return c;
  }

  const topTile = tiles[def.tiles.top || def.tiles.all];
  const sideTile = tiles[def.tiles.side || def.tiles.all];
  if (!topTile || !sideTile) return c;

  const A = [24, 2];
  const B = [46, 13];
  const C = [24, 24];
  const D = [2, 13];
  const E = [2, 35];
  const F = [24, 46];
  const G = [46, 35];

  // top
  drawFace(ctx, topTile, A, [B[0] - A[0], B[1] - A[1]], [D[0] - A[0], D[1] - A[1]], 0.02, [A, B, C, D]);
  // left
  drawFace(ctx, sideTile, D, [C[0] - D[0], C[1] - D[1]], [E[0] - D[0], E[1] - D[1]], 0.26, [D, C, F, E]);
  // right
  drawFace(ctx, sideTile, C, [B[0] - C[0], B[1] - C[1]], [F[0] - C[0], F[1] - C[1]], 0.12, [C, B, G, F]);

  // subtle outline
  ctx.strokeStyle = 'rgba(0,0,0,0.28)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(A[0], A[1]);
  ctx.lineTo(B[0], B[1]);
  ctx.lineTo(G[0], G[1]);
  ctx.lineTo(F[0], F[1]);
  ctx.lineTo(E[0], E[1]);
  ctx.lineTo(D[0], D[1]);
  ctx.closePath();
  ctx.stroke();

  return c;
}

export function makeAppleIcon() {
  const { canvas, ctx } = makeCanvas(16, 16);
  ctx.clearRect(0, 0, 16, 16);
  ctx.fillStyle = '#4d2d16';
  ctx.fillRect(8, 2, 1, 3);
  ctx.fillStyle = '#3f7a2a';
  ctx.fillRect(9, 2, 3, 1);
  ctx.fillRect(11, 1, 1, 1);
  const reds = ['#c83232', '#d93d3d', '#b52a2a', '#e05252'];
  const shape = [
    [4, 5], [5, 4], [6, 4], [7, 4], [8, 4], [9, 4], [10, 5],
    [3, 6], [4, 6], [5, 6], [6, 6], [7, 6], [8, 6], [9, 6], [10, 6], [11, 6],
    [3, 7], [4, 7], [5, 7], [6, 7], [7, 7], [8, 7], [9, 7], [10, 7], [11, 7],
    [3, 8], [4, 8], [5, 8], [6, 8], [7, 8], [8, 8], [9, 8], [10, 8], [11, 8],
    [3, 9], [4, 9], [5, 9], [6, 9], [7, 9], [8, 9], [9, 9], [10, 9], [11, 9],
    [4, 10], [5, 10], [6, 10], [7, 10], [8, 10], [9, 10], [10, 10],
    [4, 11], [5, 11], [6, 11], [7, 11], [8, 11], [9, 11], [10, 11],
    [5, 12], [6, 12], [7, 12], [8, 12], [9, 12],
    [6, 13], [7, 13], [8, 13],
  ];
  let i = 0;
  for (const [x, y] of shape) {
    ctx.fillStyle = reds[i++ % reds.length];
    ctx.fillRect(x, y, 1, 1);
  }
  ctx.fillStyle = '#ffb3b3';
  ctx.fillRect(5, 6, 1, 2);
  ctx.fillStyle = '#7a1515';
  ctx.fillRect(9, 10, 2, 2);

  const out = document.createElement('canvas');
  out.width = 48;
  out.height = 48;
  const octx = out.getContext('2d');
  octx.imageSmoothingEnabled = false;
  octx.drawImage(canvas, 4, 4, 40, 40);
  return out;
}

/** Average color of a tile, used for break particles. */
export function averageTileColor(tile) {
  const ctx = tile.getContext('2d');
  const data = ctx.getImageData(0, 0, tile.width, tile.height).data;
  let r = 0, g = 0, b = 0, count = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 40) continue;
    r += data[i];
    g += data[i + 1];
    b += data[i + 2];
    count++;
  }
  if (!count) return '#888888';
  const c = (v) => clamp(Math.round(v / count), 0, 255).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`;
}

/** Generate the progressive crack overlay textures used while mining. */
export function createCrackTextures() {
  const stages = [];
  for (let stage = 0; stage < 6; stage++) {
    const { canvas, ctx } = makeCanvas();
    ctx.clearRect(0, 0, 16, 16);
    if (stage > 0) {
      const rng = mulberry32(3000 + stage);
      const branches = 2 + stage * 2;
      ctx.strokeStyle = 'rgba(15,15,15,0.82)';
      ctx.lineWidth = 1;
      for (let b = 0; b < branches; b++) {
        let x = Math.floor(rng() * 16);
        let y = Math.floor(rng() * 16);
        ctx.beginPath();
        ctx.moveTo(x + 0.5, y + 0.5);
        const steps = 2 + Math.floor(rng() * 3);
        for (let s = 0; s < steps; s++) {
          x += Math.floor(rng() * 5) - 2;
          y += Math.floor(rng() * 5) - 2;
          ctx.lineTo(clamp(x, 0, 15) + 0.5, clamp(y, 0, 15) + 0.5);
        }
        ctx.stroke();
      }
    }
    stages.push(canvas);
  }
  return stages;
}

/** A little pixel hand cursor used as a fallback item icon. */
export function makeHudCursor() {
  const { canvas, ctx } = makeCanvas(16, 16);
  ctx.clearRect(0, 0, 16, 16);
  ctx.fillStyle = '#f2c9a0';
  ctx.fillRect(5, 3, 5, 10);
  ctx.fillRect(3, 7, 2, 4);
  ctx.fillRect(10, 6, 2, 4);
  ctx.fillStyle = '#d9a87c';
  ctx.fillRect(5, 11, 5, 2);
  ctx.fillRect(3, 10, 2, 1);
  ctx.fillStyle = '#fff0dc';
  ctx.fillRect(6, 4, 1, 6);
  const out = document.createElement('canvas');
  out.width = 48;
  out.height = 48;
  const octx = out.getContext('2d');
  octx.imageSmoothingEnabled = false;
  octx.drawImage(canvas, 4, 4, 40, 40);
  return out.toDataURL();
}

/** Little canvas-generated HUD heart / hunger / bubble sprites. */
export function makeHudSprites() {
  function icon(size, draw) {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    draw(ctx, size);
    return c.toDataURL();
  }

  const heartFull = icon(9, (ctx) => {
    const c = '#e63c3c';
    ctx.fillStyle = c;
    ctx.fillRect(1, 2, 2, 2);
    ctx.fillRect(6, 2, 2, 2);
    ctx.fillRect(0, 3, 9, 2);
    ctx.fillRect(1, 5, 7, 1);
    ctx.fillRect(2, 6, 5, 1);
    ctx.fillRect(3, 7, 3, 1);
    ctx.fillRect(4, 8, 1, 1);
    ctx.fillStyle = '#ff8a8a';
    ctx.fillRect(1, 2, 1, 1);
    ctx.fillRect(2, 3, 1, 1);
    ctx.fillStyle = '#8f1f1f';
    ctx.fillRect(5, 6, 2, 1);
  });

  const heartHalf = icon(9, (ctx) => {
    ctx.fillStyle = '#4a1c1c';
    ctx.fillRect(1, 2, 2, 2);
    ctx.fillRect(6, 2, 2, 2);
    ctx.fillRect(0, 3, 9, 2);
    ctx.fillRect(1, 5, 7, 1);
    ctx.fillRect(2, 6, 5, 1);
    ctx.fillRect(3, 7, 3, 1);
    ctx.fillRect(4, 8, 1, 1);
    ctx.fillStyle = '#e63c3c';
    ctx.fillRect(1, 2, 2, 2);
    ctx.fillRect(0, 3, 4, 2);
    ctx.fillRect(1, 5, 3, 1);
    ctx.fillRect(2, 6, 2, 1);
    ctx.fillStyle = '#ff8a8a';
    ctx.fillRect(1, 2, 1, 1);
  });

  const heartEmpty = icon(9, (ctx) => {
    ctx.fillStyle = 'rgba(25,20,20,0.85)';
    ctx.fillRect(1, 2, 2, 2);
    ctx.fillRect(6, 2, 2, 2);
    ctx.fillRect(0, 3, 9, 2);
    ctx.fillRect(1, 5, 7, 1);
    ctx.fillRect(2, 6, 5, 1);
    ctx.fillRect(3, 7, 3, 1);
    ctx.fillRect(4, 8, 1, 1);
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(1, 2, 1, 1);
  });

  const drumFull = icon(9, (ctx) => {
    ctx.fillStyle = '#c98b52';
    ctx.fillRect(2, 1, 5, 1);
    ctx.fillRect(1, 2, 6, 3);
    ctx.fillRect(2, 5, 5, 1);
    ctx.fillStyle = '#e6b176';
    ctx.fillRect(2, 2, 3, 1);
    ctx.fillStyle = '#8a5428';
    ctx.fillRect(4, 6, 1, 2);
    ctx.fillRect(3, 7, 1, 1);
    ctx.fillRect(5, 7, 1, 1);
    ctx.fillStyle = '#f3e2c0';
    ctx.fillRect(7, 1, 1, 2);
  });

  const drumHalf = icon(9, (ctx) => {
    ctx.fillStyle = '#4a3320';
    ctx.fillRect(2, 1, 5, 1);
    ctx.fillRect(1, 2, 6, 3);
    ctx.fillRect(2, 5, 5, 1);
    ctx.fillStyle = '#c98b52';
    ctx.fillRect(2, 1, 3, 1);
    ctx.fillRect(1, 2, 3, 3);
    ctx.fillStyle = '#8a5428';
    ctx.fillRect(4, 6, 1, 2);
    ctx.fillRect(3, 7, 1, 1);
  });

  const drumEmpty = icon(9, (ctx) => {
    ctx.fillStyle = 'rgba(25,20,15,0.85)';
    ctx.fillRect(2, 1, 5, 1);
    ctx.fillRect(1, 2, 6, 3);
    ctx.fillRect(2, 5, 5, 1);
    ctx.fillRect(4, 6, 1, 2);
    ctx.fillRect(3, 7, 1, 1);
    ctx.fillRect(5, 7, 1, 1);
  });

  const bubble = icon(9, (ctx) => {
    ctx.fillStyle = 'rgba(180,225,255,0.9)';
    ctx.beginPath();
    ctx.arc(4.5, 4.5, 3.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(3, 2, 2, 1);
    ctx.fillStyle = 'rgba(90,150,200,0.6)';
    ctx.fillRect(4, 6, 2, 1);
  });

  return {
    heartFull, heartHalf, heartEmpty,
    drumFull, drumHalf, drumEmpty,
    bubble,
    sizes: { heart: [9, 9], drum: [9, 9], bubble: [9, 9] },
  };
}

export function rgbToCss(hex) {
  const { r, g, b } = hexToRgb(hex);
  return `rgb(${r},${g},${b})`;
}
