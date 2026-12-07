// -----------------------------------------------------------------------------
// Chunk manager: generation, meshing, streaming, edits and unloading.
// -----------------------------------------------------------------------------

import * as THREE from 'three';
import { Chunk } from './chunk.js';
import { buildChunkMeshes } from './mesher.js';
import { TerrainGenerator } from './terrain.js';
import {
  CHUNK_SIZE, CHUNK_HEIGHT, WATER_LEVEL, UNLOAD_MARGIN,
} from './config.js';
import { isSolid, isLiquid, B } from './blocks.js';
import { chunkKey } from './utils.js';

const CS = CHUNK_SIZE;

export class World {
  constructor(scene, materials, seed, settings) {
    this.scene = scene;
    this.materials = materials;
    this.seed = seed | 0;
    this.generator = new TerrainGenerator(this.seed);
    this.chunks = new Map();
    this.edits = new Map();        // "x,y,z" -> { x, y, z, id }
    this.chunkEdits = new Map();   // "cx,cz" -> Map(localIndex -> id)

    this.group = new THREE.Group();
    this.group.name = 'chunks';
    scene.add(this.group);

    this.renderDistance = settings.renderDistance;
    this.genQueue = [];
    this.meshQueue = [];
    this.desired = new Set();
    this.playerChunk = { cx: 999999, cz: 999999 };
    this._lastChunk = null;
    this._lastCx = 1e9;
    this._lastCz = 1e9;
    this._sortTimer = 0;
    this.stats = { chunks: 0, triangles: 0, generatedThisFrame: 0 };
  }

  // ---- Basic access ---------------------------------------------------------

  getChunk(cx, cz) {
    return this.chunks.get(cx + ',' + cz);
  }

  getBlock(x, y, z) {
    if (y < 0 || y >= CHUNK_HEIGHT) return 0;
    const cx = x >> 4;
    const cz = z >> 4;
    let chunk;
    if (cx === this._lastCx && cz === this._lastCz) {
      chunk = this._lastChunk;
    } else {
      chunk = this.chunks.get(cx + ',' + cz);
      if (chunk) {
        this._lastCx = cx;
        this._lastCz = cz;
        this._lastChunk = chunk;
      }
    }
    if (!chunk) return 0;
    return chunk.blocks[(x & 15) + (z & 15) * CS + y * CS * CS];
  }

  isSolidAt(x, y, z) {
    return isSolid(this.getBlock(Math.floor(x), Math.floor(y), Math.floor(z)));
  }

  isWaterAt(x, y, z) {
    return isLiquid(this.getBlock(Math.floor(x), Math.floor(y), Math.floor(z)));
  }

  /** Highest solid block in a column, or -1. */
  findGround(x, z, from = CHUNK_HEIGHT - 1) {
    const bx = Math.floor(x);
    const bz = Math.floor(z);
    for (let y = Math.min(from, CHUNK_HEIGHT - 1); y >= 0; y--) {
      if (isSolid(this.getBlock(bx, y, bz))) return y;
    }
    return -1;
  }

  // ---- Edits ----------------------------------------------------------------

  recordEdit(x, y, z, id) {
    const key = x + ',' + y + ',' + z;
    this.edits.set(key, { x, y, z, id });
    const ck = (x >> 4) + ',' + (z >> 4);
    let m = this.chunkEdits.get(ck);
    if (!m) {
      m = new Map();
      this.chunkEdits.set(ck, m);
    }
    m.set((x & 15) + (z & 15) * CS + y * CS * CS, id);
  }

  ingestEdits(editArray) {
    if (!editArray) return;
    for (const e of editArray) {
      if (!Array.isArray(e) || e.length < 4) continue;
      const [x, y, z, id] = e;
      if (y < 1 || y >= CHUNK_HEIGHT) continue;
      this.recordEdit(x, y, z, id);
    }
  }

  exportEdits() {
    const out = [];
    for (const e of this.edits.values()) out.push([e.x, e.y, e.z, e.id]);
    return out;
  }

  applyEdits(chunk) {
    const m = this.chunkEdits.get(chunk.cx + ',' + chunk.cz);
    if (!m) return;
    for (const [index, id] of m) chunk.blocks[index] = id;
  }

  // ---- Editing blocks -------------------------------------------------------

