/**
 * The reference ocean's spectrum, ported unchanged from `directed-ocean/spectrum.js` (MIT): same cascade lengths, same
 * lattice, same gaussian seed, same JONSWAP and Mitsuyasu terms, same conjugate mirroring. Nothing here is tuned or
 * re-derived — the numbers are theirs, so the surface is the surface their demo draws.
 *
 * Layout matches theirs exactly: one `Float32Array` of `4 · N² · cascades`, two complex amplitude pairs per cell
 * `(hRe, hIm, dRe, dIm)`, indexed `((cascade · N + z) · N + x) · 4`. The mirror cell `((N - z) % N, (N - x) % N)` holds
 * the conjugate, which is what makes the inverse transform real.
 */

/** Samples per cascade patch. Their value. */
export const CASCADE_SIZE = 128;

/** Cascade patch sizes in metres, coarse to fine. Their value: each is 24/128 of the previous. */
export const CASCADE_LENGTHS_M = [384, 72, 13.5] as const;

/** Cascade count, derived from the table above. */
export const CASCADE_COUNT = CASCADE_LENGTHS_M.length;

/** Cells per cascade. */
const CELLS_PER_CASCADE = CASCADE_SIZE * CASCADE_SIZE;

/** Gravity for the deep-water dispersion relation, m/s². */
const GRAVITY = 9.81;

/** Full turn. */
const TAU = 2 * Math.PI;

/** JONSWAP peak enhancement. */
const PEAK_ENHANCEMENT = 3.3;

/** Residual energy for waves running against the wind. */
const UPWIND = 0.126;

/** Their gaussian seed, so the phases are the same on every load and in the reference. */
const GAUSSIAN_SEED = 0x9283ae72;

/** The sea state, with their demo's defaults. */
export interface IOceanSpectrumParams {
  /** Wind speed at 10 m, m/s. Zero is flat water. */
  readonly windSpeedMS: number;
  /** Compass bearing the waves travel toward, degrees clockwise from north. */
  readonly headingDeg: number;
  /** Open-water fetch, kilometres. Only read when {@link automatic}. */
  readonly fetchKm: number;
  /** True: peak from wind and fetch. False: from {@link peakWavelengthM}. */
  readonly automatic: boolean;
  /** Manual peak wavelength, metres. */
  readonly peakWavelengthM: number;
}

/** Their demo's slider defaults, verbatim. */
export const OCEAN_SPECTRUM_DEFAULTS: IOceanSpectrumParams = {
  windSpeedMS: 13,
  headingDeg: 45,
  fetchKm: 35,
  automatic: false,
  peakWavelengthM: 38,
};

/** The generated spectrum: the complex amplitudes plus the peak the sliders resolved to. */
export interface IOceanSpectrum {
  /** The amplitude pairs, laid out as described at the top of this file. */
  readonly amplitudes: Float32Array;
  /** Peak wavelength the parameters resolved to, metres. */
  readonly peakWavelengthM: number;
  /** Wavenumber where cascade `i` hands over to `i + 1`, rad/m. */
  readonly crossoverWavenumbers: readonly number[];
  /** Wavenumber step of each cascade lattice, rad/m. */
  readonly wavenumberStep: readonly number[];
}

/** ln Γ(x), Lanczos with g = 7. Their constant table, kept as-is so the spreading normalisation matches. */
const LANCZOS = [
  0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313,
  -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6,
  1.5056327351493116e-7,
] as const;

/** ln Γ(x) for the spreading normalisation. */
export function logGamma(x: number): number {
  if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - logGamma(1 - x);
  const shifted = x - 1;
  let sum = LANCZOS[0];
  for (let i = 1; i < LANCZOS.length; i++) sum += LANCZOS[i] / (shifted + i);
  const t = shifted + 7.5;
  return 0.5 * Math.log(TAU) + (shifted + 0.5) * Math.log(t) - t + Math.log(sum);
}

/** Q(s) normalising `cos^(2s)(θ/2)` over a full turn. */
export function spreadingNorm(s: number): number {
  return Math.exp(logGamma(s + 1) - logGamma(s + 0.5)) / (2 * Math.sqrt(Math.PI));
}

/** Mitsuyasu spreading exponent: narrowest at the peak. */
export function spreadingExponent(ratio: number): number {
  return Math.max(0.5, 1.5 * 9.77 * ratio ** (ratio < 1 ? 5 : -2.5));
}

/** Their smoothstep, in the form the complementary band windows need. */
function smoothstep(low: number, high: number, x: number): number {
  const u = Math.min(1, Math.max(0, (x - low) / (high - low)));
  return u * u * (3 - 2 * u);
}

/** Their crossover wavenumbers: two thirds of each coarser cascade's Nyquist limit. */
export function cascadeCrossoverWavenumbers(): readonly number[] {
  return CASCADE_LENGTHS_M.map((length) => (Math.PI * CASCADE_SIZE) / (1.5 * length));
}

/**
 * How much of wavenumber `k` belongs to cascade `band`. The three windows sum to one at every k, as in the reference:
 * a gap would remove slopes, an overlap would double them.
 */
