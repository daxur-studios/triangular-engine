import { HabitatAirVolume } from './habitat-air-volume';
import { worldSunTable } from './world-sun-table';
import { Vector3 } from 'three';
import { WorldAtmosphere } from './world-atmosphere';

describe('WorldAtmosphere geographic sun', () => {
  const p = new Vector3(0, 0, 1);
  it('uses the original sphere regardless of map centre, with opposite polar seasons', () => {
    const air = new WorldAtmosphere({ kind: 'sphere', declinationDeg: 20 });
    for (const hour of [0, 6, 12, 18, 24]) {
      air.setTime(hour);
      expect(air.elevationAt(p)).toBeCloseTo(-Math.cos((hour * Math.PI) / 12) * Math.cos(Math.PI / 9), 10);
      expect(air.elevationAt(new Vector3(0, 1, 0))).toBeCloseTo(Math.sin(Math.PI / 9), 10);
      expect(air.elevationAt(new Vector3(0, -1, 0))).toBeLessThan(0);
    }
    air.setTime(12, false);
    expect(air.elevationAt(p)).toEqual(air.elevationAt(p.clone().negate()));
  });

  it('joins the cut and keeps dusk curved at different cylinder stations', () => {
    const radius = 3200;
    const air = new WorldAtmosphere({ kind: 'cylinder', radiusM: radius });
    for (const hour of [0, 6, 9, 12, 18, 24]) {
      air.setTime(hour);
      for (const x of [-5700, 0, 4000]) {
        const a = new Vector3(x, 0, -Math.PI * radius),
          b = new Vector3(x, 100, Math.PI * radius);
        expect(air.elevationAt(a)).toBeCloseTo(air.elevationAt(b), 10);
        expect(air.sunAt(a).distanceTo(air.sunAt(b))).toBeLessThan(1e-10);
        expect(air.sunAt(a).y).toBeCloseTo(air.elevationAt(a), 10);
      }
    }
    air.setTime(18);
    expect(air.elevationAt(new Vector3(radius, 0, 0))).toBeLessThan(-0.2);
    expect(air.elevationAt(new Vector3(-radius, 0, 0))).toBeGreaterThan(0.2);
  });

  it('repeats across a plane without a polar singularity or a required bend', () => {
    const air = new WorldAtmosphere({ kind: 'plane', periodM: 40000, bow: 0 });
    air.setTime(-6);
    for (const z of [-2e6, 0, 5e5]) {
      expect(air.elevationAt(new Vector3(0, 0, z))).toBeCloseTo(0, 8);
      expect(air.elevationAt(new Vector3(-10000, 0, z))).toBeCloseTo(1, 8);
      expect(air.elevationAt(new Vector3(30000, 0, z))).toBeCloseTo(1, 8);
    }
    expect(() => new WorldAtmosphere({ kind: 'plane', periodM: 0 })).toThrow();
    expect(() => new WorldAtmosphere({ kind: 'cylinder', radiusM: -1 })).toThrow();
    expect(() => air.setTime(NaN)).toThrow();
  });
});

describe('Atmosphere columns', () => {
  it('keeps the same cached solar column during unroll and relights the high sky first', () => {
    const table = worldSunTable();
    const { width, height, data } = table.image;
    if (!data) throw Error('Missing solar samples');
    const at = (x: number, y: number) => Array.from(data.slice(4 * (y * width + x), 4 * (y * width + x + 1)));
    // Column 21 looks about three degrees below the horizontal.
    expect(at(21, 0).slice(0, 3)).toEqual([0, 0, 0]);
    expect(at(21, 0)[3]).toBeGreaterThan(0);
    expect(at(21, 0)[3]).toBeLessThan(at(26, 0)[3]);
    expect(at(0, 0)[3]).toBe(0);
    expect(at(21, height - 1)[3]).toBe(255);
    expect(at(21, height - 1)[0]).toBeGreaterThan(100);
    const grazing = at(34, 0);
    expect(grazing[0]).toBeGreaterThan(grazing[2]);
    expect(at(width - 1, 0)[2]).toBeGreaterThan(grazing[2]);
    expect(worldSunTable()).toBe(table);
  });

  it('contains the bore and excludes the shell, axial ends, unrolled cut and space above the map', () => {
    const air = new HabitatAirVolume(100, 500);
    expect(air.contains({ x: 0, y: 100, z: 0 })).toBeTrue();
    expect(air.contains({ x: 501, y: 100, z: 0 })).toBeFalse();
    expect(air.contains({ x: 0, y: 100, z: 101 })).toBeFalse();
    for (const f of [0.001, 0.25, 0.5, 0.85, 0.999999, 1]) {
      air.setUnroll(f);
      const k = (1 - f) / 100;
      for (const side of [-1, 1]) {
        const point = (s: number, h: number) => ({
          x: 480,
          y: k === 0 ? h : (2 * Math.sin((k * s) / 2) ** 2) / k + h * Math.cos(k * s),
          z: side * (k === 0 ? s : (1 / k - h) * Math.sin(k * s)),
        });
        expect(air.contains(point(100 * Math.PI - 1, 50))).toBeTrue();
        expect(air.contains(point(100 * Math.PI + 0.1, 50))).toBeFalse();
        expect(air.contains(point(80, 100.01))).toBeFalse();
        expect(air.contains(point(20, -0.01))).toBeFalse();
      }
    }
    expect(() => air.setUnroll(-1)).toThrow();
    expect(() => new HabitatAirVolume(1, 10, 1.5)).toThrow();
  });
});
