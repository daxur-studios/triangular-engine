/**
 * The world a body of water covers, in its own body frame and in metres.
 *
 * - `plane`: sea level is y = 0, with air above.
 * - `sphere`: centred on the origin, with air outside.
 * - `cylinder`: the inner wall around the Z axis, with air towards the axis. It runs `lengthM` metres along Z, half to each
 *   side of the origin, or without end if you leave that out. Close the ends with walls of your own, at least up to the
 *   waves.
 */
export type WaterShape =
  | { readonly kind: 'plane' }
  | { readonly kind: 'sphere'; readonly radiusM: number }
  | { readonly kind: 'cylinder'; readonly radiusM: number; readonly lengthM?: number };

export type Vec3 = readonly [number, number, number];

/** Curvature of the surface under the viewer (positive bends away) and whether it bends along local Z too. */
export function shapeCurvature(shape: WaterShape): { curvature: number; axial: 0 | 1 } {
  if (shape.kind === 'plane') return { curvature: 0, axial: 1 };
  if (!(shape.radiusM > 0 && Number.isFinite(shape.radiusM))) throw new RangeError('Expected a positive radius');
  if (shape.kind === 'cylinder' && shape.lengthM !== undefined && !(shape.lengthM > 0)) {
    throw new RangeError('Expected a positive length');
  }
  return shape.kind === 'sphere'
    ? { curvature: 1 / shape.radiusM, axial: 1 }
    : { curvature: -1 / shape.radiusM, axial: 0 };
}

/** Height above mean sea level and the local vertical at a point in the body frame. */
export function waterFrame(shape: WaterShape, [x, y, z]: Vec3): { up: Vec3; altitude: number } {
  if (shape.kind === 'plane') return { up: [0, 1, 0], altitude: y };
  const inside = shape.kind === 'cylinder';
  const d = Math.hypot(x, y, inside ? 0 : z);
  // On the axis, or at the centre of a planet, any vertical is as good as another.
  if (d < 1e-9) return { up: [0, 1, 0], altitude: inside ? shape.radiusM : -shape.radiusM };
  return inside
    ? { up: [-x / d, -y / d, 0], altitude: shape.radiusM - d }
    : { up: [x / d, y / d, z / d], altitude: d - shape.radiusM };
}

/**
 * Follows the viewer with a tangent frame and a flat chart that rolls over the surface without slipping, so textures
 * stay put on the water with no poles and no seams.
 */
export class WaterChart {
  x: Vec3 = [1, 0, 0];
  up: Vec3 = [0, 1, 0];
  z: Vec3 = [0, 0, 1];
  altitude = 0;
  /** Distance rolled along the tangent axes, in metres. */
  u = 0;
  v = 0;
  private started = false;

  constructor(readonly shape: WaterShape) {}

  moveTo(point: Vec3): void {
    const shape = this.shape;
    const { up, altitude } = waterFrame(shape, point);
    this.altitude = altitude;
    if (shape.kind === 'plane') {
      this.u = point[0];
      this.v = point[2];
      return;
    }
    if (shape.kind === 'cylinder') {
      const turn = 2 * Math.PI * shape.radiusM;
      const arc = Math.atan2(-up[1], -up[0]) * shape.radiusM;
      this.u = this.started ? arc + turn * Math.round((this.u - arc) / turn) : arc;
      this.v = point[2];
      this.up = up;
      this.x = [up[1], -up[0], 0];
      this.z = [0, 0, 1];
      this.started = true;
      return;
    }
    if (!this.started) {
      this.x = normalize(cross(up, Math.abs(up[2]) < 0.9 ? [0, 0, 1] : [0, 1, 0]));
      this.started = true;
    } else {
      const dx = dot(up, this.x);
      const dz = dot(up, this.z);
      const side = Math.hypot(dx, dz);
      const arc = side > 0 ? (Math.atan2(side, dot(up, this.up)) * shape.radiusM) / side : 0;
      this.u += dx * arc;
      this.v += dz * arc;
      // The smallest turn that takes the old vertical to the new one, applied to X.
      const share = 1 + dot(this.up, up);
      const lean = share > 1e-6 ? dx / share : 0;
      const x: Vec3 = [
        this.x[0] - (this.up[0] + up[0]) * lean,
        this.x[1] - (this.up[1] + up[1]) * lean,
        this.x[2] - (this.up[2] + up[2]) * lean,
      ];
      const rise = dot(x, up);
      this.x = normalize([x[0] - up[0] * rise, x[1] - up[1] * rise, x[2] - up[2] * rise]);
    }
    this.up = up;
    this.z = cross(this.x, up);
  }
}

/**
 * CPU reference for the shader's far surface. The viewer is `h` metres above the water and looks along the unit
 * vector in the tangent frame. Returns the distance to the first crossing further than `lens`, and whether the point
 * `lens` metres ahead is under water.
 *
 * The product of the roots gives the short distance accurately even a centimetre above an Earth-sized planet.
 */
export function waterCrossing(shape: WaterShape, h: number, lens: number, [x, y, z]: Vec3): { wet: boolean; hit: number } {
  const { curvature: k, axial } = shapeCurvature(shape);
  const a = k * (x * x + y * y + axial * z * z);
  const b = (1 + k * h) * y;
  const c = h * (2 + k * h);
  const d = b * b - a * c;
  const q = -b - (b < 0 ? -1 : 1) * Math.sqrt(Math.max(d, 0));
  const near = q === 0 ? 0 : c / q;
  const far = a === 0 ? Infinity : q / a;
  const hit = d < 0 ? Infinity : near > lens ? near : far > lens ? far : Infinity;
  return { wet: (a * lens + 2 * b) * lens + c < 0, hit };
}

export function dot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function normalize(a: Vec3): Vec3 {
  const d = Math.hypot(...a);
  return [a[0] / d, a[1] / d, a[2] / d];
}
