/* eslint-disable @typescript-eslint/no-explicit-any */
import { dot, float, mix, uniform, vec3 } from 'three/tsl';
import { domainPoint, type LodDomain, type Vec3 } from './lod-domain';
import type { HeightSource } from './lod-height';

/** A fixed work area keeps cached tile bounds valid for every permitted edit. */
export class GradeControl {
  private readonly elevation = uniform(0);
  private readonly strength = uniform(1);

  constructor(readonly limitM: number) {
    if (!Number.isFinite(limitM) || limitM < 0) throw Error('Invalid grade travel');
  }

  get offsetM(): number { return this.elevation.value; }
  get enabled(): boolean { return this.strength.value === 1; }

  set(offsetM: number, enabled = true): void {
    if (!Number.isFinite(offsetM) || Math.abs(offsetM) > this.limitM) throw Error('Outside grade travel');
    this.elevation.value = offsetM;
    this.strength.value = enabled ? 1 : 0;
  }

  /** @internal */
  nodes() { return { elevation: this.elevation, strength: this.strength }; }
}

/** One tangent-plane pad on a sphere. Replace the value to move or remove the grade. */
export interface LocalGrade {
  /** Body-local direction to the pad centre. */
  readonly direction: Vec3;
  /** Optional live offset and bypass, shared by ground sampling and rendering. */
  readonly control?: GradeControl;
  /** Elevation at the centre, above the reference sphere. */
  readonly heightM: number;
  /** Flat radius and extra transition width in metres, measured on the reference sphere. */
  readonly radiusM: number;
  readonly shoulderM: number;
}

/** Applied after detail noise. Squared chord distance keeps metre-scale offsets precise on large spheres. */
export function localGrade(domain: LodDomain, grade: LocalGrade) {
  const { control, direction, heightM, radiusM, shoulderM } = grade;
  const r = domain.sizeM;
  const limit = control?.limitM ?? 0;
  const span = radiusM + shoulderM;
  const len = Math.hypot(...direction);
  if (domain.kind !== 'sphere' || !Number.isFinite(len + span + heightM + limit) || !(len > 0 && radiusM > 0 && shoulderM > 0 && span < r && heightM - limit > -r)) {
    throw new Error('A local grade requires a sphere, direction, valid elevation and positive pad and shoulder sizes below the radius');
  }
  const x = direction[0] * r / len, y = direction[1] * r / len, z = direction[2] * r / len;
  const inner = radiusM ** 2, outer = span ** 2;
  const scale = 1 / (outer - inner);
  // cos(theta) = 1 - chord^2 / (2 R^2). Split off heightM to avoid subtracting two large floats.
  const k = 1 / (2 * r * r);
  const lift = (r + heightM) * k;
  const highest = heightM + limit + outer * (lift + limit * k) / (1 - outer * k);
  const distanceSq = (a: number, b: number, c: number) => (a - x) ** 2 + (b - y) ** 2 + (c - z) ** 2;
  return {
    stepM: Math.min(1, radiusM / 8, shoulderM / 8),
    apply(source: HeightSource): HeightSource {
      const range = source.nodeRange?.bind(source);
      const centre: Vec3 = [0, 0, 0], normal: Vec3 = [0, 0, 0];
      return {
        ...source,
        boundM: Math.max(source.boundM, Math.abs(heightM - limit), highest),
        heightAt(a, b, c) {
          const d = distanceSq(a, b, c);
          if (d >= outer || control?.enabled === false) return source.heightAt(a, b, c);
          const target = heightM + ((control?.offsetM ?? 0) + d * lift) / (1 - d * k);
          if (d <= inner) return target;
          const t = (d - inner) * scale;
          return target + (source.heightAt(a, b, c) - target) * t * t * (3 - 2 * t);
        },
        ...(range ? { nodeRange(root: number, level: number, i: number, j: number, out: [number, number]) {
          range(root, level, i, j, out);
          // Cube warp derivative <= pi per UV axis. Normalizing a cube surface point cannot increase that bound.
          const width = 2 ** -level;
          domainPoint(domain, root, (i + 0.5) * width, (j + 0.5) * width, centre, normal);
          if (distanceSq(...centre) <= (span + 3 * r * width) ** 2) {
            out[0] = Math.min(out[0], heightM - limit);
            out[1] = Math.max(out[1], highest);
          }
        } } : {}),
      };
    },
    vertex(global: any, raw: any) {
      const delta = global.sub(vec3(x, y, z));
      const d = dot(delta, delta).min(outer);
      const t = d.sub(inner).mul(scale).clamp();
      const nodes = control?.nodes();
      const blend = t.mul(t).mul(float(3).sub(t.mul(2)));
      const weight = nodes ? mix(float(1), blend, nodes.strength) : blend;
      const denom = float(1).sub(d.mul(k));
      const rise = d.mul(lift);
      const target = (nodes ? rise.add(nodes.elevation) : rise).div(denom).add(heightM);
      const slope = nodes ? nodes.elevation.mul(k).add(lift) : float(lift);
      const shoulder = raw.sub(target).mul(t).mul(float(1).sub(t)).mul(6 * scale);
      const derivative = slope.div(denom.mul(denom)).mul(float(1).sub(weight))
        .add(nodes ? shoulder.mul(nodes.strength) : shoulder);
      return { height: mix(target, raw, weight), gradient: (g: any) => g.mul(weight).add(delta.mul(derivative.mul(2))) };
    },
  };
}
