import type { CommandBatch, Core } from '@daxur-studios/ribcage';
import { dx, dz, halfLength, height, radius, type Address } from './habitat';

export const launches = {
  Lake: { x: 8000, s: -373, h: 0 },
  Mouth: { x: 7420, s: -415, h: 0 },
  River: { x: 6000, s: 38, h: 0 },
};
export type Waterway = keyof typeof launches;

// A pressure-fed reach between two maintained reservoirs. Solve steady
// continuity on wet coast vertices. Face conductance follows the shallower
// bed. Dry neighbours carry no flux. The lake is the zero-head boundary.
const start = 136,
  end = 190,
  rows = 36,
  cols = end - start + 1;
const count = rows * cols;
const bottom = -20;
const directions = [-1, 1, -cols, cols];
function channels() {
  const depth = new Float64Array(count);
  const head = new Float64Array(count);
  const cells: number[] = [];
  const source = 165;
  for (let n = 0; n < count; n++) {
    const i = n % cols,
      j = Math.floor(n / cols);
    const x = (start + i) * dx,
      s = (bottom + j) * dz;
    depth[n] = Math.max(0, -height(x, s));
    if (!depth[n] || !j || j === rows - 1) continue;
    if (!i && s > 200) head[n] = source;
    else if (i && i < cols - 1) cells.push(n);
  }
  const weights = cells.map((n) =>
    directions.map(
      (d) =>
        Math.min(depth[n], depth[n + d]) /
        (Math.abs(d) === 1 ? dx * dx : dz * dz),
    ),
  );
  for (let pass = 0; pass < 1200; pass++) {
    let change = 0;
    for (let k = 0; k < cells.length; k++) {
      const n = cells[k];
      let sum = 0,
        w = 0;
      for (let a = 0; a < 4; a++) {
        w += weights[k][a];
        sum += weights[k][a] * head[n + directions[a]];
      }
      if (!w) continue;
      const delta = (sum / w - head[n]) * 1.7;
      change = Math.max(change, Math.abs(delta));
      head[n] += delta;
    }
    if (change < 1e-7) break;
  }
  const gradient = (n: number, d: number) =>
    ((head[n] - head[n + d]) * Math.min(depth[n], depth[n + d])) / depth[n];
  const faces = cells.map((n) => {
    const x = (gradient(n, 1) - gradient(n, -1)) / (2 * dx);
    const s = (gradient(n, cols) - gradient(n, -cols)) / (2 * dz);
    return { n, x, s, slope: Math.hypot(x, s), depth: depth[n] };
  });
  return faces.filter((f) => f.slope > 1e-6);
}

let reach: ReturnType<typeof channels> | undefined;

/** Flow state belongs to the reach. Changing launch or direction of travel
 * never advects the previous patch's velocity into the next one. */
export class River {
  private readonly faces = (reach ??= channels());
  private readonly axial = new Float64Array(count);
  private readonly around = new Float64Array(count);
  constructor(
    private readonly core: Core,
    private readonly scale: number,
  ) {}

  advance(on: boolean, gravity: number) {
    for (const { n, x, s, slope, depth } of this.faces) {
      const speed = Math.hypot(this.axial[n], this.around[n]);
      const next = this.core.riverSpeed(
        speed,
        on ? slope : 0,
        depth * this.scale,
        gravity,
      );
      this.axial[n] = (x * next) / slope;
      this.around[n] = (s * next) / slope;
    }
  }

  sample(x: number, s: number) {
    const u = x / dx - start,
      v = s / dz - bottom;
    if (u < 0 || v < 0 || u >= cols - 1 || v >= rows - 1) return { x: 0, s: 0 };
    const i = Math.floor(u),
      j = Math.floor(v),
      n = j * cols + i;
    const f = u - i,
      g = v - j;
    const mix = (a: Float64Array) =>
      f + g <= 1
        ? a[n] * (1 - f - g) + a[n + 1] * f + a[n + cols] * g
        : a[n + cols + 1] * (f + g - 1) +
          a[n + 1] * (1 - g) +
          a[n + cols] * (1 - f);
    return { x: mix(this.axial), s: mix(this.around) };
  }
}

/** Signed bed on the same diagonal as the coast. Cache the few vertices
 * around the moving contact grid, including submerged ones. */
export class Shore {
  private readonly heights = new Map<number, number>();
  private cx = NaN;
  private cz = NaN;
  private vertex(i: number, j: number) {
    const key = i * 1024 + j;
    let h = this.heights.get(key);
    if (h === undefined) {
      h = height(i * dx, j * dz);
      this.heights.set(key, h);
    }
    return h;
  }
  bed(x: number, s: number) {
    const u = x / dx,
      v = s / dz;
    const i = Math.floor(u),
      j = Math.floor(v);
    const f = u - i,
      g = v - j;
    const a = this.vertex(i + 1, j),
      b = this.vertex(i, j + 1);
    return f + g <= 1
      ? this.vertex(i, j) * (1 - f - g) + a * f + b * g
      : this.vertex(i + 1, j + 1) * (f + g - 1) + a * (1 - g) + b * (1 - f);
  }

  prepare(
    b: CommandBatch,
    origin: Address,
    scale: number,
    x: number,
    z: number,
    rotated: boolean,
  ) {
    if (!rotated && Math.abs(x - this.cx) < 8 && Math.abs(z - this.cz) < 8)
      return;
    const cell = 1,
      half = 16,
      side = 2 * half + 1;
    this.cx = Math.round(x);
    this.cz = Math.round(z);
    const x0 = this.cx - half,
      z0 = this.cz - half;
    const values = new Float64Array(side * side);
    const r = radius * scale;
    for (let j = 0; j < side; j++) {
      const angle = Math.asin((z0 + j) / r);
      const s = origin.s + angle * radius;
      for (let i = 0; i < side; i++) {
        const u = origin.x + (x0 + i) / scale;
        // A shallow sill closes the open ends of the habitat.
        const bed = Math.max(
          this.bed(u, s) * scale,
          (Math.abs(u) - halfLength) * scale + 2,
        );
        values[j * side + i] = r - (r - bed) * Math.cos(angle);
      }
    }
    b.setTerrain(side, side, x0, z0, cell, 0.48);
    b.allTerrainHeights(values);
  }
}
