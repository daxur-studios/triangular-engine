import { DataTexture, FloatType, NearestFilter, RGBAFormat } from 'three';

/** Cells along each side of the square of disturbed water around the viewer, and their size in metres. */
export const WAKE_CELLS = 192;
export const WAKE_CELL = 0.5;
const N = WAKE_CELLS;
/** Metres per second. Close to that of waves a few metres long. */
const SPEED = 2.8;
/** Seconds for ripples and for foam to fade. */
const RIPPLE_LIFE = 5;
const FOAM_LIFE = 8;
/** Move the square in steps of this many cells. */
const STRIDE = 8;

/** Slows waves close to the border, so they leave instead of coming back. */
const BORDER = Float32Array.from({ length: N * N }, (_, c) => {
  const [i, j] = [c % N, Math.floor(c / N)];
  return 1 - 0.02 * Math.max(0, 12 - Math.min(i, j, N - 1 - i, N - 1 - j));
});

/** Something moving through the water, along the chart's axes in metres and metres per second. */
export interface Push {
  x: number;
  z: number;
  vx: number;
  vz: number;
  /** Upwards. */
  vy: number;
  radius: number;
  draft: number;
  seconds: number;
}

const smooth = (lo: number, hi: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - lo) / (hi - lo)));
  return t * t * (3 - 2 * t);
};

/**
 * Ripples and foam behind moving things: the plain wave equation on a square that follows the viewer. A moving thing
 * takes water from behind it and piles it up in front, so nothing is added to the sea and something at rest makes no
 * waves. It sleeps when the water has settled.
 */
export class WaterWake {
  /** Height, slope along X and Z, and foam. */
  private readonly data = new Float32Array(N * N * 4);
  readonly map = new DataTexture(this.data, N, N, RGBAFormat, FloatType);
  /** Chart position of the first cell's centre, in cells. */
  originX = 0;
  originZ = 0;
  awake = false;
  private height = new Float32Array(N * N);
  private speed = new Float32Array(N * N);
  private foam = new Float32Array(N * N);
  private spare = new Float32Array(N * N);
  private pushes: Push[] = [];

  constructor() {
    this.map.minFilter = this.map.magFilter = NearestFilter;
    this.map.needsUpdate = true;
  }

  push(push: Push): void {
    this.pushes.push(push);
  }

  /** Centre the square near a chart position in metres. */
  follow(x: number, z: number): void {
    const toX = Math.round(x / WAKE_CELL / STRIDE) * STRIDE - N / 2;
    const toZ = Math.round(z / WAKE_CELL / STRIDE) * STRIDE - N / 2;
    const [dx, dz] = [toX - this.originX, toZ - this.originZ];
    if (dx === 0 && dz === 0) return;
    this.originX = toX;
    this.originZ = toZ;
    if (!this.awake) return;
    if (Math.abs(dx) >= N || Math.abs(dz) >= N) {
      this.still();
      return;
    }
    const move = (from: Float32Array): Float32Array => {
      const to = this.spare.fill(0);
      const start = Math.max(0, -dx);
      const end = Math.min(N, N - dx);
      for (let j = Math.max(0, -dz); j < Math.min(N, N - dz); j++) {
        to.set(from.subarray(start + dx + (j + dz) * N, end + dx + (j + dz) * N), start + j * N);
      }
      this.spare = from as Float32Array<ArrayBuffer>;
      return to;
    };
    this.height = move(this.height) as Float32Array<ArrayBuffer>;
    this.speed = move(this.speed) as Float32Array<ArrayBuffer>;
    this.foam = move(this.foam) as Float32Array<ArrayBuffer>;
  }

  step(seconds: number): void {
    for (const push of this.pushes) this.apply(push);
    this.pushes.length = 0;
    if (!this.awake) return;
    const steps = Math.max(1, Math.ceil(seconds / 0.034));
    for (let n = 0; n < steps && seconds > 0; n++) this.wave(seconds / steps);
    this.write();
  }

  /** Height of the ripples alone at a chart position in metres. */
  heightAt(x: number, z: number): number {
    if (!this.awake) return 0;
    const gx = x / WAKE_CELL - this.originX;
    const gz = z / WAKE_CELL - this.originZ;
    if (!(gx >= 0 && gz >= 0 && gx < N - 1 && gz < N - 1)) return 0;
    const [i, j] = [Math.floor(gx), Math.floor(gz)];
    const [fx, fz, c, h] = [gx - i, gz - j, i + j * N, this.height];
    return (h[c] * (1 - fx) + h[c + 1] * fx) * (1 - fz) + (h[c + N] * (1 - fx) + h[c + N + 1] * fx) * fz;
  }

