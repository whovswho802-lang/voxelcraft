// -----------------------------------------------------------------------------
// Greedy voxel mesher with baked ambient occlusion.
//
// Each chunk is turned into three optimized meshes:
//   - opaque  : solid blocks
//   - cutout  : glass / ice / cross-shaped plants
//   - water   : translucent liquids
//
// Faces are merged into large rectangles (greedy meshing); a tiny shader patch
// repeats the atlas tile across the merged quad. AO is baked into vertex colors.
// -----------------------------------------------------------------------------

import * as THREE from 'three';
import { CHUNK_SIZE, CHUNK_HEIGHT } from './config.js';
import {
  B, isOpaque, renderType, faceTile,
} from './blocks.js';
import { tileOrigin, TILE_NAMES, TILE_INDEX } from './textures.js';

const CS = CHUNK_SIZE;
const H = CHUNK_HEIGHT;
const LAYER = CS * CS;
const DIMS = [CS, H, CS];
const MAX_CELLS = CS * H;
const AO_FACTORS = [0.5, 0.68, 0.84, 1.0];

// Face descriptors.  u/v axes are chosen so side textures stay upright and
// cross(uDir, vDir) == face normal, which keeps winding consistent.
const DIRS = [
  { axis: 0, dir: 1, uAxis: 2, uSign: -1, vAxis: 1, vSign: 1, shade: 0.72, n: [1, 0, 0] },
  { axis: 0, dir: -1, uAxis: 2, uSign: 1, vAxis: 1, vSign: 1, shade: 0.72, n: [-1, 0, 0] },
  { axis: 1, dir: 1, uAxis: 0, uSign: 1, vAxis: 2, vSign: -1, shade: 1.0, n: [0, 1, 0] },
  { axis: 1, dir: -1, uAxis: 0, uSign: 1, vAxis: 2, vSign: 1, shade: 0.48, n: [0, -1, 0] },
  { axis: 2, dir: 1, uAxis: 0, uSign: 1, vAxis: 1, vSign: 1, shade: 0.88, n: [0, 0, 1] },
  { axis: 2, dir: -1, uAxis: 0, uSign: -1, vAxis: 1, vSign: 1, shade: 0.88, n: [0, 0, -1] },
];

class MeshBuilder {
  constructor() {
    this.positions = [];
    this.normals = [];
    this.uvs = [];
    this.colors = [];
    this.tileOrigins = [];
    this.indices = [];
    this.count = 0;
  }

  addVertex(x, y, z, nx, ny, nz, u, v, shade, tile) {
    this.positions.push(x, y, z);
    this.normals.push(nx, ny, nz);
    this.uvs.push(u, v);
    this.colors.push(shade, shade, shade);
    this.tileOrigins.push(tile[0], tile[1]);
    return this.count++;
  }

  addQuad(p0, p1, p2, p3, uv, aoLevels, faceShade, tileName, tileOriginCache) {
    const t = tileOriginCache[tileName] || (tileOriginCache[tileName] = tileOrigin(tileName));
    const shade = (ao) => faceShade * AO_FACTORS[ao];
    const n = this._normal;
    const i0 = this.addVertex(p0[0], p0[1], p0[2], n[0], n[1], n[2], uv[0], uv[1], shade(aoLevels[0]), t);
    const i1 = this.addVertex(p1[0], p1[1], p1[2], n[0], n[1], n[2], uv[2], uv[3], shade(aoLevels[1]), t);
    const i2 = this.addVertex(p2[0], p2[1], p2[2], n[0], n[1], n[2], uv[4], uv[5], shade(aoLevels[2]), t);
    const i3 = this.addVertex(p3[0], p3[1], p3[2], n[0], n[1], n[2], uv[6], uv[7], shade(aoLevels[3]), t);

    // Alternate the split diagonal to hide AO interpolation artifacts.
    if (aoLevels[0] + aoLevels[2] >= aoLevels[1] + aoLevels[3]) {
      this.indices.push(i0, i1, i2, i0, i2, i3);
    } else {
      this.indices.push(i1, i2, i3, i1, i3, i0);
    }
  }

  buildGeometry() {
    if (this.indices.length === 0) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.normals, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    g.setAttribute('aTileOrigin', new THREE.Float32BufferAttribute(this.tileOrigins, 2));
    g.setIndex(this.indices);
    g.computeBoundingSphere();
    return g;
  }
}

function faceVisible(self, neighbor) {
  if (neighbor === 0) return true;
  const nt = renderType(neighbor);
  if (nt === 'liquid') return renderType(self) !== 'liquid';
  if (isOpaque(neighbor)) return false;
  if (neighbor === self) return false;
  return true;
}

/**
 * Build geometry for one chunk.
 * @param {World} world
 * @param {Chunk} chunk
 */
