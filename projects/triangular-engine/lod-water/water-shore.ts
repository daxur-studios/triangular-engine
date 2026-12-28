import { DataTexture, FloatType, NearestFilter, RGBAFormat, type Matrix4 } from 'three';
import { firstSwell, type Swell } from './swell';
import { WaterPatch, type WaterPatchOptions } from './water-patch';
import { waterFrame, type Vec3 } from './water-shape';

export interface WaterShoreOptions extends WaterPatchOptions {
  /** Ground in metres above sea level, `cellsX * cellsZ` values, row by row: `x + z * cellsX`. Copied. */
  readonly bed: ArrayLike<number>;
}

/** Seconds between breakers. Fixed, so changing the weather never makes them race. */
export const SHORE_PERIOD = 6.5;
/** Breakers before their sizes repeat. */
export const SHORE_COUNT = 64;
/** Seconds for the foam a breaker leaves behind to thin out. */
export const SHORE_FOAM_LIFE = 5.5;
/** How far below its mean a breaker's trough lies, as a share of its height. */
export const SHORE_TROUGH = 0.38;
/** Speed of these waves over deep water, in metres per second. */
const DEEP_SPEED = (9.81 * SHORE_PERIOD) / (2 * Math.PI);

const smooth = (lo: number, hi: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - lo) / (hi - lo)));
  return t * t * (3 - 2 * t);
};
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** Ground and breakers at one place. */
export interface ShorePoint {
  bed: number;
  /** Seconds a breaker takes to get here. */
  delay: number;
  /** 1 facing the waves, less in the lee. */
  exposure: number;
  /** Height the wash climbs, as a share of the wave height. Steeper beaches throw it higher. */
  climb: number;
  /** 1 inside the square, falling to 0 at its border. */
  weight: number;
  x: number;
  z: number;
}

export interface Breaker {
  /** Metres above sea level. */
  level: number;
  /** Share left of the open sea's own waves. */
  open: number;
  /** 0 where the wave rolls smoothly, 1 where it has broken. */
  broken: number;
  /** Share of a period since the trough passed, and the share the rising front takes. */
  phase: number;
  front: number;
}

/** Changes of size from one breaker to the next and along each crest. */
function crestSize(n: number, x: number, z: number): number {
  const k = ((n % SHORE_COUNT) + SHORE_COUNT) % SHORE_COUNT;
  return 0.82 + 0.16 * Math.sin(k * 2.4) + 0.2 * Math.sin(x * 0.041 + k * 1.9) * Math.cos(z * 0.037 - k * 2.7);
}

/**
 * Breaking waves at one place. The shader in `LodWater` holds the same formula, and `tools/lod-water/shore-check.mjs`
 * compares the two.
 */
export function breakerAt(p: ShorePoint, timeS: number, waveHeightM: number): Breaker {
  const depth = Math.max(0, -p.bed);
  const height = 0.85 * waveHeightM * p.exposure;
  const wash = p.climb * height;
  const shallow = 1 - smooth(0.8 * waveHeightM, 4 * waveHeightM + 0.1, depth);
  const grown = height * (1 + 0.3 * shallow);
  const most = 0.72 * depth + wash;
  const take = (1 - smooth(2.2 * waveHeightM + 0.5, 5 * waveHeightM + 2, depth)) * p.weight;

  // The last strip of water rises and falls as one with the sand above it, or the wash would be cut off from the sea.
  const beach = 1 - smooth(0, 0.24 * height + 0.05, depth);
  const left = ((2 / Math.sqrt(9.81)) * (Math.sqrt(depth + 0.2) - Math.sqrt(0.2))) / (p.climb / 1.9) ** 2;
  const turns = (timeS - p.delay - beach * left) / SHORE_PERIOD;
  const n = Math.floor(turns);
  const phase = turns - n;
  const size = crestSize(n, p.x, p.z);
  const broken = smooth(0.85, 1.3, grown / (0.72 * depth + 0.3 * wash + 0.02));
  // The front steepens as the wave breaks, then spreads out as it runs up the sand.
  const front = mix(mix(0.42, 0.085, broken), 0.24, beach);
  const s = 0.5 - 0.5 * Math.cos(Math.PI * (phase < front ? phase / front : (1 - phase) / (1 - front)));
  const crest = s ** mix(1, 2, shallow);
  return {
    level: take * Math.min(grown, most) * (size * crest - SHORE_TROUGH),
    open: mix(1, 0.14 * smooth(0.3, 2, depth), take),
    broken: broken * take,
    phase,
    front,
  };
}

