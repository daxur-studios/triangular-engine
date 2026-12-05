import type { IWaterSpectrum } from './water-fft-spectrum';
import { spectralDensity } from './water-fft-spectrum';

/**
 * What the water becomes past the detail: a band-limited slope distribution rather than resolved waves. Two things in
 * one module, because they have to agree:
 *
 * - **Roughness.** The far surface's mean slope comes from the same JONSWAP spectrum the near waves spend, so the
 *   crossfade is between two estimates of one distribution and cannot show a colour step (Plan 080 gate Q2).
 * - **Structure.** Large calm and rough patches drift with the wind as value noise in world space, not as a texture.
 *   That is the whole point: a tile would repeat every few hundred metres, and this never does, so the water can be
 *   looked at from 5 m or 50 km without a grid showing.
 */

/** Longest wavelength the far roughness integral considers, metres: the largest swell a horizon can carry. */
const FAR_LONGEST_WAVELENGTH_M = 3000;

/** Shortest wavelength the far roughness integral considers, metres. Beyond this the energy is negligible. */
const FAR_SHORTEST_WAVELENGTH_M = 0.05;

/** Log-spaced rings in the far roughness integral. */
const FAR_INTEGRATION_RINGS = 40;

/** Angular samples in the far roughness integral. */
const FAR_INTEGRATION_ANGLES = 48;

/** Wind drift speed of the slick field at full wind, m/s. Sets how fast the far regions travel. */
const SLICK_DRIFT_MS = 6.5;

/** The three slick octaves: periods in metres and their weights, summing to one. */
const SLICK_OCTAVES = [
  { periodM: 6300, weight: 0.55 },
  { periodM: 2700, weight: 0.3 },
  { periodM: 1100, weight: 0.15 },
] as const;

/**
 * Distance, metres, where the far blend starts. Inside this the analytic waves and the detail texture are fully in
 * charge; the far model is invisible.
 */
export const FAR_BLEND_START_M = 520;

/** Distance, metres, where the far blend is complete. Beyond it no texture is sampled at all. */
export const FAR_BLEND_FULL_M = 1400;

/**
 * Slope variance the far model stands in for at full weight, dimensionless. Taken from the spectrum over the band a
 * distant pixel cannot resolve, so a storm's far water is visibly rougher than a calm's.
 */
export function farSlopeVariance(spectrum: IWaterSpectrum): number {
  const kLongest = (2 * Math.PI) / FAR_LONGEST_WAVELENGTH_M;
  const kShortest = (2 * Math.PI) / FAR_SHORTEST_WAVELENGTH_M;
  const rings = FAR_INTEGRATION_RINGS;
  const angles = FAR_INTEGRATION_ANGLES;
  const angleStep = (2 * Math.PI) / angles;
  let total = 0;
  for (let r = 0; r < rings; r++) {
    // Log-spaced rings: the spectrum falls off as k^-5, so linear rings would waste every sample at the far end.
    const k = kLongest * (kShortest / kLongest) ** ((r + 0.5) / rings);
    const dk = (k * Math.log(kShortest / kLongest)) / rings;
    for (let a = 0; a < angles; a++) {
      const theta = a * angleStep;
      const density = spectralDensity(k * Math.cos(theta), k * Math.sin(theta), spectrum);
      total += k * k * density * k * dk * angleStep;
    }
  }
  return total;
}

/**
 * Blend weight of the far model at a distance from the camera: 0 through the near band, 1 past {@link FAR_BLEND_FULL_M}.
 * A smoothstep rather than a linear ramp so its derivative is zero at both ends and the transition has no visible seam
 * where it starts or stops.
 */
export function farBlendWeight(distanceM: number): number {
  const t = Math.min(1, Math.max(0, (distanceM - FAR_BLEND_START_M) / (FAR_BLEND_FULL_M - FAR_BLEND_START_M)));
  return t * t * (3 - 2 * t);
}

/**
 * Large-scale calm/slick structure: 0 is flat and glassy, 1 is fully rough, drifting with the wind. Three octaves of
 * value noise whose periods are irrational multiples of each other (6.3 km, 2.7 km, 1.1 km) so their sum has no
 * practical period — the far water reads as regions, never as a tile.
 */
export function slickField(x: number, z: number, timeS: number, windX: number, windZ: number): number {
  const drift = SLICK_DRIFT_MS * timeS;
  let value = 0;
  for (const octave of SLICK_OCTAVES) {
    const ox = (x - windX * drift) / octave.periodM;
    const oz = (z - windZ * drift) / octave.periodM;
    value += octave.weight * valueNoise2D(ox, oz);
  }
  // Stretch the middle of the range: the interesting structure is the calm patches, not a uniform grey.
  return Math.min(1, Math.max(0, value * 1.6 - 0.3));
}

/** Smooth interpolation weight for value noise. */
function fade(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

/** Deterministic hash of a lattice point to [0,1); the value-noise field must be identical on CPU and GPU. */
export function latticeHash(ix: number, iz: number): number {
  let h = Math.imul(ix, 0x27d4eb2d) ^ Math.imul(iz, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Bilinear smoothed value noise at one octave, in [0,1]. */
export function valueNoise2D(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = fade(x - ix);
  const fz = fade(z - iz);
  const a = latticeHash(ix, iz);
  const b = latticeHash(ix + 1, iz);
  const c = latticeHash(ix, iz + 1);
  const d = latticeHash(ix + 1, iz + 1);
  return (a + (b - a) * fx) * (1 - fz) + (c + (d - c) * fx) * fz;
}
