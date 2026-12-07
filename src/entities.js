// -----------------------------------------------------------------------------
// Wandering animals: cows, pigs and sheep with blocky models and simple AI.
// -----------------------------------------------------------------------------

import * as THREE from 'three';
import { mulberry32, damp } from './utils.js';
import { moveWithCollision } from './physics.js';
import { isLiquid, B } from './blocks.js';
import { WATER_LEVEL } from './config.js';

const rng = mulberry32(20260214);

function makeTexture(painter) {
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 16;
  const ctx = c.getContext('2d');
  painter(ctx);
  const t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function noisy(ctx, palette) {
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      ctx.fillStyle = palette[Math.floor(rng() * palette.length)];
      ctx.fillRect(x, y, 1, 1);
    }
  }
}

let MATS = null;

function getMaterials() {
  if (MATS) return MATS;
  const cowBodyTex = makeTexture((ctx) => {
    noisy(ctx, ['#f2f2f2', '#eaeaea', '#f7f7f7', '#e6e6e6']);
    ctx.fillStyle = '#2f2f2f';
    const blobs = [[2, 3, 4, 4], [10, 2, 4, 3], [5, 10, 3, 3], [11, 10, 3, 4], [1, 12, 3, 3]];
    for (const [bx, by, bw, bh] of blobs) {
      for (let y = 0; y < bh; y++) {
        for (let x = 0; x < bw; x++) {
          if (rng() < 0.8) ctx.fillRect(bx + x, by + y, 1, 1);
        }
      }
    }
  });
  const cowHeadTex = makeTexture((ctx) => {
    noisy(ctx, ['#f2f2f2', '#e9e9e9', '#f7f7f7']);
    ctx.fillStyle = '#2f2f2f';
    ctx.fillRect(2, 1, 4, 3);
    ctx.fillRect(10, 3, 4, 4);
    ctx.fillRect(1, 11, 3, 3);
    ctx.fillStyle = '#1a1a1a';
    ctx.fillRect(4, 7, 2, 2);
    ctx.fillRect(10, 7, 2, 2);
  });
  const pigTex = makeTexture((ctx) => {
    noisy(ctx, ['#e79a9a', '#e29292', '#f0a7a7', '#db8a8a']);
  });
  const pigFaceTex = makeTexture((ctx) => {
    noisy(ctx, ['#e79a9a', '#e29292', '#f0a7a7']);
    ctx.fillStyle = '#b56b6b';
    ctx.fillRect(1, 2, 3, 2);
    ctx.fillRect(12, 2, 3, 2);
    ctx.fillStyle = '#221a1a';
    ctx.fillRect(4, 6, 2, 2);
    ctx.fillRect(10, 6, 2, 2);
  });
  const woolTex = makeTexture((ctx) => {
    noisy(ctx, ['#efefef', '#e6e6e6', '#f7f7f7', '#dedede', '#f1f1f1']);
    ctx.fillStyle = '#d2d2d2';
    for (let i = 0; i < 18; i++) ctx.fillRect(Math.floor(rng() * 16), Math.floor(rng() * 16), 1, 1);
  });
  const sheepFaceTex = makeTexture((ctx) => {
    noisy(ctx, ['#d8c9b2', '#cfc0a9', '#e2d4be']);
    ctx.fillStyle = '#2b2620';
    ctx.fillRect(4, 6, 2, 2);
    ctx.fillRect(10, 6, 2, 2);
  });
  const blackTex = makeTexture((ctx) => noisy(ctx, ['#2f2f2f', '#282828', '#383838']));

  const lambert = (map) => new THREE.MeshLambertMaterial(map ? { map } : {});
  MATS = {
    cowBody: lambert(cowBodyTex),
    cowHead: lambert(cowHeadTex),
    cowLeg: lambert(blackTex),
    cowSnout: new THREE.MeshLambertMaterial({ color: 0xd79b9b }),
    horn: new THREE.MeshLambertMaterial({ color: 0xd8d2c2 }),
    pigBody: lambert(pigTex),
    pigHead: lambert(pigFaceTex),
    pigSnout: new THREE.MeshLambertMaterial({ color: 0xc47b7b }),
    pigLeg: new THREE.MeshLambertMaterial({ color: 0xd98c8c }),
    sheepWool: lambert(woolTex),
    sheepHead: lambert(sheepFaceTex),
    sheepLeg: new THREE.MeshLambertMaterial({ color: 0xcdbfa8 }),
    hoof: new THREE.MeshLambertMaterial({ color: 0x3a332c }),
  };
  return MATS;
}