/**
 * Ground under the sea near a coast, and the breaking waves that belong to it. Get one from `LodWater.setShore`.
 *
 * It works out once how long a wave takes to reach every place, slowing down as the water gets shallower. That bends
 * the crests round to face each beach. After that a breaker is a pure function of place, time and wave height, like
 * the open sea: foam it leaves behind follows from how long ago it passed, so there is nothing to store or step.
 */
export class WaterShore extends WaterPatch {
  /** Bed, delay, exposure and climb of each cell. */
  readonly data: Float32Array<ArrayBuffer>;
  /** @internal */
  readonly map: DataTexture;

  /** @param data Left out by callers. A {@link ShoreWork} passes what it has already worked out. */
  constructor(swell: Swell, options: WaterShoreOptions, data?: Float32Array<ArrayBuffer>) {
    super(swell.shape, options);
    this.data = data ?? new ShoreWork(swell, options).finish().data;
    this.map = new DataTexture(this.data, this.cellsX, this.cellsZ, RGBAFormat, FloatType);
    this.map.minFilter = this.map.magFilter = NearestFilter;
    this.map.needsUpdate = true;
  }

  /** Metres over the surface from the middle, for a body-frame point. Undefined on the far side of the world. */
  locate(point: Vec3): { x: number; z: number } | undefined {
    const { x, z, above } = this.toGrid(point);
    return above ? { x: (x - (this.cellsX - 1) / 2) * this.cellM, z: (z - (this.cellsZ - 1) / 2) * this.cellM } : undefined;
  }

  /** The ground at a body-frame point, or undefined outside the square. */
  read(point: Vec3): ShorePoint | undefined {
    const at = this.locate(point);
    return at && this.at(at.x, at.z);
  }

  /** The direction breakers move in, along the grid. */
  towards(x: number, z: number): [number, number] {
    const delay = (dx: number, dz: number) => this.at(x + dx, z + dz)?.delay ?? 0;
    const [dx, dz] = [delay(1, 0) - delay(-1, 0), delay(0, 1) - delay(0, -1)];
    const size = Math.hypot(dx, dz) || 1;
    return [dx / size, dz / size];
  }

  /** The ground at a place in metres from the middle, or undefined outside the square. */
  at(alongX: number, alongZ: number): ShorePoint | undefined {
    const { cellsX: nx, cellsZ: nz, data } = this;
    const x = alongX / this.cellM + (nx - 1) / 2;
    const z = alongZ / this.cellM + (nz - 1) / 2;
    if (!(x >= 0 && z >= 0 && x <= nx - 1 && z <= nz - 1)) return undefined;
    const i = Math.min(nx - 2, Math.floor(x));
    const j = Math.min(nz - 2, Math.floor(z));
    const [fx, fz, c] = [x - i, z - j, 4 * (i + j * nx)];
    const read = (k: number) =>
      mix(mix(data[c + k], data[c + 4 + k], fx), mix(data[c + 4 * nx + k], data[c + 4 * nx + 4 + k], fx), fz);
    const edge = Math.min(x, z, nx - 1 - x, nz - 1 - z) / (0.1 * Math.min(nx, nz));
    return {
      bed: read(0),
      delay: read(1),
      exposure: read(2),
      climb: read(3),
      weight: smooth(0, 1, edge),
      x: alongX,
      z: alongZ,
    };
  }

  dispose(): void {
    this.map.dispose();
  }
}

/**
 * A shore being worked out a little at a time, so that a moving square never holds up a frame. Get one from
 * `LodWater.prepareShore`. The result is the same however the work is divided.
 */
