// -----------------------------------------------------------------------------
// Tiny pooled particle system for block breaking / footstep puffs.
// -----------------------------------------------------------------------------

import * as THREE from 'three';
import { mulberry32 } from './utils.js';

export class Particles {
  constructor(scene, count = 90) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.name = 'particles';
    scene.add(this.group);
    this.pool = [];
    this.active = [];
    this.rng = mulberry32(1337);
    const geo = new THREE.BoxGeometry(0.12, 0.12, 0.12);
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      mesh.frustumCulled = false;
      this.group.add(mesh);
      this.pool.push({ mesh, mat, life: 0 });
    }
  }

  spawn(x, y, z, color, count = 10, power = 3.2) {
    const rng = this.rng;
    for (let i = 0; i < count; i++) {
      const p = this.pool.find((p) => p.life <= 0);
      if (!p) break;
      p.life = 0.5 + rng() * 0.45;
      p.maxLife = p.life;
      p.vel = new THREE.Vector3(
        (rng() - 0.5) * power,
        rng() * power + 1.5,
        (rng() - 0.5) * power,
      );
      p.mesh.position.set(
        x + (rng() - 0.5) * 0.7,
        y + (rng() - 0.5) * 0.7 + 0.3,
        z + (rng() - 0.5) * 0.7,
      );
      p.mesh.rotation.set(rng() * 3, rng() * 3, rng() * 3);
      p.spin = (rng() - 0.5) * 12;
      const s = 0.5 + rng() * 0.9;
      p.mesh.scale.setScalar(s);
      p.mesh.visible = true;
      p.mat.color.set(color);
      p.mat.opacity = 1;
      this.active.push(p);
    }
  }

  update(dt) {
    for (let i = this.active.length - 1; i >= 0; i--) {
      const p = this.active[i];
      p.life -= dt;
      if (p.life <= 0) {
        p.mesh.visible = false;
        this.active.splice(i, 1);
        continue;
      }
      p.vel.y -= 18 * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.rotation.x += p.spin * dt;
      p.mesh.rotation.z += p.spin * 0.7 * dt;
      p.mat.opacity = Math.min(1, p.life / (p.maxLife * 0.5));
      const scale = 0.6 + (p.life / p.maxLife) * 0.6;
      p.mesh.scale.setScalar(scale);
    }
  }

  dispose() {
    this.scene.remove(this.group);
    this.group.traverse((o) => {
      if (o.isMesh) {
        o.geometry.dispose();
        o.material.dispose();
      }
    });
  }
}
