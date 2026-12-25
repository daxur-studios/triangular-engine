import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Matrix4, Vector3 } from 'three';
import type { SprayDrop } from './water-spray';
import type { Vec3, WaterShape } from './water-shape';

/** One moment of a flow simulation. Every array holds `cellsX * cellsZ` values, row by row: `x + z * cellsX`. */
export interface FlowFields {
  /** Ground in metres above sea level. */
  readonly bed: ArrayLike<number>;
  /** Water over the ground in metres. 0 is dry. */
  readonly depth: ArrayLike<number>;
  /** Current in metres per second along the grid's X and Z. */
  readonly velocityX: ArrayLike<number>;
  readonly velocityZ: ArrayLike<number>;
}

export interface WaterFlowOptions {
  readonly cellsX: number;
  readonly cellsZ: number;
  /** Side of a cell in metres. Default 1. */
  readonly cellM?: number;
  /**
   * Places the middle of the grid in the body frame: a point at sea level, with Y up, and X and Z along the grid. On a
   * cylinder X must run around the wall and Z along the axis.
   */
  readonly frame: Matrix4;
}

/** Water at one place, for buoyancy and drag. */
export interface WaterSample {
  /** Metres above sea level. */
  height: number;
  /** Metres of water over the ground. `Infinity` on the open sea, which has no known floor. */
  depth: number;
  /** Current in the body frame, in metres per second. */
  velocity: [number, number, number];
}

/** Less water than this counts as dry, in metres. */
const DRY = 0.02;
const GRAVITY = 9.81;
/** Seconds for foam and river water to fade. */
const FOAM_LIFE = 5;
const RIVER_LIFE = 45;

const smooth = (lo: number, hi: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - lo) / (hi - lo)));
  return t * t * (3 - 2 * t);
};

/**
 * A square of flowing water from any grid simulation: a river, a lake, a flood, a river mouth. Get one from
 * `LodWater.addFlow` and give it each new state with {@link set}.
 *
 * It replaces the open sea inside its square. Where its water stands deep at sea level the sea's own waves run in, so
 * there is no line between the two. Keep the water at its border at sea level, or dry.
 */
export class WaterFlow {
  readonly cellsX: number;
  readonly cellsZ: number;
  readonly cellM: number;
  readonly frame: Matrix4;
  /** How far the drawn surface has moved from the state before to the latest one, 0 to 1. Lower it between ticks. */
  blend = 1;

  /** Foam cover and river water in each cell, 0 to 1. The current carries both. Add to them freely. */
  readonly foam: Float32Array;
  readonly river: Float32Array;

  /** @internal Drawn by `LodWater`. */
  readonly geometry = new BufferGeometry();
  /** Surface, share of the sea's waves, foam, river water. */
  private readonly state: BufferAttribute;
  /** Slope along X and Z, then current along X and Z. */
  private readonly motion: BufferAttribute;
  /** Surface one state earlier, and 1 where there is water to draw. */
  private readonly past: BufferAttribute;
  private readonly foamNext: Float32Array;
  private readonly riverNext: Float32Array;
  private readonly inverse: Matrix4;
  private readonly depth: Float32Array;
  private readonly at = new Vector3();
  private started = false;
  /** Cells where the water breaks up, how hard, and the sum of that. */
  private readonly roughCells: number[] = [];
  private readonly roughHard: number[] = [];
  /** @internal */
  roughness = 0;