export class ShoreWork {
  /** The finished shore, ready for `LodWater.setShore`. */
  shore?: WaterShore;
  private readonly options: WaterShoreOptions;
  private readonly steps: Generator<void, Float32Array<ArrayBuffer>>;

  constructor(
    private readonly swell: Swell,
    options: WaterShoreOptions,
  ) {
    const patch = new WaterPatch(swell.shape, options);
    const count = patch.cellsX * patch.cellsZ;
    if (options.bed.length !== count) throw new RangeError(`Expected ${count} values for the bed`);
    const bed = Float32Array.from(options.bed);
    this.options = { ...options, frame: patch.frame, bed };
    this.steps = travel(patch, bed, heading(swell, patch.frame));
  }

  /** Work for about this many milliseconds. Returns the shore once it is finished. */
  run(budgetMs: number): WaterShore | undefined {
    const until = performance.now() + budgetMs;
    while (!this.shore) {
      const step = this.steps.next();
      if (step.done) this.shore = new WaterShore(this.swell, this.options, step.value);
      else if (performance.now() >= until) break;
    }
    return this.shore;
  }

  /** Do all the work that is left, in one go. */
  finish(): WaterShore {
    return this.run(Infinity)!;
  }
}

/** Direction of the longest waves at the middle of a grid, along that grid. */
function heading({ shape, waves }: Swell, frame: Matrix4): [number, number] {
  const e = frame.elements;
  const second = shape.kind === 'sphere' && firstSwell(waterFrame(shape, [e[12], e[13], e[14]]).up[2]) < Math.SQRT1_2;
  const { k } = waves[second ? waves.length / 2 : 0];
  const [x, z] =
    shape.kind === 'cylinder'
      ? [k[0], k[2] * Math.sign(e[10])]
      : [k[0] * e[0] + k[1] * e[1] + k[2] * e[2], k[0] * e[8] + k[1] * e[9] + k[2] * e[10]];
  const size = Math.hypot(x, z) || 1;
  return [x / size, z / size];
}

