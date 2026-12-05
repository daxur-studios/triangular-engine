/**
 * The sea state, as one JONSWAP spectrum plus a Mitsuyasu directional spread, shared by every form of the water: the
 * long analytic waves that displace the mesh, the fine detail that shades it, and the far field beyond the detail.
 *
 * Ported from the Directed Games ocean (`directed-ocean/spectrum.js`, MIT): the same peak estimation, the same
 * complementary cascade windows and the same per-cell energy. One source of energy means the near water and the far
 * water agree on mean colour by construction, which is what stops the far field showing as a step (Plan 080 gate Q2).
 *
 * Frames: SI units, +X east and -Z north, +Y up. `headingDeg` is the compass bearing the waves travel *toward*,
 * clockwise from north, so 0 puts the wind along -Z.
 */

/** Gravity used by the deep-water dispersion relation, m/s². */
const GRAVITY = 9.81;

/** Full turn in radians. */
const TWO_PI = 2 * Math.PI;

/**
 * JONSWAP peak enhancement. The value the ocean spectra in both references use; it sets how sharp the spectral peak
 * is, so how visually dominant the peak wavelength is over its neighbours.
 */
const JONSWAP_PEAK_ENHANCEMENT = 3.3;

/** Spectral width below the peak frequency. */
const JONSWAP_SIGMA_LOW = 0.07;

/** Spectral width above the peak frequency. */
const JONSWAP_SIGMA_HIGH = 0.09;

/**
 * Share of energy kept for waves running against the wind. Without it the upwind side of every crest goes dead and
 * the surface loses the standing interference that makes real chop look irregular.
 */
export const UPWIND_ENERGY = 0.126;

/** Smallest wind speed with a spectrum, m/s. Zero is handled as flat water by the caller. */
const MIN_WIND_SPEED_MS = 0.01;

/** Smallest fetch, metres, so a tiny slider value cannot make the fetch term explode. */
const MIN_FETCH_M = 100;

/** Peak wavelength of a fully developed sea at the fetch limit, as a multiple of the wind-sea peak. */
const FULLY_DEVELOPED_PEAK_RATIO = 0.855;

/** JONSWAP fetch coefficient for the peak angular frequency. */
const PEAK_FETCH_COEFFICIENT = 22;

/** JONSWAP fetch coefficient and exponent for the Phillips alpha term. */
const ALPHA_FETCH_COEFFICIENT = 0.076;
const ALPHA_FETCH_EXPONENT = -0.22;

/** Alpha exponent used when the peak wavelength is set by hand rather than by fetch. */
const ALPHA_MANUAL_EXPONENT = 0.66;

/**
 * Patch sizes of the three spectral cascades, metres, coarse to fine. Each is 5.33× the next, a deliberately
 * non-integer ratio: an integer ratio would put every cascade's tile boundary on the same world position and make the
 * repetition read as a grid. 384 m is the largest detail the shading carries before the far field takes over.
 */
export const CASCADE_LENGTHS_M = [384, 72, 13.5] as const;

/** Samples per side of a cascade patch. 128 over 13.5 m is a 10.5 cm texel, which is finer than the eye resolves. */
export const CASCADE_SIZE = 128;

/** A cascade's identifier: 0 is the coarsest, 2 the finest. */
export type CascadeIndex = 0 | 1 | 2;

/** The sea state: what the sliders control and what every water form is derived from. */
export interface IWaterSpectrumParams {
  /** Wind speed at 10 m, m/s. Zero is flat water. */
  readonly windSpeedMS: number;
  /** Compass bearing the waves travel toward, degrees clockwise from north. */
  readonly headingDeg: number;
  /** Open-water fetch, kilometres. Only read when {@link automatic} is true. */
  readonly fetchKm: number;
  /** True: the JONSWAP peak comes from wind and fetch. False: from {@link peakWavelengthM}. */
  readonly automatic: boolean;
  /** Manual dominant wavelength, metres, used when {@link automatic} is false. */
  readonly peakWavelengthM: number;
}

/** The reference demo's own defaults (13 m/s, 45°, 38 m peak, 35 km fetch), so the first frame matches it. */
export const WATER_SPECTRUM_DEFAULTS: IWaterSpectrumParams = {
  windSpeedMS: 13,
  headingDeg: 45,
  fetchKm: 35,
  automatic: false,
  peakWavelengthM: 38,
};

/**
 * The spectrum's derived constants for one sea state: peak, energy scale, wind direction and the cascade crossover
 * wavenumbers. Computed once per slider change and then read by every band query, so the per-cell maths stays cheap.
 */
export interface IWaterSpectrum {
  /** Peak angular frequency, rad/s. */
  readonly peakAngularFrequency: number;
  /** Wavelength at the peak, metres. */
  readonly peakWavelengthM: number;
  /** Phillips alpha, the overall energy scale. */
  readonly alpha: number;
  /** Unit direction the waves travel toward, in the XZ plane: east is +X, south is +Z. */
  readonly windX: number;
  readonly windZ: number;
  /** Wavenumber where each cascade hands over to the next, rad/m; index `i` is between cascade `i` and `i + 1`. */
  readonly crossoverWavenumbers: readonly number[];
  /** Wavenumber step of each cascade's lattice, rad/m. */
  readonly cascadeWavenumberStep: readonly number[];
}

