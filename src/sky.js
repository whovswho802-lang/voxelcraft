// -----------------------------------------------------------------------------
// Sky, sun/moon, stars, clouds, fog and the day/night light rig.
// -----------------------------------------------------------------------------

import * as THREE from 'three';
import { mulberry32, smoothstep, clamp } from './utils.js';
import { DEFAULT_RENDER_DISTANCE } from './config.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

function makeSunTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,240,1)');
  g.addColorStop(0.18, 'rgba(255,250,210,1)');
  g.addColorStop(0.32, 'rgba(255,232,150,0.9)');
  g.addColorStop(0.55, 'rgba(255,200,90,0.32)');
  g.addColorStop(1, 'rgba(255,190,80,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  ctx.fillStyle = 'rgba(255,255,235,0.95)';
  ctx.fillRect(22, 22, 20, 20);
  ctx.fillStyle = 'rgba(255,250,205,0.8)';
  ctx.fillRect(19, 25, 26, 14);
  ctx.fillRect(25, 19, 14, 26);
  return c;
}

function makeMoonTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(28, 28, 2, 32, 32, 24);
  g.addColorStop(0, 'rgba(240,245,255,1)');
  g.addColorStop(0.72, 'rgba(205,215,235,0.9)');
  g.addColorStop(0.88, 'rgba(160,180,215,0.28)');
  g.addColorStop(1, 'rgba(150,175,220,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(32, 32, 22, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(150,165,190,0.5)';
  ctx.beginPath();
  ctx.arc(25, 27, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(38, 35, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(29, 40, 2.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(40, 25, 2, 0, Math.PI * 2);
  ctx.fill();
  return c;
}

export class SkySystem {
  constructor(scene, materials, renderDistance = DEFAULT_RENDER_DISTANCE) {
    this.scene = scene;
    this.materials = materials;
    this.timeOfDay = 0.3;
    this.underwater = false;
    this.renderDistance = renderDistance;

    this.sunDir = V(0, 1, 0.3).normalize();
    this.moonDir = V(0, -1, -0.3).normalize();
    this.daylight = 1;
    this.sunset = 0;

    // ---- Colors ------------------------------------------------------------
    this.C_NIGHT_TOP = new THREE.Color(0x040817);
    this.C_NIGHT_HORIZON = new THREE.Color(0x0a1426);
    this.C_DAY_TOP = new THREE.Color(0x4a86e8);
    this.C_DAY_HORIZON = new THREE.Color(0xc3e5ff);
    this.C_SUNSET_TOP = new THREE.Color(0x3a3d6e);
    this.C_SUNSET_HORIZON = new THREE.Color(0xff8a4a);
    this.C_NIGHT_TINT = new THREE.Color(0.34, 0.4, 0.6);
    this.C_WHITE = new THREE.Color(1, 1, 1);
    this.C_SUNSET_LIGHT = new THREE.Color(0xffb277);

    // ---- Sky dome ----------------------------------------------------------
    this.skyUniforms = {
      uTop: { value: new THREE.Color(0x4a86e8) },
      uHorizon: { value: new THREE.Color(0xc3e5ff) },
      uSunColor: { value: new THREE.Color(0xfff2c0) },
      uSunDir: { value: this.sunDir.clone() },
      uGlow: { value: 0.3 },
    };
    const skyMat = new THREE.ShaderMaterial({
      uniforms: this.skyUniforms,
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
      fog: false,
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        varying vec3 vDir;
        uniform vec3 uTop;
        uniform vec3 uHorizon;
        uniform vec3 uSunColor;
        uniform vec3 uSunDir;
        uniform float uGlow;
        void main() {
          vec3 dir = normalize(vDir);
          float h = clamp(dir.y, 0.0, 1.0);
          vec3 col = mix(uHorizon, uTop, pow(h, 0.55));
          float sunAmt = pow(max(dot(dir, uSunDir), 0.0), 14.0);
          col += uSunColor * sunAmt * uGlow;
          vec3 flatDir = normalize(vec3(dir.x, 0.0, dir.z) + vec3(0.0001));
          vec3 flatSun = normalize(vec3(uSunDir.x, 0.0, uSunDir.z) + vec3(0.0001));
          float band = exp(-abs(dir.y) * 9.0) * pow(max(dot(flatDir, flatSun), 0.0), 6.0);
          col += uSunColor * band * uGlow * 0.5;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });

    this.sky = new THREE.Mesh(new THREE.SphereGeometry(760, 32, 20), skyMat);
    this.sky.renderOrder = -100;
    this.sky.frustumCulled = false;
    scene.add(this.sky);

    // ---- Stars -------------------------------------------------------------
    const starCount = 900;
    const positions = new Float32Array(starCount * 3);
    const colors = new Float32Array(starCount * 3);
    const rng = mulberry32(4242);
    let placed = 0;
    while (placed < starCount) {
      const theta = rng() * Math.PI * 2;
      const y = rng() * 0.96 + 0.04;
      const r = Math.sqrt(1 - y * y);
      const px = Math.cos(theta) * r;
      const pz = Math.sin(theta) * r;
      positions[placed * 3] = px * 680;
      positions[placed * 3 + 1] = y * 680;
      positions[placed * 3 + 2] = pz * 680;
      const b = 0.55 + rng() * 0.45;
      colors[placed * 3] = b * (0.85 + rng() * 0.15);
      colors[placed * 3 + 1] = b * (0.9 + rng() * 0.1);
      colors[placed * 3 + 2] = b;
      placed++;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    starGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    this.starMat = new THREE.PointsMaterial({
      size: 2.0,
      sizeAttenuation: false,
      vertexColors: true,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      depthTest: false,
      fog: false,
    });
    this.stars = new THREE.Points(starGeo, this.starMat);
    this.stars.renderOrder = -95;
    this.stars.frustumCulled = false;
    scene.add(this.stars);

    // ---- Sun & moon --------------------------------------------------------
    const sunTex = new THREE.CanvasTexture(makeSunTexture());
    sunTex.colorSpace = THREE.SRGBColorSpace;
    const moonTex = new THREE.CanvasTexture(makeMoonTexture());
    moonTex.colorSpace = THREE.SRGBColorSpace;
    this.sunSprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: sunTex, transparent: true, depthWrite: false, fog: false,
    }));
    this.sunSprite.scale.setScalar(72);
    this.sunSprite.renderOrder = -85;
    this.moonSprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: moonTex, transparent: true, depthWrite: false, fog: false,
    }));
    this.moonSprite.scale.setScalar(48);
    this.moonSprite.renderOrder = -85;
    scene.add(this.sunSprite, this.moonSprite);

    // ---- Lights ------------------------------------------------------------
    this.hemi = new THREE.HemisphereLight(0xcfe6ff, 0x4a4136, 1.0);
    scene.add(this.hemi);
    this.sunLight = new THREE.DirectionalLight(0xfff2dd, 1.2);
    scene.add(this.sunLight);
    this.ambient = new THREE.AmbientLight(0x8088aa, 0.35);
    scene.add(this.ambient);

    // ---- Clouds ------------------------------------------------------------
    const cloudCount = 220;
    const cloudGeo = new THREE.BoxGeometry(1, 1, 1);
    this.cloudMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      fog: false,
    });
    this.clouds = new THREE.InstancedMesh(cloudGeo, this.cloudMat, cloudCount);
    this.clouds.frustumCulled = false;
    this.clouds.renderOrder = -70;
    const crng = mulberry32(90210);
    this.cloudData = [];
    const dummy = new THREE.Object3D();
    for (let i = 0; i < cloudCount; i++) {
      const data = {
        x: (crng() - 0.5) * 440,
        y: 104 + crng() * 18,
        z: (crng() - 0.5) * 440,
        sx: 8 + crng() * 24,
        sy: 2 + crng() * 2.5,
        sz: 6 + crng() * 18,
        rot: crng() < 0.5 ? 0 : Math.PI / 2,
      };
      this.cloudData.push(data);
      dummy.position.set(data.x, data.y, data.z);
      dummy.rotation.set(0, data.rot, 0);
      dummy.scale.set(data.sx, data.sy, data.sz);
      dummy.updateMatrix();
      this.clouds.setMatrixAt(i, dummy.matrix);
    }
    this.clouds.instanceMatrix.needsUpdate = true;
    scene.add(this.clouds);

    // ---- Fog ---------------------------------------------------------------
    this.scene.fog = new THREE.Fog(0xbfe0ff, 40, renderDistance * 16 - 6);

    this._cloudAccum = 0;
    this._dummy = new THREE.Object3D();
    this._tmpColor = new THREE.Color();
    this._horizon = new THREE.Color();
  }

  setRenderDistance(r) {
    this.renderDistance = r;
  }

  setUnderwater(on) {
    this.underwater = on;
  }

  /** Free GPU resources when the world is torn down (new world / reset). */
  dispose() {
    if (this.scene) {
      this.scene.remove(
        this.sky, this.stars, this.sunSprite, this.moonSprite, this.clouds,
        this.hemi, this.sunLight, this.ambient,
      );
    }
    this.sky.geometry.dispose();
    this.sky.material.dispose();
    this.stars.geometry.dispose();
    this.starMat.dispose();
    this.sunSprite.material.map?.dispose();
    this.sunSprite.material.dispose();
    this.moonSprite.material.map?.dispose();
    this.moonSprite.material.dispose();
    this.clouds.geometry.dispose();
    this.cloudMat.dispose();
  }

  get isNight() {
    return this.sunDir.y < -0.08;
  }

  update(dt, timeOfDay, cameraPos, playerPos) {
    this.timeOfDay = timeOfDay;
    const angle = (timeOfDay - 0.25) * Math.PI * 2;
    this.sunDir.set(Math.cos(angle), Math.sin(angle), 0.32).normalize();
    this.moonDir.copy(this.sunDir).multiplyScalar(-1);

    const elev = this.sunDir.y;
    const day = smoothstep(-0.12, 0.2, elev);
    const sunset = Math.max(0, 1 - Math.abs(elev) / 0.34);
    this.daylight = day;
    this.sunset = sunset;

    // Sky colors
    const top = this._tmpColor.copy(this.C_NIGHT_TOP).lerp(this.C_DAY_TOP, day);
    top.lerp(this.C_SUNSET_TOP, sunset * 0.32);
    this.skyUniforms.uTop.value.copy(top);

    const horizon = this._horizon.copy(this.C_NIGHT_HORIZON).lerp(this.C_DAY_HORIZON, day);
    horizon.lerp(this.C_SUNSET_HORIZON, sunset * 0.82);
    this.skyUniforms.uHorizon.value.copy(horizon);
    this.skyUniforms.uSunDir.value.copy(this.sunDir);
    this.skyUniforms.uGlow.value = 0.22 + sunset * 0.75;

    this.sky.position.copy(cameraPos);
    this.stars.position.copy(cameraPos);
    this.starMat.opacity = clamp(1 - day * 2.6, 0, 1) * 0.95;

    this.sunSprite.position.copy(cameraPos).addScaledVector(this.sunDir, 620);
    this.moonSprite.position.copy(cameraPos).addScaledVector(this.moonDir, 620);
    const sunVisible = smoothstep(-0.18, -0.02, elev);
    const moonVisible = smoothstep(-0.18, -0.02, -elev);
    this.sunSprite.material.opacity = sunVisible;
    this.moonSprite.material.opacity = moonVisible;
    this.sunSprite.visible = sunVisible > 0.01;
    this.moonSprite.visible = moonVisible > 0.01;

    // Lights
    this.sunLight.position.copy(cameraPos).addScaledVector(this.sunDir, 120);
    this.sunLight.target.position.copy(cameraPos);
    this.sunLight.target.updateMatrixWorld();
    this.sunLight.intensity = 0.12 + day * 1.15;
    this._tmpColor.copy(this.C_WHITE).lerp(this.C_SUNSET_LIGHT, sunset * 0.7);
    this.sunLight.color.copy(this._tmpColor);
    this.hemi.intensity = 0.22 + day * 0.72;
    this.hemi.color.copy(this.skyUniforms.uTop.value).lerp(this.C_WHITE, 0.4);
    this.hemi.groundColor.setRGB(0.24 + day * 0.12, 0.23 + day * 0.1, 0.21 + day * 0.08);
    this.ambient.intensity = 0.22 + day * 0.18;

    // Block tint / day-night shading of the unlit terrain materials
    const tint = this._tmpColor.copy(this.C_NIGHT_TINT).lerp(this.C_WHITE, day);
    tint.lerp(this.C_SUNSET_LIGHT, sunset * 0.10);
    this.materials.opaque.color.copy(tint);
    this.materials.cutout.color.copy(tint);
    this.materials.water.color.copy(tint);

    // Fog
    if (this.underwater) {
      this.scene.fog.color.setRGB(0.07, 0.24, 0.34);
      this.scene.fog.near = 0.2;
      this.scene.fog.far = 26;
    } else {
      this.scene.fog.color.copy(horizon).multiplyScalar(0.92 + day * 0.04);
      this.scene.fog.near = Math.max(16, this.renderDistance * 16 * 0.45);
      this.scene.fog.far = this.renderDistance * 16 - 6;
    }

    // Clouds
    const cloudTint = 0.32 + day * 0.68;
    this.cloudMat.color.setRGB(cloudTint, cloudTint, cloudTint * 1.02);
    this.cloudMat.opacity = 0.55 + day * 0.25;

    this._cloudAccum += dt;
    if (this._cloudAccum > 0.03) {
      const step = this._cloudAccum;
      this._cloudAccum = 0;
      const wind = 2.0 * step;
      const dummy = this._dummy;
      for (let i = 0; i < this.cloudData.length; i++) {
        const c = this.cloudData[i];
        c.x += wind;
        if (c.x - playerPos.x > 230) c.x -= 460;
        else if (c.x - playerPos.x < -230) c.x += 460;
        if (c.z - playerPos.z > 230) c.z -= 460;
        else if (c.z - playerPos.z < -230) c.z += 460;
        dummy.position.set(c.x, c.y, c.z);
        dummy.rotation.set(0, c.rot, 0);
        dummy.scale.set(c.sx, c.sy, c.sz);
        dummy.updateMatrix();
        this.clouds.setMatrixAt(i, dummy.matrix);
      }
      this.clouds.instanceMatrix.needsUpdate = true;
    }
  }
}
