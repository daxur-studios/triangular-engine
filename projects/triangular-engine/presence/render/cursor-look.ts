import { Vector3, type Vector3Tuple } from 'three';

/** Where a cursor changes as the viewer moves away, in scene units. */
export interface ICursorDistances {
  /** Closer than this, the cursor grows a little. */
  readonly near: number;
  /** Farther than this, the name goes and only a dot is left. */
  readonly dot: number;
  /** The dot stops fading here. */
  readonly faint: number;
}

/** Suits a site a few hundred metres across. */
export const CURSOR_DISTANCES: ICursorDistances = { near: 150, dot: 900, faint: 2500 };

const NEAR_SCALE = 1.4;
const FAINTEST = 0.45;

export interface ICursorLook {
  readonly mode: 'pointer' | 'dot';
  readonly scale: number;
  readonly opacity: number;
}

/** A cursor on the far side of a planet: a dot, but clear enough to tell whose it is. */
export const BEHIND_LOOK: ICursorLook = { mode: 'dot', scale: 1, opacity: 0.8 };

/** How a cursor is drawn at a distance from the viewer's camera. */
export function cursorLook(distance: number, { near, dot, faint }: ICursorDistances = CURSOR_DISTANCES): ICursorLook {
  if (distance >= dot) {
    const far = Math.min((distance - dot) / (faint - dot), 1);
    return { mode: 'dot', scale: 1, opacity: 1 - far * (1 - FAINTEST) };
  }
  return { mode: 'pointer', scale: 1 + Math.max(1 - distance / near, 0) * (NEAR_SCALE - 1), opacity: 1 };
}

/** A planet that hides what is behind it, in the same scene frame as the cursors. */
export interface IPresenceGlobe {
  readonly center: Vector3Tuple;
  readonly radius: number;
}

/** A point on the ground must not count as hidden by the ground it lies on. */
const SURFACE_SLACK = 0.995;
const toPoint = new Vector3();
const toCenter = new Vector3();

/** Whether the planet is between the viewer and a point. */
export function behindGlobe(from: Vector3, point: Vector3, { center, radius }: IPresenceGlobe): boolean {
  toPoint.subVectors(point, from);
  toCenter.set(...center).sub(from);
  const length = toPoint.length();
  const along = toCenter.dot(toPoint) / length;
  if (along <= 0 || along >= length) return false;
  return toCenter.lengthSq() - along * along < (radius * SURFACE_SLACK) ** 2;
}
