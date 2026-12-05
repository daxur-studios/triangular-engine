import { spectralDensity, type IWaterSpectrum } from './water-fft-spectrum';

/**
 * The fine detail: everything from about 14 m down to 0.6 m, baked once into one seamless slope tile.
 *
 * This is the part the FFT approach is actually for. Those waves are far too small to displace the mesh and far too
 * many to sum per pixel, but they carry the sparkle and the surface texture, so they belong in a texture where the mip
 * chain filters them for free. Baking them means the shader does two texture fetches instead of the six dozen sines
 * the earlier spike ran per fragment, which is where its frame time went.
 *
 * Two deliberate departures from a per-frame FFT, both because this is shading detail rather than geometry:
 *
 * - **Baked, not re-solved per frame.** A 0.6 m wave has a 0.6 s period; a baked frame sequence would strobe it. The
 *   tile is scrolled instead, and at this size the difference between dispersion and advection is under a pixel.
 * - **Seamless by construction, not by wrap tricks.** Every wavenumber is an integer multiple of `2π / tileM`, so the
 *   sum is exactly periodic and the tile edges join. The repeat is 14 m, which the mip chain has faded out long before
 *   it could be seen as a pattern.
 */

/** Texels per side of the detail tile. 256 over 14 m is a 5.5 cm texel, finer than the eye resolves at 2 m. */
const DETAIL_TILE_SIZE = 256;

/** The tile's world size, metres. Also its repeat period. */
export const DETAIL_TILE_METRES = 14;

/** Most modes summed into the tile, spread evenly across the band's log-wavenumber slots. */
const DETAIL_MODE_LIMIT = 384;

/** Log-wavenumber slots the mode budget is spent across, so no part of the band is left out. */
const DETAIL_LOG_SLOTS = 16;

/** Longest wavelength the tile carries, metres. Slightly above the analytic band's floor so they overlap. */
const DETAIL_LONGEST_M = 14;

/** Shortest wavelength the tile carries, metres. Below this the spectrum has no energy worth a texel. */
const DETAIL_SHORTEST_M = 0.6;
/** Scale applied to stored slopes, so a `rgba16float` texel keeps enough precision on a calm sea. */
export const DETAIL_SLOPE_STORAGE_SCALE = 4;

/**
 * Converts the tile's float texels to half floats. WebGPU can filter and mip `rgba16float` but not `rgba32float`, and
 * the mip chain is the whole point of a detail tile, so the extra conversion at bake time buys the filtering.
 */
export function toHalfFloatTexels(tile: IDetailTile): Uint16Array {
  const out = new Uint16Array(tile.data.length);
  for (let i = 0; i < tile.data.length; i++) out[i] = floatToHalf(tile.data[i]);
  return out;
}

/** IEEE-754 binary16 encoding of a float, with the usual saturation for overflow and subnormals. */
export function floatToHalf(value: number): number {
  const f32 = new Float32Array(1);
  const u32 = new Uint32Array(f32.buffer);
  f32[0] = value;
  const x = u32[0];
  const sign = (x >> 16) & 0x8000;
  let exponent = ((x >> 23) & 0xff) - 127 + 15;
  let mantissa = x & 0x7fffff;
  if (exponent >= 0x1f) return sign | 0x7c00; // Inf / NaN
  if (exponent <= 0) {
    if (exponent < -10) return sign;
    mantissa = (mantissa | 0x800000) >> (1 - exponent);
    return sign | (mantissa >> 13);
  }
  return sign | (exponent << 10) | (mantissa >> 13);
}

/** A baked detail tile: RGBA slopes and height, plus the metres per texel it was baked at. */
export interface IDetailTile {
  /** RGBA texels: x slope, z slope, height (metres), unused. */
  readonly data: Float32Array;
  readonly size: number;
  readonly metresPerTexel: number;
  /** Wavenumber where the tile hands over to the analytic table, rad/m. The material fades by this. */
  readonly finestWavenumber: number;
  /** Total slope variance the tile carries, for the glint width when it is faded out. */
  readonly slopeVariance: number;
}

/** One lattice mode of the tile: an integer wavenumber cell, its energy and phase. */
interface IDetailMode {
  readonly kx: number;
  readonly kz: number;
  readonly amplitudeM: number;
  readonly phase: number;
}

