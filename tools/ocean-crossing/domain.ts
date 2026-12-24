export type Shape = 'planet' | 'plane' | 'cylinder';

/** Positive heights are in air. The cylinder's axis runs along local Z. */
export function domain(shape: Shape, radius: number) {
  if (!(radius > 0 && Number.isFinite(radius))) throw new RangeError('Invalid radius');
  return {
    curvature: shape === 'plane' ? 0 : (shape === 'planet' ? 1 : -1) / radius,
    axial: shape === 'cylinder' ? 0 : 1,
    top: shape === 'planet' ? 2 * radius : shape === 'cylinder' ? radius : 100000,
  };
}

/** Reference for the GPU. Clip the viewing ray against the dry camera sphere first.
 * The implicit surface is y + curvature * (x² + y² + axial * z²) / 2 = 0.
 * Factor out curvature instead of subtracting two nearly equal squared radii.
 */
export function crossing(body: ReturnType<typeof domain>, h: number, standOff: number,
                         [x, y, z]: readonly [number, number, number]) {
  const k = body.curvature;
  const a = k * (x*x + y*y + body.axial*z*z);
  const b = (1 + k*h) * y;
  const c = h * (2 + k*h);
  const wet = (a*standOff + 2*b)*standOff + c < 0;
  const d = b*b - a*c;
  const q = -b - (b < 0 ? -1 : 1) * Math.sqrt(Math.max(d, 0));
  const near = q === 0 ? 0 : c/q;
  const far = a === 0 ? Infinity : q/a;
  const hit = d < 0 ? Infinity : near > standOff ? near : far > standOff ? far : Infinity;
  return { wet, hit };
}

/** Down to sea level logarithmically, then through the viewing sphere in metres. */
export function elevation(progress: number, top: number) {
  return progress <= 0.72 ? Math.expm1((1 - progress / 0.72) * Math.log1p(top))
    : (0.72 - progress) * 22;
}
