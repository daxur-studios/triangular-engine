import { SEA_STATES, Swell } from './swell';
import { WaterChart, waterCrossing, waterFrame, type Vec3, type WaterShape } from './water-shape';

const EARTH: WaterShape = { kind: 'sphere', radiusM: 6_371_000 };
const HABITAT: WaterShape = { kind: 'cylinder', radiusM: 1200 };
const PLANE: WaterShape = { kind: 'plane' };

/** Repeatable numbers from 0 to 1. */
function sequence(): () => number {
  let i = 0;
  return () => (++i * 0.618033988749895) % 1;
}

function onSphere(radiusM: number, next: () => number): Vec3 {
  const z = 2 * next() - 1;
  const a = 2 * Math.PI * next();
  const r = Math.sqrt(1 - z * z);
  return [radiusM * r * Math.cos(a), radiusM * r * Math.sin(a), radiusM * z];
}

describe('Swell', () => {
  it('has the wave height it is asked for', () => {
    const swell = new Swell(PLANE);
    for (const wanted of Object.values(SEA_STATES)) {
      const heights = Array.from({ length: 20_000 }, (_, i) =>
        swell.heightAt([(i * 7919.13) % 100_003, 0, (i * 104_729.7) % 99_991], 0, wanted),
      );
      const mean = heights.reduce((a, b) => a + b) / heights.length;
      const spread = Math.sqrt(heights.reduce((a, b) => a + (b - mean) ** 2, 0) / heights.length);
      expect(4 * spread / wanted).toBeCloseTo(1, 1);
      expect(Math.abs(mean) / wanted).toBeLessThan(0.02);
    }
  });

  it('is flat when there are no waves and refuses nonsense', () => {
    expect(new Swell(PLANE).heightAt([5, 0, 9], 12, 0)).toBe(0);
    expect(() => Swell.amplitudes(-1)).toThrowError(RangeError);
    expect(() => Swell.amplitudes(NaN)).toThrowError(RangeError);
  });

  it('meets itself around a habitat', () => {
    const swell = new Swell(HABITAT);
    const at = (angle: number): Vec3 => [1200 * Math.cos(angle), 1200 * Math.sin(angle), 37];
    // atan2 jumps by a whole turn at 180 degrees.
    expect(swell.heightAt(at(Math.PI - 1e-9), 8, 5)).toBeCloseTo(swell.heightAt(at(-Math.PI + 1e-9), 8, 5), 4);
  });

  it('is continuous everywhere on a planet and never dies out', () => {
    const swell = new Swell(EARTH);
    const next = sequence();
    const quiet: number[] = [];
    for (let place = 0; place < 300; place++) {
      const p = onSphere(EARTH.kind === 'sphere' ? EARTH.radiusM : 0, next);
      const here = swell.heightAt(p, 100, 1.6);
      // A centimetre away the water is at nearly the same height, poles included.
      expect(Math.abs(swell.heightAt([p[0] + 0.01, p[1], p[2]], 100, 1.6) - here)).toBeLessThan(0.02);
      let sum = 0;
      for (let i = 0; i < 40; i++) sum += swell.heightAt(p, 100 + i * 13.7, 1.6) ** 2;
      quiet.push(4 * Math.sqrt(sum / 40));
    }
    expect(Math.min(...quiet)).toBeGreaterThan(0.8);
    expect(Math.max(...quiet)).toBeLessThan(2.6);
  });

  it('ignores height above the surface', () => {
    const swell = new Swell(EARTH);
    const p = onSphere(6_371_000, sequence());
    const above = p.map((c) => c * 1.0001) as unknown as Vec3;
    expect(swell.heightAt(above, 5, 1.6)).toBeCloseTo(swell.heightAt(p, 5, 1.6), 3);
  });
});