/** Works out the four values of every cell. It pauses about every row, so that the work can be spread over frames. */
function* travel(
  { cellsX: nx, cellsZ: nz, cellM }: WaterPatch,
  bed: Float32Array,
  [dx, dz]: [number, number],
): Generator<void, Float32Array<ArrayBuffer>> {
  const count = nx * nz;
  const slowness = new Float32Array(count);
  for (let c = 0; c < count; c++) {
    if (c % nx === 0) yield;
    const gh = 9.81 * (Math.max(0, -bed[c]) + 0.2);
    slowness[c] = cellM * Math.sqrt(1 / gh + 1 / DEEP_SPEED ** 2);
  }
  // Along each side the waves have already bent over the same ground, as if the coast carried on past the square:
  // they keep their pace along the depth contours and slow down across them.
  const span = Math.max(1, Math.round(8 / cellM));
  const bent = (c: number): [number, number] => {
    const [i, j] = [c % nx, Math.floor(c / nx)];
    const ground = (a: number, b: number) => bed[Math.min(nx - 1, Math.max(0, a)) + Math.min(nz - 1, Math.max(0, b)) * nx];
    const [gx, gz] = [ground(i + span, j) - ground(i - span, j), ground(i, j + span) - ground(i, j - span)];
    const steep = Math.hypot(gx, gz);
    const [ux, uz] = steep > 1e-4 ? [gx / steep, gz / steep] : [dx, dz];
    const pace = cellM / DEEP_SPEED;
    const along = (dz * ux - dx * uz) * pace;
    const facing = dx * ux + dz * uz;
    const across = (Math.sqrt(Math.max(0, slowness[c] ** 2 - along ** 2)) * facing) / Math.hypot(facing, 0.1);
    return [across * ux - along * uz, across * uz + along * ux];
  };
  const side = (length: number, cell: (n: number) => number, axis: 0 | 1) => {
    const times = new Float32Array(length);
    const step = (axis ? dz : dx) < 0 ? -1 : 1;
    for (let n = step > 0 ? 1 : length - 2; n >= 0 && n < length; n += step)
      times[n] = times[n - step] + Math.max(0, step * bent(cell(n))[axis]);
    return times;
  };
  const [left, right] = [0, nx - 1].map((i) => side(nz, (j) => i + j * nx, 1));
  const [near, far] = [0, nz - 1].map((j) => side(nx, (i) => i + j * nx, 0));

  // Waves come in over the sides that face them, and spread from there (fast marching).
  const delay = new Float32Array(count).fill(Infinity);
  const done = new Uint8Array(count);
  const queue = new Heap(delay);
  const seed = function* (facing: boolean) {
    for (let c = 0; c < count; c++) {
      if (c % nx === 0) yield;
      const [i, j] = [c % nx, Math.floor(c / nx)];
      const inward = Math.max(i === 0 ? dx : -1, i === nx - 1 ? -dx : -1, j === 0 ? dz : -1, j === nz - 1 ? -dz : -1);
      const border = i === 0 || j === 0 || i === nx - 1 || j === nz - 1;
      if (!border || bed[c] >= 0 || (facing && inward < 0.05)) continue;
      delay[c] = !facing
        ? 0
        : Math.min(
            i === 0 && dx >= 0.05 ? left[j] : Infinity,
            i === nx - 1 && dx <= -0.05 ? right[j] : Infinity,
            j === 0 && dz >= 0.05 ? near[i] : Infinity,
            j === nz - 1 && dz <= -0.05 ? far[i] : Infinity,
          );
      queue.push(c);
    }
  };
  yield* seed(true);
  // Land on that whole side: let them in wherever there is water.
  if (queue.size === 0) yield* seed(false);
  const known = (c: number, inside: boolean) => (inside && done[c] ? delay[c] : Infinity);
  let popped = 0;
  for (let c = queue.pop(); c >= 0; c = queue.pop()) {
    if (++popped % 128 === 0) yield;
    if (done[c]) continue;
    done[c] = 1;
    const [i, j] = [c % nx, Math.floor(c / nx)];
    for (const [a, b] of [[i - 1, j], [i + 1, j], [i, j - 1], [i, j + 1]]) {
      const o = a + b * nx;
      if (a < 0 || b < 0 || a >= nx || b >= nz || done[o] || bed[o] >= 0) continue;
      const u = Math.min(known(o - 1, a > 0), known(o + 1, a < nx - 1));
      const v = Math.min(known(o - nx, b > 0), known(o + nx, b < nz - 1));
      const f = slowness[o];
      const gap = Math.abs(u - v);
      const t = gap < f ? (u + v + Math.sqrt(2 * f * f - gap * gap)) / 2 : Math.min(u, v) + f;
      if (t < delay[o]) {
        delay[o] = t;
        queue.push(o);
      }
    }
  }

  // How steep the beach is, from each shoreline outwards. Sand above the water shares the delay of the nearest edge.
  const climb = new Float32Array(count).fill(0.5);
  const seen = new Uint8Array(count);
  let ring: number[] = [];
  const reach = Math.max(2, Math.round(3 / cellM));
  const inside = (i: number, j: number) => bed[Math.min(nx - 1, Math.max(0, i)) + Math.min(nz - 1, Math.max(0, j)) * nx];
  for (let c = 0; c < count; c++) {
    if (c % nx === 0) yield;
    if (!Number.isFinite(delay[c])) continue;
    const [i, j] = [c % nx, Math.floor(c / nx)];
    if (Math.max(inside(i - 1, j), inside(i + 1, j), inside(i, j - 1), inside(i, j + 1)) < 0) continue;
    const slope = Math.hypot(inside(i + reach, j) - inside(i - reach, j), inside(i, j + reach) - inside(i, j - reach)) / (2 * reach * cellM);
    climb[c] = Math.min(1.1, Math.max(0.25, 1.9 * Math.sqrt(slope)));
    seen[c] = 1;
    ring.push(c);
  }
  while (ring.length) {
    yield;
    const next: number[] = [];
    for (const c of ring) {
      const [i, j] = [c % nx, Math.floor(c / nx)];
      for (const [a, b] of [[i - 1, j], [i + 1, j], [i, j - 1], [i, j + 1]]) {
        const o = a + b * nx;
        if (a < 0 || b < 0 || a >= nx || b >= nz || seen[o]) continue;
        seen[o] = 1;
        climb[o] = climb[c];
        if (!Number.isFinite(delay[o])) delay[o] = delay[c];
        next.push(o);
      }
    }
    ring = next;
  }

  const exposure = new Float32Array(count);
  for (let c = 0; c < count; c++) {
    if (c % nx === 0) yield;
    if (!Number.isFinite(delay[c])) delay[c] = 0; // No sea near: nothing to break.
    const [i, j] = [c % nx, Math.floor(c / nx)];
    const x = delay[Math.min(nx - 1, i + 1) + j * nx] - delay[Math.max(0, i - 1) + j * nx];
    const z = delay[i + Math.min(nz - 1, j + 1) * nx] - delay[i + Math.max(0, j - 1) * nx];
    const size = Math.hypot(x, z);
    exposure[c] = size > 0 ? mix(0.4, 1, smooth(-0.6, 0.6, (x * dx + z * dz) / size)) : 0.7;
  }
  // Round off the creases where crests meet behind an island, and between neighbouring strips of sand.
  yield* blur(delay, nx, nz, Math.round(2 / cellM) + 1);
  yield* blur(climb, nx, nz, Math.round(5 / cellM) + 1);
  yield* blur(exposure, nx, nz, Math.round(8 / cellM) + 1);
  const data = new Float32Array(count * 4);
  for (let c = 0; c < count; c++) {
    if (c % nx === 0) yield;
    const [x, z] = [(c % nx) * cellM, Math.floor(c / nx) * cellM];
    // Real crests are never quite parallel to the beach.
    const uneven = 0.32 * Math.sin(x / 13 + 1) * Math.cos(z / 17) + 0.16 * Math.sin(x / 5.3 - z / 6.1);
    data.set([bed[c], delay[c] + uneven, exposure[c], climb[c]], 4 * c);
  }
  return data;
}

