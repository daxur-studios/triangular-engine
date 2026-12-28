import { Matrix4, Object3D } from 'three';
import { LodWater } from './lod-water';
import { Swell } from './swell';
import { breakerAt, SHORE_PERIOD, WaterShore, type ShorePoint } from './water-shore';
import { WaterWake } from './water-wake';
import type { WaterShape } from './water-shape';

const N = 96;
const frame = new Matrix4();
const beach = (height: (x: number, z: number) => number) =>
  Float32Array.from({ length: N * N }, (_, c) => height((c % N) - (N - 1) / 2, Math.floor(c / N) - (N - 1) / 2));
const shoreOf = (height: (x: number, z: number) => number, shape: WaterShape = { kind: 'plane' }, windRad = 0) =>
  new WaterShore(new Swell(shape, windRad), { cellsX: N, cellsZ: N, frame, bed: beach(height) });
/** Land towards +X, where waves with no wind angle go. */
const slope = (x: number) => 0.1 * (x - 20);

describe('WaterShore', () => {
  it('brings waves to the beach later, and slower in the shallows', () => {
    const shore = shoreOf(slope);
    const delays = [-40, -20, 0, 15].map((x) => shore.at(x, 0)!.delay);
    expect(delays[1]).toBeGreaterThan(delays[0] + 1);
    expect(delays[2] - delays[1]).toBeGreaterThan(delays[1] - delays[0]);
    expect(delays[3]).toBeGreaterThan(delays[2]);
    expect(shore.towards(0, 0)[0]).toBeGreaterThan(0.9);
  });

  it('turns waves that come in at an angle to face the beach', () => {
    const shore = shoreOf(slope, { kind: 'plane' }, 0.9);
    // Averaged along the coast, since real crests are never quite straight.
    const angle = (x: number) => {
      let [sumX, sumZ] = [0, 0];
      for (let z = -34; z <= 34; z += 2) {
        const [dx, dz] = shore.towards(x, z);
        sumX += dx;
        sumZ += dz;
      }
      return Math.atan2(sumZ, sumX);
    };
    // Refraction over an even slope turns them from 0.98 far out.
    expect(angle(-30)).toBeCloseTo(0.47, 1);
    expect(angle(14)).toBeCloseTo(0.21, 1);
  });

  it('reaches the water behind an island, with smaller waves', () => {
    const shore = shoreOf((x, z) => Math.max(-8, 4 - 0.6 * Math.hypot(x, z)));
    expect(shore.at(18, 0)!.delay).toBeGreaterThan(shore.at(-18, 0)!.delay);
    expect(shore.at(12, 0)!.exposure).toBeLessThan(shore.at(-12, 0)!.exposure);
  });

  it('leaves the deep sea alone and stays calm without waves', () => {
    const point: ShorePoint = { bed: -40, delay: 3, exposure: 1, climb: 0.6, weight: 1, x: 0, z: 0 };
    expect(breakerAt(point, 12, 1.6)).toEqual(jasmine.objectContaining({ open: 1, broken: 0 }));
    expect(Math.abs(breakerAt(point, 12, 1.6).level)).toBe(0);
    expect(Math.abs(breakerAt({ ...point, bed: -1 }, 12, 0).level)).toBe(0);
  });

  it('never jumps in time, for any depth and sea state', () => {
    for (const wave of [0.35, 1.6, 5]) {
      for (const bed of [-9, -3, -1, -0.2, 0.3]) {
        const point: ShorePoint = { bed, delay: 1.3, exposure: 1, climb: 0.6, weight: 1, x: 7, z: -20 };
        let last = breakerAt(point, 0, wave).level;
        for (let t = 0; t < 70 * SHORE_PERIOD; t += 0.02) {
          const { level } = breakerAt(point, t, wave);
          // The steepest front rises its whole height in half a second.
          expect(Math.abs(level - last)).withContext(`${wave} m sea over ${bed} m at ${t}`).toBeLessThan(0.16 * wave + 0.002);
          last = level;
        }
      }
    }
  });

  it('gives buoyancy the same water, with its depth', () => {
    const water = new LodWater({ kind: 'plane' });
    water.setShore({ cellsX: N, cellsZ: N, frame, bed: beach(slope) });
    water.time = 31;
    const { height, depth } = water.sample([10, 0, 0]);
    expect(depth).toBeCloseTo(height + 1, 4);
    expect(water.heightAt([4000, 0, 0])).toBe(water.swell.heightAt([4000, 0, 0], 31, water.waveHeightM));
    water.setShore(undefined);
    expect(water.sample([10, 0, 0]).depth).toBe(Infinity);
    water.dispose();
  });

  it('is the same when worked out a little at a time', () => {
    const water = new LodWater({ kind: 'plane' });
    const bed = beach((x, z) => Math.max(-8, 4 - 0.6 * Math.hypot(x, z)));
    const options = { cellsX: N, cellsZ: N, frame, bed };
    const whole = Float32Array.from(water.setShore(options)!.data);
    const work = water.prepareShore(options);
    bed.fill(0); // It works on a copy.
    let turns = 1;
    while (!work.run(0)) turns++;
    expect(turns).toBeGreaterThan(N);
    expect(work.shore!.data).toEqual(whole);
    expect(water.setShore(work.shore)).toBe(work.shore);
    expect(water.sample([10, 0, 0]).depth).toBeGreaterThan(1);
    water.dispose();
  });

  it('rejects a bed of the wrong size', () => {
    expect(() => new WaterShore(new Swell({ kind: 'plane' }), { cellsX: N, cellsZ: N, frame, bed: [1] })).toThrowError(RangeError);
  });
});

