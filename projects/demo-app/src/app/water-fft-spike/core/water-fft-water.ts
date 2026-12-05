/* eslint-disable @typescript-eslint/no-explicit-any */
import {
  Fn, If, cameraPosition, clamp, cos, dot, float, length, max, min, mix, normalize, positionWorld, pow, sin,
  smoothstep, sub, texture, uniform, vec2, vec3,
} from 'three/tsl';
import { MeshBasicNodeMaterial, type DataTexture } from 'three/webgpu';
import type { HeightSource } from 'triangular-engine/lod-surface/core';
import type { IWaterSpectrum } from './water-fft-spectrum';
import { buildSpectrumWaveTable, type ISpectrumWave } from './water-fft-waves';
import { FAR_BLEND_FULL_M, FAR_BLEND_START_M } from './water-fft-far-field';
import { DETAIL_SLOPE_STORAGE_SCALE, DETAIL_TILE_METRES } from './water-fft-detail';

/**
 * The water itself: analytic waves that displace the mesh, and a material that shades three sources into one surface —
 * the resolved waves, the baked detail tile, and the far slope distribution.
 *
 * The shader's shape is the answer to the two problems the earlier spike had:
 *
 * - **Per-fragment cost.** Sixteen waves are summed for shading, not sixty-four, and each is skipped as soon as the
 *   pixel footprint cannot resolve it. The fine detail is two texture fetches. What was the dominant cost is now the
 *   cheapest part.
 * - **Distance.** Past {@link FAR_BLEND_START_M} the material crossfades to the far slope distribution, so fragment
 *   cost *falls* with distance instead of staying constant, and no tiled texture is sampled anywhere a repeat could be
 *   seen. The far regions drift as world-space noise, so they never repeat at all.
 *
 * Deep-water dispersion, the JONSWAP energy and the directional spread all come from {@link IWaterSpectrum}, so one
 * slider change moves the near waves, the detail and the far roughness together.
 */

/** Uniforms the page drives. The material and the CPU twin read one set, so they cannot disagree. */
export const WATER_FFT_UNIFORMS = {
  /** Seconds; the waves move with it. Tests freeze it. */
  time: uniform(0),
  /** 1: footprint and mesh-spacing filters on. 0: every wave at full weight (the aliasing control). */
  filter: uniform(1),
  /** 1: slope variance the filter removed widens the glint. 0: it is dropped (the colour-step control). */
  transfer: uniform(1),
  /** Radians per pixel, vertical. Sizes the shading footprint. */
  pixelAngle: uniform(0.001),
  /** Target mesh cell size in pixels; sizes the vertex-stage filter the way the LOD selector sizes cells. */
  cellPixels: uniform(4),
  /** Metres the detail tile has scrolled, XZ. */
  detailScroll: uniform(vec2(0, 0)),
  /** How strongly the detail tile shows; 0 is off. */
  detailStrength: uniform(1),
  /** Total slope variance the wave table carries, so the far field can borrow its roughness. */
  farRoughness: uniform(0.1),
  /** Slope variance the baked detail tile carries, so the glint keeps its width when the tile fades out. */
  detailSlopeVariance: uniform(0.01),
  /** How strongly drifting calm regions vary the far roughness; 0 makes the far water uniform. */
  slickStrength: uniform(1),
  /** Unit wind direction, XZ, for the slick drift. */
  wind: uniform(vec2(0, -1)),
} as const;

/** Slope variance below which the glint needs no widening. */
const NEGLIGIBLE_SLOPE_VARIANCE = 2e-5;

/** Slope variance of ripples finer than the detail tile, so even flat water has a glint with a width. */
const BASE_SLOPE_VARIANCE = 0.004;

/** Fixed sun direction (towards the sun): low and ahead of the default camera, so the glint is in view. */
const SUN_DIRECTION = [0.4, 0.35, -0.85] as const;

/** Sun glint strength. */
const GLINT_SCALE = 1.6;

/** Schlick F0 for water. */
const WATER_F0 = 0.02;

/** Deep water, lit by nothing but the sky gradient below. */
const DEEP_WATER = [0.039, 0.165, 0.235] as const;

/** Horizon sky colour the Fresnel term reflects. */
const SKY_COLOUR = [0.66, 0.78, 0.85] as const;

/** Footprint/wavelength ratio where a wave starts to fade, and where it is gone (2.9 and 1.4 pixels per wavelength). */
const FOOTPRINT_FADE_START = 0.35;
const FOOTPRINT_FADE_END = 0.7;

/** A wave is dropped in the vertex stage below this many cells per wavelength. */
const SPACING_WAVES_PER_CELL = 4;

/** Second scale of the detail tile, so two sizes break the tile's lockstep. */
const DETAIL_SECOND_SCALE = 3.7;

