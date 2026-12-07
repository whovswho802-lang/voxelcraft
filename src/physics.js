// -----------------------------------------------------------------------------
// Axis-separated AABB collision used by the player and simple animals.
// -----------------------------------------------------------------------------

import { isSolid } from './blocks.js';

const EPS = 1e-4;

/**
 * Move a box-shaped entity through the voxel world with collision resolution.
 * `pos` is the center of the entity's feet. Mutates pos/vel.
 */
export function moveWithCollision(world, pos, vel, halfWidth, height, dt, result = {}) {
  result.onGround = false;
  result.hitX = false;
  result.hitY = false;
  result.hitZ = false;

  const axes = ['y', 'x', 'z'];

  for (const axis of axes) {
    const delta = vel[axis] * dt;
    if (Math.abs(delta) < 1e-7) continue;
    const steps = Math.min(24, Math.max(1, Math.ceil(Math.abs(delta) / 0.18)));
    const step = delta / steps;

    for (let s = 0; s < steps; s++) {
      pos[axis] += step;

      const minX = Math.floor(pos.x - halfWidth);
      const maxX = Math.floor(pos.x + halfWidth - EPS);
      const minY = Math.floor(pos.y);
      const maxY = Math.floor(pos.y + height - EPS);
      const minZ = Math.floor(pos.z - halfWidth);
      const maxZ = Math.floor(pos.z + halfWidth - EPS);

      let hit = false;
      let hitBlock = null;

      scan: for (let by = minY; by <= maxY; by++) {
        for (let bz = minZ; bz <= maxZ; bz++) {
          for (let bx = minX; bx <= maxX; bx++) {
            if (!isSolid(world.getBlock(bx, by, bz))) continue;
            hit = true;
            hitBlock = { bx, by, bz };
            break scan;
          }
        }
      }

      if (hit) {
        if (axis === 'x') {
          pos.x = step > 0 ? hitBlock.bx - halfWidth - EPS : hitBlock.bx + 1 + halfWidth + EPS;
          result.hitX = true;
        } else if (axis === 'z') {
          pos.z = step > 0 ? hitBlock.bz - halfWidth - EPS : hitBlock.bz + 1 + halfWidth + EPS;
          result.hitZ = true;
        } else {
          if (step < 0) {
            pos.y = hitBlock.by + 1 + EPS;
            result.onGround = true;
          } else {
            pos.y = hitBlock.by - height - EPS;
            result.hitY = true;
          }
        }
        vel[axis] = 0;
        break;
      }

      // World floor safety
      if (pos.y < 0) {
        pos.y = 0;
        vel.y = 0;
        result.onGround = true;
      }
    }
  }

  return result;
}
