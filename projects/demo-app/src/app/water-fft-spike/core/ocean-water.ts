/* eslint-disable @typescript-eslint/no-explicit-any */
import {
  Fn, cameraPosition, clamp, dot, float, floor, fract, length, max, min, mix, normalize, positionWorld, pow,
  smoothstep, sub, texture, uniform, vec2, vec3,
} from 'three/tsl';
import type { DataTexture } from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import type { HeightSource } from 'triangular-engine/lod-surface/core';
import { CASCADE_COUNT, CASCADE_LENGTHS_M, CASCADE_SIZE } from './ocean-spectrum';
import { CHOP } from './ocean-field';
import { FAR_BLEND_FULL_M, FAR_BLEND_START_M } from './water-fft-far-field';

/**
 * The reference surface, shaded from the per-frame GPU field: the same three cascades, the same finite-difference
 * slopes from neighbouring texels that their `surfaceFS` takes, the same chop. Only two things are added, because a
 * 100 km lod-surface plane needs them and their 1 km grid never did:
 *
 * - each cascade fades out before its own patch size could read as a repeat;
 * - past the last cascade the slope becomes the drifting world-space noise field, so the far water has no period.
 */

/** Cells in one cascade. */
const AREA = CASCADE_SIZE * CASCADE_SIZE;

/** Fixed-point iterations of `q = world - displacement(q)` used to find the displaced height; theirs runs four. */
const DISPLACEMENT_ITERATIONS = 2;

/** Uniforms the shader reads; the page writes them. */
export const OCEAN_WATER_UNIFORMS = {
  /** Slope variance the far field stands in for, so the glint keeps a width once the cascades are gone. */
  farRoughness: uniform(0.1),
  /** How strongly the drifting calm regions vary the far roughness. */
  slickStrength: uniform(1),
  /** Unit wind direction, XZ. */
  wind: uniform(vec2(0, -1)),
  /** 1: cascade distance fades on. 0: every cascade at full weight (the repeat control). */
  fade: uniform(1),
  /** Their `p.foam`: scales the whitecaps, so foam can be toggled for comparison. */
  foam: uniform(1),
} as const;

/** Slope variance of ripples finer than the finest cascade, so the glint always has a floor. */
const BASE_SLOPE_VARIANCE = 0.004;

/**
 * Distance at which a cascade has fully faded, as a multiple of its own patch size. Above ~6 patches the tile's repeat
 * is not resolvable at the pixel density the cascade is still contributing at, which is the same trade the reference
 * makes with its 1 km grid.
 */
const CASCADE_FADE_PATCHES = 6;

/** Fraction of {@link CASCADE_FADE_PATCHES} where the fade starts; the rest is a smoothstep. */
const CASCADE_FADE_START_FRACTION = 0.55;

/** Fixed sun direction, towards the sun. */
const SUN_DIRECTION = [0.4, 0.35, -0.85] as const;

/** Sun glint strength. */
const GLINT_SCALE = 1.6;

/** Schlick F0 for water. */
const WATER_F0 = 0.02;

/** Deep water base, and the sky the surface reflects: darker overhead, paler toward the horizon. */
const DEEP_WATER = [0.039, 0.165, 0.235] as const;
const ZENITH_SKY = [0.42, 0.60, 0.75] as const;
const HORIZON_SKY = [0.70, 0.79, 0.86] as const;

/** How much of the sun glint survives past the far blend; at grazing angles it otherwise covers the whole screen. */
const FAR_GLINT_SCALE = 0.22;

/** Distance band, metres, over which the far slope noise fades out because it is below a pixel and aliases. */
const FAR_SLOPE_FADE_START_M = 8000;
const FAR_SLOPE_FADE_END_M = 30_000;

/** Brightness swing the drifting slick gives the reflected sky, which is what a sea reads as from altitude. */
const SLICK_SKY_LO = 0.84;
const SLICK_SKY_HI = 1.08;

/** Aerial perspective: distance band, metres, and mix, over which the far water melts into the page's sky colour. */
const HAZE_START_M = 20_000;
const HAZE_END_M = 70_000;
const HAZE_MAX = 0.65;
const HAZE_COLOUR = [0.663, 0.784, 0.855] as const;

/** Their foam pattern: two world-space scales, metres, and how fast the pattern drifts with the wind. */
const FOAM_MACRO_SCALE_M = 22;
const FOAM_FINE_SCALE_M = 7.5;
const FOAM_PATTERN_DRIFT_PER_S = 0.035;

