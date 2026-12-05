import {
  CASCADE_COUNT,
  CASCADE_LENGTHS_M,
  CASCADE_SIZE,
  type IOceanSpectrum,
} from './ocean-spectrum';

/**
 * The reference ocean's wave field, in one place: the per-frame mode evolution and the 2D inverse transform, both
 * ported from `directed-ocean` (compute.js evolve + webgl.js Stockham passes, MIT). The TypeScript here is the
 * specification the shader mirrors and the CPU twin gameplay can sample; the numbers are theirs.
 *
 * Buffer layout, identical to theirs: `(re, im)` complex pairs as `vec4(hRe, hIm, dRe, dIm)`, where the second pair
 * carries `-i·h·û` and so encodes both horizontal displacement components after the transform.
 */

/** Cells per cascade. */
const AREA = CASCADE_SIZE * CASCADE_SIZE;

/** Half a patch: the offset Step 1 of their Stockham pass reads at. */
const HALF = CASCADE_SIZE / 2;

/** Full turn. */
const TAU = 2 * Math.PI;

/** Gravity, m/s². */
const GRAVITY = 9.81;

/** Stages of the radix-2 transform per axis. */
export const IFFT_STAGES = 7;

/**
 * Their standing-wave damping: the imaginary part of the phase is multiplied by this, so opposite wave vectors do not
 * perfectly cancel and the surface keeps a little counter-propagating chop.
 */
const STANDING_WAVE_DAMPING = 0.94;

/** Relaxation bounds, seconds, for how fast the modes follow a slider change. */
const RESPONSE_MIN_S = 0.45;
const RESPONSE_MAX_S = 14;

/** The `8 / ω` relaxation constant they use, matching the response bounds above. */
const RESPONSE_CONSTANT = 8;

/**
 * Their horizontal-displacement weight, which sharpens crests. The foam pass builds its Jacobian from the *chopped*
 * tangents, so the surface shading and the crest detection must use the same number; it lives here so they cannot drift.
 */
export const CHOP = 1.35;

/** Their foam advection speed along the wind, m/s. */
export const FOAM_ADVECT_MS = 1.35;

/** Their foam-trail lifetime, seconds, the time constant of the exponential decay. */
export const FOAM_DECAY_S = 1.9;

/** Their downwind gate: crests whose normal does not face downwind leave no trail. */
export const DOWNWIND_RANGE = 0.2;

/** One frame's wave field for one cascade, laid out as the transform expects. */
export interface ICascadeField {
  /** `Float32Array` of `N² · 4`. */
  readonly data: Float32Array;
  readonly lengthM: number;
}

/** The whole field: one buffer per cascade. */
export type OceanField = readonly ICascadeField[];

/** Complex multiply, their `mul()`. */
function cmul(ax: number, ay: number, bx: number, by: number): [number, number] {
  return [ax * bx - ay * by, ax * by + ay * bx];
}

/**
 * Advances one cascade's modes to time `t` and packs them for the transform, exactly as their `evolve` kernel does:
 * smooth toward the target spectrum, rotate by the deep-water phase with the standing-wave damping, and carry the
 * horizontal displacement as `-i·h·û`.
 *
 * `modes` is mutated in place, so a caller that keeps it between frames gets their wind-up behaviour: a slider change
 * relaxes over `8/ω` seconds rather than snapping.
 */