/**
 * ln Γ(x), Lanczos approximation with g = 7. Needed only for the directional spreading normalisation, which has no
 * closed form for a fractional exponent.
 */
export function logGamma(x: number): number {
  const lanczos = [
    0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313,
    -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6,
    1.5056327351493116e-7,
  ];
  if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - logGamma(1 - x);
  const shifted = x - 1;
  let sum = lanczos[0];
  for (let i = 1; i < lanczos.length; i++) sum += lanczos[i] / (shifted + i);
  const t = shifted + 7.5;
  return 0.5 * Math.log(TWO_PI) + (shifted + 0.5) * Math.log(t) - t + Math.log(sum);
}

/**
 * The factor Q(s) that makes `Q(s)·cos^(2s)(θ/2)` integrate to one over a full turn. Without it the total energy would
 * change whenever the spreading exponent changed, so a wind change would look like a sea-state change.
 */
export function spreadingNorm(s: number): number {
  return Math.exp(logGamma(s + 1) - logGamma(s + 0.5)) / (2 * Math.sqrt(Math.PI));
}

/**
 * Mitsuyasu-type spreading exponent for a frequency ratio ω/ωp: narrow near the peak, broader on both sides. The
 * narrower the spread the more the sea reads as one direction, which is what gives a wind sea its banded look.
 */
export function spreadingExponent(ratio: number): number {
  return Math.max(0.5, 1.5 * 9.77 * ratio ** (ratio < 1 ? 5 : -2.5));
}

/**
 * Derives the peak, the energy scale and the wind direction for a sea state. Automatic mode applies the fetch-limited
 * JONSWAP relation with the fully developed cap; manual mode puts the peak at the chosen wavelength and lets alpha
 * follow the wind, so a hand-set wavelength still responds to wind speed.
 */
export function createWaterSpectrum(params: IWaterSpectrumParams): IWaterSpectrum {
  const wind = Math.max(params.windSpeedMS, MIN_WIND_SPEED_MS);
  const fetch = Math.max(params.fetchKm * 1000, MIN_FETCH_M);
  const dimensionlessFetch = (GRAVITY * fetch) / (wind * wind);
  const peakAngularFrequency = params.automatic
    ? Math.max(FULLY_DEVELOPED_PEAK_RATIO, PEAK_FETCH_COEFFICIENT * dimensionlessFetch ** (-1 / 3)) *
      (GRAVITY / wind)
    : Math.sqrt((TWO_PI * GRAVITY) / Math.max(params.peakWavelengthM, 0.1));
  const alpha = params.automatic
    ? ALPHA_FETCH_COEFFICIENT * dimensionlessFetch ** ALPHA_FETCH_EXPONENT
    : ALPHA_FETCH_COEFFICIENT * (wind * peakAngularFrequency / (PEAK_FETCH_COEFFICIENT * GRAVITY)) ** ALPHA_MANUAL_EXPONENT;
  const angle = ((params.headingDeg % 360) * Math.PI) / 180;
  const cascadeWavenumberStep = CASCADE_LENGTHS_M.map((lengthM) => TWO_PI / lengthM);
  return {
    peakAngularFrequency,
    peakWavelengthM: (TWO_PI * GRAVITY) / (peakAngularFrequency * peakAngularFrequency),
    alpha,
    windX: Math.sin(angle),
    windZ: -Math.cos(angle),
    // A cascade hands over around two thirds of its own Nyquist limit, and the neighbouring windows overlap by 1.5×.
    crossoverWavenumbers: CASCADE_LENGTHS_M.slice(0, -1).map(
      (lengthM) => (Math.PI * CASCADE_SIZE) / (1.5 * lengthM),
    ),
    cascadeWavenumberStep,
  };
}

/** The eight-lobe smoothing weight of `t` in [0,1]. Named because three modules use the same weight and must agree. */
export function smoothstep01(t: number): number {
  const u = Math.min(1, Math.max(0, t));
  return u * u * (3 - 2 * u);
}

/**
 * How much of wavenumber `k` belongs to cascade `band`: 1 deep inside its band, 0 outside, faded over a 1.5× overlap.
 * The three windows sum to exactly one at every k, which is what makes the cascades a partition rather than three
 * unrelated tiles — a gap would show as missing slopes, an overlap as doubled ones.
 */
export function cascadeBandWindow(band: CascadeIndex, k: number, spectrum: IWaterSpectrum): number {
  const lower = band === 0 ? 1 : smoothstep01(
    (k - spectrum.crossoverWavenumbers[band - 1] / 1.5) / (spectrum.crossoverWavenumbers[band - 1] * 2),
  );
  if (band === CASCADE_LENGTHS_M.length - 1) return lower;
  const upper = smoothstep01(
    (k - spectrum.crossoverWavenumbers[band] / 1.5) / (spectrum.crossoverWavenumbers[band] * 2),
  );
  return lower * (1 - upper);
}

