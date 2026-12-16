import { columnLight } from './world-sun-table';
import { Vector3 } from 'three';
import { color, dot, float, length, mix, normalize, smoothstep, uniform, vec3 } from 'three/tsl';
import type { Node } from 'three/webgpu';
import { earthAtmosphereProfile } from './atmosphere-presets';
import { sampleMedium } from './atmosphere-medium';

/** Geographic inputs are independent of the display mesh and its current bend. */
export type WorldSkyShape =
  | {
      /** Unit sphere direction in body coordinates. */ kind: 'sphere';
      /** Sun latitude, default 18 degrees. */ declinationDeg?: number;
    }
  | {
      /** X along the axis, Z the unrolled station in metres. */ kind: 'cylinder';
      /** Original inside radius in metres. */ radiusM: number;
      /** Phase displacement along the axis in radians. Zero gives straight bands. */ bow?: number;
    }
  | {
      /** X and Z are ground coordinates in metres. */ kind: 'plane';
      /** Distance between successive noons along X. */ periodM: number;
      /** Phase displacement across Z in radians. Zero gives straight bands. */ bow?: number;
    };

const tau = 2 * Math.PI;

/** Cached two-layer scattering approximation for moving worlds.
 * Build the TSL once. Change time, air and density without rebuilding the material.
 * All inputs and results use linear RGB, metres and body-fixed coordinates. */
export class WorldAtmosphere {
  /** Enable air with 1 or fade toward 0. Daylight still works without air. */
  readonly air = uniform(1);
  /** Relative density of an Earth-like medium. */
  readonly density = uniform(1);
  /** 0 gives local daylight everywhere, 1 follows the solar clock. */
  readonly cycle = uniform(0);
  /** Body-space direction toward the sun for a sphere. */
  readonly direction = uniform(new Vector3());
  private readonly phase = uniform(0);
  private readonly alongOrigin = uniform(0);
  private readonly crossOrigin = uniform(0);
  private readonly scale: number;
  private readonly bow: number;
  private readonly declination: number;
  private readonly medium = sampleMedium(earthAtmosphereProfile(), 700);

  /** For a cylinder the period is exactly one circumference, even on the flat map. */
  constructor(readonly shape: WorldSkyShape) {
    this.scale =
      shape.kind === 'sphere' ? 1 : shape.kind === 'plane' ? tau / shape.periodM : 1 / shape.radiusM;
    this.bow = shape.kind === 'sphere' ? 0 : (shape.bow ?? 0.55);
    this.declination = shape.kind === 'sphere' ? ((shape.declinationDeg ?? 18) * Math.PI) / 180 : 0;
    if (
      !(this.scale > 0) ||
      !Number.isFinite(this.scale) ||
      !Number.isFinite(this.bow) ||
      !(Math.abs(this.declination) <= Math.PI / 2)
    )
      throw Error('Invalid atmosphere dimensions or solar latitude');
    this.setTime(12, false);
  }

  /** 12 is noon at the origin or prime meridian. Negative hours and rollover are supported. */
  setTime(hour: number, cycle = true) {
    if (!Number.isFinite(hour)) throw Error('Expected a finite solar hour');
    const angle = (((hour % 24) - 12) * tau) / 24;
    this.phase.value = angle;
    this.cycle.value = Number(cycle);
    const c = Math.cos(this.declination);
    this.direction.value.set(-Math.sin(angle) * c, Math.sin(this.declination), Math.cos(angle) * c);
  }

  /** Set the world address corresponding to local shader coordinates (0,0).
   * Reduce phase in double precision before uploading, for floating-origin
   * travel. CPU queries always take absolute addresses. */
  setOrigin(x: number, z: number) {
    if (!Number.isFinite(x) || !Number.isFinite(z)) throw Error('Invalid world address');
    const cylinder = this.shape.kind === 'cylinder';
    this.alongOrigin.value = ((cylinder ? z : x) * this.scale) % tau;
    this.crossOrigin.value = ((cylinder ? x : z) * this.scale) % tau;
  }

  /** Signed sine of sun elevation at a geographic point. Use for gameplay and local sky placement. */
  elevationAt(p: Vector3) {
    if (!this.cycle.value) return 0.8;
    if (this.shape.kind === 'sphere') return p.dot(this.direction.value) / Math.max(1e-12, p.length());
    const cylinder = this.shape.kind === 'cylinder';
    const along = (cylinder ? p.z : p.x) * this.scale;
    const cross = (cylinder ? p.x : p.z) * this.scale;
    return Math.cos(along + this.phase.value + this.bow * Math.sin(cross));
  }

  /** Local sky sun, with Y up before bending. Sphere returns the body-space direction. */
  sunAt(p: Vector3, out = new Vector3()) {
    if (this.shape.kind === 'sphere') return out.copy(this.direction.value);
    if (!this.cycle.value) return out.set(-0.6, 0.8, 0);
    const cylinder = this.shape.kind === 'cylinder';
    const angle =
      (cylinder ? p.z : p.x) * this.scale +
      this.phase.value +
      this.bow * Math.sin((cylinder ? p.x : p.z) * this.scale);
    return cylinder
      ? out.set(0, Math.cos(angle), -Math.sin(angle))
      : out.set(-Math.sin(angle), Math.cos(angle), 0);
  }

  /** Local travelling sun rotated into the displayed wall frame. The
   * rotation in radians is the displayed arc distance times curvature. */
  wallSun(point: Node<'vec3'>, rotation: Node<'float'>) {
    if (this.shape.kind !== 'cylinder') throw Error('Expected a cylinder');
    const angle = this.solarAngle(point).add(rotation);
    const fixed = vec3(-0.6, rotation.cos().mul(0.8), rotation.sin().mul(-0.8));
    return mix(fixed, vec3(0, angle.cos(), angle.sin().negate()), this.cycle);
  }

