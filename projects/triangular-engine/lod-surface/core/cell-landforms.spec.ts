import { buildPlanetGraphCore, findCellPath, type IPlanetGraphCore } from 'triangular-engine/worldgen';
import { cellLandformSculpt, type CellLandform } from './cell-landforms';
import { groundAt } from './lod-ground-query';
import { shapeEarthTerrain } from './earth-terrain';
import { bakeHeights, texelPoint } from './lod-height-bake';
import { createTextureHeightSource } from './lod-height-texture';

describe('Voronoi landforms on the planetary height bake', () => {
  const layout = { kind: 'sphere', warp: 'equal-angle', sizeM: 6_371_000, k: 7 } as const;
  // Put a bend at the north pole, crossing two different face seams.
  const graph: IPlanetGraphCore = {
    seed: 0,
    cells: [0, 1, 2].map(id => ({ id, corners: [], neighbors: id === 1 ? [0, 2] : [1],
      center: { x: Number(id === 0), y: Number(id === 1), z: Number(id === 2) } })),
  };
  const canyon = { kind: 'canyon', cells: [0, 1, 2], radiusM: 500_000, reliefM: 400 } as const;
  const volcano = { kind: 'volcano', cell: 1, radiusM: 1_500_000, reliefM: 2400,
    rimRadiusM: layout.sizeM * Math.PI / 32, craterDepthM: 900 } as const;

  for (const warp of ['none', 'equal-angle'] as const) {
    it('crosses seams once and avoids antipodal cuts with ' + warp, () => {
      const baked = bakeHeights({ ...layout, warp }, () => 0);
      cellLandformSculpt(graph, [canyon])(baked);
      const h = (f: number, x: number, y: number) => baked.texels[(f * 129 + y) * 129 + x];
      expect(h(2, 64, 64)).toBe(-400);
      expect(h(0, 64, 128)).toBe(-400);
      expect(h(4, 64, 128)).toBe(-400);
      expect(h(3, 64, 64)).toBe(0);
      expect(h(5, 64, 64)).toBe(0);
      for (let i = 0; i <= 128; i++) {
        expect(h(0, i, 128)).toBe(h(2, 128, i));
        expect(h(4, i, 128)).toBe(h(2, i, 0));
      }
    });
  }

  it('retains a lowered crater and passes the shaped surface through drainage, bounds and CPU texture queries', () => {
    const { terrain } = shapeEarthTerrain(bakeHeights(layout, () => 0), {
      sculpt: cellLandformSculpt(graph, [volcano]),
    });
    const source = createTextureHeightSource('cell-planet', terrain);
    try {
      expect(source.heightAt(...texelPoint(layout, 2, 64, 64))).toBeCloseTo(1500, 3);
      expect(source.heightAt(...texelPoint(layout, 2, 72, 64))).toBeCloseTo(2400, 3);
      expect(terrain.boundM).toBeGreaterThanOrEqual(2400);
    } finally {
      source.dispose();
    }
  });

  it('replays a real irregular path and overlapping relief from saved inputs', () => {
    const params = { cellCount: 250, seed: 417 };
    const a = buildPlanetGraphCore(params);
    const cells = findCellPath(a, 0, 225)!;
    const forms: CellLandform[] = [{ ...canyon, kind: 'ridge', cells }, { ...volcano, cell: 225 }];
    const first = bakeHeights(layout, () => 15), second = bakeHeights(layout, () => 15);
    cellLandformSculpt(a, forms)(first);
    cellLandformSculpt(buildPlanetGraphCore(params), JSON.parse(JSON.stringify(forms)))(second);
    expect(first.texels.every((v, i) => v === second.texels[i])).toBe(true);
    const source = createTextureHeightSource('cell-planet', first);
    try {
      for (const id of cells) {
        const { x, y, z } = a.cells[id].center;
        expect(source.heightAt(x, y, z)).toBeGreaterThan(350);
      }
    } finally {
      source.dispose();
    }
  });

  it('lets a road grade override a ridge without changing drainage or the far side', () => {
    const sculpt = cellLandformSculpt(graph, [{ ...canyon, kind: 'ridge' }]);
    const raw = () => bakeHeights(layout, () => 0);
    const original = shapeEarthTerrain(raw(), { sculpt });
    const { terrain, rivers } = shapeEarthTerrain(raw(), {
      sculpt,
      grade: (x, y, z, height) => y > 0.99 && Math.abs(x) < 0.015 ? 75 : height,
    });
    expect(rivers.every((v, i) => v === original.rivers[i])).toBe(true);
    const source = createTextureHeightSource('cell-planet', terrain);
    try {
      expect(groundAt(source, layout, [0, layout.sizeM, 0]).heightM).toBe(75);
      expect(source.heightAt(layout.sizeM, 0, 0)).toBe(400);
      expect(source.heightAt(0, -layout.sizeM, 0)).toBe(0);
    } finally {
      source.dispose();
    }
  });

  it('rejects non-spherical bakes and ambiguous arcs without carving the entire world', () => {
    const plane = bakeHeights({ ...layout, kind: 'plane' }, () => 3);
    expect(() => cellLandformSculpt(graph, [canyon])(plane)).toThrow();
    expect(plane.texels.every(v => v === 3)).toBe(true);
    for (const x of [1, -1, 0, NaN]) {
      const cells = graph.cells.slice();
      cells[1] = { ...cells[1], center: { x, y: 0, z: 0 } };
      expect(() => cellLandformSculpt({ ...graph, cells }, [canyon])).toThrow();
    }
  });

  it('rejects disconnected or invalid saved features before editing', () => {
    expect(() => cellLandformSculpt(graph, [{ ...canyon, cells: [0, 2] }])).toThrow();
    expect(() => cellLandformSculpt(graph, [{ ...volcano, cell: -1 }])).toThrow();
    expect(() => cellLandformSculpt(graph, [{ ...volcano, rimRadiusM: volcano.radiusM }])).toThrow();
    expect(() => cellLandformSculpt(graph, [{ ...canyon, radiusM: NaN }])).toThrow();
  });
});
