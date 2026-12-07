// -----------------------------------------------------------------------------
// Procedural terrain: continents, hills, mountains, rivers, biomes, caves,
// ores and trees. All generation is deterministic from the world seed.
// -----------------------------------------------------------------------------

import { CHUNK_SIZE, CHUNK_HEIGHT, WATER_LEVEL, BIOME } from './config.js';
import { Noise, ridged2 } from './noise.js';
import { B } from './blocks.js';
import { hash2, hash3, clamp, lerp, smoothstep } from './utils.js';
import { mulberry32 } from './utils.js';

const idx = (x, y, z) => x + z * CHUNK_SIZE + y * CHUNK_SIZE * CHUNK_SIZE;

export class TerrainGenerator {
  constructor(seed) {
    this.seed = seed | 0;
    this.nBase = new Noise(this.seed);
    this.nHill = new Noise(this.seed + 101);
    this.nMount = new Noise(this.seed + 202);
    this.nRiver = new Noise(this.seed + 303);
    this.nClimate = new Noise(this.seed + 404);
    this.nCave = new Noise(this.seed + 505);
    this.nDetail = new Noise(this.seed + 606);
  }

  heightAt(x, z) {
    const base = this.nBase.fbm2(x * 0.0022, z * 0.0022, 4);
    const hills = this.nHill.fbm2(x * 0.011, z * 0.011, 3);
    const mountain = smoothstep(0.04, 0.5, this.nMount.fbm2(x * 0.003, z * 0.003, 3));
    const ridge = ridged2(this.nMount, x * 0.0065 + 31, z * 0.0065 + 31, 3);

    let h = 38 + base * 9 + hills * 2.5;
    h += mountain * (ridge * 36 + 6);

    // Rivers: carve a winding channel down toward the water table.
    const riverNoise = Math.abs(this.nRiver.fbm2(x * 0.0016 + 200, z * 0.0016 + 200, 2));
    const river = smoothstep(0.008, 0.038, riverNoise);
    const riverBed = WATER_LEVEL - 4 + base * 2;
    h = lerp(Math.min(h, riverBed), h, river);

    h += this.nDetail.noise2(x * 0.06, z * 0.06) * 0.65;
    return clamp(Math.floor(h), 3, CHUNK_HEIGHT - 14);
  }

  biomeAt(x, z) {
    const temp = this.nClimate.fbm2(x * 0.0015 + 333, z * 0.0015 + 333, 3);
    const moist = this.nClimate.fbm2(x * 0.0018 + 777, z * 0.0018 + 777, 3);
    if (temp > 0.19 && moist < 0.06) return BIOME.DESERT;
    if (temp < -0.27) return BIOME.SNOW;
    if (moist > -0.015) return BIOME.FOREST;
    return BIOME.PLAINS;
  }

  caveAt(x, y, z, surface) {
    const n =
      this.nCave.noise3(x * 0.055, y * 0.075, z * 0.055) * 0.7 +
      this.nCave.noise3(x * 0.021 + 51, y * 0.034, z * 0.021 + 51) * 0.3;
    const threshold = y > surface - 4 ? 0.5 : 0.36;
    return n > threshold;
  }

  /** All tree roots come from this deterministic function so canopies crossing
   *  chunk borders are generated identically by each chunk. */
  treeTypeAt(x, z) {
    const r = hash2(x, z, this.seed + 911);
    if (r > 0.03) return null;
    const biome = this.biomeAt(x, z);
    const density =
      biome === BIOME.FOREST ? 0.026 :
      biome === BIOME.PLAINS ? 0.006 :
      biome === BIOME.SNOW ? 0.012 : 0;
    if (r >= density) return null;
    return biome;
  }