/** Their `compositeFoam` weights: how much macro web and fine bubbles each contribute to the breakup mask. */
const FOAM_MACRO_WEIGHT = 0.56;
const FOAM_FINE_WEIGHT = 0.56;

/** Their crest mask thresholds: `smoothstep(0.11, 0.56, crest)`, then the pattern gate with the crest's own bias. */
const FOAM_CREST_LO = 0.11;
const FOAM_CREST_HI = 0.56;
const FOAM_PATTERN_LO = 0.15;
const FOAM_PATTERN_HI = 0.62;
const FOAM_PATTERN_CREST_BIAS = 0.48;

/** Their foam colour: `srgbToLinear(vec3(226, 238, 232) / 255)` in linear space, which is what the colour node wants. */
const FOAM_LINEAR = [0.761, 0.855, 0.807] as const;

/** World-space period of the far slope noise, metres. */
const FAR_NOISE_PERIOD_M = 1400;

/** Squash of the far noise along the wind. */
const FAR_NOISE_STRETCH = 0.35;

/** Finite-difference step of the far noise. */
const FAR_NOISE_STEP = 0.08;

/** Gain on the far noise. */
const FAR_NOISE_GAIN = 0.55;

/** Wind drift of the far calm regions, m/s. */
const SLICK_DRIFT_MS = 6.5;

/** The three slick octaves. */
const SLICK_OCTAVES = [
  { periodM: 6300, weight: 0.55 },
  { periodM: 2700, weight: 0.3 },
  { periodM: 1100, weight: 0.15 },
] as const;

/** x^5 by multiplication. */
function fifthPower(x: any): any {
  const squared = x.mul(x);
  return squared.mul(squared).mul(x);
}

/** Linear index into the stacked field buffer. */
function cellIndex(band: number, row: any, col: any): any {
  return float(band * AREA).add(row.mul(CASCADE_SIZE)).add(col);
}

/**
 * Bilinear tap of the stacked field, one cascade: their `vec4(dispX·CHOP, height, dispZ·CHOP, foam)`, from the packed
 * `(h, displacement)` pair the evolve kernel writes. The patch repeats every {@link CASCADE_LENGTHS_M}[band], which is
 * why the material fades it before that repeat is visible.
 *
 * Foam rides in the field's second channel, which after the transform holds the (unused) imaginary height. Their surface
 * pass has a free `.w` for it because their layout is `(dispX, height, dispZ, foam)`; ours keeps the transform's layout
 * and reuses the dead channel instead of adding a fourth tap.
 */
function sampleField(
  field: any,
  band: number,
  worldX: any,
  worldZ: any,
): { height: any; dispX: any; dispZ: any; foam: any } {
  const lengthM = CASCADE_LENGTHS_M[band];
  const u = fract(worldX.div(lengthM)).mul(CASCADE_SIZE);
  const v = fract(worldZ.div(lengthM)).mul(CASCADE_SIZE);
  const x0 = floor(u);
  const z0 = floor(v);
  const tx = u.sub(x0);
  const tz = v.sub(z0).toVar();
  const col0 = x0.sub(floor(x0.div(CASCADE_SIZE)).mul(CASCADE_SIZE));
  const col1 = col0.add(1).sub(floor(col0.add(1).div(CASCADE_SIZE)).mul(CASCADE_SIZE));
  const row0 = z0.sub(floor(z0.div(CASCADE_SIZE)).mul(CASCADE_SIZE));
  const row1 = row0.add(1).sub(floor(row0.add(1).div(CASCADE_SIZE)).mul(CASCADE_SIZE));
  const a = field.element(cellIndex(band, row0, col0));
  const b = field.element(cellIndex(band, row0, col1));
  const c = field.element(cellIndex(band, row1, col0));
  const d = field.element(cellIndex(band, row1, col1));
  const blend = (va: any, vb: any, vc: any, vd: any): any =>
    va.mul(float(1).sub(tx)).add(vb.mul(tx)).mul(float(1).sub(tz))
      .add(vc.mul(float(1).sub(tx)).add(vd.mul(tx)).mul(tz));
  return {
    height: blend(a.x, b.x, c.x, d.x),
    // Their surface multiplies both displacement axes by CHOP; doing it at the tap keeps one definition of the weight.
    dispX: blend(a.z, b.z, c.z, d.z).mul(CHOP),
    dispZ: blend(a.w, b.w, c.w, d.w).mul(CHOP),
    // Already 0..1, so no CHOP and no other scaling.
    foam: blend(a.y, b.y, c.y, d.y),
  };
}