  setBlock(x, y, z, id, record = true) {
    if (y < 1 || y >= CHUNK_HEIGHT) return false;
    const cx = x >> 4;
    const cz = z >> 4;
    const chunk = this.getChunk(cx, cz);
    if (!chunk) return false;
    const lx = x & 15;
    const lz = z & 15;
    chunk.blocks[lx + lz * CS + y * CS * CS] = id;
    if (record) this.recordEdit(x, y, z, id);

    this.markDirty(cx, cz);
    if (lx === 0) this.markDirty(cx - 1, cz);
    else if (lx === 15) this.markDirty(cx + 1, cz);
    if (lz === 0) this.markDirty(cx, cz - 1);
    else if (lz === 15) this.markDirty(cx, cz + 1);
    if (lx === 0 && lz === 0) this.markDirty(cx - 1, cz - 1);
    if (lx === 15 && lz === 0) this.markDirty(cx + 1, cz - 1);
    if (lx === 0 && lz === 15) this.markDirty(cx - 1, cz + 1);
    if (lx === 15 && lz === 15) this.markDirty(cx + 1, cz + 1);

    this._lastCx = 1e9; // invalidate cache
    return true;
  }

  markDirty(cx, cz) {
    const chunk = this.getChunk(cx, cz);
    if (!chunk) return;
    chunk.dirty = true;
    if (!chunk.meshQueued) {
      chunk.meshQueued = true;
      this.meshQueue.push(chunk);
    }
  }

  // ---- Generation / meshing -------------------------------------------------

