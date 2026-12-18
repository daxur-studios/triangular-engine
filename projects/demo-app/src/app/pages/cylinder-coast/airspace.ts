import type { CommandBatch } from '@daxur-studios/ribcage';
import { dx, dz, halfLength, radius, type Address } from './habitat';
import { wrap } from './dock';
import { Route } from './route';

export const strip = 3200,
  stripWidth = 120;
export const airfield: Address = { x: 0, h: 660, s: 1750 };
const cell = 2,
  half = 24,
  side = 2 * half + 1;
const sector = Math.PI / 24;

/** A local height grid in aircraft axes. Positive X runs against spin.
 * Keep the runway level in its original basis, even after a frame change. */
export class Airspace {
  angle = 0;
  private cx = NaN;
  private cz = NaN;
  private readonly samples = new Float64Array(side * side);
  constructor(
    readonly route: Route,
    readonly scale: number,
  ) {}
  get pivot() {
    return (radius - airfield.h) * this.scale;
  }
  get origin() {
    return { ...airfield, s: airfield.s - radius * this.angle };
  }

  /** Intersect each vertical column with the fine coast. At a fixed axial
   * fraction f each quad contributes two segments meeting on its diagonal.
   * Walk rows towards decreasing station (increasing aircraft X). */
  private row(z: number, start: number, offset: number) {
    const u =
      Math.max(
        -halfLength,
        Math.min(halfLength - 1e-6, (z - strip / 2) / this.scale),
      ) / dx;
    const i = Math.floor(u),
      f = u - i,
      s = this.origin.s;
    const middle = Math.round(
      (s - radius * Math.asin(start / (radius * this.scale))) / dz,
    );
    let n = 0,
      lastX = 0,
      lastY = 0;
    const segment = (x: number, y: number) => {
      while (n < side && start + n * cell <= x) {
        const v = start + n * cell;
        let h = lastY + ((y - lastY) * (v - lastX)) / (x - lastX);
        if (
          z >= 0 &&
          z <= strip &&
          Math.abs(wrap(s - airfield.s)) < radius * 0.5
        ) {
          const c = Math.cos(this.angle),
            sn = Math.sin(this.angle);
          if (Math.abs((v + this.pivot * sn) / c) <= stripWidth / 2)
            h = this.pivot - (this.pivot + v * sn) / c;
        }
        this.samples[offset + n++] = Math.round(h * 1e6) / 1e6;
      }
      lastX = x;
      lastY = y;
    };
    let lowX = 0,
      lowY = 0;
    // Include extra rows for the difference between sea and ridge radius.
    for (let j = middle + 14; j >= middle - 36 && n < side; j--) {
      const a = (s - j * dz) / radius,
        sn = Math.sin(a),
        c = Math.cos(a);
      const r0 = (radius - this.route.vertex(i, j)) * this.scale;
      const r1 = (radius - this.route.vertex(i + 1, j)) * this.scale;
      const r = r0 + (r1 - r0) * f;
      if (j === middle + 14) {
        lastX = r * sn;
        lastY = this.pivot - r * c;
      } else {
        if (f > 1e-8 && f < 1 - 1e-8)
          segment(
            lowX * (1 - f) + r1 * sn * f,
            lowY * (1 - f) + (this.pivot - r1 * c) * f,
          );
        segment(r * sn, this.pivot - r * c);
      }
      lowX = r0 * sn;
      lowY = this.pivot - r0 * c;
    }
    if (n !== side) throw Error('Aircraft terrain outside tangent patch');
  }

  prepare(b: CommandBatch, x: number, z: number) {
    if (Math.abs(this.cx - x) < 22 && Math.abs(this.cz - z) < 22) return false;
    this.cx = Math.round(x / cell) * cell;
    this.cz = Math.round(z / cell) * cell;
    const x0 = this.cx - half * cell,
      z0 = this.cz - half * cell;
    for (let k = 0; k < side; k++) this.row(z0 + k * cell, x0, k * side);
    b.setTerrain(side, side, x0, z0, cell, 0.8);
    b.allTerrainHeights(this.samples);
    return true;
  }

  /** Rotate the entire intact aircraft and its velocity together. Hysteresis
   * avoids repeated changes of basis while crossing a sector boundary. */
  reorient(b: CommandBatch, x: number, y: number) {
    const a = Math.atan2(x, this.pivot - y);
    if (Math.abs(a) < sector * 0.8) return 0;
    const delta = Math.round(a / sector) * sector;
    b.sendMove(
      [0, 0, 0],
      [0, 0, -delta],
      [{ node: 0, pivot: [0, this.pivot, 0] }],
    );
    this.cx = NaN;
    this.angle += delta;
    return delta;
  }

  /** Same diagonal and edge clamping as Ribcage's height grid. */
  height(x: number, z: number) {
    const grid = (v: number) =>
      Math.min(side - 1, Math.max(0, half + v / cell));
    const u = grid(x - this.cx),
      v = grid(z - this.cz);
    const i = Math.min(side - 2, Math.floor(u)),
      j = Math.min(side - 2, Math.floor(v));
    const a = u - i,
      b = v - j,
      k = i + j * side,
      h = this.samples;
    return a >= b
      ? (1 - a) * h[k] + (a - b) * h[k + 1] + b * h[k + side + 1]
      : (1 - b) * h[k] + (b - a) * h[k + side] + a * h[k + side + 1];
  }
}
