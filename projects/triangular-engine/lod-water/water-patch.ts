import { Matrix4, Vector3 } from 'three';
import type { Vec3, WaterShape } from './water-shape';

export interface WaterPatchOptions {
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

/** A square grid laid over the still surface of any world. */
export class WaterPatch {
  readonly cellsX: number;
  readonly cellsZ: number;
  readonly cellM: number;
  readonly frame: Matrix4;
  private readonly inverse: Matrix4;
  private readonly scratch = new Vector3();

  constructor(
    readonly shape: WaterShape,
    { cellsX, cellsZ, cellM = 1, frame }: WaterPatchOptions,
  ) {
    if (!(Number.isInteger(cellsX) && Number.isInteger(cellsZ) && cellsX > 2 && cellsZ > 2 && cellM > 0)) {
      throw new RangeError('Expected at least 3 by 3 cells of a positive size');
    }
    if (shape.kind === 'cylinder' && Math.abs(frame.elements[2]) > 1e-3) {
      throw new RangeError('On a cylinder the X axis of a grid must run around the wall');
    }
    this.cellsX = cellsX;
    this.cellsZ = cellsZ;
    this.cellM = cellM;
    this.frame = frame.clone();
    this.inverse = frame.clone().invert();
  }

  /** Half the size of the covered square, in metres: from the middle to the outermost cell centres. */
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
    this.scratch.set(rest[0] + up[0] * height, rest[1] + up[1] * height, rest[2] + up[2] * height).applyMatrix4(this.frame);
    return [this.scratch.x, this.scratch.y, this.scratch.z];
  }

  /** Cells from the first cell's centre, for a body-frame point. */
  protected toGrid(point: Vec3): { x: number; z: number; above: boolean } {
    const shape = this.shape;
    const at = this.scratch.set(point[0], point[1], point[2]).applyMatrix4(this.inverse);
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
  protected bend(x: number, z: number): { rest: Vec3; up: Vec3 } {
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
}
