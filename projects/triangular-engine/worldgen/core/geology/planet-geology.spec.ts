import { buildCellPlanetWorld } from '../cell-planet-world';
import { buildPlanetGraphCore } from '../planet-graph';
import { findCellAt } from '../sample-elevation';
import { cross, dot, IVec3, normalize } from '../vec3';
import { cellsOfFeature } from './geology-cells';
import { SphereBins } from './geology-events';
import { geologyKey, IGeologyConfig, MOON_GEOLOGY, resolveGeologyConfig } from './geology-profile';
import { buildPlanetGeology, GEOLOGY_UNITS, IGeologyFeature, IPlanetGeology } from './planet-geology';

const RADIUS_M = 200_000;
const MOON: IGeologyConfig = { version: 1, body: 'moon', seed: 42, radiusM: RADIUS_M };

function spread(count: number): IVec3[] {
  return Array.from({ length: count }, (_, i) => {
    const y = 1 - (2 * (i + 0.5)) / count, a = i * 2.399963, r = Math.sqrt(1 - y * y);
    return { x: r * Math.cos(a), y, z: r * Math.sin(a) };
  });
}
/** The direction `metres` from a feature's centre at a bearing. */
function beside({ center: c }: IGeologyFeature, metres: number, bearing: number): IVec3 {
  const e = normalize({ x: c.z, y: 0, z: -c.x }), n = cross(c, e);
  const k = Math.cos(metres / RADIUS_M), s = Math.sin(metres / RADIUS_M) * Math.cos(bearing), t = Math.sin(metres / RADIUS_M) * Math.sin(bearing);
  return normalize({ x: c.x * k + e.x * s + n.x * t, y: c.y * k + e.y * s + n.y * t, z: c.z * k + e.z * s + n.z * t });
}

