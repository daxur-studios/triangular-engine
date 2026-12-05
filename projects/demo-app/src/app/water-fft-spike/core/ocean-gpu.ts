/* eslint-disable @typescript-eslint/no-explicit-any */
import {
  Fn, clamp, cos, cross, exp, float, floor, instanceIndex, instancedArray, int, max, mix, normalize, select, sin,
  smoothstep, sqrt, uniform, vec2, vec3, vec4,
} from 'three/tsl';
import {
  CASCADE_COUNT,
  CASCADE_LENGTHS_M,
  CASCADE_SIZE,
  type IOceanSpectrum,
} from './ocean-spectrum';
import {
  CHOP, DOWNWIND_RANGE, FOAM_ADVECT_MS, FOAM_DECAY_S, IFFT_STAGES, evolveCascade, inverseTransform,
} from './ocean-field';

/**
 * The per-frame GPU wave field: their `evolve` kernel and their Stockham passes, translated to TSL compute so the
 * surface is solved every frame exactly as the reference does, not baked.
 *
 * Two deliberate differences from their compute.js, both forced by the port and both harmless:
 *
 * - **No shared memory.** Their WGSL fuses a whole 128-point row into one workgroup. TSL compute has no workgroup
 *   storage, so the transform runs as the same 14 Stockham passes their WebGL2 fallback uses, reading and writing a
 *   flat buffer. Same maths, same order, verified against a direct transform in `ocean-field.spec.ts`.
 * - **No texture array.** Their results land in a `texture_2d_array`; here they land in storage buffers the material
 *   reads with a bilinear tap, because a node material can bind a storage buffer in every stage.
 *
 * One more difference, and the only place a channel is repurposed: their surface pass writes foam into a `vec4` channel
 * (`(dispX, height, dispZ, foam)`). This port keeps the transform's own layout, where the second channel is the
 * imaginary height, which no stage reads after the transform. The foam pass writes there, so the material gets the crest
 * trail from taps it was already taking instead of a second set.
 */

/** Cells in one cascade. */
const AREA = CASCADE_SIZE * CASCADE_SIZE;

/** All three cascades in one buffer, so one dispatch covers the lot. */
const STACKED = AREA * CASCADE_COUNT;

/** Full turn. */
const TAU = 2 * Math.PI;

/** Uniforms the driver writes each frame. */
export const OCEAN_GPU_UNIFORMS = {
  /** Seconds since the previous frame, for the mode relaxation and the foam advection. */
  deltaS: uniform(0.016),
  /** Seconds of wave time. */
  timeS: uniform(0),
  /** 1 while the page animates; 0 freezes the field. */
  animate: uniform(1),
  /** Unit wind direction, XZ: the foam crest gate and its downwind advection. The page keeps it in step with the
   * material's copy, which drives the far-field drift. */
  wind: uniform(vec2(0, -1)),
} as const;

/** Handle on the field: the buffers, and the step that advances them. */
export interface IOceanFieldDriver {
  /** The storage node holding the current spatial field, as `vec4(hRe, foam, dRe, dIm)` per cell once a frame has run:
   * the transform leaves the imaginary height there and the foam pass overwrites it with the crest trail. */
  readonly spatial: any;
  /** The storage node holding the persistent modes, so a spectrum change relaxes instead of snapping. */
  readonly modes: any;
  /** Re-uploads the target spectrum. Call when a slider changes. */
  setSpectrum(spectrum: IOceanSpectrum): void;
  /** Advances and transforms the field. Called from the tick, before the render, so the frame sees this step. */
  step(renderer: { compute(node: unknown): void }): void;
}

/** Copies `Float32Array` data into a storage node's backing array. */
function upload(node: any, data: Float32Array): void {
  const target = node.value.array as Float32Array;
  target.set(data);
  node.value.needsUpdate = true;
}

/**
 * Builds the driver for a spectrum. The first call seeds both the target and the modes from the spectrum, so the
 * opening frame is their sea state rather than a fade-in from calm.
 */
