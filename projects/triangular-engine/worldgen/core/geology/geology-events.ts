import { IVec3 } from '../vec3';

/** Event kinds in the packed history. A path is stored as consecutive segments sharing one feature. */
export const EventKind = { Crater: 0, Mare: 1, Dome: 2, Rays: 3, Ridge: 4, Scarp: 5, Rille: 6, Graben: 7 } as const;
export type EventKind = (typeof EventKind)[keyof typeof EventKind];

/** Numbers stored per event. Slots 0-2 hold a unit centre, or a segment start with its end in 3-5. */
export const STRIDE = 13;
export const SLOT = {
  radius: 3, depth: 4, rim: 5, floor: 6, peak: 7, wear: 8, level: 9, ring: 10, tag: 11, retain: 12,
  width: 6, height: 7, startTaper: 8, endTaper: 9,
} as const;

/** Latitude rows of roughly equal-area bins listing the events that can reach each part of the sphere. */
export class SphereBins {
  readonly rows: number;
  readonly count: number;
  private readonly rowStart: Int32Array;

  constructor(sizeRad: number) {
    this.rows = Math.ceil(Math.PI / sizeRad);
    this.rowStart = new Int32Array(this.rows + 1);
    for (let row = 0; row < this.rows; row++) {
      const columns = Math.max(3, Math.round((2 * Math.PI * Math.cos(this.latitudeOf(row))) / sizeRad));
      this.rowStart[row + 1] = this.rowStart[row]! + columns;
    }
    this.count = this.rowStart[this.rows]!;
  }

  private latitudeOf(row: number): number {
    return ((row + 0.5) / this.rows - 0.5) * Math.PI;
  }

  indexOf(x: number, y: number, z: number): number {
    const latitude = Math.asin(y < -1 ? -1 : y > 1 ? 1 : y);
    const row = Math.min(this.rows - 1, Math.floor((latitude / Math.PI + 0.5) * this.rows));
    const start = this.rowStart[row]!, columns = this.rowStart[row + 1]! - start;
    return start + Math.min(columns - 1, Math.floor((Math.atan2(z, x) / (2 * Math.PI) + 0.5) * columns));
  }

  /** Visits a conservative superset of the bins within `reach` radians of a unit direction. */
  visit(c: IVec3, reach: number, visitBin: (bin: number) => void): void {
    const latitude = Math.asin(Math.max(-1, Math.min(1, c.y))), longitude = Math.atan2(c.z, c.x);
    const first = Math.max(0, Math.floor(((latitude - reach) / Math.PI + 0.5) * this.rows));
    const last = Math.min(this.rows - 1, Math.floor(((latitude + reach) / Math.PI + 0.5) * this.rows));
    const overPole = Math.abs(latitude) + reach >= Math.PI / 2 - 1e-9;
    const half = overPole ? Math.PI : Math.asin(Math.min(1, Math.sin(reach) / Math.cos(latitude)));
    // Bins within a bin diagonal of the circle are kept, so no point inside it can be missed.
    const limit = Math.cos(Math.min(Math.PI, reach + (Math.PI / this.rows) * 1.5));
    for (let row = first; row <= last; row++) {
      const start = this.rowStart[row]!, columns = this.rowStart[row + 1]! - start;
      const sin = Math.sin(this.latitudeOf(row)), cos = Math.cos(this.latitudeOf(row));
      let from = Math.floor(((longitude - half) / (2 * Math.PI) + 0.5) * columns);
      let to = Math.floor(((longitude + half) / (2 * Math.PI) + 0.5) * columns);
      if (to - from + 1 >= columns) { from = 0; to = columns - 1; }
      for (let i = from; i <= to; i++) {
        const column = ((i % columns) + columns) % columns;
        // The narrow polar rows have very wide bins, so keep all of theirs.
        if (columns > 24) {
          const a = ((column + 0.5) / columns - 0.5) * 2 * Math.PI;
          if (cos * Math.cos(a) * c.x + sin * c.y + cos * Math.sin(a) * c.z < limit) continue;
        }
        visitBin(start + column);
      }
    }
  }
}