function addBox(parent, w, h, d, mat, x, y, z) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

function buildCow() {
  const M = getMaterials();
  const group = new THREE.Group();
  addBox(group, 0.86, 0.8, 1.45, M.cowBody, 0, 1.02, 0);
  addBox(group, 0.6, 0.55, 0.52, M.cowHead, 0, 1.34, 0.92);
  addBox(group, 0.36, 0.2, 0.1, M.cowSnout, 0, 1.25, 1.2);
  addBox(group, 0.05, 0.16, 0.05, M.horn, -0.24, 1.63, 0.92);
  addBox(group, 0.05, 0.16, 0.05, M.horn, 0.24, 1.63, 0.92);
  addBox(group, 0.14, 0.1, 0.2, M.cowBody, -0.36, 1.48, 0.82);
  addBox(group, 0.14, 0.1, 0.2, M.cowBody, 0.36, 1.48, 0.82);
  addBox(group, 0.1, 0.3, 0.1, M.cowLeg, 0, 1.15, -0.72);
  const legs = [];
  for (const [x, z] of [[-0.28, 0.48], [0.28, 0.48], [-0.28, -0.48], [0.28, -0.48]]) {
    const pivot = new THREE.Group();
    pivot.position.set(x, 0.68, z);
    addBox(pivot, 0.2, 0.68, 0.2, M.cowLeg, 0, -0.34, 0);
    addBox(pivot, 0.21, 0.1, 0.21, M.hoof, 0, -0.66, 0);
    group.add(pivot);
    legs.push(pivot);
  }
  group.userData.legs = legs;
  group.userData.height = 1.7;
  return group;
}

function buildPig() {
  const M = getMaterials();
  const group = new THREE.Group();
  addBox(group, 0.72, 0.62, 1.18, M.pigBody, 0, 0.74, 0);
  addBox(group, 0.52, 0.46, 0.44, M.pigHead, 0, 0.9, 0.7);
  addBox(group, 0.26, 0.16, 0.1, M.pigSnout, 0, 0.84, 0.94);
  addBox(group, 0.1, 0.14, 0.06, M.pigBody, -0.17, 1.15, 0.68);
  addBox(group, 0.1, 0.14, 0.06, M.pigBody, 0.17, 1.15, 0.68);
  const legs = [];
  for (const [x, z] of [[-0.22, 0.38], [0.22, 0.38], [-0.22, -0.4], [0.22, -0.4]]) {
    const pivot = new THREE.Group();
    pivot.position.set(x, 0.44, z);
    addBox(pivot, 0.18, 0.44, 0.18, M.pigLeg, 0, -0.22, 0);
    group.add(pivot);
    legs.push(pivot);
  }
  group.userData.legs = legs;
  group.userData.height = 1.2;
  return group;
}