describe('WaterChart', () => {
  it('rolls without slipping: metres on the chart are metres on the water', () => {
    for (const shape of [PLANE, EARTH, HABITAT]) {
      const chart = new WaterChart(shape);
      const at = (s: number): Vec3 => {
        if (shape.kind === 'plane') return [s, 2, 0];
        const a = s / shape.radiusM + 0.4;
        return [shape.radiusM * Math.cos(a), shape.radiusM * Math.sin(a), 0];
      };
      chart.moveTo(at(0));
      const start = [chart.u, chart.v];
      for (let s = 25; s <= 1000; s += 25) chart.moveTo(at(s));
      expect(Math.hypot(chart.u - start[0], chart.v - start[1])).toBeCloseTo(1000, 2);
    }
  });

  it('keeps an upright frame across the poles', () => {
    const chart = new WaterChart(EARTH);
    for (let i = 0; i <= 200; i++) {
      const a = (i / 100) * Math.PI;
      chart.moveTo([6_371_002 * Math.sin(a), 0, 6_371_002 * Math.cos(a)]);
      const { x, up, z } = chart;
      expect(Math.hypot(...x)).toBeCloseTo(1, 9);
      expect(x[0] * up[0] + x[1] * up[1] + x[2] * up[2]).toBeCloseTo(0, 9);
      expect(z[0] * up[0] + z[1] * up[1] + z[2] * up[2]).toBeCloseTo(0, 9);
      expect(chart.altitude).toBeCloseTo(2, 5);
    }
  });

  it('does not jump when a lap of the habitat is complete', () => {
    const chart = new WaterChart(HABITAT);
    let last = NaN;
    for (let i = 0; i <= 720; i++) {
      const a = (i / 360) * Math.PI;
      chart.moveTo([1190 * Math.cos(a), 1190 * Math.sin(a), 0]);
      if (i > 0) expect(Math.abs(chart.u - last)).toBeLessThan(11);
      last = chart.u;
    }
  });
});

describe('waterFrame and waterCrossing', () => {
  it('put air on the right side', () => {
    expect(waterFrame(PLANE, [0, 3, 0]).altitude).toBe(3);
    expect(waterFrame(EARTH, [0, 0, 6_371_003]).altitude).toBeCloseTo(3, 6);
    const inside = waterFrame(HABITAT, [0, -1197, 50]);
    expect(inside.altitude).toBeCloseTo(3, 9);
    expect(inside.up[1]).toBe(1);
  });

  it('finds the horizon of an Earth-sized planet', () => {
    // Seen from 2 m, the horizon is 5.05 km away and 0.045 degrees below level.
    const dip = Math.acos(6_371_000 / 6_371_002);
    const looking = (angle: number): Vec3 => [Math.cos(angle), Math.sin(angle), 0];
    expect(waterCrossing(EARTH, 2, 0.3, looking(-dip * 0.99)).hit).toBe(Infinity);
    const hit = waterCrossing(EARTH, 2, 0.3, looking(-dip * 1.01)).hit;
    expect(hit).toBeGreaterThan(4000);
    expect(hit).toBeLessThan(5050);
  });

  it('stays exact a centimetre above the water', () => {
    expect(waterCrossing(EARTH, 0.01, 0.001, [0, -1, 0]).hit).toBeCloseTo(0.01, 9);
    expect(waterCrossing(PLANE, 0.01, 0.001, [0, -1, 0]).hit).toBeCloseTo(0.01, 9);
    expect(waterCrossing(HABITAT, 0.01, 0.001, [0, -1, 0]).hit).toBeCloseTo(0.01, 9);
  });

  it('sees the far wall of a habitat overhead', () => {
    expect(waterCrossing(HABITAT, 10, 0.3, [0, 1, 0]).hit).toBeCloseTo(2390, 6);
  });

  it('knows which side of the surface the view starts on', () => {
    for (const shape of [PLANE, EARTH, HABITAT]) {
      expect(waterCrossing(shape, 1, 0.3, [1, 0, 0]).wet).toBe(false);
      expect(waterCrossing(shape, -1, 0.3, [1, 0, 0]).wet).toBe(true);
      expect(waterCrossing(shape, 0.1, 0.3, [0, -1, 0]).wet).toBe(true);
    }
  });
});
