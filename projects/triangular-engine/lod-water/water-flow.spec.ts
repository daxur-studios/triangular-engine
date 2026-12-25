import { Matrix4 } from 'three';
import { LodWater } from './lod-water';
import { WaterFlow, type FlowFields } from './water-flow';
import type { Vec3, WaterShape } from './water-shape';

const N = 32;
const HABITAT: WaterShape = { kind: 'cylinder', radiusM: 400, lengthM: 900 };

function frameFor(shape: WaterShape): Matrix4 {
  if (shape.kind === 'plane') return new Matrix4().makeTranslation(500, 0, -200);
  // Lowest point of the wall, or the top of the globe.
  return shape.kind === 'cylinder'
    ? new Matrix4().makeTranslation(0, -shape.radiusM, 120)
    : new Matrix4().makeTranslation(0, shape.radiusM, 0);
}

function fields(at: (x: number, z: number) => { bed: number; depth: number; vx?: number; vz?: number }): FlowFields {
  const make = (pick: (cell: ReturnType<typeof at>) => number) =>
    Float32Array.from({ length: N * N }, (_, c) => pick(at(c % N, Math.floor(c / N))));
  return {
    bed: make((c) => c.bed),
    depth: make((c) => c.depth),
    velocityX: make((c) => c.vx ?? 0),
    velocityZ: make((c) => c.vz ?? 0),
  };
}

const SEA = fields(() => ({ bed: -20, depth: 20 }));

describe('WaterFlow', () => {
  for (const shape of [{ kind: 'plane' }, { kind: 'sphere', radiusM: 6_371_000 }, HABITAT] as const) {
    it(`finds a place again after putting it on a ${shape.kind}`, () => {
      const flow = new WaterFlow(shape, { cellsX: N, cellsZ: N, cellM: 2, frame: frameFor(shape) });
      flow.set(fields((x, z) => ({ bed: 0, depth: 1 + 0.1 * x + 0.02 * z })), 0);
      for (const [x, z] of [[0, 0], [21.3, -12.7], [-30, 30]]) {
        const found = flow.read(flow.toBody(x, z, 3));
        const [i, j] = [x / 2 + (N - 1) / 2, z / 2 + (N - 1) / 2];
        expect(found?.height).toBeCloseTo(1 + 0.1 * i + 0.02 * j, 4);
      }
      expect(flow.read(flow.toBody(40, 0, 0))).toBeUndefined();
      flow.dispose();
    });
  }

  it('leaves the far side of a habitat to the open sea', () => {
    const flow = new WaterFlow(HABITAT, { cellsX: N, cellsZ: N, frame: frameFor(HABITAT) });
    flow.set(SEA, 0);
    expect(flow.read([0, -400, 120])).toBeDefined();
    expect(flow.read([0, 400, 120])).toBeUndefined();
    flow.dispose();
  });

  it('gives the sea its own waves back where the water is deep and at its border', () => {
    const water = new LodWater({ kind: 'plane' });
    water.waveHeightM = 2;
    water.time = 12;
    const at: Vec3[] = [[500, 0, -200], [510.5, 0, -207.25], [485, 0, -186]];
    const open = at.map((point) => water.heightAt(point));
    const flow = water.addFlow({ cellsX: N, cellsZ: N, frame: frameFor(water.shape) });
    flow.set(SEA, 0);
    at.forEach((point, i) => expect(water.heightAt(point)).toBeCloseTo(open[i], 5));
    expect(water.sample(at[0]).depth).toBeCloseTo(20, 5);
    expect(water.sample([0, 0, 0]).depth).toBe(Infinity);
    water.dispose();
  });

  it('keeps the waves out of a river that stands above the sea, and reports its current', () => {
    const water = new LodWater({ kind: 'plane' });
    water.waveHeightM = 5;
    const flow = water.addFlow({ cellsX: N, cellsZ: N, frame: frameFor(water.shape) });
    flow.set(fields(() => ({ bed: 6, depth: 1.5, vx: 2, vz: -1 })), 1 / 30);
    const found = water.sample([500, 0, -200]);
    expect(found.height).toBeCloseTo(7.5, 5);
    expect(found.velocity[0]).toBeCloseTo(2, 5);
    expect(found.velocity[2]).toBeCloseTo(-1, 5);
    water.dispose();
  });

  it('puts the surface under the ground where it is dry', () => {
    const flow = new WaterFlow({ kind: 'plane' }, { cellsX: N, cellsZ: N, frame: new Matrix4() });
    flow.set(fields((x) => ({ bed: x < 10 ? 0 : 3, depth: x < 10 ? 1 : 0 })), 0);
    expect(flow.read([5, 0, 0])!.height).toBeLessThan(3);
    flow.dispose();
  });

  it('carries foam downstream at the speed of the water', () => {
    const flow = new WaterFlow({ kind: 'plane' }, { cellsX: N, cellsZ: N, frame: new Matrix4() });
    const river = fields(() => ({ bed: 2, depth: 4, vx: 2 }));
    flow.set(river, 0);
    flow.addFoam([-10.5, 0, 0.5], 1.5);
    for (let tick = 0; tick < 150; tick++) flow.set(river, 1 / 30);
    let sum = 0;
    let middle = 0;
    flow.foam.forEach((amount, c) => {
      sum += amount;
      middle += amount * ((c % N) + 0.5 - N / 2);
    });
    // Five seconds at 2 m/s.
    expect(middle / sum).toBeCloseTo(-0.5, 0);
    flow.dispose();
  });

  it('steps between two states without a jump', () => {
    const flow = new WaterFlow({ kind: 'plane' }, { cellsX: N, cellsZ: N, frame: new Matrix4() });
    flow.set(fields(() => ({ bed: 0, depth: 1 })), 1 / 30);
    flow.set(fields(() => ({ bed: 0, depth: 2 })), 1 / 30);
    flow.blend = 0;
    expect(flow.read([0, 0, 0])!.height).toBeCloseTo(1, 5);
    flow.blend = 0.5;
    expect(flow.read([0, 0, 0])!.height).toBeCloseTo(1.5, 5);
    flow.dispose();
  });

  it('refuses fields of the wrong size and a fifth flow', () => {
    const water = new LodWater({ kind: 'plane' });
    const options = { cellsX: N, cellsZ: N, frame: new Matrix4() };
    const flow = water.addFlow(options);
    expect(() => flow.set({ ...SEA, depth: [1] }, 0)).toThrowError(RangeError);
    for (let i = 0; i < 3; i++) water.addFlow(options);
    expect(() => water.addFlow(options)).toThrowError(RangeError);
    water.removeFlow(flow);
    expect(() => water.addFlow(options)).not.toThrow();
    water.dispose();
  });
});
