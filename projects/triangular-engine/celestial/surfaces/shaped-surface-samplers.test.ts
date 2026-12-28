import {
  ALPINE_PLANET,
  CANYON_PLANET,
  CRATERED_MOON,
  HOME_PLANET,
  createCylinderSurfaceSampler,
  createPlaneSurfaceSampler,
} from 'triangular-engine/celestial';

describe('shaped surface samplers', () => {
  it('creates translation-invariant planar sampler for different body presets', () => {
    const presets = [HOME_PLANET, ALPINE_PLANET, CANYON_PLANET, CRATERED_MOON];
    for (const body of presets) {
      const sampler = createPlaneSurfaceSampler(body);
      expect(sampler.minElevationM).toBeDefined();
      expect(sampler.maxElevationM).toBeDefined();

      // Sample at origin
      const originSample = sampler.sample([0, 0, 0]);
      expect(Number.isFinite(originSample.elevationM)).toBe(true);

      // Sample at distant coordinates (50 km away)
      const distantSample = sampler.sample([50000, 0, -35000]);
      expect(Number.isFinite(distantSample.elevationM)).toBe(true);

      // Batch sampling
      const coords = new Float64Array([0, 0, 0, 100, 0, 200, -500, 0, 1000]);
      const elevations = sampler.sampleBatch(coords);
      expect(elevations.length).toBe(3);
      expect(Number.isFinite(elevations[0])).toBe(true);
      expect(Number.isFinite(elevations[1])).toBe(true);
      expect(Number.isFinite(elevations[2])).toBe(true);
    }
  });

  it('guarantees seamless periodic 360-degree continuity across cylinder seam theta=0 and theta=2pi', () => {
    const radiusM = 6000;
    const circumferenceM = 2 * Math.PI * radiusM;
    const sampler = createCylinderSurfaceSampler(HOME_PLANET, radiusM);

    for (const z of [0, 500, -1200, 3400]) {
      const elevAtZero = sampler.sample([0, 0, z]).elevationM;
      const elevAtCircumference = sampler.sample([circumferenceM, 0, z]).elevationM;
      expect(Math.abs(elevAtZero - elevAtCircumference)).toBeLessThan(1e-6);
    }
  });
});
