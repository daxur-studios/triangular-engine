import {
  UPWIND_ENERGY,
  type IWaterSpectrum,
  spectralDensity,
  spreadingExponent,
  spreadingNorm,
} from './water-fft-spectrum';

/**
 * The analytic waves: a small table of real sines whose amplitudes come from the same JONSWAP spectrum as the fine
 * detail and the far field. They are what displaces the mesh, so they have to be exact in time (no baked frames) and
 * non-periodic (no tile), which is why the far silhouette never repeats.
 *
 * Why a table rather than a texture: geometry needs correct deep-water dispersion at real time, and a bake would need
 * one frame set per cascade at the short waves' frame rate to avoid strobing. A dozen sines in the vertex stage cost
 * less than a texture fetch per vertex and cannot alias in time.
 */

/** A wave in the analytic table. */
export interface ISpectrumWave {
  /** Unit direction of travel in the XZ plane: east is +X, south is +Z. */
  readonly dirX: number;
  readonly dirZ: number;
  readonly wavelengthM: number;
  readonly amplitudeM: number;
  /** Radians of phase at the origin at time zero. */
  readonly phase: number;
  /** Deep-water dispersion, sqrt(g·k), rad/s. */
  readonly angularSpeed: number;
}

/** Wavelength limits of the analytic band, metres. Above `longestM` the far field carries; below `shortestM` the detail texture does. */
export const ANALYTIC_BAND = { longestM: 320, shortestM: 11 } as const;

/** How many waves the table holds. Sixteen covers the band without a lattice showing; see the regularity spec. */
const ANALYTIC_WAVE_COUNT = 16;

/** Gravity for the dispersion relation, m/s². */
const GRAVITY = 9.81;

/** Full turn in radians. */
const TWO_PI = 2 * Math.PI;

/** Angular quadrature points for the directional integral. 96 resolves the narrowest spread comfortably. */
const ANGLE_SAMPLES = 96;

/** Wavenumber quadrature points per log slot. 12 is plenty for a slot whose density barely varies. */
const SLOT_SAMPLES = 12;

/** Seeded generator state multiplier (mulberry32), so the table is identical on every load and in specs. */
const SEED_INCREMENT = 0x6d2b79f5;

/** Low-discrepancy step for the per-wave direction, the fractional part of the golden ratio. */
const GOLDEN_FRACTION = 0.6180339887498949;