  generateChunk(cx, cz) {
    if (this.chunks.has(cx + ',' + cz)) return this.chunks.get(cx + ',' + cz);
    const chunk = new Chunk(cx, cz);
    chunk.blocks = this.generator.generateChunk(cx, cz);
    this.applyEdits(chunk);
    chunk.generated = true;
    this.chunks.set(cx + ',' + cz, chunk);

    // A new neighbour may have rendered unsightly border faces.
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const n = this.getChunk(cx + dx, cz + dz);
      if (n && n.meshes) this.markDirty(cx + dx, cz + dz);
    }
    if (!chunk.meshQueued) {
      chunk.meshQueued = true;
      this.meshQueue.push(chunk);
    }
    this._lastCx = 1e9;
    return chunk;
  }

  async generateInitial(cx, cz, radius, onProgress) {
    const coords = [];
    for (let dz = -radius; dz <= radius; dz++) {
      for (let dx = -radius; dx <= radius; dx++) {
        if (dx * dx + dz * dz <= radius * radius + radius) {
          coords.push([cx + dx, cz + dz, dx * dx + dz * dz]);
        }
      }
    }
    coords.sort((a, b) => a[2] - b[2]);

    const total = coords.length;
    this.genQueue = [];
    for (let i = 0; i < total; i++) {
      const [gx, gz] = coords[i];
      this.generateChunk(gx, gz);
      if ((i & 3) === 0) {
        onProgress((i / total) * 0.45, 'Shaping terrain');
        await new Promise((r) => setTimeout(r, 0));
      }
    }

    // Mesh everything once all neighbours exist so border faces cull correctly.
    for (let i = 0; i < total; i++) {
      const [gx, gz] = coords[i];
      const chunk = this.getChunk(gx, gz);
      if (chunk) this.meshChunk(chunk);
      if ((i & 1) === 0) {
        onProgress(0.45 + (i / total) * 0.55, 'Building meshes');
        await new Promise((r) => setTimeout(r, 0));
      }
    }
    // Clear the queues that generateChunk/meshChunk populated.
    for (const c of this.meshQueue) c.meshQueued = false;
    this.meshQueue.length = 0;
    this.playerChunk = { cx: 999999, cz: 999999 };
    this.rebuildDesired(cx * CS + 8, cz * CS + 8);
    onProgress(1, 'Ready');
  }

  meshChunk(chunk) {
    const geoms = buildChunkMeshes(this, chunk);

    if (chunk.meshes) {
      for (const mesh of Object.values(chunk.meshes)) {
        this.group.remove(mesh);
        mesh.geometry.dispose();
      }
    }

    const meshes = {};
    const ox = chunk.cx * CS;
    const oz = chunk.cz * CS;
    let tris = 0;

    const add = (geo, mat, name, order) => {
      if (!geo) return;
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(ox, 0, oz);
      mesh.updateMatrix();
      mesh.matrixAutoUpdate = false;
      mesh.renderOrder = order;
      mesh.frustumCulled = true;
      mesh.name = `chunk_${chunk.cx}_${chunk.cz}_${name}`;
      this.group.add(mesh);
      meshes[name] = mesh;
      tris += geo.index ? geo.index.count / 3 : 0;
    };

    add(geoms.opaque, this.materials.opaque, 'opaque', 0);
    add(geoms.cutout, this.materials.cutout, 'cutout', 1);
    add(geoms.water, this.materials.water, 'water', 2);

    chunk.meshes = meshes;
    chunk.triangles = tris;
    chunk.dirty = false;
    chunk.meshQueued = false;
  }

  // ---- Streaming ------------------------------------------------------------

  rebuildDesired(px, pz) {
    const pcx = Math.floor(px / CS);
    const pcz = Math.floor(pz / CS);
    this.playerChunk = { cx: pcx, cz: pcz };
    const r = this.renderDistance;
    this.desired.clear();
    const coords = [];
    for (let dz = -r; dz <= r; dz++) {
      for (let dx = -r; dx <= r; dx++) {
        const d2 = dx * dx + dz * dz;
        if (d2 > r * r + r) continue;
        const cx = pcx + dx;
        const cz = pcz + dz;
        this.desired.add(cx + ',' + cz);
        if (!this.chunks.has(cx + ',' + cz)) coords.push([cx, cz, d2]);
      }
    }
    coords.sort((a, b) => a[2] - b[2]);
    this.genQueue = coords;

    // Unload far away chunks
    for (const [key, chunk] of this.chunks) {
      const dx = chunk.cx - pcx;
      const dz = chunk.cz - pcz;
      if (dx * dx + dz * dz > (r + UNLOAD_MARGIN) * (r + UNLOAD_MARGIN) + 8) {
        this.unloadChunk(key, chunk);
      }
    }
  }

  unloadChunk(key, chunk) {
    if (chunk.meshes) {
      for (const mesh of Object.values(chunk.meshes)) {
        this.group.remove(mesh);
        mesh.geometry.dispose();
      }
      chunk.meshes = null;
    }
    this.chunks.delete(key);
    if (this._lastChunk === chunk) {
      this._lastChunk = null;
      this._lastCx = 1e9;
    }
  }

  update(dt, playerPos) {
    const r = this.renderDistance;
    const pcx = Math.floor(playerPos.x / CS);
    const pcz = Math.floor(playerPos.z / CS);
    if (pcx !== this.playerChunk.cx || pcz !== this.playerChunk.cz) {
      this.rebuildDesired(playerPos.x, playerPos.z);
    }

    // Generate at most one chunk per frame from the nearest-first queue.
    this.stats.generatedThisFrame = 0;
    while (this.genQueue.length) {
      const [cx, cz] = this.genQueue[0];
      if (this.chunks.has(cx + ',' + cz)) {
        this.genQueue.shift();
        continue;
      }
      this.generateChunk(cx, cz);
      this.genQueue.shift();
      this.stats.generatedThisFrame = 1;
      break;
    }

    // Remesh with a small time budget, nearest chunks first.
    if (this.meshQueue.length) {
      this.meshQueue.sort((a, b) => {
        const da = (a.cx - pcx) ** 2 + (a.cz - pcz) ** 2;
        const db = (b.cx - pcx) ** 2 + (b.cz - pcz) ** 2;
        return da - db;
      });
      const start = performance.now();
      let count = 0;
      while (this.meshQueue.length) {
        const chunk = this.meshQueue.shift();
        chunk.meshQueued = false;
        if (!this.chunks.has(chunk.cx + ',' + chunk.cz)) continue;
        if (this.desired.size && !this.desired.has(chunk.cx + ',' + chunk.cz)) {
          if (!chunk.dirty) continue;
        }
        this.meshChunk(chunk);
        count++;
        if (count >= 2 || performance.now() - start > 5) break;
      }
    }

    // Stats
    this.stats.chunks = this.chunks.size;
    this.stats.triangles = 0;
    for (const c of this.chunks.values()) this.stats.triangles += c.triangles;
    void dt;
  }

  /** Used by the player safety net if they somehow outrun streaming. */
  ensureChunkAt(x, z) {
    const cx = Math.floor(x) >> 4;
    const cz = Math.floor(z) >> 4;
    if (!this.getChunk(cx, cz)) {
      this.generateChunk(cx, cz);
      const chunk = this.getChunk(cx, cz);
      if (chunk) this.meshChunk(chunk);
    }
  }

  setRenderDistance(r) {
    this.renderDistance = r;
    this.playerChunk = { cx: 999999, cz: 999999 };
  }

  getSnapshotStats() {
    return {
      chunks: this.chunks.size,
      edits: this.edits.size,
      triangles: Math.round(this.stats.triangles),
    };
  }

  dispose() {
    for (const chunk of this.chunks.values()) {
      if (chunk.meshes) {
        for (const mesh of Object.values(chunk.meshes)) {
          this.group.remove(mesh);
          mesh.geometry.dispose();
        }
      }
    }
    this.chunks.clear();
    this.meshQueue.length = 0;
    this.genQueue.length = 0;
    this.scene.remove(this.group);
  }
}

export { WATER_LEVEL, B };