function buildSheep() {
  const M = getMaterials();
  const group = new THREE.Group();
  addBox(group, 0.82, 0.7, 1.22, M.sheepWool, 0, 0.88, 0);
  addBox(group, 0.7, 0.28, 1.0, M.sheepWool, 0, 1.24, 0);
  addBox(group, 0.44, 0.42, 0.46, M.sheepHead, 0, 1.08, 0.72);
  addBox(group, 0.16, 0.1, 0.05, M.sheepHead, -0.28, 1.2, 0.7);
  addBox(group, 0.16, 0.1, 0.05, M.sheepHead, 0.28, 1.2, 0.7);
  const legs = [];
  for (const [x, z] of [[-0.24, 0.4], [0.24, 0.4], [-0.24, -0.42], [0.24, -0.42]]) {
    const pivot = new THREE.Group();
    pivot.position.set(x, 0.55, z);
    addBox(pivot, 0.18, 0.55, 0.18, M.sheepLeg, 0, -0.275, 0);
    addBox(pivot, 0.19, 0.08, 0.19, M.hoof, 0, -0.52, 0);
    group.add(pivot);
    legs.push(pivot);
  }
  group.userData.legs = legs;
  group.userData.height = 1.5;
  return group;
}

const BUILDERS = { cow: buildCow, pig: buildPig, sheep: buildSheep };

class Animal {
  constructor(type, pos) {
    this.type = type;
    this.pos = pos.clone();
    this.vel = new THREE.Vector3();
    this.angle = rng() * Math.PI * 2;
    this.wishAngle = this.angle;
    this.timer = rng() * 3;
    this.moving = true;
    this.walkPhase = rng() * 10;
    this.soundTimer = 10 + rng() * 30;
    this.onGround = false;
    this.phys = {};
    this.alive = true;
    this.model = BUILDERS[type]();
    this.model.position.copy(this.pos);
    this.model.rotation.y = this.angle;
    this.model.scale.setScalar(1 + (rng() - 0.5) * 0.12);
    this.baseScale = this.model.scale.x;
    this.halfWidth = type === 'cow' ? 0.4 : 0.33;
    this.height = this.model.userData.height || 1.4;
  }

  update(dt, world, playerPos, audio) {
    this.timer -= dt;
    if (this.timer <= 0) {
      this.timer = 2.5 + rng() * 5;
      this.moving = rng() < 0.68;
      if (this.moving) this.wishAngle = rng() * Math.PI * 2;
    }

    const dirX = Math.sin(this.wishAngle);
    const dirZ = Math.cos(this.wishAngle);
    const aheadX = this.pos.x + dirX * 1.1;
    const aheadZ = this.pos.z + dirZ * 1.1;

    // Turn away from water, unloaded chunks and steep drops.
    if (this.moving) {
      const aheadChunk = world.getChunk(Math.floor(aheadX) >> 4, Math.floor(aheadZ) >> 4);
      const feet = world.getBlock(Math.floor(aheadX), Math.floor(this.pos.y + 0.3), Math.floor(aheadZ));
      const below = world.findGround(aheadX, aheadZ, Math.floor(this.pos.y) + 1);
      if (!aheadChunk || isLiquid(feet) || below < this.pos.y - 2.5) {
        this.wishAngle += Math.PI * (0.6 + rng() * 0.8);
        this.moving = false;
        this.timer = 0.8 + rng() * 1.5;
      }
    }

    const speed = this.moving ? 1.05 : 0;
    const tx = Math.sin(this.wishAngle) * speed;
    const tz = Math.cos(this.wishAngle) * speed;
    this.vel.x = damp(this.vel.x, tx, 6, dt);
    this.vel.z = damp(this.vel.z, tz, 6, dt);
    this.vel.y -= 24 * dt;

    const inWater = isLiquid(world.getBlock(
      Math.floor(this.pos.x), Math.floor(this.pos.y + 0.4), Math.floor(this.pos.z),
    ));
    if (inWater) this.vel.y = 3.2;

    moveWithCollision(world, this.pos, this.vel, this.halfWidth, this.height, dt, this.phys);
    this.onGround = this.phys.onGround;
    if ((this.phys.hitX || this.phys.hitZ) && this.onGround) this.vel.y = 6.2;

    const speedNow = Math.hypot(this.vel.x, this.vel.z);
    if (speedNow > 0.15) {
      const targetAngle = Math.atan2(this.vel.x, this.vel.z);
      let diff = targetAngle - this.angle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.angle += diff * Math.min(1, dt * 7);
      this.walkPhase += dt * speedNow * 7;
    }

    const legs = this.model.userData.legs || [];
    for (let i = 0; i < legs.length; i++) {
      const swing = Math.sin(this.walkPhase + (i < 2 ? 0 : Math.PI)) * 0.55 * Math.min(1, speedNow);
      legs[i].rotation.x = swing;
    }

    this.model.position.copy(this.pos);
    this.model.rotation.y = this.angle;
    const bob = Math.abs(Math.sin(this.walkPhase * 2)) * 0.03 * Math.min(1, speedNow);
    this.model.position.y += bob;

    this.soundTimer -= dt;
    if (this.soundTimer <= 0) {
      this.soundTimer = 18 + rng() * 35;
      if (this.pos.distanceTo(playerPos) < 24) audio.animal(this.type);
    }

    if (this.pos.y < -5) this.alive = false;
    if (this.pos.distanceTo(playerPos) > 92) this.alive = false;
  }

