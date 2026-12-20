import { Quaternion, Vector3, type Vector3Tuple } from 'three';
import type { DemoCameraPose } from './demo-framing';

/**
 * Right-handed orientation at a displayed ground point. Reuse one per shot.
 * Local +Y is up, +Z is the direction of the eye at zero yaw and elevation.
 * The origin is passed separately so a moving map cut can relocate a whole shot at once.
 */
export class DemoCameraFrame {
  private readonly x = new Vector3(1, 0, 0);
  private readonly y = new Vector3(0, 1, 0);
  private readonly z = new Vector3(0, 0, 1);

  /**
   * Supply the displayed normal and optionally a stable zero-yaw tangent (e.g. south).
   * Without a tangent, carry the previous bearing by the shortest rotation of up.
   * For opposite normals keep the old +Z. Supply both axes after a cut or seek.
   */
  set(up: Vector3, zeroYaw?: Vector3): this {
    const normal = up.clone().normalize();
    if (!(normal.lengthSq() > 0)) throw new RangeError('Invalid camera normal');
    const bearing = zeroYaw?.clone().normalize() ?? this.z.clone();
    if (!zeroYaw && normal.dot(this.y) > -1 + 1e-12) {
      bearing.applyQuaternion(new Quaternion().setFromUnitVectors(this.y, normal));
    }
    bearing.projectOnPlane(normal);
    if (!(bearing.lengthSq() > 1e-20)) throw new RangeError('Invalid camera tangent');
    this.z.copy(bearing).normalize();
    this.y.copy(normal);
    this.x.crossVectors(this.y, this.z).normalize();
    return this;
  }

  /** Rotate a displacement or direction into the displayed world, without translating it. */
  direction(local: Readonly<Vector3Tuple>): Vector3Tuple {
    return this.vector(...local).toArray();
  }

  /** Save a world direction in this frame before a morph or follow move. */
  localDirection(world: Readonly<Vector3Tuple>): Vector3Tuple {
    const v = new Vector3(...world);
    return [v.dot(this.x), v.dot(this.y), v.dot(this.z)];
  }

  /** Eye direction from aim and perpendicular screen up. Angles in radians. Preserves yaw even at exact overhead. */
  orbit(yaw: number, elevation: number): { back: Vector3; up: Vector3 } {
    const s = Math.sin(yaw), c = Math.cos(yaw), h = Math.sin(elevation), r = Math.cos(elevation);
    return { back: this.vector(s * r, h, c * r), up: this.vector(-s * h, r, -c * h) };
  }

  /** Place a local pose or glide at the current anchor. Apply the returned up before camera.lookAt. */
  pose(local: DemoCameraPose, anchorM: Vector3Tuple): DemoCameraPose & { up: Vector3Tuple } {
    const point = (p: Vector3Tuple) => this.vector(...p).add(new Vector3(...anchorM)).toArray();
    const back = new Vector3(...local.positionM).sub(new Vector3(...local.targetM));
    const yaw = Math.atan2(back.x, back.z);
    const up = local.up ? this.direction(local.up)
      : this.orbit(yaw, Math.atan2(back.y, Math.hypot(back.x, back.z))).up.toArray();
    return { positionM: point(local.positionM), targetM: point(local.targetM), up };
  }

  private vector(x: number, y: number, z: number): Vector3 {
    return new Vector3().addScaledVector(this.x, x).addScaledVector(this.y, y).addScaledVector(this.z, z);
  }
}
