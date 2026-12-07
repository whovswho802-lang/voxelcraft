// -----------------------------------------------------------------------------
// Block mining / placement, target highlight, crack overlay and item drops.
// -----------------------------------------------------------------------------

import * as THREE from 'three';
import {
  B, blockDef, isLiquid, renderType, isSolid,
} from './blocks.js';
import { APPLE_ID } from './config.js';
import { itemLabel } from './inventory.js';

export class Interaction {
  constructor(opts) {
    this.scene = opts.scene;
    this.world = opts.world;
    this.player = opts.player;
    this.inventory = opts.inventory;
    this.materials = opts.materials;
    this.ui = opts.ui;
    this.audio = opts.audio;
    this.particles = opts.particles;
    this.onBlockChange = opts.onBlockChange || null;

    this.target = null;
    this.mining = null;
    this.rightCooldown = 0;
    this.leftHeld = false;
    this.enabled = false;

    const box = new THREE.BoxGeometry(1.004, 1.004, 1.004);
    this.selection = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(1.002, 1.002, 1.002)),
      this.materials.selectionMaterial,
    );
    this.selection.visible = false;
    this.selection.renderOrder = 4;
    this.scene.add(this.selection);

    this.crack = new THREE.Mesh(box, this.materials.crackMaterials[0]);
    this.crack.visible = false;
    this.crack.renderOrder = 3;
    this.crack.material.depthTest = true;
    this.scene.add(this.crack);

    this._crackStage = -1;
    this._placeCooldown = 0;
  }

  setEnabled(on) {
    this.enabled = on;
    if (!on) {
      this.selection.visible = false;
      this.crack.visible = false;
      this.mining = null;
    }
  }

  setTargetFromRay() {
    const hit = this.player.raycast(this.world);
    if (hit) {
      this.selection.visible = true;
      this.selection.position.set(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5);
    } else {
      this.selection.visible = false;
    }
    return hit;
  }

  update(dt, active, input) {
    this.enabled = active;
    this.rightCooldown = Math.max(0, this.rightCooldown - dt);

    if (!active) {
      this.selection.visible = false;
      this.crack.visible = false;
      this.mining = null;
      return;
    }

    const hit = this.setTargetFromRay();
    this.target = hit;

    if (input.left && hit && hit.id !== B.BEDROCK) {
      if (!this.mining || this.mining.x !== hit.x || this.mining.y !== hit.y || this.mining.z !== hit.z) {
        this.mining = { x: hit.x, y: hit.y, z: hit.z, progress: 0 };
      }
      const def = blockDef(hit.id);
      const time = this.player.mode === 'creative'
        ? 0.04
        : Math.max(0.06, def.hardness === Infinity ? 999 : def.hardness);
      this.mining.progress += dt / time;

      const stage = Math.min(5, Math.floor(this.mining.progress * 6));
      if (stage > 0) {
        this.crack.visible = true;
        this.crack.position.set(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5);
        if (stage !== this._crackStage) {
          this._crackStage = stage;
          this.crack.material = this.materials.crackMaterials[stage];
          this.audio.digTick();
        }
      }

      if (this.mining.progress >= 1) {
        this.breakBlock(hit);
        this.mining = null;
        this.crack.visible = false;
        this._crackStage = -1;
      }
    } else {
      this.mining = null;
      this.crack.visible = false;
      this._crackStage = -1;
    }

    if (input.right) {
      if (this.rightCooldown <= 0) {
        this.useSelected();
        this.rightCooldown = 0.24;
      }
    }
  }

  onMouseDown(button) {
    if (!this.enabled) return;
    if (button === 2) {
      this.useSelected();
      this.rightCooldown = 0.26;
    }
  }

  breakBlock(hit) {
    const id = hit.id;
    if (id === 0 || id === B.BEDROCK) return;
    if (isLiquid(id)) return;
    const def = blockDef(id);

    this.world.setBlock(hit.x, hit.y, hit.z, B.AIR);
    this.onBlockChange?.(hit.x, hit.y, hit.z, B.AIR);
    this.audio.breakBlock(def);
    this.particles.spawn(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5, def.color, 12);

    if (this.player.mode === 'survival') {
      if (def.drop !== null) this.giveItem(def.drop, 1);
      if (def.leaves) {
        if (Math.random() < 0.18) this.giveItem(APPLE_ID, 1);
      }
    }

    // Plants break when the block beneath them is removed.
    const above = this.world.getBlock(hit.x, hit.y + 1, hit.z);
    if (above && renderType(above) === 'cross') {
      const aboveDef = blockDef(above);
      this.world.setBlock(hit.x, hit.y + 1, hit.z, B.AIR);
      this.onBlockChange?.(hit.x, hit.y + 1, hit.z, B.AIR);
      this.particles.spawn(hit.x + 0.5, hit.y + 1.5, hit.z + 0.5, aboveDef.color, 5);
      if (this.player.mode === 'survival' && aboveDef.drop !== null) {
        this.giveItem(aboveDef.drop, 1);
      }
    }

    // Cacti above sand should topple.
    let cy = hit.y + 1;
    while (this.world.getBlock(hit.x, cy, hit.z) === B.CACTUS) {
      this.world.setBlock(hit.x, cy, hit.z, B.AIR);
      this.onBlockChange?.(hit.x, cy, hit.z, B.AIR);
      this.particles.spawn(hit.x + 0.5, cy + 0.5, hit.z + 0.5, blockDef(B.CACTUS).color, 8);
      if (this.player.mode === 'survival') this.giveItem(B.CACTUS, 1);
      cy++;
    }
  }

  giveItem(id, count) {
    const left = this.inventory.addItem(id, count);
    if (left > 0) {
      this.ui.toast(`Inventory full! Could not pick up ${itemLabel(id)}`);
    } else {
      this.ui.flashHotbar();
    }
  }

  useSelected() {
    const item = this.inventory.selectedItem();
    if (!item) return;

    if (item.id === APPLE_ID) {
      if (this.player.mode === 'creative') return;
      if (this.player.health >= this.player.maxHealth && this.player.hunger >= this.player.maxHunger) {
        this.ui.toast("You're not hungry.");
        return;
      }
      this.inventory.removeSelected(1);
      this.player.eat(5, 2);
      this.audio.eat();
      this.ui.toast('Apple eaten (+2♥)');
      this.ui.markInventoryDirty();
      return;
    }

    const hit = this.target || this.player.raycast(this.world);
    if (!hit) return;

    let px = hit.x + hit.nx;
    let py = hit.y + hit.ny;
    let pz = hit.z + hit.nz;
    if (renderType(hit.id) === 'cross') {
      px = hit.x; py = hit.y; pz = hit.z;
    }

    if (py < 1) return;
    const cur = this.world.getBlock(px, py, pz);
    if (cur !== B.AIR && !isLiquid(cur) && renderType(cur) !== 'cross') return;

    // Don't place inside the player.
    const p = this.player.pos;
    const overlap =
      px < p.x + 0.3 && px + 1 > p.x - 0.3 &&
      py < p.y + 1.8 && py + 1 > p.y &&
      pz < p.z + 0.3 && pz + 1 > p.z - 0.3;
    if (overlap) return;

    const def = blockDef(item.id);
    if (!def || def.id === 0) return;

    if (def.render === 'cross') {
      if (!isSolid(this.world.getBlock(px, py - 1, pz))) {
        this.ui.toast('Plants need solid ground.');
        return;
      }
    }

    if (this.player.mode === 'survival') {
      this.inventory.removeSelected(1);
      this.ui.markInventoryDirty();
    }

    this.world.setBlock(px, py, pz, item.id);
    this.onBlockChange?.(px, py, pz, item.id);
    this.audio.placeBlock(def);
  }

  /** Burst of particles at the player's feet, used for footsteps. */
  footstep(world, player) {
    const b = blockDef(world.getBlock(
      Math.floor(player.pos.x),
      Math.floor(player.pos.y - 0.2),
      Math.floor(player.pos.z),
    ));
    if (b && b.id !== 0) {
      this.particles.spawn(player.pos.x, player.pos.y + 0.05, player.pos.z, b.color, 2, 1.2);
    }
  }
}