export function evolveCascade(
  spectrum: IOceanSpectrum,
  band: number,
  modes: Float32Array,
  deltaS: number,
  timeS: number,
): Float32Array {
  const out = new Float32Array(AREA * 4);
  const lengthM = CASCADE_LENGTHS_M[band];
  const dk = TAU / lengthM;
  for (let i = 0; i < AREA; i++) {
    const cell = i % CASCADE_SIZE;
    const row = Math.floor(i / CASCADE_SIZE);
    const sx = cell >= CASCADE_SIZE / 2 ? cell - CASCADE_SIZE : cell;
    const sz = row >= CASCADE_SIZE / 2 ? row - CASCADE_SIZE : row;
    const kx = sx * dk;
    const kz = sz * dk;
    const km = Math.hypot(kx, kz);
    const omega = Math.sqrt(GRAVITY * km);
    const response = Math.min(RESPONSE_MAX_S, Math.max(RESPONSE_MIN_S, RESPONSE_CONSTANT / Math.max(omega, 0.01)));
    const blend = 1 - Math.exp(-deltaS / response);
    const dx = spectrum.amplitudes[i * 4];
    const dy = spectrum.amplitudes[i * 4 + 1];
    const dz = spectrum.amplitudes[i * 4 + 2];
    const dw = spectrum.amplitudes[i * 4 + 3];
    // Their `a = mix(modes[i], desired[i], …)`, kept in the persistent buffer. The *mixed* value is what rotates below,
    // exactly as theirs does; using the pre-mix one would put a frame of lag in the evaporation.
    modes[i * 4] += (dx - modes[i * 4]) * blend;
    modes[i * 4 + 1] += (dy - modes[i * 4 + 1]) * blend;
    modes[i * 4 + 2] += (dz - modes[i * 4 + 2]) * blend;
    modes[i * 4 + 3] += (dw - modes[i * 4 + 3]) * blend;

    const aR = modes[i * 4];
    const aI = modes[i * 4 + 1];
    const bR = modes[i * 4 + 2];
    const bI = modes[i * 4 + 3];
    // phase = (cos, -sin·damping): a rotation with a touch of counter-propagating energy left in.
    const phaseR = Math.cos(omega * timeS);
    const phaseI = -Math.sin(omega * timeS) * STANDING_WAVE_DAMPING;
    const [pR, pI] = cmul(aR, aI, phaseR, phaseI);
    const [qR, qI] = cmul(bR, bI, phaseR, phaseI);
    // Their `h = mul(a.xy,phase) + mul(a.zw,phase)*(1,-1)`. The `.zw` pair is the conjugate partner sitting at the
    // mirrored wave vector (the spectrum writes it there), so its contribution is conjugated: real parts add, imaginary
    // parts cancel. Adding both halves is what makes the surface hermitian — and what sets its amplitude.
    const hR = pR + qR;
    const hI = pI - qI;
    // Their `waves[i] = vec4(h, plusI*unit.x - h*unit.y)` with `plusI = (-h.y, h.x)`: the second pair is the horizontal
    // displacement, `-i·h·û`, which the surface unpacks as the X and Z axes.
    const unitX = km > 1e-5 ? kx / km : 0;
    const unitY = km > 1e-5 ? kz / km : 0;
    out[i * 4] = hR;
    out[i * 4 + 1] = hI;
    out[i * 4 + 2] = -hI * unitX - hR * unitY;
    out[i * 4 + 3] = hR * unitX - hI * unitY;
  }
  return out;
}

/**
 * One Stockham pass, their `fftFS` transliterated. Writes the whole `N × N` buffer; `span` doubles every stage and
 * `vertical` selects the axis. Exported so the shader and the CPU twin can be checked against one another.
 */
export function stockhamPass(
  source: Float32Array,
  destination: Float32Array,
  span: number,
  vertical: boolean,
): void {
  const step2 = span * 2;
  for (let row = 0; row < CASCADE_SIZE; row++) {
    for (let col = 0; col < CASCADE_SIZE; col++) {
      const index = vertical ? row : col;
      const block = Math.floor(index / step2);
      const j = index - block * step2;
      const k = j >= span ? j - span : j;
      const in0 = block * span + k;
      const in1 = in0 + HALF;
      const p0 = vertical ? in0 * CASCADE_SIZE + col : row * CASCADE_SIZE + in0;
      const p1 = vertical ? in1 * CASCADE_SIZE + col : row * CASCADE_SIZE + in1;
      const outIndex = row * CASCADE_SIZE + col;
      const angle = (TAU * k) / step2;
      const twR = Math.cos(angle);
      const twI = Math.sin(angle);
      const [r1x, r1y] = cmul(source[p1 * 4], source[p1 * 4 + 1], twR, twI);
      const [r2x, r2y] = cmul(source[p1 * 4 + 2], source[p1 * 4 + 3], twR, twI);
      const sign = j >= span ? -1 : 1;
      destination[outIndex * 4] = source[p0 * 4] + sign * r1x;
      destination[outIndex * 4 + 1] = source[p0 * 4 + 1] + sign * r1y;
      destination[outIndex * 4 + 2] = source[p0 * 4 + 2] + sign * r2x;
      destination[outIndex * 4 + 3] = source[p0 * 4 + 3] + sign * r2y;
    }
  }
}