export function createOceanFieldDriver(spectrum: IOceanSpectrum): IOceanFieldDriver {
  const target = instancedArray(STACKED, 'vec4') as any;
  const modes = instancedArray(STACKED, 'vec4') as any;
  const waves = instancedArray(STACKED, 'vec4') as any;
  const ping = instancedArray(STACKED, 'vec4') as any;

  /** `true` once the modes have been written from a spectrum; afterwards they are the evolve kernel's alone. */
  let seeded = false;

  /** Their `lengths[i / AREA]`, selected from a chain because a uniform array index is not portable in TSL. */
  const cascadeLength = (band: any): any =>
    select(
      band.lessThan(1),
      float(CASCADE_LENGTHS_M[0]),
      select(band.lessThan(2), float(CASCADE_LENGTHS_M[1]), float(CASCADE_LENGTHS_M[2])),
    );

  const evolve = Fn(() => {
    const i = int(instanceIndex).toVar();
    const cell = i.sub(i.div(AREA).mul(AREA)).toVar();
    const band = i.div(AREA).toVar();
    const x = cell.sub(cell.div(CASCADE_SIZE).mul(CASCADE_SIZE)).toVar();
    const z = cell.div(CASCADE_SIZE).toVar();
    const sx = select(x.greaterThanEqual(CASCADE_SIZE / 2), float(x).sub(CASCADE_SIZE), float(x)).toVar();
    const sz = select(z.greaterThanEqual(CASCADE_SIZE / 2), float(z).sub(CASCADE_SIZE), float(z)).toVar();
    const dk = float(TAU).div(cascadeLength(band));
    const kx = sx.mul(dk);
    const kz = sz.mul(dk);
    const km = sqrt(kx.mul(kx).add(kz.mul(kz))).toVar();
    const omega = sqrt(float(9.81).mul(km)).toVar();
    const response = max(float(8).div(max(omega, float(0.01))), float(0.45)).min(14);
    const blend = float(1).sub(exp(float(-1).mul(OCEAN_GPU_UNIFORMS.deltaS).div(response))).toVar();

    const a = modes.element(i).toVar();
    const b = target.element(i);
    const mixed = a.add(b.sub(a).mul(blend)).toVar();
    modes.element(i).assign(mixed);

    const phaseR = cos(omega.mul(OCEAN_GPU_UNIFORMS.timeS)).toVar();
    // Their standing-wave damping: the imaginary part is held back, so opposite wave vectors keep a little chop.
    const phaseI = sin(omega.mul(OCEAN_GPU_UNIFORMS.timeS)).mul(-0.94).toVar();
    const pR = mixed.x.mul(phaseR).sub(mixed.y.mul(phaseI)).toVar();
    const pI = mixed.x.mul(phaseI).add(mixed.y.mul(phaseR)).toVar();
    const qR = mixed.z.mul(phaseR).sub(mixed.w.mul(phaseI)).toVar();
    const qI = mixed.z.mul(phaseI).add(mixed.w.mul(phaseR)).toVar();
    // Their `h = mul(a.xy,phase) + mul(a.zw,phase)*(1,-1)`: the `.zw` pair is the conjugate partner at the mirrored
    // wave vector, so its contribution is conjugated and the two halves sum to a hermitian field.
    const hR = pR.add(qR).toVar();
    const hI = pI.sub(qI).toVar();

    const unitX = kx.div(max(km, float(1e-5)));
    const unitY = kz.div(max(km, float(1e-5)));
    // Their packing: `vec4(h, plusI*unit.x - h*unit.y)` with plusI = (-h.y, h.x), i.e. `-i·h·û` — the horizontal
    // displacement, which the surface pass reads as its X and Z axes.
    waves.element(i).assign(vec4(
      hR,
      hI,
      hI.negate().mul(unitX).sub(hR.mul(unitY)),
      hR.mul(unitX).sub(hI.mul(unitY)),
    ));
  });

  /** One Stockham pass over the stacked buffer; `span` and the axis are compile-time constants per dispatch. */
  const passNode = (span: number, vertical: boolean, source: any, destination: any): any => {
    const kernel = Fn(() => {
      const i = int(instanceIndex).toVar();
      const cell = i.sub(i.div(AREA).mul(AREA)).toVar();
      const band = i.div(AREA).toVar();
      const x = cell.sub(cell.div(CASCADE_SIZE).mul(CASCADE_SIZE)).toVar();
      const z = cell.div(CASCADE_SIZE).toVar();
      const index = vertical ? z : x;
      const step2 = span * 2;
      const block = index.div(step2).toVar();
      const j = index.sub(block.mul(step2)).toVar();
      const k = select(j.greaterThanEqual(span), j.sub(span), j).toVar();
      const in0 = block.mul(span).add(k).toVar();
      const in1 = in0.add(CASCADE_SIZE / 2).toVar();
      const cellOf = (row: any, col: any): any => band.mul(AREA).add(row.mul(CASCADE_SIZE)).add(col);
      const p0 = vertical ? cellOf(in0, x) : cellOf(z, in0);
      const p1 = vertical ? cellOf(in1, x) : cellOf(z, in1);
      const angle = float(TAU).mul(k).div(step2).toVar();
      const twR = cos(angle);
      const twI = sin(angle);
      const even = source.element(p0).toVar();
      const odd = source.element(p1).toVar();
      const r1x = odd.x.mul(twR).sub(odd.y.mul(twI));
      const r1y = odd.x.mul(twI).add(odd.y.mul(twR));
      const r2x = odd.z.mul(twR).sub(odd.w.mul(twI));
      const r2y = odd.z.mul(twI).add(odd.w.mul(twR));
      const sign = select(j.greaterThanEqual(span), float(-1), float(1));
      destination.element(i).assign(vec4(
        even.x.add(sign.mul(r1x)),
        even.y.add(sign.mul(r1y)),
        even.z.add(sign.mul(r2x)),
        even.w.add(sign.mul(r2y)),
      ));
    });
    return (kernel() as any).compute(STACKED, [64]);
  };

  const evolveNode = (evolve() as any).compute(STACKED, [64]);

  // 14 passes, alternating buffers, exactly the order the verified TypeScript runs.
  const passes: { node: any; source: any; destination: any }[] = [];
  let current = waves;
  let other = ping;
  for (let stage = 0; stage < IFFT_STAGES; stage++) {
    passes.push({ node: passNode(1 << stage, false, current, other), source: current, destination: other });
    [current, other] = [other, current];
  }
  for (let stage = 0; stage < IFFT_STAGES; stage++) {
    passes.push({ node: passNode(1 << stage, true, current, other), source: current, destination: other });
    [current, other] = [other, current];
  }
  const spatial = current;

  // Their foam history, ping-ponged because the pass reads its predecessor at an advected tap and writes here.
  const foamA = instancedArray(STACKED, 'float') as any;
  const foamB = instancedArray(STACKED, 'float') as any;

  /**
   * Their `surface` kernel's foam half: crest from the Jacobian of the chopped tangents, gated downwind, then the
   * previous trail advected 1.35 m/s and decayed with the 1.9 s constant. Also writes the trail into the field's dead
   * second channel, which is where the material picks it up.
   */
  const foamKernel = (previous: any, next: any): any => {
    const kernel = Fn(() => {
      const i = int(instanceIndex).toVar();
      const band = i.div(AREA).toVar();
      const cell = i.sub(band.mul(AREA)).toVar();
      const x = cell.sub(cell.div(CASCADE_SIZE).mul(CASCADE_SIZE)).toVar();
      const z = cell.div(CASCADE_SIZE).toVar();
      const lengthM = cascadeLength(band);
      const derivative = float(0.5 * CASCADE_SIZE).div(lengthM);
      const wrap = (value: any): any => value.sub(floor(value.div(CASCADE_SIZE)).mul(CASCADE_SIZE));
      const cellOf = (row: any, col: any): any => band.mul(AREA).add(row.mul(CASCADE_SIZE)).add(col);
      // Their `.zxw` of the chopped displacement: `(dispX, height, dispZ)` scaled by `(CHOP, 1, CHOP)`.
      const lift = (value: any): any => vec3(value.z.mul(CHOP), value.x, value.w.mul(CHOP));
      const ex = lift(spatial.element(cellOf(z, wrap(x.add(1)))))
        .sub(lift(spatial.element(cellOf(z, wrap(x.sub(1))))))
        .mul(derivative);
      const ez = lift(spatial.element(cellOf(wrap(z.add(1)), x)))
        .sub(lift(spatial.element(cellOf(wrap(z.sub(1)), x))))
        .mul(derivative);
      const tangentX = vec3(1, 0, 0).add(ex);
      const tangentZ = vec3(0, 0, 1).add(ez);
      const normal = normalize(cross(tangentZ, tangentX));
      const mean = tangentX.x.add(tangentZ.z).mul(0.5);
      const gap = tangentX.x.sub(tangentZ.z).mul(0.5);
      const squeeze = mean.sub(sqrt(max(gap.mul(gap).add(tangentZ.x.mul(tangentX.z)), float(0))));
      const downwind = smoothstep(
        float(0),
        float(DOWNWIND_RANGE),
        normal.x.mul(OCEAN_GPU_UNIFORMS.wind.x).add(normal.z.mul(OCEAN_GPU_UNIFORMS.wind.y)),
      );
      const crest = clamp(float(1).sub(squeeze), 0, 1).mul(downwind);

      // Their `shift = -wind * 1.35 * dt * N / L`, in texels, sampled bilinearly with the patch wrap. The tap reads the
      // upwind origin, so the trail moves along the wind vector.
      const scale = float(FOAM_ADVECT_MS * CASCADE_SIZE).mul(OCEAN_GPU_UNIFORMS.deltaS).div(lengthM);
      const px = wrap(float(x).sub(OCEAN_GPU_UNIFORMS.wind.x.mul(scale)));
      const pz = wrap(float(z).sub(OCEAN_GPU_UNIFORMS.wind.y.mul(scale)));
      const x0 = floor(px);
      const z0 = floor(pz);
      const fx = px.sub(x0);
      const fz = pz.sub(z0);
      const row0 = wrap(z0);
      const row1 = wrap(z0.add(1));
      const col0 = wrap(x0);
      const col1 = wrap(x0.add(1));
      const a = mix(previous.element(cellOf(row0, col0)), previous.element(cellOf(row0, col1)), fx);
      const b = mix(previous.element(cellOf(row1, col0)), previous.element(cellOf(row1, col1)), fx);
      const trail = mix(a, b, fz);
      const foam = max(crest, trail.mul(exp(float(-1).mul(OCEAN_GPU_UNIFORMS.deltaS).div(FOAM_DECAY_S))));

      next.element(i).assign(foam);
      const current = spatial.element(i).toVar();
      spatial.element(i).assign(vec4(current.x, foam, current.z, current.w));
    });
    return (kernel() as any).compute(STACKED, [64]);
  };

  // Two variants so a step never reads the buffer it writes; the material reads the field, not these.
  const foamNodes = [foamKernel(foamA, foamB), foamKernel(foamB, foamA)];
  let foamFlip = 0;

  const driver: IOceanFieldDriver = {
    spatial,
    modes,
    setSpectrum(next) {
      // Their `setSeaState`: the *desired* buffer changes on every slider move, but `modes` is written only once, at
      // startup. The evolve kernel's 8/ω relaxation then morphs the sea between states.
      //
      // Writing `modes` here too was the bug behind the jump-then-crawl: this buffer was filled with the packed, already
      // rotated wave field (a different kind of data entirely), so a slider move replaced the sea with a state that did
      // not belong to the spectrum, and the 8/ω relaxation took up to 14 s to walk it back.
      upload(target, next.amplitudes);
      if (!seeded) {
        upload(modes, next.amplitudes);
        seeded = true;
      }
    },
    step(renderer) {
      if ((OCEAN_GPU_UNIFORMS.animate.value as number) === 0) return;
      // Synchronous enqueue: the passes must be recorded before this frame's draw, which `computeAsync` would not
      // guarantee (it resolves later on the microtask queue).
      renderer.compute(evolveNode);
      for (const pass of passes) renderer.compute(pass.node);
      // After the transform, which is when the tangents the crest comes from exist.
      renderer.compute(foamNodes[foamFlip]);
      foamFlip ^= 1;
    },
  };
  // Seed synchronously so the first render has a field even before the first compute completes.
  driver.setSpectrum(spectrum);
  return driver;
}

/** The field one CPU-side frame would produce, for tests and for gameplay that needs an exact twin. */
export function cpuFieldFrame(spectrum: IOceanSpectrum, timeS: number): readonly Float32Array[] {
  const result: Float32Array[] = [];
  for (let band = 0; band < CASCADE_COUNT; band++) {
    const modes = new Float32Array(AREA * 4);
    const waves = evolveCascade(spectrum, band, modes, 1e6, timeS);
    result.push(inverseTransform(waves));
  }
  return result;
}