  generateChunk(cx, cz) {
    const blocks = new Uint8Array(CHUNK_SIZE * CHUNK_SIZE * CHUNK_HEIGHT);
    const ox = cx * CHUNK_SIZE;
    const oz = cz * CHUNK_SIZE;

    // ---- 1. Terrain columns --------------------------------------------------
    for (let z = 0; z < CHUNK_SIZE; z++) {
      for (let x = 0; x < CHUNK_SIZE; x++) {
        const wx = ox + x;
        const wz = oz + z;
        const h = this.heightAt(wx, wz);
        const biome = this.biomeAt(wx, wz);
        const beach = h <= WATER_LEVEL + 2 && h >= WATER_LEVEL - 3;
        const alpine = h > 72;

        let top = B.GRASS;
        let sub = B.DIRT;
        let subDepth = 4;

        if (alpine) {
          top = h > 83 ? B.SNOW : B.STONE;
          sub = B.STONE;
          subDepth = 2;
        } else if (biome === BIOME.DESERT) {
          top = B.SAND;
          sub = B.SANDSTONE;
          subDepth = 7;
        } else if (biome === BIOME.SNOW) {
          top = B.SNOW;
          sub = B.DIRT;
          subDepth = 3;
        }

        if (beach && !alpine) {
          top = B.SAND;
          sub = B.SAND;
          subDepth = 4;
        }

        if (h < WATER_LEVEL) {
          top = hash2(wx, wz, this.seed + 71) < 0.22 ? B.GRAVEL : B.SAND;
          if (biome === BIOME.DESERT) top = B.SAND;
          if (hash2(wx, wz, this.seed + 72) < 0.06) top = B.CLAY;
          sub = hash2(wx, wz, this.seed + 73) < 0.1 ? B.CLAY : B.SAND;
          subDepth = 3;
        }

        for (let y = 0; y <= h; y++) {
          let id;
          if (y === 0) {
            id = B.BEDROCK;
          } else if (y < 3 && hash3(wx, y, wz, this.seed + 1) < 0.55) {
            id = B.BEDROCK;
          } else if (y === h) {
            id = top;
          } else if (y > h - subDepth) {
            id = sub;
          } else {
            id = B.STONE;
          }

          // Caves (never break the very top of the world or the bedrock floor)
          if (id !== B.BEDROCK && y > 1 && y < h - 1) {
            if (this.caveAt(wx, y, wz, h)) {
              id = B.AIR;
            }
          }

          // Ore veins, distributed in coarse 2x2x2 clusters.
          if (id === B.STONE) {
            const yy = y >> 1;
            if (y < 15 && hash3(wx >> 1, yy, wz >> 1, this.seed + 501) < 0.00009) id = B.DIAMOND_ORE;
            else if (y < 29 && hash3(wx >> 1, yy, wz >> 1, this.seed + 502) < 0.0002) id = B.GOLD_ORE;
            else if (y < 47 && hash3(wx >> 1, yy, wz >> 1, this.seed + 503) < 0.0005) id = B.IRON_ORE;
            else if (y < 70 && hash3(wx >> 1, yy, wz >> 1, this.seed + 504) < 0.001) id = B.COAL_ORE;
          }

          if (id !== B.AIR) blocks[idx(x, y, z)] = id;
        }

        // Water / ice fill
        if (h < WATER_LEVEL) {
          const ice = biome === BIOME.SNOW;
          for (let y = h + 1; y <= WATER_LEVEL; y++) {
            blocks[idx(x, y, z)] =
              ice && y === WATER_LEVEL ? B.ICE : B.WATER;
          }
        }

        // Snow dusting on exposed alpine ground
        if (alpine && h + 1 < CHUNK_HEIGHT) {
          blocks[idx(x, h + 1, z)] = B.SNOW;
        }
      }
    }

    // ---- 2. Trees (including roots outside the chunk) ------------------------
    const rng = mulberry32((cx * 73856093) ^ (cz * 19349663) ^ this.seed);
    for (let wz = oz - 3; wz < oz + CHUNK_SIZE + 3; wz++) {
      for (let wx = ox - 3; wx < ox + CHUNK_SIZE + 3; wx++) {
        const biome = this.treeTypeAt(wx, wz);
        if (biome === null) continue;
        const h = this.heightAt(wx, wz);
        if (h <= WATER_LEVEL + 1 || h > 71) continue;

        // Avoid trees on extremely steep ground.
        const hn = this.heightAt(wx + 1, wz);
        const hz = this.heightAt(wx, wz + 1);
        if (Math.abs(hn - h) > 3 || Math.abs(hz - h) > 3) continue;

        const birch =
          biome === BIOME.SNOW ||
          (biome === BIOME.FOREST && hash2(wx, wz, this.seed + 913) < 0.33);
        const logId = birch ? B.BIRCH_LOG : B.OAK_LOG;
        const leafId = birch ? B.BIRCH_LEAVES : B.OAK_LEAVES;
        const trunkH = (birch ? 5 : 4) + Math.floor(hash2(wx, wz, this.seed + 914) * 3);
        const topY = h + trunkH;

        const put = (lx, ly, lz, id, onlyAir) => {
          if (lx < 0 || lx >= CHUNK_SIZE || lz < 0 || lz >= CHUNK_SIZE) return;
          if (ly < 0 || ly >= CHUNK_HEIGHT) return;
          const i = idx(lx, ly, lz);
          const cur = blocks[i];
          if (onlyAir && cur !== B.AIR && cur !== B.WATER &&
              cur !== B.FLOWER_RED && cur !== B.FLOWER_YELLOW && cur !== B.TALL_GRASS) return;
          if (cur === B.BEDROCK) return;
          blocks[i] = id;
        };

        // Trunk
        for (let y = h + 1; y <= topY; y++) {
          put(wx - ox, y, wz - oz, logId, false);
        }

        // Canopy
        const leafBottom = topY - 3;
        for (let y = leafBottom; y <= topY + 1; y++) {
          const dy = topY + 1 - y;
          let radius;
          if (dy <= 1) radius = 1;
          else if (dy === 2) radius = birch ? 1 : 2;
          else radius = birch ? 2 : 2;
          for (let dz = -radius; dz <= radius; dz++) {
            for (let dx = -radius; dx <= radius; dx++) {
              if (dx === 0 && dz === 0 && y <= topY) continue;
              if (radius === 2 && Math.abs(dx) === 2 && Math.abs(dz) === 2) {
                if (hash3(wx + dx, y, wz + dz, this.seed + 915) < 0.55) continue;
              }
              if (Math.abs(dx) === radius && Math.abs(dz) === radius && radius === 1) {
                if (hash3(wx + dx, y, wz + dz, this.seed + 916) < 0.4) continue;
              }
              put(wx - ox + dx, y, wz - oz + dz, leafId, true);
            }
          }
        }
      }
    }

    // ---- 3. Ground plants & cacti -------------------------------------------
    for (let z = 0; z < CHUNK_SIZE; z++) {
      for (let x = 0; x < CHUNK_SIZE; x++) {
        const wx = ox + x;
        const wz = oz + z;
        const h = this.heightAt(wx, wz);
        if (h >= CHUNK_HEIGHT - 1) continue;
        const biome = this.biomeAt(wx, wz);
        const above = blocks[idx(x, h + 1, z)];
        if (above !== B.AIR) continue;
        const ground = blocks[idx(x, h, z)];

        if (biome === BIOME.DESERT && ground === B.SAND) {
          if (hash2(wx, wz, this.seed + 921) < 0.007) {
            const ch = 1 + Math.floor(hash2(wx, wz, this.seed + 922) * 3);
            for (let i = 1; i <= ch && h + i < CHUNK_HEIGHT; i++) {
              blocks[idx(x, h + i, z)] = B.CACTUS;
            }
          }
          continue;
        }

        if (ground !== B.GRASS) continue;
        const r = hash2(wx, wz, this.seed + 923);
        let plant = 0;
        if (biome === BIOME.FOREST) {
          if (r < 0.17) plant = B.TALL_GRASS;
          else if (r < 0.19) plant = B.FLOWER_RED;
          else if (r < 0.215) plant = B.FLOWER_YELLOW;
        } else if (biome === BIOME.PLAINS) {
          if (r < 0.13) plant = B.TALL_GRASS;
          else if (r < 0.155) plant = B.FLOWER_RED;
          else if (r < 0.185) plant = B.FLOWER_YELLOW;
        } else if (biome === BIOME.SNOW) {
          if (r < 0.02) plant = B.TALL_GRASS;
        }
        if (plant) blocks[idx(x, h + 1, z)] = plant;
      }
    }

    // rng currently unused but kept seeded for future decoration passes
    void rng;
    return blocks;
  }

  /** Find a comfortable land spawn near (x, z). */
  findSpawn(x = 8, z = 8) {
    for (let r = 0; r < 96; r += 4) {
      for (let a = 0; a < 12; a++) {
        const ang = (a / 12) * Math.PI * 2;
        const sx = Math.floor(x + Math.cos(ang) * r);
        const sz = Math.floor(z + Math.sin(ang) * r);
        const h = this.heightAt(sx, sz);
        if (h > WATER_LEVEL + 2 && h < 70) {
          const biome = this.biomeAt(sx, sz);
          if (biome !== BIOME.DESERT || r > 8) {
            return { x: sx + 0.5, z: sz + 0.5, y: h + 2.1, h };
          }
        }
      }
    }
    return { x: x + 0.5, z: z + 0.5, y: WATER_LEVEL + 6, h: WATER_LEVEL + 4 };
  }
}