/**
 * The full 2D inverse transform: seven horizontal passes then seven vertical ones, ping-ponging between two buffers,
 * exactly the order their WebGL2 fallback runs. Returns the real spatial field, one `vec4` per cell.
 */
export function inverseTransform(waves: Float32Array): Float32Array {
  // Copy the input: the ping-pong would otherwise write a later stage back over the caller's array, so a caller that
  // sampled its own modes after the transform would read transformed data.
  let source: Float32Array = waves.slice();
  let destination: Float32Array = new Float32Array(waves.length);
  for (let stage = 0; stage < IFFT_STAGES; stage++) {
    stockhamPass(source, destination, 1 << stage, false);
    [source, destination] = [destination, source];
  }
  for (let stage = 0; stage < IFFT_STAGES; stage++) {
    stockhamPass(source, destination, 1 << stage, true);
    [source, destination] = [destination, source];
  }
  return source;
}

/** Reads the real height at a texel with the wrap the periodic patch has. */
export function heightAtTexel(spatial: Float32Array, x: number, z: number): number {
  const mask = CASCADE_SIZE - 1;
  return spatial[(((z & mask) * CASCADE_SIZE + (x & mask)) * 4)];
}

/**
 * Bilinear height at a world position for one cascade, in metres. The patch repeats every `lengthM`, which is what
 * makes a cascade a tile; the material fades each one before its repeat could be seen.
 */
export function sampleHeightM(spatial: Float32Array, lengthM: number, x: number, z: number): number {
  const u = (((x / lengthM) % 1) + 1) % 1;
  const v = (((z / lengthM) % 1) + 1) % 1;
  const fx = u * CASCADE_SIZE;
  const fz = v * CASCADE_SIZE;
  const x0 = Math.floor(fx);
  const z0 = Math.floor(fz);
  const tx = fx - x0;
  const tz = fz - z0;
  const h00 = heightAtTexel(spatial, x0, z0);
  const h10 = heightAtTexel(spatial, x0 + 1, z0);
  const h01 = heightAtTexel(spatial, x0, z0 + 1);
  const h11 = heightAtTexel(spatial, x0 + 1, z0 + 1);
  return (h00 * (1 - tx) + h10 * tx) * (1 - tz) + (h01 * (1 - tx) + h11 * tx) * tz;
}

/**
 * Direct inverse transform at one point, the reference the Stockham passes are measured against in the spec. `O(N²)`
 * per sample, so it is only ever called from tests.
 */
export function directHeight(waves: Float32Array, x: number, z: number): number {
  let total = 0;
  for (let row = 0; row < CASCADE_SIZE; row++) {
    for (let col = 0; col < CASCADE_SIZE; col++) {
      const sx = col >= CASCADE_SIZE / 2 ? col - CASCADE_SIZE : col;
      const sz = row >= CASCADE_SIZE / 2 ? row - CASCADE_SIZE : row;
      const angle = (TAU * (sx * x + sz * z)) / CASCADE_SIZE;
      const c = Math.cos(angle);
      const s = Math.sin(angle);
      const aR = waves[(row * CASCADE_SIZE + col) * 4];
      const aI = waves[(row * CASCADE_SIZE + col) * 4 + 1];
      // Inverse transform: sum a·e^{+iθ}; conjugate symmetry makes the imaginary parts cancel.
      total += aR * c - aI * s;
    }
  }
  return total;
}

/** Foam after one step: the trail, plus the crest term on its own so a test can tell the two apart. */
export interface ICascadeFoam {
  /** The advected, decayed trail, one value per texel, row-major. */
  readonly foam: Float32Array;
  /** The crest term before the decay `max`, one value per texel. */
  readonly crest: Float32Array;
}

/** Clamped smoothstep, the CPU twin of the shader's. */
function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * One cascade's foam step, their `surface` kernel's crest/`sampleFoam` half: find where the chopped surface compresses
 * its own footprint, keep that on crests facing downwind, then advect the previous frame's trail 1.35 m/s downwind and
 * let it decay with the `1.9 s` time constant. `spatial` is the inverse-transformed field.
 *
 * Exported as the specification the GPU foam pass mirrors, and so its gates can run without a GPU.
 */