/** Distance fade for one cascade: full weight under half the fade distance, gone before its patch size repeats. */
function cascadeWeight(band: number, worldX: any, worldZ: any): any {
  const lengthM = CASCADE_LENGTHS_M[band];
  return mix(
    float(1).sub(smoothstep(
      float(lengthM * CASCADE_FADE_PATCHES * CASCADE_FADE_START_FRACTION),
      float(lengthM * CASCADE_FADE_PATCHES),
      length(sub(vec3(worldX, 0, worldZ), vec3(cameraPosition.x, 0, cameraPosition.z))),
    )),
    float(1),
    float(1).sub(OCEAN_WATER_UNIFORMS.fade),
  );
}

/**
 * Their `elevation()`: the height where the chopped surface actually sits. They solve `q = world - wave(q)` four times;
 * two land inside a texel at these patch sizes, and the difference is under a millimetre of silhouette.
 */
function cascadeHeight(field: any, band: number, worldX: any, worldZ: any): any {
  let qx = worldX;
  let qz = worldZ;
  for (let iteration = 0; iteration < DISPLACEMENT_ITERATIONS; iteration++) {
    const sample = sampleField(field, band, qx, qz);
    qx = worldX.sub(sample.dispX);
    qz = worldZ.sub(sample.dispZ);
  }
  return sampleField(field, band, qx, qz).height.mul(cascadeWeight(band, worldX, worldZ));
}

/**
 * Their `surface` kernel's tangent offsets, one cascade: `ex = (F(x+1) - F(x-1)) · vec3(CHOP,1,CHOP) · 0.5N/L`. Summed
 * over the cascades these are the slopes of the one surface the three layers add up to, so the normal can be built once.
 */
function cascadeTangent(field: any, band: number, worldX: any, worldZ: any): { dx: any; dz: any; weight: any } {
  const lengthM = CASCADE_LENGTHS_M[band];
  const texelM = lengthM / CASCADE_SIZE;
  const gain = (0.5 * CASCADE_SIZE) / lengthM;
  const lift = (sample: { height: any; dispX: any; dispZ: any }): any =>
    vec3(sample.dispX.mul(gain), sample.height.mul(gain), sample.dispZ.mul(gain));
  const dx = lift(sampleField(field, band, worldX.add(texelM), worldZ))
    .sub(lift(sampleField(field, band, worldX.sub(texelM), worldZ)));
  const dz = lift(sampleField(field, band, worldX, worldZ.add(texelM)))
    .sub(lift(sampleField(field, band, worldX, worldZ.sub(texelM))));
  return { dx, dz, weight: cascadeWeight(band, worldX, worldZ) };
}

/** Smoothed value noise, the float-hash twin of `valueNoise2D`. */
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

/** Float hash of a lattice point. */
function hash2(p: any): any {
  return p.dot(vec2(127.1, 311.7)).add(float(1)).sin().mul(43758.5453123).fract();
}

/** Drifting calm and rough regions of the far field. */
function slickFieldNode(positionXZ: any, timeS: any): any {
  const base = positionXZ.sub(OCEAN_WATER_UNIFORMS.wind.mul(timeS.mul(SLICK_DRIFT_MS)));
  let value: any = float(0);
  for (const octave of SLICK_OCTAVES) value = value.add(hashNoise2D(base.div(octave.periodM)).mul(octave.weight));
  return clamp(value.mul(1.6).sub(0.3), 0, 1);
}

/** The far surface's slope: directional world-space noise, which has no period to repeat. */
function farSlopeNode(positionXZ: any): any {
  const wind = OCEAN_WATER_UNIFORMS.wind;
  const perp = vec2(wind.y.negate(), wind.x);
  const q = vec2(positionXZ.dot(wind).mul(FAR_NOISE_STRETCH), positionXZ.dot(perp)).div(FAR_NOISE_PERIOD_M);
  const n0 = hashNoise2D(q);
  const gx = hashNoise2D(q.add(vec2(FAR_NOISE_STEP, 0))).sub(n0).div(FAR_NOISE_STEP).mul(FAR_NOISE_STRETCH);
  const gz = hashNoise2D(q.add(vec2(0, FAR_NOISE_STEP))).sub(n0).div(FAR_NOISE_STEP);
  return wind.mul(gx).add(perp.mul(gz)).mul(OCEAN_WATER_UNIFORMS.farRoughness.mul(FAR_NOISE_GAIN));
}

