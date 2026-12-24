import type { PresencePosition } from './presence';

/** A spot on the ground as a hand sees it: two distances along the surface. */
export type GroundPoint = readonly [x: number, z: number];

/** The ground a hand moves over. The hand plans in flat distances, and this puts them in the world. */
export interface IHandSurface {
  /** The world position `height` above the ground at a spot. */
  place(at: GroundPoint, height: number): PresencePosition;
  /** The spot under a world position. */
  locate(position: PresencePosition): GroundPoint;
  /** Which way is up at a spot. */
  up(at: GroundPoint): PresencePosition;
}

/** Ground where +Y is up. `groundHeight` is optional terrain. */
export function flatSurface(groundHeight: (x: number, z: number) => number = () => 0): IHandSurface {
  return {
    place: ([x, z], height) => [x, groundHeight(x, z) + height, z],
    locate: ([x, , z]) => [x, z],
    up: () => [0, 1, 0],
  };
}

export interface IRoundSurface {
  readonly center: PresencePosition;
  readonly radius: number;
  /** Where the hand's [0, 0] is. Any position above or below that spot will do, except the centre. */
  readonly anchor: PresencePosition;
  /** Terrain height above `radius` in a unit direction from the centre. */
  readonly groundHeight?: (direction: PresencePosition) => number;
}

/**
 * The outside of a planet. Distances from the anchor follow the curve of the ground, so a hand glides round it.
 * Anchor it near where the hand works: paths bend more the farther they are from the anchor.
 */
export function roundSurface({ center, radius, anchor, groundHeight = () => 0 }: IRoundSurface): IHandSurface {
  const middle = unit(minus(anchor, center));
  // North lies along the surface towards +Y, except at the poles, where any direction will do.
  const pole: PresencePosition = Math.abs(middle[1]) > 0.999 ? [0, 0, -1] : [0, 1, 0];
  const north = unit(minus(pole, times(middle, dot(pole, middle))));
  const east = cross(north, middle);

  const direction = ([x, z]: GroundPoint): PresencePosition => {
    const distance = Math.hypot(x, z);
    if (!distance) return [...middle];
    const angle = distance / radius;
    const m = Math.cos(angle);
    const e = (x / distance) * Math.sin(angle);
    const n = (-z / distance) * Math.sin(angle);
    const along = (i: 0 | 1 | 2) => middle[i] * m + east[i] * e + north[i] * n;
    return [along(0), along(1), along(2)];
  };

  return {
    place: (at, height) => {
      const up = direction(at);
      const reach = radius + groundHeight(up) + height;
      return [center[0] + up[0] * reach, center[1] + up[1] * reach, center[2] + up[2] * reach];
    },
    locate: position => {
      const up = unit(minus(position, center));
      const e = dot(up, east);
      const n = dot(up, north);
      const sideways = Math.hypot(e, n);
      if (!sideways) return [0, 0];
      const distance = Math.atan2(sideways, dot(up, middle)) * radius;
      return [(e / sideways) * distance, (-n / sideways) * distance];
    },
    up: direction,
  };
}

const minus = (a: PresencePosition, b: PresencePosition): PresencePosition => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const times = (a: PresencePosition, by: number): PresencePosition => [a[0] * by, a[1] * by, a[2] * by];
const dot = (a: PresencePosition, b: PresencePosition): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: PresencePosition): PresencePosition => times(a, 1 / Math.hypot(...a));
const cross = (a: PresencePosition, b: PresencePosition): PresencePosition =>
  [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
