// -----------------------------------------------------------------------------
// First-person player: movement, swimming, creative flight, collision,
// health / hunger / air, fall damage and voxel ray casting.
// -----------------------------------------------------------------------------

import * as THREE from 'three';
import {
  PLAYER_WIDTH, PLAYER_HEIGHT, PLAYER_EYE, PLAYER_REACH,
  GRAVITY, JUMP_SPEED, WALK_SPEED, SPRINT_SPEED, SWIM_SPEED, FLY_SPEED,
} from './config.js';
import { moveWithCollision } from './physics.js';
import { isLiquid, isTargetable } from './blocks.js';
import { damp, clamp } from './utils.js';

export class Player {
  constructor(spawn, mode = 'survival') {
    this.pos = new THREE.Vector3(spawn.x, spawn.y, spawn.z);
    this.vel = new THREE.Vector3();
    this.spawnPoint = this.pos.clone();
    this.yaw = 0;
    this.pitch = 0;
    this.mode = mode;
    this.flying = false;

    this.health = 20;
    this.maxHealth = 20;
    this.hunger = 20;
    this.maxHunger = 20;
    this.air = 10;
    this.alive = true;

    this.onGround = false;
    this.inWater = false;
    this.headInWater = false;
    this.sprinting = false;
    this.walkSpeed = 0;

    this.bobPhase = 0;
    this.bobAmount = 0;
    this.bobOffset = 0;
    this.bobRoll = 0;

    this.fallStart = this.pos.y;
    this.hurtCooldown = 0;
    this.hurtFlash = 0;
    this.regenTimer = 0;
    this.starveTimer = 0;
    this.drownTimer = 0;

    this._jumpHeld = false;
    this._jumpBuffer = 0;
    this._coyote = 0;

    this.callbacks = {
      onDamage: null,
      onDeath: null,
      onLand: null,
      onSplash: null,
    };

    this._wish = new THREE.Vector3();
    this._eye = new THREE.Vector3();
    this._dir = new THREE.Vector3();
    this._phys = {};
  }

  setMode(mode) {
    this.mode = mode;
    if (mode !== 'creative') this.flying = false;
  }

  toggleFly() {
    if (this.mode !== 'creative') return false;
    this.flying = !this.flying;
    this.vel.y = 0;
    return this.flying;
  }

  getEyePosition(out = this._eye) {
    out.set(this.pos.x, this.pos.y + PLAYER_EYE + this.bobOffset, this.pos.z);
    return out;
  }

  getDirection(out = this._dir) {
    const cp = Math.cos(this.pitch);
    out.set(-Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp);
    return out;
  }

