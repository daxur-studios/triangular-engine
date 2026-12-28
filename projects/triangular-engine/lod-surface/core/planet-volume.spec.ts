import { Vector3 } from 'three';
import type { ITerrainVolumeEdit } from 'triangular-engine/terrain/core';
import { generatePlanetVolumeTile as generate, planetVolumeEditTiles, type PlanetVolumeGrid, type PlanetVolumeMesh } from './planet-volume';

const grid: PlanetVolumeGrid = {
  radiusM: 100, bottomM: -32, topM: 32, cells: 12, layers: 16, level: 1, warp: 'equal-angle',
};
const field = (x: number, y: number, z: number) =>
  Math.hypot(x, y, z) - 100.2 - 5 * Math.sin(x / 23 + z / 27) - 6 * Math.cos(y / 21);
const trench: ITerrainVolumeEdit = { mode: 'cut', fromM: [82, 34, 37], toM: [34, 82, 75], radiusM: 14 };

function globe(g: PlanetVolumeGrid, edits: ITerrainVolumeEdit[]) {
  const tiles = [];
  for (let root = 0; root < 6; root++) {
    for (let i = 0; i < 2 ** g.level; i++) for (let j = 0; j < 2 ** g.level; j++) {
      tiles.push(generate(g, { root, i, j }, field, edits));
    }
  }
  return tiles;
}

// Remove interior edges by index. Every remaining directed edge must have a
// reversed partner on the other tile, including along a cave wall.
function openEdges(tiles: PlanetVolumeMesh[], tolerance: number): number {
  const boundary: [Vector3, Vector3, Vector3, Vector3][] = [];
  for (const { positions, indices, anchorM, normals } of tiles) {
    const edges = new Map<number, [number, number]>();
    const n = positions.length / 3;
    for (let k = 0; k < indices.length; k++) {
      const a = indices[k], b = indices[k % 3 === 2 ? k - 2 : k + 1];
      if (!edges.delete(b * n + a)) edges.set(a * n + b, [a, b]);
    }
    const point = (i: number) => new Vector3().fromArray(positions, i * 3).add(new Vector3(...anchorM));
    for (const [a, b] of edges.values()) {
      const x = point(a), y = point(b);
      const partner = boundary.findIndex(([u, v]) => x.distanceTo(u) < tolerance && y.distanceTo(v) < tolerance);
      const nx = new Vector3().fromArray(normals, a * 3), ny = new Vector3().fromArray(normals, b * 3);
      if (partner < 0) boundary.push([y, x, ny, nx]);
      else {
        const [, , nu, nv] = boundary.splice(partner, 1)[0];
        if (nx.dot(nu) < 0.99999 || ny.dot(nv) < 0.99999) throw new Error('Discontinuous edge normals');
      }
    }
  }
  return boundary.length;
}

describe('Planet volume tiles', () => {
  for (const warp of ['none', 'equal-angle'] as const) {
    it('pairs uneven rims through the edited cube corner with ' + warp, () => {
      const tiles = globe({ ...grid, warp }, [trench]);
      expect(openEdges(tiles, 0.00005)).toBe(0);
      expect(openEdges(tiles.slice(1), 0.00005)).toBeGreaterThan(30);
    });
  }

  it('rebuilds locally and matches a fresh globe after saving, cutting and refilling', () => {
    const g = { ...grid, level: 2, cells: 8 };
    const tiles = globe(g, []);
    const edits: ITerrainVolumeEdit[] = [];
    for (const edit of [trench, { ...trench, mode: 'fill' as const, radiusM: 10 }]) {
      edits.push(edit);
      const affected = [...planetVolumeEditTiles(g, edit)];
      expect(affected.length).toBeLessThan(tiles.length);
      let changes = 0;
      for (const tile of affected) {
        const id = tile.root * 16 + tile.i * 4 + tile.j;
        const next = generate(g, tile, field, edits);
        if (next.indices.length !== tiles[id].indices.length) changes++;
        tiles[id] = next;
      }
      expect(changes).toBeGreaterThan(1);
      expect(tiles).toEqual(globe(g, JSON.parse(JSON.stringify(edits))));
    }
  });

  it('resolves a two-metre dig on an Earth-sized cube edge without traversing the globe', () => {
    const radiusM = 6371000;
    const g = { ...grid, radiusM, level: 18, bottomM: -6, topM: 6, cells: 32, layers: 12 };
    const p = radiusM / Math.SQRT2;
    const edit: ITerrainVolumeEdit = { mode: 'cut', fromM: [p, p, 0], toM: [p, p, 0], radiusM: 2 };
    const affected = [...planetVolumeEditTiles(g, edit)];
    expect(affected.length).toBeLessThan(40);
    const floor = (x: number, y: number, z: number) => Math.hypot(x, y, z) - radiusM - 0.1;
    const changed = affected.filter(t => generate(g, t, floor, [edit]).indices.length !== generate(g, t, floor).indices.length);
    expect(changed.length).toBe(4);
    expect(new Set(changed.map(t => t.root))).toEqual(new Set([0, 2]));
  });

  it('validates coordinates, shell and strokes before allocation or traversal', () => {
    const tile = { root: 0, i: 0, j: 0 };
    expect(() => generate(grid, { ...tile, i: 2 }, field)).toThrowError(RangeError);
    expect(() => generate({ ...grid, bottomM: -101 }, tile, field)).toThrowError(RangeError);
    expect(() => [...planetVolumeEditTiles(grid, { ...trench, radiusM: 0 })]).toThrowError(RangeError);
  });

  it('rejects an open bottom under a shaft and a clipped summit', () => {
    const tile = { root: 0, i: 0, j: 0 };
    const shaft: ITerrainVolumeEdit = { mode: 'cut', fromM: [55, 0, 0], toM: [120, 0, 0], radiusM: 6 };
    expect(() => generate(grid, tile, field, [shaft])).toThrowError(/altitude range/);
    expect(() => generate(grid, tile, () => -10)).toThrowError(/altitude range/);
  });
});