/**
 * Their `compositeFoam`, minus shoreline and hull: the crest mask from the field, gated by the pre-baked foam web at two
 * scales and two rotations. The pattern is what turns a whitecap into lace, and being world-space at two unrelated
 * scales it does not repeat with the cascades.
 *
 * The crest mask is faded with its own cascade, so foam disappears where the waves do instead of leaving a tile of
 * whitecaps behind at a few kilometres.
 */
function whitecapsNode(field: any, foamMap: DataTexture, worldX: any, worldZ: any, timeS: any): any {
  let crest: any = float(0);
  for (let band = 0; band < CASCADE_COUNT; band++) {
    const sample = sampleField(field, band, worldX, worldZ);
    crest = max(crest, sample.foam.mul(cascadeWeight(band, worldX, worldZ)));
  }
  const drift = OCEAN_WATER_UNIFORMS.wind.mul(timeS).mul(FOAM_PATTERN_DRIFT_PER_S);
  const macro = texture(foamMap, vec2(worldX, worldZ).div(FOAM_MACRO_SCALE_M).sub(drift)).r;
  // Their second tap is the same pattern rotated 30°, so the two scales cannot line up into a visible lattice.
  const rotated = vec2(worldX.mul(0.866).sub(worldZ.mul(0.5)), worldX.mul(0.5).add(worldZ.mul(0.866)));
  const fine = texture(foamMap, rotated.div(FOAM_FINE_SCALE_M).sub(drift.mul(1.6))).g;
  const pattern = clamp(macro.mul(FOAM_MACRO_WEIGHT).add(fine.mul(FOAM_FINE_WEIGHT)), 0, 1);
  const crestRaw = smoothstep(float(FOAM_CREST_LO), float(FOAM_CREST_HI), crest);
  return crestRaw
    .mul(smoothstep(
      float(FOAM_PATTERN_LO),
      float(FOAM_PATTERN_HI),
      pattern.add(crestRaw.mul(FOAM_PATTERN_CREST_BIAS)),
    ))
    .mul(OCEAN_WATER_UNIFORMS.foam);
}

/** A `HeightSource` for `<flatTerrain>` fed by the per-frame GPU field: the three cascades, summed and distance-faded. */
export function createOceanFieldSource(field: any): HeightSource {
  return {
    id: 'bumps',
    boundM: 6,
    heightAt() {
      // The GPU field is authoritative; the CPU twin is `cpuFieldFrame` for analytical callers. A gameplay query needs
      // the same field, so this deliberately returns calm rather than a number that would disagree with the screen.
      return 0;
    },
    heightNode(position) {
      return (Fn(() => {
        let h: any = float(0);
        for (let band = 0; band < CASCADE_COUNT; band++) {
          h = h.add(cascadeHeight(field, band, position.x, position.z));
        }
        return h;
      }) as any)();
    },
    gradientNode(position) {
      // The height slope only: the LOD mesh's vertex normal, which is relief for the geometry. The material builds the
      // lit normal from the full tangents, chop included.
      return (Fn(() => {
        let gx: any = float(0);
        let gz: any = float(0);
        for (let band = 0; band < CASCADE_COUNT; band++) {
          const tangent = cascadeTangent(field, band, position.x, position.z);
          gx = gx.add(tangent.dx.y.mul(tangent.weight));
          gz = gz.add(tangent.dz.y.mul(tangent.weight));
        }
        return vec3(gx, 0, gz);
      }) as any)();
    },
  };
}

/**
 * The water material: their cascade slopes and their whitecaps near, drifting noise far, Schlick Fresnel and a
 * variance-widened glint. `foamMap` is their pre-baked foam pattern, sampled twice at unrelated scales and fixed
 * rotations.
 */
