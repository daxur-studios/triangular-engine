import { PerspectiveCamera, Vector3 } from 'three';
import type { BakedHeights, Vec3 } from 'triangular-engine/lod-surface/core';
import { coverage, lane, valleySite, village } from './valley-layout';
import { Valley } from './valley';
import { ValleyFloor } from './valley-floor';

describe('First valley', () => {
  const sun: Vec3 = [-0.6,-0.48,0.64];
  it('selects repeatable dry ground and refuses flooded sites', () => {
    const side = 33;
    const texels = new Float32Array(6*side*side).fill(150);
    const rivers = new Uint8Array(texels.length);
    const world = { side,texels,layout: { sizeM: 600000, kind: 'sphere', warp: 'equal-angle', k: 5 } } as BakedHeights;
    const site = valleySite(world,rivers,sun);
    expect(site).toBeDefined();
    expect(valleySite(world,rivers,sun)).toEqual(site);
    rivers.fill(255);
    expect(valleySite(world,rivers,sun)).toBeUndefined();
    rivers.fill(0);
    texels.fill(-1);
    expect(valleySite(world,rivers,sun)).toBeUndefined();
  });

  it('keeps a clear street, unique identities and a bounded footprint', () => {
    const features = village(3);
    expect(features).toEqual(village(3));
    expect(new Set(features.map(f => f.id)).size).toBe(features.length);
    expect(features.filter(f => f.kind === 'hall').length).toBe(1);
    expect(features.filter(f => f.kind === 'house').length).toBeGreaterThan(8);
    expect(features.some(f => f.kind === 'pine')).toBeTrue();
    for (const f of features) {
      expect(Math.hypot(f.x,f.z)+Math.hypot(f.width,f.depth)/2).toBeLessThan(118);
      if (f.kind !== 'rock') expect(Math.abs(f.x-lane(f.z))-f.width/2).toBeGreaterThan(2.8);
    }
  });

  it('retires the pebbles first and follows drawing resolution in both directions', () => {
    expect(coverage(0.22,80,1000)).toBe(0);
    expect(coverage(2,80,1000)).toBe(1);
    expect(coverage(8,1200,1000)).toBeGreaterThan(0);
    expect(coverage(8,1200,1000)).toBeLessThan(1);
    expect(coverage(8,1200,1000)).toEqual(coverage(8,2400,2000));
    expect(coverage(21,1200,1000)).toBe(1);
    expect(coverage(21,6000,1000)).toBe(0);
  });

  it('shares anchors, hands over coverage and releases the batches', () => {
    const floor = new ValleyFloor();
    const site = new Valley({ direction: [0,0,1], heightM: 150, radiusM:118, shoulderM:100 },3,sun,floor);
    try {
      const camera = new PerspectiveCamera(53.13,1,1,100000);
      camera.position.copy(site.position).add(new Vector3(0,0,1200));
      site.update(camera,1000,'Auto');
      const amount = site.bands[3].opacity.value;
      expect(amount).toBeGreaterThan(0);
      expect(amount+floor.marks[3].strength.value).toBeCloseTo(1);
      expect(floor.east.value.distanceTo(new Vector3(1,0,0).applyQuaternion(site.quaternion))).toBeLessThan(1e-6);
      const active = site.instances;
      site.update(camera,1000,'Paint');
      expect(site.instances).toBe(0);
      expect(floor.marks[3].strength.value).toBe(1);
      site.update(camera,1000,'Meshes');
      expect(site.instances).toBeGreaterThan(active);
      expect(floor.marks[3].strength.value).toBe(0);
      site.update(camera,1000,'Terrain');
      expect(site.instances).toBe(0);
      expect(floor.base.strength.value).toBe(0);
      site.update(camera,1000,'Auto');
      expect(site.bands[3].opacity.value).toBe(amount);
    } finally {
      site.release();
      floor.dispose();
    }
  });
});