  constructor(
    readonly shape: WaterShape,
    options: WaterFlowOptions,
  ) {
    const { cellsX, cellsZ, cellM = 1, frame } = options;
    if (!(Number.isInteger(cellsX) && Number.isInteger(cellsZ) && cellsX > 2 && cellsZ > 2 && cellM > 0)) {
      throw new RangeError('Expected at least 3 by 3 cells of a positive size');
    }
    if (shape.kind === 'cylinder' && Math.abs(frame.elements[2]) > 1e-3) {
      throw new RangeError('On a cylinder the X axis of a flow must run around the wall');
    }
    this.cellsX = cellsX;
    this.cellsZ = cellsZ;
    this.cellM = cellM;
    this.frame = frame.clone();
    this.inverse = frame.clone().invert();
    const count = cellsX * cellsZ;
    this.foam = new Float32Array(count);
    this.river = new Float32Array(count);
    this.foamNext = new Float32Array(count);
    this.riverNext = new Float32Array(count);
    this.depth = new Float32Array(count);

    const rest = new Float32Array(count * 3);
    const up = new Float32Array(count * 3);
    const chart = new Float32Array(count * 2);
    for (let j = 0; j < cellsZ; j++) {
      for (let i = 0; i < cellsX; i++) {
        const c = i + j * cellsX;
        const x = (i + 0.5 - cellsX / 2) * cellM;
        const z = (j + 0.5 - cellsZ / 2) * cellM;
        const bent = this.bend(x, z);
        rest.set(bent.rest, c * 3);
        up.set(bent.up, c * 3);
        chart.set([x, z], c * 2);
      }
    }
    const index = new Uint32Array((cellsX - 1) * (cellsZ - 1) * 6);
    let n = 0;
    for (let j = 0; j < cellsZ - 1; j++) {
      for (let i = 0; i < cellsX - 1; i++) {
        const a = i + j * cellsX;
        // Triangles wind to face the bed, like the open sea.
        index.set([a, a + 1, a + cellsX, a + cellsX, a + 1, a + cellsX + 1], n);
        n += 6;
      }
    }
    const live = (size: number) => {
      const attribute = new BufferAttribute(new Float32Array(count * size), size);
      attribute.setUsage(DynamicDrawUsage);
      return attribute;
    };
    this.geometry.setAttribute('position', new BufferAttribute(rest, 3));
    this.geometry.setAttribute('flowUp', new BufferAttribute(up, 3));
    this.geometry.setAttribute('flowChart', new BufferAttribute(chart, 2));
    this.geometry.setAttribute('flowState', (this.state = live(4)));
    this.geometry.setAttribute('flowMotion', (this.motion = live(4)));
    this.geometry.setAttribute('flowPast', (this.past = live(2)));
    this.geometry.setIndex(new BufferAttribute(index, 1));
  }

  /** Half the size of the drawn square, in metres: from the middle to the outermost cell centres. */
  get halfX(): number {
    return ((this.cellsX - 1) * this.cellM) / 2;
  }
  get halfZ(): number {
    return ((this.cellsZ - 1) * this.cellM) / 2;
  }

  /**
   * Body-frame position of a point `height` metres above sea level, `x` and `z` metres over the surface from the
   * middle. Build terrain with it and the ground bends with the water.
   */
  toBody(x: number, z: number, height: number): Vec3 {
    const { rest, up } = this.bend(x, z);
    this.at.set(rest[0] + up[0] * height, rest[1] + up[1] * height, rest[2] + up[2] * height).applyMatrix4(this.frame);
    return [this.at.x, this.at.y, this.at.z];
  }

