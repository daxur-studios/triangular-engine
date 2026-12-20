import { airfield, strip } from './airspace';
import { radius } from './habitat';
import { wrap } from './dock';

/** Wind in aircraft solver axes, in m/s. The thermal is fixed to the wall. */
export interface SoaringFlow {
  wind: readonly [number, number, number];
  rise: number;
  distance: number;
}

/**
 * A wall-fixed thermal and a breeze along the cylinder. The solver's +Z is
 * axial and its +X is against spin. Frame changes rotate the sample back into
 * the new tangent frame; the weather never follows the camera or map seam.
 */
export function soaringFlow(
  x: number, y: number, z: number, angle: number, scale: number, step: number,
): SoaringFlow {
  const pivot = (radius - airfield.h) * scale;
  const radial = Math.hypot(x, pivot - y);
  const theta = Math.atan2(x, pivot - y);
  const station = airfield.s - radius * (angle + theta);
  const axial = z - strip / 2;
  const alongWall = wrap(station - airfield.s) * scale;
  const distance = Math.hypot(axial - 900, alongWall);
  const h = pivot - radial;
  // Smooth rising core and compensating sinking ring, fading at top and base.
  const r2 = (distance / 650) ** 2;
  const fade = Math.max(0, Math.min(1, h / 40, (1500 - h) / 350));
  const rise = r2 < 1 ? 5 * fade * (1 - r2) ** 2 * (1 - 4 * r2) : 0;
  const gust = 0.7 * Math.sin(step / 60 * Math.PI / 4 + axial / 180);
  const tangent = 1.2 + 0.4 * gust;
  const upX = -x / radial, upY = (pivot - y) / radial;
  return {
    wind: [upX * rise + upY * tangent, upY * rise - upX * tangent, 5 + gust],
    rise,
    distance,
  };
}
