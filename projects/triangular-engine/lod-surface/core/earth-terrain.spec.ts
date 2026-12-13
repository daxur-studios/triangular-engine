import { shapeEarthTerrain } from './earth-terrain';
import { bakeHeights, texelPoint } from './lod-height-bake';
import { createTextureHeightSource } from './lod-height-texture';
import { groundAt } from './lod-ground-query';
import { MAX_LATTICE_STEPS } from './lod-lattice';

describe('Earth terrain ground agreement', () => {
  it('grades the carved surface last, updates bounds and reproduces ground on rebuild', () => {
    const layout = { kind: 'sphere', sizeM: 600_000, warp: 'equal-angle', k: 8 } as const;
    const raw = () => bakeHeights(layout, (x, y) => 500 + y / 280 + Math.abs(x / 95));
    const ungraded = shapeEarthTerrain(raw());
    const rebuild = () => {
      let index = 0, matches = true;
      const result = shapeEarthTerrain(raw(), {
        grade: (x, y, z, h) => {
          matches &&= h === ungraded.terrain.texels[index++];
          return z > 0.999 ? 25_000 : h;
        },
      });
      expect(matches).toBeTrue();
      return result.terrain;
    };
    const terrain = rebuild();
    const again = rebuild();
    expect(terrain.texels.every((h, i) => h === again.texels[i])).toBeTrue();
    expect(terrain.maxM).toBe(25_000);
    expect(terrain.boundM).toBeGreaterThan(25_000);
    const source = createTextureHeightSource('cell-planet', terrain);
    try {
      expect(groundAt(source, layout, [0, 0, 630_000]).heightM).toBe(25_000);
      const bank = ungraded.rivers.findIndex(v => v > 50 && v < 180);
      expect(bank).toBeGreaterThan(-1);
      const side = terrain.side, unit = MAX_LATTICE_STEPS / (side - 1);
      for (const i of [bank, 102 * side + 127, side - 1]) {
        const face = Math.floor(i / (side * side)), x = i % side, y = Math.floor(i / side) % side;
        const p = texelPoint(layout, face, x, y);
        expect(source.heightAtLattice(face, x * unit, y * unit)).toBe(terrain.texels[i]);
        expect(groundAt(source, layout, p).heightM).toBeCloseTo(terrain.texels[i], 4);
      }
    } finally {
      source.dispose();
    }
  });
});