/** Rotation, radians, of the second detail sample, so the two do not scroll together. */
const DETAIL_SECOND_ROTATION = 2.4;

/** Weight of the finer detail copy. */
const DETAIL_SECOND_WEIGHT = 0.45;

/** Wind drift of the far slick regions, m/s. */
const SLICK_DRIFT_MS = 6.5;

/** World-space period of the far slope noise, metres. Large enough to read as swell, small enough to see structure. */
const FAR_NOISE_PERIOD_M = 1400;

/** Squash of the far noise along the wind, so the far slope runs downwind instead of forming round blobs. */
const FAR_NOISE_STRETCH = 0.35;

/** Finite-difference step of the far slope noise, in noise-space units. */
const FAR_NOISE_STEP = 0.08;

/** Gain on the far slope noise, tuned so its slope magnitude matches the spectrum's unresolved roughness. */
const FAR_NOISE_GAIN = 0.55;

/** The three slick octaves: periods in metres and weights, summing to one. Mirrors `SLICK_OCTAVES` on the CPU. */
const SLICK_OCTAVES = [
  { periodM: 6300, weight: 0.55 },
  { periodM: 2700, weight: 0.3 },
  { periodM: 1100, weight: 0.15 },
] as const;

/** x^5 by multiplication: a `pow` with a constant exponent costs a log and an exp. */
function fifthPower(x: any): any {
  const squared = x.mul(x);
  return squared.mul(squared).mul(x);
}

/** Metres per pixel at a world position, estimated from camera distance. */
function pixelFootprint(position: any): any {
  return length(sub(position, cameraPosition)).mul(WATER_FFT_UNIFORMS.pixelAngle);
}

/** Mesh spacing at a world position: the LOD selector's target cell size, in metres. */
function meshSpacing(position: any): any {
  return pixelFootprint(position).mul(WATER_FFT_UNIFORMS.cellPixels);
}

/** Phase of one wave at a position node. */
function wavePhase(position: any, wave: ISpectrumWave): any {
  const k = (2 * Math.PI) / wave.wavelengthM;
  return dot(vec2(position.x, position.z), vec2(wave.dirX, wave.dirZ))
    .mul(k)
    .add(wave.phase)
    .sub(WATER_FFT_UNIFORMS.time.mul(wave.angularSpeed));
}

/** Height weight of one wave from the mesh spacing: 1 at four cells per wavelength or more, 0 at two or fewer. */
function spacingWeight(spacing: any, wave: ISpectrumWave): any {
  const weight = smoothstep(
    spacing.mul(SPACING_WAVES_PER_CELL),
    spacing.mul(SPACING_WAVES_PER_CELL * 2),
    float(wave.wavelengthM),
  );
  return mix(float(1), weight, WATER_FFT_UNIFORMS.filter);
}

/**
 * Total slope variance the wave table carries, dimensionless. The material needs it for the glint width when the
 * footprint filter has removed almost everything, and the CPU twin needs it to answer the same question off-GPU.
 */
export function waveSlopeVariance(waves: readonly ISpectrumWave[]): number {
  return waves.reduce((total, wave) => {
    const k = (2 * Math.PI) / wave.wavelengthM;
    return total + 0.5 * (wave.amplitudeM * k) ** 2;
  }, 0);
}

/**
 * A `HeightSource` for `<flatTerrain>`: the analytic waves only. The detail tile is shading-only and the far field is
 * flat on purpose, so the mesh displacement is exactly the sum of the table — which is also what makes the CPU twin
 * equal to the drawn surface up to the waves the mesh cannot carry.
 */
export function createWaterFftSource(spectrum: IWaterSpectrum): HeightSource {
  const waves = buildSpectrumWaveTable(spectrum);
  const boundM = waves.reduce((sum, wave) => sum + wave.amplitudeM, 0);
  return {
    // `HeightSourceId` is a closed union; 'bumps' is its analytic id, and lod-surface keys nothing on it for planes.
    id: 'bumps',
    boundM,
    heightAt(x, _y, z) {
      const t = WATER_FFT_UNIFORMS.time.value as number;
      let h = 0;
      for (const wave of waves) {
        const k = (2 * Math.PI) / wave.wavelengthM;
        h += wave.amplitudeM * Math.sin(k * (x * wave.dirX + z * wave.dirZ) + wave.phase - wave.angularSpeed * t);
      }
      return h;
    },
    heightNode(position) {
      return (Fn(() => {
        const spacing = meshSpacing(position);
        const h = float(0).toVar();
        for (const wave of waves) {
          const weight = spacingWeight(spacing, wave).toVar();
          If(weight.greaterThan(0), () => {
            h.addAssign(sin(wavePhase(position, wave)).mul(wave.amplitudeM).mul(weight));
          });
        }
        return h;
      }) as any)();
    },
    gradientNode(position) {
      return (Fn(() => {
        const spacing = meshSpacing(position);
        const g = vec3(0, 0, 0).toVar();
        for (const wave of waves) {
          const k = (2 * Math.PI) / wave.wavelengthM;
          const weight = spacingWeight(spacing, wave).toVar();
          If(weight.greaterThan(0), () => {
            g.addAssign(vec3(wave.dirX, 0, wave.dirZ).mul(cos(wavePhase(position, wave)).mul(wave.amplitudeM * k).mul(weight)));
          });
        }
        return g;
      }) as any)();
    },
  };
}

