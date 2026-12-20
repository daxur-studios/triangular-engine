import { MathUtils, Spherical, Vector3, WebGPUCoordinateSystem, type Box3, type Camera, type Matrix4, type Vector3Tuple } from 'three';
import type { DemoCameraFrame } from './demo-camera-frame';
import type { IDemoCameraView } from './demo-camera';

/** Eye and aim in a common coordinate system. Use local poses with DemoCameraFrame.pose on moving surfaces. */
export type DemoCameraPose = Pick<IDemoCameraView, 'positionM' | 'targetM' | 'up'>;

/**
 * Ease between two (possibly local) Y-up poses along the shorter yaw arc. Pass elapsed / duration
 * and recompute the destination each frame. When leaving a follow shot, supply
 * the subject's displacement since the start to carry the outgoing pose along.
 * With a surface, supply both poses and any displacement in local coordinates.
 * The result follows the current anchor, bearing and up, even at a map cut.
 */
export function interpolateDemoCameraPose(
  from: DemoCameraPose, to: DemoCameraPose, progress: number, followDeltaM?: Vector3Tuple,
  surface?: { frame: DemoCameraFrame; anchorM: Vector3Tuple },
): DemoCameraPose {
  if (progress >= 1) return surface ? surface.frame.pose(to, surface.anchorM) : to;
  const mix = MathUtils.smoothstep(progress, 0, 1);
  const offset = (pose: DemoCameraPose) => {
    const back = new Vector3(...pose.positionM).sub(new Vector3(...pose.targetM));
    const angles = new Spherical().setFromVector3(back);
    if (surface && pose.up && Math.hypot(back.x, back.z) < 1e-10 * angles.radius) {
      const sign = back.y > 0 ? -1 : 1;
      angles.theta = Math.atan2(sign * pose.up[0], sign * pose.up[2]);
    }
    return angles;
  };
  const start = offset(from);
  const end = offset(to);
  const yaw = end.theta - start.theta;
  const aim = new Vector3(...from.targetM);
  if (followDeltaM) aim.add(new Vector3(...followDeltaM));
  aim.lerp(new Vector3(...to.targetM), mix);
  const radius = MathUtils.lerp(start.radius, end.radius, mix);
  const phi = MathUtils.lerp(start.phi, end.phi, mix);
  const theta = start.theta + Math.atan2(Math.sin(yaw), Math.cos(yaw)) * mix;
  if (surface) {
    // Keep yaw explicit at the pole, where a reconstructed eye has no horizontal component.
    const { frame, anchorM } = surface;
    const { back, up } = frame.orbit(theta, Math.PI / 2 - phi);
    const target = new Vector3(...anchorM).add(new Vector3(...frame.direction(aim.toArray())));
    return { positionM: back.multiplyScalar(radius).add(target).toArray(), targetM: target.toArray(), up: up.toArray() };
  }
  const eye = new Vector3().setFromSphericalCoords(radius, phi, theta).add(aim);
  return { positionM: eye.toArray(), targetM: aim.toArray() };
}

/** Visible rectangle in canvas-relative CSS pixels. No occlusion test is performed. */
export interface IDemoBoundsPx {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /** False for a rectangle clipped by a viewport edge. */
  readonly inside: boolean;
}

/**
 * Project the eight corners of a world box, or a local box with its world matrix.
 * Use current object and camera matrices. Returns undefined for empty, off-screen
 * or depth-clipped boxes. Use 100 by 100 for percentages.
 */
export function projectDemoBoundsPx(
  box: Box3, camera: Camera, width: number, height: number, worldMatrix?: Matrix4,
): IDemoBoundsPx | undefined {
  if (box.isEmpty() || !(width > 0 && height > 0)) return undefined;
  const near = camera.coordinateSystem === WebGPUCoordinateSystem ? 0 : -1;
  const point = new Vector3();
  let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
  for (let i = 0; i < 8; i++) {
    point.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z);
    if (worldMatrix) point.applyMatrix4(worldMatrix);
    point.project(camera);
    if (!(point.z >= near && point.z <= 1)) return undefined;
    left = Math.min(left, point.x);
    right = Math.max(right, point.x);
    top = Math.min(top, -point.y);
    bottom = Math.max(bottom, -point.y);
  }
  const x = Math.max(0, (1 + left) * width / 2);
  const y = Math.max(0, (1 + top) * height / 2);
  const w = Math.min(width, (1 + right) * width / 2) - x;
  const h = Math.min(height, (1 + bottom) * height / 2) - y;
  if (!(w > 0 && h > 0)) return undefined;
  return { x, y, width: w, height: h, inside: left >= -1 && right <= 1 && top >= -1 && bottom <= 1 };
}