/** Builds a seeded generator, so the table is the same on every load and the specs can pin it. */
function seededRandom(seed: number): () => number {
  let state = seed | 0;
  return () => {
    state = (state + SEED_INCREMENT) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * The directional density in θ at wavenumber k, normalised over a full turn: `Q(s)·cos^(2s)(θ/2)` with the upwind
 * residual folded in. θ is measured from the wind direction.
 */
export function directionalDensity(theta: number, k: number, spectrum: IWaterSpectrum): number {
  const ratio = Math.sqrt(GRAVITY * k) / spectrum.peakAngularFrequency;
  const exponent = spreadingExponent(ratio);
  const halfAngle = (1 + Math.cos(theta)) / 2;
  return spreadingNorm(exponent) * halfAngle ** exponent * (UPWIND_ENERGY + (1 - UPWIND_ENERGY) * halfAngle);
}

/**
 * Draws a direction for a wave of wavenumber `k` from the spread's cumulative distribution, using `u` in [0,1).
 * Sampling the distribution rather than taking its mean is what keeps the sea looking spread instead of a fan of
 * concentric arcs.
 */
export function sampleDirection(thetaUnit: number, k: number, spectrum: IWaterSpectrum): number {
  const step = Math.PI / ANGLE_SAMPLES;
  // The density is normalised over a full turn, so the half-turn integral is ~0.5; normalise by it explicitly, or
  // every `thetaUnit` above that value would fall through to the upwind end of the range.
  let total = 0;
  for (let i = 0; i < ANGLE_SAMPLES; i++) total += directionalDensity((i + 0.5) * step, k, spectrum) * step;
  let cumulative = 0;
  for (let i = 0; i < ANGLE_SAMPLES; i++) {
    const theta = (i + 0.5) * step;
    cumulative += directionalDensity(theta, k, spectrum) * step;
    if (cumulative >= thetaUnit * total) return theta;
  }
  return Math.PI;
}

/**
 * Height variance in the annulus [kLow, kHigh], m², by polar quadrature over the same spectrum. This is the budget
 * each analytic wave spends: the sum over the table matches it, which is what makes the near water as rough as the
 * spectrum says it should be.
 */
export function annulusHeightVariance(kLow: number, kHigh: number, spectrum: IWaterSpectrum): number {
  const step = Math.PI / ANGLE_SAMPLES;
  const rings = 24;
  let total = 0;
  for (let r = 0; r < rings; r++) {
    // Log-spaced rings: the spectrum varies far faster at low k than at high k.
    const k = kLow * (kHigh / kLow) ** ((r + 0.5) / rings);
    const dk = k * Math.log(kHigh / kLow) / rings;
    for (let a = 0; a < ANGLE_SAMPLES; a++) {
      const theta = (a + 0.5) * step * 2;
      const kx = k * Math.cos(theta);
      const kz = k * Math.sin(theta);
      total += spectralDensity(kx, kz, spectrum) * k * dk * step * 2;
    }
  }
  return total;
}

/**
 * Builds the analytic wave table for a sea state. Wavelengths are log-spaced across {@link ANALYTIC_BAND} with the
 * slot's position jittered, so no two waves share a wavelength; each wave's amplitude comes from its own log slot's
 * variance, and its direction is drawn from the spreading distribution.
 */
export function buildSpectrumWaveTable(spectrum: IWaterSpectrum, count: number = ANALYTIC_WAVE_COUNT): readonly ISpectrumWave[] {
  const random = seededRandom(0x5eed1e);
  const kLongest = TWO_PI / ANALYTIC_BAND.longestM;
  const kShortest = TWO_PI / ANALYTIC_BAND.shortestM;
  const waves: ISpectrumWave[] = [];
  for (let i = 0; i < count; i++) {
    const slotLow = i / count;
    const slotHigh = (i + 1) / count;
    // Log-space slot edges, jittered inward so the table is irregular but still covers the band.
    const fraction = slotLow + (slotHigh - slotLow) * (0.2 + 0.6 * random());
    const k = kLongest * (kShortest / kLongest) ** fraction;
    const kLow = kLongest * (kShortest / kLongest) ** slotLow;
    const kHigh = kLongest * (kShortest / kLongest) ** slotHigh;
    const variance = annulusHeightVariance(kLow, kHigh, spectrum);
    // A sine of amplitude a carries variance a²/2, so the slot's whole variance goes into this one wave.
    const amplitudeM = Math.sqrt(2 * variance);
    const theta = sampleDirection((i * GOLDEN_FRACTION) % 1, k, spectrum);
    const sign = random() < 0.5 ? -1 : 1;
    // θ measured from the wind direction, rotating within the XZ plane.
    const cosT = Math.cos(sign * theta);
    const sinT = Math.sin(sign * theta);
    const dirX = spectrum.windX * cosT - spectrum.windZ * sinT;
    const dirZ = spectrum.windX * sinT + spectrum.windZ * cosT;
    waves.push({
      dirX,
      dirZ,
      wavelengthM: TWO_PI / k,
      amplitudeM,
      phase: random() * TWO_PI,
      angularSpeed: Math.sqrt(GRAVITY * k),
    });
  }
  return waves;
}

/**
 * The waves the far field and the detail texture leave to the analytic table, i.e. everything in
 * {@link ANALYTIC_BAND}. Kept as a named check for the specs: the three forms must partition the spectrum, and this
 * is the share the table is responsible for.
 */
export function analyticBandVariance(spectrum: IWaterSpectrum): number {
  return annulusHeightVariance(TWO_PI / ANALYTIC_BAND.longestM, TWO_PI / ANALYTIC_BAND.shortestM, spectrum);
}