  /**
   * Take the simulation's latest state. The arrays are copied.
   *
   * @param seconds Simulated time since the last state. Foam and river water travel this far.
   */
  set(fields: FlowFields, seconds: number): void {
    const { cellsX: nx, cellsZ: nz, cellM, depth } = this;
    const { bed, velocityX: vx, velocityZ: vz } = fields;
    const count = nx * nz;
    if (bed.length !== count || fields.depth.length !== count || vx.length !== count || vz.length !== count) {
      throw new RangeError(`Expected ${count} values in every field`);
    }
    const state = this.state.array as Float32Array;
    const motion = this.motion.array as Float32Array;
    const past = this.past.array as Float32Array;
    depth.set(fields.depth);

    for (let c = 0; c < count; c++) {
      past[2 * c] = state[4 * c];
      state[4 * c] = bed[c] + depth[c];
    }
    // Carry the surface one cell into the banks, so it meets the ground instead of ending in steps.
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const c = i + j * nx;
        if (depth[c] > DRY) {
          past[2 * c + 1] = 1;
          continue;
        }
        let sum = 0;
        let wet = 0;
        for (let b = Math.max(0, j - 1); b <= Math.min(nz - 1, j + 1); b++) {
          for (let a = Math.max(0, i - 1); a <= Math.min(nx - 1, i + 1); a++) {
            const o = a + b * nx;
            if (depth[o] <= DRY) continue;
            sum += bed[o] + depth[o];
            wet++;
          }
        }
        past[2 * c + 1] = wet ? 1 : 0;
        state[4 * c] = Math.min(wet ? sum / wet : Infinity, bed[c] - 0.03);
      }
    }
    if (!this.started) {
      for (let c = 0; c < count; c++) past[2 * c] = state[4 * c];
      this.started = true;
    }

    this.carry(fields, seconds);

    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const c = i + j * nx;
        const w = i > 0 ? c - 1 : c;
        const e = i < nx - 1 ? c + 1 : c;
        const n = j > 0 ? c - nx : c;
        const s = j < nz - 1 ? c + nx : c;
        const wet = depth[c] > DRY;
        // The sea's waves shrink as the floor rises, and stop where the river stands higher than the sea.
        const edge = Math.min(i, j, nx - 1 - i, nz - 1 - j) / (0.12 * Math.min(nx, nz));
        const floor = smooth(0.1, 6, depth[c]);
        const share = (floor + (1 - floor) * (1 - smooth(0, 1, edge))) * (1 - smooth(0.12, 0.9, Math.abs(state[4 * c])));
        state[4 * c + 1] = wet ? share : 0;
        state[4 * c + 2] = this.foam[c] * smooth(0, 0.6, edge);
        state[4 * c + 3] = this.river[c] * smooth(0, 1, edge);
        motion[4 * c] = (state[4 * e] - state[4 * w]) / (Math.max(1, e - w) * cellM);
        motion[4 * c + 1] = (state[4 * s] - state[4 * n]) / (Math.max(1, (s - n) / nx) * cellM);
        motion[4 * c + 2] = wet ? vx[c] : 0;
        motion[4 * c + 3] = wet ? vz[c] : 0;
      }
    }
    this.state.needsUpdate = this.motion.needsUpdate = this.past.needsUpdate = true;
  }

  /** Whitewater from a splash, spread over `radius` metres around a body-frame point. */
  addFoam(point: Vec3, radius: number, amount = 1): void {
    const { x, z } = this.toGrid(point);
    const r = Math.max(radius / this.cellM, 0.75);
    for (let j = Math.max(0, Math.ceil(z - r)); j <= Math.min(this.cellsZ - 1, z + r); j++) {
      for (let i = Math.max(0, Math.ceil(x - r)); i <= Math.min(this.cellsX - 1, x + r); i++) {
        const near = 1 - smooth(0.3, 1, Math.hypot(i - x, j - z) / r);
        const c = i + j * this.cellsX;
        this.foam[c] = Math.min(1, this.foam[c] + amount * near);
      }
    }
  }

  /** @internal One drop or puff of mist from a place where the water breaks up, rougher places first. */
  throwDrop(random: () => number, add: (drop: SprayDrop) => void): void {
    if (this.roughCells.length === 0) return;
    const pick = random() * this.roughness;
    let lo = 0;
    let hi = this.roughHard.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.roughHard[mid] < pick) lo = mid + 1;
      else hi = mid;
    }
    const c = this.roughCells[lo];
    const hard = Math.min(2, this.roughHard[lo] - (this.roughHard[lo - 1] ?? 0));
    const i = c % this.cellsX;
    const j = (c - i) / this.cellsX;
    const x = (i + random() - this.cellsX / 2) * this.cellM;
    const z = (j + random() - this.cellsZ / 2) * this.cellM;
    const state = this.state.array;
    const motion = this.motion.array;
    const mist = random() < 0.16 * hard ? 1 : 0;
    const lift = (0.5 + 1.5 * random()) * (0.6 + 0.7 * hard);
    const e = this.frame.elements;
    const { up: rise } = this.bend(x, z);
    const up = [0, 1, 2].map((k) => e[k] * rise[0] + e[4 + k] * rise[1] + e[8 + k] * rise[2]) as unknown as Vec3;
    const vx = motion[4 * c + 2] * 0.8 + (random() - 0.5) * 1.2;
    const vz = motion[4 * c + 3] * 0.8 + (random() - 0.5) * 1.2;
    add({
      from: this.toBody(x, z, state[4 * c]),
      velocity: [0, 1, 2].map((k) => e[k] * vx + e[8 + k] * vz + up[k] * lift) as unknown as Vec3,
      up,
      life: mist ? 0.8 + random() : (2 * lift) / GRAVITY,
      size: mist ? 0.25 + 0.3 * hard * random() : 0.012 + 0.03 * random() * random(),
      mist,
    });
  }

  /** @internal The flow at a body-frame point, or undefined outside the square. `share` is that of the sea's waves. */
  read(point: Vec3): (WaterSample & { share: number; slopeX: number; slopeZ: number }) | undefined {
    const { cellsX: nx, cellsZ: nz } = this;
    const { x, z, above } = this.toGrid(point);
    // Far above or below may be the other side of a planet or habitat.
    if (!(x >= 0 && z >= 0 && x <= nx - 1 && z <= nz - 1) || !above) return undefined;
    const i = Math.min(nx - 2, Math.floor(x));
    const j = Math.min(nz - 2, Math.floor(z));
    const fx = x - i;
    const fz = z - j;
    const c = i + j * nx;
    // The same two triangles that are drawn.
    const weights =
      fx + fz <= 1
        ? [1 - fx - fz, fx, fz, 0]
        : [0, 1 - fz, 1 - fx, fx + fz - 1];
    const cells = [c, c + 1, c + nx, c + nx + 1];
    const mix = (from: (cell: number) => number) => cells.reduce((sum, cell, k) => sum + weights[k] * from(cell), 0);
    const state = this.state.array;
    const motion = this.motion.array;
    const past = this.past.array;
    const vx = mix((o) => motion[4 * o + 2]);
    const vz = mix((o) => motion[4 * o + 3]);
    const e = this.frame.elements;
    return {
      height: mix((o) => past[2 * o] + (state[4 * o] - past[2 * o]) * this.blend),
      depth: mix((o) => this.depth[o]),
      share: mix((o) => state[4 * o + 1]),
      slopeX: mix((o) => motion[4 * o]),
      slopeZ: mix((o) => motion[4 * o + 1]),
      velocity: [e[0] * vx + e[8] * vz, e[1] * vx + e[9] * vz, e[2] * vx + e[10] * vz],
    };
  }

  /** Cells from the first cell's centre, for a body-frame point. */
  private toGrid(point: Vec3): { x: number; z: number; above: boolean } {
    const shape = this.shape;
    const at = this.at.set(point[0], point[1], point[2]).applyMatrix4(this.inverse);
    let { x, z } = at;
    let above = true;
    if (shape.kind === 'cylinder') {
      above = shape.radiusM - at.y > 0;
      x = Math.atan2(at.x, shape.radiusM - at.y) * shape.radiusM;
    } else if (shape.kind === 'sphere') {
      // Follow the vertical down to the still surface.
      const scale = shape.radiusM / Math.hypot(at.x, at.y + shape.radiusM, at.z);
      above = at.y > -shape.radiusM;
      x *= scale;
      z *= scale;
    }
    return { x: x / this.cellM + (this.cellsX - 1) / 2, z: z / this.cellM + (this.cellsZ - 1) / 2, above };
  }

  /** The still surface and its vertical, in the grid's frame. */
  private bend(x: number, z: number): { rest: Vec3; up: Vec3 } {
    const shape = this.shape;
    if (shape.kind === 'plane') return { rest: [x, 0, z], up: [0, 1, 0] };
    const r = shape.radiusM;
    if (shape.kind === 'cylinder') {
      const s = Math.sin(x / r);
      const half = Math.sin(x / (2 * r));
      return { rest: [s * r, 2 * r * half * half, z], up: [-s, Math.cos(x / r), 0] };
    }
    const q = (x * x + z * z) / (r * r);
    const drop = (q * r) / (Math.sqrt(1 - q) + 1);
    return { rest: [x, -drop, z], up: [x / r, 1 - drop / r, z / r] };
  }

  /** Move foam and river water with the current, make new foam where the water is rough, and let both fade. */
  private carry({ velocityX: vx, velocityZ: vz }: FlowFields, seconds: number): void {
    const { cellsX: nx, cellsZ: nz, cellM, depth, foam, river, foamNext, riverNext } = this;
    const surface = this.state.array;
    const foamKeep = Math.exp(-seconds / FOAM_LIFE);
    const riverKeep = Math.exp(-seconds / RIVER_LIFE);
    const step = seconds / cellM;
    this.roughCells.length = this.roughHard.length = this.roughness = 0;
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const c = i + j * nx;
        if (depth[c] <= DRY) {
          foamNext[c] = riverNext[c] = 0;
          continue;
        }
        const x = Math.min(nx - 1.001, Math.max(0, i - vx[c] * step));
        const z = Math.min(nz - 1.001, Math.max(0, j - vz[c] * step));
        const a = Math.floor(x);
        const b = Math.floor(z);
        const fx = x - a;
        const fz = z - b;
        const o = a + b * nx;
        const w0 = (1 - fx) * (1 - fz);
        const w1 = fx * (1 - fz);
        const w2 = (1 - fx) * fz;
        const w3 = fx * fz;
        const carried = foam[o] * w0 + foam[o + 1] * w1 + foam[o + nx] * w2 + foam[o + nx + 1] * w3;
        const fresh = river[o] * w0 + river[o + 1] * w1 + river[o + nx] * w2 + river[o + nx + 1] * w3;

        let made = 0;
        if (i > 0 && j > 0 && i < nx - 1 && j < nz - 1) {
          const speed = Math.hypot(vx[c], vz[c]);
          // Fast shallow water breaks up. So does water falling down a step, or running into slower water.
          const rush = speed / Math.sqrt(GRAVITY * Math.max(depth[c], 0.05));
          const fall = Math.max(0, -(vx[c] * (surface[4 * (c + 1)] - surface[4 * (c - 1)]) +
            vz[c] * (surface[4 * (c + nx)] - surface[4 * (c - nx)])) / (2 * cellM));
          const press = -(vx[c + 1] - vx[c - 1] + vz[c + nx] - vz[c - nx]) / (2 * cellM);
          made =
            0.45 * smooth(0.8, 2, rush) * smooth(1.2, 3.5, speed) +
            1.1 * smooth(0.5, 2.6, fall) +
            0.8 * smooth(0.45, 1.8, press) * smooth(0.12, 0.4, depth[c]);
        }
        if (made > 0.35) {
          this.roughCells.push(c);
          this.roughHard.push((this.roughness += made));
        }
        // Foam builds up to what the water makes here, and only fades where more was carried in.
        const kept = carried * foamKeep;
        foamNext[c] = Math.min(1, kept + Math.max(0, Math.min(1, made) - kept) * (1 - Math.exp(-3 * seconds)));
        const inland = smooth(0.25, 0.8, surface[4 * c]);
        riverNext[c] = Math.min(1, fresh * riverKeep + inland * seconds * 0.6);
      }
    }
    foam.set(foamNext);
    river.set(riverNext);
  }

  /** @internal */
  dispose(): void {
    this.geometry.dispose();
  }
}
