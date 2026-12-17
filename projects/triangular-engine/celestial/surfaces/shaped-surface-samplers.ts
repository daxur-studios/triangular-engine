import { ICelestialBody } from '../bodies/celestial-body';
import { ISurfaceSampler } from './surface-sampler';
import { fractalNoise3d, ridgedFractalNoise3d, smoothstep } from './terrain-noise';

/**
 * Creates a true Cartesian metric 2D surface sampler for infinite flat worlds.
 *
 * Uses multi-octave fractional Brownian motion (fBm) and ridged multifractals
 * without any spherical pole distortion, radial bowl artifacts, or origin singularities.
 */
export function createPlaneSurfaceSampler(
  bodyOrFn?: ICelestialBody | ((x: number, z: number) => number),
): ISurfaceSampler {
  if (typeof bodyOrFn === 'function') {
    const fn = bodyOrFn;
    return {
      minElevationM: -500,
      maxElevationM: 1500,
      sample: ([x, _y, z]) => ({ elevationM: fn(x, z) }),
      sampleBatch: (positions, out) => {
        const res = out ?? new Float64Array(positions.length / 3);
        for (let i = 0; i < res.length; i++) {
          res[i] = fn(positions[i * 3], positions[i * 3 + 2]);
        }
        return res;
      },
      sampleBiome: () => ({ dominantBiomeIndex: -1, weights: [] }),
      sampleDominantBiomeBatch: (positions, dominantBiomeIndices) => {
        const count = positions.length / 3;
        const res = dominantBiomeIndices ?? new Uint16Array(count);
        res.fill(0xffff);
        return res;
      },
    };
  }

  const seed = ((bodyOrFn?.terrain?.seed ?? 42) & 0xffff) + 1337;
  const bodyId = bodyOrFn?.id ?? 'home-planet';

  // True translation-invariant 2D planar elevation function
  const sampleElevation2D = (x: number, z: number): number => {
    if (bodyId === 'alpine-planet') {
      // High rugged mountain ranges everywhere
      const baseMountains =
        ridgedFractalNoise3d(
          x,
          0,
          z,
          {
            frequency: 1 / 1800,
            octaves: 6,
            lacunarity: 2.05,
            persistence: 0.55,
            ridgeExponent: 1.8,
          },
          seed + 10,
        ) * 750;
      const hills =
        fractalNoise3d(
          x,
          0,
          z,
          {
            frequency: 1 / 400,
            octaves: 4,
            lacunarity: 2.1,
            persistence: 0.45,
          },
          seed + 20,
        ) * 55;
      return baseMountains + hills;
    }

    if (bodyId === 'canyon-planet') {
      // Layered stepped plateaus and deep rift valleys
      const rawPlateau = fractalNoise3d(
        x,
        0,
        z,
        {
          frequency: 1 / 2400,
          octaves: 4,
          lacunarity: 2.0,
          persistence: 0.5,
        },
        seed + 30,
      );
      const terraced =
        Math.floor(rawPlateau * 5) / 5 +
        Math.pow(Math.abs((rawPlateau * 5) % 1), 3) * 0.2;
      const fineDetail =
        fractalNoise3d(
          x,
          0,
          z,
          {
            frequency: 1 / 300,
            octaves: 4,
            lacunarity: 2.0,
            persistence: 0.4,
          },
          seed + 40,
        ) * 35;
      return terraced * 500 + fineDetail;
    }

    if (
      bodyId === 'cratered-moon' ||
      bodyId === 'home-moon' ||
      bodyId === 'far-moon'
    ) {
      // Rolling cratered basalt
      const rolling =
        fractalNoise3d(
          x,
          0,
          z,
          {
            frequency: 1 / 3200,
            octaves: 4,
            lacunarity: 2.0,
            persistence: 0.5,
          },
          seed + 50,
        ) * 140;
      const craterNoise =
        ridgedFractalNoise3d(
          x,
          0,
          z,
          {
            frequency: 1 / 800,
            octaves: 4,
            lacunarity: 2.2,
            persistence: 0.5,
            ridgeExponent: 2.0,
          },
          seed + 60,
        ) * 90;
      const micro =
        fractalNoise3d(
          x,
          0,
          z,
          {
            frequency: 1 / 150,
            octaves: 3,
            lacunarity: 2.0,
            persistence: 0.4,
          },
          seed + 70,
        ) * 20;
      return rolling + craterNoise + micro;
    }

    // Default 'home-planet' & 'archipelago-planet':
    // Continental noise distributing lush meadows, rolling hills, lake basins, and mountain ranges
    const contNoise = fractalNoise3d(
      x,
      0,
      z,
      {
        frequency: 1 / 4800,
        octaves: 3,
        lacunarity: 2.0,
        persistence: 0.5,
      },
      seed,
    );

    const mountainWeight = smoothstep(0.08, 0.48, contNoise);
    const oceanWeight = smoothstep(-0.08, -0.48, contNoise);

    // Meadows & plains (height: 5m to 55m)
    const meadow =
      fractalNoise3d(
        x,
        0,
        z,
        {
          frequency: 1 / 550,
          octaves: 4,
          lacunarity: 2.0,
          persistence: 0.45,
        },
        seed + 100,
      ) *
        40 +
      25;

    // Mountain ridges (height: 100m to 520m)
    const ridges =
      ridgedFractalNoise3d(
        x,
        0,
        z,
        {
          frequency: 1 / 1200,
          octaves: 5,
          lacunarity: 2.0,
          persistence: 0.55,
          ridgeExponent: 1.8,
        },
        seed + 200,
      ) *
        480 +
      45;

    // Ocean / lake floor (height: -140m to -10m)
    const oceanFloor =
      fractalNoise3d(
        x,
        0,
        z,
        {
          frequency: 1 / 1000,
          octaves: 3,
          lacunarity: 2.0,
          persistence: 0.5,
        },
        seed + 300,
      ) *
        35 -
      75;

    return (
      meadow * (1 - mountainWeight) * (1 - oceanWeight) +
      ridges * mountainWeight +
      oceanFloor * oceanWeight
    );
  };

  return {
    minElevationM: -180,
    maxElevationM: 650,
    sample: ([x, _y, z]) => ({ elevationM: sampleElevation2D(x, z) }),
    sampleBatch: (positions, out) => {
      const count = positions.length / 3;
      const res = out ?? new Float64Array(count);
      for (let i = 0; i < count; i++) {
        res[i] = sampleElevation2D(positions[i * 3], positions[i * 3 + 2]);
      }
      return res;
    },
    sampleBiome: () => ({ dominantBiomeIndex: -1, weights: [] }),
    sampleDominantBiomeBatch: (positions, dominantBiomeIndices) => {
      const count = positions.length / 3;
      const res = dominantBiomeIndices ?? new Uint16Array(count);
      res.fill(0xffff);
      return res;
    },
  };
}

