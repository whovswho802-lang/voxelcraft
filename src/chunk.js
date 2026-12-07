// -----------------------------------------------------------------------------
// A single 16 x 128 x 16 chunk of voxels.
// -----------------------------------------------------------------------------

import { CHUNK_SIZE, CHUNK_HEIGHT, CHUNK_VOLUME } from './config.js';

export class Chunk {
  constructor(cx, cz) {
    this.cx = cx;
    this.cz = cz;
    this.blocks = new Uint8Array(CHUNK_VOLUME);
    this.generated = false;
    this.dirty = true;
    this.meshQueued = false;
    this.meshes = null;
    this.triangles = 0;
  }

  get(x, y, z) {
    if (x < 0 || x >= CHUNK_SIZE || z < 0 || z >= CHUNK_SIZE || y < 0 || y >= CHUNK_HEIGHT) return 0;
    return this.blocks[x + z * CHUNK_SIZE + y * CHUNK_SIZE * CHUNK_SIZE];
  }

  set(x, y, z, id) {
    if (x < 0 || x >= CHUNK_SIZE || z < 0 || z >= CHUNK_SIZE || y < 0 || y >= CHUNK_HEIGHT) return;
    this.blocks[x + z * CHUNK_SIZE + y * CHUNK_SIZE * CHUNK_SIZE] = id;
  }
}
