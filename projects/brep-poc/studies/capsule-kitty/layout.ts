import { MathUtils, Vector3 } from 'three';

/** Local positions in millimetres, Y up and +Z towards the nose. */
export type Point = [number, number, number];

export const seatAngle = .77;

// Rotate the hindquarters down, then unwind along a circular arc through
// the shoulders. Past the arc the muzzle stays level with the horizon.
export function seatedPoint(p: Vector3, middle: number) {
  const angle = seatAngle, start = -14, length = 128;
  const radius = length / angle;
  const arc = MathUtils.clamp(p.z - start, 0, length);
  const tilt = angle - arc / radius;
  const y = p.y - middle;
  const straight = p.z - start - arc;
  const rise = 82 * Math.sin(angle) + radius * (Math.cos(tilt) - Math.cos(angle));
  const reach = 82 * Math.cos(angle) + radius * (Math.sin(angle) - Math.sin(tilt));
  return p.set(p.x,
    middle - 78 + rise + y * Math.cos(tilt) + straight * Math.sin(tilt),
    -105 + reach - y * Math.sin(tilt) + straight * Math.cos(tilt));
}

export function layout(girth: number, running: boolean, sitting = false) {
  const width = 108 * girth;
  const height = 102 + 80 * (girth - 1);
  const middle = height + 54;
  const faceOrigin: Point = [0, middle + 48, 147];
  if (sitting) seatedPoint(new Vector3(...faceOrigin), middle).toArray(faceOrigin);
  const legs = [1, -1].flatMap(side => [true, false].map(front => {
    const x = side * (front ? 56 + .24*(width-108) : width*.53);
    const root: Point = [x, middle - .36 * height, front ? (running ? 44 : 57) : -119];
    const stride = running ? (front ? (side === 1 ? -49 : 41) : (side === 1 ? 106 : 15)) : 0;
    const lift = running ? (side === 1 ? (front ? 19 : 39) : 0) : 0;
    const paw: Point = [x * 1.12, 29 + lift, root[2] + (front ? 14 + stride : -stride)];
    if (sitting) {
      seatedPoint(new Vector3(...root), middle).toArray(root);
      paw[0] = side * (front ? 52 + .15 * (width - 108) : width * .80 + 38);
      paw[2] = front ? 90 : -17;
    }
    const bend: Point = [x * 1.09, (root[1] + paw[1]) / 2, (root[2] + paw[2]) / 2 - (front ? 0 : 10)];
    return { root, bend, paw, front, side };
  }));
  return { width, height, middle, faceOrigin, legs };
}