/**
 * Creates a seamless periodic cylindrical surface sampler.
 *
 * Uses 3D circle embedding (u = R*cos(theta), v = R*sin(theta), z) so that
 * procedural fractals wrap continuously around the 360-degree circumference
 * with ZERO edge seams or height discrepancies.
 */
export function createCylinderSurfaceSampler(
  bodyOrFn?: ICelestialBody | ((theta: number, z: number) => number),
  radiusM = 4000,
): ISurfaceSampler {
  if (typeof bodyOrFn === 'function') {
    const fn = bodyOrFn;
    return {
      minElevationM: -100,
      maxElevationM: 400,
      sample: ([x, _y, z]) => {
        const theta = x / radiusM;
        return { elevationM: fn(theta, z) };
      },
      sampleBatch: (positions, out) => {
        const res = out ?? new Float64Array(positions.length / 3);
        for (let i = 0; i < res.length; i++) {
          const x = positions[i * 3];
          const z = positions[i * 3 + 2];
          res[i] = fn(x / radiusM, z);
        }
        return res;
      },
      sampleBiome: () => ({ dominantBiomeIndex: -1, weights: [] }),
      sampleDominantBiomeBatch: (positions, dominantBiomeIndices) => {
        const count = positions.length / 3;
        const res = dominantBiomeIndices ?? new Uint16Array(count);
        res.fill(0xffff);
        return res;
      },
    };
  }

  const seed = ((bodyOrFn?.terrain?.seed ?? 42) & 0xffff) + 1337;
  const bodyId = bodyOrFn?.id ?? 'home-planet';

  // Periodic 3D embedding: (u, v, z) with u = R*cos(theta), v = R*sin(theta)
  const sampleElevationCylinder = (x: number, z: number): number => {
    const theta = x / radiusM;
    const u = radiusM * Math.cos(theta);
    const v = radiusM * Math.sin(theta);

    if (bodyId === 'alpine-planet') {
      const baseMountains =
        ridgedFractalNoise3d(
          u,
          v,
          z,
          {
            frequency: 1 / 1800,
            octaves: 6,
            lacunarity: 2.05,
            persistence: 0.55,
            ridgeExponent: 1.8,
          },
          seed + 10,
        ) * 550;
      const hills =
        fractalNoise3d(
          u,
          v,
          z,
          {
            frequency: 1 / 400,
            octaves: 4,
            lacunarity: 2.1,
            persistence: 0.45,
          },
          seed + 20,
        ) * 45;
      return baseMountains + hills;
    }

    if (bodyId === 'canyon-planet') {
      const rawPlateau = fractalNoise3d(
        u,
        v,
        z,
        {
          frequency: 1 / 2400,
          octaves: 4,
          lacunarity: 2.0,
          persistence: 0.5,
        },
        seed + 30,
      );
      const terraced =
        Math.floor(rawPlateau * 5) / 5 +
        Math.pow(Math.abs((rawPlateau * 5) % 1), 3) * 0.2;
      const fineDetail =
        fractalNoise3d(
          u,
          v,
          z,
          {
            frequency: 1 / 250,
            octaves: 4,
            lacunarity: 2.0,
            persistence: 0.5,
          },
          seed + 40,
        ) * 35;
      return terraced * 450 + fineDetail;
    }

    if (bodyId === 'cratered-moon') {
      const maria =
        fractalNoise3d(
          u,
          v,
          z,
          {
            frequency: 1 / 3000,
            octaves: 3,
            lacunarity: 2.0,
            persistence: 0.5,
          },
          seed + 50,
        ) * 120;
      const craters =
        Math.abs(
          fractalNoise3d(
            u,
            v,
            z,
            {
              frequency: 1 / 500,
              octaves: 5,
              lacunarity: 2.2,
              persistence: 0.6,
            },
            seed + 60,
          ),
        ) * 80;
      return maria - craters;
    }

    // Default: Home planet interior parklands, river canals, gentle rolling meadows
    const continents = fractalNoise3d(
      u,
      v,
      z,
      {
        frequency: 1 / 3000,
        octaves: 4,
        lacunarity: 2.0,
        persistence: 0.5,
      },
      seed,
    );

    const mountains =
      ridgedFractalNoise3d(
        u,
        v,
        z,
        {
          frequency: 1 / 1200,
          octaves: 5,
          lacunarity: 2.1,
          persistence: 0.5,
          ridgeExponent: 1.5,
        },
        seed + 1,
      ) *
      300 *
      smoothstep(0.1, 0.6, continents);

    const hills =
      fractalNoise3d(
        u,
        v,
        z,
        {
          frequency: 1 / 350,
          octaves: 4,
          lacunarity: 2.0,
          persistence: 0.45,
        },
        seed + 2,
      ) * 40;

    return continents * 80 + mountains + hills;
  };

  return {
    minElevationM: -80,
    maxElevationM: 450,
    sample: ([x, _y, z]) => ({
      elevationM: sampleElevationCylinder(x, z),
    }),
    sampleBatch: (positions, out) => {
      const res = out ?? new Float64Array(positions.length / 3);
      for (let i = 0; i < res.length; i++) {
        const x = positions[i * 3];
        const z = positions[i * 3 + 2];
        res[i] = sampleElevationCylinder(x, z);
      }
      return res;
    },
    sampleBiome: () => ({ dominantBiomeIndex: -1, weights: [] }),
    sampleDominantBiomeBatch: (positions, dominantBiomeIndices) => {
      const count = positions.length / 3;
      const res = dominantBiomeIndices ?? new Uint16Array(count);
      res.fill(0xffff);
      return res;
    },
  };
}
