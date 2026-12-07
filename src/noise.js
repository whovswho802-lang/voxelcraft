// -----------------------------------------------------------------------------
// Seeded 2D / 3D Perlin noise + fractal helpers.
// Hand-rolled so the whole game has zero runtime dependencies beyond Three.js.
// -----------------------------------------------------------------------------

import { mulberry32 } from './utils.js';

const GRAD3 = [
  [1, 1, 0], [-1, 1, 0], [1, -1, 0], [-1, -1, 0],
  [1, 0, 1], [-1, 0, 1], [1, 0, -1], [-1, 0, -1],
  [0, 1, 1], [0, -1, 1], [0, 1, -1], [0, -1, -1],
];

function fade(t) {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

export class Noise {
  constructor(seed = 1337) {
    const rng = mulberry32(seed);
    const p = new Uint8Array(256);
    for (let i = 0; i < 256; i++) p[i] = i;
    for (let i = 255; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const t = p[i];
      p[i] = p[j];
      p[j] = t;
    }
    this.perm = new Uint8Array(512);
    this.permMod12 = new Uint8Array(512);
    for (let i = 0; i < 512; i++) {
      this.perm[i] = p[i & 255];
      this.permMod12[i] = this.perm[i] % 12;
    }
  }

  /** Classic Perlin noise 2D in roughly [-1, 1] */
  noise2(x, y) {
    const X = Math.floor(x) & 255;
    const Y = Math.floor(y) & 255;
    const xf = x - Math.floor(x);
    const yf = y - Math.floor(y);
    const u = fade(xf);
    const v = fade(yf);

    const perm = this.perm;
    const aa = perm[perm[X] + Y];
    const ab = perm[perm[X] + Y + 1];
    const ba = perm[perm[X + 1] + Y];
    const bb = perm[perm[X + 1] + Y + 1];

    const g = (hash, dx, dy) => {
      const gr = GRAD3[this.permMod12[hash]];
      return gr[0] * dx + gr[1] * dy;
    };

    const x1 = g(aa, xf, yf) * (1 - u) + g(ba, xf - 1, yf) * u;
    const x2 = g(ab, xf, yf - 1) * (1 - u) + g(bb, xf - 1, yf - 1) * u;
    return (x1 * (1 - v) + x2 * v) * 1.4;
  }

  /** Classic Perlin noise 3D in roughly [-1, 1] */
  noise3(x, y, z) {
    const X = Math.floor(x) & 255;
    const Y = Math.floor(y) & 255;
    const Z = Math.floor(z) & 255;
    const xf = x - Math.floor(x);
    const yf = y - Math.floor(y);
    const zf = z - Math.floor(z);
    const u = fade(xf);
    const v = fade(yf);
    const w = fade(zf);

    const perm = this.perm;
    const A = perm[X] + Y;
    const AA = perm[A] + Z;
    const AB = perm[A + 1] + Z;
    const B = perm[X + 1] + Y;
    const BA = perm[B] + Z;
    const BB = perm[B + 1] + Z;

    const g = (hash, dx, dy, dz) => {
      const gr = GRAD3[this.permMod12[hash]];
      return gr[0] * dx + gr[1] * dy + gr[2] * dz;
    };

    const x1 =
      g(perm[AA], xf, yf, zf) * (1 - u) + g(perm[BA], xf - 1, yf, zf) * u;
    const x2 =
      g(perm[AB], xf, yf - 1, zf) * (1 - u) + g(perm[BB], xf - 1, yf - 1, zf) * u;
    const y1 = x1 * (1 - v) + x2 * v;

    const x3 =
      g(perm[AA + 1], xf, yf, zf - 1) * (1 - u) +
      g(perm[BA + 1], xf - 1, yf, zf - 1) * u;
    const x4 =
      g(perm[AB + 1], xf, yf - 1, zf - 1) * (1 - u) +
      g(perm[BB + 1], xf - 1, yf - 1, zf - 1) * u;
    const y2 = x3 * (1 - v) + x4 * v;

    return (y1 * (1 - w) + y2 * w) * 1.2;
  }

  fbm2(x, y, octaves = 4, lacunarity = 2, gain = 0.5) {
    let amp = 1;
    let freq = 1;
    let sum = 0;
    let norm = 0;
    for (let i = 0; i < octaves; i++) {
      sum += this.noise2(x * freq, y * freq) * amp;
      norm += amp;
      amp *= gain;
      freq *= lacunarity;
    }
    return sum / norm;
  }

  fbm3(x, y, z, octaves = 3, lacunarity = 2, gain = 0.5) {
    let amp = 1;
    let freq = 1;
    let sum = 0;
    let norm = 0;
    for (let i = 0; i < octaves; i++) {
      sum += this.noise3(x * freq, y * freq, z * freq) * amp;
      norm += amp;
      amp *= gain;
      freq *= lacunarity;
    }
    return sum / norm;
  }
}

/** Ridged multifractal noise, useful for mountain crests. */
export function ridged2(noise, x, y, octaves = 3) {
  let amp = 0.5;
  let freq = 1;
  let sum = 0;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    const n = 1 - Math.abs(noise.noise2(x * freq, y * freq));
    sum += n * n * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / norm;
}