export function createOceanFieldMaterial(field: any, timeS: any, foamMap: DataTexture): MeshBasicNodeMaterial {
  const material = new MeshBasicNodeMaterial();
  const view = normalize(sub(cameraPosition, positionWorld));
  const sun = normalize(vec3(...SUN_DIRECTION));
  const half = normalize(view.add(sun));
  const sunFresnel = fifthPower(float(1).sub(clamp(dot(half, view), 0, 1))).mul(1 - WATER_F0).add(WATER_F0);

  const result = (Fn(() => {
    const distance = length(sub(positionWorld, cameraPosition));
    const far = smoothstep(float(FAR_BLEND_START_M), float(FAR_BLEND_FULL_M), distance);

    let tangentX: any = vec3(1, 0, 0);
    let tangentZ: any = vec3(0, 0, 1);
    for (let band = 0; band < CASCADE_COUNT; band++) {
      const sample = cascadeTangent(field, band, positionWorld.x, positionWorld.z);
      tangentX = tangentX.add(sample.dx.mul(sample.weight));
      tangentZ = tangentZ.add(sample.dz.mul(sample.weight));
    }
    const slick = slickFieldNode(vec2(positionWorld.x, positionWorld.z), timeS);
    // The far field only carries a height slope, so it enters both tangents' Y component and no displacement. Past a
    // few kilometres that slope is below a pixel, where it aliases into banding, so it fades out and the drifting slick
    // (which is what a real sea shows from altitude) carries the contrast instead.
    const farSlope = farSlopeNode(vec2(positionWorld.x, positionWorld.z)).mul(far)
      .mul(float(1).sub(smoothstep(float(FAR_SLOPE_FADE_START_M), float(FAR_SLOPE_FADE_END_M), distance).mul(0.85)));
    tangentX = tangentX.add(vec3(0, farSlope.x, 0));
    tangentZ = tangentZ.add(vec3(0, farSlope.y, 0));
    // The cascades are gone past the far blend, so their slope becomes glint width, exactly as the earlier spike did.
    const variance = float(BASE_SLOPE_VARIANCE).add(
      OCEAN_WATER_UNIFORMS.farRoughness.mul(far).mul(far)
        .mul(mix(float(1.25), float(0.65), slick.mul(OCEAN_WATER_UNIFORMS.slickStrength))),
    );
    const exponent = float(2).div(max(variance, float(2e-5))).sub(2).max(1);
    // Their `normalize(cross(tangentZ, tangentX))`: the chop's own gradients steepen the crests, because compressed
    // horizontal displacement tips the tangents, not just the height.
    const normal = normalize(tangentZ.cross(tangentX));
    const facing = clamp(dot(view, normal), 0, 1);
    const fresnel = fifthPower(float(1).sub(facing)).mul(1 - WATER_F0).add(WATER_F0);
    const lambert = max(dot(normal, sun), 0);
    // Sky reflection by direction rather than one flat colour: the reflected ray's elevation picks the sky, so a tilted
    // normal reads as a change in brightness. Without this the far band is a single tone, because at grazing angles the
    // Fresnel term saturates and every slope reflects the same flat colour.
    const incident = view.negate().toVar();
    const reflected = incident.sub(normal.mul(dot(incident, normal).mul(2))).toVar();
    const sky = mix(vec3(...HORIZON_SKY), vec3(...ZENITH_SKY), clamp(reflected.y, 0, 1).pow(0.55));
    // Gusts on a real sea are patches of different roughness, so they read as patches of reflected sky. That is the only
    // large-scale structure left once the cascades have faded, and it drifts with the wind rather than tiling.
    const gust = mix(float(SLICK_SKY_LO), float(SLICK_SKY_HI), slick.mul(OCEAN_WATER_UNIFORMS.slickStrength));
    const skyTinted = sky.mul(gust);
    const glint = pow(max(dot(normal, half), 0), exponent)
      .mul(exponent.add(2).div(8 * Math.PI))
      .mul(sunFresnel)
      .mul(lambert)
      .mul(GLINT_SCALE)
      .mul(mix(float(1), float(FAR_GLINT_SCALE), far));
    const haze = smoothstep(float(HAZE_START_M), float(HAZE_END_M), distance).mul(HAZE_MAX);
    const shaded = mix(
      vec3(...DEEP_WATER).mul(float(0.55).add(lambert.mul(0.45))),
      skyTinted,
      fresnel as any,
    ).add(glint);
    // Their `mix(mix(baseColor, sheen, tint), foam, whitecaps)`: foam replaces the surface, it does not brighten it.
    const whitecaps = whitecapsNode(field, foamMap, positionWorld.x, positionWorld.z, timeS);
    const foamed = mix(shaded, vec3(...FOAM_LINEAR), whitecaps);
    // Aerial perspective, so a 100 km plane ends in atmosphere rather than in a hard edge with visible LOD rings.
    return min(mix(foamed, vec3(...HAZE_COLOUR), haze), vec3(1));
  }) as any)();

  material.colorNode = result;
  material.wireframe = false;
  return material;
}
