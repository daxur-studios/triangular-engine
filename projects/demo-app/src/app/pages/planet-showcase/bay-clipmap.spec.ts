import {
  neighbourCell,
  type SelectorView,
} from 'triangular-engine/lod-surface/core';
import { BayClipmap } from './bay-clipmap';

describe('Bay clipmap', () => {
  const domain = {
    kind: 'sphere',
    sizeM: 600000,
    warp: 'equal-angle',
  } as const;
  function create(sizeM: number = domain.sizeM) {
    return new BayClipmap(
      {
        domain: { ...domain, sizeM },
        patchCells: 16,
        mode: 'distance',
        fixedLevel: 5,
        cellPixels: 4,
        leafCap: 4096,
        heightBoundM: 12000,
        cull: true,
      },
      2,
    );
  }
  const view = (x: number, y: number, h: number): SelectorView => ({
    camera: [x, y, Math.sqrt((domain.sizeM + h) ** 2 - x * x - y * y)],
    pixelAngle: 0.000825,
    frustum: new Float64Array(12),
  });

  it('covers the sphere exactly once with balanced edges after moving and zooming', () => {
    const s = create();
    for (const v of [
      view(0, 0, 1000),
      view(146000, -178000, 10),
      view(-54000, 21000, 38000),
      view(0, 0, 190000),
    ]) {
      check(s, v);
    }
  });

  function check(s: BayClipmap, v: SelectorView) {
    s.select(v);
    expect(s.stats.leaves <= 4096).toBeTrue();
    const tiles = new Set<string>();
    let area = 0;
    const key = (face: number, l: number, i: number, j: number) =>
      [face, l, i, j].join('/');
    for (let k = 0; k < s.stats.drawn; k++) {
      const t = s.leaves[k];
      tiles.add(key(s.root[t], s.level[t], s.i[t], s.j[t]));
      area += 4 ** -s.level[t];
    }
    expect(tiles.size).toBe(s.stats.leaves);
    expect(area).toBe(6);
    const other = { root: 0, i: 0, j: 0 };
    let errors = 0;
    for (let k = 0; k < s.stats.drawn; k++) {
      const t = s.leaves[k],
        l = s.level[t],
        i = s.i[t],
        j = s.j[t],
        face = s.root[t];
      for (let a = 1; a <= l; a++) {
        if (tiles.has(key(face, l - a, i >> a, j >> a))) errors++;
      }
      for (let e = 0; e < 4; e++) {
        neighbourCell(domain, face, l, i, j, e, other);
        const coarse = tiles.has(
          key(other.root, l - 1, other.i >> 1, other.j >> 1),
        );
        if (coarse !== !!(s.masks[k] & (1 << e))) errors++;
        if (
          !coarse &&
          !tiles.has(key(other.root, l, other.i, other.j)) &&
          !tiles.has(
            key(
              other.root,
              l + 1,
              2 * other.i + +(e === 3),
              2 * other.j + +(e === 0),
            ),
          )
        )
          errors++;
      }
    }
    expect(errors).toBe(0);
  }

  it('stitches every cube edge and corner on a small and Earth-sized sphere', () => {
    for (const size of [600000, 6371000]) {
      const s = create(size);
      for (const x of [-1, 1])
        for (const y of [-1, 1])
          for (const z of [-1, 1]) {
            for (const [a, b, c] of [
              [1, 1, 1],
              [1, 0.999999, 0.999994],
              [0.998, 1, 0.999],
              [0.999, 0.994, 1],
              [0, 1, 1],
              [1, 0, 1],
              [1, 1, 0],
            ]) {
              const scale = (size + 3) / Math.hypot(a, b, c);
              check(s, {
                ...view(0, 0, 3),
                camera: [x * a * scale, y * b * scale, z * c * scale],
              });
              expect(s.stats.deepestLevel).toBe(20);
            }
          }
    }
  });

  it('keeps overlapping bounds and computes only newly exposed strips', () => {
    const s = create();
    s.select(view(0, 0, 1300));
    s.select(view(0, 0, 1300));
    expect(s.stats.geometryMeasured).toBe(0);
    s.select(view(500, 0, 1300));
    expect(s.stats.geometryMeasured).toBeGreaterThan(0);
    expect(s.stats.geometryMeasured < s.stats.leaves / 4).toBeTrue();
  });
  it('refines beneath a stationary camera when a pad rises', () => {
    const s = create();
    let ground = 100;
    s.groundHeight = () => ground;
    s.select(view(0, 0, 151));
    const level = s.stats.deepestLevel;
    ground += 24;
    s.select(view(0, 0, 151));
    expect(s.stats.deepestLevel).toBeGreaterThan(level);
  });

  it('resolves ground-level geometry above raised land and preserves a still view', () => {
    const s = create();
    s.groundHeight = () => 2000;
    s.select(view(0, 0, 2003));
    expect(s.stats.deepestLevel).toBe(20);
    expect(s.stats.capHit).toBeFalse();
    const version = s.version;
    s.select(view(0, 0, 2003));
    expect(s.version).toBe(version);
    expect(s.stats.geometryMeasured).toBe(0);
  });
});
