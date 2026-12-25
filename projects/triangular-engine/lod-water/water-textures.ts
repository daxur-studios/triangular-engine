import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping } from 'three';

function tile(pixels: Uint8Array, size: number, anisotropy: number): DataTexture {
  const map = new DataTexture(pixels as Uint8Array<ArrayBuffer>, size, size);
  map.wrapS = map.wrapT = RepeatWrapping;
  map.minFilter = LinearMipmapLinearFilter;
  map.magFilter = LinearFilter;
  map.anisotropy = anisotropy;
  map.generateMipmaps = map.needsUpdate = true;
  return map;
}

/** Tileable slopes of small waves in RG. Mips average slopes, which avoids aliased glints. B holds broad variation. */
export function rippleTexture(): DataTexture {
  // At least twelve texels to the shortest wave. With six, their grid shows in calm reflections. A power of two.
  const size = 512;
  const pixels = new Uint8Array(size * size * 4);
  // Every direction and size, equally steep. Few or regular waves show up as a woven pattern.
  const waves = Array.from({ length: 56 }, (_, i) => {
    const cycles = 3 * 14 ** ((i + random(i)) / 56);
    const angle = 2 * Math.PI * random(i + 200);
    return [Math.round(cycles * Math.cos(angle)), Math.round(cycles * Math.sin(angle))];
  });
  // Phases repeat every `size` steps, so one table of sines per wave covers the tile.
  const sines = waves.map(([x, z]) =>
    Float32Array.from({ length: size }, (_, i) => Math.sin((i * 2 * Math.PI) / size + 7.3 * x + 3.1 * z)),
  );
  const sums = new Float32Array(size * size * 3);
  waves.forEach(([x, z], w) => {
    const sine = sines[w];
    const steep = 9 / Math.hypot(x, z);
    const [alongX, alongZ, broad] = [x * steep, z * steep, w < 14 ? 1 : 0];
    let o = 0;
    for (let j = 0; j < size; j++) {
      for (let i = 0; i < size; i++) {
        const a = sine[(i * x + j * z) & (size - 1)];
        sums[o++] += a * alongX;
        sums[o++] += a * alongZ;
        sums[o++] += a * broad;
      }
    }
  });
  for (let p = 0; p < size * size; p++) {
    pixels[4 * p] = clampByte(128 + sums[3 * p]);
    pixels[4 * p + 1] = clampByte(128 + sums[3 * p + 1]);
    pixels[4 * p + 2] = clampByte(128 + 22 * sums[3 * p + 2]);
    pixels[4 * p + 3] = 255;
  }
  return tile(pixels, size, 4);
}

/**
 * Tileable foam. R is ranked: a threshold of 1 − amount covers that share of the area, so as foam thins its holes open
 * and leave threads. GB hold its slope and A broad patches.
 */
export function foamTexture(): DataTexture {
  const n = 512;
  const field = new Float32Array(n * n);
  const patches = new Float32Array(n * n);
  const wrap = (i: number, cells: number) => ((i % cells) + cells) % cells;
  const ease = (t: number) => t * t * (3 - 2 * t);
  const noise = (x: number, y: number, cells: number, seed: number): number => {
    const u = x * cells;
    const v = y * cells;
    const i = Math.floor(u);
    const j = Math.floor(v);
    const a = ease(u - i);
    const b = ease(v - j);
    const at = (p: number, q: number) => random(wrap(p, cells) + wrap(q, cells) * cells + seed);
    return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b;
  };
  // Unequal bubbles: random weights grow some cells at their neighbours' cost.
  const layers = [7, 17, 43].map((cells, l) => ({
    cells,
    share: [0.46, 0.33, 0.21][l],
    seeds: Float32Array.from({ length: cells * cells * 3 }, (_, i) => random(i + l * 9973)),
  }));
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const p = j * n + i;
      const x = i / n;
      const y = j / n;
      const wx = x + 0.05 * (noise(x, y, 6, 31) - 0.5) + 0.022 * (noise(x, y, 19, 57) - 0.5);
      const wy = y + 0.05 * (noise(x, y, 6, 83) - 0.5) + 0.022 * (noise(x, y, 19, 97) - 0.5);
      for (const { cells, share, seeds } of layers) {
        const u = wx * cells;
        const v = wy * cells;
        let nearest = 81;
        let second = 81;
        for (let b = Math.floor(v) - 1; b <= Math.floor(v) + 1; b++) {
          for (let a = Math.floor(u) - 1; a <= Math.floor(u) + 1; a++) {
            const id = 3 * (wrap(b, cells) * cells + wrap(a, cells));
            const du = a + 0.08 + 0.84 * seeds[id] - u;
            const dv = b + 0.08 + 0.84 * seeds[id + 1] - v;
            const d = Math.sqrt(du * du + dv * dv) - 0.38 * seeds[id + 2];
            if (d < nearest) {
              second = nearest;
              nearest = d;
            } else if (d < second) second = d;
          }
        }
        field[p] += share * Math.exp(-4.2 * (second - nearest));
      }
      patches[p] = 0.55 * noise(x, y, 4, 7) + 0.3 * noise(x, y, 9, 13) + 0.15 * noise(x, y, 21, 19);
      field[p] += 0.16 * patches[p];
    }
  }
  const order = field.slice().sort();
  const steps = 1024;
  const lookup = Float32Array.from({ length: steps + 1 }, (_, i) => order[Math.min(n * n - 1, Math.floor((i / steps) * n * n))]);
  const pixels = new Uint8Array(n * n * 4);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const p = j * n + i;
      let lo = 0;
      let hi = steps;
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (lookup[mid] <= field[p]) lo = mid;
        else hi = mid;
      }
      const rank = (lo + Math.min(1, (field[p] - lookup[lo]) / Math.max(1e-6, lookup[hi] - lookup[lo]))) / steps;
      pixels[4 * p] = clampByte(255 * rank);
      pixels[4 * p + 1] = clampByte(128 + 420 * (field[j * n + ((i + 1) % n)] - field[j * n + ((i + n - 1) % n)]));
      pixels[4 * p + 2] = clampByte(128 + 420 * (field[((j + 1) % n) * n + i] - field[((j + n - 1) % n) * n + i]));
      pixels[4 * p + 3] = clampByte(255 * (1.9 * patches[p] - 0.45));
    }
  }
  return tile(pixels, n, 4);
}

function random(n: number): number {
  const x = Math.sin(n * 127.1 + 11.7) * 43758.5453;
  return x - Math.floor(x);
}

function clampByte(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v)));
}