export function cascadeBandWindow(band: number, k: number): number {
  const crossover = cascadeCrossoverWavenumbers();
  const below = band ? smoothstep(crossover[band - 1] / 1.5, crossover[band - 1] * 1.5, k) : 1;
  return below * (1 - smoothstep(crossover[band] / 1.5, crossover[band] * 1.5, k));
}

/** Their linear congruential generator, including the `+0.5` offset that keeps it off the endpoints. */
function makeRandom(initialSeed: number): () => number {
  let seed = initialSeed;
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return (seed + 0.5) / 4294967296;
  };
}

/**
 * Builds the complex amplitudes for every cascade, exactly as `spectrum.js#generate` does: a Gaussian pair per cell
 * (Box-Muller on their LCG), scaled by the cell's JONSWAP × direction energy, mirrored to the conjugate cell.
 */
export function generateOceanSpectrum(params: IOceanSpectrumParams): IOceanSpectrum {
  const wind = Math.max(params.windSpeedMS, 0.01);
  const fetch = Math.max(100, params.fetchKm * 1000);
  const dimensionlessFetch = (GRAVITY * fetch) / (wind * wind);
  const peak = params.automatic
    ? Math.max(0.855, 22 * dimensionlessFetch ** (-1 / 3)) * (GRAVITY / wind)
    : Math.sqrt((TAU * GRAVITY) / params.peakWavelengthM);
  const peakLength = (TAU * GRAVITY) / (peak * peak);
  const alpha = params.automatic
    ? 0.076 * dimensionlessFetch ** -0.22
    : 0.076 * ((wind * peak) / (22 * GRAVITY)) ** 0.66;
  const angle = ((params.headingDeg % 360) * Math.PI) / 180;
  const east = Math.sin(angle);
  const south = -Math.cos(angle);

  const random = makeRandom(GAUSSIAN_SEED);
  const gaussian = new Float32Array(CASCADE_SIZE * CASCADE_SIZE * CASCADE_COUNT * 2);
  for (let i = 0; i < gaussian.length; i += 2) {
    const radius = Math.sqrt(-2 * Math.log(random()));
    const phase = TAU * random();
    gaussian[i] = radius * Math.cos(phase);
    gaussian[i + 1] = radius * Math.sin(phase);
  }

  const pairs = new Float32Array(CELLS_PER_CASCADE * CASCADE_COUNT * 4);
  for (let band = 0; band < CASCADE_COUNT; band++) {
    const length = CASCADE_LENGTHS_M[band];
    const dk = TAU / length;
    for (let z = 0; z < CASCADE_SIZE; z++) {
      for (let x = 0; x < CASCADE_SIZE; x++) {
        // DC and the Nyquist row/column carry no independent energy in their scheme.
        if ((!x && !z) || x === CASCADE_SIZE / 2 || z === CASCADE_SIZE / 2 || !params.windSpeedMS) continue;
        const kx = (x < CASCADE_SIZE / 2 ? x : x - CASCADE_SIZE) * dk;
        const kz = (z < CASCADE_SIZE / 2 ? z : z - CASCADE_SIZE) * dk;
        const k = Math.hypot(kx, kz);
        const window = cascadeBandWindow(band, k);
        if (window === 0 || k >= (CASCADE_SIZE * dk) / 2) continue;
        const omega = Math.sqrt(GRAVITY * k);
        const ratio = omega / peak;
        const sigma = ratio < 1 ? 0.07 : 0.09;
        const bump = Math.exp(-0.5 * ((ratio - 1) / sigma) ** 2);
        const frequencyEnergy =
          (alpha * GRAVITY ** 2) / omega ** 5 * Math.exp(-1.25 / ratio ** 4) * PEAK_ENHANCEMENT ** bump;
        // cos²(θ/2), θ measured from the wind direction.
        const halfAngle = Math.max(0, Math.min(1, (1 + (kx * east + kz * south) / k) / 2));
        const s = spreadingExponent(ratio);
        const spread = spreadingNorm(s) * halfAngle ** s * (UPWIND + (1 - UPWIND) * halfAngle);
        const energy = frequencyEnergy * spread * (omega / (2 * k * k)) * dk * dk * window;
        // Each of a mode's two conjugate terms carries the cell energy (Tessendorf convention).
        const scale = Math.SQRT1_2 * Math.sqrt(energy);
        const index = band * CELLS_PER_CASCADE + z * CASCADE_SIZE + x;
        const mirror = band * CELLS_PER_CASCADE +
          ((CASCADE_SIZE - z) % CASCADE_SIZE) * CASCADE_SIZE + ((CASCADE_SIZE - x) % CASCADE_SIZE);
        pairs[4 * index] = pairs[4 * mirror + 2] = gaussian[2 * index] * scale;
        pairs[4 * index + 1] = pairs[4 * mirror + 3] = gaussian[2 * index + 1] * scale;
      }
    }
  }
  return {
    amplitudes: pairs,
    peakWavelengthM: peakLength,
    crossoverWavenumbers: cascadeCrossoverWavenumbers(),
    wavenumberStep: CASCADE_LENGTHS_M.map((length) => TAU / length),
  };
}