export function foamCascade(
  spatial: Float32Array,
  band: number,
  previous: Float32Array,
  windX: number,
  windZ: number,
  deltaS: number,
): ICascadeFoam {
  const mask = CASCADE_SIZE - 1;
  const derivative = (0.5 * CASCADE_SIZE) / CASCADE_LENGTHS_M[band];
  const foam = new Float32Array(AREA);
  const crest = new Float32Array(AREA);
  const decay = Math.exp(-deltaS / FOAM_DECAY_S);
  // Their `shift = -p.wind * 1.35 * p.dt * N / p.lengths[band]`, in texels. Because the tap reads the *upwind* origin,
  // the trail itself moves along the wind vector.
  const shiftX = (-windX * FOAM_ADVECT_MS * deltaS * CASCADE_SIZE) / CASCADE_LENGTHS_M[band];
  const shiftZ = (-windZ * FOAM_ADVECT_MS * deltaS * CASCADE_SIZE) / CASCADE_LENGTHS_M[band];
  const texel = (x: number, z: number, channel: number): number =>
    spatial[((((z & mask) * CASCADE_SIZE) + (x & mask)) * 4) + channel];
  const previousAt = (x: number, z: number): number => previous[((z & mask) * CASCADE_SIZE) + (x & mask)];

  for (let z = 0; z < CASCADE_SIZE; z++) {
    for (let x = 0; x < CASCADE_SIZE; x++) {
      // Their `ex = (spatial(x+1).zxw - spatial(x-1).zxw) * vec3(CHOP,1,CHOP) * deriv`.
      const exX = (texel(x + 1, z, 2) - texel(x - 1, z, 2)) * CHOP * derivative;
      const exY = (texel(x + 1, z, 0) - texel(x - 1, z, 0)) * derivative;
      const exZ = (texel(x + 1, z, 3) - texel(x - 1, z, 3)) * CHOP * derivative;
      const ezX = (texel(x, z + 1, 2) - texel(x, z - 1, 2)) * CHOP * derivative;
      const ezY = (texel(x, z + 1, 0) - texel(x, z - 1, 0)) * derivative;
      const ezZ = (texel(x, z + 1, 3) - texel(x, z - 1, 3)) * CHOP * derivative;
      const tangentXx = 1 + exX;
      const tangentXz = exZ;
      const tangentZx = ezX;
      const tangentZz = 1 + ezZ;
      // Their `normalize(cross(tangentZ, tangentX))`.
      const normalX = ezY * tangentXz - tangentZz * exY;
      const normalY = tangentZz * tangentXx - tangentZx * tangentXz;
      const normalZ = tangentZx * exY - ezY * tangentXx;
      const normalLength = Math.hypot(normalX, normalY, normalZ) || 1;
      const downwind = smoothstep(0, DOWNWIND_RANGE, (normalX * windX + normalZ * windZ) / normalLength);
      // The Jacobian's collapsed axis: how much the surface squeezes its own footprint here.
      const mean = 0.5 * (tangentXx + tangentZz);
      const gap = 0.5 * (tangentXx - tangentZz);
      const squeeze = mean - Math.sqrt(Math.max(gap * gap + tangentZx * tangentXz, 0));
      const crestHere = Math.min(1, Math.max(0, 1 - squeeze)) * downwind;

      // Bilinear tap of the previous trail at the advected position, wrapped the way their `idx` wraps.
      const px = x + shiftX;
      const pz = z + shiftZ;
      const wrappedX = px - Math.floor(px / CASCADE_SIZE) * CASCADE_SIZE;
      const wrappedZ = pz - Math.floor(pz / CASCADE_SIZE) * CASCADE_SIZE;
      const x0 = Math.floor(wrappedX);
      const z0 = Math.floor(wrappedZ);
      const fx = wrappedX - x0;
      const fz = wrappedZ - z0;
      const a = previousAt(x0, z0) * (1 - fx) + previousAt(x0 + 1, z0) * fx;
      const b = previousAt(x0, z0 + 1) * (1 - fx) + previousAt(x0 + 1, z0 + 1) * fx;
      const previousHere = a * (1 - fz) + b * fz;

      const index = z * CASCADE_SIZE + x;
      crest[index] = crestHere;
      foam[index] = Math.max(crestHere, previousHere * decay);
    }
  }
  return { foam, crest };
}