/** Drifting calm/rough regions of the far field, in the shader: the float-hash twin of `slickField`. */
function slickFieldNode(positionXZ: any): any {
  const base = positionXZ.sub(WATER_FFT_UNIFORMS.wind.mul(WATER_FFT_UNIFORMS.time.mul(SLICK_DRIFT_MS)));
  let value: any = float(0);
  for (const octave of SLICK_OCTAVES) {
    value = value.add(hashNoise2D(base.div(octave.periodM)).mul(octave.weight));
  }
  return clamp(value.mul(1.6).sub(0.3), 0, 1);
}

/** Smoothed value noise in the shader, the float-hash twin of `valueNoise2D`. */
function hashNoise2D(p: any): any {
  const i = p.floor();
  const f = p.fract();
  const u = f.mul(f).mul(float(3).sub(f.mul(2)));
  const a = hash2(i);
  const b = hash2(i.add(vec2(1, 0)));
  const c = hash2(i.add(vec2(0, 1)));
  const d = hash2(i.add(vec2(1, 1)));
  return a.mul(float(1).sub(u.x)).add(b.mul(u.x)).mul(float(1).sub(u.y))
    .add(c.mul(float(1).sub(u.x)).add(d.mul(u.x)).mul(u.y));
}

/** Float hash of a lattice point, in [0,1). */
function hash2(p: any): any {
  return p.dot(vec2(127.1, 311.7)).add(float(1)).sin().mul(43758.5453123).fract();
}

/**
 * The far surface's slope: directional value noise stretched along the wind, not the analytic table.
 *
 * The table cannot shade the far water. Sixteen sines are a lattice — at 20 km only the longest few survive the
 * footprint filter, and what is left reads as a regular diamond grid, which is precisely the repetition this page
 * exists to avoid. Noise has no period, so the far surface keeps the spectrum's roughness and the wind's direction
 * without ever showing a pattern.
 */
function farSlopeNode(positionXZ: any): any {
  const wind = WATER_FFT_UNIFORMS.wind;
  const perp = vec2(wind.y.negate(), wind.x);
  // Wind frame, squashed along the wind so the noise reads as waves running downwind rather than as blobs.
  const along = positionXZ.dot(wind).mul(FAR_NOISE_STRETCH);
  const across = positionXZ.dot(perp);
  const q = vec2(along, across).div(FAR_NOISE_PERIOD_M);
  const n0 = hashNoise2D(q);
  const nx = hashNoise2D(q.add(vec2(FAR_NOISE_STEP, 0)));
  const nz = hashNoise2D(q.add(vec2(0, FAR_NOISE_STEP)));
  // Finite-difference gradient in the wind frame, rotated back into world XZ.
  const gx = nx.sub(n0).div(FAR_NOISE_STEP).mul(FAR_NOISE_STRETCH);
  const gz = nz.sub(n0).div(FAR_NOISE_STEP);
  const scale = WATER_FFT_UNIFORMS.farRoughness.mul(FAR_NOISE_GAIN);
  return wind.mul(gx).add(perp.mul(gz)).mul(scale);
}

/**
 * The water material: Schlick Fresnel between deep water and the sky, plus a Blinn-Phong sun glint whose width comes
 * from the slope variance the pixel cannot resolve. That is the whole anti-aliasing rule — as detail fades, its slope
 * goes into the glint width instead of vanishing, so the mean colour holds as the camera pulls back and no band
 * appears.
 */