  update(dt, world, input) {
    dt = Math.min(dt, 0.05);
    if (!this.alive) return;

    this.hurtCooldown = Math.max(0, this.hurtCooldown - dt);
    this.hurtFlash = Math.max(0, this.hurtFlash - dt);

    const bx = Math.floor(this.pos.x);
    const bz = Math.floor(this.pos.z);
    const wasInWater = this.inWater;
    this.inWater = isLiquid(world.getBlock(bx, Math.floor(this.pos.y + 0.4), bz));
    this.headInWater = isLiquid(world.getBlock(bx, Math.floor(this.pos.y + 1.5), bz));
    if (this.inWater && !wasInWater) this.callbacks.onSplash?.();

    const wish = input.wish || this._wish.set(0, 0, 0);
    const wishLen = Math.hypot(wish.x, wish.z);
    const wantSprint = input.sprint && wishLen > 0.1 && (this.mode === 'creative' || this.hunger > 6);
    this.sprinting = wantSprint && !this.headInWater;

    let maxSpeed = this.sprinting ? SPRINT_SPEED : WALK_SPEED;
    if (this.mode === 'creative' && this.flying) maxSpeed = FLY_SPEED;
    else if (this.inWater) maxSpeed = SWIM_SPEED;

    const control = this.onGround ? 16 : 6.5;
    this.vel.x = damp(this.vel.x, wish.x * maxSpeed, control, dt);
    this.vel.z = damp(this.vel.z, wish.z * maxSpeed, control, dt);

    const jumpPressed = input.jump && !this._jumpHeld;
    this._jumpHeld = input.jump;

    if (this.mode === 'creative' && this.flying) {
      const vertical = (input.flyUp ? 1 : 0) - (input.flyDown ? 1 : 0);
      this.vel.y = damp(this.vel.y, vertical * FLY_SPEED * 0.85, 12, dt);
    } else if (this.inWater) {
      if (input.jump) {
        this.vel.y = damp(this.vel.y, 3.6, 10, dt);
      } else {
        this.vel.y -= 11 * dt;
        if (this.vel.y < -3.2) this.vel.y = -3.2;
      }
    } else {
      this._coyote = this.onGround ? 0.11 : Math.max(0, this._coyote - dt);
      if (jumpPressed) this._jumpBuffer = 0.14;
      this._jumpBuffer = Math.max(0, this._jumpBuffer - dt);
      if (this._jumpBuffer > 0 && this._coyote > 0) {
        this.vel.y = JUMP_SPEED;
        this._jumpBuffer = 0;
        this._coyote = 0;
        this.onGround = false;
      }
      this.vel.y -= GRAVITY * dt;
      this.vel.y = Math.max(this.vel.y, -55);
    }

    const wasOnGround = this.onGround;
    const oldY = this.pos.y;
    moveWithCollision(
      world, this.pos, this.vel,
      PLAYER_WIDTH / 2, PLAYER_HEIGHT, dt, this._phys,
    );
    this.onGround = this._phys.onGround;

    if (!wasOnGround && this.onGround && this.vel.y <= 0.01) {
      this.callbacks.onLand?.(oldY - this.pos.y);
    }

    // Fall damage
    if (this.inWater) {
      this.fallStart = this.pos.y;
    } else if (!this.onGround) {
      this.fallStart = Math.max(this.fallStart, this.pos.y);
    } else {
      const fallDist = this.fallStart - this.pos.y;
      if (fallDist > 3.4 && this.mode === 'survival') {
        this.damage(Math.max(1, Math.floor(fallDist - 3)), 'fall');
      }
      this.fallStart = this.pos.y;
    }

    // Air / drowning
    if (this.headInWater) {
      this.air = Math.max(0, this.air - dt * 1.05);
      if (this.air <= 0) {
        this.drownTimer += dt;
        if (this.drownTimer > 1.25) {
          this.drownTimer = 0;
          this.damage(2, 'drown');
        }
      }
    } else {
      this.air = Math.min(10, this.air + dt * 5);
      this.drownTimer = 0;
    }

    // Survival vitals
    if (this.mode === 'survival') {
      const drain = 0.0016 + (wishLen > 0.1 ? 0.006 : 0) + (this.sprinting ? 0.026 : 0);
      this.hunger = Math.max(0, this.hunger - drain * dt);

      if (this.hunger >= 16 && this.health < this.maxHealth) {
        this.regenTimer += dt;
        if (this.regenTimer > 5) {
          this.regenTimer = 0;
          this.health = Math.min(this.maxHealth, this.health + 1);
          this.hunger = Math.max(0, this.hunger - 0.7);
        }
      } else {
        this.regenTimer = 0;
      }

      if (this.hunger <= 0) {
        this.starveTimer += dt;
        if (this.starveTimer > 4) {
          this.starveTimer = 0;
          this.damage(1, 'starve');
        }
      } else {
        this.starveTimer = 0;
      }
    } else {
      this.health = this.maxHealth;
      this.hunger = this.maxHunger;
      this.air = 10;
    }

    // Head bob
    const hspeed = Math.hypot(this.vel.x, this.vel.z);
    if (this.onGround && hspeed > 0.25 && !this.flying) {
      this.bobPhase += dt * hspeed * 1.9;
      this.bobAmount = damp(this.bobAmount, clamp(hspeed / SPRINT_SPEED, 0, 1), 10, dt);
    } else {
      this.bobAmount = damp(this.bobAmount, 0, 8, dt);
    }
    this.bobOffset = Math.sin(this.bobPhase) * 0.045 * this.bobAmount;
    this.bobRoll = Math.cos(this.bobPhase * 0.5) * 0.006 * this.bobAmount;
    this.walkSpeed = hspeed;
  }

  damage(amount, cause = 'hurt') {
    if (!this.alive || this.mode !== 'survival' || amount <= 0) return;
    if (this.hurtCooldown > 0) return;
    this.health = Math.max(0, this.health - amount);
    this.hurtCooldown = 0.55;
    this.hurtFlash = 0.38;
    this.callbacks.onDamage?.(amount, cause);
    if (this.health <= 0) {
      this.health = 0;
      this.alive = false;
      this.callbacks.onDeath?.(cause);
    }
  }