describe('buildPlanetGeology', () => {
  let moon: IPlanetGeology;
  beforeAll(() => { moon = buildPlanetGeology(MOON); });

  it('repeats exactly for a seed whatever the query order, and changes with the seed', () => {
    const points = spread(1500), again = buildPlanetGeology(MOON), other = buildPlanetGeology({ ...MOON, seed: 43 });
    const forward = points.map((p) => moon.elevationM(p));
    const backward = [...points].reverse().map((p) => again.sample(p).elevationM).reverse();
    expect(backward).toEqual(forward);
    expect(points.filter((p, i) => Math.abs(other.elevationM(p) - forward[i]!) > 1).length).toBeGreaterThan(1300);
  });

  it('has no steps at spatial index borders, the poles, the date line or path joints', () => {
    // Crater walls stay below 70 degrees, so 5 cm sideways cannot change the height by 20 cm.
    const at = [
      ...spread(20000), ...moon.features.flatMap((f) => f.path ?? []),
      ...spread(400).map((p) => normalize({ x: -1, y: p.y * 3, z: 1e-7 })),
      ...spread(200).map((p) => normalize({ x: p.x * 1e-3, y: Math.sign(p.y), z: p.z * 1e-3 })),
    ];
    const bins = new SphereBins(Math.PI / 180);
    let worst = 0;
    for (const p of at) {
      const q = normalize({ x: p.x + 2.5e-7 * p.z, y: p.y + 1e-10, z: p.z - 2.5e-7 * p.x });
      worst = Math.max(worst, Math.abs(moon.elevationM(p) - moon.elevationM(q)));
    }
    expect(worst).toBeLessThan(0.2);
    // Walk across index borders on purpose: bisect between two bins, then compare both sides.
    let step = 0, crossings = 0;
    const points = spread(1200);
    for (let i = 1; i < points.length; i++) {
      let a = beside({ center: points[i]! } as IGeologyFeature, 0, 0), b = beside({ center: points[i]! } as IGeologyFeature, 4000, i);
      if (bins.indexOf(a.x, a.y, a.z) === bins.indexOf(b.x, b.y, b.z)) continue;
      const home = bins.indexOf(a.x, a.y, a.z);
      for (let k = 0; k < 24; k++) {
        const m = normalize({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
        if (bins.indexOf(m.x, m.y, m.z) === home) a = m; else b = m;
      }
      crossings++;
      step = Math.max(step, Math.abs(moon.elevationM(a) - moon.elevationM(b)));
    }
    expect(crossings).toBeGreaterThan(500);
    expect(step).toBeLessThan(0.01);
  });

  it('digs fresh craters with raised rims, low floors and central peaks', () => {
    const fresh = moon.features.filter((f) => f.kind === 'crater' && f.time > 0.9 && f.radiusM > 2000 && f.radiusM < 8000);
    expect(fresh.length).toBeGreaterThan(10);
    const ring = (f: IGeologyFeature, r: number): number =>
      Array.from({ length: 24 }, (_, i) => moon.elevationM(beside(f, f.radiusM * r, i * 0.2618), 50)).reduce((a, b) => a + b) / 24;
    const good = fresh.filter((f) => ring(f, 1) > ring(f, 2.3) && ring(f, 0.35) < ring(f, 2.3) && moon.elevationM(f.center, 50) > ring(f, 0.35));
    // A few sit on steep older ground or lost their shape to a later neighbour.
    expect(good.length / fresh.length).toBeGreaterThan(0.75);
  });

  it('resembles the Moon in lava cover, near side bias and variety for several seeds', () => {
    for (const seed of [1, 42, 77]) {
      const g = seed === 42 ? moon : buildPlanetGeology({ ...MOON, seed });
      const points = spread(12000), found = points.map((p) => GEOLOGY_UNITS[g.sample(p, 200).unit]!);
      const lava = points.filter((_, i) => found[i] === 'mare' || found[i] === 'ridge' || found[i] === 'dome');
      expect(lava.length / points.length).withContext(`lava cover, seed ${seed}`).toBeGreaterThan(0.08);
      expect(lava.length / points.length).withContext(`lava cover, seed ${seed}`).toBeLessThan(0.26);
      expect(lava.filter((p) => p.x > 0).length / lava.length).withContext(`near side, seed ${seed}`).toBeGreaterThan(0.7);
      expect(new Set(found).size).toBeGreaterThanOrEqual(8);
      const floorM = (MOON_GEOLOGY.floorKm / MOON_GEOLOGY.referenceRadiusKm) * RADIUS_M;
      expect(Math.min(...points.map((p) => g.elevationM(p)))).toBeGreaterThan(floorM);
    }
  });

  it('keeps proportions at any body size and drops only detail finer than the footprint', () => {
    const ratio = MOON_GEOLOGY.referenceRadiusKm * 1000 / RADIUS_M;
    const real = buildPlanetGeology({ ...MOON, radiusM: RADIUS_M * ratio, minFeatureM: 4 * ratio });
    let dropped = 0;
    for (const p of spread(2000)) {
      expect(real.elevationM(p) / ratio).toBeCloseTo(moon.elevationM(p), 3);
      dropped = Math.max(dropped, Math.abs(moon.elevationM(p, 20) - moon.elevationM(p)));
    }
    expect(dropped).toBeGreaterThan(0);
    expect(dropped).toBeLessThan(20);
  });

  it('rejects bad settings and gives equal settings one key', () => {
    for (const bad of [{ version: 2 }, { body: 'toString' }, { seed: -1 }, { radiusM: NaN }, { minFeatureM: 0 }, { nearSide: { x: 0, y: 0, z: 0 } }]) {
      expect(() => resolveGeologyConfig({ ...MOON, ...bad } as IGeologyConfig)).toThrowError();
    }
    expect(geologyKey(MOON)).toBe(geologyKey({ ...MOON, reliefScale: 1, nearSide: { x: 5, y: 0, z: 0 } }));
    expect(geologyKey(MOON)).not.toBe(geologyKey({ ...MOON, seed: 1 }));
    expect(geologyKey(undefined)).toBe('');
  });
});

describe('geology on a cell planet', () => {
  const geology = { version: 1 as const, body: 'moon' as const, radiusM: RADIUS_M, heightScaleM: 4000 };

  it('spans many cells and stays continuous across their edges', () => {
    const graph = buildPlanetGraphCore({ cellCount: 1500, seed: 42, relaxationIterations: 2, jitter: 0.15 }), moon = buildPlanetGeology(MOON);
    const basin = moon.features.filter((f) => f.kind === 'basin').sort((a, b) => b.radiusM - a.radiusM)[1]!;
    const rille = moon.features.filter((f) => f.kind === 'rille').sort((a, b) => b.radiusM - a.radiusM)[0]!;
    const covered = cellsOfFeature(graph, moon, basin), crossed = cellsOfFeature(graph, moon, rille);
    expect(covered.length).toBeGreaterThan(30);
    expect(crossed.length).toBeGreaterThan(1);
    for (const p of rille.path!) expect(crossed).toContain(findCellAt(graph, p).id);
    // Compare with a direct check of every cell centre.
    const inside = graph.cells.filter((c) => dot(c.center, basin.center) > Math.cos(basin.radiusM / RADIUS_M));
    expect(inside.every((c) => covered.includes(c.id))).toBeTrue();
    for (const id of covered) {
      const { corners, center: c } = graph.cells[id]!, a = corners[0]!, b = corners[1]!;
      const side = (s: number): number => moon.elevationM({ x: a.x + b.x + c.x * s, y: a.y + b.y + c.y * s, z: a.z + b.z + c.z * s });
      expect(Math.abs(side(1e-7) - side(-1e-7))).toBeLessThan(0.1);
    }
  });

  it('gives the same ground through any map graph, in the metres the consumer asked for', () => {
    const params = { seed: 42, worldProfileKind: 'moon' as const, geology };
    const coarse = buildCellPlanetWorld({ ...params, cellCount: 300 }), fine = buildCellPlanetWorld({ ...params, cellCount: 900 });
    for (const p of spread(300)) {
      expect(coarse.relativeElevation(p)).toBe(fine.relativeElevation(p));
      expect(coarse.relativeElevation(p)).toBeGreaterThan(0);
      expect(coarse.sampler.sample(p).elevation * 4000).toBeCloseTo(coarse.geology!.elevationM(p), 6);
    }
    expect(fine.tectonics.isLand.every(Boolean)).toBeTrue();
    expect(fine.ecology.ridgePaths.length + fine.ecology.riverPaths.length).toBe(0);
    expect(fine.ecology.biome).toContain('lunar_maria');
    expect(fine.ecology.biome).toContain('lunar_highlands');
  });

  it('leaves worlds without geology alone and refuses contradictory settings', () => {
    const plain = buildCellPlanetWorld({ cellCount: 200, seed: 5, worldProfileKind: 'moon' });
    expect(plain.geology).toBeUndefined();
    expect(plain.impactCraters!.craters.length).toBe(67);
    expect(() => buildCellPlanetWorld({ cellCount: 200, seed: 5, worldProfileKind: 'terran', geology })).toThrowError();
    expect(() => buildCellPlanetWorld({ cellCount: 200, seed: 5, worldProfileKind: 'moon', geology: { ...geology, heightScaleM: 0 } })).toThrowError();
  });
});
