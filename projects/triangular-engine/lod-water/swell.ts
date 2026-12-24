import { dot, waterFrame, type Vec3, type WaterShape } from './water-shape';

/** Named sea states, as the significant wave height in metres (the mean of the highest third, trough to crest). */
export const SEA_STATES = { calm: 0.35, swell: 1.6, storm: 5 } as const;
export type SeaState = keyof typeof SEA_STATES;

/** Wavelength in metres and angle to the wind in radians. Uneven ratios keep the sum from repeating. */
const TRAINS: readonly (readonly [number, number])[] = [
  [103, 0.08],
  [71, -0.31],
  [52, 0.42],
  [36.7, -0.12],
  [25.3, 0.66],
  [17.1, -0.58],
  [11.3, 0.24],
  [7.3, -0.95],
];
/** Wavelengths in one swell. A planet carries two swells, so twice as many waves. */
export const WAVE_COUNT = TRAINS.length;

/** One travelling wave. Its phase is `k` · position − `omega` · time, in the body frame. */
export interface SwellWave {
  /** Radians per metre. On a cylinder: [around the wall, 0, along the axis]. */
  readonly k: Vec3;
  readonly lengthM: number;
  readonly omega: number;
  /** Which of a planet's two crossing swells this belongs to. Always 0 elsewhere. */
  readonly set: 0 | 1;
}

/** Share of a planet's first swell at a place. It hands over to the second where it would run into the ground. */
export function firstSwell(upZ: number): number {
  const t = Math.min(1, Math.max(0, (1 - upZ * upZ - 0.2) / 0.5));
  return t * t * (3 - 2 * t);
}

/**
 * The waves on one body of water: what `LodWater` draws, and what floating things should ride on.
 *
 * Height is a pure function of place, time and wave height. It is continuous over a whole planet and around a whole
 * cylinder, whatever the camera does, so a server, a replay and the renderer agree without sharing any state.
 */
export class Swell {
  readonly waves: readonly SwellWave[];

  /**
   * @param windRad Direction the waves travel. On a plane, from +X towards +Z. On a cylinder, from "around the wall"
   * towards the axis. On a planet it turns both swells about the Z axis.
   * @param gravity Metres per second squared. Lower gravity slows the waves.
   */
  constructor(
    readonly shape: WaterShape,
    readonly windRad = 0.6,
    readonly gravity = 9.81,
  ) {
    const waves: SwellWave[] = [];
    const c = Math.cos(windRad);
    const s = Math.sin(windRad);
    for (const set of shape.kind === 'sphere' ? ([0, 1] as const) : ([0] as const)) {
      for (const [lengthM, spread] of TRAINS) {
        const size = (2 * Math.PI) / lengthM;
        const along = Math.cos(spread) * size;
        const across = Math.sin(spread) * size;
        let k: Vec3;
        if (shape.kind === 'sphere') {
          // Plane waves cut through the globe, one swell along Z and one across it. No poles and no seams.
          k = set === 0 ? [across * c, across * s, along] : [along * c - across * s, along * s + across * c, 0];
        } else {
          let around = along * c - across * s;
          // A whole number of crests around the wall, so the last meets the first.
          if (shape.kind === 'cylinder') around = Math.round(around * shape.radiusM) / shape.radiusM;
          k = [around, 0, along * s + across * c];
        }
        waves.push({ k, lengthM, set, omega: Math.sqrt(gravity * size) });
      }
    }
    this.waves = waves;
  }

  /** Amplitude of each wavelength for a significant wave height, in metres. Changes smoothly from calm to storm. */
  static amplitudes(waveHeightM: number): number[] {
    if (!(waveHeightM >= 0 && Number.isFinite(waveHeightM))) throw new RangeError('Expected a wave height of zero or more');
    const peak = Math.min(95, Math.max(10, 24 * waveHeightM));
    const raw = TRAINS.map(([length]) => length * Math.exp(-0.625 * (length / peak) ** 2));
    const spread = Math.sqrt(raw.reduce((sum, a) => sum + a * a, 0) / 2);
    return raw.map((a) => (a * waveHeightM) / (4 * spread));
  }

  /** Phase of a wave at a point of the body frame, in radians. Wrapped, so it survives single precision. */
  phase(wave: SwellWave, point: Vec3, timeS: number): number {
    const shape = this.shape;
    let at: Vec3 = point;
    if (shape.kind === 'cylinder') {
      at = [Math.atan2(point[1], point[0]) * shape.radiusM, 0, point[2]];
    } else if (shape.kind === 'sphere') {
      const { up } = waterFrame(shape, point);
      at = [up[0] * shape.radiusM, up[1] * shape.radiusM, up[2] * shape.radiusM];
    }
    return (dot(wave.k, at) - wave.omega * timeS) % (2 * Math.PI);
  }

  /**
   * Height of the water above mean sea level in metres, along the vertical through a point of the body frame.
   * This is the surface the renderer draws near the camera.
   */
  heightAt(point: Vec3, timeS: number, waveHeightM: number): number {
    const amplitudes = Swell.amplitudes(waveHeightM);
    const first = this.shape.kind === 'sphere' ? firstSwell(waterFrame(this.shape, point).up[2]) : 1;
    let height = 0;
    this.waves.forEach((wave, i) => {
      const a = amplitudes[i % WAVE_COUNT] * (wave.set === 0 ? first : Math.sqrt(1 - first * first));
      if (a === 0) return;
      const c = Math.cos(this.phase(wave, point, timeS));
      // The second term is Stokes' correction: sharper crests and flatter troughs as waves steepen.
      height += a * c + (Math.PI / wave.lengthM) * a * a * (2 * c * c - 1);
    });
    return height;
  }
}