/** Seeded generator (mulberry32), so the tile is identical on every load. */
function seededRandom(seed: number): () => number {
  let state = seed | 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Picks the tile's modes from the spectrum. Cells are lattice points of the tile (`k = 2π·m / tileM`), which is what
 * makes the sum exactly periodic.
 *
 * The selection is stratified across the band's log-wavenumber slots rather than taking the globally most energetic
 * cells: energy peaks at the *coarsest* end, so a plain top-N would fill the tile with 14 m ripples and leave nothing
 * below ~2 m, which is exactly the fine structure the tile exists for. Every slot spends the same number of modes on
 * the cells that carry its energy, so the tile is detailed at every size.
 */
export function selectDetailModes(spectrum: IWaterSpectrum, random: () => number = seededRandom(0xd37a11)): readonly IDetailMode[] {
  const step = (2 * Math.PI) / DETAIL_TILE_METRES;
  const maxIndex = Math.floor((2 * Math.PI) / DETAIL_SHORTEST_M / step);
  const minIndex = Math.ceil((2 * Math.PI) / DETAIL_LONGEST_M / step);
  const slotCount = DETAIL_LOG_SLOTS;
  const slots: { kx: number; kz: number; variance: number }[][] = Array.from({ length: slotCount }, () => []);
  const logLow = Math.log(minIndex);
  const logHigh = Math.log(maxIndex);
  for (let mz = -maxIndex; mz <= maxIndex; mz++) {
    for (let mx = -maxIndex; mx <= maxIndex; mx++) {
      const index = Math.hypot(mx, mz);
      if (index < minIndex || index > maxIndex) continue;
      const slot = Math.min(
        slotCount - 1,
        Math.floor(((Math.log(index) - logLow) / (logHigh - logLow)) * slotCount),
      );
      const kx = mx * step;
      const kz = mz * step;
      // The lattice cell's variance: density times the cell area, as the FFT cascade would read it.
      slots[slot].push({ kx, kz, variance: spectralDensity(kx, kz, spectrum) * step * step });
    }
  }
  const perSlot = Math.max(1, Math.floor(DETAIL_MODE_LIMIT / slotCount));
  const kept: { kx: number; kz: number; variance: number }[] = [];
  for (const slot of slots) {
    slot.sort((a, b) => b.variance - a.variance);
    kept.push(...slot.slice(0, perSlot));
  }
  return kept.map((cell) => ({
    kx: cell.kx,
    kz: cell.kz,
    // A sine of amplitude a carries variance a²/2, so the cell's energy sets its amplitude.
    amplitudeM: Math.sqrt(2 * cell.variance),
    phase: random() * 2 * Math.PI,
  }));
}

/**
 * Bakes the tile: sums every mode over the texel grid, writing x slope, z slope and height. Height is stored too so the
 * material can add a small normal offset at grazing angles without a second texture.
 */
export function buildDetailTile(spectrum: IWaterSpectrum): IDetailTile {
  const modes = selectDetailModes(spectrum);
  const data = new Float32Array(DETAIL_TILE_SIZE * DETAIL_TILE_SIZE * 4);
  const step = (2 * Math.PI) / DETAIL_TILE_METRES;
  let slopeVariance = 0;
  for (const mode of modes) slopeVariance += 0.5 * mode.amplitudeM ** 2 * (mode.kx ** 2 + mode.kz ** 2);
  for (let z = 0; z < DETAIL_TILE_SIZE; z++) {
    for (let x = 0; x < DETAIL_TILE_SIZE; x++) {
      const worldX = (x / DETAIL_TILE_SIZE) * DETAIL_TILE_METRES;
      const worldZ = (z / DETAIL_TILE_SIZE) * DETAIL_TILE_METRES;
      let slopeX = 0;
      let slopeZ = 0;
      let height = 0;
      for (const mode of modes) {
        const phase = mode.kx * worldX + mode.kz * worldZ + mode.phase;
        const cos = Math.cos(phase);
        height += mode.amplitudeM * Math.sin(phase);
        slopeX += mode.amplitudeM * mode.kx * cos;
        slopeZ += mode.amplitudeM * mode.kz * cos;
      }
      const index = (z * DETAIL_TILE_SIZE + x) * 4;
      // Slopes are stored times 4 so a half-float texel keeps precision; the material divides it back.
      data[index] = slopeX * DETAIL_SLOPE_STORAGE_SCALE;
      data[index + 1] = slopeZ * DETAIL_SLOPE_STORAGE_SCALE;
      data[index + 2] = height;
      data[index + 3] = 1;
    }
  }
  return {
    data,
    size: DETAIL_TILE_SIZE,
    metresPerTexel: DETAIL_TILE_METRES / DETAIL_TILE_SIZE,
    finestWavenumber: step * Math.ceil((2 * Math.PI) / DETAIL_LONGEST_M / step),
    slopeVariance,
  };
}

/**
 * Scroll speed of the tile, m/s, from the wind. Fine ripples are advected rather than dispersed; the rate is tuned so
 * a 0.6 m ripple crosses a wavelength in roughly its own deep-water period, which keeps the motion looking right
 * without re-solving the field.
 */
export function detailScrollSpeed(windSpeedMS: number): number {
  return Math.max(0, windSpeedMS) * 0.09;
}
