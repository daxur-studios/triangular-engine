import { Matrix4, Vector3, type Object3D } from 'three';

/**
 * A space the water stays out of: the inside of a hull, a tunnel, a room under the sea.
 *
 * It is a simple solid centred on `object`, turned and moved with it. `size` is its full width, height and length in
 * metres along the object's X, Y and Z. A `cylinder` runs along Z. Use several, overlapping a little, for a longer or
 * less regular space, and keep each just inside your own walls.
 */
export interface DryVolume {
  readonly kind: 'box' | 'ellipsoid' | 'cylinder';
  readonly object: Object3D;
  readonly size: readonly [number, number, number];
}

export const MAX_DRY = 8;
export const DRY_KINDS: Readonly<Record<DryVolume['kind'], number>> = { box: 0, ellipsoid: 1, cylinder: 2 };

/** Scales the solid to one that reaches from -1 to 1, from world space. */
export function toUnit({ object, size }: DryVolume, out: Matrix4): Matrix4 {
  object.updateWorldMatrix(true, false);
  return out
    .copy(object.matrixWorld)
    .multiply(new Matrix4().makeScale(size[0] / 2, size[1] / 2, size[2] / 2))
    .invert();
}

export function insideUnit(kind: DryVolume['kind'], { x, y, z }: Vector3): boolean {
  if (kind === 'ellipsoid') return x * x + y * y + z * z < 1;
  if (kind === 'cylinder') return x * x + y * y < 1 && Math.abs(z) < 1;
  return Math.max(Math.abs(x), Math.abs(y), Math.abs(z)) < 1;
}

