import { createMorphMap, morphExtents } from 'triangular-engine/lod-surface/core';
import { atlasOutline } from './atlas-air';
import { Vector3 } from 'three';
import { RADIUS } from './inlet';
import { advanceHour, eveningHour, WorldSun } from './world-sun';

describe('Atlas sunlight and atmosphere', () => {
  it('aims evening light just above the horizon on both sides of the longitude cut', () => {
    const sun = new WorldSun();
    for (const lon of [-Math.PI, -1, 0, 2, Math.PI]) {
      const up = new Vector3(Math.sin(lon), 0.35, Math.cos(lon)).normalize();
      const hour = eveningHour(up, 12500);
      sun.setTime(hour);
      const elevation = sun.elevationAt(up);
      expect(Math.asin(elevation) + Math.acos(RADIUS / (RADIUS + 12500))).toBeCloseTo(0.015, 6);
      sun.setTime(hour + 0.1);
      expect(sun.elevationAt(up)).toBeLessThan(elevation);
    }
  });

  it('keeps the clock continuous through midnight', () => {
    expect(advanceHour(23, 5000)).toBe(1);
    expect(advanceHour(9, 60000)).toBe(9);
  });

  it('matches the apparent globe radius at near and far zoom', () => {
    const map = createMorphMap({ morph: 0, projection: 'equal-earth' }, 1);
    for (const range of [0.25, 2, 5]) {
      const radius = range / Math.sqrt(range * (range + 2));
      atlasOutline(map, range, (x, y) => {
        expect(Math.hypot(x, y)).toBeCloseTo(radius, 6);
      });
    }
  });

  it('reaches the Equal Earth cut and poles and stays finite through the bend', () => {
    for (const morph of [0.001, 0.25, 0.5, 0.75, 0.99999, 1]) {
      const map = createMorphMap(
        { morph, projection: 'equal-earth', projectionCentre: { lonDeg: 180, latDeg: -31 } },
        1,
      );
      let width = 0,
        height = 0;
      atlasOutline(map, 4, (x, y, up) => {
        width = Math.max(width, Math.abs(x));
        height = Math.max(height, Math.abs(y));
        expect(Math.hypot(...up)).toBeCloseTo(1, 8);
        expect(Math.hypot(x, y)).toBeGreaterThan(0);
      });
      if (morph === 1) {
        expect(width).toBeCloseTo(morphExtents(map).halfWidth, 8);
        expect(height).toBeCloseTo(morphExtents(map).halfHeight, 8);
      }
    }
  });
});