export function createWaterFftMaterial(spectrum: IWaterSpectrum, detailTexture: DataTexture): MeshBasicNodeMaterial {
  const waves = buildSpectrumWaveTable(spectrum);
  const totalWaveSlope = waveSlopeVariance(waves);
  const material = new MeshBasicNodeMaterial();
  const view = normalize(sub(cameraPosition, positionWorld));
  const sun = normalize(vec3(...SUN_DIRECTION));
  const half = normalize(view.add(sun));
  const sunFresnel = fifthPower(float(1).sub(clamp(dot(half, view), 0, 1))).mul(1 - WATER_F0).add(WATER_F0);
  const sky = vec3(...SKY_COLOUR);
  const deepWater = vec3(...DEEP_WATER);

  const result = (Fn(() => {
    const u = WATER_FFT_UNIFORMS;
    const distance = length(sub(positionWorld, cameraPosition));
    const far = smoothstep(float(FAR_BLEND_START_M), float(FAR_BLEND_FULL_M), distance);

    // Resolved slopes: the wave table, each wave gated by the pixel footprint in wavelengths.
    const footprint = pixelFootprint(positionWorld).toVar();
    const gradient = vec3(0, 0, 0).toVar();
    const lost = float(totalWaveSlope).toVar();
    for (const wave of waves) {
      const k = (2 * Math.PI) / wave.wavelengthM;
      const gate = footprint.div(wave.wavelengthM).mul(u.filter);
      const slope = wave.amplitudeM * k;
      If(gate.lessThan(FOOTPRINT_FADE_END), () => {
        const crest = cos(wavePhase(positionWorld, wave)).mul(slope).toVar();
        If(gate.lessThan(FOOTPRINT_FADE_START), () => {
          gradient.addAssign(vec3(wave.dirX, 0, wave.dirZ).mul(crest));
          lost.subAssign(0.5 * slope * slope);
        }).Else(() => {
          const weight = float(1).sub(smoothstep(FOOTPRINT_FADE_START, FOOTPRINT_FADE_END, gate));
          gradient.addAssign(vec3(wave.dirX, 0, wave.dirZ).mul(crest.mul(weight)));
          lost.subAssign(weight.mul(weight).mul(0.5 * slope * slope));
        });
      });
    }

    // Fine detail: two scales of the baked tile, faded out before the far field takes over.
    const nearWeight = float(1).sub(far).mul(u.detailStrength);
    const uvA = vec2(positionWorld.x, positionWorld.z).div(DETAIL_TILE_METRES).add(u.detailScroll);
    const cosR = Math.cos(DETAIL_SECOND_ROTATION);
    const sinR = Math.sin(DETAIL_SECOND_ROTATION);
    const uvB = vec2(
      positionWorld.x.mul(cosR).sub(positionWorld.z.mul(sinR)),
      positionWorld.x.mul(sinR).add(positionWorld.z.mul(cosR)),
    ).div(DETAIL_TILE_METRES * DETAIL_SECOND_SCALE).add(u.detailScroll.mul(1.7));
    const detailA = texture(detailTexture, uvA);
    const detailB = texture(detailTexture, uvB);
    const detailSlope = vec2(
      detailA.x.add(detailB.x.mul(DETAIL_SECOND_WEIGHT)),
      detailA.y.add(detailB.y.mul(DETAIL_SECOND_WEIGHT)),
    ).div(DETAIL_SLOPE_STORAGE_SCALE).mul(nearWeight);

    // Far field: past the blend the shading slope is world-space noise, not the table. The table's sixteen sines are
    // a lattice when only the longest survive the footprint filter, and that lattice is exactly the repetition this
    // page exists to avoid. Noise has no period, so the far water keeps the spectrum's roughness and the wind's
    // direction and never shows a pattern.
    const slick = slickFieldNode(vec2(positionWorld.x, positionWorld.z));
    const farSlope = farSlopeNode(vec2(positionWorld.x, positionWorld.z));
    const meanSlope = mix(vec2(gradient.x, gradient.z), farSlope, far).add(detailSlope);
    const variance = lost
      .add(BASE_SLOPE_VARIANCE)
      .add(u.detailSlopeVariance.mul(far).mul(mix(float(1.25), float(0.65), slick.mul(u.slickStrength))));

    // Widened glint: the anti-aliasing rule, and why no colour step appears at the crossfade.
    const exponent = float(2).div(max(variance, float(NEGLIGIBLE_SLOPE_VARIANCE))).sub(2).max(1);
    const normal = normalize(vec3(meanSlope.x.negate(), 1, meanSlope.y.negate()));
    const facing = clamp(dot(view, normal), 0, 1);
    const fresnel = fifthPower(float(1).sub(facing)).mul(1 - WATER_F0).add(WATER_F0);
    const lambert = max(dot(normal, sun), 0);
    const glint = pow(max(dot(normal, half), 0), exponent)
      .mul(exponent.add(2).div(8 * Math.PI))
      .mul(sunFresnel)
      .mul(lambert)
      .mul(GLINT_SCALE);
    return min(mix(deepWater.mul(float(0.55).add(lambert.mul(0.45))), sky, fresnel as any).add(glint), vec3(1));
  }) as any)();

  material.colorNode = result;
  material.wireframe = false;
  return material;
}
