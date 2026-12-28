import { createPlanetVolumeStream, rebasePlanetVolume, type PlanetVolumeProfile } from './planet-volume-stream';
import type { Vec3 } from './lod-domain';

const settings = { radiusM: 6371000, layerM: 4, baseLevel: 14 };
const flat: PlanetVolumeProfile = () => ({ base: 0.1875, value: (h) => h });
const anchor: Vec3 = [0, settings.radiusM, 0];

describe('Planet volume streaming', () => {
  it('keeps the neighbourhood in the key and reuses only unchanged leaves', () => {
    const stream = createPlanetVolumeStream(settings, flat);
    const camera: Vec3 = [0, settings.radiusM + 27, 0];
    const leaves = stream.select(camera, 0.00136);
    const keys = leaves.map((t) => t.key);
    expect(new Set(keys).size).toBe(leaves.length);
    expect(leaves.some((t) => t.mask !== 0)).toBe(true);
    expect(new Set(leaves.map((t) => t.root)).size).toBe(6);
    const again = stream.select(camera, 0.00136);
    expect(again.every((t, i) => t === leaves[i])).toBe(true);
    stream.select([0, 0, settings.radiusM + 1], 0.00136);
    expect(leaves.map((t) => t.key)).toEqual(keys);
  });

  it('preserves sub-metre detail at Earth radius and reindexes adjacent tiles', () => {
    const stream = createPlanetVolumeStream(settings, flat);
    const near = stream
      .select([0, settings.radiusM + 10, 0], 0.00136)
      .filter((t) => t.root === 2 && t.i === 2 ** (t.level - 1) && Math.abs(t.j + 0.5 - 2 ** (t.level - 1)) === 0.5);
    expect(near.length).toBe(2);
    const tiles = near.map((t) => stream.generate(t));
    const { positions, indices } = rebasePlanetVolume(tiles, anchor);
    expect(positions[1]).toBeCloseTo(0.1875, 3);
    expect(indices[tiles[0].indices.length]).toBe(tiles[0].vertices.length / 9 + tiles[1].indices[0]);
    const edit = { mode: 'cut', fromM: anchor, toM: anchor, radiusM: 6 } as const;
    const cut = stream.generate(near[0], [edit]);
    expect(rebasePlanetVolume([cut], anchor).positions.some((x, i) => i % 3 === 1 && x < -5)).toBe(true);
    expect(stream.generate(near[0])).toEqual(tiles[0]);
  });

  it('rejects bad settings, invalid views and open shells without poisoning scratch', () => {
    expect(() => createPlanetVolumeStream({ ...settings, layerM: 0 }, flat)).toThrowError(RangeError);
    const stream = createPlanetVolumeStream(settings, flat);
    expect(() => stream.select(anchor, NaN)).toThrowError(RangeError);
    const leaf = stream.select(anchor, 0.00136).find((t) => t.level > 15)!;
    const before = stream.generate(leaf);
    expect(() => stream.generate(leaf, [{ mode: 'cut', fromM: anchor, toM: anchor, radiusM: 10000 }])).toThrowError(RangeError);
    expect(stream.generate(leaf)).toEqual(before);
    const invalid = createPlanetVolumeStream(settings, () => ({ base: 0, value: (h) => h - 15 }));
    expect(() => invalid.generate(invalid.select([0, 0, 3 * settings.radiusM], 0.01)[0])).toThrowError(/Base surface/);
  });
});
