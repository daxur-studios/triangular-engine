/** Integer lattice hash. No trigonometry, so it stays exact at metre scale on a full-size body. */
export function hashLattice(x: number, y: number, z: number, seed: number): number {
  return mix(Math.imul(x, 0x8da6b343) ^ Math.imul(y, 0xd8163841) ^ Math.imul(z, 0xcb1ab31f) ^ seed);
}

function mix(h: number): number {
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return (h ^ (h >>> 15)) >>> 0;
}

/** Next pseudo-random word of a hash sequence. */
export function rehash(h: number): number {
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
  h = Math.imul(h ^ (h >>> 13), 0x3335b369);
  return (h ^ (h >>> 16)) >>> 0;
}

export const UNIT = 1 / 4294967296;

export function smooth(a: number, b: number, x: number): number {
  const t = x <= a ? 0 : x >= b ? 1 : (x - a) / (b - a);
  return t * t * (3 - 2 * t);
}

/** Coherent value noise in [-1, 1], continuous everywhere on the sphere because it is sampled in 3D. */
export function noise3(x: number, y: number, z: number, seed: number): number {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = x - ix, fy = y - iy, fz = z - iz;
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const w = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
  // The same hash as hashLattice, sharing the multiplications between corners.
  const x0 = Math.imul(ix, 0x8da6b343) ^ seed, x1 = Math.imul(ix + 1, 0x8da6b343) ^ seed;
  const y0 = Math.imul(iy, 0xd8163841), y1 = Math.imul(iy + 1, 0xd8163841);
  const z0 = Math.imul(iz, 0xcb1ab31f), z1 = Math.imul(iz + 1, 0xcb1ab31f);
  const a = mix(x0 ^ y0 ^ z0), b = mix(x1 ^ y0 ^ z0), c = mix(x0 ^ y1 ^ z0), d = mix(x1 ^ y1 ^ z0);
  const e = mix(x0 ^ y0 ^ z1), f = mix(x1 ^ y0 ^ z1), g = mix(x0 ^ y1 ^ z1), h = mix(x1 ^ y1 ^ z1);
  const p = a + (b - a) * u, q = c + (d - c) * u, r = e + (f - e) * u, s = g + (h - g) * u;
  const m = p + (q - p) * v, n = r + (s - r) * v;
  return (m + (n - m) * w) * (2 * UNIT) - 1;
}

/** Layered noise. Each octave is turned as well as shrunk, so the lattice never shows as straight north-south edges. */
export function fbm3(x: number, y: number, z: number, seed: number, octaves: number, gain: number): number {
  let sum = 0, amplitude = 1;
  for (let i = 0; i < octaves; i++) {
    // A rotation about a skew axis, scaled by 2.03 after the first octave.
    const s = i === 0 ? 1 : 2.03;
    const a = s * (0.36 * x + 0.48 * y - 0.8 * z), b = s * (-0.8 * x + 0.6 * y), c = s * (0.48 * x + 0.64 * y + 0.6 * z);
    x = a + 17.1; y = b + 5.7; z = c + 11.3;
    sum += amplitude * noise3(x, y, z, seed + i * 1013);
    amplitude *= gain;
  }
  return sum;
}