  private solarAngle(p: Node<'vec3'>) {
    const cylinder = this.shape.kind === 'cylinder';
    return (cylinder ? p.z : p.x)
      .mul(this.scale)
      .add(this.phase)
      .add(this.alongOrigin)
      .add((cylinder ? p.x : p.z).mul(this.scale).add(this.crossOrigin).sin().mul(this.bow));
  }

  /** Shader twin of elevationAt. Supply a unit direction for a sphere, or an unwrapped ground address. */
  elevation(p: Node<'vec3'>) {
    const value = this.shape.kind === 'sphere' ? dot(p, this.direction) : this.solarAngle(p).cos();
    return mix(float(0.8), value, this.cycle);
  }

  /** Effective air column through a sphere unfolding into a plane. Pass the
   * displayed unit normal and camera-to-surface vector, both in scene axes.
   * The default column is tuned for an orbital view. */
  spherePath(normal: Node<'vec3'>, rayM: Node<'vec3'>) {
    // A finite tangent column approaches the secant at steep elevations.
    const cosine = dot(normal, normalize(rayM.negate())).clamp(0, 1);
    return float(2100).div(cosine.mul(cosine).add(0.0014).sqrt()).min(length(rayM));
  }

  /** Diffuse sunlight at ground level, with an ambient floor for map readability. */
  illuminate(base: Node<'vec3'>, sun: Node<'float'>) {
    const day = smoothstep(-0.1, 0.16, sun);
    const direct = columnLight(sun, float(0));
    const strength = this.density.max(0).mul(this.air);
    const tint = mix(vec3(1), direct.rgb.mul(vec3(1.16, 1.33, 1.63)).min(1), strength.min(1));
    const fill = mix(color('#334267'), vec3(0.23, 0.25, 0.3), day);
    const beam = smoothstep(-0.018, 0.065, sun).mul(sun.max(0).mul(0.53).add(0.39));
    const twilight = float(1)
      .sub(smoothstep(0, 0.18, sun.abs()))
      .mul(strength.min(1));
    return base.mul(fill.add(tint.mul(beam)).add(vec3(0.21, 0.055, 0.01).mul(twilight)));
  }

  /** Effective reference height illuminated at the tangent to a spherical
   * shadow. The same height-to-radius ratio works on a miniature planet. */
  referenceHeight(heightM: Node<'float'>, radiusM: number) {
    return heightM.max(0).mul(6371000 / radiusM);
  }

  /** Attenuate radiance and integrate two representative layers. Source height
   * and sun elevation refer to the air, which may still be lit above dark ground. */
  scatter(
    lit: Node<'vec3'>,
    sun: Node<'float'>,
    pathM: Node<'float'>,
    cosSun: Node<'float'>,
    heightM: Node<'float'> = float(0),
  ) {
    const depth = pathM.max(0).mul(this.density.max(0)).mul(this.air);
    const transmittance = vec3(...this.medium.extinction)
      .mul(depth)
      .negate()
      .exp();
    const mu = cosSun.clamp(-1, 1);
    const rayleigh = mu.mul(mu).add(1).mul(0.75);
    const mie = float(0.4224)
      .div(float(1.5776).sub(mu.mul(1.52)).pow(1.5))
      .min(12);
    const lower = columnLight(sun, heightM.add(2600));
    const upper = columnLight(sun, heightM.add(14500));
    const light = mix(lower.rgb, upper.rgb, 0.32);
    const visibility = mix(lower.a, upper.a, 0.32);
    const day = smoothstep(-0.13, 0.13, sun);
    const lowSun = float(1).sub(smoothstep(0.005, 0.21, sun.abs()));
    // A blue diffuse sky survives in shadow. The longer low-sun path
    // extinguishes blue first, leaving copper and gold at the boundary.
    const ambient = mix(color('#172649'), vec3(0.055, 0.12, 0.29), day);
    const warm = lowSun.mul(visibility);
    const gold = vec3(2.85, 0.67, 0.14).mul(mu.mul(0.41).add(0.95));
    const diffuse = mix(ambient.add(light.mul(vec3(0.59, 0.86, 1.18)).mul(rayleigh)), gold, warm);
    const source = diffuse.add(light.mul(mie.mul(0.085)));
    // At twilight the low layer remains visible even in a short overhead column.
    const glow = smoothstep(0, 2800, depth).mul(warm).mul(0.054);
    return mix(source, lit, transmittance).add(vec3(1, 0.32, 0.09).mul(glow));
  }

  /** Open sky for a local observer. zenith is the view ray dotted with local up. */
  sky(sun: Node<'float'>, zenith: Node<'float'>, cosSun: Node<'float'>) {
    const path = float(10400).div(zenith.max(0).add(0.085));
    const disc = smoothstep(0.99992, 0.99998, cosSun).mul(smoothstep(-0.04, 0.01, sun));
    const space = vec3(0.0024, 0.0048, 0.017).add(vec3(6, 4, 2).mul(disc));
    // Look farther along the sun direction at grazing angles. Opposite
    // the sunset, the shadow rises from the horizon as the sun goes down.
    const offset = cosSun.mul(0.037).mul(float(1).sub(smoothstep(0, 0.48, zenith)));
    const sky = this.scatter(space, sun.add(offset), path, cosSun, zenith.max(0).mul(9000));
    const afterglow = float(1)
      .sub(smoothstep(0.02, 0.18, sun.abs()))
      .mul(smoothstep(-0.16, -0.04, sun));
    const high = smoothstep(0, 0.55, zenith).mul(afterglow).mul(this.air).mul(this.density.clamp(0, 1));
    return mix(sky, vec3(0.135, 0.22, 0.51), high.mul(0.85));
  }
}
