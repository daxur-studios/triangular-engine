import { Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three';
import { createTerrainVolumeGeometry } from '../meshing/terrain-volume-geometry';
import {
  generateTerrainVolumeMesh as generate, type ITerrainVolume, type ITerrainVolumeEdit,
  type ITerrainVolumeMesh, type TerrainVector3,
} from './public-api';

const site: ITerrainVolume = {
  anchorM: [0, 0, 0], minM: [-9, -3, -6], maxM: [9, 9, 6], cells: [36, 24, 24],
};
const ridge = (x: number, y: number) => y - Math.max(0, Math.min(5, 8 - Math.abs(x)));
const tunnel: ITerrainVolumeEdit = { mode: 'cut', fromM: [-8, 1, 0], toM: [8, 1, 0], radiusM: 2 };
const shaft: ITerrainVolumeEdit = { mode: 'cut', fromM: [0, 1, 0], toM: [0, 6, 0], radiusM: 1.5 };

function distance(data: ITerrainVolumeMesh, from: TerrainVector3, dir: TerrainVector3) {
  const mesh = new Mesh(createTerrainVolumeGeometry(data), new MeshBasicMaterial());
  const ray = new Raycaster(new Vector3(...from), new Vector3(...dir));
  const hit = ray.intersectObject(mesh)[0];
  mesh.geometry.dispose();
  mesh.material.dispose();
  return hit?.distance;
}

describe('Local volume ground', () => {
  it('shares arrays with Three.js and faces the air on the floor, roof, walls and deck', () => {
    const data = generate(site, ridge, [tunnel]);
    const geo = createTerrainVolumeGeometry(data);
    expect(geo.getAttribute('position').array).toBe(data.positions);
    expect(geo.index!.array).toBe(data.indices);
    geo.dispose();
    const inside = [0, 1, 0] as const;
    for (const sign of [-1, 1]) {
      expect(distance(data, inside, [sign, 0, 0])).toBeUndefined();
      expect(distance(data, inside, [0, sign, 0])).toBeCloseTo(2, 1);
      expect(distance(data, inside, [0, 0, sign])).toBeCloseTo(2, 1);
    }
    expect(distance(data, [0, 6, 0], [0, -1, 0])).toBeCloseTo(1, 6);
  });

  it('opens the roof, fills it again and replays ordered edits byte for byte', () => {
    const fill: ITerrainVolumeEdit = { ...shaft, mode: 'fill' };
    const open = generate(site, ridge, [tunnel, fill, shaft]);
    expect(distance(open, [0, 1, 0], [0, 1, 0])).toBeUndefined();
    expect(distance(open, [0, 6, 0], [0, -1, 0])).toBeCloseTo(7, 1);
    const saved = [tunnel, shaft, fill];
    const closed = generate(site, ridge, saved);
    expect(distance(closed, [0, 9, 0], [0, -1, 0])).toBeLessThan(3);
    expect(distance(closed, [0, 4, 0], [1, 0, 0])).toBeUndefined();
    expect(generate(site, ridge, JSON.parse(JSON.stringify(saved)))).toEqual(closed);
  });

  it('preserves a fractional Earth-scale anchor, including on a side-facing site', () => {
    const anchorM = [6371000.0125, 0, 0] as const;
    const data = generate({ ...site, anchorM }, x => x - 0.0625);
    expect(data.anchorM).toEqual(anchorM);
    expect(distance(data, [1, 0, 0], [-1, 0, 0])).toBeCloseTo(0.9375, 6);
    expect(generate(site, x => x - 0.0625).positions).toEqual(data.positions);
  });

  it('leaves only box edges open and never collapses faces at aligned cuts', () => {
    const { positions: p, indices } = generate(site, ridge, [tunnel, shaft]);
    expect(indices.length).toBeGreaterThan(0);
    const edges = new Map<string, number>();
    for (let i = 0; i < indices.length; i += 3) {
      const a = indices[i], b = indices[i + 1], c = indices[i + 2];
      const point = (id: number) => new Vector3().fromArray(p, id * 3);
      if (!point(b).sub(point(a)).cross(point(c).sub(point(a))).lengthSq()) throw new Error('Degenerate face');
      for (const [u, v] of [[a, b], [b, c], [c, a]]) {
        const key = [Math.min(u, v), Math.max(u, v)].join(',');
        edges.set(key, (edges.get(key) ?? 0) + 1);
      }
    }
    for (const [key, count] of edges) {
      if (count === 2) continue;
      const [a, b] = key.split(',').map(Number);
      const boundary = [0, 1, 2].some(i => p[3 * a + i] === p[3 * b + i] &&
        (p[3 * a + i] === site.minM[i] || p[3 * a + i] === site.maxM[i]));
      if (!boundary || count !== 1) throw new Error('Unmatched interior edge ' + key);
    }
  });

  it('matches neighbouring box boundaries through a curved cut', () => {
    const left = generate({ ...site, maxM: [0, 9, 6], cells: [18, 24, 24] }, ridge, [tunnel]);
    const right = generate({ ...site, minM: [0, -3, -6], cells: [18, 24, 24] }, ridge, [tunnel]);
    function edge({ positions }: ITerrainVolumeMesh) {
      const out = [];
      for (let i = 0; i < positions.length; i += 3) {
        if (positions[i] === 0) out.push(positions[i + 1], positions[i + 2]);
      }
      return out;
    }
    expect(edge(left).length).toBeGreaterThan(50);
    expect(edge(left)).toEqual(edge(right));
  });

  it('handles a spherical stroke and a void, and rejects bad or oversized revisions', () => {
    expect(generate(site, () => 1).indices.length).toBe(0);
    const ball = { ...shaft, mode: 'fill', toM: shaft.fromM } as const;
    const error = (cells: TerrainVector3) => Math.abs(3.5 -
      distance(generate({ ...site, cells }, () => 1, [ball]), [0, 6, 0], [0, -1, 0]));
    // At this grid-aligned pole the corner nudge is 1% of the cell size.
    expect(error(site.cells)).toBeLessThan(0.0051);
    expect(error([72, 48, 48])).toBeLessThan(0.0026);
    expect(() => generate(site, () => NaN)).toThrowError(RangeError);
    expect(() => generate(site, ridge, [{ ...tunnel, radiusM: 0 }])).toThrowError(RangeError);
    expect(() => generate({ ...site, maxM: site.minM }, ridge)).toThrowError(RangeError);
    expect(() => generate({ ...site, cells: [1024, 1024, 1024] }, ridge)).toThrowError(/sample budget/);
    expect(() => generate({ ...site, cells: [100, 2, 100] }, (_, y) => y)).toThrowError(/triangle budget/);
  });
});