describe('dry spaces', () => {
  it('follow the object they belong to', () => {
    const water = new LodWater({ kind: 'plane' });
    const boat = new Object3D();
    boat.position.set(100, 0, 0);
    boat.rotation.y = Math.PI / 2;
    const fill = water.addDry({ kind: 'box', object: boat, size: [2, 2, 8] });
    expect(water.isDry([103, 0.5, 0.5])).toBeTrue();
    expect(water.isDry([100, 0.5, 3])).toBeFalse();
    boat.position.x = 0;
    expect(water.isDry([103, 0.5, 0.5])).toBeFalse();
    fill();
    expect(water.isDry([0, 0, 0])).toBeFalse();
    water.dispose();
  });

  it('know round shapes', () => {
    const water = new LodWater({ kind: 'plane' });
    const object = new Object3D();
    water.addDry({ kind: 'cylinder', object, size: [4, 4, 20] });
    expect(water.isDry([1.3, 1.3, 9])).toBeTrue();
    expect(water.isDry([1.6, 1.6, 9])).toBeFalse();
    water.dispose();
  });
});

describe('WaterWake', () => {
  const sail = (vx: number) => {
    const wake = new WaterWake();
    wake.follow(0, 0);
    for (let i = 0; i < 240; i++) {
      wake.push({ x: -12 + (vx * i) / 60, z: 0, vx, vz: 0, vy: 0, radius: 1, draft: 0.3, seconds: 1 / 60 });
      wake.step(1 / 60);
    }
    return wake;
  };

  it('piles water up ahead and leaves a trough behind', () => {
    const wake = sail(5);
    expect(wake.heightAt(9, 0)).toBeGreaterThan(0.05);
    expect(wake.heightAt(5, 0)).toBeLessThan(-0.05);
  });

  it('is the same on both sides, and widens behind', () => {
    const wake = sail(5);
    expect(wake.heightAt(0, 5)).toBeCloseTo(wake.heightAt(0, -5), 4);
    expect(Math.abs(wake.heightAt(7, 12))).toBeLessThan(0.002);
  });

  it('stays asleep for something at rest', () => {
    expect(sail(0).awake).toBeFalse();
  });

  it('keeps its place when the square follows the viewer, and settles', () => {
    const wake = sail(5);
    const before = wake.heightAt(9, 0);
    wake.follow(14, -9);
    expect(wake.heightAt(9, 0)).toBeCloseTo(before, 6);
    for (let i = 0; i < 1200; i++) wake.step(0.1);
    expect(wake.awake).toBeFalse();
  });
});
