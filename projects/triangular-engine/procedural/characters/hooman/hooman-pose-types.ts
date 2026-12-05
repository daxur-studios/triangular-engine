/**
 * Shared pose contract for the Hooman (V2 capsule human) rig.
 *
 * Coordinate conventions (Three.js right-handed, character faces +Z):
 * - Left is -X (`side = -1`), Right is +X (`side = +1`), Up is +Y, Forward is +Z.
 * - `yaw` rotates around +Y; forward direction is `(sin(yaw), 0, cos(yaw))`.
 * - `pitch` > 0 leans torso/head forward toward +Z, or drops boot toe (toe-off).
 * - `roll` > 0 tilts torso top toward -X (left); `roll` < 0 tilts toward +X (right).
 *
 * Locomotion plugins, ground sampling and action blending stay app-level; this
 * module carries only the pose vocabulary the rig itself consumes.
 */

export interface Vec3Like {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface EulerLike {
  readonly pitch: number;
  readonly yaw: number;
  readonly roll: number;
}

export interface FootPose {
  /** Local offset in meters relative to the boot's rest stance on the ground. */
  readonly offset: Vec3Like;
  /** Boot rotation in radians (`YXZ` order). Rig automatically prevents sole floor clipping. */
  readonly rotation: EulerLike;
  /** Optional 3D knee pole/mid-curve bend offset in meters (local space). */
  readonly kneeBend?: Vec3Like;
}

export interface HandPose {
  /** Offset in meters relative to the wrist's rest position inside `upperBody`. */
  readonly offset: Vec3Like;
  /** Glove rotation in radians (`YXZ` order) relative to `upperBody`. */
  readonly rotation: EulerLike;
  /** Optional 3D elbow pole/mid-curve bend offset in meters (torso-local space). */
  readonly elbowBend?: Vec3Like;
}

export interface CapsuleHumanPose {
  /** Pelvis/torso offset in meters relative to rest pelvis position. */
  readonly torsoOffset: Vec3Like;
  /** Torso tilt/twist/lean around pelvis (`YXZ` order, radians). */
  readonly torsoRotation: EulerLike;
  /** Additive head offset in meters relative to collar socket. */
  readonly headOffset: Vec3Like;
  /** Additive head rotation in radians relative to torso (`YXZ` order). */
  readonly headRotation: EulerLike;
  readonly leftFoot: FootPose;
  readonly rightFoot: FootPose;
  readonly leftHand: HandPose;
  readonly rightHand: HandPose;
  /** `1` restores the exact approved standing silhouette; `0` applies this pose fully. */
  readonly restBlend?: number;
}

export interface RigMeasurements {
  readonly legLength: number;
  readonly hipHeight: number;
  readonly stanceHalfWidth: number;
  readonly armLength: number;
  readonly leftFootRestLocal: Vec3Like;
  readonly rightFootRestLocal: Vec3Like;
}

export const ZERO_VEC3: Vec3Like = { x: 0, y: 0, z: 0 };
export const ZERO_EULER: EulerLike = { pitch: 0, yaw: 0, roll: 0 };

export const REST_CAPSULE_HUMAN_POSE: CapsuleHumanPose = {
  torsoOffset: ZERO_VEC3,
  torsoRotation: ZERO_EULER,
  headOffset: ZERO_VEC3,
  headRotation: ZERO_EULER,
  leftFoot: { offset: ZERO_VEC3, rotation: ZERO_EULER },
  rightFoot: { offset: ZERO_VEC3, rotation: ZERO_EULER },
  leftHand: { offset: ZERO_VEC3, rotation: ZERO_EULER },
  rightHand: { offset: ZERO_VEC3, rotation: ZERO_EULER },
  restBlend: 1,
};

export function createRestCapsuleHumanPose(): CapsuleHumanPose {
  return {
    torsoOffset: { ...ZERO_VEC3 },
    torsoRotation: { ...ZERO_EULER },
    headOffset: { ...ZERO_VEC3 },
    headRotation: { ...ZERO_EULER },
    leftFoot: { offset: { ...ZERO_VEC3 }, rotation: { ...ZERO_EULER } },
    rightFoot: { offset: { ...ZERO_VEC3 }, rotation: { ...ZERO_EULER } },
    leftHand: { offset: { ...ZERO_VEC3 }, rotation: { ...ZERO_EULER } },
    rightHand: { offset: { ...ZERO_VEC3 }, rotation: { ...ZERO_EULER } },
    restBlend: 1,
  };
}
