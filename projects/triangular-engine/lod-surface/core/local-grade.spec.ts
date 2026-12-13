import { createHeightSource } from './lod-height';
import { LodTerrainBody, TERRAIN_DEFAULTS } from './lod-terrain-body';
import { localGrade, type LocalGrade } from './local-grade';

const radius = 600000;
const domain = { kind: 'sphere', sizeM: radius, warp: 'equal-angle' } as const;
const grade: LocalGrade = { direction: [0, 0, 1], heightM: 123, radiusM: 48, shoulderM: 52 };

describe('Local spherical grade', () => {
  it('flattens noisy ground to one physical plane, preserves distant heights and can be removed', () => {
    const settings = { ...TERRAIN_DEFAULTS, domain, heights: createHeightSource('bumps', 'sphere'), cull: true };
    const body = new LodTerrainBody(settings);
    const outside = body.groundAt([120, 0, radius]).heightM;
    const original = body.groundAt([0, 0, radius]).heightM;
    body.configure({ ...settings, grade });
    for (let x = -44; x <= 44; x += 2) {
      const sample = body.groundAt([x, 0, radius + grade.heightM]);
      expect(sample.altitudeM).toBeCloseTo(0, 7);
      expect(sample.normal[2]).toBeCloseTo(1, 7);
    }
    expect(body.groundAt([120, 0, radius]).heightM).toBe(outside);
    body.configure(settings);
    expect(body.groundAt([0, 0, radius]).heightM).toBe(original);
    body.dispose();
  });

  it('blends through the shoulder and widens local selector ranges only', () => {
    const source = localGrade(domain, grade).apply({
      ...createHeightSource('flat', 'sphere'),
      nodeRange: (_root, _level, _i, _j, out) => { out[0] = out[1] = 0; },
    });
    const range: [number, number] = [0, 0];
    source.nodeRange!(4, 10, 512, 512, range);
    expect(range[1]).toBeGreaterThan(123);
    source.nodeRange!(4, 10, 0, 0, range);
    expect(range[1]).toBe(0);
    const shoulder = source.heightAt(75, 0, Math.sqrt(radius ** 2 - 75 ** 2));
    expect(shoulder).toBeGreaterThan(0);
    expect(123).toBeGreaterThan(shoulder);
  });
});