  dispose() {
    this.model.traverse((o) => {
      if (o.isMesh) o.geometry.dispose();
    });
    if (this.model.parent) this.model.parent.remove(this.model);
  }
}

export class EntityManager {
  constructor(scene, world, audio) {
    this.scene = scene;
    this.world = world;
    this.audio = audio;
    this.animals = [];
    this.group = new THREE.Group();
    this.group.name = 'animals';
    scene.add(this.group);
    this.spawnTimer = 4;
    this.maxAnimals = 14;
    this.enabled = false;
  }

  findSpawnPoint(playerPos, minDist = 14, maxDist = 46) {
    for (let i = 0; i < 28; i++) {
      const ang = rng() * Math.PI * 2;
      const dist = minDist + rng() * (maxDist - minDist);
      const x = Math.floor(playerPos.x + Math.cos(ang) * dist);
      const z = Math.floor(playerPos.z + Math.sin(ang) * dist);
      const cx = x >> 4;
      const cz = z >> 4;
      if (!this.world.getChunk(cx, cz)) continue;
      const gy = this.world.findGround(x, z);
      if (gy < WATER_LEVEL + 1 || gy < 1) continue;
      const ground = this.world.getBlock(x, gy, z);
      if (ground !== B.GRASS && ground !== B.SNOW && ground !== B.SAND) continue;
      if (this.world.getBlock(x, gy + 1, z) !== B.AIR) continue;
      if (this.world.getBlock(x, gy + 2, z) !== B.AIR) continue;
      return new THREE.Vector3(x + 0.5, gy + 1.02, z + 0.5);
    }
    return null;
  }

  spawnOne(playerPos, minDist = 14, maxDist = 46) {
    if (this.animals.length >= this.maxAnimals) return null;
    const p = this.findSpawnPoint(playerPos, minDist, maxDist);
    if (!p) return null;
    const roll = rng();
    const type = roll < 0.38 ? 'cow' : roll < 0.72 ? 'pig' : 'sheep';
    const animal = new Animal(type, p);
    this.animals.push(animal);
    this.group.add(animal.model);
    return animal;
  }

  populate(playerPos, count = 8) {
    for (let i = 0; i < count; i++) this.spawnOne(playerPos, 8, 52);
  }

  update(dt, playerPos, enabled) {
    this.enabled = enabled;
    if (!enabled) return;

    for (let i = this.animals.length - 1; i >= 0; i--) {
      const a = this.animals[i];
      a.update(dt, this.world, playerPos, this.audio);
      if (!a.alive) {
        a.dispose();
        this.animals.splice(i, 1);
      }
    }

    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      this.spawnTimer = 7;
      if (this.animals.length < this.maxAnimals) this.spawnOne(playerPos);
    }
  }

  clear() {
    for (const a of this.animals) a.dispose();
    this.animals.length = 0;
  }

  dispose() {
    this.clear();
    this.scene.remove(this.group);
  }
}