export function buildChunkMeshes(world, chunk) {
  const { cx, cz, blocks } = chunk;
  const ox = cx * CS;
  const oz = cz * CS;

  const get = (lx, ly, lz) => {
    if (ly < 0) return B.BEDROCK;
    if (ly >= H) return B.AIR;
    if (lx >= 0 && lx < CS && lz >= 0 && lz < CS) {
      return blocks[lx + lz * CS + ly * LAYER];
    }
    return world.getBlock(ox + lx, ly, oz + lz);
  };

  const opaque = new MeshBuilder();
  const cutout = new MeshBuilder();
  const water = new MeshBuilder();

  const tileCache = Object.create(null);
  const solidAO = (x, y, z) => (isOpaque(get(x, y, z)) ? 1 : 0);

  const maskKey = new Uint32Array(MAX_CELLS);
  const maskTile = new Uint16Array(MAX_CELLS);
  const maskAo = new Uint8Array(MAX_CELLS * 4);

  for (let di = 0; di < 6; di++) {
    const D = DIRS[di];
    const { axis, dir, uAxis, uSign, vAxis, vSign, shade, n } = D;
    const sliceCount = DIMS[axis];
    const uSize = DIMS[uAxis];
    const vSize = DIMS[vAxis];
    const cells = uSize * vSize;

    const builderFor = (id) => {
      const rt = renderType(id);
      if (rt === 'liquid') return water;
      if (rt === 'cutout') return cutout;
      return opaque;
    };

    const uVec = [0, 0, 0];
    uVec[uAxis] = uSign;
    const vVec = [0, 0, 0];
    vVec[vAxis] = vSign;

    for (let slice = 0; slice < sliceCount; slice++) {
      maskKey.fill(0, 0, cells);
      let any = false;

      for (let v = 0; v < vSize; v++) {
        for (let u = 0; u < uSize; u++) {
          const bp = [0, 0, 0];
          bp[axis] = slice;
          bp[uAxis] = uSign > 0 ? u : uSize - 1 - u;
          bp[vAxis] = vSign > 0 ? v : vSize - 1 - v;

          const self = get(bp[0], bp[1], bp[2]);
          if (self === 0) continue;
          const rt = renderType(self);
          if (rt === 'none' || rt === 'cross') continue;

          const nbp = [bp[0], bp[1], bp[2]];
          nbp[axis] += dir;
          const neighbor = get(nbp[0], nbp[1], nbp[2]);
          if (!faceVisible(self, neighbor)) continue;

          let face = 'side';
          if (axis === 1) face = dir > 0 ? 'top' : 'bottom';
          const tileName = faceTile(self, face);
          const tIndex = TILE_INDEX[tileName] || 0;

          let ao0 = 3, ao1 = 3, ao2 = 3, ao3 = 3;
          if (rt !== 'liquid') {
            // Corner AO, evaluated in the empty neighbor cell.
            const uOff = [0, 0, 0];
            const vOff = [0, 0, 0];
            const evalCorner = (cu, cv) => {
              uOff[uAxis] = uVec[uAxis] * (cu === 0 ? -1 : 1);
              vOff[vAxis] = vVec[vAxis] * (cv === 0 ? -1 : 1);
              const s1 = solidAO(nbp[0] + uOff[0], nbp[1] + uOff[1], nbp[2] + uOff[2]);
              const s2 = solidAO(nbp[0] + vOff[0], nbp[1] + vOff[1], nbp[2] + vOff[2]);
              const c = solidAO(
                nbp[0] + uOff[0] + vOff[0],
                nbp[1] + uOff[1] + vOff[1],
                nbp[2] + uOff[2] + vOff[2],
              );
              return s1 && s2 ? 0 : 3 - (s1 + s2 + c);
            };
            ao0 = evalCorner(0, 0);
            ao1 = evalCorner(1, 0);
            ao2 = evalCorner(1, 1);
            ao3 = evalCorner(0, 1);
          }

          const key =
            (self & 0xff) |
            ((tIndex & 0xff) << 8) |
            ((ao0 & 3) << 16) |
            ((ao1 & 3) << 18) |
            ((ao2 & 3) << 20) |
            ((ao3 & 3) << 22);

          const m = v * uSize + u;
          maskKey[m] = key;
          maskTile[m] = tIndex;
          maskAo[m * 4] = ao0;
          maskAo[m * 4 + 1] = ao1;
          maskAo[m * 4 + 2] = ao2;
          maskAo[m * 4 + 3] = ao3;
          any = true;
        }
      }

      if (!any) continue;

      for (let v = 0; v < vSize; v++) {
        for (let u = 0; u < uSize; u++) {
          const m = v * uSize + u;
          const key = maskKey[m];
          if (!key) continue;

          let w = 1;
          while (u + w < uSize && maskKey[v * uSize + u + w] === key) w++;
          let h = 1;
          heightLoop: while (v + h < vSize) {
            for (let i = 0; i < w; i++) {
              if (maskKey[(v + h) * uSize + u + i] !== key) break heightLoop;
            }
            h++;
          }

          const blockId = key & 0xff;
          const tIndex = maskTile[m];
          const tileName = TILE_NAMES[tIndex] || 'stone';
          const ao0 = maskAo[m * 4];
          const ao1 = maskAo[m * 4 + 1];
          const ao2 = maskAo[m * 4 + 2];
          const ao3 = maskAo[m * 4 + 3];

          // Starting cell block coordinates.
          const bp = [0, 0, 0];
          bp[axis] = slice;
          bp[uAxis] = uSign > 0 ? u : uSize - 1 - u;
          bp[vAxis] = vSign > 0 ? v : vSize - 1 - v;

          const base = [bp[0], bp[1], bp[2]];
          base[axis] += dir > 0 ? 1 : 0;
          base[uAxis] += uSign > 0 ? 0 : 1;
          base[vAxis] += vSign > 0 ? 0 : 1;

          // Slightly lower the surface of exposed water.
          let yOffset = 0;
          const isLiquid = renderType(blockId) === 'liquid';
          if (isLiquid) {
            if (axis === 1 && dir > 0) {
              yOffset = -0.12;
            } else if (axis !== 1 && vAxis === 1) {
              // Does the top edge of this quad sit at the water surface?
              const topCell = [bp[0], bp[1], bp[2]];
              topCell[vAxis] += vSign * (h - 1);
              const above = get(topCell[0], topCell[1] + 1, topCell[2]);
              if (renderType(above) !== 'liquid') {
                // p2 and p3 are the upper pair of vertices on side faces.
                // Handled below with a flag rather than by moving all corners.
                yOffset = -0.12;
              }
            }
          }

          const p0 = [base[0], base[1], base[2]];
          const p1 = [base[0] + uVec[0] * w, base[1] + uVec[1] * w, base[2] + uVec[2] * w];
          const p2 = [base[0] + uVec[0] * w + vVec[0] * h, base[1] + uVec[1] * w + vVec[1] * h, base[2] + uVec[2] * w + vVec[2] * h];
          const p3 = [base[0] + vVec[0] * h, base[1] + vVec[1] * h, base[2] + vVec[2] * h];

          if (isLiquid && axis !== 1 && yOffset !== 0) {
            // Only the top edge of the side quad should be lowered.
            p2[1] += yOffset;
            p3[1] += yOffset;
          } else if (isLiquid && axis === 1 && dir > 0) {
            p0[1] += yOffset; p1[1] += yOffset; p2[1] += yOffset; p3[1] += yOffset;
          }

          const builder = builderFor(blockId);
          builder._normal = n;
          builder.addQuad(
            p0, p1, p2, p3,
            [0, 0, w, 0, w, h, 0, h],
            [ao0, ao1, ao2, ao3],
            shade,
            tileName,
            tileCache,
          );

          for (let dv = 0; dv < h; dv++) {
            for (let du = 0; du < w; du++) {
              maskKey[(v + dv) * uSize + u + du] = 0;
            }
          }
        }
      }
    }
  }

  // ---- Cross-shaped plants (flowers / tall grass) ---------------------------
  for (let y = 1; y < H; y++) {
    for (let z = 0; z < CS; z++) {
      for (let x = 0; x < CS; x++) {
        const id = blocks[x + z * CS + y * LAYER];
        if (id === 0 || renderType(id) !== 'cross') continue;
        const tileName = faceTile(id, 'side');
        cutout._normal = [0, 1, 0];
        const inset = 0.13;
        const x0 = x + inset, x1 = x + 1 - inset;
        const z0 = z + inset, z1 = z + 1 - inset;

        cutout.addQuad(
          [x0, y, z0], [x1, y, z1], [x1, y + 1, z1], [x0, y + 1, z0],
          [0, 0, 1, 0, 1, 1, 0, 1],
          [3, 3, 3, 3],
          0.94,
          tileName,
          tileCache,
        );
        cutout.addQuad(
          [x0, y, z1], [x1, y, z0], [x1, y + 1, z0], [x0, y + 1, z1],
          [0, 0, 1, 0, 1, 1, 0, 1],
          [3, 3, 3, 3],
          0.84,
          tileName,
          tileCache,
        );
      }
    }
  }

  return {
    opaque: opaque.buildGeometry(),
    cutout: cutout.buildGeometry(),
    water: water.buildGeometry(),
  };
}