  dispose(): void {
    this.map.dispose();
  }

  private still(): void {
    this.height.fill(0);
    this.speed.fill(0);
    this.foam.fill(0);
    this.awake = false;
  }

  private apply({ x, z, vx, vz, vy, radius, draft, seconds }: Push): void {
    const r = Math.max(radius / WAKE_CELL, 1.1);
    const [cx, cz] = [x / WAKE_CELL - this.originX, z / WAKE_CELL - this.originZ];
    const speed = Math.hypot(vx, vz);
    if (cx < -3 * r || cz < -3 * r || cx > N + 3 * r || cz > N + 3 * r || speed + Math.abs(vy) < 0.05) return;
    this.awake = true;
    const churn = (smooth(1.2, 6, speed) + smooth(1.5, 6, -vy)) * Math.min(1, seconds * 9);
    const reach = 2.6 * r;
    for (let j = Math.max(1, Math.ceil(cz - reach)); j <= Math.min(N - 2, cz + reach); j++) {
      for (let i = Math.max(1, Math.ceil(cx - reach)); i <= Math.min(N - 2, cx + reach); i++) {
        const [dx, dz] = [(i - cx) / r, (j - cz) / r];
        const q = dx * dx + dz * dz;
        const under = Math.exp(-q);
        const c = i + j * N;
        // What the hull reaches next goes up, what it leaves goes down. Both sum to zero over the square.
        const along = ((vx * dx + vz * dz) * 4 * draft) / (r * WAKE_CELL);
        const down = 0.5 * vy * (1 - q);
        this.height[c] += Math.max(-0.2, Math.min(0.2, seconds * under * (along + down)));
        this.foam[c] = Math.min(1, this.foam[c] + churn * under);
      }
    }
  }

  private wave(dt: number): void {
    const { height: h, speed: v, foam } = this;
    const pull = ((SPEED / WAKE_CELL) ** 2) * dt;
    const keep = Math.exp(-dt / RIPPLE_LIFE);
    const kept = Math.exp(-dt / FOAM_LIFE);
    const spread = 0.12 * dt;
    for (let j = 1; j < N - 1; j++) {
      const row = j * N;
      for (let c = row + 1; c < row + N - 1; c++) {
        v[c] = (v[c] + pull * (h[c - 1] + h[c + 1] + h[c - N] + h[c + N] - 4 * h[c])) * keep * BORDER[c];
        foam[c] = kept * (foam[c] + spread * (foam[c - 1] + foam[c + 1] + foam[c - N] + foam[c + N] - 4 * foam[c]));
      }
    }
    let most = 0;
    for (let c = 0; c < h.length; c++) {
      let next = h[c] + v[c] * dt;
      if (next > 1) next = 1;
      else if (next < -1) next = -1;
      // Numbers too small to see are also very slow to add.
      if (next < 1e-6 && next > -1e-6) next = 0;
      if (v[c] < 1e-6 && v[c] > -1e-6) v[c] = 0;
      // The steepest crests of a wake froth a little.
      if (next > 0.16) foam[c] = Math.max(foam[c], Math.min(0.7, foam[c] + (next - 0.16) * 14 * dt));
      else if (foam[c] < 1e-4) foam[c] = 0;
      h[c] = next;
      const size = Math.abs(next) + Math.abs(v[c]) + 0.05 * foam[c];
      if (size > most) most = size;
    }
    if (most < 0.0015) this.still();
  }

  private write(): void {
    const { data, height: h, foam } = this;
    const k = 1 / (2 * WAKE_CELL);
    for (let j = 1; j < N - 1; j++) {
      for (let c = j * N + 1; c < j * N + N - 1; c++) {
        data[4 * c] = h[c];
        data[4 * c + 1] = (h[c + 1] - h[c - 1]) * k;
        data[4 * c + 2] = (h[c + N] - h[c - N]) * k;
        data[4 * c + 3] = foam[c];
      }
    }
    this.map.needsUpdate = true;
  }
}