  heal(amount) {
    this.health = Math.min(this.maxHealth, this.health + amount);
  }

  eat(hunger = 5, health = 2) {
    this.hunger = Math.min(this.maxHunger, this.hunger + hunger);
    this.health = Math.min(this.maxHealth, this.health + health);
  }

  raycast(world, maxDist = PLAYER_REACH) {
    const eye = this.getEyePosition(new THREE.Vector3());
    const dir = this.getDirection(new THREE.Vector3());
    return raycastVoxel(world, eye, dir, maxDist);
  }

  respawn(spawn) {
    this.pos.set(spawn.x, spawn.y, spawn.z);
    this.vel.set(0, 0, 0);
    this.health = this.maxHealth;
    this.hunger = this.maxHunger;
    this.air = 10;
    this.alive = true;
    this.fallStart = this.pos.y;
    this.hurtCooldown = 1;
    this.hurtFlash = 0;
    this.drownTimer = 0;
    this.starveTimer = 0;
    this.regenTimer = 0;
  }

  serialize() {
    return {
      x: this.pos.x, y: this.pos.y, z: this.pos.z,
      yaw: this.yaw, pitch: this.pitch,
      health: this.health, hunger: this.hunger, air: this.air,
      flying: this.flying,
    };
  }

  load(data) {
    if (!data) return;
    if (typeof data.x === 'number') this.pos.set(data.x, data.y, data.z);
    if (typeof data.yaw === 'number') this.yaw = data.yaw;
    if (typeof data.pitch === 'number') this.pitch = data.pitch;
    if (typeof data.health === 'number') this.health = clamp(data.health, 0, 20);
    if (typeof data.hunger === 'number') this.hunger = clamp(data.hunger, 0, 20);
    if (typeof data.air === 'number') this.air = clamp(data.air, 0, 10);
    if (this.mode === 'creative') this.flying = !!data.flying;
    // A save written at the moment of death should not reload as a corpse.
    if (this.health <= 0) {
      this.health = this.maxHealth;
      this.hunger = this.maxHunger;
    }
    this.alive = true;
    this.spawnPoint.copy(this.pos);
    this.fallStart = this.pos.y;
  }
}

/** Amanatides & Woo voxel traversal. */
export function raycastVoxel(world, origin, dir, maxDist = PLAYER_REACH) {
  let x = Math.floor(origin.x);
  let y = Math.floor(origin.y);
  let z = Math.floor(origin.z);

  const stepX = dir.x > 0 ? 1 : dir.x < 0 ? -1 : 0;
  const stepY = dir.y > 0 ? 1 : dir.y < 0 ? -1 : 0;
  const stepZ = dir.z > 0 ? 1 : dir.z < 0 ? -1 : 0;

  const tDeltaX = stepX !== 0 ? Math.abs(1 / dir.x) : Infinity;
  const tDeltaY = stepY !== 0 ? Math.abs(1 / dir.y) : Infinity;
  const tDeltaZ = stepZ !== 0 ? Math.abs(1 / dir.z) : Infinity;

  let tMaxX = stepX > 0 ? (x + 1 - origin.x) / dir.x : stepX < 0 ? (x - origin.x) / dir.x : Infinity;
  let tMaxY = stepY > 0 ? (y + 1 - origin.y) / dir.y : stepY < 0 ? (y - origin.y) / dir.y : Infinity;
  let tMaxZ = stepZ > 0 ? (z + 1 - origin.z) / dir.z : stepZ < 0 ? (z - origin.z) / dir.z : Infinity;

  let nx = 0, ny = 0, nz = 0;
  let dist = 0;

  for (let i = 0; i < 128; i++) {
    const id = world.getBlock(x, y, z);
    if (isTargetable(id)) {
      return { x, y, z, nx, ny, nz, dist, id };
    }
    if (tMaxX <= tMaxY && tMaxX <= tMaxZ) {
      x += stepX;
      dist = tMaxX;
      tMaxX += tDeltaX;
      nx = -stepX; ny = 0; nz = 0;
    } else if (tMaxY <= tMaxZ) {
      y += stepY;
      dist = tMaxY;
      tMaxY += tDeltaY;
      nx = 0; ny = -stepY; nz = 0;
    } else {
      z += stepZ;
      dist = tMaxZ;
      tMaxZ += tDeltaZ;
      nx = 0; ny = 0; nz = -stepZ;
    }
    if (dist > maxDist) break;
  }
  return null;
}
