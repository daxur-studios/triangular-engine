import { float, max, min, uniform } from 'three/tsl';
import type { Node } from 'three/webgpu';

type Scalar = Node<'float'>;
type Interval = [Scalar, Scalar];

function intersect([a, b]: Interval, [c, d]: Interval): Interval {
  return [max(a, c), min(b, d)];
}

function span([a, b]: Interval) {
  return b.sub(a).max(0);
}

// Portion of [0,end] where height + rate*t >= 0. Parallel rays get
// exactly the full or empty interval, including an axial view down the bore.
function halfSpace(height: Scalar, rate: Scalar, end: Scalar): Interval {
  const positive = rate.greaterThan(0);
  const root = height.negate().div(rate.equal(0).select(float(1), rate));
  return [
    positive.select(root, float(0)),
    rate.lessThan(0).select(root, rate.equal(0).and(height.lessThan(0)).select(float(0), end)),
  ];
}

/** Finite air inside an unrolling cylindrical habitat, in reference metres.
 * X runs down the axis. Y points inward at station zero and Z follows the arc.
 * At full unroll the volume is a rectangular slab. No sky mesh is required. */
export class HabitatAirVolume {
  private readonly k = uniform(0);
  private readonly sine = uniform(0);
  private readonly cosine = uniform(-1);
  private readonly lip = uniform(0);

  constructor(
    readonly radiusM: number,
    readonly halfLengthM: number,
    readonly heightM = radiusM,
  ) {
    if (![radiusM, halfLengthM, heightM].every((x) => Number.isFinite(x) && x > 0) || heightM > radiusM)
      throw Error('Expected positive dimensions and air height at most the radius');
    this.setUnroll(0);
  }

  /** Update the curvature and cut planes once per frame. 0 is closed, 1 is flat. */
  setUnroll(flat: number) {
    if (!(flat >= 0 && flat <= 1)) throw Error('Expected unroll in [0,1]');
    const theta = Math.PI * (1 - flat);
    const k = (this.k.value = (1 - flat) / this.radiusM);
    this.sine.value = flat === 0 ? 0 : Math.sin(theta);
    this.cosine.value = Math.cos(theta);
    this.lip.value = k === 0 ? Math.PI * this.radiusM : this.sine.value / k;
  }

  /** Whether a point in the displayed frame lies inside the same cut volume. */
  contains({ x, y, z }: { x: number; y: number; z: number }) {
    const k = this.k.value;
    const h = (2 * y - k * (y * y + z * z)) / (1 + Math.hypot(1 - k * y, k * z));
    const lip = this.lip.value - this.sine.value * y;
    const offset = Math.abs(this.cosine.value * z);
    const side = this.cosine.value < 0 ? lip + offset : lip - offset;
    return Math.abs(x) <= this.halfLengthM && h >= -1e-7 && h <= this.heightM + 1e-7 && side >= -1e-7;
  }

  /** Length and mean distance in metres along a unit ray, up to the first visible fragment
   * or a background proxy. Origin and ray must be in the displayed frame. */
  segment(origin: Node<'vec3'>, ray: Node<'vec3'>, end: Scalar) {
    const k = this.k;
    // Multiply the cylinder equation by curvature before expanding.
    // This avoids constructing a distant centre as the radius goes to infinity.
    const a = k.mul(ray.y.mul(ray.y).add(ray.z.mul(ray.z)));
    const b = k.mul(origin.y.mul(ray.y).add(origin.z.mul(ray.z))).sub(ray.y);
    const c0 = k.mul(origin.y.mul(origin.y).add(origin.z.mul(origin.z))).sub(origin.y.mul(2));
    const disk = (height: number): Interval => {
      const c = c0.add(float(2).sub(k.mul(height)).mul(height));
      const disc = b.mul(b).sub(a.mul(c));
      // Stable quadratic pair q/a and c/q. At the plane endpoint this
      // becomes the linear inequality 2*b*t + c <= 0.
      const q = b.negate().sub(b.lessThan(0).select(float(-1), float(1)).mul(disc.max(0).sqrt()));
      const t = q.div(a.max(1e-30));
      const u = c.div(q.equal(0).select(float(1), q));
      const linear = halfSpace(c.negate(), b.mul(-2), end);
      return [
        a.equal(0).select(linear[0], min(t, u)),
        a.equal(0).select(linear[1], disc.greaterThan(0).select(max(t, u), float(0))),
      ];
    };
    const axial = intersect(
      halfSpace(origin.x.add(this.halfLengthM), ray.x, end),
      halfSpace(origin.x.negate().add(this.halfLengthM), ray.x.negate(), end),
    );
    const outer = intersect(intersect([float(0), end], axial), disk(0));
    const core = disk(this.heightM);
    // When the ceiling shrinks to the axis the core has no volume.
    core[1] = k.mul(this.heightM).greaterThanEqual(1).select(float(0), core[1]);
    // A sector wider than a semicircle is the union of the two half
    // spaces. For smaller bends take their intersection instead.
    const lip = this.lip.sub(this.sine.mul(origin.y));
    const slope = this.sine.mul(ray.y).negate();
    const z = this.cosine.mul(origin.z);
    const dz = this.cosine.mul(ray.z);
    const left = intersect(outer, halfSpace(lip.add(z), slope.add(dz), end));
    const right = intersect(outer, halfSpace(lip.sub(z), slope.sub(dz), end));
    const both = intersect(left, right);
    const integral = (weight: (interval: Interval) => Scalar) => {
      const air = (interval: Interval) => weight(interval).sub(weight(intersect(interval, core)));
      const overlap = air(both);
      return this.cosine.lessThan(0).select(air(left).add(air(right)).sub(overlap), overlap);
    };
    const path = integral(span).max(0);
    const moment = integral(([a, b]) => span([a, b]).mul(a.add(b).mul(0.5)));
    return { path, midpoint: moment.div(path.max(0.001)).clamp(0, end) };
  }
}