function* blur(values: Float32Array, nx: number, nz: number, passes: number): Generator<void, void> {
  const from = new Float32Array(values.length);
  for (let n = 0; n < passes; n++) {
    from.set(values);
    for (let j = 0; j < nz; j++) {
      yield;
      const [up, down] = [j > 0 ? -nx : 0, j < nz - 1 ? nx : 0];
      for (let i = 0; i < nx; i++) {
        const c = i + j * nx;
        values[c] = (2 * from[c] + from[i > 0 ? c - 1 : c] + from[i < nx - 1 ? c + 1 : c] + from[c + up] + from[c + down]) / 6;
      }
    }
  }
}

/** Cells by smallest value. Pushing a cell again after lowering its value is fine. */
class Heap {
  private readonly cells: number[] = [];
  private readonly keys: number[] = [];
  constructor(private readonly value: Float32Array) {}

  get size(): number {
    return this.cells.length;
  }

  push(cell: number): void {
    const { cells, keys } = this;
    const key = this.value[cell];
    let i = cells.length;
    while (i > 0) {
      const up = (i - 1) >> 1;
      if (keys[up] <= key) break;
      cells[i] = cells[up];
      keys[i] = keys[up];
      i = up;
    }
    cells[i] = cell;
    keys[i] = key;
  }

  /** The cell with the smallest value, or -1. */
  pop(): number {
    const { cells, keys } = this;
    if (cells.length === 0) return -1;
    const top = cells[0];
    const cell = cells.pop()!;
    const key = keys.pop()!;
    const n = cells.length;
    if (n === 0) return top;
    let i = 0;
    for (;;) {
      let down = 2 * i + 1;
      if (down >= n) break;
      if (down + 1 < n && keys[down + 1] < keys[down]) down++;
      if (keys[down] >= key) break;
      cells[i] = cells[down];
      keys[i] = keys[down];
      i = down;
    }
    cells[i] = cell;
    keys[i] = key;
    return top;
  }
}