/**
 * Variance per unit area of wavenumber space, m⁴, at one wave vector: JONSWAP energy converted from a frequency
 * spectrum to a wave-vector spectrum (`ω / 2k²` is the Jacobian) times the Mitsuyasu spread in the wind frame.
 * Integrating this over any region of k-space gives that region's height variance in m², so a band's analytic waves
 * and its far field can both be derived from it and still agree.
 */
export function spectralDensity(kx: number, kz: number, spectrum: IWaterSpectrum): number {
  const k = Math.hypot(kx, kz);
  if (k <= 0) return 0;
  const omega = Math.sqrt(GRAVITY * k);
  const ratio = omega / spectrum.peakAngularFrequency;
  const sigma = ratio < 1 ? JONSWAP_SIGMA_LOW : JONSWAP_SIGMA_HIGH;
  const peakBump = Math.exp(-0.5 * ((ratio - 1) / sigma) ** 2);
  const frequencyEnergy =
    (spectrum.alpha * GRAVITY ** 2) / omega ** 5 * Math.exp(-1.25 / ratio ** 4) *
    JONSWAP_PEAK_ENHANCEMENT ** peakBump;
  // cos²(θ/2) with θ measured from the wind direction, clamped because rounding can leave it a hair outside [0,1].
  const halfAngle = Math.max(0, Math.min(1, (1 + (kx * spectrum.windX + kz * spectrum.windZ) / k) / 2));
  const exponent = spreadingExponent(ratio);
  const spread =
    spreadingNorm(exponent) * halfAngle ** exponent * (UPWIND_ENERGY + (1 - UPWIND_ENERGY) * halfAngle);
  return (frequencyEnergy * spread * omega) / (2 * k * k);
}

/** One cell of a cascade's wavenumber lattice. */
export interface ICascadeCell {
  /** Wavenumber, rad/m. */
  readonly k: number;
  /** Height variance carried by the cell, m². */
  readonly varianceM2: number;
  /** Its share of the cascade window, 0 to 1. */
  readonly window: number;
}

/**
 * Reads one lattice cell of a cascade. The lattice is the FFT's own: `dk = 2π / length`, indices wrapped to
 * `[-N/2, N/2)`. Returns null for the DC cell and the mirror row/column, which carry no independent energy.
 */
export function cascadeCell(band: CascadeIndex, x: number, z: number, spectrum: IWaterSpectrum): ICascadeCell | null {
  if ((x === 0 && z === 0) || x === CASCADE_SIZE / 2 || z === CASCADE_SIZE / 2) return null;
  const dk = spectrum.cascadeWavenumberStep[band];
  const kx = (x < CASCADE_SIZE / 2 ? x : x - CASCADE_SIZE) * dk;
  const kz = (z < CASCADE_SIZE / 2 ? z : z - CASCADE_SIZE) * dk;
  const k = Math.hypot(kx, kz);
  const window = cascadeBandWindow(band, k, spectrum);
  if (window === 0) return null;
  return { k, varianceM2: spectralDensity(kx, kz, spectrum) * dk * dk * window, window };
}

/**
 * Height variance summed over one cascade's lattice, m². This is the number a cascade contributes to the surface's
 * overall roughness, so it is the yardstick the far field has to match when the cascade is faded out.
 */
export function cascadeHeightVariance(band: CascadeIndex, spectrum: IWaterSpectrum): number {
  let total = 0;
  for (let z = 0; z < CASCADE_SIZE; z++) {
    for (let x = 0; x < CASCADE_SIZE; x++) {
      const cell = cascadeCell(band, x, z, spectrum);
      if (cell) total += cell.varianceM2;
    }
  }
  return total;
}

/** Mean square surface slope over one cascade's lattice, dimensionless: `Σ k²·variance`. */
export function cascadeSlopeVariance(band: CascadeIndex, spectrum: IWaterSpectrum): number {
  let total = 0;
  for (let z = 0; z < CASCADE_SIZE; z++) {
    for (let x = 0; x < CASCADE_SIZE; x++) {
      const cell = cascadeCell(band, x, z, spectrum);
      if (cell) total += cell.k * cell.k * cell.varianceM2;
    }
  }
  return total;
}

/**
 * Significant wave height, metres, `4·sqrt(total height variance)`. The one number that says whether a sea state
 * will read as calm or rough, so the page shows it.
 */
export function significantWaveHeightM(spectrum: IWaterSpectrum): number {
  let total = 0;
  for (let band = 0; band < CASCADE_LENGTHS_M.length; band++) {
    total += cascadeHeightVariance(band as CascadeIndex, spectrum);
  }
  return 4 * Math.sqrt(total);
}
